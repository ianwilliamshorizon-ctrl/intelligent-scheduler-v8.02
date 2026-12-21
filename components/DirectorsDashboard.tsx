import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useData } from '../core/state/DataContext';
import { useApp } from '../core/state/AppContext';
import { SimpleLineChart, SimpleBarChart } from './directors-dashboard-sub/charts';
import AIAssistant from './directors-dashboard-sub/AIAssistant';
import BaselineCostsEditor from './directors-dashboard-sub/BaselineCostsEditor';
import MonthlyKpiTab from './directors-dashboard-sub/MonthlyKpiTab';
import { subMonths, format, startOfMonth, parse, isValid } from 'date-fns';
import { Job, Estimate, Invoice, FinancialBaseline, PurchaseOrder } from '../types';
import { TrendingUp, TrendingDown, DollarSign, PieChart, BarChart3, Activity, Loader2, CalendarDays, LayoutDashboard, Eye, EyeOff } from 'lucide-react';
import { formatCurrency } from '../utils/formatUtils';

const HIDDEN_ENTITIES_STORAGE_KEY = 'brooks_directors_hidden_entities';
const EXCLUDE_TOKEN_LABOR_STORAGE_KEY = 'brooks_directors_exclude_token_labor';

const DirectorsDashboard: React.FC = () => {
    const { jobs = [], estimates = [], invoices = [], purchaseOrders = [], financialBaselines = [], saveRecord, isDataLoaded } = useData();
    const { businessEntities } = useApp();
    const [selectedEntityId, setSelectedEntityId] = useState<string>('all');
    const [selectedYear, setSelectedYear] = useState<string>(format(new Date(), 'yyyy'));
    const [compareYear, setCompareYear] = useState<string>('none');
    const [activeTab, setActiveTab] = useState<'overview' | 'monthly-kpis'>('overview');
    const [excludeTokenLabor, setExcludeTokenLabor] = useState<boolean>(() => {
        try {
            const raw = localStorage.getItem(EXCLUDE_TOKEN_LABOR_STORAGE_KEY);
            return raw === null ? true : raw === 'true';
        } catch {
            return true;
        }
    });
    const [hiddenEntityIds, setHiddenEntityIds] = useState<string[]>(() => {
        try {
            const raw = localStorage.getItem(HIDDEN_ENTITIES_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    });

    useEffect(() => {
        try {
            localStorage.setItem(EXCLUDE_TOKEN_LABOR_STORAGE_KEY, String(excludeTokenLabor));
        } catch {
            // Ignore storage quota errors
        }
    }, [excludeTokenLabor]);

    useEffect(() => {
        try {
            localStorage.setItem(HIDDEN_ENTITIES_STORAGE_KEY, JSON.stringify(hiddenEntityIds));
        } catch {
            // Ignore storage quota errors
        }
    }, [hiddenEntityIds]);

    const visibleEntities = useMemo(
        () => (businessEntities || []).filter(e => !hiddenEntityIds.includes(e.id)),
        [businessEntities, hiddenEntityIds]
    );

    const visibleEntityIdSet = useMemo(
        () => new Set(visibleEntities.map(e => e.id)),
        [visibleEntities]
    );

    const { allEntityIdSet, entityByShortCode } = useMemo(() => {
        const idSet = new Set<string>();
        const shortMap = new Map<string, string>();
        (businessEntities || []).forEach(ent => {
            if (ent.id) idSet.add(ent.id);
            const code = String(ent.shortCode || '').trim().slice(0, 3).toUpperCase();
            if (code) shortMap.set(code, ent.id);
        });
        return { allEntityIdSet: idSet, entityByShortCode: shortMap };
    }, [businessEntities]);

    const resolveItemEntityId = useCallback((item: { entityId?: string; id?: string; estimateNumber?: string }): string | undefined => {
        const rawEnt = String(item.entityId || '').trim();
        if (rawEnt) {
            if (allEntityIdSet.has(rawEnt)) return rawEnt;
            const entPrefix = rawEnt.slice(0, 3).toUpperCase();
            if (entityByShortCode.has(entPrefix)) return entityByShortCode.get(entPrefix);
        }
        const idPrefix = String(item.id || item.estimateNumber || '').trim().slice(0, 3).toUpperCase();
        if (idPrefix && entityByShortCode.has(idPrefix)) {
            return entityByShortCode.get(idPrefix);
        }
        return rawEnt || undefined;
    }, [allEntityIdSet, entityByShortCode]);

    const resolvedInvoices = useMemo(
        () => (invoices || []).map(inv => {
            const entityId = resolveItemEntityId(inv);
            return entityId && entityId !== inv.entityId ? { ...inv, entityId } : inv;
        }),
        [invoices, resolveItemEntityId]
    );

    const resolvedJobs = useMemo(
        () => (jobs || []).map(job => {
            const entityId = resolveItemEntityId(job);
            return entityId && entityId !== job.entityId ? { ...job, entityId } : job;
        }),
        [jobs, resolveItemEntityId]
    );

    const resolvedEstimates = useMemo(
        () => (estimates || []).map(est => {
            const entityId = resolveItemEntityId(est);
            return entityId && entityId !== est.entityId ? { ...est, entityId } : est;
        }),
        [estimates, resolveItemEntityId]
    );

    const resolvedPOs = useMemo(
        () => (purchaseOrders || []).map(po => {
            const entityId = resolveItemEntityId(po);
            return entityId && entityId !== po.entityId ? { ...po, entityId } : po;
        }),
        [purchaseOrders, resolveItemEntityId]
    );

    const isEntityIncluded = useCallback((entityId?: string) => {
        if (selectedEntityId !== 'all') return entityId === selectedEntityId;
        if (!entityId) return visibleEntities.length > 0;
        return visibleEntityIdSet.has(entityId);
    }, [selectedEntityId, visibleEntityIdSet, visibleEntities.length]);

    const toggleEntityVisibility = (entityId: string) => {
        setHiddenEntityIds(prev => {
            const isCurrentlyHidden = prev.includes(entityId);
            const next = isCurrentlyHidden ? prev.filter(id => id !== entityId) : [...prev, entityId];
            if (!isCurrentlyHidden && selectedEntityId === entityId) {
                setSelectedEntityId('all');
            }
            return next;
        });
    };

    const getSafeDate = (item: any): Date | null => {
        const dateString = item.issueDate || item.createdAt || item.orderDate || item.scheduledDate;
        if (!dateString) return null;
        const d = new Date(dateString);
        return isValid(d) ? d : null;
    };

    const processedData = useMemo(() => {
        const yearStart = new Date(Number(selectedYear), 0, 1);
        const monthKeys: string[] = [];
        for (let i = 0; i < 12; i++) {
            const date = new Date(Number(selectedYear), i, 1);
            monthKeys.push(format(date, 'yyyy-MM'));
        }

        const createMonthlyBuckets = () => new Map(monthKeys.map(k => [k, { 
            count: 0, 
            revenue: 0, 
            costOfSales: 0,
            grossProfit: 0,
            baselineCosts: 0,
            netProfit: 0,
            estimatesCount: 0,
            estimatesValue: 0,
            invoicesCount: 0,
            invoicesValue: 0
        }]));

        // 1. Setup local breakdown data for the Monthly Strategic Table
        const breakdownBuckets = new Map();
        const activeEntities = selectedEntityId === 'all' ? visibleEntities : visibleEntities.filter(e => e.id === selectedEntityId);

        activeEntities.forEach(ent => {
            monthKeys.forEach(m => {
                breakdownBuckets.set(`${ent.id}_${m}`, {
                    month: m,
                    entityName: ent.name,
                    entityId: ent.id,
                    revenue: 0,
                    costOfSales: 0,
                    grossProfit: 0,
                    baselineCosts: 0,
                    invoices: 0
                });
            });
        });

        const getInvoiceAmounts = (inv: any) => {
            if (inv.lineItems && inv.lineItems.length > 0) {
                let rev = 0;
                let cost = 0;
                inv.lineItems.forEach((li: any) => {
                    rev += (li.unitPrice || 0) * (li.quantity || 0);
                    const effectiveUnitCost = (excludeTokenLabor && li.isLabor) ? 0 : (li.unitCost || 0);
                    cost += effectiveUnitCost * (li.quantity || 0);
                });
                return { rev, cost };
            }
            return { rev: Number(inv.totalNet || 0), cost: 0 };
        };

        // 2. Process Invoices into breakdown buckets
        resolvedInvoices.forEach(inv => {
            const date = getSafeDate(inv);
            if (!date) return;
            const monthKey = format(date, 'yyyy-MM');
            const key = `${inv.entityId}_${monthKey}`;
            if (breakdownBuckets.has(key)) {
                const b = breakdownBuckets.get(key);
                const { rev, cost } = getInvoiceAmounts(inv);
                b.invoices++;
                b.revenue += rev;
                b.costOfSales += cost;
                b.grossProfit = b.revenue - b.costOfSales;
            }
        });

        // 3. Process Baselines & Overrides into breakdown buckets
        (financialBaselines || []).forEach(base => {
            const key = `${base.entityId}_${base.month}`;
            if (breakdownBuckets.has(key)) {
                const b = breakdownBuckets.get(key);
                
                const hRev = Number(base.historicalRevenue || 0);
                const hCos = Number(base.historicalCostOfSales || 0);
                b.revenue += hRev;
                b.costOfSales += hCos;
                b.grossProfit = b.revenue - b.costOfSales;

                b.baselineCosts += Number(base.salaries || 0) + Number(base.rentRates || 0) + Number(base.utilities || 0) + Number(base.nonBudgetedCosts || 0) + Number(base.otherOverheads || 0);
            }
        });

        // 4. Finalize Table Rows
        const tableData = Array.from(breakdownBuckets.values())
            .filter(b => {
                // Defensive check for invalid months or missing entity data
                if (!b.month || typeof b.month !== 'string') return false;
                const d = parse(b.month, 'yyyy-MM', new Date());
                return isValid(d);
            })
            .sort((a, b) => {
                // Safe sort with fallbacks for missing names
                const monthComp = (b.month || '').localeCompare(a.month || '');
                if (monthComp !== 0) return monthComp;
                return (a.entityName || '').localeCompare(b.entityName || '');
            })
            .map(b => {
                const date = parse(b.month, 'yyyy-MM', new Date());
                return {
                    ...b,
                    netProfit: (b.grossProfit || 0) - (b.baselineCosts || 0),
                    displayMonth: isValid(date) ? format(date, 'MMM yyyy') : 'Unknown'
                };
            });

        // --- Keep Existing Chart/Kpi Aggregation (Totaled for the selected view) ---
        const buckets = createMonthlyBuckets();
        const filteredInvoices = resolvedInvoices.filter(i => isEntityIncluded(i.entityId));
        const filteredJobs = resolvedJobs.filter(j => isEntityIncluded(j.entityId));
        const filteredBaselines = (financialBaselines || []).filter(b => isEntityIncluded(b.entityId));
        const filteredEstimates = resolvedEstimates.filter(e => isEntityIncluded(e.entityId));

        // (Original aggregation logic remains for the Chart and Top KPIs)
        filteredInvoices.forEach(inv => {
            const date = getSafeDate(inv);
            if (!date) return;
            const monthKey = format(date, 'yyyy-MM');
            if (buckets.has(monthKey)) {
                const b = buckets.get(monthKey)!;
                b.invoicesCount++;
                const { rev, cost } = getInvoiceAmounts(inv);
                b.revenue += rev;
                b.costOfSales += cost;
                b.grossProfit += (rev - cost);
            }
        });

        filteredBaselines.forEach(base => {
            if (buckets.has(base.month)) {
                const b = buckets.get(base.month)!;
                const hRev = Number(base.historicalRevenue || 0);
                const hCos = Number(base.historicalCostOfSales || 0);
                b.revenue += hRev;
                b.costOfSales += hCos;
                b.grossProfit += (hRev - hCos);
                b.baselineCosts += Number(base.salaries || 0) + Number(base.rentRates || 0) + Number(base.utilities || 0) + Number(base.nonBudgetedCosts || 0) + Number(base.otherOverheads || 0);
            }
        });

        filteredJobs.forEach(job => {
            const date = getSafeDate(job);
            if (!date) return;
            const monthKey = format(date, 'yyyy-MM');
            if (buckets.has(monthKey)) buckets.get(monthKey)!.count++;
        });

        filteredEstimates.forEach(est => {
            const date = getSafeDate(est);
            if (!date) return;
            const monthKey = format(date, 'yyyy-MM');
            if (buckets.has(monthKey)) {
                const b = buckets.get(monthKey)!;
                b.estimatesCount++;
                b.estimatesValue += (est.lineItems || []).reduce((acc, li) => acc + (li.isOptional ? 0 : ((li.unitPrice || 0) * (li.quantity || 0))), 0);
            }
        });

        const chartData = monthKeys.map(k => {
            const b = buckets.get(k)!;
            const netProfit = b.grossProfit - b.baselineCosts;
            return {
                month: format(parse(k, 'yyyy-MM', new Date()), 'MMM'),
                'Revenue': Math.round(b.revenue),
                'Gross Profit': Math.round(b.grossProfit),
                'Net Profit': Math.round(netProfit),
                'Baseline Costs': Math.round(b.baselineCosts),
                'Cost of Sales': Math.round(b.costOfSales),
                'Jobs': b.count,
                'Estimates': b.estimatesCount,
                'Invoices': b.invoicesCount,
                'Avg Invoice Revenue': b.invoicesCount > 0 ? Math.round(b.revenue / b.invoicesCount) : 0
            };
        });

        const totals = chartData.reduce((acc, curr) => ({
            revenue: acc.revenue + curr.Revenue,
            grossProfit: acc.grossProfit + curr['Gross Profit'],
            netProfit: acc.netProfit + curr['Net Profit'],
            invoices: acc.invoices + curr.Invoices
        }), { revenue: 0, grossProfit: 0, netProfit: 0, invoices: 0 });

        return { chartData, totals, tableData };
    }, [resolvedJobs, resolvedEstimates, resolvedInvoices, financialBaselines, selectedEntityId, selectedYear, visibleEntities, isEntityIncluded, excludeTokenLabor]);

    const yoyComparison = useMemo(() => {
        if (compareYear === 'none') return null;

        const targetCompareYear = parseInt(compareYear, 10) || new Date().getFullYear() - 1;
        const monthKeys: string[] = [];
        for (let i = 0; i < 12; i++) {
            monthKeys.push(format(new Date(targetCompareYear, i, 1), 'yyyy-MM'));
        }

        const buckets = new Map(monthKeys.map(k => [k, { revenue: 0, costOfSales: 0, grossProfit: 0, baselineCosts: 0, invoicesCount: 0 }]));
        const filteredInvoices = resolvedInvoices.filter(i => isEntityIncluded(i.entityId));
        const filteredBaselines = (financialBaselines || []).filter(b => isEntityIncluded(b.entityId));

        const getSafeDate = (item: any): Date | null => {
            const dateString = item.issueDate || item.createdAt || item.scheduledDate;
            if (!dateString) return null;
            const d = new Date(dateString);
            return isValid(d) ? d : null;
        };

        const getInvoiceAmounts = (inv: Invoice) => {
            const net = inv.totalNet !== undefined ? Number(inv.totalNet) : Number(inv.totalAmount || 0) / 1.2;
            const cost = (inv.lineItems || []).reduce((sum, li) => {
                const effectiveUnitCost = (excludeTokenLabor && li.isLabor) ? 0 : (li.unitCost || 0);
                return sum + (effectiveUnitCost * (li.quantity || 0));
            }, 0);
            return { rev: net, cost };
        };

        filteredInvoices.forEach(inv => {
            const date = getSafeDate(inv);
            if (!date) return;
            const monthKey = format(date, 'yyyy-MM');
            const b = buckets.get(monthKey);
            if (b) {
                b.invoicesCount++;
                const { rev, cost } = getInvoiceAmounts(inv);
                b.revenue += rev;
                b.costOfSales += cost;
                b.grossProfit += (rev - cost);
            }
        });

        filteredBaselines.forEach(base => {
            const b = buckets.get(base.month);
            if (b) {
                const hRev = Number(base.historicalRevenue || 0);
                const hCos = Number(base.historicalCostOfSales || 0);
                b.revenue += hRev;
                b.costOfSales += hCos;
                b.grossProfit += (hRev - hCos);
                b.baselineCosts += Number(base.salaries || 0) + Number(base.rentRates || 0) + Number(base.utilities || 0) + Number(base.nonBudgetedCosts || 0) + Number(base.otherOverheads || 0);
            }
        });

        const compareChartByIdx = monthKeys.map(k => {
            const b = buckets.get(k)!;
            return {
                revenue: Math.round(b.revenue),
                netProfit: Math.round(b.grossProfit - b.baselineCosts),
                invoices: b.invoicesCount,
            };
        });

        const chartData = processedData.chartData.map((cur, idx) => {
            const cmp = compareChartByIdx[idx] || { revenue: 0, netProfit: 0, invoices: 0 };
            return {
                month: cur.month,
                [`${selectedYear} Revenue`]: cur.Revenue,
                [`${compareYear} Revenue`]: cmp.revenue,
                [`${selectedYear} Net Profit`]: cur['Net Profit'],
                [`${compareYear} Net Profit`]: cmp.netProfit,
            };
        });

        const rows = processedData.chartData.map((cur, idx) => {
            const cmp = compareChartByIdx[idx] || { revenue: 0, netProfit: 0, invoices: 0 };
            const revDiff = cur.Revenue - cmp.revenue;
            const revPct = cmp.revenue !== 0 ? Math.round((revDiff / Math.abs(cmp.revenue)) * 100) : null;
            const netDiff = cur['Net Profit'] - cmp.netProfit;
            return {
                month: cur.month,
                revCurrent: cur.Revenue,
                revCompare: cmp.revenue,
                revDiff,
                revPct,
                netCurrent: cur['Net Profit'],
                netCompare: cmp.netProfit,
                netDiff,
                invCurrent: cur.Invoices,
                invCompare: cmp.invoices,
            };
        });

        const totals = rows.reduce((acc, r) => ({
            revCurrent: acc.revCurrent + r.revCurrent,
            revCompare: acc.revCompare + r.revCompare,
            netCurrent: acc.netCurrent + r.netCurrent,
            netCompare: acc.netCompare + r.netCompare,
            invCurrent: acc.invCurrent + r.invCurrent,
            invCompare: acc.invCompare + r.invCompare,
        }), { revCurrent: 0, revCompare: 0, netCurrent: 0, netCompare: 0, invCurrent: 0, invCompare: 0 });

        return { chartData, rows, totals };
    }, [compareYear, selectedYear, processedData.chartData, resolvedInvoices, financialBaselines, isEntityIncluded, excludeTokenLabor]);

    if (!isDataLoaded) {
        return (
            <div className="flex items-center justify-center h-full">
                <Loader2 className="animate-spin text-indigo-600" size={48} />
            </div>
        );
    }

    return (
        <div className="p-4 sm:p-8 bg-[#f8fafc] min-h-screen space-y-8 pb-20">
            {/* Header Section */}
            <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-6">
                <div>
                    <h1 className="text-2xl md:text-4xl font-black text-gray-900 tracking-tighter flex items-center gap-3">
                        <span className="md:hidden">Brookspeed</span>
                        <span className="hidden md:inline">Business Summary <Activity className="text-indigo-600" size={32} /></span>
                    </h1>
                    <p className="text-gray-500 font-medium mt-1">High-level financial performance and operational metrics</p>
                </div>
                
                <div className="flex flex-wrap items-center gap-4 bg-white p-2 rounded-2xl shadow-sm border border-gray-100">
                    <div className="flex items-center gap-2 px-3 border-r border-gray-100">
                         <span className="text-[10px] font-black uppercase tracking-widest text-gray-400">Filter By</span>
                    </div>
                    <select
                        value={selectedEntityId}
                        onChange={e => setSelectedEntityId(e.target.value)}
                        className="px-4 py-2 bg-transparent font-bold text-gray-700 outline-none cursor-pointer"
                    >
                        <option value="all">{hiddenEntityIds.length > 0 ? 'All Active Entities' : 'All Entities'}</option>
                        {visibleEntities.map(entity => (
                            <option key={entity.id} value={entity.id}>{entity.name}</option>
                        ))}
                    </select>
                    <div className="h-4 w-px bg-gray-100 mx-2"></div>
                    <select
                        value={selectedYear}
                        onChange={e => setSelectedYear(e.target.value)}
                        className="px-4 py-2 bg-transparent font-bold text-gray-700 outline-none cursor-pointer"
                    >
                        {['2023', '2024', '2025', '2026', '2027'].map(year => (
                            <option key={year} value={year}>{year}</option>
                        ))}
                    </select>
                    <div className="h-4 w-px bg-gray-100 mx-1"></div>
                    <div className="flex items-center gap-1.5 pl-2">
                        <span className="text-[10px] font-black uppercase tracking-widest text-indigo-500">vs</span>
                        <select
                            value={compareYear}
                            onChange={e => setCompareYear(e.target.value)}
                            className="px-3 py-2 bg-indigo-50/70 rounded-xl font-bold text-indigo-700 outline-none cursor-pointer text-sm"
                            aria-label="Compare against historic year"
                        >
                            <option value="none">No Comparison</option>
                            {['2023', '2024', '2025', '2026', '2027']
                                .filter(y => y !== selectedYear)
                                .map(year => (
                                    <option key={year} value={year}>{year}</option>
                                ))}
                        </select>
                    </div>
                    <div className="h-4 w-px bg-gray-100 mx-1"></div>
                    <button
                        type="button"
                        onClick={() => setExcludeTokenLabor(prev => !prev)}
                        aria-pressed={excludeTokenLabor}
                        title="Exclude job-level estimated hourly labour costs from Cost of Sales (actual staff salaries are accounted for in Baselines/Overheads)."
                        className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                            excludeTokenLabor
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100'
                        }`}
                    >
                        {excludeTokenLabor ? '✓ Actual Margins (No Token Labour)' : 'Include Token Labour'}
                    </button>
                </div>
            </div>

            {/* Business Entity Visibility Switches */}
            {(businessEntities || []).length > 0 && (
                <div className="flex flex-wrap items-center gap-2 bg-white px-4 py-3 rounded-2xl shadow-sm border border-gray-100">
                    <span className="text-[10px] font-black uppercase tracking-widest text-gray-400 mr-2">
                        Entities
                    </span>
                    {(businessEntities || []).map(entity => {
                        const isVisible = !hiddenEntityIds.includes(entity.id);
                        return (
                            <button
                                key={entity.id}
                                type="button"
                                onClick={() => toggleEntityVisibility(entity.id)}
                                aria-pressed={isVisible}
                                title={isVisible ? `Hide ${entity.name}` : `Show ${entity.name}`}
                                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                                    isVisible
                                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                                        : 'bg-gray-50 text-gray-400 border-gray-200 line-through hover:bg-gray-100 hover:text-gray-600'
                                }`}
                            >
                                {isVisible ? <Eye size={13} /> : <EyeOff size={13} />}
                                <span>{entity.name}</span>
                            </button>
                        );
                    })}
                    {hiddenEntityIds.length > 0 && (
                        <button
                            type="button"
                            onClick={() => setHiddenEntityIds([])}
                            className="ml-auto text-xs font-bold text-indigo-600 hover:text-indigo-800 px-2 py-1 cursor-pointer"
                        >
                            Show All ({businessEntities.length})
                        </button>
                    )}
                </div>
            )}

            {/* Dashboard Navigation Tabs */}
            <div className="flex items-center gap-2 border-b border-gray-200/80 pb-px">
                <button
                    type="button"
                    onClick={() => setActiveTab('overview')}
                    className={`flex items-center gap-2 px-5 py-3 rounded-2xl font-black text-xs md:text-sm tracking-tight transition-all cursor-pointer ${
                        activeTab === 'overview'
                            ? 'bg-white text-indigo-600 shadow-sm border border-gray-100'
                            : 'text-gray-500 hover:text-gray-900 hover:bg-white/60'
                    }`}
                >
                    <LayoutDashboard size={18} />
                    Executive Overview
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab('monthly-kpis')}
                    className={`flex items-center gap-2 px-5 py-3 rounded-2xl font-black text-xs md:text-sm tracking-tight transition-all cursor-pointer ${
                        activeTab === 'monthly-kpis'
                            ? 'bg-white text-indigo-600 shadow-sm border border-gray-100'
                            : 'text-gray-500 hover:text-gray-900 hover:bg-white/60'
                    }`}
                >
                    <CalendarDays size={18} />
                    Month-by-Month KPIs
                    <span className="ml-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600">
                        Detailed
                    </span>
                </button>
            </div>

            {activeTab === 'monthly-kpis' ? (
                <MonthlyKpiTab
                    jobs={resolvedJobs.filter(j => isEntityIncluded(j.entityId))}
                    estimates={resolvedEstimates.filter(e => isEntityIncluded(e.entityId))}
                    invoices={resolvedInvoices.filter(i => isEntityIncluded(i.entityId))}
                    purchaseOrders={resolvedPOs.filter(p => isEntityIncluded(p.entityId))}
                    selectedEntityId={selectedEntityId}
                    selectedYear={selectedYear}
                    businessEntities={visibleEntities}
                    excludeTokenLabor={excludeTokenLabor}
                />
            ) : (
                <>
                    {/* Top Level KPIs */}
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
                <div className="bg-white p-6 rounded-3xl shadow-xl shadow-indigo-100/20 border border-indigo-50 relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:scale-110 transition-transform">
                        <TrendingUp size={80} className="text-indigo-600" />
                    </div>
                    <p className="text-[11px] font-black text-indigo-600 uppercase tracking-widest mb-1">Annual Revenue</p>
                    <h3 className="text-3xl font-black text-gray-900">£{processedData.totals.revenue.toLocaleString()}</h3>
                    <div className="mt-4 flex items-center gap-2 text-xs font-bold text-emerald-600 bg-emerald-50 w-fit px-2 py-1 rounded-full">
                        <TrendIndicator value={12} /> vs Previous Year
                    </div>
                </div>

                <div className="bg-white p-6 rounded-3xl shadow-xl shadow-emerald-100/20 border border-emerald-50 relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:scale-110 transition-transform">
                        <DollarSign size={80} className="text-emerald-600" />
                    </div>
                    <p className="text-[11px] font-black text-emerald-600 uppercase tracking-widest mb-1">Gross Profit</p>
                    <h3 className="text-3xl font-black text-gray-900">£{processedData.totals.grossProfit.toLocaleString()}</h3>
                    <p className="mt-4 text-xs font-bold text-gray-500">Gross Margin: {processedData.totals.revenue > 0 ? Math.round((processedData.totals.grossProfit / processedData.totals.revenue) * 100) : 0}%</p>
                </div>

                <div className="bg-white p-6 rounded-3xl shadow-xl shadow-purple-100/20 border border-purple-50 relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:scale-110 transition-transform">
                        <PieChart size={80} className="text-purple-600" />
                    </div>
                    <p className="text-[11px] font-black text-purple-600 uppercase tracking-widest mb-1">Net Profit</p>
                    <h3 className="text-3xl font-black text-gray-900">£{processedData.totals.netProfit.toLocaleString()}</h3>
                    <div className={`mt-4 flex items-center gap-2 text-xs font-bold w-fit px-2 py-1 rounded-full ${processedData.totals.netProfit > 0 ? 'text-purple-600 bg-purple-50' : 'text-rose-600 bg-rose-50'}`}>
                        {processedData.totals.netProfit > 0 ? <TrendingUp size={14}/> : <TrendingDown size={14}/>} 
                        {processedData.totals.revenue > 0 ? Math.round((processedData.totals.netProfit / processedData.totals.revenue) * 100) : 0}% Net Margin
                    </div>
                </div>

                <div className="bg-white p-6 rounded-3xl shadow-xl shadow-amber-100/20 border border-amber-50 relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:scale-110 transition-transform">
                        <BarChart3 size={80} className="text-amber-600" />
                    </div>
                    <p className="text-[11px] font-black text-amber-600 uppercase tracking-widest mb-1">Total Invoices</p>
                    <h3 className="text-3xl font-black text-gray-900">{processedData.totals.invoices.toLocaleString()}</h3>
                    <p className="mt-4 text-xs font-bold text-gray-500">
                        Avg: £{processedData.totals.invoices > 0 ? Math.round(processedData.totals.revenue / processedData.totals.invoices).toLocaleString() : 0} / invoice
                    </p>
                </div>
            </div>

            <AIAssistant
                financialData={processedData}
                activeEntities={visibleEntities}
                selectedYear={selectedYear}
            />

            {/* Financial Performance Section */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
                <div className="xl:col-span-2">
                    <SimpleBarChart 
                        title="Financial Performance by Month"
                        data={processedData.chartData}
                        stacked={true}
                        bars={[
                            { key: 'Net Profit', color: '#8b5cf6', name: 'Net Profit (£)' },
                            { key: 'Baseline Costs', color: '#f43f5e', name: 'Overheads (£)' },
                            { key: 'Cost of Sales', color: '#f59e0b', name: 'Cost of Sales (£)' }
                        ]}
                    />
                </div>
                <div>
                     <SimpleLineChart
                        title="Operational Throughput"
                        data={processedData.chartData}
                        lines={[
                            { key: 'Invoices', color: '#6366f1', name: 'Invoices', yAxisId: 'left' },
                            { key: 'Avg Invoice Revenue', color: '#f59e0b', name: 'Avg. Invoice (£)', yAxisId: 'right' }
                        ]}
                    />
                </div>
            </div>

            {/* Historic Year-over-Year Comparison */}
            {yoyComparison && (
                <div className="space-y-6">
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
                        <SimpleBarChart
                            title={`Revenue Comparison: ${selectedYear} vs ${compareYear}`}
                            data={yoyComparison.chartData}
                            stacked={false}
                            bars={[
                                { key: `${selectedYear} Revenue`, color: '#4f46e5', name: `${selectedYear} Revenue (£)` },
                                { key: `${compareYear} Revenue`, color: '#94a3b8', name: `${compareYear} Revenue (£)` },
                            ]}
                        />
                        <SimpleBarChart
                            title={`Net Profit Comparison: ${selectedYear} vs ${compareYear}`}
                            data={yoyComparison.chartData}
                            stacked={false}
                            bars={[
                                { key: `${selectedYear} Net Profit`, color: '#10b981', name: `${selectedYear} Net Profit (£)` },
                                { key: `${compareYear} Net Profit`, color: '#cbd5e1', name: `${compareYear} Net Profit (£)` },
                            ]}
                        />
                    </div>

                    <div className="bg-white rounded-3xl shadow-xl border border-indigo-100 overflow-hidden">
                        <div className="p-6 border-b border-gray-100 flex flex-wrap justify-between items-center gap-2 bg-indigo-50/40">
                            <div>
                                <h3 className="text-xl font-black text-gray-900 tracking-tighter">
                                    Year-over-Year Month-on-Month ({selectedYear} vs {compareYear})
                                </h3>
                                <p className="text-xs text-gray-500 font-medium">Direct monthly revenue, net profit, and invoice volume comparison</p>
                            </div>
                            <span className="px-3 py-1 bg-indigo-600 text-white rounded-full text-[10px] font-black uppercase tracking-widest">
                                YoY Comparison
                            </span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="bg-gray-50 text-[10px] font-black uppercase tracking-widest text-gray-400">
                                    <tr>
                                        <th className="px-5 py-3">Month</th>
                                        <th className="px-5 py-3 text-right">{selectedYear} Revenue</th>
                                        <th className="px-5 py-3 text-right">{compareYear} Revenue</th>
                                        <th className="px-5 py-3 text-right">Rev Variance</th>
                                        <th className="px-5 py-3 text-right">{selectedYear} Net Profit</th>
                                        <th className="px-5 py-3 text-right">{compareYear} Net Profit</th>
                                        <th className="px-5 py-3 text-right">Profit Variance</th>
                                        <th className="px-5 py-3 text-right">Invoices ({selectedYear} / {compareYear})</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {yoyComparison.rows.map(r => (
                                        <tr key={r.month} className="hover:bg-gray-50/70">
                                            <td className="px-5 py-3 font-black text-gray-900">{r.month}</td>
                                            <td className="px-5 py-3 text-right font-bold text-gray-900">{formatCurrency(r.revCurrent)}</td>
                                            <td className="px-5 py-3 text-right text-gray-500 font-semibold">{formatCurrency(r.revCompare)}</td>
                                            <td className={`px-5 py-3 text-right font-black ${r.revDiff >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                {r.revDiff >= 0 ? '+' : ''}{formatCurrency(r.revDiff)}
                                                {r.revPct !== null ? <span className="text-[10px] ml-1">({r.revPct >= 0 ? '+' : ''}{r.revPct}%)</span> : null}
                                            </td>
                                            <td className="px-5 py-3 text-right font-bold text-gray-900">{formatCurrency(r.netCurrent)}</td>
                                            <td className="px-5 py-3 text-right text-gray-500 font-semibold">{formatCurrency(r.netCompare)}</td>
                                            <td className={`px-5 py-3 text-right font-black ${r.netDiff >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                {r.netDiff >= 0 ? '+' : ''}{formatCurrency(r.netDiff)}
                                            </td>
                                            <td className="px-5 py-3 text-right text-xs font-bold text-gray-600">
                                                {r.invCurrent} / <span className="text-gray-400">{r.invCompare}</span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot className="bg-indigo-50/50 font-black border-t-2 border-indigo-100">
                                    <tr>
                                        <td className="px-5 py-3 text-gray-900">Full Year</td>
                                        <td className="px-5 py-3 text-right text-gray-900">{formatCurrency(yoyComparison.totals.revCurrent)}</td>
                                        <td className="px-5 py-3 text-right text-gray-600">{formatCurrency(yoyComparison.totals.revCompare)}</td>
                                        <td className={`px-5 py-3 text-right ${(yoyComparison.totals.revCurrent - yoyComparison.totals.revCompare) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                            {(yoyComparison.totals.revCurrent - yoyComparison.totals.revCompare) >= 0 ? '+' : ''}
                                            {formatCurrency(yoyComparison.totals.revCurrent - yoyComparison.totals.revCompare)}
                                        </td>
                                        <td className="px-5 py-3 text-right text-gray-900">{formatCurrency(yoyComparison.totals.netCurrent)}</td>
                                        <td className="px-5 py-3 text-right text-gray-600">{formatCurrency(yoyComparison.totals.netCompare)}</td>
                                        <td className={`px-5 py-3 text-right ${(yoyComparison.totals.netCurrent - yoyComparison.totals.netCompare) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                            {(yoyComparison.totals.netCurrent - yoyComparison.totals.netCompare) >= 0 ? '+' : ''}
                                            {formatCurrency(yoyComparison.totals.netCurrent - yoyComparison.totals.netCompare)}
                                        </td>
                                        <td className="px-5 py-3 text-right text-xs text-gray-700">
                                            {yoyComparison.totals.invCurrent} / {yoyComparison.totals.invCompare}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* Monthly Performance Breakdown */}
            <div className="bg-white rounded-3xl shadow-xl border border-gray-100 overflow-hidden">
                <div className="p-6 border-b border-gray-50 flex justify-between items-center bg-gray-50/50">
                    <h3 className="text-xl font-black text-gray-900 tracking-tighter">Monthly Strategic Breakdown</h3>
                    <div className="flex items-center gap-2 px-3 py-1 bg-indigo-50 text-indigo-600 rounded-full text-[10px] font-black uppercase tracking-widest">
                        {selectedYear} Performance
                    </div>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead className="bg-gray-50 text-[10px] font-black uppercase tracking-widest text-gray-400">
                            <tr>
                                <th className="px-6 py-4">Month</th>
                                {selectedEntityId === 'all' && <th className="px-6 py-4">Entity</th>}
                                <th className="px-6 py-4">Revenue</th>
                                <th className="px-6 py-4">Gross Profit</th>
                                <th className="px-6 py-4">Overheads</th>
                                <th className="px-6 py-4">Net Profit</th>
                                <th className="px-6 py-4">Net Margin</th>
                                <th className="px-6 py-4">Invoices</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {processedData.tableData.map((row, idx) => (
                                <tr key={`${row.month}_${row.entityId}_${idx}`} className="hover:bg-gray-50/80 transition-colors group">
                                    <td className="px-6 py-4 font-black text-gray-900 line-clamp-1">{row.displayMonth}</td>
                                    {selectedEntityId === 'all' && (
                                        <td className="px-6 py-4">
                                            <span className="px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded text-[10px] font-black uppercase tracking-tighter">
                                                {row.entityName}
                                            </span>
                                        </td>
                                    )}
                                    <td className="px-6 py-4 font-bold text-gray-700">£{row.revenue.toLocaleString()}</td>
                                    <td className="px-6 py-4 font-bold text-emerald-600">£{row.grossProfit.toLocaleString()}</td>
                                    <td className="px-6 py-4 font-bold text-rose-500">£{row.baselineCosts.toLocaleString()}</td>
                                    <td className={`px-6 py-4 font-black ${row.netProfit >= 0 ? 'text-indigo-600' : 'text-rose-600'}`}>
                                        £{row.netProfit.toLocaleString()}
                                    </td>
                                    <td className="px-6 py-4 text-xs font-bold text-gray-500">
                                        {row.revenue > 0 ? Math.round((row.netProfit / row.revenue) * 100) : 0}%
                                    </td>
                                    <td className="px-6 py-4 text-xs font-bold text-gray-500">{row.invoices}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Baseline Costs Management */}
            <BaselineCostsEditor 
                entityId={selectedEntityId}
                entities={visibleEntities}
                baselines={financialBaselines.filter(b => isEntityIncluded(b.entityId))}
                onSave={(b) => saveRecord('financialBaselines', b)}
            />

            {/* Secondary Metrics */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pb-12">
                <SimpleLineChart
                    title="Marketing Funnel (Estimates vs Invoices)"
                    data={processedData.chartData}
                    lines={[
                        { key: 'Estimates', color: '#f97316', name: 'Estimates Generated' },
                        { key: 'Invoices', color: '#6366f1', name: 'Converted Invoices' }
                    ]}
                />
                 <div className="bg-white p-8 rounded-3xl shadow-xl border border-gray-100 flex flex-col justify-center">
                    <h3 className="text-2xl font-black text-gray-900 tracking-tighter mb-4">Strategic Forecast</h3>
                    <p className="text-gray-500 leading-relaxed font-medium mb-6">
                        Based on current growth of <span className="text-emerald-600 font-bold">12% MoM</span> in high-margin Porsche services, Q4 projections indicate a net profit potential of <span className="text-indigo-600 font-bold">£45k+</span> per entity if overheads remain stable.
                    </p>
                    <div className="space-y-4">
                        <div className="flex justify-between text-sm font-bold">
                            <span className="text-gray-500">Capacity Utilization</span>
                            <span className="text-indigo-600">88%</span>
                        </div>
                        <div className="w-full h-3 bg-gray-100 rounded-full overflow-hidden">
                            <div className="h-full bg-indigo-600 rounded-full" style={{ width: '88%' }}></div>
                        </div>
                    </div>
                </div>
            </div>
        </>
    )}
</div>
);
};

const TrendIndicator: React.FC<{ value: number }> = ({ value }) => {
    return (
        <span className="flex items-center gap-1">
            {value > 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
            {Math.abs(value)}%
        </span>
    );
};

export default DirectorsDashboard;
