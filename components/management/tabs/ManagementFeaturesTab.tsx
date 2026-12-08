import React, { useState } from 'react';
import { Sliders, CheckCircle2, Lock, Sparkles, RotateCcw } from 'lucide-react';
import { useApp } from '../../../core/state/AppContext';
import {
    PLATFORM_FEATURES,
    FeatureCategory,
    FeatureEntitlements,
    isFeatureEnabled
} from '../../../core/config/featureFlags';

interface ManagementFeaturesTabProps {
    onShowStatus: (text: string, type: 'info' | 'success' | 'error') => void;
}

const CATEGORIES: FeatureCategory[] = [
    'Commercial & Add-Ons',
    'Finance & Reporting',
    'Core Operations',
];

export const ManagementFeaturesTab: React.FC<ManagementFeaturesTabProps> = ({ onShowStatus }) => {
    const { platformFeatures, updatePlatformFeatures } = useApp();
    const [isSaving, setIsSaving] = useState(false);

    const enabledCount = PLATFORM_FEATURES.filter(f => isFeatureEnabled(f.id, platformFeatures)).length;

    const handleToggle = async (featureId: string, label: string) => {
        const currentlyEnabled = isFeatureEnabled(featureId, platformFeatures);
        const next: FeatureEntitlements = {
            ...platformFeatures,
            [featureId]: !currentlyEnabled,
        };
        setIsSaving(true);
        try {
            await updatePlatformFeatures(next);
            onShowStatus(`${label} ${!currentlyEnabled ? 'enabled' : 'hidden'} in left navigation.`, 'success');
        } catch {
            onShowStatus('Failed to save feature settings.', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleEnableAll = async () => {
        const next: FeatureEntitlements = {};
        PLATFORM_FEATURES.forEach(f => { next[f.id] = true; });
        setIsSaving(true);
        try {
            await updatePlatformFeatures(next);
            onShowStatus('All platform modules enabled.', 'success');
        } finally {
            setIsSaving(false);
        }
    };

    const handleCoreOnly = async () => {
        const next: FeatureEntitlements = {};
        PLATFORM_FEATURES.forEach(f => {
            next[f.id] = f.category !== 'Commercial & Add-Ons';
        });
        setIsSaving(true);
        try {
            await updatePlatformFeatures(next);
            onShowStatus('Switched to Core Workshop & Finance modules only.', 'success');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="p-6 space-y-6">
            <div className="bg-gradient-to-r from-slate-900 to-indigo-950 text-white rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-md">
                <div className="flex items-start gap-3">
                    <div className="p-2.5 bg-indigo-500/20 border border-indigo-400/30 rounded-xl text-indigo-300">
                        <Sliders size={22} />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-lg font-extrabold tracking-tight">Super Admin: Platform Features &amp; Modules</h2>
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                                {enabledCount} / {PLATFORM_FEATURES.length} Active
                            </span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1">
                            Control which top-level modules appear in the left navigation bar across your workspace. Ideal for enabling paid add-on modules per tier.
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={handleCoreOnly}
                        disabled={isSaving}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition cursor-pointer"
                    >
                        Core Only
                    </button>
                    <button
                        type="button"
                        onClick={handleEnableAll}
                        disabled={isSaving}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white transition cursor-pointer"
                    >
                        <RotateCcw size={13} />
                        Enable All
                    </button>
                </div>
            </div>

            <div className="space-y-6">
                {CATEGORIES.map(category => {
                    const items = PLATFORM_FEATURES.filter(f => f.category === category);
                    return (
                        <div key={category} className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-2xs">
                            <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
                                <span className="text-xs font-black uppercase tracking-wider text-gray-600 flex items-center gap-2">
                                    {category === 'Commercial & Add-Ons' && <Sparkles size={14} className="text-indigo-500" />}
                                    {category}
                                </span>
                                <span className="text-xs text-gray-500 font-medium">
                                    {items.filter(i => isFeatureEnabled(i.id, platformFeatures)).length} of {items.length} enabled
                                </span>
                            </div>
                            <div className="divide-y divide-gray-100">
                                {items.map(feature => {
                                    const enabled = isFeatureEnabled(feature.id, platformFeatures);
                                    return (
                                        <div
                                            key={feature.id}
                                            className={`px-4 py-3.5 flex items-center justify-between gap-4 transition ${
                                                enabled ? 'bg-white' : 'bg-gray-50/70'
                                            }`}
                                        >
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <span className={`font-bold text-sm ${enabled ? 'text-gray-900' : 'text-gray-400 line-through'}`}>
                                                        {feature.label}
                                                    </span>
                                                    {feature.alwaysOn ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-gray-100 text-gray-500">
                                                            <Lock size={10} /> Required
                                                        </span>
                                                    ) : enabled ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700">
                                                            <CheckCircle2 size={10} /> Visible
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-gray-200 text-gray-600">
                                                            Hidden
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-xs text-gray-500 mt-0.5">{feature.description}</p>
                                            </div>

                                            <button
                                                type="button"
                                                role="switch"
                                                aria-checked={enabled}
                                                disabled={feature.alwaysOn || isSaving}
                                                onClick={() => handleToggle(feature.id, feature.label)}
                                                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1 ${
                                                    feature.alwaysOn
                                                        ? 'bg-indigo-300 cursor-not-allowed opacity-60'
                                                        : enabled
                                                            ? 'bg-indigo-600 cursor-pointer'
                                                            : 'bg-gray-300 cursor-pointer'
                                                }`}
                                                title={feature.alwaysOn ? 'Dashboard is always enabled' : `Toggle ${feature.label}`}
                                            >
                                                <span
                                                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                                        enabled ? 'translate-x-6' : 'translate-x-1'
                                                    }`}
                                                />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default ManagementFeaturesTab;
