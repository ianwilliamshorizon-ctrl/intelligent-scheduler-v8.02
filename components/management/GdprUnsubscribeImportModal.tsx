import React, { useState, useMemo } from 'react';
import { X, Upload, ShieldOff, CheckCircle2, AlertTriangle, Loader2, FileSpreadsheet } from 'lucide-react';
import { Customer } from '../../types';
import { parseCsv } from '../../utils/csvUtils';
import { db } from '../../core/db';
import { writeBatch, doc } from 'firebase/firestore';
import { toast } from 'react-toastify';
import { useData } from '../../core/state/DataContext';

interface GdprUnsubscribeImportModalProps {
    isOpen: boolean;
    onClose: () => void;
    customers: Customer[];
    onShowStatus?: (text: string, type: 'info' | 'success' | 'error') => void;
}

interface ParsedOptOutRow {
    email: string;
    phone: string;
    status: string;
    reason: string;
    matchedCustomer?: Customer;
    alreadyOptedOut: boolean;
}

const normalizeEmail = (val?: string) => String(val || '').trim().toLowerCase();
const normalizePhoneTail = (val?: string) => {
    const digits = String(val || '').replace(/\D/g, '');
    return digits.length >= 9 ? digits.slice(-10) : '';
};

export const GdprUnsubscribeImportModal: React.FC<GdprUnsubscribeImportModalProps> = ({
    isOpen,
    onClose,
    customers = [],
    onShowStatus,
}) => {
    const { setCustomers } = useData();
    const [rawRows, setRawRows] = useState<Record<string, any>[]>([]);
    const [fileName, setFileName] = useState('');
    const [onlyUnsubscribedStatus, setOnlyUnsubscribedStatus] = useState(false);
    const [optOutServiceRemindersToo, setOptOutServiceRemindersToo] = useState(true);
    const [isImporting, setIsImporting] = useState(false);

    // Index customers by normalized email and phone tail
    const { byEmail, byPhone } = useMemo(() => {
        const eMap = new Map<string, Customer>();
        const pMap = new Map<string, Customer>();
        customers.forEach(c => {
            const em = normalizeEmail(c.email);
            if (em) eMap.set(em, c);
            const mTail = normalizePhoneTail(c.mobile);
            if (mTail) pMap.set(mTail, c);
            const pTail = normalizePhoneTail(c.phone);
            if (pTail && !pMap.has(pTail)) pMap.set(pTail, c);
        });
        return { byEmail: eMap, byPhone: pMap };
    }, [customers]);

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setFileName(file.name);
        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const text = String(ev.target?.result || '');
                const parsed = parseCsv(text);
                setRawRows(parsed || []);
                // Auto-enable status filter if file has mixed subscribed/unsubscribed statuses
                const hasSubscribedRows = (parsed || []).some((r: any) => {
                    const st = String(r['Status'] || r['status'] || r['MEMBER_STATUS'] || '').toLowerCase();
                    return st === 'subscribed';
                });
                setOnlyUnsubscribedStatus(hasSubscribedRows);
            } catch (err: any) {
                toast.error(`Failed to parse CSV: ${err?.message || 'Invalid file'}`);
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    const parsedSummary = useMemo(() => {
        const toUpdate: ParsedOptOutRow[] = [];
        const alreadyOptedOut: ParsedOptOutRow[] = [];
        const unmatched: ParsedOptOutRow[] = [];
        const seenCustomerIds = new Set<string>();

        rawRows.forEach(row => {
            const email = normalizeEmail(
                row['Email Address'] || row['email_address'] || row['Email'] || row['email'] || row['E-mail']
            );
            const phone = String(
                row['Phone Number'] || row['SMS Phone'] || row['Phone'] || row['phone'] || row['Mobile'] || row['mobile'] || ''
            ).trim();
            const status = String(
                row['Status'] || row['status'] || row['MEMBER_STATUS'] || row['OPTIN_STATUS'] || ''
            ).trim();
            const reason = String(
                row['UNSUB_CAMPAIGN_TITLE'] || row['REASON'] || row['Unsubscribe Reason'] || 'Mailchimp / CSV Opt-Out'
            ).trim();

            if (onlyUnsubscribedStatus) {
                const stLow = status.toLowerCase();
                const isUnsub =
                    stLow.includes('unsub') ||
                    stLow.includes('clean') ||
                    stLow.includes('opt-out') ||
                    stLow.includes('optout') ||
                    Boolean(row['UNSUB_TIME']);
                if (!isUnsub) return;
            }

            if (!email && !phone) return;

            const cust = (email && byEmail.get(email)) || (phone && byPhone.get(normalizePhoneTail(phone))) || undefined;
            if (!cust) {
                unmatched.push({ email, phone, status, reason, alreadyOptedOut: false });
                return;
            }
            if (seenCustomerIds.has(cust.id)) return;
            seenCustomerIds.add(cust.id);

            const isAlreadyOptedOut =
                Boolean(cust.declinedCommunication) &&
                cust.marketingConsent === false &&
                (!optOutServiceRemindersToo || cust.serviceReminderConsent === false);

            const item: ParsedOptOutRow = {
                email,
                phone,
                status,
                reason,
                matchedCustomer: cust,
                alreadyOptedOut: isAlreadyOptedOut,
            };

            if (isAlreadyOptedOut) alreadyOptedOut.push(item);
            else toUpdate.push(item);
        });

        return { toUpdate, alreadyOptedOut, unmatched };
    }, [rawRows, onlyUnsubscribedStatus, optOutServiceRemindersToo, byEmail, byPhone]);

    const handleApplyOptOut = async () => {
        const targets = parsedSummary.toUpdate;
        if (targets.length === 0) return;

        setIsImporting(true);
        const nowDate = new Date().toISOString().slice(0, 10);
        const updatedMap = new Map<string, Partial<Customer>>();

        try {
            const ids = targets.map(t => t.matchedCustomer!.id);
            for (let i = 0; i < ids.length; i += 400) {
                const chunk = ids.slice(i, i + 400);
                const batch = writeBatch(db);
                chunk.forEach(id => {
                    const cust = targets.find(t => t.matchedCustomer?.id === id)!.matchedCustomer!;
                    const patch: Partial<Customer> = {
                        marketingConsent: false,
                        declinedCommunication: true,
                        communicationPreference: 'None',
                        autoSendReminders: false,
                        ...(optOutServiceRemindersToo ? { serviceReminderConsent: false } : {}),
                        notes: `${cust.notes ? `${cust.notes}\n` : ''}[GDPR Opt-Out ${nowDate}] Updated via ${fileName || 'CSV import'}.`,
                    };
                    updatedMap.set(id, patch);
                    batch.update(doc(db, 'brooks_customers', id), patch);
                });
                await batch.commit();
            }

            setCustomers(prev =>
                prev.map(c => (updatedMap.has(c.id) ? { ...c, ...updatedMap.get(c.id)! } : c))
            );

            const msg = `Updated GDPR opt-out status for ${targets.length} customer${targets.length === 1 ? '' : 's'}.`;
            toast.success(msg);
            onShowStatus?.(msg, 'success');
            onClose();
        } catch (err: any) {
            console.error('GDPR import failed:', err);
            toast.error(`Failed to update GDPR status: ${err?.message || 'Unknown error'}`);
        } finally {
            setIsImporting(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-gray-900/75 backdrop-blur-xs z-[70] flex justify-center items-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-gray-200">
                <div className="bg-gradient-to-r from-slate-800 via-indigo-900 to-slate-900 p-5 text-white flex justify-between items-center shrink-0">
                    <div>
                        <h2 className="text-xl font-bold flex items-center gap-2">
                            <ShieldOff size={22} className="text-rose-300" />
                            Mailchimp / GDPR Unsubscribe Import
                        </h2>
                        <p className="text-indigo-200 text-xs mt-1">
                            Upload a Mailchimp unsubscribed/cleaned CSV export to update customer GDPR &amp; communication opt-out status.
                        </p>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-white/20 rounded-full text-white cursor-pointer">
                        <X size={20} />
                    </button>
                </div>

                <div className="p-6 space-y-4 overflow-y-auto flex-1">
                    {/* Upload Box */}
                    <label className="flex flex-col items-center justify-center border-2 border-dashed border-indigo-200 hover:border-indigo-400 rounded-xl p-6 bg-indigo-50/40 cursor-pointer transition">
                        <Upload size={28} className="text-indigo-600 mb-2" />
                        <span className="text-sm font-bold text-gray-800">
                            {fileName ? `Loaded: ${fileName} (${rawRows.length} rows)` : 'Click to upload Mailchimp / Unsubscribe CSV'}
                        </span>
                        <span className="text-xs text-gray-500 mt-1">
                            Supports standard Mailchimp columns (Email Address, Phone Number, Status, UNSUB_TIME)
                        </span>
                        <input type="file" accept=".csv" className="hidden" onChange={handleFileUpload} />
                    </label>

                    {/* Options */}
                    <div className="flex flex-wrap items-center gap-6 bg-gray-50 p-3.5 rounded-xl border border-gray-200 text-xs">
                        <label className="inline-flex items-center gap-2 font-semibold text-gray-700 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={onlyUnsubscribedStatus}
                                onChange={e => setOnlyUnsubscribedStatus(e.target.checked)}
                                className="rounded border-gray-300 text-indigo-600"
                            />
                            Only process rows marked Unsubscribed / Cleaned (for full audience exports)
                        </label>
                        <label className="inline-flex items-center gap-2 font-semibold text-gray-700 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={optOutServiceRemindersToo}
                                onChange={e => setOptOutServiceRemindersToo(e.target.checked)}
                                className="rounded border-gray-300 text-indigo-600"
                            />
                            Also opt out of Service/MOT Reminders
                        </label>
                    </div>

                    {/* Preview Summary */}
                    {rawRows.length > 0 && (
                        <>
                            <div className="grid grid-cols-3 gap-3">
                                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                                    <div className="text-[11px] font-bold text-rose-800 uppercase">To Opt-Out</div>
                                    <div className="text-2xl font-extrabold text-rose-900 mt-0.5">{parsedSummary.toUpdate.length}</div>
                                    <div className="text-[11px] text-rose-700">Matched active customers</div>
                                </div>
                                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                                    <div className="text-[11px] font-bold text-emerald-800 uppercase">Already Opted-Out</div>
                                    <div className="text-2xl font-extrabold text-emerald-900 mt-0.5">{parsedSummary.alreadyOptedOut.length}</div>
                                    <div className="text-[11px] text-emerald-700">No change needed</div>
                                </div>
                                <div className="bg-gray-100 border border-gray-200 rounded-xl p-3">
                                    <div className="text-[11px] font-bold text-gray-600 uppercase">Not Found</div>
                                    <div className="text-2xl font-extrabold text-gray-800 mt-0.5">{parsedSummary.unmatched.length}</div>
                                    <div className="text-[11px] text-gray-500">No matching customer record</div>
                                </div>
                            </div>

                            {parsedSummary.toUpdate.length > 0 ? (
                                <div className="border border-gray-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                                    <table className="min-w-full text-xs">
                                        <thead className="bg-gray-50 sticky top-0 border-b text-[10px] font-bold uppercase text-gray-600">
                                            <tr>
                                                <th className="p-2.5 text-left">Customer</th>
                                                <th className="p-2.5 text-left">Matched Email / Phone</th>
                                                <th className="p-2.5 text-left">CSV Status</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {parsedSummary.toUpdate.slice(0, 200).map((row, idx) => (
                                                <tr key={row.matchedCustomer?.id || idx} className="hover:bg-rose-50/40">
                                                    <td className="p-2.5 font-bold text-gray-900">
                                                        {row.matchedCustomer?.forename} {row.matchedCustomer?.surname}
                                                        <span className="ml-1.5 font-mono text-[10px] text-gray-400">
                                                            {row.matchedCustomer?.id}
                                                        </span>
                                                    </td>
                                                    <td className="p-2.5 text-gray-600">
                                                        {row.email || row.phone}
                                                    </td>
                                                    <td className="p-2.5">
                                                        <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px]">
                                                            {row.status || 'Unsubscribed'}
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <div className="p-6 text-center text-xs text-gray-500 bg-gray-50 rounded-xl border border-gray-200 flex items-center justify-center gap-2">
                                    <CheckCircle2 size={16} className="text-emerald-600" />
                                    No active customers require GDPR opt-out updates from this file.
                                </div>
                            )}
                        </>
                    )}
                </div>

                <div className="p-4 border-t bg-gray-50 flex justify-end gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 text-xs font-bold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 cursor-pointer"
                    >
                        Close
                    </button>
                    <button
                        type="button"
                        disabled={parsedSummary.toUpdate.length === 0 || isImporting}
                        onClick={handleApplyOptOut}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-40 rounded-lg shadow-sm cursor-pointer"
                    >
                        {isImporting ? <Loader2 size={14} className="animate-spin" /> : <ShieldOff size={14} />}
                        Apply GDPR Opt-Out ({parsedSummary.toUpdate.length})
                    </button>
                </div>
            </div>
        </div>
    );
};

export default GdprUnsubscribeImportModal;
