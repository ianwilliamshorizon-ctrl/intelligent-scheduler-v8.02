import React, { useMemo, useState } from 'react';
import { Job, JobSegment, PurchaseOrder } from '../../types';
import { Clock } from 'lucide-react';
import { useData } from '../../core/state/DataContext';
import { useApp } from '../../core/state/AppContext';
import { DraggableJobCard } from './DraggableJobCard';
import { AllocatedJobCard } from './AllocatedJobCard';
import { SummaryJobCard } from '../shared/SummaryJobCard';
import { TIME_SEGMENTS } from '../../constants';
import LiveAssistant from '../LiveAssistant';

const liftColorClasses: Record<string, string> = {
    blue: 'bg-blue-100 text-blue-800',
    green: 'bg-green-100 text-green-800',
    purple: 'bg-purple-100 text-purple-800',
    gray: 'bg-gray-200 text-gray-800',
    yellow: 'bg-yellow-100 text-yellow-800',
    pink: 'bg-pink-100 text-pink-800',
    orange: 'bg-orange-100 text-orange-800',
    red: 'bg-red-100 text-red-800',
};

interface TimelineViewProps {
    lifts: any[];
    onDragStart: (e: React.DragEvent, parentJobId: string, segmentId: string) => void;
    onDragEnd: (e: React.DragEvent) => void;
    onTimelineDragOver: (e: React.DragEvent<HTMLDivElement>, liftId: string) => void;
    onTimelineDrop: (e: React.DragEvent<HTMLDivElement>, liftId: string) => void;
    onDragOverUnallocated: (e: React.DragEvent) => void;
    onDropOnUnallocated: (e: React.DragEvent) => void;
    onDragLeaveUnallocated: (e: React.DragEvent) => void;
    unallocatedJobs: Job[];
    allocatedSegmentsByLift: Map<string, (JobSegment & { parentJobId: string; })[]>;
    unallocatedDateFilter: 'all' | 'today' | '7days' | '14days';
    setUnallocatedDateFilter: React.Dispatch<React.SetStateAction<'all' | 'today' | '7days' | '14days'>>;
    showOnSiteOnly: boolean;
    setShowOnSiteOnly: React.Dispatch<React.SetStateAction<boolean>>;
    onEditJob: (jobId: string, initialTab?: string) => void;
    onCheckIn: (jobId: string) => void;
    onOpenPurchaseOrder: (po: PurchaseOrder) => void;
    onStartWork: (jobId: string, segmentId: string) => void;
    onPause: (jobId: string, segmentId: string) => void;
    onRestart: (jobId: string, segmentId: string) => void;
    onReassign: (jobId: string, segmentId: string) => void;
    onUnscheduleSegment: (jobId: string, segmentId: string) => void;
    onSendOffsite: (jobId: string, segmentId: string) => void;
    onPassToSales: (jobId: string) => void;
    onOpenAssistant: (jobId: string) => void;
    onCreateInvoice?: (job: Job) => void;
    onEngineerComplete?: (job: Job, segmentId: string) => void;
}

export const TimelineView: React.FC<TimelineViewProps> = (props) => {
    const { 
        lifts: entityLifts, onDragStart, onDragEnd, onTimelineDragOver, onTimelineDrop,
        onDragOverUnallocated, onDropOnUnallocated, onDragLeaveUnallocated,
        unallocatedJobs, allocatedSegmentsByLift, unallocatedDateFilter, setUnallocatedDateFilter, 
        showOnSiteOnly, setShowOnSiteOnly, onEditJob, onCheckIn, onOpenPurchaseOrder, 
        onStartWork, onPause, onRestart, onReassign, onUnscheduleSegment, onSendOffsite, onPassToSales,
        onOpenAssistant, onCreateInvoice, onEngineerComplete
    } = props;

    const { jobs, engineers, customers, vehicles, purchaseOrders, saveRecord, storageLocations } = useData();
    const { currentUser, users, roles, selectedEntityId } = useApp();
    const [assistantJobId, setAssistantJobId] = useState<string | null>(null);
    const [viewMode, setViewMode] = useState<'standard' | 'summary'>('summary');
    const [showPausedOnly, setShowPausedOnly] = useState(false);

    const vehiclesById = useMemo(() => new Map(vehicles.map(v => [v.id, v])), [vehicles]);
    const customersById = useMemo(() => new Map(customers.map(c => [c.id, c])), [customers]);
    
    const engineersById = useMemo(() => {
        const map = new Map<string, any>(engineers.map(e => [e.id, e]));
        // Also add users with role Dispatcher as fallback engineers
        users.filter(u => u.role === 'Dispatcher').forEach(u => {
            if (!map.has(u.id)) {
                map.set(u.id, { 
                    id: u.id, 
                    name: u.name || u.email || 'Dispatcher',
                    specialization: 'Dispatcher'
                });
            }
        });
        return map;
    }, [engineers, users]);

    const handleOpenAssistant = (jobId: string) => setAssistantJobId(jobId);
    const handleCloseAssistant = () => setAssistantJobId(null);

    const handleAddNoteFromAssistant = (note: string) => {
        if (!assistantJobId) return;
        const job = jobs.find(j => j.id === assistantJobId);
        if (job) {
            const newNotes = `${job.notes || ''}\n\n--- Assistant Note ---\n${note}`;
            saveRecord('jobs', { ...job, notes: newNotes });
        }
    };

    const pausedJobs = useMemo(() => {
        return jobs.filter(job =>
            (selectedEntityId === 'all' || job.entityId === selectedEntityId) &&
            !['Cancelled', 'Archived', 'Invoiced', 'Closed'].includes(job.status) &&
            job.vehicleStatus !== 'Awaiting Collection' &&
            job.vehicleStatus !== 'Collected' &&
            (job.status === 'Paused' || (job.segments || []).some(s => s.status === 'Paused')) &&
            (!showOnSiteOnly || job.vehicleStatus === 'On Site' || job.vehicleStatus === 'On-Site' || job.vehicleStatus === 'Off-Site (Partner)')
        );
    }, [jobs, selectedEntityId, showOnSiteOnly]);

    const displayedQueueJobs = showPausedOnly ? pausedJobs : unallocatedJobs;

    const totalUnallocatedHours = useMemo(() => {
        return displayedQueueJobs.reduce((sum, job) => sum + (job.estimatedHours || 0), 0);
    }, [displayedQueueJobs]);

    return (
        <div className="flex-grow flex flex-col lg:flex-row p-3 sm:p-4 gap-4 min-h-0">
            {/* UNALLOCATED COLUMN */}
             <div
                className="w-full lg:w-80 flex-shrink-0 flex flex-col bg-gray-100 rounded-lg shadow-inner unallocated-drop-zone min-h-[300px] lg:min-h-0"
                onDragOver={(e) => {
                    e.preventDefault(); // Critical for drag-back functionality
                    onDragOverUnallocated(e);
                }}
                onDrop={onDropOnUnallocated}
                onDragLeave={onDragLeaveUnallocated}
            >
                 <div className="p-3 border-b">
                    <div className="flex justify-between items-center mb-2">
                        <h3 className="font-bold text-gray-800">Unallocated Jobs</h3>
                        <span className="flex items-center gap-1.5 text-sm font-semibold text-gray-600 bg-gray-200 px-2 py-1 rounded-full" title="Total hours">
                            <Clock size={14} />
                            {totalUnallocatedHours.toFixed(1)}h
                        </span>
                    </div>
                        <div className="flex bg-gray-200 rounded-lg mt-2 p-1">
                            {(['standard', 'summary'] as const).map(mode => (
                                <button
                                    key={mode}
                                    onClick={() => setViewMode(mode)}
                                    className={`w-full py-1 rounded-md font-black uppercase text-[9px] tracking-widest transition-all ${viewMode === mode ? 'bg-indigo-600 shadow text-white' : 'text-gray-500 hover:text-gray-800'}`}
                                >
                                    {mode}
                                </button>
                            ))}
                        </div>
                     <div className="flex flex-col gap-1.5 mt-2">
                        <div className="flex items-center gap-2">
                            <input
                                type="checkbox"
                                id="show-on-site"
                                checked={showOnSiteOnly}
                                onChange={(e) => setShowOnSiteOnly(e.target.checked)}
                                className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <label htmlFor="show-on-site" className="text-sm text-gray-700">
                                Show 'On Site' vehicles only
                            </label>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                            <label htmlFor="show-paused-only" className="flex items-center gap-2 text-sm text-amber-900 font-semibold cursor-pointer">
                                <input
                                    type="checkbox"
                                    id="show-paused-only"
                                    checked={showPausedOnly}
                                    onChange={(e) => setShowPausedOnly(e.target.checked)}
                                    className="h-4 w-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                                />
                                Paused Jobs Only
                            </label>
                            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                                pausedJobs.length > 0
                                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                                    : 'bg-gray-200 text-gray-500 border-gray-300'
                            }`}>
                                {pausedJobs.length}
                            </span>
                        </div>
                    </div>
                </div>
                <div className="flex-grow p-3 space-y-3 overflow-y-auto lg:max-h-full max-h-[400px]">
                    {displayedQueueJobs.map(job => {
                        const commonProps = {
                            job,
                            vehicle: vehiclesById.get(job.vehicleId),
                            customer: customersById.get(job.customerId),
                            purchaseOrders: purchaseOrders || [],
                            engineers: engineers,
                            storageLocations: storageLocations || [],
                            currentUser,
                            onEdit: onEditJob,
                            onOpenAssistant: handleOpenAssistant,
                            onOpenPurchaseOrder,
                            onStartWork,
                            onPause,
                            onRestart,
                            onCheckIn,
                            onPassToSales,
                            onQcApprove: (id: string) => {}, // Not used here
                            onCreateInvoice,
                        };

                        if (viewMode === 'summary') {
                            const matchingSegments = (job.segments || []).filter(s =>
                                showPausedOnly ? (s.status === 'Paused' || s.status === 'Unallocated') : s.status === 'Unallocated'
                            );
                            const segmentToDrag = matchingSegments[0] || (job.segments || [])[0];
                            if (!segmentToDrag) return null;
                            const userRoleObj = roles.find(r => r.name === currentUser.role);
                            const baseRole = userRoleObj ? userRoleObj.baseRole : currentUser.role;
                            const canDrag = baseRole === 'Admin' || baseRole === 'Dispatcher';

                            return (
                                <div 
                                    key={job.id}
                                    draggable={canDrag}
                                    onDragStart={(e) => canDrag && onDragStart(e, job.id, segmentToDrag.segmentId)}
                                    onDragEnd={onDragEnd}
                                    className={`${canDrag ? 'cursor-grab' : 'cursor-default'} draggable-job transition-transform hover:scale-[1.02] active:scale-95`}
                                >
                                    <SummaryJobCard {...commonProps} />
                                </div>
                            );
                        }

                        return (
                            <DraggableJobCard
                                key={job.id}
                                {...commonProps}
                                allowPaused={showPausedOnly}
                                onDragStart={onDragStart}
                                onDragEnd={onDragEnd}
                            />
                        );
                    })}
                    {displayedQueueJobs.length === 0 && (
                        <p className="text-center text-xs text-gray-400 py-6">
                            {showPausedOnly ? 'No paused jobs.' : 'No unallocated jobs.'}
                        </p>
                    )}
                </div>
            </div>

            {/* TIMELINE SECTION */}
            <div className="flex-grow flex bg-white rounded-lg shadow-md overflow-auto min-w-0 min-h-[400px] lg:min-h-0">
                <div className="flex-shrink-0 border-r flex flex-col bg-white sticky left-0 z-20">
                    <h4 className="flex items-center justify-center font-bold p-2 border-b sticky top-0 bg-white z-30 text-transparent select-none h-16">&nbsp;</h4>
                    {TIME_SEGMENTS.map(time => <div key={time} className="flex-1 text-xs text-right pr-2 text-gray-500 border-b flex items-center justify-end">{time}</div>)}
                </div>
             
                <div className="flex-grow flex">
                    {entityLifts.map(lift => {
                        const allocatedSegments = allocatedSegmentsByLift.get(lift.id);
                        return (
                            <div key={lift.id} className="min-w-[140px] flex-1 border-r flex flex-col">
                                <div className={`flex flex-col items-center justify-center text-center p-2 border-b sticky top-0 z-10 h-16 ${liftColorClasses[lift.color || 'gray']}`}>
                                    <h4 className="font-bold leading-tight">{lift.name}</h4>
                                    {lift.description && (
                                        <span className="text-[10px] font-medium opacity-75 truncate max-w-full" title={lift.description}>
                                            {lift.description}
                                        </span>
                                    )}
                                </div>
                                <div 
                                    className="flex-grow relative flex flex-col"
                                    onDragOver={(e) => {
                                        e.preventDefault(); // Critical for moving between lifts
                                        onTimelineDragOver(e, lift.id);
                                    }}
                                    onDrop={(e) => onTimelineDrop(e, lift.id)}
                                >
                                    {TIME_SEGMENTS.map((_, index) => <div key={index} className="flex-1 border-b border-gray-200"></div>)}
                          
                                    {allocatedSegments?.map((segment, index) => {
                                        const job = jobs.find(j => j.id === segment.parentJobId);
                                        if (!job) return null;
                                        return (
                                            <AllocatedJobCard 
                                                key={segment.segmentId || segment.id || index}
                                                job={job}
                                                segment={segment}
                                                vehicle={vehiclesById.get(job.vehicleId)}
                                                customer={customersById.get(job.customerId)}
                                                engineer={segment.engineerId ? engineersById.get(segment.engineerId) : undefined}
                                                purchaseOrders={purchaseOrders}
                                                onDragStart={onDragStart}
                                                onDragEnd={onDragEnd}
                                                onEdit={onEditJob}
                                                onCheckIn={onCheckIn}
                                                onStartWork={onStartWork}
                                                onPause={onPause}
                                                onRestart={onRestart}
                                                onReassign={onReassign}
                                                onOpenPurchaseOrder={onOpenPurchaseOrder}
                                                onUnscheduleSegment={onUnscheduleSegment}
                                                onSendOffsite={onSendOffsite}
                                                onPassToSales={onPassToSales}
                                                currentUser={currentUser}
                                                onOpenAssistant={handleOpenAssistant}
                                                onCreateInvoice={onCreateInvoice}
                                                onEngineerComplete={onEngineerComplete}
                                            />
                                        );
                                    })}
                                </div>
                            </div>
                        )
                    })}
                </div>
            </div>
            <LiveAssistant 
                isOpen={!!assistantJobId} 
                onClose={handleCloseAssistant} 
                jobId={assistantJobId} 
                onAddNote={handleAddNoteFromAssistant} 
            />
        </div>
    );
};