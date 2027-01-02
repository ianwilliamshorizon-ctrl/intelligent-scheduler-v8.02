import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { toast } from 'react-toastify';
import { Invoice, Customer, Vehicle, BusinessEntity, TaxRate, ServicePackage, Part, EstimateLineItem as InvoiceLineItem, Job, DiscountCode } from '../types';
import { Save, PlusCircle, Gauge, Info, FileText, ChevronUp, ChevronDown, Trash2, X, TrendingUp, Plus, Tag, Package, ShieldCheck, Clock, Send } from 'lucide-react';
import { formatDate, addDays } from '../core/utils/dateUtils';
import { generateInvoiceId } from '../core/utils/numberGenerators';
import { formatCurrency } from '../utils/formatUtils';
import CustomerFormModal from './CustomerFormModal';
import VehicleFormModal from './VehicleFormModal';
import SearchableSelect from './SearchableSelect';
import FormModal from './FormModal';
import { useData } from '../core/state/DataContext';
import { useApp } from '../core/state/AppContext';
import { calculatePackagePrices } from '../core/utils/packageUtils';
import { ServicePackageSelectionModal } from './ServicePackageSelectionModal';

interface EditableLineItemRowProps {
    item: InvoiceLineItem;
    taxRates: TaxRate[];
    onLineItemChange: (id: string, field: keyof InvoiceLineItem, value: any) => void;
    onRemoveLineItem: (id: string) => void;
}

const MemoizedEditableLineItemRow = React.memo(({ item, taxRates, onLineItemChange, onRemoveLineItem }: EditableLineItemRowProps) => {
    const isPackageComponent = item.isPackageComponent;
    const isPackageHeader = !!item.servicePackageId && !item.isPackageComponent;

    if (isPackageHeader) {
        return (
            <div className={`grid grid-cols-12 gap-2 items-center p-2 rounded-lg border bg-indigo-50 border-indigo-200 shadow-sm mb-2`}>
                <div className="col-span-5 flex items-center gap-2">
                    <div className="bg-indigo-600 text-white text-[10px] uppercase font-black px-1.5 py-0.5 rounded">Pkg</div>
                    <input 
                        type="text" 
                        value={item.description || ''} 
                        onChange={e => onLineItemChange(item.id, 'description', e.target.value)}
                        className="w-full bg-transparent border-none focus:ring-0 font-bold text-indigo-900"
                    />
                </div>
                <input 
                    type="number" 
                    step="0.1" 
                    value={item.quantity} 
                    onChange={e => onLineItemChange(item.id, 'quantity', e.target.value)} 
                    className="col-span-1 p-1 border border-indigo-100 rounded text-right bg-white text-sm" 
                />
                <div className="col-span-1 text-[10px] text-indigo-400 font-bold uppercase tracking-widest text-center">Pkg</div>
                <input 
                    type="number" 
                    step="0.01" 
                    value={item.unitPrice} 
                    onChange={e => onLineItemChange(item.id, 'unitPrice', e.target.value)} 
                    className="col-span-2 p-1 border border-indigo-100 rounded text-right bg-white font-bold text-indigo-800 text-sm" 
                />
                <select 
                    value={item.taxCodeId || ''} 
                    onChange={e => onLineItemChange(item.id, 'taxCodeId', e.target.value)} 
                    className="col-span-2 p-1 border border-indigo-100 rounded text-xs bg-white"
                >
                    {(taxRates || []).map(t => <option key={t.id} value={t.id}>{t.code}</option>)}
                </select>
                <button onClick={() => onRemoveLineItem(item.id)} className="text-red-500 hover:text-red-700 justify-self-center bg-white p-1 rounded-full shadow-sm">
                    <Trash2 size={14} />
                </button>
            </div>
        );
    }

    return (
        <div className={`grid grid-cols-12 gap-2 items-center p-2 rounded-lg border ${isPackageComponent ? 'bg-gray-100 ml-4' : 'bg-white'}`}>
            {isPackageComponent && !item.isLabor ? (
                <div className="col-span-5 flex items-center gap-1.5">
                    <input
                        type="text"
                        placeholder="Part #"
                        value={item.partNumber || ''}
                        onChange={e => onLineItemChange(item.id, 'partNumber', e.target.value)}
                        className="w-28 shrink-0 p-1 border border-indigo-200 rounded text-xs font-mono bg-white"
                        title="Actual Part Number used"
                    />
                    <input
                        type="text"
                        placeholder="Description"
                        value={item.description || ''}
                        onChange={e => onLineItemChange(item.id, 'description', e.target.value)}
                        className="w-full p-1 border rounded text-sm disabled:bg-gray-200"
                        disabled={isPackageComponent}
                    />
                </div>
            ) : (
                <input 
                    type="text" 
                    placeholder="Description" 
                    value={item.description || ''} 
                    onChange={e => onLineItemChange(item.id, 'description', e.target.value)} 
                    className="col-span-5 p-1 border rounded text-sm disabled:bg-gray-200" 
                    disabled={isPackageComponent} 
                />
            )}
            <input 
                type="number" 
                step="0.1" 
                value={item.quantity} 
                onChange={e => onLineItemChange(item.id, 'quantity', e.target.value)} 
                className="col-span-1 p-1 border rounded text-right text-sm" 
            />
            <input 
                type="number" 
                step="0.01" 
                value={item.unitCost || ''} 
                onChange={e => onLineItemChange(item.id, 'unitCost', e.target.value)} 
                className="col-span-1 p-1 border rounded text-right text-sm" 
                placeholder="Cost Price" 
            />
            <input 
                type="number" 
                step="0.01" 
                value={item.unitPrice} 
                onChange={e => onLineItemChange(item.id, 'unitPrice', e.target.value)} 
                className="col-span-2 p-1 border rounded text-right text-sm" 
                placeholder="Sale Price" 
                disabled={isPackageComponent && !item.unitPrice}
            />
            <select 
                value={item.taxCodeId || ''} 
                onChange={e => onLineItemChange(item.id, 'taxCodeId', e.target.value)} 
                className="col-span-2 p-1 border rounded text-xs" 
            >
                <option value="">-- Tax --</option>
                {(taxRates || []).map(t => <option key={t.id} value={t.id}>{t.code}</option>)}
            </select>
            <button 
                onClick={() => onRemoveLineItem(item.id)} 
                className="text-red-500 hover:text-red-700 justify-self-center disabled:opacity-50" 
                disabled={isPackageComponent}
            >
                <Trash2 size={14} />
            </button>
        </div>
    );
});

const Section = ({ title, icon: Icon, children, defaultOpen = true }: { title: string, icon: React.ElementType, children?: React.ReactNode, defaultOpen?: boolean }) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    return (
        <div className="border rounded-lg bg-white shadow-sm">
            <h3 onClick={() => setIsOpen(!isOpen)} className="text-md font-bold p-3 flex justify-between items-center cursor-pointer bg-gray-50 rounded-t-lg">
                <span className="flex items-center gap-2">{Icon && <Icon size={16}/>} {title}</span>
                {isOpen ? <ChevronUp size={20}/> : <ChevronDown size={20}/>}
            </h3>
            {isOpen && <div className="p-3">{children}</div>}
        </div>
    );
};

interface InvoiceFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (invoice: Invoice) => void;
    invoice?: Partial<Invoice> | null;
    job?: Job | null;
    customers: Customer[];
    onSaveCustomer: (customer: Customer) => void;
    vehicles: Vehicle[];
    onSaveVehicle: (vehicle: Vehicle) => void;
    businessEntities: BusinessEntity[];
    taxRates: TaxRate[];
    servicePackages: ServicePackage[];
    parts: Part[];
    invoices: Invoice[];
    discountCodes: DiscountCode[];
    selectedEntityId?: string;
}

const InvoiceFormModal: React.FC<InvoiceFormModalProps> = ({ 
    isOpen, onClose, onSave, invoice, job, customers, onSaveCustomer, 
    vehicles, onSaveVehicle, businessEntities, taxRates, servicePackages, parts, invoices, discountCodes,
    selectedEntityId 
}) => {
    const { estimates, jobs, saveRecord } = useData();
    const { currentUser } = useApp();
    const [formData, setFormData] = useState<Partial<Invoice>>({});
    const [selectedPackage, setSelectedPackage] = useState<ServicePackage | null>(null);
    const [isPackageSelectionModalOpen, setIsPackageSelectionModalOpen] = useState(false);

    const [isAddingCustomer, setIsAddingCustomer] = useState(false);
    const [isAddingVehicle, setIsAddingVehicle] = useState(false);

    const [discountCodeInput, setDiscountCodeInput] = useState('');
    const [appliedDiscount, setAppliedDiscount] = useState<DiscountCode | null>(null);
    const [discountError, setDiscountError] = useState<string | null>(null);

    const taxRatesMap = useMemo(() => new Map((taxRates || []).map(t => [t.id, t])), [taxRates]);
    const standardTaxRateId = useMemo(() => (taxRates || []).find(t => t.code === 'T1')?.id, [taxRates]);
    const t99RateId = useMemo(() => (taxRates || []).find(t => t.code === 'T99')?.id, [taxRates]);

    const linkedJob = useMemo(() => {
        if (job) return job;
        if (invoice?.jobId && Array.isArray(jobs)) {
            return jobs.find(j => j.id === invoice.jobId) || null;
        }
        return null;
    }, [job, invoice?.jobId, jobs]);

    const mainEstimate = useMemo(() => {
        const activeJob = linkedJob;
        if (!activeJob || !Array.isArray(estimates)) return null;
        if (activeJob.estimateId) {
            const byId = estimates.find(e => e.id === activeJob.estimateId);
            if (byId) return byId;
        }
        const linked = estimates.filter(e => e.jobId === activeJob.id);
        if (linked.length === 1) return linked[0];
        const converted = linked.find(e => e.status === 'Converted to Job');
        if (converted) return converted;
        const approved = linked.find(e => e.status === 'Approved');
        if (approved) return approved;
        const draft = linked.find(e => e.status === 'Draft');
        if (draft) return draft;
        return null;
    }, [linkedJob, estimates]);

    useEffect(() => { 
        if (!isOpen) return;

        setFormData(prev => {
            if (invoice) {
                // Prevent background sync from overwriting local changes if we're already editing this invoice
                if (prev && prev.id === invoice.id) return prev;

                let resolvedCustomerId = invoice.customerId || '';
                if (!resolvedCustomerId && invoice.vehicleId) {
                    const veh = (vehicles || []).find(v => v.id === invoice.vehicleId);
                    if (veh?.customerId) resolvedCustomerId = veh.customerId;
                }
                if (!resolvedCustomerId && linkedJob?.customerId) {
                    resolvedCustomerId = linkedJob.customerId;
                }

                let resolvedEntityId = invoice.entityId || '';
                if (!resolvedEntityId && invoice.id) {
                    const prefix3 = String(invoice.id).trim().slice(0, 3).toUpperCase();
                    const matchedEnt = (businessEntities || []).find(e => (e.shortCode || '').trim().slice(0, 3).toUpperCase() === prefix3);
                    if (matchedEnt) resolvedEntityId = matchedEnt.id;
                }
                if (!resolvedEntityId) {
                    resolvedEntityId = (selectedEntityId && selectedEntityId !== 'all' ? selectedEntityId : (businessEntities || [])[0]?.id) || '';
                }

                return { 
                    ...invoice,
                    customerId: resolvedCustomerId || invoice.customerId || '',
                    entityId: resolvedEntityId, paymentDate: invoice.paymentDate || (invoice.payments && invoice.payments.length > 0 ? invoice.payments[invoice.payments.length - 1].date : '')
                };
            } else if (job) {
                // Prevent background sync if we're already editing an invoice for this job
                if (prev && prev.jobId === job.id) return prev;

                const linkedEstimate = mainEstimate;
                
                // Carry over line items from estimate
                let initialLineItems = linkedEstimate ? (linkedEstimate.lineItems || []).filter(li => !li.isOptional) : [];
                
                // Add deposit as a negative line item if present on the job
                if (job.depositAmount && job.depositAmount > 0) {
                    initialLineItems.push({
                        id: crypto.randomUUID(),
                        description: `DEPOSIT PAID (${job.depositMethod || 'BACS'}) - THANK YOU`,
                        quantity: 1,
                        unitPrice: -job.depositAmount,
                        unitCost: 0,
                        isLabor: false,
                        taxCodeId: standardTaxRateId || 'T1'
                    } as InvoiceLineItem);
                }

                return {
                    jobId: job.id,
                    customerId: linkedEstimate?.customerId || job.customerId,
                    vehicleId: linkedEstimate?.vehicleId || job.vehicleId,
                    entityId: job.entityId,
                    lineItems: initialLineItems,
                    status: 'Draft',
                    issueDate: formatDate(new Date()), 
                    dueDate: formatDate(addDays(new Date(), 30)),
                    notes: linkedEstimate?.notes || job.notes || ''
                };
            } else {
                // Only reset if we don't have a partial form already
                // We also allow reset if entityId is missing to ensure it gets the default from selectedEntityId
                if (prev && !prev.id && !prev.jobId && prev.entityId) return prev;

                const initialEntity = (selectedEntityId && selectedEntityId !== 'all')
                    ? selectedEntityId
                    : (businessEntities || [])[0]?.id || '';

                return { 
                    customerId: '', 
                    vehicleId: '', 
                    entityId: initialEntity, 
                    issueDate: formatDate(new Date()), 
                    dueDate: formatDate(addDays(new Date(), 30)),
                    status: 'Draft', 
                    lineItems: [], 
                    notes: '' 
                };
            }
        });
        setAppliedDiscount(null);
        setDiscountCodeInput('');
        setDiscountError(null);
    }, [invoice, job, isOpen, businessEntities, mainEstimate, standardTaxRateId, selectedEntityId]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => 
        setFormData(prev => { const next = { ...prev, [e.target.name]: e.target.value }; if (e.target.name === 'status' && e.target.value === 'Paid' && !prev.paymentDate) next.paymentDate = formatDate(new Date()); return next; });

    const handleLineItemChange = useCallback((id: string, field: keyof InvoiceLineItem, value: any) => { 
        setFormData(prev => {
            const lineItems = prev.lineItems || [];
            const targetItem = lineItems.find(i => i.id === id);
            if (!targetItem) return prev;

            let processedValue = value;
            if (['quantity', 'unitPrice', 'unitCost'].includes(field as string)) {
                 processedValue = parseFloat(value) || 0;
            }

            let updatedLineItems = lineItems.map(item => 
                item.id === id ? { ...item, [field]: processedValue } : item
            );

            if (targetItem.isPackageComponent && targetItem.servicePackageId && ['quantity', 'unitPrice'].includes(field as string)) {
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
    }, []);

    const entityLaborRate = useMemo(() => {
        const safeEntities = Array.isArray(businessEntities) ? businessEntities : [];
        const entity = safeEntities.find(e => e.id === formData.entityId);
        return entity?.laborRate ?? 0;
    }, [businessEntities, formData.entityId]);

    const entityLaborCostRate = useMemo(() => {
        const safeEntities = Array.isArray(businessEntities) ? businessEntities : [];
        const entity = safeEntities.find(e => e.id === formData.entityId);
        return entity?.laborCostRate ?? 0;
    }, [businessEntities, formData.entityId]);

    const addLineItem = (isLabor: boolean) => {
        const newItem: InvoiceLineItem = { 
            id: crypto.randomUUID(), 
            description: '', 
            quantity: 1, 
            unitPrice: isLabor ? (entityLaborRate || 0) : 0, 
            unitCost: isLabor ? (entityLaborCostRate || 0) : 0, 
            isLabor, 
            taxCodeId: standardTaxRateId 
        };
        setFormData(prev => ({ ...prev, lineItems: [...(prev.lineItems || []), newItem] }));
    };


    const handlePackageSelect = (packageId: string) => {
        const pkg = servicePackages.find(p => p.id === packageId);
        if (pkg) {
            setSelectedPackage(pkg);
        }
    };

    const addPackage = (pkg: ServicePackage) => {
        if (!pkg) return;
        const { net, vat } = calculatePackagePrices(pkg, taxRates);
        const newItems: InvoiceLineItem[] = [];
        const totalCost = (pkg.costItems || []).reduce((sum, item) => sum + ((item.unitCost || 0) * item.quantity), 0);
        const mainPackageItem: InvoiceLineItem = {
            id: crypto.randomUUID(),
            description: pkg.name,
            quantity: 1,
            unitPrice: net,
            unitCost: totalCost,
            isLabor: false, 
            taxCodeId: pkg.taxCodeId || standardTaxRateId,
            servicePackageId: pkg.id,
            servicePackageName: pkg.name,
            isPackageComponent: false,
            preCalculatedVat: pkg.taxCodeId === t99RateId ? vat : undefined,
        };
        newItems.push(mainPackageItem);
        if (pkg.costItems) {
            pkg.costItems.forEach(costItem => {
                const detailItem: InvoiceLineItem = { 
                    ...costItem, 
                    id: crypto.randomUUID(), 
                    unitPrice: costItem.unitPrice || 0, 
                    servicePackageId: pkg.id, 
                    servicePackageName: pkg.name, 
                    isPackageComponent: true 
                };
                newItems.push(detailItem);
            });
        }
        setFormData(prev => ({ ...prev, lineItems: [...(prev.lineItems || []), ...newItems] }));
    };

    const confirmAddPackage = () => {
        if (selectedPackage) {
            addPackage(selectedPackage);
            setSelectedPackage(null);
        }
    };

    const removeLineItem = useCallback((id: string) => {
        setFormData(prev => {
            const itemToRemove = (prev.lineItems || []).find(i => i.id === id);
            if (itemToRemove && itemToRemove.servicePackageId && !itemToRemove.isPackageComponent) {
                const packageId = itemToRemove.servicePackageId;
                return { ...prev, lineItems: (prev.lineItems || []).filter(item => item.servicePackageId !== packageId) };
            }
            return { ...prev, lineItems: (prev.lineItems || []).filter(item => item.id !== id) };
        });
    }, []);

    const handleApplyDiscount = () => {
        const code = (discountCodes || []).find(d => d.code === discountCodeInput && d.isActive);
        if (!code) {
            setDiscountError('Invalid or inactive discount code.');
            setAppliedDiscount(null);
            return;
        }
        setAppliedDiscount(code);
        setDiscountError(null);
    };

    const calculateDiscountAmount = useCallback(() => {
        if (!appliedDiscount || !formData.lineItems) return 0;
        let eligibleTotal = 0;
        formData.lineItems.forEach(item => {
            if (item.isPackageComponent) return;
            let isEligible = false;
            if (appliedDiscount.applicability === 'All') isEligible = true;
            else if (appliedDiscount.applicability === 'Labor' && item.isLabor) isEligible = true;
            else if (appliedDiscount.applicability === 'Parts' && !item.isLabor && !item.servicePackageId) isEligible = true;
            else if (appliedDiscount.applicability === 'Packages' && item.servicePackageId) isEligible = true;

            if (isEligible) {
                eligibleTotal += (item.quantity || 0) * (item.unitPrice || 0);
            }
        });
        if (appliedDiscount.type === 'Fixed') return Math.min(appliedDiscount.value, eligibleTotal);
        return eligibleTotal * (appliedDiscount.value / 100);
    }, [appliedDiscount, formData.lineItems]);

    const { totalNet, grandTotal, vatBreakdown, totalProfit, profitMargin, markupPercent, discountAmount } = useMemo(() => {
        const breakdown: { [key: string]: { net: number; vat: number; rate: number; name: string; } } = {};
        if (!formData || !formData.lineItems) return { totalNet: 0, grandTotal: 0, vatBreakdown: [], totalProfit: 0, profitMargin: 0, markupPercent: 0, discountAmount: 0 };
        
        let totalCost = 0;
        let currentTotalNet = 0;
        (formData.lineItems || []).forEach(item => {
            const taxCodeId = item.taxCodeId || standardTaxRateId;
            if (!taxCodeId) return;
            const taxRate = taxRatesMap.get(taxCodeId);
            if (!taxRate) return;
            if (!breakdown[taxCodeId]) breakdown[taxCodeId] = { net: 0, vat: 0, rate: taxRate.rate, name: taxRate.name };
            const itemTotal = Number(item.quantity || 0) * Number(item.unitPrice || 0);
            breakdown[taxCodeId].net += itemTotal;
            currentTotalNet += itemTotal;
            totalCost += (Number(item.quantity) || 0) * (Number(item.unitCost) || 0);
        });

        const discountVal = calculateDiscountAmount();
        const netAfterDiscount = currentTotalNet - discountVal;

        if (discountVal > 0 && standardTaxRateId && breakdown[standardTaxRateId]) {
             breakdown[standardTaxRateId].net -= discountVal;
        }

        Object.values(breakdown).forEach(summary => { summary.vat = summary.net * (summary.rate / 100); });
        const finalVatBreakdown = Object.values(breakdown).filter(b => b.net > 0 && b.rate > 0);
        const totalVat = finalVatBreakdown.reduce((sum, b) => sum + b.vat, 0);
        const profit = netAfterDiscount - totalCost;
        const margin = netAfterDiscount > 0 ? (profit / netAfterDiscount) * 100 : 0;
        const markup = totalCost > 0 ? (profit / totalCost) * 100 : 0;

        return { 
            totalNet: currentTotalNet, 
            grandTotal: netAfterDiscount + totalVat, 
            vatBreakdown: finalVatBreakdown, 
            totalProfit: profit, 
            profitMargin: margin,
            markupPercent: markup,
            discountAmount: discountVal 
        };
    }, [formData.lineItems, taxRatesMap, standardTaxRateId, calculateDiscountAmount]);

    const handleSave = () => {
        if (!formData.customerId || !formData.entityId) { toast.error('Customer and Business Entity are required.'); return; }
        const entity = (businessEntities || []).find(e => e.id === formData.entityId);
        const entityShortCode = entity?.shortCode || 'UNK';
        
        let finalLineItems = [...(formData.lineItems || [])];
        if (appliedDiscount && discountAmount > 0) {
            finalLineItems.push({
                id: crypto.randomUUID(),
                description: `Discount: ${appliedDiscount.code} - ${appliedDiscount.description}`,
                quantity: 1,
                unitPrice: -discountAmount,
                unitCost: 0,
                isLabor: false,
                taxCodeId: standardTaxRateId
            } as InvoiceLineItem);
        }

        if (formData.vehicleId && formData.customerId) {
            const currentVeh = (vehicles || []).find(v => v.id === formData.vehicleId);
            if (currentVeh && !currentVeh.customerId) {
                onSaveVehicle({ ...currentVeh, customerId: formData.customerId });
            }
        }

        onSave({ 
            id: formData.id || generateInvoiceId(invoices || [], entityShortCode), 
            ...formData,
            lineItems: finalLineItems,
            grandTotal,
        } as Invoice);
        onClose();
    };

    const customerOptions = useMemo(() => (customers || []).map(c => ({
        label: c.companyName ? c.companyName : `${c.forename || ''} ${c.surname || ''}`.trim(),
        value: c.id,
        description: c.phone || 'No phone',
        searchField: `${c.companyName || ''} ${c.forename || ''} ${c.surname || ''} ${c.phone || ''} ${c.postcode || ''}`.toLowerCase()
    })), [customers]);

    const selectedVehicle = useMemo(() => 
        (vehicles || []).find(v => v.id === formData.vehicleId) || null,
    [vehicles, formData.vehicleId]);

    const vehicleOwner = useMemo(() => {
        if (!selectedVehicle?.customerId || !customers) return null;
        return customers.find(c => c.id === selectedVehicle.customerId) || null;
    }, [selectedVehicle?.customerId, customers]);

    const vehicleOptions = useMemo(() => {
        const list = [...(vehicles || [])].sort((a, b) => {
            const aOwn = formData.customerId && a.customerId === formData.customerId ? 0 : 1;
            const bOwn = formData.customerId && b.customerId === formData.customerId ? 0 : 1;
            if (aOwn !== bOwn) return aOwn - bOwn;
            return (a.registration || '').localeCompare(b.registration || '');
        });
        return list.map(v => ({
            label: v.registration,
            value: v.id,
            description: `${v.make} ${v.model}${v.customerId && formData.customerId && v.customerId !== formData.customerId ? (v.customerId === 'unknown_owner' ? ' (Unassigned)' : ' (Other Owner)') : ''}`,
            searchField: `${v.registration} ${v.make} ${v.model} ${v.vin || ''}`.toLowerCase()
        }));
    }, [vehicles, formData.customerId]);

    const invoiceBreakdown = useMemo(() => {
        const packages: { header: InvoiceLineItem, children: InvoiceLineItem[] }[] = [];
        const customLabor: InvoiceLineItem[] = [];
        const customParts: InvoiceLineItem[] = [];
        const allItems = formData.lineItems || [];
        const packageHeaders = allItems.filter(item => item.servicePackageId && !item.isPackageComponent);
    
        packageHeaders.forEach(header => {
            packages.push({ header: header, children: allItems.filter(item => item.isPackageComponent && item.servicePackageId === header.servicePackageId) });
        });
    
        allItems.forEach(item => {
            if (!item.servicePackageId) {
                if (item.isLabor) customLabor.push(item);
                else customParts.push(item);
            }
        });
        return { packages, customLabor, customParts };
    }, [formData.lineItems]);

    const handleCustomerSelect = (selection: any) => {
        const customerId = typeof selection === 'string' ? selection : (selection?.value || selection?.id);
        if (!customerId) return;
        setFormData(prev => {
            const customerVehicles = (vehicles || []).filter(v => v.customerId === customerId);
            const nextVehicleId = prev.vehicleId || (customerVehicles.length === 1 ? customerVehicles[0].id : '');
            return { 
                ...prev, 
                customerId: customerId, 
                vehicleId: nextVehicleId 
            };
        });
    };

    return (
        <FormModal 
            isOpen={isOpen} 
            onClose={onClose} 
            onSave={handleSave} 
            title={invoice?.id ? `Edit Invoice #${invoice.id}` : 'Create New Invoice'} 
            maxWidth="max-w-screen-2xl" 
        >
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-1 space-y-4">
                    <Section title="Invoice Details" icon={Info}>
                        <div className="space-y-4 text-sm">
                            <div>
                                <label className="font-semibold text-gray-700">Customer</label>
                                <div className="flex items-center gap-2 mt-1">
                                    <SearchableSelect options={customerOptions} initialValue={formData.customerId} onSelect={handleCustomerSelect} placeholder="Search customers..." />
                                    <button type="button" onClick={() => setIsAddingCustomer(true)} className="p-2 bg-indigo-100 text-indigo-700 rounded-lg hover:bg-indigo-200 flex-shrink-0" title="Add New Customer">
                                        <Plus size={20} />
                                    </button>
                                </div>
                                {!formData.customerId && vehicleOwner && (
                                    <div className="mt-2 p-2 bg-amber-50 rounded-lg border border-amber-200 flex items-center justify-between gap-2 text-xs text-amber-900">
                                        <span>
                                            Vehicle Owner: <strong>{vehicleOwner.companyName || `${vehicleOwner.forename || ''} ${vehicleOwner.surname || ''}`.trim()}</strong>
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => handleCustomerSelect(vehicleOwner)}
                                            className="px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded shadow-2xs cursor-pointer whitespace-nowrap"
                                        >
                                            Link Owner
                                        </button>
                                    </div>
                                )}
                            </div>
                            <div>
                                <label className="font-semibold text-gray-700">Vehicle (Optional)</label>
                                <div className="flex items-center gap-2 mt-1">
                                    <SearchableSelect
                                        options={vehicleOptions}
                                        initialValue={formData.vehicleId}
                                        onSelect={(selection) => {
                                            const vehId = typeof selection === 'string' ? selection : (selection?.value || selection?.id || '');
                                            setFormData(prev => ({ ...prev, vehicleId: vehId }));
                                        }}
                                        placeholder="Search vehicles..."
                                    />
                                    <button type="button" onClick={() => setIsAddingVehicle(true)} className="p-2 bg-indigo-100 text-indigo-700 rounded-lg hover:bg-indigo-200 flex-shrink-0" title="Add New Vehicle">
                                        <Plus size={20} />
                                    </button>
                                </div>
                            </div>
                            <hr className="my-2" />
                            <div>
                                <label className="font-semibold text-gray-700">Business Entity</label>
                                <select name="entityId" value={formData.entityId || ''} onChange={handleChange} className="w-full p-2 border rounded bg-white mt-1">
                                    <option value="">-- Select Entity --</option>
                                    {(businessEntities || []).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                                </select>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="font-semibold text-gray-700">Issue Date</label>
                                    <input name="issueDate" type="date" value={formData.issueDate || ''} onChange={handleChange} className="w-full p-2 border rounded mt-1" />
                                </div>
                                <div>
                                    <label className="font-semibold text-gray-700">Due Date</label>
                                    <input name="dueDate" type="date" value={formData.dueDate || ''} onChange={handleChange} className="w-full p-2 border rounded mt-1" /> </div> <div> <label className="font-semibold text-gray-700">Payment Date</label> <input name="paymentDate" type="date" value={formData.paymentDate || ''} onChange={handleChange} className="w-full p-2 border rounded mt-1" />
                                </div>
                            </div>
                            <div>
                                <label className="font-semibold text-gray-700">Status</label>
                                <select name="status" value={formData.status || 'Draft'} onChange={handleChange} className="w-full p-2 border rounded bg-white mt-1">
                                    <option>Draft</option>
                                    <option>Sent</option>
                                    <option>Part Paid</option>
                                    <option>Paid</option>
                                    <option>Overdue</option>
                                    <option>Archived</option>
                                    <option>Archived Not Paid</option>
                                </select>
                            </div>
                            <div className="pt-2 border-t">
                                <label className="font-semibold text-gray-700 flex items-center gap-2"><Tag size={16}/> Discount Code</label>
                                <div className="flex gap-2 mt-1">
                                    <input 
                                        type="text" 
                                        value={discountCodeInput} 
                                        onChange={(e) => setDiscountCodeInput(e.target.value.toUpperCase())} 
                                        placeholder="Enter code" 
                                        className="flex-1 p-2 border rounded text-sm uppercase"
                                    />
                                    <button 
                                        type="button" 
                                        onClick={handleApplyDiscount} 
                                        className="px-3 py-1 bg-indigo-600 text-white rounded hover:bg-indigo-700 text-sm font-medium"
                                    >
                                        Apply
                                    </button>
                                </div>
                                {discountError && <p className="text-red-500 text-xs mt-1">{discountError}</p>}
                                {appliedDiscount && (
                                    <div className="mt-2 p-2 bg-green-50 border border-green-200 rounded-lg flex justify-between items-center">
                                        <div className="text-xs">
                                            <p className="font-bold text-green-800">{appliedDiscount.code}</p>
                                            <p className="text-green-600">{appliedDiscount.description}</p>
                                        </div>
                                        <button onClick={() => setAppliedDiscount(null)} className="text-green-800 hover:text-green-900"><X size={14}/></button>
                                    </div>
                                )}
                            </div>
                            <div>
                                <label className="font-semibold text-gray-700">Workshop Notes</label>
                                <textarea name="notes" value={formData.notes || ''} onChange={handleChange} rows={2} className="w-full p-2 border rounded mt-1 text-sm bg-gray-50" />
                            </div>
                            <div>
                                <label className="font-semibold text-gray-700 text-indigo-700">Finance Notes (Internal)</label>
                                <textarea 
                                    name="financeNotes" 
                                    value={formData.financeNotes || ''} 
                                    onChange={handleChange} 
                                    rows={4} 
                                    placeholder="Add payment issues, collection reminders, or credit terms here..."
                                    className="w-full p-2 border border-indigo-200 rounded mt-1 text-sm bg-indigo-50/30 focus:ring-2 focus:ring-indigo-500 outline-none" 
                                />
                            </div>
                        </div>
                    </Section>
                </div>

                <div className="lg:col-span-2 space-y-4">
                    <Section title="Line Items" icon={FileText}>
                        <div className="space-y-4">
                            <div className="hidden lg:grid grid-cols-12 gap-2 text-xs text-gray-500 font-medium px-2">
                                <div className="col-span-5">Description</div>
                                <div className="col-span-1 text-right">Qty/Hrs</div>
                                <div className="col-span-1 text-right">Cost</div>
                                <div className="col-span-2 text-right">Sell Price</div>
                                <div className="col-span-2 text-center">Tax</div>
                                <div className="col-span-1"></div>
                            </div>
                            {invoiceBreakdown.packages.map(({ header, children }) => {
                                const pkg = (servicePackages || []).find(p => p.id === header.servicePackageId);
                                const verStatus = pkg?.verificationStatus || 'unverified';
                                const handleSubmitPackageForVerification = async () => {
                                    if (!pkg) {
                                        toast.error('Original service package record not found.');
                                        return;
                                    }
                                    try {
                                        await saveRecord('servicePackages', {
                                            ...pkg,
                                            verificationStatus: 'pending_verification',
                                            verificationSubmittedAt: new Date().toISOString(),
                                            verificationSubmittedBy: currentUser?.name || currentUser?.id || 'Operator',
                                            verificationSourceJobId: formData.jobId || job?.id,
                                            verificationSourceInvoiceId: formData.id || invoice?.id,
                                            pendingVerificationItems: children,
                                            pendingApplicableMake: selectedVehicle?.make || pkg.applicableMake,
                                            pendingApplicableModel: selectedVehicle?.model || pkg.applicableModel,
                                            pendingApplicableVariant: (selectedVehicle as any)?.variant || pkg.applicableVariant,
                                            pendingApplicableEngineSize: Number(selectedVehicle?.cc || pkg.applicableEngineSize) || undefined,
                                        } as ServicePackage);
                                        toast.success(`Submitted "${pkg.name}" (${selectedVehicle?.make || ''} ${selectedVehicle?.model || ''}) for Director/Admin verification.`);
                                    } catch (err) {
                                        console.error('Failed to submit package for verification:', err);
                                        toast.error('Failed to submit package for verification.');
                                    }
                                };
                                return (
                                    <div key={header.id} className="space-y-1 border-l-4 border-indigo-400 pl-2">
                                        {pkg && (
                                            <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded bg-slate-50 border border-slate-200 text-xs">
                                                <div className="flex items-center gap-2">
                                                    {verStatus === 'verified' ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                                                            <ShieldCheck size={11} /> Verified Package
                                                        </span>
                                                    ) : verStatus === 'pending_verification' ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                                                            <Clock size={11} /> Pending Verification
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-bold text-[10px]">
                                                            Unverified Package
                                                        </span>
                                                    )}
                                                    <span className="text-[11px] text-slate-500">
                                                        {selectedVehicle ? `${selectedVehicle.make} ${selectedVehicle.model}${(selectedVehicle as any).variant ? ` ${(selectedVehicle as any).variant}` : ''}` : 'Verify part numbers for this vehicle'}
                                                    </span>
                                                </div>
                                                {verStatus !== 'verified' && (
                                                    <button
                                                        type="button"
                                                        onClick={handleSubmitPackageForVerification}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] shadow-xs transition-colors"
                                                    >
                                                        <Send size={11} />
                                                        {verStatus === 'pending_verification' ? 'Re-submit for Verification' : 'Submit for Verification'}
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                        <MemoizedEditableLineItemRow item={header} taxRates={taxRates} onLineItemChange={handleLineItemChange} onRemoveLineItem={removeLineItem} />
                                        {children.map(child => <MemoizedEditableLineItemRow key={child.id} item={child} taxRates={taxRates} onLineItemChange={handleLineItemChange} onRemoveLineItem={removeLineItem} />)}
                                    </div>
                                );
                            })}
                            {invoiceBreakdown.customLabor.map(item => <MemoizedEditableLineItemRow key={item.id} item={item} taxRates={taxRates} onLineItemChange={handleLineItemChange} onRemoveLineItem={removeLineItem} />)}
                            {invoiceBreakdown.customParts.map(item => <MemoizedEditableLineItemRow key={item.id} item={item} taxRates={taxRates} onLineItemChange={handleLineItemChange} onRemoveLineItem={removeLineItem} />)}

                            <div className="flex flex-wrap gap-2 pt-2 border-t">
                                <button type="button" onClick={() => addLineItem(true)} className="flex items-center gap-2 px-3 py-1 bg-indigo-50 text-indigo-700 rounded-lg hover:bg-indigo-100 text-sm font-medium">
                                    <Plus size={14} /> Add Labor
                                </button>
                                <button type="button" onClick={() => addLineItem(false)} className="flex items-center gap-2 px-3 py-1 bg-indigo-50 text-indigo-700 rounded-lg hover:bg-indigo-100 text-sm font-medium">
                                    <Plus size={14} /> Add Part
                                </button>
                                <button 
                                    type="button" 
                                    onClick={() => setIsPackageSelectionModalOpen(true)} 
                                    className="flex items-center gap-2 px-3 py-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-sm font-medium cursor-pointer"
                                >
                                    <Package size={14} /> Add Service Package
                                </button>
                            </div>
                        </div>
                    </Section>

                    <Section title="Totals Summary" icon={TrendingUp}>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-2">
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-600">Subtotal (Net)</span>
                                    <span>{formatCurrency(totalNet)}</span>
                                </div>
                                {discountAmount > 0 && (
                                    <div className="flex justify-between text-sm font-medium text-green-600">
                                        <span className="flex items-center gap-1"><Tag size={12}/> Discount</span>
                                        <span>-{formatCurrency(discountAmount)}</span>
                                    </div>
                                )}
                                {vatBreakdown.map(v => (
                                    <div key={v.name} className="flex justify-between text-sm">
                                        <span className="text-gray-600">VAT ({v.rate}%)</span>
                                        <span>{formatCurrency(v.vat)}</span>
                                    </div>
                                ))}
                                <div className="flex justify-between text-lg font-bold pt-2 border-t">
                                    <span>Grand Total</span>
                                    <span className="text-indigo-600">{formatCurrency(grandTotal)}</span>
                                </div>
                            </div>
                            <div className="bg-gray-50 p-4 rounded-lg space-y-2">
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-600 font-medium">Estimated Profit</span>
                                    <span className="text-green-600 font-bold">{formatCurrency(totalProfit)}</span>
                                </div>
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-600 font-medium">Gross Margin (on Sale)</span>
                                    <span className="font-bold">{profitMargin.toFixed(1)}%</span>
                                </div>
                                <div className="flex justify-between text-xs">
                                    <span className="text-gray-500 font-medium">Markup (on Cost)</span>
                                    <span className="font-semibold text-gray-700">{markupPercent.toFixed(1)}%</span>
                                </div>
                            </div>
                        </div>
                    </Section>
                </div>
            </div>

            <ServicePackageSelectionModal
                isOpen={isPackageSelectionModalOpen}
                onClose={() => setIsPackageSelectionModalOpen(false)}
                servicePackages={servicePackages}
                vehicle={selectedVehicle}
                narrative={formData.notes || ''}
                taxRates={taxRates}
                onSelectPackages={(selectedPkgs) => {
                    selectedPkgs.forEach(pkg => addPackage(pkg));
                }}
            />

            {isAddingCustomer && (
                <CustomerFormModal
                    isOpen={isAddingCustomer}
                    onClose={() => setIsAddingCustomer(false)}
                    onSave={(newCustomer) => {
                        onSaveCustomer(newCustomer);
                        handleCustomerSelect(newCustomer);
                        if (formData.vehicleId) {
                            const currVeh = (vehicles || []).find(v => v.id === formData.vehicleId);
                            if (currVeh && !currVeh.customerId) {
                                onSaveVehicle({ ...currVeh, customerId: newCustomer.id });
                            }
                        }
                        setIsAddingCustomer(false);
                    }}
                    customer={{ serviceReminderConsent: true }}
                    existingCustomers={customers}
                    jobs={linkedJob ? [linkedJob] : []}
                    vehicles={vehicles || []}
                    estimates={estimates || []}
                    invoices={invoices || []}
                />
            )}

            {isAddingVehicle && (
                <VehicleFormModal
                    isOpen={isAddingVehicle}
                    onClose={() => setIsAddingVehicle(false)}
                    onSave={(newVehicle) => {
                        onSaveVehicle(newVehicle);
                        setFormData(prev => ({ ...prev, vehicleId: newVehicle.id }));
                        setIsAddingVehicle(false);
                    }}
                    vehicle={{ customerId: formData.customerId || '' }}
                    customers={customers}
                    vehicles={vehicles}
                    onSaveCustomer={onSaveCustomer}
                />
            )}
        </FormModal>
    );
};

export default InvoiceFormModal;
