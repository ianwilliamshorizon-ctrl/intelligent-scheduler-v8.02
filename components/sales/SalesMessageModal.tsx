import React, { useEffect, useState } from 'react';
import { X, MessageCircle, MessageSquare, Mail, Send, BookOpen, Check, Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { BusinessEntity, Prospect, SalesBrochure } from '../../types';
import { getSalesBrochures } from '../../core/services/salesBrochureService';
import { sendOutboundEmail } from '../../core/services/emailService';
import { appendTextUnsubscribeFooter } from '../../core/utils/gdprUtils';

export type SalesMessageChannel = 'whatsapp' | 'sms' | 'email';

interface SalesMessageModalProps {
    isOpen: boolean;
    onClose: () => void;
    prospect: Prospect | null;
    initialChannel?: SalesMessageChannel;
    entity?: BusinessEntity | null;
    onMessageLogged: (prospect: Prospect, channel: SalesMessageChannel, summary: string) => Promise<void> | void;
}

const normalizePhoneForWhatsApp = (raw?: string): string => {
    if (!raw) return '';
    let digits = raw.replace(/[^\d+]/g, '');
    if (digits.startsWith('+')) {
        digits = digits.slice(1);
    } else if (digits.startsWith('00')) {
        digits = digits.slice(2);
    } else if (digits.startsWith('0')) {
        digits = `44${digits.slice(1)}`;
    }
    return digits.replace(/\D/g, '');
};

export const SalesMessageModal: React.FC<SalesMessageModalProps> = ({
    isOpen,
    onClose,
    prospect,
    initialChannel = 'whatsapp',
    entity,
    onMessageLogged,
}) => {
    const [channel, setChannel] = useState<SalesMessageChannel>(initialChannel);
    const [subject, setSubject] = useState('');
    const [message, setMessage] = useState('');
    const [brochures, setBrochures] = useState<SalesBrochure[]>([]);
    const [selectedBrochureIds, setSelectedBrochureIds] = useState<string[]>([]);
    const [isSending, setIsSending] = useState(false);

    useEffect(() => {
        if (!isOpen || !prospect) return;
        setChannel(initialChannel);
        setSelectedBrochureIds([]);
        const company = entity?.name || 'Brookspeed';
        const vehicleText = prospect.desiredVehicle ? `the ${prospect.desiredVehicle}` : 'your vehicle enquiry';
        setSubject(`${company} — ${prospect.desiredVehicle || 'Sales Enquiry'}`);
        setMessage(
            `Hi ${prospect.name.split(' ')[0] || prospect.name},\n\nThank you for your interest in ${vehicleText} at ${company}. Please let me know if you have any questions or would like to arrange a viewing / test ${prospect.assetCategory === 'motorcycle' ? 'ride' : 'drive'}.\n\nKind regards,\n${company}`
        );

        let mounted = true;
        getSalesBrochures()
            .then(list => {
                if (mounted) setBrochures(list);
            })
            .catch(() => {});
        return () => {
            mounted = false;
        };
    }, [isOpen, prospect, initialChannel, entity]);

    if (!isOpen || !prospect) return null;

    const toggleBrochure = (id: string) => {
        setSelectedBrochureIds(prev =>
            prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
        );
    };

    const chosenBrochures = brochures.filter(b => selectedBrochureIds.includes(b.id));

    const buildBodyWithBrochures = (): string => {
        if (chosenBrochures.length === 0) return message.trim();
        const links = chosenBrochures
            .map(b => `• ${b.title}: ${b.downloadUrl}`)
            .join('\n');
        return `${message.trim()}\n\nBrochures & Spec Sheets:\n${links}`;
    };

    const handleSend = async () => {
        const finalBody = buildBodyWithBrochures();
        if (!finalBody) {
            toast.error('Please enter a message before sending.');
            return;
        }

        if (channel === 'whatsapp') {
            const waPhone = normalizePhoneForWhatsApp(prospect.phone);
            if (!waPhone) {
                toast.error('A valid phone number is required for WhatsApp.');
                return;
            }
            const textWithUnsub = appendTextUnsubscribeFooter(finalBody, entity?.email || 'info@brookspeed.com');
            const url = `https://wa.me/${waPhone}?text=${encodeURIComponent(textWithUnsub)}`;
            window.open(url, '_blank', 'noopener,noreferrer');
            await onMessageLogged(
                prospect,
                'whatsapp',
                `WhatsApp opened to ${prospect.phone}${chosenBrochures.length ? ` with ${chosenBrochures.length} brochure link(s)` : ''}: "${message.trim().slice(0, 80)}${message.trim().length > 80 ? '...' : ''}"`
            );
            toast.success(`WhatsApp opened for ${prospect.name}`);
            onClose();
            return;
        }

        if (channel === 'sms') {
            if (!prospect.phone?.trim()) {
                toast.error('A phone number is required for SMS.');
                return;
            }
            const smsPhone = prospect.phone.replace(/[^\d+]/g, '');
            const textWithUnsub = appendTextUnsubscribeFooter(finalBody, entity?.email || 'info@brookspeed.com');
            const smsUrl = `sms:${smsPhone}?body=${encodeURIComponent(textWithUnsub)}`;
            window.location.href = smsUrl;
            await onMessageLogged(
                prospect,
                'sms',
                `SMS drafted to ${prospect.phone}${chosenBrochures.length ? ` with ${chosenBrochures.length} brochure link(s)` : ''}: "${message.trim().slice(0, 80)}${message.trim().length > 80 ? '...' : ''}"`
            );
            toast.success(`SMS app opened for ${prospect.name}`);
            onClose();
            return;
        }

        // Email channel
        if (!prospect.email?.trim()) {
            toast.error('This prospect does not have an email address saved.');
            return;
        }
        setIsSending(true);
        try {
            const htmlBrochures = chosenBrochures.length
                ? `<div style="margin-top:16px;padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
                        <p style="margin:0 0 8px 0;font-weight:700;">Brochures &amp; Spec Sheets</p>
                        <ul style="margin:0;padding-left:18px;">
                            ${chosenBrochures.map(b => `<li><a href="${b.downloadUrl}" target="_blank">${b.title}</a></li>`).join('')}
                        </ul>
                   </div>`
                : '';

            await sendOutboundEmail({
                to: prospect.email,
                fromName: entity?.name || 'Brookspeed',
                fromEmail: entity?.email || 'info@brookspeed.com',
                subject: subject.trim() || `${entity?.name || 'Brookspeed'} — Sales Follow-up`,
                body: `<div style="font-family:sans-serif;line-height:1.5;color:#1e293b;">${message.trim().replace(/\n/g, '<br/>')}${htmlBrochures}</div>`,
            });
            await onMessageLogged(
                prospect,
                'email',
                `Email sent to ${prospect.email}${chosenBrochures.length ? ` with ${chosenBrochures.length} brochure link(s)` : ''}: "${subject.trim()}"`
            );
            toast.success(`Email sent to ${prospect.email}`);
            onClose();
        } catch (err: any) {
            toast.error(`Failed to send email: ${err?.message || 'Error'}`);
        } finally {
            setIsSending(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-fade-in">
                <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
                    <div>
                        <h3 className="text-base font-black">Message {prospect.name}</h3>
                        <p className="text-xs text-slate-300">
                            {prospect.phone || 'No phone'} • {prospect.email || 'No email'}
                        </p>
                    </div>
                    <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-slate-300 cursor-pointer">
                        <X size={18} />
                    </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-4">
                    {/* Channel Selector */}
                    <div className="grid grid-cols-3 gap-2">
                        <button
                            type="button"
                            onClick={() => setChannel('whatsapp')}
                            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                channel === 'whatsapp'
                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50'
                            }`}
                        >
                            <MessageCircle size={15} /> WhatsApp
                        </button>
                        <button
                            type="button"
                            onClick={() => setChannel('sms')}
                            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                channel === 'sms'
                                    ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-50'
                            }`}
                        >
                            <MessageSquare size={15} /> SMS
                        </button>
                        <button
                            type="button"
                            onClick={() => setChannel('email')}
                            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                channel === 'email'
                                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50'
                            }`}
                        >
                            <Mail size={15} /> Email
                        </button>
                    </div>

                    {channel === 'email' && (
                        <div>
                            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Subject</label>
                            <input
                                type="text"
                                value={subject}
                                onChange={e => setSubject(e.target.value)}
                                className="w-full p-2.5 border border-slate-300 rounded-xl text-xs font-semibold"
                                placeholder="Email subject"
                            />
                        </div>
                    )}

                    <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Message</label>
                        <textarea
                            rows={5}
                            value={message}
                            onChange={e => setMessage(e.target.value)}
                            className="w-full p-3 border border-slate-300 rounded-xl text-xs leading-relaxed"
                            placeholder="Write your message..."
                        />
                    </div>

                    {brochures.length > 0 && (
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black uppercase text-slate-600 flex items-center gap-1.5">
                                    <BookOpen size={13} className="text-indigo-600" />
                                    Include Brochure Link(s) ({selectedBrochureIds.length} selected)
                                </span>
                            </div>
                            <div className="max-h-32 overflow-y-auto space-y-1">
                                {brochures.map(b => {
                                    const selected = selectedBrochureIds.includes(b.id);
                                    return (
                                        <button
                                            key={b.id}
                                            type="button"
                                            onClick={() => toggleBrochure(b.id)}
                                            className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-2 cursor-pointer transition ${
                                                selected
                                                    ? 'bg-indigo-50 border-indigo-300 text-indigo-900 font-semibold'
                                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                                            }`}
                                        >
                                            <span className="truncate">{b.title}</span>
                                            {selected && <Check size={13} className="text-indigo-600 shrink-0" />}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>

                <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-xl cursor-pointer"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={isSending}
                        onClick={handleSend}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white rounded-xl shadow-xs cursor-pointer disabled:opacity-50 ${
                            channel === 'whatsapp'
                                ? 'bg-emerald-600 hover:bg-emerald-700'
                                : channel === 'sms'
                                    ? 'bg-sky-600 hover:bg-sky-700'
                                    : 'bg-indigo-600 hover:bg-indigo-700'
                        }`}
                    >
                        {isSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                        <span>
                            {channel === 'whatsapp'
                                ? 'Send via WhatsApp'
                                : channel === 'sms'
                                    ? 'Send via SMS'
                                    : 'Send Email'}
                        </span>
                    </button>
                </div>
            </div>
        </div>
    );
};
