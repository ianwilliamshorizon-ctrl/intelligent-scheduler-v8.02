import React, { useState, useMemo, useEffect, memo, useDeferredValue, useCallback, useTransition } from 'react';
import { VList } from 'virtua';
import { useData } from '../../../core/state/DataContext';
import { Vehicle, Customer, Job, Estimate, Invoice, InspectionDiagram, PurchaseOrder } from '../../../types';
import { PlusCircle, Trash2, Upload, RefreshCw, Search, Wand2, Copy } from 'lucide-react';
import { useManagementTable } from '../hooks/useManagementTable';
import { parseCsv, validateCsvData } from '../../../utils/csvUtils';
import { toast } from 'react-toastify';
import { getCustomerDisplayName } from '../../../core/utils/customerUtils';
import { isDuplicateVehicle, normalizeVRM, normalizeEmail, normalizePhone } from '../../../core/utils/deduplicationUtils';
import VehicleFormModal from '../../VehicleFormModal';
import DuplicateVehiclesModal from '../DuplicateVehiclesModal';
import { db, saveDocument } from '../../../core/db';
import { writeBatch, doc, collection } from 'firebase/firestore';
import { findBestDiagramMatch } from '../../../core/utils/diagramUtils';

interface ManagementVehiclesTabProps {
    searchTerm: string;
    onShowStatus: (text: string, type: 'info' | 'success' | 'error') => void;
    onViewCustomer?: (customerId: string) => void;
    onViewJob?: (jobId: string) => void;
    onViewEstimate?: (estimate: Estimate) => void;
    onViewInvoice?: (invoice: Invoice) => void;
    onOpenPurchaseOrder?: (po: PurchaseOrder) => void;
}

const VehicleRow = memo(({ 
    v, 
    searchTerm, 
    ownerName, 
    selected, 
    onToggle, 
    onEdit, 
    onDelete,
    onViewCustomer
}: { 
    v: Vehicle, 
    searchTerm: string, 
    ownerName: string, 
    selected: boolean, 
    onToggle: (id: string) => void,
    onEdit: (v: Vehicle) => void,
    onDelete: (id: string) => void,
    onViewCustomer?: (id: string) => void
}) => (
    <div className="border-b border-gray-100 flex items-center hover:bg-indigo-50/50 transition-colors text-sm bg-white h-[64px] w-full shrink-0 group">
        <div className="w-12 flex justify-center shrink-0">
             <input 
                type="checkbox" 
                checked={selected} 
                onChange={() => onToggle(v.id)} 
                className="h-4 w-4 rounded border-gray-300 text-indigo-600 cursor-pointer" 
            />
        </div>

        <div className="px-4 w-[20%] shrink-0">
            <span className="font-mono font-bold bg-[#FFCC00] text-black border border-black/20 px-2 py-1 rounded text-sm shadow-sm uppercase whitespace-nowrap">
                <HighlightText text={String(v.registration)} highlight={searchTerm} />
            </span>
        </div>

        <div className="px-4 w-[35%] shrink-0">
            <div className="font-bold text-gray-900 text-base leading-tight">
                <HighlightText text={`${v.make} ${v.model}`} highlight={searchTerm} />
            </div>
            <div className="text-[10px] text-gray-400 font-mono mt-0.5">
                {v.vin || 'NO VIN PROVIDED'}
            </div>
        </div>

        <div className="px-4 w-[25%] shrink-0 flex flex-col justify-center">
            <div className="text-xs text-gray-400 uppercase font-bold tracking-tighter">Owner</div>
            <div className="text-gray-700 font-medium truncate italic">
                {onViewCustomer ? (
                    <button 
                        onClick={() => onViewCustomer(v.customerId)}
                        className="text-indigo-600 hover:text-indigo-800 underline underline-offset-2 decoration-indigo-200"
                    >
                        {ownerName}
                    </button>
                ) : (
                    ownerName
                )}
            </div>
        </div>

        <div className="px-4 flex-1 flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
            <button 
                onClick={() => onEdit(v)} 
                className="px-3 py-1.5 bg-indigo-600 text-white rounded-md font-bold text-xs shadow-sm hover:bg-indigo-700"
            >
                Edit
            </button>
            <button 
                onClick={() => onDelete(v.id)} 
                className="px-3 py-1.5 bg-red-50 text-red-600 rounded-md font-bold text-xs hover:bg-red-600 hover:text-white transition-colors"
            >
                Del
            </button>
        </div>
    </div>
));

const HighlightText = memo(({ text, highlight }: { text: string; highlight: string }) => {
    const content = String(text);
    if (!highlight.trim()) return <>{content}</>;
    const words = highlight.split(' ').filter(w => w.trim().length > 0);
    const pattern = new RegExp(`(${words.join('|')})`, 'gi');
    const parts = content.split(pattern);
    return (
        <>
            {parts.map((part, i) => 
                pattern.test(part) ? (
                    <mark key={i} className="bg-yellow-200 text-black rounded-sm px-0.5">{part}</mark>
                ) : (part)
            )}
        </>
    );
});

export const ManagementVehiclesTab: React.FC<ManagementVehiclesTabProps> = ({ 
    searchTerm, onShowStatus, onViewCustomer, onViewJob, onViewEstimate, onViewInvoice, onOpenPurchaseOrder 
}) => {
    const { vehicles, setVehicles, customers, jobs, estimates, invoices, inspectionDiagrams, inquiries, forceRefresh } = useData();
    const { selectedIds, updateItem, deleteItem, toggleSelection, toggleSelectAll, bulkDelete } = useManagementTable(vehicles, 'brooks_vehicles', setVehicles);

    const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isDuplicateModalOpen, setIsDuplicateModalOpen] = useState(false);
    const [isImporting, setIsImporting] = useState(false);
    const [isMatching, setIsMatching] = useState(false);
    const [isPending, startTransition] = useTransition();

    const deferredSearch = useDeferredValue(searchTerm);

    const customerMap = useMemo(() => {
        const map = new Map<string, string>();
        customers.forEach(c => map.set(c.id, getCustomerDisplayName(c)));
        return map;
    }, [customers]);

    const searchableItems = useMemo(() => {
        return vehicles.map(v => ({
            ...v,
            _owner: customerMap.get(v.customerId) || 'Unknown Owner',
            _low: `${v.registration} ${v.make} ${v.model} ${customerMap.get(v.customerId) || ''}`.toLowerCase()
        }));
    }, [vehicles, customerMap]);

    const filtered = useMemo(() => {
        if (!deferredSearch) return searchableItems;
        const words = deferredSearch.toLowerCase().split(' ').filter(w => w.length > 0);
        return searchableItems.filter(v => words.every(word => v._low.includes(word)));
    }, [searchableItems, deferredSearch]);

    const handleEdit = useCallback((veh: Vehicle) => {
        startTransition(() => {
            setSelectedVehicle(veh);
            setIsModalOpen(true);
        });
    }, []);

    const handleBulkMatch = async () => {
        setIsMatching(true);
        onShowStatus("Starting bulk diagram matching for all vehicles...", "info");

        if (!vehicles || vehicles.length === 0) {
            onShowStatus("There are no vehicles to match.", "info");
            setIsMatching(false);
            return;
        }

        if (!inspectionDiagrams || inspectionDiagrams.length === 0) {
            onShowStatus("No inspection diagrams are available for matching.", "error");
            setIsMatching(false);
            return;
        }

        try {
            let matchedCount = 0;
            const batchLimit = 400;
            let currentBatch = writeBatch(db);
            let batchCount = 0;
            const vehiclesCollection = collection(db, 'brooks_vehicles');

            for (const vehicle of vehicles) {
                const bestMatchId = findBestDiagramMatch(vehicle, inspectionDiagrams);

                if (bestMatchId) {
                    const diagramToAssign = inspectionDiagrams.find(d => d.id === bestMatchId);
                    if (!diagramToAssign || !diagramToAssign.imageId) {
                        continue;
                    }

                    const vehicleImages = vehicle.images || [];
                    const currentPrimary = vehicleImages.find(img => img.isPrimaryDiagram);

                    if (currentPrimary && currentPrimary.id === diagramToAssign.imageId) {
                        continue; 
                    }

                    let imageExists = false;
                    const updatedImages = vehicleImages.map(img => {
                        const isNewPrimary = img.id === diagramToAssign.imageId;
                        if (isNewPrimary) {
                            imageExists = true;
                        }
                        return { ...img, isPrimaryDiagram: isNewPrimary };
                    });

                    if (!imageExists) {
                        updatedImages.push({
                            id: diagramToAssign.imageId,
                            uploadedAt: new Date().toISOString(),
                            isPrimaryDiagram: true,
                        });
                    }
                    
                    const vehicleRef = doc(vehiclesCollection, vehicle.id);
                    currentBatch.update(vehicleRef, { images: updatedImages, inspectionDiagramId: null });
                    matchedCount++;
                    batchCount++;

                    if (batchCount >= batchLimit) {
                        await currentBatch.commit();
                        currentBatch = writeBatch(db);
                        batchCount = 0;
                    }
                }
            }

            if (batchCount > 0) {
                await currentBatch.commit();
            }

            if (matchedCount > 0) {
                onShowStatus(`Successfully updated ${matchedCount} vehicles with new diagrams.`, 'success');
                await forceRefresh('brooks_vehicles');
            } else {
                onShowStatus("No new diagram assignments were needed. All vehicles are up to date.", "info");
            }

        } catch (error) {
            console.error("Error during bulk matching:", error);
            onShowStatus("An error occurred during the matching process.", "error");
        } finally {
            setIsMatching(false);
        }
    };

    const handleImportVehicles = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsImporting(true);
        onShowStatus("Processing batch vehicle import...", "info");
        try {
            const data = await parseCsv(file);
            const validation = validateCsvData(data, 'vehicles', file.name);
            if (!validation.valid) {
                toast.error(validation.error);
                onShowStatus(validation.error, 'error');
                return;
            }
            const importedVehicles: Vehicle[] = [];
            let count = 0;
            let duplicateCount = 0;
            let invalidCount = 0;
            let batchCount = 0;
            const batchLimit = 400;
            let currentBatch = writeBatch(db);

            for (const row of data) {
                const normalizedReg = normalizeVRM(row.registration);
                const normalizedVin = String(row.vin || '').trim().toUpperCase();
                if (!normalizedReg && normalizedVin.length < 6) {
                    invalidCount++;
                    continue;
                }

                const rawId = String(row.id || '').trim();
                const idCollidesWithDifferentVehicle = rawId && (
                    /^veh_\d+$/i.test(rawId) ||
                    vehicles.some(existing => existing.id === rawId && normalizeVRM(existing.registration) !== normalizedReg) ||
                    importedVehicles.some(imported => imported.id === rawId && normalizeVRM(imported.registration) !== normalizedReg)
                );
                const id = (!rawId || idCollidesWithDifferentVehicle ? crypto.randomUUID() : rawId).replace(/\//g, '_');
                let resolvedCustomerId = String(row.customerId || '').trim();
                if (!resolvedCustomerId) {
                    const rowEmail = normalizeEmail(row.customerEmail);
                    const rowPhone = normalizePhone(row.customerPhone);
                    const rowName = String(row.customerName || '').trim().toLowerCase();
                    const matchedCustomer = customers.find(c =>
                        (rowEmail && normalizeEmail(c.email) === rowEmail) ||
                        (rowPhone.length >= 7 && (normalizePhone(c.mobile).endsWith(rowPhone.slice(-8)) || normalizePhone(c.phone).endsWith(rowPhone.slice(-8)))) ||
                        (rowName && `${c.forename} ${c.surname}`.trim().toLowerCase() === rowName)
                    );
                    resolvedCustomerId = matchedCustomer?.id || 'unknown_owner';
                }

                const vehicleData: Vehicle = {
                    id,
                    registration: normalizedReg,
                    make: String(row.make || 'Unknown').trim(),
                    model: String(row.model || 'Unknown').trim(),
                    colour: String(row.colour || row.Color || row.Colour || row.color || 'Silver').trim(),
                    customerId: resolvedCustomerId,
                    ...(normalizedVin ? { vin: normalizedVin } : {}),
                    ...(row.engineNumber ? { engineNumber: String(row.engineNumber).trim() } : {}),
                    ...(row.fuelType ? { fuelType: String(row.fuelType).trim() } : {}),
                    ...(row.transmissionType ? { transmissionType: String(row.transmissionType).trim() as any } : {}),
                    ...(row.cc && !isNaN(Number(row.cc)) ? { cc: Number(row.cc) } : {}),
                    ...(row.nextMotDate ? { nextMotDate: String(row.nextMotDate).trim() } : {}),
                    ...(row.nextServiceDate ? { nextServiceDate: String(row.nextServiceDate).trim() } : {}),
                    ...(row.manufactureDate ? { manufactureDate: String(row.manufactureDate).trim() } : {}),
                };

                const isDupInDb = vehicles.some(existing => isDuplicateVehicle(existing, vehicleData));
                const isDupInBatch = importedVehicles.some(imported => isDuplicateVehicle(imported, vehicleData));

                if (isDupInDb || isDupInBatch) {
                    duplicateCount++;
                    continue;
                }

                importedVehicles.push(vehicleData);
                currentBatch.set(doc(collection(db, 'brooks_vehicles'), id), vehicleData);
                count++;
                batchCount++;

                if (batchCount >= batchLimit) {
                    await currentBatch.commit();
                    currentBatch = writeBatch(db);
                    batchCount = 0;
                }
            }
            if (batchCount > 0) await currentBatch.commit();
            const skippedParts: string[] = [];
            if (duplicateCount > 0) skippedParts.push(`${duplicateCount} duplicate(s) skipped`);
            if (invalidCount > 0) skippedParts.push(`${invalidCount} invalid/empty row(s) skipped`);
            const suffix = skippedParts.length > 0 ? ` (${skippedParts.join(', ')})` : '';
            if (count > 0) {
                await forceRefresh('brooks_vehicles');
                onShowStatus(`Imported ${count} vehicle(s).${suffix}`, 'success');
            } else {
                onShowStatus(
                    skippedParts.length > 0
                        ? `No new vehicles imported.${suffix}`
                        : 'No new vehicles found.',
                    'info'
                );
            }
        } catch (err) {
            onShowStatus('Import failed.', 'error');
        } finally {
            setIsImporting(false);
            e.target.value = '';
        }
    };

    const handleSave = async (v: Vehicle) => {
        await updateItem(v);
        await forceRefresh('brooks_vehicles');
        setIsModalOpen(false);
    };

    const corruptVehicles = useMemo(() => {
        return vehicles.filter(v => !v?.id || (!normalizeVRM(v.registration) && !v.vin));
    }, [vehicles]);

    const handleCleanCorruptVehicles = async () => {
        if (corruptVehicles.length === 0) return;
        if (!confirm(`Remove ${corruptVehicles.length} corrupt vehicle record(s) with no registration or VIN?`)) return;
        try {
            const batch = writeBatch(db);
            for (const v of corruptVehicles) {
                if (v?.id) {
                    batch.delete(doc(collection(db, 'brooks_vehicles'), v.id));
                }
            }
            await batch.commit();
            await forceRefresh('brooks_vehicles');
            onShowStatus(`Removed ${corruptVehicles.length} corrupt vehicle record(s).`, 'success');
        } catch (err) {
            console.error('Failed to clean corrupt vehicles:', err);
            onShowStatus('Failed to remove corrupt vehicle records.', 'error');
        }
    };

    return (
        <div className="space-y-4 h-full flex flex-col">
            {/* Toolbar */}
            <div className="flex justify-between items-center shrink-0">
                <div className="flex items-center gap-2">
                    {selectedIds.size > 0 && (
                        <button onClick={bulkDelete} className="bg-red-100 text-red-700 px-4 py-2 rounded-lg hover:bg-red-200 flex items-center gap-2 text-sm font-bold border border-red-200 shadow-sm animate-in slide-in-from-left-2">
                            <Trash2 size={16}/> Delete ({selectedIds.size})
                        </button>
                    )}
                    {corruptVehicles.length > 0 && (
                        <button
                            type="button"
                            onClick={handleCleanCorruptVehicles}
                            className="bg-amber-100 text-amber-900 px-3 py-2 rounded-lg hover:bg-amber-200 flex items-center gap-1.5 text-xs font-bold border border-amber-300 cursor-pointer"
                            title="Delete vehicle records missing registration and VIN"
                        >
                            <Trash2 size={14} /> Clean Corrupt ({corruptVehicles.length})
                        </button>
                    )}
                    <div className="text-sm text-gray-400 italic">
                        {isPending && <RefreshCw size={12} className="animate-spin inline mr-2" />}
                        {deferredSearch ? `Matched ${filtered.length} vehicles` : `${vehicles.length} vehicles total`}
                    </div>
                </div>
                <div className="flex gap-2">
                    <button 
                        type="button"
                        onClick={() => setIsDuplicateModalOpen(true)}
                        className="flex items-center gap-2 bg-white text-gray-700 border border-gray-300 px-4 py-2 rounded-lg hover:bg-gray-50 shadow-sm text-sm font-semibold transition-all cursor-pointer"
                        title="Find and merge duplicate vehicle records"
                    >
                        <Copy size={16} className="text-teal-600"/>
                        Find Duplicates
                    </button>
                    <button 
                        onClick={handleBulkMatch}
                        disabled={isMatching}
                        className="bg-teal-600 text-white px-4 py-2 rounded-lg hover:bg-teal-700 shadow-md flex items-center gap-2 text-sm font-semibold disabled:opacity-50 transition-all"
                    >
                        {isMatching ? <RefreshCw size={16} className="animate-spin" /> : <Wand2 size={16} />}
                        Bulk Match Diagrams
                    </button>
                    <label className={`flex items-center gap-2 bg-white text-gray-700 border border-gray-300 px-4 py-2 rounded-lg hover:bg-gray-50 cursor-pointer shadow-sm text-sm font-semibold transition-all ${isImporting ? 'opacity-50' : ''}`}>
                        {isImporting ? <RefreshCw size={16} className="animate-spin text-blue-600" /> : <Upload size={16} className="text-blue-600"/>}
                        Import CSV
                        <input type="file" accept=".csv" className="hidden" onChange={handleImportVehicles} disabled={isImporting} />
                    </label>
                    <button onClick={() => { setSelectedVehicle(null); setIsModalOpen(true); }} className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 shadow-md flex items-center gap-2 text-sm font-semibold">
                        <PlusCircle size={16}/> Add Vehicle
                    </button>
                </div>
            </div>

            {/* Main Container */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col overflow-hidden flex-1 min-h-[400px]">
                {/* Header */}
                <div className="bg-gray-50 border-b border-gray-200 flex text-[10px] font-bold text-gray-600 uppercase tracking-widest shrink-0">
                    <div className="w-12 p-4 flex justify-center">
                        <input 
                            type="checkbox" 
                            checked={selectedIds.size === filtered.length && filtered.length > 0} 
                            onChange={() => toggleSelectAll(filtered)} 
                            className="h-4 w-4 rounded border-gray-300 text-indigo-600 cursor-pointer" 
                        />
                    </div>
                    <div className="p-4 w-[20%]">Registration</div>
                    <div className="p-4 w-[35%]">Make / Model</div>
                    <div className="p-4 w-[25%]">Owner</div>
                    <div className="p-4 flex-1 text-right">Actions</div>
                </div>

                {/* Body */}
                <div className="flex-1 min-h-0 bg-white relative">
                    {filtered.length === 0 ? (
                        <div className="p-12 text-center h-full flex flex-col items-center justify-center">
                            <Search size={24} className="text-gray-300 mb-2" />
                            <div className="text-gray-400">No matching vehicles found</div>
                        </div>
                    ) : (
                        <VList>
                            {filtered.map(v => (
                                <VehicleRow 
                                    key={v.id} 
                                    v={v} 
                                    searchTerm={deferredSearch} 
                                    ownerName={v._owner}
                                    selected={selectedIds.has(v.id)}
                                    onToggle={toggleSelection}
                                    onEdit={handleEdit}
                                    onDelete={deleteItem}
                                    onViewCustomer={onViewCustomer}
                                />
                            ))}
                        </VList>
                    )}
                </div>
            </div>

            {isModalOpen && (
                <VehicleFormModal 
                    key={selectedVehicle ? selectedVehicle.id : 'new'}
                    isOpen={isModalOpen} 
                    onClose={() => setIsModalOpen(false)} 
                    onSave={handleSave} 
                    vehicle={selectedVehicle} 
                    customers={customers}
                    jobs={jobs}
                    estimates={estimates}
                    invoices={invoices}
                    onViewCustomer={onViewCustomer}
                    onViewJob={onViewJob}
                    onViewEstimate={onViewEstimate}
                    onViewInvoice={onViewInvoice}
                    onOpenPurchaseOrder={onOpenPurchaseOrder}
                    vehicles={vehicles}
                    onSaveCustomer={async (c) => {
                        await saveDocument('brooks_customers', c);
                        await forceRefresh('brooks_customers');
                    }}
                />
            )}

            {isDuplicateModalOpen && (
                <DuplicateVehiclesModal
                    isOpen={isDuplicateModalOpen}
                    onClose={() => setIsDuplicateModalOpen(false)}
                    vehicles={vehicles}
                    customers={customers}
                    jobs={jobs}
                    estimates={estimates}
                    invoices={invoices}
                    inquiries={inquiries}
                    onViewVehicle={(id) => {
                        setIsDuplicateModalOpen(false);
                        const v = vehicles.find(item => item.id === id);
                        if (v) {
                            setSelectedVehicle(v);
                            setIsModalOpen(true);
                        }
                    }}
                />
            )}
        </div>
    );
};