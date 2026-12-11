import React, { useState, useEffect, useMemo, useRef } from 'react';
import { toast } from 'react-toastify';
import { Vehicle, Customer, Job, Estimate, MotTest } from '../types';
import FormModal from './FormModal';
import { formatTitleCase } from '../core/utils/formatUtils';
import { lookupVehicleByVRM } from '../services/vehicleLookupService';
import {
    Loader2, Search, Briefcase, History,
    Eye, ArrowRightLeft, ShieldCheck, AlertCircle,
    Printer, Car, Shield, XCircle, AlertTriangle,
    Database, User, ExternalLink, Plus, RefreshCw, MessageSquare, Send
} from 'lucide-react';
import SearchableSelect from './SearchableSelect';
import { useAuditLogger } from '../core/hooks/useAuditLogger';
import VehicleImageManager from './VehicleImageManager';
import { useApp } from '../core/state/AppContext';
import { useData } from '../core/state/DataContext';
import * as T from '../types';
import { formatCurrency } from '../utils/formatUtils';
import { formatDate, dateStringToDate } from '../core/utils/dateUtils';
import { getWheelbaseAlertInfo } from '../core/utils/vehicleUtils';
import AddNewVehicleForm from './AddNewVehicleForm';
import CustomerFormModal from './CustomerFormModal';
import SendMotRequestModal from './comms/SendMotRequestModal';

type LocalInvoice = any;
type LocalPrevReg = { registration: string; changedAt: string; changedByUserId: string };

const TabButton = ({ isActive, onClick, children }: { isActive: boolean, onClick: () => void, children: React.ReactNode }) => (
    <button
        type="button"
        onClick={onClick}
        className={`px-4 py-2 text-sm font-medium transition-colors flex items-center gap-2 border-b-2 ${isActive
                ? 'border-indigo-600 text-indigo-600 bg-indigo-50/50'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
            }`}
    >
        {children}
    </button>
);

const Section = ({ title, icon: Icon, children, defaultOpen = true }: { title: string, icon: React.ElementType, children?: React.ReactNode, defaultOpen?: boolean }) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    return (
        <div className="border rounded-lg bg-white shadow-sm">
            <h3 onClick={() => setIsOpen(!isOpen)} className="text-md font-bold p-3 flex justify-between items-center cursor-pointer bg-gray-50 rounded-t-lg">
                <span className="flex items-center gap-2">{Icon && <Icon size={16} />} {title}</span>
            </h3>
            {isOpen && <div className="p-3">{children}</div>}
        </div>
    );
};

interface VehicleFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (vehicle: Vehicle) => void;
    onSaveWithCustomer?: (customer: Customer, vehicle: Vehicle) => void;
    vehicle: Partial<Vehicle> | null;
    customers: Customer[];
    jobs?: Job[];
    estimates?: Estimate[];
    invoices?: LocalInvoice[];
    purchaseOrders?: T.PurchaseOrder[];
    onViewJob?: (jobId: string) => void;
    onViewEstimate?: (estimate: Estimate) => void;
    onViewInvoice?: (invoice: LocalInvoice) => void;
    onViewCustomer?: (customerId: string) => void;
    onViewInquiry?: (inquiry: any) => void;
    onOpenPurchaseOrder?: (po: T.PurchaseOrder) => void;
    initialCustomerId?: string;
    initialRegistration?: string;
    vehicles: Vehicle[];
    onSaveCustomer?: (customer: Customer) => void;
}

const VehicleFormModal: React.FC<VehicleFormModalProps> = ({
    isOpen, onClose, onSave, vehicle, customers, jobs, estimates, invoices, purchaseOrders,
    onViewJob, onViewEstimate, onViewInvoice, onViewCustomer, onOpenPurchaseOrder, onViewInquiry, initialCustomerId, onSaveWithCustomer, initialRegistration, vehicles,
    onSaveCustomer
}) => {
    const [formData, setFormData] = useState<any>({});
    const [isLookingUp, setIsLookingUp] = useState(false);
    const [lookupError, setLookupError] = useState('');
    const [activeTab, setActiveTab] = useState<'details' | 'mot'>('details');
    const [remainingQuota, setRemainingQuota] = useState<number | null>(null);
    const { logEvent } = useAuditLogger();
    const { currentUser } = useApp();
    const [isTransferMode, setIsTransferMode] = useState(false);
    const [includeMotHistory, setIncludeMotHistory] = useState(false);
    const [isAddingCustomer, setIsAddingCustomer] = useState(false);
    const [isSendMotModalOpen, setIsSendMotModalOpen] = useState(false);

    const hasAutoLookedUp = useRef(false);

    useEffect(() => {
        if (!isOpen) {
            hasAutoLookedUp.current = false;
            return;
        }

        const initialData = vehicle || {
            customerId: initialCustomerId || '',
            registration: initialRegistration || '',
            make: '',
            model: '',
            transmissionType: 'Manual',
            jobs: [],
            estimates: [],
            invoices: [],
            motHistory: [],
            previousRegistrations: []
        };

        setFormData(initialData);
        setIsTransferMode(!vehicle?.id);
        setActiveTab('details');

        if (initialRegistration && !vehicle?.make && !hasAutoLookedUp.current) {
            hasAutoLookedUp.current = true;
            handleLookup(initialRegistration);
        }
    }, [isOpen, vehicle, initialRegistration, initialCustomerId]);

    if (!vehicle && !initialRegistration && !initialCustomerId) {
        return (
            <FormModal isOpen={isOpen} onClose={onClose} onSave={() => { }} title="Add New Vehicle & Customer" maxWidth="max-w-4xl">
                <AddNewVehicleForm
                    initialRegistration={initialRegistration || ''}
                    initialCustomerId={initialCustomerId}
                    onSave={(customer, v) => {
                        if (onSaveWithCustomer) {
                            onSaveWithCustomer(customer, v);
                        } else {
                            if (onSaveCustomer) onSaveCustomer(customer);
                            onSave(v);
                            onClose();
                        }
                    }}
                    onCancel={onClose}
                    customers={customers}
                    vehicles={vehicles}
                />
            </FormModal>
        );
    }

    const getInvoiceTotal = (inv: any) => {
        if (inv.grandTotal && inv.grandTotal > 0) return inv.grandTotal;
        if (inv.totalAmount && inv.totalAmount > 0) return inv.totalAmount;
        if (inv.totalNet && inv.totalNet > 0) return inv.totalNet;
        return inv.lineItems?.reduce((sum: number, item: any) => sum + ((item.quantity ?? 1) * (item.unitPrice ?? 0)), 0) || 0;
    };
    const getEstimateTotal = (est: Estimate) => est.lineItems.reduce((sum, item) => sum + (item.isOptional ? 0 : (item.quantity * item.unitPrice)), 0);

    const vehicleJobs = useMemo(() => {
        if (!formData.id) return [];
        return (jobs || []).filter(j => j.vehicleId === formData.id).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }, [jobs, formData.id]);

    const vehicleEstimates = useMemo(() => {
        if (!formData.id) return [];
        return (estimates || []).filter(e => e.vehicleId === formData.id).sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''));
    }, [estimates, formData.id]);

    const vehicleInvoices = useMemo(() => {
        if (!formData.id) return [];
        return (invoices || []).filter(i => i.vehicleId === formData.id).sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''));
    }, [invoices, formData.id]);

    const { inquiries } = useData();

    const vehicleInquiries = useMemo(() => {
        if (!formData.id) return [];
        return (inquiries || []).filter((i: any) => i.linkedVehicleId === formData.id)
            .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }, [inquiries, formData.id]);
    const vehiclePurchases = useMemo(() => {
        const reg = formData.registration?.toUpperCase().replace(/\s/g, '');
        if (!reg) return [];
        return (purchaseOrders || []).filter(po =>
            po.vehicleRegistrationRef?.toUpperCase().replace(/\s/g, '') === reg
        ).sort((a, b) => (b.orderDate || '').localeCompare(a.orderDate || ''));
    }, [purchaseOrders, formData.registration]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        if (type === 'checkbox') {
            setFormData((prev: any) => ({ ...prev, [name]: (e.target as HTMLInputElement).checked }));
        } else {
            setFormData((prev: any) => ({ ...prev, [name]: name === 'registration' ? value.toUpperCase() : value }));
        }
    };

    const cleanReg = String(formData.registration || '').toUpperCase().replace(/\s/g, '');
    const duplicateVehicle = useMemo(() => {
        if (!cleanReg || cleanReg.length < 2) return null;
        return vehicles.find(v => v && v.id !== formData.id && String(v.registration || '').toUpperCase().replace(/\s/g, '') === cleanReg) || null;
    }, [cleanReg, formData.id, vehicles]);

    const duplicateOwner = useMemo(() => {
        if (!duplicateVehicle?.customerId) return null;
        return customers.find(c => c && c.id === duplicateVehicle.customerId) || null;
    }, [duplicateVehicle, customers]);

    const handleLookup = async (lookupValue: string) => {
        if (!lookupValue || lookupValue.trim().length < 2 || isLookingUp) return;
        setIsLookingUp(true);
        setLookupError('');

        const cleanVrm = String(lookupValue || '').trim().toUpperCase().replace(/\s/g, '');
        const existingInDb = vehicles.find(v => v && v.id !== formData.id && String(v.registration || '').toUpperCase().replace(/\s/g, '') === cleanVrm);
        if (existingInDb && !formData.customerId && existingInDb.customerId) {
            setFormData((prev: any) => ({ ...prev, customerId: existingInDb.customerId }));
        }

        try {
            const details = await lookupVehicleByVRM(lookupValue, includeMotHistory) as any;
            if (details.AccountBalance !== undefined) setRemainingQuota(details.AccountBalance);
            else if (details.CreditsRemaining !== undefined) setRemainingQuota(details.CreditsRemaining);

            setFormData((prev: any) => {
                // Merge images from lookup details
                let updatedImages = prev.images || [];
                if (details.images && details.images.length > 0) {
                    const hasExistingPrimary = updatedImages.some((img: any) => img.isPrimaryDiagram);
                    const existingIds = new Set(updatedImages.map((img: any) => img.id));

                    const newImages = details.images
                        .filter((img: any) => !existingIds.has(img.id))
                        .map((img: any) => ({
                            ...img,
                            // If we already have any images, or if there is a primary diagram, set the API image's isPrimaryDiagram to false
                            isPrimaryDiagram: updatedImages.length === 0 && !hasExistingPrimary
                        }));

                    updatedImages = [...updatedImages, ...newImages];
                }

                return {
                    ...prev,
                    make: formatTitleCase(details.make || prev.make || ''),
                    model: formatTitleCase(details.model || prev.model || ''),
                    colour: details.colour || prev.colour,
                    fuelType: details.fuelType || prev.fuelType,
                    engineCapacityCc: details.cc || details.engineCapacity || prev.engineCapacityCc,
                    engineNumber: details.engineNumber || prev.engineNumber,
                    vin: details.vin || prev.vin,
                    wheelbaseType: details.wheelbaseType || prev.wheelbaseType,
                    nextMotDate: details.nextMotDate || prev.nextMotDate,
                    taxDueDate: details.taxDueDate || prev.taxDueDate,
                    taxStatus: details.taxStatus || prev.taxStatus,
                    manufactureDate: details.manufactureDate || (details.monthOfFirstRegistration ? `${details.monthOfFirstRegistration}-01` : prev.manufactureDate),
                    motHistory: details.motHistory || [],
                    images: updatedImages
                };
            });
        } catch (error: any) {
            setLookupError(error.message || 'Lookup failed.');
        } finally {
            setIsLookingUp(false);
        }
    };

    const handleMotIncrement = () => {
        const currentMot = formData.nextMotDate ? dateStringToDate(formData.nextMotDate) : new global.Date();
        const nextYear = new global.Date(currentMot.setFullYear(currentMot.getFullYear() + 1));
        setFormData((prev: any) => ({ ...prev, nextMotDate: formatDate(nextYear) }));
    };

    const handleTaxIncrement = () => {
        const currentTax = formData.taxDueDate ? dateStringToDate(formData.taxDueDate) : new global.Date();
        const nextYear = new global.Date(currentTax.setFullYear(currentTax.getFullYear() + 1));
        setFormData((prev: any) => ({ ...prev, taxDueDate: formatDate(nextYear) }));
    };

    const handleSave = () => {
        if (!formData.customerId || !formData.registration || !formData.make || !formData.model) {
            toast.error('Required fields: Customer, Registration, Make, and Model.');
            return;
        }

        const cleanReg = formData.registration.toUpperCase().replace(/\s/g, '');
        const duplicate = vehicles.find(v => v.id !== formData.id && v.registration.toUpperCase().replace(/\s/g, '') === cleanReg);

        if (duplicate) {
            const owner = customers.find(c => c.id === duplicate.customerId);
            if (!window.confirm(`Vehicle with registration ${cleanReg} already exists and is owned by ${owner ? `${owner.forename} ${owner.surname}` : 'another customer'}. Do you want to continue? This may create duplicate data.`)) {
                return;
            }
        }

        const isNew = !formData.id;
        let vehicleToSave = { ...formData };

        if (!isNew && vehicle?.registration && vehicle.registration !== vehicleToSave.registration) {
            const historyEntry: LocalPrevReg = {
                registration: vehicle.registration,
                changedAt: new global.Date().toISOString(),
                changedByUserId: currentUser.id,
            };
            vehicleToSave.previousRegistrations = [...(vehicleToSave.previousRegistrations || []), historyEntry];
        }

        const finalVehicle = {
            id: vehicleToSave.id || crypto.randomUUID(),
            ...vehicleToSave,
            registration: (vehicleToSave.registration || '').toUpperCase().trim(),
            make: formatTitleCase(vehicleToSave.make || ''),
            model: formatTitleCase(vehicleToSave.model || ''),
        } as Vehicle;

        onSave(finalVehicle);
        logEvent(isNew ? 'CREATE' : 'UPDATE', 'Vehicle', finalVehicle.id, `${isNew ? 'Created' : 'Updated'} vehicle ${finalVehicle.registration}.`);
        onClose();
    };

    const handleCustomerClick = (e: React.MouseEvent) => {
        e.preventDefault();
        if (onViewCustomer && formData.customerId) {
            onViewCustomer(formData.customerId);
        }
    };

    const customerOptions = useMemo(() => {
        const opts = (customers || []).map(c => ({
            value: c.id,
            label: `${c.forename || ''} ${c.surname || ''} ${c.companyName ? `(${c.companyName})` : ''} ${c.postcode ? `- ${c.postcode}` : ''}`.trim()
        }));
        if (formData.customerId && !(customers || []).some(c => c.id === formData.customerId)) {
            opts.unshift({
                value: formData.customerId,
                label: `⚠️ Legacy ID: ${formData.customerId} (No Profile - Click to Reassign)`
            });
        }
        return opts;
    }, [customers, formData.customerId]);

    const calculatePOTotal = (lineItems: any[]) => {
        return (lineItems || []).reduce((sum, item) => sum + ((item.quantity || 0) * (item.unitPrice || 0)), 0);
    };

    return (
        <FormModal isOpen={isOpen} onClose={onClose} onSave={handleSave} title={formData.id ? 'Edit Vehicle' : 'Add Vehicle'} maxWidth="max-w-7xl">
            <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
                <div className="md:col-span-3 space-y-4">
                    <div className="flex border-b border-gray-200 justify-between items-center pr-2">
                        <div className="flex">
                            <TabButton isActive={activeTab === 'details'} onClick={() => setActiveTab('details')}>
                                <Car size={16} /> Vehicle Specifications
                            </TabButton>
                            <TabButton isActive={activeTab === 'mot'} onClick={() => setActiveTab('mot')}>
                                <Shield size={16} /> Official MOT Records
                            </TabButton>
                        </div>
                        {remainingQuota !== null && (
                            <div className="flex items-center gap-1.5 px-3 py-1 bg-indigo-50 rounded-full border border-indigo-100 text-[10px] font-extrabold text-indigo-700">
                                <Database size={12} />
                                <span>API CREDITS: {remainingQuota}</span>
                            </div>
                        )}
                    </div>

                    {activeTab === 'details' ? (
                        <div className="space-y-4 animate-in fade-in duration-300">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                                <div className="md:col-span-3">
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Owner*</label>
                                    <div className="flex gap-2">
                                        <div className="flex-1">
                                            <SearchableSelect
                                                options={customerOptions}
                                                onSelect={(value) => setFormData((prev: any) => ({ ...prev, customerId: value || '' }))}
                                                defaultValue={formData.customerId}
                                                placeholder="Search customers..."
                                            />
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setIsAddingCustomer(true)}
                                            className="p-2 bg-indigo-100 text-indigo-700 rounded-lg hover:bg-indigo-200 flex-shrink-0"
                                            title="Add New Customer"
                                        >
                                            <Plus size={20} />
                                        </button>
                                        {formData.customerId && customers.some(c => c.id === formData.customerId) ? (
                                            <button
                                                type="button"
                                                onClick={handleCustomerClick}
                                                className="px-3 bg-indigo-50 border border-indigo-200 rounded-lg text-indigo-700 hover:bg-indigo-100 transition-colors flex items-center gap-2 text-sm font-bold shadow-sm whitespace-nowrap"
                                            >
                                                <User size={16} />
                                                View Profile
                                                <ExternalLink size={14} className="opacity-50" />
                                            </button>
                                        ) : formData.customerId ? (
                                            <span className="px-2.5 py-1.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-700 text-xs font-semibold flex items-center gap-1 shadow-sm whitespace-nowrap">
                                                Legacy ID: {formData.customerId}
                                            </span>
                                        ) : null}
                                    </div>
                                </div>

                                <div className="relative">
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Registration*</label>
                                    <div className="relative">
                                        <input
                                            name="registration"
                                            value={formData.registration || ''}
                                            onChange={handleChange}
                                            className={`w-full p-2 border rounded font-bold uppercase tracking-widest ${isTransferMode ? 'bg-white border-indigo-500 ring-1 ring-indigo-500' : 'bg-gray-100'}`}
                                            disabled={!isTransferMode}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => handleLookup(formData.registration!)}
                                            className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50"
                                            disabled={isLookingUp || !formData.registration}
                                        >
                                            {isLookingUp ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                                        </button>
                                    </div>
                                    <div className="flex items-center mt-2">
                                        <input
                                            type="checkbox"
                                            id="includeMotHistory"
                                            checked={includeMotHistory}
                                            onChange={(e) => setIncludeMotHistory(e.target.checked)}
                                            className="h-4 w-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                                        />
                                        <label htmlFor="includeMotHistory" className="ml-2 block text-sm text-gray-900">
                                            Include MOT History
                                        </label>
                                    </div>

                                    {!isTransferMode && formData.id && (
                                        <div className="flex items-center gap-3 mt-1">
                                            <button type="button" onClick={() => setIsTransferMode(true)} className="text-[10px] text-indigo-600 font-bold flex items-center gap-1 uppercase hover:text-indigo-800">
                                                <ArrowRightLeft size={10} /> Plate Transfer
                                            </button>
                                            <span className="text-[10px] text-gray-300">|</span>
                                            <button
                                                type="button"
                                                onClick={() => handleLookup(formData.registration!)}
                                                className="text-[10px] text-indigo-600 font-bold flex items-center gap-1 uppercase hover:text-indigo-800 disabled:opacity-50"
                                                disabled={isLookingUp}
                                            >
                                                {isLookingUp ? <Loader2 size={10} className="animate-spin" /> : <RefreshCw size={10} />} Refresh Specs
                                            </button>
                                        </div>
                                    )}
                                    {duplicateVehicle && (
                                        <div className="mt-2 p-3 bg-amber-50 border border-amber-300 rounded-lg text-xs space-y-1.5 animate-fade-in">
                                            <div className="flex items-center gap-1.5 font-bold text-amber-900">
                                                <AlertCircle size={14} className="text-amber-600" />
                                                <span>Vehicle Already in Database</span>
                                            </div>
                                            <div className="text-amber-800">
                                                Registration <strong>{duplicateVehicle.registration}</strong> ({duplicateVehicle.make} {duplicateVehicle.model}) is currently registered to <strong>{duplicateOwner ? `${duplicateOwner.forename} ${duplicateOwner.surname}${duplicateOwner.companyName ? ` (${duplicateOwner.companyName})` : ''}` : 'Another Customer'}</strong>.
                                            </div>
                                            <div className="flex items-center gap-2 pt-1 flex-wrap">
                                                {duplicateOwner && formData.customerId !== duplicateOwner.id && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setFormData((prev: any) => ({ ...prev, customerId: duplicateOwner.id }))}
                                                        className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded text-[11px] transition cursor-pointer"
                                                    >
                                                        Link Owner ({duplicateOwner.forename})
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setFormData((prev: any) => ({
                                                            ...prev,
                                                            make: duplicateVehicle.make || prev.make,
                                                            model: duplicateVehicle.model || prev.model,
                                                            vin: duplicateVehicle.vin || prev.vin,
                                                            year: duplicateVehicle.year || prev.year,
                                                            fuelType: duplicateVehicle.fuelType || prev.fuelType,
                                                            colour: duplicateVehicle.colour || prev.colour,
                                                            cc: duplicateVehicle.cc || prev.cc,
                                                            nextMotDate: duplicateVehicle.nextMotDate || prev.nextMotDate,
                                                            taxDueDate: duplicateVehicle.taxDueDate || prev.taxDueDate,
                                                            taxStatus: duplicateVehicle.taxStatus || prev.taxStatus
                                                        }));
                                                    }}
                                                    className="px-2.5 py-1 bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-bold rounded text-[11px] transition cursor-pointer"
                                                >
                                                    Copy Existing Specs
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Make*</label>
                                    <input name="make" value={formData.make || ''} onChange={handleChange} className="w-full p-2 border rounded" required />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Model*</label>
                                    <input name="model" value={formData.model || ''} onChange={handleChange} className="w-full p-2 border rounded" required />
                                </div>

                                {lookupError && <p className="text-sm text-red-600 md:col-span-3 -mt-2 flex items-center gap-1 font-medium bg-red-50 p-2 rounded border border-red-100"><AlertCircle size={14} /> {lookupError}</p>}

                                <div className="md:col-span-3">
                                    <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-1">VIN / Chassis <ShieldCheck size={14} className="text-green-600" /></label>
                                    <input name="vin" value={formData.vin || ''} onChange={handleChange} className="w-full p-2 border rounded bg-gray-50 font-mono text-sm" />
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Colour</label>
                                    <input name="colour" value={formData.colour || ''} onChange={handleChange} className="w-full p-2 border rounded" />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Engine Number</label>
                                    <input name="engineNumber" value={formData.engineNumber || ''} onChange={handleChange} className="w-full p-2 border rounded" />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Engine Size (CC)</label>
                                    <input name="engineCapacityCc" type="number" value={formData.engineCapacityCc || ''} onChange={handleChange} className="w-full p-2 border rounded" />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Fuel Type</label>
                                    <input name="fuelType" value={formData.fuelType || ''} onChange={handleChange} className="w-full p-2 border rounded" />
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Transmission</label>
                                    <select name="transmissionType" value={formData.transmissionType || 'Manual'} onChange={handleChange} className="w-full p-2 border rounded bg-white font-medium">
                                        <option>Manual</option>
                                        <option>Automatic</option>
                                        <option>Other</option>
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Next MOT Due</label>
                                    <div className="flex gap-1">
                                        <input name="nextMotDate" type="date" value={formData.nextMotDate || ''} onChange={handleChange} className="w-full p-2 border rounded" />
                                        <button type="button" onClick={handleMotIncrement} className="p-2 bg-green-100 text-green-700 rounded-lg text-xs font-bold border border-green-200">+1 Yr</button>
                                    </div>
                                    {formData.registration && (
                                        <button
                                            type="button"
                                            onClick={() => setIsSendMotModalOpen(true)}
                                            className="mt-1.5 w-full py-1.5 px-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer"
                                            title="Send interactive MOT booking request to customer (Email, SMS, or WhatsApp)"
                                        >
                                            <Send size={12} /> Send MOT Date Request
                                        </button>
                                    )}
                                </div>
                                <div>
                                    <div className="flex items-center justify-between mb-1">
                                        <label className="block text-sm font-medium text-gray-700">Tax Renewal Due</label>
                                        {formData.taxStatus && (
                                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                                formData.taxStatus?.toLowerCase().includes('taxed') && !formData.taxStatus?.toLowerCase().includes('un')
                                                    ? 'bg-green-100 text-green-800'
                                                    : formData.taxStatus?.toLowerCase().includes('sorn')
                                                    ? 'bg-amber-100 text-amber-800'
                                                    : 'bg-red-100 text-red-800'
                                            }`}>
                                                {formData.taxStatus}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex gap-1">
                                        <input name="taxDueDate" type="date" value={formData.taxDueDate || ''} onChange={handleChange} className="w-full p-2 border rounded" />
                                        <button type="button" onClick={handleTaxIncrement} className="p-2 bg-amber-100 text-amber-700 rounded-lg text-xs font-bold border border-amber-200">+1 Yr</button>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Tax Status</label>
                                    <select name="taxStatus" value={formData.taxStatus || 'Taxed'} onChange={handleChange} className="w-full p-2 border rounded bg-white font-medium">
                                        <option value="Taxed">Taxed</option>
                                        <option value="Untaxed">Untaxed</option>
                                        <option value="SORN">SORN</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Next Service</label>
                                    <input name="nextServiceDate" type="date" value={formData.nextServiceDate || ''} onChange={handleChange} className="w-full p-2 border rounded" />
                                </div>

                                <div className="md:col-span-2">
                                    <div className="flex items-center justify-between mb-1">
                                        <label className="block text-sm font-medium text-gray-700">Wheelbase Type</label>
                                        <div className="flex gap-1">
                                            {['SWB', 'MWB', 'LWB', 'XLWB'].map((type) => (
                                                <button
                                                    key={type}
                                                    type="button"
                                                    onClick={() => setFormData(p => ({ ...p, wheelbaseType: type }))}
                                                    className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors ${
                                                        formData.wheelbaseType?.toUpperCase() === type
                                                            ? type === 'LWB' ? 'bg-amber-500 text-white shadow-xs' : type === 'XLWB' ? 'bg-rose-600 text-white shadow-xs' : type === 'MWB' ? 'bg-sky-600 text-white shadow-xs' : 'bg-slate-700 text-white shadow-xs'
                                                            : 'bg-gray-100 text-gray-600 hover:bg-gray-200 border border-gray-200'
                                                    }`}
                                                >
                                                    {type}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <input 
                                        name="wheelbaseType" 
                                        value={formData.wheelbaseType || ''} 
                                        onChange={handleChange} 
                                        placeholder="e.g. SWB, MWB, LWB, XLWB" 
                                        className="w-full p-2 border rounded font-semibold text-gray-800" 
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Manufacture Date</label>
                                    <input name="manufactureDate" type="date" value={formData.manufactureDate || ''} onChange={handleChange} className="w-full p-2 border rounded" />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Fleet Number</label>
                                    <input name="fleetNumber" value={formData.fleetNumber || ''} onChange={handleChange} className="w-full p-2 border rounded" />
                                </div>
                                <div className="flex items-center pt-6">
                                    <input type="checkbox" id="covidEx" name="covid19MotExemption" checked={formData.covid19MotExemption || false} onChange={handleChange} className="h-4 w-4 text-indigo-600 rounded border-gray-300" />
                                    <label htmlFor="covidEx" className="ml-2 text-sm text-gray-700 font-medium">COVID Exemption</label>
                                </div>

                                {/* Wheelbase / Lift Restriction Alert */}
                                {(() => {
                                    const wb = getWheelbaseAlertInfo(formData.wheelbaseType);
                                    if (!wb || !wb.isAlert) return null;
                                    return (
                                        <div className={`md:col-span-3 p-3 rounded-xl border flex items-center justify-between text-xs animate-fade-in ${wb.bannerClass}`}>
                                            <div className="flex items-center gap-2">
                                                <span className="text-lg">⚠️</span>
                                                <div>
                                                    <span className="font-bold uppercase tracking-wider">
                                                        {wb.fullLabel} Alert
                                                    </span>
                                                    <div className="text-[11px] font-medium opacity-90">
                                                        {wb.warningMessage}
                                                    </div>
                                                </div>
                                            </div>
                                            <span className={`font-mono font-bold px-2.5 py-1 rounded text-[11px] uppercase tracking-wider ${wb.badgeClass}`}>
                                                {wb.label}
                                            </span>
                                        </div>
                                    );
                                })()}
                            </div>
                            {formData.id && <VehicleImageManager vehicle={formData as Vehicle} onUpdateVehicle={(v) => setFormData(v)} />}
                        </div>
                    ) : (
                        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-2">
                            {(!formData.motHistory || formData.motHistory.length === 0) ? (
                                <div className="text-center py-20 bg-gray-50 rounded-xl border-2 border-dashed">
                                    <Shield className="mx-auto text-gray-300 mb-2" size={48} />
                                    <p className="text-gray-500 font-medium">No official DVLA records found.</p>
                                </div>
                            ) : (
                                (formData.motHistory as MotTest[]).map((test, idx) => (
                                    <div key={idx} className={`p-4 rounded-lg border-l-4 ${test.testPassed ? 'border-green-500' : 'border-red-500'} bg-white shadow-sm border`}>
                                        <div className="flex justify-between items-start mb-2">
                                            <span className={`px-2 py-0.5 rounded text-xs font-extrabold ${test.testPassed ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                                                {test.testPassed ? 'PASS' : 'FAIL'}
                                            </span>
                                            <span className="text-sm text-gray-500 font-mono font-bold">{test.testDate ? formatDate(new Date(test.testDate)) : ''}</span>
                                        </div>
                                        <p className="text-sm font-bold text-gray-700">Odometer: {test.odometerReading} {test.odometerUnit}</p>
                                        {test.annotationList?.map((note, nIdx) => (
                                            <div key={nIdx} className="mt-2 text-xs flex gap-2 bg-gray-50 p-2 rounded border border-gray-100 italic">
                                                {note.type === 'FAIL' ? <XCircle size={14} className="text-red-500 shrink-0" /> : <AlertTriangle size={14} className="text-amber-500 shrink-0" />}
                                                <span>{note.text}</span>
                                            </div>
                                        ))}
                                    </div>
                                ))
                            )}
                        </div>
                    )}
                </div>

                <div className="md:col-span-2 space-y-4">
                    <Section title="Internal Garage History" icon={Briefcase}>
                        <div className="space-y-4 max-h-[600px] overflow-y-auto pr-2">
                            <div className="p-2 bg-gray-100 rounded text-[10px] flex justify-between border border-gray-200">
                                <span className="font-mono font-bold text-gray-600 uppercase">VIN: {formData.vin || 'N/A'}</span>
                                {formData.id && (
                                    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('open-vehicle-history-report', { detail: { vehicleId: formData.id } }))} className="text-indigo-600 hover:text-indigo-800"><Printer size={14} /></button>
                                )}
                            </div>

                            {!formData.id && (
                                <div className="text-center py-6 opacity-40">
                                    <History size={24} className="mx-auto mb-1" />
                                    <p className="text-[10px] font-bold">NEW VEHICLE RECORD</p>
                                </div>
                            )}

                            {vehicleJobs.length > 0 && (
                                <div className="space-y-1">
                                    <h5 className="text-[10px] font-extrabold text-gray-400 uppercase tracking-widest">Recent Jobs</h5>
                                    {vehicleJobs.map(job => (
                                        <div key={job.id} className="text-xs flex justify-between p-2 border rounded bg-blue-50/30 hover:bg-blue-100 cursor-pointer transition-colors" onClick={() => onViewJob?.(job.id)}>
                                            <span className="text-gray-500 font-mono">{job.createdAt}</span>
                                            <span className="truncate font-bold flex-1 px-2">{job.description}</span>
                                            <Eye size={14} className="text-gray-400" />
                                        </div>
                                    ))}
                                </div>
                            )}

                            {vehiclePurchases.length > 0 && (
                                <div className="space-y-1 mt-4">
                                    <h5 className="text-[10px] font-extrabold text-gray-400 uppercase tracking-widest">Purchases / Parts Expenses</h5>
                                    {vehiclePurchases.map(po => (
                                        <div key={po.id} className="text-xs flex justify-between p-2 border rounded bg-indigo-50/30 hover:bg-indigo-100 cursor-pointer transition-colors" onClick={() => onOpenPurchaseOrder?.(po)}>
                                            <span className="text-gray-500 font-mono">{po.orderDate}</span>
                                            <span className="flex-1 px-2 font-bold text-indigo-900">PO #{po.id.slice(-6)}</span>
                                            <span className="font-extrabold">{formatCurrency(calculatePOTotal(po.lineItems || []))}</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {vehicleEstimates.length > 0 && (
                                <div className="space-y-1 mt-4">
                                    <h5 className="text-[10px] font-extrabold text-gray-400 uppercase tracking-widest">Estimates</h5>
                                    {vehicleEstimates.map(est => (
                                        <div key={est.id} className="text-xs flex justify-between p-2 border rounded bg-amber-50/30 hover:bg-amber-100 cursor-pointer transition-colors" onClick={() => onViewEstimate?.(est)}>
                                            <span className="text-gray-500 font-mono">{est.issueDate}</span>
                                            <span className="flex-1 px-2 font-bold text-amber-900">#{est.id.slice(-6)}</span>
                                            <span className="font-extrabold">{formatCurrency(getEstimateTotal(est))}</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {vehicleInvoices.length > 0 && (
                                <div className="space-y-1 mt-4">
                                    <h5 className="text-[10px] font-extrabold text-gray-400 uppercase tracking-widest">Billing</h5>
                                    {vehicleInvoices.map(inv => {
                                        const total = getInvoiceTotal(inv);
                                        const totalPaid = (inv.payments || []).reduce((s: number, p: any) => s + (p.amount || 0), 0);
                                        const isPaid = inv.status === 'Paid' || (total > 0 && totalPaid >= total);
                                        return (
                                            <div key={inv.id} className="text-xs flex items-center justify-between p-2 border rounded bg-green-50/30 hover:bg-green-100 cursor-pointer transition-colors" onClick={() => onViewInvoice?.(inv)}>
                                                <span className="text-gray-500 font-mono">{inv.issueDate}</span>
                                                <span className="px-2 font-bold text-green-900">#{inv.id.slice(-6)}</span>
                                                <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${isPaid ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                                                    {isPaid ? 'PAID' : 'UNPAID'}
                                                </span>
                                                <span className="font-extrabold ml-auto">{formatCurrency(total)}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            {vehicleInquiries.length > 0 && (
                                <div className="space-y-1 mt-4">
                                    <h5 className="text-[10px] font-extrabold text-gray-400 uppercase tracking-widest">Inquiries</h5>
                                    {vehicleInquiries.map((inq: any) => (
                                        <div key={inq.id} className="text-xs p-2 border rounded bg-white shadow-sm hover:border-indigo-300 cursor-pointer transition-colors" onClick={() => onViewInquiry?.(inq)}>
                                            <div className="flex justify-between items-center mb-1">
                                                <span className="font-bold text-indigo-600 line-clamp-1 flex-1">{inq.fromName}</span>
                                                <span className="text-gray-500 font-mono shrink-0 ml-2">{new Date(inq.createdAt).toLocaleDateString()}</span>
                                            </div>
                                            <p className="text-gray-700 line-clamp-2">{inq.message}</p>
                                            <div className="mt-1 flex">
                                                <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${inq.status === 'New' ? 'bg-red-100 text-red-700' :
                                                        inq.status === 'Closed' ? 'bg-green-100 text-green-700' :
                                                            'bg-blue-100 text-blue-700'
                                                    }`}>
                                                    {inq.status}
                                                </span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </Section>

                    {(formData.previousRegistrations || []).length > 0 && (
                        <Section title="Plate History" icon={History}>
                            <div className="space-y-2">
                                {[...formData.previousRegistrations].reverse().map((reg: any, index: number) => (
                                    <div key={index} className="p-2 border rounded-lg bg-gray-50 text-xs flex justify-between border-gray-200">
                                        <span className="font-mono font-bold text-gray-700 tracking-tight">{reg.registration}</span>
                                        <span className="text-gray-500 italic">Ended {new Date(reg.changedAt).toLocaleDateString()}</span>
                                    </div>
                                ))}
                            </div>
                        </Section>
                    )}
                </div>
            </div>

            {isAddingCustomer && (
                <CustomerFormModal
                    isOpen={isAddingCustomer}
                    onClose={() => setIsAddingCustomer(false)}
                    onSave={(newCustomer) => {
                        if (onSaveCustomer) {
                            onSaveCustomer(newCustomer);
                        }
                        setFormData((prev: any) => ({
                            ...prev,
                            customerId: newCustomer.id
                        }));
                        setIsAddingCustomer(false);
                    }}
                    customer={null}
                    existingCustomers={customers}
                    jobs={[]}
                    vehicles={[]}
                    estimates={[]}
                    invoices={[]}
                />
            )}
        </FormModal>
    );
};

export default VehicleFormModal;