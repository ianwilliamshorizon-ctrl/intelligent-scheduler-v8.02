import React, { useMemo, useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import { useData } from '../../../core/state/DataContext';
import { EstimateLineItem, TaxRate, Part, PurchaseOrder, ServicePackage, Estimate, Vehicle, Supplier, Customer } from '../../../types';
import { Trash2, PlusCircle, FileText, Clock, ChevronDown, ChevronUp, Plus, Image as ImageIcon, Search, ShoppingCart, Edit, Wand2, Info, Loader2, Package } from 'lucide-react';
import { formatCurrency } from '../../../core/utils/formatUtils';
import SearchableSelect from '../../SearchableSelect';
import { getScoredServicePackages } from '../../../utils/servicePackageScoring';
import SupplierSelectionModal from '../../SupplierSelectionModal';
import FormModal from '../../FormModal';
import { calculatePackagePrices } from '../../../core/utils/packageUtils';
import { HoverInfo } from '../../shared/HoverInfo';
import { ServicePackageSelectionModal } from '../../ServicePackageSelectionModal';

const PartsStatusBadge: React.FC<{ status: string }> = ({ status }) => {
    const statusStyles: { [key: string]: string } = {
        'Not Required': 'bg-gray-100 text-gray-800',
        'Awaiting Parts': 'bg-yellow-100 text-yellow-800',
        'Awaiting Order': 'bg-orange-100 text-orange-800',
        'Ordered': 'bg-blue-100 text-blue-800',
        'Partially Received': 'bg-indigo-100 text-indigo-800',
        'Fully Received': 'bg-green-100 text-green-800',
    };

    return (
        <span className={`px-3 py-1 text-sm font-bold rounded-full ${statusStyles[status] || 'bg-gray-200'}`}>
            {status}
        </span>
    );
};

const LineItemPOStatusBadge: React.FC<{ status: string }> = ({ status }) => {
    const statusStyles: { [key: string]: string } = {
        'From Stock': 'bg-green-100 text-green-800',
        'To Order': 'bg-red-100 text-red-800',
        'Awaiting Order': 'bg-orange-100 text-orange-800',
        'Ordered': 'bg-blue-100 text-blue-800',
        'Partially Received': 'bg-indigo-100 text-indigo-800',
        'Received': 'bg-teal-100 text-teal-800',
        'PO Linked': 'bg-gray-100 text-gray-800',
    };

    return (
        <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${statusStyles[status] || 'bg-gray-200'}`}>
            {status}
        </span>
    );
};

interface EditableLineItemRowProps {
    item: EstimateLineItem;
    taxRates: TaxRate[];
    suppliers: Supplier[];
    purchaseOrders: PurchaseOrder[];
    filteredParts: Part[];
    activePartSearch: string | null;
    packageTotal?: number;
    onLineItemChange: (id: string, field: keyof EstimateLineItem, value: any) => void;
    onRemoveLineItem: (id: string) => void;
    onMoveLineItem?: (id: string, direction: 'up' | 'down') => void;
    canMoveUp?: boolean;
    canMoveDown?: boolean;
    onPartSearchChange: (value: string) => void;
    onSetActivePartSearch: (id: string | null) => void;
    onSelectPart: (lineItemId: string, part: Part) => void;
    isReadOnly: boolean;
    canViewPricing: boolean;
    onManageMedia: (itemId: string) => void; 
    onAddNewPart: (lineItemId: string, searchTerm: string) => void;
    onOpenSupplierSelection: (lineItemId: string) => void;
    onEditPart: (part: Part) => void;
    isCollapsed?: boolean;
    onToggleCollapse?: () => void;
}

const MemoizedEditableLineItemRow = React.memo(({ 
    item, onLineItemChange, onRemoveLineItem, onMoveLineItem, canMoveUp, canMoveDown, filteredParts, activePartSearch, onPartSearchChange, 
    onSetActivePartSearch, onSelectPart, isReadOnly, canViewPricing, onManageMedia, 
    onAddNewPart, suppliers, onOpenSupplierSelection, purchaseOrders, packageTotal, onEditPart,
    isCollapsed, onToggleCollapse
}: EditableLineItemRowProps) => {
    const isPackageComponent = item.isPackageComponent;
    const isPackageHeader = !!item.servicePackageId && !item.isPackageComponent;

    const lineItemStatus = useMemo(() => {
        if (item.isLabor || isPackageHeader) return null;
        if (item.fromStock) return 'From Stock';

        const poItem = purchaseOrders.flatMap(po => (po.lineItems || []).map(poi => ({ ...poi, poStatus: po.status })))
            .find(poi => (item.purchaseOrderLineItemId && poi.id === item.purchaseOrderLineItemId) || poi.jobLineItemId === item.id);

        if (poItem) {
            switch (poItem.poStatus) {
                case 'Draft': return 'Awaiting Order';
                case 'Ordered': return 'Ordered';
                case 'Partially Received': return 'Partially Received';
                case 'Received':
                case 'Finalized': return 'Received';
                default: return 'PO Linked';
            }
        }
        
        if (item.partId || item.description) return 'To Order';
        return null;
    }, [item, purchaseOrders, isPackageHeader]);

    const supplierShortCode = useMemo(() => {
        if (item.isLabor) return 'N/A';
        if (!item.supplierId) return <span className="text-gray-400">-</span>;
        const supplier = suppliers.find(s => s.id === item.supplierId);
        return <span className="font-mono bg-gray-200 px-1 rounded">{supplier?.shortCode || '???'}</span>;
    }, [item.supplierId, suppliers, item.isLabor]);

    const handleDescriptionChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        onLineItemChange(item.id, 'description', value);
        if (!item.isLabor && !isPackageHeader) {
            onPartSearchChange(value);
        }
    };

    if (isPackageHeader) {
        return (
            <div className={`grid grid-cols-[minmax(0,1fr)_60px_80px_85px_95px_70px_60px] gap-2 items-center p-2 rounded-lg border bg-indigo-50 border-indigo-200`}>
                <div className="font-bold text-indigo-800 flex items-center gap-2 min-w-0">
                    <button 
                        type="button" 
                        onClick={(e) => { e.stopPropagation(); onToggleCollapse?.(); }}
                        className="text-indigo-600 hover:text-indigo-800 p-0.5 rounded hover:bg-indigo-100 transition-colors flex items-center justify-center flex-shrink-0"
                        title={isCollapsed ? "Expand Package Details" : "Collapse Package Details"}
                    >
                        {isCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                    </button>
                    <span className="truncate">{item.description}</span>
                </div>
                <div className="p-1 text-right">{item.quantity}</div>
                <div className="text-center text-[10px] text-indigo-400 font-bold uppercase tracking-wider bg-white/50 py-1 rounded truncate">Package</div>
                {canViewPricing ? (
                    <>
                        <div className="p-1 text-right font-medium text-slate-700">{formatCurrency(item.unitPrice || 0)}</div>
                        <div className="p-1 text-right font-bold text-indigo-900">{formatCurrency(packageTotal || ((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0)))}</div>
                    </>
                ) : (
                    <>
                        <div></div>
                        <div></div>
                    </>
                )}
                <div className="text-center text-gray-500">-</div>
                <div className="flex justify-end items-center gap-1">
                    <button onClick={() => onRemoveLineItem(item.id)} className="text-red-500 hover:text-red-700 p-1" disabled={isReadOnly}><Trash2 size={14} /></button>
                </div>
            </div>
        );
    }

    const lineTotal = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);

    return (
         <div className={`grid grid-cols-[minmax(0,1fr)_60px_80px_85px_95px_70px_60px] gap-2 items-start p-2 rounded-lg border ${isPackageComponent ? 'bg-gray-100' : 'bg-white'}`}>
            <div className="flex items-start gap-2 min-w-0">
                {!isPackageComponent && (
                    <input 
                        type="checkbox" 
                        checked={item.isOptional || false} 
                        onChange={e => onLineItemChange(item.id, 'isOptional', e.target.checked)}
                        className="h-3.5 w-3.5 mt-2 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 flex-shrink-0"
                        disabled={isReadOnly}
                        title="Mark as Optional"
                    />
                )}
                <div className="relative flex-grow space-y-1 min-w-0">
                    <input 
                        type="text" 
                        placeholder="Part No. (Search)" 
                        value={item.partNumber || ''} 
                        onChange={e => {
                            const val = e.target.value;
                            onLineItemChange(item.id, 'partNumber', val);
                            if (!item.isLabor && !isPackageComponent) {
                                onSetActivePartSearch(item.id);
                                onPartSearchChange(val);
                            }
                        }}
                        onFocus={() => {
                            if (!item.isLabor && !isPackageComponent) {
                                onSetActivePartSearch(item.id);
                                onPartSearchChange(item.partNumber || item.description || '');
                            }
                        }}
                        onBlur={() => setTimeout(() => onSetActivePartSearch(null), 150)}
                        className="w-full p-1 border rounded disabled:bg-gray-200 text-sm" 
                        disabled={isReadOnly || item.isLabor} 
                    />
                    <input
                        type="text"
                        placeholder="Description (Search)"
                        value={item.description}
                        onChange={handleDescriptionChange}
                        onFocus={() => {
                            if (!item.isLabor && !isPackageComponent) {
                                onSetActivePartSearch(item.id);
                                onPartSearchChange(item.description || item.partNumber || '');
                            }
                        }}
                        onBlur={() => setTimeout(() => onSetActivePartSearch(null), 150)}
                        className="w-full p-1 border rounded disabled:bg-gray-200 text-sm"
                        disabled={isReadOnly}
                    />
                    {activePartSearch === item.id && (
                        <div className="absolute z-20 top-full left-0 w-full bg-white border rounded shadow-lg max-h-60 overflow-y-auto mt-1">
                            {filteredParts.map(part => (
                                <div key={part.id} onMouseDown={() => onSelectPart(item.id, part)} className="p-2 hover:bg-green-100 cursor-pointer text-sm border-b last:border-0 flex justify-between items-center group">
                                    <div className="flex-grow">
                                        <p className="font-semibold text-green-700">{part.partNumber}</p>
                                        <p className="text-gray-600 truncate">{part.description}</p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button 
                                            onMouseDown={(e) => { e.stopPropagation(); onEditPart(part); }}
                                            className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                                            title="Edit Part Details"
                                        >
                                            <Edit size={14} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                            <div onMouseDown={() => onAddNewPart(item.id, item.description || item.partNumber || '')} className="p-2 bg-green-50 hover:bg-green-100 cursor-pointer text-sm text-green-700 font-semibold border-t flex items-center gap-1">
                                <PlusCircle size={14}/> Create New Part "{item.description || item.partNumber}"
                            </div>
                        </div>
                    )}
                    {item.isOptional && (
                        <div className="flex gap-1">
                            <input 
                                type="text" 
                                placeholder="Group (e.g. EXHAUST)" 
                                value={item.optionGroupId || ''} 
                                onChange={e => onLineItemChange(item.id, 'optionGroupId', e.target.value)} 
                                className="w-1/2 p-0.5 border border-indigo-200 rounded text-[9px] bg-indigo-50 font-bold" 
                                disabled={isReadOnly}
                            />
                            <input 
                                type="text" 
                                placeholder="Label (e.g. Option 1)" 
                                value={item.optionLabel || ''} 
                                onChange={e => onLineItemChange(item.id, 'optionLabel', e.target.value)} 
                                className="w-1/2 p-0.5 border border-slate-200 rounded text-[9px] bg-slate-50" 
                                disabled={isReadOnly}
                            />
                        </div>
                    )}
                </div>
                <div className="text-xs mt-1 flex items-center gap-2">
                    {lineItemStatus && <LineItemPOStatusBadge status={lineItemStatus} />}
                     {!item.isLabor && item.partId && (
                        <button onClick={() => onEditPart({id: item.partId} as Part)} className="text-gray-500 hover:text-indigo-600 p-0.5 rounded-full bg-gray-100 hover:bg-indigo-100">
                            <Edit size={12} />
                        </button>
                    )}
                </div>
            </div>
            
            <input type="number" step="0.1" value={item.quantity} onChange={e => onLineItemChange(item.id, 'quantity', e.target.value)} className="p-1 border rounded text-right disabled:bg-gray-200 text-sm self-center" disabled={isReadOnly} />
            
            {canViewPricing ? (
                <>
                    <input type="number" step="0.01" value={item.unitCost || ''} onChange={e => onLineItemChange(item.id, 'unitCost', e.target.value)} className="p-1 border rounded text-right text-sm self-center" placeholder="Cost" disabled={isReadOnly}/>
                    <input type="number" step="0.01" value={item.unitPrice} onChange={e => onLineItemChange(item.id, 'unitPrice', e.target.value)} className="p-1 border rounded text-right text-sm self-center font-medium" placeholder="Sell" disabled={isReadOnly}/>
                    <div className="text-right text-sm font-bold text-slate-800 self-center truncate pr-1">
                        {isPackageComponent && !item.unitPrice ? (
                            <span className="text-gray-400 text-xs font-normal italic">Included</span>
                        ) : (
                            formatCurrency(lineTotal)
                        )}
                    </div>
                </>
            ) : (
                <div className="col-span-3 p-1 text-right font-semibold text-gray-500 self-center">Hidden</div>
            )}
            
            <div className="self-center">
                <button 
                    type="button" 
                    onClick={() => onOpenSupplierSelection(item.id)} 
                    className="w-full p-1 border rounded text-sm text-center hover:bg-gray-50 disabled:bg-gray-200 disabled:cursor-not-allowed h-full" 
                    disabled={isReadOnly || item.isLabor || (lineItemStatus && ['Ordered', 'Received', 'Partially Received'].includes(lineItemStatus))}
                >
                    {supplierShortCode}
                </button>
            </div>
           
            <div className="flex justify-end items-center gap-1 self-center">
                {!isPackageComponent && onMoveLineItem && !isReadOnly && (
                    <div className="flex flex-col">
                        <button
                            type="button"
                            onClick={() => onMoveLineItem(item.id, 'up')}
                            disabled={!canMoveUp}
                            className="p-0.5 text-gray-400 hover:text-indigo-600 disabled:opacity-25 disabled:cursor-not-allowed leading-none"
                            title="Move Up"
                        >
                            <ChevronUp size={12} />
                        </button>
                        <button
                            type="button"
                            onClick={() => onMoveLineItem(item.id, 'down')}
                            disabled={!canMoveDown}
                            className="p-0.5 text-gray-400 hover:text-indigo-600 disabled:opacity-25 disabled:cursor-not-allowed leading-none"
                            title="Move Down"
                        >
                            <ChevronDown size={12} />
                        </button>
                    </div>
                )}
                {!isPackageComponent && (
                    <button 
                        onClick={() => onManageMedia(item.id)} 
                        className={`p-1 rounded hover:bg-gray-200 ${item.media && item.media.length > 0 ? 'text-indigo-600' : 'text-gray-400'}`} 
                        title="Attach Photo/Video"
                    >
                        <ImageIcon size={14}/>
                    </button>
                )}
                <button 
                    onClick={() => onRemoveLineItem(item.id)} 
                    className="text-red-500 hover:text-red-700 disabled:opacity-50" 
                    disabled={isReadOnly || (lineItemStatus && ['Ordered', 'Received', 'Partially Received'].includes(lineItemStatus))}
                >
                    <Trash2 size={14} />
                </button>
            </div>
         </div>
    );
});

const ReadOnlyEstimateList: React.FC<{ items: EstimateLineItem[]; canViewPricing?: boolean }> = ({ items, canViewPricing }) => (
    <div className="mt-2 text-xs bg-gray-50 rounded border p-2 space-y-1">
        <div className="grid grid-cols-12 font-bold text-gray-500 pb-1 border-b mb-1">
            <div className="col-span-2">Part No.</div>
            <div className={canViewPricing ? "col-span-5" : "col-span-8"}>Description</div>
            <div className={canViewPricing ? "col-span-1 text-right" : "col-span-2 text-right"}>Qty</div>
            {canViewPricing && (
                <>
                    <div className="col-span-2 text-right">Sell</div>
                    <div className="col-span-2 text-right font-bold text-gray-700">Total</div>
                </>
            )}
        </div>
        {items.map((item, i) => {
            const lineTotal = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
            return (
                <div key={i} className="grid grid-cols-12 py-0.5 items-center">
                    <div className="col-span-2 font-mono text-gray-500">{item.partNumber || '-'}</div>
                    <div className={canViewPricing ? "col-span-5 truncate" : "col-span-8"}>{item.description}</div>
                    <div className={canViewPricing ? "col-span-1 text-right" : "col-span-2 text-right"}>{item.quantity}</div>
                    {canViewPricing && (
                        <>
                            <div className="col-span-2 text-right text-gray-600">{formatCurrency(item.unitPrice || 0)}</div>
                            <div className="col-span-2 text-right font-bold text-slate-800">
                                {item.isPackageComponent && (!item.unitPrice || Number(item.unitPrice) === 0) ? (
                                    <span className="text-gray-400 font-normal italic">Included</span>
                                ) : (
                                    formatCurrency(lineTotal)
                                )}
                            </div>
                        </>
                    )}
                </div>
            );
        })}
    </div>
);

interface JobEstimateTabProps {
    partsStatus: string;
    purchaseOrderIds: string[];
    purchaseOrders: PurchaseOrder[];
    supplierMap: Map<string, string>;
    editableEstimate: any;
    supplementaryEstimates: Estimate[];
    estimateBreakdown: { packages: any[], standaloneLabor: any[], standaloneParts: any[] };
    isReadOnly: boolean;
    canViewPricing: boolean;
    taxRates: TaxRate[];
    suppliers: Supplier[];
    filteredParts: Part[];
    activePartSearch: string | null;
    servicePackages: ServicePackage[];
    totalNet: number;
    vatBreakdown: any[];
    grandTotal: number;
    currentJobHours: number;
    onOpenPurchaseOrder: (po: PurchaseOrder) => void;
    onCreateEstimate: () => void;
    onRaiseSupplementaryEstimate: () => void;
    onViewEstimate: (estimate: Estimate) => void;
    onAddLineItem: (isLabor: boolean) => void;
    onAddPackage: (pkg: ServicePackage, netPrice: number, vat: number) => void;
    onLineItemChange: (id: string, field: keyof EstimateLineItem, value: any) => void;
    onRemoveLineItem: (id: string) => void;
    onMoveLineItem?: (id: string, direction: 'up' | 'down') => void;
    canMoveUp?: boolean;
    canMoveDown?: boolean;
    onPartSearchChange: (value: string) => void;
    onSetActivePartSearch: (id: string | null) => void;
    onSelectPart: (lineItemId: string, part: Part) => void;
    onManageMedia: (itemId: string) => void;
    vehicle?: Vehicle;
    customer?: Customer;
    onAddNewPart: (lineItemId: string, searchTerm: string) => void;
    onRaisePurchaseOrders: () => void;
    isRaisingPOs: boolean;
    onCreatePackage: () => void;
    onEditPart: (part: Part) => void;
    entityId?: string;
}

export const JobEstimateTab: React.FC<JobEstimateTabProps> = ({
    partsStatus, purchaseOrderIds, purchaseOrders, supplierMap, editableEstimate, supplementaryEstimates,
    estimateBreakdown, isReadOnly, canViewPricing, taxRates, filteredParts, activePartSearch, servicePackages,
    totalNet, vatBreakdown, grandTotal, currentJobHours, onOpenPurchaseOrder, onCreateEstimate, onRaiseSupplementaryEstimate, onViewEstimate,
    onAddLineItem, onAddPackage, onLineItemChange, onRemoveLineItem, onMoveLineItem, onPartSearchChange, onSetActivePartSearch, onSelectPart, onManageMedia,
    vehicle, customer, onAddNewPart, suppliers, onRaisePurchaseOrders, isRaisingPOs, onCreatePackage, onEditPart,
    entityId
}) => {
    const [expandedSuppEstIds, setExpandedSuppEstIds] = useState<Set<string>>(new Set());
    const [collapsedPackageIds, setCollapsedPackageIds] = useState<Set<string>>(new Set());
    const [isSupplierSelectionOpen, setIsSupplierSelectionOpen] = useState(false);
    const [lineItemForSupplier, setLineItemForSupplier] = useState<string | null>(null);
    const [selectedPackage, setSelectedPackage] = useState<ServicePackage | null>(null);
    const [isPackageSelectionModalOpen, setIsPackageSelectionModalOpen] = useState(false);
    const [showAllEntities, setShowAllEntities] = useState(false);

    const { businessEntities } = useData();
    const [packageSearchTerm, setPackageSearchTerm] = useState('');
    const [hasToastedNoMatch, setHasToastedNoMatch] = useState(false);

    const hasPartsToOrder = useMemo(() => {
        if (!editableEstimate) return false;
        return editableEstimate.lineItems.some((li: EstimateLineItem) => 
            !li.fromStock && (!li.servicePackageId || li.isPackageComponent === true) && (li.unitCost || 0) > 0
        );
    }, [editableEstimate]);

    const unlinkedPartsCount = useMemo(() => {
        if (!editableEstimate) return 0;
        return editableEstimate.lineItems.filter((li: EstimateLineItem) => 
            !li.fromStock && !li.purchaseOrderLineItemId && (!li.servicePackageId || li.isPackageComponent === true) && (li.unitCost || 0) > 0
        ).length;
    }, [editableEstimate]);

    const toggleExpandSuppEst = (id: string) => {
        setExpandedSuppEstIds(prev => {
            const newSet = new Set(prev);
            if (newSet.has(id)) newSet.delete(id);
            else newSet.add(id);
            return newSet;
        });
    };

    const toggleCollapsePackage = (headerId: string) => {
        setCollapsedPackageIds(prev => {
            const newSet = new Set(prev);
            if (newSet.has(headerId)) newSet.delete(headerId);
            else newSet.add(headerId);
            return newSet;
        });
    };

    const openSupplierSelection = (lineItemId: string) => {
        setLineItemForSupplier(lineItemId);
        setIsSupplierSelectionOpen(true);
    };

    const handleSelectSupplier = (supplierId: string) => {
        if (lineItemForSupplier) {
            onLineItemChange(lineItemForSupplier, 'supplierId', supplierId);
        }
        setIsSupplierSelectionOpen(false);
        setLineItemForSupplier(null);
    };

    const handlePackageSelect = (packageId: string) => {
        const pkg = servicePackages.find(p => p.id === packageId);
        if (pkg) {
            setSelectedPackage(pkg);
        }
    };

    const confirmAddPackage = () => {
        if (selectedPackage) {
            const { net, vat } = calculatePackagePrices(selectedPackage, taxRates);
            onAddPackage(selectedPackage, net, vat);
            setSelectedPackage(null);
        }
    };
    
    // Compute matches for current branch vs other branches
    const matchingPackagesResult = useMemo(() => {
        const term = String(packageSearchTerm || '').toLowerCase().trim();
        const allPkgs = Array.isArray(servicePackages) ? servicePackages : [];
        const currentPkgs = allPkgs.filter(p => !p.entityId || p.entityId === entityId);
        const otherPkgs = allPkgs.filter(p => p.entityId && p.entityId !== entityId);
        
        if (showAllEntities) {
            return {
                packages: allPkgs,
                isShowingOthers: false
            };
        }
        
        if (!term) {
            const currentScored = getScoredServicePackages(currentPkgs, vehicle);
            const currentVehicleMatches = currentScored.filter(res => res.status !== 'other' && res.status !== 'generic');
            
            if (currentVehicleMatches.length > 0) {
                return {
                    packages: currentPkgs,
                    isShowingOthers: false
                };
            }
            
            const otherScored = getScoredServicePackages(otherPkgs, vehicle);
            const otherVehicleMatches = otherScored.filter(res => res.status !== 'other' && res.status !== 'generic');
            
            if (otherVehicleMatches.length > 0) {
                return {
                    packages: [...currentPkgs, ...otherVehicleMatches.map(res => res.pkg)],
                    isShowingOthers: true
                };
            }
            
            return {
                packages: currentPkgs,
                isShowingOthers: false
            };
        }
        
        const matchedCurrent = currentPkgs.filter(p => 
            String(p.name || '').toLowerCase().includes(term) ||
            String(p.description || '').toLowerCase().includes(term)
        );
        
        if (matchedCurrent.length > 0) {
            return {
                packages: matchedCurrent,
                isShowingOthers: false
            };
        }
        
        const matchedOthers = otherPkgs.filter(p => 
            String(p.name || '').toLowerCase().includes(term) ||
            String(p.description || '').toLowerCase().includes(term)
        );
        
        if (matchedOthers.length > 0) {
            return {
                packages: matchedOthers,
                isShowingOthers: true
            };
        }
        
        return {
            packages: [],
            isShowingOthers: false
        };
    }, [servicePackages, entityId, showAllEntities, packageSearchTerm, vehicle]);

    // Handle toast notification when cross-entity packages are exposed
    useEffect(() => {
        if (!matchingPackagesResult.isShowingOthers) {
            setHasToastedNoMatch(false);
        }
    }, [matchingPackagesResult.isShowingOthers]);

    useEffect(() => {
        if (matchingPackagesResult.isShowingOthers && !hasToastedNoMatch) {
            const message = packageSearchTerm 
                ? "No matching package found for this branch. Showing results from other branches."
                : "No packages matching this vehicle found for this branch. Showing matching options from other branches.";
            toast.info(message);
            setHasToastedNoMatch(true);
        }
    }, [matchingPackagesResult.isShowingOthers, packageSearchTerm, hasToastedNoMatch]);

    const sortedPackages = useMemo(() => {
        const pkgs = matchingPackagesResult.packages;
        
        if (!vehicle) {
            return pkgs.map(pkg => {
                let badgeText = 'Generic';
                let badgeColor = 'bg-gray-100 text-gray-800';
                
                if (pkg.entityId && pkg.entityId !== entityId) {
                    const branch = businessEntities.find(e => e.id === pkg.entityId);
                    const branchName = branch?.shortCode || branch?.name || 'Other';
                    badgeText = `Generic (${branchName})`;
                    badgeColor = 'bg-orange-100 text-orange-800 border border-orange-200';
                }
                
                return {
                    id: pkg.id,
                    value: pkg.id,
                    label: pkg.name || 'Unnamed Package',
                    description: pkg.description || 'Service Package',
                    badge: { text: badgeText, className: badgeColor }
                };
            });
        }
        
        const results = getScoredServicePackages(pkgs, vehicle);
        
        return results.map(({ pkg, matchType, color }) => {
            let badgeText = matchType;
            let badgeColor = color;
            
            if (pkg.entityId && pkg.entityId !== entityId) {
                const branch = businessEntities.find(e => e.id === pkg.entityId);
                const branchName = branch?.shortCode || branch?.name || 'Other';
                badgeText = `${matchType} (${branchName})`;
                badgeColor = 'bg-orange-100 text-orange-800 border border-orange-200';
            }
            
            return {
                id: pkg.id,
                value: pkg.id,
                label: pkg.name || 'Unnamed Package',
                description: pkg.description || 'Service Package',
                badge: { text: badgeText, className: badgeColor }
            };
        });
    }, [matchingPackagesResult.packages, vehicle, entityId, businessEntities]);

    const customerInfoData = customer ? {
        phone: customer.phone || customer.mobile,
        email: customer.email,
        address: `${customer.addressLine1 || ''}, ${customer.postcode || ''}`.replace(/^,|,$/g, '').trim(),
        company: customer.companyName,
    } : {};

    const vehicleInfoData = vehicle ? {
        type: `${vehicle.year || ''} ${vehicle.make || ''} ${vehicle.model || ''}`.trim(),
        colour: vehicle.colour,
        vin: vehicle.vin,
        motDue: vehicle.nextMotDate,
    } : {};

    return (
        <>
            <div className="space-y-4 text-sm">
                <div className="flex justify-between items-center bg-gray-100 p-3 rounded-lg border border-gray-200">
                    <div className="flex items-center gap-4">
                        <HoverInfo title="Customer Info" data={customerInfoData}>
                            <div className="flex items-center gap-2 cursor-pointer">
                                <Clock size={18} className="text-indigo-600"/>
                                <span className="font-semibold text-gray-700">Total Job Hours:</span>
                                <span className="font-bold text-lg text-indigo-700">{currentJobHours.toFixed(1)} hrs</span>
                            </div>
                        </HoverInfo>
                        <div className="border-l-2 border-gray-300 h-8"></div>
                        <HoverInfo title="Vehicle Info" data={vehicleInfoData}>
                            <div className="flex items-center gap-2 cursor-pointer">
                                <span className="font-semibold text-gray-700">Parts Status:</span>
                                <PartsStatusBadge status={partsStatus} />
                            </div>
                        </HoverInfo>
                    </div>
                </div>
                
                {supplementaryEstimates.length > 0 && (
                    <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-lg">
                        <h4 className="font-bold text-indigo-900 mb-2 flex items-center gap-2"><FileText size={16}/> Supplementary Work</h4>
                        <div className="space-y-2">
                            {supplementaryEstimates.map(est => {
                                const total = (est.lineItems || []).reduce((sum, item) => sum + (item.isOptional ? 0 : (item.quantity * item.unitPrice)), 0);
                                const isExpanded = expandedSuppEstIds.has(est.id);
                                return (
                                    <div key={est.id} className="bg-white p-2 rounded border border-indigo-100 shadow-sm">
                                        <div className="flex justify-between items-center cursor-pointer" onClick={() => toggleExpandSuppEst(est.id)}>
                                            <div className="flex items-center gap-2">
                                                {isExpanded ? <ChevronUp size={16} className="text-gray-500"/> : <ChevronDown size={16} className="text-gray-500"/>}
                                                <span className="font-mono font-semibold">#{est.estimateNumber}</span>
                                                <span className={`text-[10px] px-2 py-0.5 rounded-full ${est.status === 'Approved' ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-700'}`}>{est.status}</span>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                {canViewPricing && <span className="font-bold text-sm">{formatCurrency(total)}</span>}
                                                <button onClick={(e) => { e.stopPropagation(); onViewEstimate(est); }} className="text-xs bg-indigo-100 text-indigo-700 px-2 py-1 rounded hover:bg-indigo-200 font-semibold">Full View</button>
                                            </div>
                                        </div>
                                        {isExpanded && est.lineItems && (
                                            <ReadOnlyEstimateList items={est.lineItems} canViewPricing={canViewPricing} />
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
                
                <div>
                    <div className="flex justify-between items-end mb-2">
                        <h4 className="font-semibold">Main Job Estimate & Items</h4>
                        <div className="flex items-center gap-2">
                            <button onClick={onRaiseSupplementaryEstimate} className="text-xs flex items-center gap-1 bg-amber-100 text-amber-800 px-2 py-1 rounded font-semibold hover:bg-amber-200 border border-amber-300">
                                <PlusCircle size={12}/> Raise Supplementary Estimate
                            </button>
                            {hasPartsToOrder && (
                                <button 
                                    onClick={onRaisePurchaseOrders} 
                                    className="text-xs flex items-center gap-1 bg-teal-100 text-teal-800 px-2 py-1 rounded font-semibold hover:bg-teal-200 border border-teal-300 relative disabled:opacity-50 disabled:cursor-not-allowed"
                                    disabled={isRaisingPOs}
                                >
                                    {isRaisingPOs ? (
                                        <><Loader2 size={12} className="animate-spin mr-1"/>{(purchaseOrderIds || []).length > 0 ? 'Refreshing...' : 'Raising POs...'}</>
                                    ) : (
                                        <><ShoppingCart size={12}/> {(purchaseOrderIds || []).length > 0 ? 'Refresh Purchase Orders' : 'Raise Purchase Orders'}</>
                                    )}
                                    {!isRaisingPOs && (purchaseOrderIds || []).length > 0 && unlinkedPartsCount > 0 && (
                                        <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center">
                                            {unlinkedPartsCount}
                                        </span>
                                    )}
                                </button>
                            )}
                        </div>
                    </div>

                    {!editableEstimate && !isReadOnly && <button onClick={onCreateEstimate} className="text-indigo-600 hover:underline">This job has no estimate. Click here to add items.</button>}
                    
                    {editableEstimate && (
                        <div className="space-y-2">
                            <div className="hidden lg:grid grid-cols-[minmax(0,1fr)_60px_80px_85px_95px_70px_60px] gap-2 text-xs text-gray-500 font-medium px-2">
                                <div>Part / Description</div>
                                <div className="text-right">Qty/Hrs</div>
                                {canViewPricing ? (
                                    <>
                                        <div className="text-right">Cost</div>
                                        <div className="text-right">Sell</div>
                                        <div className="text-right font-bold text-gray-700">Total</div>
                                    </>
                                ) : (
                                    <div className="col-span-3"></div>
                                )}
                                <div className="text-center">Supplier</div>
                                <div className="text-right">Actions</div>
                            </div>
                            
                            {estimateBreakdown.packages.length > 0 && <h5 className="font-bold text-gray-800 text-xs uppercase pt-2">Service Packages</h5>}
                            {estimateBreakdown.packages.map(({ header, children, pkg, packageTotal }: any) => {
                                const isCollapsed = collapsedPackageIds.has(header.id);
                                return (
                                    <div key={header.id}>
                                        <MemoizedEditableLineItemRow 
                                            canViewPricing={canViewPricing} 
                                            isReadOnly={isReadOnly} 
                                            item={header} 
                                            taxRates={taxRates} 
                                            suppliers={suppliers}
                                            purchaseOrders={purchaseOrders}
                                            onLineItemChange={onLineItemChange} 
                                            onRemoveLineItem={onRemoveLineItem} 
                                            filteredParts={filteredParts} 
                                            activePartSearch={activePartSearch} 
                                            onPartSearchChange={onPartSearchChange} 
                                            onSetActivePartSearch={onSetActivePartSearch} 
                                            onSelectPart={onSelectPart} 
                                            onManageMedia={onManageMedia} 
                                            onAddNewPart={onAddNewPart} 
                                            onOpenSupplierSelection={openSupplierSelection}
                                            packageTotal={packageTotal}
                                            onEditPart={onEditPart}
                                            isCollapsed={isCollapsed}
                                            onToggleCollapse={() => toggleCollapsePackage(header.id)}
                                        />
                                        {!isCollapsed && (
                                            <div className="pl-6 border-l-2 ml-2 space-y-1 mt-1">
                                                {children.map((child: any) => (
                                                    <MemoizedEditableLineItemRow 
                                                        key={child.id} 
                                                        canViewPricing={canViewPricing} 
                                                        isReadOnly={isReadOnly} 
                                                        item={child} 
                                                        taxRates={taxRates} 
                                                        suppliers={suppliers}
                                                        purchaseOrders={purchaseOrders}
                                                        onLineItemChange={onLineItemChange} 
                                                        onRemoveLineItem={onRemoveLineItem} 
                                                        filteredParts={filteredParts} 
                                                        activePartSearch={activePartSearch} 
                                                        onPartSearchChange={onPartSearchChange} 
                                                        onSetActivePartSearch={onSetActivePartSearch} 
                                                        onSelectPart={onSelectPart} 
                                                        onManageMedia={onManageMedia} 
                                                        onAddNewPart={onAddNewPart} 
                                                        onOpenSupplierSelection={openSupplierSelection}
                                                        onEditPart={onEditPart}
                                                    />
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                            
                            {estimateBreakdown.standaloneLabor.length > 0 && <h5 className="font-bold text-gray-800 text-xs uppercase pt-2">Labor</h5>}
                            {estimateBreakdown.standaloneLabor.map((item: any, idx: number) => <MemoizedEditableLineItemRow key={item.id} canViewPricing={canViewPricing} isReadOnly={isReadOnly} item={item} taxRates={taxRates} suppliers={suppliers} purchaseOrders={purchaseOrders} onLineItemChange={onLineItemChange} onRemoveLineItem={onRemoveLineItem} onMoveLineItem={onMoveLineItem} canMoveUp={idx > 0} canMoveDown={idx < estimateBreakdown.standaloneLabor.length - 1} filteredParts={filteredParts} activePartSearch={activePartSearch} onPartSearchChange={onPartSearchChange} onSetActivePartSearch={onSetActivePartSearch} onSelectPart={onSelectPart} onManageMedia={onManageMedia} onAddNewPart={onAddNewPart} onOpenSupplierSelection={openSupplierSelection} onEditPart={onEditPart}/>)}
                            
                            {estimateBreakdown.standaloneParts.length > 0 && <h5 className="font-bold text-gray-800 text-xs uppercase pt-2">Parts</h5>}
                            {estimateBreakdown.standaloneParts.map((item: any, idx: number) => <MemoizedEditableLineItemRow key={item.id} canViewPricing={canViewPricing} isReadOnly={isReadOnly} item={item} taxRates={taxRates} suppliers={suppliers} purchaseOrders={purchaseOrders} onLineItemChange={onLineItemChange} onRemoveLineItem={onRemoveLineItem} onMoveLineItem={onMoveLineItem} canMoveUp={idx > 0} canMoveDown={idx < estimateBreakdown.standaloneParts.length - 1} filteredParts={filteredParts} activePartSearch={activePartSearch} onPartSearchChange={onPartSearchChange} onSetActivePartSearch={onSetActivePartSearch} onSelectPart={onSelectPart} onManageMedia={onManageMedia} onAddNewPart={onAddNewPart} onOpenSupplierSelection={openSupplierSelection} onEditPart={onEditPart}/>)}
                            
                            {!isReadOnly && (
                                <div className="flex justify-between items-center pt-4 mt-4 border-t">
                                    <div className="flex gap-2">
                                        <button onClick={() => onAddLineItem(true)} className="flex items-center text-xs py-1 px-2 bg-blue-100 text-blue-700 rounded-md hover:bg-blue-200"><PlusCircle size={14} className="mr-1" /> Add Labor</button>
                                        <button onClick={() => onAddLineItem(false)} className="flex items-center text-xs py-1 px-2 bg-green-100 text-green-700 rounded-md hover:bg-green-200"><PlusCircle size={14} className="mr-1" /> Add Part</button>
                                        <button onClick={onCreatePackage} className="flex items-center text-xs py-1 px-2 bg-teal-100 text-teal-700 rounded-md hover:bg-teal-200"><Wand2 size={14} className="mr-1" /> Create Package</button>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button 
                                            type="button"
                                            onClick={() => setIsPackageSelectionModalOpen(true)} 
                                            className="flex items-center text-xs py-1 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold shadow-xs transition cursor-pointer"
                                            title="Open service packages modal"
                                        >
                                            <Package size={14} className="mr-1.5" /> Add Service Package
                                        </button>
                                    </div>
                                </div>
                            )}

                            {canViewPricing && (
                                <div className="mt-4 pt-4 border-t flex justify-end">
                                    <div className="w-64 text-sm">
                                        <div className="flex justify-between"><span>Net Total</span><span className="font-semibold">{formatCurrency(totalNet)}</span></div>
                                        {vatBreakdown.map(b => (<div key={b.name} className="flex justify-between text-gray-600"><span>VAT @ {b.rate}%</span><span>{formatCurrency(b.vat)}</span></div>))}
                                        <div className="flex justify-between font-bold text-lg mt-2 pt-2 border-t"><span>Grand Total</span><span>{formatCurrency(grandTotal)}</span></div>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div>
                    <h4 className="font-semibold">Linked Purchase Orders</h4>
                    <div className="space-y-2 mt-1">
                        {(purchaseOrderIds || []).length > 0 ? (purchaseOrderIds || []).map(poId => {
                            const po = purchaseOrders.find(p => p.id === poId);
                            if (!po) return <div key={poId} className="p-2 border rounded-md bg-red-50 text-xs text-red-700">Error: Purchase Order {poId} not found.</div>;
                            const poTotal = (po.lineItems || []).reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0);
                            return (
                                <button key={poId} type="button" onClick={() => onOpenPurchaseOrder(po)} className="w-full text-left border rounded-md bg-gray-50 text-xs hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-indigo-500">
                                    <div className="p-2 flex justify-between items-center">
                                        <div>
                                            <p><strong>{poId}</strong> - {po?.supplierId ? (supplierMap.get(po.supplierId) || 'Unknown Supplier') : 'N/A'}</p>
                                            <p>
                                                {po.supplierReference && <span className="font-semibold text-indigo-700 mr-2">Ref: {po.supplierReference}</span>}
                                                Status: <span className="font-semibold">{po.status}</span>
                                                {po.expectedDeliveryDate && <span className="font-semibold text-indigo-700 ml-2">🚚 Due: {po.expectedDeliveryDate}</span>}
                                                {canViewPricing && <> - Total: <span className="font-semibold">{formatCurrency(poTotal)}</span></>} 
                                            </p>
                                        </div>
                                    </div>
                                </button>
                            );
                        }) : <p className="text-xs text-gray-500">No purchase orders linked.</p>}
                    </div>
                </div>
                {isSupplierSelectionOpen && (
                    <SupplierSelectionModal 
                        isOpen={isSupplierSelectionOpen}
                        onClose={() => setIsSupplierSelectionOpen(false)}
                        onSelect={handleSelectSupplier}
                        suppliers={suppliers}
                    />
                )}
            </div>

            <ServicePackageSelectionModal
                isOpen={isPackageSelectionModalOpen}
                onClose={() => setIsPackageSelectionModalOpen(false)}
                servicePackages={servicePackages}
                vehicle={vehicle}
                narrative={editableEstimate?.notes || ''}
                taxRates={taxRates}
                onSelectPackages={(selectedPkgs) => {
                    selectedPkgs.forEach(pkg => {
                        const { net, vat } = calculatePackagePrices(pkg, taxRates);
                        onAddPackage(pkg, net, vat);
                    });
                }}
            />
        </>
    );
};