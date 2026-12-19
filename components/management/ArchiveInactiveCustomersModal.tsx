import React, { useState, useMemo } from 'react';
import {
    X,
    Archive,
    ArchiveRestore,
    Search,
    CheckCircle2,
    AlertTriangle,
    Calendar,
    FileText,
    Car,
    Briefcase,
    Loader2,
    ShieldCheck,
    Users,
    Eye,
} from 'lucide-react';
import { Customer, Invoice, Job, Estimate, Vehicle } from '../../types';
import { db } from '../../core/db';
import { writeBatch, doc } from 'firebase/firestore';
import { toast } from 'react-toastify';
import { useData } from '../../core/state/DataContext';

interface ArchiveInactiveCustomersModalProps {
    isOpen: boolean;
    onClose: () => void;
    customers: Customer[];
    invoices?: Invoice[];
    jobs?: Job[];
    estimates?: Estimate[];
    vehicles?: Vehicle[];
    onViewCustomer?: (customerId: string) => void;
}

interface CustomerActivitySummary {
    customer: Customer;
    lastInvoiceDate: string | null;
    invoiceCount: number;
    hasUnpaidInvoice: boolean;
    lastJobOrEstimateDate: string | null;
    vehicleCount: number;
    isInvoicedWithinWindow: boolean;
    hasRecentActivityWithinWindow: boolean;
}

const normalizeDateStr = (raw?: string | null): string | null => {
    if (!raw) return null;
    const trimmed = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    return null;
};

const getCutoffDateStr = (years: number): string => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - years);
    return d.toISOString().slice(0, 10);
};

export const ArchiveInactiveCustomersModal: React.FC<ArchiveInactiveCustomersModalProps> = ({
    isOpen,
    onClose,
    customers = [],
    invoices = [],
    jobs = [],
    estimates = [],
    vehicles = [],
    onViewCustomer,
}) => {
    const { setCustomers } = useData();
    const [yearsWindow, setYearsWindow] = useState<number>(3);
    const [activeTab, setActiveTab] = useState<'candidates' | 'active' | 'archived'>('candidates');
    const [protectRecentJobs, setProtectRecentJobs] = useState(true);
    const [protectUnpaidInvoices, setProtectUnpaidInvoices] = useState(true);
    const [onlyNeverInvoiced, setOnlyNeverInvoiced] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [isExecuting, setIsExecuting] = useState(false);

    const cutoffDate = useMemo(() => getCutoffDateStr(yearsWindow), [yearsWindow]);

    // Index invoices, jobs, estimates, vehicles per customer once
    const activitySummaries = useMemo<CustomerActivitySummary[]>(() => {
        const invByCustomer = new Map<string, { lastDate: string | null; count: number; hasUnpaid: boolean }>();
        (invoices || []).forEach(inv => {
            if (!inv.customerId || inv.status === 'Archived') return;
            const d = normalizeDateStr(inv.issueDate);
            const cur = invByCustomer.get(inv.customerId) || { lastDate: null, count: 0, hasUnpaid: false };
            cur.count += 1;
            if (d && (!cur.lastDate || d > cur.lastDate)) cur.lastDate = d;
            if (inv.status !== 'Paid') cur.hasUnpaid = true;
            invByCustomer.set(inv.customerId, cur);
        });

        const jobEstLastDate = new Map<string, string>();
        (jobs || []).forEach(job => {
            if (!job.customerId || job.status === 'Archived' || job.status === 'Cancelled') return;
            const d = normalizeDateStr(job.createdAt || job.segments?.[0]?.date);
            if (d) {
                const prev = jobEstLastDate.get(job.customerId);
                if (!prev || d > prev) jobEstLastDate.set(job.customerId, d);
            }
        });
        (estimates || []).forEach(est => {
            if (!est.customerId || est.status === 'Archived') return;
            const d = normalizeDateStr(est.issueDate);
            if (d) {
                const prev = jobEstLastDate.get(est.customerId);
                if (!prev || d > prev) jobEstLastDate.set(est.customerId, d);
            }
        });

        const vehCountByCustomer = new Map<string, number>();
        (vehicles || []).forEach(v => {
            if (!v.customerId) return;
            vehCountByCustomer.set(v.customerId, (vehCountByCustomer.get(v.customerId) || 0) + 1);
        });

        return customers.map(customer => {
            const inv = invByCustomer.get(customer.id);
            const lastInvoiceDate = inv?.lastDate || null;
            const lastJobOrEstimateDate = jobEstLastDate.get(customer.id) || null;
            const isInvoicedWithinWindow = Boolean(lastInvoiceDate && lastInvoiceDate >= cutoffDate);
            const hasRecentJobOrEst = Boolean(lastJobOrEstimateDate && lastJobOrEstimateDate >= cutoffDate);

            return {
                customer,
                lastInvoiceDate,
                invoiceCount: inv?.count || 0,
                hasUnpaidInvoice: inv?.hasUnpaid || false,
                lastJobOrEstimateDate,
                vehicleCount: vehCountByCustomer.get(customer.id) || 0,
                isInvoicedWithinWindow,
                hasRecentActivityWithinWindow: isInvoicedWithinWindow || hasRecentJobOrEst,
            };
        });
    }, [customers, invoices, jobs, estimates, vehicles, cutoffDate]);

    const { activeList, candidateList, archivedList } = useMemo(() => {
        const active: CustomerActivitySummary[] = [];
        const candidates: CustomerActivitySummary[] = [];
        const archived: CustomerActivitySummary[] = [];

        activitySummaries.forEach(item => {
            if (item.customer.isArchived) {
                archived.push(item);
                return;
            }
            if (item.isInvoicedWithinWindow) {
                active.push(item);
                return;
            }
            if (protectUnpaidInvoices && item.hasUnpaidInvoice) {
                active.push(item);
                return;
            }
            if (protectRecentJobs && item.hasRecentActivityWithinWindow) {
                active.push(item);
                return;
            }
            candidates.push(item);
        });

        // Sort candidates: oldest/never-invoiced first
        candidates.sort((a, b) => (a.lastInvoiceDate || '').localeCompare(b.lastInvoiceDate || ''));
        active.sort((a, b) => (b.lastInvoiceDate || '').localeCompare(a.lastInvoiceDate || ''));
        archived.sort((a, b) => (b.customer.archivedAt || '').localeCompare(a.customer.archivedAt || ''));

        return { activeList: active, candidateList: candidates, archivedList: archived };
    }, [activitySummaries, protectRecentJobs, protectUnpaidInvoices]);

    const displayedRows = useMemo(() => {
        const base =
            activeTab === 'candidates'
                ? candidateList
                : activeTab === 'active'
                    ? activeList
                    : archivedList;

        const q = searchQuery.trim().toLowerCase();
        return base.filter(item => {
            if (activeTab === 'candidates' && onlyNeverInvoiced && item.invoiceCount > 0) {
                return false;
            }
            if (!q) return true;
            const c = item.customer;
            return (
                c.id.toLowerCase().includes(q) ||
                `${c.forename || ''} ${c.surname || ''}`.toLowerCase().includes(q) ||
                (c.companyName || '').toLowerCase().includes(q) ||
                (c.email || '').toLowerCase().includes(q) ||
                (c.mobile || '').includes(q) ||
                (c.phone || '').includes(q) ||
                (c.postcode || '').toLowerCase().includes(q)
            );
        });
    }, [activeTab, candidateList, activeList, archivedList, searchQuery, onlyNeverInvoiced]);

    const invoicedInWindowCount = useMemo(
        () => activitySummaries.filter(s => !s.customer.isArchived && s.isInvoicedWithinWindow).length,
        [activitySummaries]
    );

    const toggleSelect = (id: string) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const selectAllVisible = () => {
        setSelectedIds(new Set(displayedRows.map(r => r.customer.id)));
    };

    const clearSelection = () => setSelectedIds(new Set());

    const handleBatchArchiveToggle = async (archive: boolean) => {
        const idsToUpdate = Array.from(selectedIds);
        if (idsToUpdate.length === 0) return;

        setIsExecuting(true);
        const now = new Date().toISOString();
        const reason = archive ? `Not invoiced in last ${yearsWindow} year(s) (cutoff ${cutoffDate})` : undefined;
        const idSet = new Set(idsToUpdate);

        try {
            // Firestore batches allow max 500 operations per commit; chunk at 400
            for (let i = 0; i < idsToUpdate.length; i += 400) {
                const chunk = idsToUpdate.slice(i, i + 400);
                const batch = writeBatch(db);
                chunk.forEach(id => {
                    const ref = doc(db, 'brooks_customers', id);
                    batch.update(
                        ref,
                        archive
                            ? { isArchived: true, archivedAt: now, archivedReason: reason }
                            : { isArchived: false, archivedAt: null, archivedReason: null }
                    );
                });
                await batch.commit();
            }

            setCustomers(prev =>
                prev.map(c =>
                    idSet.has(c.id)
                        ? {
                              ...c,
                              isArchived: archive,
                              archivedAt: archive ? now : undefined,
                              archivedReason: archive ? reason : undefined,
                          }
                        : c
                )
            );

            toast.success(
                archive
                    ? `Archived ${idsToUpdate.length} inactive customer${idsToUpdate.length === 1 ? '' : 's'}.`
                    : `Restored ${idsToUpdate.length} customer${idsToUpdate.length === 1 ? '' : 's'} to active.`
            );
            setSelectedIds(new Set());
        } catch (err: any) {
            console.error('Customer archive batch update failed:', err);
            toast.error(`Failed to update customers: ${err?.message || 'Unknown error'}`);
        } finally {
            setIsExecuting(false);
        }
    };

    if (!isOpen) return null;

    const activePct = customers.length > 0 ? Math.round((invoicedInWindowCount / customers.length) * 100) : 0;

    return (
        <div className="fixed inset-0 bg-gray-900/75 backdrop-blur-xs z-[70] flex justify-center items-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden border border-gray-200">
                {/* Header */}
                <div className="bg-gradient-to-r from-slate-800 via-indigo-900 to-slate-900 p-5 text-white flex justify-between items-center shrink-0">
                    <div>
                        <h2 className="text-xl font-bold flex items-center gap-2">
                            <Archive size={22} className="text-amber-300" />
                            Customer Activity Audit &amp; Archive Tool
                        </h2>
                        <p className="text-indigo-200 text-xs mt-1">
                            Review which customers have been invoiced within your chosen lookback window before archiving inactive records.
                        </p>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-white/20 rounded-full transition-colors text-white cursor-pointer">
                        <X size={22} />
                    </button>
                </div>

                {/* KPI Summary Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 px-6 py-4 bg-slate-50 border-b border-gray-200 shrink-0">
                    <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-xs">
                        <div className="text-[11px] font-bold text-gray-500 uppercase flex items-center gap-1.5">
                            <Users size={13} className="text-indigo-600" /> Total Customers
                        </div>
                        <div className="text-2xl font-extrabold text-gray-900 mt-1">{customers.length.toLocaleString()}</div>
                        <div className="text-[11px] text-gray-500 mt-0.5">All customer profiles</div>
                    </div>

                    <div className="bg-emerald-50/70 p-3.5 rounded-xl border border-emerald-200 shadow-xs">
                        <div className="text-[11px] font-bold text-emerald-800 uppercase flex items-center gap-1.5">
                            <CheckCircle2 size={13} className="text-emerald-600" /> Invoiced Last {yearsWindow}Y
                        </div>
                        <div className="text-2xl font-extrabold text-emerald-900 mt-1">
                            {invoicedInWindowCount.toLocaleString()}
                            <span className="text-xs font-bold text-emerald-700 ml-1.5">({activePct}%)</span>
                        </div>
                        <div className="text-[11px] text-emerald-700 mt-0.5">Since {cutoffDate}</div>
                    </div>

                    <div className="bg-amber-50/70 p-3.5 rounded-xl border border-amber-200 shadow-xs">
                        <div className="text-[11px] font-bold text-amber-900 uppercase flex items-center gap-1.5">
                            <AlertTriangle size={13} className="text-amber-600" /> Archive Candidates
                        </div>
                        <div className="text-2xl font-extrabold text-amber-900 mt-1">{candidateList.length.toLocaleString()}</div>
                        <div className="text-[11px] text-amber-800 mt-0.5">Not invoiced in {yearsWindow}Y</div>
                    </div>

                    <div className="bg-gray-100 p-3.5 rounded-xl border border-gray-300 shadow-xs">
                        <div className="text-[11px] font-bold text-gray-600 uppercase flex items-center gap-1.5">
                            <Archive size={13} className="text-gray-500" /> Already Archived
                        </div>
                        <div className="text-2xl font-extrabold text-gray-800 mt-1">{archivedList.length.toLocaleString()}</div>
                        <div className="text-[11px] text-gray-500 mt-0.5">Hidden from active view</div>
                    </div>
                </div>

                {/* Controls & Lookback Toolbar */}
                <div className="px-6 py-3 bg-white border-b border-gray-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-gray-700 uppercase tracking-wide flex items-center gap-1">
                            <Calendar size={13} className="text-indigo-600" /> Invoiced Within:
                        </span>
                        {[1, 2, 3, 5].map(yr => (
                            <button
                                key={yr}
                                type="button"
                                onClick={() => {
                                    setYearsWindow(yr);
                                    setSelectedIds(new Set());
                                }}
                                className={`px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                                    yearsWindow === yr
                                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                        : 'bg-white text-gray-700 border-gray-300 hover:bg-indigo-50'
                                }`}
                            >
                                {yr} Year{yr > 1 ? 's' : ''}
                            </button>
                        ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                        <label className="inline-flex items-center gap-1.5 font-medium text-gray-700 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={protectRecentJobs}
                                onChange={e => {
                                    setProtectRecentJobs(e.target.checked);
                                    setSelectedIds(new Set());
                                }}
                                className="rounded border-gray-300 text-indigo-600"
                            />
                            <ShieldCheck size={14} className="text-emerald-600" />
                            Keep recent Jobs/Estimates
                        </label>
                        <label className="inline-flex items-center gap-1.5 font-medium text-gray-700 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={protectUnpaidInvoices}
                                onChange={e => {
                                    setProtectUnpaidInvoices(e.target.checked);
                                    setSelectedIds(new Set());
                                }}
                                className="rounded border-gray-300 text-indigo-600"
                            />
                            Keep unpaid invoices
                        </label>
                        {activeTab === 'candidates' && (
                            <label className="inline-flex items-center gap-1.5 font-medium text-gray-700 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={onlyNeverInvoiced}
                                    onChange={e => setOnlyNeverInvoiced(e.target.checked)}
                                    className="rounded border-gray-300 text-indigo-600"
                                />
                                Never invoiced only
                            </label>
                        )}
                    </div>
                </div>

                {/* Tabs + Search + Bulk Actions */}
                <div className="px-6 py-2.5 bg-gray-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-gray-200">
                        <button
                            type="button"
                            onClick={() => {
                                setActiveTab('candidates');
                                setSelectedIds(new Set());
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                                activeTab === 'candidates' ? 'bg-amber-600 text-white' : 'text-gray-600 hover:bg-gray-100'
                            }`}
                        >
                            Archive Candidates ({candidateList.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setActiveTab('active');
                                setSelectedIds(new Set());
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                                activeTab === 'active' ? 'bg-emerald-600 text-white' : 'text-gray-600 hover:bg-gray-100'
                            }`}
                        >
                            Active / Protected ({activeList.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setActiveTab('archived');
                                setSelectedIds(new Set());
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                                activeTab === 'archived' ? 'bg-slate-700 text-white' : 'text-gray-600 hover:bg-gray-100'
                            }`}
                        >
                            Archived ({archivedList.length})
                        </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
                        <div className="relative min-w-[220px] max-w-xs flex-1">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder="Filter name, company, email, postcode..."
                                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg"
                            />
                        </div>

                        {activeTab !== 'active' && (
                            <>
                                <button
                                    type="button"
                                    onClick={selectedIds.size === displayedRows.length && displayedRows.length > 0 ? clearSelection : selectAllVisible}
                                    className="px-3 py-1.5 text-xs font-bold bg-white border border-gray-300 rounded-lg hover:bg-gray-100 text-gray-700 cursor-pointer"
                                >
                                    {selectedIds.size === displayedRows.length && displayedRows.length > 0
                                        ? 'Deselect All'
                                        : `Select All (${displayedRows.length})`}
                                </button>

                                {activeTab === 'candidates' ? (
                                    <button
                                        type="button"
                                        disabled={selectedIds.size === 0 || isExecuting}
                                        onClick={() => handleBatchArchiveToggle(true)}
                                        className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white text-xs font-bold rounded-lg shadow-xs cursor-pointer"
                                    >
                                        {isExecuting ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
                                        Archive Selected ({selectedIds.size})
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        disabled={selectedIds.size === 0 || isExecuting}
                                        onClick={() => handleBatchArchiveToggle(false)}
                                        className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold rounded-lg shadow-xs cursor-pointer"
                                    >
                                        {isExecuting ? <Loader2 size={14} className="animate-spin" /> : <ArchiveRestore size={14} />}
                                        Restore Selected ({selectedIds.size})
                                    </button>
                                )}
                            </>
                        )}
                    </div>
                </div>

                {/* Table */}
                <div className="flex-1 overflow-y-auto bg-white">
                    {displayedRows.length === 0 ? (
                        <div className="p-12 text-center text-gray-400 text-sm">
                            No customers match the current filter.
                        </div>
                    ) : (
                        <table className="min-w-full text-xs">
                            <thead className="bg-gray-50 sticky top-0 border-b border-gray-200 text-gray-600 uppercase text-[10px] font-bold">
                                <tr>
                                    {activeTab !== 'active' && <th className="p-3 w-10 text-center">Sel</th>}
                                    <th className="p-3 text-left">Customer</th>
                                    <th className="p-3 text-left">Contact</th>
                                    <th className="p-3 text-left">Last Invoice</th>
                                    <th className="p-3 text-center">Invoices</th>
                                    <th className="p-3 text-left">Last Job / Est</th>
                                    <th className="p-3 text-center">Vehicles</th>
                                    <th className="p-3 text-right">Inspect</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {displayedRows.slice(0, 500).map(row => {
                                    const c = row.customer;
                                    const checked = selectedIds.has(c.id);
                                    return (
                                        <tr key={c.id} className={`hover:bg-indigo-50/40 ${checked ? 'bg-amber-50/40' : ''}`}>
                                            {activeTab !== 'active' && (
                                                <td className="p-3 text-center">
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={() => toggleSelect(c.id)}
                                                        className="h-4 w-4 rounded border-gray-300 text-indigo-600 cursor-pointer"
                                                    />
                                                </td>
                                            )}
                                            <td className="p-3">
                                                <div className="font-bold text-gray-900">
                                                    {c.forename} {c.surname}
                                                </div>
                                                {c.companyName && <div className="text-[11px] text-indigo-700 font-medium">{c.companyName}</div>}
                                                <div className="text-[10px] font-mono text-gray-400">{c.id}</div>
                                            </td>
                                            <td className="p-3 text-gray-600">
                                                <div>{c.mobile || c.phone || '—'}</div>
                                                <div className="text-[11px] text-gray-400 truncate max-w-[190px]">{c.email || '—'}</div>
                                            </td>
                                            <td className="p-3">
                                                {row.lastInvoiceDate ? (
                                                    <span className={`font-semibold ${row.isInvoicedWithinWindow ? 'text-emerald-700' : 'text-gray-700'}`}>
                                                        {row.lastInvoiceDate}
                                                    </span>
                                                ) : (
                                                    <span className="text-gray-400 italic">Never invoiced</span>
                                                )}
                                                {row.hasUnpaidInvoice && (
                                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                                                        Unpaid
                                                    </span>
                                                )}
                                            </td>
                                            <td className="p-3 text-center font-semibold text-gray-700">
                                                <span className="inline-flex items-center gap-1">
                                                    <FileText size={11} className="text-gray-400" />
                                                    {row.invoiceCount}
                                                </span>
                                            </td>
                                            <td className="p-3 text-gray-600">
                                                {row.lastJobOrEstimateDate ? (
                                                    <span className="inline-flex items-center gap-1">
                                                        <Briefcase size={11} className="text-gray-400" />
                                                        {row.lastJobOrEstimateDate}
                                                    </span>
                                                ) : (
                                                    <span className="text-gray-400">—</span>
                                                )}
                                            </td>
                                            <td className="p-3 text-center text-gray-700 font-semibold">
                                                <span className="inline-flex items-center gap-1">
                                                    <Car size={11} className="text-gray-400" />
                                                    {row.vehicleCount}
                                                </span>
                                            </td>
                                            <td className="p-3 text-right">
                                                {onViewCustomer && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onViewCustomer(c.id)}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-md font-bold cursor-pointer"
                                                    >
                                                        <Eye size={12} /> View
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                    {displayedRows.length > 500 && (
                        <div className="p-3 text-center text-xs text-gray-500 bg-gray-50 border-t">
                            Showing first 500 of {displayedRows.length} rows (use search to narrow, or Select All to batch-archive all {displayedRows.length}).
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default ArchiveInactiveCustomersModal;
