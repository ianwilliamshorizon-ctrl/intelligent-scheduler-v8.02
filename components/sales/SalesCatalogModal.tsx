import React, { useEffect, useMemo, useState } from 'react';
import { X, Plus, Trash2, Save, Car, Bike, Upload, Palette, Tag, Loader2, Edit, Download, FileSpreadsheet } from 'lucide-react';
import { toast } from 'react-toastify';
import { BusinessEntity, SalesCatalogColourVariant, SalesCatalogModel, SalesCatalogOption } from '../../types';
import {
    deleteSalesCatalogModel,
    exportSalesCatalogToCsv,
    getColourHexFromName,
    getSalesCatalog,
    importNorton2026Catalog,
    importSalesCatalogFromCsv,
    uploadSalesImage,
    upsertSalesCatalogModel,
} from '../../core/services/salesCatalogService';
import { formatCurrency } from '../../utils/formatUtils';

interface SalesCatalogModalProps {
    isOpen: boolean;
    onClose: () => void;
    defaultCategory?: 'all' | 'car' | 'motorcycle';
    entity?: BusinessEntity | null;
    onCatalogUpdated?: (catalog: SalesCatalogModel[]) => void;
}

const createEmptyModel = (category: 'car' | 'motorcycle', entityId?: string): SalesCatalogModel => ({
    id: `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    entityId,
    assetCategory: category,
    make: '',
    model: '',
    year: new Date().getFullYear(),
    baseListPrice: 0,
    otrCharges: category === 'motorcycle' ? 250 : 0,
    defaultExcessAmount: 1000,
    specSummary: '',
    colourVariants: [],
    options: [],
    updatedAt: new Date().toISOString(),
});

export const SalesCatalogModal: React.FC<SalesCatalogModalProps> = ({
    isOpen,
    onClose,
    defaultCategory = 'all',
    entity,
    onCatalogUpdated,
}) => {
    const [catalog, setCatalog] = useState<SalesCatalogModel[]>([]);
    const [search, setSearch] = useState('');
    const [categoryFilter, setCategoryFilter] = useState<'all' | 'car' | 'motorcycle'>(defaultCategory);
    const [editing, setEditing] = useState<SalesCatalogModel | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        setCategoryFilter(defaultCategory);
        getSalesCatalog().then(setCatalog).catch(() => {});
    }, [isOpen, defaultCategory]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return catalog.filter(item => {
            if (categoryFilter !== 'all' && item.assetCategory !== categoryFilter) return false;
            if (!q) return true;
            return (
                item.make.toLowerCase().includes(q) ||
                item.model.toLowerCase().includes(q) ||
                (item.specSummary || '').toLowerCase().includes(q)
            );
        });
    }, [catalog, search, categoryFilter]);

    if (!isOpen) return null;

    const handleUploadDefaultPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !editing) return;
        e.target.value = '';
        setUploadingTarget('default');
        try {
            const { url } = await uploadSalesImage(`salesCatalog/${editing.id}`, file);
            setEditing(prev => (prev ? { ...prev, defaultImageUrl: url } : null));
            toast.success('Model default photo uploaded');
        } catch {
            toast.error('Failed to upload image');
        } finally {
            setUploadingTarget(null);
        }
    };

    const handleUploadVariantPhoto = async (variantId: string, e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !editing) return;
        e.target.value = '';
        setUploadingTarget(variantId);
        try {
            const { url, storagePath } = await uploadSalesImage(`salesCatalog/${editing.id}/colours`, file);
            setEditing(prev =>
                prev
                    ? {
                          ...prev,
                          colourVariants: prev.colourVariants.map(v =>
                              v.id === variantId ? { ...v, imageUrl: url, storagePath } : v
                          ),
                      }
                    : null
            );
            toast.success('Colour variant photo uploaded');
        } catch {
            toast.error('Failed to upload colour photo');
        } finally {
            setUploadingTarget(null);
        }
    };

    const handleAddVariant = () => {
        if (!editing) return;
        const newVariant: SalesCatalogColourVariant = {
            id: `var_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            colourName: '',
            hexColor: '#dc2626',
            priceDelta: 0,
        };
        setEditing({ ...editing, colourVariants: [...editing.colourVariants, newVariant] });
    };

    const handleAddOption = () => {
        if (!editing) return;
        const newOpt: SalesCatalogOption = {
            id: `opt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            name: '',
            category: 'Dealer Accessory',
            price: 0,
        };
        setEditing({ ...editing, options: [...(editing.options || []), newOpt] });
    };

    const handleSaveModel = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editing) return;
        if (!editing.make.trim() || !editing.model.trim()) {
            toast.error('Make and Model are required.');
            return;
        }
        setIsSaving(true);
        try {
            const next = await upsertSalesCatalogModel({
                ...editing,
                make: editing.make.trim(),
                model: editing.model.trim(),
                updatedAt: new Date().toISOString(),
            });
            setCatalog(next);
            onCatalogUpdated?.(next);
            setEditing(null);
            toast.success(`Saved ${editing.make} ${editing.model} to Model Catalogue`);
        } catch (err: any) {
            toast.error(`Failed to save model: ${err?.message || 'Error'}`);
        } finally {
            setIsSaving(false);
        }
    };

    const handleDelete = async (item: SalesCatalogModel) => {
        if (!window.confirm(`Remove "${item.make} ${item.model}" from the Sales Model Catalogue?`)) return;
        try {
            const next = await deleteSalesCatalogModel(item.id);
            setCatalog(next);
            onCatalogUpdated?.(next);
            toast.info('Model removed from catalogue');
        } catch {
            toast.error('Failed to delete model');
        }
    };

    const handleImportNorton = async () => {
        setIsSaving(true);
        try {
            const next = await importNorton2026Catalog(entity?.id);
            setCatalog(next);
            onCatalogUpdated?.(next);
            toast.success('Imported Norton 2026 range (5 models, 23 colour variants)');
        } catch {
            toast.error('Failed to import Norton 2026 range');
        } finally {
            setIsSaving(false);
        }
    };

    const handleExportCsv = () => {
        const toExport = filtered.length > 0 ? filtered : catalog;
        if (toExport.length === 0) {
            toast.warning('No models in the catalogue to export yet.');
            return;
        }
        const csv = exportSalesCatalogToCsv(toExport);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Brookspeed_Sales_Catalogue_${new Date().toISOString().split('T')[0]}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success(`Exported ${toExport.length} model(s) to CSV`);
    };

    const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        e.target.value = '';
        setIsSaving(true);
        try {
            const text = await file.text();
            const { catalog: next, importedModels, importedVariants } = await importSalesCatalogFromCsv(text, entity?.id);
            setCatalog(next);
            onCatalogUpdated?.(next);
            toast.success(`Imported ${importedModels} model(s) and ${importedVariants} colour variant(s) from CSV`);
        } catch (err: any) {
            toast.error(`CSV import failed: ${err?.message || 'Invalid CSV format'}`);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
                <header className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
                    <div>
                        <h2 className="text-lg font-black flex items-center gap-2">
                            {categoryFilter === 'motorcycle' ? <Bike size={20} className="text-amber-400" /> : <Car size={20} className="text-indigo-400" />}
                            <span>Sales Model, Price &amp; Colour Catalogue</span>
                        </h2>
                        <p className="text-xs text-slate-300">
                            Managed range of models, OTR pricing, colour photos, and options (separate from workshop inspection diagrams)
                        </p>
                    </div>
                    <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-slate-300 cursor-pointer">
                        <X size={20} />
                    </button>
                </header>

                {editing ? (
                    <form onSubmit={handleSaveModel} className="flex-1 overflow-y-auto p-6 space-y-5">
                        <div className="flex items-center justify-between border-b pb-3">
                            <h3 className="text-sm font-black uppercase text-slate-800">
                                {catalog.some(c => c.id === editing.id) ? `Edit ${editing.make} ${editing.model}` : 'New Catalogue Model'}
                            </h3>
                            <button type="button" onClick={() => setEditing(null)} className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer">
                                Back to Catalogue
                            </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                            <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Category</label>
                                <select
                                    value={editing.assetCategory}
                                    onChange={e => setEditing({ ...editing, assetCategory: e.target.value as 'car' | 'motorcycle' })}
                                    className="w-full p-2 border rounded-lg text-sm font-bold bg-white"
                                >
                                    <option value="motorcycle">Motorcycle</option>
                                    <option value="car">Car</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Make*</label>
                                <input
                                    value={editing.make}
                                    onChange={e => setEditing({ ...editing, make: e.target.value })}
                                    className="w-full p-2 border rounded-lg text-sm font-semibold"
                                    placeholder="e.g. Ducati"
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Model*</label>
                                <input
                                    value={editing.model}
                                    onChange={e => setEditing({ ...editing, model: e.target.value })}
                                    className="w-full p-2 border rounded-lg text-sm font-semibold"
                                    placeholder="e.g. Multistrada V4 S"
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Model Year</label>
                                <input
                                    type="number"
                                    value={editing.year || ''}
                                    onChange={e => setEditing({ ...editing, year: e.target.value ? parseInt(e.target.value, 10) : undefined })}
                                    className="w-full p-2 border rounded-lg text-sm"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                            <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Base List Price (£)*</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    value={editing.baseListPrice || ''}
                                    onChange={e => setEditing({ ...editing, baseListPrice: parseFloat(e.target.value) || 0 })}
                                    className="w-full p-2 border rounded-lg text-sm font-bold bg-white"
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Dealer Purchase (£)</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    value={editing.basePurchasePrice ?? ''}
                                    onChange={e => setEditing({ ...editing, basePurchasePrice: e.target.value ? parseFloat(e.target.value) : undefined })}
                                    className="w-full p-2 border rounded-lg text-sm font-bold bg-white"
                                    placeholder="Wholesale cost"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">OTR Charges (£)</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    value={editing.otrCharges ?? ''}
                                    onChange={e => setEditing({ ...editing, otrCharges: e.target.value ? parseFloat(e.target.value) : 0 })}
                                    className="w-full p-2 border rounded-lg text-sm bg-white"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Test Ride / Drive Excess (£)</label>
                                <input
                                    type="number"
                                    value={editing.defaultExcessAmount ?? ''}
                                    onChange={e => setEditing({ ...editing, defaultExcessAmount: e.target.value ? parseFloat(e.target.value) : undefined })}
                                    className="w-full p-2 border rounded-lg text-sm bg-white"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Default Photo</label>
                                <label className="inline-flex items-center justify-center gap-1.5 w-full p-2 bg-white border border-indigo-300 text-indigo-700 rounded-lg text-xs font-bold hover:bg-indigo-50 cursor-pointer">
                                    {uploadingTarget === 'default' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                                    <span>{editing.defaultImageUrl ? 'Replace Photo' : 'Upload Photo'}</span>
                                    <input type="file" accept="image/*" className="hidden" onChange={handleUploadDefaultPhoto} />
                                </label>
                            </div>
                        </div>

                        {editing.defaultImageUrl && (
                            <div className="flex items-center gap-3 p-2 bg-slate-50 rounded-xl border border-slate-200">
                                <img src={editing.defaultImageUrl} alt="Default" className="h-16 w-24 object-cover rounded-lg border" />
                                <span className="text-xs text-slate-600 font-medium">Default model image (used when a colour variant does not have its own photo)</span>
                            </div>
                        )}

                        <div>
                            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Specification / Key Highlights</label>
                            <textarea
                                rows={2}
                                value={editing.specSummary || ''}
                                onChange={e => setEditing({ ...editing, specSummary: e.target.value })}
                                className="w-full p-2.5 border rounded-lg text-xs"
                                placeholder="e.g. 1158cc V4 Granturismo, Skyhook suspension, Radar cruise..."
                            />
                        </div>

                        {/* Colour Variants */}
                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                            <div className="flex items-center justify-between">
                                <h4 className="text-xs font-black uppercase text-slate-700 flex items-center gap-1.5">
                                    <Palette size={14} className="text-indigo-600" /> Colour Variants &amp; Photos ({editing.colourVariants.length})
                                </h4>
                                <button
                                    type="button"
                                    onClick={handleAddVariant}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700 cursor-pointer"
                                >
                                    <Plus size={13} /> Add Colour
                                </button>
                            </div>
                            {editing.colourVariants.length === 0 ? (
                                <p className="text-xs text-slate-500 italic">No colour variants yet. Add factory colours and their photos so stock cards match automatically.</p>
                            ) : (
                                <div className="space-y-2">
                                    {editing.colourVariants.map(v => (
                                        <div key={v.id} className="flex flex-wrap items-center gap-2 bg-white p-2.5 rounded-lg border border-slate-200">
                                            <input
                                                type="color"
                                                value={v.hexColor || getColourHexFromName(v.colourName)}
                                                onChange={e =>
                                                    setEditing({
                                                        ...editing,
                                                        colourVariants: editing.colourVariants.map(x =>
                                                            x.id === v.id ? { ...x, hexColor: e.target.value } : x
                                                        ),
                                                    })
                                                }
                                                className="h-8 w-8 rounded border cursor-pointer"
                                                title="Swatch colour"
                                            />
                                            <input
                                                value={v.colourName}
                                                onChange={e => {
                                                    const name = e.target.value;
                                                    setEditing({
                                                        ...editing,
                                                        colourVariants: editing.colourVariants.map(x =>
                                                            x.id === v.id ? { ...x, colourName: name, hexColor: getColourHexFromName(name) } : x
                                                        ),
                                                    });
                                                }}
                                                placeholder="Colour name (e.g. Ducati Red)"
                                                className="flex-1 min-w-[140px] p-1.5 border rounded text-xs font-semibold"
                                            />
                                            <input
                                                type="number"
                                                value={v.priceDelta ?? 0}
                                                onChange={e =>
                                                    setEditing({
                                                        ...editing,
                                                        colourVariants: editing.colourVariants.map(x =>
                                                            x.id === v.id ? { ...x, priceDelta: parseFloat(e.target.value) || 0 } : x
                                                        ),
                                                    })
                                                }
                                                placeholder="+£"
                                                className="w-24 p-1.5 border rounded text-xs"
                                                title="Colour surcharge (£)"
                                            />
                                            {v.imageUrl && (
                                                <img src={v.imageUrl} alt={v.colourName} className="h-8 w-12 object-cover rounded border" />
                                            )}
                                            <label className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded text-xs font-bold hover:bg-indigo-100 cursor-pointer">
                                                {uploadingTarget === v.id ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                                                <span>{v.imageUrl ? 'Change' : 'Photo'}</span>
                                                <input type="file" accept="image/*" className="hidden" onChange={e => handleUploadVariantPhoto(v.id, e)} />
                                            </label>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setEditing({
                                                        ...editing,
                                                        colourVariants: editing.colourVariants.filter(x => x.id !== v.id),
                                                    })
                                                }
                                                className="p-1.5 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Factory / Dealer Options */}
                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                            <div className="flex items-center justify-between">
                                <h4 className="text-xs font-black uppercase text-slate-700 flex items-center gap-1.5">
                                    <Tag size={14} className="text-emerald-600" /> Factory &amp; Dealer Options ({(editing.options || []).length})
                                </h4>
                                <button
                                    type="button"
                                    onClick={handleAddOption}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                                >
                                    <Plus size={13} /> Add Option
                                </button>
                            </div>
                            {(editing.options || []).map(opt => (
                                <div key={opt.id} className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-lg border border-slate-200">
                                    <input
                                        value={opt.name}
                                        onChange={e =>
                                            setEditing({
                                                ...editing,
                                                options: (editing.options || []).map(x =>
                                                    x.id === opt.id ? { ...x, name: e.target.value } : x
                                                ),
                                            })
                                        }
                                        placeholder="Option name (e.g. Akrapovic Exhaust / Heated Grips)"
                                        className="flex-1 min-w-[180px] p-1.5 border rounded text-xs"
                                    />
                                    <select
                                        value={opt.category || 'Dealer Accessory'}
                                        onChange={e =>
                                            setEditing({
                                                ...editing,
                                                options: (editing.options || []).map(x =>
                                                    x.id === opt.id ? { ...x, category: e.target.value as any } : x
                                                ),
                                            })
                                        }
                                        className="p-1.5 border rounded text-xs bg-white"
                                    >
                                        <option value="Factory Option">Factory Option</option>
                                        <option value="Dealer Accessory">Dealer Accessory</option>
                                        <option value="Warranty / Pack">Warranty / Pack</option>
                                    </select>
                                    <input
                                        type="number"
                                        value={opt.price}
                                        onChange={e =>
                                            setEditing({
                                                ...editing,
                                                options: (editing.options || []).map(x =>
                                                    x.id === opt.id ? { ...x, price: parseFloat(e.target.value) || 0 } : x
                                                ),
                                            })
                                        }
                                        placeholder="Price (£)"
                                        className="w-24 p-1.5 border rounded text-xs font-bold"
                                    />
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setEditing({
                                                ...editing,
                                                options: (editing.options || []).filter(x => x.id !== opt.id),
                                            })
                                        }
                                        className="p-1.5 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            ))}
                        </div>

                        <div className="flex justify-end gap-2 pt-3 border-t">
                            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 bg-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-pointer">
                                Cancel
                            </button>
                            <button type="submit" disabled={isSaving} className="inline-flex items-center gap-1.5 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50">
                                <Save size={14} /> {isSaving ? 'Saving...' : 'Save Model'}
                            </button>
                        </div>
                    </form>
                ) : (
                    <div className="flex-1 overflow-y-auto p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2">
                                <input
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                    placeholder="Search make or model..."
                                    className="p-2 border rounded-xl text-xs w-60"
                                />
                                <select
                                    value={categoryFilter}
                                    onChange={e => setCategoryFilter(e.target.value as any)}
                                    className="p-2 border rounded-xl text-xs font-bold bg-white"
                                >
                                    <option value="all">All Models</option>
                                    <option value="motorcycle">Motorcycles</option>
                                    <option value="car">Cars</option>
                                </select>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleExportCsv}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                                    title="Export catalogue & prices as editable CSV template"
                                >
                                    <Download size={14} /> Export CSV
                                </button>
                                <label
                                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-indigo-300 hover:bg-indigo-50 text-indigo-700 rounded-xl text-xs font-bold cursor-pointer"
                                    title="Upload an updated monthly CSV price list"
                                >
                                    <FileSpreadsheet size={14} /> Import CSV
                                    <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleImportCsv} />
                                </label>
                                <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={handleImportNorton}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                                    title="Load all 5 Norton 2026 models & 23 factory colours from the dealer price list"
                                >
                                    <Bike size={15} /> Import Norton 2026 Range
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setEditing(createEmptyModel(categoryFilter === 'car' ? 'car' : 'motorcycle', entity?.id))}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                                >
                                    <Plus size={15} /> Add Catalogue Model
                                </button>
                            </div>
                        </div>

                        {filtered.length === 0 ? (
                            <div className="p-10 text-center bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200 text-slate-500 text-sm">
                                No models in the Sales Catalogue yet. Click <strong>Add Catalogue Model</strong> to add your motorcycle or car range with prices, colour photos, and options.
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {filtered.map(item => {
                                    const previewImg = item.colourVariants.find(v => v.imageUrl)?.imageUrl || item.defaultImageUrl;
                                    return (
                                        <div key={item.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs flex flex-col">
                                            <div className="h-44 bg-gradient-to-b from-slate-50 to-slate-100 relative flex items-center justify-center overflow-hidden border-b border-slate-100">
                                                {previewImg ? (
                                                    <img src={previewImg} alt={`${item.make} ${item.model}`} className="w-full h-full object-contain p-2" />
                                                ) : item.assetCategory === 'motorcycle' ? (
                                                    <Bike size={48} className="text-slate-300" />
                                                ) : (
                                                    <Car size={48} className="text-slate-300" />
                                                )}
                                                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-slate-900/80 text-white">
                                                    {item.assetCategory}
                                                </span>
                                            </div>
                                            <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                                                <div>
                                                    <h4 className="font-black text-slate-900 text-sm">
                                                        {item.year ? `${item.year} ` : ''}{item.make} {item.model}
                                                    </h4>
                                                    <div className="text-base font-black text-indigo-700 mt-0.5">
                                                        {formatCurrency(item.baseListPrice)}
                                                        {item.otrCharges ? <span className="text-[11px] font-semibold text-slate-500"> (+{formatCurrency(item.otrCharges)} OTR)</span> : null}
                                                    </div>
                                                    {item.colourVariants.length > 0 && (
                                                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                                            {item.colourVariants.map(v => (
                                                                <span key={v.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-semibold text-slate-700">
                                                                    <span className="w-2.5 h-2.5 rounded-full border border-slate-300" style={{ backgroundColor: v.hexColor || getColourHexFromName(v.colourName) }} />
                                                                    {v.colourName || 'Colour'}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                                                    <span className="text-slate-400 font-semibold">{(item.options || []).length} options</span>
                                                    <div className="flex items-center gap-1">
                                                        <button type="button" onClick={() => setEditing(item)} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer" title="Edit">
                                                            <Edit size={14} />
                                                        </button>
                                                        <button type="button" onClick={() => handleDelete(item)} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer" title="Delete">
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};
