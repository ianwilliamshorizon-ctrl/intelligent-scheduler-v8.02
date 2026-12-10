import React, { useState, useEffect } from 'react';
import { SaleVehicle, Vehicle, SaleVersion, Customer, SalesCatalogModel } from '../types';
import { X, Save, Car, Bike, Tag, DollarSign, Repeat, KeyRound, Search, ArrowLeft, PlusCircle, Layers } from 'lucide-react';
import AddNewVehicleForm from './AddNewVehicleForm';
import { useAuditLogger } from '../core/hooks/useAuditLogger';
import { useData } from '../core/state/DataContext';
import { formatCurrency } from '../utils/formatUtils';
import { getSalesCatalog } from '../core/services/salesCatalogService';

interface AddSaleVehicleModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (saleVehicle: SaleVehicle) => void;
    entityId: string; // Change 'selectedEntityId' to 'entityId'
    vehicles: Vehicle[];
    customers: Customer[];
    onAddCustomerAndVehicle: (customer: Customer, vehicle: Vehicle) => void;
}

const AddSaleVehicleModal: React.FC<AddSaleVehicleModalProps> = ({ 
    isOpen, 
    onClose, 
    onSave, 
    entityId, // Change this
    vehicles, 
    customers, 
    onAddCustomerAndVehicle 
}) => {
    const { businessEntities = [] } = useData();
    const activeEntity = businessEntities.find(e => e.id === entityId);
    const defaultIsMoto = Boolean(
        activeEntity &&
        (activeEntity.dealershipAssetType === 'motorcycle' ||
            (activeEntity.name || '').toLowerCase().includes('motor') ||
            (activeEntity.name || '').toLowerCase().includes('bike'))
    );

    const [step, setStep] = useState<'lookup' | 'details'>('lookup');
    const [registration, setRegistration] = useState('');
    const [vehicle, setVehicle] = useState<Vehicle | null>(null);
    const [isNewVehicleFlow, setIsNewVehicleFlow] = useState(false);
    const [isUnregisteredFlow, setIsUnregisteredFlow] = useState(false);
    const [error, setError] = useState('');
    const [assetCategory, setAssetCategory] = useState<'car' | 'motorcycle'>(defaultIsMoto ? 'motorcycle' : 'car');
    const [stockClass, setStockClass] = useState<'New' | 'Used' | 'Demo' | 'SOR'>('SOR');
    const [saleType, setSaleType] = useState<'Sale or Return' | 'Stock'>('Sale or Return');
    const [listPrice, setListPrice] = useState<string>('');
    const [purchasePrice, setPurchasePrice] = useState<string>('');
    const [sorReturnPrice, setSorReturnPrice] = useState<string>('');
    const [otrCharges, setOtrCharges] = useState<string>('');
    const [keyNumber, setKeyNumber] = useState<string>('');
    const [catalog, setCatalog] = useState<SalesCatalogModel[]>([]);
    const [selectedCatalogId, setSelectedCatalogId] = useState<string>('');
    const [selectedVariantId, setSelectedVariantId] = useState<string>('');
    const [selectedHeroImageUrl, setSelectedHeroImageUrl] = useState<string | undefined>(undefined);
    const [selectedColour, setSelectedColour] = useState<string>('');
    const [defaultExcess, setDefaultExcess] = useState<number | undefined>(undefined);
    const { logEvent } = useAuditLogger();

    useEffect(() => {
        if (!isOpen) {
            setStep('lookup');
            setRegistration('');
            setVehicle(null);
            setIsNewVehicleFlow(false);
            setIsUnregisteredFlow(false);
            setError('');
            setAssetCategory(defaultIsMoto ? 'motorcycle' : 'car');
            setStockClass('SOR');
            setSaleType('Sale or Return');
            setListPrice('');
            setPurchasePrice('');
            setSorReturnPrice('');
            setOtrCharges('');
            setKeyNumber('');
            setSelectedCatalogId('');
            setSelectedVariantId('');
            setSelectedHeroImageUrl(undefined);
            setSelectedColour('');
            setDefaultExcess(undefined);
        } else {
            setAssetCategory(defaultIsMoto ? 'motorcycle' : 'car');
            getSalesCatalog().then(setCatalog).catch(() => {});
        }
    }, [isOpen, defaultIsMoto]);

    const handleLookup = () => {
        if (!registration.trim()) {
            setError('Please enter a vehicle registration.');
            return;
        }
        setError('');
        const found = vehicles.find(v => v.registration.toUpperCase().replace(/\s/g, '') === registration.toUpperCase().replace(/\s/g, ''));
        if (found) {
            setVehicle(found);
            setIsNewVehicleFlow(false);
        } else {
            setVehicle(null);
            setIsNewVehicleFlow(true);
        }
        setStep('details');
    };

    const handleStartUnregistered = (category: 'car' | 'motorcycle') => {
        setError('');
        setRegistration('');
        setVehicle(null);
        setAssetCategory(category);
        setStockClass('New');
        setSaleType('Stock');
        setIsUnregisteredFlow(true);
        setIsNewVehicleFlow(true);
        setStep('details');
    };

    const handleBackToLookup = () => {
        setStep('lookup');
        setRegistration('');
        setVehicle(null);
        setIsNewVehicleFlow(false);
        setIsUnregisteredFlow(false);
        setError('');
    };

    const handleStartFromCatalog = () => {
        const model = catalog.find(m => m.id === selectedCatalogId);
        if (!model) return;
        const variant = model.colourVariants.find(v => v.id === selectedVariantId) || model.colourVariants[0];
        const colourName = variant?.colourName || '';
        const computedPrice = (model.baseListPrice || 0) + (variant?.priceDelta || 0);
        const heroImg = variant?.imageUrl || model.defaultImageUrl;

        // Ensure an owner customer exists (internal dealership customer or first customer)
        const dealershipCustomer: Customer = customers.find(c =>
            (c.companyName || '').toLowerCase().includes('brookspeed') ||
            (c.surname || '').toLowerCase().includes('stock')
        ) || customers[0] || {
            id: `cust_stock_${Date.now()}`,
            forename: activeEntity?.name || 'Brookspeed',
            surname: 'Stock',
            phone: activeEntity?.phone || '',
            email: activeEntity?.email || '',
            createdDate: new Date().toISOString().split('T')[0],
        };

        const newVeh: Vehicle = {
            id: `veh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            customerId: dealershipCustomer.id,
            registration: 'UNREGISTERED',
            make: model.make,
            model: model.model,
            year: model.year,
            colour: colourName,
        };

        onAddCustomerAndVehicle(dealershipCustomer, newVeh);
        setVehicle(newVeh);
        setAssetCategory(model.assetCategory);
        setStockClass('New');
        setSaleType('Stock');
        setListPrice(String(computedPrice));
        setOtrCharges(model.otrCharges ? String(model.otrCharges) : '');
        setDefaultExcess(model.defaultExcessAmount);
        setSelectedColour(colourName);
        setSelectedHeroImageUrl(heroImg);
        setIsNewVehicleFlow(false);
        setIsUnregisteredFlow(true);
        setStep('details');
    };

    const handleNewVehicleSave = (customer: Customer, newVehicle: Vehicle) => {
        onAddCustomerAndVehicle(customer, newVehicle);
        setVehicle(newVehicle);
        setIsNewVehicleFlow(false);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!vehicle || !listPrice) {
            alert('A vehicle must be selected and a list price entered.');
            return;
        }

        const versionId = crypto.randomUUID();
        const newSaleVehicle: SaleVehicle = {
            id: crypto.randomUUID(),
            entityId: entityId,
            vehicleId: vehicle.id,
            status: 'For Sale',
            assetCategory,
            stockClass,
            otrCharges: otrCharges ? parseFloat(otrCharges) : undefined,
            insuranceExcessAmount: defaultExcess,
            catalogModelId: selectedCatalogId || undefined,
            selectedColour: selectedColour || vehicle.colour || undefined,
            heroImageUrl: selectedHeroImageUrl,
            images: selectedHeroImageUrl ? [selectedHeroImageUrl] : undefined,
            saleType,
            purchasePrice: saleType === 'Stock' && purchasePrice ? parseFloat(purchasePrice) : undefined,
            prepCosts: [],
            overheads: [],
            upsells: [],
            nonRecoverableCosts: [],
            depositAmount: undefined,
            depositDate: null,
            invoiceId: null,
            keyNumber: keyNumber ? parseInt(keyNumber, 10) : undefined,
            versions: [
                {
                    versionId: versionId,
                    createdAt: new Date().toISOString(),
                    listPrice: parseFloat(listPrice),
                    sorReturnPrice: saleType === 'Sale or Return' && sorReturnPrice ? parseFloat(sorReturnPrice) : undefined,
                }
            ],
            activeVersionId: versionId,
        };
        
        onSave(newSaleVehicle);
        logEvent('CREATE', 'SaleVehicle', newSaleVehicle.id, `Listed ${vehicle.registration || vehicle.vin || 'Unregistered'}${newSaleVehicle.keyNumber ? ` (Key #${newSaleVehicle.keyNumber})` : ''} for sale. Type: ${newSaleVehicle.saleType}, Price: ${formatCurrency(parseFloat(listPrice))}.`);
        onClose();
    };

    if (!isOpen) return null;

    const renderSaleDetails = () => (
        <form onSubmit={handleSubmit} className="flex flex-col h-full">
            <div className="space-y-4 flex-grow">
                 <div className="p-3 bg-green-50 border border-green-200 rounded-lg">
                    <p className="font-bold text-green-800">Vehicle Selected:</p>
                    <p className="text-sm text-gray-700">{vehicle?.make} {vehicle?.model} (<span className="font-mono">{vehicle?.registration}</span>)</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Vehicle Category</label>
                        <div className="flex gap-2 rounded-lg bg-gray-200 p-1">
                            <button type="button" onClick={() => setAssetCategory('car')} className={`w-full py-1.5 rounded-md font-semibold text-xs transition flex items-center justify-center gap-1 ${assetCategory === 'car' ? 'bg-white shadow text-indigo-700' : 'text-gray-600'}`}><Car size={14}/> Car</button>
                            <button type="button" onClick={() => setAssetCategory('motorcycle')} className={`w-full py-1.5 rounded-md font-semibold text-xs transition flex items-center justify-center gap-1 ${assetCategory === 'motorcycle' ? 'bg-white shadow text-indigo-700' : 'text-gray-600'}`}><Bike size={14}/> Motorcycle</button>
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Stock Class</label>
                        <div className="flex gap-1 rounded-lg bg-gray-200 p-1">
                            {(['New', 'Used', 'Demo', 'SOR'] as const).map(sc => (
                                <button key={sc} type="button" onClick={() => { setStockClass(sc); if (sc === 'SOR') setSaleType('Sale or Return'); else setSaleType('Stock'); }} className={`w-full py-1.5 rounded-md font-semibold text-xs transition ${stockClass === sc ? 'bg-white shadow text-indigo-700' : 'text-gray-600'}`}>{sc}</button>
                            ))}
                        </div>
                    </div>
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Sale Type</label>
                    <div className="flex gap-2 rounded-lg bg-gray-200 p-1">
                        <button type="button" onClick={() => setSaleType('Sale or Return')} className={`w-full py-2 rounded-md font-semibold text-sm transition ${saleType === 'Sale or Return' ? 'bg-white shadow text-indigo-700' : 'text-gray-600'}`}>Sale or Return</button>
                        <button type="button" onClick={() => setSaleType('Stock')} className={`w-full py-2 rounded-md font-semibold text-sm transition ${saleType === 'Stock' ? 'bg-white shadow text-indigo-700' : 'text-gray-600'}`}>Dealership Stock</button>
                    </div>
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-1.5"><Tag size={14}/> List Price (£)</label>
                    <input type="number" value={listPrice} onChange={(e) => setListPrice(e.target.value)} className="w-full p-2 border border-gray-300 rounded-lg" placeholder="e.g. 25000" required />
                </div>
                {stockClass === 'New' && (
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">OTR / Prep Charges (£, optional)</label>
                        <input type="number" value={otrCharges} onChange={(e) => setOtrCharges(e.target.value)} className="w-full p-2 border border-gray-300 rounded-lg" placeholder="e.g. 250 (First Reg, VED, Plate, PDI)" />
                    </div>
                )}
                {saleType === 'Sale or Return' && (
                     <div className="animate-fade-in">
                        <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-1.5"><Repeat size={14}/> Return Price to Customer (£)</label>
                        <input type="number" value={sorReturnPrice} onChange={(e) => setSorReturnPrice(e.target.value)} className="w-full p-2 border border-gray-300 rounded-lg" placeholder="Amount to pay back to vehicle owner" required />
                    </div>
                )}
                {saleType === 'Stock' && (
                    <div className="animate-fade-in">
                        <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-1.5"><DollarSign size={14}/> Purchase Price (£)</label>
                        <input type="number" value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} className="w-full p-2 border border-gray-300 rounded-lg" placeholder="Cost of vehicle to dealership" required />
                    </div>
                )}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-1.5"><KeyRound size={14}/> Key Number (1-200)</label>
                    <input type="number" value={keyNumber} onChange={(e) => setKeyNumber(e.target.value)} min="1" max="200" className="w-full p-2 border border-gray-300 rounded-lg" placeholder="Recommended for unregistered stock" />
                </div>
            </div>
            <div className="flex justify-end space-x-2 mt-6 pt-4 border-t flex-shrink-0">
                <button type="button" onClick={onClose} className="py-2 px-4 bg-gray-200 rounded-lg hover:bg-gray-300 font-semibold">Cancel</button>
                <button type="submit" className="flex items-center py-2 px-4 bg-green-600 text-white font-semibold rounded-lg shadow-md hover:bg-green-700 transition">
                    <Save size={16} className="mr-2"/> Save & List Vehicle
                </button>
            </div>
        </form>
    );

    return (
        <div className="fixed inset-0 bg-gray-900 bg-opacity-75 z-50 flex justify-center items-center p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col animate-fade-in-up">
                <div className="flex justify-between items-center border-b pb-3 mb-4 p-6 flex-shrink-0">
                    <div className="flex items-center gap-2">
                        {step === 'details' && (
                            <button type="button" onClick={handleBackToLookup} className="p-2 rounded-full hover:bg-gray-100">
                                <ArrowLeft size={20} className="text-gray-600"/>
                            </button>
                        )}
                        <h2 className="text-2xl font-bold text-indigo-700 flex items-center"><Car className="mr-2"/> Add Vehicle for Sale</h2>
                    </div>
                    <button type="button" onClick={onClose}><X size={24} className="text-gray-500 hover:text-gray-800" /></button>
                </div>
                
                <div className="px-6 pb-6 flex-grow overflow-y-auto">
                    {step === 'lookup' && (
                        <div className="flex flex-col items-center justify-center h-full text-center">
                            <label htmlFor="reg-lookup" className="text-lg font-semibold text-gray-700 mb-2">Enter Vehicle Registration</label>
                            <div className="relative w-full max-w-sm">
                                <input
                                    id="reg-lookup"
                                    type="text"
                                    value={registration}
                                    onChange={(e) => { setRegistration(e.target.value); setError(''); }}
                                    onKeyDown={e => e.key === 'Enter' && handleLookup()}
                                    className="w-full p-3 text-center text-xl font-mono tracking-widest uppercase border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
                                    placeholder="e.g., REG123"
                                />
                                {error && <p className="text-red-600 text-sm mt-2">{error}</p>}
                            </div>
                            <button onClick={handleLookup} className="mt-4 flex items-center justify-center py-3 px-6 bg-indigo-600 text-white font-semibold rounded-lg shadow-md hover:bg-indigo-700 transition cursor-pointer">
                                <Search size={20} className="mr-2"/> Find Vehicle
                            </button>

                            <div className="mt-6 pt-5 border-t border-gray-200 w-full max-w-md space-y-2">
                                <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                    Brand New / Unregistered Stock (No Reg Plate Yet)?
                                </p>
                                <div className="flex flex-wrap items-center justify-center gap-2">
                                    {defaultIsMoto ? (
                                        <button
                                            type="button"
                                            onClick={() => handleStartUnregistered('motorcycle')}
                                            className="inline-flex items-center gap-1.5 py-2.5 px-4 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold rounded-lg text-xs transition cursor-pointer"
                                        >
                                            <Bike size={16} />
                                            <span>New Unregistered Motorcycle</span>
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => handleStartUnregistered('car')}
                                            className="inline-flex items-center gap-1.5 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold rounded-lg text-xs transition cursor-pointer"
                                        >
                                            <PlusCircle size={16} />
                                            <span>New Unregistered Car</span>
                                        </button>
                                    )}
                                </div>

                                {catalog.length > 0 && (
                                    <div className="mt-4 pt-4 border-t border-dashed border-gray-200 text-left bg-indigo-50/50 p-3.5 rounded-xl space-y-2.5">
                                        <div className="text-xs font-black uppercase text-indigo-900 flex items-center gap-1.5">
                                            <Layers size={14} className="text-indigo-600" />
                                            <span>Or Pick from Sales Model Catalogue</span>
                                        </div>
                                        <select
                                            value={selectedCatalogId}
                                            onChange={e => {
                                                setSelectedCatalogId(e.target.value);
                                                const m = catalog.find(x => x.id === e.target.value);
                                                setSelectedVariantId(m?.colourVariants[0]?.id || '');
                                            }}
                                            className="w-full p-2 border rounded-lg bg-white text-xs font-bold"
                                        >
                                            <option value="">-- Select Model &amp; Price --</option>
                                            {catalog
                                                .filter(m => !defaultIsMoto || m.assetCategory === 'motorcycle')
                                                .map(m => (
                                                    <option key={m.id} value={m.id}>
                                                        {m.year ? `${m.year} ` : ''}{m.make} {m.model} — {formatCurrency(m.baseListPrice)}
                                                    </option>
                                                ))}
                                        </select>
                                        {selectedCatalogId && (() => {
                                            const chosen = catalog.find(x => x.id === selectedCatalogId);
                                            if (!chosen || chosen.colourVariants.length === 0) return null;
                                            return (
                                                <select
                                                    value={selectedVariantId}
                                                    onChange={e => setSelectedVariantId(e.target.value)}
                                                    className="w-full p-2 border rounded-lg bg-white text-xs font-semibold"
                                                >
                                                    {chosen.colourVariants.map(v => (
                                                        <option key={v.id} value={v.id}>
                                                            {v.colourName}{v.priceDelta ? ` (+${formatCurrency(v.priceDelta)})` : ''}
                                                        </option>
                                                    ))}
                                                </select>
                                            );
                                        })()}
                                        <button
                                            type="button"
                                            disabled={!selectedCatalogId}
                                            onClick={handleStartFromCatalog}
                                            className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-lg text-xs font-bold cursor-pointer"
                                        >
                                            Populate New Stock from Catalogue
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {step === 'details' && (
                        isNewVehicleFlow ? (
                            <AddNewVehicleForm 
                                initialRegistration={registration}
                                initialUnregistered={isUnregisteredFlow}
                                defaultVehicleType={assetCategory === 'motorcycle' ? 'Motorcycle' : 'Car'}
                                onSave={handleNewVehicleSave}
                                onCancel={handleBackToLookup}
                                customers={customers}
                                vehicles={vehicles}
                                saveButtonText="Save Vehicle & Continue"
                            />
                        ) : vehicle ? (
                            renderSaleDetails()
                        ) : null
                    )}
                </div>
            </div>
        </div>
    );
};

export default AddSaleVehicleModal;