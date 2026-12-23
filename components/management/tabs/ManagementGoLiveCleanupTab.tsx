import React, { useState, useMemo } from 'react';
import {
    Sparkles,
    Archive,
    Trash2,
    AlertTriangle,
    ShieldCheck,
    Database,
    CheckCircle2,
    Loader2,
    Calendar,
} from 'lucide-react';
import { useData } from '../../../core/state/DataContext';
import { db } from '../../../core/db';
import { writeBatch, doc } from 'firebase/firestore';
import { toast } from 'react-toastify';

interface ManagementGoLiveCleanupTabProps {
    onShowStatus: (text: string, type: 'info' | 'success' | 'error') => void;
    onManualBackup?: () => void;
    onCloudSnapshot?: () => Promise<boolean>;
}

type CleanupKey =
    | 'jobs'
    | 'estimates'
    | 'invoices'
    | 'purchaseOrders'
    | 'purchases'
    | 'inquiries'
    | 'rentalBookings'
    | 'storageBookings'
    | 'absenceRequests'
    | 'reminders'
    | 'auditLog';

interface CleanupTarget {
    key: CleanupKey;
    collectionName: string;
    label: string;
    description: string;
    supportsArchive: boolean;
    archivePatch?: Record<string, any>;
    items: any[];
    setter: React.Dispatch<React.SetStateAction<any[]>>;
    getDate: (item: any) => string | null;
    isAlreadyArchived?: (item: any) => boolean;
}

const normalizeDate = (raw?: any): string | null => {
    if (!raw) return null;
    if (typeof raw?.toDate === 'function') {
        return raw.toDate().toISOString().slice(0, 10);
    }
    const s = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    return null;
};

export const ManagementGoLiveCleanupTab: React.FC<ManagementGoLiveCleanupTabProps> = ({
    onShowStatus,
    onManualBackup,
    onCloudSnapshot,
}) => {
    const data = useData();
    const [mode, setMode] = useState<'archive' | 'delete'>('archive');
    const [useCutoffDate, setUseCutoffDate] = useState(false);
    const [cutoffDate, setCutoffDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [selectedKeys, setSelectedKeys] = useState<Set<CleanupKey>>(
        () => new Set(['jobs', 'estimates', 'invoices', 'purchaseOrders', 'inquiries'])
    );
    const [confirmText, setConfirmText] = useState('');
    const [isRunning, setIsRunning] = useState(false);
    const [isBackingUp, setIsBackingUp] = useState(false);
    const [lastReport, setLastReport] = useState<string | null>(null);

    const targets: CleanupTarget[] = useMemo(
        () => [
            {
                key: 'jobs',
                collectionName: 'brooks_jobs',
                label: 'Jobs / Work Orders',
                description: 'Workshop jobs, segments, and vehicle workflow cards',
                supportsArchive: true,
                archivePatch: { status: 'Archived' },
                items: data.jobs || [],
                setter: data.setJobs,
                getDate: (j) => normalizeDate(j.createdAt || j.segments?.[0]?.date),
                isAlreadyArchived: (j) => j.status === 'Archived',
            },
            {
                key: 'estimates',
                collectionName: 'brooks_estimates',
                label: 'Estimates & Quotes',
                description: 'Customer estimates and supplementary quotes',
                supportsArchive: true,
                archivePatch: { status: 'Closed' },
                items: data.estimates || [],
                setter: data.setEstimates,
                getDate: (e) => normalizeDate(e.issueDate),
                isAlreadyArchived: (e) => e.status === 'Closed',
            },
            {
                key: 'invoices',
                collectionName: 'brooks_invoices',
                label: 'Invoices',
                description: 'Workshop & sales invoices',
                supportsArchive: true,
                archivePatch: { status: 'Archived' },
                items: data.invoices || [],
                setter: data.setInvoices,
                getDate: (i) => normalizeDate(i.issueDate),
                isAlreadyArchived: (i) => i.status === 'Archived',
            },
            {
                key: 'purchaseOrders',
                collectionName: 'brooks_purchaseOrders',
                label: 'Purchase Orders',
                description: 'Supplier POs and credit requests',
                supportsArchive: true,
                archivePatch: { status: 'Cancelled' },
                items: data.purchaseOrders || [],
                setter: data.setPurchaseOrders,
                getDate: (p) => normalizeDate(p.orderDate),
                isAlreadyArchived: (p) => p.status === 'Cancelled',
            },
            {
                key: 'inquiries',
                collectionName: 'brooks_inquiries',
                label: 'Enquiries',
                description: 'Customer enquiries & inbox items',
                supportsArchive: true,
                archivePatch: { status: 'Archived' },
                items: data.inquiries || [],
                setter: data.setInquiries,
                getDate: (q) => normalizeDate(q.createdAt),
                isAlreadyArchived: (q) => q.status === 'Archived',
            },
            {
                key: 'purchases',
                collectionName: 'brooks_purchases',
                label: 'Direct Purchases',
                description: 'Standalone purchase entries (delete only)',
                supportsArchive: false,
                items: data.purchases || [],
                setter: data.setPurchases,
                getDate: (p) => normalizeDate(p.purchaseDate),
            },
            {
                key: 'rentalBookings',
                collectionName: 'brooks_rentalBookings',
                label: 'Rental Bookings',
                description: 'Courtesy/rental vehicle bookings',
                supportsArchive: true,
                archivePatch: { status: 'Cancelled' },
                items: data.rentalBookings || [],
                setter: data.setRentalBookings,
                getDate: (r) => normalizeDate(r.startDate),
                isAlreadyArchived: (r) => r.status === 'Cancelled',
            },
            {
                key: 'storageBookings',
                collectionName: 'brooks_storageBookings',
                label: 'Storage Bookings',
                description: 'Vehicle storage records',
                supportsArchive: true,
                archivePatch: { status: 'Archived' },
                items: data.storageBookings || [],
                setter: data.setStorageBookings,
                getDate: (s) => normalizeDate(s.startDate),
                isAlreadyArchived: (s) => s.status === 'Archived',
            },
            {
                key: 'absenceRequests',
                collectionName: 'brooks_absenceRequests',
                label: 'Absence Requests',
                description: 'Staff holiday/absence test entries (delete only)',
                supportsArchive: false,
                items: data.absenceRequests || [],
                setter: data.setAbsenceRequests,
                getDate: (a) => normalizeDate(a.startDate),
            },
            {
                key: 'reminders',
                collectionName: 'brooks_reminders',
                label: 'Reminders',
                description: 'MOT & service reminder test logs (delete only)',
                supportsArchive: false,
                items: data.reminders || [],
                setter: data.setReminders,
                getDate: (r) => normalizeDate(r.dueDate || r.createdAt),
            },
            {
                key: 'auditLog',
                collectionName: 'brooks_auditLog',
                label: 'Audit Log',
                description: 'Testing activity history (delete only)',
                supportsArchive: false,
                items: data.auditLog || [],
                setter: data.setAuditLog,
                getDate: (a) => normalizeDate(a.timestamp),
            },
        ],
        [data]
    );

    const getMatchingItems = (target: CleanupTarget) => {
        return target.items.filter(item => {
            if (mode === 'archive') {
                if (!target.supportsArchive) return false;
                if (target.isAlreadyArchived?.(item)) return false;
            }
            if (useCutoffDate && cutoffDate) {
                const d = target.getDate(item);
                if (d && d > cutoffDate) return false;
            }
            return true;
        });
    };

    const totalAffected = useMemo(() => {
        return targets
            .filter(t => selectedKeys.has(t.key))
            .reduce((sum, t) => sum + getMatchingItems(t).length, 0);
    }, [targets, selectedKeys, mode, useCutoffDate, cutoffDate]);

    const toggleKey = (key: CleanupKey) => {
        setSelectedKeys(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    };

    const handleSnapshot = async () => {
        setIsBackingUp(true);
        try {
            if (onManualBackup) onManualBackup();
            if (onCloudSnapshot) {
                const ok = await onCloudSnapshot();
                if (ok) toast.success('Safety backup & cloud snapshot created.');
            } else {
                toast.success('Local backup download triggered.');
            }
        } finally {
            setIsBackingUp(false);
        }
    };

    const handleExecute = async () => {
        if (confirmText.trim().toUpperCase() !== 'CLEANUP' || totalAffected === 0) return;
        setIsRunning(true);
        setLastReport(null);

        const summaryParts: string[] = [];
        let totalProcessed = 0;

        try {
            for (const target of targets) {
                if (!selectedKeys.has(target.key)) continue;
                const matching = getMatchingItems(target);
                if (matching.length === 0) continue;

                const matchingIds = new Set(matching.map(m => m.id));

                for (let i = 0; i < matching.length; i += 400) {
                    const chunk = matching.slice(i, i + 400);
                    const batch = writeBatch(db);
                    chunk.forEach(item => {
                        const ref = doc(db, target.collectionName, item.id);
                        if (mode === 'archive' && target.archivePatch) {
                            batch.update(ref, target.archivePatch);
                        } else {
                            batch.delete(ref);
                        }
                    });
                    await batch.commit();
                }

                if (mode === 'archive' && target.archivePatch) {
                    target.setter((prev: any[]) =>
                        prev.map(item =>
                            matchingIds.has(item.id) ? { ...item, ...target.archivePatch } : item
                        )
                    );
                } else {
                    target.setter((prev: any[]) => prev.filter(item => !matchingIds.has(item.id)));
                }

                totalProcessed += matching.length;
                summaryParts.push(`${target.label}: ${matching.length}`);
            }

            const verb = mode === 'archive' ? 'Archived' : 'Deleted';
            const msg = `${verb} ${totalProcessed} record(s) (${summaryParts.join(', ')}).`;
            setLastReport(msg);
            setConfirmText('');
            toast.success(msg);
            onShowStatus(msg, 'success');
        } catch (err: any) {
            console.error('Go-Live cleanup failed:', err);
            const isQuota =
                err?.code === 'resource-exhausted' ||
                String(err?.message || '').toLowerCase().includes('quota');
            const errMsg = isQuota
                ? 'Firestore daily quota reached mid-cleanup. Please retry remaining collections later.'
                : `Cleanup failed: ${err?.message || 'Unknown error'}`;
            toast.error(errMsg);
            onShowStatus(errMsg, 'error');
        } finally {
            setIsRunning(false);
        }
    };

    return (
        <div className="space-y-5 max-w-5xl">
            {/* Super Admin Banner */}
            <div className="bg-gradient-to-r from-rose-900 via-slate-900 to-indigo-950 text-white p-5 rounded-2xl shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2">
                        <Sparkles size={20} className="text-amber-300" />
                        <h3 className="text-lg font-bold">Super Admin · Go-Live System Cleanup</h3>
                    </div>
                    <p className="text-xs text-slate-300 mt-1">
                        Archive or clear testing transactions (Jobs, Estimates, Invoices, Purchase Orders, Enquiries) ready for January launch.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={handleSnapshot}
                    disabled={isBackingUp}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-white/15 hover:bg-white/25 border border-white/25 rounded-xl text-xs font-bold cursor-pointer shrink-0"
                >
                    {isBackingUp ? <Loader2 size={14} className="animate-spin" /> : <Database size={14} />}
                    Take Safety Backup First
                </button>
            </div>

            {/* Protected Master Data Notice */}
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-emerald-900">
                <ShieldCheck size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                <div>
                    <strong>Protected Master Data (Never Touched):</strong> Customers, Vehicles, Business Entities, Staff, Roles, Suppliers, Parts, Service Packages, Nominal Codes &amp; Rules, Tax Codes, Vehicle Sales Stock, and Storage Locations remain completely intact.
                </div>
            </div>

            {/* Mode & Cutoff Controls */}
            <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-xs">
                <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-gray-700 uppercase">Cleanup Action:</span>
                    <button
                        type="button"
                        onClick={() => setMode('archive')}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                            mode === 'archive'
                                ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                : 'bg-white text-gray-700 border-gray-300 hover:bg-amber-50'
                        }`}
                    >
                        <Archive size={14} /> Archive (Reversible)
                    </button>
                    <button
                        type="button"
                        onClick={() => setMode('delete')}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                            mode === 'delete'
                                ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                : 'bg-white text-gray-700 border-gray-300 hover:bg-rose-50'
                        }`}
                    >
                        <Trash2 size={14} /> Permanent Delete
                    </button>
                </div>

                <div className="flex items-center gap-3 text-xs">
                    <label className="inline-flex items-center gap-1.5 font-semibold text-gray-700 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={useCutoffDate}
                            onChange={e => setUseCutoffDate(e.target.checked)}
                            className="rounded border-gray-300 text-indigo-600"
                        />
                        <Calendar size={14} className="text-indigo-600" />
                        Only records on or before:
                    </label>
                    <input
                        type="date"
                        value={cutoffDate}
                        disabled={!useCutoffDate}
                        onChange={e => setCutoffDate(e.target.value)}
                        className="px-2.5 py-1 border border-gray-300 rounded-lg disabled:opacity-40"
                    />
                </div>
            </div>

            {/* Collection Selection Table */}
            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
                <div className="bg-gray-50 px-4 py-2.5 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-gray-700 uppercase">
                        Select Testing Data to {mode === 'archive' ? 'Archive' : 'Delete'}
                    </span>
                    <div className="flex gap-2 text-xs font-bold">
                        <button
                            type="button"
                            onClick={() => setSelectedKeys(new Set(['jobs', 'estimates', 'invoices', 'purchaseOrders', 'inquiries']))}
                            className="px-2.5 py-1 bg-white border border-gray-300 rounded-md text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                        >
                            Core Workshop Only
                        </button>
                        <button
                            type="button"
                            onClick={() => setSelectedKeys(new Set(targets.map(t => t.key)))}
                            className="px-2.5 py-1 bg-white border border-gray-300 rounded-md text-gray-700 hover:bg-gray-100 cursor-pointer"
                        >
                            Select All
                        </button>
                        <button
                            type="button"
                            onClick={() => setSelectedKeys(new Set())}
                            className="px-2.5 py-1 bg-white border border-gray-300 rounded-md text-gray-500 hover:bg-gray-100 cursor-pointer"
                        >
                            Clear
                        </button>
                    </div>
                </div>

                <div className="divide-y divide-gray-100">
                    {targets.map(target => {
                        const disabledInArchiveMode = mode === 'archive' && !target.supportsArchive;
                        const matchingCount = getMatchingItems(target).length;
                        const checked = selectedKeys.has(target.key) && !disabledInArchiveMode;

                        return (
                            <label
                                key={target.key}
                                className={`flex items-center justify-between px-4 py-3 text-sm ${
                                    disabledInArchiveMode
                                        ? 'opacity-45 bg-gray-50 cursor-not-allowed'
                                        : 'hover:bg-indigo-50/40 cursor-pointer'
                                }`}
                            >
                                <div className="flex items-center gap-3">
                                    <input
                                        type="checkbox"
                                        checked={checked}
                                        disabled={disabledInArchiveMode}
                                        onChange={() => toggleKey(target.key)}
                                        className="h-4 w-4 rounded border-gray-300 text-indigo-600"
                                    />
                                    <div>
                                        <div className="font-bold text-gray-900">{target.label}</div>
                                        <div className="text-xs text-gray-500">{target.description}</div>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <span
                                        className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold ${
                                            matchingCount > 0
                                                ? mode === 'delete'
                                                    ? 'bg-rose-100 text-rose-800'
                                                    : 'bg-amber-100 text-amber-800'
                                                : 'bg-gray-100 text-gray-500'
                                        }`}
                                    >
                                        {matchingCount.toLocaleString()} {mode === 'archive' ? 'to archive' : 'to delete'}
                                    </span>
                                    <div className="text-[10px] text-gray-400 mt-0.5">
                                        {target.items.length.toLocaleString()} total
                                    </div>
                                </div>
                            </label>
                        );
                    })}
                </div>
            </div>

            {/* Typed Confirmation & Execute */}
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-2.5 text-xs text-amber-900">
                    <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                    <div>
                        <div className="font-bold">
                            Ready to {mode === 'archive' ? 'archive' : 'permanently delete'}{' '}
                            <span className="underline">{totalAffected.toLocaleString()}</span> record(s).
                        </div>
                        <div className="mt-1">
                            Type <code className="px-1.5 py-0.5 bg-white border border-amber-300 rounded font-mono font-bold">CLEANUP</code> to confirm:
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <input
                        type="text"
                        value={confirmText}
                        onChange={e => setConfirmText(e.target.value)}
                        placeholder="Type CLEANUP"
                        className="px-3 py-2 text-xs font-mono font-bold border border-amber-300 rounded-lg bg-white w-36 uppercase"
                    />
                    <button
                        type="button"
                        disabled={confirmText.trim().toUpperCase() !== 'CLEANUP' || totalAffected === 0 || isRunning}
                        onClick={handleExecute}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-white shadow-sm disabled:opacity-40 cursor-pointer ${
                            mode === 'delete'
                                ? 'bg-rose-600 hover:bg-rose-700'
                                : 'bg-amber-600 hover:bg-amber-700'
                        }`}
                    >
                        {isRunning ? <Loader2 size={14} className="animate-spin" /> : mode === 'delete' ? <Trash2 size={14} /> : <Archive size={14} />}
                        {isRunning ? 'Processing...' : `${mode === 'archive' ? 'Archive' : 'Delete'} (${totalAffected})`}
                    </button>
                </div>
            </div>

            {lastReport && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-xs text-emerald-900 flex items-center gap-2 font-semibold">
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                    <span>{lastReport}</span>
                </div>
            )}
        </div>
    );
};

export default ManagementGoLiveCleanupTab;
