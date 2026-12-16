
import React, { useMemo, useState, useEffect } from 'react';
import { useData } from '../core/state/DataContext';
import { useApp } from '../core/state/AppContext';
import { BusinessEntity, SaleVehicle, Vehicle, Customer, Prospect, SalesPipelineStage, SalesBrochure, TestRideBooking, SalesCatalogModel } from '../types';
import { Car, Bike, Tag, CheckCircle, Clock, MoreHorizontal, User, BatteryCharging, KeyRound, PlusCircle, Search, X, FileText, Users, Link as LinkIcon, Edit, UserCheck, Flame, TrendingUp, BookOpen, ShieldCheck, Camera, Layers, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { formatCurrency } from '../utils/formatUtils';
import { getCustomerDisplayName } from '../core/utils/customerUtils';
import { getInvoiceGrossTotal, getInvoicePaymentStatus } from '../core/utils/invoiceCalculations';
import { SalesCrmPipeline } from './sales/SalesCrmPipeline';
import { SalesBrochureModal } from './sales/SalesBrochureModal';
import { SalesCatalogModal } from './sales/SalesCatalogModal';
import { SalesMessageModal, SalesMessageChannel } from './sales/SalesMessageModal';
import { TestRideModal } from './sales/TestRideModal';
import { TestRideCalendar } from './sales/TestRideCalendar';
import { getTestRideBookings } from '../core/services/testRideService';
import { getSalesCatalog, resolveSaleVehicleVisual, uploadSalesImage } from '../core/services/salesCatalogService';
import { saveDocument, deleteDocument } from '../core/db/index';

interface SalesViewProps {
    entity: BusinessEntity;
    defaultCategory?: 'all' | 'car' | 'motorcycle';
    onManageSaleVehicle: (saleVehicle: SaleVehicle) => void;
    onAddSaleVehicle: () => void;
    onGenerateReport: () => void;
    onAddProspect: () => void;
    onEditProspect: (prospect: Prospect) => void;
    onViewCustomer: (customerId: string) => void;
    onPrintProspects: () => void;
}

const SalesView: React.FC<SalesViewProps> = ({ entity, defaultCategory = 'all', onManageSaleVehicle, onAddSaleVehicle, onGenerateReport, onAddProspect, onEditProspect, onViewCustomer, onPrintProspects }) => {
    const { saleVehicles, setSaleVehicles, vehicles, customers, prospects, setProspects, invoices, taxRates, businessEntities = [] } = useData();
    const { selectedEntityId, currentUser, setConfirmation } = useApp();
    const canDeleteSalesStock = Boolean(
        currentUser?.isSuperAdmin ||
        currentUser?.role === 'Super Admin' ||
        currentUser?.role === 'Admin'
    );
    const [activeTab, setActiveTab] = useState<'crm' | 'testRides' | 'forSale' | 'prospects'>('crm');
    const [searchTerm, setSearchTerm] = useState('');
    const [salesEntityFilter, setSalesEntityFilter] = useState<string>(selectedEntityId || 'all');
    const [categoryFilter, setCategoryFilter] = useState<'all' | 'car' | 'motorcycle'>(defaultCategory);
    const [brochureModalState, setBrochureModalState] = useState<{ isOpen: boolean; prospect: Prospect | null }>({ isOpen: false, prospect: null });
    const [isCatalogOpen, setIsCatalogOpen] = useState(false);
    const [salesCatalog, setSalesCatalog] = useState<SalesCatalogModel[]>([]);
    const [uploadingCardId, setUploadingCardId] = useState<string | null>(null);
    const [messageModalState, setMessageModalState] = useState<{ isOpen: boolean; prospect: Prospect | null; channel: SalesMessageChannel }>({ isOpen: false, prospect: null, channel: 'whatsapp' });
    const [testRides, setTestRides] = useState<TestRideBooking[]>([]);
    const [testRideModalState, setTestRideModalState] = useState<{ isOpen: boolean; booking: TestRideBooking | null; prospect: Prospect | null; initialDate?: string; initialTime?: string }>({ isOpen: false, booking: null, prospect: null });

    useEffect(() => {
        getTestRideBookings().then(setTestRides).catch(() => { });
        getSalesCatalog().then(setSalesCatalog).catch(() => { });
    }, []);

    useEffect(() => {
        if (selectedEntityId && selectedEntityId !== 'all') {
            const selectedEnt = businessEntities.find(e => e.id === selectedEntityId);
            const entName = (selectedEnt?.name || '').toLowerCase();
            const isMotoEnt = selectedEnt?.dealershipAssetType === 'motorcycle' || entName.includes('motor') || entName.includes('bike');
            setCategoryFilter(isMotoEnt ? 'motorcycle' : 'car');
            setSalesEntityFilter(isMotoEnt ? selectedEntityId : 'all');
            return;
        }

        setCategoryFilter(defaultCategory);
        if (defaultCategory === 'motorcycle') {
            const motoEnt = businessEntities.find(e => {
                const n = (e.name || '').toLowerCase();
                return e.dealershipAssetType === 'motorcycle' || n.includes('motor') || n.includes('bike');
            });
            setSalesEntityFilter(motoEnt ? motoEnt.id : 'all');
        } else {
            setSalesEntityFilter('all');
        }
    }, [selectedEntityId, defaultCategory, businessEntities]);

    const vehiclesById = useMemo(() => new Map(vehicles.map(v => [v.id, v])), [vehicles]);
    const customersById = useMemo(() => new Map(customers.map(c => [c.id, c])), [customers]);
    const motorcycleEntityIds = useMemo(() => {
        return new Set(
            businessEntities
                .filter(e => {
                    const n = (e.name || '').toLowerCase();
                    return e.dealershipAssetType === 'motorcycle' || n.includes('motor') || n.includes('bike');
                })
                .map(e => e.id)
        );
    }, [businessEntities]);

    const lowerSearch = searchTerm.toLowerCase();

    const entityScopedSaleVehicles = useMemo(() => {
        return saleVehicles.filter(sv => {
            const inferredCat = sv.assetCategory || (sv.entityId && motorcycleEntityIds.has(sv.entityId) ? 'motorcycle' : 'car');
            if (categoryFilter !== 'all' && inferredCat !== categoryFilter) return false;
            if (salesEntityFilter !== 'all' && sv.entityId && sv.entityId !== salesEntityFilter) return false;
            return true;
        });
    }, [saleVehicles, salesEntityFilter, categoryFilter, motorcycleEntityIds]);

    const filteredSaleVehicles = useMemo(() => {
        if (!searchTerm.trim() || activeTab !== 'forSale') return entityScopedSaleVehicles;
        return entityScopedSaleVehicles.filter(sv => {
            const vehicle = vehiclesById.get(sv.vehicleId);
            if (!vehicle) return false;
            return (
                String(vehicle.registration || '').toLowerCase().replace(/\s/g, '').includes(lowerSearch.replace(/\s/g, '')) ||
                String(vehicle.make || '').toLowerCase().includes(lowerSearch) ||
                String(vehicle.model || '').toLowerCase().includes(lowerSearch)
            );
        });
    }, [entityScopedSaleVehicles, lowerSearch, vehiclesById, activeTab, searchTerm]);

    const forSaleVehicles = useMemo(() => filteredSaleVehicles.filter(sv => sv.status === 'For Sale'), [filteredSaleVehicles]);
    const soldVehicles = useMemo(() => filteredSaleVehicles.filter(sv => sv.status === 'Sold'), [filteredSaleVehicles]);

    const entityScopedProspects = useMemo(() => {
        return prospects.filter(p => {
            const inferredCat = p.assetCategory || (p.entityId && motorcycleEntityIds.has(p.entityId) ? 'motorcycle' : 'car');
            if (categoryFilter !== 'all' && inferredCat !== categoryFilter) return false;
            if (salesEntityFilter !== 'all' && p.entityId && p.entityId !== salesEntityFilter) return false;
            return true;
        });
    }, [prospects, salesEntityFilter, categoryFilter, motorcycleEntityIds]);

    const filteredProspects = useMemo(() => {
        if (!searchTerm.trim()) return entityScopedProspects;
        return entityScopedProspects.filter(p =>
            p.name.toLowerCase().includes(lowerSearch) ||
            String(p.phone || '').toLowerCase().includes(lowerSearch) ||
            (p.desiredVehicle || '').toLowerCase().includes(lowerSearch)
        );
    }, [entityScopedProspects, lowerSearch, searchTerm]);

    const filteredTestRides = useMemo(() => {
        return testRides.filter(tr => {
            if (salesEntityFilter !== 'all' && tr.entityId && tr.entityId !== salesEntityFilter) return false;
            if (categoryFilter !== 'all' && tr.assetCategory !== categoryFilter) return false;
            if (!searchTerm.trim()) return true;
            return (
                tr.customerName.toLowerCase().includes(lowerSearch) ||
                tr.vehicleLabel.toLowerCase().includes(lowerSearch) ||
                (tr.registration || '').toLowerCase().includes(lowerSearch)
            );
        });
    }, [testRides, salesEntityFilter, categoryFilter, searchTerm, lowerSearch]);

    const handleAdvanceStage = async (prospect: Prospect, nextStage: SalesPipelineStage) => {
        const now = new Date().toISOString();
        const prevStage = prospect.pipelineStage || 'Enquiry';
        let nextStatus = prospect.status;
        if (nextStage === 'Won') nextStatus = 'Converted';
        else if (nextStage === 'Lost') nextStatus = 'Lost';
        else if (nextStage !== 'Enquiry') nextStatus = 'Qualified';

        const updated: Prospect = {
            ...prospect,
            pipelineStage: nextStage,
            status: nextStatus,
            lastContactedAt: now,
            activityLog: [
                {
                    id: `act_${Date.now()}`,
                    timestamp: now,
                    userId: currentUser?.id,
                    userName: currentUser?.name || 'Staff',
                    type: 'Stage Change',
                    summary: `Advanced stage from "${prevStage}" to "${nextStage}"`,
                },
                ...(prospect.activityLog || []),
            ],
        };

        setProspects(prev => prev.map(p => (p.id === updated.id ? updated : p)));
        try {
            await saveDocument('brooks_prospects', updated);
        } catch (err) {
            console.error('Failed to update prospect stage:', err);
        }
    };

    const handleUpdateInterest = async (prospect: Prospect, level: 'Hot' | 'Warm' | 'Cold') => {
        const score = level === 'Hot' ? Math.max(prospect.prospectingScore || 0, 85) : level === 'Warm' ? 55 : 25;
        const updated: Prospect = {
            ...prospect,
            interestLevel: level,
            prospectingScore: score,
        };
        setProspects(prev => prev.map(p => (p.id === updated.id ? updated : p)));
        try {
            await saveDocument('brooks_prospects', updated);
        } catch (err) {
            console.error('Failed to update prospect interest level:', err);
        }
    };

    const handleUpdateProspect = async (updated: Prospect, successMessage?: string) => {
        setProspects(prev => prev.map(p => (p.id === updated.id ? updated : p)));
        try {
            await saveDocument('brooks_prospects', updated);
            if (successMessage) toast.success(successMessage);
        } catch (err) {
            console.error('Failed to update prospect:', err);
            toast.error('Failed to save opportunity update.');
        }
    };

    const handleMessageLogged = async (prospect: Prospect, channel: SalesMessageChannel, summary: string) => {
        const now = new Date().toISOString();
        const typeMap: Record<SalesMessageChannel, 'WhatsApp' | 'SMS' | 'Email'> = {
            whatsapp: 'WhatsApp',
            sms: 'SMS',
            email: 'Email',
        };
        const updated: Prospect = {
            ...prospect,
            lastContactedAt: now,
            status: prospect.status === 'Active' || prospect.status === 'New' ? 'Contacted' : prospect.status,
            activityLog: [
                {
                    id: `act_${Date.now()}`,
                    timestamp: now,
                    userId: currentUser?.id,
                    userName: currentUser?.name || 'Staff',
                    type: typeMap[channel],
                    summary,
                },
                ...(prospect.activityLog || []),
            ],
        };
        setProspects(prev => prev.map(p => (p.id === updated.id ? updated : p)));
        try {
            await saveDocument('brooks_prospects', updated);
        } catch (err) {
            console.error('Failed to log message on prospect:', err);
        }
    };

    const handleBrochuresSent = async (prospect: Prospect, brochures: SalesBrochure[]) => {
        const now = new Date().toISOString();
        const updated: Prospect = {
            ...prospect,
            lastContactedAt: now,
            status: prospect.status === 'Active' || prospect.status === 'New' ? 'Contacted' : prospect.status,
            activityLog: [
                {
                    id: `act_${Date.now()}`,
                    timestamp: now,
                    userId: currentUser?.id,
                    userName: currentUser?.name || 'Staff',
                    type: 'Email',
                    summary: `Sent brochure(s): ${brochures.map(b => b.title).join(', ')}`,
                },
                ...(prospect.activityLog || []),
            ],
        };
        setProspects(prev => prev.map(p => (p.id === updated.id ? updated : p)));
        try {
            await saveDocument('brooks_prospects', updated);
        } catch (err) {
            console.error('Failed to log sent brochures on prospect:', err);
        }
    };


    const renderVehicleCard = (saleVehicle: SaleVehicle) => {
        const vehicle = vehiclesById.get(saleVehicle.vehicleId);
        if (!vehicle) return null;

        const owner = customersById.get(vehicle.customerId);
        const buyer = saleVehicle.buyerCustomerId ? customersById.get(saleVehicle.buyerCustomerId) : null;
        const hasActiveCharge = (saleVehicle.chargingHistory || []).some(c => c.endDate === null);

        const isSold = saleVehicle.status === 'Sold';
        const cardClass = isSold
            ? "bg-gray-100 border-gray-300"
            : "bg-white border-green-300 hover:shadow-lg hover:border-green-500";

        const activeVersion = (saleVehicle.versions || []).find(v => v.versionId === saleVehicle.activeVersionId);
        const listPrice = activeVersion?.listPrice ?? (saleVehicle.versions?.[saleVehicle.versions.length - 1]?.listPrice || 0);
        const visual = resolveSaleVehicleVisual(saleVehicle, vehicle, salesCatalog);
        const isMoto = (saleVehicle.assetCategory || (motorcycleEntityIds.has(saleVehicle.entityId || '') ? 'motorcycle' : 'car')) === 'motorcycle';

        const handleCardImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
            const file = e.target.files?.[0];
            if (!file) return;
            e.target.value = '';
            setUploadingCardId(saleVehicle.id);
            try {
                const { url } = await uploadSalesImage(`saleVehicles/${saleVehicle.id}`, file);
                const updated: SaleVehicle = {
                    ...saleVehicle,
                    heroImageUrl: url,
                    images: [url, ...(saleVehicle.images || []).filter(i => i !== url)],
                    updatedAt: new Date().toISOString(),
                };
                setSaleVehicles(prev => prev.map(sv => (sv.id === updated.id ? updated : sv)));
                await saveDocument('brooks_saleVehicles', updated);
                toast.success(`Photo updated for ${vehicle.make} ${vehicle.model}`);
            } catch {
                toast.error('Failed to upload vehicle photo');
            } finally {
                setUploadingCardId(null);
            }
        };

        const handleDeleteSaleVehicle = (e: React.MouseEvent) => {
            e.stopPropagation();
            if (!canDeleteSalesStock) return;
            const regLabel = vehicle.registration || vehicle.vin || 'Unregistered';
            setConfirmation({
                isOpen: true,
                title: 'Remove Sales Stock Vehicle',
                message: `Remove "${vehicle.make} ${vehicle.model}" (${regLabel}) from Sales Stock?`,
                type: 'warning',
                confirmText: 'Remove Vehicle',
                onConfirm: async () => {
                    try {
                        await deleteDocument('brooks_saleVehicles', saleVehicle.id);
                        setSaleVehicles(prev => prev.filter(sv => sv.id !== saleVehicle.id));
                        toast.info(`Removed ${vehicle.make} ${vehicle.model} from Sales Stock`);
                    } catch {
                        toast.error('Failed to remove vehicle from Sales Stock');
                    }
                },
            });
        };

        return (
            <div
                key={saleVehicle.id}
                onClick={() => onManageSaleVehicle(saleVehicle)}
                className={`border-2 rounded-xl overflow-hidden shadow-md flex flex-col cursor-pointer transition-all duration-200 ${cardClass}`}
            >
                {/* Hero Image Banner + Front-of-Card Upload */}
                <div className="relative h-48 w-full bg-gradient-to-b from-slate-50 to-slate-100 flex items-center justify-center overflow-hidden border-b border-slate-200">
                    {canDeleteSalesStock && (
                        <button
                            type="button"
                            onClick={handleDeleteSaleVehicle}
                            className="absolute top-2 right-2 z-10 p-1.5 rounded-lg bg-white/90 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 shadow-xs transition cursor-pointer"
                            title="Admin / Super Admin: Remove stock record"
                        >
                            <Trash2 size={14} />
                        </button>
                    )}
                    {visual.imageUrl ? (
                        <img
                            src={visual.imageUrl}
                            alt={`${vehicle.make} ${vehicle.model}`}
                            className="w-full h-full object-contain p-2"
                        />
                    ) : (
                        <div
                            className="w-full h-full flex flex-col items-center justify-center gap-1.5"
                            style={{ background: `linear-gradient(135deg, ${visual.tintHex}18 0%, ${visual.tintHex}35 100%)` }}
                        >
                            {isMoto ? (
                                <Bike size={52} style={{ color: visual.tintHex }} />
                            ) : (
                                <Car size={52} style={{ color: visual.tintHex }} />
                            )}
                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                                {visual.colourLabel || 'No Photo Uploaded'}
                            </span>
                        </div>
                    )}

                    {/* Colour & Source Pill */}
                    {visual.colourLabel && (
                        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/90 backdrop-blur-xs text-[10px] font-bold text-slate-800 shadow-xs border border-slate-200">
                            <span className="w-2.5 h-2.5 rounded-full border border-slate-300" style={{ backgroundColor: visual.tintHex }} />
                            {visual.colourLabel}
                        </span>
                    )}

                    {/* Front-of-Card Quick Photo Upload */}
                    <label
                        onClick={(e) => e.stopPropagation()}
                        className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/80 hover:bg-slate-900 text-white text-[10px] font-bold shadow cursor-pointer backdrop-blur-xs"
                        title="Upload vehicle photo onto card"
                    >
                        {uploadingCardId === saleVehicle.id ? (
                            <Loader2 size={12} className="animate-spin" />
                        ) : (
                            <Camera size={12} />
                        )}
                        <span>{visual.source === 'vehicle' ? 'Change Photo' : 'Upload Photo'}</span>
                        <input type="file" accept="image/*" className="hidden" onChange={handleCardImageUpload} />
                    </label>
                </div>

                <div className="p-4 flex flex-col flex-grow">
                <div className="flex justify-between items-start">
                    <div>
                        <h3 className="font-bold text-lg text-gray-800">{vehicle.make} {vehicle.model}</h3>
                        <p className="font-mono bg-gray-200 px-2 py-0.5 rounded text-sm text-gray-700 inline-block">{vehicle.registration || vehicle.vin || 'UNREGISTERED'}</p>
                    </div>
                    <div className={`text-xs font-bold px-2 py-1 rounded-full flex items-center gap-1 ${isSold ? 'bg-gray-300 text-gray-700' : 'bg-green-100 text-green-800'}`}>
                        {isSold ? <CheckCircle size={14} /> : <Clock size={14} />}
                        {saleVehicle.status}
                    </div>
                </div>
                <div className="mt-4 text-sm text-gray-700 space-y-2 flex-grow">
                    <div className="flex items-center gap-2">
                        <Tag size={14} className="text-gray-500" />
                        <span>List Price: <span className="font-semibold text-lg">{formatCurrency(listPrice)}</span></span>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="font-semibold w-24">Sale Type:</span>
                        <span className={`px-2 py-0.5 text-xs rounded-full ${saleVehicle.saleType === 'Stock' ? 'bg-blue-100 text-blue-800' : 'bg-purple-100 text-purple-800'}`}>
                            {saleVehicle.saleType}
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <User size={14} className="text-gray-500" />
                        <span className="font-semibold w-24">Owner:</span>
                        <button onClick={(e) => { e.stopPropagation(); if (owner) onViewCustomer(owner.id); }} className="hover:underline text-indigo-600">
                            {owner?.forename} {owner?.surname}
                        </button>
                    </div>
                    {isSold && buyer && (
                        <div className="flex items-center gap-2">
                            <User size={14} className="text-gray-500" />
                            <span className="font-semibold w-24">Buyer:</span>
                            <button onClick={(e) => { e.stopPropagation(); onViewCustomer(buyer.id); }} className="hover:underline text-indigo-600">
                                {buyer?.forename} {buyer?.surname}
                            </button>
                        </div>
                    )}
                    {isSold && (() => {
                        const linkedInvoice = (invoices || []).find(inv => (saleVehicle.invoiceId && inv.id === saleVehicle.invoiceId) || (saleVehicle.id && inv.saleVehicleId === saleVehicle.id));
                        const soldPrice = saleVehicle.finalSalePrice || (linkedInvoice ? getInvoiceGrossTotal(linkedInvoice, taxRates, saleVehicle) : 0) || saleVehicle.price || 0;
                        const paymentStatus = linkedInvoice ? getInvoicePaymentStatus(linkedInvoice, soldPrice) : null;
                        return (
                            <div className="space-y-1.5 pt-1.5 mt-1.5 border-t border-gray-100">
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-gray-500 font-medium flex items-center gap-1.5">
                                        <Tag size={14} className="text-gray-400" /> Sold Price:
                                    </span>
                                    <span className="font-bold text-gray-900">{formatCurrency(soldPrice)}</span>
                                </div>
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-gray-500 font-medium">Status:</span>
                                    <div>
                                        {paymentStatus?.isPaid ? (
                                            <span className="px-2 py-0.5 rounded-full font-bold bg-green-100 text-green-800 border border-green-300">
                                                Paid
                                            </span>
                                        ) : paymentStatus?.isPartPaid ? (
                                            <span className="px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                                Part Paid
                                            </span>
                                        ) : linkedInvoice ? (
                                            <span className="px-2 py-0.5 rounded-full font-bold bg-red-100 text-red-800 border border-red-300">
                                                Unpaid
                                            </span>
                                        ) : (
                                            <span className="px-2 py-0.5 rounded-full font-bold bg-gray-100 text-gray-600">
                                                No Invoice
                                            </span>
                                        )}
                                    </div>
                                </div>
                                {linkedInvoice && (
                                    <div className="flex items-center justify-between text-[11px] text-gray-500 font-mono">
                                        <span>Invoice:</span>
                                        <span className="font-semibold text-indigo-700">#{linkedInvoice.id}</span>
                                    </div>
                                )}
                            </div>
                        );
                    })()}
                    {hasActiveCharge && (
                        <div className="flex items-center gap-1.5 text-xs font-bold text-yellow-600 animate-pulse bg-yellow-100 p-2 rounded-lg mt-2">
                            <BatteryCharging size={14} /> ON CHARGE
                        </div>
                    )}
                </div>
                <div className="mt-4 pt-2 border-t flex justify-between items-center">
                    {saleVehicle.keyNumber ? (
                        <div className="flex items-center gap-1 font-bold text-gray-700 bg-gray-200 px-2 py-1 rounded-full text-sm">
                            <KeyRound size={14} />
                            <span>{saleVehicle.keyNumber}</span>
                        </div>
                    ) : <div />}
                    <button className="flex items-center justify-center gap-1.5 py-2 px-4 bg-indigo-100 text-indigo-800 font-semibold rounded-lg hover:bg-indigo-200">
                        <MoreHorizontal size={16} /> Manage Sale
                    </button>
                </div>
                </div>
            </div>
        );
    };

    const renderProspects = () => (
        <div>
            <div className="flex justify-between items-center">
                <h2 className="text-2xl font-bold text-gray-800 mb-2">Prospects ({filteredProspects.length})</h2>
                <div className="flex items-center gap-2">
                    <button onClick={onPrintProspects} className="flex items-center gap-2 py-2 px-4 bg-gray-100 text-gray-700 font-bold rounded-lg border border-gray-300 hover:bg-gray-200">
                        <FileText size={16} /> Print Prospects Report
                    </button>
                    <button onClick={onAddProspect} className="flex items-center gap-2 py-2 px-4 bg-green-600 text-white font-semibold rounded-lg shadow-md hover:bg-green-700">
                        <PlusCircle size={16} /> Add Prospect
                    </button>
                </div>
            </div>
            <div className="bg-white border rounded-lg shadow-sm mt-4">
                <table className="min-w-full text-sm">
                    <thead className="bg-gray-50">
                        <tr>
                            <th className="p-3 text-left font-semibold text-gray-600">Name</th>
                            <th className="p-3 text-left font-semibold text-gray-600">Contact</th>
                            <th className="p-3 text-left font-semibold text-gray-600 text-center">Score</th>
                            <th className="p-3 text-left font-semibold text-gray-600">Desired Vehicle</th>
                            <th className="p-3 text-left font-semibold text-gray-600">Linked Vehicle</th>
                            <th className="p-3 text-left font-semibold text-gray-600">Status / Customer</th>
                            <th className="p-3"></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {filteredProspects.map(prospect => {
                            const linkedSale = saleVehicles.find(sv => sv.id === prospect.linkedSaleVehicleId);
                            const linkedVehicle = linkedSale ? vehiclesById.get(linkedSale.vehicleId) : null;
                            const linkedCustomer = prospect.customerId ? customersById.get(prospect.customerId) : null;

                            let statusColor = 'bg-blue-100 text-blue-800';
                            if (prospect.status === 'Converted') statusColor = 'bg-green-100 text-green-800';
                            else if (prospect.status === 'Archived') statusColor = 'bg-gray-100 text-gray-700';

                            return (
                                <tr key={prospect.id} className="hover:bg-gray-50">
                                    <td className="p-3 font-semibold">{prospect.name}</td>
                                    <td className="p-3">{prospect.phone}<br />{prospect.email}</td>
                                    <td className="p-3 text-center">
                                        <div className={`inline-block px-2 py-1 rounded font-bold text-xs ${(prospect.prospectingScore || 0) >= 70 ? 'bg-green-100 text-green-800' :
                                            (prospect.prospectingScore || 0) >= 40 ? 'bg-orange-100 text-orange-800' :
                                                'bg-gray-100 text-gray-600'
                                            }`}>
                                            {prospect.prospectingScore || 0}%
                                        </div>
                                    </td>
                                    <td className="p-3">{prospect.desiredVehicle}</td>
                                    <td className="p-3">
                                        {linkedVehicle ? (
                                            <button onClick={() => onManageSaleVehicle(linkedSale!)} className="text-indigo-600 hover:underline font-mono">
                                                {linkedVehicle.registration}
                                            </button>
                                        ) : (
                                            <span className="text-gray-400">Not linked</span>
                                        )}
                                    </td>
                                    <td className="p-3 align-top">
                                        <div className="flex flex-col gap-2">
                                            <span className={`px-2 py-0.5 text-xs font-semibold rounded-full self-start ${statusColor}`}>{prospect.status}</span>
                                            {linkedCustomer && (
                                                <button onClick={() => onViewCustomer(linkedCustomer.id)} className="text-xs text-indigo-600 hover:underline text-left flex items-center gap-1">
                                                    <UserCheck size={14} /> {getCustomerDisplayName(linkedCustomer)}
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                    <td className="p-3 align-top">
                                        <button onClick={() => onEditProspect(prospect)} className="p-1.5 text-indigo-600 hover:bg-indigo-100 rounded-full">
                                            <Edit size={16} />
                                        </button>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
                {filteredProspects.length === 0 && <p className="text-center p-8 text-gray-500">No prospects found.</p>}
            </div>
        </div>
    );

    return (
        <div className="w-full h-full overflow-y-auto p-6 space-y-6">
            <header className="flex justify-between items-center mb-6 flex-shrink-0">
                <h2 className="text-2xl font-bold text-gray-800">
                    {categoryFilter === 'motorcycle' ? 'Motorcycle Sales' : categoryFilter === 'car' ? 'Car Sales' : 'Vehicle Sales'}
                </h2>
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                    <input
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        placeholder="Search sales & prospects..."
                        className="w-64 p-2 pl-9 border rounded-lg"
                    />
                    {searchTerm && (
                        <button onClick={() => setSearchTerm('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                            <X size={16} />
                        </button>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button onClick={() => setIsCatalogOpen(true)} className="flex items-center gap-2 py-2 px-4 bg-white text-amber-800 border border-amber-300 font-semibold rounded-lg shadow-xs hover:bg-amber-50 cursor-pointer">
                        <Layers size={16} /> Model Catalogue
                    </button>
                    <button onClick={() => setBrochureModalState({ isOpen: true, prospect: null })} className="flex items-center gap-2 py-2 px-4 bg-white text-indigo-700 border border-indigo-200 font-semibold rounded-lg shadow-xs hover:bg-indigo-50 cursor-pointer">
                        <BookOpen size={16} /> Brochures
                    </button>
                    <button onClick={onGenerateReport} className="flex items-center gap-2 py-2 px-4 bg-gray-600 text-white font-semibold rounded-lg shadow-md hover:bg-gray-700">
                        <FileText size={16} /> Generate Sales Report
                    </button>
                    <button onClick={onAddSaleVehicle} className="flex items-center gap-2 py-2 px-4 bg-indigo-600 text-white font-semibold rounded-lg shadow-md hover:bg-indigo-700">
                        <PlusCircle size={16} /> Add Vehicle for Sale
                    </button>
                </div>
            </header>

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-1 p-1 bg-gray-200 rounded-lg self-start">
                    <button onClick={() => setActiveTab('crm')} className={`px-4 py-2 text-sm font-semibold rounded-lg transition flex items-center gap-1.5 ${activeTab === 'crm' ? 'bg-white shadow text-indigo-700' : 'text-gray-600'}`}>
                        <TrendingUp size={15} />
                        CRM Pipeline ({filteredProspects.filter(p => (p.pipelineStage || 'Enquiry') !== 'Won' && (p.pipelineStage || 'Enquiry') !== 'Lost').length})
                    </button>
                    <button onClick={() => setActiveTab('testRides')} className={`px-4 py-2 text-sm font-semibold rounded-lg transition flex items-center gap-1.5 ${activeTab === 'testRides' ? 'bg-white shadow text-indigo-700' : 'text-gray-600'}`}>
                        <ShieldCheck size={15} />
                        {categoryFilter === 'motorcycle' ? 'Test Rides' : categoryFilter === 'car' ? 'Test Drives' : 'Test Drives / Rides'} ({filteredTestRides.length})
                    </button>
                    <button onClick={() => setActiveTab('forSale')} className={`px-4 py-2 text-sm font-semibold rounded-lg transition ${activeTab === 'forSale' ? 'bg-white shadow text-indigo-700' : 'text-gray-600'}`}>Vehicles ({forSaleVehicles.length + soldVehicles.length})</button>
                    <button onClick={() => setActiveTab('prospects')} className={`px-4 py-2 text-sm font-semibold rounded-lg transition ${activeTab === 'prospects' ? 'bg-white shadow text-indigo-700' : 'text-gray-600'}`}>Prospects Table ({filteredProspects.length})</button>
                </div>

                {/* Division-Scoped Entity Filter (Cars never see Motorcycles; Motorcycles never see Cars) */}
                <div className="flex flex-wrap items-center gap-2">
                    <select
                        value={salesEntityFilter}
                        onChange={(e) => setSalesEntityFilter(e.target.value)}
                        className="px-3 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-bold text-gray-700"
                    >
                        <option value="all">
                            {categoryFilter === 'motorcycle' ? 'All Motorcycle Entities' : categoryFilter === 'car' ? 'All Car Sales Entities' : 'All Sales Entities'}
                        </option>
                        {businessEntities
                            .filter(ent => {
                                if (categoryFilter === 'motorcycle') return motorcycleEntityIds.has(ent.id);
                                if (categoryFilter === 'car') return !motorcycleEntityIds.has(ent.id);
                                return true;
                            })
                            .map(ent => (
                                <option key={ent.id} value={ent.id}>{ent.name}</option>
                            ))}
                    </select>
                    {defaultCategory === 'all' && (
                        <div className="flex bg-gray-200 p-0.5 rounded-lg text-xs font-bold">
                            {(['all', 'car', 'motorcycle'] as const).map(cat => (
                                <button
                                    key={cat}
                                    type="button"
                                    onClick={() => setCategoryFilter(cat)}
                                    className={`px-2.5 py-1 rounded-md transition cursor-pointer ${categoryFilter === cat ? 'bg-white text-indigo-700 shadow-xs' : 'text-gray-600'
                                        }`}
                                >
                                    {cat === 'all' ? 'All Types' : cat === 'car' ? 'Cars' : 'Motorcycles'}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {activeTab === 'crm' && (
                <SalesCrmPipeline
                    prospects={filteredProspects}
                    saleVehicles={entityScopedSaleVehicles}
                    vehiclesById={vehiclesById}
                    customersById={customersById}
                    businessEntities={businessEntities}
                    onAddProspect={onAddProspect}
                    onEditProspect={onEditProspect}
                    onAdvanceStage={handleAdvanceStage}
                    onUpdateInterest={handleUpdateInterest}
                    onUpdateProspect={handleUpdateProspect}
                    currentUserId={currentUser?.id}
                    currentUserName={currentUser?.name || 'Staff'}
                    onManageSaleVehicle={onManageSaleVehicle}
                    onViewCustomer={onViewCustomer}
                    onSendBrochure={(p) => setBrochureModalState({ isOpen: true, prospect: p })}
                    onSendMessage={(p, channel) => setMessageModalState({ isOpen: true, prospect: p, channel })}
                    onBookTestRide={(p) => setTestRideModalState({ isOpen: true, booking: null, prospect: p })}
                />
            )}

            {activeTab === 'testRides' && (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-xl font-bold text-gray-800">
                                {categoryFilter === 'motorcycle' ? 'Test Rides & Liability Waivers' : 'Test Drives / Rides & Liability Waivers'} ({filteredTestRides.length})
                            </h2>
                            <p className="text-xs text-gray-500">
                                Capture driving licence (front &amp; back), DVLA check code, e-signed damage excess waiver, and vehicle check-out/return.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setTestRideModalState({ isOpen: true, booking: null, prospect: null })}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                        >
                            <PlusCircle size={15} />
                            <span>{categoryFilter === 'motorcycle' ? 'Book Test Ride' : 'Book Test Drive / Ride'}</span>
                        </button>
                    </div>

                    {filteredTestRides.length === 0 ? (
                        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500 text-sm">
                            No test drives or rides booked yet. Click <strong>Book Test Drive / Ride</strong> to schedule one and capture driving licence &amp; waiver.
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {filteredTestRides.map(tr => (
                                <div
                                    key={tr.id}
                                    onClick={() => setTestRideModalState({ isOpen: true, booking: tr, prospect: null })}
                                    className="bg-white border-2 border-slate-200 hover:border-indigo-400 rounded-2xl p-4 shadow-xs cursor-pointer transition space-y-2.5"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <div className="font-black text-slate-900 text-sm flex items-center gap-1.5">
                                                {tr.assetCategory === 'motorcycle' ? <Bike size={15} className="text-amber-600" /> : <Car size={15} className="text-indigo-600" />}
                                                {tr.customerName}
                                            </div>
                                            <div className="text-xs font-semibold text-slate-700 mt-0.5">
                                                {tr.vehicleLabel} {tr.registration ? `(${tr.registration})` : ''}
                                            </div>
                                        </div>
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${tr.status === 'Checked Out'
                                            ? 'bg-indigo-100 text-indigo-800 border-indigo-200'
                                            : tr.status === 'Returned'
                                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                : 'bg-amber-100 text-amber-800 border-amber-200'
                                            }`}>
                                            {tr.status}
                                        </span>
                                    </div>
                                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-3">
                                        <span>{tr.scheduledDate} • {tr.scheduledTime}</span>
                                        <span>Excess: <strong>{formatCurrency(tr.insuranceExcessAmount)}</strong></span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                                        <span className={`px-2 py-0.5 rounded-full ${tr.licenceFrontUrl && tr.licenceBackUrl ? 'bg-emerald-50 text-emerald-700' : tr.licencePurgedAt ? 'bg-slate-100 text-slate-600' : 'bg-rose-50 text-rose-700'}`}>
                                            {tr.licencePurgedAt ? 'Licence Purged (GDPR)' : tr.licenceFrontUrl && tr.licenceBackUrl ? 'Licence Front+Back OK' : 'Licence Missing'}
                                        </span>
                                        <span className={`px-2 py-0.5 rounded-full ${tr.waiverSignedAt ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                                            {tr.waiverSignedAt ? 'Waiver Signed' : 'Waiver Pending'}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    <TestRideCalendar
                        bookings={filteredTestRides}
                        isMotorcycle={categoryFilter === 'motorcycle'}
                        onSelectBooking={(tr) => setTestRideModalState({ isOpen: true, booking: tr, prospect: null })}
                        onCreateAtSlot={(dateStr, timeStr) => setTestRideModalState({ isOpen: true, booking: null, prospect: null, initialDate: dateStr, initialTime: timeStr })}
                    />
                </div>
            )}

            {activeTab === 'forSale' && (
                <>
                    <div>
                        <h2 className="text-2xl font-bold text-gray-800 mb-2">For Sale ({forSaleVehicles.length})</h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                            {forSaleVehicles.length > 0 ? (
                                forSaleVehicles.map(renderVehicleCard)
                            ) : (
                                <div className="col-span-full text-center text-gray-500 p-8 bg-gray-50 rounded-lg">No vehicles currently for sale.</div>
                            )}
                        </div>
                    </div>
                    <div>
                        <h2 className="text-2xl font-bold text-gray-800 mb-2">Sold ({soldVehicles.length})</h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                            {soldVehicles.length > 0 ? (
                                soldVehicles.map(renderVehicleCard)
                            ) : (
                                <div className="col-span-full text-center text-gray-500 p-8 bg-gray-50 rounded-lg">No vehicles have been marked as sold yet.</div>
                            )}
                        </div>
                    </div>
                </>
            )}

            {activeTab === 'prospects' && renderProspects()}

            <SalesCatalogModal
                isOpen={isCatalogOpen}
                onClose={() => setIsCatalogOpen(false)}
                defaultCategory={categoryFilter}
                entity={entity}
                onCatalogUpdated={(next) => setSalesCatalog(next)}
            />

            <SalesBrochureModal
                isOpen={brochureModalState.isOpen}
                onClose={() => setBrochureModalState({ isOpen: false, prospect: null })}
                prospect={brochureModalState.prospect}
                entity={businessEntities.find(e => e.id === (brochureModalState.prospect?.entityId || (salesEntityFilter !== 'all' ? salesEntityFilter : entity?.id))) || entity}
                onBrochuresSent={handleBrochuresSent}
            />

            <SalesMessageModal
                isOpen={messageModalState.isOpen}
                onClose={() => setMessageModalState({ isOpen: false, prospect: null, channel: 'whatsapp' })}
                prospect={messageModalState.prospect}
                initialChannel={messageModalState.channel}
                entity={businessEntities.find(e => e.id === (messageModalState.prospect?.entityId || (salesEntityFilter !== 'all' ? salesEntityFilter : entity?.id))) || entity}
                onMessageLogged={handleMessageLogged}
            />

            <TestRideModal
                isOpen={testRideModalState.isOpen}
                onClose={() => setTestRideModalState({ isOpen: false, booking: null, prospect: null })}
                booking={testRideModalState.booking}
                prospect={testRideModalState.prospect}
                entity={businessEntities.find(e => e.id === (testRideModalState.prospect?.entityId || (salesEntityFilter !== 'all' ? salesEntityFilter : entity?.id))) || entity}
                defaultCategory={categoryFilter === 'car' ? 'car' : 'motorcycle'}
                lockCategory={categoryFilter !== 'all'}
                initialDate={testRideModalState.initialDate}
                initialTime={testRideModalState.initialTime}
                saleVehicles={saleVehicles}
                vehicles={vehicles}
                onSaved={(list, saved) => {
                    setTestRides(list);
                    if (saved.leadId) {
                        const lead = prospects.find(p => p.id === saved.leadId);
                        if (lead && (lead.pipelineStage === 'Enquiry' || !lead.pipelineStage)) {
                            handleAdvanceStage(lead, 'Test Drive / Ride Booked');
                        }
                    }
                }}
            />
        </div>
    );
};

export default SalesView;
