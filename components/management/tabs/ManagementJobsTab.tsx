import React, { useMemo, useState } from 'react';
import { useData } from '../../../core/state/DataContext';
import { Job } from '../../../types';
import { Upload, RefreshCw, Eye, Wrench } from 'lucide-react';
import { toast } from 'react-toastify';
import { db } from '../../../core/db';
import { writeBatch, doc, collection } from 'firebase/firestore';
import { parseAndPrepareJobImport } from '../../../utils/jobImportUtils';
import { getCustomerDisplayName } from '../../../core/utils/customerUtils';

interface ManagementJobsTabProps {
    searchTerm: string;
    onShowStatus: (text: string, type: 'info' | 'success' | 'error') => void;
    onViewJob?: (jobId: string) => void;
}

const STATUS_BADGES: Record<string, string> = {
    Closed: 'bg-slate-100 text-slate-700',
    Complete: 'bg-green-100 text-green-800',
    Invoiced: 'bg-emerald-100 text-emerald-800',
    'Booked In': 'bg-blue-100 text-blue-800',
    'In Progress': 'bg-indigo-100 text-indigo-800',
    'Awaiting Parts': 'bg-amber-100 text-amber-800',
    Paused: 'bg-orange-100 text-orange-800',
    Cancelled: 'bg-red-100 text-red-800',
};

export const ManagementJobsTab: React.FC<ManagementJobsTabProps> = ({
    searchTerm,
    onShowStatus,
    onViewJob,
}) => {
    const { jobs, customers, vehicles, forceRefresh } = useData();
    const [isImporting, setIsImporting] = useState(false);

    const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
    const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);

    const filteredJobs = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        const sorted = [...jobs].sort((a, b) => (b.scheduledDate || b.createdAt || '').localeCompare(a.scheduledDate || a.createdAt || ''));
        if (!q) return sorted;
        return sorted.filter((job) => {
            const cust = job.customerId ? customerMap.get(job.customerId) : undefined;
            const veh = job.vehicleId ? vehicleMap.get(job.vehicleId) : undefined;
            const custText = cust ? getCustomerDisplayName(cust).toLowerCase() : (job.customerId || '').toLowerCase();
            const vehText = veh ? `${veh.registration} ${veh.make} ${veh.model}`.toLowerCase() : (job.vehicleRegistration || job.vehicleId || '').toLowerCase();
            return (
                job.id.toLowerCase().includes(q) ||
                job.status.toLowerCase().includes(q) ||
                job.description.toLowerCase().includes(q) ||
                custText.includes(q) ||
                vehText.includes(q)
            );
        });
    }, [jobs, searchTerm, customerMap, vehicleMap]);

    const handleImportJobs = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsImporting(true);
        onShowStatus('Processing batch job card import...', 'info');
        try {
            const result = await parseAndPrepareJobImport(file, jobs, customers, vehicles, 'Closed');
            if (!result.valid) {
                const errMsg = result.error || 'Invalid job card import file.';
                toast.error(errMsg);
                onShowStatus(errMsg, 'error');
                return;
            }

            const batchLimit = 400;
            let currentBatch = writeBatch(db);
            let batchCount = 0;

            for (const job of result.jobs) {
                currentBatch.set(doc(collection(db, 'brooks_jobs'), job.id), job);
                batchCount++;
                if (batchCount >= batchLimit) {
                    await currentBatch.commit();
                    currentBatch = writeBatch(db);
                    batchCount = 0;
                }
            }
            if (batchCount > 0) await currentBatch.commit();

            const details: string[] = [];
            if (result.duplicateCount > 0) details.push(`${result.duplicateCount} duplicate(s) skipped`);
            if (result.rejectedCount > 0) details.push(`${result.rejectedCount} invalid row(s) skipped`);
            if (result.unmatchedLinksCount > 0) details.push(`${result.unmatchedLinksCount} unmatched Customer/Vehicle fallback(s)`);
            const suffix = details.length > 0 ? ` (${details.join(', ')})` : '';

            if (result.jobs.length > 0) {
                await forceRefresh('brooks_jobs');
                onShowStatus(`Imported ${result.jobs.length} job card(s).${suffix}`, 'success');
            } else {
                onShowStatus(
                    details.length > 0 ? `No new job cards imported.${suffix}` : 'No new job cards found.',
                    'info'
                );
            }
        } catch (err) {
            console.error('Job card import failed:', err);
            toast.error('Job card import failed. Check console for details.');
            onShowStatus('Job card import failed.', 'error');
        } finally {
            setIsImporting(false);
            e.target.value = '';
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                        <Wrench size={20} className="text-indigo-600" />
                        Job Cards ({filteredJobs.length})
                    </h3>
                    <p className="text-xs text-gray-500">
                        Safely import transformed JSON/CSV from <code className="bg-gray-100 px-1 rounded">import-tools/</code> or legacy Job Card CSVs. Duplicates are automatically skipped.
                    </p>
                </div>

                <label
                    className={`cursor-pointer bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg shadow-sm flex items-center gap-2 text-sm font-semibold transition-all ${
                        isImporting ? 'opacity-60 pointer-events-none' : 'active:scale-95'
                    }`}
                    title="Import Job Cards from .csv or .json (safely merges and skips duplicates)"
                >
                    {isImporting ? <RefreshCw size={17} className="animate-spin" /> : <Upload size={17} />}
                    {isImporting ? 'Importing...' : 'Import Job Cards (CSV / JSON)'}
                    <input
                        type="file"
                        accept=".csv,.json"
                        onChange={handleImportJobs}
                        className="hidden"
                        disabled={isImporting}
                    />
                </label>
            </div>

            <div className="border rounded-xl overflow-hidden bg-white shadow-sm">
                <div className="max-h-[58vh] overflow-auto">
                    <table className="w-full text-sm text-left border-collapse">
                        <thead className="bg-gray-50 text-xs uppercase text-gray-500 sticky top-0 border-b">
                            <tr>
                                <th className="px-4 py-3">Job #</th>
                                <th className="px-4 py-3">Date</th>
                                <th className="px-4 py-3">Status</th>
                                <th className="px-4 py-3">Customer</th>
                                <th className="px-4 py-3">Vehicle</th>
                                <th className="px-4 py-3">Description</th>
                                <th className="px-4 py-3 text-right">View</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {filteredJobs.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="px-4 py-10 text-center text-gray-400">
                                        No job cards found.
                                    </td>
                                </tr>
                            ) : (
                                filteredJobs.slice(0, 300).map((job) => {
                                    const cust = job.customerId ? customerMap.get(job.customerId) : undefined;
                                    const veh = job.vehicleId ? vehicleMap.get(job.vehicleId) : undefined;
                                    return (
                                        <tr key={job.id} className="hover:bg-indigo-50/40">
                                            <td className="px-4 py-2.5 font-mono font-semibold text-gray-800">{job.id}</td>
                                            <td className="px-4 py-2.5 text-gray-600">{job.scheduledDate || job.createdAt || '—'}</td>
                                            <td className="px-4 py-2.5">
                                                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_BADGES[job.status] || 'bg-gray-100 text-gray-700'}`}>
                                                    {job.status}
                                                </span>
                                            </td>
                                            <td className="px-4 py-2.5 text-gray-700">
                                                {cust ? getCustomerDisplayName(cust) : <span className="font-mono text-xs text-amber-700">{job.customerId || '—'}</span>}
                                            </td>
                                            <td className="px-4 py-2.5 font-mono text-xs text-gray-700">
                                                {veh ? veh.registration : <span className="text-amber-700">{job.vehicleRegistration || job.vehicleId || '—'}</span>}
                                            </td>
                                            <td className="px-4 py-2.5 text-xs text-gray-600 max-w-[300px] truncate" title={job.description}>
                                                {job.description}
                                            </td>
                                            <td className="px-4 py-2.5 text-right">
                                                {onViewJob && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onViewJob(job.id)}
                                                        className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg"
                                                        title="View Job Card"
                                                    >
                                                        <Eye size={16} />
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};
