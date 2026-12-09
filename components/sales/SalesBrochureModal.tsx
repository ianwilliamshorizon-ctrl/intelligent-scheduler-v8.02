import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    X,
    FileText,
    Upload,
    Send,
    Trash2,
    CheckSquare,
    Square,
    ExternalLink,
    Car,
    Bike,
    Loader2,
    Search,
    Plus
} from 'lucide-react';
import { toast } from 'react-toastify';
import { BusinessEntity, Prospect, SalesBrochure } from '../../types';
import {
    deleteSalesBrochure,
    getSalesBrochures,
    sendBrochureEmailToProspect,
    uploadSalesBrochure
} from '../../core/services/salesBrochureService';
import { useApp } from '../../core/state/AppContext';

interface SalesBrochureModalProps {
    isOpen: boolean;
    onClose: () => void;
    prospect?: Prospect | null;
    entity?: BusinessEntity | null;
    onBrochuresSent?: (prospect: Prospect, brochures: SalesBrochure[]) => Promise<void> | void;
}

const formatBytes = (bytes: number): string => {
    if (!bytes) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const SalesBrochureModal: React.FC<SalesBrochureModalProps> = ({
    isOpen,
    onClose,
    prospect,
    entity,
    onBrochuresSent,
}) => {
    const { currentUser } = useApp();
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [brochures, setBrochures] = useState<SalesBrochure[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [categoryFilter, setCategoryFilter] = useState<'all' | 'car' | 'motorcycle'>('all');
    const [selectedIds, setSelectedIds] = useState<string[]>([]);

    // Upload form state
    const [showUploadForm, setShowUploadForm] = useState(false);
    const [uploadTitle, setUploadTitle] = useState('');
    const [uploadMake, setUploadMake] = useState('');
    const [uploadModel, setUploadModel] = useState('');
    const [uploadCategory, setUploadCategory] = useState<'car' | 'motorcycle' | 'both'>('both');
    const [uploadDesc, setUploadDesc] = useState('');
    const [pendingFile, setPendingFile] = useState<File | null>(null);
    const [isUploading, setIsUploading] = useState(false);

    // Email compose state (when prospect is provided)
    const [emailSubject, setEmailSubject] = useState('');
    const [emailMessage, setEmailMessage] = useState('');
    const [isSending, setIsSending] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        let mounted = true;
        setIsLoading(true);
        getSalesBrochures()
            .then(list => {
                if (mounted) setBrochures(list);
            })
            .finally(() => {
                if (mounted) setIsLoading(false);
            });

        setSelectedIds([]);
        setShowUploadForm(false);
        setPendingFile(null);

        if (prospect) {
            setCategoryFilter(prospect.assetCategory || 'all');
            setUploadCategory(prospect.assetCategory || 'both');
            setEmailSubject(
                `${entity?.name || 'Brookspeed'} — ${prospect.desiredVehicle || 'Vehicle Brochure & Spec Sheet'}`
            );
            setEmailMessage(
                `Thank you for your interest in ${prospect.desiredVehicle || 'our vehicles'}.\n\nPlease find the brochure and specification sheet(s) attached / linked below.`
            );
        } else {
            setCategoryFilter('all');
        }
        return () => {
            mounted = false;
        };
    }, [isOpen, prospect, entity]);

    const filteredBrochures = useMemo(() => {
        const q = search.trim().toLowerCase();
        const desired = (prospect?.desiredVehicle || '').toLowerCase();
        return [...brochures]
            .filter(b => {
                if (categoryFilter !== 'all' && b.assetCategory !== 'both' && b.assetCategory !== categoryFilter) {
                    return false;
                }
                if (!q) return true;
                return [b.title, b.make, b.model, b.fileName, b.description]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase()
                    .includes(q);
            })
            .sort((a, b) => {
                if (!desired) return 0;
                const aMatch = [a.make, a.model, a.title].some(f => f && desired.includes(f.toLowerCase())) ? 1 : 0;
                const bMatch = [b.make, b.model, b.title].some(f => f && desired.includes(f.toLowerCase())) ? 1 : 0;
                return bMatch - aMatch;
            });
    }, [brochures, search, categoryFilter, prospect?.desiredVehicle]);

    if (!isOpen) return null;

    const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setPendingFile(file);
        if (!uploadTitle) {
            setUploadTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
        }
        setShowUploadForm(true);
        e.target.value = '';
    };

    const handleUploadSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!pendingFile) {
            toast.error('Please choose a PDF or document file first.');
            return;
        }
        setIsUploading(true);
        try {
            const created = await uploadSalesBrochure({
                file: pendingFile,
                title: uploadTitle || pendingFile.name,
                make: uploadMake,
                model: uploadModel,
                assetCategory: uploadCategory,
                entityId: entity?.id,
                description: uploadDesc,
                uploadedByUserId: currentUser?.id,
            });
            setBrochures(prev => [created, ...prev]);
            if (prospect) {
                setSelectedIds(prev => [...prev, created.id]);
            }
            setShowUploadForm(false);
            setPendingFile(null);
            setUploadTitle('');
            setUploadMake('');
            setUploadModel('');
            setUploadDesc('');
            toast.success(`Uploaded "${created.title}"`);
        } catch (err: any) {
            console.error('Upload brochure error:', err);
            toast.error(`Upload failed: ${err?.message || 'Unknown error'}`);
        } finally {
            setIsUploading(false);
        }
    };

    const handleDelete = async (brochure: SalesBrochure) => {
        if (!window.confirm(`Delete "${brochure.title}" from the brochure library?`)) return;
        try {
            const next = await deleteSalesBrochure(brochure);
            setBrochures(next);
            setSelectedIds(prev => prev.filter(id => id !== brochure.id));
            toast.info('Brochure removed');
        } catch (err) {
            toast.error('Failed to delete brochure');
        }
    };

    const toggleSelect = (id: string) => {
        setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    };

    const handleSend = async () => {
        if (!prospect) return;
        const chosen = brochures.filter(b => selectedIds.includes(b.id));
        if (chosen.length === 0) {
            toast.warning('Select at least one brochure to send.');
            return;
        }
        if (!prospect.email) {
            toast.error('This prospect does not have an email address saved.');
            return;
        }
        setIsSending(true);
        try {
            const { attachedCount } = await sendBrochureEmailToProspect({
                prospect,
                brochures: chosen,
                subject: emailSubject,
                customMessage: emailMessage,
                entity,
            });
            if (onBrochuresSent) {
                await onBrochuresSent(prospect, chosen);
            }
            toast.success(
                `Sent ${chosen.length} brochure(s) to ${prospect.email}${attachedCount > 0 ? ` (${attachedCount} PDF attached)` : ' (download links included)'}`
            );
            onClose();
        } catch (err: any) {
            console.error('Send brochure email error:', err);
            toast.error(`Failed to send email: ${err?.message || 'Unknown error'}`);
        } finally {
            setIsSending(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
                {/* Header */}
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                    <div>
                        <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                            <FileText size={20} className="text-indigo-600" />
                            {prospect ? `Send Brochure to ${prospect.name}` : 'Sales Brochures & Spec Sheets'}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            {prospect
                                ? `${prospect.email || 'No email on file'} • Interest: ${prospect.desiredVehicle || 'General'}`
                                : 'Upload and organize Car & Motorcycle brochures, spec sheets, and price lists.'}
                        </p>
                    </div>
                    <button type="button" onClick={onClose} className="p-2 rounded-full hover:bg-slate-200 text-slate-500">
                        <X size={18} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-5 overflow-y-auto flex-1 space-y-4">
                    {/* Toolbar: Search, Filter & Upload Button */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="relative flex-1 min-w-[200px]">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search brochures by make, model, title..."
                                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-xs"
                            />
                        </div>

                        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold">
                            {(['all', 'car', 'motorcycle'] as const).map(cat => (
                                <button
                                    key={cat}
                                    type="button"
                                    onClick={() => setCategoryFilter(cat)}
                                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                                        categoryFilter === cat ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
                                    }`}
                                >
                                    {cat === 'all' ? 'All' : cat === 'car' ? 'Cars' : 'Motorcycles'}
                                </button>
                            ))}
                        </div>

                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".pdf,image/*,.doc,.docx"
                            onChange={handleFilePicked}
                            className="hidden"
                        />
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                        >
                            <Upload size={14} />
                            <span>Upload Brochure</span>
                        </button>
                    </div>

                    {/* Upload Details Drawer */}
                    {showUploadForm && pendingFile && (
                        <form onSubmit={handleUploadSubmit} className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4 space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-black uppercase text-indigo-900">
                                    New File: {pendingFile.name} ({formatBytes(pendingFile.size)})
                                </span>
                                <button type="button" onClick={() => setShowUploadForm(false)} className="text-xs text-slate-500 hover:text-slate-800">
                                    Cancel
                                </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                                <input
                                    type="text"
                                    required
                                    value={uploadTitle}
                                    onChange={e => setUploadTitle(e.target.value)}
                                    placeholder="Brochure Title*"
                                    className="sm:col-span-2 p-2 border rounded-lg bg-white text-xs font-semibold"
                                />
                                <input
                                    type="text"
                                    value={uploadMake}
                                    onChange={e => setUploadMake(e.target.value)}
                                    placeholder="Make (e.g. Ducati / Porsche)"
                                    className="p-2 border rounded-lg bg-white text-xs"
                                />
                                <input
                                    type="text"
                                    value={uploadModel}
                                    onChange={e => setUploadModel(e.target.value)}
                                    placeholder="Model (e.g. Panigale V4)"
                                    className="p-2 border rounded-lg bg-white text-xs"
                                />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
                                <select
                                    value={uploadCategory}
                                    onChange={e => setUploadCategory(e.target.value as any)}
                                    className="p-2 border rounded-lg bg-white text-xs font-bold"
                                >
                                    <option value="car">Car Sales</option>
                                    <option value="motorcycle">Motorcycle Sales</option>
                                    <option value="both">Both Car &amp; Motorcycle</option>
                                </select>
                                <input
                                    type="text"
                                    value={uploadDesc}
                                    onChange={e => setUploadDesc(e.target.value)}
                                    placeholder="Short description (optional)..."
                                    className="sm:col-span-2 p-2 border rounded-lg bg-white text-xs"
                                />
                            </div>
                            <div className="flex justify-end">
                                <button
                                    type="submit"
                                    disabled={isUploading}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold disabled:opacity-60 cursor-pointer"
                                >
                                    {isUploading ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                                    <span>{isUploading ? 'Uploading...' : 'Save to Library'}</span>
                                </button>
                            </div>
                        </form>
                    )}

                    {/* Brochure List */}
                    {isLoading ? (
                        <div className="py-12 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
                            <Loader2 size={16} className="animate-spin" /> Loading brochures...
                        </div>
                    ) : filteredBrochures.length === 0 ? (
                        <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-xl text-slate-500 text-xs">
                            No brochures uploaded yet. Click <strong>Upload Brochure</strong> to add a PDF spec sheet or price list.
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {filteredBrochures.map(b => {
                                const isSelected = selectedIds.includes(b.id);
                                return (
                                    <div
                                        key={b.id}
                                        onClick={() => prospect && toggleSelect(b.id)}
                                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition ${
                                            prospect ? 'cursor-pointer' : ''
                                        } ${
                                            isSelected
                                                ? 'border-indigo-600 bg-indigo-50/60'
                                                : 'border-slate-200 hover:bg-slate-50'
                                        }`}
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            {prospect && (
                                                <div className={isSelected ? 'text-indigo-600' : 'text-slate-400'}>
                                                    {isSelected ? <CheckSquare size={18} /> : <Square size={18} />}
                                                </div>
                                            )}
                                            <div className="p-2 rounded-lg bg-slate-100 text-indigo-600 shrink-0">
                                                {b.assetCategory === 'motorcycle' ? <Bike size={18} /> : <Car size={18} />}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="font-bold text-slate-900 text-sm truncate">{b.title}</div>
                                                <div className="text-[11px] text-slate-500 truncate">
                                                    {[b.make, b.model].filter(Boolean).join(' ') || 'General'} • {b.fileName} ({formatBytes(b.fileSizeBytes)})
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
                                            <a
                                                href={b.downloadUrl}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                                                title="Open / Preview PDF"
                                            >
                                                <ExternalLink size={15} />
                                            </a>
                                            <button
                                                type="button"
                                                onClick={() => handleDelete(b)}
                                                className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                                title="Delete Brochure"
                                            >
                                                <Trash2 size={15} />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Email Compose Section when sending to Prospect */}
                    {prospect && (
                        <div className="pt-3 border-t border-slate-200 space-y-2.5">
                            <label className="block text-xs font-black uppercase tracking-wider text-slate-600">
                                Email Details ({selectedIds.length} selected)
                            </label>
                            <input
                                type="text"
                                value={emailSubject}
                                onChange={e => setEmailSubject(e.target.value)}
                                placeholder="Email Subject"
                                className="w-full p-2.5 border border-slate-200 rounded-xl text-xs font-semibold"
                            />
                            <textarea
                                rows={3}
                                value={emailMessage}
                                onChange={e => setEmailMessage(e.target.value)}
                                className="w-full p-2.5 border border-slate-200 rounded-xl text-xs"
                            />
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer"
                    >
                        Close
                    </button>
                    {prospect && (
                        <button
                            type="button"
                            onClick={handleSend}
                            disabled={isSending || selectedIds.length === 0 || !prospect.email}
                            className="inline-flex items-center gap-1.5 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                            {isSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                            <span>{isSending ? 'Sending...' : `Send Brochure (${selectedIds.length})`}</span>
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};
