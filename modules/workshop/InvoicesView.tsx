
import React, { useState, useMemo } from 'react';
import { useData } from '../../core/state/DataContext';
import { useApp } from '../../core/state/AppContext';
import { Invoice, Customer, Vehicle, EstimateLineItem } from '../../types';
import { Eye, Search, Download, PlusCircle, Edit, CalendarDays, BarChart3, Wallet } from 'lucide-react';
import { formatCurrency } from '../../core/utils/formatUtils';
import { formatDate, getRelativeDate, isWithinDateRange } from '../../core/utils/dateUtils';
import { getCustomerDisplayName } from '../../core/utils/customerUtils';
import { StatusFilter } from '../../components/shared/StatusFilter';
import { HoverInfo } from '../../components/shared/HoverInfo';

import { getInvoiceGrossTotal, getInvoicePaymentStatus } from '../../core/utils/invoiceCalculations';

interface InvoicesViewProps {
    onViewInvoice: (invoice: Invoice) => void;
    onEditInvoice: (invoice: Invoice) => void;
    onOpenExportModal: (type: 'invoices', items: any[]) => void;
    onCreateAdhocInvoice: () => void;
    onViewAgedDebtors: () => void;
    onCheckOut?: (invoice: Invoice) => void;
}

const dateFilterOptions = {
    'today': 'Today',
    '7days': '7 Days',
    '30days': '30 Days',
    'all': 'All Time',
    'custom': 'Custom',
};

type DateFilterOption = keyof typeof dateFilterOptions;

const InvoicesView: React.FC<InvoicesViewProps> = ({ 
    onViewInvoice, 
    onEditInvoice, 
    onOpenExportModal, 
    onCreateAdhocInvoice,
    onViewAgedDebtors,
    onCheckOut
}) => {
    const { invoices, customers, vehicles, jobs, businessEntities, taxRates, saleVehicles } = useData();
    const { selectedEntityId } = useApp();
    const [filter, setFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState<Invoice['status'][]>([]);
    const [dateFilter, setDateFilter] = useState<DateFilterOption>('30days');
    const [startDate, setStartDate] = useState(() => getRelativeDate(-30));
    const [endDate, setEndDate] = useState(() => getRelativeDate(0));

    React.useEffect(() => {
        if (dateFilter === 'today') {
            setStartDate(getRelativeDate(0));
            setEndDate(getRelativeDate(0));
        } else if (dateFilter === '7days') {
            setStartDate(getRelativeDate(-7));
            setEndDate(getRelativeDate(0));
        } else if (dateFilter === '30days') {
            setStartDate(getRelativeDate(-30));
            setEndDate(getRelativeDate(0));
        } else if (dateFilter === 'all') {
            setStartDate('');
            setEndDate('');
        }
    }, [dateFilter]);
    
    const customerMap = useMemo(() => new Map(customers.map(c => [c.id, c])), [customers]);
    const vehicleMap = useMemo(() => new Map(vehicles.map(v => [v.id, v])), [vehicles]);
    const jobsMap = useMemo(() => new Map((jobs || []).map(j => [j.id, j])), [jobs]);
    const saleVehiclesMap = useMemo(() => new Map((saleVehicles || []).map(sv => [sv.id, sv])), [saleVehicles]);
    const taxRatesMap = useMemo(() => new Map(taxRates.map(t => [t.id, t.rate])), [taxRates]);
    const standardTaxRate = useMemo(() => taxRates.find(t => t.code === 'T1')?.rate || 0, [taxRates]);
    const standardTaxRateId = useMemo(() => taxRates.find(t => t.code === 'T1')?.id, [taxRates]);

    const calculateGrossTotal = (invoice: Invoice) => {
        const saleVehicle = invoice.saleVehicleId ? saleVehiclesMap.get(invoice.saleVehicleId) : null;
        return getInvoiceGrossTotal(invoice, taxRates, saleVehicle);
    };

    const filteredInvoices = useMemo(() => {
        return invoices.filter(invoice => {
            if (selectedEntityId !== 'all' && invoice.entityId !== selectedEntityId) {
                return false;
            }

            const job = invoice.jobId ? jobsMap.get(invoice.jobId) : null;
            const saleVehicle = invoice.saleVehicleId ? saleVehiclesMap.get(invoice.saleVehicleId) : null;
            const vehicle = invoice.vehicleId ? vehicleMap.get(invoice.vehicleId) : 
                (job?.vehicleId ? vehicleMap.get(job.vehicleId) : null) ||
                (saleVehicle?.vehicleId ? vehicleMap.get(saleVehicle.vehicleId) : null);
            const customer = customerMap.get(invoice.customerId) || 
                (job?.customerId ? customerMap.get(job.customerId) : null) ||
                (vehicle?.customerId ? customerMap.get(vehicle.customerId) : null) ||
                (saleVehicle?.buyerCustomerId ? customerMap.get(saleVehicle.buyerCustomerId) : null);
            const lowerFilter = filter.toLowerCase();

            if (!isWithinDateRange(invoice.issueDate, startDate, endDate)) {
                return false;
            }

            const matchesSearch = filter === '' ||
                invoice.id.toLowerCase().includes(lowerFilter) ||
                (customer && getCustomerDisplayName(customer).toLowerCase().includes(lowerFilter)) ||
                (vehicle && (
                    vehicle.registration.toLowerCase().replace(/\s/g, '').includes(lowerFilter.replace(/\s/g, '')) ||
                    (vehicle.previousRegistrations || []).some(pr => pr.registration.toLowerCase().replace(/\s/g, '').includes(lowerFilter.replace(/\s/g, '')))
                )) ||
                (saleVehicle && (
                    (saleVehicle.make || '').toLowerCase().includes(lowerFilter) ||
                    (saleVehicle.model || '').toLowerCase().includes(lowerFilter) ||
                    (saleVehicle.registration || '').toLowerCase().replace(/\s/g, '').includes(lowerFilter.replace(/\s/g, ''))
                ));
            
            const matchesStatus = statusFilter.length === 0 || statusFilter.includes(invoice.status);

            return matchesSearch && matchesStatus;
        }).sort((a,b) => (b.issueDate || '').localeCompare(a.issueDate || '') || (b.id || '').localeCompare(a.id || ''));
    }, [invoices, filter, statusFilter, customerMap, vehicleMap, jobsMap, saleVehiclesMap, selectedEntityId, businessEntities, dateFilter]);

    const handleStatusToggle = (status: Invoice['status']) => {
        setStatusFilter(prev =>
            prev.includes(status)
                ? prev.filter(s => s !== status)
                : [...prev, status]
        );
    };
    
    const invoiceStatusOptions: readonly Invoice['status'][] = ['Draft', 'Sent', 'Part Paid', 'Paid', 'Overdue', 'Archived', 'Archived Not Paid'];

    return (
        <div className="w-full p-4 h-full flex flex-col">
            <header className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-6 flex-shrink-0">
                <h2 className="text-xl md:text-2xl font-black text-gray-900 tracking-tight">
                    <span className="md:hidden">Brookspeed</span>
                    <span className="hidden md:inline">Invoices <span className="text-gray-400 font-bold text-sm md:text-lg">({dateFilterOptions[dateFilter]})</span></span>
                </h2>
                 <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                    <button 
                        onClick={onViewAgedDebtors}
                        className="flex-1 md:flex-none flex items-center justify-center gap-2 py-2 px-4 bg-indigo-50 text-indigo-700 font-bold rounded-lg border border-indigo-100 hover:bg-indigo-100 transition-colors text-xs md:text-sm whitespace-nowrap"
                    >
                        <BarChart3 size={16}/> Financial Reporting
                    </button>
                    <button onClick={() => onOpenExportModal('invoices', filteredInvoices)} className="flex-1 md:flex-none flex items-center justify-center gap-2 py-2 px-4 bg-gray-600 text-white font-semibold rounded-lg shadow-md hover:bg-gray-700 text-xs md:text-sm whitespace-nowrap">
                        <Download size={16}/> Export
                    </button>
                    <button onClick={onCreateAdhocInvoice} className="flex-1 md:flex-none flex items-center justify-center gap-2 py-2 px-4 bg-indigo-600 text-white font-semibold rounded-lg shadow-md hover:bg-indigo-700 text-xs md:text-sm whitespace-nowrap">
                        <PlusCircle size={16}/> New Invoice
                    </button>
                </div>
            </header>

            <div className="space-y-4 mb-4 flex-shrink-0">
                <div className="flex gap-4 items-center">
                    <div className="relative flex-grow">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
                        <input 
                            type="text"
                            placeholder="Search by invoice number, customer, or vehicle..."
                            value={filter}
                            onChange={e => setFilter(e.target.value)}
                            className="w-full p-2 pl-9 border rounded-lg"
                        />
                    </div>
                   <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-gray-700"><CalendarDays size={16} className="inline-block mr-1"/>Date Range:</span>
                        <div className="flex items-center gap-1 p-1 bg-gray-200 rounded-lg">
                            {Object.keys(dateFilterOptions).map((key) => (
                                <button 
                                    key={key}
                                    onClick={() => setDateFilter(key as DateFilterOption)}
                                    className={`py-1 px-3 rounded-md font-semibold text-xs transition ${dateFilter === key ? 'bg-white shadow' : 'text-gray-600 hover:bg-gray-300'}`}>
                                    {dateFilterOptions[key as DateFilterOption]}
                                </button>
                            ))}
                        </div>
                        {dateFilter === 'custom' && (
                            <div className="flex items-center gap-2 ml-2">
                                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="p-1 border rounded-md text-xs font-semibold bg-white text-gray-700 w-32" />
                                <span className="text-gray-500 text-xs">to</span>
                                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="p-1 border rounded-md text-xs font-semibold bg-white text-gray-700 w-32" />
                            </div>
                        )}
                    </div>
                </div>
                <StatusFilter
                    statuses={invoiceStatusOptions}
                    selectedStatuses={statusFilter}
                    onToggle={handleStatusToggle}
                />
            </div>
            
            <main className="flex-grow overflow-y-auto">
                <div className="border rounded-lg overflow-hidden">
                    <table className="min-w-full bg-white text-sm">
                        <thead className="bg-gray-100">
                            <tr>
                                <th className="p-3 text-left font-semibold text-gray-600">Number</th>
                                <th className="p-3 text-left font-semibold text-gray-600">Customer</th>
                                <th className="p-3 text-left font-semibold text-gray-600">Vehicle</th>
                                <th className="p-3 text-left font-semibold text-gray-600">Date</th>
                                <th className="p-3 text-left font-semibold text-gray-600">Status</th>
                                <th className="p-3 text-right font-semibold text-gray-600">Total (Gross)</th>
                                <th className="p-3 text-left font-semibold text-gray-600"></th>
                            </tr>
                        </thead>
                         <tbody className="divide-y divide-gray-200">
                            {filteredInvoices.map(invoice => {
                                const job = invoice.jobId ? jobsMap.get(invoice.jobId) : null;
                                const saleVehicle = invoice.saleVehicleId ? saleVehiclesMap.get(invoice.saleVehicleId) : null;
                                const vehicle = invoice.vehicleId ? vehicleMap.get(invoice.vehicleId) : (job?.vehicleId ? vehicleMap.get(job.vehicleId) : null);
                                const customer = customerMap.get(invoice.customerId) || 
                                    (job?.customerId ? customerMap.get(job.customerId) : null) ||
                                    (vehicle?.customerId ? customerMap.get(vehicle.customerId) : null) ||
                                    (saleVehicle?.buyerCustomerId ? customerMap.get(saleVehicle.buyerCustomerId) : null);
                                const displayCustomerName = getCustomerDisplayName(customer);
                                const custAddress = [customer?.addressLine1, customer?.city, customer?.postcode].filter(Boolean).join(', ');
                                return (
                                <tr key={invoice.id} className="hover:bg-indigo-50">
                                    <td className="p-3 font-mono">{invoice.id}</td>
                                    <td className="p-3">
                                        {customer ? (
                                            <HoverInfo
                                                title="Customer Details"
                                                data={{
                                                    name: displayCustomerName,
                                                    email: customer.email || 'N/A',
                                                    phone: customer.mobile || customer.phone || 'N/A',
                                                    address: custAddress || 'N/A'
                                                }}
                                            >
                                                {displayCustomerName}
                                            </HoverInfo>
                                        ) : (
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-amber-600 font-semibold text-xs">No Customer</span>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onEditInvoice(invoice);
                                                    }}
                                                    className="px-1.5 py-0.5 text-[10px] bg-amber-100 hover:bg-amber-200 text-amber-800 rounded font-bold cursor-pointer transition"
                                                    title="Link Customer"
                                                >
                                                    + Link
                                                </button>
                                            </div>
                                        )}
                                    </td>
                                    <td className="p-3 font-mono">
                                        {vehicle ? (
                                            <HoverInfo
                                                title="Vehicle Details"
                                                data={{ 
                                                    make: vehicle.make, 
                                                    model: vehicle.model, 
                                                    year: vehicle.year, 
                                                    'Year of Manufacture': vehicle.manufactureDate,
                                                    vin: vehicle.vin, 
                                                    motExpiry: vehicle.motExpiryDate 
                                                }}
                                            >
                                                {vehicle.registration}
                                            </HoverInfo>
                                        ) : (
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-gray-400 text-xs">{job?.vehicleRegistration || 'N/A'}</span>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onEditInvoice(invoice);
                                                    }}
                                                    className="px-1.5 py-0.5 text-[10px] bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded font-bold cursor-pointer transition"
                                                    title="Link Vehicle"
                                                >
                                                    + Link
                                                </button>
                                            </div>
                                        )}
                                    </td>
                                    <td className="p-3">{invoice.issueDate}</td>
                                    <td className="p-3">
                                        {(() => {
                                            const gross = calculateGrossTotal(invoice);
                                            const paymentStatus = getInvoicePaymentStatus(invoice, gross);
                                            return (
                                                <div className="flex flex-col gap-1 items-start">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        {paymentStatus.isPaid ? (
                                                            <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-green-100 text-green-800 border border-green-300">
                                                                Paid
                                                            </span>
                                                        ) : paymentStatus.isPartPaid ? (
                                                            <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                                                                Part Paid
                                                            </span>
                                                        ) : (
                                                            <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-red-100 text-red-800 border border-red-300">
                                                                Unpaid
                                                            </span>
                                                        )}
                                                        {invoice.status !== 'Paid' && (
                                                            <span className={`px-1.5 py-0.2 text-[10px] font-semibold rounded ${
                                                                invoice.status === 'Overdue' ? 'bg-red-50 text-red-700' :
                                                                invoice.status === 'Sent' ? 'bg-blue-50 text-blue-700' :
                                                                invoice.status === 'Archived' ? 'bg-slate-200 text-slate-700' :
                                                                invoice.status === 'Archived Not Paid' ? 'bg-slate-300 text-slate-800' :
                                                                'bg-gray-100 text-gray-700'
                                                            }`}>{invoice.status}</span>
                                                        )}
                                                    </div>
                                                    {!paymentStatus.isPaid && onCheckOut && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                onCheckOut(invoice);
                                                            }}
                                                            className="mt-1 px-2.5 py-1 text-[11px] font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white shadow-xs flex items-center gap-1.5 transition-all cursor-pointer select-none active:scale-95"
                                                            title="Open Check-Out Modal to Mark as Paid"
                                                        >
                                                            <Wallet size={12} /> Mark as Paid
                                                        </button>
                                                    )}
                                                    {invoice.saleVehicleId && (
                                                        <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                                                            Vehicle Sale
                                                        </span>
                                                    )}
                                                </div>
                                            );
                                        })()}
                                    </td>
                                    <td className="p-3 text-right font-bold text-gray-900">
                                        {formatCurrency(calculateGrossTotal(invoice))}
                                    </td>
                                    <td className="p-3">
                                        <div className="flex items-center gap-1">
                                            {onCheckOut && (
                                                <button 
                                                    onClick={() => onCheckOut(invoice)} 
                                                    className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                                                        invoice.status === 'Paid' 
                                                            ? 'text-gray-400 hover:text-emerald-600 hover:bg-emerald-50' 
                                                            : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 font-bold border border-emerald-200 shadow-xs'
                                                    }`}
                                                    title={invoice.status === 'Paid' ? "View Check-Out / Payment Details" : "Check Out & Mark as Paid"}
                                                >
                                                    <Wallet size={16} />
                                                </button>
                                            )}
                                            <button onClick={() => onViewInvoice(invoice)} className="p-1.5 text-gray-600 hover:bg-gray-100 rounded-full" title="View"><Eye size={16} /></button>
                                            <button onClick={() => onEditInvoice(invoice)} className="p-1.5 text-indigo-600 hover:bg-indigo-100 rounded-full" title="Edit"><Edit size={16} /></button>
                                        </div>
                                    </td>
                                </tr>
                            )})}
                         </tbody>
                    </table>
                </div>
            </main>
        </div>
    );
};

export default InvoicesView;
