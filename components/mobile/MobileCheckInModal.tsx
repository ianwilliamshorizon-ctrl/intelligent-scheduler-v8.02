import React, { useState, useRef, useEffect } from 'react';
import { toast } from 'react-toastify';
import { X, Camera, ImagePlus, CheckCircle2, Key, Gauge, Trash2, Loader2 } from 'lucide-react';
import { Job, Vehicle, Customer, CheckInPhoto } from '../../types';
import { saveImage } from '../../utils/imageStore';
import AsyncMedia from '../AsyncMedia';

interface MobileCheckInModalProps {
    job: Job;
    vehicle?: Vehicle;
    customer?: Customer;
    onClose: () => void;
    onSaveCheckIn: (updatedJob: Job) => Promise<void>;
}

interface LocalCheckInPhoto extends CheckInPhoto {
    file?: File;
    previewUrl?: string;
}

export const MobileCheckInModal: React.FC<MobileCheckInModalProps> = ({
    job,
    vehicle,
    customer,
    onClose,
    onSaveCheckIn,
}) => {
    const [keyNumber, setKeyNumber] = useState(
        job.keyNumber != null ? String(job.keyNumber) : ''
    );
    const [mileage, setMileage] = useState(
        job.mileage != null ? String(job.mileage) : ''
    );
    const [checkInNote, setCheckInNote] = useState('');
    const [photos, setPhotos] = useState<LocalCheckInPhoto[]>(() =>
        (job.checkInPhotos || []).map(p => ({ ...p }))
    );
    const [isSaving, setIsSaving] = useState(false);

    const cameraInputRef = useRef<HTMLInputElement>(null);
    const galleryInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        return () => {
            photos.forEach(p => {
                if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
            });
        };
    }, []);

    const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        const additions: LocalCheckInPhoto[] = Array.from(files).map((file, idx) => ({
            id: `checkin_${job.id}_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            notes: '',
            type: 'photo',
            file,
            previewUrl: URL.createObjectURL(file),
        }));

        setPhotos(prev => [...prev, ...additions]);
        e.target.value = '';
    };

    const handleRemovePhoto = (id: string) => {
        setPhotos(prev => {
            const target = prev.find(p => p.id === id);
            if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
            return prev.filter(p => p.id !== id);
        });
    };

    const handlePhotoNoteChange = (id: string, notes: string) => {
        setPhotos(prev => prev.map(p => (p.id === id ? { ...p, notes } : p)));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSaving) return;
        setIsSaving(true);

        try {
            const finalPhotos: CheckInPhoto[] = [];
            for (const photo of photos) {
                if (photo.file || photo.previewUrl) {
                    await saveImage(photo.id, photo.file || photo.previewUrl!);
                }
                finalPhotos.push({
                    id: photo.id,
                    notes: photo.notes || '',
                    type: photo.type || 'photo',
                });
            }

            const trimmedNote = checkInNote.trim();
            const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const noteLine = trimmedNote
                ? `[Mobile Check-In ${timestamp}] ${trimmedNote}`
                : '';

            const updatedJob: Job = {
                ...job,
                vehicleStatus: 'On Site',
                keyNumber: keyNumber.trim() || job.keyNumber,
                mileage: mileage.trim() ? parseInt(mileage.trim(), 10) : job.mileage,
                checkInPhotos: finalPhotos,
                notes: noteLine
                    ? (job.notes ? `${job.notes}\n${noteLine}` : noteLine)
                    : job.notes,
            };

            await onSaveCheckIn(updatedJob);
            onClose();
        } catch (err) {
            console.error('[MobileCheckInModal] Failed to save check-in:', err);
            toast.error('Failed to save check-in photos. Please try again.');
        } finally {
            setIsSaving(false);
        }
    };

    const reg = vehicle?.registration || job.vehicleRegistration || 'VEHICLE';
    const customerName = customer
        ? `${customer.forename || ''} ${customer.surname || ''}`.trim() || customer.companyName || 'Customer'
        : 'Customer';

    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-xs p-0 sm:p-4 overflow-y-auto">
            <div className="bg-slate-900 text-white w-full max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-800 overflow-hidden max-h-[92vh] flex flex-col">
                {/* Header */}
                <div className="bg-slate-950 px-4 py-3.5 border-b border-slate-800 flex items-center justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-black text-xs tracking-wider">
                                {reg}
                            </span>
                            <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                                Vehicle Check-In
                            </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1">
                            {vehicle ? `${vehicle.make} ${vehicle.model} • ` : ''}
                            {customerName} • Job #{job.id}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isSaving}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Form Body */}
                <form onSubmit={handleSubmit} className="p-4 space-y-4 overflow-y-auto flex-1">
                    {/* Key # & Mileage */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
                                Key Number
                            </label>
                            <div className="relative">
                                <Key size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                                <input
                                    type="text"
                                    value={keyNumber}
                                    onChange={(e) => setKeyNumber(e.target.value)}
                                    placeholder="e.g. 14"
                                    className="w-full pl-9 pr-3 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm font-bold text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
                                Mileage
                            </label>
                            <div className="relative">
                                <Gauge size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    value={mileage}
                                    onChange={(e) => setMileage(e.target.value)}
                                    placeholder="e.g. 42500"
                                    className="w-full pl-9 pr-3 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm font-bold text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Camera & Photo Capture */}
                    <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                Check-In Photos ({photos.length})
                            </label>
                            <span className="text-[10px] text-slate-500">
                                Attached directly to Job #{job.id}
                            </span>
                        </div>

                        {/* Hidden File Inputs */}
                        <input
                            ref={cameraInputRef}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            multiple
                            onChange={handleFilesSelected}
                            className="hidden"
                        />
                        <input
                            ref={galleryInputRef}
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={handleFilesSelected}
                            className="hidden"
                        />

                        <div className="grid grid-cols-2 gap-2.5">
                            <button
                                type="button"
                                onClick={() => cameraInputRef.current?.click()}
                                className="py-3 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 active:scale-[0.98] transition cursor-pointer"
                            >
                                <Camera size={16} />
                                <span>Take Photo</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => galleryInputRef.current?.click()}
                                className="py-3 px-3 rounded-xl bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-200 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 active:scale-[0.98] transition cursor-pointer"
                            >
                                <ImagePlus size={16} />
                                <span>From Library</span>
                            </button>
                        </div>

                        {/* Photo Thumbnails */}
                        {photos.length > 0 && (
                            <div className="grid grid-cols-2 gap-2.5 pt-1">
                                {photos.map(photo => (
                                    <div
                                        key={photo.id}
                                        className="bg-slate-800/90 border border-slate-700 rounded-xl overflow-hidden flex flex-col"
                                    >
                                        <div className="relative h-28 bg-slate-950">
                                            {photo.previewUrl ? (
                                                <img
                                                    src={photo.previewUrl}
                                                    alt="Check-in preview"
                                                    className="w-full h-full object-cover"
                                                />
                                            ) : (
                                                <AsyncMedia
                                                    imageId={photo.id}
                                                    type={photo.type}
                                                    alt="Check-in photo"
                                                    className="w-full h-full object-cover"
                                                />
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => handleRemovePhoto(photo.id)}
                                                className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-black/70 text-rose-400 hover:bg-rose-600 hover:text-white transition"
                                                title="Remove photo"
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                        <input
                                            type="text"
                                            value={photo.notes || ''}
                                            onChange={(e) => handlePhotoNoteChange(photo.id, e.target.value)}
                                            placeholder="Caption (e.g. OSF wheel)..."
                                            className="w-full px-2.5 py-1.5 bg-slate-900/70 text-[11px] text-white placeholder-slate-500 border-t border-slate-700 focus:outline-none"
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Optional Check-In Note */}
                    <div>
                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
                            Check-In Note (Optional)
                        </label>
                        <textarea
                            rows={2}
                            value={checkInNote}
                            onChange={(e) => setCheckInNote(e.target.value)}
                            placeholder="Any arrival condition notes or customer requests..."
                            className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                    </div>

                    {/* Submit */}
                    <div className="pt-2 flex gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isSaving}
                            className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold uppercase tracking-wider"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isSaving}
                            className="flex-1 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 active:scale-[0.98] transition disabled:opacity-60 cursor-pointer"
                        >
                            {isSaving ? (
                                <>
                                    <Loader2 size={15} className="animate-spin" />
                                    <span>Saving Check-In...</span>
                                </>
                            ) : (
                                <>
                                    <CheckCircle2 size={15} />
                                    <span>
                                        {job.vehicleStatus === 'On Site'
                                            ? 'Save Check-In Photos'
                                            : 'Complete Check-In (On Site)'}
                                    </span>
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};
