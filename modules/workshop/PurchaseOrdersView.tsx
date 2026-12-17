
import React, { useState, useMemo } from 'react';
import { PurchaseOrder } from '../../types';
import { Edit, Trash2, Search, PlusCircle, Download, Printer, RefreshCcw, Mail, CalendarDays, BarChart3 } from 'lucide-react';
import { formatCurrency } from '../../core/utils/formatUtils';
import { getRelativeDate, isWithinDateRange } from '../../core/utils/dateUtils';
import { useData } from '../../core/state/DataContext';
import { useApp } from '../../core/state/AppContext';
import { usePrint } from '../../core/hooks/usePrint';
import PrintablePurchaseOrderList from '../../components/PrintablePurchaseOrderList';
import { StatusFilter } from '../../components/shared/StatusFilter';
import { useWorkshopActions } from '../../core/hooks/useWorkshopActions';
import EmailPurchaseOrderModal from '../../components/EmailPurchaseOrderModal';

const dateFilterOptions = {
    'today': 'Today',
    '7days': '7 Days',
    '30days': '30 Days',
    'all': 'All Time',
    'custom': 'Custom',
};

type DateFilterOption = keyof typeof dateFilterOptions;

const PurchaseOrdersView = ({ onOpenPurchaseOrderModal, onExport, onOpenBatchUpdateRefModal, onViewFinancialReporting }: { 
    onOpenPurchaseOrderModal: (po: PurchaseOrder | null) => void, 
    onViewPurchaseOrder: (po: PurchaseOrder) => void,
    onExport: (data: any[], type: string) => void, 
    onOpenBatchAddModal: () => void,
    onOpenBatchUpdateRefModal: () => void,
    onViewFinancialReporting?: () => void
}) => {
    const { purchaseOrders, suppliers, forceRefresh } = useData();
    const { selectedEntityId, setConfirmation } = useApp();
    const print = usePrint();
    const workshopActions = useWorkshopActions();

    const [filter, setFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState<PurchaseOrder['status'][]>([]);
    const [dateFilter, setDateFilter] = useState<DateFilterOption>('30days');
    const [startDate, setStartDate] = useState(() => getRelativeDate(-30));
    const [endDate, setEndDate] = useState(() => getRelativeDate(0));
    const [emailingPo, setEmailingPo] = useState<PurchaseOrder | null>(null);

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

    const supplierMap = useMemo(() => new Map(suppliers.map(s => [s.id, s.name])), [suppliers]);

    const filteredPurchaseOrders = useMemo(() => {
        return purchaseOrders.filter(po => {
            if (selectedEntityId !== 'all' && po.entityId !== selectedEntityId) {
                return false;
            }

            if (!isWithinDateRange(po.orderDate, startDate, endDate)) return false;

            const supplier = po.supplierId ? supplierMap.get(po.supplierId) : '';
            const lowerFilter = filter.toLowerCase();

            const matchesSearch = filter === '' ||
                po.id.toLowerCase().includes(lowerFilter) ||
                (po.vehicleRegistrationRef || '').toLowerCase().includes(lowerFilter) ||
                (po.supplierReference || '').toLowerCase().includes(lowerFilter) ||
                (supplier && supplier.toLowerCase().includes(lowerFilter));

            const matchesStatus = statusFilter.length === 0 || statusFilter.includes(po.status);

            return matchesSearch && matchesStatus;
        }).sort((a, b) => b.id.localeCompare(a.id));
    }, [purchaseOrders, filter, statusFilter, supplierMap, selectedEntityId, startDate, endDate]);

    const handleStatusToggle = (status: PurchaseOrder['status']) => {
        setStatusFilter(prev =>
            prev.includes(status)
                ? prev.filter(s => s !== status)
                : [...prev, status]
        );
    };
    
    const handleDeletePurchaseOrder = (id: string) => {
        setConfirmation({
            isOpen: true,
            title: 'Delete Purchase Order',
            message: 'Are you sure you want to delete this purchase order? This will permanently remove it and unlink it from any jobs.',
            onConfirm: async () => { await workshopActions.handleDeletePurchaseOrder(id); setConfirmation(prev => ({ ...prev, isOpen: false })); },
            type: 'error'
        });
    };

    const poStatusOptions: readonly PurchaseOrder['status'][] = ['Draft', 'Ordered', 'Partially Received', 'Received', 'Cancelled'];

    const calculateTotal = (lineItems: any[]) => {
        return (lineItems || []).reduce((sum, item) => sum + (item.quantity * item.unitPrice), 0);
    };
    
    const handlePrintList = () => {
        print(
            <PrintablePurchaseOrderList 
                purchaseOrders={filteredPurchaseOrders}
                suppliers={supplierMap}
                title={`Purchase Orders (${startDate} to ${endDate})`}
            />
        );
    }

    return (
        <div className="w-full h-full flex flex-col p-6">
            <header className="flex justify-between items-center mb-4 flex-shrink-0">
                <h2 className="text-2xl font-bold text-gray-800">Purchase Orders (Last 30 Days)</h2>
                <div className="flex flex-wrap gap-2">
                    {onViewFinancialReporting && (
                        <button onClick={onViewFinancialReporting} className="flex items-center gap-2 py-2 px-4 bg-indigo-50 text-indigo-700 font-bold rounded-lg border border-indigo-100 hover:bg-indigo-100 transition-colors">
                            <BarChart3 size={16}/> Financial &amp; Purchase Reports
                        </button>
                    )}
                    <button onClick={() => onExport((purchaseOrders || []).filter(po => selectedEntityId === 'all' || !po.entityId || po.entityId === selectedEntityId), 'purchases')} className="flex items-center gap-2 py-2 px-4 bg-gray-600 text-white font-semibold rounded-lg shadow-md hover:bg-gray-700">
                        <Download size={16}/> Export for Accounts
                    </button>
                     <button onClick={handlePrintList} className="flex items-center gap-2 py-2 px-4 bg-gray-600 text-white font-semibold rounded-lg shadow-md hover:bg-gray-700">
                        <Printer size={16}/> Print List
                    </button>
                    <button onClick={() => forceRefresh('brooks_purchaseOrders')} className="flex items-center gap-2 py-2 px-4 bg-indigo-600 text-white font-semibold rounded-lg shadow-md hover:bg-indigo-700">
                        <RefreshCcw size={16}/> Refresh Data
                    </button>
                    <button onClick={onOpenBatchUpdateRefModal} className="flex items-center gap-2 py-2 px-4 bg-indigo-600 text-white font-semibold rounded-lg shadow-md hover:bg-indigo-700">
                        <RefreshCcw size={16}/> Batch Update Ref
                    </button>
                    <button onClick={() => onOpenPurchaseOrderModal(null)} className="flex items-center gap-2 py-2 px-4 bg-indigo-600 text-white font-semibold rounded-lg shadow-md hover:bg-indigo-700">
                        <PlusCircle size={16}/> New Purchase Order
                    </button>
                </div>
            </header>
            <div className="space-y-4 mb-4 flex-shrink-0">
                <div className="flex gap-4 items-center">
                    <div className="relative flex-grow">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
                        <input 
                            type="text"
                            placeholder="Search by PO number, reference, or supplier..."
                            value={filter}
                            onChange={e => setFilter(e.target.value)}
                            className="w-full p-2 pl-9 border rounded-lg"
                        />
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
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
                    statuses={poStatusOptions}
                    selectedStatuses={statusFilter}
                    onToggle={handleStatusToggle}
                />
            </div>
            <main className="flex-grow overflow-y-auto">
                <div className="border rounded-lg overflow-hidden bg-white shadow">
                    <table className="min-w-full text-sm">
                        <thead className="bg-gray-100">
                            <tr>
                                <th className="p-3 text-left font-semibold text-gray-600">PO Number</th>
                                <th className="p-3 text-left font-semibold text-gray-600">Date</th>
                                <th className="p-3 text-left font-semibold text-gray-600">Supplier</th>
                                <th className="p-3 text-left font-semibold text-gray-600">Supplier Ref</th>
                                <th className="p-3 text-left font-semibold text-gray-600">Vehicle Ref</th>
                                <th className="p-3 text-left font-semibold text-gray-600">Status</th>
                                <th className="p-3 text-right font-semibold text-gray-600">Total (Net)</th>
                                <th className="p-3"></th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200">
                            {filteredPurchaseOrders.map(po => (
                                <tr key={po.id} className="hover:bg-indigo-50">
                                    <td className="p-3 font-mono">{po.id}</td>
                                    <td className="p-3">{po.orderDate}</td>
                                    <td className="p-3">{po.supplierId ? supplierMap.get(po.supplierId) : 'N/A'}</td>
                                    <td className="p-3">{po.supplierReference || '-'}</td>
                                    <td className="p-3">{po.vehicleRegistrationRef}</td>
                                    <td className="p-3">
                                         <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                                            po.status === 'Received' ? 'bg-green-100 text-green-800' : 
                                            po.status === 'Partially Received' ? 'bg-amber-100 text-amber-800' :
                                            po.status === 'Ordered' ? 'bg-blue-100 text-blue-800' :
                                            'bg-gray-100 text-gray-800'}`}>{po.status}</span>
                                    </td>
                                    <td className="p-3 text-right font-semibold">{formatCurrency(calculateTotal(po.lineItems))}</td>
                                    <td className="p-3">
                                         <div className="flex gap-1 justify-end">
                                            <button onClick={() => setEmailingPo(po)} className="p-1.5 text-blue-600 hover:bg-blue-100 rounded-full" title="Email Supplier"><Mail size={16} /></button>
                                            <button onClick={() => onOpenPurchaseOrderModal(po)} className="p-1.5 text-indigo-600 hover:bg-indigo-100 rounded-full" title="Edit"><Edit size={16} /></button>
                                            <button onClick={() => handleDeletePurchaseOrder(po.id)} className="p-1.5 text-red-600 hover:bg-red-100 rounded-full" title="Delete"><Trash2 size={16} /></button>
                                         </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </main>

            {emailingPo && (
                <EmailPurchaseOrderModal
                    isOpen={!!emailingPo}
                    onClose={() => setEmailingPo(null)}
                    purchaseOrder={emailingPo}
                />
            )}
        </div>
    );
};
export default PurchaseOrdersView;
