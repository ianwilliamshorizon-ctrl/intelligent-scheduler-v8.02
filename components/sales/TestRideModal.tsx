import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    X,
    Camera,
    Upload,
    ShieldCheck,
    Printer,
    Mail,
    CheckCircle2,
    AlertTriangle,
    KeyRound,
    Trash2,
    Loader2,
    Car,
    Bike,
    PenTool,
    RotateCcw
} from 'lucide-react';
import { toast } from 'react-toastify';
import { getImage } from '../../utils/imageStore';
import {
    BusinessEntity,
    Prospect,
    SaleVehicle,
    TestRideBooking,
    Vehicle
} from '../../types';
import {
    computeLicenceExpiryIso,
    purgeBookingLicenceMedia,
    uploadDrivingLicencePhoto,
    upsertTestRideBooking
} from '../../core/services/testRideService';
import { sendOutboundEmail } from '../../core/services/emailService';
import { formatCurrency } from '../../utils/formatUtils';

interface TestRideModalProps {
    isOpen: boolean;
    onClose: () => void;
    booking: TestRideBooking | null;
    prospect?: Prospect | null;
    entity?: BusinessEntity | null;
    defaultCategory?: 'car' | 'motorcycle';
    lockCategory?: boolean;
    initialDate?: string;
    initialTime?: string;
    saleVehicles: SaleVehicle[];
    vehicles: Vehicle[];
    onSaved: (bookings: TestRideBooking[], savedBooking: TestRideBooking) => void;
}

export const TestRideModal: React.FC<TestRideModalProps> = ({
    isOpen,
    onClose,
    booking,
    prospect,
    entity,
    defaultCategory = 'motorcycle',
    lockCategory = false,
    initialDate,
    initialTime,
    saleVehicles,
    vehicles,
    onSaved,
}) => {
    const vehiclesById = useMemo(() => new Map(vehicles.map(v => [v.id, v])), [vehicles]);

    const [form, setForm] = useState<TestRideBooking>(() => ({
        id: `tr_${Date.now()}`,
        entityId: entity?.id,
        assetCategory: defaultCategory,
        customerName: '',
        vehicleLabel: '',
        scheduledDate: new Date().toISOString().split('T')[0],
        scheduledTime: '10:00',
        durationMinutes: 45,
        status: 'Booked',
        insuranceExcessAmount: entity?.defaultTestDriveExcess || 1000,
        waiverAccepted: false,
        createdAt: new Date().toISOString(),
    }));

    const [isUploadingFront, setIsUploadingFront] = useState(false);
    const [isUploadingBack, setIsUploadingBack] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [isEmailing, setIsEmailing] = useState(false);
    const [entityLogoUrl, setEntityLogoUrl] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        if (entity?.logoImageId) {
            getImage(entity.logoImageId)
                .then((url) => {
                    if (!cancelled) setEntityLogoUrl(url || entity?.logoUrl || null);
                })
                .catch(() => {
                    if (!cancelled) setEntityLogoUrl(entity?.logoUrl || null);
                });
        } else {
            setEntityLogoUrl(entity?.logoUrl || null);
        }
        return () => { cancelled = true; };
    }, [entity?.logoImageId, entity?.logoUrl]);

    const frontInputRef = useRef<HTMLInputElement>(null);
    const backInputRef = useRef<HTMLInputElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const isDrawingRef = useRef(false);

    useEffect(() => {
        if (!isOpen) return;
        if (booking) {
            setForm({ ...booking });
        } else {
            const linkedSale = prospect?.linkedSaleVehicleId
                ? saleVehicles.find(sv => sv.id === prospect.linkedSaleVehicleId)
                : undefined;
            const linkedVeh = linkedSale?.vehicleId ? vehiclesById.get(linkedSale.vehicleId) : undefined;
            const cat = prospect?.assetCategory || defaultCategory;

            setForm({
                id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                entityId: prospect?.entityId || entity?.id,
                assetCategory: cat,
                leadId: prospect?.id,
                customerId: prospect?.customerId || undefined,
                customerName: prospect?.name || '',
                customerPhone: prospect?.phone || '',
                customerEmail: prospect?.email || '',
                saleVehicleId: linkedSale?.id,
                vehicleLabel: linkedVeh
                    ? `${linkedVeh.make} ${linkedVeh.model}`
                    : (prospect?.desiredVehicle || ''),
                registration: linkedVeh?.registration || linkedSale?.registration || '',
                vin: linkedVeh?.vin || linkedSale?.vin || '',
                keyNumber: linkedSale?.keyNumber,
                scheduledDate: initialDate || new Date().toISOString().split('T')[0],
                scheduledTime: initialTime || '10:00',
                durationMinutes: 45,
                status: 'Booked',
                insuranceExcessAmount: linkedSale?.insuranceExcessAmount || entity?.defaultTestDriveExcess || 1000,
                waiverAccepted: false,
                createdAt: new Date().toISOString(),
            });
        }
    }, [isOpen, booking, prospect, entity, defaultCategory, initialDate, initialTime, saleVehicles, vehiclesById]);

    if (!isOpen) return null;

    const handleSelectSaleVehicle = (saleVehicleId: string) => {
        const sv = saleVehicles.find(x => x.id === saleVehicleId);
        const veh = sv?.vehicleId ? vehiclesById.get(sv.vehicleId) : undefined;
        setForm(prev => ({
            ...prev,
            saleVehicleId: saleVehicleId || undefined,
            vehicleLabel: veh ? `${veh.make} ${veh.model}` : (sv ? `${sv.make || ''} ${sv.model || ''}`.trim() : prev.vehicleLabel),
            registration: veh?.registration || sv?.registration || '',
            vin: veh?.vin || sv?.vin || '',
            keyNumber: sv?.keyNumber,
            insuranceExcessAmount: sv?.insuranceExcessAmount || prev.insuranceExcessAmount,
        }));
        if (sv) {
            const label = veh ? `${veh.make} ${veh.model}` : `${sv.make || ''} ${sv.model || ''}`.trim();
            toast.info(`Selected ${label}${sv.keyNumber ? ` (Key #${sv.keyNumber})` : ''}`);
        }
    };

    const handleLicenceUpload = async (side: 'front' | 'back', e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        e.target.value = '';
        if (side === 'front') setIsUploadingFront(true);
        else setIsUploadingBack(true);

        try {
            const { url, path } = await uploadDrivingLicencePhoto(form.id, side, file);
            setForm(prev => ({
                ...prev,
                ...(side === 'front'
                    ? { licenceFrontUrl: url, licenceFrontPath: path }
                    : { licenceBackUrl: url, licenceBackPath: path }),
                licenceMediaExpiresAt: prev.licenceMediaExpiresAt || computeLicenceExpiryIso(14),
                licencePurgedAt: undefined,
            }));
            toast.success(`Driving licence (${side}) uploaded securely`);
        } catch (err: any) {
            console.error('Licence upload failed:', err);
            toast.error(`Failed to upload ${side} licence photo: ${err?.message || 'Error'}`);
        } finally {
            if (side === 'front') setIsUploadingFront(false);
            else setIsUploadingBack(false);
        }
    };

    // Signature Canvas Handlers
    const getCanvasPos = (e: React.MouseEvent | React.TouchEvent) => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
        const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
        return {
            x: ((clientX - rect.left) * canvas.width) / rect.width,
            y: ((clientY - rect.top) * canvas.height) / rect.height,
        };
    };

    const startDraw = (e: React.MouseEvent | React.TouchEvent) => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        isDrawingRef.current = true;
        const { x, y } = getCanvasPos(e);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#0f172a';
    };

    const draw = (e: React.MouseEvent | React.TouchEvent) => {
        if (!isDrawingRef.current) return;
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        const { x, y } = getCanvasPos(e);
        ctx.lineTo(x, y);
        ctx.stroke();
    };

    const endDraw = () => {
        if (!isDrawingRef.current) return;
        isDrawingRef.current = false;
        const canvas = canvasRef.current;
        if (canvas) {
            setForm(prev => ({
                ...prev,
                waiverSignatureDataUrl: canvas.toDataURL('image/png'),
                waiverSignedAt: new Date().toISOString(),
                waiverAccepted: true,
            }));
            toast.success('Customer e-signature captured');
        }
    };

    const clearSignature = () => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        setForm(prev => ({
            ...prev,
            waiverSignatureDataUrl: undefined,
            waiverSignedAt: undefined,
        }));
        toast.info('Signature cleared');
    };

    const buildContractHtml = (b: TestRideBooking) => {
        const company = entity?.name || 'Brookspeed';
        const activity = b.assetCategory === 'motorcycle' ? 'Motorcycle Test Ride' : 'Vehicle Test Drive';
        const waiverBlocks = entity?.testRideWaiverLayout?.blocks;
        const hasBlock = (type: string) => !waiverBlocks || waiverBlocks.length === 0 || waiverBlocks.some(blk => blk.type === type && blk.visible);
        const getBlock = (type: string) => waiverBlocks?.find(blk => blk.type === type);
        const excessBlock = getBlock('excess_liability');
        const termsBlock = getBlock('terms_signoff');
        const customTerms = termsBlock?.settings?.customTermsText || entity?.testDriveWaiverTerms;

        return `
            <!DOCTYPE html>
            <html>
            <head>
                <title>${activity} Liability &amp; Waiver Contract - ${b.customerName}</title>
                <style>
                    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 32px; color: #1e293b; max-width: 780px; margin: 0 auto; line-height: 1.5; }
                    h1 { margin: 0 0 4px 0; font-size: 20px; color: #0f172a; }
                    .sub { color: #64748b; font-size: 13px; margin-bottom: 20px; }
                    .box { border: 1px solid #cbd5e1; border-radius: 10px; padding: 16px; margin-bottom: 16px; background: #f8fafc; }
                    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 13px; }
                    .terms { font-size: 12px; color: #334155; }
                    .terms li { margin-bottom: 6px; }
                    .excess { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; padding: 12px; border-radius: 8px; font-weight: 700; font-size: 13px; margin: 14px 0; }
                    .sig-box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; background: #fff; margin-top: 14px; }
                </style>
            </head>
            <body>
                ${hasBlock('header_logo') ? `
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:14px;margin-bottom:16px;gap:16px;">
                        <div style="display:flex;align-items:flex-start;gap:14px;">
                            ${entityLogoUrl ? `<img src="${entityLogoUrl}" alt="${company}" style="max-height:56px;max-width:160px;object-fit:contain;" />` : ''}
                            <div>
                                <div style="font-size:20px;font-weight:900;text-transform:uppercase;letter-spacing:-0.02em;color:#0f172a;">${company}</div>
                                <div style="font-size:11px;color:#475569;margin-top:2px;">
                                    ${[entity?.addressLine1, entity?.addressLine2, entity?.city, entity?.postcode].filter(Boolean).join(', ')}
                                </div>
                                <div style="font-size:11px;color:#475569;margin-top:2px;">
                                    ${[
                                        entity?.phone ? `Tel: ${entity.phone}` : '',
                                        entity?.email ? `Email: ${entity.email}` : '',
                                        entity?.vatNumber ? `VAT: ${entity.vatNumber}` : ''
                                    ].filter(Boolean).join(' • ')}
                                </div>
                            </div>
                        </div>
                        <div style="text-align:right;">
                            <div style="font-size:15px;font-weight:800;text-transform:uppercase;color:#4338ca;">${activity} Agreement</div>
                            <div style="font-size:11px;color:#64748b;">Damage Waiver &amp; Liability</div>
                        </div>
                    </div>
                ` : ''}
                ${hasBlock('document_meta') ? `<div class="sub">Contract Ref: ${b.id} • Date: ${b.scheduledDate} at ${b.scheduledTime}</div>` : ''}

                <div class="box">
                    <div class="grid">
                        ${hasBlock('customer_details') ? `<div><strong>Driver / Rider:</strong> ${b.customerName}</div><div><strong>Phone / Email:</strong> ${b.customerPhone || '—'} / ${b.customerEmail || '—'}</div>` : ''}
                        ${hasBlock('vehicle_details') ? `<div><strong>Vehicle:</strong> ${b.vehicleLabel || '—'}</div><div><strong>Reg / VIN:</strong> ${b.registration || 'UNREGISTERED'} ${b.vin ? `(${b.vin})` : ''}</div><div><strong>Key Number:</strong> ${b.keyNumber ? `#${b.keyNumber}` : '—'}</div>` : ''}
                        ${hasBlock('driver_licence') ? `<div><strong>Licence Verified:</strong> ${b.licenceNumber || 'Photocard captured'} ${b.dvlaCheckCode ? `(DVLA: ${b.dvlaCheckCode})` : ''}</div><div><strong>Mileage Out / In:</strong> ${b.mileageOut ?? '—'} / ${b.mileageIn ?? '—'}</div>` : ''}
                    </div>
                </div>

                ${hasBlock('excess_liability') ? `
                <div class="excess">
                    ${excessBlock?.title || 'INSURANCE EXCESS & DAMAGE LIABILITY'}: ${excessBlock?.settings?.customNarrativeText
                        ? excessBlock.settings.customNarrativeText
                        : `By signing this agreement, you accept full financial liability for any accidental damage, theft, or loss up to the insurance excess of ${formatCurrency(b.insuranceExcessAmount)}, plus any repair fees not covered by insurance due to negligence or breach of terms.`}
                </div>
                ` : ''}

                ${hasBlock('terms_signoff') ? `
                    ${customTerms?.trim()
                        ? `<div class="terms" style="white-space:pre-line;margin-bottom:12px;">${customTerms}</div>`
                        : `<ol class="terms">
                            <li>I confirm I hold a full, valid UK/EU driving licence for the vehicle/motorcycle category being operated and have disclosed any endorsements or disqualifications.</li>
                            <li>I accept responsibility for all road traffic offences, speeding fines, parking charges, and congestion/toll fees incurred during the test period.</li>
                            <li>For motorcycles, I confirm I am wearing an approved safety helmet and appropriate protective riding gear.</li>
                            <li>I will return the vehicle by the agreed time in the same condition as handed over (notes: ${b.conditionNotesOut || 'Clean / undamaged'}).</li>
                            <li><strong>UK GDPR Notice:</strong> Driving licence photographs and DVLA check codes are held solely for insurance &amp; fraud verification and are automatically purged 14 days after return.</li>
                        </ol>`
                    }

                    ${termsBlock?.settings?.showCustomerSignature !== false ? `
                    <div class="sig-box">
                        <div style="font-size:12px;color:#475569;margin-bottom:6px;">
                            <strong>Customer Signature:</strong> ${b.waiverSignedAt ? `Signed digitally on ${new Date(b.waiverSignedAt).toLocaleString()}` : 'Not yet signed'}
                        </div>
                        ${b.waiverSignatureDataUrl ? `<img src="${b.waiverSignatureDataUrl}" style="max-height:90px;border-bottom:1px solid #94a3b8;" />` : '<div style="height:50px;border-bottom:1px solid #94a3b8;"></div>'}
                    </div>
                    ` : ''}
                ` : ''}
            </body>
            </html>
        `;
    };

    const handlePrintContract = () => {
        const win = window.open('', '_blank');
        if (!win) {
            toast.error('Popup blocked — please allow popups to print the contract.');
            return;
        }
        win.document.write(buildContractHtml(form));
        win.document.close();
        win.print();
        toast.success('Contract print view opened');
    };

    const handleEmailContract = async () => {
        if (!form.customerEmail) {
            toast.error('Customer email address is required to send the contract.');
            return;
        }
        setIsEmailing(true);
        try {
            await sendOutboundEmail({
                to: form.customerEmail,
                fromName: entity?.name || 'Brookspeed',
                fromEmail: entity?.email || 'info@brookspeed.com',
                subject: `${entity?.name || 'Brookspeed'} — ${form.assetCategory === 'motorcycle' ? 'Test Ride' : 'Test Drive'} Agreement & Waiver (${form.vehicleLabel})`,
                body: buildContractHtml(form),
            });
            toast.success(`Contract sent to ${form.customerEmail}`);
        } catch (err: any) {
            toast.error(`Failed to email contract: ${err?.message || 'Error'}`);
        } finally {
            setIsEmailing(false);
        }
    };

    const persist = async (nextForm: TestRideBooking, msg: string) => {
        if (!nextForm.customerName.trim() || !nextForm.vehicleLabel.trim()) {
            toast.error('Customer name and vehicle are required.');
            return;
        }
        setIsSaving(true);
        try {
            const list = await upsertTestRideBooking(nextForm);
            toast.success(msg);
            onSaved(list, nextForm);
            onClose();
        } catch (err: any) {
            toast.error(`Failed to save: ${err?.message || 'Error'}`);
        } finally {
            setIsSaving(false);
        }
    };

    const handleCheckOutKeys = async () => {
        if (!form.licenceFrontUrl || !form.licenceBackUrl) {
            if (!window.confirm('Driving licence front & back photos are not both uploaded yet. Continue check-out anyway?')) {
                return;
            }
        }
        if (!form.waiverAccepted && !form.waiverSignatureDataUrl) {
            toast.error('Customer must accept terms and sign the damage liability waiver before key handover.');
            return;
        }
        await persist(
            {
                ...form,
                status: 'Checked Out',
                checkedOutAt: new Date().toISOString(),
                licenceMediaExpiresAt: form.licenceMediaExpiresAt || computeLicenceExpiryIso(14),
            },
            'Checked out — keys handed over & waiver recorded'
        );
    };

    const handleCompleteReturn = async () => {
        await persist(
            {
                ...form,
                status: 'Returned',
                returnedAt: new Date().toISOString(),
                licenceMediaExpiresAt: computeLicenceExpiryIso(14),
            },
            'Vehicle returned — 14-day GDPR licence purge timer set'
        );
    };

    const handlePurgeNow = async () => {
        if (!window.confirm('Permanently delete the driving licence front/back images and DVLA code now?')) return;
        setIsSaving(true);
        try {
            const updated = await purgeBookingLicenceMedia(form);
            setForm(updated);
            toast.info('Driving licence images & DVLA code purged for GDPR compliance');
        } catch {
            toast.error('Failed to purge licence media');
        } finally {
            setIsSaving(false);
        }
    };

    const isBike = form.assetCategory === 'motorcycle';

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
                {/* Header */}
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-900 text-white">
                    <div>
                        <h3 className="text-lg font-black flex items-center gap-2">
                            {isBike ? <Bike size={20} className="text-amber-400" /> : <Car size={20} className="text-indigo-400" />}
                            <span>{isBike ? 'Test Ride Booking, Licence & Waiver' : 'Test Drive Booking, Licence & Waiver'}</span>
                        </h3>
                        <p className="text-xs text-slate-300 mt-0.5">
                            Status: <strong>{form.status}</strong> • Insurance Excess Liability: <strong>{formatCurrency(form.insuranceExcessAmount)}</strong>
                            {form.keyNumber ? <> • Key #: <strong>#{form.keyNumber}</strong></> : null}
                        </p>
                    </div>
                    <button type="button" onClick={onClose} className="p-2 rounded-full hover:bg-white/10 text-slate-300">
                        <X size={18} />
                    </button>
                </div>

                <div className="p-6 overflow-y-auto flex-1 space-y-6">
                    {/* 1. Rider/Driver & Vehicle Details */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                        <div>
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Type</label>
                            <select
                                value={form.assetCategory}
                                onChange={e => setForm(p => ({ ...p, assetCategory: e.target.value as any }))}
                                disabled={lockCategory}
                                className="w-full p-2 border rounded-lg bg-white text-xs font-bold disabled:bg-slate-100 disabled:text-slate-600"
                            >
                                <option value="motorcycle">Motorcycle Test Ride</option>
                                <option value="car">Car Test Drive</option>
                            </select>
                        </div>
                        <div className="md:col-span-2">
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Select Demo / Stock Vehicle</label>
                            <select
                                value={form.saleVehicleId || ''}
                                onChange={e => handleSelectSaleVehicle(e.target.value)}
                                className="w-full p-2 border rounded-lg bg-white text-xs font-semibold"
                            >
                                <option value="">-- Custom / Manual Entry --</option>
                                {saleVehicles
                                    .filter(sv => sv.status !== 'Sold')
                                    .map(sv => {
                                        const v = sv.vehicleId ? vehiclesById.get(sv.vehicleId) : undefined;
                                        return (
                                            <option key={sv.id} value={sv.id}>
                                                {v?.registration || sv.registration || (sv.keyNumber ? `KEY #${sv.keyNumber}` : 'UNREGISTERED')} — {v ? `${v.make} ${v.model}` : `${sv.make || ''} ${sv.model || ''}`} ({sv.stockClass || sv.saleType || 'Stock'}){sv.keyNumber && (v?.registration || sv.registration) ? ` [Key #${sv.keyNumber}]` : ''}
                                            </option>
                                        );
                                    })}
                            </select>
                        </div>

                        <div>
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Customer Name*</label>
                            <input
                                value={form.customerName}
                                onChange={e => setForm(p => ({ ...p, customerName: e.target.value }))}
                                className="w-full p-2 border rounded-lg bg-white text-xs font-semibold"
                                placeholder="Full name"
                            />
                        </div>
                        <div>
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Phone</label>
                            <input
                                value={form.customerPhone || ''}
                                onChange={e => setForm(p => ({ ...p, customerPhone: e.target.value }))}
                                className="w-full p-2 border rounded-lg bg-white text-xs"
                                placeholder="Mobile"
                            />
                        </div>
                        <div>
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Email (for contract)</label>
                            <input
                                type="email"
                                value={form.customerEmail || ''}
                                onChange={e => setForm(p => ({ ...p, customerEmail: e.target.value }))}
                                className="w-full p-2 border rounded-lg bg-white text-xs"
                                placeholder="customer@email.com"
                            />
                        </div>

                        <div>
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Vehicle Make &amp; Model*</label>
                            <input
                                value={form.vehicleLabel}
                                onChange={e => setForm(p => ({ ...p, vehicleLabel: e.target.value }))}
                                className="w-full p-2 border rounded-lg bg-white text-xs font-semibold"
                                placeholder="e.g. Ducati Multistrada V4"
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Registration / VIN</label>
                                <input
                                    value={form.registration || ''}
                                    onChange={e => setForm(p => ({ ...p, registration: e.target.value.toUpperCase() }))}
                                    className="w-full p-2 border rounded-lg bg-white text-xs font-mono uppercase"
                                    placeholder="Reg or Unreg"
                                />
                            </div>
                            <div>
                                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Key Number</label>
                                <input
                                    type="number"
                                    min="1"
                                    max="200"
                                    value={form.keyNumber ?? ''}
                                    onChange={e => setForm(p => ({ ...p, keyNumber: e.target.value ? parseInt(e.target.value, 10) : undefined }))}
                                    className="w-full p-2 border rounded-lg bg-white text-xs font-bold"
                                    placeholder="e.g. 14"
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Date</label>
                                <input
                                    type="date"
                                    value={form.scheduledDate}
                                    onChange={e => setForm(p => ({ ...p, scheduledDate: e.target.value }))}
                                    className="w-full p-2 border rounded-lg bg-white text-xs"
                                />
                            </div>
                            <div>
                                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Time</label>
                                <input
                                    type="time"
                                    value={form.scheduledTime}
                                    onChange={e => setForm(p => ({ ...p, scheduledTime: e.target.value }))}
                                    className="w-full p-2 border rounded-lg bg-white text-xs"
                                />
                            </div>
                        </div>
                    </div>

                    {/* 2. Driving Licence Front & Back + DVLA Verification */}
                    <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                                <ShieldCheck size={17} className="text-emerald-600" />
                                Driving Licence Capture (Front &amp; Back) &amp; DVLA Check
                            </h4>
                            {(form.licenceFrontUrl || form.licenceBackUrl) && (
                                <button
                                    type="button"
                                    onClick={handlePurgeNow}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold hover:bg-rose-100 cursor-pointer"
                                >
                                    <Trash2 size={12} /> Purge Licence Data Now (GDPR)
                                </button>
                            )}
                        </div>

                        {form.licencePurgedAt && (
                            <div className="text-xs bg-slate-100 text-slate-700 p-2.5 rounded-lg">
                                Driving licence images were purged for GDPR compliance on {new Date(form.licencePurgedAt).toLocaleString()}.
                            </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Licence Number</label>
                                <input
                                    value={form.licenceNumber || ''}
                                    onChange={e => setForm(p => ({ ...p, licenceNumber: e.target.value.toUpperCase() }))}
                                    placeholder="e.g. WILLI801234AB9CD"
                                    className="w-full p-2 border rounded-lg text-xs font-mono uppercase"
                                />
                            </div>
                            <div>
                                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">DVLA Share / Check Code</label>
                                <input
                                    value={form.dvlaCheckCode || ''}
                                    onChange={e => setForm(p => ({ ...p, dvlaCheckCode: e.target.value }))}
                                    placeholder="8-character DVLA code"
                                    className="w-full p-2 border rounded-lg text-xs font-mono"
                                />
                            </div>
                        </div>

                        <input ref={frontInputRef} type="file" accept="image/*" capture="environment" onChange={e => handleLicenceUpload('front', e)} className="hidden" />
                        <input ref={backInputRef} type="file" accept="image/*" capture="environment" onChange={e => handleLicenceUpload('back', e)} className="hidden" />

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {(['front', 'back'] as const).map(side => {
                                const url = side === 'front' ? form.licenceFrontUrl : form.licenceBackUrl;
                                const uploading = side === 'front' ? isUploadingFront : isUploadingBack;
                                const refObj = side === 'front' ? frontInputRef : backInputRef;
                                return (
                                    <div key={side} className="border-2 border-dashed border-slate-300 rounded-xl p-3 bg-slate-50 flex flex-col items-center justify-center gap-2 min-h-[140px]">
                                        {url ? (
                                            <>
                                                <img src={url} alt={`Licence ${side}`} className="max-h-28 rounded-lg object-contain border border-slate-200" />
                                                <button
                                                    type="button"
                                                    onClick={() => refObj.current?.click()}
                                                    className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                                                >
                                                    Retake {side === 'front' ? 'Front' : 'Back'}
                                                </button>
                                            </>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={uploading}
                                                onClick={() => refObj.current?.click()}
                                                className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-300 hover:bg-indigo-50 rounded-xl text-xs font-bold text-slate-700 shadow-2xs cursor-pointer"
                                            >
                                                {uploading ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} className="text-indigo-600" />}
                                                <span>{uploading ? 'Uploading...' : `Capture / Upload Licence ${side === 'front' ? 'Front' : 'Back'}`}</span>
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                        <p className="text-[11px] text-slate-500">
                            Stored in isolated encrypted compliance storage (<code>/compliance-ids/</code>) with automatic 14-day GDPR expiry after return.
                        </p>
                    </div>

                    {/* 3. Damage Liability Waiver & E-Signature Contract */}
                    <div className="border border-rose-200 bg-rose-50/30 rounded-xl p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-sm font-black text-rose-950 flex items-center gap-2">
                                <AlertTriangle size={17} className="text-rose-600" />
                                Damage Liability Waiver &amp; E-Signature Contract
                            </h4>
                            <div className="flex items-center gap-2">
                                <label className="text-xs font-bold text-slate-700">Excess / Damage Liability (£):</label>
                                <input
                                    type="number"
                                    value={form.insuranceExcessAmount}
                                    onChange={e => setForm(p => ({ ...p, insuranceExcessAmount: parseFloat(e.target.value) || 0 }))}
                                    className="w-24 p-1.5 border rounded-lg bg-white text-xs font-black text-rose-700"
                                />
                            </div>
                        </div>

                        <p className="text-xs text-slate-700 bg-white p-3 rounded-lg border border-rose-200 leading-relaxed">
                            By signing below, the customer confirms they hold a valid licence for this {isBike ? 'motorcycle' : 'vehicle'} and accepts financial liability up to the insurance excess of <strong>{formatCurrency(form.insuranceExcessAmount)}</strong> plus any uninsured damage, recovery, or traffic penalty fees incurred during the test period.
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label className="text-[10px] font-black uppercase text-slate-500 flex items-center gap-1">
                                        <PenTool size={11} /> Customer E-Signature
                                    </label>
                                    <button type="button" onClick={clearSignature} className="text-[11px] text-slate-500 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer">
                                        <RotateCcw size={11} /> Clear
                                    </button>
                                </div>
                                {form.waiverSignatureDataUrl ? (
                                    <div className="border border-emerald-300 bg-white rounded-xl p-2 flex flex-col items-center">
                                        <img src={form.waiverSignatureDataUrl} alt="Customer signature" className="h-24 object-contain" />
                                        <span className="text-[10px] text-emerald-700 font-bold">
                                            Signed {form.waiverSignedAt ? new Date(form.waiverSignedAt).toLocaleString() : ''}
                                        </span>
                                    </div>
                                ) : (
                                    <canvas
                                        ref={canvasRef}
                                        width={440}
                                        height={120}
                                        onMouseDown={startDraw}
                                        onMouseMove={draw}
                                        onMouseUp={endDraw}
                                        onMouseLeave={endDraw}
                                        onTouchStart={startDraw}
                                        onTouchMove={draw}
                                        onTouchEnd={endDraw}
                                        className="w-full h-28 bg-white border-2 border-slate-300 rounded-xl touch-none cursor-crosshair"
                                    />
                                )}
                                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 mt-2 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={form.waiverAccepted}
                                        onChange={e => setForm(p => ({ ...p, waiverAccepted: e.target.checked }))}
                                        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                                    />
                                    <span>Customer accepts liability &amp; excess terms</span>
                                </label>
                            </div>

                            {/* Handover & Return Mileage / Damage Assessment */}
                            <div className="space-y-2.5 bg-white p-3 rounded-xl border border-slate-200">
                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Mileage Out</label>
                                        <input
                                            type="number"
                                            value={form.mileageOut ?? ''}
                                            onChange={e => setForm(p => ({ ...p, mileageOut: e.target.value ? parseInt(e.target.value, 10) : undefined }))}
                                            className="w-full p-2 border rounded-lg text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Mileage In</label>
                                        <input
                                            type="number"
                                            value={form.mileageIn ?? ''}
                                            onChange={e => setForm(p => ({ ...p, mileageIn: e.target.value ? parseInt(e.target.value, 10) : undefined }))}
                                            className="w-full p-2 border rounded-lg text-xs"
                                        />
                                    </div>
                                </div>
                                <input
                                    value={form.conditionNotesOut || ''}
                                    onChange={e => setForm(p => ({ ...p, conditionNotesOut: e.target.value }))}
                                    placeholder="Pre-ride/drive walkaround condition notes..."
                                    className="w-full p-2 border rounded-lg text-xs"
                                />
                                {(form.status === 'Checked Out' || form.status === 'Returned') && (
                                    <div className="pt-1 border-t space-y-2">
                                        <label className="flex items-center gap-2 text-xs font-bold text-rose-700 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={Boolean(form.damageReportedOnReturn)}
                                                onChange={e => setForm(p => ({ ...p, damageReportedOnReturn: e.target.checked }))}
                                                className="h-4 w-4 rounded border-rose-300 text-rose-600"
                                            />
                                            <span>Damage / Incident Reported on Return</span>
                                        </label>
                                        {form.damageReportedOnReturn && (
                                            <div className="grid grid-cols-2 gap-2">
                                                <input
                                                    type="number"
                                                    value={form.damageFeeCharged ?? ''}
                                                    onChange={e => setForm(p => ({ ...p, damageFeeCharged: e.target.value ? parseFloat(e.target.value) : undefined }))}
                                                    placeholder="Damage / Excess Fee (£)"
                                                    className="p-2 border border-rose-300 rounded-lg text-xs font-bold text-rose-800"
                                                />
                                                <input
                                                    value={form.conditionNotesIn || ''}
                                                    onChange={e => setForm(p => ({ ...p, conditionNotesIn: e.target.value }))}
                                                    placeholder="Damage details..."
                                                    className="p-2 border border-rose-300 rounded-lg text-xs"
                                                />
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer Actions */}
                <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={handlePrintContract}
                            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl text-xs font-bold text-slate-700 cursor-pointer"
                        >
                            <Printer size={14} /> Print Contract
                        </button>
                        <button
                            type="button"
                            disabled={isEmailing}
                            onClick={handleEmailContract}
                            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-indigo-200 hover:bg-indigo-50 rounded-xl text-xs font-bold text-indigo-700 disabled:opacity-50 cursor-pointer"
                        >
                            {isEmailing ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />} Email Contract
                        </button>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => persist(form, 'Test booking saved')}
                            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                        >
                            Save Booking
                        </button>
                        {form.status === 'Booked' && (
                            <button
                                type="button"
                                disabled={isSaving}
                                onClick={handleCheckOutKeys}
                                className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                            >
                                <KeyRound size={14} /> Check Out Keys &amp; Start
                            </button>
                        )}
                        {form.status === 'Checked Out' && (
                            <button
                                type="button"
                                disabled={isSaving}
                                onClick={handleCompleteReturn}
                                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                            >
                                <CheckCircle2 size={14} /> Complete Return Check-In
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
