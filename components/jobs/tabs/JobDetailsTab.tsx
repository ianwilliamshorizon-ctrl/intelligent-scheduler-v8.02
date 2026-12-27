import { cloudSpeechSynthesis, CloudSpeechSynthesisUtterance } from '../../../core/utils/cloudSpeech';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import * as T from '../../../types';
import { Car, User, KeyRound, Edit, Phone, Mail, MapPin, Building, Briefcase, Expand, ImageIcon, X, Gauge, Info, Wrench, DollarSign, Printer, CheckCircle, Volume2, Truck, Plus, UserPlus, RefreshCw, UserCheck, PauseCircle, PlayCircle } from 'lucide-react';
import { HoverInfo } from '../../shared/HoverInfo';
import SpeechToTextButton from '../../shared/SpeechToTextButton';
import LiveAssistant from '../../LiveAssistant';
import { usePrint } from '../../../core/hooks/usePrint';
import { formatCurrency } from '../../../core/utils/formatUtils';
import { formatDate } from '../../../core/utils/dateUtils';
import { findBestVoice, prepareTextForSpeech } from '../../../core/utils/speechUtils';
import { useApp } from '../../../core/state/AppContext';
import { useData } from '../../../core/state/DataContext';
import SearchableSelect from '../../SearchableSelect';
import { getWheelbaseAlertInfo } from '../../../core/utils/vehicleUtils';
import CustomerFormModal from '../../CustomerFormModal';

interface TabSectionProps {
    title: string;
    icon: React.ElementType;
    children: React.ReactNode;
    action?: React.ReactNode;
}

const TabSection: React.FC<TabSectionProps> = ({ title, icon: Icon, children, action }) => (
    <div className="border rounded-lg bg-white shadow-sm">
        <h3 className="text-md font-bold p-3 flex justify-between items-center bg-gray-50 rounded-t-lg">
            <span className="flex items-center gap-2"><Icon size={16}/> {title}</span>
            {action && <span>{action}</span>}
        </h3>
        <div className="p-3 text-sm space-y-2">{children}</div>
    </div>
);

interface JobDetailsTabProps {
    editableJob: T.Job;
    vehicle?: T.Vehicle;
    customer?: T.Customer;
    isReadOnly: boolean;
    purchaseOrders: T.PurchaseOrder[];
    onOpenPurchaseOrder: (po: T.PurchaseOrder) => void;
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
    onViewCustomer: (customerId: string) => void;
    onViewVehicle: (vehicleId: string) => void;
    allJobs: T.Job[];
    onUpdateLinkedJob: (jobId: string, updates: Partial<T.Job>) => void;
    onAssignCustomer?: (customerId: string) => void;
    onAddNewCustomer?: () => void;
}

const JobDetailsTab: React.FC<JobDetailsTabProps> = ({ 
    editableJob, vehicle, customer, isReadOnly, purchaseOrders, onOpenPurchaseOrder, onChange, onViewCustomer, onViewVehicle, allJobs, onUpdateLinkedJob,
    onAssignCustomer, onAddNewCustomer
}) => {
    const { saleVehicles, vehicles: allVehicles, inquiries, customers, setCustomers, saveRecord, setJobs, vehicles, setVehicles } = useData();
    const { preferredVoiceName } = useApp();
    const activeUtterance = useRef<SpeechSynthesisUtterance | CloudSpeechSynthesisUtterance | null>(null);
    const [isNotesModalOpen, setIsNotesModalOpen] = useState(false);
    const [isAssistantOpen, setIsAssistantOpen] = useState(false);
    const [hasDeposit, setHasDeposit] = useState(!!editableJob.depositAmount);
    const [isChangingCustomer, setIsChangingCustomer] = useState(false);
    const [selectedCustomerId, setSelectedCustomerId] = useState('');
    const [isLocalCustomerModalOpen, setIsLocalCustomerModalOpen] = useState(false);

    const vehicleOwner = useMemo(() => {
        if (!vehicle?.customerId) return null;
        return (customers || []).find(c => c.id === vehicle.customerId) || null;
    }, [vehicle?.customerId, customers]);

    const handleSelectCustomer = async (newCustomerId: string) => {
        if (!newCustomerId) return;
        if (onAssignCustomer) {
            onAssignCustomer(newCustomerId);
        } else {
            onChange({ target: { name: 'customerId', value: newCustomerId } } as any);
            if (editableJob?.id) {
                const updated = { ...editableJob, customerId: newCustomerId };
                await saveRecord('jobs', updated);
                if (setJobs) setJobs((prev: T.Job[]) => (Array.isArray(prev) ? prev : []).map(j => j.id === updated.id ? updated : j));
            }
        }
        setIsChangingCustomer(false);
    };
    
    const printComponent = usePrint();

    const handlePrintReceipt = () => {
        const businessEntity = editableJob.entityId ? (allJobs as any)._businessEntities?.find((e: any) => e.id === editableJob.entityId) : null;
        // Wait, allJobs is T.Job[]. I need access to business entities.
        // I'll assume for now I can pass what I need or find it.
    };
    
    const handleNotesSave = (newNotes: string) => {
        onChange({ target: { name: 'notes', value: newNotes } } as React.ChangeEvent<HTMLTextAreaElement>);
        setIsNotesModalOpen(false);
    };

    const handleAddNoteFromAssistant = (note: string) => {
        const newNotes = `${editableJob.notes || ''}\n\n--- Assistant Note ---\n${note}`;
        onChange({ target: { name: 'notes', value: newNotes } } as React.ChangeEvent<HTMLTextAreaElement>);
    };

    const jobPOs = useMemo(() => {
        const poIds = editableJob.purchaseOrderIds || [];
        return purchaseOrders.filter(po => poIds.includes(po.id) || po.jobId === editableJob.id);
    }, [editableJob.purchaseOrderIds, editableJob.id, purchaseOrders]);
    
    const linkedInquiry = (inquiries || []).find(i => (editableJob.id && i.linkedJobId === editableJob.id) || (customer?.id && i.linkedCustomerId === customer.id));
    const customerInfoData = customer ? {
        phone: customer.phone || customer.mobile || linkedInquiry?.fromPhone || 'N/A',
        email: customer.email || linkedInquiry?.fromEmail || 'N/A',
        address: `${customer.addressLine1 || linkedInquiry?.addressLine1 || ''}${customer.city || linkedInquiry?.city ? `, ${customer.city || linkedInquiry?.city}` : ''}${customer.postcode || linkedInquiry?.postcode ? `, ${customer.postcode || linkedInquiry?.postcode}` : ''}`.replace(/^[\s,]+|[\s,]+$/g, '').trim() || 'N/A',
        company: customer.companyName || 'N/A',
    } : (linkedInquiry ? {
        phone: linkedInquiry.fromPhone || 'N/A',
        email: linkedInquiry.fromEmail || 'N/A',
        address: `${linkedInquiry.addressLine1 || ''}${linkedInquiry.city ? `, ${linkedInquiry.city}` : ''}${linkedInquiry.postcode ? `, ${linkedInquiry.postcode}` : ''}`.replace(/^[\s,]+|[\s,]+$/g, '').trim() || 'N/A',
        company: 'N/A',
    } : {});

    const vehicleInfoData = vehicle ? {
        type: `${vehicle.year || ''} ${vehicle.make || ''} ${vehicle.model || ''}`.trim() || 'N/A',
        colour: vehicle.colour || 'N/A',
        wheelbase: vehicle.wheelbaseType || 'N/A',
        'Year of Manufacture': vehicle.manufactureDate || 'N/A',
        vin: vehicle.vin || 'N/A',
        motDue: vehicle.nextMotDate || 'N/A',
    } : {};

    const linkedMotJob = useMemo(() => {
        if (!editableJob.associatedJobId) return null;
        return (allJobs || []).find(j => j.id === editableJob.associatedJobId);
    }, [allJobs, editableJob.associatedJobId]);


    const [voices, setVoices] = useState<any[]>([]);

    useEffect(() => {
        const loadVoices = () => {
            const availableVoices = cloudSpeechSynthesis.getVoices();
            if (availableVoices.length > 0) setVoices(availableVoices);
        };
        loadVoices();
        cloudSpeechSynthesis.onvoiceschanged = loadVoices;
        return () => { cloudSpeechSynthesis.onvoiceschanged = null; };
    }, []);

    const handleSpeak = (text: string) => {
        cloudSpeechSynthesis.cancel();
        if (!text) return;

        const plainText = prepareTextForSpeech(text);
        if (!plainText) return;

        const selectedVoice = findBestVoice(voices, { 
            gender: 'female', 
            lang: 'en-GB',
            preferredVoiceName 
        });

        setTimeout(() => {
            const utterance = new CloudSpeechSynthesisUtterance(plainText);
            activeUtterance.current = utterance;
            if (selectedVoice) utterance.voice = selectedVoice;
            utterance.lang = 'en-GB';
            utterance.pitch = 0.95;
            utterance.rate = 1.0;
            utterance.volume = 1.0;
            
            utterance.onend = () => { activeUtterance.current = null; };
            utterance.onerror = () => { activeUtterance.current = null; };

            cloudSpeechSynthesis.speak(utterance);
        }, 100);
    };

    return (
        <div className="space-y-4 pb-10">
             {(() => {
                const pausedSegments = (editableJob.segments || []).filter(s => s.status === 'Paused');
                const isJobPaused = editableJob.status === 'Paused' || pausedSegments.length > 0;
                if (!isJobPaused) return null;
                const activePauseReason =
                    editableJob.pauseReason ||
                    pausedSegments.find(s => s.pauseReason)?.pauseReason ||
                    '';
                const pausedAt = editableJob.pausedAt || pausedSegments.find(s => s.pausedAt)?.pausedAt;

                const handleResumeFromFrontPage = async () => {
                    const updatedSegments = (editableJob.segments || []).map(s =>
                        s.status === 'Paused'
                            ? { ...s, status: (s.allocatedLift ? 'In Progress' : 'Allocated') as T.JobSegment['status'], pauseReason: undefined, pausedAt: undefined }
                            : s
                    );
                    const nextStatus: T.Job['status'] = updatedSegments.some(s => s.status === 'In Progress')
                        ? 'In Progress'
                        : 'Allocated';
                    onChange({ target: { name: 'status', value: nextStatus } } as any);
                    onChange({ target: { name: 'pauseReason', value: '' } } as any);
                    onChange({ target: { name: 'segments', value: updatedSegments } } as any);
                    if (editableJob?.id) {
                        const updated: T.Job = {
                            ...editableJob,
                            status: nextStatus,
                            segments: updatedSegments,
                            pauseReason: undefined,
                            pausedAt: undefined,
                        };
                        await saveRecord('jobs', updated);
                        if (setJobs) setJobs((prev: T.Job[]) => (Array.isArray(prev) ? prev : []).map(j => j.id === updated.id ? updated : j));
                    }
                };

                return (
                    <div className="p-4 rounded-xl border-2 border-rose-300 bg-rose-50/90 shadow-sm space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-rose-900">
                                <PauseCircle size={20} className="text-rose-600 animate-pulse" />
                                <span className="font-black uppercase tracking-wider text-sm">Job Paused</span>
                                {pausedAt && (
                                    <span className="text-[11px] font-semibold text-rose-700 bg-white/80 px-2 py-0.5 rounded border border-rose-200">
                                        {new Date(pausedAt).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}
                                    </span>
                                )}
                            </div>
                            {!isReadOnly && (
                                <button
                                    type="button"
                                    onClick={handleResumeFromFrontPage}
                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider rounded-lg shadow-sm transition-all active:scale-95"
                                >
                                    <PlayCircle size={14} /> Resume Job
                                </button>
                            )}
                        </div>
                        <div>
                            <label className="block text-[10px] font-black uppercase tracking-wider text-rose-800 mb-1">
                                Reason for Pause
                            </label>
                            {isReadOnly ? (
                                <p className="text-sm font-semibold text-rose-950 bg-white/80 p-2 rounded border border-rose-200">
                                    {activePauseReason || 'No pause reason recorded.'}
                                </p>
                            ) : (
                                <input
                                    type="text"
                                    name="pauseReason"
                                    value={activePauseReason}
                                    onChange={onChange}
                                    placeholder="Enter reason for pause (e.g. Awaiting Parts, Customer Authorisation)..."
                                    className="w-full p-2 border border-rose-300 rounded-lg bg-white text-sm font-semibold text-rose-950 focus:ring-2 focus:ring-rose-500 outline-none"
                                />
                            )}
                        </div>
                    </div>
                );
             })()}
             <TabSection title="Job Description" icon={Briefcase}>
                {isReadOnly ? (
                    <p className="text-sm text-gray-800 whitespace-pre-wrap">{editableJob.description || 'No description provided.'}</p>
                ) : (
                    <textarea
                        name="description"
                        value={editableJob.description || ''}
                        onChange={onChange}
                        rows={3}
                        className="w-full p-2 border rounded bg-white text-sm focus:ring-1 focus:ring-indigo-500 outline-none resize-y"
                        placeholder="Describe work required..."
                    />
                )}
            </TabSection>

             <TabSection title="Key Details" icon={KeyRound}>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    <div className="flex items-center gap-2"><KeyRound size={14} className="text-gray-500"/><strong>Key #:</strong> 
                        {isReadOnly ? (
                            <span className="font-semibold">{editableJob.keyNumber || 'N/A'}</span>
                        ) : (
                            <input type="text" name="keyNumber" value={editableJob.keyNumber || ''} onChange={onChange} className="p-1 border rounded bg-white text-sm w-full" />
                        )}
                    </div>
                     <div className="flex items-center gap-2"><Gauge size={14} className="text-gray-500"/><strong>Mileage:</strong> 
                        {isReadOnly ? (
                            <span className="font-semibold">
                                {editableJob.mileage ? `${Number(editableJob.mileage).toLocaleString()} mi` : 'N/A'}
                            </span>
                        ) : (
                            <input type="text" name="mileage" value={editableJob.mileage || ''} onChange={onChange} className="p-1 border rounded bg-white text-sm w-full" />
                        )}
                    </div>
                </div>
            </TabSection>

            <TabSection 
                title="Customer" 
                icon={User}
                action={
                    customer ? (
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setIsChangingCustomer(!isChangingCustomer)}
                                className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold cursor-pointer"
                            >
                                {isChangingCustomer ? 'Cancel' : 'Change'}
                            </button>
                            <HoverInfo title="Customer Info" data={customerInfoData}>
                                <Info size={14} className="text-gray-400 cursor-pointer" />
                            </HoverInfo>
                        </div>
                    ) : (
                        <span className="text-[11px] font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            Unassigned
                        </span>
                    )
                }
            >
                {customer && !isChangingCustomer ? (
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="font-bold text-base text-gray-900">{customer.forename} {customer.surname}</p>
                                {customer.companyName && (
                                    <p className="text-xs font-semibold text-gray-500">{customer.companyName}</p>
                                )}
                            </div>
                            <button 
                                type="button" 
                                onClick={() => onViewCustomer(customer.id)} 
                                className="text-xs bg-white border border-gray-300 px-2.5 py-1 rounded-lg hover:bg-gray-50 font-semibold shadow-xs transition"
                            >
                                View Profile
                            </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs text-gray-600 pt-1 border-t border-gray-100">
                            {(customer.mobile || customer.phone) && (
                                <div className="flex items-center gap-1.5 truncate">
                                    <Phone size={12} className="text-gray-400 shrink-0" />
                                    <span className="truncate">{customer.mobile || customer.phone}</span>
                                </div>
                            )}
                            {customer.email && (
                                <div className="flex items-center gap-1.5 truncate">
                                    <Mail size={12} className="text-gray-400 shrink-0" />
                                    <span className="truncate">{customer.email}</span>
                                </div>
                            )}
                        </div>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {!customer && (
                            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                                <span className="font-bold block">No customer record linked to this job.</span>
                                <span>Assign an existing customer below or create a new profile.</span>
                            </div>
                        )}

                        {/* Quick link: Vehicle Registered Owner */}
                        {vehicleOwner && vehicleOwner.id !== customer?.id && (
                            <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between text-xs">
                                <div>
                                    <span className="font-bold text-blue-900 block">Vehicle Registered Owner:</span>
                                    <span className="text-blue-700">{vehicleOwner.forename} {vehicleOwner.surname} {vehicleOwner.phone || vehicleOwner.email ? `(${vehicleOwner.phone || vehicleOwner.email})` : ''}</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => handleSelectCustomer(vehicleOwner.id)}
                                    className="px-2.5 py-1 bg-blue-600 text-white font-bold rounded hover:bg-blue-700 transition flex items-center gap-1 shrink-0 cursor-pointer"
                                >
                                    <UserCheck size={12} /> Link Owner
                                </button>
                            </div>
                        )}

                        {/* Quick link: Linked Inquiry */}
                        {linkedInquiry && !customer && (linkedInquiry.fromName || linkedInquiry.fromEmail) && (
                            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs">
                                <div>
                                    <span className="font-bold text-emerald-900 block">Linked Inquiry Contact:</span>
                                    <span className="text-emerald-700">{linkedInquiry.fromName || 'Inquiry Contact'} {linkedInquiry.fromEmail ? `(${linkedInquiry.fromEmail})` : ''}</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (onAddNewCustomer) {
                                            onAddNewCustomer();
                                        } else {
                                            setIsLocalCustomerModalOpen(true);
                                        }
                                    }}
                                    className="px-2.5 py-1 bg-emerald-600 text-white font-bold rounded hover:bg-emerald-700 transition flex items-center gap-1 shrink-0 cursor-pointer"
                                >
                                    <UserPlus size={12} /> Create from Inquiry
                                </button>
                            </div>
                        )}

                        {/* Search & Assign existing customer */}
                        <div>
                            <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">
                                Search Existing Customer
                            </label>
                            <SearchableSelect
                                options={(customers || []).map(c => ({
                                    value: c.id,
                                    label: `${c.forename} ${c.surname}${c.companyName ? ` (${c.companyName})` : ''}${c.phone || c.mobile ? ` - ${c.phone || c.mobile}` : ''}${c.email ? ` - ${c.email}` : ''}${c.postcode ? ` [${c.postcode}]` : ''}`
                                }))}
                                value={selectedCustomerId}
                                onChange={(val) => {
                                    setSelectedCustomerId(val);
                                    if (val) handleSelectCustomer(val);
                                }}
                                placeholder="Type name, phone, email, or postcode..."
                            />
                        </div>

                        {/* Or create new customer */}
                        <div className="pt-2 border-t border-gray-200 flex items-center justify-between">
                            <span className="text-xs text-gray-500">Need a new customer record?</span>
                            <button
                                type="button"
                                onClick={() => {
                                    if (onAddNewCustomer) {
                                        onAddNewCustomer();
                                    } else {
                                        setIsLocalCustomerModalOpen(true);
                                    }
                                }}
                                className="px-3 py-1.5 bg-indigo-600 text-white font-bold text-xs rounded-lg hover:bg-indigo-700 flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                            >
                                <Plus size={14} /> Add New Customer
                            </button>
                        </div>
                    </div>
                )}
            </TabSection>
            
            {vehicle && (
                <TabSection 
                    title="Vehicle" 
                    icon={Car}
                    action={
                        <HoverInfo title="Vehicle Info" data={vehicleInfoData}>
                             <Info size={14} className="text-gray-400 cursor-pointer" />
                        </HoverInfo>
                    }
                >
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <div>
                                <div className="mb-1 flex items-center gap-1.5 flex-wrap">
                                    <span className="bg-yellow-400 text-black px-2 py-0.5 rounded font-mono font-bold text-sm border border-black inline-block uppercase tracking-wide">
                                        {vehicle.registration}
                                    </span>
                                    {(() => {
                                        const wb = getWheelbaseAlertInfo(vehicle.wheelbaseType);
                                        if (!wb) return null;
                                        return (
                                            <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded border ${wb.badgeClass}`}>
                                                {wb.label}
                                            </span>
                                        );
                                    })()}
                                </div>
                                <p className="text-gray-600 text-xs font-semibold">{vehicle.make} {vehicle.model}</p>
                            </div>
                            <button type="button" onClick={() => onViewVehicle(vehicle.id)} className="text-xs bg-white border border-gray-300 px-2 py-1 rounded hover:bg-gray-100 font-semibold shadow-sm">View Specs</button>
                        </div>

                        {/* Lift Restriction Warning */}
                        {(() => {
                            const wb = getWheelbaseAlertInfo(vehicle.wheelbaseType);
                            if (!wb || !wb.isAlert) return null;
                            return (
                                <div className={`p-2.5 rounded-lg border flex items-center gap-2 text-xs ${wb.bannerClass}`}>
                                    <span className="text-base">⚠️</span>
                                    <div>
                                        <strong className="uppercase tracking-wide">{wb.fullLabel}:</strong> {wb.warningMessage}
                                    </div>
                                </div>
                            );
                        })()}
                    </div>
                </TabSection>
            )}

            <TabSection title="Purchase Orders" icon={Briefcase}>
                <div className="space-y-3">
                    {jobPOs.length > 0 ? (
                        <div className="space-y-1">
                            {jobPOs.map(po => (
                                <div key={po.id} onClick={() => onOpenPurchaseOrder(po)} className="flex items-center justify-between p-2 rounded-lg bg-gray-50 border border-gray-200 hover:border-indigo-400 cursor-pointer group transition-all">
                                    <div className="flex flex-col">
                                        <span className="font-mono font-bold text-indigo-700 text-xs flex items-center gap-1 group-hover:text-indigo-800">
                                            #{po.id}
                                            <Wrench size={10} className="hidden group-hover:block" />
                                        </span>
                                        <span className="text-[10px] text-gray-500 font-medium">
                                            Supplier {po.supplierId || 'N/A'}
                                            {po.expectedDeliveryDate && (
                                                <span className="ml-1 text-indigo-600 font-semibold">• Due: {po.expectedDeliveryDate}</span>
                                            )}
                                        </span>
                                    </div>
                                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                        po.status === 'Received' ? 'bg-green-100 text-green-700' :
                                        po.status === 'Ordered' ? 'bg-blue-100 text-blue-700' :
                                        po.status === 'Draft' ? 'bg-gray-100 text-gray-700' :
                                        'bg-yellow-100 text-yellow-700'
                                    }`}>
                                        {po.status}
                                    </span>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="text-center py-4 text-gray-400 italic text-xs border-2 border-dashed border-gray-100 rounded-lg">
                            No orders raised yet
                        </div>
                    )}

                    <div className="pt-2 border-t border-gray-100 space-y-1.5">
                        <div className="flex items-center justify-between">
                            <label htmlFor="expectedDeliveryDate" className="text-[10px] font-bold text-gray-600 uppercase tracking-wider flex items-center gap-1.5">
                                <Truck size={12} className="text-indigo-600" />
                                Expected Purchases Delivery
                            </label>
                            {editableJob.expectedDeliveryDate && (
                                <button
                                    type="button"
                                    onClick={() => onChange({ target: { name: 'expectedDeliveryDate', value: '' } } as any)}
                                    className="text-[10px] text-gray-400 hover:text-red-600 underline font-medium"
                                    disabled={isReadOnly}
                                >
                                    Clear
                                </button>
                            )}
                        </div>
                        <input 
                            type="date" 
                            id="expectedDeliveryDate"
                            name="expectedDeliveryDate"
                            value={editableJob.expectedDeliveryDate || ''} 
                            onChange={onChange} 
                            className="w-full p-2 border border-gray-200 rounded-lg bg-white text-sm font-semibold text-gray-800 focus:ring-2 focus:ring-indigo-500 transition-all shadow-2xs" 
                            disabled={isReadOnly}
                        />
                        <p className="text-[10px] text-gray-400 italic">
                            Used by FCS planning and auto-scheduling so the job starts on or after parts arrive.
                        </p>
                    </div>
                </div>
            </TabSection>

            <TabSection title="Job Status" icon={Briefcase}>
                <div className="space-y-2">
                    <div className="flex items-center gap-2">
                        <label htmlFor="status" className="font-semibold text-xs text-gray-500 uppercase">Current Stage</label>
                        <select id="status" name="status" value={editableJob.status} onChange={onChange} className="p-1.5 border rounded-lg bg-white text-sm w-full font-bold text-gray-800 focus:ring-2 focus:ring-indigo-500 transition-all" disabled={isReadOnly}>
                            <option value="Booked In">Booked In</option>
                            <option value="Allocated">Allocated</option>
                            <option value="Unallocated">Unallocated</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Paused">Paused</option>
                            <option value="Awaiting Parts">Awaiting Parts</option>
                            <option value="Awaiting Customer">Awaiting Customer</option>
                            <option value="Awaiting Collection">Awaiting Collection</option>
                            <option value="Ready for Invoicing">Ready for Invoicing</option>
                            <option value="Invoiced">Invoiced</option>
                            <option value="Complete">Complete</option>
                            <option value="Archived">Archived</option>
                        </select>
                    </div>
                </div>
            </TabSection>

            <TabSection title="Vehicle Location / Off-Site Specialist" icon={Truck}>
                <div className="space-y-3">
                    <div className="flex items-center gap-2">
                        <label htmlFor="vehicleStatus" className="font-semibold text-xs text-gray-500 uppercase whitespace-nowrap">Location Status</label>
                        <select
                            id="vehicleStatus"
                            name="vehicleStatus"
                            value={editableJob.vehicleStatus || 'Awaiting Arrival'}
                            onChange={(e) => {
                                onChange(e);
                                if (e.target.value === 'Off-Site (Partner)' && !editableJob.offsiteDateLeft) {
                                    onChange({ target: { name: 'offsiteDateLeft', value: new Date().toISOString().split('T')[0] } } as any);
                                }
                            }}
                            className="p-1.5 border rounded-lg bg-white text-sm w-full font-bold text-gray-800 focus:ring-2 focus:ring-indigo-500 transition-all"
                            disabled={isReadOnly}
                        >
                            <option value="Awaiting Arrival">Awaiting Arrival</option>
                            <option value="On Site">On Site</option>
                            <option value="Off-Site (Partner)">Off-Site (Specialist / Partner)</option>
                            <option value="Awaiting Collection">Awaiting Collection</option>
                            <option value="Collected">Collected</option>
                        </select>
                    </div>

                    {editableJob.vehicleStatus === 'Off-Site (Partner)' && (
                        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2.5">
                            <div>
                                <label htmlFor="offsiteLocation" className="block text-[10px] font-black uppercase tracking-wider text-amber-900 mb-1">
                                    Off-Site Specialist / New Location
                                </label>
                                <input
                                    id="offsiteLocation"
                                    name="offsiteLocation"
                                    type="text"
                                    value={editableJob.offsiteLocation || ''}
                                    onChange={onChange}
                                    placeholder="e.g. Paint & Bodyshop, Auto Electrics, Trimmer..."
                                    className="w-full p-2 border border-amber-300 rounded-lg bg-white text-sm font-semibold text-gray-800 focus:ring-2 focus:ring-amber-500 outline-none"
                                    disabled={isReadOnly}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label htmlFor="offsiteDateLeft" className="block text-[10px] font-black uppercase tracking-wider text-amber-900 mb-1">
                                        Date Left Site
                                    </label>
                                    <input
                                        id="offsiteDateLeft"
                                        name="offsiteDateLeft"
                                        type="date"
                                        value={editableJob.offsiteDateLeft || ''}
                                        onChange={onChange}
                                        className="w-full p-1.5 border border-amber-300 rounded-lg bg-white text-xs font-bold text-gray-800 focus:ring-2 focus:ring-amber-500 outline-none"
                                        disabled={isReadOnly}
                                    />
                                </div>
                                <div>
                                    <label htmlFor="offsiteExpectedReturn" className="block text-[10px] font-black uppercase tracking-wider text-amber-900 mb-1">
                                        Expected Return (Opt.)
                                    </label>
                                    <input
                                        id="offsiteExpectedReturn"
                                        name="offsiteExpectedReturn"
                                        type="date"
                                        value={editableJob.offsiteExpectedReturn || ''}
                                        onChange={onChange}
                                        className="w-full p-1.5 border border-amber-300 rounded-lg bg-white text-xs font-bold text-gray-800 focus:ring-2 focus:ring-amber-500 outline-none"
                                        disabled={isReadOnly}
                                    />
                                </div>
                            </div>
                            {!isReadOnly && (
                                <button
                                    type="button"
                                    onClick={() => onChange({ target: { name: 'vehicleStatus', value: 'On Site' } } as any)}
                                    className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition-colors"
                                >
                                    Mark Returned On Site
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </TabSection>

            {linkedMotJob && (
                <TabSection title="Linked MOT Booking" icon={Wrench}>
                    <div className="space-y-3">
                        <div>
                            <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block mb-1">MOT Job Reference</label>
                            <div className="flex items-center justify-between p-2 bg-indigo-50 border border-indigo-100 rounded-lg">
                                <span className="font-mono font-bold text-indigo-700">#{linkedMotJob.id}</span>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${linkedMotJob.status === 'Complete' ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'}`}>
                                    {linkedMotJob.status}
                                </span>
                            </div>
                        </div>
                        <div>
                            <label htmlFor="mot-date" className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block mb-1">MOT Test Date</label>
                            <input 
                                type="date" 
                                id="mot-date"
                                value={linkedMotJob.scheduledDate || ''} 
                                onChange={(e) => onUpdateLinkedJob(linkedMotJob.id, { scheduledDate: e.target.value })}
                                className="w-full p-2 border rounded-lg bg-white text-sm font-semibold focus:ring-2 focus:ring-indigo-500 transition-all shadow-sm"
                                disabled={isReadOnly || linkedMotJob.status === 'Complete'}
                            />
                            <p className="text-[10px] text-gray-500 mt-1 italic">Note: Updates to this date will automatically shift the linked MOT slot.</p>
                        </div>
                    </div>
                </TabSection>
            )}

            <TabSection title="Financial Deposit" icon={DollarSign}>
                <div className="space-y-3">
                    <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-bold text-gray-700">Record Deposit?</label>
                        <button 
                            type="button" 
                            onClick={() => {
                                const newVal = !hasDeposit;
                                setHasDeposit(newVal);
                                if (!newVal) {
                                    onChange({ target: { name: 'depositAmount', value: '0' } } as any);
                                }
                            }}
                            className={`w-10 h-5 rounded-full transition-colors relative ${hasDeposit ? 'bg-indigo-600' : 'bg-gray-300'}`}
                            disabled={isReadOnly}
                        >
                            <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-transform ${hasDeposit ? 'left-5' : 'left-0.5'}`} />
                        </button>
                    </div>

                    {hasDeposit && (
                        <div className="space-y-3 pt-2 border-t border-gray-100 animate-fade-in">
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="block text-[9px] font-black uppercase text-gray-400 mb-1">Amount (£)</label>
                                    <input 
                                        type="number" 
                                        name="depositAmount"
                                        value={editableJob.depositAmount || ''} 
                                        onChange={onChange}
                                        className="w-full p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 text-sm font-bold bg-white"
                                        placeholder="0.00"
                                        disabled={isReadOnly}
                                    />
                                </div>
                                <div>
                                    <label className="block text-[9px] font-black uppercase text-gray-400 mb-1">Method</label>
                                    <select 
                                        name="depositMethod"
                                        value={editableJob.depositMethod || 'BACS'} 
                                        onChange={onChange}
                                        className="w-full p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 text-xs bg-white"
                                        disabled={isReadOnly}
                                    >
                                        <option value="BACS">BACS</option>
                                        <option value="Card">Card</option>
                                        <option value="Cash">Cash</option>
                                        <option value="Other">Other</option>
                                    </select>
                                </div>
                            </div>
                            
                            {editableJob.depositAmount > 0 && (
                                <button 
                                    type="button"
                                    onClick={() => {
                                        // We need to trigger printing. 
                                        // This requires passing the print handler or entity details down.
                                        // I will implement a custom event or callback.
                                        const event = new CustomEvent('print-deposit-receipt', { detail: editableJob });
                                        window.dispatchEvent(event);
                                    }}
                                    className="w-full flex items-center justify-center gap-2 bg-indigo-50 text-indigo-700 py-2 rounded-lg font-bold text-xs hover:bg-indigo-100 transition-all border border-indigo-200"
                                >
                                    <Printer size={14} /> PRINT RECEIPT
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </TabSection>

            <TabSection title="Sales & Warranty" icon={DollarSign}>
                <div className="space-y-3">
                    <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-gray-700">Internal Sales Prep / Warranty?</label>
                        <button 
                            type="button" 
                            onClick={() => onChange({ target: { name: 'isSalesPrep', value: !editableJob.isSalesPrep } } as any)}
                            className={`w-10 h-5 rounded-full transition-colors relative ${editableJob.isSalesPrep ? 'bg-indigo-600' : 'bg-gray-300'}`}
                            disabled={isReadOnly}
                        >
                            <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-transform ${editableJob.isSalesPrep ? 'left-5' : 'left-0.5'}`} />
                        </button>
                    </div>

                    <div>
                        <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block mb-1">Link to Sale Vehicle</label>
                        <SearchableSelect 
                            options={saleVehicles.map(sv => {
                                const v = allVehicles.find(veh => veh.id === sv.vehicleId);
                                return {
                                    value: sv.id,
                                    label: `${v?.registration || 'Unknown'} - ${v?.make} ${v?.model} (${sv.status})`
                                };
                            })}
                            initialValue={editableJob.saleVehicleId || null}
                            onSelect={(val) => onChange({ target: { name: 'saleVehicleId', value: val } } as any)}
                            placeholder="Select a vehicle in stock..."
                        />
                        {editableJob.saleVehicleId && (
                            <p className="text-[10px] text-indigo-600 mt-1 font-semibold flex items-center gap-1">
                                <CheckCircle size={10}/> Linked to Stock Profitability
                            </p>
                        )}
                    </div>
                </div>
            </TabSection>

            <TabSection title="AI Assistant" icon={Wrench}>
                <button
                    type="button"
                    onClick={() => setIsAssistantOpen(true)}
                    className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-indigo-900 text-white rounded-xl font-bold text-sm shadow-md hover:bg-black transition-all active:scale-95"
                >
                    <Wrench size={14} /> Open Live Assistant
                </button>
            </TabSection>

             <div className="border rounded-lg bg-white shadow-sm overflow-hidden">
                <h3 className="text-md font-bold p-3 flex justify-between items-center bg-gray-50 border-b">
                    <span className="flex items-center gap-2"><ImageIcon size={16}/> Internal Notes</span>
                    <button type="button" onClick={() => setIsNotesModalOpen(true)} className="text-[10px] uppercase font-black tracking-widest bg-white border border-gray-200 text-indigo-600 px-2 py-1 rounded flex items-center gap-1 hover:bg-indigo-50 transition-all"><Expand size={12}/> Fullscreen</button>
                </h3>
                <div className="p-3 relative">
                    <textarea 
                        name="notes" 
                        value={editableJob.notes || ''} 
                        onChange={onChange} 
                        rows={8} 
                        className="w-full p-2 pr-10 border rounded text-sm focus:ring-1 focus:ring-indigo-500 outline-none bg-indigo-50/20" 
                        placeholder="Add internal notes for the workshop staff..." 
                        disabled={isReadOnly} 
                    />
                    <div className="absolute top-5 right-5 flex flex-col gap-2">
                        <SpeechToTextButton 
                            onTranscript={(text) => {
                                const current = editableJob.notes || '';
                                const space = current && !current.endsWith(' ') ? ' ' : '';
                                onChange({ target: { name: 'notes', value: current + space + text } } as any);
                            }}
                            disabled={isReadOnly}
                        />
                        <button
                            type="button"
                            onClick={() => handleSpeak(editableJob.notes || '')}
                            className="p-1.5 bg-white border border-gray-100 rounded-full shadow-sm hover:bg-gray-50 text-indigo-600 transition-all active:scale-90"
                            title="Read Aloud"
                        >
                            <Volume2 size={14} />
                        </button>
                    </div>
                </div>
            </div>

            {isNotesModalOpen && (
                <div className="fixed inset-0 bg-gray-900 bg-opacity-75 z-[100] flex justify-center items-center p-4">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl h-[80vh] flex flex-col scale-in overflow-hidden">
                        <header className="flex justify-between items-center p-4 border-b bg-gray-50">
                            <div className="flex items-center gap-4">
                                <h2 className="text-lg font-bold text-gray-800">Internal Workshop Notes</h2>
                                <div className="flex items-center gap-2 border-l pl-4">
                                    <SpeechToTextButton 
                                        onTranscript={(text) => {
                                            const current = editableJob.notes || '';
                                            const space = current && !current.endsWith(' ') ? ' ' : '';
                                            onChange({ target: { name: 'notes', value: current + space + text } } as any);
                                        }}
                                        disabled={isReadOnly}
                                        className="!bg-white !shadow-sm hover:!bg-indigo-50 border border-gray-200"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => handleSpeak(editableJob.notes || '')}
                                        className="p-2 bg-white border border-gray-200 rounded-full shadow-sm hover:bg-indigo-50 text-indigo-600 transition-all active:scale-90"
                                        title="Read Aloud"
                                    >
                                        <Volume2 size={18} />
                                    </button>
                                </div>
                            </div>
                            <button onClick={() => setIsNotesModalOpen(false)} className="hover:rotate-90 transition-transform p-1 hover:bg-gray-200 rounded-full"><X size={24} /></button>
                        </header>
                        <div className="flex-grow p-4 relative">
                            <textarea
                                value={editableJob.notes || ''}
                                onChange={onChange}
                                name="notes"
                                className="w-full h-full p-4 border rounded-xl resize-none text-base focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50/50"
                                placeholder="Enter workshop notes..."
                                readOnly={isReadOnly}
                            />
                        </div>
                        <footer className="p-4 border-t flex justify-end gap-2">
                            <button onClick={() => setIsNotesModalOpen(false)} className="px-6 py-2 bg-gray-200 rounded-xl font-bold hover:bg-gray-300 transition-all">Close</button>
                            {!isReadOnly && <button onClick={() => handleNotesSave(editableJob.notes || '')} className="px-6 py-2 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all">Save Changes</button>}
                        </footer>
                    </div>
                </div>
            )}

            <LiveAssistant 
                isOpen={isAssistantOpen} 
                onClose={() => setIsAssistantOpen(false)} 
                jobId={editableJob.id} 
                onAddNote={handleAddNoteFromAssistant} 
            />

            {isLocalCustomerModalOpen && (
                <CustomerFormModal
                    isOpen={isLocalCustomerModalOpen}
                    onClose={() => setIsLocalCustomerModalOpen(false)}
                    onSave={async (newCust) => {
                        if (saveRecord) {
                            await saveRecord('customers', newCust);
                        }
                        await handleSelectCustomer(newCust.id);
                        setIsLocalCustomerModalOpen(false);
                    }}
                    customer={linkedInquiry ? {
                        forename: linkedInquiry.fromName?.split(' ')[0] || '',
                        surname: linkedInquiry.fromName?.split(' ').slice(1).join(' ') || '',
                        email: linkedInquiry.fromEmail || '',
                        phone: linkedInquiry.fromPhone || '',
                        addressLine1: linkedInquiry.addressLine1 || '',
                        city: linkedInquiry.city || '',
                        postcode: linkedInquiry.postcode || '',
                        serviceReminderConsent: true
                    } : { serviceReminderConsent: true }}
                    existingCustomers={customers || []}
                    vehicles={allVehicles || []}
                    jobs={allJobs || []}
                />
            )}
        </div>
    );
};

export default JobDetailsTab;