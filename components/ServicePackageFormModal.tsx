
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { toast } from 'react-toastify';
import { ServicePackage, EstimateLineItem, TaxRate, BusinessEntity, Part, Supplier } from '../types';
import { PlusCircle, Trash2, Filter, RefreshCw, ShieldCheck, Clock, ShieldAlert, CheckCircle2, XCircle } from 'lucide-react';
import { useApp } from '../core/state/AppContext';
import { formatCurrency } from '../core/utils/formatUtils';
import FormModal from './FormModal';
import PartFormModal from './PartFormModal';
import { useData } from '../core/state/DataContext';

const ServicePackageFormModal = ({ isOpen, onClose, onSave, servicePackage, taxRates, entityId, businessEntities, parts }: { isOpen: boolean, onClose: () => void, onSave: (pkg: ServicePackage) => void, servicePackage: Partial<ServicePackage> | null, taxRates: TaxRate[], entityId: string, businessEntities: BusinessEntity[], parts: Part[] }) => {
    const [formData, setFormData] = useState<Partial<ServicePackage>>({});
    const { suppliers, saveRecord, roles } = useData();
    const { currentUser } = useApp();

    const canAuthoriseVerification = useMemo(() => {
        const role = currentUser?.role || '';
        const userRoleObj = (roles || []).find(r => r.name === role);
        const baseRole = userRoleObj?.baseRole;
        return ['Super Admin', 'Admin', 'admin', 'Director'].includes(role) || baseRole === 'Admin';
    }, [currentUser?.role, roles]);

    const standardTaxRateId = useMemo(() => taxRates.find(t => t.code === 'T1')?.id, [taxRates]);
    const t99RateId = useMemo(() => taxRates.find(t => t.code === 'T99')?.id, [taxRates]);
    const defaultSupplierId = useMemo(() => (suppliers && suppliers.length > 0) ? suppliers[0].id : undefined, [suppliers]);

    const [activeSearchRow, setActiveSearchRow] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [isPartModalOpen, setIsPartModalOpen] = useState(false);
    const [newPartDraft, setNewPartDraft] = useState<Partial<Part> | null>(null);
    const [activeLineItemId, setActiveLineItemId] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen) {
            const initialData = servicePackage
                ? { ...servicePackage, isActive: servicePackage.isActive !== false, costItems: servicePackage.costItems || [] }
                : { entityId, name: '', description: '', totalPrice: 0, costItems: [], taxCodeId: standardTaxRateId, isActive: true };

            if (!initialData.taxCodeId) {
                initialData.taxCodeId = standardTaxRateId;
            }

            if (initialData.costItems) {
                initialData.costItems = initialData.costItems.map(item => ({
                    ...item,
                    taxCodeId: item.taxCodeId || initialData.taxCodeId
                }));
            }
            setFormData(initialData);
        }
    }, [servicePackage, isOpen, entityId, standardTaxRateId]);

    const filteredParts = useMemo(() => {
        if (!searchTerm || searchTerm.length < 2) return [];
        const lower = searchTerm.toLowerCase();
        return parts.filter(p =>
            p.partNumber.toLowerCase().includes(lower) ||
            p.description.toLowerCase().includes(lower)
        ).slice(0, 10);
    }, [parts, searchTerm]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        let processedValue: string | number = value;
        if (type === 'number') {
            processedValue = parseFloat(value) || 0;
        }
        setFormData(p => ({ ...p, [name]: processedValue }));

        if (name === 'taxCodeId') {
            setFormData(p => ({ ...p, costItems: (p.costItems || []).map(item => ({ ...item, taxCodeId: value })) }));
        }
    };

    const handleLineChange = useCallback((id: string, field: keyof EstimateLineItem, value: any) => {
        setFormData(p => ({
            ...p,
            costItems: (p.costItems || []).map(li =>
                li.id === id
                    ? { ...li, [field]: ['quantity', 'unitCost', 'unitPrice'].includes(field as string) ? parseFloat(value) || 0 : value }
                    : li
            )
        }));

        const item = formData.costItems?.find(i => i.id === id);
        if (item && !item.isLabor && (field === 'description' || field === 'partNumber')) {
            if (activeSearchRow === id) {
                setSearchTerm(value);
            }
        }
    }, [formData.costItems, activeSearchRow]);

    const addLine = (isLabor: boolean) => {
        const newLine: EstimateLineItem = {
            id: crypto.randomUUID(),
            description: '',
            quantity: 1,
            unitPrice: 0,
            unitCost: 0,
            isLabor,
            taxCodeId: formData.taxCodeId || standardTaxRateId,
            fromStock: false,
            supplierId: isLabor ? undefined : defaultSupplierId
        };
        setFormData(p => ({ ...p, costItems: [...(p.costItems || []), newLine] }));
    };

    const removeLine = (id: string) => setFormData(p => ({ ...p, costItems: (p.costItems || []).filter(li => li.id !== id) }));

    const packageTotals = useMemo(() => {
        const costItems = formData.costItems || [];
        const grossTargetPrice = formData.totalPrice || 0;
        const totalCost = costItems.reduce((sum, item) => sum + ((item.unitCost || 0) * (item.quantity || 0)), 0);
        const isT99Package = formData.taxCodeId === t99RateId;

        const calculateFromItems = () => {
            const totalSaleNetFromItems = costItems.reduce((sum, item) => sum + ((item.unitPrice || 0) * (item.quantity || 0)), 0);
            const totalVatFromItems = costItems.reduce((sum, item) => {
                const itemTaxRateInfo = taxRates.find(t => t.id === item.taxCodeId);
                const rate = itemTaxRateInfo ? itemTaxRateInfo.rate : 0;
                const itemVat = ((item.unitPrice || 0) * (item.quantity || 0)) * (rate / 100);
                return sum + itemVat;
            }, 0);
            const grossFromItems = totalSaleNetFromItems + totalVatFromItems;
            const profit = totalSaleNetFromItems - totalCost;
            const margin = totalSaleNetFromItems > 0 ? (profit / totalSaleNetFromItems) * 100 : 0;
            const markup = totalCost > 0 ? (profit / totalCost) * 100 : 0;
            return { totalCost, totalSaleNet: totalSaleNetFromItems, totalVat: totalVatFromItems, calculatedGross: grossFromItems, totalProfit: profit, margin, markup };
        };

        const calculateFromGross = () => {
            if (grossTargetPrice > 0) {
                const packageTaxRateInfo = taxRates.find(t => t.id === formData.taxCodeId) || taxRates.find(t => t.code === 'T1');
                const rate = packageTaxRateInfo ? packageTaxRateInfo.rate : 20;
                let net = grossTargetPrice;
                let vat = 0;
                if (rate > 0) {
                    net = grossTargetPrice / (1 + (rate / 100));
                    vat = grossTargetPrice - net;
                }
                const profit = net - totalCost;
                const margin = net > 0 ? (profit / net) * 100 : 0;
                const markup = totalCost > 0 ? (profit / totalCost) * 100 : 0;
                return { totalCost, totalSaleNet: net, totalVat: vat, calculatedGross: grossTargetPrice, totalProfit: profit, margin, markup };
            }
            return calculateFromItems(); // Fallback if no gross price
        };

        if (isT99Package) {
            return calculateFromItems();
        } else {
            return calculateFromGross();
        }
    }, [formData.costItems, taxRates, formData.totalPrice, formData.taxCodeId, t99RateId]);

    const handleSave = () => {
        const { id, name, description, entityId, costItems, applicableMake, applicableModel, applicableVariant, applicableEngineSize, totalPrice, taxCodeId: defaultTaxCodeId } = formData;

        if (!name) { toast.error('Package name is required.'); return; }

        const finalCostItems = costItems || [];
        const isMixedVat = new Set(finalCostItems.map(i => i.taxCodeId)).size > 1;

        let finalPackageTaxCodeId = defaultTaxCodeId;
        if (isMixedVat && t99RateId) {
            finalPackageTaxCodeId = t99RateId;
        } else if (!isMixedVat && defaultTaxCodeId === t99RateId) {
            finalPackageTaxCodeId = standardTaxRateId;
        }

        const { totalSaleNet, totalVat, totalCost, calculatedGross } = packageTotals;

        const packageToSave: ServicePackage = {
            id: id || `pkg_${Date.now()}`.replace('.', ''),
            name: name || '',
            entityId: entityId || '',
            description: description || '',
            applicableMake: applicableMake || undefined,
            applicableModel: applicableModel || undefined,
            applicableVariant: applicableVariant || undefined,
            applicableEngineSize: applicableEngineSize || undefined,
            totalPrice: totalPrice || calculatedGross,
            totalPriceNet: totalSaleNet,
            totalPriceVat: totalVat,
            totalCost: totalCost,
            isMixedVat: isMixedVat,
            taxCodeId: finalPackageTaxCodeId || standardTaxRateId || '',
            costItems: finalCostItems,
            isActive: formData.isActive !== false,
            verificationStatus: formData.verificationStatus || 'unverified',
            verificationSubmittedAt: formData.verificationSubmittedAt,
            verificationSubmittedBy: formData.verificationSubmittedBy,
            verificationSourceJobId: formData.verificationSourceJobId,
            verificationSourceInvoiceId: formData.verificationSourceInvoiceId,
            verificationNotes: formData.verificationNotes,
            pendingVerificationItems: formData.pendingVerificationItems,
            pendingApplicableMake: formData.pendingApplicableMake,
            pendingApplicableModel: formData.pendingApplicableModel,
            pendingApplicableVariant: formData.pendingApplicableVariant,
            pendingApplicableEngineSize: formData.pendingApplicableEngineSize,
            verifiedAt: formData.verifiedAt,
            verifiedBy: formData.verifiedBy,
        };

        onSave(packageToSave);
        onClose();
    };

    const handleSelectPart = (lineItemId: string, part: Part) => {
        setFormData(p => ({
            ...p, costItems: (p.costItems || []).map(li => li.id === lineItemId ? {
                ...li,
                partId: part.id,
                partNumber: part.partNumber,
                description: part.description,
                unitCost: part.costPrice,
                unitPrice: part.salePrice,
                supplierId: part.defaultSupplierId,
                fromStock: part.stockQuantity > 0,
                taxCodeId: part.taxCodeId || formData.taxCodeId || standardTaxRateId
            } : li)
        }));
        setActiveSearchRow(null);
        setSearchTerm('');
    };

    const handleCreateNewPart = (lineId: string) => {
        const draft: Partial<Part> = {
            partNumber: searchTerm,
            description: searchTerm,
            defaultSupplierId: defaultSupplierId
        };
        setNewPartDraft(draft);
        setActiveLineItemId(lineId);
        setIsPartModalOpen(true);
        setActiveSearchRow(null);
    };

    const handleSaveNewPart = async (newPart: Part) => {
        if (!saveRecord) {
            toast.error("Error: Save function not available.");
            return;
        }
        try {
            const partToSave: Part = { ...newPart, id: newPart.id || `part_${Date.now()}`.replace('.', '') };
            const savedPart = await saveRecord('parts', partToSave);

            if (activeLineItemId && savedPart) {
                handleSelectPart(activeLineItemId, savedPart);
            }
        } catch (error) {
            console.error("Failed to save new part:", error);
            toast.error("An error occurred while saving the part. See console for details.");
        } finally {
            setIsPartModalOpen(false);
            setNewPartDraft(null);
            setActiveLineItemId(null);
        }
    };

    const recalculateTotalPrice = useCallback(() => {
        setFormData(p => ({ ...p, totalPrice: packageTotals.calculatedGross }));
    }, [packageTotals.calculatedGross]);

    const handleBlur = () => {
        setTimeout(() => {
            setActiveSearchRow(null);
        }, 300);
    };

    return (
        <>
            <FormModal isOpen={isOpen} onClose={onClose} onSave={handleSave} title={servicePackage?.id ? "Edit Service Package" : "Add Service Package"} maxWidth="max-w-7xl">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1">Business Entity</label>
                        <select name="entityId" value={formData.entityId || ''} onChange={handleChange} className="w-full p-2 border rounded bg-white">
                            {businessEntities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                        </select>
                    </div>
                    <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1">Package Name</label>
                        <input name="name" value={formData.name || ''} onChange={handleChange} placeholder="e.g., Porsche 911 Minor Service" className="w-full p-2 border rounded" />
                    </div>
                    <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1">Default Line Item Tax</label>
                        <select name="taxCodeId" value={formData.taxCodeId || ''} onChange={handleChange} className="w-full p-2 border rounded bg-white">
                            {taxRates.map(t => <option key={t.id} value={t.id}>{t.code} ({t.rate}%)</option>)}
                        </select>
                    </div>
                    <div className="md:col-span-2">
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Package Gross Price</label>
                                <div className="flex items-center gap-2">
                                    <input name="totalPrice" type="number" value={formData.totalPrice || ''} onChange={handleChange} className="w-full p-2 border rounded" />
                                    <button onClick={recalculateTotalPrice} className="p-2 bg-gray-200 rounded hover:bg-gray-300" title="Recalculate from line items"><RefreshCw size={16} /></button>
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Package Net Price</label>
                                <input
                                    type="text"
                                    readOnly
                                    value={formatCurrency(packageTotals.totalSaleNet)}
                                    className="w-full p-2 border rounded bg-gray-100 text-gray-600"
                                />
                            </div>
                        </div>
                    </div>
                </div>
                <div className="mt-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                    <textarea name="description" value={formData.description || ''} onChange={handleChange} placeholder="Optional details about the package" className="w-full p-2 border rounded" rows={2} />
                </div>
                <div className="mt-3 p-3 rounded-lg border border-gray-200 bg-gray-50 flex items-center justify-between">
                    <div>
                        <div className="text-sm font-semibold text-gray-800">Active / Live for Booking &amp; Estimates</div>
                        <div className="text-xs text-gray-500">Uncheck to stage or prepare this package before launch without showing it to staff.</div>
                    </div>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={formData.isActive !== false}
                            onChange={e => setFormData(p => ({ ...p, isActive: e.target.checked }))}
                            className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${formData.isActive !== false ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'}`}>
                            {formData.isActive !== false ? 'Active' : 'Inactive'}
                        </span>
                    </label>
                </div>

                {/* Verification Status & Authorisation Banner */}
                <div className={`mt-3 p-3 rounded-lg border ${formData.verificationStatus === 'verified'
                    ? 'bg-emerald-50 border-emerald-200'
                    : formData.verificationStatus === 'pending_verification'
                        ? 'bg-amber-50 border-amber-300'
                        : 'bg-slate-50 border-slate-200'
                    }`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            {formData.verificationStatus === 'verified' ? (
                                <ShieldCheck size={18} className="text-emerald-600 shrink-0" />
                            ) : formData.verificationStatus === 'pending_verification' ? (
                                <Clock size={18} className="text-amber-600 shrink-0" />
                            ) : (
                                <ShieldAlert size={18} className="text-slate-500 shrink-0" />
                            )}
                            <div>
                                <div className="text-sm font-bold text-gray-900">
                                    {formData.verificationStatus === 'verified'
                                        ? 'Verified Package (Confirmed Part Numbers)'
                                        : formData.verificationStatus === 'pending_verification'
                                            ? 'Pending Director / Admin Verification'
                                            : 'Unverified / Generic Package'}
                                </div>
                                <div className="text-xs text-gray-600">
                                    {formData.verificationStatus === 'verified'
                                        ? `Verified by ${formData.verifiedBy || 'Admin'}${formData.verifiedAt ? ` on ${new Date(formData.verifiedAt).toLocaleDateString('en-GB')}` : ''}`
                                        : formData.verificationStatus === 'pending_verification'
                                            ? `Submitted by ${formData.verificationSubmittedBy || 'Operator'}${formData.verificationSourceJobId ? ` from Job #${formData.verificationSourceJobId}` : ''}${[formData.pendingApplicableMake, formData.pendingApplicableModel, formData.pendingApplicableVariant].filter(Boolean).length ? ` for ${[formData.pendingApplicableMake, formData.pendingApplicableModel, formData.pendingApplicableVariant].filter(Boolean).join(' ')}` : ''}`
                                            : 'Part numbers have not yet been verified from a completed invoice.'}
                                </div>
                            </div>
                        </div>

                        {canAuthoriseVerification && (
                            <div className="flex items-center gap-2">
                                {formData.verificationStatus !== 'verified' ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const pending = formData.pendingVerificationItems;
                                            const nextCostItems = pending && pending.length > 0
                                                ? pending.map(item => ({
                                                    ...item,
                                                    isPackageComponent: false,
                                                    servicePackageId: undefined,
                                                }))
                                                : (formData.costItems || []);
                                            setFormData(p => ({
                                                ...p,
                                                costItems: nextCostItems,
                                                applicableMake: p.pendingApplicableMake || p.applicableMake,
                                                applicableModel: p.pendingApplicableModel || p.applicableModel,
                                                applicableVariant: p.pendingApplicableVariant || p.applicableVariant,
                                                applicableEngineSize: p.pendingApplicableEngineSize || p.applicableEngineSize,
                                                verificationStatus: 'verified',
                                                verifiedAt: new Date().toISOString(),
                                                verifiedBy: currentUser?.name || currentUser?.id || 'Authorised',
                                                pendingVerificationItems: undefined,
                                                pendingApplicableMake: undefined,
                                                pendingApplicableModel: undefined,
                                                pendingApplicableVariant: undefined,
                                                pendingApplicableEngineSize: undefined,
                                            }));
                                            toast.success('Package authorised as Verified — click Save to persist.');
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors"
                                    >
                                        <CheckCircle2 size={14} /> Authorise &amp; Mark Verified
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFormData(p => ({
                                                ...p,
                                                verificationStatus: 'unverified',
                                                verifiedAt: undefined,
                                                verifiedBy: undefined,
                                            }));
                                            toast.info('Package reverted to Unverified — click Save to persist.');
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold transition-colors"
                                    >
                                        <XCircle size={14} /> Revert to Unverified
                                    </button>
                                )}
                                {formData.verificationStatus === 'pending_verification' && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFormData(p => ({
                                                ...p,
                                                verificationStatus: 'unverified',
                                                pendingVerificationItems: undefined,
                                                pendingApplicableMake: undefined,
                                                pendingApplicableModel: undefined,
                                                pendingApplicableVariant: undefined,
                                                pendingApplicableEngineSize: undefined,
                                            }));
                                            toast.info('Submission returned to Unverified.');
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 text-xs font-bold transition-colors"
                                    >
                                        <XCircle size={14} /> Reject
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    {formData.verificationStatus === 'pending_verification' && formData.pendingVerificationItems && formData.pendingVerificationItems.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-amber-200">
                            <div className="text-[11px] font-bold text-amber-900 mb-1">Submitted Invoice Line Items for Review:</div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
                                {formData.pendingVerificationItems.map((item, idx) => (
                                    <div key={item.id || idx} className="flex items-center justify-between bg-white px-2 py-1 rounded border border-amber-200">
                                        <span className="truncate">
                                            {!item.isLabor && <strong className="font-mono text-indigo-700 mr-1">{item.partNumber || 'NO PART #'}</strong>}
                                            {item.description}
                                        </span>
                                        <span className="text-gray-500 ml-2 shrink-0">x{item.quantity}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                <div className="mt-4 p-4 bg-gray-50 border rounded-lg">
                    <h4 className="font-bold text-sm text-gray-700 mb-3 flex items-center gap-2"><Filter size={16} /> Vehicle Compatibility (Hierarchical)</h4>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">Make (Level 1)</label>
                            <input name="applicableMake" value={formData.applicableMake || ''} onChange={handleChange} placeholder="e.g. Porsche" className="w-full p-2 border rounded text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">Model (Level 2)</label>
                            <input name="applicableModel" value={formData.applicableModel || ''} onChange={handleChange} placeholder="e.g. Cayman" className="w-full p-2 border rounded text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">Variant/Type (Level 3)</label>
                            <input name="applicableVariant" value={formData.applicableVariant || ''} onChange={handleChange} placeholder="e.g. GT4" className="w-full p-2 border rounded text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">Engine Size (cc)</label>
                            <input name="applicableEngineSize" type="number" value={formData.applicableEngineSize || ''} onChange={handleChange} placeholder="e.g. 3996" className="w-full p-2 border rounded text-sm" />
                        </div>
                    </div>
                </div>

                <h4 className="font-bold mb-2 mt-4">Cost & Sale Items (Parts & Labor)</h4>
                <div className="grid grid-cols-13 gap-2 items-center text-xs font-semibold text-gray-500 px-2 pb-1 border-b">
                    <div className="col-span-2">Part Number</div>
                    <div className="col-span-3">Description</div>
                    <div className="col-span-1">Supplier</div>
                    <div className="col-span-1">Qty</div>
                    <div className="col-span-1 text-right">Unit Cost</div>
                    <div className="col-span-1 text-right">Unit Price</div>
                    <div className="col-span-1">Tax</div>
                    <div className="col-span-1">Stock</div>
                    <div className="col-span-1">Type</div>
                    <div className="col-span-1"></div>
                </div>

                <div className="space-y-2 mt-2 pr-2">
                    {(formData.costItems || []).map(li => {
                        const showSearch = !li.isLabor && activeSearchRow === li.id && searchTerm.length > 1;
                        return (
                            <div key={li.id} className="grid grid-cols-13 gap-2 items-start relative">
                                <div className="col-span-2">
                                    {!li.isLabor && (
                                        <input
                                            value={li.partNumber || ''}
                                            onFocus={() => { setActiveSearchRow(li.id); setSearchTerm(li.partNumber || ''); }}
                                            onBlur={handleBlur}
                                            onChange={e => handleLineChange(li.id, 'partNumber', e.target.value)}
                                            placeholder="Part Number"
                                            className="w-full p-1 border rounded text-sm"
                                            autoComplete="off"
                                        />
                                    )}
                                </div>
                                <div className="col-span-3 relative">
                                    <input
                                        value={li.description}
                                        onFocus={() => { if (!li.isLabor) { setActiveSearchRow(li.id); setSearchTerm(li.description); } else { setActiveSearchRow(null) } }}
                                        onBlur={handleBlur}
                                        onChange={e => handleLineChange(li.id, 'description', e.target.value)}
                                        placeholder={li.isLabor ? "Labor Description" : "Part Description"}
                                        className="w-full p-1 border rounded text-sm"
                                        autoComplete="off"
                                    />
                                    {showSearch && (
                                        <div className="absolute z-10 w-full bg-white border border-gray-300 rounded-md shadow-lg mt-1 max-h-60 overflow-y-auto">
                                            {filteredParts.length > 0 ? (
                                                filteredParts.map(part => (
                                                    <div
                                                        key={part.id}
                                                        className="p-2 cursor-pointer hover:bg-gray-100"
                                                        onMouseDown={() => handleSelectPart(li.id, part)}
                                                    >
                                                        <p className="font-semibold">{part.partNumber} - {part.description}</p>
                                                        <p className="text-sm text-gray-600">Stock: {part.stockQuantity}, Price: {formatCurrency(part.salePrice)}</p>
                                                    </div>
                                                ))
                                            ) : (
                                                <div className="p-2 text-gray-500">No matching parts found.</div>
                                            )}
                                            <div
                                                className="p-2 cursor-pointer hover:bg-gray-100 border-t"
                                                onMouseDown={() => handleCreateNewPart(li.id)}
                                            >
                                                <p className="font-semibold text-indigo-600 flex items-center gap-2"><PlusCircle size={14} /> Add as new part</p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div className="col-span-1">
                                    {!li.isLabor && (
                                        <select
                                            value={li.supplierId || ''}
                                            onChange={e => handleLineChange(li.id, 'supplierId', e.target.value)}
                                            className="w-full p-1 border rounded text-[10px] bg-white truncate"
                                        >
                                            <option value="">-</option>
                                            {suppliers.map(s => (
                                                <option key={s.id} value={s.id}>{s.shortCode || s.name}</option>
                                            ))}
                                        </select>
                                    )}
                                </div>
                                <div className="col-span-1"><input type="number" step="0.1" value={li.quantity} onChange={e => handleLineChange(li.id, 'quantity', e.target.value)} placeholder="Qty" className="p-1 border rounded text-sm text-right w-full" /></div>
                                <div className="col-span-1"><input type="number" step="0.01" value={li.unitCost || ''} onChange={e => handleLineChange(li.id, 'unitCost', e.target.value)} placeholder="Cost" className="w-full p-1 border rounded text-sm text-right" /></div>
                                <div className="col-span-1"><input type="number" step="0.01" value={li.unitPrice || ''} onChange={e => handleLineChange(li.id, 'unitPrice', e.target.value)} placeholder="Price" className="w-full p-1 border rounded text-sm text-right" /></div>
                                <div className="col-span-1">
                                    <select value={li.taxCodeId || ''} onChange={e => handleLineChange(li.id, 'taxCodeId', e.target.value)} className="w-full p-1 border rounded text-sm bg-white">
                                        {taxRates.map(t => <option key={t.id} value={t.id}>{t.code} ({t.rate}%)</option>)}
                                    </select>
                                </div>
                                <div className="col-span-1 flex items-center justify-center">
                                    {!li.isLabor && (
                                        <input
                                            type="checkbox"
                                            checked={li.fromStock || false}
                                            onChange={e => handleLineChange(li.id, 'fromStock', e.target.checked)}
                                            className="h-4 w-4 rounded"
                                            title="Is this part from existing stock?"
                                        />
                                    )}
                                </div>
                                <div className="col-span-1 flex items-center justify-center">
                                    {li.isLabor ? <span className="text-xs font-semibold">LABOR</span> : <span className="text-xs font-semibold">PART</span>}
                                </div>
                                <button onClick={() => removeLine(li.id)} className="col-span-1 text-red-500 justify-self-center"><Trash2 size={16} /></button>
                            </div>
                        );
                    })}
                </div>
                <div className="flex gap-4">
                    <button onClick={() => addLine(true)} className="text-indigo-600 font-semibold text-sm mt-2 flex items-center gap-1"><PlusCircle size={14} /> Add Labor</button>
                    <button onClick={() => addLine(false)} className="text-indigo-600 font-semibold text-sm mt-2 flex items-center gap-1"><PlusCircle size={14} /> Add Part</button>
                </div>

                <div className="mt-6 pt-6 border-t">
                    <h4 className="font-bold mb-2">Package Financial Summary (Calculated from Line Items)</h4>
                    <div className="grid grid-cols-2 gap-x-8 text-sm bg-gray-50 p-4 rounded-lg border">
                        <div className="space-y-1">
                            <div className="flex justify-between"><span>Total Cost Price:</span><span className="font-mono">{formatCurrency(packageTotals.totalCost)}</span></div>
                            <div className="flex justify-between"><span>Total Sale Price (Net):</span><span className="font-mono">{formatCurrency(packageTotals.totalSaleNet)}</span></div>
                            <div className="flex justify-between"><span>Total VAT:</span><span className="font-mono text-red-500 font-bold">{formatCurrency(packageTotals.totalVat)}</span></div>
                            <div className="flex justify-between font-bold"><span>Total Sale Price (Gross):</span><span className="font-mono">{formatCurrency(packageTotals.calculatedGross)}</span></div>
                        </div>
                        <div className="space-y-1">
                            <div className={`flex justify-between font-semibold ${packageTotals.totalProfit < 0 ? 'text-red-600' : 'text-green-700'}`}>
                                <span>Est. Profit:</span>
                                <span className="font-mono">{formatCurrency(packageTotals.totalProfit)}</span>
                            </div>
                            <div className="flex justify-between font-semibold">
                                <span>Est. Gross Margin (on Sale):</span>
                                <span className="font-mono">{packageTotals.margin.toFixed(1)}%</span>
                            </div>
                            <div className="flex justify-between text-xs text-gray-600">
                                <span>Est. Markup (on Cost):</span>
                                <span className="font-mono">{(packageTotals.markup ?? 0).toFixed(1)}%</span>
                            </div>
                        </div>
                    </div>
                </div>
            </FormModal>

            {isPartModalOpen && (
                <PartFormModal
                    isOpen={isPartModalOpen}
                    onClose={() => setIsPartModalOpen(false)}
                    onSave={handleSaveNewPart}
                    part={newPartDraft}
                    suppliers={suppliers}
                    taxRates={taxRates}
                />
            )}
        </>
    );
};

export default ServicePackageFormModal;
