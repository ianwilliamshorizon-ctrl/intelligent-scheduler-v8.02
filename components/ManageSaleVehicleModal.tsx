import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { SaleVehicle, Vehicle, Customer, Job, Estimate, SaleUpsell, SalePrepCost, ServicePackage, SaleOverhead, SaleOverheadPackage, Invoice, BatteryCharger, ChargingEvent, SaleNonRecoverableCost, SaleVersion, TaxRate, BusinessEntity, EstimateLineItem, Prospect } from '../types';
import { X, Save, Car, Tag, Repeat, DollarSign, Wrench, Shield, Trash2, PlusCircle, CheckCircle, Briefcase, Plus, FileText, ChevronDown, ChevronUp, BatteryCharging, TrendingUp, KeyRound, ChevronLeft, ChevronRight, Users, Camera, Bot, Sparkles, Loader2, Volume2, VolumeX, Printer, Zap } from 'lucide-react';
import { useReactToPrint } from 'react-to-print';
import { formatDate, addDays } from '../core/utils/dateUtils';
import { formatCurrency } from '../utils/formatUtils';
import SearchableSelect from './SearchableSelect';
import { generateInvoiceId } from '../core/utils/numberGenerators';
import { getInvoiceGrossTotal, getInvoicePaymentStatus } from '../core/utils/invoiceCalculations';
import { generateContent } from '../core/services/geminiService';
import MediaManager from './MediaManager';
import { cloudSpeechSynthesis, CloudSpeechSynthesisUtterance } from '../core/utils/cloudSpeech';
import SpeechToTextButton from './shared/SpeechToTextButton';
import { prepareTextForSpeech } from '../core/utils/speechUtils';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useApp } from '../core/state/AppContext';
import { useData } from '../core/state/DataContext';
import { deleteDocument } from '../core/db/index';
import { toast } from 'react-toastify';
import AsyncImage from './AsyncImage';

const Section = ({ title, children, defaultOpen = false, icon: Icon }: { title: string, children?: React.ReactNode, defaultOpen?: boolean, icon: React.ElementType }) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    return (
        <div className="border rounded-lg bg-white mb-4"><h3 onClick={() => setIsOpen(!isOpen)} className="text-md font-bold p-3 flex justify-between items-center cursor-pointer bg-gray-50 rounded-t-lg">
            <span className="flex items-center gap-2">{Icon && <Icon size={16}/>} {title}</span>{isOpen ? <ChevronUp size={20}/> : <ChevronDown size={20}/>}</h3>
            {isOpen && <div className="p-3">{children}</div>}
        </div>
    );
};

const FinancialRow = ({ label, value, isTotal = false, isSubTotal = false, isNegative = false }: { label: string, value: number, isTotal?: boolean, isSubTotal?: boolean, isNegative?: boolean }) => (
    <div className={`flex justify-between ${isTotal ? 'font-bold text-lg text-green-700 border-t mt-1 pt-1' : isSubTotal ? 'font-bold text-gray-800 border-t mt-1 pt-1' : 'text-gray-600'}`}>
        <span>{label}</span>
        <span className={isNegative ? 'text-red-600' : ''}>{isNegative ? `(${formatCurrency(value)})` : formatCurrency(value)}</span>
    </div>
);

const FinancialsDisplay = ({ summary, saleType }: { summary: any, saleType: 'Sale or Return' | 'Stock' }) => {
    if (saleType === 'Stock') {
        return (
            <div className="space-y-4 text-sm">
                <FinancialRow label="Sale Price" value={summary.finalSalePrice} />
                <FinancialRow label="Upsell Revenue" value={summary.upsellRevenue} />
                <FinancialRow label="Total Revenue" value={summary.finalSalePrice + summary.upsellRevenue} isSubTotal />
                
                <div className="h-2"></div>

                <FinancialRow label="Vehicle Cost" value={summary.totalVehicleCost - summary.workshopCosts} isNegative />
                <FinancialRow label="Workshop Costs" value={summary.workshopCosts} isNegative />
                <FinancialRow label="Non-recoverable Costs" value={summary.totalNonRecoverableCosts} isNegative />
                <FinancialRow label="Upsell Costs" value={summary.upsellCosts} isNegative />
                
                <div className="h-2"></div>

                <FinancialRow label="Gross Profit" value={summary.grossProfit} isSubTotal />
                <FinancialRow label="VAT on Margin (approx)" value={summary.vatOnMargin} isNegative />
                <FinancialRow label="Overheads" value={summary.totalOverheads} isNegative />
                <FinancialRow label="Est. Net Profit" value={summary.netSalesProfit} isTotal />
            </div>
        );
    }

    // Sale or Return
    return (
         <div className="space-y-4 text-sm">
            <div>
                <h4 className="font-bold text-gray-800 mb-1">Profit & Loss</h4>
                <div className="space-y-1">
                    <FinancialRow label="Sale Price" value={summary.finalSalePrice} />
                    <FinancialRow label="Upsell Revenue" value={summary.upsellRevenue} />
                    <FinancialRow label="Total Revenue" value={summary.finalSalePrice + summary.upsellRevenue} isSubTotal />
                    
                    <div className="h-2"></div>

                    <FinancialRow label="Final Payment to Owner" value={summary.returnToCustomer} isNegative />
                    <FinancialRow label="Non-recoverable Costs" value={summary.totalNonRecoverableCosts} isNegative />
                    <FinancialRow label="Upsell Costs" value={summary.upsellCosts} isNegative />

                    <div className="h-2"></div>
                    
                    <FinancialRow label="Gross Profit" value={summary.grossProfit} isSubTotal />
                    <FinancialRow label="VAT on Margin (approx)" value={summary.vatOnMargin} isNegative />
                    <FinancialRow label="Overheads" value={summary.totalOverheads} isNegative />
                    <FinancialRow label="Est. Net Profit" value={summary.netSalesProfit} isTotal />
                </div>
            </div>

            <div className="pt-3 border-t">
                <h4 className="font-bold text-gray-800 mb-1">Owner Payout Calculation</h4>
                 <div className="space-y-1">
                    <FinancialRow label="Agreed Return Price" value={summary.baseReturn} />
                    <FinancialRow label="Prep Costs (Misc)" value={summary.prepCosts - summary.workshopCosts} isNegative />
                    {summary.workshopCosts > 0 && <FinancialRow label="Workshop Costs (Internal)" value={summary.workshopCosts} isNegative />}
                    <FinancialRow label="Final Payment to Owner" value={summary.returnToCustomer} isSubTotal />
                 </div>
            </div>
         </div>
    );
};

const ItemList = ({ items, onRemove, icon: Icon, costKey = 'cost', saleKey }: { items: any[], onRemove: (id: string) => void, icon: React.ElementType, costKey?: string, saleKey?: string }) => (
    <div className="space-y-2 text-sm max-h-40 overflow-y-auto pr-2">
        {items.length === 0 && <p className="text-xs text-gray-500 text-center p-2">No items added.</p>}
        {items.map(item => (
            <div key={item.id} className="flex justify-between items-center p-2 bg-gray-50 rounded">
                <div className="flex items-center gap-2"><Icon size={14} className="text-gray-500"/>
                    <div>
                        <p className="font-semibold">{item.description}</p>
                        {saleKey && <p className="text-xs text-green-600">Sale: {formatCurrency(item[saleKey])}</p>}
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <span className={`font-semibold ${saleKey ? 'text-red-600' : ''}`}>{formatCurrency(item[costKey])}</span>
                    <button type="button" onClick={() => onRemove(item.id)} className="text-red-500 hover:text-red-700"><Trash2 size={14}/></button>
                </div>
            </div>
        ))}
    </div>
);

interface ManageSaleVehicleModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (saleVehicle: SaleVehicle) => void;
    onSaleFinalized: (saleVehicle: SaleVehicle, invoice: Invoice) => void;
    onViewStatement: (saleVehicle: SaleVehicle) => void;
    onViewSORContract: (saleVehicle: SaleVehicle) => void;
    onViewInternalStatement: (saleVehicle: SaleVehicle) => void;
    onViewInvoice: (saleVehicle: SaleVehicle) => void;
    onViewOrderForm: (saleVehicle: SaleVehicle) => void;
    saleVehicle: SaleVehicle;
    allJobs: Job[];
    allEstimates: Estimate[];
    allCustomers: Customer[];
    allVehicles: Vehicle[];
    allServicePackages: ServicePackage[];
    allSaleOverheadPackages: SaleOverheadPackage[];
    allInvoices: Invoice[];
    allBatteryChargers: BatteryCharger[];
    taxRates: TaxRate[];
    businessEntities: BusinessEntity[];
    prospects: Prospect[];
    onUpdateProspect: (prospect: Prospect) => void;
}

const ManageSaleVehicleModal: React.FC<ManageSaleVehicleModalProps> = ({ isOpen, onClose, onSave, onSaleFinalized, onViewStatement, onViewSORContract, onViewInternalStatement, onViewInvoice, onViewOrderForm, saleVehicle, allJobs, allEstimates, allCustomers, allVehicles, allServicePackages, allSaleOverheadPackages, allInvoices, allBatteryChargers, taxRates, businessEntities, prospects, onUpdateProspect }) => {
    const [formData, setFormData] = useState<SaleVehicle>(saleVehicle);
    const [currentVersionId, setCurrentVersionId] = useState('');
    const [initialVersionCount, setInitialVersionCount] = useState(0);
    
    // State for adding new items
    const [newUpsell, setNewUpsell] = useState({ description: '', costPrice: '', salePrice: '' });
    const [isAddingUpsell, setIsAddingUpsell] = useState(false);
    
    const [isAddingOneOffPrepCost, setIsAddingOneOffPrepCost] = useState(false);
    const [newOneOffCost, setNewOneOffCost] = useState({ description: '', cost: '' });
    
    const [addOverheadType, setAddOverheadType] = useState<'Package' | 'OneOff' | null>(null);
    const [newOverhead, setNewOverhead] = useState({ description: '', cost: '' });
    
    const [isAddingNonRecoverable, setIsAddingNonRecoverable] = useState(false);
    const [newNonRecoverable, setNewNonRecoverable] = useState({ description: '', cost: '' });

    // State for finalizing sale
    const [isMarkingSold, setIsMarkingSold] = useState(false);
    const [soldData, setSoldData] = useState({ 
        finalSalePrice: '', 
        buyerCustomerId: '',
        isPaid: true,
        paymentMethod: 'Bank Transfer' as 'Card' | 'Bank Transfer' | 'Cash' | 'BACS' | 'Other'
    });

    // NEW state for charging
    const [isCharging, setIsCharging] = useState(false);
    const [selectedChargerId, setSelectedChargerId] = useState('');

    // AI State
    const [aiMessages, setAiMessages] = useState<{role: 'user' | 'model', text: string; createdAt?: string}[]>(saleVehicle.aiSalesNotes || []);
    const [aiInput, setAiInput] = useState('');
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [isSpeaking, setIsSpeaking] = useState(false);
    const aiPrintRef = useRef<HTMLDivElement>(null);
    const [printTarget, setPrintTarget] = useState<{ title: string; messages: { role: 'user' | 'model'; text: string }[] } | null>(null);

    useEffect(() => {
        let initialFormData = { ...saleVehicle };
        // Backward compatibility for data created before versioning
        if (!initialFormData.versions || initialFormData.versions.length === 0) {
            const legacyVersion: SaleVersion = {
                versionId: crypto.randomUUID(),
                createdAt: new Date().toISOString(),
                listPrice: (initialFormData as any).listPrice || 0,
                sorReturnPrice: (initialFormData as any).sorReturnPrice,
            };
            initialFormData.versions = [legacyVersion];
            initialFormData.activeVersionId = legacyVersion.versionId;
            delete (initialFormData as any).listPrice;
            delete (initialFormData as any).sorReturnPrice;
        }

        setFormData(initialFormData);
        setCurrentVersionId(initialFormData.activeVersionId);
        setInitialVersionCount(initialFormData.versions.length);

        setIsAddingUpsell(false);
        setIsAddingOneOffPrepCost(false);
        setAddOverheadType(null);
        setIsAddingNonRecoverable(false);
        setNewNonRecoverable({ description: '', cost: '' });
        setIsMarkingSold(false);
        
        const activeVersion = initialFormData.versions.find(v => v.versionId === initialFormData.activeVersionId);
        setSoldData({ finalSalePrice: String(activeVersion?.listPrice || ''), buyerCustomerId: '', isPaid: true, paymentMethod: 'Bank Transfer' });

        setIsCharging(false);
        setSelectedChargerId('');
        cloudSpeechSynthesis.cancel();
        setIsSpeaking(false);
        setAiMessages(initialFormData.aiSalesNotes || []);
        setAiInput('');
    }, [saleVehicle, isOpen]);

    const sortedVersions = useMemo(() => {
        return [...(formData.versions || [])].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    }, [formData.versions]);

    const currentVersionIndex = useMemo(() => {
        if (!currentVersionId || !sortedVersions.length) return 0;
        const index = sortedVersions.findIndex(v => v.versionId === currentVersionId);
        return index > -1 ? index : sortedVersions.length - 1;
    }, [sortedVersions, currentVersionId]);

    const currentVersion = useMemo(() => {
        if (sortedVersions.length === 0) return null;
        return sortedVersions[currentVersionIndex] || sortedVersions[0];
    }, [sortedVersions, currentVersionIndex]);
    
    const vehicle = useMemo(() => allVehicles.find(v => v.id === formData.vehicleId), [formData.vehicleId, allVehicles]);
    const saleEntity = useMemo(() => businessEntities.find(e => e.id === formData.entityId), [businessEntities, formData.entityId]);

    const triggerAIPrint = useReactToPrint({
        contentRef: aiPrintRef,
        documentTitle: `AI_Sales_Assistant_${vehicle?.make || 'Vehicle'}_${vehicle?.registration || 'Stock'}_${new Date().toISOString().split('T')[0]}`,
        onAfterPrint: () => setPrintTarget(null),
    });

    useEffect(() => {
        if (printTarget) {
            triggerAIPrint();
        }
    }, [printTarget, triggerAIPrint]);
    
    const availableInvoices = useMemo(() => {
        const vehicleJobs = allJobs.filter(j => j.vehicleId === saleVehicle.vehicleId);
        const vehicleJobIds = new Set(vehicleJobs.map(j => j.id));
        const vehicleInvoices = allInvoices.filter(inv => inv.jobId && vehicleJobIds.has(inv.jobId));
        const linkedInvoiceIds = new Set(formData.prepCosts.filter(pc => pc.type === 'Invoice').map(pc => pc.sourceId));
        return vehicleInvoices.filter(inv => !linkedInvoiceIds.has(inv.id));
    }, [allJobs, allInvoices, saleVehicle.vehicleId, formData.prepCosts]);

    const financialSummary = useMemo(() => {
        if (!currentVersion) return {};
        
        const linkedJobs = allJobs.filter(j => j.saleVehicleId === formData.id);
        const workshopCosts = linkedJobs.reduce((total, job) => {
            const jobCost = (job.lineItems || []).reduce((sum, li) => (sum + (li.quantity * (li.unitCost || 0))), 0);
            return total + jobCost;
        }, 0);

        const prepCosts = formData.prepCosts.reduce((sum, cost) => sum + cost.cost, 0) + workshopCosts;
        const upsellCosts = formData.upsells.reduce((sum, upsell) => sum + upsell.costPrice, 0);
        const upsellRevenue = formData.upsells.reduce((sum, upsell) => sum + upsell.salePrice, 0);
        const totalOverheads = formData.overheads.reduce((sum, overhead) => sum + overhead.cost, 0);
        const totalNonRecoverableCosts = (formData.nonRecoverableCosts || []).reduce((sum, cost) => sum + cost.cost, 0);
        const finalSalePrice = formData.status === 'Sold' ? (formData.finalSalePrice || currentVersion.listPrice) : currentVersion.listPrice;
        
        let grossProfit = 0;
        let returnToCustomer = 0;
        let baseReturn = 0; // For SoR
        let totalVehicleCost = 0; // For Stock
        const purchasePrice = formData.purchasePrice || 0;

        if (formData.saleType === 'Sale or Return') {
            baseReturn = currentVersion.sorReturnPrice || 0;
            returnToCustomer = baseReturn - prepCosts;
            // Gross Profit = Total Revenue - (Final Return To Owner + Upsell Costs + Non-recoverable costs)
            grossProfit = (finalSalePrice + upsellRevenue) - (returnToCustomer + upsellCosts + totalNonRecoverableCosts);
        } else { // Stock
            totalVehicleCost = purchasePrice + prepCosts;
            const totalDealCost = totalVehicleCost + upsellCosts + totalNonRecoverableCosts;
            grossProfit = (finalSalePrice + upsellRevenue) - totalDealCost;
        }

        const vatOnMargin = grossProfit > 0 ? grossProfit / 6 : 0;
        const netSalesProfit = grossProfit - vatOnMargin - totalOverheads;

        return { prepCosts, workshopCosts, upsellRevenue, upsellCosts, returnToCustomer, grossProfit, totalOverheads, vatOnMargin, netSalesProfit, finalSalePrice, baseReturn, purchasePrice, totalVehicleCost, totalNonRecoverableCosts, linkedJobs };
    }, [formData, currentVersion, allJobs]);

    const handleSave = () => {
        onSave(formData);
        onClose();
    };

    const handleMarkAsSold = () => {
        setIsMarkingSold(true);
    };

    const confirmSold = () => {
        const finalPrice = parseFloat(soldData.finalSalePrice) || 0;
        
        // Generate Invoice
        const entity = businessEntities.find(e => e.id === formData.entityId);
        
        // Find T0 Tax Rate (Margin Scheme - No VAT on invoice)
        const t0TaxRate = taxRates.find(t => t.code === 'T0') || taxRates[0];
        const t1TaxRate = taxRates.find(t => t.code === 'T1') || taxRates[0];

        const upsellsTotal = formData.upsells.reduce((s, u) => s + (u.salePrice || 0), 0);
        const upsellsVat = formData.upsells.reduce((s, u) => s + ((u.salePrice || 0) * 0.2), 0);
        const totalNet = finalPrice + upsellsTotal;
        const totalVat = upsellsVat;
        const totalAmount = totalNet + totalVat;

        const newInvoice: Invoice = {
            id: generateInvoiceId(allInvoices, entity?.shortCode || 'UNK'),
            entityId: formData.entityId,
            customerId: soldData.buyerCustomerId,
            saleVehicleId: formData.id,
            vehicleId: formData.vehicleId,
            issueDate: new Date().toISOString().split('T')[0],
            dueDate: new Date().toISOString().split('T')[0], // Immediate for sales usually
            status: soldData.isPaid ? 'Paid' : 'Sent',
            payments: soldData.isPaid ? [
                {
                    amount: totalAmount,
                    date: new Date().toISOString().split('T')[0],
                    method: soldData.paymentMethod || 'Bank Transfer',
                    notes: 'Payment received on vehicle sale completion'
                }
            ] : [],
            totalNet,
            totalVat,
            totalAmount,
            grandTotal: totalAmount,
            lineItems: [
                {
                    id: crypto.randomUUID(),
                    description: `Vehicle Sale: ${vehicle?.make || formData.make || ''} ${vehicle?.model || formData.model || ''} (${vehicle?.registration || formData.registration || ''})`.trim(),
                    quantity: 1,
                    unitPrice: finalPrice,
                    isLabor: false,
                    taxCodeId: t0TaxRate?.id
                },
                ...formData.upsells.map(u => ({
                    id: crypto.randomUUID(),
                    description: u.description,
                    quantity: 1,
                    unitPrice: u.salePrice,
                    isLabor: false,
                    taxCodeId: t1TaxRate?.id // Upsells are usually vatable
                }))
            ]
        };

        const updatedVehicle: SaleVehicle = {
            ...formData,
            status: 'Sold',
            soldDate: new Date().toISOString().split('T')[0],
            finalSalePrice: finalPrice,
            buyerCustomerId: soldData.buyerCustomerId,
            invoiceId: newInvoice.id
        };

        // Link prospect if applicable
        const prospect = prospects.find(p => p.linkedSaleVehicleId === formData.id);
        if (prospect) {
            onUpdateProspect({
                ...prospect,
                status: 'Converted',
                customerId: soldData.buyerCustomerId
            });
        }

        onSaleFinalized(updatedVehicle, newInvoice);
        onClose();
    };

    const handleAddInvoicePrepCost = (invoiceId: string) => {
        const invoice = allInvoices.find(inv => inv.id === invoiceId);
        if (!invoice) return;
        const totalCost = invoice.lineItems.reduce((sum, item) => sum + (item.quantity * item.unitPrice), 0);
        const newCost: SalePrepCost = { id: crypto.randomUUID(), type: 'Invoice', sourceId: invoice.id, description: `Invoice #${invoice.id}`, cost: totalCost };
        setFormData(prev => ({ ...prev, prepCosts: [...prev.prepCosts, newCost] }));
    };

    const handleAddOneOffPrepCost = () => {
        if (!newOneOffCost.description || !newOneOffCost.cost) return;
        const newCost: SalePrepCost = { id: crypto.randomUUID(), type: 'OneOff', description: newOneOffCost.description, cost: parseFloat(newOneOffCost.cost) };
        setFormData(prev => ({ ...prev, prepCosts: [...prev.prepCosts, newCost] }));
        setNewOneOffCost({ description: '', cost: '' });
        setIsAddingOneOffPrepCost(false);
    };

    const handleRemovePrepCost = (id: string) => {
        setFormData(prev => ({ ...prev, prepCosts: prev.prepCosts.filter(c => c.id !== id) }));
    };

    const handleAddUpsell = () => {
        if (!newUpsell.description || !newUpsell.costPrice || !newUpsell.salePrice) return;
        const upsell: SaleUpsell = { id: crypto.randomUUID(), description: newUpsell.description, costPrice: parseFloat(newUpsell.costPrice), salePrice: parseFloat(newUpsell.salePrice) };
        setFormData(prev => ({ ...prev, upsells: [...prev.upsells, upsell] }));
        setNewUpsell({ description: '', costPrice: '', salePrice: '' });
        setIsAddingUpsell(false);
    };

    const handleRemoveUpsell = (id: string) => {
        setFormData(prev => ({ ...prev, upsells: prev.upsells.filter(u => u.id !== id) }));
    };

    const handleAddOverhead = () => {
        if (!newOverhead.description || !newOverhead.cost) return;
        const overhead: SaleOverhead = { id: crypto.randomUUID(), description: newOverhead.description, cost: parseFloat(newOverhead.cost) };
        setFormData(prev => ({ ...prev, overheads: [...prev.overheads, overhead] }));
        setNewOverhead({ description: '', cost: '' });
        setAddOverheadType(null);
    };

    const handleAddOverheadPackage = (packageId: string) => {
        const pkg = allSaleOverheadPackages.find(p => p.id === packageId);
        if (pkg) {
            const overhead: SaleOverhead = { id: crypto.randomUUID(), description: pkg.name, cost: pkg.cost, sourcePackageId: pkg.id };
            setFormData(prev => ({ ...prev, overheads: [...prev.overheads, overhead] }));
        }
        setAddOverheadType(null);
    };

    const handleRemoveOverhead = (id: string) => {
        setFormData(prev => ({ ...prev, overheads: prev.overheads.filter(o => o.id !== id) }));
    };

    const handleAddNonRecoverable = () => {
        if (!newNonRecoverable.description || !newNonRecoverable.cost) return;
        const cost: SaleNonRecoverableCost = { id: crypto.randomUUID(), description: newNonRecoverable.description, cost: parseFloat(newNonRecoverable.cost) };
        setFormData(prev => ({ ...prev, nonRecoverableCosts: [...(prev.nonRecoverableCosts || []), cost] }));
        setNewNonRecoverable({ description: '', cost: '' });
        setIsAddingNonRecoverable(false);
    };

    const handleRemoveNonRecoverable = (id: string) => {
        setFormData(prev => ({ ...prev, nonRecoverableCosts: (prev.nonRecoverableCosts || []).filter(c => c.id !== id) }));
    };

    const entityChargers = useMemo(() => {
        return allBatteryChargers.filter(c => c.entityId === formData.entityId);
    }, [allBatteryChargers, formData.entityId]);

    const activeChargingEvent = useMemo(() => {
        return (formData.chargingHistory || []).find(event => event.endDate === null);
    }, [formData.chargingHistory]);

    const handleStartCharging = () => {
        if (!selectedChargerId) return;
        const newEvent: ChargingEvent = {
            id: crypto.randomUUID(),
            chargerId: selectedChargerId,
            startDate: new Date().toISOString(),
            endDate: null
        };
        setFormData(prev => ({
            ...prev,
            chargingHistory: [...(prev.chargingHistory || []), newEvent]
        }));
        setIsCharging(false);
    };

    const handleStopCharging = () => {
        setFormData(prev => ({
            ...prev,
            chargingHistory: (prev.chargingHistory || []).map(event => 
                event.id === activeChargingEvent!.id ? { ...event, endDate: new Date().toISOString() } : event
            )
        }));
    };

    const handleGenerateAISalesAdvice = async (userPrompt?: string, mode: 'full' | 'summary' = 'full') => {
        if (isAnalyzing) return;
        
        const activeVersion = formData.versions.find(v => v.versionId === formData.activeVersionId);
        if (!activeVersion) return;

        setIsAnalyzing(true);
        const isFollowUp = !!userPrompt;
        const newMessages: { role: 'user' | 'model'; text: string; createdAt?: string }[] = [...aiMessages];
        
        if (isFollowUp) {
            newMessages.push({ role: 'user', text: userPrompt!, createdAt: new Date().toISOString() });
            setAiMessages(newMessages);
            setAiInput('');
        }

        try {
            const modeInstruction = mode === 'summary'
                ? `Provide a concise, high-impact Quick Approach Sales Cheat Sheet (under 220 words) formatted with clear markdown headings and short bullet points for fast showroom reference:
1. **Opening Hook** (1 sentence when a buyer approaches)
2. **Top 3 Selling Points** (short punchy bullets)
3. **Price & Value Positioning** (why it represents strong value at list price)
4. **Quick Objection Handlers** (top 2-3 likely objections + 1-line responses)
5. **Closing Ask** (next step: test drive/ride, reservation deposit, or part-exchange appraisal)`
                : !isFollowUp
                    ? 'Start by providing a comprehensive sales strategy report.'
                    : "Respond to the user's specific question in the context of this vehicle stock.";

            const systemContext = `You are a high-end luxury automotive and motorcycle sales expert and buyer psychologist. 
            Vehicle Details:
            - Make/Model: ${vehicle?.make} ${vehicle?.model} (${vehicle?.registration || 'New / Unregistered'})
            - Sale Type: ${formData.saleType}
            - List Price: ${formatCurrency(activeVersion.listPrice || 0)}
            - Preparation: ${formatCurrency(financialSummary.prepCosts)} spent.
            - Description: ${formData.description || 'No description provided'}
            
            Provide elite strategies, psychological pricing advice, and closing tactics.
            ${modeInstruction}`;

            const fullPrompt = `${systemContext}\n\nConversation History:\n${newMessages.map(m => `${m.role.toUpperCase()}: ${m.text}`).join('\n')}\n\n${!isFollowUp ? (mode === 'summary' ? 'QUICK APPROACH SUMMARY REQUEST' : 'INITIAL REPORT REQUEST') : `USER QUESTION: ${userPrompt}`}`;

            const result = await generateContent(fullPrompt);
            const updatedMessages: { role: 'user' | 'model'; text: string; createdAt?: string }[] = [
                ...newMessages,
                { role: 'model', text: result, createdAt: new Date().toISOString() },
            ];
            setAiMessages(updatedMessages);
            const updatedFormData = { ...formData, aiSalesNotes: updatedMessages };
            setFormData(updatedFormData);
            onSave(updatedFormData);
        } catch (error) {
            console.error("AI Analysis Error:", error);
            setAiMessages([...newMessages, { role: 'model', text: "I encountered an error. Please try again." }]);
        } finally {
            setIsAnalyzing(false);
        }
    };
    
    const handleSpeakAnalysis = (text: string) => {
        if (isSpeaking) {
            cloudSpeechSynthesis.cancel();
            setIsSpeaking(false);
            return;
        }
        
        const plainText = prepareTextForSpeech(text);
        if (!plainText) return;
        
        const utterance = new CloudSpeechSynthesisUtterance(plainText);
        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);
        
        cloudSpeechSynthesis.speak(utterance);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-gray-900 bg-opacity-75 z-[60] flex justify-center items-center p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-7xl max-h-[90vh] flex flex-col">
                <header className="flex-shrink-0 flex justify-between items-center p-4 border-b">
                    <div>
                        <h2 className="text-xl font-bold text-indigo-700">Manage Sale: {vehicle?.registration}</h2>
                        <p className="text-sm text-gray-500">{vehicle?.make} {vehicle?.model} - {formData.saleType}</p>
                    </div>
                    <button onClick={onClose}><X size={24} className="text-gray-500 hover:text-gray-800" /></button>
                </header>
                <main className="flex-grow overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-6 bg-gray-50">
                    <div className="lg:col-span-2 space-y-4">
                        <Section title="Preparation Costs (Recoverable)" icon={Wrench} defaultOpen>
                            <ItemList items={formData.prepCosts} onRemove={handleRemovePrepCost} icon={Wrench}/>
                            <div className="flex gap-2 mt-3 pt-2 border-t">
                                <SearchableSelect options={availableInvoices.map(inv => ({value: inv.id, label: `Inv #${inv.id} - ${formatCurrency(inv.lineItems.reduce((s,i)=>s+i.unitPrice*i.quantity,0))}`}))} initialValue={null} onSelect={(val) => {if(val) handleAddInvoicePrepCost(val)}} placeholder="Link Invoice..." />
                                <button onClick={() => setIsAddingOneOffPrepCost(true)} className="flex items-center text-sm font-semibold text-indigo-600 bg-indigo-50 px-2 rounded hover:bg-indigo-100 flex-shrink-0"><PlusCircle size={14} className="mr-1"/> Add One-Off</button>
                            </div>
                            {isAddingOneOffPrepCost && (
                                <div className="flex gap-2 mt-2 items-center bg-gray-100 p-2 rounded">
                                    <input value={newOneOffCost.description} onChange={e => setNewOneOffCost({...newOneOffCost, description: e.target.value})} placeholder="Description" className="flex-grow p-1 border rounded text-sm"/>
                                    <input type="number" value={newOneOffCost.cost} onChange={e => setNewOneOffCost({...newOneOffCost, cost: e.target.value})} placeholder="Cost" className="w-24 p-1 border rounded text-sm"/>
                                    <button onClick={handleAddOneOffPrepCost} className="text-green-600"><CheckCircle size={18}/></button>
                                    <button onClick={() => setIsAddingOneOffPrepCost(false)} className="text-red-600"><X size={18}/></button>
                                </div>
                            )}
                        </Section>

                        <Section title="Workshop Jobs (Internal Prep)" icon={Wrench} defaultOpen={financialSummary.linkedJobs.length > 0}>
                            <div className="space-y-2 text-sm max-h-40 overflow-y-auto pr-2">
                                {financialSummary.linkedJobs.length === 0 && <p className="text-xs text-gray-500 text-center p-2">No workshop jobs linked to this stock vehicle.</p>}
                                {financialSummary.linkedJobs.map(job => {
                                    const jobCost = (job.lineItems || []).reduce((sum, li) => (sum + (li.quantity * (li.unitCost || 0))), 0);
                                    return (
                                        <div key={job.id} className="flex justify-between items-center p-2 bg-indigo-50 border border-indigo-100 rounded">
                                            <div className="flex items-center gap-2">
                                                <Wrench size={14} className="text-indigo-500"/>
                                                <div>
                                                    <p className="font-semibold text-indigo-900">Job #{job.id} - {job.description || 'Workshop Prep'}</p>
                                                    <p className="text-[10px] text-indigo-400 font-bold uppercase">{job.status} • {job.scheduledDate}</p>
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <span className="font-bold text-red-600 block">{formatCurrency(jobCost)}</span>
                                                <span className="text-[9px] text-gray-400 uppercase font-black">Internal Cost</span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            <p className="mt-3 text-[10px] text-gray-500 italic bg-white p-2 rounded border border-dashed border-gray-200">
                                Jobs linked to this vehicle's ID or flagged as 'Sales Prep' in the workshop are automatically tracked here.
                            </p>
                        </Section>

                        <Section title="Non-Recoverable Costs" icon={Shield} defaultOpen>
                            <ItemList items={formData.nonRecoverableCosts || []} onRemove={handleRemoveNonRecoverable} icon={Shield}/>
                            <div className="mt-2 pt-2 border-t"><button onClick={() => setIsAddingNonRecoverable(true)} className="text-sm font-semibold text-indigo-600 flex items-center gap-1"><PlusCircle size={14}/> Add Cost</button></div>
                            {isAddingNonRecoverable && (
                                <div className="flex gap-2 mt-2 items-center bg-gray-100 p-2 rounded">
                                    <input value={newNonRecoverable.description} onChange={e => setNewNonRecoverable({...newNonRecoverable, description: e.target.value})} placeholder="Description (e.g. Warranty)" className="flex-grow p-1 border rounded text-sm"/>
                                    <input type="number" value={newNonRecoverable.cost} onChange={e => setNewNonRecoverable({...newNonRecoverable, cost: e.target.value})} placeholder="Cost" className="w-24 p-1 border rounded text-sm"/>
                                    <button onClick={handleAddNonRecoverable} className="text-green-600"><CheckCircle size={18}/></button>
                                    <button onClick={() => setIsAddingNonRecoverable(false)} className="text-red-600"><X size={18}/></button>
                                </div>
                            )}
                        </Section>

                        <Section title="Overheads" icon={Briefcase} defaultOpen>
                            <ItemList items={formData.overheads} onRemove={handleRemoveOverhead} icon={Briefcase}/>
                            <div className="flex gap-2 mt-2 pt-2 border-t">
                                <button onClick={() => setAddOverheadType('Package')} className="text-xs bg-indigo-100 text-indigo-700 px-2 py-1 rounded hover:bg-indigo-200">Add Package</button>
                                <button onClick={() => setAddOverheadType('OneOff')} className="text-xs bg-indigo-100 text-indigo-700 px-2 py-1 rounded hover:bg-indigo-200">Add Custom</button>
                            </div>
                            {addOverheadType === 'Package' && (
                                <div className="mt-2"><SearchableSelect options={allSaleOverheadPackages.map(p => ({value: p.id, label: `${p.name} (${formatCurrency(p.cost)})`}))} initialValue={null} onSelect={(val) => {if(val) handleAddOverheadPackage(val)}} placeholder="Select package..." /></div>
                            )}
                            {addOverheadType === 'OneOff' && (
                                <div className="flex gap-2 mt-2 items-center bg-gray-100 p-2 rounded">
                                    <input value={newOverhead.description} onChange={e => setNewOverhead({...newOverhead, description: e.target.value})} placeholder="Description" className="flex-grow p-1 border rounded text-sm"/>
                                    <input type="number" value={newOverhead.cost} onChange={e => setNewOverhead({...newOverhead, cost: e.target.value})} placeholder="Cost" className="w-24 p-1 border rounded text-sm"/>
                                    <button onClick={handleAddOverhead} className="text-green-600"><CheckCircle size={18}/></button>
                                    <button onClick={() => setAddOverheadType(null)} className="text-red-600"><X size={18}/></button>
                                </div>
                            )}
                        </Section>

                        <Section title="Upsells & Add-ons" icon={TrendingUp} defaultOpen>
                            <ItemList items={formData.upsells} onRemove={handleRemoveUpsell} icon={Tag} costKey="costPrice" saleKey="salePrice"/>
                            <div className="mt-2 pt-2 border-t"><button onClick={() => setIsAddingUpsell(true)} className="text-sm font-semibold text-indigo-600 flex items-center gap-1"><PlusCircle size={14}/> Add Upsell</button></div>
                            {isAddingUpsell && (
                                <div className="flex gap-2 mt-2 items-center bg-gray-100 p-2 rounded">
                                    <input value={newUpsell.description} onChange={e => setNewUpsell({...newUpsell, description: e.target.value})} placeholder="Description" className="flex-grow p-1 border rounded text-sm"/>
                                    <input type="number" value={newUpsell.costPrice} onChange={e => setNewUpsell({...newUpsell, costPrice: e.target.value})} placeholder="Cost" className="w-20 p-1 border rounded text-sm"/>
                                    <input type="number" value={newUpsell.salePrice} onChange={e => setNewUpsell({...newUpsell, salePrice: e.target.value})} placeholder="Sale" className="w-20 p-1 border rounded text-sm"/>
                                    <button onClick={handleAddUpsell} className="text-green-600"><CheckCircle size={18}/></button>
                                    <button onClick={() => setIsAddingUpsell(false)} className="text-red-600"><X size={18}/></button>
                                </div>
                            )}
                        </Section>

                        <Section title="Gallery & Documents" icon={Camera} defaultOpen>
                            <MediaManager media={formData.media || []} onUpdate={(updatedMedia) => setFormData({...formData, media: updatedMedia})} />
                        </Section>

                        <Section title="Battery Charging Log" icon={BatteryCharging}>
                            {/* ... existing charging log code ... */}
                            <div className="space-y-2 text-sm max-h-40 overflow-y-auto pr-2 mb-2">
                                {(formData.chargingHistory || []).map(event => (
                                    <div key={event.id} className="p-2 bg-gray-50 rounded-lg flex justify-between items-center">
                                        <div>
                                            <p className="font-semibold">{allBatteryChargers.find(c => c.id === event.chargerId)?.name || 'Unknown Charger'}</p>
                                            <p className="text-xs text-gray-500">
                                                {new Date(event.startDate).toLocaleString()} - {event.endDate ? new Date(event.endDate).toLocaleString() : 'Ongoing'}
                                            </p>
                                        </div>
                                        {event.endDate === null && (
                                            <button onClick={handleStopCharging} className="text-xs bg-red-100 text-red-700 font-semibold px-2 py-1 rounded">Stop</button>
                                        )}
                                    </div>
                                ))}
                                {(formData.chargingHistory || []).length === 0 && <p className="text-xs text-gray-500 text-center">No charging history.</p>}
                            </div>
                            <div className="pt-2 border-t">
                                {!activeChargingEvent && !isCharging && (
                                    <button onClick={() => setIsCharging(true)} className="flex items-center text-sm text-indigo-600 font-semibold hover:text-indigo-800"><PlusCircle size={14} className="mr-1"/> Add Charging Event</button>
                                )}
                                {isCharging && (
                                    <div className="flex gap-2 items-center">
                                        <select value={selectedChargerId} onChange={e => setSelectedChargerId(e.target.value)} className="w-full p-1.5 border rounded text-sm"><option value="">-- Select Charger --</option>{entityChargers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                                        <button onClick={handleStartCharging} className="px-3 py-1.5 bg-green-500 text-white rounded text-sm">Start</button>
                                        <button onClick={() => setIsCharging(false)} className="text-red-500"><X size={18}/></button>
                                    </div>
                                )}
                            </div>
                        </Section>

                        <Section title="AI Sales Assistant" icon={Sparkles} defaultOpen={aiMessages.length > 0}>
                            {aiMessages.length > 0 ? (
                                <div className="space-y-4">
                                    <div className="flex justify-between items-center bg-indigo-50/50 p-2 rounded-lg">
                                        <div className="flex items-center gap-2">
                                            <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center text-white shadow-sm">
                                                <Bot size={18}/>
                                            </div>
                                            <div>
                                                <span className="block font-bold text-indigo-900 text-[10px] uppercase tracking-widest leading-none">Sales Intelligence</span>
                                                <span className="text-[9px] text-indigo-400 font-medium uppercase tracking-tighter">Live Strategic Chat</span>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => handleGenerateAISalesAdvice('Create a concise Quick Approach Sales Cheat Sheet (Opening Hook, Top 3 Selling Points, Price Positioning, Top 3 Objection Handlers, and Closing Ask) for fast showroom reference.', 'summary')}
                                                disabled={isAnalyzing}
                                                className="flex items-center gap-1 text-[10px] text-amber-700 uppercase font-bold hover:bg-amber-100 transition-colors bg-amber-50 px-2 py-1 rounded border border-amber-200 shadow-sm disabled:opacity-50"
                                                title="Generate a concise quick-approach sales summary"
                                            >
                                                <Zap size={12} /> Quick Summary
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setPrintTarget({ title: 'AI Sales Strategy & Notes', messages: aiMessages })}
                                                className="flex items-center gap-1 text-[10px] text-indigo-700 uppercase font-bold hover:bg-indigo-100 transition-colors bg-white px-2 py-1 rounded border border-indigo-200 shadow-sm"
                                                title="Print full AI Sales Assistant conversation"
                                            >
                                                <Printer size={12} /> Print All
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setAiMessages([]);
                                                    const updatedFormData = { ...formData, aiSalesNotes: [] };
                                                    setFormData(updatedFormData);
                                                    onSave(updatedFormData);
                                                    toast.info('AI Sales Assistant history cleared');
                                                }}
                                                className="text-[10px] text-gray-400 uppercase font-bold hover:text-red-500 transition-colors bg-white px-2 py-1 rounded border border-gray-100 shadow-sm"
                                            >
                                                Reset
                                            </button>
                                        </div>
                                    </div>

                                    <div className="space-y-6 max-h-[500px] overflow-y-auto px-1 custom-scrollbar">
                                        {aiMessages.map((msg, idx) => (
                                            <div key={idx} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                                                <div className={`group relative max-w-[90%] p-4 rounded-2xl shadow-sm text-sm leading-relaxed ${
                                                    msg.role === 'user' 
                                                    ? 'bg-indigo-600 text-white rounded-br-none' 
                                                    : 'bg-white border border-indigo-100 text-gray-800 rounded-bl-none'
                                                }`}>
                                                    {msg.role === 'model' ? (
                                                        <div className="prose prose-sm max-w-none prose-indigo prose-p:leading-relaxed prose-li:my-0">
                                                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.text}</ReactMarkdown>
                                                        </div>
                                                    ) : (
                                                        msg.text
                                                    )}
                                                    
                                                    {msg.role === 'model' && (
                                                        <div className="absolute -bottom-6 left-0 flex items-center gap-2 opacity-80 group-hover:opacity-100 transition-opacity">
                                                            <button 
                                                                type="button"
                                                                onClick={() => handleSpeakAnalysis(msg.text)}
                                                                className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] font-bold uppercase transition-all shadow-sm ${
                                                                    isSpeaking ? 'bg-red-500 text-white scale-105' : 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
                                                                }`}
                                                            >
                                                                {isSpeaking ? <VolumeX size={12}/> : <Volume2 size={12}/>}
                                                                {isSpeaking ? 'Stop Audio' : 'Listen to Strategy'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setPrintTarget({ title: 'AI Sales Brief', messages: [msg] })}
                                                                className="flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] font-bold uppercase transition-all shadow-sm bg-gray-100 text-gray-700 hover:bg-gray-200"
                                                                title="Print this response"
                                                            >
                                                                <Printer size={12} /> Print
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="h-4"></div>
                                            </div>
                                        ))}
                                        {isAnalyzing && (
                                            <div className="flex justify-start">
                                                <div className="bg-white border border-indigo-50 p-4 rounded-2xl rounded-bl-none shadow-sm flex items-center gap-3">
                                                    <div className="relative">
                                                        <Bot size={20} className="text-indigo-200"/>
                                                        <Loader2 size={20} className="animate-spin text-indigo-600 absolute inset-0"/>
                                                    </div>
                                                    <span className="text-xs text-indigo-400 font-medium animate-pulse">Thinking...</span>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex gap-2 pt-4 border-t border-indigo-50 mt-4 bg-white p-2 rounded-xl shadow-inner">
                                        <div className="relative flex-grow">
                                            <textarea 
                                                value={aiInput}
                                                onChange={(e) => setAiInput(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' && !e.shiftKey) {
                                                        e.preventDefault();
                                                        handleGenerateAISalesAdvice(aiInput);
                                                    }
                                                }}
                                                placeholder="Ask for deeper insights, email drafts, or closing tactics..."
                                                className="w-full p-3 text-sm border border-indigo-50 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none pr-12 min-h-[44px] max-h-32 bg-indigo-50/30"
                                                rows={1}
                                            />
                                            <div className="absolute right-2 top-2">
                                                <SpeechToTextButton 
                                                    onTranscript={(text) => setAiInput(prev => prev + (prev ? ' ' : '') + text)}
                                                    className="!p-1.5"
                                                />
                                            </div>
                                        </div>
                                        <button 
                                            onClick={() => handleGenerateAISalesAdvice(aiInput)}
                                            disabled={isAnalyzing || !aiInput.trim()}
                                            className="p-3 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50 transition-all shadow-md flex-shrink-0"
                                            title="Send Message"
                                        >
                                            {isAnalyzing ? <Loader2 size={20} className="animate-spin"/> : <Sparkles size={20}/>}
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="text-center p-4 bg-indigo-50 rounded-lg border border-dashed border-indigo-200">
                                    <Bot size={32} className="mx-auto text-indigo-300 mb-2"/>
                                    <p className="text-sm text-indigo-900 font-medium mb-3">Let AI analyze this vehicle and suggest sales strategies.</p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        <button 
                                            type="button"
                                            onClick={() => handleGenerateAISalesAdvice(undefined, 'full')}
                                            disabled={isAnalyzing}
                                            className="w-full py-2 px-3 bg-indigo-600 text-white rounded-lg font-bold text-xs flex items-center justify-center gap-2 hover:bg-indigo-700 disabled:opacity-50"
                                        >
                                            {isAnalyzing ? <Loader2 size={15} className="animate-spin"/> : <Sparkles size={15}/>}
                                            {isAnalyzing ? 'Analyzing...' : 'Full Sales Strategy'}
                                        </button>
                                        <button 
                                            type="button"
                                            onClick={() => handleGenerateAISalesAdvice(undefined, 'summary')}
                                            disabled={isAnalyzing}
                                            className="w-full py-2 px-3 bg-amber-500 text-white rounded-lg font-bold text-xs flex items-center justify-center gap-2 hover:bg-amber-600 disabled:opacity-50"
                                        >
                                            {isAnalyzing ? <Loader2 size={15} className="animate-spin"/> : <Zap size={15}/>}
                                            {isAnalyzing ? 'Analyzing...' : 'Quick Approach Summary'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </Section>
                    </div>

                    <div className="space-y-4">
                        <Section title="Key Info & Financials" icon={DollarSign} defaultOpen>
                            <div className="mb-4 p-2 bg-blue-50 rounded border border-blue-100">
                                <label className="block text-xs font-bold text-gray-500 uppercase">Key Number</label>
                                <div className="flex items-center gap-2">
                                    <KeyRound size={16} className="text-indigo-500"/>
                                    <input 
                                        type="number" 
                                        value={formData.keyNumber || ''} 
                                        onChange={e => setFormData({...formData, keyNumber: e.target.value ? parseInt(e.target.value) : undefined})} 
                                        className="bg-transparent font-bold text-lg w-full focus:outline-none"
                                        placeholder="No Key"
                                    />
                                </div>
                            </div>
                            <FinancialsDisplay summary={financialSummary} saleType={formData.saleType} />
                        </Section>

                        <Section title="Documents & Actions" icon={FileText} defaultOpen>
                            <div className="space-y-2">
                                <button onClick={() => onViewOrderForm(saleVehicle)} className="w-full text-left p-3 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 text-sm font-black text-indigo-700 flex justify-between items-center group">
                                    <span>PRINT VEHICLE ORDER FORM</span>
                                    <FileText size={16} className="group-hover:scale-110 transition-transform"/>
                                </button>
                                <button onClick={() => onViewSORContract(saleVehicle)} className="w-full text-left p-2 bg-gray-100 rounded hover:bg-gray-200 text-sm font-semibold text-gray-700">View SOR Agreement</button>
                                <button onClick={() => onViewStatement(saleVehicle)} className="w-full text-left p-2 bg-gray-100 rounded hover:bg-gray-200 text-sm font-semibold text-gray-700">Print Owner Statement</button>
                                <button onClick={() => onViewInternalStatement(saleVehicle)} className="w-full text-left p-2 bg-gray-100 rounded hover:bg-gray-200 text-sm font-semibold text-gray-700">Print Internal Statement</button>
                                {(() => {
                                    const linkedInvoice = allInvoices.find(inv => (formData.invoiceId && inv.id === formData.invoiceId) || (formData.id && inv.saleVehicleId === formData.id));
                                    if (!linkedInvoice && formData.status !== 'Sold') return null;
                                    const gross = linkedInvoice ? getInvoiceGrossTotal(linkedInvoice, taxRates, formData) : (formData.finalSalePrice || 0);
                                    const status = linkedInvoice ? getInvoicePaymentStatus(linkedInvoice, gross) : null;
                                    return (
                                        <div className="p-3 bg-green-50 rounded-lg border border-green-300 space-y-1.5">
                                            <div className="flex justify-between items-center">
                                                <span className="font-bold text-xs text-green-900 uppercase">
                                                    Sales Invoice {linkedInvoice ? `#${linkedInvoice.id}` : ''}
                                                </span>
                                                {status?.isPaid ? (
                                                    <span className="px-2 py-0.5 text-xs font-black rounded-full bg-green-200 text-green-800 border border-green-400">
                                                        PAID
                                                    </span>
                                                ) : status?.isPartPaid ? (
                                                    <span className="px-2 py-0.5 text-xs font-black rounded-full bg-amber-200 text-amber-800 border border-amber-400">
                                                        PART PAID
                                                    </span>
                                                ) : (
                                                    <span className="px-2 py-0.5 text-xs font-black rounded-full bg-red-100 text-red-800 border border-red-300">
                                                        UNPAID
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex justify-between items-center text-sm">
                                                <span className="text-gray-600 text-xs">Total Value:</span>
                                                <span className="font-bold text-gray-900">{formatCurrency(gross)}</span>
                                            </div>
                                            <button 
                                                onClick={() => onViewInvoice(saleVehicle)} 
                                                className="w-full mt-2 py-2 px-3 bg-green-600 hover:bg-green-700 text-white rounded text-xs font-bold uppercase tracking-wider text-center transition"
                                            >
                                                Print Sales Invoice
                                            </button>
                                        </div>
                                    );
                                })()}
                            </div>
                        </Section>

                        {isMarkingSold ? (
                            <div className="p-4 bg-green-50 border border-green-200 rounded-lg animate-fade-in">
                                <h4 className="font-bold text-green-800 mb-2">Finalize Sale</h4>
                                <div className="space-y-2">
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-600 mb-1">Final Sale Price</label>
                                        <input type="number" value={soldData.finalSalePrice} onChange={e => setSoldData({...soldData, finalSalePrice: e.target.value})} className="w-full p-2 border rounded"/>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-600 mb-1">Buyer</label>
                                        <SearchableSelect options={allCustomers.map(c => ({value: c.id, label: `${c.forename} ${c.surname}`}))} initialValue={soldData.buyerCustomerId || null} onSelect={val => setSoldData({...soldData, buyerCustomerId: val || ''})} placeholder="Select Buyer..."/>
                                    </div>
                                    <div className="pt-2 border-t border-green-200">
                                        <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-gray-700">
                                            <input 
                                                type="checkbox" 
                                                checked={soldData.isPaid} 
                                                onChange={e => setSoldData({ ...soldData, isPaid: e.target.checked })} 
                                                className="w-4 h-4 text-green-600 rounded"
                                            />
                                            <span>Payment Received (Mark as Paid)</span>
                                        </label>
                                        {soldData.isPaid && (
                                            <div className="mt-2">
                                                <label className="block text-[10px] font-bold text-gray-500 uppercase mb-0.5">Payment Method</label>
                                                <select
                                                    value={soldData.paymentMethod}
                                                    onChange={e => setSoldData({ ...soldData, paymentMethod: e.target.value as any })}
                                                    className="w-full p-1.5 text-xs border rounded bg-white"
                                                >
                                                    <option value="Bank Transfer">Bank Transfer</option>
                                                    <option value="Card">Card</option>
                                                    <option value="BACS">BACS</option>
                                                    <option value="Cash">Cash</option>
                                                    <option value="Other">Other</option>
                                                </select>
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex gap-2 pt-2">
                                        <button onClick={confirmSold} className="flex-1 bg-green-600 text-white font-bold py-2 rounded hover:bg-green-700">Confirm Sold</button>
                                        <button onClick={() => setIsMarkingSold(false)} className="px-3 bg-gray-200 text-gray-700 rounded hover:bg-gray-300">Cancel</button>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            formData.status !== 'Sold' && (
                                <button onClick={handleMarkAsSold} className="w-full py-3 bg-green-600 text-white font-bold rounded-lg shadow hover:bg-green-700 transition">
                                    Mark Vehicle as Sold
                                </button>
                            )
                        )}
                    </div>
                </main>
                <footer className="flex-shrink-0 flex justify-between items-center gap-2 p-4 border-t bg-gray-50">
                    <SuperAdminDeleteSaleButton saleVehicleId={formData.id} vehicleLabel={`${vehicle?.make || ''} ${vehicle?.model || ''}`.trim()} onDeleted={onClose} />
                    <div className="flex gap-2">
                        <button onClick={onClose} className="py-2 px-4 bg-gray-200 rounded-lg font-semibold hover:bg-gray-300">Close</button>
                        <button onClick={handleSave} className="flex items-center gap-2 py-2 px-4 bg-indigo-600 text-white font-semibold rounded-lg shadow-md hover:bg-indigo-700"><Save size={16}/> Save Changes</button>
                    </div>
                </footer>
            </div>
            {/* Hidden printable AI Sales Assistant sheet */}
            <div className="hidden">
                <div ref={aiPrintRef} className="p-8 text-gray-900 bg-white font-sans">
                    <div className="border-b-2 border-gray-900 pb-4 mb-4 flex justify-between items-start gap-4">
                        <div className="flex items-start gap-4">
                            {saleEntity?.logoImageId ? (
                                <div className="h-14 w-auto max-w-[160px] flex-shrink-0 flex items-center">
                                    <AsyncImage imageId={saleEntity.logoImageId} alt={saleEntity.name || 'Company Logo'} className="max-h-14 w-auto object-contain" />
                                </div>
                            ) : saleEntity?.logoUrl ? (
                                <img src={saleEntity.logoUrl} alt={saleEntity.name || 'Company Logo'} className="max-h-14 w-auto max-w-[160px] object-contain flex-shrink-0" />
                            ) : null}
                            <div>
                                <h2 className="text-xl font-black text-gray-900 uppercase tracking-tight">{saleEntity?.name || 'BROOKSPEED'}</h2>
                                <p className="text-[11px] text-gray-600 leading-tight">
                                    {[saleEntity?.addressLine1, saleEntity?.addressLine2, saleEntity?.city, saleEntity?.postcode].filter(Boolean).join(', ')}
                                </p>
                                <p className="text-[11px] text-gray-600 leading-tight mt-0.5">
                                    {[
                                        saleEntity?.phone ? `Tel: ${saleEntity.phone}` : null,
                                        saleEntity?.email ? `Email: ${saleEntity.email}` : null,
                                        saleEntity?.vatNumber ? `VAT: ${saleEntity.vatNumber}` : null,
                                    ].filter(Boolean).join(' • ')}
                                </p>
                            </div>
                        </div>
                        <div className="text-right">
                            <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">{printTarget?.title || 'AI Sales Assistant'}</p>
                            <p className="text-[11px] text-gray-400 mt-1">{new Date().toLocaleString('en-GB')}</p>
                        </div>
                    </div>
                    <div className="border-b border-indigo-200 pb-3 mb-5 flex justify-between items-start">
                        <div>
                            <h1 className="text-2xl font-black text-gray-900">
                                {vehicle?.make} {vehicle?.model}
                            </h1>
                            <p className="text-sm text-gray-600 mt-0.5">
                                Reg: {vehicle?.registration || 'New / Unregistered'} • Sale Type: {formData.saleType}
                                {formData.keyNumber ? ` • Key #${formData.keyNumber}` : ''}
                            </p>
                        </div>
                        <div className="text-right">
                            <p className="text-xs uppercase font-bold text-gray-500">List Price</p>
                            <p className="text-xl font-black text-indigo-700">
                                {formatCurrency(formData.versions.find(v => v.versionId === formData.activeVersionId)?.listPrice || 0)}
                            </p>
                        </div>
                    </div>
                    <div className="space-y-5">
                        {(printTarget?.messages || []).map((msg, idx) => (
                            <div key={idx} className={msg.role === 'user' ? 'bg-gray-100 p-3 rounded-lg border border-gray-200' : 'p-1'}>
                                {msg.role === 'user' && (
                                    <p className="text-[10px] font-bold uppercase text-gray-500 mb-1">Question</p>
                                )}
                                <div className="prose prose-sm max-w-none prose-headings:text-indigo-900 prose-p:leading-relaxed prose-li:my-0.5">
                                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.text}</ReactMarkdown>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

const SuperAdminDeleteSaleButton: React.FC<{ saleVehicleId: string; vehicleLabel: string; onDeleted: () => void }> = ({ saleVehicleId, vehicleLabel, onDeleted }) => {
    const { currentUser, setConfirmation } = useApp();
    const { setSaleVehicles } = useData();
    const canDelete = Boolean(
        currentUser?.isSuperAdmin ||
        currentUser?.role === 'Super Admin' ||
        currentUser?.role === 'Admin'
    );
    if (!canDelete) return <div />;

    const handleDelete = () => {
        setConfirmation({
            isOpen: true,
            title: 'Remove Sales Stock Vehicle',
            message: `Remove "${vehicleLabel || 'this vehicle'}" from Sales Stock?`,
            type: 'warning',
            confirmText: 'Remove Vehicle',
            onConfirm: async () => {
                try {
                    await deleteDocument('brooks_saleVehicles', saleVehicleId);
                    setSaleVehicles(prev => prev.filter(sv => sv.id !== saleVehicleId));
                    toast.info(`Removed ${vehicleLabel || 'vehicle'} from Sales Stock`);
                    onDeleted();
                } catch {
                    toast.error('Failed to remove vehicle from Sales Stock');
                }
            },
        });
    };

    return (
        <button
            type="button"
            onClick={handleDelete}
            className="flex items-center gap-1.5 py-2 px-3 bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-600 hover:text-white rounded-lg text-xs font-bold transition cursor-pointer"
        >
            <Trash2 size={14} /> Delete Stock Record
        </button>
    );
};

export default ManageSaleVehicleModal;