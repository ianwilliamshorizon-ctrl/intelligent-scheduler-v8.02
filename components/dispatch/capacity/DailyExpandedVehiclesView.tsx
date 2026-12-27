import React, { useMemo, useState } from 'react';
import {
    Search,
    Phone,
    CheckCircle2,
    Clock,
    Wrench,
    KeyRound,
    MessageSquare,
    ExternalLink,
    Car,
    AlertCircle,
    Package,
    Sparkles,
    X
} from 'lucide-react';
import {
    Job,
    JobSegment,
    Lift,
    Vehicle,
    Customer
} from '../../../types';
import { TIME_SEGMENTS, SEGMENT_DURATION_MINUTES } from '../../../constants';
import { getCustomerDisplayName } from '../../../core/utils/customerUtils';

type ExpandedFilterKey =
    | 'all'
    | 'awaiting_checkin'
    | 'on_site'
    | 'in_progress'
    | 'paused_parts'
    | 'qc_complete'
    | 'unallocated';

interface DailyExpandedVehiclesViewProps {
    currentDate: string;
    dayLabel: string;
    jobs: Job[];
    unallocatedJobs: Job[];
    lifts: Lift[];
    vehiclesById: Map<string, Vehicle>;
    customersById: Map<string, Customer>;
    engineersById: Map<string, any>;
    selectedEntityId: string;
    onEditJob: (jobId: string, initialTab?: string) => void;
    onCheckIn?: (jobId: string) => void;
    onOpenAssistant?: (jobId: string) => void;
}

const formatSegmentWindow = (segment: JobSegment): string => {
    const startIdx = segment.scheduledStartSegment;
    if (startIdx == null || startIdx < 0 || startIdx >= TIME_SEGMENTS.length) {
        return `${segment.duration || 1}h`;
    }
    const startLabel = TIME_SEGMENTS[startIdx];
    const slots = Math.max(1, Math.round(((segment.duration || 1) * 60) / SEGMENT_DURATION_MINUTES));
    const endIdx = startIdx + slots;
    if (endIdx < TIME_SEGMENTS.length) {
        return `${startLabel} – ${TIME_SEGMENTS[endIdx]}`;
    }
    return `${startLabel} (${segment.duration || 1}h)`;
};

const getLatestNotePreview = (notes?: string): string => {
    if (!notes || !notes.trim()) return '';
    const lines = notes
        .split('\n')
        .map(l => l.trim())
        .filter(l => l && !l.startsWith('---'));
    return lines.length > 0 ? lines[lines.length - 1] : '';
};

const getSiteStatusBadge = (vehicleStatus?: string) => {
    switch (vehicleStatus) {
        case 'On Site':
            return 'bg-emerald-100 text-emerald-800 border-emerald-200';
        case 'Awaiting Collection':
            return 'bg-indigo-100 text-indigo-800 border-indigo-200';
        case 'Collected':
            return 'bg-slate-200 text-slate-700 border-slate-300';
        case 'Off-Site (Partner)':
            return 'bg-purple-100 text-purple-800 border-purple-200';
        default:
            return 'bg-amber-50 text-amber-800 border-amber-200';
    }
};

const getJobStatusBadge = (status: string) => {
    switch (status) {
        case 'In Progress':
            return 'bg-blue-100 text-blue-800 border-blue-200';
        case 'Allocated':
            return 'bg-sky-100 text-sky-800 border-sky-200';
        case 'Paused':
        case 'Awaiting Parts':
            return 'bg-amber-100 text-amber-800 border-amber-200';
        case 'Pending QC':
            return 'bg-purple-100 text-purple-800 border-purple-200';
        case 'Complete':
        case 'Invoiced':
            return 'bg-emerald-100 text-emerald-800 border-emerald-200';
        case 'Unallocated':
        case 'Booked In':
            return 'bg-slate-100 text-slate-700 border-slate-200';
        default:
            return 'bg-slate-100 text-slate-700 border-slate-200';
    }
};

export const DailyExpandedVehiclesView: React.FC<DailyExpandedVehiclesViewProps> = ({
    currentDate,
    dayLabel,
    jobs,
    unallocatedJobs,
    lifts,
    vehiclesById,
    customersById,
    engineersById,
    selectedEntityId,
    onEditJob,
    onCheckIn,
    onOpenAssistant,
}) => {
    const [searchQuery, setSearchQuery] = useState('');
    const [activeFilter, setActiveFilter] = useState<ExpandedFilterKey>('all');

    const liftsById = useMemo(() => new Map(lifts.map(l => [l.id, l])), [lifts]);

    const rows = useMemo(() => {
        const unallocatedSet = new Set(unallocatedJobs.map(j => j.id));
        const seenIds = new Set<string>();
        const combined: Job[] = [];

        const pushIfRelevant = (job: Job, forceInclude = false) => {
            if (seenIds.has(job.id)) return;
            if (job.status === 'Cancelled' || job.status === 'Archived') return;
            if (selectedEntityId !== 'all' && job.entityId && job.entityId !== selectedEntityId) return;

            const hasSegmentToday = (job.segments || []).some(
                s => s.date === currentDate && s.status !== 'Cancelled'
            );
            const isScheduledToday = job.scheduledDate === currentDate;
            const isOnSiteOrCollection =
                job.vehicleStatus === 'On Site' || job.vehicleStatus === 'On-Site' || job.vehicleStatus === 'Awaiting Collection';

            if (forceInclude || hasSegmentToday || isScheduledToday || isOnSiteOrCollection) {
                seenIds.add(job.id);
                combined.push(job);
            }
        };

        jobs.forEach(j => pushIfRelevant(j, false));
        unallocatedJobs.forEach(j => {
            if (!j.scheduledDate || j.scheduledDate === currentDate) {
                pushIfRelevant(j, true);
            }
        });

        return combined
            .map(job => {
                const vehicle = vehiclesById.get(job.vehicleId);
                const customer = customersById.get(job.customerId);
                const customerName = customer ? getCustomerDisplayName(customer) : 'Unknown Customer';
                const phone = customer?.mobile || customer?.phone || '';

                const todaySegments = (job.segments || []).filter(
                    s => s.date === currentDate && s.status !== 'Cancelled'
                );
                const allocatedSegments = todaySegments.filter(
                    s => s.status !== 'Unallocated' && s.allocatedLift
                );

                const isAllocatedToday = allocatedSegments.length > 0;
                const isUnallocated = !isAllocatedToday && (unallocatedSet.has(job.id) || todaySegments.some(s => s.status === 'Unallocated') || job.status === 'Unallocated' || job.status === 'Booked In');

                const siteStatus = job.vehicleStatus || 'Awaiting Arrival';
                const isCheckedIn =
                    siteStatus === 'On Site' ||
                    siteStatus === 'On-Site' ||
                    siteStatus === 'Awaiting Collection' ||
                    siteStatus === 'Collected';
                const canCheckIn = !isCheckedIn && siteStatus !== 'Off-Site (Partner)';

                const hasInProgressSeg = todaySegments.some(s => s.status === 'In Progress');
                const isPausedOrParts =
                    job.status === 'Paused' ||
                    job.status === 'Awaiting Parts' ||
                    job.partsStatus === 'Awaiting Parts' ||
                    todaySegments.some(s => s.status === 'Paused');
                const isQcOrComplete =
                    job.status === 'Pending QC' ||
                    job.status === 'Complete' ||
                    job.status === 'Invoiced' ||
                    siteStatus === 'Awaiting Collection';

                const allocations = allocatedSegments.map(seg => {
                    const lift = seg.allocatedLift ? liftsById.get(seg.allocatedLift) : undefined;
                    const eng = seg.engineerId ? engineersById.get(seg.engineerId) : undefined;
                    return {
                        segmentId: seg.segmentId,
                        liftName: lift?.name || 'Bay',
                        engineerName: eng?.name || 'Unassigned',
                        windowLabel: formatSegmentWindow(seg),
                        startIdx: seg.scheduledStartSegment ?? 999,
                    };
                });

                const earliestStart = allocations.length > 0
                    ? Math.min(...allocations.map(a => a.startIdx))
                    : 999;

                return {
                    job,
                    vehicle,
                    customer,
                    customerName,
                    phone,
                    siteStatus,
                    isCheckedIn,
                    canCheckIn,
                    isInProgress: job.status === 'In Progress' || hasInProgressSeg,
                    isPausedOrParts,
                    isQcOrComplete,
                    isUnallocated,
                    allocations,
                    earliestStart,
                    latestNote: getLatestNotePreview(job.notes),
                };
            })
            .sort((a, b) => {
                // Sort: On Site / In Progress first, then by earliest bay time, then reg
                if (a.earliestStart !== b.earliestStart) return a.earliestStart - b.earliestStart;
                return (a.vehicle?.registration || a.job.id).localeCompare(
                    b.vehicle?.registration || b.job.id
                );
            });
    }, [jobs, unallocatedJobs, currentDate, selectedEntityId, vehiclesById, customersById, liftsById, engineersById]);

    const counts = useMemo(() => {
        return {
            all: rows.length,
            awaiting_checkin: rows.filter(r => r.canCheckIn).length,
            on_site: rows.filter(r => r.siteStatus === 'On Site' || r.siteStatus === 'On-Site').length,
            in_progress: rows.filter(r => r.isInProgress).length,
            paused_parts: rows.filter(r => r.isPausedOrParts).length,
            qc_complete: rows.filter(r => r.isQcOrComplete).length,
            unallocated: rows.filter(r => r.isUnallocated).length,
        };
    }, [rows]);

    const filteredRows = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return rows.filter(r => {
            if (activeFilter === 'awaiting_checkin' && !r.canCheckIn) return false;
            if (activeFilter === 'on_site' && r.siteStatus !== 'On Site' && r.siteStatus !== 'On-Site') return false;
            if (activeFilter === 'in_progress' && !r.isInProgress) return false;
            if (activeFilter === 'paused_parts' && !r.isPausedOrParts) return false;
            if (activeFilter === 'qc_complete' && !r.isQcOrComplete) return false;
            if (activeFilter === 'unallocated' && !r.isUnallocated) return false;

            if (!q) return true;
            const haystack = [
                r.vehicle?.registration,
                r.vehicle?.make,
                r.vehicle?.model,
                r.customerName,
                r.phone,
                r.job.id,
                r.job.keyNumber != null ? String(r.job.keyNumber) : '',
                r.job.description,
                r.job.notes,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();

            return haystack.includes(q);
        });
    }, [rows, activeFilter, searchQuery]);

    const filterPills: { key: ExpandedFilterKey; label: string; count: number }[] = [
        { key: 'all', label: 'All Vehicles', count: counts.all },
        { key: 'awaiting_checkin', label: 'Awaiting Check-In', count: counts.awaiting_checkin },
        { key: 'on_site', label: 'On Site', count: counts.on_site },
        { key: 'in_progress', label: 'In Progress', count: counts.in_progress },
        { key: 'paused_parts', label: 'Paused / Parts', count: counts.paused_parts },
        { key: 'qc_complete', label: 'QC / Collection', count: counts.qc_complete },
        { key: 'unallocated', label: 'Unallocated', count: counts.unallocated },
    ];

    return (
        <div className="flex-grow flex flex-col bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden min-h-[480px]">
            {/* Top Search & Quick Filter Bar */}
            <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                        <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
                            <Car size={17} className="text-indigo-600" />
                            <span>Expanded Daily Vehicle Board — {dayLabel}</span>
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            All scheduled, unallocated, and on-site vehicles in one view for instant check-ins and phone-in updates.
                        </p>
                    </div>

                    {/* Search */}
                    <div className="relative w-full md:w-96">
                        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search reg, customer, phone, key #, job #..."
                            className="w-full pl-9 pr-8 py-2 text-xs font-medium bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-2xs"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                title="Clear search"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>
                </div>

                {/* Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                    {filterPills.map(pill => {
                        const isActive = activeFilter === pill.key;
                        return (
                            <button
                                key={pill.key}
                                type="button"
                                onClick={() => setActiveFilter(pill.key)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                    isActive
                                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                            >
                                <span>{pill.label}</span>
                                <span
                                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                                        isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                                    }`}
                                >
                                    {pill.count}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Unified Vehicle Table */}
            <div className="flex-grow overflow-auto">
                {filteredRows.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center px-4">
                        <Car size={40} className="text-slate-300 mb-3" />
                        <p className="text-sm font-bold text-slate-700">No vehicles match this filter</p>
                        <p className="text-xs text-slate-500 mt-1">
                            Try clearing the search box or selecting "All Vehicles".
                        </p>
                    </div>
                ) : (
                    <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                            <tr>
                                <th className="px-4 py-3">Reg & Vehicle</th>
                                <th className="px-4 py-3">Customer & Phone</th>
                                <th className="px-4 py-3">Check-In / Site</th>
                                <th className="px-4 py-3">Workshop Status</th>
                                <th className="px-4 py-3">Bay / Tech / Time</th>
                                <th className="px-4 py-3">Work & Latest Update</th>
                                <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {filteredRows.map(row => {
                                const { job, vehicle, customerName, phone, siteStatus, canCheckIn, allocations, latestNote } = row;
                                return (
                                    <tr
                                        key={job.id}
                                        className="hover:bg-indigo-50/40 transition-colors align-top"
                                    >
                                        {/* Reg & Vehicle */}
                                        <td className="px-4 py-3 whitespace-nowrap">
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => onEditJob(job.id)}
                                                    className="px-2 py-0.5 rounded bg-amber-300 text-slate-900 font-black tracking-wider text-xs border border-amber-400 shadow-2xs hover:bg-amber-400 transition cursor-pointer"
                                                >
                                                    {vehicle?.registration || 'NO REG'}
                                                </button>
                                                {job.keyNumber != null && job.keyNumber !== '' && (
                                                    <span
                                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700"
                                                        title="Key Number"
                                                    >
                                                        <KeyRound size={10} className="text-slate-500" />
                                                        #{job.keyNumber}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-[11px] font-semibold text-slate-700 mt-1">
                                                {vehicle ? `${vehicle.make} ${vehicle.model}` : 'Vehicle not linked'}
                                            </div>
                                            <div className="text-[10px] text-slate-400 font-mono">
                                                Job #{job.id}
                                            </div>
                                        </td>

                                        {/* Customer & Phone */}
                                        <td className="px-4 py-3">
                                            <div className="font-bold text-slate-900 text-xs">
                                                {customerName}
                                            </div>
                                            {phone ? (
                                                <a
                                                    href={`tel:${phone}`}
                                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline mt-0.5"
                                                >
                                                    <Phone size={11} />
                                                    <span>{phone}</span>
                                                </a>
                                            ) : (
                                                <span className="text-[11px] text-slate-400 italic">No phone</span>
                                            )}
                                        </td>

                                        {/* Check-In / Site Status */}
                                        <td className="px-4 py-3 whitespace-nowrap">
                                            <span
                                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${getSiteStatusBadge(siteStatus)}`}
                                            >
                                                {siteStatus === 'On Site' && <CheckCircle2 size={12} />}
                                                {siteStatus}
                                            </span>
                                        </td>

                                        {/* Workshop Status */}
                                        <td className="px-4 py-3 whitespace-nowrap">
                                            <div className="flex flex-col items-start gap-1">
                                                <span
                                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${getJobStatusBadge(job.status)}`}
                                                >
                                                    <Wrench size={11} />
                                                    {job.status}
                                                </span>
                                                {job.partsStatus && job.partsStatus !== 'Not Required' && (
                                                    <span
                                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                                                            job.partsStatus === 'Awaiting Parts'
                                                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                        }`}
                                                    >
                                                        <Package size={10} />
                                                        {job.partsStatus}
                                                    </span>
                                                )}
                                            </div>
                                        </td>

                                        {/* Bay / Tech / Time */}
                                        <td className="px-4 py-3">
                                            {allocations.length > 0 ? (
                                                <div className="space-y-1">
                                                    {allocations.map(a => (
                                                        <div
                                                            key={a.segmentId}
                                                            className="flex flex-wrap items-center gap-1.5 text-[11px]"
                                                        >
                                                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 font-bold border border-indigo-200">
                                                                {a.liftName}
                                                            </span>
                                                            <span className="font-semibold text-slate-700">
                                                                {a.engineerName}
                                                            </span>
                                                            <span className="inline-flex items-center gap-0.5 text-slate-500">
                                                                <Clock size={10} />
                                                                {a.windowLabel}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-semibold border border-slate-200">
                                                    <AlertCircle size={11} className="text-amber-500" />
                                                    Unallocated
                                                </span>
                                            )}
                                        </td>

                                        {/* Work & Latest Update */}
                                        <td className="px-4 py-3 max-w-xs">
                                            <div className="font-medium text-slate-800 line-clamp-2">
                                                {job.description || 'No job description'}
                                            </div>
                                            {latestNote && (
                                                <div className="mt-1 flex items-start gap-1 text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2 py-1">
                                                    <MessageSquare size={11} className="text-indigo-500 flex-shrink-0 mt-0.5" />
                                                    <span className="line-clamp-2">{latestNote}</span>
                                                </div>
                                            )}
                                        </td>

                                        {/* Quick Actions */}
                                        <td className="px-4 py-3 whitespace-nowrap text-right">
                                            <div className="inline-flex items-center gap-1.5">
                                                {canCheckIn && onCheckIn && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onCheckIn(job.id)}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold shadow-2xs transition cursor-pointer"
                                                        title="Mark vehicle On Site / Checked In"
                                                    >
                                                        <CheckCircle2 size={12} />
                                                        <span>Check In</span>
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => onEditJob(job.id)}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold shadow-2xs transition cursor-pointer"
                                                    title="Open Job & Notes"
                                                >
                                                    <ExternalLink size={12} />
                                                    <span>Open Job</span>
                                                </button>
                                                {onOpenAssistant && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onOpenAssistant(job.id)}
                                                        className="p-1.5 bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-700 rounded-lg transition cursor-pointer"
                                                        title="Open Live Assistant / Add Note"
                                                    >
                                                        <Sparkles size={13} />
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
};
