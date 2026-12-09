import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { storage } from '../config/firebaseConfig';
import { getItem, setItem } from '../db';
import { sendOutboundEmail } from './emailService';
import { BusinessEntity, Prospect, SalesBrochure } from '../../types';

const BROCHURES_STORAGE_KEY = 'brooks_sales_brochures';
const MAX_INLINE_ATTACHMENT_BYTES = 4 * 1024 * 1024; // 4 MB per attachment

export const getSalesBrochures = async (): Promise<SalesBrochure[]> => {
    try {
        const list = await getItem<SalesBrochure[]>(BROCHURES_STORAGE_KEY);
        return Array.isArray(list) ? list : [];
    } catch (err) {
        console.error('Failed to load sales brochures:', err);
        return [];
    }
};

export const saveSalesBrochures = async (brochures: SalesBrochure[]): Promise<void> => {
    await setItem(BROCHURES_STORAGE_KEY, brochures);
};

export const uploadSalesBrochure = async (params: {
    file: File;
    title: string;
    make?: string;
    model?: string;
    assetCategory: 'car' | 'motorcycle' | 'both';
    entityId?: string;
    description?: string;
    uploadedByUserId?: string;
}): Promise<SalesBrochure> => {
    const id = `brochure_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `sales-brochures/${id}_${safeName}`;
    const storageRef = ref(storage, storagePath);

    await uploadBytes(storageRef, params.file, {
        contentType: params.file.type || 'application/pdf',
    });
    const downloadUrl = await getDownloadURL(storageRef);

    const record: SalesBrochure = {
        id,
        title: params.title.trim() || params.file.name,
        make: params.make?.trim() || undefined,
        model: params.model?.trim() || undefined,
        assetCategory: params.assetCategory,
        entityId: params.entityId && params.entityId !== 'all' ? params.entityId : undefined,
        fileName: params.file.name,
        mimeType: params.file.type || 'application/pdf',
        fileSizeBytes: params.file.size,
        downloadUrl,
        storagePath,
        description: params.description?.trim() || undefined,
        createdAt: new Date().toISOString(),
        uploadedByUserId: params.uploadedByUserId,
    };

    const existing = await getSalesBrochures();
    await saveSalesBrochures([record, ...existing]);
    return record;
};

export const deleteSalesBrochure = async (brochure: SalesBrochure): Promise<SalesBrochure[]> => {
    if (brochure.storagePath) {
        try {
            await deleteObject(ref(storage, brochure.storagePath));
        } catch (err) {
            console.warn('Could not delete brochure file from storage (may already be removed):', err);
        }
    }
    const existing = await getSalesBrochures();
    const next = existing.filter(b => b.id !== brochure.id);
    await saveSalesBrochures(next);
    return next;
};

const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
            const res = String(reader.result || '');
            const base64 = res.includes(',') ? res.split(',')[1] : res;
            resolve(base64);
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });

export const sendBrochureEmailToProspect = async (params: {
    prospect: Prospect;
    brochures: SalesBrochure[];
    subject?: string;
    customMessage?: string;
    entity?: BusinessEntity | null;
    attachSmallFiles?: boolean;
}): Promise<{ attachedCount: number }> => {
    const { prospect, brochures, subject, customMessage, entity, attachSmallFiles = true } = params;
    if (!prospect.email) {
        throw new Error('Prospect does not have an email address.');
    }
    if (brochures.length === 0) {
        throw new Error('Please select at least one brochure to send.');
    }

    const companyName = entity?.name || 'Brookspeed';
    const fromEmail = entity?.email || 'info@brookspeed.com';
    const companyPhone = entity?.phone || '';

    const brochureCardsHtml = brochures
        .map(b => `
            <div style="border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin:10px 0;background:#f8fafc;">
                <div style="font-weight:700;font-size:15px;color:#0f172a;">${b.title}</div>
                ${b.make || b.model ? `<div style="font-size:12px;color:#475569;margin-top:2px;">${[b.make, b.model].filter(Boolean).join(' ')}</div>` : ''}
                ${b.description ? `<div style="font-size:13px;color:#334155;margin-top:6px;">${b.description}</div>` : ''}
                <div style="margin-top:10px;">
                    <a href="${b.downloadUrl}" target="_blank" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:8px 14px;border-radius:8px;">
                        Download / View Brochure (${b.fileName})
                    </a>
                </div>
            </div>
        `)
        .join('');

    const messageHtml = (customMessage || `Thank you for your interest in ${prospect.desiredVehicle || 'our vehicles'}. Please find the requested brochure(s) and specification details below.`)
        .split('\n')
        .map(line => `<p style="margin:0 0 10px 0;">${line || '&nbsp;'}</p>`)
        .join('');

    const htmlBody = `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:620px;margin:0 auto;color:#1e293b;line-height:1.5;">
            <div style="background:#0f172a;color:#ffffff;padding:20px 24px;border-radius:12px 12px 0 0;">
                <h2 style="margin:0;font-size:18px;">${companyName}</h2>
                <p style="margin:4px 0 0 0;font-size:12px;color:#cbd5e1;">Vehicle Sales &amp; Specifications</p>
            </div>
            <div style="padding:24px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 12px 12px;background:#ffffff;">
                <p style="margin:0 0 14px 0;">Dear ${prospect.name},</p>
                ${messageHtml}
                <div style="margin:18px 0;">
                    ${brochureCardsHtml}
                </div>
                <p style="margin:18px 0 0 0;font-size:13px;color:#475569;">
                    If you would like to arrange a viewing, test drive/ride, or discuss part-exchange options, simply reply to this email${companyPhone ? ` or call us on <strong>${companyPhone}</strong>` : ''}.
                </p>
                <p style="margin:14px 0 0 0;font-size:13px;">
                    Kind regards,<br/>
                    <strong>${companyName}</strong>
                </p>
            </div>
        </div>
    `;

    const attachments: { content: string; filename: string; type?: string }[] = [];
    if (attachSmallFiles) {
        for (const b of brochures) {
            if (b.fileSizeBytes > 0 && b.fileSizeBytes <= MAX_INLINE_ATTACHMENT_BYTES) {
                try {
                    const resp = await fetch(b.downloadUrl);
                    if (resp.ok) {
                        const blob = await resp.blob();
                        const base64 = await blobToBase64(blob);
                        attachments.push({
                            content: base64,
                            filename: b.fileName,
                            type: b.mimeType || 'application/pdf',
                        });
                    }
                } catch (err) {
                    console.warn(`Could not inline-attach ${b.fileName}; download link included in email.`, err);
                }
            }
        }
    }

    await sendOutboundEmail({
        to: prospect.email,
        fromName: companyName,
        fromEmail,
        subject: subject?.trim() || `${companyName}: ${brochures.map(b => b.title).join(', ')}`,
        body: htmlBody,
        attachments: attachments.length > 0 ? attachments : undefined,
    });

    return { attachedCount: attachments.length };
};
