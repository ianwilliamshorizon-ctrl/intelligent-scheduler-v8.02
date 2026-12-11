import React, { useState, useMemo, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { SaleVehicle, Vehicle, BusinessEntity, Prospect, TestRideBooking } from '../types';
import { X, Download, Loader2, Printer, FileSpreadsheet, BarChart3, Clock, Users, TrendingUp, ShieldCheck, Repeat } from 'lucide-react';
import { toast } from 'react-toastify';
import { formatCurrency } from '../utils/formatUtils';
import { formatDate } from '../core/utils/dateUtils';
import { getTestRideBookings } from '../core/services/testRideService';

type SalesReportType =
    | 'pnl_summary'
    | 'stock_aging'
    | 'lead_classification'
    | 'source_conversion'
    | 'test_rides'
    | 'sor_liability';

const REPORT_TABS: { id: SalesReportType; label: string; icon: React.FC<{ size?: number }> }[] = [
    { id: 'pnl_summary', label: 'Sales & Profit (P&L)', icon: BarChart3 },
    { id: 'stock_aging', label: 'Stock Aging & Valuation', icon: Clock },
    { id: 'lead_classification', label: 'Lead & Prospect Classification', icon: Users },
    { id: 'source_conversion', label: 'Source & Conversion', icon: TrendingUp },
    { id: 'test_rides', label: 'Test Drive / Ride Log', icon: ShieldCheck },
    { id: 'sor_liability', label: 'SOR & Consignment', icon: Repeat },
];

const calculateSaleFinancials = (saleVehicle: SaleVehicle) => {
    const activeVersion = (saleVehicle.versions || []).find(v => v.versionId === saleVehicle.activeVersionId);
    const versionToUse = activeVersion || saleVehicle.versions?.[saleVehicle.versions.length - 1];

    if (!versionToUse) {
        return { totalCosts: 0, grossProfit: 0, totalOverheads: 0, netSalesProfit: 0, finalSalePrice: 0, prepCosts: 0, sorReturnPrice: 0 };
    }

    const prepCosts = (saleVehicle.prepCosts || []).reduce((sum, cost) => sum + cost.cost, 0);
    const upsellCosts = (saleVehicle.upsells || []).reduce((sum, upsell) => sum + upsell.costPrice, 0);
    const upsellRevenue = (saleVehicle.upsells || []).reduce((sum, upsell) => sum + upsell.salePrice, 0);
    const totalOverheads = (saleVehicle.overheads || []).reduce((sum, overhead) => sum + overhead.cost, 0);
    const totalNonRecoverableCosts = (saleVehicle.nonRecoverableCosts || []).reduce((sum, cost) => sum + cost.cost, 0);
    const finalSalePrice = saleVehicle.status === 'Sold' ? (saleVehicle.finalSalePrice || versionToUse.listPrice) : versionToUse.listPrice;

    let grossProfit = 0;
    let totalCosts = 0;

    if (saleVehicle.saleType === 'Sale or Return') {
        const baseReturn = versionToUse.sorReturnPrice || 0;
        const returnToCustomer = baseReturn - prepCosts;
        totalCosts = returnToCustomer + upsellCosts + totalNonRecoverableCosts;
        grossProfit = (finalSalePrice + upsellRevenue) - totalCosts;
    } else {
        const purchasePrice = saleVehicle.purchasePrice || 0;
        const totalVehicleCost = purchasePrice + prepCosts;
        totalCosts = totalVehicleCost + upsellCosts + totalNonRecoverableCosts;
        grossProfit = (finalSalePrice + upsellRevenue) - totalCosts;
    }

    const vatOnMargin = grossProfit > 0 ? grossProfit / 6 : 0;
    const netSalesProfit = grossProfit - vatOnMargin - totalOverheads;

    return { totalCosts, grossProfit, totalOverheads, netSalesProfit, finalSalePrice, prepCosts, sorReturnPrice: versionToUse.sorReturnPrice || 0 };
};

interface SalesSummaryReportModalProps {
    isOpen: boolean;
    onClose: () => void;
    saleVehicles: SaleVehicle[];
    vehicles: Vehicle[];
    prospects: Prospect[];
    entity?: BusinessEntity;
}

const SalesSummaryReportModal: React.FC<SalesSummaryReportModalProps> = ({ isOpen, onClose, saleVehicles, vehicles, prospects, entity }) => {
    const [activeReport, setActiveReport] = useState<SalesReportType>('pnl_summary');
    const [categoryFilter, setCategoryFilter] = useState<'all' | 'car' | 'motorcycle'>('all');
    const [startDate, setStartDate] = useState(() => formatDate(new Date(new Date().getFullYear(), 0, 1)));
    const [endDate, setEndDate] = useState(() => formatDate(new Date()));
    const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
    const [testRides, setTestRides] = useState<TestRideBooking[]>([]);

    useEffect(() => {
        if (!isOpen) return;
        getTestRideBookings().then(setTestRides).catch(() => {});
    }, [isOpen]);

    const vehiclesById = useMemo(() => new Map(vehicles.map(v => [v.id, v])), [vehicles]);

    const scopedSaleVehicles = useMemo(() => {
        return saleVehicles.filter(sv => {
            if (categoryFilter !== 'all' && (sv.assetCategory || 'car') !== categoryFilter) return false;
            return true;
        });
    }, [saleVehicles, categoryFilter]);

    const scopedProspects = useMemo(() => {
        return prospects.filter(p => {
            if (p.status === 'Archived') return false;
            if (categoryFilter !== 'all' && (p.assetCategory || 'car') !== categoryFilter) return false;
            return true;
        });
    }, [prospects, categoryFilter]);

    // 1. P&L Report Data
    const pnlData = useMemo(() => {
        return scopedSaleVehicles
            .filter(sv =>
                (sv.status === 'Sold' && sv.soldDate && sv.soldDate >= startDate && sv.soldDate <= endDate) ||
                sv.status === 'For Sale' ||
                sv.status === 'Reserved'
            )
            .map(sv => {
                const vehicle = vehiclesById.get(sv.vehicleId);
                if (!vehicle) return null;
                const vehicleProspects = scopedProspects.filter(p => p.linkedSaleVehicleId === sv.id && p.status !== 'Lost');
                const maxProspectScore = vehicleProspects.reduce((max, p) => Math.max(max, p.prospectingScore || 0), 0);
                return {
                    saleVehicle: sv,
                    vehicle,
                    financials: calculateSaleFinancials(sv),
                    maxProspectScore,
                    prospectCount: vehicleProspects.length,
                };
            })
            .filter((item): item is NonNullable<typeof item> => item !== null)
            .sort((a, b) => {
                if (a.saleVehicle.status !== 'Sold' && b.saleVehicle.status === 'Sold') return -1;
                if (a.saleVehicle.status === 'Sold' && b.saleVehicle.status !== 'Sold') return 1;
                if (a.saleVehicle.status === 'Sold' && b.saleVehicle.status === 'Sold') {
                    return (b.saleVehicle.soldDate || '').localeCompare(a.saleVehicle.soldDate || '');
                }
                return (a.vehicle.registration || '').localeCompare(b.vehicle.registration || '');
            });
    }, [scopedSaleVehicles, vehiclesById, scopedProspects, startDate, endDate]);

    const pnlTotals = useMemo(() => {
        return pnlData.reduce((acc, row) => {
            acc.finalSalePrice += row.financials.finalSalePrice;
            acc.totalCosts += row.financials.totalCosts;
            acc.grossProfit += row.financials.grossProfit;
            acc.totalOverheads += row.financials.totalOverheads;
            acc.netSalesProfit += row.financials.netSalesProfit;
            return acc;
        }, { finalSalePrice: 0, totalCosts: 0, grossProfit: 0, totalOverheads: 0, netSalesProfit: 0 });
    }, [pnlData]);

    // 2. Stock Aging & Valuation Data
    const stockAgingData = useMemo(() => {
        const nowMs = Date.now();
        return scopedSaleVehicles
            .filter(sv => sv.status === 'For Sale' || sv.status === 'Reserved' || sv.status === 'Available')
            .map(sv => {
                const vehicle = vehiclesById.get(sv.vehicleId);
                const fin = calculateSaleFinancials(sv);
                const created = sv.createdAt ? new Date(sv.createdAt).getTime() : nowMs;
                const daysInStock = Math.max(0, Math.floor((nowMs - created) / (1000 * 60 * 60 * 24)));
                return {
                    saleVehicle: sv,
                    vehicle,
                    daysInStock,
                    listValue: fin.finalSalePrice,
                    costExposure: fin.totalCosts,
                };
            })
            .sort((a, b) => b.daysInStock - a.daysInStock);
    }, [scopedSaleVehicles, vehiclesById]);

    // 3. Lead & Prospect Classification Breakdown
    const classificationSummary = useMemo(() => {
        const map = new Map<string, { classification: string; total: number; hot: number; warm: number; cold: number; partEx: number; won: number; totalBudget: number }>();
        scopedProspects.forEach(p => {
            const cls = p.leadClassification || 'New Lead';
            const entry = map.get(cls) || { classification: cls, total: 0, hot: 0, warm: 0, cold: 0, partEx: 0, won: 0, totalBudget: 0 };
            entry.total += 1;
            const temp = p.interestLevel || ((p.prospectingScore || 0) >= 75 ? 'Hot' : (p.prospectingScore || 0) >= 40 ? 'Warm' : 'Cold');
            if (temp === 'Hot') entry.hot += 1;
            else if (temp === 'Warm') entry.warm += 1;
            else entry.cold += 1;
            if (p.hasPartExchange) entry.partEx += 1;
            if (p.pipelineStage === 'Won' || p.status === 'Converted') entry.won += 1;
            entry.totalBudget += p.budgetMax || 0;
            map.set(cls, entry);
        });
        return Array.from(map.values()).sort((a, b) => b.total - a.total);
    }, [scopedProspects]);

    // 4. Lead Source & Conversion Performance
    const sourceConversionData = useMemo(() => {
        const map = new Map<string, { source: string; total: number; testDrives: number; quotes: number; deposits: number; won: number; lost: number }>();
        scopedProspects.forEach(p => {
            const src = p.source?.trim() || 'Unspecified';
            const entry = map.get(src) || { source: src, total: 0, testDrives: 0, quotes: 0, deposits: 0, won: 0, lost: 0 };
            entry.total += 1;
            if (p.pipelineStage === 'Test Drive / Ride Booked') entry.testDrives += 1;
            if (p.pipelineStage === 'Quote Sent') entry.quotes += 1;
            if (p.pipelineStage === 'Deposit Taken') entry.deposits += 1;
            if (p.pipelineStage === 'Won' || p.status === 'Converted') entry.won += 1;
            if (p.pipelineStage === 'Lost' || p.status === 'Lost') entry.lost += 1;
            map.set(src, entry);
        });
        return Array.from(map.values()).sort((a, b) => b.total - a.total);
    }, [scopedProspects]);

    // 5. Test Drive / Ride Log
    const filteredTestRides = useMemo(() => {
        return testRides
            .filter(t => {
                if (categoryFilter !== 'all' && t.assetCategory !== categoryFilter) return false;
                if (t.scheduledDate < startDate || t.scheduledDate > endDate) return false;
                return true;
            })
            .sort((a, b) => `${b.scheduledDate} ${b.scheduledTime}`.localeCompare(`${a.scheduledDate} ${a.scheduledTime}`));
    }, [testRides, categoryFilter, startDate, endDate]);

    // 6. SOR & Consignment Liability
    const sorData = useMemo(() => {
        return scopedSaleVehicles
            .filter(sv => sv.saleType === 'Sale or Return')
            .map(sv => {
                const vehicle = vehiclesById.get(sv.vehicleId);
                const fin = calculateSaleFinancials(sv);
                const netPayableToOwner = Math.max(0, fin.sorReturnPrice - fin.prepCosts);
                return { saleVehicle: sv, vehicle, fin, netPayableToOwner };
            });
    }, [scopedSaleVehicles, vehiclesById]);

    const handleExportCsv = () => {
        let headers: string[] = [];
        let rows: (string | number)[][] = [];
        const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;

        if (activeReport === 'pnl_summary') {
            headers = ['Status/Sold Date', 'Reg/VIN', 'Key #', 'Vehicle', 'Type', 'List/Sale Price', 'Total Costs', 'Gross Profit', 'Overheads', 'Est. Net Profit'];
            rows = pnlData.map(r => [
                r.saleVehicle.soldDate || r.saleVehicle.status,
                r.vehicle.registration || r.vehicle.vin || 'Unregistered',
                r.saleVehicle.keyNumber ?? '',
                `${r.vehicle.make} ${r.vehicle.model}`,
                r.saleVehicle.saleType || 'Stock',
                r.financials.finalSalePrice.toFixed(2),
                r.financials.totalCosts.toFixed(2),
                r.financials.grossProfit.toFixed(2),
                r.financials.totalOverheads.toFixed(2),
                r.financials.netSalesProfit.toFixed(2),
            ]);
        } else if (activeReport === 'stock_aging') {
            headers = ['Reg/VIN', 'Key #', 'Vehicle', 'Category', 'Class', 'Days in Stock', 'List Value', 'Cost Exposure'];
            rows = stockAgingData.map(r => [
                r.vehicle?.registration || r.vehicle?.vin || 'Unregistered',
                r.saleVehicle.keyNumber ?? '',
                r.vehicle ? `${r.vehicle.make} ${r.vehicle.model}` : `${r.saleVehicle.make || ''} ${r.saleVehicle.model || ''}`,
                r.saleVehicle.assetCategory || 'car',
                r.saleVehicle.stockClass || r.saleVehicle.saleType || 'Stock',
                r.daysInStock,
                r.listValue.toFixed(2),
                r.costExposure.toFixed(2),
            ]);
        } else if (activeReport === 'lead_classification') {
            headers = ['Name', 'Classification', 'Stage', 'Temp', 'Source', 'Purchase Type', 'Desired Vehicle', 'Part-Ex', 'Max Budget', 'Follow-Up'];
            rows = scopedProspects.map(p => [
                p.name,
                p.leadClassification || 'New Lead',
                p.pipelineStage || p.status,
                p.interestLevel || 'Warm',
                p.source || 'Unspecified',
                p.purchaseType || 'Cash',
                p.desiredVehicle || '',
                p.hasPartExchange ? 'Yes' : 'No',
                p.budgetMax ?? '',
                p.nextFollowUpDate || '',
            ]);
        } else if (activeReport === 'source_conversion') {
            headers = ['Lead Source', 'Total Leads', 'Test Drives/Rides', 'Quotes Sent', 'Deposits', 'Won', 'Lost', 'Win Rate %'];
            rows = sourceConversionData.map(r => [
                r.source,
                r.total,
                r.testDrives,
                r.quotes,
                r.deposits,
                r.won,
                r.lost,
                r.total > 0 ? Math.round((r.won / r.total) * 100) : 0,
            ]);
        } else if (activeReport === 'test_rides') {
            headers = ['Date', 'Time', 'Customer', 'Vehicle', 'Reg/VIN', 'Key #', 'Status', 'Waiver Signed', 'Excess (£)', 'Damage Fee (£)'];
            rows = filteredTestRides.map(t => [
                t.scheduledDate,
                t.scheduledTime,
                t.customerName,
                t.vehicleLabel,
                t.registration || t.vin || 'Unregistered',
                t.keyNumber ?? '',
                t.status,
                t.waiverSignedAt ? 'Yes' : 'No',
                t.insuranceExcessAmount,
                t.damageFeeCharged ?? 0,
            ]);
        } else if (activeReport === 'sor_liability') {
            headers = ['Reg/VIN', 'Key #', 'Vehicle', 'Status', 'List Price', 'Agreed Return', 'Prep Deductions', 'Net Payable to Owner'];
            rows = sorData.map(r => [
                r.vehicle?.registration || r.vehicle?.vin || 'Unregistered',
                r.saleVehicle.keyNumber ?? '',
                r.vehicle ? `${r.vehicle.make} ${r.vehicle.model}` : 'Vehicle',
                r.saleVehicle.status,
                r.fin.finalSalePrice.toFixed(2),
                r.fin.sorReturnPrice.toFixed(2),
                r.fin.prepCosts.toFixed(2),
                r.netPayableToOwner.toFixed(2),
            ]);
        }

        const csvContent = [headers.map(esc).join(','), ...rows.map(row => row.map(esc).join(','))].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${activeReport}_${formatDate(new Date())}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleDownloadPdf = async () => {
        const el = document.getElementById('sales-report-printable-area');
        if (!el) return;
        setIsGeneratingPdf(true);
        const printMountPoint = document.createElement('div');
        printMountPoint.style.position = 'absolute';
        printMountPoint.style.left = '-9999px';
        printMountPoint.style.width = '1120px';
        printMountPoint.style.background = '#ffffff';
        printMountPoint.innerHTML = el.innerHTML;
        document.body.appendChild(printMountPoint);

        await new Promise(resolve => setTimeout(resolve, 300));
        try {
            const canvas = await html2canvas(printMountPoint, { scale: 2, useCORS: true });
            const imgData = canvas.toDataURL('image/png');
            const pdf = new jsPDF('l', 'mm', 'a4');
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = pdf.internal.pageSize.getHeight();
            const canvasHeightOnPdf = pdfWidth * (canvas.height / canvas.width);

            let heightLeft = canvasHeightOnPdf;
            let position = 0;
            pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, canvasHeightOnPdf);
            heightLeft -= pdfHeight;

            while (heightLeft > 0) {
                position -= pdfHeight;
                pdf.addPage();
                pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, canvasHeightOnPdf);
                heightLeft -= pdfHeight;
            }
            pdf.save(`${activeReport}_report_${formatDate(new Date())}.pdf`);
        } catch (err) {
            console.error('Error generating PDF:', err);
            toast.error('Failed to generate PDF. Please try again.');
        } finally {
            document.body.removeChild(printMountPoint);
            setIsGeneratingPdf(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-gray-900 bg-opacity-75 z-[70] flex justify-center items-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-7xl h-[92vh] flex flex-col overflow-hidden">
                <header className="shrink-0 flex justify-between items-center px-6 py-4 bg-slate-900 text-white">
                    <div>
                        <h2 className="text-lg font-black uppercase tracking-tight">Sales &amp; CRM Reporting Suite</h2>
                        <p className="text-xs text-slate-300">{entity?.name || 'All Sales Entities'} • P&amp;L, Stock Aging, Lead Classification, Conversion, Waivers &amp; SOR</p>
                    </div>
                    <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-slate-300 cursor-pointer">
                        <X size={20} />
                    </button>
                </header>

                {/* Report Tabs */}
                <div className="shrink-0 px-6 pt-3 bg-slate-100 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {REPORT_TABS.map(tab => {
                        const Icon = tab.icon;
                        const active = activeReport === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveReport(tab.id)}
                                className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-t-xl text-xs font-bold whitespace-nowrap shrink-0 border border-b-0 transition cursor-pointer ${
                                    active
                                        ? 'bg-white text-indigo-700 border-slate-200 shadow-2xs'
                                        : 'bg-transparent text-slate-600 border-transparent hover:bg-white/60'
                                }`}
                            >
                                <Icon size={14} />
                                {tab.label}
                            </button>
                        );
                    })}
                </div>

                {/* Filters & Export Controls */}
                <div className="shrink-0 px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap justify-between items-center gap-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                        <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-600">Date Range:</span>
                            <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="p-1.5 border rounded-lg bg-white" />
                            <span className="text-slate-400">to</span>
                            <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="p-1.5 border rounded-lg bg-white" />
                        </div>
                        <select
                            value={categoryFilter}
                            onChange={e => setCategoryFilter(e.target.value as any)}
                            className="p-1.5 border rounded-lg bg-white font-bold text-slate-700"
                        >
                            <option value="all">All Assets (Cars &amp; Bikes)</option>
                            <option value="car">Cars Only</option>
                            <option value="motorcycle">Motorcycles Only</option>
                        </select>
                    </div>
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={handleExportCsv} className="inline-flex items-center gap-1.5 py-2 px-3 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs cursor-pointer">
                            <FileSpreadsheet size={14} /> Export CSV
                        </button>
                        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs cursor-pointer">
                            <Printer size={14} /> Print
                        </button>
                        <button type="button" onClick={handleDownloadPdf} disabled={isGeneratingPdf} className="inline-flex items-center gap-1.5 py-2 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs disabled:opacity-50 cursor-pointer">
                            {isGeneratingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                            {isGeneratingPdf ? 'Generating...' : 'Download PDF'}
                        </button>
                    </div>
                </div>

                {/* Printable Report Canvas */}
                <main className="flex-1 min-h-0 overflow-y-auto p-6 bg-slate-100">
                    <div id="sales-report-printable-area" className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs text-xs text-slate-800 space-y-5">
                        <div className="flex justify-between items-start border-b pb-4">
                            <div>
                                <h1 className="text-xl font-black text-slate-900">{entity?.name || 'Brookspeed Sales'}</h1>
                                <p className="text-sm font-bold text-indigo-700">
                                    {REPORT_TABS.find(t => t.id === activeReport)?.label}
                                </p>
                            </div>
                            <div className="text-right text-slate-500">
                                <div>Period: <strong>{startDate}</strong> to <strong>{endDate}</strong></div>
                                <div>Generated: {formatDate(new Date())}</div>
                            </div>
                        </div>

                        {activeReport === 'pnl_summary' && (
                            <table className="w-full text-left border-collapse">
                                <thead className="bg-slate-100">
                                    <tr>
                                        <th className="p-2 border-b">Date / Status</th>
                                        <th className="p-2 border-b">Reg / VIN (Key)</th>
                                        <th className="p-2 border-b">Vehicle</th>
                                        <th className="p-2 border-b">Type</th>
                                        <th className="p-2 border-b text-right">Sale/List Price</th>
                                        <th className="p-2 border-b text-center">Prospects</th>
                                        <th className="p-2 border-b text-right">Total Costs</th>
                                        <th className="p-2 border-b text-right">Gross Profit</th>
                                        <th className="p-2 border-b text-right">Overheads</th>
                                        <th className="p-2 border-b text-right">Est. Net Profit</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {pnlData.map(row => (
                                        <tr key={row.saleVehicle.id} className="hover:bg-slate-50">
                                            <td className="p-2 border-b">{row.saleVehicle.soldDate || row.saleVehicle.status}</td>
                                            <td className="p-2 border-b font-mono">
                                                {row.vehicle.registration || row.vehicle.vin || 'UNREG'}
                                                {row.saleVehicle.keyNumber ? ` (#${row.saleVehicle.keyNumber})` : ''}
                                            </td>
                                            <td className="p-2 border-b">{row.vehicle.make} {row.vehicle.model}</td>
                                            <td className="p-2 border-b">{row.saleVehicle.saleType === 'Sale or Return' ? 'SOR' : 'Stock'}</td>
                                            <td className="p-2 border-b text-right">{formatCurrency(row.financials.finalSalePrice)}</td>
                                            <td className="p-2 border-b text-center">{row.prospectCount} ({row.maxProspectScore}%)</td>
                                            <td className="p-2 border-b text-right text-rose-600">({formatCurrency(row.financials.totalCosts)})</td>
                                            <td className="p-2 border-b text-right font-semibold">{formatCurrency(row.financials.grossProfit)}</td>
                                            <td className="p-2 border-b text-right text-rose-600">({formatCurrency(row.financials.totalOverheads)})</td>
                                            <td className={`p-2 border-b text-right font-bold ${row.financials.netSalesProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                                {formatCurrency(row.financials.netSalesProfit)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot className="bg-slate-100 font-bold">
                                    <tr>
                                        <td colSpan={4} className="p-2">Totals ({pnlData.length} vehicles)</td>
                                        <td className="p-2 text-right">{formatCurrency(pnlTotals.finalSalePrice)}</td>
                                        <td className="p-2"></td>
                                        <td className="p-2 text-right text-rose-600">({formatCurrency(pnlTotals.totalCosts)})</td>
                                        <td className="p-2 text-right">{formatCurrency(pnlTotals.grossProfit)}</td>
                                        <td className="p-2 text-right text-rose-600">({formatCurrency(pnlTotals.totalOverheads)})</td>
                                        <td className={`p-2 text-right ${pnlTotals.netSalesProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                            {formatCurrency(pnlTotals.netSalesProfit)}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        )}

                        {activeReport === 'stock_aging' && (
                            <table className="w-full text-left border-collapse">
                                <thead className="bg-slate-100">
                                    <tr>
                                        <th className="p-2 border-b">Reg / VIN</th>
                                        <th className="p-2 border-b">Key #</th>
                                        <th className="p-2 border-b">Vehicle</th>
                                        <th className="p-2 border-b">Class / Type</th>
                                        <th className="p-2 border-b text-right">Days in Stock</th>
                                        <th className="p-2 border-b text-right">List Value</th>
                                        <th className="p-2 border-b text-right">Cost Exposure</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {stockAgingData.map(r => (
                                        <tr key={r.saleVehicle.id} className="hover:bg-slate-50">
                                            <td className="p-2 border-b font-mono">{r.vehicle?.registration || r.vehicle?.vin || 'UNREGISTERED'}</td>
                                            <td className="p-2 border-b font-bold">{r.saleVehicle.keyNumber ? `#${r.saleVehicle.keyNumber}` : '—'}</td>
                                            <td className="p-2 border-b">{r.vehicle ? `${r.vehicle.make} ${r.vehicle.model}` : `${r.saleVehicle.make || ''} ${r.saleVehicle.model || ''}`}</td>
                                            <td className="p-2 border-b">{r.saleVehicle.stockClass || r.saleVehicle.saleType || 'Stock'}</td>
                                            <td className={`p-2 border-b text-right font-bold ${r.daysInStock >= 90 ? 'text-rose-600' : r.daysInStock >= 60 ? 'text-amber-600' : 'text-slate-700'}`}>
                                                {r.daysInStock}d
                                            </td>
                                            <td className="p-2 border-b text-right font-semibold">{formatCurrency(r.listValue)}</td>
                                            <td className="p-2 border-b text-right text-slate-600">{formatCurrency(r.costExposure)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}

                        {activeReport === 'lead_classification' && (
                            <div className="space-y-6">
                                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                                    {classificationSummary.map(c => (
                                        <div key={c.classification} className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                                            <div className="font-black text-slate-800">{c.classification}</div>
                                            <div className="text-lg font-black text-indigo-700">{c.total} Lead(s)</div>
                                            <div className="text-[11px] text-slate-600 mt-1">
                                                Hot: <strong>{c.hot}</strong> • Warm: <strong>{c.warm}</strong> • Cold: <strong>{c.cold}</strong> • Part-Ex: <strong>{c.partEx}</strong> • Won: <strong>{c.won}</strong>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <table className="w-full text-left border-collapse">
                                    <thead className="bg-slate-100">
                                        <tr>
                                            <th className="p-2 border-b">Name</th>
                                            <th className="p-2 border-b">Classification</th>
                                            <th className="p-2 border-b">Stage</th>
                                            <th className="p-2 border-b">Temp</th>
                                            <th className="p-2 border-b">Purchase Type</th>
                                            <th className="p-2 border-b">Source</th>
                                            <th className="p-2 border-b">Desired Vehicle</th>
                                            <th className="p-2 border-b text-right">Budget</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {scopedProspects.map(p => (
                                            <tr key={p.id} className="hover:bg-slate-50">
                                                <td className="p-2 border-b font-bold">{p.name}</td>
                                                <td className="p-2 border-b">{p.leadClassification || 'New Lead'}</td>
                                                <td className="p-2 border-b">{p.pipelineStage || p.status}</td>
                                                <td className="p-2 border-b font-bold">{p.interestLevel || 'Warm'}</td>
                                                <td className="p-2 border-b">{p.purchaseType || 'Cash'}</td>
                                                <td className="p-2 border-b">{p.source || 'Unspecified'}</td>
                                                <td className="p-2 border-b">{p.desiredVehicle || '—'}</td>
                                                <td className="p-2 border-b text-right">{p.budgetMax ? formatCurrency(p.budgetMax) : '—'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        {activeReport === 'source_conversion' && (
                            <table className="w-full text-left border-collapse">
                                <thead className="bg-slate-100">
                                    <tr>
                                        <th className="p-2 border-b">Lead Source</th>
                                        <th className="p-2 border-b text-right">Total Enquiries</th>
                                        <th className="p-2 border-b text-right">Test Drives / Rides</th>
                                        <th className="p-2 border-b text-right">Quotes Sent</th>
                                        <th className="p-2 border-b text-right">Deposits</th>
                                        <th className="p-2 border-b text-right">Won</th>
                                        <th className="p-2 border-b text-right">Lost</th>
                                        <th className="p-2 border-b text-right">Win Rate</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {sourceConversionData.map(r => (
                                        <tr key={r.source} className="hover:bg-slate-50">
                                            <td className="p-2 border-b font-bold">{r.source}</td>
                                            <td className="p-2 border-b text-right">{r.total}</td>
                                            <td className="p-2 border-b text-right">{r.testDrives}</td>
                                            <td className="p-2 border-b text-right">{r.quotes}</td>
                                            <td className="p-2 border-b text-right">{r.deposits}</td>
                                            <td className="p-2 border-b text-right text-emerald-700 font-bold">{r.won}</td>
                                            <td className="p-2 border-b text-right text-rose-600">{r.lost}</td>
                                            <td className="p-2 border-b text-right font-black">{r.total > 0 ? Math.round((r.won / r.total) * 100) : 0}%</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}

                        {activeReport === 'test_rides' && (
                            <table className="w-full text-left border-collapse">
                                <thead className="bg-slate-100">
                                    <tr>
                                        <th className="p-2 border-b">Date &amp; Time</th>
                                        <th className="p-2 border-b">Customer</th>
                                        <th className="p-2 border-b">Vehicle</th>
                                        <th className="p-2 border-b">Reg / VIN (Key)</th>
                                        <th className="p-2 border-b">Status</th>
                                        <th className="p-2 border-b">Waiver</th>
                                        <th className="p-2 border-b text-right">Excess</th>
                                        <th className="p-2 border-b text-right">Damage Fee</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredTestRides.map(t => (
                                        <tr key={t.id} className="hover:bg-slate-50">
                                            <td className="p-2 border-b">{t.scheduledDate} {t.scheduledTime}</td>
                                            <td className="p-2 border-b font-bold">{t.customerName}</td>
                                            <td className="p-2 border-b">{t.vehicleLabel}</td>
                                            <td className="p-2 border-b font-mono">{t.registration || t.vin || 'UNREG'}{t.keyNumber ? ` (#${t.keyNumber})` : ''}</td>
                                            <td className="p-2 border-b">{t.status}</td>
                                            <td className="p-2 border-b">{t.waiverSignedAt ? 'Signed' : 'Pending'}</td>
                                            <td className="p-2 border-b text-right">{formatCurrency(t.insuranceExcessAmount)}</td>
                                            <td className="p-2 border-b text-right font-bold text-rose-600">{t.damageFeeCharged ? formatCurrency(t.damageFeeCharged) : '—'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}

                        {activeReport === 'sor_liability' && (
                            <table className="w-full text-left border-collapse">
                                <thead className="bg-slate-100">
                                    <tr>
                                        <th className="p-2 border-b">Reg / VIN</th>
                                        <th className="p-2 border-b">Key #</th>
                                        <th className="p-2 border-b">Vehicle</th>
                                        <th className="p-2 border-b">Status</th>
                                        <th className="p-2 border-b text-right">List Price</th>
                                        <th className="p-2 border-b text-right">Agreed Return</th>
                                        <th className="p-2 border-b text-right">Prep Deductions</th>
                                        <th className="p-2 border-b text-right">Net Payable to Owner</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {sorData.map(r => (
                                        <tr key={r.saleVehicle.id} className="hover:bg-slate-50">
                                            <td className="p-2 border-b font-mono">{r.vehicle?.registration || r.vehicle?.vin || 'UNREG'}</td>
                                            <td className="p-2 border-b font-bold">{r.saleVehicle.keyNumber ? `#${r.saleVehicle.keyNumber}` : '—'}</td>
                                            <td className="p-2 border-b">{r.vehicle ? `${r.vehicle.make} ${r.vehicle.model}` : 'Vehicle'}</td>
                                            <td className="p-2 border-b">{r.saleVehicle.status}</td>
                                            <td className="p-2 border-b text-right">{formatCurrency(r.fin.finalSalePrice)}</td>
                                            <td className="p-2 border-b text-right">{formatCurrency(r.fin.sorReturnPrice)}</td>
                                            <td className="p-2 border-b text-right text-rose-600">({formatCurrency(r.fin.prepCosts)})</td>
                                            <td className="p-2 border-b text-right font-bold text-indigo-700">{formatCurrency(r.netPayableToOwner)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </main>
            </div>
        </div>
    );
};

export default SalesSummaryReportModal;
