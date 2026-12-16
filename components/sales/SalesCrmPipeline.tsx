import React, { useMemo, useState } from 'react';
import {
    Flame,
    Clock,
    Phone,
    Mail,
    ArrowRight,
    CheckCircle2,
    AlertTriangle,
    PlusCircle,
    Car,
    Bike,
    ArrowRightLeft,
    TrendingUp,
    Calendar,
    MessageSquare,
    MessageCircle,
    Edit,
    UserCheck,
    XCircle,
    StickyNote,
    ChevronDown,
    ChevronUp,
    History,
    Save,
    Send
} from 'lucide-react';
import {
    Prospect,
    ProspectActivityEntry,
    ProspectActivityType,
    ProspectClassification,
    SaleVehicle,
    Vehicle,
    Customer,
    BusinessEntity,
    SalesPipelineStage
} from '../../types';
import { formatCurrency } from '../../utils/formatUtils';
import { getCustomerDisplayName } from '../../core/utils/customerUtils';

interface SalesCrmPipelineProps {
    prospects: Prospect[];
    saleVehicles: SaleVehicle[];
    vehiclesById: Map<string, Vehicle>;
    customersById: Map<string, Customer>;
    businessEntities: BusinessEntity[];
    onAddProspect: () => void;
    onEditProspect: (prospect: Prospect) => void;
    onAdvanceStage: (prospect: Prospect, nextStage: SalesPipelineStage) => Promise<void> | void;
    onUpdateInterest: (prospect: Prospect, level: 'Hot' | 'Warm' | 'Cold') => Promise<void> | void;
    onUpdateProspect?: (prospect: Prospect, successMessage?: string) => Promise<void> | void;
    currentUserId?: string;
    currentUserName?: string;
    onManageSaleVehicle: (saleVehicle: SaleVehicle) => void;
    onViewCustomer: (customerId: string) => void;
    onSendBrochure?: (prospect: Prospect) => void;
    onSendMessage?: (prospect: Prospect, channel: 'whatsapp' | 'sms' | 'email') => void;
    onBookTestRide?: (prospect: Prospect) => void;
}

const STAGES: SalesPipelineStage[] = [
    'Enquiry',
    'Test Drive / Ride Booked',
    'Quote Sent',
    'Deposit Taken',
    'Won',
    'Lost',
];

const getNextStageAction = (stage: SalesPipelineStage): { next: SalesPipelineStage; label: string } | null => {
    switch (stage) {
        case 'Enquiry':
            return { next: 'Test Drive / Ride Booked', label: 'Book Test Drive / Ride' };
        case 'Test Drive / Ride Booked':
            return { next: 'Quote Sent', label: 'Mark Quote Sent' };
        case 'Quote Sent':
            return { next: 'Deposit Taken', label: 'Record Deposit Taken' };
        case 'Deposit Taken':
            return { next: 'Won', label: 'Mark Deal Won' };
        default:
            return null;
    }
};

const getEffectiveStage = (p: Prospect): SalesPipelineStage => {
    if (p.pipelineStage) return p.pipelineStage;
    if (p.status === 'Converted') return 'Won';
    if (p.status === 'Lost' || p.status === 'Archived') return 'Lost';
    return 'Enquiry';
};

export const SalesCrmPipeline: React.FC<SalesCrmPipelineProps> = ({
    prospects,
    saleVehicles,
    vehiclesById,
    customersById,
    businessEntities,
    onAddProspect,
    onEditProspect,
    onAdvanceStage,
    onUpdateInterest,
    onUpdateProspect,
    currentUserId,
    currentUserName,
    onManageSaleVehicle,
    onViewCustomer,
    onSendBrochure,
    onSendMessage,
    onBookTestRide,
}) => {
    const [stageFilter, setStageFilter] = useState<'all_active' | SalesPipelineStage>('all_active');
    const [classificationFilter, setClassificationFilter] = useState<'all' | ProspectClassification>('all');
    const [dueOnly, setDueOnly] = useState(false);

    // Inline Actions & Notes state per card
    const [expandedCardId, setExpandedCardId] = useState<string | null>(null);
    const [actionType, setActionType] = useState<ProspectActivityType>('Call');
    const [actionSummary, setActionSummary] = useState('');
    const [actionFollowUp, setActionFollowUp] = useState('');
    const [notesDraft, setNotesDraft] = useState('');
    const [savingCardId, setSavingCardId] = useState<string | null>(null);

    const toggleCardPanel = (prospect: Prospect) => {
        if (expandedCardId === prospect.id) {
            setExpandedCardId(null);
            return;
        }
        setExpandedCardId(prospect.id);
        setActionType('Call');
        setActionSummary('');
        setActionFollowUp(prospect.nextFollowUpDate || '');
        setNotesDraft(prospect.notes || '');
    };

    const handleLogInlineAction = async (prospect: Prospect) => {
        if (!onUpdateProspect || !actionSummary.trim()) return;
        setSavingCardId(prospect.id);
        try {
            const now = new Date().toISOString();
            const entry: ProspectActivityEntry = {
                id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                timestamp: now,
                userId: currentUserId,
                userName: currentUserName || 'Staff',
                type: actionType,
                summary: actionSummary.trim(),
            };
            const isContactAction = ['Call', 'Email', 'SMS', 'WhatsApp', 'Test Drive/Ride'].includes(actionType);
            const updated: Prospect = {
                ...prospect,
                lastContactedAt: isContactAction ? now : prospect.lastContactedAt,
                nextFollowUpDate: actionFollowUp || prospect.nextFollowUpDate,
                status:
                    isContactAction && (prospect.status === 'Active' || prospect.status === 'New')
                        ? 'Contacted'
                        : prospect.status,
                activityLog: [entry, ...(prospect.activityLog || [])],
            };
            await onUpdateProspect(updated, `${actionType} logged for ${prospect.name}`);
            setActionSummary('');
        } finally {
            setSavingCardId(null);
        }
    };

    const handleSaveInlineNote = async (prospect: Prospect) => {
        if (!onUpdateProspect) return;
        setSavingCardId(prospect.id);
        try {
            const trimmed = notesDraft.trim();
            const updated: Prospect = {
                ...prospect,
                notes: trimmed || undefined,
            };
            await onUpdateProspect(updated, `Notes updated for ${prospect.name}`);
        } finally {
            setSavingCardId(null);
        }
    };

    const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
    const entityMap = useMemo(() => new Map(businessEntities.map(e => [e.id, e])), [businessEntities]);
    const saleVehicleMap = useMemo(() => new Map(saleVehicles.map(sv => [sv.id, sv])), [saleVehicles]);

    const enriched = useMemo(() => {
        return prospects.map(p => {
            const stage = getEffectiveStage(p);
            const linkedSale = p.linkedSaleVehicleId ? saleVehicleMap.get(p.linkedSaleVehicleId) : undefined;
            const linkedVehicle = linkedSale?.vehicleId ? vehiclesById.get(linkedSale.vehicleId) : undefined;
            const linkedCustomer = p.customerId ? customersById.get(p.customerId) : undefined;
            const ent = p.entityId ? entityMap.get(p.entityId) : undefined;

            const activeVer = (linkedSale?.versions || []).find(v => v.versionId === linkedSale?.activeVersionId);
            const stockPrice = activeVer?.listPrice ?? linkedSale?.price ?? 0;
            const estimatedDealValue = stockPrice || p.budgetMax || 0;

            const isActive = stage !== 'Won' && stage !== 'Lost';
            const isFollowUpDue = isActive && Boolean(p.nextFollowUpDate && p.nextFollowUpDate <= todayStr);
            const isOverdue = isActive && Boolean(p.nextFollowUpDate && p.nextFollowUpDate < todayStr);
            const temp = p.interestLevel || ((p.prospectingScore || 0) >= 75 ? 'Hot' : (p.prospectingScore || 0) >= 40 ? 'Warm' : 'Cold');

            return {
                prospect: p,
                stage,
                linkedSale,
                linkedVehicle,
                linkedCustomer,
                entityName: ent?.name || '',
                estimatedDealValue,
                isActive,
                isFollowUpDue,
                isOverdue,
                temp,
                latestActivity: p.activityLog?.[0] || null,
            };
        }).sort((a, b) => {
            if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
            if (a.isFollowUpDue !== b.isFollowUpDue) return a.isFollowUpDue ? -1 : 1;
            const tempRank = { Hot: 0, Warm: 1, Cold: 2 };
            if (tempRank[a.temp] !== tempRank[b.temp]) return tempRank[a.temp] - tempRank[b.temp];
            return (b.prospect.prospectingScore || 0) - (a.prospect.prospectingScore || 0);
        });
    }, [prospects, saleVehicleMap, vehiclesById, customersById, entityMap, todayStr]);

    const kpis = useMemo(() => {
        const active = enriched.filter(e => e.isActive);
        const hot = active.filter(e => e.temp === 'Hot');
        const due = active.filter(e => e.isFollowUpDue);
        const won = enriched.filter(e => e.stage === 'Won');
        const pipelineValue = active.reduce((sum, e) => sum + e.estimatedDealValue, 0);
        const conversionRate = enriched.length > 0 ? Math.round((won.length / enriched.length) * 100) : 0;
        return { activeCount: active.length, hotCount: hot.length, dueCount: due.length, pipelineValue, conversionRate };
    }, [enriched]);

    const visibleLeads = useMemo(() => {
        return enriched.filter(item => {
            if (dueOnly && !item.isFollowUpDue) return false;
            if (classificationFilter !== 'all' && (item.prospect.leadClassification || 'New Lead') !== classificationFilter) return false;
            if (stageFilter === 'all_active') return item.isActive;
            return item.stage === stageFilter;
        });
    }, [enriched, stageFilter, classificationFilter, dueOnly]);

    return (
        <div className="space-y-4">
            {/* CRM KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Active Pipeline</div>
                    <div className="text-2xl font-black text-slate-900 mt-0.5">{kpis.activeCount}</div>
                </div>
                <div className="bg-white p-3.5 rounded-xl border border-orange-200 shadow-2xs">
                    <div className="text-[11px] font-bold uppercase text-orange-600 flex items-center gap-1">
                        <Flame size={12} /> Hot Leads
                    </div>
                    <div className="text-2xl font-black text-orange-700 mt-0.5">{kpis.hotCount}</div>
                </div>
                <button
                    type="button"
                    onClick={() => setDueOnly(v => !v)}
                    className={`text-left p-3.5 rounded-xl border shadow-2xs transition cursor-pointer ${
                        dueOnly
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white border-rose-200 hover:bg-rose-50/50'
                    }`}
                >
                    <div className={`text-[11px] font-bold uppercase flex items-center gap-1 ${dueOnly ? 'text-rose-100' : 'text-rose-600'}`}>
                        <Clock size={12} /> Follow-Ups Due
                    </div>
                    <div className={`text-2xl font-black mt-0.5 ${dueOnly ? 'text-white' : 'text-rose-700'}`}>
                        {kpis.dueCount}
                    </div>
                </button>
                <div className="bg-white p-3.5 rounded-xl border border-indigo-200 shadow-2xs">
                    <div className="text-[11px] font-bold uppercase text-indigo-600">Pipeline Value</div>
                    <div className="text-2xl font-black text-indigo-900 mt-0.5">{formatCurrency(kpis.pipelineValue)}</div>
                </div>
                <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-2xs">
                    <div className="text-[11px] font-bold uppercase text-emerald-600 flex items-center gap-1">
                        <TrendingUp size={12} /> Win Rate
                    </div>
                    <div className="text-2xl font-black text-emerald-700 mt-0.5">{kpis.conversionRate}%</div>
                </div>
            </div>

            {/* Stage Funnel Bar */}
            <div className="bg-white p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => setStageFilter('all_active')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                            stageFilter === 'all_active'
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                        All Active ({kpis.activeCount})
                    </button>
                    {STAGES.map(stage => {
                        const count = enriched.filter(e => e.stage === stage).length;
                        const active = stageFilter === stage;
                        return (
                            <button
                                key={stage}
                                type="button"
                                onClick={() => setStageFilter(stage)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                                    active
                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                }`}
                            >
                                {stage} ({count})
                            </button>
                        );
                    })}
                </div>

                <div className="flex items-center gap-2">
                    <select
                        value={classificationFilter}
                        onChange={e => setClassificationFilter(e.target.value as any)}
                        className="px-2.5 py-2 border border-slate-200 rounded-xl text-xs font-bold bg-slate-50 text-slate-700"
                        aria-label="Filter by lead classification"
                    >
                        <option value="all">All Classifications</option>
                        <option value="New Lead">New Lead</option>
                        <option value="Qualified Prospect">Qualified Prospect</option>
                        <option value="Hot Buyer">Hot Buyer</option>
                        <option value="Repeat / Existing Customer">Repeat / Existing Customer</option>
                        <option value="Trade / Broker">Trade / Broker</option>
                        <option value="Dormant">Dormant</option>
                    </select>
                    <button
                        type="button"
                        onClick={onAddProspect}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                    >
                        <PlusCircle size={15} />
                        <span>New Sales Lead</span>
                    </button>
                </div>
            </div>

            {/* Actionable Lead Cards */}
            {visibleLeads.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500 text-sm">
                    No sales leads in this stage. Click <strong>New Sales Lead</strong> to log an enquiry.
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {visibleLeads.map(({
                        prospect,
                        stage,
                        linkedSale,
                        linkedVehicle,
                        linkedCustomer,
                        entityName,
                        estimatedDealValue,
                        isFollowUpDue,
                        isOverdue,
                        temp,
                        latestActivity,
                    }) => {
                        const nextAction = getNextStageAction(stage);
                        const isMoto = prospect.assetCategory === 'motorcycle';

                        return (
                            <div
                                key={prospect.id}
                                className={`bg-white rounded-2xl border-2 p-4 shadow-xs flex flex-col justify-between gap-3 transition ${
                                    isOverdue
                                        ? 'border-rose-300 bg-rose-50/20'
                                        : temp === 'Hot'
                                            ? 'border-orange-300'
                                            : 'border-slate-200'
                                }`}
                            >
                                <div className="space-y-2.5">
                                    {/* Top Row: Name, Category, Temperature, Stage */}
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div>
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <h4 className="font-black text-slate-900 text-base">{prospect.name}</h4>
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                                    {isMoto ? <Bike size={11} /> : <Car size={11} />}
                                                    {isMoto ? 'Motorcycle' : 'Car'}
                                                </span>
                                                {entityName && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                                        {entityName}
                                                    </span>
                                                )}
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                                    {prospect.leadClassification || 'New Lead'}
                                                </span>
                                                {prospect.purchaseType && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 text-teal-700 border border-teal-200">
                                                        {prospect.purchaseType}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 mt-1">
                                                {prospect.phone && (
                                                    <a href={`tel:${prospect.phone}`} className="inline-flex items-center gap-1 text-indigo-600 font-semibold hover:underline">
                                                        <Phone size={12} /> {prospect.phone}
                                                    </a>
                                                )}
                                                {prospect.email && (
                                                    <a href={`mailto:${prospect.email}`} className="inline-flex items-center gap-1 text-slate-600 hover:underline">
                                                        <Mail size={12} /> {prospect.email}
                                                    </a>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-1.5">
                                            {(['Hot', 'Warm', 'Cold'] as const).map(level => (
                                                <button
                                                    key={level}
                                                    type="button"
                                                    onClick={() => onUpdateInterest(prospect, level)}
                                                    className={`px-2 py-0.5 rounded-full text-[10px] font-black border cursor-pointer transition ${
                                                        temp === level
                                                            ? level === 'Hot'
                                                                ? 'bg-orange-500 text-white border-orange-500'
                                                                : level === 'Warm'
                                                                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                                                                    : 'bg-sky-100 text-sky-800 border-sky-300'
                                                            : 'bg-white text-slate-400 border-slate-200 hover:text-slate-600'
                                                    }`}
                                                >
                                                    {level}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Interest & Stock Details */}
                                    <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/80 space-y-1.5 text-xs">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <span className="text-slate-500 font-semibold">Interest: </span>
                                                <span className="font-bold text-slate-900">{prospect.desiredVehicle || 'General enquiry'}</span>
                                            </div>
                                            {estimatedDealValue > 0 && (
                                                <span className="font-black text-indigo-700">
                                                    Est. {formatCurrency(estimatedDealValue)}
                                                </span>
                                            )}
                                        </div>

                                        {linkedSale && linkedVehicle && (
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-slate-500">Linked Stock:</span>
                                                <button
                                                    type="button"
                                                    onClick={() => onManageSaleVehicle(linkedSale)}
                                                    className="font-bold text-indigo-600 hover:underline cursor-pointer"
                                                >
                                                    {linkedVehicle.registration} — {linkedVehicle.make} {linkedVehicle.model}
                                                </button>
                                            </div>
                                        )}

                                        {prospect.hasPartExchange && (
                                            <div className="flex items-center gap-1.5 text-amber-800 font-semibold">
                                                <ArrowRightLeft size={12} />
                                                <span>
                                                    Part-Ex: {prospect.partExchangeSummary || 'Yes'}
                                                    {prospect.partExchangeEstimatedValue ? ` (~${formatCurrency(prospect.partExchangeEstimatedValue)})` : ''}
                                                </span>
                                            </div>
                                        )}

                                        {linkedCustomer && (
                                            <button
                                                type="button"
                                                onClick={() => onViewCustomer(linkedCustomer.id)}
                                                className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline cursor-pointer"
                                            >
                                                <UserCheck size={12} />
                                                Customer: {getCustomerDisplayName(linkedCustomer)}
                                            </button>
                                        )}
                                    </div>

                                    {/* Follow-Up Reminder & Latest Activity */}
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <span className="px-2.5 py-1 rounded-full font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                                            Stage: {stage}
                                        </span>

                                        {prospect.nextFollowUpDate ? (
                                            <span
                                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold border ${
                                                    isOverdue
                                                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                                                        : isFollowUpDue
                                                            ? 'bg-amber-100 text-amber-800 border-amber-300'
                                                            : 'bg-slate-100 text-slate-700 border-slate-200'
                                                }`}
                                            >
                                                {isOverdue ? <AlertTriangle size={12} /> : <Calendar size={12} />}
                                                {isOverdue ? 'Overdue: ' : 'Follow-up: '}
                                                {prospect.nextFollowUpDate}
                                            </span>
                                        ) : (
                                            <span className="text-[11px] text-slate-400 italic">No follow-up date set</span>
                                        )}
                                    </div>

                                    {prospect.notes && (
                                        <div className="flex items-start gap-1.5 text-[11px] text-amber-900 bg-amber-50/80 px-2.5 py-1.5 rounded-lg border border-amber-200">
                                            <StickyNote size={12} className="text-amber-600 mt-0.5 shrink-0" />
                                            <span className="line-clamp-2 whitespace-pre-wrap">{prospect.notes}</span>
                                        </div>
                                    )}

                                    {latestActivity && (
                                        <div className="flex items-start justify-between gap-2 text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                                            <div className="flex items-start gap-1.5 min-w-0">
                                                <MessageSquare size={12} className="text-indigo-500 mt-0.5 shrink-0" />
                                                <span className="line-clamp-2">
                                                    <strong>{latestActivity.type}:</strong> {latestActivity.summary}
                                                </span>
                                            </div>
                                            <span className="text-[10px] text-slate-400 shrink-0">
                                                {new Date(latestActivity.timestamp).toLocaleDateString('en-GB')}
                                            </span>
                                        </div>
                                    )}

                                    {/* Inline Actions & Notes Toggle */}
                                    {onUpdateProspect && (
                                        <div className="pt-1">
                                            <button
                                                type="button"
                                                onClick={() => toggleCardPanel(prospect)}
                                                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50/70 hover:bg-indigo-100 px-2.5 py-1 rounded-lg border border-indigo-200 transition cursor-pointer"
                                            >
                                                <History size={12} />
                                                <span>
                                                    Actions &amp; Notes ({(prospect.activityLog || []).length})
                                                </span>
                                                {expandedCardId === prospect.id ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                            </button>

                                            {expandedCardId === prospect.id && (
                                                <div className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                                                    {/* Quick Record Action */}
                                                    <div className="space-y-1.5">
                                                        <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">
                                                            Record Action
                                                        </div>
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                                            <select
                                                                value={actionType}
                                                                onChange={e => setActionType(e.target.value as ProspectActivityType)}
                                                                className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-semibold text-slate-700"
                                                                aria-label="Action type"
                                                            >
                                                                <option value="Call">Call</option>
                                                                <option value="Email">Email</option>
                                                                <option value="WhatsApp">WhatsApp</option>
                                                                <option value="SMS">SMS</option>
                                                                <option value="Quote">Quote</option>
                                                                <option value="Test Drive/Ride">Test Drive / Ride</option>
                                                                <option value="Deposit">Deposit</option>
                                                                <option value="Note">Note</option>
                                                            </select>
                                                            <input
                                                                type="date"
                                                                value={actionFollowUp}
                                                                onChange={e => setActionFollowUp(e.target.value)}
                                                                className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
                                                                title="Optional next follow-up date"
                                                                aria-label="Next follow-up date"
                                                            />
                                                        </div>
                                                        <div className="flex gap-1.5">
                                                            <input
                                                                type="text"
                                                                value={actionSummary}
                                                                onChange={e => setActionSummary(e.target.value)}
                                                                onKeyDown={e => {
                                                                    if (e.key === 'Enter' && actionSummary.trim()) {
                                                                        e.preventDefault();
                                                                        handleLogInlineAction(prospect);
                                                                    }
                                                                }}
                                                                placeholder="e.g. Spoke with buyer, wants finance quote..."
                                                                className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                                                            />
                                                            <button
                                                                type="button"
                                                                disabled={!actionSummary.trim() || savingCardId === prospect.id}
                                                                onClick={() => handleLogInlineAction(prospect)}
                                                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold cursor-pointer shrink-0"
                                                            >
                                                                <Send size={12} />
                                                                <span>Log</span>
                                                            </button>
                                                        </div>
                                                    </div>

                                                    {/* Inline Opportunity Notes */}
                                                    <div className="space-y-1.5 pt-2 border-t border-slate-200">
                                                        <div className="flex items-center justify-between">
                                                            <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wide flex items-center gap-1">
                                                                <StickyNote size={12} className="text-amber-600" />
                                                                Opportunity Notes
                                                            </span>
                                                            <button
                                                                type="button"
                                                                disabled={savingCardId === prospect.id || notesDraft.trim() === (prospect.notes || '').trim()}
                                                                onClick={() => handleSaveInlineNote(prospect)}
                                                                className="inline-flex items-center gap-1 px-2 py-1 bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white rounded-md text-[11px] font-bold cursor-pointer"
                                                            >
                                                                <Save size={11} />
                                                                <span>Save Note</span>
                                                            </button>
                                                        </div>
                                                        <textarea
                                                            rows={2}
                                                            value={notesDraft}
                                                            onChange={e => setNotesDraft(e.target.value)}
                                                            placeholder="Add persistent notes about this opportunity (preferences, trade-in details, finance terms)..."
                                                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-amber-500 outline-none resize-y"
                                                        />
                                                    </div>

                                                    {/* Recent Activity Log */}
                                                    {(prospect.activityLog || []).length > 0 && (
                                                        <div className="space-y-1 pt-2 border-t border-slate-200">
                                                            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                                                                Recent Activity
                                                            </div>
                                                            <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                                                                {(prospect.activityLog || []).slice(0, 6).map(entry => (
                                                                    <div
                                                                        key={entry.id}
                                                                        className="text-[11px] bg-white px-2 py-1.5 rounded-lg border border-slate-200 flex items-start justify-between gap-2"
                                                                    >
                                                                        <div className="min-w-0">
                                                                            <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px] mr-1.5">
                                                                                {entry.type}
                                                                            </span>
                                                                            <span className="text-slate-700">{entry.summary}</span>
                                                                            {entry.userName && (
                                                                                <span className="text-[10px] text-slate-400 ml-1">
                                                                                    ({entry.userName})
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                        <span className="text-[10px] text-slate-400 shrink-0 whitespace-nowrap">
                                                                            {new Date(entry.timestamp).toLocaleDateString('en-GB', {
                                                                                day: '2-digit',
                                                                                month: 'short',
                                                                            })}
                                                                        </span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* Bottom Actions: Push Stage Forward */}
                                <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => onEditProspect(prospect)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
                                        >
                                            <Edit size={13} />
                                            <span>Log / Edit</span>
                                        </button>
                                        {onSendMessage && (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => onSendMessage(prospect, 'whatsapp')}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold cursor-pointer"
                                                    title="Message on WhatsApp (can include brochure links)"
                                                >
                                                    <MessageCircle size={13} />
                                                    <span>WhatsApp</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => onSendMessage(prospect, 'sms')}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 rounded-lg text-xs font-bold cursor-pointer"
                                                    title="Send SMS (can include brochure links)"
                                                >
                                                    <MessageSquare size={13} />
                                                    <span>SMS</span>
                                                </button>
                                            </>
                                        )}
                                        {onSendBrochure && (
                                            <button
                                                type="button"
                                                onClick={() => onSendBrochure(prospect)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-bold cursor-pointer"
                                                title="Email brochure or spec sheet"
                                            >
                                                <Mail size={13} />
                                                <span>Brochure</span>
                                            </button>
                                        )}
                                        {onBookTestRide && (
                                            <button
                                                type="button"
                                                onClick={() => onBookTestRide(prospect)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-bold cursor-pointer"
                                                title="Book Test Drive/Ride, Capture Licence & Sign Waiver"
                                            >
                                                {isMoto ? <Bike size={13} /> : <Car size={13} />}
                                                <span>{isMoto ? 'Test Ride' : 'Test Drive'}</span>
                                            </button>
                                        )}
                                        {stage !== 'Lost' && stage !== 'Won' && (
                                            <button
                                                type="button"
                                                onClick={() => onAdvanceStage(prospect, 'Lost')}
                                                className="inline-flex items-center gap-1 px-2 py-1.5 text-rose-600 hover:bg-rose-50 rounded-lg text-xs font-semibold cursor-pointer"
                                                title="Mark Lost"
                                            >
                                                <XCircle size={13} />
                                                <span>Lost</span>
                                            </button>
                                        )}
                                    </div>

                                    {nextAction && (
                                        <button
                                            type="button"
                                            onClick={() => onAdvanceStage(prospect, nextAction.next)}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shadow-2xs cursor-pointer"
                                        >
                                            {nextAction.next === 'Won' ? <CheckCircle2 size={14} /> : <ArrowRight size={14} />}
                                            <span>{nextAction.label}</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};
