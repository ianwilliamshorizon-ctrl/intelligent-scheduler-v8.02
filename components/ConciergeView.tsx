import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../core/state/AppContext';
import { useData } from '../core/state/DataContext';
import { Job, PurchaseOrder } from '../types';
import { Search, X, Car, AlertOctagon } from 'lucide-react';
import { getCustomerDisplayName } from '../core/utils/customerUtils';
import { getRelativeDate, formatDate } from '../core/utils/dateUtils';
import PauseReasonModal from './PauseReasonModal';
import { ConciergeJobCard } from './concierge/ConciergeJobCard';
import { SummaryJobCard } from './shared/SummaryJobCard';
import { KanbanColumn } from './concierge/KanbanColumn';
import LiveAssistant from './LiveAssistant';
import FindingReviewModal from './jobs/FindingReviewModal';

interface ConciergeViewProps {
    onEditJob: (jobId: string, initialTab?: string) => void;
    onCheckIn: (jobId: string) => void;
    onOpenPurchaseOrder: (po: PurchaseOrder) => void;
    onOpenAssistant: (jobId: string) => void;
    onGenerateInvoice?: (jobId: string) => void;
    onCollect?: (jobId: string) => void;
    onQcApprove: (jobId: string) => void;
    onStartWork: (jobId: string, segmentId: string) => void;
    onEngineerComplete: (job: Job, segmentId: string) => void;
    onPause: (jobId: string, segmentId: string, reason: string) => void;
    onRestart: (jobId: string, segmentId: string) => void;
    onEditEstimate?: (estimate: any) => void;
    onOpenInquiry?: (inquiry: any) => void;
    onRaiseEstimateForFinding?: (finding: any, job: Job) => void;
    onRaiseEstimateFromAllFindings?: (findings: any[], job: Job) => void;
}

const ConciergeView: React.FC<ConciergeViewProps> = (props) => {
    const { jobs, customers, vehicles, purchaseOrders, invoices, engineers, saveRecord, forceRefresh, storageLocations, inquiries, estimates } = useData();
    
    // Sync relies on IndexedDB cache + DataContext TTL + explicit saveRecord/forceRefresh to avoid 30s full-collection polling costs.
    const { selectedEntityId, currentUser } = useApp();
    const [searchTerm, setSearchTerm] = useState('');
    const [pauseData, setPauseData] = useState<{ jobId: string, segmentId: string } | null>(null);
    const [arrivalFilter, setArrivalFilter] = useState<'today' | '7days' | '14days' | 'all'>('today');
    const [assistantJobId, setAssistantJobId] = useState<string | null>(null);
    const [viewMode, setViewMode] = useState<'standard' | 'summary'>('summary');
    const [selectedJobForReview, setSelectedJobForReview] = useState<Job | null>(null);
    const [draggedJobId, setDraggedJobId] = useState<string | null>(null);
    const [dragOverColumn, setDragOverColumn] = useState<'arrivals' | 'allocated' | 'inProgress' | 'pendingQC' | 'invoicing' | 'handover' | null>(null);

    const vehiclesById = useMemo(() => new Map(vehicles.map(v => [v.id, v])), [vehicles]);
    const customersById = useMemo(() => new Map(customers.map(c => [c.id, c])), [customers]);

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

    const filteredJobs = useMemo(() => {
        let relevantJobs = jobs.filter(job => 
            (selectedEntityId === 'all' || job.entityId === selectedEntityId) && 
            job.status !== 'Archived' &&
            // Only show cancelled jobs if they are ready for collection
            (job.status !== 'Cancelled' || job.vehicleStatus === 'Awaiting Collection')
        );
        
        if (currentUser.role === 'Engineer' && currentUser.engineerId) {
            relevantJobs = relevantJobs.filter(job => 
                (job.segments || []).some(segment => segment.engineerId === currentUser.engineerId)
            );
        }

        if (searchTerm.trim()) {
            const lowerSearch = searchTerm.toLowerCase();
            relevantJobs = relevantJobs.filter(job => {
                const vehicle = vehiclesById.get(job.vehicleId);
                const customer = customersById.get(job.customerId);
                return (
                    job.description.toLowerCase().includes(lowerSearch) ||
                    (vehicle && vehicle.registration.toLowerCase().replace(/\s/g, '').includes(lowerSearch.replace(/\s/g, ''))) ||
                    (customer && getCustomerDisplayName(customer).toLowerCase().includes(lowerSearch))
                );
            });
        }
        return relevantJobs.sort((a, b) => (a.scheduledDate || '').localeCompare(b.scheduledDate || ''));
    }, [jobs, selectedEntityId, searchTerm, vehiclesById, customersById, currentUser]);

    const rampAlertJobs = useMemo(() => {
        return filteredJobs.filter(job => 
            (job.inspectionFindings || []).some(f => f.status === 'Pending Review' || f.status === 'Estimate Created')
        );
    }, [filteredJobs]);

    const { arrivals, allocated, inProgress, pendingQC, invoicing, handover } = useMemo(() => {
        const arrivals: Job[] = [];
        const allocated: Job[] = [];
        const inProgress: Job[] = [];
        const pendingQC: Job[] = [];
        const invoicing: Job[] = [];
        const handover: Job[] = [];
        const today = getRelativeDate(0);
        let filterEndDate = today;

        if (arrivalFilter === '7days') filterEndDate = getRelativeDate(6);
        if (arrivalFilter === '14days') filterEndDate = getRelativeDate(13);
        if (arrivalFilter === 'all') filterEndDate = '9999-12-31';

        filteredJobs.forEach(job => {
            if (job.vehicleStatus === 'Awaiting Arrival') {
                const isDue = (job.segments || []).some(s => s.date && s.date <= filterEndDate);
                if (isDue) {
                    arrivals.push(job);
                }
                return; 
            }

            if (job.vehicleStatus === 'Awaiting Collection' || job.status === 'Invoiced' || (job.vehicleStatus === 'On Site' && job.invoiceId)) {
                handover.push(job);
                return;
            }

            if (job.status === 'Pending QC') {
                pendingQC.push(job);
                return;
            }

            if (job.status === 'Complete' && !job.invoiceId) {
                invoicing.push(job);
                return;
            }

            if (job.status === 'In Progress' || job.status === 'Paused' || (job.segments || []).some(s => s.status === 'Paused')) {
                inProgress.push(job);
                return;
            }

            if (job.status === 'Allocated' || job.status === 'Unallocated') {
                allocated.push(job);
                return;
            }
        });
        
        return { arrivals, allocated, inProgress, pendingQC, invoicing, handover }; 
    }, [filteredJobs, arrivalFilter]);

    const actionRequiredInquiries = useMemo(() => {
        return inquiries.filter(inq => 
            inq.hasNewReply === true &&
            inq.status !== 'Closed' &&
            inq.linkedEstimateId &&
            !inq.linkedJobId &&
            (selectedEntityId === 'all' || inq.entityId === selectedEntityId || inq.assignedToEntityId === selectedEntityId)
        );
    }, [inquiries, selectedEntityId]);

    const handlePauseClick = (jobId: string, segmentId: string) => {
        setPauseData({ jobId, segmentId });
    };

    const handleConfirmPause = (reason: string) => {
        if (pauseData) {
            props.onPause(pauseData.jobId, pauseData.segmentId, reason);
            setPauseData(null);
        }
    };
    
    const handleDragStart = (e: React.DragEvent<HTMLDivElement>, jobId: string) => {
        setDraggedJobId(jobId);
        e.dataTransfer.setData('text/plain', jobId);
        e.dataTransfer.effectAllowed = 'move';
    };

    const handleDragEnd = () => {
        setDraggedJobId(null);
        setDragOverColumn(null);
    };

    const handleColumnDragOver = (
        e: React.DragEvent<HTMLDivElement>,
        columnId: 'arrivals' | 'allocated' | 'inProgress' | 'pendingQC' | 'invoicing' | 'handover'
    ) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dragOverColumn !== columnId) {
            setDragOverColumn(columnId);
        }
    };

    const handleColumnDragLeave = (
        e: React.DragEvent<HTMLDivElement>,
        columnId: 'arrivals' | 'allocated' | 'inProgress' | 'pendingQC' | 'invoicing' | 'handover'
    ) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node) && dragOverColumn === columnId) {
            setDragOverColumn(null);
        }
    };

    const handleColumnDrop = async (
        e: React.DragEvent<HTMLDivElement>,
        targetColumn: 'arrivals' | 'allocated' | 'inProgress' | 'pendingQC' | 'invoicing' | 'handover'
    ) => {
        e.preventDefault();
        const jobId = e.dataTransfer.getData('text/plain') || draggedJobId;
        setDraggedJobId(null);
        setDragOverColumn(null);

        if (!jobId) return;
        const job = jobs.find(j => j.id === jobId);
        if (!job) return;

        let updatedJob: Job = { ...job };
        const arrivedStatus =
            job.vehicleStatus === 'Awaiting Arrival' || job.vehicleStatus === 'Awaiting Collection'
                ? 'On Site'
                : (job.vehicleStatus || 'On Site');

        switch (targetColumn) {
            case 'arrivals':
                updatedJob = {
                    ...job,
                    vehicleStatus: 'Awaiting Arrival',
                    status:
                        job.status === 'In Progress' || job.status === 'Pending QC' || job.status === 'Complete'
                            ? 'Allocated'
                            : job.status,
                };
                break;
            case 'allocated':
                updatedJob = {
                    ...job,
                    vehicleStatus: arrivedStatus,
                    status: 'Allocated',
                    segments: (job.segments || []).map(seg =>
                        seg.status === 'Paused' || seg.status === 'In Progress'
                            ? { ...seg, status: 'Allocated' }
                            : seg
                    ),
                };
                break;
            case 'inProgress':
                updatedJob = {
                    ...job,
                    vehicleStatus: arrivedStatus,
                    status: 'In Progress',
                };
                break;
            case 'pendingQC':
                updatedJob = {
                    ...job,
                    vehicleStatus: 'On Site',
                    status: 'Pending QC',
                };
                break;
            case 'invoicing':
                updatedJob = {
                    ...job,
                    vehicleStatus: 'On Site',
                    status: 'Complete',
                };
                break;
            case 'handover':
                updatedJob = {
                    ...job,
                    vehicleStatus: 'Awaiting Collection',
                    status: job.invoiceId ? 'Invoiced' : 'Complete',
                };
                break;
        }

        await saveRecord('jobs', updatedJob);
    };

    const renderJobCard = (job: Job, highlight?: 'checkIn' | 'invoice' | 'collect') => {
        const commonProps = {
            job,
            vehicle: vehiclesById.get(job.vehicleId),
            customer: customersById.get(job.customerId),
            purchaseOrders,
            engineers,
            currentUser,
            ...props,
            onPause: handlePauseClick,
            onEdit: props.onEditJob,
            highlightAction: highlight,
            onOpenAssistant: handleOpenAssistant,
            storageLocations: storageLocations || [],
            onUpdateJob: (updatedJob: Job) => saveRecord('jobs', updatedJob),
        };

        const card = viewMode === 'summary'
            ? <SummaryJobCard {...commonProps} />
            : <ConciergeJobCard {...commonProps} />;

        return (
            <div
                key={job.id}
                draggable
                onDragStart={(e) => handleDragStart(e, job.id)}
                onDragEnd={handleDragEnd}
                className={`cursor-grab active:cursor-grabbing transition-opacity ${
                    draggedJobId === job.id ? 'opacity-40' : 'opacity-100'
                }`}
            >
                {card}
            </div>
        );
    };

    const arrivalsTitle = useMemo(() => {
        if (arrivalFilter === 'today') return "Due Today / Arrivals";
        if (arrivalFilter === '7days') return "Due 7 Days / Arrivals";
        if (arrivalFilter === '14days') return "Due 14 Days / Arrivals";
        return "All Pending Arrivals";
    }, [arrivalFilter]);

    return (
        <div className="w-full h-full flex flex-col p-2 sm:p-4 bg-gray-50">
            <header className="flex flex-col gap-3 mb-4 flex-shrink-0">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div className="flex items-center justify-between w-full sm:w-auto gap-4">
                        <h2 className="text-lg sm:text-xl font-bold text-gray-800">
                            {currentUser.role === 'Engineer' ? 'My Stream' : 'Service Stream'}
                        </h2>
                        
                        <div className="flex bg-gray-200 rounded-lg p-0.5 sm:p-1">
                            {(['standard', 'summary'] as const).map(mode => (
                                <button
                                    key={mode}
                                    onClick={() => setViewMode(mode)}
                                    className={`px-2 sm:px-4 py-1 text-[10px] sm:text-xs font-black uppercase tracking-widest rounded-md transition ${viewMode === mode ? 'bg-indigo-600 shadow text-white' : 'text-gray-600 hover:text-gray-800'}`}
                                >
                                    {mode}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
                        <div className="flex bg-gray-200 rounded-lg p-0.5 sm:p-1">
                            {(['today', '7days', '14days', 'all'] as const).map(opt => (
                                <button
                                    key={opt}
                                    onClick={() => setArrivalFilter(opt)}
                                    className={`px-2 sm:px-3 py-1 text-[10px] sm:text-xs font-semibold rounded-md transition ${arrivalFilter === opt ? 'bg-white shadow text-gray-800' : 'text-gray-600 hover:text-gray-800'}`}
                                >
                                    {opt === 'today' ? 'Today' : opt === '7days' ? '7D' : opt === '14days' ? '14D' : 'All'}
                                </button>
                            ))}
                        </div>
                        <div className="relative flex-grow sm:flex-grow-0">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" size={14}/>
                            <input 
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                                placeholder="Search..."
                                className="w-full sm:w-48 md:w-64 p-1.5 pl-8 border rounded-lg text-xs sm:text-sm"
                            />
                            {searchTerm && (
                                <button onClick={() => setSearchTerm('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                                    <X size={14}/>
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </header>
            
            {/* Sticky Action-Forcing Ramp Findings Alert Banner */}
            {rampAlertJobs.length > 0 && (
                <div className="bg-gradient-to-r from-rose-600 via-rose-700 to-rose-900 text-white px-4 py-3 rounded-xl shadow-lg border border-rose-500 mb-3 flex flex-wrap items-center justify-between gap-3 animate-pulse shrink-0">
                    <div className="flex items-center gap-2.5">
                        <span className="p-2 bg-white text-rose-700 rounded-lg shadow-sm font-black text-sm flex items-center gap-1">
                            <AlertOctagon size={18} />
                            <span>URGENT LIFT FINDING</span>
                        </span>
                        <div>
                            <div className="font-black text-sm sm:text-base tracking-tight">
                                {rampAlertJobs.length} Vehicle{rampAlertJobs.length > 1 ? 's' : ''} on Lift Awaiting Action & Quote!
                            </div>
                            <p className="text-xs text-rose-100">
                                Engineers have reported safety recommendations that require immediate customer authorization while on the ramp.
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setSelectedJobForReview(rampAlertJobs[0])}
                            className="px-4 py-2 bg-white text-rose-800 hover:bg-rose-50 font-black text-xs uppercase tracking-wider rounded-lg shadow-md transition cursor-pointer active:scale-95"
                        >
                            Review & Quote Now
                        </button>
                    </div>
                </div>
            )}

            <main className="flex-grow overflow-x-auto pb-2">
                <div className="flex gap-3 h-full min-w-full">
                    {/* Dedicated Ramp Alerts Column */}
                    {rampAlertJobs.length > 0 && (
                        <KanbanColumn title="🚨 Ramp Alerts (On Lift)" count={rampAlertJobs.length} colorClass="border-rose-600">
                            {rampAlertJobs.map(job => {
                                const vehicle = vehiclesById.get(job.vehicleId);
                                const customer = customersById.get(job.customerId);
                                const pendingFindings = (job.inspectionFindings || []).filter(f => f.status !== 'Completed');
                                return (
                                    <div 
                                        key={job.id}
                                        onClick={() => setSelectedJobForReview(job)}
                                        className="bg-rose-50/90 border-2 border-rose-300 rounded-xl p-3 shadow-md hover:shadow-lg transition cursor-pointer flex flex-col gap-2"
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-rose-600 text-white animate-pulse">
                                                On Lift • {pendingFindings.length} Finding{pendingFindings.length > 1 ? 's' : ''}
                                            </span>
                                            <span className="font-mono text-xs font-bold text-gray-500">#{job.id}</span>
                                        </div>

                                        <div className="flex items-center justify-between">
                                            <span className="font-mono bg-yellow-400 text-black px-2 py-0.5 rounded font-black text-xs tracking-wider">
                                                {vehicle?.registration || 'NO REG'}
                                            </span>
                                            <span className="text-xs font-bold text-gray-700 truncate max-w-[120px]">
                                                {vehicle?.make} {vehicle?.model}
                                            </span>
                                        </div>

                                        <div className="space-y-1 bg-white p-2 rounded-lg border border-rose-200">
                                            {pendingFindings.slice(0, 2).map((f) => (
                                                <div key={f.id} className="text-xs font-semibold text-gray-800 flex items-center gap-1.5 truncate">
                                                    <span>{f.severity === 'urgent' ? '🔴' : '🟡'}</span>
                                                    <span className="font-bold">{f.category}:</span>
                                                    <span className="truncate text-gray-600">{f.itemLabel}</span>
                                                </div>
                                            ))}
                                            {pendingFindings.length > 2 && (
                                                <div className="text-[10px] text-rose-600 font-bold">
                                                    + {pendingFindings.length - 2} more finding(s)
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex items-center justify-between pt-1 text-xs">
                                            <span className="text-[11px] text-gray-500 font-medium">
                                                {customer ? getCustomerDisplayName(customer) : 'Customer'}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={(e) => { e.stopPropagation(); setSelectedJobForReview(job); }}
                                                className="px-2.5 py-1 bg-rose-600 text-white rounded-md text-[11px] font-bold uppercase hover:bg-rose-700 transition"
                                            >
                                                Review & Quote
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </KanbanColumn>
                    )}

                    {actionRequiredInquiries.length > 0 && (
                        <KanbanColumn title="Action Required" count={actionRequiredInquiries.length} colorClass="border-red-500">
                            {actionRequiredInquiries.map(inq => {
                                const customer = customersById.get(inq.linkedCustomerId || '');
                                const vehicle = vehiclesById.get(inq.linkedVehicleId || '');
                                const estimate = estimates.find(e => e.id === inq.linkedEstimateId);
                                const estimateVehicle = estimate?.vehicleId ? vehiclesById.get(estimate.vehicleId) : null;
                                const regNo = vehicle?.registration || inq.vehicleRegistration || estimateVehicle?.registration || (estimate as any)?.vehicleRegistration;
                                return (
                                    <div 
                                        key={inq.id} 
                                        onClick={() => {
                                            if (props.onOpenInquiry) {
                                                props.onOpenInquiry(inq);
                                            }
                                        }}
                                        className="bg-red-50 border border-red-200 rounded-lg p-3 shadow-sm cursor-pointer hover:bg-red-100 transition"
                                    >
                                        <div className="flex justify-between items-start mb-2">
                                            <span className="text-xs font-bold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">New Reply</span>
                                            <span className="text-[10px] text-gray-500">{formatDate(new Date(inq.createdAt))}</span>
                                        </div>
                                        <div className="font-bold text-sm text-gray-800 mb-1 flex items-center justify-between gap-1">
                                            <span className="truncate">{customer ? getCustomerDisplayName(customer) : inq.fromName}</span>
                                            {regNo && (
                                                <span className="text-xs font-bold text-blue-800 bg-blue-100 px-1.5 py-0.5 rounded inline-flex items-center gap-1 font-mono shrink-0 border border-blue-200" title={`Vehicle Reg: ${regNo}`}>
                                                    <Car size={10} className="shrink-0 text-blue-600"/>
                                                    <span>{regNo}</span>
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-xs text-gray-600 line-clamp-2 italic mb-2">"{inq.message || inq.actionNotes}"</div>
                                        {estimate && (
                                            <div className="text-xs font-medium text-indigo-600 bg-indigo-50 px-2 py-1 rounded inline-block">
                                                Estimate #{estimate.estimateNumber || estimate.id.substring(0,6)}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </KanbanColumn>
                    )}
                    <KanbanColumn
                        title={arrivalsTitle}
                        count={arrivals.length}
                        colorClass="border-blue-400"
                        isDropTarget={dragOverColumn === 'arrivals'}
                        onDragOver={(e) => handleColumnDragOver(e, 'arrivals')}
                        onDragLeave={(e) => handleColumnDragLeave(e, 'arrivals')}
                        onDrop={(e) => handleColumnDrop(e, 'arrivals')}
                    >
                        {arrivals.length > 0 ? arrivals.map(j => renderJobCard(j, 'checkIn')) : <p className="text-center text-gray-400 py-4 text-xs">No pending arrivals.</p>}
                    </KanbanColumn>
                    <KanbanColumn
                        title="Allocated / Unallocated"
                        count={allocated.length}
                        colorClass="border-cyan-400"
                        isDropTarget={dragOverColumn === 'allocated'}
                        onDragOver={(e) => handleColumnDragOver(e, 'allocated')}
                        onDragLeave={(e) => handleColumnDragLeave(e, 'allocated')}
                        onDrop={(e) => handleColumnDrop(e, 'allocated')}
                    >
                        {allocated.map(j => renderJobCard(j))}
                    </KanbanColumn>
                    <KanbanColumn
                        title="In Progress"
                        count={inProgress.length}
                        colorClass="border-yellow-400"
                        isDropTarget={dragOverColumn === 'inProgress'}
                        onDragOver={(e) => handleColumnDragOver(e, 'inProgress')}
                        onDragLeave={(e) => handleColumnDragLeave(e, 'inProgress')}
                        onDrop={(e) => handleColumnDrop(e, 'inProgress')}
                    >
                        {inProgress.map(j => renderJobCard(j))}
                    </KanbanColumn>
                    <KanbanColumn
                        title="Pending QC"
                        count={pendingQC.length}
                        colorClass="border-orange-400"
                        isDropTarget={dragOverColumn === 'pendingQC'}
                        onDragOver={(e) => handleColumnDragOver(e, 'pendingQC')}
                        onDragLeave={(e) => handleColumnDragLeave(e, 'pendingQC')}
                        onDrop={(e) => handleColumnDrop(e, 'pendingQC')}
                    >
                        {pendingQC.map(j => renderJobCard(j))}
                    </KanbanColumn>
                    <KanbanColumn
                        title="Ready to Invoice"
                        count={invoicing.length}
                        colorClass="border-indigo-500"
                        isDropTarget={dragOverColumn === 'invoicing'}
                        onDragOver={(e) => handleColumnDragOver(e, 'invoicing')}
                        onDragLeave={(e) => handleColumnDragLeave(e, 'invoicing')}
                        onDrop={(e) => handleColumnDrop(e, 'invoicing')}
                    >
                         {invoicing.length > 0 ? invoicing.map(j => renderJobCard(j, 'invoice')) : <p className="text-center text-gray-400 py-4 text-xs">No jobs awaiting invoice.</p>}
                    </KanbanColumn>
                    <KanbanColumn
                        title="Ready for Collection"
                        count={handover.length}
                        colorClass="border-green-500"
                        isDropTarget={dragOverColumn === 'handover'}
                        onDragOver={(e) => handleColumnDragOver(e, 'handover')}
                        onDragLeave={(e) => handleColumnDragLeave(e, 'handover')}
                        onDrop={(e) => handleColumnDrop(e, 'handover')}
                    >
                         {handover.length > 0 ? handover.map(j => renderJobCard(j, 'collect')) : <p className="text-center text-gray-400 py-4 text-xs">No vehicles ready for collection.</p>}
                    </KanbanColumn>
                </div>
            </main>
            {pauseData && (
                <PauseReasonModal
                    isOpen={!!pauseData}
                    onClose={() => setPauseData(null)}
                    onConfirm={handleConfirmPause}
                />
            )}
            <LiveAssistant 
                isOpen={!!assistantJobId} 
                onClose={handleCloseAssistant} 
                jobId={assistantJobId} 
                onAddNote={handleAddNoteFromAssistant} 
            />
            {selectedJobForReview && (
                <FindingReviewModal
                    isOpen={!!selectedJobForReview}
                    onClose={() => setSelectedJobForReview(null)}
                    job={selectedJobForReview}
                    vehicle={vehiclesById.get(selectedJobForReview.vehicleId)}
                    customer={customersById.get(selectedJobForReview.customerId)}
                    onSaveJob={async (updatedJob) => { await saveRecord('jobs', updatedJob); }}
                    onCreateEstimateFromFinding={props.onRaiseEstimateForFinding}
                    onCreateEstimateFromAllFindings={props.onRaiseEstimateFromAllFindings}
                />
            )}
        </div>
    );
};
export default ConciergeView;
