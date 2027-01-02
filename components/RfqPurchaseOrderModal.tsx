import React, { useState, useMemo, useEffect } from 'react';
import {
    X, Send, Mail, Car, CheckSquare, Square, Search, RefreshCw,
    Award, MessageSquare, CheckCircle2, Clock, Sparkles, Loader2
} from 'lucide-react';
import {
    PurchaseOrder, PurchaseOrderRfqQuote, PurchaseOrderRfqLineQuote,
    Supplier, Vehicle, BusinessEntity
} from '../types';
import { useApp } from '../core/state/AppContext';
import { useData } from '../core/state/DataContext';
import { sendOutboundEmail } from '../core/services/emailService';
import { formatCurrency } from '../utils/formatUtils';
import { toast } from 'react-toastify';

interface RfqPurchaseOrderModalProps {
    isOpen: boolean;
    onClose: () => void;
    purchaseOrder: PurchaseOrder;
    onApplyUpdate: (updatedPo: PurchaseOrder) => Promise<void> | void;
}

export const RfqPurchaseOrderModal: React.FC<RfqPurchaseOrderModalProps> = ({
    isOpen,
    onClose,
    purchaseOrder,
    onApplyUpdate,
}) => {
    const { businessEntities: appEntities } = useApp();
    const { suppliers, setSuppliers, vehicles, jobs, saveRecord, forceRefresh } = useData();

    const [activeTab, setActiveTab] = useState<'send' | 'compare'>(() =>
        (purchaseOrder.rfqQuotes || []).length > 0 ? 'compare' : 'send'
    );

    const linkedVehicle = useMemo<Vehicle | null>(() => {
        if (purchaseOrder.jobId) {
            const job = (jobs || []).find(j => j.id === purchaseOrder.jobId);
            if (job?.vehicleId) {
                const v = (vehicles || []).find(veh => veh.id === job.vehicleId);
                if (v) return v;
            }
        }
        const reg = (purchaseOrder.vehicleRegistrationRef || '').trim().toUpperCase();
        if (reg && reg !== 'N/A') {
            return (vehicles || []).find(v => (v.registration || '').trim().toUpperCase() === reg) || null;
        }
        return null;
    }, [purchaseOrder.jobId, purchaseOrder.vehicleRegistrationRef, jobs, vehicles]);

    const resolvedEntity = useMemo<BusinessEntity | undefined>(() => {
        if (purchaseOrder.entityId) {
            return (appEntities || []).find(e => e.id === purchaseOrder.entityId) || appEntities?.[0];
        }
        return appEntities?.[0];
    }, [purchaseOrder.entityId, appEntities]);

    // Vehicle details (editable before sending RFQ)
    const [vehReg, setVehReg] = useState('');
    const [vehMakeModel, setVehMakeModel] = useState('');
    const [vehVin, setVehVin] = useState('');
    const [rfqNotes, setRfqNotes] = useState('');

    // Supplier multi-select & email overrides
    const [supplierSearch, setSupplierSearch] = useState('');
    const [selectedSupplierIds, setSelectedSupplierIds] = useState<Set<string>>(new Set());
    const [emailOverrides, setEmailOverrides] = useState<Record<string, string>>({});
    const [isSending, setIsSending] = useState(false);

    // Local editable copy of rfqQuotes for comparison & pricing entry
    const [quotes, setQuotes] = useState<PurchaseOrderRfqQuote[]>(purchaseOrder.rfqQuotes || []);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [expandedReplyId, setExpandedReplyId] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen) {
            setVehReg(linkedVehicle?.registration || purchaseOrder.vehicleRegistrationRef || '');
            setVehMakeModel([linkedVehicle?.make, linkedVehicle?.model].filter(Boolean).join(' '));
            setVehVin(linkedVehicle?.vin || '');
            setQuotes(purchaseOrder.rfqQuotes || []);
            setActiveTab((purchaseOrder.rfqQuotes || []).length > 0 ? 'compare' : 'send');
        }
    }, [isOpen, linkedVehicle, purchaseOrder]);

    const rfqTag = `RFQ-${purchaseOrder.id || 'DRAFT'}`;
    const poLines = useMemo(() => purchaseOrder.lineItems || [], [purchaseOrder.lineItems]);

    const filteredSuppliers = useMemo(() => {
        const q = supplierSearch.trim().toLowerCase();
        return (suppliers || []).filter(s => {
            if (!q) return true;
            return (
                (s.name || '').toLowerCase().includes(q) ||
                (s.email || '').toLowerCase().includes(q) ||
                (s.shortCode || '').toLowerCase().includes(q)
            );
        });
    }, [suppliers, supplierSearch]);

    const toggleSupplier = (id: string) => {
        setSelectedSupplierIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const getSupplierEmail = (s: Supplier): string =>
        (emailOverrides[s.id] !== undefined ? emailOverrides[s.id] : s.email || '').trim();

    const handleSendRfqs = async () => {
        if (selectedSupplierIds.size === 0) {
            toast.error('Select at least one supplier.');
            return;
        }
        if (poLines.length === 0) {
            toast.error('Add at least one part line to request a quotation.');
            return;
        }

        const targets = (suppliers || []).filter(s => selectedSupplierIds.has(s.id));
        const missingEmail = targets.filter(s => !getSupplierEmail(s));
        if (missingEmail.length > 0) {
            toast.error(`Please enter an email address for: ${missingEmail.map(s => s.name).join(', ')}`);
            return;
        }

        setIsSending(true);
        try {
            const newQuotes: PurchaseOrderRfqQuote[] = [];
            const entityName = resolvedEntity?.name || 'Brookspeed Automotive';
            const fromEmail = resolvedEntity?.email || 'enquiries@brookspeed.com';
            const subject = `Request for Quotation [${rfqTag}] - ${vehReg || 'N/A'} ${vehMakeModel || ''}`.trim();

            for (const sup of targets) {
                const supEmail = getSupplierEmail(sup);
                if (supEmail && supEmail !== sup.email) {
                    const updatedSup = { ...sup, email: supEmail };
                    await saveRecord('suppliers', updatedSup);
                    setSuppliers(prev => prev.map(p => p.id === sup.id ? updatedSup : p));
                }

                const linesHtml = poLines.map(li => `
                    <tr>
                        <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${li.partNumber || '—'}</td>
                        <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${li.description || ''}</td>
                        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:bold;">${li.quantity}</td>
                    </tr>
                `).join('');

                const html = `
                    <div style="font-family:Arial,sans-serif;color:#1e293b;max-width:680px;margin:0 auto;">
                        <h2 style="color:#312e81;margin-bottom:4px;">Request for Quotation (${rfqTag})</h2>
                        <p style="font-size:13px;color:#475569;margin-top:0;">From <strong>${entityName}</strong></p>
                        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px;margin:12px 0;font-size:13px;">
                            <div><strong>Vehicle Registration:</strong> ${vehReg || 'Not Provided'}</div>
                            <div><strong>Make &amp; Model:</strong> ${vehMakeModel || 'Not Provided'}</div>
                            <div><strong>VIN Number:</strong> <span style="font-family:monospace;">${vehVin || 'Not Provided'}</span></div>
                        </div>
                        <p style="font-size:13px;">Please provide your best trade price and availability/lead time for the following parts:</p>
                        <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e2e8f0;">
                            <thead>
                                <tr style="background:#f1f5f9;text-align:left;">
                                    <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Part Number</th>
                                    <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Description</th>
                                    <th style="padding:8px;border-bottom:1px solid #cbd5e1;text-align:right;">Qty</th>
                                </tr>
                            </thead>
                            <tbody>${linesHtml}</tbody>
                        </table>
                        ${rfqNotes ? `<p style="font-size:13px;margin-top:12px;"><strong>Notes:</strong> ${rfqNotes}</p>` : ''}
                        <p style="font-size:12px;color:#64748b;margin-top:16px;">Please reply directly to this email keeping <strong>[${rfqTag}]</strong> in the subject line so your quote is logged automatically.</p>
                    </div>
                `;

                await sendOutboundEmail({
                    to: supEmail,
                    fromName: entityName,
                    fromEmail,
                    subject,
                    body: html,
                });

                const lineQuotes: PurchaseOrderRfqLineQuote[] = poLines.map(li => ({
                    poLineItemId: li.id,
                    partNumber: li.partNumber,
                    description: li.description,
                    quantity: li.quantity,
                    quotedUnitPrice: undefined,
                }));

                newQuotes.push({
                    id: crypto.randomUUID(),
                    supplierId: sup.id,
                    supplierName: sup.name,
                    supplierEmail: supEmail,
                    rfqRef: rfqTag,
                    status: 'Sent',
                    sentAt: new Date().toISOString(),
                    lineQuotes,
                });
            }

            const mergedQuotes = [...quotes];
            for (const nq of newQuotes) {
                const idx = mergedQuotes.findIndex(q => q.supplierId === nq.supplierId);
                if (idx >= 0) mergedQuotes[idx] = { ...mergedQuotes[idx], ...nq, id: mergedQuotes[idx].id };
                else mergedQuotes.push(nq);
            }

            setQuotes(mergedQuotes);
            await onApplyUpdate({ ...purchaseOrder, rfqQuotes: mergedQuotes });
            toast.success(`Sent ${newQuotes.length} RFQ email(s) tagged [${rfqTag}].`);
            setActiveTab('compare');
        } catch (err: any) {
            console.error('Failed to send RFQ emails:', err);
            toast.error(err?.message || 'Failed to send RFQ emails.');
        } finally {
            setIsSending(false);
        }
    };

    const handleRefreshQuotes = async () => {
        setIsRefreshing(true);
        try {
            await forceRefresh('brooks_purchaseOrders');
            toast.info('Synced latest supplier RFQ replies.');
        } finally {
            setIsRefreshing(false);
        }
    };

    const updateQuoteLinePrice = (quoteId: string, poLineItemId: string, priceStr: string) => {
        const val = priceStr === '' ? undefined : parseFloat(priceStr);
        setQuotes(prev => prev.map(q => {
            if (q.id !== quoteId) return q;
            const baseLines: PurchaseOrderRfqLineQuote[] = (q.lineQuotes && q.lineQuotes.length > 0)
                ? q.lineQuotes
                : poLines.map(li => ({ poLineItemId: li.id, partNumber: li.partNumber, description: li.description, quantity: li.quantity }));
            const nextLines = baseLines.map(lq =>
                lq.poLineItemId === poLineItemId
                    ? { ...lq, quotedUnitPrice: Number.isFinite(val) ? val : undefined }
                    : lq
            );
            const hasAnyPrice = nextLines.some(lq => typeof lq.quotedUnitPrice === 'number');
            const totalNet = hasAnyPrice
                ? nextLines.reduce((sum, lq) => sum + ((lq.quotedUnitPrice || 0) * (lq.quantity || 1)), 0)
                : q.totalQuotedNet;
            return {
                ...q,
                status: hasAnyPrice && q.status === 'Sent' ? 'Quoted' : q.status,
                lineQuotes: nextLines,
                totalQuotedNet: totalNet,
            };
        }));
    };

    const updateQuoteField = (quoteId: string, field: 'totalQuotedNet' | 'leadTimeSummary', value: any) => {
        setQuotes(prev => prev.map(q => {
            if (q.id !== quoteId) return q;
            return {
                ...q,
                [field]: value,
                status: field === 'totalQuotedNet' && typeof value === 'number' && q.status === 'Sent' ? 'Quoted' : q.status,
            };
        }));
    };

    const bestPriceQuoteId = useMemo(() => {
        const priced = quotes.filter(q => typeof q.totalQuotedNet === 'number' && (q.totalQuotedNet as number) > 0);
        if (priced.length === 0) return null;
        return priced.reduce((best, curr) =>
            (curr.totalQuotedNet as number) < (best.totalQuotedNet as number) ? curr : best
        ).id;
    }, [quotes]);

    const handleSaveQuotesOnly = async () => {
        await onApplyUpdate({ ...purchaseOrder, rfqQuotes: quotes });
        toast.success('Saved RFQ comparison prices.');
    };

    const handleAwardQuote = async (winningQuote: PurchaseOrderRfqQuote) => {
        const nextQuotes: PurchaseOrderRfqQuote[] = quotes.map(q => ({
            ...q,
            status: q.id === winningQuote.id ? 'Awarded' : (q.status === 'Awarded' ? 'Quoted' : q.status),
        }));

        const updatedLines = poLines.map(li => {
            const matchedLineQuote = (winningQuote.lineQuotes || []).find(lq => lq.poLineItemId === li.id);
            return {
                ...li,
                supplierId: winningQuote.supplierId || li.supplierId,
                unitPrice: typeof matchedLineQuote?.quotedUnitPrice === 'number'
                    ? matchedLineQuote.quotedUnitPrice
                    : li.unitPrice,
            };
        });

        await onApplyUpdate({
            ...purchaseOrder,
            supplierId: winningQuote.supplierId || purchaseOrder.supplierId,
            lineItems: updatedLines,
            rfqQuotes: nextQuotes,
        });
        toast.success(`Awarded PO to ${winningQuote.supplierName} with quoted pricing.`);
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-xs z-[95] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col border border-gray-200 overflow-hidden">
                <div className="bg-indigo-700 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2">
                        <Mail size={18} />
                        <div>
                            <h3 className="font-bold text-sm">Request for Quotation &amp; Price Comparison</h3>
                            <p className="text-[11px] text-indigo-100">Tag: [{rfqTag}] — Replies route directly here, separate from Customer Enquiries</p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} className="p-1 hover:bg-white/20 rounded-full cursor-pointer">
                        <X size={18} />
                    </button>
                </div>

                {/* Tab switcher */}
                <div className="flex border-b bg-slate-50 px-5 pt-2 gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => setActiveTab('send')}
                        className={`px-4 py-2 text-xs font-bold rounded-t-lg border-b-2 transition-colors ${
                            activeTab === 'send'
                                ? 'border-indigo-600 text-indigo-700 bg-white'
                                : 'border-transparent text-gray-500 hover:text-gray-800'
                        }`}
                    >
                        1. Send RFQ to Suppliers
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('compare')}
                        className={`px-4 py-2 text-xs font-bold rounded-t-lg border-b-2 transition-colors flex items-center gap-1.5 ${
                            activeTab === 'compare'
                                ? 'border-indigo-600 text-indigo-700 bg-white'
                                : 'border-transparent text-gray-500 hover:text-gray-800'
                        }`}
                    >
                        2. Compare Quotes ({quotes.length})
                        {quotes.some(q => q.status === 'Quoted' || q.status === 'Awarded') && (
                            <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-700 text-[10px]">
                                {quotes.filter(q => q.status === 'Quoted' || q.status === 'Awarded').length} Quoted
                            </span>
                        )}
                    </button>
                </div>

                <div className="flex-grow overflow-y-auto p-5 space-y-4">
                    {activeTab === 'send' ? (
                        <>
                            {/* Vehicle Details Banner (REG, Model, VIN) */}
                            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
                                    <Car size={15} className="text-indigo-600" />
                                    Vehicle Identification Included on RFQ
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-bold text-gray-600 mb-1">Registration (REG)</label>
                                        <input
                                            type="text"
                                            value={vehReg}
                                            onChange={e => setVehReg(e.target.value.toUpperCase())}
                                            placeholder="e.g. AB12 CDE"
                                            className="w-full p-2 border rounded-lg text-sm font-mono font-bold bg-white"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-gray-600 mb-1">Make &amp; Model</label>
                                        <input
                                            type="text"
                                            value={vehMakeModel}
                                            onChange={e => setVehMakeModel(e.target.value)}
                                            placeholder="e.g. Porsche 911 Carrera"
                                            className="w-full p-2 border rounded-lg text-sm bg-white"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-gray-600 mb-1">VIN Number</label>
                                        <input
                                            type="text"
                                            value={vehVin}
                                            onChange={e => setVehVin(e.target.value.toUpperCase())}
                                            placeholder="17-character VIN"
                                            className="w-full p-2 border rounded-lg text-sm font-mono bg-white"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Parts to Quote */}
                            <div className="border rounded-xl overflow-hidden">
                                <div className="bg-gray-50 px-3 py-2 border-b text-xs font-bold text-gray-700">
                                    Parts Requested ({poLines.length} line{poLines.length === 1 ? '' : 's'})
                                </div>
                                <div className="divide-y max-h-36 overflow-y-auto text-xs">
                                    {poLines.map(li => (
                                        <div key={li.id} className="px-3 py-1.5 flex items-center justify-between gap-2">
                                            <span className="font-mono font-bold text-indigo-700 w-32 shrink-0 truncate">{li.partNumber || 'NO PART#'}</span>
                                            <span className="flex-grow truncate text-gray-700">{li.description}</span>
                                            <span className="font-bold text-gray-900 shrink-0">Qty: {li.quantity}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Supplier Multi-Select */}
                            <div className="border rounded-xl overflow-hidden">
                                <div className="bg-gray-50 px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-bold text-gray-700">
                                        Select Suppliers ({selectedSupplierIds.size} selected)
                                    </span>
                                    <div className="relative w-64">
                                        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            type="text"
                                            value={supplierSearch}
                                            onChange={e => setSupplierSearch(e.target.value)}
                                            placeholder="Filter suppliers..."
                                            className="w-full pl-8 pr-2 py-1 border rounded-lg text-xs bg-white"
                                        />
                                    </div>
                                </div>
                                <div className="divide-y max-h-56 overflow-y-auto">
                                    {filteredSuppliers.map(s => {
                                        const isChecked = selectedSupplierIds.has(s.id);
                                        const emailVal = getSupplierEmail(s);
                                        return (
                                            <div key={s.id} className={`px-3 py-2 flex items-center justify-between gap-3 text-xs ${isChecked ? 'bg-indigo-50/60' : 'hover:bg-gray-50'}`}>
                                                <button
                                                    type="button"
                                                    onClick={() => toggleSupplier(s.id)}
                                                    className="flex items-center gap-2 text-left flex-grow min-w-0 cursor-pointer"
                                                >
                                                    {isChecked ? <CheckSquare size={16} className="text-indigo-600 shrink-0" /> : <Square size={16} className="text-gray-400 shrink-0" />}
                                                    <span className="font-bold text-gray-900 truncate">{s.name}</span>
                                                </button>
                                                <input
                                                    type="email"
                                                    value={emailVal}
                                                    onChange={e => setEmailOverrides(prev => ({ ...prev, [s.id]: e.target.value }))}
                                                    placeholder="Supplier email..."
                                                    className="w-64 p-1 border rounded text-xs bg-white"
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-gray-700 mb-1">Additional RFQ Notes / Deadline (Optional)</label>
                                <textarea
                                    rows={2}
                                    value={rfqNotes}
                                    onChange={e => setRfqNotes(e.target.value)}
                                    placeholder="e.g. Please confirm genuine OEM vs aftermarket availability and earliest delivery..."
                                    className="w-full p-2 border rounded-lg text-xs"
                                />
                            </div>
                        </>
                    ) : (
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs text-gray-600">
                                    Compare supplier responses, enter quoted unit prices, and award the PO to the best-value supplier.
                                </p>
                                <button
                                    type="button"
                                    onClick={handleRefreshQuotes}
                                    disabled={isRefreshing}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                                >
                                    <RefreshCw size={13} className={isRefreshing ? 'animate-spin' : ''} />
                                    Refresh Replies
                                </button>
                            </div>

                            {quotes.length === 0 ? (
                                <div className="text-center py-10 text-gray-500 text-sm border rounded-xl bg-slate-50">
                                    No RFQs sent yet for this PO. Switch to <strong>Send RFQ to Suppliers</strong> to request quotes.
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {quotes.map(q => {
                                        const isBest = q.id === bestPriceQuoteId;
                                        const lineQuotes: PurchaseOrderRfqLineQuote[] = (q.lineQuotes && q.lineQuotes.length > 0)
                                            ? q.lineQuotes
                                            : poLines.map(li => ({ poLineItemId: li.id, partNumber: li.partNumber, description: li.description, quantity: li.quantity }));
                                        return (
                                            <div
                                                key={q.id}
                                                className={`border rounded-xl p-4 space-y-3 ${
                                                    q.status === 'Awarded'
                                                        ? 'border-emerald-400 bg-emerald-50/40'
                                                        : isBest
                                                            ? 'border-emerald-300 bg-emerald-50/20'
                                                            : 'border-gray-200 bg-white'
                                                }`}
                                            >
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="font-bold text-sm text-gray-900">{q.supplierName}</span>
                                                        <span className="text-xs text-gray-500">{q.supplierEmail}</span>
                                                        {q.status === 'Awarded' ? (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                                                                <CheckCircle2 size={11} /> Awarded
                                                            </span>
                                                        ) : q.status === 'Quoted' ? (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-bold">
                                                                <MessageSquare size={11} /> Quoted
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                                                                <Clock size={11} /> Awaiting Reply
                                                            </span>
                                                        )}
                                                        {isBest && (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-black">
                                                                <Sparkles size={11} /> Best Price
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <div className="text-right">
                                                            <div className="text-[10px] uppercase text-gray-400 font-bold">Total Net</div>
                                                            <input
                                                                type="number"
                                                                step="0.01"
                                                                value={q.totalQuotedNet ?? ''}
                                                                onChange={e => updateQuoteField(q.id, 'totalQuotedNet', e.target.value === '' ? undefined : parseFloat(e.target.value))}
                                                                placeholder="0.00"
                                                                className="w-24 p-1 border rounded text-right font-bold text-sm"
                                                            />
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleAwardQuote(q)}
                                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                                                        >
                                                            <Award size={14} />
                                                            Award &amp; Apply to PO
                                                        </button>
                                                    </div>
                                                </div>

                                                {/* Per-line quoted unit cost */}
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                                    {lineQuotes.map(lq => (
                                                        <div key={lq.poLineItemId} className="flex items-center justify-between gap-2 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200">
                                                            <div className="min-w-0 truncate">
                                                                <span className="font-mono font-bold text-indigo-700 mr-1">{lq.partNumber || '—'}</span>
                                                                <span className="text-gray-700">{lq.description}</span>
                                                                <span className="text-gray-400 ml-1">(x{lq.quantity})</span>
                                                            </div>
                                                            <input
                                                                type="number"
                                                                step="0.01"
                                                                value={lq.quotedUnitPrice ?? ''}
                                                                onChange={e => updateQuoteLinePrice(q.id, lq.poLineItemId, e.target.value)}
                                                                placeholder="Unit £"
                                                                className="w-20 p-1 border rounded text-right bg-white font-semibold shrink-0"
                                                            />
                                                        </div>
                                                    ))}
                                                </div>

                                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                                    <input
                                                        type="text"
                                                        value={q.leadTimeSummary || ''}
                                                        onChange={e => updateQuoteField(q.id, 'leadTimeSummary', e.target.value)}
                                                        placeholder="Lead time / availability notes (e.g. Next day)"
                                                        className="flex-grow p-1.5 border rounded text-xs"
                                                    />
                                                    {q.replyMessage && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setExpandedReplyId(expandedReplyId === q.id ? null : q.id)}
                                                            className="text-xs font-bold text-indigo-600 hover:text-indigo-800"
                                                        >
                                                            {expandedReplyId === q.id ? 'Hide Email Reply' : 'View Email Reply'}
                                                        </button>
                                                    )}
                                                </div>

                                                {q.replyMessage && expandedReplyId === q.id && (
                                                    <pre className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 whitespace-pre-wrap font-sans max-h-40 overflow-y-auto">
                                                        {q.replyMessage}
                                                    </pre>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="p-4 border-t bg-gray-50 flex justify-between items-center shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 text-xs font-bold text-gray-700 bg-white border border-gray-300 hover:bg-gray-100 rounded-lg"
                    >
                        Close
                    </button>
                    {activeTab === 'send' ? (
                        <button
                            type="button"
                            disabled={isSending || selectedSupplierIds.size === 0}
                            onClick={handleSendRfqs}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
                        >
                            {isSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                            {isSending ? 'Sending RFQs...' : `Send RFQ to ${selectedSupplierIds.size} Supplier(s)`}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={handleSaveQuotesOnly}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm"
                        >
                            Save Quote Comparison
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};
