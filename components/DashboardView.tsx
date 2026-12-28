import React, { useMemo, useEffect } from 'react';
import * as T from '../types';
import { useApp } from '../core/state/AppContext';
import { useData } from '../core/state/DataContext';
import { getRelativeDate, formatReadableDate } from '../core/utils/dateUtils';
import { getCustomerDisplayName } from '../core/utils/customerUtils';
import { SummaryJobCard } from './shared/SummaryJobCard';
import { applyStorageRateToJob } from '../core/utils/jobUtils';
import AsyncImage from './AsyncImage';
import { 
    X, Key, LayoutGrid, BarChart, Users, FileText, Briefcase, Car, 
    CalendarCheck, CheckCircle, Clock, LogIn, PlayCircle, PauseCircle, 
    Tag, MessageSquare, Wrench, UserCheck, AlertCircle, Play, 
    ClipboardCheck, Wand2, Camera, Printer, ShoppingCart, GitPullRequest, 
    Archive, Truck, Phone, CalendarDays, Building, Sparkles, ArrowRight 
} from 'lucide-react';
import { useReactToPrint } from 'react-to-print';
import { PrintableOnSiteList } from './PrintableOnSiteList';
import DirectorsDashboard from './DirectorsDashboard';

// Main Dashboard Component Props
interface DashboardViewProps {
    onEditJob: (jobId: string, initialTab?: string) => void;
    onCheckIn: (jobId: string) => void;
    onStartWork: (jobId: string, segmentId: string) => void;
    onPause: (jobId: string, segmentId: string, reason: string) => void;
    onRestartWork: (jobId: string, segmentId: string) => void;
    onEngineerComplete: (job: T.Job, segmentId: string) => void;
    onOpenInquiry: (inquiry: Partial<T.Inquiry>) => void;
    onOpenAssistant: (jobId: string) => void;
}

const StatCard: React.FC<{ title: string; value: string | number; icon: React.ElementType; colorClass: string; onClick?: () => void }> = ({ title, value, icon: Icon, colorClass, onClick }) => (
    <div 
        className={`bg-white p-4 rounded-xl shadow-md flex items-center gap-4 animate-fade-in-up ${onClick ? 'cursor-pointer hover:shadow-lg transition-all duration-200 hover:-translate-y-1' : ''}`}
        onClick={onClick}
    >
        <div className={`p-3 rounded-lg ${colorClass}`}>
            <Icon size={24} className="text-white" />
        </div>
        <div>
            <p className="text-gray-500 font-medium text-sm">{title}</p>
            <p className="text-gray-800 font-bold text-2xl">{value}</p>
        </div>
    </div>
);

const ActionButton: React.FC<{ title: string; icon: React.ElementType; onClick: () => void }> = ({ title, icon: Icon, onClick }) => (
    <button onClick={onClick} className="p-4 bg-white rounded-xl shadow-md flex flex-col items-center justify-center gap-2 text-center hover:shadow-lg transition-all duration-200 hover:-translate-y-1 border hover:border-indigo-200">
        <Icon size={28} className="text-indigo-600" />
        <span className="font-semibold text-gray-700">{title}</span>
    </button>
);

const SummaryMetrics: React.FC<{
    jobs: T.Job[];
    selectedEntityId: string;
    today: string;
    setCurrentView: (view: string) => void;
    storageBookings: T.StorageBooking[];
    onOpenPausedJobs?: () => void;
}> = ({ jobs, selectedEntityId, today, setCurrentView, storageBookings, onOpenPausedJobs }) => {
    const stats = useMemo(() => {
        const activeJobs = jobs.filter(j => (selectedEntityId === 'all' || j.entityId === selectedEntityId) && j.status !== 'Cancelled' && j.status !== 'Archived');
        const jobsToday = activeJobs.flatMap(j => j.segments || []).filter(s => s.date === today && s.allocatedLift).length;
        const jobsOnSite = activeJobs.filter(j => j.vehicleStatus === 'On Site').length;
        const jobsOffSite = activeJobs.filter(j => j.vehicleStatus === 'Off-Site (Partner)').length;
        const vehiclesOnSiteJobs = jobsOnSite + jobsOffSite;
        
        // Add active storage bookings
        const activeStorageCount = storageBookings.filter(b => !b.endDate && (selectedEntityId === 'all' || b.entityId === selectedEntityId || selectedEntityId === 'ent_storage')).length;
        
        const vehiclesOnSite = vehiclesOnSiteJobs + activeStorageCount;
        const pendingQC = activeJobs.filter(j => j.status === 'Pending QC').length;
        const pausedJobs = activeJobs.filter(j =>
            j.status !== 'Invoiced' &&
            j.status !== 'Closed' &&
            (j.status === 'Paused' || (j.segments || []).some(s => s.status === 'Paused'))
        ).length;
        const unallocatedJobs = activeJobs.filter(j => (j.segments || []).some(s => s.status === 'Unallocated')).length;
        return { jobsToday, vehiclesOnSite, pendingQC, pausedJobs, unallocatedJobs };
    }, [jobs, selectedEntityId, today, storageBookings]);

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6 shrink-0">
            <StatCard title="Jobs Today" value={stats.jobsToday} icon={CalendarCheck} colorClass="bg-blue-500" onClick={() => setCurrentView('dispatch')} />
            <StatCard title="Vehicles Checked In" value={stats.vehiclesOnSite} icon={Car} colorClass="bg-green-500" onClick={() => setCurrentView('concierge')} />
            <StatCard title="Pending QC" value={stats.pendingQC} icon={ClipboardCheck} colorClass="bg-orange-500" onClick={() => setCurrentView('concierge')} />
            <StatCard title="Paused Jobs" value={stats.pausedJobs} icon={PauseCircle} colorClass="bg-amber-500" onClick={onOpenPausedJobs || (() => setCurrentView('workflow'))} />
            <StatCard title="Unallocated Jobs" value={stats.unallocatedJobs} icon={AlertCircle} colorClass="bg-red-500" onClick={() => setCurrentView('dispatch')} />
        </div>
    );
};

const OnSiteByDivisionCard: React.FC<{ 
    jobs: T.Job[]; 
    businessEntities: T.BusinessEntity[];
    storageBookings: T.StorageBooking[];
    onSelectDivision: (entityId: string, entityName: string) => void;
}> = ({ jobs, businessEntities, storageBookings, onSelectDivision }) => {
    const data = useMemo(() => {
        const counts: Record<string, { count: number, id: string }> = {};
        jobs.forEach(job => {
            if (job.vehicleStatus === 'On Site' && job.status !== 'Cancelled' && job.status !== 'Archived') {
                const entityId = job.entityId || 'unknown';
                if (!counts[entityId]) counts[entityId] = { count: 0, id: entityId };
                counts[entityId].count++;
            }
        });

        // Add storage bookings to counts
        storageBookings.forEach(b => {
            if (!b.endDate) {
                const entityId = b.entityId || 'ent_storage';
                if (!counts[entityId]) counts[entityId] = { count: 0, id: entityId };
                counts[entityId].count++;
            }
        });

        return Object.values(counts).map(item => ({
            id: item.id,
            name: businessEntities.find(e => e.id === item.id)?.name || 'Unknown Division',
            count: item.count,
            color: businessEntities.find(e => e.id === item.id)?.color || '#6366f1'
        })).sort((a, b) => b.count - a.count);
    }, [jobs, businessEntities]);

    return (
        <Widget title="Vehicles Checked In by Division" icon={LayoutGrid}>
            <div className="space-y-4">
                {data.length > 0 ? data.map((item, idx) => (
                    <div key={idx} className="flex flex-col gap-1.5">
                        <div className="flex justify-between items-center text-sm">
                            <span className="font-bold text-gray-700">{item.name}</span>
                            <button 
                                onClick={() => onSelectDivision(item.id, item.name)}
                                className="font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-100 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                            >
                                {item.count}
                            </button>
                        </div>
                        <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                            <div 
                                className="h-full rounded-full transition-all duration-1000 ease-out" 
                                style={{ 
                                    width: `${(item.count / Math.max(...data.map(d => d.count))) * 100}%`,
                                    backgroundColor: item.color 
                                }}
                            />
                        </div>
                    </div>
                )) : <p className="text-sm text-gray-500 text-center py-8">No vehicles currently on site.</p>}
            </div>
        </Widget>
    );
};

const VehiclesOnSiteModal: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    entityName: string;
    jobs: T.Job[];
    storageBookings: T.StorageBooking[];
    vehicles: T.Vehicle[];
    onEditJob: (jobId: string) => void;
}> = ({ isOpen, onClose, entityName, jobs, storageBookings, vehicles, onEditJob }) => {
    const printRef = React.useRef<HTMLDivElement>(null);
    const handlePrint = useReactToPrint({
        contentRef: printRef,
        documentTitle: `OnSite_Vehicles_${entityName}_${new Date().toISOString().split('T')[0]}`,
    });

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden animate-fade-in-up">
                <header className="p-4 border-b flex justify-between items-center bg-gray-50">
                    <div className="flex items-center gap-4">
                        <div className="p-2 bg-green-500 rounded-lg text-white">
                            <Car size={20} />
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-gray-900 leading-tight">Vehicles Checked In (On Site &amp; Off-Site)</h2>
                            <p className="text-sm text-indigo-600 font-bold">{entityName}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button 
                            onClick={() => handlePrint()}
                            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 mr-2"
                        >
                            <Printer size={18} />
                            <span>Print List</span>
                        </button>
                        <button onClick={onClose} className="p-2 hover:bg-gray-200 rounded-full transition-colors">
                            <X size={24} className="text-gray-500" />
                        </button>
                    </div>
                </header>
                <div className="flex-grow overflow-y-auto p-4">
                    <div className="grid grid-cols-1 gap-3">
                        {jobs.map(job => {
                            const vehicle = vehicles.find(v => v.id === job.vehicleId);
                            return (
                                <div key={job.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-xl border border-gray-100 hover:border-indigo-200 transition-all shadow-sm">
                                    <div className="flex items-center gap-4">
                                        <div 
                                            className="bg-white px-3 py-1.5 rounded-lg border-2 border-gray-900 shadow-sm cursor-pointer hover:bg-gray-900 hover:text-white transition-all group"
                                            onClick={() => { onEditJob(job.id); onClose(); }}
                                            title="Click to view job details"
                                        >
                                            <span className="font-black text-lg tracking-wider group-hover:text-white">{vehicle?.registration || 'UNKNOWN'}</span>
                                        </div>
                                        <div>
                                            <p className="text-xs text-gray-500 font-bold uppercase tracking-tight">{vehicle?.make} {vehicle?.model}</p>
                                            <div className="flex items-center gap-2">
                                                <p className="text-sm font-medium text-gray-700">Job #{job.id}</p>
                                                {job.vehicleStatus === 'Off-Site (Partner)' && (
                                                    <span className="bg-amber-500 text-white text-[10px] px-1.5 py-0.5 rounded font-black uppercase tracking-widest">Off-Site</span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex flex-col items-end gap-1">
                                        <div className="flex items-center gap-2 bg-amber-100 text-amber-900 px-3 py-1 rounded-lg border border-amber-200">
                                            <Key size={16} />
                                            <span className="font-black text-lg">{job.keyNumber || 'N/A'}</span>
                                        </div>
                                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Key Cabinet No.</span>
                                    </div>
                                </div>
                            );
                        })}
                        {storageBookings.filter(b => !b.endDate && (entityName === 'All' || entityName === 'Storage' || entityName.toLowerCase().includes('storage'))).map(booking => {
                             const vehicle = vehicles.find(v => v.id === booking.vehicleId);
                             return (
                                <div key={booking.id} className="flex items-center justify-between p-4 bg-indigo-50/50 rounded-xl border border-indigo-100 hover:border-indigo-300 transition-all shadow-sm">
                                    <div className="flex items-center gap-4">
                                        <div className="bg-white px-3 py-1.5 rounded-lg border-2 border-indigo-900 shadow-sm">
                                            <span className="font-black text-lg tracking-wider text-indigo-900">{vehicle?.registration || 'UNKNOWN'}</span>
                                        </div>
                                        <div>
                                            <p className="text-xs text-indigo-500 font-bold uppercase tracking-tight">{vehicle?.make} {vehicle?.model}</p>
                                            <p className="text-sm font-black text-indigo-700">VEHICLE STORAGE</p>
                                        </div>
                                    </div>
                                    <div className="flex flex-col items-end gap-1">
                                        <div className="flex items-center gap-2 bg-amber-100 text-amber-900 px-3 py-1 rounded-lg border border-amber-200">
                                            <Key size={16} />
                                            <span className="font-black text-lg">{booking.keyNumber || 'N/A'}</span>
                                        </div>
                                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Key Cabinet No.</span>
                                    </div>
                                </div>
                             );
                        })}
                    </div>
                </div>
                <footer className="p-4 border-t bg-gray-50 text-center">
                    <p className="text-xs text-gray-500 font-medium italic">Showing vehicles marked as 'On Site' or 'Off-Site (Partner)' for this division.</p>
                </footer>
            </div>

            {/* Hidden printable component */}
            <div className="hidden">
                <div ref={printRef}>
                    <PrintableOnSiteList 
                        entityName={entityName}
                        jobs={jobs}
                        storageBookings={storageBookings}
                        vehicles={vehicles}
                    />
                </div>
            </div>
        </div>
    );
};

const Widget: React.FC<{ title: string; icon: React.ElementType; children: React.ReactNode; }> = ({ title, icon: Icon, children }) => (
    <div className="bg-white rounded-xl shadow-md flex flex-col h-full min-h-0 animate-fade-in-up">
        <h3 className="text-lg font-bold p-4 flex items-center gap-2 text-gray-800 border-b shrink-0">
            <Icon size={20} className="text-indigo-600" /> {title}
        </h3>
        <div className="flex-1 min-h-0 p-4 overflow-y-auto max-h-[60vh] lg:max-h-none">
            {children}
        </div>
    </div>
);

// --- Role-Specific Dashboards ---

const PausedJobsModal: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    jobs: T.Job[];
    vehicles: T.Vehicle[];
    customers: T.Customer[];
    engineers: T.Engineer[];
    onEditJob: (jobId: string) => void;
}> = ({ isOpen, onClose, jobs, vehicles, customers, engineers, onEditJob }) => {
    if (!isOpen) return null;

    const vehiclesById = new Map(vehicles.map(v => [v.id, v]));
    const customersById = new Map(customers.map(c => [c.id, c]));
    const engineersById = new Map(engineers.map(e => [e.id, e]));

    return (
        <div className="fixed inset-0 bg-gray-900 bg-opacity-75 z-[75] flex justify-center items-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden animate-fade-in-up">
                <div className="flex justify-between items-center p-5 border-b bg-amber-50/70">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-amber-500 rounded-xl text-white shadow-sm">
                            <PauseCircle size={22} />
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-gray-900 leading-tight">Paused Jobs ({jobs.length})</h2>
                            <p className="text-xs text-amber-800 font-medium">Review why workshop jobs are currently on hold</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-amber-100 rounded-full text-gray-500 hover:text-gray-800 transition-colors">
                        <X size={22} />
                    </button>
                </div>

                <div className="p-5 overflow-y-auto flex-1">
                    {jobs.length === 0 ? (
                        <div className="text-center py-12 text-gray-500">
                            <CheckCircle size={36} className="mx-auto mb-2 text-emerald-500" />
                            <p className="font-semibold">No paused jobs right now.</p>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {jobs.map(job => {
                                const vehicle = vehiclesById.get(job.vehicleId);
                                const customer = customersById.get(job.customerId);
                                const pausedSegments = (job.segments || []).filter(s => s.status === 'Paused');
                                const engineerNames = Array.from(new Set(
                                    pausedSegments
                                        .map(s => (s.engineerId ? engineersById.get(s.engineerId)?.name : null))
                                        .filter(Boolean)
                                )).join(', ');
                                const segReasons = pausedSegments
                                    .map(s => s.pauseReason)
                                    .filter(Boolean)
                                    .join(' • ');
                                const reasonText = segReasons || (job as any).pauseReason || job.notes?.trim() || 'No pause reason recorded';

                                return (
                                    <div
                                        key={job.id}
                                        onClick={() => { onClose(); onEditJob(job.id); }}
                                        className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 hover:bg-amber-50 hover:border-amber-400 cursor-pointer transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                    >
                                        <div className="space-y-1 min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="font-mono text-xs font-bold bg-white px-2 py-0.5 rounded border border-amber-200 text-gray-700">#{job.id}</span>
                                                {vehicle?.registration && (
                                                    <span className="font-mono text-xs font-black bg-yellow-300 text-gray-900 border border-gray-900 px-1.5 py-0.5 rounded">
                                                        {vehicle.registration}
                                                    </span>
                                                )}
                                                <span className="font-bold text-gray-900 text-sm truncate">{job.description}</span>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
                                                {vehicle && <span>{vehicle.make} {vehicle.model}</span>}
                                                {customer && <span>Customer: <strong>{getCustomerDisplayName(customer)}</strong></span>}
                                                {engineerNames && <span>Tech: <strong>{engineerNames}</strong></span>}
                                                {job.partsStatus && (
                                                    <span className="px-2 py-0.5 rounded bg-white border border-gray-200 font-semibold text-[11px]">
                                                        Parts: {job.partsStatus}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-amber-950 bg-white/80 px-2.5 py-1.5 rounded-lg border border-amber-200/80 mt-1">
                                                <strong className="text-amber-800">Reason / Notes:</strong> {reasonText}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); onClose(); onEditJob(job.id); }}
                                            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg whitespace-nowrap self-start sm:self-center shadow-sm"
                                        >
                                            Open Job
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

const AdminDispatcherDashboard: React.FC<DashboardViewProps & { onSelectDivision: (id: string, name: string) => void; onOpenPausedJobs: () => void }> = ({ onEditJob, onCheckIn, onStartWork, onPause, onRestartWork, onEngineerComplete, onOpenInquiry, onOpenAssistant, onSelectDivision, onOpenPausedJobs }) => {
    const { jobs, inquiries, vehicles, customers, roles, engineers, purchaseOrders, storageLocations, storageBookings, saveRecord, businessEntities } = useData();
    const { selectedEntityId, setCurrentView, currentUser } = useApp();
    const today = getRelativeDate(0);

    const stats = useMemo(() => {
        const entityJobs = jobs.filter(j => j.entityId === selectedEntityId && j.status !== 'Cancelled' && j.status !== 'Archived');
        const jobsToday = entityJobs.flatMap(j => j.segments || []).filter(s => s.date === today && s.allocatedLift).length;
        const vehiclesOnSite = entityJobs.filter(j => j.vehicleStatus === 'On Site').length;
        const pendingQC = entityJobs.filter(j => j.status === 'Pending QC').length;
        const unallocatedJobs = entityJobs.filter(j => (j.segments || []).some(s => s.status === 'Unallocated')).length;
        return { jobsToday, vehiclesOnSite, pendingQC, unallocatedJobs };
    }, [jobs, selectedEntityId, today]);

    const escalatedInquiries = useMemo(() => {
        return inquiries.filter(i => 
            (i.isUrgent) && 
            (selectedEntityId === 'all' || i.entityId === selectedEntityId)
        ).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }, [inquiries, selectedEntityId]);

    const unallocatedJobList = useMemo(() => {
        return jobs.filter(j => (selectedEntityId === 'all' || j.entityId === selectedEntityId) && j.status !== 'Cancelled' && j.status !== 'Archived' && (j.segments || []).some(s => s.status === 'Unallocated'));
    }, [jobs, selectedEntityId]);
    
    const userRoleDef = roles.find(r => r.name === currentUser.role);
    const effectiveAllowedViews = currentUser.allowedViews || userRoleDef?.defaultAllowedViews || [];

    const quickActions: { id: T.ViewType, label: string, icon: React.ElementType }[] = [
        { id: 'dispatch', label: 'Dispatch', icon: CalendarCheck },
        { id: 'concierge', label: 'Service Stream', icon: Wrench },
        { id: 'inquiries', label: 'Enquiries', icon: MessageSquare },
    ];

    const allowedActions = quickActions.filter(action => 
        currentUser.role === 'Admin' || currentUser.role === 'Super Admin' || Boolean(currentUser.isSuperAdmin) || effectiveAllowedViews.includes(action.id)
    );

    return (
        <div className="space-y-6 lg:space-y-0 lg:flex lg:flex-col lg:gap-6 lg:h-full">
            <SummaryMetrics jobs={jobs} selectedEntityId={selectedEntityId} today={today} setCurrentView={setCurrentView} storageBookings={storageBookings} onOpenPausedJobs={onOpenPausedJobs} />

            <div className="shrink-0">
                <h3 className="text-lg font-bold text-gray-800 mb-3">Quick Actions</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                    {allowedActions.map(action => (
                        <ActionButton key={action.id} title={action.label} icon={action.icon} onClick={() => setCurrentView(action.id)} />
                    ))}
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:flex-1 lg:min-h-[260px]">
                <OnSiteByDivisionCard jobs={jobs} businessEntities={businessEntities} storageBookings={storageBookings} onSelectDivision={onSelectDivision} />
                <Widget title="Escalated / Urgent Enquiries" icon={MessageSquare}>
                    <div className="space-y-3">
                        {escalatedInquiries.length > 0 ? escalatedInquiries.map(inq => (
                             <div 
                                key={inq.id} 
                                className="p-3 bg-red-50 rounded-lg border border-red-200 cursor-pointer hover:bg-red-100 hover:border-red-400 group transition-all duration-200 shadow-sm hover:shadow-md" 
                                onClick={(e) => { e.stopPropagation(); onOpenInquiry(inq); }}
                                title="Click to view enquiry"
                             >
                                 <div className="flex justify-between items-start">
                                     <div>
                                        <p className="font-semibold text-sm text-red-900 group-hover:underline group-hover:text-red-700">{inq.fromName}</p>
                                        <p className="text-xs text-red-700">{inq.fromContact}</p>
                                     </div>
                                 </div>
                                 <p className="text-xs text-gray-600 truncate mt-2">{inq.message}</p>
                             </div>
                        )) : <p className="text-sm text-gray-500 text-center py-8">No escalated/urgent enquiries.</p>}
                    </div>
                </Widget>
                <Widget title="Unallocated Job Queue" icon={Clock}>
                    <div className="space-y-3">
                        {unallocatedJobList.length > 0 ? unallocatedJobList.map(job => (
                             <SummaryJobCard 
                                key={job.id}
                                job={job}
                                vehicle={vehicles.find(v => v.id === job.vehicleId)}
                                customer={customers.find(c => c.id === job.customerId)}
                                purchaseOrders={purchaseOrders}
                                engineers={engineers}
                                currentUser={currentUser}
                                onEdit={onEditJob}
                                onCheckIn={onCheckIn}
                                onOpenPurchaseOrder={() => {}}
                                onOpenAssistant={onOpenAssistant}
                                onStartWork={onStartWork}
                                onPause={onPause}
                                onRestart={onRestartWork}
                                onQcApprove={() => {}}
                                onEngineerComplete={onEngineerComplete}
                                storageLocations={storageLocations}
                                onUpdateJob={(updatedJob) => saveRecord('jobs', updatedJob)}
                             />
                        )) : <p className="text-sm text-gray-500 text-center py-8">No unallocated jobs.</p>}
                    </div>
                </Widget>
            </div>
        </div>
    );
};

const EngineerDashboard: React.FC<DashboardViewProps> = (props) => {
    const { onStartWork, onPause, onEngineerComplete, onEditJob, onOpenAssistant, onRestartWork, onCheckIn } = props;
    const { currentUser, setCurrentView, selectedEntityId } = useApp();
    const { jobs, vehicles, lifts, customers, purchaseOrders, engineers, storageLocations, storageBookings, saveRecord } = useData();
    const today = getRelativeDate(0);

    const myJobsToday = useMemo(() => {
        if (!currentUser.engineerId) return [];
        return jobs.filter(job => 
            (job.segments || []).some(seg => seg.engineerId === currentUser.engineerId && seg.date === today)
        ).sort((a, b) => {
            const segA = a.segments?.find(s => s.engineerId === currentUser.engineerId && s.date === today);
            const segB = b.segments?.find(s => s.engineerId === currentUser.engineerId && s.date === today);
            return (segA?.scheduledStartSegment || 99) - (segB?.scheduledStartSegment || 99);
        });
    }, [jobs, currentUser.engineerId, today]);
    
    return (
        <div className="space-y-6">
             <SummaryMetrics jobs={jobs} selectedEntityId={selectedEntityId || 'all'} today={today} setCurrentView={setCurrentView} storageBookings={storageBookings} />
             <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  <StatCard title="My Jobs Today" value={myJobsToday.length} icon={Wrench} colorClass="bg-indigo-500" onClick={() => setCurrentView('concierge')} />
            </div>
            <Widget title="My Jobs for Today" icon={CalendarCheck}>
                <div className="space-y-2">
                    {myJobsToday.length > 0 ? myJobsToday.map((job) => (
                        <SummaryJobCard 
                            key={job.id}
                            job={job}
                            vehicle={vehicles.find(v => v.id === job.vehicleId)}
                            customer={customers.find(c => c.id === job.customerId)}
                            purchaseOrders={purchaseOrders}
                            engineers={engineers}
                            currentUser={currentUser}
                            onEdit={onEditJob}
                            onCheckIn={onCheckIn}
                            onOpenPurchaseOrder={() => {}}
                            onOpenAssistant={onOpenAssistant}
                            onStartWork={onStartWork}
                            onPause={(jId, sId) => onPause(jId, sId, 'Paused from dashboard')}
                            onRestart={onRestartWork}
                            onQcApprove={() => {}}
                            onEngineerComplete={onEngineerComplete}
                            storageLocations={storageLocations}
                            onUpdateJob={(updatedJob) => saveRecord('jobs', updatedJob)}
                        />
                    )) : <p className="text-sm text-gray-500 text-center py-8">You have no jobs scheduled for today.</p>}
                </div>
            </Widget>
        </div>
    );
};

const SalesDashboard: React.FC<DashboardViewProps & { onSelectDivision: (id: string, name: string) => void }> = (props) => {
    const { onSelectDivision } = props;
    const { jobs, vehicles, customers, purchaseOrders, engineers, storageLocations, storageBookings, saveRecord, businessEntities } = useData();
    const { selectedEntityId, setCurrentView, currentUser } = useApp();
    const today = getRelativeDate(0);

    const jobsToday = useMemo(() => {
        return jobs.filter(j => 
            (selectedEntityId === 'all' || j.entityId === selectedEntityId) && 
            j.status !== 'Cancelled' &&
            j.status !== 'Archived' &&
            (j.segments || []).some(s => s.date === today)
        ).sort((a,b) => (a.scheduledDate || '').localeCompare(b.scheduledDate || ''));
    }, [jobs, selectedEntityId, today]);

    return (
        <div className="space-y-6 lg:space-y-0 lg:flex lg:flex-col lg:gap-6 lg:h-full">
            <SummaryMetrics jobs={jobs} selectedEntityId={selectedEntityId} today={today} setCurrentView={setCurrentView} storageBookings={storageBookings} />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:flex-1 lg:min-h-[260px]">
                <OnSiteByDivisionCard jobs={jobs} businessEntities={businessEntities} storageBookings={storageBookings} onSelectDivision={onSelectDivision} />
                <Widget title="Scheduled for Today" icon={CalendarCheck}>
                    <div className="space-y-2">
                        {jobsToday.length > 0 ? jobsToday.map(job => (
                             <SummaryJobCard 
                                key={job.id}
                                job={job}
                                vehicle={vehicles.find(v => v.id === job.vehicleId)}
                                customer={customers.find(c => c.id === job.customerId)}
                                purchaseOrders={purchaseOrders}
                                engineers={engineers}
                                currentUser={currentUser}
                                onEdit={props.onEditJob}
                                onCheckIn={props.onCheckIn}
                                onOpenPurchaseOrder={() => {}}
                                onOpenAssistant={props.onOpenAssistant}
                                onStartWork={props.onStartWork}
                                onPause={(jId, sId) => props.onPause(jId, sId, 'Paused from dashboard')}
                                onRestart={props.onRestartWork}
                                onQcApprove={() => {}}
                                onEngineerComplete={props.onEngineerComplete}
                                storageLocations={storageLocations}
                                onUpdateJob={(updatedJob) => saveRecord('jobs', updatedJob)}
                            />
                        )) : <p className="text-sm text-gray-500 text-center py-8">No jobs scheduled for today.</p>}
                    </div>
                </Widget>
                <Widget title="Quick Support" icon={Users}>
                    <div className="p-4 bg-indigo-50 rounded-xl border border-indigo-100 flex flex-col items-center justify-center text-center gap-4">
                        <Users size={48} className="text-indigo-400 opacity-50" />
                        <div>
                            <p className="font-bold text-indigo-900">Need help with a job?</p>
                            <p className="text-sm text-indigo-700">Use the context-aware assistant on any job card for technical info or service package details.</p>
                        </div>
                        <button onClick={() => setCurrentView('inquiries')} className="px-6 py-2 bg-indigo-600 text-white rounded-lg font-bold shadow-md hover:bg-indigo-700 transition">View Enquiries</button>
                    </div>
                </Widget>
            </div>
        </div>
    );
};

const ConciergeDashboard: React.FC<DashboardViewProps & { onSelectDivision: (id: string, name: string) => void }> = (props) => {
    const { onSelectDivision } = props;
    const { jobs, vehicles, customers, purchaseOrders, engineers, storageLocations, storageBookings, saveRecord, businessEntities } = useData();
    const { selectedEntityId, setCurrentView, currentUser } = useApp();
    const today = getRelativeDate(0);

    const arrivalsToday = useMemo(() => {
        return jobs.filter(j => 
            j.entityId === selectedEntityId && 
            j.vehicleStatus === 'Awaiting Arrival' && 
            (j.segments || []).some(s => s.date === today)
        );
    }, [jobs, selectedEntityId, today]);

    return (
        <div className="space-y-6 lg:space-y-0 lg:flex lg:flex-col lg:gap-6 lg:h-full">
            <SummaryMetrics jobs={jobs} selectedEntityId={selectedEntityId} today={today} setCurrentView={setCurrentView} storageBookings={storageBookings} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:flex-1 lg:min-h-[260px]">
                <OnSiteByDivisionCard jobs={jobs} businessEntities={businessEntities} storageBookings={storageBookings} onSelectDivision={onSelectDivision} />
                <Widget title="Today's Arrivals" icon={LogIn}>
                <div className="space-y-2">
                    {arrivalsToday.length > 0 ? arrivalsToday.map(job => (
                         <SummaryJobCard 
                            key={job.id}
                            job={job}
                            vehicle={vehicles.find(v => v.id === job.vehicleId)}
                            customer={customers.find(c => c.id === job.customerId)}
                            purchaseOrders={purchaseOrders}
                            engineers={engineers}
                            currentUser={currentUser}
                            onEdit={props.onEditJob}
                            onCheckIn={props.onCheckIn}
                            onOpenPurchaseOrder={() => {}}
                            onOpenAssistant={props.onOpenAssistant}
                            onStartWork={props.onStartWork}
                            onPause={(jId, sId) => props.onPause(jId, sId, 'Paused from dashboard')}
                            onRestart={props.onRestartWork}
                            onQcApprove={() => {}}
                            onEngineerComplete={props.onEngineerComplete}
                            highlightAction="checkIn"
                            storageLocations={storageLocations}
                            onUpdateJob={(updatedJob) => saveRecord('jobs', updatedJob)}
                        />
                    )) : <p className="text-sm text-gray-500 text-center py-8">No vehicles are awaiting arrival today.</p>}
                </div>
            </Widget>
            </div>
        </div>
    );
};

// DashboardView component continues below

const UniversalRoleDashboard: React.FC<DashboardViewProps & { onSelectDivision: (id: string, name: string) => void }> = (props) => {
    const { onSelectDivision } = props;
    const { jobs, vehicles, customers, purchaseOrders, engineers, storageLocations, storageBookings, saveRecord, businessEntities, roles } = useData();
    const { selectedEntityId, setCurrentView, currentUser } = useApp();
    const today = getRelativeDate(0);

    const userRoleDef = roles.find(r => r.name?.toLowerCase() === currentUser.role?.toLowerCase() || r.id === currentUser.role);
    const effectiveAllowedViews: T.ViewType[] = currentUser.allowedViews || userRoleDef?.defaultAllowedViews || [
        'concierge', 'workflow', 'jobs', 'inquiries'
    ];

    const VIEW_MODULES: { id: T.ViewType; label: string; description: string; icon: React.ElementType; color: string }[] = [
        { id: 'dispatch', label: 'Dispatch', description: 'Schedule workshop jobs and technician lifts', icon: CalendarCheck, color: 'bg-blue-600' },
        { id: 'workflow', label: 'Job Workflow', description: 'Real-time progress from arrival to completion', icon: GitPullRequest, color: 'bg-indigo-600' },
        { id: 'concierge', label: 'Service Stream', description: 'Vehicle check-ins, arrivals, and quality control', icon: Wrench, color: 'bg-emerald-600' },
        { id: 'jobs', label: 'Workshop Jobs', description: 'Active job cards, labor hours, and assignments', icon: Briefcase, color: 'bg-sky-600' },
        { id: 'estimates', label: 'Estimates', description: 'Customer quotes, service packages, and pricing', icon: FileText, color: 'bg-violet-600' },
        { id: 'invoices', label: 'Invoices', description: 'Billing, statements, and trade accounts', icon: FileText, color: 'bg-amber-600' },
        { id: 'purchaseOrders', label: 'Purchase Orders', description: 'Parts ordering, receipts, and suppliers', icon: ShoppingCart, color: 'bg-cyan-600' },
        { id: 'financials', label: 'Financial Reporting', description: 'Workshop performance, margins, and revenue', icon: BarChart, color: 'bg-teal-600' },
        { id: 'sales', label: 'Car Sales', description: 'Showroom vehicle stock, valuations, and deals', icon: Car, color: 'bg-rose-600' },
        { id: 'storage', label: 'Vehicle Storage', description: 'Secure storage units, check-ins, and agreements', icon: Archive, color: 'bg-purple-600' },
        { id: 'rentals', label: 'Rentals & Courtesy Cars', description: 'Fleet hire, courtesy cars, and agreements', icon: Truck, color: 'bg-orange-600' },
        { id: 'communications', label: 'Communications', description: 'Customer messaging, email notifications & SMS', icon: MessageSquare, color: 'bg-pink-600' },
        { id: 'inquiries', label: 'Enquiries', description: 'Inbound booking leads, quotes, and customer calls', icon: Phone, color: 'bg-blue-700' },
        { id: 'absence', label: 'Staff Absence', description: 'Holiday booking, team availability, and coverage', icon: CalendarDays, color: 'bg-lime-600' },
        { id: 'directors-dashboard', label: 'Executive Summary', description: 'Strategic metrics, financial baselines, and KPIs', icon: Building, color: 'bg-slate-700' },
    ];

    const userModules = VIEW_MODULES.filter(m => effectiveAllowedViews.includes(m.id));

    const activeJobsToday = useMemo(() => {
        return jobs.filter(j => 
            (selectedEntityId === 'all' || j.entityId === selectedEntityId) && 
            j.status !== 'Cancelled' &&
            j.status !== 'Archived' &&
            (j.segments || []).some(s => s.date === today)
        );
    }, [jobs, selectedEntityId, today]);

    return (
        <div className="space-y-6 lg:space-y-0 lg:flex lg:flex-col lg:gap-6 lg:h-full">
            <SummaryMetrics jobs={jobs} selectedEntityId={selectedEntityId || 'all'} today={today} setCurrentView={setCurrentView} storageBookings={storageBookings} />

            {/* Quick Navigation Launchpad */}
            {userModules.length > 0 && (
                <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 shrink-0">
                    <div className="flex justify-between items-center mb-4">
                        <div>
                            <h3 className="text-base font-bold text-gray-900">Your Workspace Modules</h3>
                            <p className="text-xs text-gray-500">Quick access to the tools and sections available for your role</p>
                        </div>
                        <span className="text-xs font-semibold px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-full border border-indigo-100">
                            Role: {currentUser.role || 'Team Member'}
                        </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                        {userModules.map(mod => (
                            <button
                                key={mod.id}
                                onClick={() => setCurrentView(mod.id)}
                                className="flex items-start p-4 rounded-xl border border-gray-200 hover:border-indigo-400 hover:shadow-md transition-all duration-200 bg-gray-50/50 hover:bg-white text-left group cursor-pointer"
                            >
                                <div className={`p-2.5 rounded-lg ${mod.color} text-white mr-3 group-hover:scale-105 transition-transform flex-shrink-0`}>
                                    <mod.icon size={20} />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h4 className="text-sm font-bold text-gray-800 group-hover:text-indigo-600 transition-colors flex items-center justify-between">
                                        <span className="truncate">{mod.label}</span>
                                        <ArrowRight size={14} className="opacity-0 group-hover:opacity-100 text-indigo-500 transition-opacity flex-shrink-0 ml-1" />
                                    </h4>
                                    <p className="text-xs text-gray-500 mt-0.5 line-clamp-2 leading-relaxed">{mod.description}</p>
                                </div>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* Workshop Overview & Support */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:flex-1 lg:min-h-[260px]">
                <OnSiteByDivisionCard jobs={jobs} businessEntities={businessEntities} storageBookings={storageBookings} onSelectDivision={onSelectDivision} />

                <Widget title="Scheduled Today" icon={CalendarCheck}>
                    <div className="space-y-2">
                        {activeJobsToday.length > 0 ? activeJobsToday.map(job => (
                            <SummaryJobCard 
                                key={job.id}
                                job={job}
                                vehicle={vehicles.find(v => v.id === job.vehicleId)}
                                customer={customers.find(c => c.id === job.customerId)}
                                purchaseOrders={purchaseOrders}
                                engineers={engineers}
                                currentUser={currentUser}
                                onEdit={props.onEditJob}
                                onCheckIn={props.onCheckIn}
                                onOpenPurchaseOrder={() => {}}
                                onOpenAssistant={props.onOpenAssistant}
                                onStartWork={props.onStartWork}
                                onPause={(jId, sId) => props.onPause(jId, sId, 'Paused from dashboard')}
                                onRestart={props.onRestartWork}
                                onQcApprove={() => {}}
                                onEngineerComplete={props.onEngineerComplete}
                                storageLocations={storageLocations}
                                onUpdateJob={(updatedJob) => saveRecord('jobs', updatedJob)}
                            />
                        )) : <p className="text-sm text-gray-500 text-center py-8">No jobs scheduled for today.</p>}
                    </div>
                </Widget>

                <Widget title="Assistance & Tools" icon={Sparkles}>
                    <div className="p-4 bg-gradient-to-br from-indigo-50 to-blue-50 rounded-xl border border-indigo-100 space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-indigo-600 text-white rounded-lg shadow-sm">
                                <Sparkles size={20} />
                            </div>
                            <div>
                                <h4 className="font-bold text-indigo-950 text-sm">Intelligent Assistant</h4>
                                <p className="text-xs text-indigo-700">Workshop & scheduling intelligence</p>
                            </div>
                        </div>
                        <p className="text-xs text-indigo-800/80 leading-relaxed">
                            Need help finding vehicle details, customer history, job statuses, or scheduling guidelines? Click below to launch the assistant anytime.
                        </p>
                        <div className="space-y-2 pt-1">
                            <button
                                onClick={() => props.onOpenAssistant('')}
                                className="w-full py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow transition flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                                <Sparkles size={14} /> Open AI Assistant
                            </button>
                            {effectiveAllowedViews.includes('inquiries') && (
                                <button
                                    onClick={() => setCurrentView('inquiries')}
                                    className="w-full py-2 px-3 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold rounded-lg shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                    <Phone size={14} /> View Customer Enquiries
                                </button>
                            )}
                        </div>
                    </div>
                </Widget>
            </div>
        </div>
    );
};

const DashboardView: React.FC<DashboardViewProps> = (props) => {
    const { currentUser, selectedEntityId, setCurrentView } = useApp();
    const { roles, forceRefresh, jobs, vehicles, storageBookings, customers, engineers } = useData();
    const [selectedDivision, setSelectedDivision] = React.useState<{ id: string, name: string } | null>(null);
    const [isPausedModalOpen, setIsPausedModalOpen] = React.useState(false);

    const pausedJobList = useMemo(() => {
        return jobs.filter(j =>
            (selectedEntityId === 'all' || j.entityId === selectedEntityId) &&
            j.status !== 'Cancelled' &&
            j.status !== 'Archived' &&
            j.status !== 'Invoiced' &&
            j.status !== 'Closed' &&
            (j.status === 'Paused' || (j.segments || []).some(s => s.status === 'Paused'))
        );
    }, [jobs, selectedEntityId]);
    
    const onSelectDivision = (id: string, name: string) => {
        setSelectedDivision({ id, name });
    };

    const divisionJobs = useMemo(() => {
        if (!selectedDivision) return [];
        return jobs.filter(j => 
            (selectedDivision.id === 'unknown' ? !j.entityId : j.entityId === selectedDivision.id) && 
            (j.vehicleStatus === 'On Site' || j.vehicleStatus === 'Off-Site (Partner)') &&
            j.status !== 'Cancelled' &&
            j.status !== 'Archived'
        );
    }, [jobs, selectedDivision]);

    // Sync relies on IndexedDB cache + DataContext TTL + explicit saveRecord/forceRefresh to avoid 30s full-collection polling costs.
    const today = getRelativeDate(0);

    const getGreeting = () => {
        const hour = new Date().getHours();
        if (hour < 12) return "Good morning";
        if (hour < 18) return "Good afternoon";
        return "Good evening";
    };

    const renderDashboardByRole = () => {
        // Determine the base role type for the current user
        const userRole = roles.find(r => 
            r.name?.toLowerCase() === currentUser.role?.toLowerCase() || 
            r.id === currentUser.role
        );
        
        // Check explicit Director role before baseRole (since role_director has baseRole: 'Admin' for permissions)
        const roleName = (currentUser.role || userRole?.name || '').toLowerCase().trim();
        const rawRole = (userRole?.baseRole || currentUser.role || userRole?.name || 'Dispatcher').toLowerCase().trim();

        if (roleName.includes('director') || rawRole.includes('director')) {
            return (
                <div className="space-y-6">
                    <SummaryMetrics jobs={jobs} selectedEntityId={selectedEntityId || 'all'} today={today} setCurrentView={setCurrentView} storageBookings={storageBookings} onOpenPausedJobs={() => setIsPausedModalOpen(true)} />
                    <DirectorsDashboard />
                </div>
            );
        }
        if (rawRole.includes('admin') || rawRole.includes('dispatch')) {
            return <AdminDispatcherDashboard {...props} onOpenInquiry={props.onOpenInquiry as any} onSelectDivision={onSelectDivision} onOpenPausedJobs={() => setIsPausedModalOpen(true)} />;
        }
        if (rawRole.includes('engineer') || rawRole.includes('technician') || rawRole.includes('mechanic')) {
            return <EngineerDashboard {...props} />;
        }
        if (rawRole.includes('sales')) {
            return <SalesDashboard {...props} onSelectDivision={onSelectDivision} />;
        }
        if (rawRole.includes('concierge')) {
            return <ConciergeDashboard {...props} onSelectDivision={onSelectDivision} />;
        }

        // For ALL other roles (and any custom roles), render the Universal Role Dashboard
        return <UniversalRoleDashboard {...props} onSelectDivision={onSelectDivision} />;
    };

    return (
        <div className="w-full h-full overflow-y-auto p-6 bg-gray-50 lg:flex lg:flex-col lg:overflow-hidden">
            <header className="mb-6 shrink-0">
                <h1 className="text-xl md:text-3xl font-bold text-gray-800">
                    <span className="md:hidden">Brookspeed</span>
                    <span className="hidden md:inline">{getGreeting()}, {currentUser.name}!</span>
                </h1>
                <p className="text-gray-500">{formatReadableDate(today)}</p>
            </header>
            <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
                {renderDashboardByRole()}
            </div>

            <VehiclesOnSiteModal 
                isOpen={!!selectedDivision}
                onClose={() => setSelectedDivision(null)}
                entityName={selectedDivision?.name || ''}
                jobs={divisionJobs}
                storageBookings={storageBookings}
                vehicles={vehicles}
                onEditJob={props.onEditJob}
            />

            <PausedJobsModal
                isOpen={isPausedModalOpen}
                onClose={() => setIsPausedModalOpen(false)}
                jobs={pausedJobList}
                vehicles={vehicles}
                customers={customers}
                engineers={engineers}
                onEditJob={props.onEditJob}
            />
        </div>
    );
};

export default DashboardView;