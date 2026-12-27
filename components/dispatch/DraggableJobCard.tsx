import React, { useMemo } from 'react';
import { Job, Vehicle, Customer, PurchaseOrder, User, VehicleStatus, Engineer } from '../../types';
import { Package as PackageIcon, PackageCheck, CheckCircle, ArrowRightCircle, Clock, Wrench, Edit, Wand2, LogIn, XCircle, Car, FileText, PauseCircle } from 'lucide-react';
import { getCustomerDisplayName } from '../../core/utils/customerUtils';
import { getPoStatusColor } from '../../core/utils/statusUtils';
import { useApp } from '../../core/state/AppContext';

import { JobHoverPopout } from '../shared/JobHoverPopout';
import { JobActionsMenu } from '../shared/JobActionsMenu';

import { getWheelbaseAlertInfo } from '../../core/utils/vehicleUtils';

export const DraggableJobCard: React.FC<{
    job: Job;
    vehicle?: Vehicle;
    customer?: Customer;
    purchaseOrders: PurchaseOrder[];
    onDragStart: (e: React.DragEvent<HTMLDivElement>, parentJobId: string, segmentId: string) => void;
    onDragEnd: (e: React.DragEvent<HTMLDivElement>) => void;
    onEdit: (jobId: string) => void;
    onCheckIn: (jobId: string) => void;
    onOpenPurchaseOrder: (po: PurchaseOrder) => void;
    currentUser: User;
    onOpenAssistant: (jobId: string) => void;
    engineers?: Engineer[];
    onStartWork?: (jobId: string, segmentId: string) => void;
    onPause?: (jobId: string, segmentId: string) => void;
    onRestart?: (jobId: string, segmentId: string) => void;
    onQcApprove?: (jobId: string) => void;
    onPassToSales?: (jobId: string) => void;
    onCreateInvoice?: (job: Job) => void;
    allowPaused?: boolean;
}> = ({ job, vehicle, customer, purchaseOrders, onDragStart, onDragEnd, onEdit, onCheckIn, onOpenPurchaseOrder, currentUser, onOpenAssistant, engineers = [], onStartWork = () => {}, onPause = () => {}, onRestart = () => {}, onQcApprove = () => {}, onPassToSales = () => {}, onCreateInvoice, allowPaused = false }) => {
    const [isActionsMenuOpen, setIsActionsMenuOpen] = React.useState(false);
    const { roles } = useApp();
    const unallocatedSegments = (job.segments || []).filter(s =>
        allowPaused
            ? (s.status === 'Unallocated' || s.status === 'Paused')
            : (s.status === 'Unallocated' || (s.status === 'Paused' && !s.allocatedLift))
    );

    const userRoleObj = roles.find(r => r.name === currentUser.role);
    const baseRole = userRoleObj ? userRoleObj.baseRole : currentUser.role;
    const canDrag = ['Super Admin', 'Admin', 'Dispatcher', 'Director', 'Manager'].includes(baseRole) || ['Super Admin', 'Admin', 'Dispatcher', 'Director', 'Manager'].includes(currentUser.role);
    const canPauseOrRestart = canDrag || ['Engineer', 'Garage Concierge', 'Service Advisor', 'Receptionist'].includes(baseRole) || ['Engineer', 'Garage Concierge', 'Service Advisor', 'Receptionist'].includes(currentUser.role);
    const segmentToDrag = unallocatedSegments[0];
    const segmentToDragId = segmentToDrag?.segmentId || segmentToDrag?.id || '';
    const { partsStatus, vehicleStatus } = job;
    const wheelbaseInfo = getWheelbaseAlertInfo(vehicle?.wheelbaseType);

    const partsStatusInfo = {
        'Awaiting Order': { title: 'Awaiting Parts Order', color: 'text-red-600', icon: PackageIcon },
        'Ordered': { title: 'Parts Ordered', color: 'text-blue-600', icon: PackageIcon },
        'Partially Received': { title: 'Parts Partially Received', color: 'text-amber-600', icon: PackageIcon },
        'Fully Received': { title: 'All Parts Received', color: 'text-purple-600', icon: PackageCheck },
        'Not Required': { title: 'Parts Not Required', color: 'text-purple-600', icon: CheckCircle },
    }[partsStatus || 'Not Required'];

    const vehicleStatusInfo: Record<string, { icon: React.ElementType, color: string, text: string }> = {
        'On Site': { icon: CheckCircle, color: 'text-green-600', text: 'On Site' },
        'Off-Site (Partner)': { icon: ArrowRightCircle, color: 'text-blue-600', text: 'Off-Site' },
        'Awaiting Arrival': { icon: Clock, color: 'text-gray-500', text: 'Awaiting Arrival' },
        // @ts-ignore
        'Awaiting Collection': { icon: Clock, color: 'text-purple-600', text: 'Awaiting Collection' },
        // @ts-ignore
        'Collected': { icon: CheckCircle, color: 'text-gray-500', text: 'Collected' },
        // @ts-ignore
        'Cancelled': { icon: XCircle, color: 'text-red-600', text: 'Cancelled' },
    };
    const currentVehicleStatus = vehicleStatusInfo[vehicleStatus || 'Awaiting Arrival'] || vehicleStatusInfo['Awaiting Arrival'];

    const getCardColorClasses = () => {
        if (job.vehicleStatus === 'Off-Site (Partner)') return 'bg-gray-100 border-gray-300 text-gray-500 grayscale opacity-80';

        const isVehicleOnSite = job.vehicleStatus === 'On Site';
        const arePartsReady = job.partsStatus === 'Fully Received' || job.partsStatus === 'Not Required';
        const isReadyForWorkshop = isVehicleOnSite && arePartsReady;
        
        let baseClass = '';
        if (isReadyForWorkshop) baseClass = 'bg-emerald-50 border-emerald-200 text-emerald-900 shadow-emerald-100';
        else {
            switch (job.partsStatus) {
                case 'Awaiting Order': baseClass = 'bg-rose-50 border-rose-200 text-rose-900 shadow-rose-100'; break;
                case 'Ordered': baseClass = 'bg-sky-50 border-sky-200 text-sky-900 shadow-sky-100'; break;
                case 'Partially Received': baseClass = 'bg-amber-50 border-amber-200 text-amber-900 shadow-amber-100'; break;
                case 'Fully Received': case 'Not Required': baseClass = 'bg-indigo-50 border-indigo-200 text-indigo-900 shadow-indigo-100'; break;
                default: baseClass = 'bg-white border-gray-100 text-gray-800'; break;
            }
        }

        if (wheelbaseInfo?.severity === 'critical') {
            return `${baseClass} border-l-4 border-l-rose-600 ring-1 ring-rose-300`;
        }
        if (wheelbaseInfo?.severity === 'high') {
            return `${baseClass} border-l-4 border-l-amber-500 ring-1 ring-amber-300`;
        }
        if (wheelbaseInfo?.severity === 'medium') {
            return `${baseClass} border-l-4 border-l-sky-500`;
        }

        return baseClass;
    };
    
    const isVibrant = getCardColorClasses().includes('text-white');
    const associatedPOs = useMemo(() => {
        // Source of truth 1: job.purchaseOrderIds
        const fromJobIds = (job.purchaseOrderIds || []).map(id => (purchaseOrders || []).find(po => po.id === id)).filter(Boolean) as PurchaseOrder[];
        
        // Source of truth 2: POs that explicitly reference this jobId
        const fromPOJobId = (purchaseOrders || []).filter(po => po.jobId === job.id && po.status !== 'Cancelled');
        
        // Merge and deduplicate
        const merged = [...fromJobIds];
        fromPOJobId.forEach(po => {
            if (!merged.find(m => m.id === po.id)) merged.push(po);
        });
        
        return merged;
    }, [job.id, job.purchaseOrderIds, purchaseOrders]);

    const isVehicleOnSite = job.vehicleStatus === 'On Site' || job.vehicleStatus === 'On-Site';
    const needsCheckIn = !isVehicleOnSite && job.vehicleStatus !== 'Off-Site (Partner)' && job.vehicleStatus !== 'Collected' && job.vehicleStatus !== 'Awaiting Collection';
    const isReadyForWorkshop = isVehicleOnSite && (job.partsStatus === 'Fully Received' || job.partsStatus === 'Not Required');

    const actions = useMemo(() => {
        const list: any[] = [
            { id: 'assistant', label: 'Technical Assistant', icon: Wand2, onClick: () => onOpenAssistant(job.id), group: 'primary' as const },
            { id: 'edit', label: 'Edit Job', icon: Edit, onClick: () => onEdit(job.id), group: 'secondary' as const },
            { id: 'pass-to-sales', label: job.saleVehicleId ? 'Linked to Sales' : 'Pass to Sales', icon: PackageIcon, onClick: () => onPassToSales(job.id), group: 'secondary' as const }
        ];

        if (onCreateInvoice) {
            list.push({ id: 'create-invoice', label: 'Convert to Invoice', icon: FileText, onClick: () => onCreateInvoice(job), group: 'primary' as const });
        }

        if (needsCheckIn && onCheckIn) {
            list.unshift({ id: 'checkin', label: 'Check Vehicle In', icon: LogIn, onClick: () => onCheckIn(job.id), group: 'primary' as const, color: 'text-blue-600' });
        }

        return list;
    }, [job.id, job.vehicleStatus, onOpenAssistant, onEdit, onCheckIn, onCreateInvoice, needsCheckIn]);

    if (unallocatedSegments.length === 0 || !segmentToDrag) return null;

    return (
            <div
                draggable={canDrag}
                onDragStart={(e) => canDrag && onDragStart(e, job.id, segmentToDragId)}
                onDragEnd={onDragEnd}
                className={`p-3.5 rounded-xl shadow-lg border relative transition-all duration-200 hover:shadow-xl hover:scale-[1.01] mb-3 ${canDrag ? 'cursor-grab' : 'cursor-default'} draggable-job ${getCardColorClasses()} ${isActionsMenuOpen ? 'z-[999]' : 'z-10'}`}
                title={canDrag ? `Drag to schedule: ${job.description} (${segmentToDrag.duration}h)`: 'View job details'}
            >
                {/* Parts Status Accent */}
                <div className={`absolute top-0 right-0 h-1.5 w-16 rounded-bl-lg ${partsStatusInfo?.color ? 'bg-white/20' : 'bg-white/10'}`} title={partsStatus || 'No Parts'}></div>

                <div className="flex justify-between items-start mb-2">
                    <h4 className={`text-sm font-bold uppercase tracking-tight leading-tight flex-grow flex items-center gap-2 text-gray-900`}>
                        {isReadyForWorkshop && <span title="Ready for Workshop"><Wrench size={18} className="text-emerald-600" /></span>}
                        {job.description}
                    </h4>
                    <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                        {job.saleVehicleId && (
                            <span className="bg-indigo-600 text-white text-[8px] px-1 rounded-sm font-bold uppercase tracking-tighter shadow-sm border border-indigo-700/20">SALES</span>
                        )}
                        <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded-full border border-gray-200 text-gray-600`}>
                            #{job.id}
                        </span>
                    </div>
                </div>
                
                <div className={`text-xs space-y-1.5 mb-2 text-gray-600`}>
                    <div className="flex items-center justify-between gap-1 flex-wrap font-bold text-gray-800">
                        <span className="flex items-center gap-1.5">
                            <Car size={13} className="opacity-70 text-gray-400"/> 
                            <span className="font-mono bg-yellow-300 text-black px-1.5 py-0.2 rounded text-[11px] border border-black/20">
                                {vehicle?.registration}
                            </span>
                            <span className="text-gray-700">{vehicle?.make} {vehicle?.model}</span>
                        </span>
                        {wheelbaseInfo && (
                            <span 
                                className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md border tracking-wider flex items-center gap-1 ${wheelbaseInfo.badgeClass}`}
                                title={wheelbaseInfo.warningMessage}
                            >
                                {wheelbaseInfo.label}
                            </span>
                        )}
                    </div>
                    <p title={getCustomerDisplayName(customer)} className="truncate font-semibold flex items-center gap-2">
                        <LogIn size={13} className="opacity-70 text-gray-400"/> {getCustomerDisplayName(customer)}
                    </p>
                    <div className="flex items-center gap-2 opacity-80 font-semibold">
                        <Clock size={13} className="text-gray-400" />
                        <span>{job.estimatedHours}h ({unallocatedSegments.length} segs)</span>
                    </div>
                </div>

                {/* Dispatcher Wheelbase Alert Banner for LWB / MWB / XLWB */}
                {wheelbaseInfo?.isAlert && (
                    <div className={`my-2 p-1.5 rounded-md border flex items-center justify-between text-[10px] font-bold ${wheelbaseInfo.bannerClass}`}>
                        <div className="flex items-center gap-1.5">
                            <span className="text-xs">⚠️</span>
                            <span>{wheelbaseInfo.fullLabel}</span>
                        </div>
                        <span className="uppercase text-[9px] font-extrabold tracking-tighter opacity-90">
                            Check Lift
                        </span>
                    </div>
                )}

                {/* Active Lift Findings Banner for Dispatchers */}
                {(job.status === 'Paused' || segmentToDrag.status === 'Paused') && (
                    <div className="my-1.5 p-1.5 rounded-md border bg-amber-50 border-amber-300 text-amber-950 flex items-center justify-between gap-2 text-[10px] font-bold">
                        <span className="truncate">
                            PAUSED{segmentToDrag.pauseReason ? `: ${segmentToDrag.pauseReason}` : ''}
                        </span>
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onRestart(job.id, segmentToDragId); }}
                            className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[9px] font-black uppercase tracking-wider shrink-0"
                        >
                            Restart
                        </button>
                    </div>
                )}
                {(() => {
                    const findings = job.inspectionFindings || [];
                    if (findings.length === 0) return null;
                    const latest = findings[0];
                    return (
                        <div 
                            onClick={(e) => { e.stopPropagation(); onEdit(job.id); }}
                            className="my-1.5 p-1.5 rounded-md border bg-rose-50 border-rose-300 text-rose-950 flex items-center justify-between text-[10px] font-bold cursor-pointer hover:bg-rose-100 transition shadow-2xs"
                            title="Click to view inspection findings and customer authorization"
                        >
                            <div className="flex items-center gap-1.5 truncate">
                                <span className="text-xs animate-pulse">🚨</span>
                                <span className="truncate"><strong>Lift Finding:</strong> {latest.itemLabel}</span>
                            </div>
                            <span className="uppercase text-[8px] font-black bg-rose-600 text-white px-1.5 py-0.5 rounded shrink-0">
                                {latest.status}
                            </span>
                        </div>
                    );
                })()}

                {associatedPOs && associatedPOs.length > 0 && (
                    <div className={`flex flex-wrap gap-1.5 my-2 py-2 border-t border-gray-100`}>
                        {associatedPOs.map(po => (
                            <button
                                key={po.id}
                                onClick={(e) => { e.stopPropagation(); onOpenPurchaseOrder(po); }}
                                className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-black tracking-widest transition-all hover:scale-105 active:scale-95 shadow-sm ${getPoStatusColor(po.status, 'bg')} ${getPoStatusColor(po.status, 'text')} border-white/20`}
                                title={`View PO #${po.id} (${po.status})`}
                            >
                                <PackageIcon size={10} />
                                <span className="font-mono">{po.id}</span>
                            </button>
                        ))}
                    </div>
                )}

                <div className="flex justify-between items-center pt-2 border-t mt-2 border-gray-100">
                    <div className="flex items-center gap-2 flex-wrap">
                        {job.expectedDeliveryDate && (
                            <span className="text-[10px] font-black text-amber-900 bg-amber-200/90 border border-amber-300 px-1.5 py-0.5 rounded flex items-center gap-1 shadow-2xs" title={`Expected Purchases Delivery: ${job.expectedDeliveryDate}`}>
                                🚚 {job.expectedDeliveryDate}
                            </span>
                        )}
                        {partsStatusInfo && <span title={partsStatusInfo.title} className={`flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider ${isVibrant ? 'text-white/80' : partsStatusInfo.color}`}>{partsStatusInfo.icon && <partsStatusInfo.icon size={12}/>} {partsStatus}</span>}
                        <span title={`Vehicle Status: ${currentVehicleStatus.text}`} className={`flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider ${job.vehicleStatus === 'Off-Site (Partner)' ? 'text-amber-600' : 'text-gray-500'}`}>
                            <currentVehicleStatus.icon size={12}/> {currentVehicleStatus.text}
                        </span>
                        {canPauseOrRestart && job.status !== 'Paused' && segmentToDrag.status !== 'Paused' && (
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onPause(job.id, segmentToDragId); }}
                                className="flex items-center gap-1 px-2 py-0.5 bg-amber-500 hover:bg-amber-600 text-white rounded text-[10px] font-bold uppercase tracking-wider shadow-xs"
                                title="Pause Job"
                            >
                                <PauseCircle size={11} /> Pause
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-1.5">
                        {needsCheckIn && onCheckIn && (
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onCheckIn(job.id); }}
                                className="flex items-center gap-1 bg-blue-600 hover:bg-blue-700 text-white px-2 py-0.5 rounded font-black text-[9px] uppercase tracking-wider transition-all shadow-xs active:scale-95 animate-pulse hover:animate-none"
                                title="Vehicle has not arrived - Click to Check In"
                            >
                                <LogIn size={11} /> Check In
                            </button>
                        )}
                        <JobActionsMenu actions={actions} size="sm" colorScheme="light" title={`Job #${job.id} Actions`} onOpenChange={setIsActionsMenuOpen} />
                    </div>
                </div>
            </div>
    );
};