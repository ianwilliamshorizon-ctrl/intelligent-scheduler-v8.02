import React, { useState, useMemo, useEffect } from 'react';
import {
    Job, Vehicle, Customer, Invoice, Estimate, Inquiry,
    BusinessEntity, InspectionTemplate, InspectionDiagram, User, Engineer, JobSegment
} from '../../types';
import {
    Wrench, CalendarDays, AlertOctagon, ClipboardCheck, BarChart3,
    PlayCircle, PauseCircle, CheckCircle2, Phone, Wifi, WifiOff,
    RefreshCw, Monitor, Search, Car, User as UserIcon, Clock,
    TrendingUp, Building2, ChevronRight, X, Camera, AlertTriangle,
    ShieldAlert, Sparkles, Check, Play, ArrowRight, Layers, Users,
    FileText, Key, Mail, Gauge, PoundSterling, Archive, ShoppingBag, HelpCircle
} from 'lucide-react';
import { useData } from '../../core/state/DataContext';
import { isDev } from '../../core/config/firebaseConfig';
import { formatReadableDate, formatScheduledArrivalDate, getEffectiveJobScheduledDate } from '../../core/utils/dateUtils';
import { TIME_SEGMENTS } from '../../constants';
import {
    cacheWeeklyJobs, useOfflineSyncStatus, enqueueOfflineAction
} from '../../core/services/offlineSyncService';
import FastTrackFindingModal from '../jobs/FastTrackFindingModal';
import { JobInspectionTab } from '../jobs/tabs/JobInspectionTab';
import { MobileCheckInModal } from './MobileCheckInModal';
import { toast } from 'react-toastify';

export type MobileTab = 'schedule' | 'cockpit' | 'finding' | 'inspection' | 'director';

interface MobileAppShellProps {
    currentUser: User;
    jobs: Job[];
    vehicles: Vehicle[];
    customers: Customer[];
    engineers?: Engineer[];
    invoices: Invoice[];
    estimates: Estimate[];
    inquiries: Inquiry[];
    businessEntities: BusinessEntity[];
    selectedEntityId?: string;
    onSelectEntity: (id: string) => void;
    inspectionTemplates: InspectionTemplate[];
    inspectionDiagrams: InspectionDiagram[];
    onSaveJob: (job: Job) => Promise<void> | void;
    onSwitchToDesktop: () => void;
    onOpenInquiry?: (inquiry: Inquiry) => void;
    onOpenHelpCentre?: () => void;
}

export const MobileAppShell: React.FC<MobileAppShellProps> = ({
    currentUser,
    jobs = [],
    vehicles = [],
    customers = [],
    engineers = [],
    invoices = [],
    estimates = [],
    inquiries = [],
    businessEntities = [],
    selectedEntityId,
    onSelectEntity,
    inspectionTemplates = [],
    inspectionDiagrams = [],
    onSaveJob,
    onSwitchToDesktop,
    onOpenInquiry,
    onOpenHelpCentre
}) => {
    // Determine default tab based on user role (Directors/Admins/Dispatchers see all jobs)
    const isDirectorOrAdmin = currentUser.role === 'Director' || currentUser.role === 'Admin' || currentUser.role === 'admin' || currentUser.role === 'Dispatcher' || currentUser.role !== 'Engineer';
    const [activeTab, setActiveTab] = useState<MobileTab>(() => isDirectorOrAdmin ? 'director' : 'schedule');
    const [selectedEngineerFilter, setSelectedEngineerFilter] = useState<string>('all');
    const {
        purchases = [],
        purchaseOrders = [],
        saleVehicles = [],
        prospects = [],
        storageBookings = [],
        rentalBookings = [],
        absenceRequests = [],
    } = useData();

    const { isOnline, pendingCount, triggerSync, isSyncing } = useOfflineSyncStatus(async (col, rec) => {
        if (col === 'jobs') {
            await onSaveJob(rec);
        }
    });

    const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
    const [searchFilter, setSearchFilter] = useState('');
    const [cockpitFilter, setCockpitFilter] = useState<'on-ramps' | 'all-onsite' | 'checked-in' | 'in-workshop' | 'awaiting-parts' | 'complete' | 'ready-invoice' | 'invoiced'>('on-ramps');
    const [cockpitSearch, setCockpitSearch] = useState('');
    const [findingSearch, setFindingSearch] = useState('');
    const [activeFindingJob, setActiveFindingJob] = useState<Job | null>(null);
    const [activeInspectionJob, setActiveInspectionJob] = useState<Job | null>(null);
    const [activeCheckInJob, setActiveCheckInJob] = useState<Job | null>(null);
    const [selectedAssessmentJob, setSelectedAssessmentJob] = useState<Job | null>(null);
    const [allotTechId, setAllotTechId] = useState<string>('');
    const [allotRamp, setAllotRamp] = useState<string>('');
    const [allotDate, setAllotDate] = useState<string>('');
    const [allotHours, setAllotHours] = useState<number>(1);
    const [isSavingAllocation, setIsSavingAllocation] = useState<boolean>(false);

    // Pre-cache 7-day vault (caches all workshop jobs if director/admin)
    useEffect(() => {
        if (isOnline && jobs.length > 0) {
            const cacheKey = isDirectorOrAdmin ? 'all' : (currentUser.engineerId || currentUser.id);
            cacheWeeklyJobs(cacheKey, jobs, vehicles, customers, inspectionTemplates, inspectionDiagrams)
                .catch(err => console.warn('[Mobile App] Pre-cache error:', err));
        }
    }, [currentUser.id, currentUser.engineerId, isDirectorOrAdmin, jobs, vehicles, customers, inspectionTemplates, inspectionDiagrams, isOnline]);

    // Format currency helper
    const formatCurrency = (val: number) => {
        return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(val);
    };

    // Build rolling 7 days (yesterday, today, +5 days)
    const weekDays = useMemo(() => {
        const days = [];
        const base = new Date();
        base.setDate(base.getDate() - 1);
        const todayStr = new Date().toISOString().split('T')[0];

        for (let i = 0; i < 7; i++) {
            const d = new Date(base);
            d.setDate(base.getDate() + i);
            const dateStr = d.toISOString().split('T')[0];
            const isToday = dateStr === todayStr;
            const dayName = isToday ? 'TODAY' : d.toLocaleDateString('en-GB', { weekday: 'short' });
            const dayNum = d.getDate();

            const count = jobs.filter(j => {
                const jDate = j.scheduledDate ? j.scheduledDate.split('T')[0] : '';
                if (selectedEntityId && selectedEntityId !== 'all' && j.entityId !== selectedEntityId) return false;

                const matchesEngineer = isDirectorOrAdmin
                    ? (selectedEngineerFilter === 'all' || (j.segments && j.segments.some(s => s.engineerId === selectedEngineerFilter)))
                    : (j.segments && j.segments.some(s => s.engineerId === currentUser.engineerId || s.engineerId === currentUser.id));

                return matchesEngineer && jDate === dateStr;
            }).length;

            days.push({ dateStr, dayName, dayNum, isToday, count });
        }
        return days;
    }, [jobs, currentUser.id, currentUser.engineerId, isDirectorOrAdmin, selectedEngineerFilter, selectedEntityId]);

    // Jobs scoped to selected business entity
    const entityJobs = useMemo(() => {
        return jobs.filter(j => {
            if (selectedEntityId && selectedEntityId !== 'all' && j.entityId !== selectedEntityId) return false;
            return true;
        });
    }, [jobs, selectedEntityId]);

    // Live Cockpit Vehicle Collections by Stage for the Active Business Entity
    const cockpitVehicles = useMemo(() => {
        const onRamps = entityJobs.filter(j => j.status === 'In Progress');
        const allOnSite = entityJobs.filter(j =>
            j.vehicleStatus === 'On Site' ||
            j.status === 'In Progress' ||
            j.status === 'Booked In' ||
            (j.status === 'Complete' && j.vehicleStatus !== 'Collected' && j.vehicleStatus !== 'Awaiting Arrival')
        );
        const checkedIn = entityJobs.filter(j =>
            (j.vehicleStatus === 'On Site' || j.status === 'Booked In') &&
            (j.status === 'Booked In' || j.status === 'Allocated' || j.status === 'Unallocated')
        );
        const inWorkshop = entityJobs.filter(j => j.status === 'In Progress');
        const awaitingParts = entityJobs.filter(j =>
            j.status === 'Awaiting Parts' ||
            j.status === 'Paused' ||
            j.partsStatus === 'Awaiting Order' ||
            j.partsStatus === 'Ordered'
        );
        const complete = entityJobs.filter(j => j.status === 'Complete' || j.status === 'Pending QC');
        const readyInvoice = entityJobs.filter(j =>
            (j.status === 'Complete' || j.status === 'Pending QC') &&
            !j.invoiceId
        );
        const invoiced = entityJobs.filter(j => j.status === 'Invoiced' || Boolean(j.invoiceId));

        return {
            onRamps,
            allOnSite,
            checkedIn,
            inWorkshop,
            awaitingParts,
            complete,
            readyInvoice,
            invoiced
        };
    }, [entityJobs]);

    // Filtered Cockpit jobs according to selected filter and search term
    const displayedCockpitJobs = useMemo(() => {
        let list: Job[] = [];
        switch (cockpitFilter) {
            case 'on-ramps': list = cockpitVehicles.onRamps; break;
            case 'all-onsite': list = cockpitVehicles.allOnSite; break;
            case 'checked-in': list = cockpitVehicles.checkedIn; break;
            case 'in-workshop': list = cockpitVehicles.inWorkshop; break;
            case 'awaiting-parts': list = cockpitVehicles.awaitingParts; break;
            case 'complete': list = cockpitVehicles.complete; break;
            case 'ready-invoice': list = cockpitVehicles.readyInvoice; break;
            case 'invoiced': list = cockpitVehicles.invoiced; break;
            default: list = cockpitVehicles.onRamps;
        }

        if (cockpitSearch.trim()) {
            const q = cockpitSearch.toLowerCase().trim();
            list = list.filter(j => {
                const veh = vehicles.find(v => v.id === j.vehicleId);
                const cust = customers.find(c => c.id === j.customerId);
                const reg = (veh?.registration || j.vehicleRegistration || '').toLowerCase();
                const make = (veh?.make || '').toLowerCase();
                const model = (veh?.model || '').toLowerCase();
                const desc = (j.description || '').toLowerCase();
                const custName = `${cust?.forename || ''} ${cust?.surname || ''}`.toLowerCase();
                return reg.includes(q) || make.includes(q) || model.includes(q) || desc.includes(q) || custName.includes(q) || j.id.toLowerCase().includes(q);
            });
        }

        return list;
    }, [cockpitFilter, cockpitVehicles, cockpitSearch, vehicles, customers]);

    const activeWorkshopJobs = cockpitVehicles.onRamps;

    // Active in-progress job for engineer cockpit
    const inProgressJob = useMemo(() => {
        if (isDirectorOrAdmin) {
            return activeWorkshopJobs[0] || null;
        }
        return jobs.find(j => {
            const isAssigned = j.segments && j.segments.some(s => s.engineerId === currentUser.engineerId || s.engineerId === currentUser.id);
            return isAssigned && j.status === 'In Progress';
        });
    }, [jobs, currentUser.id, currentUser.engineerId, isDirectorOrAdmin, activeWorkshopJobs]);

    // Filter jobs for selected day
    const dayJobs = useMemo(() => {
        const todayStr = new Date().toISOString().split('T')[0];
        return jobs.filter(j => {
            const jDate = j.scheduledDate ? j.scheduledDate.split('T')[0] : '';
            if (selectedEntityId && selectedEntityId !== 'all' && j.entityId !== selectedEntityId) return false;

            const matchesEngineer = isDirectorOrAdmin
                ? (selectedEngineerFilter === 'all' || (j.segments && j.segments.some(s => s.engineerId === selectedEngineerFilter)))
                : (j.segments && j.segments.some(s => s.engineerId === currentUser.engineerId || s.engineerId === currentUser.id));

            const matchDay = jDate === selectedDate || (j.status === 'In Progress' && selectedDate === todayStr);
            if (!matchDay || !matchesEngineer) return false;

            if (searchFilter.trim()) {
                const q = searchFilter.toLowerCase().trim();
                const veh = vehicles.find(v => v.id === j.vehicleId);
                const reg = (veh?.registration || j.vehicleRegistration || '').toLowerCase();
                const desc = (j.description || '').toLowerCase();
                return reg.includes(q) || desc.includes(q) || j.id.toLowerCase().includes(q);
            }
            return true;
        });
    }, [jobs, selectedDate, currentUser.id, currentUser.engineerId, isDirectorOrAdmin, selectedEngineerFilter, selectedEntityId, vehicles, searchFilter]);

    // Handle job status change with offline outbox fallback
    const handleUpdateJobStatus = async (job: Job, newStatus: Job['status'], reason?: string) => {
        const updatedJob: Job = {
            ...job,
            status: newStatus,
            completedAt: newStatus === 'Complete' ? new Date().toISOString() : job.completedAt,
            notes: reason ? `${job.notes || ''}\n[Status: ${newStatus}] ${reason} (${new Date().toLocaleTimeString()})`.trim() : job.notes
        };

        if (isOnline) {
            try {
                await onSaveJob(updatedJob);
                toast.success(`Job #${job.id} marked as ${newStatus}`);
            } catch (err) {
                console.warn('Direct save failed, queuing offline:', err);
                await enqueueOfflineAction({
                    actionType: 'UPDATE_JOB_STATUS',
                    collectionKey: 'jobs',
                    entityId: job.id,
                    payload: updatedJob,
                    description: `Change Job #${job.id} to ${newStatus}`
                });
                toast.info(`⚡ Saved to local vault (queued for sync)`);
            }
        } else {
            await enqueueOfflineAction({
                actionType: 'UPDATE_JOB_STATUS',
                collectionKey: 'jobs',
                entityId: job.id,
                payload: updatedJob,
                description: `Change Job #${job.id} to ${newStatus}`
            });
            await onSaveJob(updatedJob);
            toast.info(`⚡ Offline: Job #${job.id} updated locally and queued.`);
        }
    };

    const handleSaveMobileCheckIn = async (updatedJob: Job) => {
        if (isOnline) {
            try {
                await onSaveJob(updatedJob);
                toast.success(`Job #${updatedJob.id} checked in (On Site)`);
            } catch (err) {
                console.warn('Direct check-in save failed, queuing offline:', err);
                await enqueueOfflineAction({
                    actionType: 'UPDATE_JOB_STATUS',
                    collectionKey: 'jobs',
                    entityId: updatedJob.id,
                    payload: updatedJob,
                    description: `Check in Job #${updatedJob.id} (On Site)`
                });
                toast.info(`⚡ Saved check-in to local vault (queued for sync)`);
            }
        } else {
            await enqueueOfflineAction({
                actionType: 'UPDATE_JOB_STATUS',
                collectionKey: 'jobs',
                entityId: updatedJob.id,
                payload: updatedJob,
                description: `Check in Job #${updatedJob.id} (On Site)`
            });
            await onSaveJob(updatedJob);
            toast.info(`⚡ Offline: Check-in for Job #${updatedJob.id} saved locally and queued.`);
        }
    };

    // Open Job Assessment Sheet without starting it on a ramp
    const openJobAssessment = (job: Job) => {
        setSelectedAssessmentJob(job);
        const firstSeg = job.segments?.[0];
        setAllotTechId(firstSeg?.engineerId || '');
        setAllotRamp(firstSeg?.allocatedLift || '');
        const defaultDate = job.scheduledDate
            ? job.scheduledDate.split('T')[0]
            : (firstSeg?.date || new Date().toISOString().split('T')[0]);
        setAllotDate(defaultDate);
        setAllotHours(job.estimatedHours || firstSeg?.allocatedHours || 1);
    };

    // Handle Saving Resource Allocation (Tech, Ramp, Date, Hours)
    const handleSaveAllocation = async () => {
        if (!selectedAssessmentJob) return;
        setIsSavingAllocation(true);
        try {
            const existingSegs: JobSegment[] = selectedAssessmentJob.segments && selectedAssessmentJob.segments.length > 0
                ? [...selectedAssessmentJob.segments]
                : [{
                    id: `seg_${Date.now()}`,
                    status: (allotTechId || allotRamp.trim() ? 'Allocated' : 'Unallocated'),
                    date: allotDate || undefined,
                    allocatedHours: Number(allotHours) || 1
                }];

            existingSegs[0] = {
                ...existingSegs[0],
                engineerId: allotTechId || undefined,
                allocatedLift: allotRamp.trim() || undefined,
                date: allotDate || existingSegs[0].date,
                allocatedHours: Number(allotHours) || 1,
                status: existingSegs[0].status === 'In Progress' ? 'In Progress' : (allotTechId || allotRamp.trim() ? 'Allocated' : 'Unallocated')
            };

            const newStatus = selectedAssessmentJob.status === 'In Progress' || selectedAssessmentJob.status === 'Complete'
                ? selectedAssessmentJob.status
                : (allotTechId || allotRamp.trim() ? 'Allocated' : selectedAssessmentJob.status);

            const updatedJob: Job = {
                ...selectedAssessmentJob,
                scheduledDate: allotDate ? `${allotDate}T08:00:00` : selectedAssessmentJob.scheduledDate,
                estimatedHours: Number(allotHours),
                status: newStatus,
                segments: existingSegs
            };

            if (isOnline) {
                await onSaveJob(updatedJob);
            } else {
                await enqueueOfflineAction({
                    actionType: 'UPDATE_JOB_STATUS',
                    collectionKey: 'jobs',
                    entityId: updatedJob.id,
                    payload: updatedJob,
                    description: `Allot resources for Job #${updatedJob.id}`
                });
                await onSaveJob(updatedJob);
            }

            setSelectedAssessmentJob(updatedJob);
            const assignedTech = engineers.find(e => e.id === allotTechId)?.name || 'Technician';
            toast.success(`Resources allotted: ${allotRamp.trim() ? allotRamp.trim() : 'General Bay'} & ${assignedTech}`);
        } catch (err) {
            console.error('Failed to save allocation:', err);
            toast.error('Failed to save resource allocation');
        } finally {
            setIsSavingAllocation(false);
        }
    };

    // Calculate Director KPIs
    const directorKPIs = useMemo(() => {
        const now = new Date();
        const curYear = now.getFullYear();
        const curMonth = now.getMonth();
        const todayStr = now.toISOString().split('T')[0];
        const matchesEntity = (entityId?: string | null) =>
            !selectedEntityId || selectedEntityId === 'all' || entityId === selectedEntityId;

        const estimateMap = new Map(estimates.map(e => [e.id, e]));
        const entityMap = new Map(businessEntities.map(e => [e.id, e]));

        const getEstimateNet = (est?: Estimate) => {
            if (!est) return 0;
            return (est.lineItems || []).reduce((s, li) => s + ((li.quantity || 1) * (li.unitPrice || 0)), 0);
        };

        const monthlyInvoices = invoices.filter(inv => {
            if (!matchesEntity(inv.entityId)) return false;
            if (!inv.issueDate) return false;
            const d = new Date(inv.issueDate);
            return d.getFullYear() === curYear && d.getMonth() === curMonth;
        });

        const totalInvoiced = monthlyInvoices.reduce((sum, inv) => sum + (inv.totalAmount || inv.grandTotal || 0), 0);
        const netLabor = monthlyInvoices.reduce((sum, inv) => {
            const laborLines = (inv.lineItems || []).filter(li => li.isLabor || li.partNumber === 'LABOUR');
            return sum + laborLines.reduce((s, li) => s + ((li.quantity || 1) * (li.unitPrice || 0)), 0);
        }, 0);

        const invoicedToday = invoices
            .filter(inv => matchesEntity(inv.entityId) && inv.issueDate?.startsWith(todayStr))
            .reduce((sum, inv) => sum + (inv.totalAmount || inv.grandTotal || 0), 0);

        const unpaidInvoices = invoices.filter(inv => matchesEntity(inv.entityId) && inv.status !== 'Paid');
        const unpaidInvoicesTotal = unpaidInvoices.reduce((sum, inv) => sum + (inv.totalAmount || inv.grandTotal || 0), 0);

        // Today's scheduled jobs -> Predicted Daily Revenue, Labor Cost & Utilisation
        const entityJobsFiltered = jobs.filter(j => matchesEntity(j.entityId) && j.status !== 'Cancelled');
        const jobsScheduledToday = entityJobsFiltered.filter(j => {
            const hasTodaySegment = (j.segments || []).some(s => s.date === todayStr);
            const effDate = getEffectiveJobScheduledDate(j);
            return hasTodaySegment || (effDate && effDate.startsWith(todayStr));
        });

        let scheduledHoursToday = 0;
        let predictedDailyRevenue = 0;
        let dailyLaborCost = 0;
        const todayJobIds = new Set<string>();

        jobsScheduledToday.forEach(j => {
            todayJobIds.add(j.id);
            const ent = j.entityId ? entityMap.get(j.entityId) : undefined;
            const laborRate = ent?.laborRate || 110;
            const laborCostRate = ent?.laborCostRate || 38;
            const todaySegs = (j.segments || []).filter(s => s.date === todayStr);
            const hrs = todaySegs.length > 0
                ? todaySegs.reduce((s, seg) => s + (seg.duration || 1), 0)
                : (j.estimatedHours || 2);
            scheduledHoursToday += hrs;
            dailyLaborCost += hrs * laborCostRate;

            const linkedEst = j.estimateId ? estimateMap.get(j.estimateId) : undefined;
            const estNet = getEstimateNet(linkedEst);
            predictedDailyRevenue += estNet > 0 ? estNet : (hrs * laborRate);
        });

        // Add any invoices raised today for non-today jobs (e.g. walk-ins / sales)
        const extraInvoicedToday = invoices
            .filter(inv => matchesEntity(inv.entityId) && inv.issueDate?.startsWith(todayStr) && (!inv.jobId || !todayJobIds.has(inv.jobId)))
            .reduce((sum, inv) => sum + (inv.totalAmount || inv.grandTotal || 0), 0);
        predictedDailyRevenue += extraInvoicedToday;

        const dailyPurchasesCost = purchases
            .filter(p => matchesEntity(p.entityId) && p.purchaseDate?.startsWith(todayStr))
            .reduce((sum, p) => sum + (p.purchasePrice || 0), 0);

        const dailyPOCost = purchaseOrders
            .filter(po => matchesEntity(po.entityId) && po.status !== 'Cancelled' && po.orderDate?.startsWith(todayStr))
            .reduce((sum, po) => sum + (po.lineItems || []).reduce((s, li) => s + ((li.quantity || 1) * (li.unitPrice || 0)), 0), 0);

        const predictedDailyCost = dailyLaborCost + dailyPurchasesCost + dailyPOCost;
        const predictedDailyProfit = predictedDailyRevenue - predictedDailyCost;
        const predictedDailyMarginPct = predictedDailyRevenue > 0
            ? Math.round((predictedDailyProfit / predictedDailyRevenue) * 100)
            : 0;

        // MTD Costs
        const mtdPurchasesCost = purchases
            .filter(p => {
                if (!matchesEntity(p.entityId) || !p.purchaseDate) return false;
                const d = new Date(p.purchaseDate);
                return d.getFullYear() === curYear && d.getMonth() === curMonth;
            })
            .reduce((sum, p) => sum + (p.purchasePrice || 0), 0);

        const mtdPOCost = purchaseOrders
            .filter(po => {
                if (!matchesEntity(po.entityId) || po.status === 'Cancelled' || !po.orderDate) return false;
                const d = new Date(po.orderDate);
                return d.getFullYear() === curYear && d.getMonth() === curMonth;
            })
            .reduce((sum, po) => sum + (po.lineItems || []).reduce((s, li) => s + ((li.quantity || 1) * (li.unitPrice || 0)), 0), 0);

        const mtdTotalCosts = mtdPurchasesCost + mtdPOCost;
        const mtdNetEstimate = totalInvoiced - mtdTotalCosts;

        // Workshop Capacity
        const relevantEntities = (!selectedEntityId || selectedEntityId === 'all')
            ? businessEntities.filter(e => !e.type || e.type === 'Workshop')
            : businessEntities.filter(e => e.id === selectedEntityId);
        const entityEngineers = engineers.filter(eng => matchesEntity(eng.entityId));
        const configuredCap = relevantEntities.reduce((sum, e) => sum + (e.dailyCapacityHours || 0), 0);
        const dailyCapacityHours = configuredCap > 0 ? configuredCap : Math.max(8, entityEngineers.length * 8);
        const utilizationPct = Math.min(100, Math.round((scheduledHoursToday / dailyCapacityHours) * 100));

        // Vehicles On Site & In Care
        const workshopOnSiteCount = entityJobsFiltered.filter(j => j.vehicleStatus === 'On Site').length;
        const offSitePartnerCount = entityJobsFiltered.filter(j => j.vehicleStatus === 'Off-Site (Partner)').length;
        const storageOnSiteCount = storageBookings.filter(b => !b.endDate && (matchesEntity(b.entityId) || selectedEntityId === 'ent_storage')).length;
        const rentalsOutCount = rentalBookings.filter(r =>
            matchesEntity(r.entityId) &&
            r.status !== 'Cancelled' &&
            r.startDate <= todayStr &&
            r.endDate >= todayStr
        ).length;
        const totalVehiclesInCare = workshopOnSiteCount + offSitePartnerCount + storageOnSiteCount;

        // WIP, Bottlenecks & Ready to Invoice
        const activeJobs = entityJobsFiltered.filter(j => j.status === 'In Progress');
        const unallocatedJobsCount = entityJobsFiltered.filter(j => (j.segments || []).some(s => s.status === 'Unallocated')).length;
        const awaitingPartsCount = entityJobsFiltered.filter(j => j.status === 'Awaiting Parts').length;
        const readyToInvoiceJobs = entityJobsFiltered.filter(j => j.status === 'Complete' && !j.invoiceId);
        const readyToInvoiceValue = readyToInvoiceJobs.reduce((sum, j) => {
            const linkedEst = j.estimateId ? estimateMap.get(j.estimateId) : undefined;
            const estNet = getEstimateNet(linkedEst);
            const ent = j.entityId ? entityMap.get(j.entityId) : undefined;
            return sum + (estNet > 0 ? estNet : (j.estimatedHours || 1) * (ent?.laborRate || 110));
        }, 0);

        const openEstimates = estimates.filter(e => matchesEntity(e.entityId) && (e.status === 'Draft' || e.status === 'Sent'));
        const openEstimatesTotal = openEstimates.reduce((sum, e) => sum + getEstimateNet(e), 0);

        const completedToday = entityJobsFiltered.filter(j =>
            j.status === 'Complete' && (j.completedAt?.startsWith(todayStr) || j.scheduledDate?.startsWith(todayStr))
        );

        const urgentInquiries = inquiries.filter(i => {
            if (selectedEntityId && selectedEntityId !== 'all' && i.entityId && i.entityId !== selectedEntityId) return false;
            return i.status === 'Inbox' || i.status === 'New Requests' || (i as any).isUrgent;
        }).slice(0, 6);

        const urgentFindingsCount = entityJobsFiltered.flatMap(j => (j.inspectionFindings || []).filter(f => f.severity === 'urgent')).length;

        // Sales & Dealership Pulse
        const activeSaleStock = saleVehicles.filter(sv => matchesEntity(sv.entityId) && (sv.status === 'Available' || sv.status === 'Reserved' || sv.status === 'For Sale'));
        const showroomStockValue = activeSaleStock.reduce((sum, sv) => {
            const activeVer = (sv.versions || []).find(v => v.versionId === sv.activeVersionId) || (sv.versions || [])[0];
            return sum + (activeVer?.listPrice || sv.price || 0);
        }, 0);
        const depositsHeld = saleVehicles
            .filter(sv => matchesEntity(sv.entityId) && sv.status === 'Reserved')
            .reduce((sum, sv) => sum + (sv.depositAmount || 0), 0);
        const activeProspectsCount = prospects.filter(p => matchesEntity(p.entityId) && p.status !== 'Converted' && p.status !== 'Lost' && p.status !== 'Archived').length;

        // Team Attendance
        const absentTodayCount = absenceRequests.filter(a => a.status === 'Approved' && a.startDate <= todayStr && a.endDate >= todayStr).length;
        const pendingAbsenceCount = absenceRequests.filter(a => a.status === 'Pending').length;

        // Per-entity snapshot
        const entitySnapshots = businessEntities.map(ent => {
            const entOnSite = jobs.filter(j => j.entityId === ent.id && j.status !== 'Cancelled' && (j.vehicleStatus === 'On Site' || j.vehicleStatus === 'Off-Site (Partner)')).length
                + storageBookings.filter(b => !b.endDate && b.entityId === ent.id).length;
            const entMtd = invoices
                .filter(inv => inv.entityId === ent.id && inv.issueDate && new Date(inv.issueDate).getFullYear() === curYear && new Date(inv.issueDate).getMonth() === curMonth)
                .reduce((s, inv) => s + (inv.totalAmount || inv.grandTotal || 0), 0);
            return {
                id: ent.id,
                name: ent.shortCode || ent.name || 'Division',
                fullName: ent.name || 'Division',
                onSite: entOnSite,
                mtdInvoiced: entMtd,
                color: ent.color || '#6366f1',
            };
        }).filter(s => s.onSite > 0 || s.mtdInvoiced > 0);

        return {
            totalInvoiced,
            netLabor,
            invoicedToday,
            unpaidInvoicesCount: unpaidInvoices.length,
            unpaidInvoicesTotal,
            predictedDailyRevenue,
            predictedDailyCost,
            predictedDailyProfit,
            predictedDailyMarginPct,
            dailyLaborCost,
            dailyPartsCost: dailyPurchasesCost + dailyPOCost,
            mtdTotalCosts,
            mtdNetEstimate,
            scheduledHoursToday,
            dailyCapacityHours,
            utilizationPct,
            workshopOnSiteCount,
            offSitePartnerCount,
            storageOnSiteCount,
            rentalsOutCount,
            totalVehiclesInCare,
            unallocatedJobsCount,
            awaitingPartsCount,
            readyToInvoiceCount: readyToInvoiceJobs.length,
            readyToInvoiceValue,
            openEstimatesCount: openEstimates.length,
            openEstimatesTotal,
            activeJobsCount: activeJobs.length,
            completedTodayCount: completedToday.length,
            urgentInquiries,
            urgentFindingsCount,
            showroomStockCount: activeSaleStock.length,
            showroomStockValue,
            depositsHeld,
            activeProspectsCount,
            absentTodayCount,
            pendingAbsenceCount,
            entitySnapshots,
        };
    }, [invoices, estimates, jobs, inquiries, purchases, purchaseOrders, saleVehicles, prospects, storageBookings, rentalBookings, engineers, businessEntities, absenceRequests, selectedEntityId]);

    // Render UK Registration Plate badge
    const renderUKPlate = (vrm: string) => {
        const cleanVrm = (vrm || 'NO REG').toUpperCase().trim();
        return (
            <div className="inline-flex items-center rounded-md overflow-hidden shadow-xs border border-slate-700/60 font-mono font-bold text-xs select-none shrink-0">
                <div className="bg-blue-700 text-white px-1 py-0.5 text-[9px] font-black flex flex-col items-center justify-center leading-none">
                    <span className="text-[7px]">🇬🇧</span>
                    <span className="text-[7px] tracking-tighter">UK</span>
                </div>
                <div className="bg-gradient-to-b from-amber-300 to-amber-400 text-slate-950 px-2 py-0.5 tracking-wider font-black">
                    {cleanVrm}
                </div>
            </div>
        );
    };

    // Render Scheduled Arrival Date & Vehicle Status Badge
    const renderScheduledArrivalBadge = (j: Job) => {
        const rawDate = getEffectiveJobScheduledDate(j);
        const arrivalDateFormatted = formatScheduledArrivalDate(rawDate || undefined);
        const startSeg = j.segments?.find(s => s.scheduledStartSegment !== null && s.scheduledStartSegment !== undefined)?.scheduledStartSegment;
        const timeStr = (startSeg !== undefined && startSeg !== null && TIME_SEGMENTS[startSeg]) ? TIME_SEGMENTS[startSeg] : null;
        const todayStr = new Date().toISOString().split('T')[0];
        const isToday = rawDate ? rawDate.split('T')[0] === todayStr : false;

        return (
            <div className="flex items-center justify-between gap-2 text-[11px] bg-slate-950/70 px-2.5 py-1.5 rounded-xl border border-slate-800/80 my-2">
                <div className="flex items-center gap-1.5 text-slate-300 min-w-0">
                    <CalendarDays size={12} className="text-indigo-400 shrink-0" />
                    <span className="text-slate-400 font-medium">Arrival:</span>
                    <span className={`font-bold truncate ${isToday ? 'text-indigo-300' : 'text-slate-200'}`}>
                        {arrivalDateFormatted}
                    </span>
                    {timeStr && (
                        <span className="text-indigo-400 font-bold shrink-0 flex items-center gap-0.5 ml-1">
                            <Clock size={10} /> {timeStr}
                        </span>
                    )}
                </div>
                {j.vehicleStatus && (
                    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${j.vehicleStatus === 'On Site'
                            ? 'bg-emerald-950/70 text-emerald-300 border-emerald-800/60'
                            : j.vehicleStatus === 'Awaiting Arrival'
                                ? 'bg-sky-950/70 text-sky-300 border-sky-800/60'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}>
                        {j.vehicleStatus}
                    </span>
                )}
            </div>
        );
    };

    return (
        <div className="h-full w-full flex-1 overflow-y-auto overscroll-y-contain -webkit-overflow-scrolling-touch bg-slate-950 text-slate-100 flex flex-col font-sans pb-32 touch-pan-y">
            {isDev() && (
                <div className="bg-amber-400 text-slate-950 text-[11px] font-black uppercase tracking-widest py-1 px-3 text-center flex items-center justify-center gap-1.5 shadow-sm z-40 shrink-0">
                    <AlertTriangle size={13} /> DEV ENVIRONMENT — TEST DATA ONLY
                </div>
            )}
            {/* Top Bar: Frosted Glass & Safe Area */}
            <header className="sticky top-0 z-30 bg-slate-900/90 backdrop-blur-xl border-b border-slate-800/80 px-3.5 pt-[max(12px,calc(env(safe-area-inset-top,0px)+0.5rem))] pb-2.5 shadow-md">
                <div className="flex items-center justify-between max-w-2xl mx-auto w-full">
                    {/* Brand & User Chip */}
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-600 to-indigo-500 flex items-center justify-center text-white font-black text-sm shadow-md shadow-indigo-600/30">
                            {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : 'B'}
                        </div>
                        <div>
                            <div className="flex items-center gap-1.5">
                                <span className="text-xs font-black uppercase tracking-wider text-white">
                                    {currentUser.name || 'Technician'}
                                </span>
                                <span className="text-[9px] px-1.5 py-0.2 rounded-full font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                    {currentUser.role || 'Bay'}
                                </span>
                            </div>
                            <p className="text-[10px] text-slate-400 font-medium flex items-center gap-1.5">
                                <span>Brookspeed Intelligent Scheduler</span>
                                <span className="font-mono text-indigo-400/90 text-[9px]">v{typeof __APP_VERSION_NUM__ !== 'undefined' ? __APP_VERSION_NUM__ : '8.02.001'}</span>
                            </p>
                        </div>
                    </div>

                    {/* Offline / Online Pill & Desktop Switcher */}
                    <div className="flex items-center gap-1.5">
                        <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${isOnline
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/40 animate-pulse'
                            }`}>
                            <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                            <span>{isOnline ? 'Online' : 'Offline'}</span>
                            {pendingCount > 0 && (
                                <span className="bg-amber-400 text-slate-950 px-1.5 py-0.2 rounded-full text-[9px] font-black ml-0.5">
                                    {pendingCount}
                                </span>
                            )}
                        </div>

                        {pendingCount > 0 && isOnline && (
                            <button
                                onClick={() => triggerSync()}
                                disabled={isSyncing}
                                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 border border-slate-700 active:scale-95"
                                title="Sync pending changes"
                            >
                                <RefreshCw size={13} className={isSyncing ? 'animate-spin text-indigo-400' : ''} />
                            </button>
                        )}

                        {onOpenHelpCentre && (
                            <button
                                onClick={onOpenHelpCentre}
                                className="p-1.5 px-2 rounded-lg bg-slate-800/90 hover:bg-slate-800 text-indigo-300 border border-slate-700/80 text-[11px] font-semibold flex items-center gap-1 active:scale-95 transition"
                                title="Open Help & CPD"
                            >
                                <HelpCircle size={13} />
                                <span className="hidden xs:inline">CPD</span>
                            </button>
                        )}

                        <button
                            onClick={onSwitchToDesktop}
                            className="p-1.5 px-2 rounded-lg bg-slate-800/90 hover:bg-slate-800 text-slate-300 border border-slate-700/80 text-[11px] font-semibold flex items-center gap-1 active:scale-95 transition"
                            title="Return to Desktop View"
                        >
                            <Monitor size={13} />
                            <span className="hidden sm:inline">Desktop</span>
                        </button>
                    </div>
                </div>

                {/* Universal Business Entity Switcher Strip - Available on ALL tabs past the landing page */}
                {businessEntities.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-slate-800/80 max-w-2xl mx-auto w-full">
                        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide py-0.5 px-0.5">
                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1 shrink-0 mr-1">
                                <Building2 size={12} className="text-amber-400" />
                                Entity:
                            </span>
                            <button
                                type="button"
                                onClick={() => onSelectEntity('all')}
                                className={`px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap transition border cursor-pointer shrink-0 ${selectedEntityId === 'all' || !selectedEntityId
                                        ? 'bg-gradient-to-r from-amber-500 to-indigo-600 text-white border-amber-400/60 shadow-xs'
                                        : 'bg-slate-800/80 text-slate-300 hover:text-white border-slate-700/80'
                                    }`}
                            >
                                All Entities
                            </button>
                            {businessEntities.map(e => {
                                const isSelected = selectedEntityId === e.id;
                                return (
                                    <button
                                        key={e.id}
                                        type="button"
                                        onClick={() => onSelectEntity(e.id)}
                                        className={`px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap transition border cursor-pointer shrink-0 flex items-center gap-1 ${isSelected
                                                ? 'bg-indigo-600 text-white border-indigo-400 shadow-xs'
                                                : 'bg-slate-800/80 text-slate-300 hover:text-white border-slate-700/80'
                                            }`}
                                    >
                                        <span>{e.name}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Offline Alert Strip */}
                {!isOnline && (
                    <div className="mt-2 p-1.5 px-3 bg-amber-500/15 border border-amber-500/30 rounded-xl text-amber-200 text-[11px] flex items-center justify-between max-w-2xl mx-auto">
                        <div className="flex items-center gap-1.5">
                            <AlertTriangle size={13} className="text-amber-400 shrink-0" />
                            <span>Holding 7 days offline. Status & findings queued safely.</span>
                        </div>
                        {pendingCount > 0 && (
                            <span className="font-bold text-[10px] bg-amber-400 text-slate-950 px-1.5 py-0.5 rounded-full">
                                {pendingCount} queued
                            </span>
                        )}
                    </div>
                )}
            </header>

            {/* TAB 1: SCHEDULE / BAY VIEW */}
            {activeTab === 'schedule' && (
                <div className="flex flex-col flex-1">
                    {/* Compact 7-Day Rolling Selector (48px high) */}
                    <div className="bg-slate-900/40 border-b border-slate-800/80 py-2 px-3 shrink-0">
                        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide max-w-2xl mx-auto px-1">
                            {weekDays.map(d => {
                                const isSelected = selectedDate === d.dateStr;
                                return (
                                    <button
                                        key={d.dateStr}
                                        onClick={() => setSelectedDate(d.dateStr)}
                                        className={`flex flex-col items-center justify-center min-w-[54px] py-1.5 px-1 rounded-xl transition-all relative border active:scale-95 cursor-pointer ${isSelected
                                                ? 'bg-indigo-600 text-white border-indigo-400 shadow-md shadow-indigo-600/30'
                                                : 'bg-slate-900/90 text-slate-400 hover:text-slate-200 border-slate-800'
                                            }`}
                                    >
                                        <span className="text-[10px] font-bold tracking-tight uppercase opacity-85">
                                            {d.dayName}
                                        </span>
                                        <span className="text-sm font-black mt-0.5">
                                            {d.dayNum}
                                        </span>
                                        {d.count > 0 && (
                                            <span className={`absolute -top-1 -right-1 w-4 h-4 rounded-full text-[9px] font-black flex items-center justify-center shadow-xs ${isSelected ? 'bg-amber-400 text-slate-950' : 'bg-indigo-600 text-white'
                                                }`}>
                                                {d.count}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Technician Filter Pill Strip for Directors & Managers */}
                    {isDirectorOrAdmin && engineers.length > 0 && (
                        <div className="bg-slate-900/60 border-b border-slate-800/80 py-2 px-3 shrink-0">
                            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide max-w-2xl mx-auto px-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1 shrink-0 mr-1">
                                    <Users size={12} className="text-indigo-400" />
                                    Tech:
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setSelectedEngineerFilter('all')}
                                    className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition border cursor-pointer ${selectedEngineerFilter === 'all'
                                            ? 'bg-indigo-600 text-white border-indigo-400 shadow-xs'
                                            : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                                        }`}
                                >
                                    All Technicians
                                </button>
                                {engineers.map(eng => {
                                    const engJobCount = jobs.filter(j => {
                                        const jDate = j.scheduledDate ? j.scheduledDate.split('T')[0] : '';
                                        return jDate === selectedDate && j.segments && j.segments.some(s => s.engineerId === eng.id);
                                    }).length;

                                    return (
                                        <button
                                            key={eng.id}
                                            type="button"
                                            onClick={() => setSelectedEngineerFilter(eng.id)}
                                            className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition border flex items-center gap-1.5 cursor-pointer ${selectedEngineerFilter === eng.id
                                                    ? 'bg-indigo-600 text-white border-indigo-400 shadow-xs'
                                                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                                                }`}
                                        >
                                            <span>{eng.name}</span>
                                            {engJobCount > 0 && (
                                                <span className={`w-4 h-4 rounded-full text-[9px] font-black flex items-center justify-center ${selectedEngineerFilter === eng.id ? 'bg-white text-indigo-700' : 'bg-slate-800 text-slate-300'
                                                    }`}>
                                                    {engJobCount}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Job Stream Content */}
                    <main className="flex-1 p-3.5 max-w-2xl w-full mx-auto space-y-3">
                        {/* Quick Filter Input */}
                        <div className="relative">
                            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                            <input
                                type="text"
                                value={searchFilter}
                                onChange={e => setSearchFilter(e.target.value)}
                                placeholder="Filter jobs by VRM, make, or task..."
                                className="w-full bg-slate-900/80 border border-slate-800 rounded-xl pl-9 pr-8 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                            />
                            {searchFilter && (
                                <button
                                    onClick={() => setSearchFilter('')}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>

                        {/* Active In-Progress Quick Banner (if any) */}
                        {inProgressJob && (
                            <div
                                onClick={() => setActiveTab('cockpit')}
                                className="bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-950 border border-indigo-500/50 rounded-2xl p-3 shadow-lg shadow-indigo-950/40 flex items-center justify-between cursor-pointer active:scale-[0.99] transition"
                            >
                                <div className="flex items-center gap-3 truncate">
                                    <div className="w-9 h-9 rounded-xl bg-indigo-600/30 border border-indigo-500/40 flex items-center justify-center text-indigo-400 shrink-0">
                                        <PlayCircle size={20} className="animate-pulse" />
                                    </div>
                                    <div className="truncate">
                                        <div className="flex items-center gap-1.5">
                                            <span className="text-[10px] uppercase font-black tracking-wider text-indigo-400">
                                                Active Cockpit
                                            </span>
                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                                        </div>
                                        <p className="text-xs font-bold text-white truncate">
                                            {vehicles.find(v => v.id === inProgressJob.vehicleId)?.registration || inProgressJob.vehicleRegistration || 'Vehicle'} • {inProgressJob.description}
                                        </p>
                                    </div>
                                </div>
                                <span className="text-xs font-bold text-indigo-300 flex items-center gap-1 shrink-0 ml-2">
                                    View <ChevronRight size={14} />
                                </span>
                            </div>
                        )}

                        {/* Jobs List */}
                        {dayJobs.length === 0 ? (
                            <div className="text-center py-14 px-4 bg-slate-900/40 rounded-2xl border border-slate-800/60">
                                <CheckCircle2 size={36} className="mx-auto text-slate-600 mb-2" />
                                <h3 className="text-sm font-bold text-slate-300">No Jobs Scheduled</h3>
                                <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                                    No tasks allocated to your bay for {formatReadableDate(selectedDate)}.
                                </p>
                            </div>
                        ) : (
                            dayJobs.map(job => {
                                const vehicle = vehicles.find(v => v.id === job.vehicleId);
                                const customer = customers.find(c => c.id === job.customerId);
                                const isInProgress = job.status === 'In Progress';
                                const isCompleted = job.status === 'Complete';
                                const isPaused = job.status === 'Paused';
                                const lift = job.segments?.[0]?.allocatedLift;

                                return (
                                    <div
                                        key={job.id}
                                        onClick={() => openJobAssessment(job)}
                                        className={`rounded-2xl p-3.5 transition-all shadow-md relative overflow-hidden border cursor-pointer hover:border-indigo-400/80 active:scale-[0.99] group ${isInProgress
                                                ? 'bg-slate-900/90 border-indigo-500/70 shadow-indigo-950/50 ring-1 ring-indigo-500/30'
                                                : isCompleted
                                                    ? 'bg-slate-900/50 border-emerald-900/40 opacity-90'
                                                    : 'bg-slate-900/70 border-slate-800/90'
                                            }`}
                                    >
                                        {/* Header: VRM, Model, Status */}
                                        <div className="flex items-start justify-between gap-2.5">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                {renderUKPlate(vehicle?.registration || job.vehicleRegistration || '')}
                                                <span className="text-xs font-bold text-slate-200">
                                                    {vehicle?.make || ''} {vehicle?.model || ''}
                                                </span>
                                                {lift && (
                                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-indigo-300 border border-slate-700">
                                                        Lift {lift}
                                                    </span>
                                                )}
                                                {isDirectorOrAdmin && (
                                                    (() => {
                                                        const assignedNames = (job.segments || [])
                                                            .map(s => engineers.find(e => e.id === s.engineerId)?.name)
                                                            .filter(Boolean);
                                                        return assignedNames.length > 0 ? (
                                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-950/70 text-indigo-300 border border-indigo-800/60 flex items-center gap-1">
                                                                <UserIcon size={9} />
                                                                {assignedNames.join(', ')}
                                                            </span>
                                                        ) : (
                                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                                                                Unallocated
                                                            </span>
                                                        );
                                                    })()
                                                )}
                                            </div>

                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <span className="text-[10px] text-indigo-400 font-semibold group-hover:text-indigo-300 flex items-center gap-0.5">
                                                    Assess &rarr;
                                                </span>
                                                <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0 ${isInProgress
                                                        ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40 animate-pulse'
                                                        : isCompleted
                                                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                                            : isPaused
                                                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                                                : 'bg-slate-800 text-slate-300 border-slate-700'
                                                    }`}>
                                                    {job.status}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Description */}
                                        <h3 className="text-sm font-bold text-white mt-2 leading-snug">
                                            {job.description}
                                        </h3>

                                        {/* Scheduled Arrival Date & Vehicle Status Badge */}
                                        {renderScheduledArrivalBadge(job)}

                                        {/* Customer & Parts Pill Row */}
                                        <div className="flex items-center justify-between text-xs text-slate-400 mt-2.5 pt-2 border-t border-slate-800/70">
                                            <div className="flex items-center gap-1.5 truncate">
                                                <UserIcon size={12} className="text-slate-500 shrink-0" />
                                                <span className="truncate">{customer ? `${customer.forename} ${customer.surname}` : 'Customer'}</span>
                                                {customer?.phone && (
                                                    <a
                                                        href={`tel:${customer.phone}`}
                                                        onClick={(e) => e.stopPropagation()}
                                                        className="p-1 rounded-md bg-slate-800 hover:bg-slate-750 text-indigo-400 ml-1 inline-flex items-center"
                                                        title="Call Customer"
                                                    >
                                                        <Phone size={10} />
                                                    </a>
                                                )}
                                            </div>

                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${job.partsStatus === 'Fully Received'
                                                    ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/50'
                                                    : job.partsStatus === 'Awaiting Order'
                                                        ? 'bg-rose-950/60 text-rose-300 border-rose-800/50'
                                                        : 'bg-slate-800 text-slate-400 border-slate-700'
                                                }`}>
                                                {job.partsStatus || 'No Parts'}
                                            </span>
                                        </div>

                                        {/* Primary Time-Clock Action */}
                                        <div className="mt-3 space-y-2">
                                            {job.vehicleStatus !== 'On Site' && !isInProgress && !isCompleted && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setActiveCheckInJob(job);
                                                    }}
                                                    className="w-full py-2.5 bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-emerald-950/30 active:scale-[0.98] transition cursor-pointer"
                                                >
                                                    <Camera size={14} /> Check In Vehicle + Photos
                                                </button>
                                            )}

                                            {!isInProgress && !isCompleted && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleUpdateJobStatus(job, 'In Progress');
                                                    }}
                                                    className="w-full py-2.5 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/30 active:scale-[0.98] transition cursor-pointer"
                                                >
                                                    <Play size={14} /> Clock In / Start Work
                                                </button>
                                            )}

                                            {isInProgress && (
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            const reason = window.prompt('Reason for pausing (e.g. Parts, Customer Approval):');
                                                            handleUpdateJobStatus(job, 'Paused', reason || undefined);
                                                        }}
                                                        className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-750 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer"
                                                    >
                                                        <PauseCircle size={14} /> Pause
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleUpdateJobStatus(job, 'Complete');
                                                        }}
                                                        className="flex-1 py-2.5 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-emerald-900/30 active:scale-[0.98] transition cursor-pointer"
                                                    >
                                                        <CheckCircle2 size={14} /> Complete Job
                                                    </button>
                                                </div>
                                            )}

                                            {isPaused && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleUpdateJobStatus(job, 'In Progress');
                                                    }}
                                                    className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer"
                                                >
                                                    <PlayCircle size={14} /> Resume Work
                                                </button>
                                            )}

                                            {isCompleted && (
                                                <div className="w-full py-1.5 bg-emerald-950/30 border border-emerald-800/40 text-emerald-300 rounded-xl text-xs font-bold text-center flex items-center justify-center gap-1.5">
                                                    <Check size={13} /> Completed & Signed Off
                                                </div>
                                            )}
                                        </div>

                                        {/* Secondary Tool Chips Row */}
                                        <div className="flex items-center gap-2 mt-2 pt-2 border-t border-slate-800/60">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setActiveFindingJob(job);
                                                }}
                                                className="flex-1 py-1.5 px-2.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
                                            >
                                                <AlertOctagon size={13} className="text-rose-400 shrink-0" />
                                                <span>Ramp Finding</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setActiveInspectionJob(job);
                                                }}
                                                className="flex-1 py-1.5 px-2.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/20 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
                                            >
                                                <ClipboardCheck size={13} className="text-indigo-400 shrink-0" />
                                                <span>Inspection</span>
                                            </button>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </main>
                </div>
            )}

            {/* TAB 2: ACTIVE COCKPIT MODE */}
            {activeTab === 'cockpit' && (
                <main className="flex-1 p-3.5 max-w-2xl w-full mx-auto space-y-3.5">
                    {/* Cockpit Header with Active Entity & Overall Counts */}
                    <div className="flex items-center justify-between gap-2">
                        <div>
                            <h2 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                                <Wrench size={16} className="text-indigo-400" />
                                <span>Fleet Cockpit: Live Workshop</span>
                            </h2>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                                Real-time status for <strong className="text-indigo-300 font-bold">{selectedEntityId && selectedEntityId !== 'all' ? (businessEntities.find(e => e.id === selectedEntityId)?.name || 'Selected Entity') : 'All Business Entities'}</strong>
                            </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                {cockpitVehicles.onRamps.length} on Lifts
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                {cockpitVehicles.allOnSite.length} on Site
                            </span>
                        </div>
                    </div>

                    {/* Engineer Personal Active Clock-In Card (if clocked into a job) */}
                    {!isDirectorOrAdmin && inProgressJob && (
                        <div className="bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-950 border border-indigo-500/60 rounded-2xl p-3.5 shadow-lg shadow-indigo-950/50 space-y-2.5">
                            <div className="flex items-center justify-between">
                                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                                    Your Active Bay Clock-In
                                </span>
                                {inProgressJob.segments?.[0]?.allocatedLift && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                        Lift {inProgressJob.segments[0].allocatedLift}
                                    </span>
                                )}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                                <div className="truncate">
                                    <div className="flex items-center gap-2">
                                        {renderUKPlate(vehicles.find(v => v.id === inProgressJob.vehicleId)?.registration || inProgressJob.vehicleRegistration || '')}
                                        <span className="text-xs font-bold text-white truncate">
                                            {vehicles.find(v => v.id === inProgressJob.vehicleId)?.make} {vehicles.find(v => v.id === inProgressJob.vehicleId)?.model}
                                        </span>
                                    </div>
                                    <p className="text-xs text-slate-300 truncate mt-1">{inProgressJob.description}</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => {
                                        const reason = window.prompt('Reason for pausing:');
                                        handleUpdateJobStatus(inProgressJob, 'Paused', reason || undefined);
                                    }}
                                    className="py-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-amber-300 border border-amber-500/30 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1 active:scale-95 transition cursor-pointer"
                                >
                                    <PauseCircle size={14} /> Pause
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleUpdateJobStatus(inProgressJob, 'Complete')}
                                    className="py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1 shadow-md shadow-emerald-900/40 active:scale-95 transition cursor-pointer"
                                >
                                    <CheckCircle2 size={14} /> Complete
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Stage Filter Pills Bar */}
                    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-2 shadow-xs">
                        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide py-0.5">
                            {[
                                { key: 'on-ramps', label: 'On Ramps', count: cockpitVehicles.onRamps.length, icon: Layers },
                                { key: 'all-onsite', label: 'All On Site', count: cockpitVehicles.allOnSite.length, icon: Car },
                                { key: 'checked-in', label: 'Checked In', count: cockpitVehicles.checkedIn.length, icon: CheckCircle2 },
                                { key: 'in-workshop', label: 'In Workshop', count: cockpitVehicles.inWorkshop.length, icon: PlayCircle },
                                { key: 'awaiting-parts', label: 'Awaiting Parts', count: cockpitVehicles.awaitingParts.length, icon: AlertTriangle },
                                { key: 'complete', label: 'Job Complete', count: cockpitVehicles.complete.length, icon: Check },
                                { key: 'ready-invoice', label: 'Ready to Invoice', count: cockpitVehicles.readyInvoice.length, icon: FileText },
                                { key: 'invoiced', label: 'Invoiced', count: cockpitVehicles.invoiced.length, icon: CheckCircle2 }
                            ].map(filterItem => {
                                const isSelected = cockpitFilter === filterItem.key;
                                const IconComponent = filterItem.icon;
                                return (
                                    <button
                                        key={filterItem.key}
                                        type="button"
                                        onClick={() => setCockpitFilter(filterItem.key as any)}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition border flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95 ${isSelected
                                                ? 'bg-indigo-600 text-white border-indigo-400 shadow-md shadow-indigo-600/30'
                                                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                                            }`}
                                    >
                                        <IconComponent size={13} className={isSelected ? 'text-white' : 'text-slate-400'} />
                                        <span>{filterItem.label}</span>
                                        <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${isSelected ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-300'
                                            }`}>
                                            {filterItem.count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Cockpit Search Filter */}
                    <div className="relative">
                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                        <input
                            type="text"
                            value={cockpitSearch}
                            onChange={e => setCockpitSearch(e.target.value)}
                            placeholder="Search vehicles on site by VRM, make, or customer..."
                            className="w-full bg-slate-900/80 border border-slate-800 rounded-xl pl-9 pr-8 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                        />
                        {cockpitSearch && (
                            <button
                                onClick={() => setCockpitSearch('')}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>

                    {/* Vehicles Cards List */}
                    {displayedCockpitJobs.length === 0 ? (
                        <div className="text-center py-14 px-4 bg-slate-900/40 rounded-2xl border border-slate-800/60">
                            <Car size={36} className="mx-auto text-slate-600 mb-2" />
                            <h3 className="text-sm font-bold text-slate-300">No Vehicles Found</h3>
                            <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                                No vehicles in this business entity match the "{cockpitFilter.replace('-', ' ')}" filter.
                            </p>
                            <button
                                type="button"
                                onClick={() => { setCockpitFilter('all-onsite'); setCockpitSearch(''); }}
                                className="mt-3 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 text-xs font-semibold cursor-pointer active:scale-95 transition"
                            >
                                View All On Site ({cockpitVehicles.allOnSite.length})
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {displayedCockpitJobs.map(job => {
                                const veh = vehicles.find(v => v.id === job.vehicleId);
                                const cust = customers.find(c => c.id === job.customerId);
                                const engNames = (job.segments || []).map(s => engineers.find(e => e.id === s.engineerId)?.name).filter(Boolean);
                                const lift = job.segments?.[0]?.allocatedLift;
                                const isInProgress = job.status === 'In Progress';
                                const isCompleted = job.status === 'Complete' || job.status === 'Pending QC';
                                const isPaused = job.status === 'Paused' || job.status === 'Awaiting Parts';
                                const isReadyToInvoice = isCompleted && !job.invoiceId && job.status !== 'Invoiced';
                                const isInvoiced = job.status === 'Invoiced' || Boolean(job.invoiceId);
                                const isCheckedIn = (job.vehicleStatus === 'On Site' || job.status === 'Booked In') && !isInProgress && !isCompleted;

                                // Location badge details
                                const locationLabel = job.vehicleStatus || (isInProgress ? 'On Site' : 'Awaiting Arrival');
                                const isLocationOnSite = locationLabel === 'On Site' || isInProgress;

                                return (
                                    <div
                                        key={job.id}
                                        onClick={() => openJobAssessment(job)}
                                        className={`rounded-2xl p-3.5 border transition-all shadow-md space-y-2.5 relative overflow-hidden cursor-pointer hover:border-indigo-400/80 active:scale-[0.99] group ${isInProgress
                                                ? 'bg-gradient-to-br from-indigo-950/60 via-slate-900 to-slate-900 border-indigo-500/70 shadow-indigo-950/50'
                                                : isReadyToInvoice
                                                    ? 'bg-gradient-to-br from-purple-950/40 via-slate-900 to-slate-900 border-purple-500/40'
                                                    : isCompleted
                                                        ? 'bg-slate-900/80 border-emerald-800/40'
                                                        : isPaused
                                                            ? 'bg-slate-900/80 border-amber-800/40'
                                                            : 'bg-slate-900/70 border-slate-800/90'
                                            }`}
                                    >
                                        {/* Row 1: VRM, Model, Ramp Lift & Stage Badges */}
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                {renderUKPlate(veh?.registration || job.vehicleRegistration || '')}
                                                <span className="text-xs font-bold text-white">
                                                    {veh?.make || ''} {veh?.model || ''}
                                                </span>
                                                {lift && (
                                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-indigo-300 border border-slate-700 flex items-center gap-1">
                                                        <Layers size={10} /> Lift {lift}
                                                    </span>
                                                )}
                                                {job.keyNumber && (
                                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                                                        <Key size={9} /> Key #{job.keyNumber}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-1 shrink-0">
                                                <span className="text-[10px] text-indigo-400 font-semibold group-hover:text-indigo-300 mr-1 flex items-center gap-0.5">
                                                    Assess &rarr;
                                                </span>
                                                {/* Physical Location Badge */}
                                                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${isLocationOnSite
                                                        ? 'bg-emerald-950/70 text-emerald-300 border-emerald-800/60'
                                                        : locationLabel === 'Awaiting Arrival'
                                                            ? 'bg-sky-950/70 text-sky-300 border-sky-800/60'
                                                            : locationLabel === 'Awaiting Collection'
                                                                ? 'bg-purple-950/70 text-purple-300 border-purple-800/60'
                                                                : 'bg-slate-800 text-slate-400 border-slate-700'
                                                    }`}>
                                                    {isLocationOnSite ? '📍 On Site' : locationLabel}
                                                </span>

                                                {/* Workflow Stage Badge */}
                                                <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border flex items-center gap-1 ${isInProgress
                                                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 animate-pulse'
                                                        : isInvoiced
                                                            ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                                                            : isReadyToInvoice
                                                                ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                                                                : isCompleted
                                                                    ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                                                                    : isPaused
                                                                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                                                        : isCheckedIn
                                                                            ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                                                                            : 'bg-slate-800 text-slate-300 border-slate-700'
                                                    }`}>
                                                    {isInProgress && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />}
                                                    <span>{isInProgress ? 'On Ramp' : isReadyToInvoice ? 'Ready to Invoice' : isInvoiced ? 'Invoiced' : isCheckedIn ? 'Checked In' : isCompleted ? 'Complete' : isPaused ? 'Awaiting Parts' : job.status}</span>
                                                </span>
                                            </div>
                                        </div>

                                        {/* Description */}
                                        <h3 className="text-sm font-bold text-slate-100 leading-snug">
                                            {job.description}
                                        </h3>

                                        {/* Scheduled Arrival Date & Vehicle Status Badge */}
                                        {renderScheduledArrivalBadge(job)}

                                        {/* Details Row: Customer, Tech, Parts */}
                                        <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800/80">
                                            <div className="flex items-center gap-1.5 truncate">
                                                <UserIcon size={11} className="text-indigo-400 shrink-0" />
                                                <span className="text-indigo-300 font-semibold truncate">
                                                    Tech: {engNames.length > 0 ? engNames.join(', ') : 'Unassigned'}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                {cust && (
                                                    <span className="truncate max-w-[120px] text-right">
                                                        {cust.forename} {cust.surname}
                                                    </span>
                                                )}
                                                {cust?.phone && (
                                                    <a
                                                        href={`tel:${cust.phone}`}
                                                        onClick={(e) => e.stopPropagation()}
                                                        className="p-1 rounded-md bg-slate-800 hover:bg-slate-750 text-indigo-400 inline-flex items-center"
                                                        title="Call Client"
                                                    >
                                                        <Phone size={10} />
                                                    </a>
                                                )}
                                            </div>
                                        </div>

                                        {/* Action Buttons Row */}
                                        <div className="pt-2 border-t border-slate-800/80 space-y-2">
                                            {!isLocationOnSite && !isCompleted && !isInvoiced && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setActiveCheckInJob(job);
                                                    }}
                                                    className="w-full py-2 bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-emerald-950/30 active:scale-[0.98] transition cursor-pointer"
                                                >
                                                    <Camera size={13} /> Check In Vehicle + Photos
                                                </button>
                                            )}

                                            {/* Primary Workflow State Button */}
                                            {!isInProgress && !isCompleted && !isInvoiced && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleUpdateJobStatus(job, 'In Progress');
                                                    }}
                                                    className="w-full py-2 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/30 active:scale-[0.98] transition cursor-pointer"
                                                >
                                                    <Play size={13} /> Clock In / Start on Ramp
                                                </button>
                                            )}

                                            {isInProgress && (
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            const reason = window.prompt('Reason for pausing (e.g. Parts, Customer Approval):');
                                                            handleUpdateJobStatus(job, 'Paused', reason || undefined);
                                                        }}
                                                        className="flex-1 py-2 bg-slate-800 hover:bg-slate-750 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer"
                                                    >
                                                        <PauseCircle size={14} /> Pause
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleUpdateJobStatus(job, 'Complete');
                                                        }}
                                                        className="flex-1 py-2 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-emerald-900/30 active:scale-[0.98] transition cursor-pointer"
                                                    >
                                                        <CheckCircle2 size={14} /> Complete Job
                                                    </button>
                                                </div>
                                            )}

                                            {isPaused && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleUpdateJobStatus(job, 'In Progress');
                                                    }}
                                                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer"
                                                >
                                                    <PlayCircle size={14} /> Resume Work
                                                </button>
                                            )}

                                            {isReadyToInvoice && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleUpdateJobStatus(job, 'Invoiced');
                                                    }}
                                                    className="w-full py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-purple-900/30 active:scale-[0.98] transition cursor-pointer"
                                                >
                                                    <FileText size={13} /> Ready to Invoice / Sign Off
                                                </button>
                                            )}

                                            {/* Secondary Tool Chips: Check-In Photos, Ramp Finding & Inspection */}
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setActiveCheckInJob(job);
                                                    }}
                                                    className="flex-1 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
                                                >
                                                    <Camera size={13} className="text-emerald-400" /> Check-In{(job.checkInPhotos?.length || 0) > 0 ? ` (${job.checkInPhotos!.length})` : ''}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setActiveFindingJob(job);
                                                    }}
                                                    className="flex-1 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
                                                >
                                                    <AlertOctagon size={13} className="text-rose-400" /> Ramp Finding
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setActiveInspectionJob(job);
                                                    }}
                                                    className="flex-1 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
                                                >
                                                    <ClipboardCheck size={13} className="text-indigo-400" /> Inspection
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </main>
            )}

            {/* TAB 3: QUICK RAMP FINDING STUDIO */}
            {activeTab === 'finding' && (
                <main className="flex-1 p-4 max-w-2xl w-full mx-auto space-y-4">
                    <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-4 shadow-xl text-center">
                        <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-600/20 border border-rose-500/30 text-rose-400 flex items-center justify-center mb-2">
                            <Camera size={24} />
                        </div>
                        <h2 className="text-base font-black text-white uppercase tracking-wider">
                            Ramp Finding Camera
                        </h2>
                        <p className="text-xs text-slate-400 max-w-xs mx-auto mt-1">
                            Snap immediate vehicle defect photos, assign severity, and notify front desk.
                        </p>

                        <div className="mt-4 space-y-2.5 text-left">
                            <div className="relative">
                                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={findingSearch}
                                    onChange={(e) => setFindingSearch(e.target.value)}
                                    placeholder="Search reg, customer, or job #..."
                                    className="w-full pl-9 pr-8 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                                />
                                {findingSearch && (
                                    <button
                                        type="button"
                                        onClick={() => setFindingSearch('')}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                                    >
                                        <X size={14} />
                                    </button>
                                )}
                            </div>

                            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                                Select Job Card to Associate Photos:
                            </span>
                            {jobs
                                .filter(j => {
                                    if (selectedEntityId && selectedEntityId !== 'all' && j.entityId !== selectedEntityId) return false;
                                    if (j.status === 'Closed' || j.status === 'Cancelled' || j.status === 'Archived' || j.status === 'Invoiced') return false;
                                    const q = findingSearch.trim().toLowerCase();
                                    if (!q) return true;
                                    const veh = vehicles.find(v => v.id === j.vehicleId);
                                    const cust = customers.find(c => c.id === j.customerId);
                                    const custName = cust ? `${cust.forename || ''} ${cust.surname || ''} ${cust.companyName || ''}` : '';
                                    return (
                                        j.id.toLowerCase().includes(q) ||
                                        (veh?.registration || j.vehicleRegistration || '').toLowerCase().includes(q) ||
                                        `${veh?.make || ''} ${veh?.model || ''}`.toLowerCase().includes(q) ||
                                        custName.toLowerCase().includes(q) ||
                                        (j.description || '').toLowerCase().includes(q)
                                    );
                                })
                                .sort((a, b) => {
                                    const score = (j: Job) =>
                                        (j.status === 'In Progress' ? 0 : j.vehicleStatus === 'On Site' ? 1 : j.status === 'Allocated' ? 2 : 3);
                                    return score(a) - score(b);
                                })
                                .map(j => {
                                    const veh = vehicles.find(v => v.id === j.vehicleId);
                                    const cust = customers.find(c => c.id === j.customerId);
                                    return (
                                        <button
                                            key={j.id}
                                            type="button"
                                            onClick={() => setActiveFindingJob(j)}
                                            className="w-full p-3 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 flex items-center justify-between gap-2 active:scale-95 transition text-left cursor-pointer"
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                {renderUKPlate(veh?.registration || j.vehicleRegistration || '')}
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span className="text-xs font-bold text-white truncate">
                                                            {veh?.make} {veh?.model}
                                                        </span>
                                                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${
                                                            j.status === 'In Progress'
                                                                ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30'
                                                                : j.vehicleStatus === 'On Site'
                                                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                                                    : 'bg-slate-700 text-slate-300 border-slate-600'
                                                        }`}>
                                                            {j.status}
                                                        </span>
                                                    </div>
                                                    <span className="text-[10px] text-slate-400 block truncate">
                                                        #{j.id}{cust ? ` • ${cust.forename} ${cust.surname}` : ''} • {j.description}
                                                    </span>
                                                </div>
                                            </div>
                                            <ChevronRight size={16} className="text-slate-500 shrink-0" />
                                        </button>
                                    );
                                })}
                        </div>
                    </div>
                </main>
            )}

            {/* TAB 4: INSPECTION STUDIO */}
            {activeTab === 'inspection' && (
                <main className="flex-1 p-4 max-w-2xl w-full mx-auto space-y-3">
                    <div className="flex items-center justify-between mb-1">
                        <h2 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                            <ClipboardCheck size={16} className="text-indigo-400" />
                            Inspection Sheets
                        </h2>
                        <span className="text-[10px] text-slate-400">
                            Select a job to inspect
                        </span>
                    </div>

                    {jobs.filter(j => {
                        if (selectedEntityId && selectedEntityId !== 'all' && j.entityId !== selectedEntityId) return false;
                        return j.status !== 'Complete' && j.status !== 'Closed';
                    }).map(j => {
                        const veh = vehicles.find(v => v.id === j.vehicleId);
                        const hasChecklist = (j.inspectionChecklist || []).length > 0;
                        const hasTyres = Boolean(j.tyreCheck);

                        return (
                            <div
                                key={j.id}
                                className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5 shadow-md flex items-center justify-between gap-3"
                            >
                                <div className="truncate">
                                    <div className="flex items-center gap-2 mb-1">
                                        {renderUKPlate(veh?.registration || j.vehicleRegistration || '')}
                                        <span className="text-xs font-bold text-slate-200">
                                            {veh?.make} {veh?.model}
                                        </span>
                                    </div>
                                    <p className="text-xs text-slate-400 truncate">
                                        {j.description}
                                    </p>
                                    {renderScheduledArrivalBadge(j)}
                                    <div className="flex items-center gap-2 mt-2">
                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${hasChecklist ? 'bg-emerald-950/50 text-emerald-300 border-emerald-800/40' : 'bg-slate-800 text-slate-400 border-slate-700'
                                            }`}>
                                            {hasChecklist ? 'Checklist Active' : 'No Checklist'}
                                        </span>
                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${hasTyres ? 'bg-indigo-950/50 text-indigo-300 border-indigo-800/40' : 'bg-slate-800 text-slate-400 border-slate-700'
                                            }`}>
                                            {hasTyres ? 'Tyres Logged' : 'No Tyres'}
                                        </span>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setActiveInspectionJob(j)}
                                    className="py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shrink-0 active:scale-95 transition cursor-pointer"
                                >
                                    Inspect
                                </button>
                            </div>
                        );
                    })}
                </main>
            )}

            {/* TAB 5: DIRECTOR POCKET */}
            {activeTab === 'director' && (
                <main className="flex-1 p-4 max-w-2xl w-full mx-auto space-y-4 pb-24">
                    {/* 1. Today's Predicted Revenue, Cost & Margin Pulse */}
                    <div className="bg-gradient-to-br from-emerald-950/90 via-slate-900 to-slate-900 border border-emerald-700/40 rounded-2xl p-4 shadow-xl">
                        <div className="flex items-center justify-between text-xs font-semibold mb-2">
                            <span className="flex items-center gap-1.5 text-emerald-300">
                                <PoundSterling size={14} className="text-emerald-400" />
                                Today&apos;s Predicted P&amp;L
                            </span>
                            <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                                directorKPIs.predictedDailyMarginPct >= 40
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                    : directorKPIs.predictedDailyMarginPct >= 20
                                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                        : 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                            }`}>
                                {directorKPIs.predictedDailyMarginPct}% Margin
                            </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                            <div>
                                <span className="text-[10px] uppercase font-bold text-slate-400 block">Pred. Revenue</span>
                                <span className="text-xl font-black text-white">{formatCurrency(directorKPIs.predictedDailyRevenue)}</span>
                            </div>
                            <div>
                                <span className="text-[10px] uppercase font-bold text-slate-400 block">Daily Cost</span>
                                <span className="text-xl font-black text-rose-300">{formatCurrency(directorKPIs.predictedDailyCost)}</span>
                            </div>
                            <div className="text-right">
                                <span className="text-[10px] uppercase font-bold text-slate-400 block">Net Est.</span>
                                <span className={`text-xl font-black ${directorKPIs.predictedDailyProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {formatCurrency(directorKPIs.predictedDailyProfit)}
                                </span>
                            </div>
                        </div>

                        <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
                            <span>Labor Cost: <strong className="text-slate-200">{formatCurrency(directorKPIs.dailyLaborCost)}</strong></span>
                            <span>Parts/POs: <strong className="text-slate-200">{formatCurrency(directorKPIs.dailyPartsCost)}</strong></span>
                            <span>Billed Today: <strong className="text-emerald-300">{formatCurrency(directorKPIs.invoicedToday)}</strong></span>
                        </div>
                    </div>

                    {/* 2. Cars On Site & Workshop Capacity */}
                    <div className="grid grid-cols-2 gap-2.5">
                        <button
                            type="button"
                            onClick={() => {
                                setCockpitFilter('all-onsite');
                                setActiveTab('cockpit');
                            }}
                            className="bg-slate-900 border border-slate-800 hover:border-indigo-500/50 rounded-2xl p-3.5 text-left shadow-sm transition active:scale-[0.98] cursor-pointer"
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                                    <Car size={13} className="text-sky-400" /> Cars On Site
                                </span>
                                <ChevronRight size={14} className="text-slate-500" />
                            </div>
                            <div className="text-2xl font-black text-white mt-1">{directorKPIs.totalVehiclesInCare}</div>
                            <div className="flex flex-wrap gap-1.5 mt-2 text-[10px] font-semibold">
                                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300">{directorKPIs.workshopOnSiteCount} Workshop</span>
                                {directorKPIs.storageOnSiteCount > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300">{directorKPIs.storageOnSiteCount} Storage</span>
                                )}
                                {directorKPIs.rentalsOutCount > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">{directorKPIs.rentalsOutCount} Loan Out</span>
                                )}
                            </div>
                        </button>

                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 text-left shadow-sm">
                            <div className="flex items-center justify-between">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                                    <Gauge size={13} className="text-indigo-400" /> Bay Utilisation
                                </span>
                                <span className="text-[11px] font-black text-indigo-300">{directorKPIs.utilizationPct}%</span>
                            </div>
                            <div className="text-2xl font-black text-white mt-1">
                                {directorKPIs.scheduledHoursToday.toFixed(1)}h <span className="text-xs font-semibold text-slate-400">/ {directorKPIs.dailyCapacityHours}h</span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden mt-2">
                                <div
                                    className={`h-full rounded-full ${directorKPIs.utilizationPct >= 85 ? 'bg-emerald-500' : directorKPIs.utilizationPct >= 55 ? 'bg-indigo-500' : 'bg-amber-500'}`}
                                    style={{ width: `${directorKPIs.utilizationPct}%` }}
                                />
                            </div>
                        </div>
                    </div>

                    {/* 3. Workshop Live Status Grid */}
                    <div className="grid grid-cols-4 gap-2">
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-2.5 text-center shadow-xs">
                            <Wrench size={16} className="mx-auto text-indigo-400 mb-1" />
                            <span className="text-lg font-black text-white">{directorKPIs.activeJobsCount}</span>
                            <span className="text-[9px] text-slate-400 block font-bold uppercase mt-0.5">On Lifts</span>
                        </div>

                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-2.5 text-center shadow-xs">
                            <CheckCircle2 size={16} className="mx-auto text-emerald-400 mb-1" />
                            <span className="text-lg font-black text-white">{directorKPIs.completedTodayCount}</span>
                            <span className="text-[9px] text-slate-400 block font-bold uppercase mt-0.5">Done Today</span>
                        </div>

                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-2.5 text-center shadow-xs">
                            <Clock size={16} className="mx-auto text-amber-400 mb-1" />
                            <span className="text-lg font-black text-white">{directorKPIs.unallocatedJobsCount}</span>
                            <span className="text-[9px] text-slate-400 block font-bold uppercase mt-0.5">Unallocated</span>
                        </div>

                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-2.5 text-center shadow-xs">
                            <AlertOctagon size={16} className="mx-auto text-rose-400 mb-1" />
                            <span className="text-lg font-black text-white">{directorKPIs.urgentFindingsCount}</span>
                            <span className="text-[9px] text-slate-400 block font-bold uppercase mt-0.5">Urgent Fixes</span>
                        </div>
                    </div>

                    {/* 4. WIP & Cashflow Pipeline */}
                    <div className="grid grid-cols-2 gap-2.5">
                        <button
                            type="button"
                            onClick={() => {
                                setCockpitFilter('ready-invoice');
                                setActiveTab('cockpit');
                            }}
                            className="bg-slate-900 border border-slate-800 hover:border-emerald-500/40 rounded-2xl p-3 text-left transition active:scale-[0.98] cursor-pointer"
                        >
                            <span className="text-[10px] font-bold uppercase text-emerald-400 block">Ready to Invoice ({directorKPIs.readyToInvoiceCount})</span>
                            <span className="text-lg font-black text-white">{formatCurrency(directorKPIs.readyToInvoiceValue)}</span>
                            <span className="text-[10px] text-slate-400 block mt-0.5">Completed WIP waiting bill</span>
                        </button>

                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 text-left">
                            <span className="text-[10px] font-bold uppercase text-amber-400 block">Unpaid Invoices ({directorKPIs.unpaidInvoicesCount})</span>
                            <span className="text-lg font-black text-white">{formatCurrency(directorKPIs.unpaidInvoicesTotal)}</span>
                            <span className="text-[10px] text-slate-400 block mt-0.5">Awaiting Parts: {directorKPIs.awaitingPartsCount} jobs</span>
                        </div>
                    </div>

                    {/* 5. MTD Revenue & Profit Hero Card */}
                    <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-900 border border-indigo-900/60 rounded-2xl p-4 shadow-xl relative overflow-hidden">
                        <div className="flex items-center justify-between text-xs text-indigo-300 font-semibold mb-1">
                            <span className="flex items-center gap-1.5">
                                <TrendingUp size={14} className="text-indigo-400" />
                                Month to Date Billing
                            </span>
                            <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                {new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
                            </span>
                        </div>

                        <div className="flex items-baseline justify-between mt-1">
                            <div className="text-3xl font-black text-white tracking-tight">
                                {formatCurrency(directorKPIs.totalInvoiced)}
                            </div>
                            <div className="text-right">
                                <span className="text-[10px] uppercase text-slate-400 block">MTD Net (ex-POs)</span>
                                <span className={`text-sm font-black ${directorKPIs.mtdNetEstimate >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {formatCurrency(directorKPIs.mtdNetEstimate)}
                                </span>
                            </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-800/80 text-xs">
                            <div>
                                <span className="text-slate-400 block text-[10px] uppercase font-bold">Labor Billed</span>
                                <span className="font-bold text-slate-200">{formatCurrency(directorKPIs.netLabor)}</span>
                            </div>
                            <div>
                                <span className="text-slate-400 block text-[10px] uppercase font-bold">MTD Parts/POs</span>
                                <span className="font-bold text-rose-300">{formatCurrency(directorKPIs.mtdTotalCosts)}</span>
                            </div>
                            <div>
                                <span className="text-slate-400 block text-[10px] uppercase font-bold">Open Quotes ({directorKPIs.openEstimatesCount})</span>
                                <span className="font-bold text-slate-200">{formatCurrency(directorKPIs.openEstimatesTotal)}</span>
                            </div>
                        </div>
                    </div>

                    {/* 6. Sales & Dealership Pulse (Cars & Motorcycles) */}
                    {(directorKPIs.showroomStockCount > 0 || directorKPIs.activeProspectsCount > 0) && (
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm">
                            <div className="flex items-center justify-between mb-2.5">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                                    <ShoppingBag size={14} className="text-rose-400" />
                                    Sales &amp; Showroom Pulse
                                </h3>
                                <span className="text-[10px] text-slate-400">{directorKPIs.activeProspectsCount} Active Leads</span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-xs">
                                <div className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/50">
                                    <span className="text-[10px] text-slate-400 uppercase font-bold block">Showroom Stock</span>
                                    <span className="text-base font-black text-white">{directorKPIs.showroomStockCount} units</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/50">
                                    <span className="text-[10px] text-slate-400 uppercase font-bold block">Stock Value</span>
                                    <span className="text-base font-black text-indigo-300">{formatCurrency(directorKPIs.showroomStockValue)}</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/50">
                                    <span className="text-[10px] text-slate-400 uppercase font-bold block">Deposits Held</span>
                                    <span className="text-base font-black text-emerald-400">{formatCurrency(directorKPIs.depositsHeld)}</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* 7. Division Breakdown (tap to filter) */}
                    {directorKPIs.entitySnapshots.length > 1 && (
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm">
                            <div className="flex items-center justify-between mb-2.5">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                                    <Building2 size={14} className="text-indigo-400" />
                                    By Division
                                </h3>
                                {selectedEntityId && selectedEntityId !== 'all' && (
                                    <button
                                        type="button"
                                        onClick={() => onSelectEntity('all')}
                                        className="text-[10px] font-bold text-indigo-400 hover:underline cursor-pointer"
                                    >
                                        Show All
                                    </button>
                                )}
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                {directorKPIs.entitySnapshots.map(ent => (
                                    <button
                                        key={ent.id}
                                        type="button"
                                        onClick={() => onSelectEntity(ent.id)}
                                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                                            selectedEntityId === ent.id
                                                ? 'bg-indigo-950/60 border-indigo-500'
                                                : 'bg-slate-800/50 border-slate-700/50 hover:border-slate-600'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold text-white truncate">{ent.fullName}</span>
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 shrink-0 ml-1">
                                                {ent.onSite} on site
                                            </span>
                                        </div>
                                        <div className="text-[11px] text-slate-400 mt-1">
                                            MTD: <strong className="text-slate-200">{formatCurrency(ent.mtdInvoiced)}</strong>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Team Attendance / Pending Leave Alert */}
                    {(directorKPIs.absentTodayCount > 0 || directorKPIs.pendingAbsenceCount > 0) && (
                        <div className="bg-slate-900 border border-amber-500/30 rounded-2xl px-4 py-3 flex items-center justify-between text-xs">
                            <span className="flex items-center gap-2 text-amber-200 font-semibold">
                                <Users size={14} className="text-amber-400" />
                                Team: {directorKPIs.absentTodayCount} off today
                            </span>
                            {directorKPIs.pendingAbsenceCount > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold text-[10px] border border-amber-500/30">
                                    {directorKPIs.pendingAbsenceCount} Leave Pending
                                </span>
                            )}
                        </div>
                    )}

                    {/* 8. Urgent Inquiries Stream */}
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm">
                        <div className="flex items-center justify-between mb-3">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                                <Sparkles size={14} className="text-amber-400" />
                                Action Enquiries ({directorKPIs.urgentInquiries.length})
                            </h3>
                            <span className="text-[10px] text-slate-400">Tap to dial</span>
                        </div>

                        <div className="space-y-2">
                            {directorKPIs.urgentInquiries.length === 0 ? (
                                <p className="text-xs text-slate-500 py-3 text-center">No urgent enquiries waiting.</p>
                            ) : (
                                directorKPIs.urgentInquiries.map(inq => (
                                    <div
                                        key={inq.id}
                                        className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 flex items-center justify-between gap-2"
                                    >
                                        <div
                                            onClick={() => onOpenInquiry?.(inq)}
                                            className="truncate cursor-pointer flex-1"
                                        >
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-xs font-bold text-white truncate">{inq.fromName}</span>
                                                {inq.vehicleRegistration && (
                                                    <span className="text-[9px] font-mono font-bold px-1 rounded bg-yellow-400 text-black">
                                                        {inq.vehicleRegistration}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-[11px] text-slate-400 truncate mt-0.5">{inq.subject || inq.message}</p>
                                        </div>

                                        {(inq.fromPhone || inq.fromContact) && (
                                            <a
                                                href={`tel:${inq.fromPhone || inq.fromContact}`}
                                                className="p-2 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 rounded-lg active:scale-95 transition shrink-0"
                                                title="Call Client"
                                            >
                                                <Phone size={13} />
                                            </a>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </main>
            )}

            {/* FLOATING GLASSMORPHIC BOTTOM NAVIGATION BAR */}
            <nav className="fixed bottom-3 inset-x-3 max-w-md mx-auto z-40 bg-slate-900/90 backdrop-blur-xl border border-slate-700/60 rounded-2xl shadow-2xl p-1.5 flex items-center justify-around">
                {/* 1. Schedule Tab */}
                <button
                    type="button"
                    onClick={() => setActiveTab('schedule')}
                    className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition active:scale-90 cursor-pointer ${activeTab === 'schedule' ? 'text-indigo-400 font-bold' : 'text-slate-400 hover:text-slate-200'
                        }`}
                >
                    <CalendarDays size={20} />
                    <span className="text-[10px] mt-0.5">Schedule</span>
                </button>

                {/* 2. Cockpit Tab */}
                <button
                    type="button"
                    onClick={() => setActiveTab('cockpit')}
                    className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition active:scale-90 relative cursor-pointer ${activeTab === 'cockpit' ? 'text-indigo-400 font-bold' : 'text-slate-400 hover:text-slate-200'
                        }`}
                >
                    <Wrench size={20} />
                    {inProgressJob && (
                        <span className="absolute top-1 right-2.5 w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                    )}
                    <span className="text-[10px] mt-0.5">Cockpit</span>
                </button>

                {/* 3. Hero Center Action: Fast Defect Camera */}
                <button
                    type="button"
                    onClick={() => {
                        if (jobs.length > 0) {
                            setActiveTab('finding');
                        } else {
                            toast.info('No jobs available to log defect');
                        }
                    }}
                    className="w-12 h-12 -mt-6 rounded-full bg-gradient-to-tr from-rose-600 via-amber-600 to-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-600/40 active:scale-90 transition cursor-pointer border-2 border-slate-900"
                    title="Quick Ramp Defect Camera"
                >
                    <Camera size={22} />
                </button>

                {/* 4. Inspection Tab */}
                <button
                    type="button"
                    onClick={() => setActiveTab('inspection')}
                    className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition active:scale-90 cursor-pointer ${activeTab === 'inspection' ? 'text-indigo-400 font-bold' : 'text-slate-400 hover:text-slate-200'
                        }`}
                >
                    <ClipboardCheck size={20} />
                    <span className="text-[10px] mt-0.5">Inspect</span>
                </button>

                {/* 5. Director Tab */}
                <button
                    type="button"
                    onClick={() => setActiveTab('director')}
                    className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition active:scale-90 cursor-pointer ${activeTab === 'director' ? 'text-indigo-400 font-bold' : 'text-slate-400 hover:text-slate-200'
                        }`}
                >
                    <BarChart3 size={20} />
                    <span className="text-[10px] mt-0.5">Director</span>
                </button>
            </nav>

            {/* Fast-Track Ramp Finding Modal */}
            {activeFindingJob && (
                <FastTrackFindingModal
                    isOpen={true}
                    onClose={() => setActiveFindingJob(null)}
                    job={activeFindingJob}
                    vehicle={vehicles.find(v => v.id === activeFindingJob.vehicleId)}
                    customer={customers.find(c => c.id === activeFindingJob.customerId)}
                    onSaveJob={async (updated) => {
                        await handleUpdateJobStatus(updated, updated.status || activeFindingJob.status);
                        setActiveFindingJob(null);
                    }}
                />
            )}

            {/* Mobile Vehicle Check-In + Camera Modal */}
            {activeCheckInJob && (
                <MobileCheckInModal
                    job={activeCheckInJob}
                    vehicle={vehicles.find(v => v.id === activeCheckInJob.vehicleId)}
                    customer={customers.find(c => c.id === activeCheckInJob.customerId)}
                    onClose={() => setActiveCheckInJob(null)}
                    onSaveCheckIn={handleSaveMobileCheckIn}
                />
            )}

            {/* Full Mobile Inspection Studio Modal */}
            {activeInspectionJob && (
                <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-xs p-0 sm:p-4 overflow-y-auto">
                    <div className="bg-slate-900 text-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-800 overflow-hidden max-h-[92vh] flex flex-col">
                        {/* Header */}
                        <div className="bg-slate-950 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                {renderUKPlate(vehicles.find(v => v.id === activeInspectionJob.vehicleId)?.registration || activeInspectionJob.vehicleRegistration || '')}
                                <div>
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                                        Vehicle Inspection
                                    </h3>
                                    <p className="text-[10px] text-slate-400">
                                        Job #{activeInspectionJob.id}
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={() => setActiveInspectionJob(null)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                            >
                                Done
                            </button>
                        </div>

                        {/* Content */}
                        <div className="p-3 sm:p-4 overflow-y-auto flex-1 bg-slate-900 text-slate-900">
                            <JobInspectionTab
                                checklistData={activeInspectionJob?.inspectionChecklist || []}
                                tyreData={activeInspectionJob?.tyreCheck || {}}
                                damagePoints={activeInspectionJob?.damagePoints || []}
                                vehicleRegistration={vehicles.find(v => v.id === activeInspectionJob.vehicleId)?.registration}
                                vehicleModel={vehicles.find(v => v.id === activeInspectionJob.vehicleId)?.model}
                                vehicleColor={vehicles.find(v => v.id === activeInspectionJob.vehicleId)?.colour}
                                diagramImageId={null}
                                isReadOnly={false}
                                onChecklistUpdate={async (updated) => {
                                    const updatedJob = { ...activeInspectionJob, inspectionChecklist: updated };
                                    setActiveInspectionJob(updatedJob);
                                    await handleUpdateJobStatus(updatedJob, updatedJob.status);
                                }}
                                onTyreUpdate={async (updated) => {
                                    const updatedJob = { ...activeInspectionJob, tyreCheck: updated };
                                    setActiveInspectionJob(updatedJob);
                                    await handleUpdateJobStatus(updatedJob, updatedJob.status);
                                }}
                                onDamageReportUpdate={async (updated) => {
                                    const updatedJob = { ...activeInspectionJob, damagePoints: updated };
                                    setActiveInspectionJob(updatedJob);
                                    await handleUpdateJobStatus(updatedJob, updatedJob.status);
                                }}
                                onApplyTemplate={async (template) => {
                                    const updatedJob = {
                                        ...activeInspectionJob,
                                        inspectionChecklist: template.sections || []
                                    };
                                    setActiveInspectionJob(updatedJob);
                                    await handleUpdateJobStatus(updatedJob, updatedJob.status);
                                    toast.success(`Applied template: ${template.name}`);
                                }}
                            />
                        </div>
                    </div>
                </div>
            )}

            {/* FULL JOB ASSESSMENT & RESOURCE ALLOTMENT MODAL */}
            {selectedAssessmentJob && (() => {
                const job = selectedAssessmentJob;
                const veh = vehicles.find(v => v.id === job.vehicleId);
                const cust = customers.find(c => c.id === job.customerId);
                const isInProgress = job.status === 'In Progress';
                const isCompleted = job.status === 'Complete' || job.status === 'Pending QC';
                const isPaused = job.status === 'Paused' || job.status === 'Awaiting Parts';
                const locationLabel = job.vehicleStatus || (isInProgress ? 'On Site' : 'Awaiting Arrival');
                const isLocationOnSite = locationLabel === 'On Site' || isInProgress;
                const quickRamps = ['Ramp 1', 'Ramp 2', 'Ramp 3', 'Ramp 4', 'Bay 1', 'Bay 2', 'MOT Bay'];

                return (
                    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto">
                        <div className="bg-slate-900 text-white w-full max-w-xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-700/80 overflow-hidden max-h-[94vh] flex flex-col">
                            {/* Modal Header */}
                            <div className="bg-slate-950 px-4 py-3.5 border-b border-slate-800 flex items-center justify-between shrink-0">
                                <div className="flex items-center gap-2.5">
                                    {renderUKPlate(veh?.registration || job.vehicleRegistration || '')}
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-sm font-black text-white">
                                                {veh?.make || 'Vehicle'} {veh?.model || ''}
                                            </h3>
                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${isLocationOnSite
                                                    ? 'bg-emerald-950/70 text-emerald-300 border-emerald-800/60'
                                                    : 'bg-slate-800 text-slate-400 border-slate-700'
                                                }`}>
                                                {isLocationOnSite ? '📍 On Site' : locationLabel}
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-slate-400">
                                            Job #{job.jobNumber || job.id.slice(-6)} • Status: <span className="text-indigo-300 font-semibold">{job.status}</span>
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSelectedAssessmentJob(null)}
                                    className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-750 text-slate-400 hover:text-white transition cursor-pointer"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            {/* Modal Scrollable Body */}
                            <div className="p-4 overflow-y-auto space-y-4 flex-1 overscroll-contain">
                                {/* Work Scope & Customer Notes */}
                                <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3.5 space-y-2">
                                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                        <span className="flex items-center gap-1.5 text-indigo-400">
                                            <FileText size={13} /> Work Requested
                                        </span>
                                        {job.estimatedHours && (
                                            <span className="text-amber-300 font-bold">
                                                Est. {job.estimatedHours}h labour
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-sm font-semibold text-slate-100 leading-snug">
                                        {job.description}
                                    </p>
                                    {job.notes && (
                                        <div className="pt-2 border-t border-slate-800/80 text-xs text-slate-400 bg-slate-900/60 p-2.5 rounded-xl">
                                            <span className="text-slate-500 font-bold block text-[10px] uppercase">Notes:</span>
                                            {job.notes}
                                        </div>
                                    )}
                                    {renderScheduledArrivalBadge(job)}
                                </div>

                                {/* Customer & Vehicle Intel Cards */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    {/* Customer Info */}
                                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-3 space-y-1.5">
                                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                                            <UserIcon size={11} className="text-indigo-400" /> Customer Details
                                        </div>
                                        <div className="text-xs font-bold text-white">
                                            {cust ? `${cust.forename} ${cust.surname}` : 'Walk-In / Unknown'}
                                        </div>
                                        {cust?.phone && (
                                            <a
                                                href={`tel:${cust.phone}`}
                                                className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1.5 font-medium"
                                            >
                                                <Phone size={12} /> {cust.phone}
                                            </a>
                                        )}
                                        {cust?.email && (
                                            <a
                                                href={`mailto:${cust.email}`}
                                                className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1.5 truncate"
                                            >
                                                <Mail size={12} /> {cust.email}
                                            </a>
                                        )}
                                    </div>

                                    {/* Vehicle & Key Details */}
                                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-3 space-y-1.5">
                                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                                            <Car size={11} className="text-indigo-400" /> Vehicle Status
                                        </div>
                                        <div className="text-xs text-slate-300 flex items-center justify-between">
                                            <span>Key Location:</span>
                                            <span className="font-bold text-amber-300">{job.keyNumber ? `Key #${job.keyNumber}` : 'Not Tagged'}</span>
                                        </div>
                                        {veh?.vin && (
                                            <div className="text-xs text-slate-300 flex items-center justify-between">
                                                <span>VIN:</span>
                                                <span className="font-mono text-[11px] text-slate-400">{veh.vin.slice(-8)}</span>
                                            </div>
                                        )}
                                        <div className="text-xs text-slate-300 flex items-center justify-between">
                                            <span>Parts Status:</span>
                                            <span className="font-bold text-indigo-300">{job.partsStatus || 'No Parts Pending'}</span>
                                        </div>
                                    </div>
                                </div>

                                {/* INTERACTIVE RESOURCE ALLOTMENT SECTION */}
                                <div className="bg-gradient-to-br from-indigo-950/40 via-slate-950 to-slate-950 border border-indigo-900/40 rounded-2xl p-4 space-y-3 shadow-inner">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <div className="w-7 h-7 rounded-lg bg-indigo-600/30 border border-indigo-500/40 text-indigo-400 flex items-center justify-center">
                                                <Layers size={14} />
                                            </div>
                                            <div>
                                                <h4 className="text-xs font-black uppercase tracking-wider text-indigo-200">
                                                    Allot Workshop Resources
                                                </h4>
                                                <p className="text-[10px] text-slate-400">
                                                    Assign ramp, technician, and duration before starting
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    {/* 1. Ramp / Lift Selection */}
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-300 flex items-center justify-between">
                                            <span>Target Ramp / Bay:</span>
                                            {allotRamp && <span className="text-indigo-400 font-bold text-[11px]">{allotRamp}</span>}
                                        </label>
                                        {/* Quick Select Chips */}
                                        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                                            {quickRamps.map(rampName => (
                                                <button
                                                    key={rampName}
                                                    type="button"
                                                    onClick={() => setAllotRamp(rampName)}
                                                    className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer border ${allotRamp === rampName
                                                            ? 'bg-indigo-600 text-white border-indigo-400 shadow-sm'
                                                            : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                                                        }`}
                                                >
                                                    {rampName}
                                                </button>
                                            ))}
                                        </div>
                                        <input
                                            type="text"
                                            value={allotRamp}
                                            onChange={e => setAllotRamp(e.target.value)}
                                            placeholder="Or enter custom bay/ramp name..."
                                            className="w-full bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                        />
                                    </div>

                                    {/* 2. Technician Assignment */}
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                                            Allocated Technician:
                                        </label>
                                        <select
                                            value={allotTechId}
                                            onChange={e => setAllotTechId(e.target.value)}
                                            className="w-full bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                        >
                                            <option value="">-- Unassigned (Pool) --</option>
                                            {engineers.map(eng => (
                                                <option key={eng.id} value={eng.id}>
                                                    {eng.name} {eng.specialization ? `(${eng.specialization})` : ''}
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    {/* 3. Scheduled Date & Estimated Hours */}
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div className="space-y-1.5">
                                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                                                Scheduled Date:
                                            </label>
                                            <input
                                                type="date"
                                                value={allotDate}
                                                onChange={e => setAllotDate(e.target.value)}
                                                className="w-full bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                                                Allotted Hours:
                                            </label>
                                            <input
                                                type="number"
                                                step="0.5"
                                                min="0.5"
                                                max="40"
                                                value={allotHours}
                                                onChange={e => setAllotHours(parseFloat(e.target.value) || 1)}
                                                className="w-full bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                            />
                                        </div>
                                    </div>

                                    {/* Save Allocation Button */}
                                    <button
                                        type="button"
                                        onClick={handleSaveAllocation}
                                        disabled={isSavingAllocation}
                                        className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/30 transition cursor-pointer disabled:opacity-50"
                                    >
                                        <Check size={14} />
                                        <span>{isSavingAllocation ? 'Saving Allocation...' : 'Save Resource Allotment'}</span>
                                    </button>
                                </div>

                                {/* WORKSHOP EXECUTION ACTIONS */}
                                <div className="space-y-2 pt-2 border-t border-slate-800">
                                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                        Workshop Execution:
                                    </div>

                                    {!isInProgress && !isCompleted && (
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                await handleUpdateJobStatus(job, 'In Progress');
                                                setSelectedAssessmentJob(null);
                                            }}
                                            className="w-full py-2.5 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-emerald-950/40 active:scale-[0.98] transition cursor-pointer"
                                        >
                                            <Play size={14} /> Clock In / Start On Ramp Now
                                        </button>
                                    )}

                                    {isInProgress && (
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    const reason = window.prompt('Reason for pausing (e.g. Parts, Customer Approval):');
                                                    await handleUpdateJobStatus(job, 'Paused', reason || undefined);
                                                    setSelectedAssessmentJob(null);
                                                }}
                                                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-750 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer"
                                            >
                                                <PauseCircle size={14} /> Pause Job
                                            </button>
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    await handleUpdateJobStatus(job, 'Complete');
                                                    setSelectedAssessmentJob(null);
                                                }}
                                                className="flex-1 py-2.5 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-emerald-900/30 active:scale-[0.98] transition cursor-pointer"
                                            >
                                                <CheckCircle2 size={14} /> Complete Job
                                            </button>
                                        </div>
                                    )}

                                    {isPaused && (
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                await handleUpdateJobStatus(job, 'In Progress');
                                                setSelectedAssessmentJob(null);
                                            }}
                                            className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer"
                                        >
                                            <PlayCircle size={14} /> Resume Work on Ramp
                                        </button>
                                    )}

                                    {/* Inspection & Findings Shortcuts */}
                                    <div className="flex items-center gap-2 pt-1">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSelectedAssessmentJob(null);
                                                setActiveFindingJob(job);
                                            }}
                                            className="flex-1 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
                                        >
                                            <AlertOctagon size={13} className="text-rose-400" /> Ramp Finding
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSelectedAssessmentJob(null);
                                                setActiveInspectionJob(job);
                                            }}
                                            className="flex-1 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
                                        >
                                            <ClipboardCheck size={13} className="text-indigo-400" /> Inspection
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                );
            })()}
        </div>
    );
};

export default MobileAppShell;
