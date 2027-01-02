import React, { useState, useEffect, useMemo, useCallback } from 'react';
import ReactDOM from 'react-dom/client';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { PurchaseOrder, PurchaseOrderLineItem, Supplier, BusinessEntity, TaxRate, Part, Vehicle, Customer, Job, Estimate, EstimateLineItem, ServicePackage } from '../types';
import { Save, PlusCircle, Trash2, X, CheckSquare, ArrowDownCircle, AlertTriangle, Info, Printer, Mail, Phone, Plus, RefreshCw, ArrowRightLeft } from 'lucide-react';
import { useData } from '../core/state/DataContext';
import { findServicePackageMatchesForPO, ServicePackageSyncPreview } from '../utils/servicePackagePriceSync';
import UpdateServicePackagePricingModal from './UpdateServicePackagePricingModal';
import { formatDate } from '../core/utils/dateUtils';
import { formatCurrency } from '../utils/formatUtils';
import useToaster from '../hooks/useToaster';
import { HoverInfo } from './shared/HoverInfo';
import PartFormModal from './PartFormModal';
import { PurchaseOrderPrint } from './PurchaseOrderPrint';
import EmailPurchaseOrderModal from './EmailPurchaseOrderModal';
import { RfqPurchaseOrderModal } from './RfqPurchaseOrderModal';
import { sendOutboundEmail } from '../core/services/emailService';
import { useWorkshopActions } from '../core/hooks/useWorkshopActions';
import { useApp } from '../core/state/AppContext';
import SearchableSelect from './SearchableSelect';
import { calculatePackagePrices } from '../core/utils/packageUtils';

interface PurchaseOrderLineItemRowProps {
    item: PurchaseOrderLineItem;
    parts: Part[];
    onLineItemChange: (id: string, field: keyof PurchaseOrderLineItem, value: any) => void;
    onRemoveLineItem: (id: string) => void;
    isReceivingDisabled: boolean;
    isOrderedOrLater: boolean;
    isCredit: boolean;
    isNewItem: boolean;
    isLockedByJob: boolean;
    onAddNewPart: (lineItemId: string, searchTerm: string) => void;
    onTransferLineItem?: (item: PurchaseOrderLineItem) => void;
    isSelected?: boolean;
    onToggleSelect?: (itemId: string) => void;
}

const PurchaseOrderLineItemRow: React.FC<PurchaseOrderLineItemRowProps> = ({
    item,
    parts,
    onLineItemChange,
    onRemoveLineItem,
    isReceivingDisabled,
    isOrderedOrLater,
    isCredit,
    isNewItem,
    isLockedByJob,
    onAddNewPart,
    onTransferLineItem,
    isSelected,
    onToggleSelect,
}) => {
    const [descriptionSearch, setDescriptionSearch] = useState(item.description || '');
    const [partSearchTerm, setPartSearchTerm] = useState(item.description || item.partNumber || '');
    const [activeField, setActiveField] = useState<'description' | 'partNumber' | null>(null);

    const filteredParts = useMemo(() => {
        if (partSearchTerm.length < 2) return [];
        const lowerSearch = partSearchTerm.toLowerCase();
        return parts.filter(p =>
            p.description.toLowerCase().includes(lowerSearch) ||
            p.partNumber.toLowerCase().includes(lowerSearch)
        ).slice(0, 10);
    }, [partSearchTerm, parts]);

    const handleSelectPart = (part: Part) => {
        onLineItemChange(item.id, 'partNumber', part.partNumber);
        onLineItemChange(item.id, 'description', part.description);
        onLineItemChange(item.id, 'unitPrice', part.costPrice);
        onLineItemChange(item.id, 'supplierId', part.defaultSupplierId);
        onLineItemChange(item.id, 'partId', part.id);
        setDescriptionSearch(part.description);
        setPartSearchTerm(part.description);
        setActiveField(null);
    };

    useEffect(() => {
        setDescriptionSearch(item.description || '');
    }, [item.description]);

    const fieldsDisabled = isOrderedOrLater && !isNewItem;
    const ordered = item.quantity || 0;
    const received = item.receivedQuantity || 0;
    const isFullyReceived = isCredit ? (Math.abs(received) >= Math.abs(ordered)) : (received >= ordered && ordered > 0);
    const isPendingReturn = item.returnStatus === 'Pending';
    const canReceive = !isReceivingDisabled && !isCredit;
    const hasBeenReceived = (item.receivedQuantity || 0) > 0;

    return (
        <div className={`grid grid-cols-12 gap-2 items-start p-2 border bg-white rounded-lg ${isFullyReceived && isOrderedOrLater ? 'bg-green-50/50' : ''} ${isPendingReturn ? 'bg-amber-50 border-amber-200' : ''} ${isCredit ? 'bg-red-50/30' : ''}`}>
            <div className="col-span-4 relative flex items-center gap-1.5">
                {!hasBeenReceived && !isCredit && onToggleSelect && (
                    <input
                        type="checkbox"
                        checked={!!isSelected}
                        onChange={() => onToggleSelect(item.id)}
                        className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 shrink-0 cursor-pointer"
                        title="Select item to split to another supplier PO"
                    />
                )}
                <input
                    type="text"
                    placeholder="Search Description or Part No..."
                    value={descriptionSearch}
                    onChange={e => {
                        setDescriptionSearch(e.target.value);
                        setPartSearchTerm(e.target.value);
                        onLineItemChange(item.id, 'description', e.target.value);
                        setActiveField('description');
                    }}
                    onFocus={() => {
                        setPartSearchTerm(descriptionSearch || item.partNumber || '');
                        setActiveField('description');
                    }}
                    onBlur={() => setTimeout(() => setActiveField(null), 200)}
                    className="w-full p-1 border rounded disabled:bg-gray-100 disabled:cursor-not-allowed text-sm"
                    disabled={isFullyReceived || isPendingReturn}
                />
                {activeField === 'description' && (
                    <div className="absolute z-20 w-full bg-white border rounded-md mt-1 max-h-60 overflow-y-auto shadow-lg">
                        {filteredParts.map(part => (
                            <div key={part.id} onMouseDown={() => handleSelectPart(part)} className="p-2 hover:bg-indigo-50 cursor-pointer">
                                <p className="font-bold text-sm">{part.description}</p>
                                <p className="text-xs text-gray-500">{part.partNumber}</p>
                                <p className="text-xs text-gray-500">Stock: {part.stockQuantity}</p>
                            </div>
                        ))}
                        <div onMouseDown={() => onAddNewPart(item.id, descriptionSearch || item.partNumber || '')} className="p-2 bg-indigo-50 hover:bg-indigo-100 cursor-pointer text-sm text-indigo-700 font-semibold border-t flex items-center gap-1">
                            <Plus size={14} /> Create New Part
                        </div>
                    </div>
                )}
            </div>

            <div className="col-span-2 relative">
                <input
                    type="text"
                    placeholder="Part Number"
                    value={item.partNumber || ''}
                    onChange={e => {
                        const val = e.target.value;
                        onLineItemChange(item.id, 'partNumber', val);
                        setPartSearchTerm(val);
                        setActiveField('partNumber');
                    }}
                    onFocus={() => {
                        setPartSearchTerm(item.partNumber || descriptionSearch || '');
                        setActiveField('partNumber');
                    }}
                    onBlur={() => setTimeout(() => setActiveField(null), 200)}
                    className="w-full p-1 border rounded disabled:bg-gray-100 disabled:cursor-not-allowed text-sm font-medium"
                    disabled={isFullyReceived || isPendingReturn}
                />
                {activeField === 'partNumber' && (
                    <div className="absolute z-20 w-64 left-0 bg-white border rounded-md mt-1 max-h-60 overflow-y-auto shadow-lg">
                        {filteredParts.map(part => (
                            <div key={part.id} onMouseDown={() => handleSelectPart(part)} className="p-2 hover:bg-indigo-50 cursor-pointer">
                                <p className="font-bold text-sm font-mono text-indigo-700">{part.partNumber}</p>
                                <p className="text-xs text-gray-600 truncate">{part.description}</p>
                                <p className="text-xs text-gray-400">Stock: {part.stockQuantity}</p>
                            </div>
                        ))}
                        <div onMouseDown={() => onAddNewPart(item.id, item.partNumber || descriptionSearch || '')} className="p-2 bg-indigo-50 hover:bg-indigo-100 cursor-pointer text-sm text-indigo-700 font-semibold border-t flex items-center gap-1">
                            <Plus size={14} /> Create New Part
                        </div>
                    </div>
                )}
            </div>
            <input type="number" step="1" value={item.quantity ?? 0} onChange={e => onLineItemChange(item.id, 'quantity', e.target.value)} className={`col-span-1 p-1 border rounded text-right disabled:bg-gray-100 disabled:cursor-not-allowed text-sm ${isCredit ? 'text-red-600 font-bold' : ''}`} disabled={fieldsDisabled || (isLockedByJob && !!item.jobLineItemId && isOrderedOrLater)} />

            <div className="col-span-1 relative">
                <input
                    type="number"
                    step="1"
                    value={item.receivedQuantity ?? ''}
                    onChange={e => onLineItemChange(item.id, 'receivedQuantity', e.target.value)}
                    placeholder="0"
                    className={`w-full p-1 border rounded text-right disabled:bg-gray-100 text-sm`}
                    disabled={isReceivingDisabled}
                    title={`Ordered: ${ordered}`}
                />
            </div>

            <input type="number" step="0.01" value={item.unitPrice ?? 0} onChange={e => onLineItemChange(item.id, 'unitPrice', e.target.value)} className="col-span-2 p-1 border rounded text-right text-sm disabled:bg-gray-100" placeholder="Unit Cost" disabled={isFullyReceived || isPendingReturn} />

            <div className="col-span-1 text-right text-sm font-bold bg-gray-50 p-1 rounded border border-gray-100 flex items-center justify-end">
                {formatCurrency((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0))}
            </div>

            <div className="col-span-1 flex justify-center items-center gap-1">
                {!hasBeenReceived && !isCredit && onTransferLineItem && (
                    <button
                        type="button"
                        onClick={() => onTransferLineItem(item)}
                        className="p-1 text-indigo-600 hover:bg-indigo-50 rounded cursor-pointer"
                        title="Transfer / Reorder this item from another supplier"
                    >
                        <ArrowRightLeft size={14} />
                    </button>
                )}
                {canReceive && hasBeenReceived ? (
                    <button type="button" onClick={() => onLineItemChange(item.id, 'returnStatus', isPendingReturn ? 'None' : 'Pending')} className={`p-1 rounded ${isPendingReturn ? 'bg-amber-100 text-amber-600' : 'text-gray-300 hover:text-amber-500'}`} title={isPendingReturn ? 'Cancel Return Request' : 'Mark Item for Return'}>
                        <AlertTriangle size={16} fill={isPendingReturn ? "currentColor" : "none"} />
                    </button>
                ) : (
                    <button
                        onClick={() => onRemoveLineItem(item.id)}
                        className="text-red-500 hover:text-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Delete Line Item"
                        disabled={(isOrderedOrLater && hasBeenReceived) || (isLockedByJob && !!item.jobLineItemId && isOrderedOrLater)}
                    >
                        <Trash2 size={14} />
                    </button>
                )}
            </div>
        </div>
    );
};

interface PurchaseOrderFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (po: PurchaseOrder, updatedParts?: Part[], updatedEstimate?: Estimate) => void;
    onSavePart: (part: Part) => void;
    purchaseOrder: PurchaseOrder | null;
    suppliers: Supplier[];
    taxRates: TaxRate[];
    businessEntities: BusinessEntity[];
    allPurchaseOrders: PurchaseOrder[];
    selectedEntityId: string;
    parts: Part[];
    estimates: Estimate[];
    setParts: React.Dispatch<React.SetStateAction<Part[]>>;
    onViewPurchaseOrder?: (po: PurchaseOrder) => void;
    jobId?: string;
    jobs: Job[];
    vehicles: Vehicle[];
    customers: Customer[];
    setJobs: React.Dispatch<React.SetStateAction<Job[]>>;
    servicePackages: ServicePackage[];
    setServicePackages?: React.Dispatch<React.SetStateAction<ServicePackage[]>>;
    generatePurchaseOrderId: (allPurchaseOrders: PurchaseOrder[], entityShortCode: string) => string;
    forceRefresh: (collectionKey: string) => Promise<void>;
}

const PurchaseOrderFormModal: React.FC<PurchaseOrderFormModalProps> = ({
    isOpen, onClose, onSave, onSavePart, purchaseOrder, suppliers, taxRates, businessEntities, allPurchaseOrders, selectedEntityId, parts, setParts, estimates,
    onViewPurchaseOrder, jobId, jobs, vehicles, customers, setJobs, servicePackages, setServicePackages: propSetServicePackages, generatePurchaseOrderId, forceRefresh
}) => {
    const { setConfirmation } = useApp();
    const { handleDeletePurchaseOrder } = useWorkshopActions();
    const dataContext = useData();
    const effectiveSetServicePackages = propSetServicePackages || dataContext.setServicePackages;
    const [priceSyncModalOpen, setPriceSyncModalOpen] = useState(false);
    const [priceSyncPreview, setPriceSyncPreview] = useState<ServicePackageSyncPreview | null>(null);
    const [formData, setFormData] = useState<Partial<PurchaseOrder>>({
        lineItems: [],
        supplierId: '',
        vehicleRegistrationRef: '',
        supplierReference: '',
        secondarySupplierReference: '',
        notes: '',
        status: 'Draft',
        type: 'Standard',
        orderDate: formatDate(new Date()),
        supplierInvoiceDate: '',
        jobId: '',
    });
    const { showError, showSuccess } = useToaster();
    const [isAddingPart, setIsAddingPart] = useState(false);
    const [newPart, setNewPart] = useState<Partial<Part> | null>(null);
    const [targetLineItemId, setTargetLineItemId] = useState<string | null>(null);
    const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
    const [isPrinting, setIsPrinting] = useState(false);
    const [refAssignMode, setRefAssignMode] = useState<'car_job' | 'consumable' | 'individual'>('car_job');
    const [showRefHelper, setShowRefHelper] = useState(false);
    const [transferItems, setTransferItems] = useState<PurchaseOrderLineItem[]>([]);
    const [selectedLineIds, setSelectedLineIds] = useState<Set<string>>(new Set());
    const [transferSupplierId, setTransferSupplierId] = useState<string>('');
    const [transferTargetPoId, setTransferTargetPoId] = useState<string>('NEW');
    const [transferUnitPrice, setTransferUnitPrice] = useState<string>('');
    const [isTransferring, setIsTransferring] = useState(false);
    const [isRfqModalOpen, setIsRfqModalOpen] = useState(false);

    const saveAndLinkPo = useCallback((poToSave: PurchaseOrder, updatedParts?: Part[], updatedEstimate?: Estimate) => {
        onSave(poToSave, updatedParts, updatedEstimate);
    }, [onSave]);

    const partsMap = useMemo(() => new Map(parts.map(p => [p.partNumber.toLowerCase(), p])), [parts]);
    const standardTaxRate = useMemo(() => taxRates.find(t => t.code === 'T1') || taxRates[0], [taxRates]);

    const originalLineItemIds = useMemo(() =>
        purchaseOrder ? new Set(purchaseOrder.lineItems.map(item => item.id)) : new Set()
        , [purchaseOrder]);

    const { associatedVehicle, associatedCustomer } = useMemo(() => {
        let vehicle: Vehicle | null | undefined = null;
        let customer: Customer | null | undefined = null;
        const targetJobId = formData.jobId;

        if (targetJobId && jobs && vehicles && customers) {
            const job = jobs.find(j => j.id === targetJobId);
            if (job) {
                vehicle = vehicles.find(v => v.id === job.vehicleId);
                customer = customers.find(c => c.id === job.customerId);
            }
        } else if (purchaseOrder && vehicles && customers) {
            const job = jobs.find(j => j.id === purchaseOrder.jobId);
            if (job) {
                vehicle = vehicles.find(v => v.id === job.vehicleId);
                customer = customers.find(c => c.id === job.customerId);
            }
        }

        return { associatedVehicle: vehicle, associatedCustomer: customer };
    }, [formData.jobId, purchaseOrder, jobs, vehicles, customers]);

    const carJobOptions = useMemo(() => {
        const vehMap = new Map((vehicles || []).map(v => [v.id, v]));
        const custMap = new Map((customers || []).map(c => [c.id, c]));
        const jobOpts = [...(jobs || [])]
            .filter(j => j.status !== 'Cancelled' && j.status !== 'Archived')
            .sort((a, b) => (b.createdAt || b.id).localeCompare(a.createdAt || a.id))
            .slice(0, 300)
            .map(j => {
                const v = j.vehicleId ? vehMap.get(j.vehicleId) : undefined;
                const c = j.customerId ? custMap.get(j.customerId) : undefined;
                const reg = v?.registration || 'NO REG';
                const vehLabel = v ? `${v.make || ''} ${v.model || ''}`.trim() : '';
                const custLabel = c ? `${c.forename || ''} ${c.surname || ''}`.trim() : '';
                return {
                    value: `job:${j.id}`,
                    label: `${reg}${vehLabel ? ` · ${vehLabel}` : ''} — Job ${j.id}${custLabel ? ` (${custLabel})` : ''}${j.description ? `: ${j.description.slice(0, 40)}` : ''}`,
                };
            });
        const vehOpts = (vehicles || [])
            .filter(v => v.registration)
            .slice(0, 300)
            .map(v => ({
                value: `veh:${v.id}`,
                label: `${v.registration} · ${v.make || ''} ${v.model || ''} (Vehicle only)`.trim(),
            }));
        return [...jobOpts, ...vehOpts];
    }, [jobs, vehicles, customers]);

    const individualOptions = useMemo(() => {
        return (customers || [])
            .filter(c => !c.isArchived)
            .map(c => {
                const fullName = `${c.forename || ''} ${c.surname || ''}`.trim() || c.companyName || c.id;
                return {
                    value: fullName,
                    label: `${fullName}${c.companyName ? ` (${c.companyName})` : ''}${c.postcode ? ` · ${c.postcode}` : ''}`,
                };
            });
    }, [customers]);

    const handleSelectCarOrJob = (val: string | null) => {
        if (!val) return;
        if (val.startsWith('job:')) {
            const targetJobId = val.slice(4);
            const job = (jobs || []).find(j => j.id === targetJobId);
            const veh = job?.vehicleId ? (vehicles || []).find(v => v.id === job.vehicleId) : undefined;
            setFormData(prev => ({
                ...prev,
                jobId: targetJobId,
                vehicleRegistrationRef: veh?.registration || prev.vehicleRegistrationRef || targetJobId,
            }));
        } else if (val.startsWith('veh:')) {
            const targetVehId = val.slice(4);
            const veh = (vehicles || []).find(v => v.id === targetVehId);
            if (veh) {
                setFormData(prev => ({
                    ...prev,
                    vehicleRegistrationRef: veh.registration,
                }));
            }
        }
    };

    const title = useMemo(() => {
        if (!formData?.id) return 'Create New Purchase Order';
        if (formData.type === 'Credit') return `Credit Note Request #${formData.id}`;
        return `Edit Purchase Order #${formData.id}`;
    }, [formData.id, formData.type]);

    const statusOptions = useMemo(() => {
        if (formData.type === 'Credit') {
            return ['Draft', 'Awaiting Supplier Action', 'Finalized', 'Cancelled'];
        }
        return ['Draft', 'Ordered', 'Partially Received', 'Received', 'Cancelled'];
    }, [formData.type]);

    useEffect(() => {
        if (!isOpen) return;

        setFormData(prev => {
            if (purchaseOrder) {
                // Prevent background sync from overwriting local changes if we're already editing this PO
                if (prev && prev.id === purchaseOrder.id) return prev;

                const data = JSON.parse(JSON.stringify(purchaseOrder));
                const rawId = data.supplierId || data.supplier?.id || data.SupplierId || "";

                const isNewlyGenerated = !data.id && (data.lineItems || []).length > 0;
                let lineItemsToSet = data.lineItems || [];

                if (isNewlyGenerated) {
                    lineItemsToSet = lineItemsToSet.filter((item: PurchaseOrderLineItem) => {
                        if (!item.partNumber) return true;
                        const part = partsMap.get(item.partNumber.toLowerCase());
                        return !part || !part.isStockItem;
                    });
                }

                return {
                    ...data,
                    supplierId: String(rawId),
                    vehicleRegistrationRef: data.vehicleRegistrationRef || '',
                    supplierReference: data.supplierReference || '',
                    secondarySupplierReference: data.secondarySupplierReference || '',
                    supplierInvoiceDate: data.supplierInvoiceDate || '',
                    notes: data.notes || '',
                    status: data.status || 'Draft',
                    type: data.type || 'Standard',
                    lineItems: lineItemsToSet,
                    jobId: data.jobId || ''
                };
            } else {
                // Only reset if we don't have a partial form or the jobId has changed
                if (prev && !prev.id && prev.jobId === (jobId || '')) return prev;

                return {
                    entityId: selectedEntityId,
                    supplierId: '',
                    orderDate: formatDate(new Date()),
                    status: 'Draft',
                    lineItems: [],
                    notes: '',
                    vehicleRegistrationRef: '',
                    supplierReference: '',
                    secondarySupplierReference: '',
                    supplierInvoiceDate: '',
                    type: 'Standard',
                    jobId: jobId || '',
                };
            }
        });
    }, [purchaseOrder, isOpen, selectedEntityId, jobId]);

    const isReceivingDisabled = useMemo(() => formData.status === 'Draft', [formData.status]);
    const isOrderedOrLater = useMemo(() => ['Ordered', 'Partially Received', 'Received'].includes(formData.status || ''), [formData.status]);
    const isOriginalStatusReceived = useMemo(() => purchaseOrder?.status === 'Received', [purchaseOrder]);
    const isLockedByJob = useMemo(() => !!formData.jobId, [formData.jobId]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
    };

    const handleLineItemChange = useCallback((id: string, field: keyof PurchaseOrderLineItem, value: any) => {
        setFormData(prev => ({
            ...prev,
            lineItems: (prev.lineItems || []).map(item => {
                if (item.id === id) {
                    const numericFields = ['quantity', 'unitPrice', 'receivedQuantity'];
                    let processedValue = value;
                    if (numericFields.includes(field as string)) {
                        const num = parseFloat(value);
                        processedValue = isNaN(num) ? 0 : num;
                    }
                    return { ...item, [field]: processedValue };
                }
                return item;
            })
        }));
    }, []);

    const addLineItem = (isLabor: boolean = false) => {
        const newItem: PurchaseOrderLineItem = {
            id: crypto.randomUUID(),
            partNumber: isLabor ? 'LABOUR' : '',
            description: isLabor ? 'Subcontracted Labour' : '',
            quantity: 1,
            unitPrice: 0,
            taxCodeId: standardTaxRate?.id || '',
            supplierId: formData.supplierId || ''
        };
        setFormData(prev => ({ ...prev, lineItems: [...(prev.lineItems || []), newItem] }));
    };

    const addPackage = (pkg: ServicePackage) => {
        if (!pkg) return;
        const { net } = calculatePackagePrices(pkg, taxRates);

        const newItems: PurchaseOrderLineItem[] = [];

        // Add the main package header if it has a price (rare on PO but possible for fixed-price subcon packages)
        if (net > 0) {
            newItems.push({
                id: crypto.randomUUID(),
                description: pkg.name || 'Service Package',
                partNumber: 'PACKAGE',
                quantity: 1,
                unitPrice: net,
                taxCodeId: pkg.taxCodeId || standardTaxRate?.id || '',
                supplierId: formData.supplierId || ''
            });
        }

        if (pkg.costItems) {
            pkg.costItems.forEach(costItem => {
                const part = (costItem.partId ? (parts || []).find(p => p.id === costItem.partId) : null) || (costItem.partNumber ? (parts || []).find(p => p.partNumber === costItem.partNumber) : null);
                newItems.push({
                    id: crypto.randomUUID(),
                    description: costItem.description || '',
                    partNumber: costItem.partNumber || '',
                    quantity: costItem.quantity || 1,
                    unitPrice: costItem.unitCost || 0,
                    taxCodeId: costItem.taxCodeId || standardTaxRate?.id || '',
                    supplierId: part?.defaultSupplierId || costItem.supplierId || formData.supplierId || ''
                });
            });
        }

        setFormData(prev => ({ ...prev, lineItems: [...(prev.lineItems || []), ...newItems] }));
    };

    const removeLineItem = useCallback((id: string) => {
        setFormData(prev => ({ ...prev, lineItems: (prev.lineItems || []).filter(item => item.id !== id) }));
    }, []);

    const openTransferModal = useCallback((item: PurchaseOrderLineItem) => {
        setTransferItems([item]);
        setTransferSupplierId('');
        setTransferTargetPoId('NEW');
        setTransferUnitPrice(String(item.unitPrice ?? 0));
    }, []);

    const toggleSelectLine = useCallback((itemId: string) => {
        setSelectedLineIds(prev => {
            const next = new Set(prev);
            if (next.has(itemId)) next.delete(itemId);
            else next.add(itemId);
            return next;
        });
    }, []);

    const openBatchTransferModal = useCallback(() => {
        const items = (formData.lineItems || []).filter(li => selectedLineIds.has(li.id) && (li.receivedQuantity || 0) === 0);
        if (items.length === 0) return;
        setTransferItems(items);
        setTransferSupplierId('');
        setTransferTargetPoId('NEW');
        setTransferUnitPrice(items.length === 1 ? String(items[0].unitPrice ?? 0) : '');
    }, [formData.lineItems, selectedLineIds]);

    const unsentDraftPos = useMemo(() => {
        return allPurchaseOrders
            .filter(po => po.id !== formData.id && po.status === 'Draft')
            .sort((a, b) => {
                const aSupMatch = transferSupplierId && String(a.supplierId) === String(transferSupplierId) ? 0 : 1;
                const bSupMatch = transferSupplierId && String(b.supplierId) === String(transferSupplierId) ? 0 : 1;
                if (aSupMatch !== bSupMatch) return aSupMatch - bSupMatch;
                const aJobMatch = formData.jobId && a.jobId === formData.jobId ? 0 : 1;
                const bJobMatch = formData.jobId && b.jobId === formData.jobId ? 0 : 1;
                if (aJobMatch !== bJobMatch) return aJobMatch - bJobMatch;
                return String(b.id).localeCompare(String(a.id));
            });
    }, [allPurchaseOrders, formData.id, formData.jobId, transferSupplierId]);

    const handleConfirmTransfer = async () => {
        if (transferItems.length === 0 || !transferSupplierId) {
            showError('Please select a target supplier.');
            return;
        }
        setIsTransferring(true);
        try {
            const isSingle = transferItems.length === 1;
            const parsedSinglePrice = parseFloat(transferUnitPrice);
            const targetSupplier = suppliers.find(s => String(s.id) === String(transferSupplierId));
            const entity = businessEntities.find(e => e.id === (formData.entityId || selectedEntityId));
            const entityShortCode = entity?.shortCode || 'UNK';

            let existingDraft: PurchaseOrder | undefined;
            if (transferTargetPoId && transferTargetPoId !== 'NEW') {
                existingDraft = allPurchaseOrders.find(
                    po => po.id === transferTargetPoId && po.id !== formData.id && po.status === 'Draft'
                );
                if (!existingDraft) {
                    showError(`PO #${transferTargetPoId} is no longer an unsent (Draft) PO.`);
                    setIsTransferring(false);
                    return;
                }
            }

            const effectiveSupplierId = existingDraft?.supplierId
                ? String(existingDraft.supplierId)
                : transferSupplierId;

            const idMap = new Map<string, string>();
            const transferredLines: PurchaseOrderLineItem[] = transferItems.map(src => {
                const newId = crypto.randomUUID();
                idMap.set(src.id, newId);
                return {
                    ...src,
                    id: newId,
                    supplierId: effectiveSupplierId,
                    unitPrice: isSingle && Number.isFinite(parsedSinglePrice) ? parsedSinglePrice : (src.unitPrice || 0),
                    receivedQuantity: 0,
                    returnStatus: 'None',
                };
            });

            let targetPo: PurchaseOrder;
            if (existingDraft) {
                targetPo = {
                    ...existingDraft,
                    lineItems: [...(existingDraft.lineItems || []), ...transferredLines],
                };
            } else {
                const newPoId = generatePurchaseOrderId(allPurchaseOrders, entityShortCode);
                targetPo = {
                    id: newPoId,
                    entityId: formData.entityId || entity?.id || selectedEntityId,
                    supplierId: transferSupplierId,
                    vehicleRegistrationRef: formData.vehicleRegistrationRef || 'Transferred Order',
                    jobId: formData.jobId || undefined,
                    orderDate: formatDate(new Date()),
                    status: 'Draft',
                    type: 'Standard',
                    notes: formData.id ? `Split / transferred from PO #${formData.id}` : undefined,
                    lineItems: transferredLines,
                };
            }

            await dataContext.saveRecord('purchaseOrders', targetPo);

            // Ensure linked Job includes the new PO ID and linked Estimate points to the new PO line item IDs
            if (formData.jobId) {
                const linkedJob = jobs.find(j => j.id === formData.jobId);
                if (linkedJob) {
                    if (!(linkedJob.purchaseOrderIds || []).includes(targetPo.id)) {
                        const updatedJob: Job = {
                            ...linkedJob,
                            purchaseOrderIds: [...(linkedJob.purchaseOrderIds || []), targetPo.id],
                        };
                        await dataContext.saveRecord('jobs', updatedJob);
                    }
                    if (linkedJob.estimateId) {
                        const linkedEst = (dataContext.estimates || []).find(e => e.id === linkedJob.estimateId);
                        if (linkedEst) {
                            let estChanged = false;
                            const nextEstItems = (linkedEst.lineItems || []).map(eli => {
                                if (eli.purchaseOrderLineItemId && idMap.has(eli.purchaseOrderLineItemId)) {
                                    estChanged = true;
                                    return { ...eli, purchaseOrderLineItemId: idMap.get(eli.purchaseOrderLineItemId)! };
                                }
                                const matchedTransfer = transferItems.find(t => t.jobLineItemId && t.jobLineItemId === eli.id);
                                if (matchedTransfer && idMap.has(matchedTransfer.id)) {
                                    estChanged = true;
                                    return { ...eli, purchaseOrderLineItemId: idMap.get(matchedTransfer.id)! };
                                }
                                return eli;
                            });
                            if (estChanged) {
                                await dataContext.saveRecord('estimates', { ...linkedEst, lineItems: nextEstItems });
                            }
                        }
                    }
                }
            }

            // Remove transferred lines from the current PO (or cancel if none remain on an existing PO)
            const transferredSourceIds = new Set(transferItems.map(i => i.id));
            const remainingLines = (formData.lineItems || []).filter(li => !transferredSourceIds.has(li.id));
            const updatedCurrentStatus =
                formData.id && remainingLines.length === 0 ? 'Cancelled' : formData.status;
            const summaryLabel = isSingle ? `"${transferItems[0].description}"` : `${transferItems.length} item(s)`;
            const updatedCurrentNotes =
                formData.id && remainingLines.length === 0
                    ? `${formData.notes ? formData.notes + '\n' : ''}${summaryLabel} transferred to PO #${targetPo.id} (${targetSupplier?.name || transferSupplierId}).`
                    : formData.notes;

            setFormData(prev => ({
                ...prev,
                lineItems: remainingLines,
                status: updatedCurrentStatus as PurchaseOrder['status'],
                notes: updatedCurrentNotes,
            }));

            if (formData.id) {
                const updatedCurrentPo: PurchaseOrder = {
                    ...(formData as PurchaseOrder),
                    lineItems: remainingLines,
                    status: updatedCurrentStatus as PurchaseOrder['status'],
                    notes: updatedCurrentNotes,
                };
                await dataContext.saveRecord('purchaseOrders', updatedCurrentPo);
            }

            showSuccess(
                `Split ${summaryLabel} to ${targetSupplier?.name || 'new supplier'} (PO #${targetPo.id}).`
            );
            setTransferItems([]);
            setSelectedLineIds(new Set());
        } catch (err: any) {
            console.error('Failed to transfer PO line item(s):', err);
            showError(err?.message || 'Failed to transfer line item(s).');
        } finally {
            setIsTransferring(false);
        }
    };

    const handleAddNewPartClick = (lineItemId: string, searchTerm: string) => {
        setTargetLineItemId(lineItemId);
        const newPartData: Partial<Part> = {
            description: searchTerm,
            partNumber: searchTerm,
            taxCodeId: standardTaxRate?.id || '',
        };
        setNewPart(newPartData);
        setIsAddingPart(true);
    };

    const handleSaveNewPart = (part: Part) => {
        const newPartWithId = { ...part, id: part.id || `part_${Date.now()}` };
        onSavePart(newPartWithId);

        if (targetLineItemId) {
            setFormData(prev => {
                const lineItems = prev.lineItems || [];
                const updatedLineItems = lineItems.map(item =>
                    item.id === targetLineItemId
                        ? {
                            ...item,
                            partNumber: newPartWithId.partNumber,
                            description: newPartWithId.description,
                            unitPrice: newPartWithId.costPrice,
                            supplierId: newPartWithId.defaultSupplierId
                        }
                        : item
                );
                return { ...prev, lineItems: updatedLineItems };
            });
        }
        setIsAddingPart(false);
        setNewPart(null);
        setTargetLineItemId(null);
    };

    const handleFillBalance = () => {
        setFormData(prev => ({
            ...prev,
            lineItems: (prev.lineItems || []).map(item => ({ ...item, receivedQuantity: item.quantity }))
        }));
    };

    const calculateFinalStatus = (lineItems: PurchaseOrderLineItem[]): PurchaseOrder['status'] => {
        if (lineItems.length === 0) return formData.status as PurchaseOrder['status'] || 'Draft';

        const allReceived = lineItems.every(item =>
            Math.abs(Number(item.receivedQuantity || 0)) >= Math.abs(Number(item.quantity || 0))
        );
        const anyReceived = lineItems.some(item =>
            Math.abs(Number(item.receivedQuantity || 0)) > 0
        );

        if (allReceived) return 'Received';
        if (anyReceived) return 'Partially Received';
        return 'Ordered';
    };

    const handleSave = async () => {
        if (isOriginalStatusReceived) {
            showError('This purchase order has been received and cannot be modified.');
            return;
        }

        if (!formData.supplierId || !formData.vehicleRegistrationRef) {
            showError('Supplier and Internal Reference are required.');
            return;
        }

        const lineItems = formData.lineItems || [];
        let newStatus = formData.status as PurchaseOrder['status'] || 'Draft';

        if (newStatus !== 'Draft' && newStatus !== 'Cancelled') {
            newStatus = calculateFinalStatus(lineItems);
        }

        const entity = businessEntities.find(e => e.id === formData.entityId);
        const entityShortCode = entity?.shortCode || 'UNK';

        const payload = {
            ...formData,
            id: formData.id || generatePurchaseOrderId(allPurchaseOrders, entityShortCode),
            status: newStatus,
            jobId: formData.jobId,
        } as PurchaseOrder;

        let updatedPartsFromResult: Part[] | undefined = undefined;
        let updatedEstimateFromResult: Estimate | undefined = undefined;
        let finalizedPayload = payload;

        // Sync back to Job/Estimate if NOT received (bidirectional sync while in progress)
        if (newStatus !== 'Received' && payload.jobId) {
            const { updatedParts, updatedEstimate, updatedPO } = updateRecordsFromPO(payload);
            updatedPartsFromResult = updatedParts;
            updatedEstimateFromResult = updatedEstimate;
            if (updatedPO) finalizedPayload = updatedPO;
        }

        saveAndLinkPo(finalizedPayload, updatedPartsFromResult, updatedEstimateFromResult);

        await forceRefresh('brooks_purchaseOrders');
        await forceRefresh('brooks_jobs');
        onClose();
    };

    const handleDelete = () => {
        if (!formData.id) return;
        setConfirmation({
            isOpen: true,
            title: 'Delete Purchase Order',
            message: `Are you sure you want to permanently delete this purchase order? This action cannot be undone.`,
            type: 'warning',
            onConfirm: async () => {
                await handleDeletePurchaseOrder(formData.id!);
                onClose();
                setConfirmation(prev => ({ ...prev, isOpen: false }));
            },
        });
    };

    const handleFinalizeReceipt = async () => {
        if (isOriginalStatusReceived) {
            showError('This purchase order has already been finalized.');
            return;
        }

        if (!formData.supplierId || !formData.vehicleRegistrationRef) {
            showError('Supplier and Internal Reference are required.');
            return;
        }

        if (!formData.supplierReference) {
            showError('Please enter a Supplier Reference / Invoice No. to finalize this receipt.');
            return;
        }

        const lineItems = formData.lineItems || [];
        const newStatus = calculateFinalStatus(lineItems);

        const entity = businessEntities.find(e => e.id === formData.entityId);
        const entityShortCode = entity?.shortCode || 'UNK';

        const updatedPO = {
            ...formData,
            id: formData.id || generatePurchaseOrderId(allPurchaseOrders, entityShortCode),
            status: newStatus,
            jobId: formData.jobId,
        };

        const { updatedParts, updatedEstimate } = updateRecordsFromPO(updatedPO as PurchaseOrder);

        const itemsToReturn = (formData.lineItems || []).filter(item => item.returnStatus === 'Pending');

        if (itemsToReturn.length > 0) {
            const creditNote: Partial<PurchaseOrder> = {
                ...formData,
                id: generatePurchaseOrderId(allPurchaseOrders, entityShortCode) + "-CR",
                type: 'Credit',
                status: 'Awaiting Supplier Action',
                orderDate: formatDate(new Date()),
                supplierReference: `CR for ${formData.id}`,
                vehicleRegistrationRef: formData.vehicleRegistrationRef,
                lineItems: itemsToReturn.map(item => ({
                    ...item,
                    id: crypto.randomUUID(),
                    quantity: -Math.abs(item.receivedQuantity || 0),
                    receivedQuantity: 0,
                    returnStatus: undefined
                })),
                notes: `Credit Note for PO #${formData.id}. Covers returned items.`
            };
            saveAndLinkPo(creditNote as PurchaseOrder);
            showSuccess(`Receipt finalized. Credit note for ${itemsToReturn.length} item(s) has been raised.`);
        } else {
            showSuccess('Receipt finalized successfully. Part records and job card costs have been updated.');
        }

        saveAndLinkPo(updatedPO as PurchaseOrder, updatedParts, updatedEstimate);
        await forceRefresh('brooks_purchaseOrders');
        await forceRefresh('brooks_jobs');

        // Check if any received parts match components in service packages with price or part number changes
        const syncPreview = findServicePackageMatchesForPO(updatedPO as PurchaseOrder, servicePackages);
        if (syncPreview.matches.length > 0) {
            setPriceSyncPreview(syncPreview);
            setPriceSyncModalOpen(true);
            return;
        }

        onClose();
    };

    const handleOpenManualPackagePriceSync = () => {
        const preview = findServicePackageMatchesForPO(formData, servicePackages);
        if (preview.matches.length === 0) {
            showSuccess('No cost or part number differences detected between this PO and your service packages.');
            return;
        }
        setPriceSyncPreview(preview);
        setPriceSyncModalOpen(true);
    };

    const updateRecordsFromPO = (finalizedPO: PurchaseOrder) => {
        const poLineItems = finalizedPO.lineItems || [];
        let updatedParts: Part[] = [];
        let updatedEstimate: Estimate | undefined = undefined;

        // 1. Update Part Records
        const newPartsState = [...parts];
        poLineItems.forEach(poItem => {
            if (!poItem.partNumber) return;
            const partIndex = newPartsState.findIndex(p => p.partNumber.toLowerCase() === poItem.partNumber!.toLowerCase());
            if (partIndex !== -1) {
                const originalPart = newPartsState[partIndex];
                if (originalPart.costPrice !== poItem.unitPrice) {
                    const updatedPart = { ...originalPart, costPrice: poItem.unitPrice };
                    newPartsState[partIndex] = updatedPart;
                    updatedParts.push(updatedPart);
                }
            }
        });

        // 2. Update Estimate Record
        if (finalizedPO.jobId) {
            const job = jobs.find(j => j.id === finalizedPO.jobId);
            if (job && job.estimateId) {
                const estimate = estimates.find(e => e.id === job.estimateId);
                if (estimate) {
                    updatedEstimate = JSON.parse(JSON.stringify(estimate));
                    let estimateUpdated = false;

                    updatedEstimate.lineItems.forEach((estItem, index) => {
                        const correspondingPoItem = poLineItems.find(poItem => poItem.jobLineItemId === estItem.id);
                        if (correspondingPoItem) {
                            if (
                                estItem.unitCost !== correspondingPoItem.unitPrice ||
                                estItem.partNumber !== correspondingPoItem.partNumber ||
                                estItem.description !== correspondingPoItem.description ||
                                estItem.quantity !== correspondingPoItem.quantity ||
                                estItem.partId !== correspondingPoItem.partId
                            ) {
                                (updatedEstimate.lineItems[index] as any).unitCost = correspondingPoItem.unitPrice;
                                (updatedEstimate.lineItems[index] as any).partNumber = correspondingPoItem.partNumber;
                                (updatedEstimate.lineItems[index] as any).description = correspondingPoItem.description;
                                (updatedEstimate.lineItems[index] as any).quantity = correspondingPoItem.quantity;
                                (updatedEstimate.lineItems[index] as any).partId = correspondingPoItem.partId;
                                estimateUpdated = true;
                            }
                        }
                    });

                    // 3. Handle NEW items added to the PO that aren't on the Job Card yet
                    // Only add if it's NOT a Credit/Return PO
                    const newPoItems = poLineItems.filter(poItem => !poItem.jobLineItemId);
                    if (newPoItems.length > 0 && finalizedPO.type !== 'Credit') {
                        newPoItems.forEach(newPoItem => {
                            const newEstimateLineItemId = crypto.randomUUID();
                            // Update the PO item link so it reflects back
                            newPoItem.jobLineItemId = newEstimateLineItemId;

                            const newEstItem: EstimateLineItem = {
                                id: newEstimateLineItemId,
                                description: newPoItem.description || '',
                                partNumber: newPoItem.partNumber || '',
                                quantity: newPoItem.quantity || 0,
                                unitPrice: (newPoItem.unitPrice || 0) * 1.3, // Apply a default markup if adding from PO
                                unitCost: newPoItem.unitPrice || 0,
                                taxCodeId: newPoItem.taxCodeId || '',
                                supplierId: newPoItem.supplierId || finalizedPO.supplierId || '',
                                purchaseOrderLineItemId: newPoItem.id,
                                fromStock: false
                            };
                            updatedEstimate!.lineItems.push(newEstItem);
                            estimateUpdated = true;
                        });
                    }

                    if (!estimateUpdated) {
                        updatedEstimate = undefined; // Don't save if nothing changed
                    }
                }
            }
        }

        return { updatedParts, updatedEstimate, updatedPO: finalizedPO };
    }

    const { totalNet, totalTax, grandTotal } = useMemo(() => {
        const taxRatesMap = new Map(taxRates.map(t => [t.id, t.rate]));
        const standardTaxRateId = taxRates.find(t => t.code === 'T1')?.id;
        const standardRateValue = taxRatesMap.get(standardTaxRateId || '') || 20;

        let net = 0;
        let tax = 0;

        (formData.lineItems || []).forEach(item => {
            const itemNet = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
            net += itemNet;

            const taxCodeId = item.taxCodeId || standardTaxRateId;
            const rate = taxRatesMap.get(taxCodeId || '') ?? standardRateValue;

            tax += itemNet * (rate / 100);
        });

        const roundedNet = Math.round(net * 100) / 100;
        const roundedTax = Math.round(tax * 100) / 100;

        return {
            totalNet: roundedNet,
            totalTax: roundedTax,
            grandTotal: roundedNet + roundedTax
        };
    }, [formData.lineItems, taxRates]);

    const currentSupplier = useMemo(() => suppliers.find(s => s.id === formData.supplierId), [formData.supplierId, suppliers]);
    const currentEntity = useMemo(() => businessEntities.find(e => e.id === formData.entityId), [formData.entityId, businessEntities]);

    const handlePrint = async () => {
        if (!currentEntity || !currentSupplier) {
            showError("Please select a supplier and business entity before printing.");
            return;
        }
        setIsPrinting(true);
        const printMountPoint = document.createElement('div');
        printMountPoint.style.position = 'absolute';
        printMountPoint.style.left = '-9999px';
        document.body.appendChild(printMountPoint);

        const root = ReactDOM.createRoot(printMountPoint);
        root.render(
            <React.StrictMode>
                <PurchaseOrderPrint
                    purchaseOrder={formData as PurchaseOrder}
                    supplier={currentSupplier}
                    entityDetails={currentEntity}
                    totals={{ net: totalNet, vat: totalTax, grandTotal: grandTotal }}
                />
            </React.StrictMode>
        );

        await new Promise(resolve => setTimeout(resolve, 300));

        try {
            const elementToPrint = printMountPoint.children[0] as HTMLElement;
            if (!elementToPrint) {
                throw new Error("PDF print container not found.");
            }
            const canvas = await html2canvas(elementToPrint, { scale: 2, useCORS: true, allowTaint: true });
            const imgData = canvas.toDataURL('image/png');

            const pdf = new jsPDF('p', 'mm', 'a4', true);
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = pdf.internal.pageSize.getHeight();

            const imgProps = pdf.getImageProperties(imgData);
            const imgHeight = (imgProps.height * pdfWidth) / imgProps.width;

            let heightLeft = imgHeight;
            let position = 0;

            pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, imgHeight);
            heightLeft -= pdfHeight;

            while (heightLeft >= 1) {
                position -= pdfHeight;
                pdf.addPage();
                pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, imgHeight);
                heightLeft -= pdfHeight;
            }

            pdf.autoPrint();
            window.open(pdf.output('bloburl'), '_blank');

        } catch (error) {
            console.error("Error generating PDF for printing:", error);
            showError("Could not generate PDF for printing. Please try again.");
        } finally {
            root.unmount();
            document.body.removeChild(printMountPoint);
            setIsPrinting(false);
        }
    };

    const handleOrderByPhone = () => {
        setFormData(prev => ({
            ...prev,
            status: 'Ordered',
            notes: `${prev.notes || ''}\n\n[System Note: Manually marked as 'Ordered by phone' on ${formatDate(new Date())}]`
        }));
        showSuccess('PO status has been set to Ordered.');
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-gray-900 bg-opacity-75 z-[70] flex justify-center items-center p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-7xl flex flex-col max-h-[90vh]">
                <div className="flex justify-between items-center border-b p-4">
                    <h2 className="text-xl font-bold text-indigo-700">{title}</h2>
                    <button onClick={onClose}><X size={24} className="text-gray-500 hover:text-gray-800" /></button>
                </div>

                <div className="flex-grow overflow-y-auto p-6 bg-gray-50">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div className="md:col-span-1">
                            <label className="font-semibold text-sm block text-gray-700">Supplier*</label>
                            <select
                                name="supplierId"
                                value={formData.supplierId || ''}
                                onChange={handleChange}
                                className="w-full p-2 border rounded mt-1 bg-white disabled:bg-gray-100"
                                disabled={isOrderedOrLater}
                            >
                                <option value="">-- Select Supplier --</option>
                                {suppliers.map(s => (
                                    <option key={s.id} value={String(s.id)}>{s.name}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <div className="flex items-center justify-between gap-2">
                                <label className="font-semibold text-sm flex items-center text-gray-700">
                                    Internal Ref (Reg/Job)*
                                    {associatedVehicle && (
                                        <HoverInfo
                                            title="Vehicle Details"
                                            data={{
                                                registration: associatedVehicle.registration,
                                                make: associatedVehicle.make,
                                                model: associatedVehicle.model,
                                                vin: associatedVehicle.vin
                                            }}
                                        >
                                            <Info size={14} className="text-gray-400 cursor-help ml-1.5" />
                                        </HoverInfo>
                                    )}
                                </label>
                                <button
                                    type="button"
                                    onClick={() => setShowRefHelper(prev => !prev)}
                                    className={`text-[11px] font-bold px-2 py-0.5 rounded border transition cursor-pointer ${showRefHelper
                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                        : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                                        }`}
                                    title="Retrospectively link to a Car & Job, Consumable, or Named Individual"
                                >
                                    {showRefHelper ? 'Hide Link Helper' : 'Reassign / Link Ref'}
                                </button>
                            </div>
                            <input
                                name="vehicleRegistrationRef"
                                value={formData.vehicleRegistrationRef || ''}
                                onChange={handleChange}
                                placeholder="e.g. AB12 CDE, Consumables, or Name"
                                className="w-full p-2 border rounded mt-1"
                            />
                        </div>
                        <div>
                            <label className="font-semibold text-sm block text-gray-700">
                                Job ID
                                {associatedCustomer && (
                                    <HoverInfo
                                        title="Customer Details"
                                        data={{
                                            name: `${associatedCustomer.forename} ${associatedCustomer.surname}`,
                                            address: associatedCustomer.addressLine1,
                                            city: associatedCustomer.city,
                                            postcode: associatedCustomer.postcode,
                                            contact: associatedCustomer.mobile || associatedCustomer.phone
                                        }}
                                    >
                                        <Info size={14} className="text-gray-400 cursor-help ml-1.5" />
                                    </HoverInfo>
                                )}
                            </label>
                            <div className="flex gap-1.5 mt-1">
                                <input
                                    name="jobId"
                                    value={formData.jobId || ''}
                                    onChange={handleChange}
                                    placeholder="Optional Job ID"
                                    className="w-full p-2 border rounded"
                                />
                                {formData.jobId && (
                                    <button
                                        type="button"
                                        onClick={() => setFormData(prev => ({ ...prev, jobId: '' }))}
                                        className="px-2 text-xs font-bold text-gray-500 hover:text-red-600 border rounded bg-white cursor-pointer"
                                        title="Unlink Job ID"
                                    >
                                        Clear
                                    </button>
                                )}
                            </div>
                        </div>
                        {showRefHelper && (
                            <div className="col-span-1 md:col-span-2 bg-indigo-50/60 border border-indigo-100 rounded-lg p-2.5 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-indigo-900 uppercase tracking-wide">
                                        Assign / Retrospective Reference Helper
                                    </span>
                                    <div className="flex bg-white rounded-md p-0.5 border border-indigo-200 text-[11px] font-bold">
                                        <button
                                            type="button"
                                            onClick={() => setRefAssignMode('car_job')}
                                            className={`px-2.5 py-1 rounded cursor-pointer ${refAssignMode === 'car_job' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-indigo-50'}`}
                                        >
                                            Car &amp; Job
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setRefAssignMode('consumable')}
                                            className={`px-2.5 py-1 rounded cursor-pointer ${refAssignMode === 'consumable' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-indigo-50'}`}
                                        >
                                            Consumable / Stock
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setRefAssignMode('individual')}
                                            className={`px-2.5 py-1 rounded cursor-pointer ${refAssignMode === 'individual' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-indigo-50'}`}
                                        >
                                            Named Individual
                                        </button>
                                    </div>
                                </div>

                                {refAssignMode === 'car_job' && (
                                    <SearchableSelect
                                        options={carJobOptions}
                                        onSelect={handleSelectCarOrJob}
                                        placeholder="Search by Car Reg, Make/Model, Customer, or Job ID..."
                                    />
                                )}

                                {refAssignMode === 'consumable' && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {['Workshop Consumables', 'Shop Stock', 'Tools & Equipment', 'Valeting', 'Misc Parts'].map(preset => (
                                            <button
                                                key={preset}
                                                type="button"
                                                onClick={() => setFormData(prev => ({ ...prev, vehicleRegistrationRef: preset, jobId: '' }))}
                                                className="px-2.5 py-1 bg-white hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-md text-xs font-semibold cursor-pointer"
                                            >
                                                {preset}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {refAssignMode === 'individual' && (
                                    <SearchableSelect
                                        options={individualOptions}
                                        onSelect={(name) => {
                                            if (name) {
                                                setFormData(prev => ({ ...prev, vehicleRegistrationRef: name, jobId: '' }));
                                            }
                                        }}
                                        placeholder="Select customer / individual name (or type directly in Internal Ref)..."
                                    />
                                )}
                            </div>
                        )}
                        <div>
                            <label className="font-semibold text-sm text-gray-700">Status</label>
                            <select name="status" value={formData.status || 'Draft'} onChange={handleChange} className="w-full p-2 border rounded bg-white mt-1">
                                {statusOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="font-semibold text-sm text-gray-700">Supplier Ref (Invoice #)</label>
                            <input name="supplierReference" value={formData.supplierReference || ''} onChange={handleChange} className="w-full p-2 border rounded mt-1" />
                        </div>
                        <div>
                            <label className="font-semibold text-sm text-gray-700">Secondary Ref (Delivery Note)</label>
                            <input name="secondarySupplierReference" value={formData.secondarySupplierReference || ''} onChange={handleChange} className="w-full p-2 border rounded mt-1" />
                        </div>
                        <div>
                            <label className="font-semibold text-sm text-gray-700">Order Date</label>
                            <input type="date" name="orderDate" value={formData.orderDate || ''} onChange={handleChange} className="w-full p-2 border rounded mt-1" />
                        </div>
                        <div>
                            <label className="font-semibold text-sm text-gray-700">Receipted Invoice Date</label>
                            <input type="date" name="supplierInvoiceDate" value={formData.supplierInvoiceDate || ''} onChange={handleChange} className="w-full p-2 border rounded mt-1" />
                        </div>
                    </div>

                    <div className="mt-6 space-y-2">
                        <div className="flex flex-wrap justify-between items-center gap-2">
                            <div className="flex items-center gap-3">
                                <h3 className="font-bold text-gray-800">Line Items</h3>
                                {!isOriginalStatusReceived && formData.type !== 'Credit' && (formData.lineItems || []).some(li => (li.receivedQuantity || 0) === 0) && (
                                    <label className="inline-flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={
                                                (formData.lineItems || []).filter(li => (li.receivedQuantity || 0) === 0).length > 0 &&
                                                (formData.lineItems || []).filter(li => (li.receivedQuantity || 0) === 0).every(li => selectedLineIds.has(li.id))
                                            }
                                            onChange={e => {
                                                if (e.target.checked) {
                                                    setSelectedLineIds(new Set((formData.lineItems || []).filter(li => (li.receivedQuantity || 0) === 0).map(li => li.id)));
                                                } else {
                                                    setSelectedLineIds(new Set());
                                                }
                                            }}
                                            className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                                        />
                                        Select All
                                    </label>
                                )}
                                {selectedLineIds.size > 0 && (
                                    <button
                                        type="button"
                                        onClick={openBatchTransferModal}
                                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
                                    >
                                        <ArrowRightLeft size={13} />
                                        Split Selected ({selectedLineIds.size}) to Supplier PO
                                    </button>
                                )}
                                {formData.type !== 'Credit' && (formData.lineItems || []).length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setIsRfqModalOpen(true)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-xs font-bold shadow-xs cursor-pointer transition-colors"
                                        title="Send Request for Quotation (with Reg, Model & VIN) to multiple suppliers and compare quotes"
                                    >
                                        <Mail size={13} />
                                        Send RFQ / Quotes
                                        {(formData.rfqQuotes || []).length > 0 && (
                                            <span className="px-1.5 py-0.2 rounded-full bg-amber-600 text-white text-[10px]">
                                                {(formData.rfqQuotes || []).length}
                                            </span>
                                        )}
                                    </button>
                                )}
                            </div>
                            {isOrderedOrLater && !isReceivingDisabled && (
                                <button onClick={handleFillBalance} className="text-xs text-blue-600 flex items-center gap-1 hover:text-blue-800 font-bold mb-1">
                                    <ArrowDownCircle size={14} /> Auto-fill "Rec'd" for all items
                                </button>
                            )}
                        </div>

                        <div className="grid grid-cols-12 gap-2 px-2 text-[10px] font-bold text-gray-400 uppercase tracking-wider items-center">
                            <div className="col-span-4">Description</div>
                            <div className="col-span-2">Part Number</div>
                            <div className="col-span-1 text-right">Qty</div>
                            <div className="col-span-1 text-right">Rec'd</div>
                            <div className="col-span-2 text-right">Unit Cost</div>
                            <div className="col-span-1 text-right">Total</div>
                            <div className="col-span-1 text-center">Actions</div>
                        </div>

                            {(formData.lineItems || []).map(item => (
                                <PurchaseOrderLineItemRow
                                    key={item.id}
                                    item={item}
                                    parts={parts}
                                    onLineItemChange={handleLineItemChange}
                                    onRemoveLineItem={removeLineItem}
                                    isReceivingDisabled={isReceivingDisabled}
                                    isOrderedOrLater={isOrderedOrLater}
                                    isCredit={formData.type === 'Credit'}
                                    isNewItem={!originalLineItemIds.has(item.id)}
                                    isLockedByJob={isLockedByJob}
                                    onAddNewPart={handleAddNewPartClick}
                                    onTransferLineItem={!isOriginalStatusReceived ? openTransferModal : undefined}
                                    isSelected={selectedLineIds.has(item.id)}
                                    onToggleSelect={!isOriginalStatusReceived ? toggleSelectLine : undefined}
                                />
                            ))}
                            {['Draft', 'Ordered', 'Partially Received'].includes(formData.status || '') && formData.type !== 'Credit' && (
                                <div className="flex justify-between items-center pt-2">
                                    <div className="flex gap-4">
                                        <button onClick={() => addLineItem(true)} className="text-indigo-600 font-semibold flex items-center gap-1.5 hover:text-indigo-800 text-sm">
                                            <PlusCircle size={16} /> Add Labor
                                        </button>
                                        <button onClick={() => addLineItem(false)} className="text-indigo-600 font-semibold flex items-center gap-1.5 hover:text-indigo-800 text-sm">
                                            <PlusCircle size={16} /> Add Part
                                        </button>
                                    </div>
                                    <div className="w-80">
                                        <SearchableSelect
                                            options={servicePackages.map(pkg => ({ label: pkg.name, value: pkg.id, description: pkg.description || 'Service Package' }))}
                                            onSelect={(val) => {
                                                const pkg = servicePackages.find(p => p.id === val);
                                                if (pkg) addPackage(pkg);
                                            }}
                                            placeholder="Search & Add Service Package..."
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="mt-6 pt-4 border-t flex justify-between items-start">
                            <div className="w-1/2">
                                <label className="font-semibold text-sm text-gray-700 block mb-1">Internal Notes</label>
                                <textarea name="notes" value={formData.notes || ''} onChange={handleChange} rows={3} className="w-full p-2 border rounded text-sm bg-white" placeholder="Add any internal notes here..." />
                            </div>
                            <div className="w-64 space-y-1">
                                <div className="flex justify-between text-sm text-gray-600">
                                    <span>Net Total</span>
                                    <span>{formatCurrency(totalNet)}</span>
                                </div>
                                <div className="flex justify-between text-xs text-gray-500 italic">
                                    <span>Total VAT</span>
                                    <span>{formatCurrency(totalTax)}</span>
                                </div>
                                <div className="flex justify-between font-bold text-xl mt-2 pt-2 border-t text-indigo-900">
                                    <span>Grand Total</span>
                                    <span>{formatCurrency(grandTotal)}</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    <footer className="p-4 border-t flex justify-between bg-gray-50">
                        <div className="flex gap-2">
                            {formData.id && (
                                <button
                                    onClick={handleDelete}
                                    className="px-4 py-2 bg-red-600 text-white rounded-lg flex items-center gap-2 hover:bg-red-700 font-bold shadow-sm disabled:bg-red-300"
                                    disabled={isOriginalStatusReceived || (isOrderedOrLater && formData.status !== 'Cancelled')}
                                >
                                    <Trash2 size={16} /> Delete
                                </button>
                            )}
                        </div>
                        <div className="flex gap-2">
                            {formData.type !== 'Credit' && (
                                <div className="flex items-center gap-2">
                                    <button onClick={handlePrint} disabled={isPrinting} className="px-3 py-2 bg-gray-600 text-white rounded-lg flex items-center gap-2 hover:bg-gray-700 font-semibold shadow-sm disabled:bg-gray-400">
                                        <Printer size={16} /> {isPrinting ? 'Printing...' : 'Print'}
                                    </button>
                                    <button onClick={() => setIsEmailModalOpen(true)} className="px-3 py-2 bg-purple-600 text-white rounded-lg flex items-center gap-2 hover:bg-purple-700 font-semibold shadow-sm">
                                        <Mail size={16} /> Email Supplier
                                    </button>
                                    {formData.status === 'Draft' && (
                                        <button onClick={handleOrderByPhone} className="px-3 py-2 bg-blue-600 text-white rounded-lg flex items-center gap-2 hover:bg-blue-700 font-semibold shadow-sm">
                                            <Phone size={16} /> Order by Phone
                                        </button>
                                    )}
                                </div>
                            )}
                            <button
                                type="button"
                                onClick={handleOpenManualPackagePriceSync}
                                className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg flex items-center gap-1.5 font-bold shadow-sm text-xs"
                                title="Update matching service packages with latest PO buy prices & part numbers"
                            >
                                <RefreshCw size={14} /> Update Package Prices
                            </button>
                            {!isReceivingDisabled && formData.type !== 'Credit' && (
                                <button onClick={handleFinalizeReceipt} className="px-4 py-2 bg-green-600 text-white rounded-lg flex items-center gap-2 hover:bg-green-700 font-bold shadow-sm">
                                    <CheckSquare size={16} /> Save & Finalize Receipt
                                </button>
                            )}
                            <button onClick={onClose} className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg font-bold hover:bg-gray-50">Cancel</button>
                            <button
                                onClick={handleSave}
                                className="px-4 py-2 bg-indigo-600 text-white rounded-lg flex items-center gap-2 hover:bg-indigo-700 font-bold shadow-sm disabled:bg-indigo-300 disabled:cursor-not-allowed"
                                disabled={isOriginalStatusReceived}
                            >
                                <Save size={16} /> Save Changes
                            </button>
                        </div>
                    </footer>
                </div>

                {priceSyncModalOpen && priceSyncPreview && (
                    <UpdateServicePackagePricingModal
                        isOpen={priceSyncModalOpen}
                        onClose={() => {
                            setPriceSyncModalOpen(false);
                            if (isOriginalStatusReceived || formData.status === 'Received') {
                                onClose();
                            }
                        }}
                        purchaseOrder={formData as PurchaseOrder}
                        matches={priceSyncPreview.matches}
                        allServicePackages={servicePackages}
                        setServicePackages={effectiveSetServicePackages}
                        onSuccess={() => {
                            setPriceSyncModalOpen(false);
                            onClose();
                        }}
                    />
                )}

                {isAddingPart && (
                    <PartFormModal
                        isOpen={isAddingPart}
                        onClose={() => setIsAddingPart(false)}
                        onSave={handleSaveNewPart}
                        part={newPart}
                        suppliers={suppliers}
                        taxRates={taxRates}
                    />
                )}

                {isEmailModalOpen && (
                    <EmailPurchaseOrderModal
                        isOpen={isEmailModalOpen}
                        onClose={() => setIsEmailModalOpen(false)}
                        purchaseOrder={formData as PurchaseOrder}
                        businessEntity={currentEntity}
                        supplier={currentSupplier}
                        onSuccess={(updatedPO) => {
                            setFormData(updatedPO);
                            setIsEmailModalOpen(false);
                        }}
                    />
                )}

                {transferItems.length > 0 && (
                    <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-xs z-[90] flex items-center justify-center p-4">
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 overflow-hidden">
                            <div className="bg-indigo-700 text-white px-5 py-3.5 flex items-center justify-between">
                                <h3 className="font-bold text-sm flex items-center gap-2">
                                    <ArrowRightLeft size={16} />
                                    {transferItems.length === 1
                                        ? 'Transfer / Reorder from Another Supplier'
                                        : `Split ${transferItems.length} Items to Supplier PO`}
                                </h3>
                                <button type="button" onClick={() => setTransferItems([])} className="p-1 hover:bg-white/20 rounded-full cursor-pointer">
                                    <X size={18} />
                                </button>
                            </div>
                            <div className="p-5 space-y-4 text-sm">
                                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5 max-h-40 overflow-y-auto">
                                    {transferItems.map(ti => (
                                        <div key={ti.id} className="border-b last:border-b-0 border-slate-200 pb-1 last:pb-0">
                                            <div className="font-bold text-gray-900 text-xs">{ti.description}</div>
                                            <div className="text-[11px] text-gray-500 flex justify-between">
                                                <span>Part No: {ti.partNumber || '—'}</span>
                                                <span>Qty: {ti.quantity} • Cost: {formatCurrency(ti.unitPrice || 0)}</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                                        Target Supplier *
                                    </label>
                                    <select
                                        value={transferSupplierId}
                                        onChange={e => {
                                            const nextSupId = e.target.value;
                                            setTransferSupplierId(nextSupId);
                                            if (transferTargetPoId !== 'NEW') {
                                                const currentTarget = unsentDraftPos.find(p => p.id === transferTargetPoId);
                                                if (currentTarget && String(currentTarget.supplierId) !== String(nextSupId)) {
                                                    setTransferTargetPoId('NEW');
                                                }
                                            }
                                        }}
                                        className="w-full p-2 border border-gray-300 rounded-lg bg-white text-sm"
                                    >
                                        <option value="">-- Select Target Supplier --</option>
                                        {suppliers.map(s => (
                                            <option key={s.id} value={String(s.id)}>
                                                {s.name}{String(s.id) === String(formData.supplierId) ? ' (Current)' : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                                        Destination PO
                                    </label>
                                    <select
                                        value={transferTargetPoId}
                                        onChange={e => {
                                            const nextPoId = e.target.value;
                                            setTransferTargetPoId(nextPoId);
                                            if (nextPoId !== 'NEW') {
                                                const chosenPo = unsentDraftPos.find(p => p.id === nextPoId);
                                                if (chosenPo?.supplierId) {
                                                    setTransferSupplierId(String(chosenPo.supplierId));
                                                }
                                            }
                                        }}
                                        className="w-full p-2 border border-gray-300 rounded-lg bg-white text-sm"
                                    >
                                        <option value="NEW">+ Create New Draft PO</option>
                                        {unsentDraftPos.map(po => {
                                            const supName = suppliers.find(s => String(s.id) === String(po.supplierId))?.name || 'No Supplier';
                                            const isSameJob = formData.jobId && po.jobId === formData.jobId;
                                            const tagParts = [
                                                supName,
                                                po.vehicleRegistrationRef || (po.jobId ? `Job ${po.jobId}` : 'General'),
                                                `${(po.lineItems || []).length} item${(po.lineItems || []).length === 1 ? '' : 's'}`,
                                                isSameJob ? 'Same Job' : '',
                                            ].filter(Boolean);
                                            return (
                                                <option key={po.id} value={po.id}>
                                                    PO #{po.id} — {tagParts.join(' • ')}
                                                </option>
                                            );
                                        })}
                                    </select>
                                    <p className="text-[11px] text-gray-500 mt-1">
                                        Choose a new PO or an existing unsent (Draft) PO number.
                                    </p>
                                </div>

                                {transferItems.length === 1 && (
                                    <div>
                                        <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                                            Unit Cost (£)
                                        </label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            value={transferUnitPrice}
                                            onChange={e => setTransferUnitPrice(e.target.value)}
                                            className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                                        />
                                    </div>
                                )}

                                <p className="text-xs text-gray-500 bg-indigo-50 border border-indigo-100 rounded-lg p-2.5">
                                    This will remove the selected {transferItems.length === 1 ? 'item' : `${transferItems.length} items`} from the current PO (cancelling it if empty) and {transferTargetPoId === 'NEW' ? `create a new Draft PO for the selected supplier${formData.jobId ? ` linked to Job #${formData.jobId}` : ''}` : `append ${transferItems.length === 1 ? 'it' : 'them'} to unsent PO #${transferTargetPoId}`}.
                                </p>

                                <div className="flex justify-end gap-2 pt-2">
                                    <button
                                        type="button"
                                        onClick={() => setTransferItems([])}
                                        className="px-4 py-2 text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        disabled={!transferSupplierId || isTransferring}
                                        onClick={handleConfirmTransfer}
                                        className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 rounded-lg shadow-sm cursor-pointer"
                                    >
                                        {isTransferring
                                            ? 'Splitting...'
                                            : transferItems.length === 1
                                                ? 'Transfer Item'
                                                : `Split ${transferItems.length} Items`}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {isRfqModalOpen && (
                    <RfqPurchaseOrderModal
                        isOpen={isRfqModalOpen}
                        onClose={() => setIsRfqModalOpen(false)}
                        purchaseOrder={formData as PurchaseOrder}
                        onApplyUpdate={async (updatedPo) => {
                            setFormData(updatedPo);
                            if (updatedPo.id) {
                                await dataContext.saveRecord('purchaseOrders', updatedPo);
                            }
                        }}
                    />
                )}
            </div>
    );
};

export default PurchaseOrderFormModal;
