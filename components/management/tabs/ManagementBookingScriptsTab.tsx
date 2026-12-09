import React, { useState, useEffect, useMemo } from 'react';
import { 
    Headphones, Save, RotateCcw, Volume2, Sparkles, Mail, Plus, Trash2, 
    Check, Info, HelpCircle, Layers, DollarSign, ShieldAlert, FileText, CheckCircle2, Building2
} from 'lucide-react';
import { 
    BookingAssistantConfig, 
    BookingContextType,
    BookingQuickRequirement,
    BOOKING_CONTEXT_PRESETS,
    DEFAULT_BOOKING_ASSISTANT_CONFIG, 
    EntityBookingProfile,
    getBookingAssistantConfig, 
    inferBookingContextFromEntityName,
    resolveBookingConfigForEntity,
    saveBookingAssistantConfig, 
    interpolateScript,
    BookingScriptAddon 
} from '../../../core/services/bookingAssistantConfigService';
import { useData } from '../../../core/state/DataContext';
import { formatCurrency } from '../../../core/utils/formatUtils';

interface ManagementBookingScriptsTabProps {
    onShowStatus: (text: string, type: 'info' | 'success' | 'error') => void;
}

export const ManagementBookingScriptsTab: React.FC<ManagementBookingScriptsTabProps> = ({ onShowStatus }) => {
    const { businessEntities = [] } = useData();
    const [config, setConfig] = useState<BookingAssistantConfig>(DEFAULT_BOOKING_ASSISTANT_CONFIG);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [selectedProfileEntityId, setSelectedProfileEntityId] = useState<string>('global');
    const [activeSection, setActiveSection] = useState<'scripts' | 'bundles' | 'quickRequirements' | 'email'>('scripts');

    // Load initial config from database
    useEffect(() => {
        const load = async () => {
            setIsLoading(true);
            try {
                const data = await getBookingAssistantConfig();
                setConfig(data);
            } catch (err) {
                console.error('Failed to load booking scripts configuration:', err);
            } finally {
                setIsLoading(false);
            }
        };
        load();
    }, []);

    const activeEntityObj = useMemo(
        () => businessEntities.find(e => e.id === selectedProfileEntityId) || null,
        [businessEntities, selectedProfileEntityId]
    );

    const resolvedEntityView = useMemo(() => {
        if (selectedProfileEntityId === 'global' || !activeEntityObj) {
            return {
                contextType: 'service' as BookingContextType,
                showServiceTierUpgrade: true,
                upsellSectionTitle: '"Done Together" Service Bundles',
                upsellSectionSubtitle: 'Global default upsell bundles',
                scripts: config.scripts,
                bundles: config.bundles,
                quickRequirements: config.quickRequirements,
            };
        }
        return resolveBookingConfigForEntity(config, activeEntityObj);
    }, [config, selectedProfileEntityId, activeEntityObj]);

    const activeScripts = resolvedEntityView.scripts;
    const activeBundles = resolvedEntityView.bundles;
    const activeQuickReqs = resolvedEntityView.quickRequirements;

    const updateEntityOverride = (updater: (current: EntityBookingProfile) => EntityBookingProfile) => {
        if (selectedProfileEntityId === 'global') return;
        setConfig(prev => {
            const existing = prev.entityOverrides?.[selectedProfileEntityId];
            const baseResolved = resolveBookingConfigForEntity(prev, activeEntityObj);
            const seed: EntityBookingProfile = existing || {
                contextType: baseResolved.contextType,
                showServiceTierUpgrade: baseResolved.showServiceTierUpgrade,
                upsellSectionTitle: baseResolved.upsellSectionTitle,
                upsellSectionSubtitle: baseResolved.upsellSectionSubtitle,
                scripts: { ...baseResolved.scripts },
                bundles: [...baseResolved.bundles],
                quickRequirements: [...baseResolved.quickRequirements],
            };
            return {
                ...prev,
                entityOverrides: {
                    ...(prev.entityOverrides || {}),
                    [selectedProfileEntityId]: updater(seed),
                },
            };
        });
    };

    const handleLoadPresetForEntity = (presetKey: Exclude<BookingContextType, 'custom'>) => {
        if (selectedProfileEntityId === 'global') return;
        const preset = BOOKING_CONTEXT_PRESETS[presetKey];
        updateEntityOverride(() => ({
            ...preset,
            scripts: { ...(preset.scripts || {}) },
            bundles: (preset.bundles || []).map(b => ({ ...b })),
            quickRequirements: (preset.quickRequirements || []).map(q => ({ ...q })),
        }));
        onShowStatus(`Loaded "${presetKey.replace('_', '/').toUpperCase()}" preset for ${activeEntityObj?.name}. Click "Save Configuration" to persist.`, 'info');
    };

    const handleScriptChange = (field: keyof BookingAssistantConfig['scripts'], value: string) => {
        if (selectedProfileEntityId !== 'global') {
            updateEntityOverride(cur => ({
                ...cur,
                scripts: { ...(cur.scripts || {}), [field]: value },
            }));
            return;
        }
        setConfig(prev => ({
            ...prev,
            scripts: {
                ...prev.scripts,
                [field]: value
            }
        }));
    };

    const handleEmailChange = (field: keyof BookingAssistantConfig['emailConfirmation'], value: any) => {
        setConfig(prev => ({
            ...prev,
            emailConfirmation: {
                ...prev.emailConfirmation,
                [field]: value
            }
        }));
    };

    const handleBundleChange = (index: number, field: keyof BookingScriptAddon, value: any) => {
        if (selectedProfileEntityId !== 'global') {
            updateEntityOverride(cur => {
                const next = [...(cur.bundles || activeBundles)];
                next[index] = { ...next[index], [field]: value };
                return { ...cur, bundles: next };
            });
            return;
        }
        setConfig(prev => {
            const next = [...prev.bundles];
            next[index] = { ...next[index], [field]: value };
            return { ...prev, bundles: next };
        });
    };

    const handleAddBundle = () => {
        const newAddon: BookingScriptAddon = {
            id: `addon-${Date.now()}`,
            name: 'New Upsell / Option',
            description: 'Description of upgrade or add-on',
            standalonePrice: 95.00,
            bundledPrice: 75.00,
            laborHours: 0.5,
            isLabor: true,
            reason: 'Bundled with booking.',
            script: 'We normally charge £95 standalone, or £75 when added to your booking today.',
            minAgeYears: 0
        };
        if (selectedProfileEntityId !== 'global') {
            updateEntityOverride(cur => ({
                ...cur,
                bundles: [...(cur.bundles || activeBundles), newAddon],
            }));
            return;
        }
        setConfig(prev => ({
            ...prev,
            bundles: [...prev.bundles, newAddon]
        }));
    };

    const handleRemoveBundle = (index: number) => {
        if (selectedProfileEntityId !== 'global') {
            updateEntityOverride(cur => ({
                ...cur,
                bundles: (cur.bundles || activeBundles).filter((_, i) => i !== index),
            }));
            return;
        }
        setConfig(prev => ({
            ...prev,
            bundles: prev.bundles.filter((_, i) => i !== index)
        }));
    };

    const updateQuickReqsList = (updater: (list: BookingQuickRequirement[]) => BookingQuickRequirement[]) => {
        if (selectedProfileEntityId !== 'global') {
            updateEntityOverride(cur => ({
                ...cur,
                quickRequirements: updater(cur.quickRequirements || activeQuickReqs),
            }));
            return;
        }
        setConfig(prev => ({
            ...prev,
            quickRequirements: updater(prev.quickRequirements || []),
        }));
    };

    const handleResetDefaults = () => {
        if (window.confirm('Are you sure you want to restore the default booking scripts, bundle offers, and email templates? Any unsaved edits will be lost.')) {
            setConfig(DEFAULT_BOOKING_ASSISTANT_CONFIG);
            onShowStatus('Reset to system defaults. Click "Save Configuration" to apply permanently.', 'info');
        }
    };

    const handleSave = async () => {
        setIsSaving(true);
        try {
            await saveBookingAssistantConfig(config);
            onShowStatus('Booking reception words and email templates saved successfully to Managed Data!', 'success');
        } catch (err: any) {
            console.error('Failed to save config:', err);
            onShowStatus(`Failed to save: ${err.message}`, 'error');
        } finally {
            setIsSaving(false);
        }
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center p-12 text-slate-500 text-sm">
                Loading Booking Scripts configuration...
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Header with Save / Reset actions */}
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
                <div className="flex items-center gap-3">
                    <div className="p-3 bg-indigo-100 text-indigo-700 rounded-2xl">
                        <Headphones size={26} />
                    </div>
                    <div>
                        <h2 className="text-xl font-black text-slate-900">Booking Reception Scripts & Phrasing</h2>
                        <p className="text-xs text-slate-500">
                            Configure internal staff call scripts, Done Together bundle upsells, and customer email confirmations
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={handleResetDefaults}
                        className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
                    >
                        <RotateCcw size={15} />
                        Reset Defaults
                    </button>

                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={isSaving}
                        className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md transition flex items-center gap-2 disabled:opacity-50"
                    >
                        <Save size={16} />
                        {isSaving ? 'Saving...' : 'Save Configuration'}
                    </button>
                </div>
            </div>

            {/* Context / Business Entity Profile Switcher */}
            <div className="bg-indigo-50/60 border border-indigo-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-indigo-950">
                        <Building2 size={16} className="text-indigo-600" />
                        <span>Division / Context Profile</span>
                    </div>
                    {selectedProfileEntityId !== 'global' && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-bold text-slate-600 mr-1">Load Preset:</span>
                            {([
                                { key: 'audi_vw', label: 'Audi / VW' },
                                { key: 'porsche', label: 'Porsche & Perf' },
                                { key: 'trimming', label: 'Trimming' },
                                { key: 'storage', label: 'Storage' },
                                { key: 'service', label: 'Standard Service' },
                            ] as const).map(p => (
                                <button
                                    key={p.key}
                                    type="button"
                                    onClick={() => handleLoadPresetForEntity(p.key)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                        resolvedEntityView.contextType === p.key
                                            ? 'bg-indigo-600 text-white border-indigo-600'
                                            : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-100'
                                    }`}
                                >
                                    {p.label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setSelectedProfileEntityId('global')}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            selectedProfileEntityId === 'global'
                                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                        Global Default
                    </button>
                    {businessEntities.map(ent => {
                        const isSelected = selectedProfileEntityId === ent.id;
                        const ctx = config.entityOverrides?.[ent.id]?.contextType || inferBookingContextFromEntityName(ent.name);
                        return (
                            <button
                                key={ent.id}
                                type="button"
                                onClick={() => setSelectedProfileEntityId(ent.id)}
                                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                                    isSelected
                                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                            >
                                <span>{ent.name}</span>
                                <span className={`text-[10px] px-1.5 py-0.2 rounded uppercase font-black ${
                                    isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                                }`}>
                                    {ctx.replace('_', '/')}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {selectedProfileEntityId !== 'global' && (
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 pt-1 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={resolvedEntityView.showServiceTierUpgrade !== false}
                            onChange={e => updateEntityOverride(cur => ({ ...cur, showServiceTierUpgrade: e.target.checked }))}
                            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                        <span>Show &ldquo;Switch Base Service to Silver / Gold&rdquo; upgrade card on Step 3 (recommended for Servicing only; uncheck for Trimming &amp; Storage)</span>
                    </label>
                )}
            </div>

            {/* Navigation Sub-Tabs */}
            <div className="flex bg-slate-100 p-1.5 rounded-2xl border border-slate-200 w-fit">
                <button
                    type="button"
                    onClick={() => setActiveSection('scripts')}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                        activeSection === 'scripts' ? 'bg-white text-indigo-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                    <Volume2 size={16} />
                    Call Scripts (Steps 1, 2 & 4)
                </button>
                <button
                    type="button"
                    onClick={() => setActiveSection('bundles')}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                        activeSection === 'bundles' ? 'bg-white text-indigo-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                    <Sparkles size={16} />
                    Upsell Bundles & Pitches ({activeBundles.length})
                </button>
                <button
                    type="button"
                    onClick={() => setActiveSection('quickRequirements')}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                        activeSection === 'quickRequirements' ? 'bg-white text-indigo-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                    <Layers size={16} />
                    Quick Packages ({(activeQuickReqs || []).length})
                </button>
                <button
                    type="button"
                    onClick={() => setActiveSection('email')}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                        activeSection === 'email' ? 'bg-white text-indigo-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                    <Mail size={16} />
                    Customer Confirmation Email
                </button>
            </div>

            {/* SECTION 1: CALL SCRIPTS */}
            {activeSection === 'scripts' && (
                <div className="space-y-6">
                    <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 text-xs text-amber-950 flex items-start gap-2.5">
                        <Info size={18} className="text-amber-700 flex-shrink-0 mt-0.5" />
                        <div>
                            <strong>Dynamic Placeholders:</strong> You can include placeholders in curly brackets:
                            <code className="bg-amber-100 px-1 py-0.5 rounded mx-1 font-mono">{'{companyName}'}</code>
                            <code className="bg-amber-100 px-1 py-0.5 rounded mx-1 font-mono">{'{staffName}'}</code>
                            <code className="bg-amber-100 px-1 py-0.5 rounded mx-1 font-mono">{'{vehicleMake}'}</code>
                            <code className="bg-amber-100 px-1 py-0.5 rounded mx-1 font-mono">{'{vehicleModel}'}</code>
                            <code className="bg-amber-100 px-1 py-0.5 rounded mx-1 font-mono">{'{customerName}'}</code>
                            <code className="bg-amber-100 px-1 py-0.5 rounded mx-1 font-mono">{'{bookingDate}'}</code>
                        </div>
                    </div>

                    {/* Step 1: Greeting & Vehicle Verification */}
                    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                        <h3 className="font-bold text-slate-900 text-sm uppercase tracking-wider flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs">1</span>
                            Step 1: Client Greeting & Registration Request
                        </h3>

                        <div className="space-y-4 text-sm">
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    New Caller / Unknown Customer Greeting Script:
                                </label>
                                <textarea
                                    rows={2}
                                    value={activeScripts.step1GreetingNew}
                                    onChange={e => handleScriptChange('step1GreetingNew', e.target.value)}
                                    className="w-full p-3 border border-slate-300 rounded-xl text-sm font-serif italic outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    Existing Client Verification Script (When Vehicle/Client Matched in DMS):
                                </label>
                                <textarea
                                    rows={2}
                                    value={activeScripts.step1GreetingExisting}
                                    onChange={e => handleScriptChange('step1GreetingExisting', e.target.value)}
                                    className="w-full p-3 border border-slate-300 rounded-xl text-sm font-serif italic outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    [Behind the Scenes] Operational Checklist for Receptionist:
                                </label>
                                <textarea
                                    rows={2}
                                    value={activeScripts.step1ActionNotes}
                                    onChange={e => handleScriptChange('step1ActionNotes', e.target.value)}
                                    className="w-full p-3 border border-slate-300 rounded-xl text-xs font-mono outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Step 2: Service Presentation Strategy */}
                    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                        <h3 className="font-bold text-slate-900 text-sm uppercase tracking-wider flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs">2</span>
                            Step 2: Service Tier Presentation Strategy
                        </h3>

                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                                Spoken Script for Presenting Baseline Bronze & Upselling to Silver/Gold:
                            </label>
                            <textarea
                                rows={3}
                                value={activeScripts.step2Presentation}
                                onChange={e => handleScriptChange('step2Presentation', e.target.value)}
                                className="w-full p-3 border border-slate-300 rounded-xl text-sm font-serif italic outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        </div>
                    </div>

                    {/* Step 4: Closing Script */}
                    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                        <h3 className="font-bold text-slate-900 text-sm uppercase tracking-wider flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs">4</span>
                            Step 4: Booking Confirmation & Courtesy Vehicle Offer
                        </h3>

                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                                Final Closing Script & Courtesy Transport Offer:
                            </label>
                            <textarea
                                rows={3}
                                value={activeScripts.step4Closing}
                                onChange={e => handleScriptChange('step4Closing', e.target.value)}
                                className="w-full p-3 border border-slate-300 rounded-xl text-sm font-serif italic outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        </div>
                    </div>
                </div>
            )}

            {/* SECTION 2: BUNDLES & UPSELL OFFERS */}
            {activeSection === 'bundles' && (
                <div className="space-y-4">
                    <div className="flex items-center justify-between">
                        <div>
                            <h3 className="font-black text-slate-900 text-base">Done Together Upsell Bundle Offers</h3>
                            <p className="text-xs text-slate-500">Configure bundle discounts, reasons, and spoken pitches shown in Step 3</p>
                        </div>
                        <button
                            type="button"
                            onClick={handleAddBundle}
                            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                        >
                            <Plus size={16} />
                            Add Upsell Offer
                        </button>
                    </div>

                    <div className="space-y-4">
                        {activeBundles.map((bundle, index) => (
                            <div key={bundle.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                                    <div className="flex items-center gap-2.5">
                                        <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-900 flex items-center justify-center text-xs font-bold">
                                            {index + 1}
                                        </span>
                                        <input 
                                            type="text" 
                                            value={bundle.name}
                                            onChange={e => handleBundleChange(index, 'name', e.target.value)}
                                            className="font-bold text-slate-900 text-base border-b border-transparent hover:border-slate-300 focus:border-indigo-500 outline-none px-1"
                                            placeholder="Bundle Offer Name"
                                        />
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => handleRemoveBundle(index)}
                                        className="text-red-500 hover:text-red-700 p-1.5 rounded-lg hover:bg-red-50 transition"
                                        title="Remove Offer"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
                                    <div className="sm:col-span-2">
                                        <label className="block font-bold text-slate-700 mb-1">Description</label>
                                        <input
                                            type="text"
                                            value={bundle.description}
                                            onChange={e => handleBundleChange(index, 'description', e.target.value)}
                                            className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                                        />
                                    </div>
                                    <div>
                                        <label className="block font-bold text-slate-700 mb-1">Standalone Price (£)</label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            value={bundle.standalonePrice}
                                            onChange={e => handleBundleChange(index, 'standalonePrice', parseFloat(e.target.value) || 0)}
                                            className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                                        />
                                    </div>
                                    <div>
                                        <label className="block font-bold text-slate-700 mb-1">Bundled Discount Price (£)</label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            value={bundle.bundledPrice}
                                            onChange={e => handleBundleChange(index, 'bundledPrice', parseFloat(e.target.value) || 0)}
                                            className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-indigo-700"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                                    <div>
                                        <label className="block font-bold text-slate-700 mb-1">Why Done Together (Internal Context)</label>
                                        <textarea
                                            rows={2}
                                            value={bundle.reason}
                                            onChange={e => handleBundleChange(index, 'reason', e.target.value)}
                                            className="w-full p-2.5 border border-slate-300 rounded-xl"
                                        />
                                    </div>
                                    <div>
                                        <label className="block font-bold text-slate-700 mb-1">Spoken Reception Pitch Script</label>
                                        <textarea
                                            rows={2}
                                            value={bundle.script}
                                            onChange={e => handleBundleChange(index, 'script', e.target.value)}
                                            className="w-full p-2.5 border border-slate-300 rounded-xl font-serif italic"
                                        />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* SECTION 3: CUSTOMER CONFIRMATION EMAIL */}
            {activeSection === 'email' && (
                <div className="space-y-6">
                    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="font-bold text-slate-900 text-sm uppercase tracking-wider flex items-center gap-2">
                                <Mail size={18} className="text-indigo-600" />
                                Customer Booking & Estimate Confirmation Email
                            </h3>
                            <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
                                <input
                                    type="checkbox"
                                    checked={config.emailConfirmation.autoSendDefault}
                                    onChange={e => handleEmailChange('autoSendDefault', e.target.checked)}
                                    className="w-4 h-4 text-indigo-600 rounded"
                                />
                                Auto-check &ldquo;Send Confirmation Email&rdquo; when client has email
                            </label>
                        </div>

                        <div className="space-y-4 text-sm">
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    Subject Line Template:
                                </label>
                                <input
                                    type="text"
                                    value={config.emailConfirmation.subjectTemplate}
                                    onChange={e => handleEmailChange('subjectTemplate', e.target.value)}
                                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl font-medium outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    Email Body Message Template:
                                </label>
                                <textarea
                                    rows={14}
                                    value={config.emailConfirmation.bodyTemplate}
                                    onChange={e => handleEmailChange('bodyTemplate', e.target.value)}
                                    className="w-full p-3.5 border border-slate-300 rounded-xl font-mono text-xs leading-relaxed outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* SECTION 4: QUICK-SELECT FREQUENTLY USED PACKAGES */}
            {activeSection === 'quickRequirements' && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                        <div>
                            <h3 className="text-base font-bold text-slate-900">Frequently Used Service Packages (Quick Select Chips)</h3>
                            <p className="text-xs text-slate-500">Tune the quick-select buttons shown in Step 1 of the Booking Assistant.</p>
                        </div>
                        <button
                            type="button"
                            onClick={() =>
                                updateQuickReqsList(list => [
                                    ...list,
                                    { id: `qr_${Date.now()}`, label: 'New Option', tag: 'New Option' }
                                ])
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition"
                        >
                            <Plus size={14} />
                            <span>Add Chip</span>
                        </button>
                    </div>

                    <div className="space-y-2.5">
                        {(activeQuickReqs || []).map((item, idx) => (
                            <div key={item.id || idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                                <div className="sm:col-span-5">
                                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">Button Label</label>
                                    <input
                                        type="text"
                                        value={item.label}
                                        onChange={e => {
                                            const val = e.target.value;
                                            updateQuickReqsList(list => {
                                                const next = [...list];
                                                next[idx] = { ...next[idx], label: val };
                                                return next;
                                            });
                                        }}
                                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                                    />
                                </div>
                                <div className="sm:col-span-6">
                                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">Requirement / Match Tag</label>
                                    <input
                                        type="text"
                                        value={item.tag}
                                        onChange={e => {
                                            const val = e.target.value;
                                            updateQuickReqsList(list => {
                                                const next = [...list];
                                                next[idx] = { ...next[idx], tag: val };
                                                return next;
                                            });
                                        }}
                                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                                    />
                                </div>
                                <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-0">
                                    <button
                                        type="button"
                                        title="Remove chip"
                                        onClick={() =>
                                            updateQuickReqsList(list => list.filter((_, i) => i !== idx))
                                        }
                                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition"
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

