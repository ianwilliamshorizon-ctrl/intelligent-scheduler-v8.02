import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useData } from '../core/state/DataContext';
import { useApp } from '../core/state/AppContext';
import { formatCurrency } from '../utils/formatUtils';
import { formatDate } from '../core/utils/dateUtils';
import { FileText, Download, Printer, ListFilter, Wallet, Group, Building2, Calendar, Filter, ChevronDown, ChevronRight, CreditCard, ShoppingCart, ShieldCheck } from 'lucide-react';
import Papa from 'papaparse';
import { useReactToPrint } from 'react-to-print';
import { getInvoiceGrossTotal, getInvoicePaymentStatus } from '../core/utils/invoiceCalculations';

interface FinancialReportingProps {
    initialMode?: 'aged' | 'all' | 'purchases' | 'mot';
}

const isMotLineItem = (item: any): boolean => {
    const desc = `${item?.description || ''} ${item?.servicePackageName || ''}`.trim();
    return /\bmot\b/i.test(desc);
};

const FinancialReporting: React.FC<FinancialReportingProps> = ({ initialMode = 'aged' }) => {
    const { invoices, customers, vehicles = [], businessEntities, saleVehicles, taxRates, purchaseOrders = [], suppliers = [] } = useData();
    const { selectedEntityId } = useApp();
    const componentRef = useRef<HTMLDivElement>(null);
    
    const triggerPrint = useReactToPrint({
        contentRef: componentRef,
        documentTitle: `Financial_Report_${new Date().toISOString().split('T')[0]}`,
    });
    
    const [reportMode, setReportMode] = useState<'aged' | 'all' | 'purchases' | 'mot'>(initialMode);
    const [groupBy, setGroupBy] = useState<'entity' | 'method'>('entity');

    useEffect(() => {
        setReportMode(initialMode);
    }, [initialMode]);
    const [startDate, setStartDate] = useState(() => {
        const d = new Date();
        d.setMonth(d.getMonth() - 1);
        return d.toISOString().split('T')[0];
    });
    const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
    const [filterEntityId, setFilterEntityId] = useState(selectedEntityId || 'all');
    const [expandedGroups, setExpandedGroups] = useState<string[]>([]);

    const toggleGroup = (id: string) => {
        setExpandedGroups(prev => 
            prev.includes(id) ? prev.filter(g => g !== id) : [...prev, id]
        );
    };

    const reportData = useMemo(() => {
        if (reportMode === 'mot') {
            const vehicleMap = new Map(vehicles.map(v => [v.id, v]));
            const taxMap = new Map((taxRates || []).map(t => [t.id, t.rate]));

            const filteredInvoices = (invoices || []).filter(inv => {
                if (inv.status === 'Archived') return false;
                if (filterEntityId !== 'all' && inv.entityId !== filterEntityId) return false;
                if (inv.issueDate < startDate || inv.issueDate > endDate) return false;
                return (inv.lineItems || []).some(isMotLineItem);
            });

            const grouped: Record<string, { groupName: string; items: any[]; totalValue: number; totalDue?: number }> = {};

            filteredInvoices.forEach(inv => {
                const motLines = (inv.lineItems || []).filter(isMotLineItem);
                const entityName = businessEntities.find(e => e.id === inv.entityId)?.name || 'Unknown Entity';
                const veh = inv.vehicleId ? vehicleMap.get(inv.vehicleId) : undefined;
                const cust = customers.find(c => c.id === inv.customerId);
                const customerName = cust?.companyName || `${cust?.forename || ''} ${cust?.surname || ''}`.trim() || 'Unknown Customer';
                const primaryMethod = inv.payments?.[0]?.method || (inv.status === 'Paid' ? 'Paid' : 'Unpaid');

                const gId = groupBy === 'entity' ? (inv.entityId || 'unknown') : primaryMethod;
                const groupName = groupBy === 'entity' ? entityName : primaryMethod;

                if (!grouped[gId]) {
                    grouped[gId] = { groupName, items: [], totalValue: 0 };
                }

                motLines.forEach((line, idx) => {
                    const qty = Number(line.quantity || 1);
                    const unitPrice = Number(line.unitPrice || 0);
                    const motNet = qty * unitPrice;
                    const rate = line.taxCodeId ? (taxMap.get(line.taxCodeId) ?? 0) : 0;
                    const motVat = motNet * (rate / 100);
                    const motGross = motNet + motVat;

                    grouped[gId].items.push({
                        id: `${inv.id}__mot_${idx}`,
                        invoiceId: inv.id,
                        issueDate: inv.issueDate,
                        customerName,
                        vehicleReg: veh?.registration || 'UNREG',
                        vehicleLabel: veh ? `${veh.make} ${veh.model}` : '',
                        entityName,
                        motDescription: line.description || line.servicePackageName || 'MOT',
                        motQty: qty,
                        motUnitPrice: unitPrice,
                        motNet,
                        motVat,
                        totalAmount: motGross,
                        primaryMethod,
                        status: inv.status,
                        paymentStatus: {
                            isPaid: inv.status === 'Paid',
                            isPartPaid: inv.status === 'Part Paid',
                            statusLabel: inv.status,
                        },
                    });
                    grouped[gId].totalValue += motGross;
                });
            });

            return Object.entries(grouped)
                .map(([id, data]) => ({ id, ...data }))
                .sort((a, b) => a.groupName.localeCompare(b.groupName));
        }

        if (reportMode === 'purchases') {
            const supplierMap = new Map(suppliers.map(s => [s.id, s.name]));
            const filteredPOs = (purchaseOrders || []).filter(po => {
                if (filterEntityId !== 'all' && po.entityId !== filterEntityId) return false;
                const poDate = po.orderDate;
                if (poDate && (poDate < startDate || poDate > endDate)) return false;
                return true;
            });

            const grouped: Record<string, { groupName: string; items: any[]; totalValue: number; totalDue?: number }> = {};

            filteredPOs.forEach(po => {
                const entityName = businessEntities.find(e => e.id === po.entityId)?.name || 'Unknown Entity';
                const supplierName = (po.supplierId ? supplierMap.get(po.supplierId) : undefined) || 'Unassigned Supplier';
                const gId = groupBy === 'entity' ? (po.entityId || 'unknown') : (po.supplierId || 'unknown_supplier');
                const groupName = groupBy === 'entity' ? entityName : supplierName;

                if (!grouped[gId]) {
                    grouped[gId] = { groupName, items: [], totalValue: 0 };
                }

                const totalAmount = (po.lineItems || []).reduce((sum, item) => sum + ((item.quantity || 0) * (item.unitPrice || 0)), 0);

                grouped[gId].items.push({
                    id: po.id,
                    issueDate: po.orderDate,
                    customerName: supplierName,
                    entityName,
                    primaryMethod: po.supplierReference || po.vehicleRegistrationRef || 'PO',
                    totalAmount,
                    balance: 0,
                    status: po.status,
                    paymentStatus: {
                        isPaid: po.status === 'Received',
                        isPartPaid: po.status === 'Partially Received',
                        statusLabel: po.status,
                    },
                    financeNotes: po.notes,
                });
                grouped[gId].totalValue += totalAmount;
            });

            return Object.entries(grouped)
                .map(([id, data]) => ({ id, ...data }))
                .sort((a, b) => a.groupName.localeCompare(b.groupName));
        }

        // Filter invoices based on criteria
        const filteredInvoices = (invoices || []).filter(inv => {
            // Check entity
            if (filterEntityId !== 'all' && inv.entityId !== filterEntityId) return false;

            // Date filtering
            const invDate = new Date(inv.issueDate);
            const start = new Date(startDate);
            const end = new Date(endDate);
            if (invDate < start || invDate > end) return false;

            // Mode filtering
            const saleVehicle = inv.saleVehicleId ? saleVehicles.find(s => s.id === inv.saleVehicleId) : null;
            const totalAmount = getInvoiceGrossTotal(inv, taxRates, saleVehicle);
            const paymentStatus = getInvoicePaymentStatus(inv, totalAmount);

            if (reportMode === 'aged') {
                if (paymentStatus.isPaid || inv.status === 'Archived') return false;
                return paymentStatus.balanceDue > 0;
            }

            return true;
        });

        const grouped: Record<string, { groupName: string, items: any[], totalValue: number, totalDue?: number }> = {};

        if (groupBy === 'entity') {
            filteredInvoices.forEach(inv => {
                const entity = businessEntities.find(e => e.id === inv.entityId);
                const gId = inv.entityId || 'unknown';
                const groupName = entity?.name || 'Unknown Entity';

                if (!grouped[gId]) {
                    grouped[gId] = { groupName, items: [], totalValue: 0, totalDue: 0 };
                }

                const saleVehicle = inv.saleVehicleId ? saleVehicles.find(s => s.id === inv.saleVehicleId) : null;
                const totalAmount = getInvoiceGrossTotal(inv, taxRates, saleVehicle);
                const paymentStatus = getInvoicePaymentStatus(inv, totalAmount);
                const balance = paymentStatus.balanceDue;

                grouped[gId].items.push({
                    ...inv,
                    customerName: customers.find(c => c.id === inv.customerId)?.companyName || 
                                   `${customers.find(c => c.id === inv.customerId)?.forename || ''} ${customers.find(c => c.id === inv.customerId)?.surname || ''}`.trim() || 'Unknown Customer',
                    balance,
                    totalAmount,
                    paymentStatus,
                    primaryMethod: inv.payments?.[0]?.method || (paymentStatus.isPaid ? 'Paid' : 'Unpaid')
                });
                grouped[gId].totalValue += totalAmount;
                if (grouped[gId].totalDue !== undefined) grouped[gId].totalDue += balance;
            });
        } else {
            // Group by primary payment method
            filteredInvoices.forEach(inv => {
                const saleVehicle = inv.saleVehicleId ? saleVehicles.find(s => s.id === inv.saleVehicleId) : null;
                const totalAmount = getInvoiceGrossTotal(inv, taxRates, saleVehicle);
                const paymentStatus = getInvoicePaymentStatus(inv, totalAmount);
                const balance = paymentStatus.balanceDue;

                const method = inv.payments?.[0]?.method || (paymentStatus.isPaid ? 'Paid' : 'Unpaid');
                const gId = method;
                const groupName = method;

                if (!grouped[gId]) {
                    grouped[gId] = { groupName, items: [], totalValue: 0, totalDue: 0 };
                }

                grouped[gId].items.push({
                    ...inv,
                    customerName: customers.find(c => c.id === inv.customerId)?.companyName || 
                                   `${customers.find(c => c.id === inv.customerId)?.forename || ''} ${customers.find(c => c.id === inv.customerId)?.surname || ''}`.trim() || 'Unknown Customer',
                    balance,
                    totalAmount,
                    paymentStatus,
                    entityName: businessEntities.find(e => e.id === inv.entityId)?.name || 'Unknown'
                });
                grouped[gId].totalValue += totalAmount;
                if (grouped[gId].totalDue !== undefined) grouped[gId].totalDue += balance;
            });
        }

        // Sort groups alphabetically by name
        return Object.entries(grouped)
            .map(([id, data]) => ({ id, ...data }))
            .sort((a, b) => a.groupName.localeCompare(b.groupName));
    }, [invoices, purchaseOrders, suppliers, vehicles, businessEntities, customers, saleVehicles, taxRates, startDate, endDate, filterEntityId, reportMode, groupBy]);

    const handlePrint = () => {
        triggerPrint();
    };

    const handleExport = () => {
        const flatData = reportMode === 'mot'
            ? reportData.flatMap(group =>
                group.items.map(item => ({
                    Group: group.groupName,
                    InvoiceID: item.invoiceId,
                    Date: item.issueDate,
                    VehicleReg: item.vehicleReg,
                    Vehicle: item.vehicleLabel,
                    Customer: item.customerName,
                    MOTDescription: item.motDescription,
                    Qty: item.motQty,
                    UnitPrice: item.motUnitPrice.toFixed(2),
                    MOTNet: item.motNet.toFixed(2),
                    MOTVat: item.motVat.toFixed(2),
                    MOTGross: item.totalAmount.toFixed(2),
                    PaymentMethod: item.primaryMethod,
                    Status: item.status,
                }))
            )
            : reportData.flatMap(group => 
                group.items.map(inv => ({
                    Group: group.groupName,
                    ID: inv.id,
                    Date: inv.issueDate,
                    Customer: inv.customerName,
                    Status: inv.status,
                    Method: inv.primaryMethod || (groupBy === 'method' ? group.groupName : 'N/A'),
                    Total: inv.totalAmount,
                    Balance: inv.balance || 0,
                    FinanceNotes: inv.financeNotes || ''
                }))
            );

        const csv = Papa.unparse(flatData);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', reportMode === 'mot'
            ? `Brookspeed_MOT_Invoices_${formatDate(new Date())}.csv`
            : `Brookspeed_Financial_Report_${formatDate(new Date())}.csv`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <div className="p-4 md:p-6 w-full max-w-[1600px] mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <header className="flex flex-wrap justify-between items-center gap-4 bg-white p-5 rounded-2xl shadow-sm border border-gray-100 no-print">
                <div className="flex items-center gap-4 shrink-0">
                    <div className="p-3 bg-indigo-600 rounded-2xl text-white shadow-lg shadow-indigo-100 flex-shrink-0">
                        <FileText size={28} />
                    </div>
                    <div>
                        <h1 className="text-xl md:text-2xl font-black text-gray-900 leading-none">
                            <span className="md:hidden">Brookspeed</span>
                            <span className="hidden md:inline">Financial Reporting</span>
                        </h1>
                        <p className="text-[10px] md:text-sm text-gray-500 font-bold mt-1 uppercase tracking-wider">
                            {reportMode === 'aged'
                                ? 'Outstanding Balances Only'
                                : reportMode === 'purchases'
                                    ? 'Purchase Orders & Supplier Spend'
                                    : reportMode === 'mot'
                                        ? 'MOT Line-Item Detail Only'
                                        : 'Transaction Revenue Analysis'}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 p-1 bg-gray-100 rounded-xl border border-gray-200">
                    <button 
                        onClick={() => setReportMode('aged')}
                        className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg font-bold text-xs md:text-sm transition-all whitespace-nowrap ${reportMode === 'aged' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                    >
                        <Wallet size={16} />
                        Aged Debtors
                    </button>
                    <button 
                        onClick={() => setReportMode('all')}
                        className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg font-bold text-xs md:text-sm transition-all whitespace-nowrap ${reportMode === 'all' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                    >
                        <ListFilter size={16} />
                        All Transactions
                    </button>
                    <button 
                        onClick={() => setReportMode('mot')}
                        className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg font-bold text-xs md:text-sm transition-all whitespace-nowrap ${reportMode === 'mot' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                    >
                        <ShieldCheck size={16} />
                        MOT Report
                    </button>
                    <button 
                        onClick={() => setReportMode('purchases')}
                        className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg font-bold text-xs md:text-sm transition-all whitespace-nowrap ${reportMode === 'purchases' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                    >
                        <ShoppingCart size={16} />
                        Purchase Reports
                    </button>
                </div>

                <div className="flex flex-wrap gap-2">
                    <button onClick={() => setGroupBy(groupBy === 'entity' ? 'method' : 'entity')} className="flex items-center justify-center gap-2 px-3.5 py-2 bg-white text-gray-700 rounded-xl font-bold hover:bg-gray-50 transition-all border border-gray-200 whitespace-nowrap text-xs md:text-sm">
                        <Group size={16} className="text-indigo-600" />
                        Group by {groupBy === 'entity' ? (reportMode === 'purchases' ? 'Supplier' : 'Method') : 'Entity'}
                    </button>
                    <button onClick={() => handlePrint()} className="flex items-center justify-center gap-2 px-3.5 py-2 bg-gray-50 text-gray-700 rounded-xl font-bold hover:bg-gray-100 transition-all border border-gray-200 whitespace-nowrap text-xs md:text-sm">
                        <Printer size={16} />
                        Print
                    </button>
                    <button onClick={handleExport} className="flex items-center justify-center gap-2 px-3.5 py-2 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 whitespace-nowrap text-xs md:text-sm">
                        <Download size={16} />
                        Export
                    </button>
                </div>
            </header>

            {/* Filters */}
            <section className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 no-print">
                <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 flex items-center gap-1.5">
                        <Building2 size={12} />
                        Entity Visibility
                    </label>
                    <select 
                        value={filterEntityId}
                        onChange={(e) => setFilterEntityId(e.target.value)}
                        className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl font-bold text-gray-700 outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                    >
                        <option value="all">Consolidated View (All Entities)</option>
                        {businessEntities.map(e => (
                            <option key={e.id} value={e.id}>{e.name}</option>
                        ))}
                    </select>
                </div>

                <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 flex items-center gap-1.5">
                        <Calendar size={12} />
                        From Date
                    </label>
                    <input 
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl font-bold text-gray-700 outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                    />
                </div>

                <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 flex items-center gap-1.5">
                        <Calendar size={12} />
                        To Date
                    </label>
                    <input 
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl font-bold text-gray-700 outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                    />
                </div>
            </section>

            {/* Report Content */}
            <div ref={componentRef} className="rebuild-print-container space-y-4 print:p-8 print:m-0">
                <div className="hidden print:flex flex-col mb-8 border-b-4 border-gray-900 pb-4">
                    <h1 className="text-3xl font-black text-gray-900 uppercase tracking-tighter">
                        Financial Reporting - {reportMode === 'aged' ? 'Aged Debtors' : reportMode === 'purchases' ? 'Purchase Orders & Spend' : reportMode === 'mot' ? 'MOT Invoices (MOT Detail Only)' : 'Transaction Analysis'}
                    </h1>
                    <div className="flex justify-between items-center mt-2">
                        <div className="flex items-center gap-4">
                            <span className="text-sm font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                                {filterEntityId === 'all' ? 'CONSOLIDATED' : businessEntities.find(e => e.id === filterEntityId)?.name}
                            </span>
                            <span className="text-xs font-bold text-gray-500">PERIOD: {startDate} TO {endDate}</span>
                        </div>
                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Page 1 of report</span>
                    </div>
                </div>

                {reportData.length === 0 ? (
                    <div className="bg-white p-12 rounded-3xl border-2 border-dashed border-gray-200 flex flex-col items-center justify-center text-center no-print">
                        <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center text-gray-400 mb-4">
                            <Filter size={32} />
                        </div>
                        <h3 className="text-xl font-bold text-gray-900">No data for selected period</h3>
                        <p className="text-gray-500 max-w-xs mt-2 font-medium">Try broadening your date range or entity selection.</p>
                    </div>
                ) : (
                    reportData.map((group) => {
                        const isExpanded = expandedGroups.includes(group.id) || typeof window === 'undefined';
                        return (
                            <div key={group.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden print:border-none print:shadow-none print:break-inside-avoid print:mb-8">
                                <button 
                                    onClick={() => toggleGroup(group.id)}
                                    className="w-full px-6 py-5 flex items-center justify-between bg-gray-50/50 hover:bg-gray-50 transition-colors border-b border-gray-100 group no-print"
                                >
                                    <div className="flex items-center gap-4">
                                        <div className={`p-2 rounded-xl transition-all shadow-sm ${isExpanded ? 'bg-indigo-600 text-white' : 'bg-white text-gray-400 border border-gray-200'}`}>
                                            {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                                        </div>
                                        <div className="text-left">
                                            <h3 className="font-black text-gray-900 group-hover:text-indigo-600 transition-colors uppercase tracking-tighter text-lg flex items-center gap-2">
                                                {groupBy === 'method' && <CreditCard size={18} className="text-indigo-500" />}
                                                {group.groupName}
                                            </h3>
                                            <p className="text-xs text-gray-500 font-bold uppercase tracking-widest">{group.items.length} records</p>
                                        </div>
                                    </div>
                                    <div className="flex gap-8">
                                        <div className="text-right">
                                            <div className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">Sub-Total</div>
                                            <div className="text-lg font-black text-gray-900">{formatCurrency(group.totalValue)}</div>
                                        </div>
                                        {reportMode === 'aged' && (
                                            <div className="text-right border-l border-gray-200 pl-8">
                                                <div className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">Balance Due</div>
                                                <div className="text-lg font-black text-rose-600">{formatCurrency(group.totalDue || 0)}</div>
                                            </div>
                                        )}
                                    </div>
                                </button>

                                {/* Print Header */}
                                <div className="hidden print:flex justify-between items-end border-b-2 border-gray-200 pb-2 mb-4">
                                    <h2 className="text-xl font-black text-gray-900 uppercase tracking-tighter flex items-center gap-2">
                                        {groupBy === 'method' && <CreditCard size={18} />}
                                        {group.groupName}
                                    </h2>
                                    <div className="flex gap-6 text-sm">
                                        <div><span className="font-bold text-gray-400 mr-2 uppercase text-[10px]">Ttl:</span> <span className="font-black">{formatCurrency(group.totalValue)}</span></div>
                                        {reportMode === 'aged' && <div><span className="font-bold text-gray-400 mr-2 uppercase text-[10px]">Due:</span> <span className="font-black text-rose-600">{formatCurrency(group.totalDue || 0)}</span></div>}
                                    </div>
                                </div>

                                <div className={`overflow-x-auto ${isExpanded ? 'block' : 'hidden print:block'}`}>
                                    <table className="w-full text-left border-collapse print:border-2 print:border-gray-800">
                                        <thead className="print:table-header-group">
                                            <tr className="bg-white">
                                                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400 border-b border-gray-100 print:py-2 print:text-black print:px-2 print:border-b-2 print:border-gray-800">Date</th>
                                                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400 border-b border-gray-100 print:py-2 print:text-black print:px-2 print:border-b-2 print:border-gray-800">{reportMode === 'mot' ? 'Invoice #' : 'Ref #'}</th>
                                                {reportMode === 'mot' && <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400 border-b border-gray-100 print:py-2 print:text-black print:px-2 print:border-b-2 print:border-gray-800">Reg</th>}
                                                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400 border-b border-gray-100 print:py-2 print:text-black print:px-2 print:border-b-2 print:border-gray-800">{reportMode === 'purchases' ? 'Supplier' : 'Customer'}</th>
                                                {reportMode === 'mot' && <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400 border-b border-gray-100 print:py-2 print:text-black print:px-2 print:border-b-2 print:border-gray-800">MOT Detail</th>}
                                                {groupBy === 'method' && <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400 border-b border-gray-100 print:py-2 print:text-black print:px-2 print:border-b-2 print:border-gray-800">Entity</th>}
                                                {groupBy === 'entity' && <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400 border-b border-gray-100 print:py-2 print:text-black print:px-2 print:border-b-2 print:border-gray-800">{reportMode === 'purchases' ? 'Supplier / Veh Ref' : 'Method'}</th>}
                                                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400 border-b border-gray-100 text-right print:py-2 print:text-black print:px-2 print:border-b-2 print:border-gray-800">{reportMode === 'mot' ? 'MOT Amount' : 'Amount'}</th>
                                                {reportMode === 'aged' && <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400 border-b border-gray-100 text-right print:py-2 print:text-black print:px-2 print:border-b-2 print:border-gray-800">Balance</th>}
                                                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400 border-b border-gray-100 print:py-2 text-center print:text-black print:px-2 print:border-b-2 print:border-gray-800">Status</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-50 print:table-row-group">
                                            {group.items.map((inv) => (
                                                <React.Fragment key={inv.id}>
                                                    <tr className="hover:bg-gray-50/50 transition-colors print:hover:bg-transparent print:border-b-2 print:border-gray-300">
                                                        <td className="px-6 py-4 text-xs font-bold text-gray-500 border-b border-gray-50 print:py-2 print:text-black print:px-2">{inv.issueDate}</td>
                                                        <td className="px-6 py-4 font-bold text-gray-900 border-b border-gray-50 print:py-2 print:px-2">{inv.invoiceId || inv.id}</td>
                                                        {reportMode === 'mot' && <td className="px-6 py-4 font-mono font-bold text-slate-800 border-b border-gray-50 print:py-2 print:px-2">{inv.vehicleReg}</td>}
                                                        <td className="px-6 py-4 font-bold text-gray-700 border-b border-gray-50 truncate max-w-[150px] print:py-2 print:px-2">{inv.customerName}</td>
                                                        {reportMode === 'mot' && <td className="px-6 py-4 text-xs font-semibold text-indigo-800 border-b border-gray-50 print:py-2 print:px-2">{inv.motDescription}{inv.motQty > 1 ? ` (x${inv.motQty})` : ''}</td>}
                                                        {groupBy === 'method' && <td className="px-6 py-4 text-[10px] font-black text-gray-500 uppercase border-b border-gray-50 print:py-2 print:px-2">{inv.entityName}</td>}
                                                        {groupBy === 'entity' && <td className="px-6 py-4 text-[10px] font-black text-indigo-600 uppercase border-b border-gray-50 print:py-2 print:px-2">{inv.primaryMethod}</td>}
                                                        <td className="px-6 py-4 text-right font-black text-gray-900 border-b border-gray-50 print:py-2 print:px-2">{formatCurrency(inv.totalAmount)}</td>
                                                        {reportMode === 'aged' && (
                                                            <td className="px-6 py-4 text-right font-black text-rose-600 border-b border-gray-50 print:py-2">{formatCurrency(inv.balance)}</td>
                                                        )}
                                                        <td className="px-6 py-4 border-b border-gray-50 print:py-2 text-center print:px-2">
                                                            <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-tight print:border print:border-gray-800 print:text-black ${
                                                                inv.paymentStatus?.isPaid ? 'bg-green-100 text-green-700' :
                                                                inv.paymentStatus?.isPartPaid ? 'bg-amber-100 text-amber-700' :
                                                                inv.status === 'Overdue' ? 'bg-rose-100 text-rose-700' :
                                                                'bg-red-100 text-red-700'
                                                            }`}>
                                                                {inv.paymentStatus?.statusLabel || inv.status}
                                                            </span>
                                                        </td>
                                                    </tr>
                                                    {inv.financeNotes && (
                                                        <tr className="bg-indigo-50/20">
                                                            <td colSpan={groupBy === 'method' || groupBy === 'entity' ? 7 : 6} className="px-10 py-2 text-[10px] font-bold text-indigo-700 border-b border-indigo-100/50">
                                                                <div className="flex items-center gap-2">
                                                                    <div className="w-1 h-1 bg-indigo-400 rounded-full" />
                                                                    <span className="uppercase tracking-widest opacity-70">Finance Note:</span>
                                                                    {inv.financeNotes}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    )}
                                                </React.Fragment>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        );
                    })
                )}

                <div className="hidden print:block pt-8 border-t-4 border-gray-900 mt-12">
                    <div className="flex justify-between items-start">
                        <div className="max-w-md">
                            <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Notes / Reconciliation</h4>
                            <p className="text-[10px] text-gray-500 italic">
                                This report contains confidential financial data for the period {startDate} to {endDate}. 
                                All figures are inclusive of VAT where applicable. 
                                Payment methods listed are primary methods associated with the final transaction status.
                            </p>
                        </div>
                        <div className="text-right space-y-3 min-w-[250px]">
                             <div className="flex justify-between items-center bg-gray-50 px-4 py-2 rounded-lg">
                                <span className="text-xs font-black text-gray-500 uppercase">Period Total:</span>
                                <span className="text-xl font-black text-gray-900">{formatCurrency(reportData.reduce((sum, g) => sum + g.totalValue, 0))}</span>
                             </div>
                             {reportMode === 'aged' && (
                                <div className="flex justify-between items-center bg-rose-50 px-4 py-2 rounded-lg">
                                    <span className="text-xs font-black text-rose-600 uppercase tracking-tighter">Total Arrears:</span>
                                    <span className="text-xl font-black text-rose-700">{formatCurrency(reportData.reduce((sum, g) => sum + (g.totalDue || 0), 0))}</span>
                                </div>
                             )}
                        </div>
                    </div>
                    <div className="mt-8 text-center text-[9px] font-bold text-gray-300 uppercase tracking-[0.2em]">
                        Brookspeed Intelligent Scheduling - Internal Financial Audit
                    </div>
                </div>
            </div>
        </div>
    );
};

export default FinancialReporting;
