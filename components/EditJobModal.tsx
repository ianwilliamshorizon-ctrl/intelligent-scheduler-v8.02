import { cloudSpeechSynthesis, CloudSpeechSynthesisUtterance } from '../core/utils/cloudSpeech';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useData } from '../core/state/DataContext';
import { findBestVoice, prepareTextForSpeech } from '../core/utils/speechUtils';
import { useApp } from '../core/state/AppContext';
import * as T from '../types';
import { X, Save, Car, User, FileText, Wrench, Package, DollarSign, Edit, Plus, Trash2, KeyRound, MessageSquare, ChevronUp, ChevronDown, ListChecks, PlusCircle, ClipboardCheck, CarFront, Image as ImageIcon, Ban, Expand, Loader2, Printer, CalendarDays, PlayCircle, PauseCircle, CheckCircle, RotateCcw, UserCheck, UserPlus, MoreHorizontal, Camera, Info, Volume2, History, Clock, ToggleLeft, ToggleRight, ShieldAlert, SlidersHorizontal, UserMinus, LogIn } from 'lucide-react';
import { formatCurrency } from '../utils/formatUtils';
import { formatDate, addDays } from '../core/utils/dateUtils';
import { generateEstimateNumber } from '../core/utils/numberGenerators';
import SearchableSelect from './SearchableSelect';
import { JobEstimateTab } from './jobs/tabs/JobEstimateTab';
import JobDetailsTab from './jobs/tabs/JobDetailsTab';
import CustomerFormModal from './CustomerFormModal';
import { toast } from 'react-toastify';
import MediaManagerModal from './MediaManagerModal';
import PartFormModal from './PartFormModal';
import { useWorkshopActions } from '../core/hooks/useWorkshopActions';
import { getScoredServicePackages } from '../utils/servicePackageScoring';
import { generateServicePackageName } from '../core/services/geminiService';
import ServicePackageFormModal from './ServicePackageFormModal';
import { useReactToPrint } from 'react-to-print';
import PrintableJobCard from './PrintableJobCard';
import InspectionChecklist from './InspectionChecklist';
import { calculatePackagePrices } from '../core/utils/packageUtils';
import { useDebouncedSave } from '../core/hooks/useDebouncedSave';
import { calculateJobPartsStatus, calculateJobStatus, moveLineItemInGroup, isOilConsumableItem } from '../core/utils/jobUtils';
import { getEstimateDriftSummary, createEstimateOverrideRecord } from '../core/utils/estimateVersioning';
import { ShieldCheck as ShieldCheckIcon, AlertTriangle as AlertTriangleIcon } from 'lucide-react';
import { MOTBookingModal } from './MOTBookingModal';
import { TIME_SEGMENTS } from '../constants';
import { generateJobId } from '../core/utils/numberGenerators';
import { JobActionsMenu } from './shared/JobActionsMenu';
import AssignEngineerModal from './AssignEngineerModal';
import VehicleDamageReport from './VehicleDamageReport';
import { getHexFromColorName } from '../utils/colorUtils';
import { usePrint } from '../core/hooks/usePrint';
import { PrintableEstimate } from './estimates/PrintableEstimate';
import AsyncMedia from './AsyncMedia';
import FastTrackFindingModal from './jobs/FastTrackFindingModal';
import FindingReviewModal from './jobs/FindingReviewModal';
import MonthlyLaborTallyModal from './jobs/MonthlyLaborTallyModal';
import { AlertOctagon } from 'lucide-react';
import MediaLightbox from './MediaLightbox';
import SpeechToTextButton from './shared/SpeechToTextButton';

interface EditJobModalProps {
    isOpen: boolean;
    onClose: () => void;
    selectedJobId: string;
    purchaseOrders: T.PurchaseOrder[];
    onOpenPurchaseOrder: (po: T.PurchaseOrder) => void;
    onRaiseSupplementaryEstimate: (job: T.Job) => void;
    onViewEstimate: (estimate: T.Estimate) => void;
    onViewCustomer: (customerId: string) => void;
    onViewVehicle: (vehicleId: string) => void;
    onCheckIn: (job: T.Job) => void;
    onCheckOut: (job: T.Job) => void;
    onDelete?: (jobId: string) => void;
    generatePurchaseOrderId: (allPurchaseOrders: T.PurchaseOrder[], entityShortCode: string) => string;
    rentalBookings: T.RentalBooking[];
    onOpenRentalBooking: (booking: T.RentalBooking) => void;
    onOpenConditionReport?: (booking: T.RentalBooking, mode: 'checkIn' | 'checkOut') => void;
    forceRefresh?: (collectionKey: any) => Promise<void>;
    initialTab?: string;
    onGenerateInvoice?: (jobId: string) => void;
    onRaiseEstimateForFinding?: (finding: T.InspectionFinding, job: T.Job) => void;
    onRaiseEstimateFromAllFindings?: (findings: T.InspectionFinding[], job: T.Job) => void;
}

const EditJobModal: React.FC<EditJobModalProps> = ({ 
    isOpen, onClose, selectedJobId, purchaseOrders, 
    onRaiseSupplementaryEstimate, onViewEstimate, onViewCustomer, onViewVehicle,
    onCheckIn, onCheckOut, onDelete, generatePurchaseOrderId, onOpenPurchaseOrder,
    rentalBookings, onOpenRentalBooking, onOpenConditionReport, forceRefresh,
    initialTab, onGenerateInvoice, onRaiseEstimateForFinding, onRaiseEstimateFromAllFindings
}) => {
    
    const data = useData();
    const { currentUser, setConfirmation, preferredVoiceName } = useApp();
    const { 
        handleSaveItem, 
        handleSaveEstimate, 
        syncPurchaseOrdersFromEstimate,
        handleUpdateSegmentStatus,
        handleReassignEngineer
    } = useWorkshopActions();

    const { 
        jobs, setJobs, vehicles, customers, estimates, setEstimates, suppliers, parts, setParts, servicePackages, taxRates, businessEntities, setServicePackages, engineers, inspectionTemplates, inspectionDiagrams
    } = data;

    const safeJobs = Array.isArray(jobs) ? jobs : [];
    const safeVehicles = Array.isArray(vehicles) ? vehicles : [];
    const safeCustomers = Array.isArray(customers) ? customers : [];
    const safeEstimates = Array.isArray(estimates) ? estimates : [];
    const safeSuppliers = Array.isArray(suppliers) ? suppliers : [];
    const safeParts = Array.isArray(parts) ? parts : [];
    const safeServicePackages = (Array.isArray(servicePackages) ? servicePackages : []).filter(p => p.isActive !== false);
    const safeTaxRates = Array.isArray(taxRates) ? taxRates : [];
    const safeBusinessEntities = Array.isArray(businessEntities) ? businessEntities : [];
    const safeEngineers = Array.isArray(engineers) ? engineers : [];
    const safeInspectionTemplates = Array.isArray(inspectionTemplates) ? inspectionTemplates : [];
    const safePurchaseOrders = Array.isArray(purchaseOrders) ? purchaseOrders : [];
    const safeRentalBookings = Array.isArray(rentalBookings) ? rentalBookings : [];

    const [activeTab, setActiveTab] = useState(initialTab || 'estimates');
    const [editableJob, setEditableJob] = useState<T.Job | null>(null);
    const [editableEstimate, setEditableEstimate] = useState<T.Estimate | null>(null);
    const [isPrinting, setIsPrinting] = useState(false);

    const relatedInquiries = useMemo(() => {
        if (!editableJob?.id) return [];
        return data.inquiries.filter(inq => inq.linkedJobId === editableJob.id || (editableJob.estimateId && inq.linkedEstimateId === editableJob.estimateId)).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }, [data.inquiries, editableJob?.id, editableJob?.estimateId]);
    const linkedInquiry = relatedInquiries[0] || null;
    const [printBlankSheet, setPrintBlankSheet] = useState(false);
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
    const print = usePrint();

    const depositReceiptRef = useRef<HTMLDivElement>(null);
    const isSpeechSupported = useMemo(() => !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition), []);
    const triggerPrintDepositReceipt = () => {
        const estToPrint = (editableEstimate || mainEstimate || { id: 'temp', estimateNumber: 'DEPOSIT', issueDate: new Date().toISOString(), lineItems: editableJob?.lineItems || [] });
        print(
            <PrintableEstimate 
                estimate={estToPrint as React.ComponentProps<typeof PrintableEstimate>['estimate']}
                customer={customer}
                vehicle={vehicle}
                entityDetails={businessEntity}
                taxRates={safeTaxRates}
                parts={[]}
                canViewPricing={true}
                depositAmount={Number(editableJob?.depositAmount || 0)}
                totals={{ totalNet, grandTotal, vatBreakdown }}
            />
        );
    };

    const componentToPrintRef = useRef<HTMLDivElement>(null);
    const triggerPrintJobCard = () => {
        if (!editableJob) return;
        print(
            <PrintableJobCard
                job={editableJob}
                estimates={mainEstimate ? [mainEstimate, ...supplementaryEstimates] : supplementaryEstimates}
                customer={customer}
                vehicle={vehicle}
                entity={businessEntity}
                engineers={safeEngineers}
                taxRates={safeTaxRates}
                printBlankInspectionSheet={printBlankSheet}
                inspectionTemplates={safeInspectionTemplates}
                inspectionDiagrams={inspectionDiagrams}
            />
        );
    };

    useEffect(() => {
        const handlePrintEvent = (e: any) => {
            triggerPrintDepositReceipt();
        };

        window.addEventListener('print-deposit-receipt', handlePrintEvent);
        return () => window.removeEventListener('print-deposit-receipt', handlePrintEvent);
    }, [triggerPrintDepositReceipt]);
    const [isRaisingPOs, setIsRaisingPOs] = useState(false);

    const [partSearchTerm, setPartSearchTerm] = useState('');
    const [activePartSearch, setActivePartSearch] = useState<string | null>(null);
    const [isMediaModalOpen, setIsMediaModalOpen] = useState(false);
    const [isLightboxOpen, setIsLightboxOpen] = useState(false);
    const [lightboxIndex, setLightboxIndex] = useState(0);
    const [mediaModalTitle, setMediaModalTitle] = useState('');
    const [mediaModalData, setMediaModalData] = useState<T.CheckInPhoto[]>([]);
    const [onMediaSaveCallback, setOnMediaSaveCallback] = useState<((media: T.CheckInPhoto[]) => void) | null>(null);
    const [isPartModalOpen, setIsPartModalOpen] = useState(false);
    const [partToEdit, setPartToEdit] = useState<Partial<T.Part> | null>(null);
    const [targetLineItemId, setTargetLineItemId] = useState<string | null>(null);
    const [isCreatingPackage, setIsCreatingPackage] = useState(false);
    const [isPackageModalOpen, setIsPackageModalOpen] = useState(false);
    const [suggestedPackage, setSuggestedPackage] = useState<Partial<T.ServicePackage> | null>(null);
    const [isMotBookingOpen, setIsMotBookingOpen] = useState(false);
    const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
    const [activeSegmentForAssignment, setActiveSegmentForAssignment] = useState<T.JobSegment | null>(null);
    const [isFindingModalOpen, setIsFindingModalOpen] = useState(false);
    const [isFindingReviewModalOpen, setIsFindingReviewModalOpen] = useState(false);

    // Optional Add-on: Labor & Assist Tracking
    const [isLaborTrackingEnabled, setIsLaborTrackingEnabled] = useState<boolean>(() => {
        try {
            return localStorage.getItem('intelligent_scheduler_labor_tracking') === 'true';
        } catch {
            return false;
        }
    });
    const [isMonthlyTallyOpen, setIsMonthlyTallyOpen] = useState(false);
    const [assistAddingSegmentId, setAssistAddingSegmentId] = useState<string | null>(null);
    const [selectedAssistEngineerId, setSelectedAssistEngineerId] = useState<string>('');
    const [assistPercentage, setAssistPercentage] = useState<number>(20);
    const [assistNotes, setAssistNotes] = useState<string>('');

    const job = useMemo(() => (Array.isArray(jobs) ? jobs : []).find(j => j.id === selectedJobId), [jobs, selectedJobId]);
    const vehicle = useMemo(() => {
        const vId = editableJob?.vehicleId || job?.vehicleId;
        return vId ? (Array.isArray(vehicles) ? vehicles : []).find(v => v.id === vId) : undefined;
    }, [editableJob?.vehicleId, job?.vehicleId, vehicles]);
    const customer = useMemo(() => {
        const cId = editableJob?.customerId || job?.customerId || vehicle?.customerId;
        return cId ? (Array.isArray(customers) ? customers : []).find(c => c.id === cId) : undefined;
    }, [editableJob?.customerId, job?.customerId, vehicle?.customerId, customers]);
    const businessEntity = useMemo(() => (Array.isArray(businessEntities) ? businessEntities : []).find(e => e.id === editableJob?.entityId), [businessEntities, editableJob?.entityId]);

    const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);

    const handleAssignCustomer = async (customerId: string) => {
        const foundCustomer = safeCustomers.find(c => c.id === customerId);
        if (!foundCustomer) return;

        // 1. Update editableJob local state
        setEditableJob(prev => prev ? ({ ...prev, customerId }) : null);

        // 2. Persist to Firestore brooks_jobs
        if (job) {
            const updatedJob = { ...job, customerId };
            await data.saveRecord('jobs', updatedJob);
            setJobs(prev => (Array.isArray(prev) ? prev : []).map(j => j.id === updatedJob.id ? updatedJob : j));
        }

        // 3. If main estimate exists, update customerId on estimate
        if (mainEstimate) {
            const updatedEst = { ...mainEstimate, customerId };
            await data.saveRecord('estimates', updatedEst);
            setEstimates(prev => (Array.isArray(prev) ? prev : []).map(e => e.id === updatedEst.id ? updatedEst : e));
        }

        // 4. If vehicle exists and has no customer, link customer to vehicle too
        if (vehicle && !vehicle.customerId) {
            const updatedVeh = { ...vehicle, customerId };
            await data.saveRecord('vehicles', updatedVeh);
            data.setVehicles(prev => (Array.isArray(prev) ? prev : []).map(v => v.id === updatedVeh.id ? updatedVeh : v));
        }

        toast.success(`Customer ${foundCustomer.forename} ${foundCustomer.surname} linked to Job #${selectedJobId}`);
    };

    useEffect(() => {
        if (businessEntity?.enableLaborTracking !== undefined) {
            setIsLaborTrackingEnabled(businessEntity.enableLaborTracking);
        }
    }, [businessEntity?.enableLaborTracking]);

    const handleToggleLaborTracking = () => {
        setIsLaborTrackingEnabled(prev => {
            const next = !prev;
            try {
                localStorage.setItem('intelligent_scheduler_labor_tracking', String(next));
            } catch (e) {
                // ignore
            }
            if (businessEntity && data.setBusinessEntities) {
                handleSaveItem(data.setBusinessEntities, { ...businessEntity, enableLaborTracking: next }, 'brooks_businessEntities');
            }
            return next;
        });
    };

    const handleAddAssist = (segmentId: string, engineerId: string, percentage: number, notes?: string) => {
        if (!engineerId) return;
        setEditableJob(prev => {
            if (!prev) return null;
            const newSegments = (prev.segments || []).map(seg => {
                if (seg.segmentId !== segmentId) return seg;
                const currentAssists = Array.isArray(seg.assists) ? seg.assists : [];
                if (currentAssists.some(a => a.engineerId === engineerId)) return seg;
                
                const newAssist: T.SegmentAssist = {
                    id: crypto.randomUUID(),
                    engineerId,
                    percentage: Math.min(100, Math.max(1, percentage)),
                    notes: notes?.trim() || undefined,
                    addedAt: new Date().toISOString()
                };
                return {
                    ...seg,
                    assists: [...currentAssists, newAssist]
                };
            });
            return { ...prev, segments: newSegments };
        });
        setAssistAddingSegmentId(null);
        setSelectedAssistEngineerId('');
        setAssistPercentage(20);
        setAssistNotes('');
    };

    const handleRemoveAssist = (segmentId: string, assistId: string) => {
        setEditableJob(prev => {
            if (!prev) return null;
            const newSegments = (prev.segments || []).map(seg => {
                if (seg.segmentId !== segmentId) return seg;
                return {
                    ...seg,
                    assists: (seg.assists || []).filter(a => a.id !== assistId)
                };
            });
            return { ...prev, segments: newSegments };
        });
    };

    const handleUpdateAssistPercentage = (segmentId: string, assistId: string, newPercentage: number) => {
        setEditableJob(prev => {
            if (!prev) return null;
            const newSegments = (prev.segments || []).map(seg => {
                if (seg.segmentId !== segmentId) return seg;
                return {
                    ...seg,
                    assists: (seg.assists || []).map(a => 
                        a.id === assistId ? { ...a, percentage: Math.min(100, Math.max(1, newPercentage)) } : a
                    )
                };
            });
            return { ...prev, segments: newSegments };
        });
    };

    const handleUpdateSegmentLabor = (segmentId: string, field: 'allocatedHours' | 'actualHours', value: number) => {
        setEditableJob(prev => {
            if (!prev) return null;
            const newSegments = (prev.segments || []).map(seg => {
                if (seg.segmentId !== segmentId) return seg;
                return { ...seg, [field]: value };
            });
            return { ...prev, segments: newSegments };
        });
    };
    
    const { isSaving, lastSaved } = useDebouncedSave('brooks_jobs', editableJob, 1500);


    const mainEstimate = useMemo(() => {
        if (!job) return null;
        return safeEstimates.find(e => e.id === job.estimateId) || null;
    }, [job, safeEstimates]);
    const supplementaryEstimates = useMemo(() => {
        if (!job) return [];
        const mainId = mainEstimate?.id;
        return safeEstimates.filter(e => e.jobId === job.id && e.id !== mainId);
    }, [safeEstimates, job, mainEstimate]);

    const triggerPrint = useCallback(() => {
        if (editableJob && vehicle && customer) {
            setIsPrinting(true);
            triggerPrintJobCard();
            // Reset isPrinting after a delay to allow the print dialog to open and then re-enable the button
            setTimeout(() => setIsPrinting(false), 3000);
        } else {
            setConfirmation({
                isOpen: true,
                title: 'Cannot Print',
                message: 'Required data (Job, Vehicle, or Customer) is missing.',
                type: 'warning'
            });
        }
    }, [editableJob, vehicle, customer, triggerPrintJobCard, setConfirmation]);

    const canViewPricing = useMemo(() => {
        if (!currentUser) return false;
        return ['Super Admin', 'Admin', 'Director', 'Sales'].includes(currentUser.role) || Boolean(currentUser.isSuperAdmin);
    }, [currentUser]);

    const taxRatesMap = useMemo(() => new Map(safeTaxRates.map(t => [t.id, t])), [safeTaxRates]);
    const standardTaxRateId = useMemo(() => safeTaxRates.find(t => t.code === 'T1')?.id, [safeTaxRates]);
    const t99RateId = useMemo(() => safeTaxRates.find(t => t.code === 'T99')?.id, [safeTaxRates]);
    const vehicleImage = useMemo(() => {
        if (vehicle && Array.isArray(vehicle.images)) {
            return vehicle.images.find(img => img.isPrimaryDiagram) || vehicle.images[0];
        }
        return null;
    }, [vehicle]);

    const matchedLibraryDiagram = useMemo(() => {
        if (!vehicle || !inspectionDiagrams || vehicleImage) return null;
        return inspectionDiagrams.find(d => 
            d.make?.toLowerCase() === vehicle.make?.toLowerCase() && 
            d.model?.toLowerCase() === vehicle.model?.toLowerCase()
        ) || inspectionDiagrams.find(d => 
            d.make?.toLowerCase() === vehicle.make?.toLowerCase()
        ) || null;
    }, [vehicle, inspectionDiagrams, vehicleImage]);

    useEffect(() => {
        if (editableEstimate) {
            const nextPartsStatus = calculateJobPartsStatus(editableEstimate, safePurchaseOrders);
            setEditableJob(prev => {
                if (!prev || prev.partsStatus === nextPartsStatus) return prev;
                return { ...prev, partsStatus: nextPartsStatus };
            });
        }
    }, [editableEstimate, safePurchaseOrders]);

    const handleJobChange = (field: keyof T.Job, value: any) => {
        setEditableJob(prev => {
            if (!prev) return null;
            return { ...prev, [field]: value };
        });
    };

    useEffect(() => {
        if (!isOpen) {
            setEditableJob(null);
            return;
        }

        if (job) {
            setEditableJob(prev => {
                // If we are already editing this job, don't overwrite local changes with background syncs
                if (prev && prev.id === job.id) return prev;

                if (job.hasNewReply) {
                    data.saveRecord('jobs', { ...job, hasNewReply: false });
                }

                const jobCopy = JSON.parse(JSON.stringify(job));
                const obs = jobCopy.technicianObservations || [];
                // Ensure at least 10 lines, but don't truncate if there are more
                const targetLength = Math.max(10, obs.length);
                jobCopy.technicianObservations = [...obs, ...Array(Math.max(0, targetLength - obs.length)).fill('')];
                
                if (!jobCopy.inspectionChecklist && safeInspectionTemplates.some(t => t.isDefault)) {
                    const defaultTemplate = safeInspectionTemplates.find(t => t.isDefault);
                    if (defaultTemplate) {
                        jobCopy.inspectionTemplateId = defaultTemplate.id;
                        jobCopy.inspectionChecklist = (defaultTemplate.sections || []).map(s => ({
                            ...s,
                            id: crypto.randomUUID(),
                            items: (s.items || []).map(i => ({ ...i, id: crypto.randomUUID(), status: 'na' }))
                        }));
                    }
                }
                return jobCopy;
            });
        }
    }, [isOpen, job, safeInspectionTemplates]);

    useEffect(() => {
        if (!isOpen) {
            setEditableEstimate(null);
            return;
        }

        if (mainEstimate) {
            setEditableEstimate(prev => {
                // If we are already editing this estimate, don't overwrite local changes with background syncs
                if (prev && prev.id === mainEstimate.id) return prev;
                return JSON.parse(JSON.stringify(mainEstimate));
            });
        }
    }, [isOpen, mainEstimate]);

    const isReadOnly = !!editableJob?.invoiceId;

    const handleCreateEstimateIfNeeded = useCallback(() => {
        if (!editableEstimate && editableJob && currentUser) {
            const entity = safeBusinessEntities.find(e => e.id === editableJob.entityId);
            const entityShortCode = entity?.shortCode || 'UNK';
            const newEstimate: T.Estimate = {
                id: `est_${Date.now()}_temp`,
                estimateNumber: generateEstimateNumber(safeEstimates, entityShortCode),
                entityId: editableJob.entityId,
                customerId: editableJob.customerId,
                vehicleId: editableJob.vehicleId,
                issueDate: formatDate(new Date()),
                expiryDate: formatDate(addDays(new Date(), 30)),
                status: 'Draft',
                lineItems: [],
                notes: `Auto-generated from Job #${editableJob.id}`,
                createdByUserId: currentUser.id,
                jobId: editableJob.id,
            };
            setEditableEstimate(newEstimate);
            return newEstimate;
        }
        return editableEstimate;
    }, [editableEstimate, editableJob, safeBusinessEntities, safeEstimates, currentUser]);

    const handleEstimateChange = (field: keyof T.Estimate, value: any) => {
        setEditableEstimate(prev => {
            if (!prev) return null;
            return { ...prev, [field]: value };
        });
    };

    const handleLineItemChange = useCallback((id: string, field: keyof T.EstimateLineItem, value: any) => { 
        setEditableEstimate(prev => {
            if (!prev) return null;
            let processedValue = value;
            if (['quantity', 'unitPrice', 'unitCost'].includes(field as string)) {
                 processedValue = parseFloat(value) || 0;
            }
            let updatedLineItems = (prev.lineItems || []).map(item => {
                if (item.id === id) {
                    const newItem = { ...item, [field]: processedValue };
                    
                    // 1. Handle Supplier Changes (Removal from old PO)
                    if (field === 'supplierId' && item.supplierId !== processedValue) {
                        if (item.purchaseOrderLineItemId) {
                            data.setPurchaseOrders(prevPOs => {
                                const oldPo = (prevPOs || []).find(po => po.lineItems?.some(li => li.id === item.purchaseOrderLineItemId));
                                if (oldPo && ['Draft', 'Ordered'].includes(oldPo.status)) {
                                    const newPoLineItems = (oldPo.lineItems || []).filter(li => li.id !== item.purchaseOrderLineItemId);
                                    const updatedPO = { ...oldPo, lineItems: newPoLineItems };
                                    handleSaveItem(data.setPurchaseOrders, updatedPO, 'brooks_purchaseOrders');
                                    
                                    const nextPOs = [...prevPOs];
                                    const idx = nextPOs.findIndex(p => p.id === oldPo.id);
                                    if (idx !== -1) nextPOs[idx] = updatedPO;
                                    return nextPOs;
                                }
                                return prevPOs;
                            });
                        }
                        newItem.purchaseOrderLineItemId = undefined;
                    }
                    
                    // 2. BIDIRECTIONAL SYNC: Update linked PO line item
                    if (newItem.purchaseOrderLineItemId && ['quantity', 'unitCost', 'partNumber', 'description', 'partId'].includes(field as string)) {
                        data.setPurchaseOrders(prevPOs => {
                            const linkedPo = (prevPOs || []).find(po => po.lineItems?.some(li => li.id === newItem.purchaseOrderLineItemId));
                            if (linkedPo && ['Draft', 'Ordered'].includes(linkedPo.status)) {
                                const updatedPoLineItems = (linkedPo.lineItems || []).map(li => {
                                    if (li.id === newItem.purchaseOrderLineItemId) {
                                        return {
                                            ...li,
                                            quantity: field === 'quantity' ? processedValue : li.quantity,
                                            unitPrice: field === 'unitCost' ? processedValue : li.unitPrice,
                                            partNumber: field === 'partNumber' ? processedValue : li.partNumber,
                                            description: field === 'description' ? processedValue : li.description,
                                            partId: field === 'partId' ? processedValue : li.partId
                                        };
                                    }
                                    return li;
                                });
                                
                                const updatedPO = { ...linkedPo, lineItems: updatedPoLineItems };
                                handleSaveItem(data.setPurchaseOrders, updatedPO, 'brooks_purchaseOrders');
                                
                                const nextPOs = [...prevPOs];
                                const idx = nextPOs.findIndex(p => p.id === linkedPo.id);
                                  if (idx !== -1) nextPOs[idx] = updatedPO;
                                return nextPOs;
                            }
                            return prevPOs;
                        });
                    }
                    
                    return newItem;
                }
                return item;
            });

            const targetItem = (prev.lineItems || []).find(i => i.id === id);
            if (targetItem && targetItem.isPackageComponent && targetItem.servicePackageId && ['quantity', 'unitPrice'].includes(field as string)) {
                const pkgId = targetItem.servicePackageId;
                const packageNetTotal = updatedLineItems
                    .filter(item => item.servicePackageId === pkgId && item.isPackageComponent)
                    .reduce((sum, item) => {
                        const qty = Number(item.quantity) || 0;
                        const price = Number(item.unitPrice) || 0;
                        return sum + (qty * price);
                    }, 0);

                updatedLineItems = updatedLineItems.map(item =>
                    item.servicePackageId === pkgId && !item.isPackageComponent
                        ? { ...item, unitPrice: packageNetTotal }
                        : item
                );
            }

            return { ...prev, lineItems: updatedLineItems };
        });
    }, [data.setPurchaseOrders, handleSaveItem]);

    const addPackage = useCallback(async (selection: any) => {
        const packageId = selection?.value || selection?.id || selection;
        const pkg = safeServicePackages.find(p => p.id === packageId);
        if (!pkg) return;
    
        const estimate = handleCreateEstimateIfNeeded();
        let currentLineItems = estimate?.lineItems || [];
    
        const { net, vat } = calculatePackagePrices(pkg, safeTaxRates);
        const mainPackageItem: T.EstimateLineItem = {
            id: crypto.randomUUID(),
            description: pkg.name || '',
            quantity: 1,
            unitPrice: net,
            unitCost: 0,
            isLabor: false,
            taxCodeId: pkg.taxCodeId || standardTaxRateId,
            servicePackageId: pkg.id,
            servicePackageName: pkg.name,
            isPackageComponent: false,
            isOptional: false,
            preCalculatedVat: pkg.taxCodeId === t99RateId ? vat : undefined,
        };
        currentLineItems.push(mainPackageItem);
    
        for (const costItem of (pkg.costItems || [])) {
            let part = safeParts.find(p => p.partNumber === costItem.partNumber && p.partNumber);
            if (!part && costItem.partNumber) {
                const newPart: T.Part = {
                    id: `new_${Date.now()}`,
                    partNumber: costItem.partNumber,
                    description: costItem.description,
                    stockQuantity: 0,
                    costPrice: costItem.unitCost || 0,
                    salePrice: (costItem.unitCost || 0) * 1.2, // Default 20% markup
                    taxCodeId: standardTaxRateId || '',
                    defaultSupplierId: '',
                    isStockItem: false
                };
                part = await handleSaveItem(setParts, newPart, 'brooks_parts');
            }
    
            const newItem: T.EstimateLineItem = {
                ...costItem,
                id: crypto.randomUUID(),
                unitPrice: costItem.unitPrice || 0,
                unitCost: part ? part.costPrice : costItem.unitCost,
                partId: part ? part.id : undefined,
                servicePackageId: pkg.id,
                servicePackageName: pkg.name,
                isPackageComponent: true,
                isOptional: false,
                supplierId: part?.defaultSupplierId || costItem.supplierId,
                fromStock: costItem.fromStock ?? (costItem.isLabor || isOilConsumableItem(costItem) ? true : (part?.isStockItem && (part.stockQuantity || 0) > 0)),
            };
            currentLineItems.push(newItem);
        }
    
        setEditableEstimate(prev => ({ ...prev!, lineItems: currentLineItems }));
    
        // Check if the added package contains an MOT
        const isMot = /\bmot\b/i.test(pkg.name || '') || pkg.costItems?.some(ci => /\bmot\b/i.test(ci.description || ''));
        if (isMot) {
            setIsMotBookingOpen(true);
        }
    }, [safeServicePackages, handleCreateEstimateIfNeeded, safeTaxRates, standardTaxRateId, t99RateId, safeParts, handleSaveItem, setParts]);

    const handleMotSelect = async (date: string, time: string, liftId: string) => {
        if (!editableJob) return;
        
        const entity = safeBusinessEntities.find(e => e.id === editableJob.entityId);
        const entityShortCode = entity?.shortCode || 'UNK';
        const timeIndex = TIME_SEGMENTS.indexOf(time);
        
        const motJobId = `${editableJob.id}-MOT`;
        // Check if MOT job already exists to avoid duplicates
        if (safeJobs.some(j => j.id === motJobId)) {
            setConfirmation({
                isOpen: true,
                title: 'MOT Already Scheduled',
                message: 'A dedicated MOT job card already exists for this master job.',
                type: 'warning'
            });
            return;
        }

        const motJob: T.Job = {
            id: motJobId,
            entityId: editableJob.entityId,
            vehicleId: editableJob.vehicleId,
            vehicleRegistration: vehicle?.registration || editableJob.vehicleRegistration, // Ensure reg is passed for calendar visibility
            customerId: editableJob.customerId,
            description: `MOT Test - ${vehicle?.registration || 'N/A'} (Linked to ${editableJob.id})`,
            estimatedHours: 1,
            scheduledDate: date,
            status: 'Allocated',
            createdAt: formatDate(new Date()),
            createdByUserId: currentUser?.id || '',
            segments: [],
            vehicleStatus: 'Awaiting Arrival',
            notes: `Linked to Master Job #${editableJob.id}. Do not invoice separately.`,
            partsStatus: 'Not Required'
        };

        if (timeIndex !== -1) {
            motJob.segments = [{
                id: crypto.randomUUID(),
                description: 'MOT',
                segmentId: crypto.randomUUID(),
                date: date,
                duration: 1,
                status: 'Allocated',
                allocatedLift: liftId,
                scheduledStartSegment: timeIndex,
                engineerId: null
            }];
        }

        await handleSaveItem(setJobs, motJob, 'brooks_jobs');
        
        // Ensure UI updates by forcing a refresh of the jobs collection
        if (forceRefresh) {
            await forceRefresh('brooks_jobs');
        }
        
        // Update main job notes to reflect the link
        setEditableJob(prev => {
            if (!prev) return null;
            return {
                ...prev,
                notes: `${prev.notes || ''}\n\nLinked MOT Booking: #${motJobId} @ ${time}`
            };
        });

        setConfirmation({
            isOpen: true,
            title: 'MOT Job Created',
            message: `A separate MOT job (${motJobId}) has been created and scheduled for ${date} at ${time}.`,
            type: 'success'
        });
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setEditableJob(prev => prev ? { ...prev, [name]: value } : null);
    };

    const handleTechObservationChange = (index: number, value: string) => {
        setEditableJob(prev => {
            if (!prev) return null;
            const newObservations = [...(prev.technicianObservations || [])];
            newObservations[index] = value;
            return { ...prev, technicianObservations: newObservations };
        });
    };

    const handleInspectionTemplateChange = (templateId: string) => {
        const template = safeInspectionTemplates.find(t => t.id === templateId);
        if (template) {
            setEditableJob(prev => {
                if (!prev) return null;
                return {
                    ...prev,
                    inspectionTemplateId: template.id,
                    inspectionChecklist: (template.sections || []).map(s => ({
                        ...s,
                        id: crypto.randomUUID(),
                        items: (s.items || []).map(i => ({ ...i, id: crypto.randomUUID(), status: 'na' }))
                    }))
                };
            });
        }
    };

    const handleAddDamagePoint = (e: React.MouseEvent<HTMLDivElement>) => {
        if (isReadOnly) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        const notes = prompt('Enter notes for this damage point:');
        if (notes !== null) {
            const newPoint: T.VehicleDamagePoint = { id: crypto.randomUUID(), x, y, notes };
            setEditableJob(prev => prev ? { ...prev, damagePoints: [...(prev.damagePoints || []), newPoint] } : null);
        }
    };

    const handleDamagePointClick = (pointId: string) => {
        if (isReadOnly) return;
        if (window.confirm('Do you want to remove this damage point?')) {
            setEditableJob(prev => prev ? { ...prev, damagePoints: (prev.damagePoints || []).filter(p => p.id !== pointId) } : null);
        }
    };

    const handleTyreDataChange = (location: T.TyreLocation, field: keyof Omit<T.TyreData, 'indicator' | 'comments'>, value: string) => {
        setEditableJob(prev => {
            if (!prev) return null;
            const newTyreCheck = { ...(prev.tyreCheck || {}) } as T.TyreCheckData;
            if (!newTyreCheck[location]) { newTyreCheck[location] = { indicator: 'na' }; }
            (newTyreCheck[location] as any)[field] = parseFloat(value) || 0;
            return { ...prev, tyreCheck: newTyreCheck };
        });
    };
    
    const handleTyreTextDataChange = (location: T.TyreLocation, field: 'comments', value: string) => {
        setEditableJob(prev => {
            if (!prev) return null;
            const newTyreCheck = { ...(prev.tyreCheck || {}) } as T.TyreCheckData;
            if (!newTyreCheck[location]) { newTyreCheck[location] = { indicator: 'na' }; }
            newTyreCheck[location][field] = value;
            return { ...prev, tyreCheck: newTyreCheck };
        });
    };
    
    const handleTyreStatusChange = (location: T.TyreLocation, status: T.ChecklistItemStatus) => {
        setEditableJob(prev => {
            if (!prev) return null;
            const newTyreCheck = { ...(prev.tyreCheck || {}) } as T.TyreCheckData;
            if (!newTyreCheck[location]) { newTyreCheck[location] = { indicator: 'na' }; }
            newTyreCheck[location].indicator = status;
            return { ...prev, tyreCheck: newTyreCheck };
        });
    };

    const handleOpenLineItemMedia = (itemId: string) => {
        const item = (editableEstimate?.lineItems || []).find(li => li.id === itemId);
        if (!item) return;
        setMediaModalTitle(`Media for: ${item.description || 'Line Item'}`);
        setMediaModalData(item.media || []);
        setOnMediaSaveCallback(() => (newMedia: T.CheckInPhoto[]) => {
            handleLineItemChange(itemId, 'media', newMedia);
        });
        setIsMediaModalOpen(true);
    };

    const addLineItem = (isLabor: boolean) => {
        handleCreateEstimateIfNeeded();
        setEditableEstimate(prev => {
            if (!prev) return null;
            const entity = safeBusinessEntities.find(e => e.id === editableJob?.entityId);
            const newItem: T.EstimateLineItem = { id: crypto.randomUUID(), description: isLabor ? 'Labor' : '', quantity: 1, unitPrice: isLabor ? (entity?.laborRate || 0) : 0, unitCost: isLabor ? (entity?.laborCostRate || 0) : 0, isLabor, fromStock: isLabor, taxCodeId: standardTaxRateId, isOptional: false };
            return { ...prev, lineItems: [...(prev.lineItems || []), newItem] };
        });
    };

    const removeLineItem = useCallback((id: string) => {
        setEditableEstimate(prev => {
            if (!prev) return null;
            const itemToRemove = (prev.lineItems || []).find(i => i.id === id);
            
            // BIDIRECTIONAL SYNC: If the item being removed is linked to a PO, remove it from the PO too
            if (itemToRemove?.purchaseOrderLineItemId) {
                const linkedPo = safePurchaseOrders.find(po => po.lineItems?.some(li => li.id === itemToRemove.purchaseOrderLineItemId));
                if (linkedPo && ['Draft', 'Ordered'].includes(linkedPo.status)) {
                    const updatedPoLineItems = (linkedPo.lineItems || []).filter(li => li.id !== itemToRemove.purchaseOrderLineItemId);
                    handleSaveItem(data.setPurchaseOrders, { ...linkedPo, lineItems: updatedPoLineItems }, 'brooks_purchaseOrders');
                }
            }

            if (itemToRemove && itemToRemove.servicePackageId && !itemToRemove.isPackageComponent) {
                // If it's a package header, remove all children too
                const newItems = (prev.lineItems || []).filter(li => li.id !== id && li.servicePackageId !== itemToRemove.servicePackageId);
                return { ...prev, lineItems: newItems };
            }
            return { ...prev, lineItems: (prev.lineItems || []).filter(li => li.id !== id) };
        });
    }, [safePurchaseOrders, data.setPurchaseOrders, handleSaveItem]);

    const moveLineItem = useCallback((id: string, direction: 'up' | 'down') => {
        setEditableEstimate(prev => {
            if (!prev) return null;
            return { ...prev, lineItems: moveLineItemInGroup(prev.lineItems || [], id, direction) };
        });
    }, []);

    const filteredParts = useMemo(() => {
        if (!partSearchTerm) return [];
        const lowerSearch = partSearchTerm.toLowerCase();
        return safeParts.filter(p => p.partNumber.toLowerCase().includes(lowerSearch) || p.description.toLowerCase().includes(lowerSearch)).slice(0, 10);
    }, [partSearchTerm, safeParts]);

    const handleRaisePurchaseOrders = useCallback(async () => {
        if (!editableJob || !editableEstimate || isRaisingPOs) return;

        setIsRaisingPOs(true);
        try {
             // CRITICAL: Save current state first to avoid refresh clearing local items
             await handleSaveEstimate(editableEstimate);
             await syncPurchaseOrdersFromEstimate(editableEstimate);
             setConfirmation({ 
                isOpen: true, 
                title: 'Purchase Orders Synchronized', 
                message: `Refresh complete. Purchase orders have been updated from the latest job card details.`, 
                type: 'success' 
            });
        } finally {
            setIsRaisingPOs(false);
            if (forceRefresh) {
                await Promise.all([
                    forceRefresh('brooks_jobs'),
                    forceRefresh('brooks_purchaseOrders'),
                    forceRefresh('brooks_estimates'),
                ]);
            }
        }
    }, [editableJob, editableEstimate, syncPurchaseOrdersFromEstimate, setConfirmation, isRaisingPOs, forceRefresh]);

    const handleSelectPart = (lineItemId: string, part: T.Part) => {
        handleLineItemChange(lineItemId, 'partNumber', part.partNumber);
        handleLineItemChange(lineItemId, 'description', part.description);
        handleLineItemChange(lineItemId, 'unitPrice', part.salePrice);
        handleLineItemChange(lineItemId, 'unitCost', part.costPrice);
        handleLineItemChange(lineItemId, 'partId', part.id);
        handleLineItemChange(lineItemId, 'taxCodeId', part.taxCodeId || standardTaxRateId);
        handleLineItemChange(lineItemId, 'supplierId', part.defaultSupplierId);
        const fromStock = part.isStockItem && part.stockQuantity > 0;
        handleLineItemChange(lineItemId, 'fromStock', fromStock);
        setActivePartSearch(null);
        setPartSearchTerm('');
    };

    const handleAddNewPartClick = (lineItemId: string, searchTerm: string) => {
        setTargetLineItemId(lineItemId);
        setPartToEdit({ partNumber: '', description: searchTerm, isStockItem: false });
        setIsPartModalOpen(true);
        setActivePartSearch(null);
    };

    const handleEditPart = (part: T.Part) => {
        const fullPart = safeParts.find(p => p.id === part.id);
        if (fullPart) {
            setPartToEdit(fullPart);
            setIsPartModalOpen(true);
        }
    };

    const handleSavePart = async (part: T.Part) => {
        const savedPart = await handleSaveItem(setParts, part, 'brooks_parts');
        if (targetLineItemId) {
            handleSelectPart(targetLineItemId, savedPart);
        }
        setIsPartModalOpen(false);
        setPartToEdit(null);
        setTargetLineItemId(null);
        forceRefresh('parts');
        forceRefresh('estimates');
    };
    
    const handleCreatePackage = async () => {
        if (!editableEstimate || !(editableEstimate.lineItems || []).length || !vehicle || !editableJob) {
            setConfirmation({ isOpen: true, title: 'Cannot Create Package', message: 'A job, vehicle, and at least one estimate line item are required to create a package.', type: 'info' });
            return;
        }
        setIsCreatingPackage(true);
        try {
            const name = `${vehicle.make} ${vehicle.model} Service`;
            const description = "Generated service package";
            
            const totalNet = (editableEstimate.lineItems || []).filter(item => !item.isPackageComponent).reduce((sum, item) => sum + (item.quantity * item.unitPrice), 0);
            const costItems: T.EstimateLineItem[] = (editableEstimate.lineItems || []).filter(item => !item.servicePackageId || item.isPackageComponent).map(li => ({ id: crypto.randomUUID(), description: li.description, quantity: li.quantity, unitPrice: 0, unitCost: li.unitCost || 0, partNumber: li.partNumber, isLabor: li.isLabor }));
            const taxRateInfo = standardTaxRateId ? safeTaxRates.find(t => t.id === standardTaxRateId) : null;
            const taxRate = taxRateInfo ? taxRateInfo.rate / 100 : 0;
            const totalVat = totalNet * taxRate;
            const totalPrice = totalNet + totalVat;
            const newPackage: Partial<T.ServicePackage> = { entityId: editableJob.entityId, name, description, totalPrice, totalPriceNet: totalNet, costItems: costItems, taxCodeId: standardTaxRateId };
            setSuggestedPackage(newPackage);
            setIsPackageModalOpen(true);
        } catch (error: any) {
             setConfirmation({ isOpen: true, title: 'AI Error', message: `AI failed to create package: ${error.message}`, type: 'warning' });
        } finally {
            setIsCreatingPackage(false);
        }
    };

    const estimateBreakdown = useMemo(() => {
        if (!editableEstimate) return { packages: [], standaloneLabor: [], standaloneParts: [] };
        const items = Array.isArray(editableEstimate.lineItems) ? editableEstimate.lineItems : [];
        const packagesMap = new Map<string, { header: T.EstimateLineItem, children: T.EstimateLineItem[], pkg?: T.ServicePackage, packageTotal: number }>();
        const standaloneLabor: T.EstimateLineItem[] = [];
        const standaloneParts: T.EstimateLineItem[] = [];
        items.forEach(item => {
            if (item.servicePackageId) {
                if (!item.isPackageComponent) {
                    const pkg = safeServicePackages.find(p => p.id === item.servicePackageId);
                    packagesMap.set(item.servicePackageId, { header: item, children: [], pkg, packageTotal: item.unitPrice });
                } 
            } else {
                if (item.isLabor) standaloneLabor.push(item);
                else standaloneParts.push(item);
            }
        });
        items.forEach(item => {
            if (item.servicePackageId && item.isPackageComponent) {
                const pkgEntry = packagesMap.get(item.servicePackageId);
                if (pkgEntry) pkgEntry.children.push(item);
            }
        });
        return { packages: Array.from(packagesMap.values()), standaloneLabor, standaloneParts };
    }, [editableEstimate, safeServicePackages]);
    
    const { totalNet, grandTotal, vatBreakdown } = useMemo(() => {
        const breakdown: { [key: string]: { net: number; vat: number; rate: number | string; name: string; } } = {};
        const safeLineItems = (editableEstimate?.lineItems?.length ? editableEstimate.lineItems : 
                              (mainEstimate?.lineItems?.length ? mainEstimate.lineItems : 
                              (editableJob?.lineItems || [])));
        
        if (safeLineItems.length === 0) return { totalNet: 0, grandTotal: 0, vatBreakdown: [] };
    
        let currentTotalNet = 0;
        const billableItems = safeLineItems.filter(item => !item.isPackageComponent);
    
        billableItems.forEach(item => {
            const itemNet = Number(item.quantity || 0) * Number(item.unitPrice || 0);
            currentTotalNet += itemNet;
            if (item.taxCodeId === t99RateId) {
                const taxCodeId = t99RateId;
                if (!breakdown[taxCodeId]) { breakdown[taxCodeId] = { net: 0, vat: 0, rate: 'Mixed', name: 'Mixed VAT' }; }
                breakdown[taxCodeId].net += itemNet;
                breakdown[taxCodeId].vat += (item.preCalculatedVat || 0) * (item.quantity || 1);
            } else {
                const taxCodeId = item.taxCodeId || standardTaxRateId;
                if (!taxCodeId) return;
                const taxRate = taxRatesMap.get(taxCodeId);
                if (!taxRate) return;
                if (!breakdown[taxCodeId]) { breakdown[taxCodeId] = { net: 0, vat: 0, rate: taxRate.rate, name: taxRate.name }; }
                breakdown[taxCodeId].net += itemNet;
                if (taxRate.rate > 0) { breakdown[taxCodeId].vat += itemNet * (taxRate.rate / 100); }
            }
        });
        
        const finalVatBreakdown = Object.values(breakdown).filter(b => b.net !== 0 || b.vat !== 0);
        const totalVat = finalVatBreakdown.reduce((sum, b) => sum + b.vat, 0);
        return { totalNet: currentTotalNet, grandTotal: currentTotalNet + totalVat, vatBreakdown: finalVatBreakdown };
    }, [editableEstimate, mainEstimate, editableJob, taxRatesMap, standardTaxRateId, t99RateId]);

    const supplierMap = useMemo(() => new Map(safeSuppliers.map(s => [s.id, s.name])), [safeSuppliers]);

    const poStatusKey = useMemo(() => {
        const poIds = Array.isArray(job?.purchaseOrderIds) ? job.purchaseOrderIds : [];
        if (poIds.length === 0) return '';
        const jobRelatedPOs = safePurchaseOrders.filter(po => poIds.includes(po.id));
        return jobRelatedPOs.map(po => `${po.id}:${po.status}`).join(',');
    }, [job, safePurchaseOrders]);

    const totalLaborHours = useMemo(() => {
        if (!editableEstimate) return job?.estimatedHours || 0;
        return (editableEstimate.lineItems || [])
            .filter(li => {
                const isLabor = li.isLabor || 
                               li.type === 'labor' || 
                               li.partNumber === 'LABOUR' || 
                               li.partNumber === 'MOT' ||
                               li.description?.toLowerCase().includes('labour');
                return isLabor;
            })
            .reduce((sum, li) => sum + Number(li.quantity || 0), 0);
    }, [editableEstimate, job?.estimatedHours]);

    const handleSaveMain = async (shouldCreatePOs = false) => {
        if (!editableJob) { onClose(); return; }
        let jobToSave = { ...editableJob };
        const obs = Array.isArray(jobToSave.technicianObservations) ? jobToSave.technicianObservations : [];
        jobToSave.technicianObservations = obs.filter(o => o.trim() !== '');
    
        let savedEstimate: T.Estimate | null = null;
        if (editableEstimate) {
            let estimateToSave = { ...editableEstimate };
            let newEstimateId: string | null = null;
            if (estimateToSave.id.endsWith('_temp')) {
                estimateToSave.id = `est_${Date.now()}`;
                newEstimateId = estimateToSave.id;
            }
            await handleSaveEstimate(estimateToSave);
            savedEstimate = estimateToSave;
            if (newEstimateId) { jobToSave.estimateId = newEstimateId; }
        }
        if (jobToSave.status === 'Invoiced' && jobToSave.vehicleStatus !== 'Collected') {
            jobToSave.vehicleStatus = 'Awaiting Collection';
        }
        // Preserve any PO IDs linked during handleSaveEstimate / syncPurchaseOrdersFromEstimate
        const latestJobFromState = (data.jobs || []).find(j => j.id === jobToSave.id);
        if (latestJobFromState?.purchaseOrderIds?.length) {
            jobToSave.purchaseOrderIds = Array.from(new Set([
                ...(jobToSave.purchaseOrderIds || []),
                ...latestJobFromState.purchaseOrderIds,
            ]));
        }
        await handleSaveItem(setJobs, jobToSave, 'brooks_jobs');

        if (shouldCreatePOs && savedEstimate) {
            setIsRaisingPOs(true);
            try {
                await syncPurchaseOrdersFromEstimate(savedEstimate);
                if (forceRefresh) {
                    await Promise.all([
                        forceRefresh('brooks_jobs'),
                        forceRefresh('brooks_purchaseOrders'),
                        forceRefresh('brooks_estimates'),
                    ]);
                }
                toast.success('Job saved and Purchase Orders created/updated.');
            } finally {
                setIsRaisingPOs(false);
            }
        }
        onClose();
    };

    const TabButton = ({ tabId, label, icon, isFirst, isLast }: { tabId: string, label: string, icon: React.ReactNode, isFirst?: boolean, isLast?: boolean }) => (
        <button 
            onClick={() => setActiveTab(tabId)} 
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 text-xs sm:text-sm font-semibold relative whitespace-nowrap
                ${activeTab === tabId 
                    ? 'bg-white text-indigo-700 shadow-sm z-10' 
                    : 'bg-gray-50 text-gray-500 hover:bg-gray-100 hover:text-indigo-600'}
                ${!isFirst ? 'border-l border-gray-200' : ''}
                transition-colors duration-150 ease-in-out`}>
            {icon}<span>{label}</span>
            {activeTab === tabId && <div className="absolute bottom-0 left-0 right-0 h-1 bg-indigo-600"></div>}
        </button>
    );
    
    const tyreLocations: T.TyreLocation[] = ['frontLeft', 'frontRight', 'rearLeft', 'rearRight', 'spare'];
    const tyreLocationLabels: Record<T.TyreLocation, string> = { frontLeft: 'Nearside Front (NSF)', frontRight: 'Offside Front (OSF)', rearLeft: 'Nearside Rear (NSR)', rearRight: 'Offside Rear (OSR)', spare: 'Spare Tyre' };
    const statusColors: Record<T.ChecklistItemStatus, string> = { ok: 'bg-green-100 text-green-800', attention: 'bg-yellow-100 text-yellow-800', urgent: 'bg-red-100 text-red-800', na: 'bg-gray-100 text-gray-800' };

    if (!isOpen || !editableJob) return null;

    return (
        <div className="fixed inset-0 bg-gray-900 bg-opacity-75 z-[60] flex justify-center items-center p-4">
            <div className="bg-gray-100 rounded-xl shadow-2xl w-full max-w-[95vw] max-h-[95vh] flex flex-col">
                <header className="flex-shrink-0 flex justify-between items-center p-4 border-b bg-white">
                    <div className="flex items-center gap-3">
                        <h2 className="text-xl font-bold text-indigo-700">Edit Job #{job?.id}</h2>
                        {job?.status === 'Archived' && <span className="bg-red-100 text-red-800 px-2 py-0.5 rounded text-xs font-bold uppercase">Cancelled</span>}
                         <div className="flex items-center gap-2 text-sm">
                            {isSaving ? (
                                <span className="text-gray-500 italic flex items-center gap-1"><Loader2 size={14} className="animate-spin" /> Saving...</span>
                            ) : (
                                lastSaved && <span className="text-gray-500">Saved at {new Date(lastSaved).toLocaleTimeString()}</span>
                            )}
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        {onCheckIn && editableJob && editableJob.vehicleStatus !== 'On Site' && editableJob.vehicleStatus !== 'On-Site' && editableJob.vehicleStatus !== 'Off-Site (Partner)' && editableJob.vehicleStatus !== 'Collected' && editableJob.vehicleStatus !== 'Awaiting Collection' && (
                            <button
                                type="button"
                                onClick={() => {
                                    onCheckIn(editableJob);
                                }}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider transition-all shadow-sm active:scale-95"
                                title="Check In Vehicle"
                            >
                                <LogIn size={15} /> Check In Vehicle
                            </button>
                        )}
                        <button type="button" onClick={onClose}><X size={24} /></button>
                    </div>
                </header>

                <main className="flex-grow overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-6 gap-6">
                    <div className="lg:col-span-2 space-y-4">
                        <JobDetailsTab 
                            editableJob={editableJob}
                            vehicle={vehicle}
                            customer={customer}
                            isReadOnly={isReadOnly}
                            purchaseOrders={safePurchaseOrders}
                            onOpenPurchaseOrder={onOpenPurchaseOrder}
                            onChange={handleChange}
                            onViewCustomer={() => customer && onViewCustomer(customer.id)}
                            onViewVehicle={() => vehicle && onViewVehicle(vehicle.id)}
                            allJobs={safeJobs}
                            onAssignCustomer={handleAssignCustomer}
                            onAddNewCustomer={() => setIsCustomerModalOpen(true)}
                            onUpdateLinkedJob={async (id, updates) => {
                                const targetJob = safeJobs.find(j => j.id === id);
                                if (targetJob) {
                                    await handleSaveItem(setJobs, { ...targetJob, ...updates }, 'brooks_jobs');
                                    forceRefresh('jobs');
                                }
                            }}
                        />
                    </div>

                    <div className="lg:col-span-4 flex flex-col">
                        <div className="flex items-stretch bg-gray-50 rounded-t-lg border border-gray-200 overflow-x-auto no-scrollbar">
                           <TabButton tabId="estimates" label="Estimates & Parts" icon={<DollarSign size={16}/>} isFirst />
                           <TabButton tabId="inspection" label="Inspection" icon={<ListChecks size={16}/>} />
                           <TabButton tabId="notes" label="Notes" icon={<MessageSquare size={16}/>} />
                           <TabButton tabId="segments" label="Segments" icon={<CalendarDays size={16}/>} />
                           <TabButton tabId="communications" label="Comms" icon={<History size={16}/>} />
                           <TabButton tabId="media" label="Media" icon={<ImageIcon size={16}/>} isLast />
                        </div>
                        <div className="bg-white border-x border-b border-gray-200 rounded-b-lg shadow-sm flex-grow p-4">
                            {activeTab === 'estimates' && (
                                <>
                                    {editableEstimate && (() => {
                                        const drift = getEstimateDriftSummary(editableEstimate, safeTaxRates);
                                        if (drift.isVersionSecured && drift.hasDrift) {
                                            const sign = drift.unexplainedDelta >= 0 ? '+' : '';
                                            return (
                                                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs">
                                                    <div className="flex items-center gap-2">
                                                        <AlertTriangleIcon size={16} className="text-amber-600 shrink-0" />
                                                        <span className="font-semibold">
                                                            Estimate Drift: {sign}£{drift.unexplainedDelta.toFixed(2)} vs v{drift.currentVersion} (Sent £{(drift.latestSent?.totalGross || 0).toFixed(2)})
                                                        </span>
                                                    </div>
                                                    {!isReadOnly && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const rec = createEstimateOverrideRecord(
                                                                    currentUser?.id || 'system',
                                                                    'verbal_approval',
                                                                    'Authorized verbally / at desk via Job Estimate Tab',
                                                                    drift.unexplainedDelta
                                                                );
                                                                setEditableEstimate(prev => prev ? {
                                                                    ...prev,
                                                                    authorizedOverrides: [...(prev.authorizedOverrides || []), rec],
                                                                    hasUnnotifiedChanges: false,
                                                                } : null);
                                                                toast.success('Verbal/desk authorization recorded on estimate.');
                                                            }}
                                                            className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                                                        >
                                                            Authorize Verbal/Desk Override
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        }
                                        if (drift.isVersionSecured) {
                                            return (
                                                <div className="mb-3 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                                                    <ShieldCheckIcon size={15} className="text-emerald-600 shrink-0" />
                                                    <span>Estimate v{drift.currentVersion} • Sent & Secured</span>
                                                    {(editableEstimate.authorizedOverrides?.length || 0) > 0 && (
                                                        <span className="text-emerald-700 font-normal">
                                                            ({editableEstimate.authorizedOverrides!.length} check-in/verbal override{editableEstimate.authorizedOverrides!.length > 1 ? 's' : ''})
                                                        </span>
                                                    )}
                                                </div>
                                            );
                                        }
                                        return null;
                                    })()}
                                    <JobEstimateTab
                                    key={poStatusKey}
                                    partsStatus={editableJob.partsStatus || 'Not Required'}
                                    purchaseOrderIds={editableJob.purchaseOrderIds || []}
                                    purchaseOrders={safePurchaseOrders}
                                    supplierMap={supplierMap}
                                    suppliers={safeSuppliers}
                                    editableEstimate={editableEstimate}
                                    supplementaryEstimates={supplementaryEstimates}
                                    estimateBreakdown={estimateBreakdown}
                                    isReadOnly={isReadOnly}
                                    canViewPricing={canViewPricing}
                                    taxRates={safeTaxRates}
                                    filteredParts={filteredParts}
                                    activePartSearch={activePartSearch}
                                    servicePackages={safeServicePackages}
                                    totalNet={totalNet}
                                    vatBreakdown={vatBreakdown}
                                    grandTotal={grandTotal}
                                    currentJobHours={totalLaborHours}
                                    onOpenPurchaseOrder={(stalePo: T.PurchaseOrder) => {
                                        const freshPo = safePurchaseOrders.find(p => p.id === stalePo.id);
                                        if (freshPo) onOpenPurchaseOrder(freshPo);
                                        else onOpenPurchaseOrder(stalePo);
                                    }}
                                    onCreateEstimate={handleCreateEstimateIfNeeded}
                                    onRaiseSupplementaryEstimate={() => editableJob && onRaiseSupplementaryEstimate(editableJob)}
                                    onViewEstimate={onViewEstimate}
                                    onAddLineItem={addLineItem}
                                    onAddPackage={addPackage}
                                    onLineItemChange={handleLineItemChange}
                                    onRemoveLineItem={removeLineItem}
                                    onMoveLineItem={moveLineItem}
                                    entityId={editableJob?.entityId}
                                    onPartSearchChange={setPartSearchTerm}
                                    onSetActivePartSearch={setActivePartSearch}
                                    onSelectPart={handleSelectPart}
                                    onManageMedia={handleOpenLineItemMedia}
                                    vehicle={vehicle}
                                    customer={customer}
                                    onAddNewPart={handleAddNewPartClick}
                                    onEditPart={handleEditPart}
                                    onRaisePurchaseOrders={handleRaisePurchaseOrders}
                                    isRaisingPOs={isRaisingPOs}
                                    onCreatePackage={handleCreatePackage}
                                />
                                </>
                            )}
                             {activeTab === 'inspection' && (
                                <div className="space-y-8">
                                    {/* Ramp Findings & Immediate Action Recommendations Banner */}
                                    <div className="bg-gradient-to-r from-rose-900/10 via-slate-50 to-indigo-50/50 p-4 rounded-xl border border-rose-200/80 shadow-xs">
                                        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                                            <div className="flex items-center gap-2">
                                                <span className="p-2 bg-rose-600 text-white rounded-lg shadow-xs">
                                                    <AlertOctagon size={18} />
                                                </span>
                                                <div>
                                                    <h4 className="text-sm font-black uppercase tracking-tight text-gray-900 flex items-center gap-2">
                                                        Ramp Findings & Immediate Actions (eVHC)
                                                        {(editableJob.inspectionFindings || []).length > 0 && (
                                                            <span className="bg-rose-100 text-rose-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-rose-200">
                                                                {(editableJob.inspectionFindings || []).length} logged
                                                            </span>
                                                        )}
                                                    </h4>
                                                    <p className="text-xs text-gray-500">
                                                        Capture lift observations with photos; findings automatically sync to the inspection checklist and observations.
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                {(editableJob.inspectionFindings || []).length > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setIsFindingReviewModalOpen(true)}
                                                        className="px-3 py-1.5 bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
                                                    >
                                                        <FileText size={13} />
                                                        <span>Review All ({(editableJob.inspectionFindings || []).length})</span>
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => setIsFindingModalOpen(true)}
                                                    className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
                                                >
                                                    <Camera size={14} />
                                                    <span>Report Lift Finding</span>
                                                </button>
                                            </div>
                                        </div>

                                        {/* Recent Findings Preview Strip */}
                                        {(editableJob.inspectionFindings || []).length > 0 && (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-rose-100">
                                                {editableJob.inspectionFindings!.map((f) => (
                                                    <div 
                                                        key={f.id}
                                                        onClick={() => setIsFindingReviewModalOpen(true)}
                                                        className="p-2.5 bg-white rounded-lg border border-gray-200 hover:border-indigo-300 hover:shadow-xs transition cursor-pointer flex items-center justify-between gap-2"
                                                    >
                                                        <div className="flex items-center gap-2 truncate">
                                                            <span className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded border ${
                                                                f.severity === 'urgent' ? 'bg-rose-100 text-rose-800 border-rose-300' : 'bg-amber-100 text-amber-800 border-amber-300'
                                                            }`}>
                                                                {f.severity === 'urgent' ? '🔴 RED' : '🟡 AMBER'}
                                                            </span>
                                                            <div className="truncate">
                                                                <span className="font-bold text-xs text-gray-900 block truncate">{f.itemLabel}</span>
                                                                <span className="text-[11px] text-gray-500 truncate block">{f.notes || f.category}</span>
                                                            </div>
                                                        </div>
                                                        <span className="text-[10px] uppercase font-bold text-gray-600 bg-gray-100 px-2 py-0.5 rounded shrink-0">
                                                            {f.status}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <div>
                                        <div className="flex justify-between items-center mb-4">
                                            <h3 className="text-lg font-bold text-gray-800">Inspection Checklist</h3>
                                            <div className="w-64">
                                                <select id="inspectionTemplate" value={editableJob.inspectionTemplateId || ''} onChange={(e) => handleInspectionTemplateChange(e.target.value)} className="w-full p-2 border rounded-md bg-white shadow-sm text-sm" disabled={isReadOnly}>
                                                    <option value="">Select a template...</option>
                                                    {safeInspectionTemplates.map(t => (<option key={t.id} value={t.id}>{t.name}</option>))}
                                                </select>
                                            </div>
                                        </div>
                                        {editableJob.inspectionChecklist ? (
                                            <InspectionChecklist 
                                                checklistData={editableJob.inspectionChecklist} 
                                                onUpdate={(sections) => setEditableJob(prev => prev ? { ...prev, inspectionChecklist: sections } : null)} 
                                                isReadOnly={isReadOnly} 
                                                vehicleRegistration={vehicle?.registration} 
                                                vehicleModel={vehicle ? [vehicle.make, vehicle.model].filter(Boolean).join(" ") : undefined}
                                                tyreData={editableJob?.tyreCheck}
                                                onTyreUpdate={(updatedTyres) => setEditableJob(prev => prev ? { ...prev, tyreCheck: updatedTyres } : null)}
                                            />
                                        ) : (
                                            <div className="text-center py-10 px-4 bg-gray-50 rounded-lg"><ListChecks size={32} className="mx-auto text-gray-400"/><h3 className="mt-2 text-sm font-medium text-gray-900">No Inspection Selected</h3><p className="mt-1 text-sm text-gray-500">Please select an inspection template to begin.</p></div>
                                        )}
                                    </div>

                                    <div>
                                        <VehicleDamageReport 
                                            activePoints={editableJob?.damagePoints || []}
                                            onUpdate={(points) => setEditableJob(prev => prev ? { ...prev, damagePoints: points } : null)}
                                            isReadOnly={isReadOnly}
                                            vehicleModel={`${vehicle?.make} ${vehicle?.model}`}
                                            vehicleColor={vehicle?.colour}
                                            imageId={vehicle?.inspectionDiagramId || vehicleImage?.id || matchedLibraryDiagram?.imageId}
                                            imageUrl={vehicleImage?.dataUrl}
                                        />
                                    </div>

                                    <div>
                                        <h3 className="text-lg font-bold text-gray-800 mb-4">Tyre Check Report</h3>
                                        <div className="overflow-x-auto">
                                            <table className="min-w-full text-sm text-left text-gray-500">
                                                <thead className="text-xs text-gray-700 uppercase bg-gray-100">
                                                    <tr>
                                                        <th scope="col" className="py-3 px-4">Location</th>
                                                        <th scope="col" className="py-3 px-2">Outer</th>
                                                        <th scope="col" className="py-3 px-2">Middle</th>
                                                        <th scope="col" className="py-3 px-2">Inner</th>
                                                        <th scope="col" className="py-3 px-2">Pressure</th>
                                                        <th scope="col" className="py-3 px-4">Status</th>
                                                        <th scope="col" className="py-3 px-4">Comments</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {tyreLocations.map(location => {
                                                        const tyreData = editableJob.tyreCheck?.[location];
                                                        return (
                                                            <tr key={location} className="bg-white border-b">
                                                                <th scope="row" className="py-3 px-4 font-medium text-gray-900 whitespace-nowrap">{tyreLocationLabels[location]}</th>
                                                                <td className="py-2 px-1"><input type="number" step="0.1" value={tyreData?.outer || ''} onChange={e => handleTyreDataChange(location, 'outer', e.target.value)} className="w-16 p-1 border rounded" readOnly={isReadOnly}/></td>
                                                                <td className="py-2 px-1"><input type="number" step="0.1" value={tyreData?.middle || ''} onChange={e => handleTyreDataChange(location, 'middle', e.target.value)} className="w-16 p-1 border rounded" readOnly={isReadOnly}/></td>
                                                                <td className="py-2 px-1"><input type="number" step="0.1" value={tyreData?.inner || ''} onChange={e => handleTyreDataChange(location, 'inner', e.target.value)} className="w-16 p-1 border rounded" readOnly={isReadOnly}/></td>
                                                                <td className="py-2 px-1"><input type="number" step="0.1" value={tyreData?.pressure || ''} onChange={e => handleTyreDataChange(location, 'pressure', e.target.value)} className="w-16 p-1 border rounded" readOnly={isReadOnly}/></td>
                                                                <td className="py-2 px-2">
                                                                    <select value={tyreData?.indicator || 'na'} onChange={e => handleTyreStatusChange(location, e.target.value as T.ChecklistItemStatus)} className={`w-full p-1 border rounded ${statusColors[tyreData?.indicator || 'na']}`} disabled={isReadOnly}>
                                                                        <option value="ok">OK</option><option value="attention">Attention</option><option value="urgent">Urgent</option><option value="na">N/A</option>
                                                                    </select>
                                                                </td>
                                                                <td className="py-2 px-2">
                                                                    <div className="flex items-center gap-2">
                                                                        <input type="text" value={tyreData?.comments || ''} onChange={e => handleTyreTextDataChange(location, 'comments', e.target.value)} className="flex-grow p-1 border rounded min-w-[120px]" readOnly={isReadOnly}/>
                                                                        <SpeechToTextButton 
                                                                            onTranscript={(text) => {
                                                                                const current = tyreData?.comments || '';
                                                                                const space = current && !current.endsWith(' ') ? ' ' : '';
                                                                                handleTyreTextDataChange(location, 'comments', current + space + text);
                                                                            }}
                                                                            disabled={isReadOnly}
                                                                            className="!p-1.5"
                                                                        />
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                </div>
                            )}
                            {activeTab === 'communications' && (
                                <div className="space-y-4">
                                    <h3 className="text-md font-bold text-gray-800 border-b pb-2">Booking Requests & Communications</h3>
                                    {relatedInquiries.length > 0 ? (
                                        <div className="flex flex-col gap-3 max-h-96 overflow-y-auto pr-2">
                                            {relatedInquiries.map(inq => (
                                                <div key={inq.id} className="bg-white border border-gray-200 rounded-lg p-3 shadow-sm">
                                                    <div className="flex justify-between items-start mb-2">
                                                        <div className="font-bold text-sm text-gray-800">{inq.fromName || inq.fromContact}</div>
                                                        <div className="text-xs text-gray-500">{formatDate(new Date(inq.createdAt))}</div>
                                                    </div>
                                                    <div className="text-sm text-gray-700 whitespace-pre-wrap">{inq.message || inq.actionNotes}</div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-sm text-gray-500 text-center py-4">No communications found for this job.</p>
                                    )}
                                </div>
                            )}
                            {activeTab === 'media' && (
                                <div className="space-y-6">
                                    <div className="flex justify-between items-center">
                                        <h3 className="text-lg font-bold text-gray-800">Job Media & Documentation</h3>
                                        <div className="flex gap-2">
                                            <button 
                                                onClick={() => {
                                                    setMediaModalTitle('Manage Job Media');
                                                    setMediaModalData(editableJob?.checkInPhotos || []);
                                                    setOnMediaSaveCallback(() => (newMedia: T.CheckInPhoto[]) => {
                                                        setEditableJob(prev => prev ? { ...prev, checkInPhotos: newMedia } : null);
                                                    });
                                                    setIsMediaModalOpen(true);
                                                }}
                                                className="flex items-center gap-2 px-3 py-1.5 bg-indigo-600 text-white text-xs font-bold rounded-lg hover:bg-indigo-700 transition shadow-sm"
                                            >
                                                <Camera size={14} /> Manage Media
                                            </button>
                                        </div>
                                    </div>

                                    {(editableJob.checkInPhotos && editableJob.checkInPhotos.length > 0) ? (
                                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                                            {editableJob.checkInPhotos.map((photo, index) => (
                                                <div 
                                                    key={photo.id} 
                                                    className="group relative aspect-square rounded-xl overflow-hidden bg-gray-100 border border-gray-200 shadow-sm hover:shadow-md transition-all cursor-pointer"
                                                    onClick={() => {
                                                        setLightboxIndex(index);
                                                        setIsLightboxOpen(true);
                                                    }}
                                                >
                                                    <AsyncMedia 
                                                        imageId={photo.id} 
                                                        alt="Check-in"
                                                        type={photo.type}
                                                        className="w-full h-full object-cover"
                                                    />
                                                    <button 
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            if (window.confirm('Remove this media item?')) {
                                                                const updated = (editableJob.checkInPhotos || []).filter(p => p.id !== photo.id);
                                                                setEditableJob(prev => prev ? { ...prev, checkInPhotos: updated } : null);
                                                            }
                                                        }}
                                                        className="absolute top-1 right-1 p-1 bg-red-600/80 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600"
                                                    >
                                                        <Trash2 size={12} />
                                                    </button>
                                                    {photo.notes && (
                                                        <div className="absolute bottom-0 left-0 right-0 p-2 bg-black/60 backdrop-blur-sm">
                                                            <p className="text-[10px] text-white font-medium line-clamp-2">{photo.notes}</p>
                                                        </div>
                                                    )}
                                                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors pointer-events-none" />
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-center py-16 px-4 bg-gray-50 rounded-2xl border-2 border-dashed border-gray-200">
                                            <ImageIcon size={48} className="mx-auto text-gray-300 mb-3" />
                                            <h3 className="text-sm font-bold text-gray-900 mb-1">No Media Found</h3>
                                            <p className="text-xs text-gray-500 italic max-w-xs mx-auto">Click 'Manage Media' to add photos, videos or documentation for this vehicle.</p>
                                        </div>
                                    )}
                                </div>
                            )}
                            {activeTab === 'notes' && (
                                <div className="space-y-4">
                                    <div className="bg-indigo-50/40 border border-indigo-100 rounded-xl p-4 space-y-2">
                                        <div className="flex justify-between items-center">
                                            <h3 className="text-sm font-bold text-gray-800">Internal Job Notes</h3>
                                            <span className="text-[11px] text-gray-500">Synced with Internal Notes</span>
                                        </div>
                                        <textarea
                                            name="notes"
                                            value={editableJob.notes || ''}
                                            onChange={handleChange}
                                            readOnly={isReadOnly}
                                            rows={4}
                                            className="w-full p-3 border border-gray-200 rounded-lg bg-white text-sm focus:ring-2 focus:ring-indigo-500 transition-all resize-y outline-none"
                                            placeholder="Add internal job or legacy import notes..."
                                        />
                                    </div>

                                    <div className="flex justify-between items-center pt-2">
                                        <h3 className="text-lg font-bold text-gray-800">Internal Technician Notes</h3>
                                        <p className="text-xs text-gray-500 italic">Dictate your findings line by line for the report.</p>
                                    </div>

                                    {!isSpeechSupported && (
                                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex gap-3 items-start animate-fade-in">
                                            <div className="bg-amber-100 p-2 rounded-full text-amber-600">
                                                <Info size={18} />
                                            </div>
                                            <div className="space-y-1">
                                                <p className="text-sm font-bold text-amber-900">Voice-to-Text Limited</p>
                                                <p className="text-xs text-amber-800 leading-relaxed">
                                                    Your current browser (Firefox) does not support the built-in dictation feature. 
                                                    For the best experience, we recommend using <strong className="font-bold">Google Chrome</strong>, 
                                                    <strong className="font-bold">Microsoft Edge</strong>, or <strong className="font-bold">Safari</strong>.
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                    <div className="grid grid-cols-1 gap-4">
                                        {(editableJob.technicianObservations || []).map((obs, index) => (
                                            <div key={index} className="relative group flex gap-3 items-start bg-white p-3 rounded-xl border border-gray-100 shadow-sm transition-all hover:shadow-md hover:border-indigo-100">
                                                <div className="flex-grow">
                                                    <div className="flex justify-between items-center mb-1">
                                                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Observation {index + 1}</span>
                                                    </div>
                                                    <textarea 
                                                        value={obs}
                                                        onChange={(e) => handleTechObservationChange(index, e.target.value)}
                                                        readOnly={isReadOnly}
                                                        className="w-full p-3 border border-gray-200 rounded-lg bg-gray-50/50 h-24 text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500 transition-all resize-none outline-none"
                                                        placeholder={`Enter findings or dictate using the mic...`}
                                                    />
                                                </div>
                                                <div className="flex flex-col gap-2 pt-6">
                                                    <SpeechToTextButton 
                                                        onTranscript={(text) => {
                                                            const current = editableJob.technicianObservations?.[index] || '';
                                                            const space = current && !current.endsWith(' ') ? ' ' : '';
                                                            handleTechObservationChange(index, current + space + text);
                                                        }}
                                                        disabled={isReadOnly}
                                                        className="shadow-sm"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            cloudSpeechSynthesis.cancel();
                                                            const plainText = prepareTextForSpeech(obs);
                                                            if (!plainText) return;
                                                            
                                                            const utterance = new CloudSpeechSynthesisUtterance(plainText);
                                                            const selectedVoice = findBestVoice(voices, { 
                                                                gender: 'female', 
                                                                lang: 'en-GB',
                                                                preferredVoiceName 
                                                            });
                                                            if (selectedVoice) utterance.voice = selectedVoice;
                                                            
                                                            utterance.lang = 'en-GB';
                                                            utterance.rate = 1.0;
                                                            cloudSpeechSynthesis.speak(utterance);
                                                        }}
                                                        className="p-2 bg-white border border-gray-200 rounded-full shadow-sm hover:bg-gray-50 text-indigo-600 transition-all active:scale-90"
                                                        title="Read Aloud"
                                                    >
                                                        <Volume2 size={16} />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    {!isReadOnly && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setEditableJob(prev => {
                                                    if (!prev) return null;
                                                    return {
                                                        ...prev,
                                                        technicianObservations: [...(prev.technicianObservations || []), '']
                                                    };
                                                });
                                            }}
                                            className="mt-4 flex items-center justify-center gap-2 w-full py-4 border-2 border-dashed border-gray-200 rounded-xl text-gray-400 hover:border-indigo-300 hover:text-indigo-600 hover:bg-indigo-50 transition-all font-bold text-sm group"
                                        >
                                            <div className="bg-gray-100 group-hover:bg-indigo-100 p-1 rounded-full transition-colors">
                                                <Plus size={16} />
                                            </div>
                                            Add Additional Observation Line
                                        </button>
                                    )}
                                </div>
                            )}
                            {activeTab === 'segments' && (
                                <div className="space-y-4">
                                    {/* Segments Header with Labor Tracking Toggle & Monthly Tally Button */}
                                    <div className="flex flex-wrap justify-between items-center gap-3 pb-2 border-b border-gray-100">
                                        <div>
                                            <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                                                Operational Timeline
                                                {isLaborTrackingEnabled && (
                                                    <span className="text-[10px] uppercase font-black tracking-widest bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                                                        Labor Tracking Active
                                                    </span>
                                                )}
                                            </h3>
                                            <p className="text-xs text-gray-500">Manage time allocation, lead technicians, and assist distribution</p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {/* Add-on Option Toggle Button */}
                                            <button
                                                type="button"
                                                onClick={handleToggleLaborTracking}
                                                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                                                    isLaborTrackingEnabled 
                                                        ? 'bg-indigo-50 border-indigo-200 text-indigo-700 shadow-xs' 
                                                        : 'bg-gray-100 border-gray-200 text-gray-600 hover:bg-gray-200'
                                                }`}
                                                title="Toggle advanced labor time and assist tracking on or off"
                                            >
                                                {isLaborTrackingEnabled ? (
                                                    <>
                                                        <ToggleRight size={18} className="text-indigo-600" />
                                                        <span>Labor Tracking: <strong>ON</strong></span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <ToggleLeft size={18} className="text-gray-400" />
                                                        <span>Labor Tracking: <strong>OFF</strong></span>
                                                    </>
                                                )}
                                            </button>

                                            {/* Monthly Labor Tally Modal Button */}
                                            {isLaborTrackingEnabled && (
                                                <button
                                                    type="button"
                                                    onClick={() => setIsMonthlyTallyOpen(true)}
                                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-slate-900 to-indigo-900 text-white hover:from-slate-800 hover:to-indigo-800 shadow-xs transition-all"
                                                    title="Open monthly hours tally and breakdown"
                                                >
                                                    <Clock size={14} className="text-indigo-300" />
                                                    <span>Monthly Tally</span>
                                                </button>
                                            )}

                                            <span className="text-xs bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-xl font-bold uppercase tracking-wider border border-indigo-100 italic">
                                                {totalLaborHours} Total Estimation Hours
                                            </span>
                                        </div>
                                    </div>

                                    <div className="space-y-3">
                                        {(Array.isArray(editableJob.segments) ? editableJob.segments : []).map((seg, idx) => {
                                            const engineer = safeEngineers.find(e => e.id === seg.engineerId);
                                            const isComplete = seg.status === 'Engineer Complete' || seg.status === 'QC Complete';
                                            const isInProgress = seg.status === 'In Progress';
                                            const isPaused = seg.status === 'Paused';
                                            const targetSegId = seg.segmentId || seg.id || '';
                                            const handleUpdateSegmentStatusLocal = async (newStatus: T.JobSegment['status'], extraUpdates: Partial<T.JobSegment> = {}) => {
                                                if (!editableJob) return;
                                                const currentSegments = Array.isArray(editableJob.segments) ? editableJob.segments : [];
                                                const newSegments = currentSegments.map(s => 
                                                    (s.segmentId === targetSegId || s.id === targetSegId || (!targetSegId && currentSegments.length === 1))
                                                        ? { ...s, status: newStatus, ...extraUpdates } 
                                                        : s
                                                );
                                                const newJobStatus = calculateJobStatus(newSegments);
                                                const updatedJob: T.Job = { 
                                                    ...editableJob, 
                                                    segments: newSegments, 
                                                    status: newJobStatus 
                                                };
                                                setEditableJob(updatedJob);
                                                await handleUpdateSegmentStatus(editableJob.id, targetSegId, newStatus, extraUpdates);
                                            };

                                            const actions = [
                                                {
                                                    id: 'start',
                                                    label: isPaused ? 'Resume Work' : 'Start Segment',
                                                    icon: PlayCircle,
                                                    onClick: () => handleUpdateSegmentStatusLocal('In Progress'),
                                                    disabled: isComplete || isInProgress,
                                                    group: 'primary' as const
                                                },
                                                {
                                                    id: 'pause',
                                                    label: 'Pause Work',
                                                    icon: PauseCircle,
                                                    onClick: () => handleUpdateSegmentStatusLocal('Paused'),
                                                    disabled: !isInProgress,
                                                    group: 'primary' as const
                                                },
                                                {
                                                    id: 'complete',
                                                    label: 'Mark Complete',
                                                    icon: CheckCircle,
                                                    onClick: () => handleUpdateSegmentStatusLocal('Engineer Complete', { engineerCompletedAt: new Date().toISOString() }),
                                                    disabled: isComplete,
                                                    group: 'primary' as const
                                                },
                                                {
                                                    id: 'assign',
                                                    label: seg.engineerId ? 'Change Lead Engineer' : 'Assign Lead Engineer',
                                                    icon: seg.engineerId ? UserCheck : UserPlus,
                                                    onClick: () => {
                                                        setActiveSegmentForAssignment(seg);
                                                        setIsAssignModalOpen(true);
                                                    },
                                                    group: 'secondary' as const
                                                },
                                                {
                                                    id: 'reset',
                                                    label: 'Reset Segment',
                                                    icon: RotateCcw,
                                                    onClick: () => handleUpdateSegmentStatusLocal('Allocated'),
                                                    disabled: seg.status === 'Allocated',
                                                    group: 'danger' as const
                                                }
                                            ];

                                            return (
                                                <div key={seg.segmentId || seg.id || idx} className="group relative bg-white border border-gray-200 rounded-xl p-4 shadow-sm hover:shadow-md transition-all">
                                                    <div className="flex items-center justify-between mb-3">
                                                        <div className="flex items-center gap-3">
                                                            <div className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm border-2 ${
                                                                isComplete ? 'bg-green-50 border-green-200 text-green-600' :
                                                                isInProgress ? 'bg-blue-50 border-blue-200 text-blue-600 animate-pulse' :
                                                                'bg-gray-50 border-gray-200 text-gray-400'
                                                            }`}>
                                                                {idx + 1}
                                                            </div>
                                                            <div>
                                                                <h4 className="font-bold text-gray-900 group-hover:text-indigo-600 transition-colors uppercase tracking-tight">
                                                                    {seg.description || `Segment ${idx + 1}`}
                                                                </h4>
                                                                <div className="flex items-center gap-2 text-[10px] text-gray-500 font-bold uppercase tracking-widest mt-0.5">
                                                                    <input 
                                                                        type="date"
                                                                        value={seg.date || ''}
                                                                        onChange={(e) => {
                                                                            const newDate = e.target.value;
                                                                            setEditableJob(prev => {
                                                                                if (!prev) return prev;
                                                                                const newSegments = (prev.segments || []).map(s => 
                                                                                    (s.segmentId === targetSegId || s.id === targetSegId) ? { ...s, date: newDate } : s
                                                                                );
                                                                                return { ...prev, segments: newSegments };
                                                                            });
                                                                        }}
                                                                        className="bg-transparent border-b border-gray-300 focus:border-indigo-500 hover:border-indigo-400 outline-none p-0 cursor-pointer"
                                                                        title="Click to reschedule"
                                                                    />
                                                                    <span>•</span>
                                                                    <div className="inline-flex items-center gap-1 bg-gray-50 hover:bg-white px-1.5 py-0.5 rounded border border-gray-200 focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500 transition-all">
                                                                        <input 
                                                                            type="number"
                                                                            step="0.25"
                                                                            min="0.25"
                                                                            max="24"
                                                                            value={seg.duration ?? 0}
                                                                            onChange={(e) => {
                                                                                const val = parseFloat(e.target.value);
                                                                                const newDur = isNaN(val) ? 0.25 : Math.max(0.25, val);
                                                                                setEditableJob(prev => {
                                                                                    if (!prev) return prev;
                                                                                    const newSegments = (prev.segments || []).map(s => 
                                                                                        (s.segmentId === targetSegId || s.id === targetSegId) 
                                                                                            ? { ...s, duration: newDur, allocatedHours: newDur } 
                                                                                            : s
                                                                                    );
                                                                                    const newTotalEst = newSegments.reduce((sum, s) => sum + (s.duration || 0), 0);
                                                                                    return { ...prev, segments: newSegments, estimatedHours: newTotalEst };
                                                                                });
                                                                            }}
                                                                            className="w-12 bg-transparent text-center font-extrabold text-xs text-indigo-700 outline-none p-0 cursor-text"
                                                                            title="Adjust booked duration in hours"
                                                                        />
                                                                        <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">hrs booked</span>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-tighter shadow-sm border ${
                                                                seg.status === 'Engineer Complete' ? 'bg-green-100 text-green-800 border-green-200' :
                                                                seg.status === 'In Progress' ? 'bg-blue-600 text-white border-blue-700' :
                                                                seg.status === 'Paused' ? 'bg-orange-100 text-orange-800 border-orange-200' :
                                                                'bg-gray-100 text-gray-700 border-gray-200'
                                                            }`}>
                                                                {seg.status}
                                                            </span>
                                                            <JobActionsMenu actions={actions} colorScheme="light" size="md" />
                                                        </div>
                                                    </div>

                                                    {/* Lead Engineer Assignment Alert if Unassigned */}
                                                    {!seg.engineerId && (
                                                        <div className="mb-3 p-2.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between">
                                                            <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                                                                <ShieldAlert size={16} className="text-amber-600 flex-shrink-0" />
                                                                <span>At least one engineer (Job Card Owner) is required for this segment</span>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setActiveSegmentForAssignment(seg);
                                                                    setIsAssignModalOpen(true);
                                                                }}
                                                                className="px-2.5 py-1 bg-amber-600 text-white rounded-lg text-xs font-bold hover:bg-amber-700 transition-colors shadow-xs flex items-center gap-1"
                                                            >
                                                                <UserPlus size={13} />
                                                                <span>Assign Lead</span>
                                                            </button>
                                                        </div>
                                                    )}
                                                    
                                                    {/* Technician & Location Badges */}
                                                    <div className="grid grid-cols-2 gap-4 pt-3 border-t border-gray-50">
                                                        <div className="flex flex-col">
                                                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1 flex items-center gap-1">
                                                                <span>Lead Technician</span>
                                                                <span className="text-[9px] text-indigo-600 font-semibold">(Job Card Owner)</span>
                                                            </span>
                                                            <div className="flex items-center gap-2">
                                                                <div className={`w-6 h-6 rounded-lg flex items-center justify-center ${
                                                                    engineer ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-400'
                                                                }`}>
                                                                    <User size={12} />
                                                                </div>
                                                                <span className={`text-sm font-bold ${engineer ? 'text-gray-900' : 'text-amber-600 italic'}`}>
                                                                    {engineer?.name || 'Assignment Required'}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <div className="flex flex-col">
                                                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">Location / Lift</span>
                                                            <div className="flex items-center gap-2">
                                                                <div className="w-6 h-6 rounded-lg bg-gray-100 flex items-center justify-center">
                                                                    <Car size={12} className="text-gray-400" />
                                                                </div>
                                                                <span className="text-sm font-bold text-gray-700">
                                                                    {seg.allocatedLift || 'General Bay'}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {/* Enhanced Labor Tracking & Assists Section (Shown when add-on toggle is ON) */}
                                                    {isLaborTrackingEnabled && (
                                                        <div className="mt-3 pt-3 border-t border-indigo-100 bg-indigo-50/30 -mx-4 -mb-4 p-4 rounded-b-xl space-y-3 border-t">
                                                            {/* Allocated vs Actual Hours */}
                                                            <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-gray-200 shadow-xs">
                                                                <div className="flex items-center gap-2">
                                                                    <Clock size={16} className="text-indigo-600" />
                                                                    <div>
                                                                        <span className="text-xs font-bold text-gray-900 block">Labor Time Tracking</span>
                                                                        <span className="text-[10px] text-gray-400">Allocated vs actual hours to complete</span>
                                                                    </div>
                                                                </div>
                                                                <div className="flex items-center gap-3">
                                                                    <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
                                                                        <span className="text-gray-500 font-medium text-[11px]">Allocated:</span>
                                                                        <input
                                                                            type="number"
                                                                            step="0.25"
                                                                            min="0"
                                                                            value={seg.allocatedHours ?? seg.duration ?? 0}
                                                                            onChange={(e) => handleUpdateSegmentLabor(seg.segmentId, 'allocatedHours', parseFloat(e.target.value) || 0)}
                                                                            className="w-16 px-2 py-1 bg-gray-50 border border-gray-300 rounded-lg font-mono font-bold text-right outline-none focus:border-indigo-500 focus:bg-white text-xs"
                                                                        />
                                                                        <span className="text-gray-400 text-[11px]">hrs</span>
                                                                    </label>
                                                                    <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
                                                                        <span className="text-gray-500 font-medium text-[11px]">Actual:</span>
                                                                        <input
                                                                            type="number"
                                                                            step="0.25"
                                                                            min="0"
                                                                            value={seg.actualHours ?? seg.duration ?? 0}
                                                                            onChange={(e) => handleUpdateSegmentLabor(seg.segmentId, 'actualHours', parseFloat(e.target.value) || 0)}
                                                                            className="w-16 px-2 py-1 bg-gray-50 border border-gray-300 rounded-lg font-mono font-bold text-right outline-none focus:border-indigo-500 focus:bg-white text-xs"
                                                                        />
                                                                        <span className="text-gray-400 text-[11px]">hrs</span>
                                                                    </label>
                                                                </div>
                                                            </div>

                                                            {/* Assists / Helpers Section */}
                                                            <div className="space-y-2">
                                                                <div className="flex items-center justify-between">
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="text-[10px] font-bold text-gray-600 uppercase tracking-widest">
                                                                            Assists & Helpers ({(seg.assists || []).length})
                                                                        </span>
                                                                        {(() => {
                                                                            const actual = seg.actualHours ?? seg.duration ?? 0;
                                                                            const assists = Array.isArray(seg.assists) ? seg.assists : [];
                                                                            const totalAssistPct = assists.reduce((sum, a) => sum + (Number(a.percentage) || 0), 0);
                                                                            const leadPct = Math.max(0, 100 - Math.min(100, totalAssistPct));
                                                                            const leadCredited = actual * (leadPct / 100);
                                                                            return (
                                                                                <span className="text-[10px] font-bold bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full border border-indigo-200">
                                                                                    Lead Share: {leadPct}% ({leadCredited.toFixed(1)} hrs)
                                                                                </span>
                                                                            );
                                                                        })()}
                                                                    </div>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setAssistAddingSegmentId(assistAddingSegmentId === seg.segmentId ? null : seg.segmentId);
                                                                            setSelectedAssistEngineerId('');
                                                                            setAssistPercentage(20);
                                                                            setAssistNotes('');
                                                                        }}
                                                                        className="text-[11px] font-bold text-indigo-700 hover:text-indigo-900 flex items-center gap-1 hover:underline"
                                                                    >
                                                                        <Plus size={13} />
                                                                        <span>{assistAddingSegmentId === seg.segmentId ? 'Cancel Assist' : 'Add Assist'}</span>
                                                                    </button>
                                                                </div>

                                                                {/* List of Active Assists */}
                                                                {(Array.isArray(seg.assists) && seg.assists.length > 0) && (
                                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                                        {seg.assists.map(assist => {
                                                                            const helperEng = safeEngineers.find(e => e.id === assist.engineerId);
                                                                            const actual = seg.actualHours ?? seg.duration ?? 0;
                                                                            const helperCredited = actual * ((assist.percentage || 0) / 100);

                                                                            return (
                                                                                <div key={assist.id} className="flex items-center justify-between p-2.5 bg-white rounded-xl border border-gray-200 text-xs shadow-xs">
                                                                                    <div className="flex items-center gap-2 min-w-0">
                                                                                        <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center font-bold text-xs flex-shrink-0">
                                                                                            {helperEng?.name.substring(0, 2).toUpperCase() || 'AS'}
                                                                                        </div>
                                                                                        <div className="min-w-0">
                                                                                            <div className="font-bold text-gray-900 truncate">{helperEng?.name || 'Helper Technician'}</div>
                                                                                            <div className="text-[10px] text-emerald-600 font-semibold">
                                                                                                {helperCredited.toFixed(1)} hrs credited ({assist.percentage}%)
                                                                                            </div>
                                                                                        </div>
                                                                                    </div>

                                                                                    <div className="flex items-center gap-2 flex-shrink-0">
                                                                                        <div className="flex items-center gap-1">
                                                                                            <input
                                                                                                type="number"
                                                                                                min="1"
                                                                                                max="100"
                                                                                                value={assist.percentage}
                                                                                                onChange={(e) => handleUpdateAssistPercentage(seg.segmentId, assist.id, parseFloat(e.target.value) || 0)}
                                                                                                className="w-12 px-1.5 py-0.5 bg-gray-50 border border-gray-200 rounded-md text-center font-bold font-mono outline-none text-xs"
                                                                                            />
                                                                                            <span className="text-gray-400 font-bold text-xs">%</span>
                                                                                        </div>
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => handleRemoveAssist(seg.segmentId, assist.id)}
                                                                                            className="p-1 text-gray-400 hover:text-red-600 rounded transition-colors"
                                                                                            title="Remove Assist"
                                                                                        >
                                                                                            <Trash2 size={14} />
                                                                                        </button>
                                                                                    </div>
                                                                                </div>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                )}

                                                                {/* Inline Form to Nominate an Assist */}
                                                                {assistAddingSegmentId === seg.segmentId && (
                                                                    <div className="p-3 bg-white rounded-xl border-2 border-indigo-200 space-y-3 animate-in fade-in shadow-xs">
                                                                        <div className="flex items-center justify-between">
                                                                            <span className="text-xs font-bold text-indigo-950">Nominate Helper / Assist</span>
                                                                            <span className="text-[10px] text-gray-500 font-medium">Job Card Owner allows a % of actual time to helper</span>
                                                                        </div>
                                                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                                                            <div className="sm:col-span-2">
                                                                                <select
                                                                                    value={selectedAssistEngineerId}
                                                                                    onChange={(e) => setSelectedAssistEngineerId(e.target.value)}
                                                                                    className="w-full text-xs p-2 border border-gray-300 rounded-lg bg-white font-medium outline-none focus:border-indigo-500"
                                                                                >
                                                                                    <option value="">Select helper engineer...</option>
                                                                                    {safeEngineers
                                                                                        .filter(e => e.id !== seg.engineerId && !(seg.assists || []).some(a => a.engineerId === e.id))
                                                                                        .map(e => (
                                                                                            <option key={e.id} value={e.id}>
                                                                                                {e.name} {e.specialization ? `(${e.specialization})` : ''}
                                                                                            </option>
                                                                                        ))}
                                                                                </select>
                                                                            </div>
                                                                            <div className="flex items-center gap-1.5">
                                                                                <input
                                                                                    type="number"
                                                                                    min="1"
                                                                                    max="100"
                                                                                    value={assistPercentage}
                                                                                    onChange={(e) => setAssistPercentage(Math.min(100, Math.max(1, parseFloat(e.target.value) || 0)))}
                                                                                    className="w-16 text-xs p-1.5 border border-gray-300 rounded-lg text-center font-bold outline-none font-mono"
                                                                                    placeholder="%"
                                                                                />
                                                                                <span className="text-xs font-bold text-gray-500">% time</span>
                                                                            </div>
                                                                        </div>

                                                                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-gray-100">
                                                                            <div className="flex items-center gap-1">
                                                                                {[10, 20, 25, 33, 50].map(pct => (
                                                                                    <button
                                                                                        key={pct}
                                                                                        type="button"
                                                                                        onClick={() => setAssistPercentage(pct)}
                                                                                        className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                                                                                            assistPercentage === pct
                                                                                                ? 'bg-indigo-600 text-white border-indigo-600'
                                                                                                : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                                                                                        }`}
                                                                                    >
                                                                                        {pct}%
                                                                                    </button>
                                                                                ))}
                                                                            </div>
                                                                            <div className="flex items-center gap-2">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => setAssistAddingSegmentId(null)}
                                                                                    className="px-2.5 py-1 text-xs text-gray-500 hover:text-gray-700"
                                                                                >
                                                                                    Cancel
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    disabled={!selectedAssistEngineerId}
                                                                                    onClick={() => handleAddAssist(seg.segmentId, selectedAssistEngineerId, assistPercentage, assistNotes)}
                                                                                    className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-xs transition-colors"
                                                                                >
                                                                                    Confirm Assist
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                        {(!Array.isArray(editableJob.segments) || editableJob.segments.length === 0) && (
                                            <div className="text-center py-12 px-4 bg-gray-50 rounded-xl border-2 border-dashed border-gray-200">
                                                <CalendarDays size={48} className="mx-auto text-gray-300 mb-3" />
                                                <h3 className="text-sm font-bold text-gray-900 mb-1">No Active Segments</h3>
                                                <p className="text-xs text-gray-500 italic max-w-xs mx-auto">This job has no time segments allocated on the schedule timeline.</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </main>

                <footer className="flex-shrink-0 flex flex-col sm:flex-row justify-between items-stretch sm:items-center p-3 sm:p-4 border-t bg-white gap-3">
                    <div className="flex justify-center sm:justify-start">
                        {onDelete && !isReadOnly && (
                            <button
                                type="button"
                                onClick={() => setConfirmation({
                                    isOpen: true,
                                    title: 'Confirm Cancellation',
                                    message: 'Are you sure you want to cancel this job? This action cannot be undone.',
                                    type: 'danger',
                                    onConfirm: () => {
                                        if(editableJob) onDelete(editableJob.id);
                                        onClose();
                                    }
                                })}
                                className="flex items-center gap-2 py-2 px-4 bg-red-600 text-white rounded-lg hover:bg-red-700 text-xs sm:text-sm font-semibold w-full sm:w-auto justify-center"
                            >
                                <Ban size={14} /> Cancel Job
                            </button>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2">
                        {editableJob?.inspectionTemplateId && (
                            <div className="flex items-center gap-2 mr-auto sm:mr-0">
                                <input type="checkbox" id="print-blank-sheet" checked={printBlankSheet} onChange={(e) => setPrintBlankSheet(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500" />
                                <label htmlFor="print-blank-sheet" className="text-[10px] sm:text-xs text-gray-700">Blank Inspection Sheet</label>
                            </div>
                        )}
                        <button type="button" onClick={triggerPrint} className="flex items-center gap-2 py-2 px-3 sm:px-4 bg-gray-100 text-gray-800 rounded-lg hover:bg-gray-200 text-xs sm:text-sm font-semibold" disabled={isPrinting}>
                            <Printer size={14} /> <span className="hidden sm:inline">{isPrinting ? 'Loading...' : 'Print Card'}</span><span className="sm:hidden">Print</span>
                        </button>
                        <button type="button" onClick={onClose} className="py-2 px-3 sm:px-4 bg-gray-100 rounded-lg font-semibold text-xs sm:text-sm">Close</button>
                        {onGenerateInvoice && editableJob && (
                            <button type="button" onClick={() => { handleSaveMain(); onGenerateInvoice(editableJob.id); }} className="flex items-center gap-2 py-2 px-3 sm:px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg text-xs sm:text-sm shadow-sm" title="Convert Job to Invoice">
                                <FileText size={14} /> <span className="hidden sm:inline">Convert to Invoice</span><span className="sm:hidden">Invoice</span>
                            </button>
                        )}
                        <button type="button" onClick={() => handleSaveMain(false)} className="flex items-center gap-2 py-2 px-3 sm:px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg disabled:opacity-50 text-xs sm:text-sm" disabled={isReadOnly || isRaisingPOs}><Save size={14}/> Save</button>
                        <button type="button" onClick={() => handleSaveMain(true)} className="flex items-center gap-2 py-2 px-3 sm:px-4 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg disabled:opacity-50 text-xs sm:text-sm shadow-sm" disabled={isReadOnly || isRaisingPOs || !editableEstimate} title="Save job and create/sync Purchase Orders from parts on this job">
                            {isRaisingPOs ? <Loader2 size={14} className="animate-spin" /> : <Package size={14} />}
                            <span>{isRaisingPOs ? 'Creating POs...' : 'Save & Create POs'}</span>
                        </button>
                    </div>
                </footer>
            </div>

            {/* Print Containers (Hidden as they are handled by usePrint) */}
            <div className="hidden">
            </div>

            {isMediaModalOpen && (
                <MediaManagerModal 
                    isOpen={isMediaModalOpen}
                    onClose={() => setIsMediaModalOpen(false)}
                    title={mediaModalTitle}
                    initialMedia={mediaModalData}
                    onSave={onMediaSaveCallback}
                />
            )}

            <MediaLightbox 
                isOpen={isLightboxOpen}
                onClose={() => setIsLightboxOpen(false)}
                mediaIds={editableJob.checkInPhotos?.map(p => p.id) || []}
                initialIndex={lightboxIndex}
            />

            {isPartModalOpen && (
                 <PartFormModal 
                    isOpen={isPartModalOpen} 
                    onClose={() => { setIsPartModalOpen(false); setPartToEdit(null); setTargetLineItemId(null); }} 
                    onSave={handleSavePart} 
                    part={partToEdit || { id: `new_${Date.now()}`, partNumber: '', description: '', stockQuantity: 0, costPrice: 0, salePrice: 0, taxCodeId: standardTaxRateId || '', defaultSupplierId: '', isStockItem: false }}
                    suppliers={safeSuppliers} 
                    taxRates={safeTaxRates} 
                />
            )}
            {isPackageModalOpen && editableJob && <ServicePackageFormModal isOpen={isPackageModalOpen} onClose={() => setIsPackageModalOpen(false)} onSave={async (pkg) => { const savedPackage = await handleSaveItem(setServicePackages, pkg, 'brooks_servicePackages'); addPackage(savedPackage.id); setIsPackageModalOpen(false); }} servicePackage={suggestedPackage} taxRates={safeTaxRates} entityId={editableJob.entityId || ((safeBusinessEntities)[0]?.id || '')} businessEntities={safeBusinessEntities} parts={safeParts} />}
            {isMotBookingOpen && editableJob && (
                <MOTBookingModal 
                    isOpen={isMotBookingOpen}
                    onClose={() => setIsMotBookingOpen(false)}
                    onSelect={handleMotSelect}
                    entityId={editableJob.entityId || ''}
                    initialDate={editableJob.scheduledDate}
                />
            )}
            {isAssignModalOpen && activeSegmentForAssignment && (
                <AssignEngineerModal 
                    isOpen={isAssignModalOpen}
                    onClose={() => {
                        setIsAssignModalOpen(false);
                        setActiveSegmentForAssignment(null);
                    }}
                    engineers={safeEngineers}
                    jobInfo={{ resourceName: activeSegmentForAssignment.description || 'Segment' }}
                    initialStartSegmentIndex={activeSegmentForAssignment.scheduledStartSegment || 0}
                    initialEngineerId={activeSegmentForAssignment.engineerId}
                    timeSegments={TIME_SEGMENTS}
                    onAssign={(engineerId) => {
                        if (editableJob && activeSegmentForAssignment) {
                            const targetSegId = activeSegmentForAssignment.segmentId || activeSegmentForAssignment.id || '';
                            const currentSegments = Array.isArray(editableJob.segments) ? editableJob.segments : [];
                            const updatedSegments = currentSegments.map(s => 
                                (s.segmentId === targetSegId || s.id === targetSegId || (!targetSegId && currentSegments.length === 1))
                                    ? { ...s, engineerId }
                                    : s
                            );
                            setEditableJob(prev => prev ? { ...prev, segments: updatedSegments } : prev);
                            handleReassignEngineer(editableJob.id, targetSegId, engineerId);
                            setIsAssignModalOpen(false);
                            setActiveSegmentForAssignment(null);
                        }
                    }}
                />
            )}

            {isFindingModalOpen && editableJob && (
                <FastTrackFindingModal
                    isOpen={isFindingModalOpen}
                    onClose={() => setIsFindingModalOpen(false)}
                    job={editableJob}
                    vehicle={vehicle}
                    customer={customer}
                    onSaveJob={async (updatedJob) => {
                        setEditableJob(updatedJob);
                        await handleSaveItem(setJobs, updatedJob, 'brooks_jobs');
                    }}
                />
            )}

            {isFindingReviewModalOpen && editableJob && (
                <FindingReviewModal
                    isOpen={isFindingReviewModalOpen}
                    onClose={() => setIsFindingReviewModalOpen(false)}
                    job={editableJob}
                    vehicle={vehicle}
                    customer={customer}
                    onSaveJob={async (updatedJob) => {
                        setEditableJob(updatedJob);
                        await handleSaveItem(setJobs, updatedJob, 'brooks_jobs');
                    }}
                    onCreateEstimateFromFinding={onRaiseEstimateForFinding}
                    onCreateEstimateFromAllFindings={onRaiseEstimateFromAllFindings}
                />
            )}

            {isMonthlyTallyOpen && (
                <MonthlyLaborTallyModal
                    isOpen={isMonthlyTallyOpen}
                    onClose={() => setIsMonthlyTallyOpen(false)}
                    jobs={safeJobs}
                    engineers={safeEngineers}
                    businessEntities={safeBusinessEntities}
                    vehicles={safeVehicles}
                    selectedEntityId={editableJob?.entityId}
                    onOpenJob={(jobId) => {
                        setIsMonthlyTallyOpen(false);
                    }}
                />
            )}

            {isCustomerModalOpen && (
                <CustomerFormModal
                    isOpen={isCustomerModalOpen}
                    onClose={() => setIsCustomerModalOpen(false)}
                    onSave={async (newCustomer) => {
                        await handleSaveItem(data.setCustomers, newCustomer, 'brooks_customers');
                        await handleAssignCustomer(newCustomer.id);
                        setIsCustomerModalOpen(false);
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
                    existingCustomers={safeCustomers}
                    vehicles={safeVehicles}
                    jobs={safeJobs}
                />
            )}
        </div>
    );
};

export default EditJobModal;
