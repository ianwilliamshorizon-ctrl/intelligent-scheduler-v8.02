import React, { useState, useMemo } from 'react';
import { toast } from 'react-toastify';
import {
    Send, Sparkles, Calendar, Image as ImageIcon, Upload, Trash2,
    Loader2, Check, Eye, Palette, Lightbulb, Plus, X
} from 'lucide-react';
import FormModal from './FormModal';
import { formatDate } from '../core/utils/dateUtils';
import { generateContent } from '../core/services/geminiService';

export interface MarketingCampaignCreative {
    emailSubject: string;
    htmlBody: string;
}

interface CreateMarketingReminderModalProps {
    isOpen: boolean;
    onClose: () => void;
    onCreate: (eventName: string, eventDate: string, creative?: MarketingCampaignCreative) => void;
}

interface CampaignIdea {
    title: string;
    angle: string;
    offerBadge: string;
    subject: string;
    headline: string;
    subheadline: string;
    bodyText: string;
    bullets: string[];
    ctaText: string;
}

type FlyerThemeKey = 'indigo' | 'crimson' | 'emerald' | 'amber' | 'slate';

const FLYER_THEMES: Record<FlyerThemeKey, { label: string; headerBg: string; accent: string; badgeBg: string; badgeText: string; btnBg: string }> = {
    indigo: { label: 'Brookspeed Indigo', headerBg: '#1e1b4b', accent: '#4f46e5', badgeBg: '#eef2ff', badgeText: '#3730a3', btnBg: '#4f46e5' },
    crimson: { label: 'Motorsport Red', headerBg: '#450a0a', accent: '#dc2626', badgeBg: '#fef2f2', badgeText: '#991b1b', btnBg: '#dc2626' },
    emerald: { label: 'Workshop Emerald', headerBg: '#022c22', accent: '#059669', badgeBg: '#ecfdf5', badgeText: '#065f46', btnBg: '#059669' },
    amber: { label: 'Classic Gold', headerBg: '#451a03', accent: '#d97706', badgeBg: '#fffbeb', badgeText: '#92400e', btnBg: '#d97706' },
    slate: { label: 'Executive Slate', headerBg: '#0f172a', accent: '#334155', badgeBg: '#f1f5f9', badgeText: '#1e293b', btnBg: '#0f172a' },
};

const QUICK_IDEA_PROMPTS = [
    'Winter Safety & Battery Health Check Campaign',
    'Spring Track & Performance Preparation Offer',
    'Air Conditioning Regas & Sanitise Special',
    'MOT & Annual Service Bundle Discount',
    'Brake Fluid Flush & Pad Inspection Offer',
];

const escapeHtml = (str: string): string =>
    String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

export const personalizeFlyerHtml = (html: string, customerName: string): string =>
    (html || '').replace(/\{\{customerName\}\}/g, escapeHtml(customerName || 'Valued Customer'));

export const buildMarketingFlyerHtml = (params: {
    themeKey: FlyerThemeKey;
    eventName: string;
    eventDate: string;
    offerBadge: string;
    headline: string;
    subheadline: string;
    bodyText: string;
    bullets: string[];
    ctaText: string;
    ctaUrl: string;
    heroImageUrl: string;
}): string => {
    const theme = FLYER_THEMES[params.themeKey] || FLYER_THEMES.indigo;
    const formattedDate = params.eventDate
        ? new Date(params.eventDate + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
        : '';
    const bulletsHtml = (params.bullets || [])
        .map(b => b.trim())
        .filter(Boolean)
        .map(b => `<li style="margin:0 0 8px 0;padding-left:4px;color:#334155;font-size:14px;line-height:1.5;">${escapeHtml(b)}</li>`)
        .join('');

    const safeImg = (params.heroImageUrl || '').trim();
    const heroImgHtml = safeImg
        ? `<div style="width:100%;background:#0f172a;"><img src="${escapeHtml(safeImg)}" alt="${escapeHtml(params.headline || params.eventName)}" style="display:block;width:100%;max-height:280px;object-fit:cover;border:0;" /></div>`
        : '';

    const badgeHtml = params.offerBadge.trim()
        ? `<div style="display:inline-block;background:${theme.badgeBg};color:${theme.badgeText};font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;padding:6px 12px;border-radius:999px;margin-bottom:14px;">${escapeHtml(params.offerBadge.trim())}</div>`
        : '';

    const bodyParagraphs = escapeHtml(params.bodyText || '')
        .split(/\n+/)
        .filter(Boolean)
        .map(p => `<p style="margin:0 0 12px 0;color:#475569;font-size:15px;line-height:1.6;">${p}</p>`)
        .join('');

    const ctaHref = (params.ctaUrl || '').trim() || 'mailto:info@brookspeed.com';

    return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 10px 25px rgba(15,23,42,0.08);">
          <tr>
            <td style="background-color:${theme.headerBg};padding:20px 28px;color:#ffffff;">
              <div style="font-size:11px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;opacity:0.8;">BROOKSPEED</div>
              <div style="font-size:18px;font-weight:800;margin-top:4px;">${escapeHtml(params.eventName || 'Special Workshop Offer')}</div>
              ${formattedDate ? `<div style="font-size:12px;opacity:0.85;margin-top:4px;">Campaign Date: ${escapeHtml(formattedDate)}</div>` : ''}
            </td>
          </tr>
          <tr>
            <td>${heroImgHtml}</td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${badgeHtml}
              <h1 style="margin:0 0 8px 0;font-size:24px;line-height:1.25;font-weight:800;color:#0f172a;">${escapeHtml(params.headline || params.eventName || 'Exclusive Brookspeed Offer')}</h1>
              ${params.subheadline ? `<p style="margin:0 0 18px 0;font-size:15px;font-weight:600;color:${theme.accent};">${escapeHtml(params.subheadline)}</p>` : ''}
              <p style="margin:0 0 12px 0;color:#334155;font-size:15px;">Dear {{customerName}},</p>
              ${bodyParagraphs}
              ${bulletsHtml ? `<ul style="margin:16px 0 22px 0;padding-left:20px;">${bulletsHtml}</ul>` : ''}
              <div style="margin-top:24px;text-align:center;">
                <a href="${escapeHtml(ctaHref)}" style="display:inline-block;background-color:${theme.btnBg};color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 28px;border-radius:10px;">
                  ${escapeHtml(params.ctaText || 'Book Your Slot Today')}
                </a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;padding:18px 28px;border-top:1px solid #e2e8f0;text-align:center;color:#64748b;font-size:12px;">
              Brookspeed Performance &amp; Specialist Workshop • info@brookspeed.com
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

const compressImageToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const maxW = 800;
                const scale = img.width > maxW ? maxW / img.width : 1;
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                const ctx = canvas.getContext('2d');
                if (!ctx) return reject(new Error('Canvas unavailable'));
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', 0.82));
            };
            img.onerror = reject;
            img.src = String(reader.result || '');
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });

const CreateMarketingReminderModal: React.FC<CreateMarketingReminderModalProps> = ({ isOpen, onClose, onCreate }) => {
    const [mode, setMode] = useState<'simple' | 'studio'>('studio');
    const [eventName, setEventName] = useState('');
    const [eventDate, setEventDate] = useState(formatDate(new Date()));

    // AI Studio State
    const [aiTopic, setAiTopic] = useState('');
    const [isGenerating, setIsGenerating] = useState(false);
    const [aiError, setAiError] = useState<string | null>(null);
    const [ideas, setIdeas] = useState<CampaignIdea[]>([]);
    const [selectedIdeaIdx, setSelectedIdeaIdx] = useState<number>(0);

    // Flyer Fields
    const [themeKey, setThemeKey] = useState<FlyerThemeKey>('indigo');
    const [emailSubject, setEmailSubject] = useState('');
    const [offerBadge, setOfferBadge] = useState('SEASONAL WORKSHOP OFFER');
    const [headline, setHeadline] = useState('');
    const [subheadline, setSubheadline] = useState('');
    const [bodyText, setBodyText] = useState('');
    const [bullets, setBullets] = useState<string[]>(['Comprehensive multi-point inspection by specialist technicians', 'Genuine OEM parts & diagnostic report included', 'Priority booking slots available this month']);
    const [newBullet, setNewBullet] = useState('');
    const [ctaText, setCtaText] = useState('Book Your Appointment');
    const [ctaUrl, setCtaUrl] = useState('mailto:info@brookspeed.com?subject=Workshop%20Booking%20Enquiry');
    const [heroImageUrl, setHeroImageUrl] = useState('');

    const applyIdea = (idea: CampaignIdea, idx: number) => {
        setSelectedIdeaIdx(idx);
        if (!eventName.trim() || ideas.some(i => i.title === eventName)) {
            setEventName(idea.title);
        }
        setEmailSubject(idea.subject);
        setOfferBadge(idea.offerBadge);
        setHeadline(idea.headline);
        setSubheadline(idea.subheadline);
        setBodyText(idea.bodyText);
        setBullets(idea.bullets?.length ? idea.bullets : []);
        setCtaText(idea.ctaText || 'Book Your Slot Today');
    };

    const handleGenerateIdeas = async (customTopic?: string) => {
        const topic = (customTopic ?? aiTopic).trim() || eventName.trim() || 'Seasonal Workshop Check & Special Offer';
        if (customTopic) setAiTopic(customTopic);
        setIsGenerating(true);
        setAiError(null);

        const prompt = `You are a creative automotive marketing strategist for Brookspeed (a specialist Porsche, Audi, VW & performance vehicle workshop).
Generate 3 distinct, compelling marketing campaign ideas & email flyer copy for: "${topic}".
Target date: ${eventDate}.

Return ONLY valid JSON (no markdown fences) as an array of 3 objects with these exact keys:
[
  {
    "title": "Short campaign name (3-5 words)",
    "angle": "1 sentence describing why this campaign drives bookings",
    "offerBadge": "SHORT UPPERCASE BADGE (e.g. £49 WINTER CHECK)",
    "subject": "Catchy email subject line",
    "headline": "Punchy flyer headline",
    "subheadline": "Supporting subheadline",
    "bodyText": "2 short persuasive paragraphs separated by \\n",
    "bullets": ["Benefit 1", "Benefit 2", "Benefit 3"],
    "ctaText": "Button text (3-5 words)"
  }
]`;

        try {
            const raw = await generateContent(prompt);
            const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
            const parsed = JSON.parse(cleaned);
            if (Array.isArray(parsed) && parsed.length > 0) {
                setIdeas(parsed);
                applyIdea(parsed[0], 0);
            } else {
                setAiError('AI returned an unexpected format. Please try again.');
            }
        } catch (err: any) {
            console.error('AI campaign generation failed:', err);
            setAiError('Could not generate AI ideas right now — you can still edit the flyer manually below.');
        } finally {
            setIsGenerating(false);
        }
    };

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const dataUrl = await compressImageToDataUrl(file);
            setHeroImageUrl(dataUrl);
        } catch {
            setAiError('Could not load that image file. Try a JPG or PNG.');
        } finally {
            e.target.value = '';
        }
    };

    const flyerHtml = useMemo(() => buildMarketingFlyerHtml({
        themeKey,
        eventName: eventName || headline || 'Brookspeed Campaign',
        eventDate,
        offerBadge,
        headline: headline || eventName || 'Exclusive Workshop Offer',
        subheadline,
        bodyText,
        bullets,
        ctaText,
        ctaUrl,
        heroImageUrl
    }), [themeKey, eventName, eventDate, offerBadge, headline, subheadline, bodyText, bullets, ctaText, ctaUrl, heroImageUrl]);

    const handleCreate = () => {
        const finalName = (eventName || headline).trim();
        if (!finalName || !eventDate) {
            toast.error('Campaign / Event Name and Date are required.');
            return;
        }
        if (mode === 'studio') {
            onCreate(finalName, eventDate, {
                emailSubject: emailSubject.trim() || `${finalName} - Brookspeed`,
                htmlBody: flyerHtml
            });
        } else {
            onCreate(finalName, eventDate);
        }
        onClose();
    };

    return (
        <FormModal
            isOpen={isOpen}
            onClose={onClose}
            onSave={handleCreate}
            title="Create Marketing Campaign"
            saveText="Create Campaign Reminders"
            saveIcon={Send}
            maxWidth={mode === 'studio' ? 'max-w-6xl' : 'max-w-lg'}
        >
            <div className="space-y-4">
                {/* Mode Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-2 rounded-xl border border-slate-200">
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => setMode('studio')}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                mode === 'studio' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-white'
                            }`}
                        >
                            <Sparkles size={14} />
                            AI Campaign &amp; Flyer Studio
                        </button>
                        <button
                            type="button"
                            onClick={() => setMode('simple')}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                mode === 'simple' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-white'
                            }`}
                        >
                            <Calendar size={14} />
                            Quick Event Reminder
                        </button>
                    </div>
                    <span className="text-xs text-slate-500 px-2">
                        Generates Pending reminders for all customers with marketing consent
                    </span>
                </div>

                {/* Common Name & Date */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                        <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1">Campaign / Event Name</label>
                        <input
                            value={eventName}
                            onChange={(e) => setEventName(e.target.value)}
                            placeholder="e.g., Winter Health Check Campaign"
                            className="w-full p-2 border rounded-lg text-sm"
                            required
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1">Campaign / Event Date</label>
                        <input
                            type="date"
                            value={eventDate}
                            onChange={(e) => setEventDate(e.target.value)}
                            className="w-full p-2 border rounded-lg text-sm"
                            required
                        />
                    </div>
                </div>

                {mode === 'studio' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t">
                        {/* Left Column: AI Brainstorm & Flyer Editor */}
                        <div className="space-y-4">
                            {/* AI Idea Generator */}
                            <div className="bg-indigo-50/70 border border-indigo-100 rounded-xl p-3.5 space-y-2.5">
                                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-800">
                                    <Lightbulb size={15} className="text-indigo-600" />
                                    AI Campaign Idea Generator
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    {QUICK_IDEA_PROMPTS.map(p => (
                                        <button
                                            key={p}
                                            type="button"
                                            onClick={() => handleGenerateIdeas(p)}
                                            disabled={isGenerating}
                                            className="px-2.5 py-1 rounded-full bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-semibold transition cursor-pointer"
                                        >
                                            {p}
                                        </button>
                                    ))}
                                </div>
                                <div className="flex gap-2">
                                    <input
                                        value={aiTopic}
                                        onChange={(e) => setAiTopic(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleGenerateIdeas())}
                                        placeholder="Describe your offer or goal (e.g. £49 Winter Check + free battery test)..."
                                        className="flex-1 px-3 py-1.5 text-sm border border-indigo-200 rounded-lg bg-white"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => handleGenerateIdeas()}
                                        disabled={isGenerating}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer shrink-0"
                                    >
                                        {isGenerating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                                        {isGenerating ? 'Creating...' : 'Generate Ideas'}
                                    </button>
                                </div>
                                {aiError && <p className="text-xs text-rose-600 font-medium">{aiError}</p>}

                                {ideas.length > 0 && (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                                        {ideas.map((idea, idx) => (
                                            <button
                                                key={idx}
                                                type="button"
                                                onClick={() => applyIdea(idea, idx)}
                                                className={`text-left p-2.5 rounded-lg border text-xs transition cursor-pointer ${
                                                    selectedIdeaIdx === idx
                                                        ? 'bg-white border-indigo-500 ring-2 ring-indigo-200'
                                                        : 'bg-white/70 border-indigo-100 hover:bg-white'
                                                }`}
                                            >
                                                <div className="font-bold text-indigo-900 flex items-center justify-between gap-1">
                                                    <span className="truncate">{idea.title}</span>
                                                    {selectedIdeaIdx === idx && <Check size={13} className="text-indigo-600 shrink-0" />}
                                                </div>
                                                <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{idea.angle}</p>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Flyer Content & Picture */}
                            <div className="space-y-3 bg-white border rounded-xl p-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-bold uppercase tracking-wider text-gray-600 flex items-center gap-1.5">
                                        <Palette size={14} className="text-indigo-500" />
                                        Flyer Design &amp; Copy
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                        {(Object.keys(FLYER_THEMES) as FlyerThemeKey[]).map(k => (
                                            <button
                                                key={k}
                                                type="button"
                                                onClick={() => setThemeKey(k)}
                                                title={FLYER_THEMES[k].label}
                                                className={`w-5 h-5 rounded-full border-2 cursor-pointer transition ${
                                                    themeKey === k ? 'border-slate-900 scale-110' : 'border-transparent opacity-70 hover:opacity-100'
                                                }`}
                                                style={{ backgroundColor: FLYER_THEMES[k].accent }}
                                            />
                                        ))}
                                    </div>
                                </div>

                                {/* Hero Image Upload / URL */}
                                <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                                            <ImageIcon size={14} className="text-indigo-500" />
                                            Flyer Picture / Banner (Optional)
                                        </span>
                                        <div className="flex items-center gap-2">
                                            <label className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 rounded-md text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                                                <Upload size={12} />
                                                Upload Picture
                                                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                                            </label>
                                            {heroImageUrl && (
                                                <button
                                                    type="button"
                                                    onClick={() => setHeroImageUrl('')}
                                                    className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                                    title="Remove picture"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    <input
                                        value={heroImageUrl.startsWith('data:') ? '' : heroImageUrl}
                                        onChange={(e) => setHeroImageUrl(e.target.value)}
                                        placeholder={heroImageUrl.startsWith('data:') ? 'Uploaded image attached (or paste a URL to replace)' : 'Or paste an image URL (https://...)'}
                                        className="w-full px-2.5 py-1.5 text-xs border rounded bg-white"
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <div>
                                        <label className="block text-[11px] font-bold text-gray-600 mb-0.5">Email Subject</label>
                                        <input value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} placeholder="e.g., Book your £49 Winter Safety Check" className="w-full px-2.5 py-1.5 text-xs border rounded" />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-gray-600 mb-0.5">Offer Badge</label>
                                        <input value={offerBadge} onChange={(e) => setOfferBadge(e.target.value)} placeholder="e.g., LIMITED WINTER OFFER" className="w-full px-2.5 py-1.5 text-xs border rounded" />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <div>
                                        <label className="block text-[11px] font-bold text-gray-600 mb-0.5">Flyer Headline</label>
                                        <input value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Main headline..." className="w-full px-2.5 py-1.5 text-xs border rounded" />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-gray-600 mb-0.5">Subheadline</label>
                                        <input value={subheadline} onChange={(e) => setSubheadline(e.target.value)} placeholder="Supporting line..." className="w-full px-2.5 py-1.5 text-xs border rounded" />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-[11px] font-bold text-gray-600 mb-0.5">Body Copy</label>
                                    <textarea value={bodyText} onChange={(e) => setBodyText(e.target.value)} rows={3} placeholder="Write or AI-generate your campaign message..." className="w-full px-2.5 py-1.5 text-xs border rounded" />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-bold text-gray-600 mb-1">Key Bullet Points</label>
                                    <div className="space-y-1">
                                        {bullets.map((b, i) => (
                                            <div key={i} className="flex items-center gap-1.5">
                                                <input
                                                    value={b}
                                                    onChange={(e) => setBullets(prev => prev.map((item, idx) => idx === i ? e.target.value : item))}
                                                    className="flex-1 px-2 py-1 text-xs border rounded"
                                                />
                                                <button type="button" onClick={() => setBullets(prev => prev.filter((_, idx) => idx !== i))} className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer">
                                                    <X size={13} />
                                                </button>
                                            </div>
                                        ))}
                                        <div className="flex items-center gap-1.5 pt-0.5">
                                            <input
                                                value={newBullet}
                                                onChange={(e) => setNewBullet(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' && newBullet.trim()) {
                                                        e.preventDefault();
                                                        setBullets(prev => [...prev, newBullet.trim()]);
                                                        setNewBullet('');
                                                    }
                                                }}
                                                placeholder="Add a benefit bullet..."
                                                className="flex-1 px-2 py-1 text-xs border rounded bg-slate-50"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (!newBullet.trim()) return;
                                                    setBullets(prev => [...prev, newBullet.trim()]);
                                                    setNewBullet('');
                                                }}
                                                className="px-2 py-1 text-xs bg-slate-100 hover:bg-slate-200 rounded font-semibold cursor-pointer"
                                            >
                                                <Plus size={13} />
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <div>
                                        <label className="block text-[11px] font-bold text-gray-600 mb-0.5">Button Text</label>
                                        <input value={ctaText} onChange={(e) => setCtaText(e.target.value)} className="w-full px-2.5 py-1.5 text-xs border rounded" />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-gray-600 mb-0.5">Button Link / Email</label>
                                        <input value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} className="w-full px-2.5 py-1.5 text-xs border rounded" />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Right Column: Live Email Flyer Preview */}
                        <div className="flex flex-col border rounded-xl overflow-hidden bg-slate-100">
                            <div className="px-3.5 py-2 bg-slate-800 text-white text-xs font-bold flex items-center justify-between">
                                <span className="flex items-center gap-1.5"><Eye size={14} className="text-indigo-300" /> Live Email Flyer Preview</span>
                                <span className="text-[11px] text-slate-300 truncate max-w-[260px]">Subject: {emailSubject || `${eventName || 'Campaign'} - Brookspeed`}</span>
                            </div>
                            <div className="flex-1 overflow-y-auto max-h-[580px] p-2">
                                <div dangerouslySetInnerHTML={{ __html: personalizeFlyerHtml(flyerHtml, 'Alex') }} />
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </FormModal>
    );
};

export default CreateMarketingReminderModal;
