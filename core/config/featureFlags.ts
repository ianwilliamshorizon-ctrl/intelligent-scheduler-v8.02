import { ViewType } from '../../types';

export type FeatureCategory = 'Core Operations' | 'Finance & Reporting' | 'Commercial & Add-Ons';

export interface PlatformFeatureDef {
    id: ViewType;
    label: string;
    category: FeatureCategory;
    description: string;
    alwaysOn?: boolean;
}

export type FeatureEntitlements = Record<string, boolean>;

export const PLATFORM_FEATURES_STORAGE_KEY = 'brooks_platform_features';

export const PLATFORM_FEATURES: PlatformFeatureDef[] = [
    // Core Operations
    { id: 'dashboard', label: 'Dashboard', category: 'Core Operations', description: 'Main workshop overview and daily summary.', alwaysOn: true },
    { id: 'dispatch', label: 'Dispatch', category: 'Core Operations', description: 'Capacity planning, timeline, and ramp/lift scheduling.' },
    { id: 'workflow', label: 'Workflow', category: 'Core Operations', description: 'Live workshop stage tracking and status board.' },
    { id: 'concierge', label: 'Service Stream', category: 'Core Operations', description: 'Front-of-house concierge and customer job stream.' },
    { id: 'jobs', label: 'Jobs', category: 'Core Operations', description: 'Job cards, technician notes, and work records.' },
    { id: 'estimates', label: 'Estimates', category: 'Core Operations', description: 'Customer quotes, service package pricing, and approvals.' },
    { id: 'absence', label: 'Absence', category: 'Core Operations', description: 'Staff holiday and absence scheduling.' },

    // Finance & Reporting
    { id: 'directors-dashboard', label: 'Summary (Directors Dashboard)', category: 'Finance & Reporting', description: 'Executive KPIs, entity profit margins, and AI insights.' },
    { id: 'invoices', label: 'Invoices', category: 'Finance & Reporting', description: 'Customer billing, payments, and PDF/email dispatch.' },
    { id: 'purchaseOrders', label: 'Purchase Orders', category: 'Finance & Reporting', description: 'Supplier parts ordering and goods-in tracking.' },
    { id: 'financials', label: 'Financial Reporting', category: 'Finance & Reporting', description: 'Nominal codes, aged debtors, and financial exports.' },

    // Commercial & Add-Ons
    { id: 'inquiries', label: 'Inquiries', category: 'Commercial & Add-Ons', description: 'Inbound booking leads and email/phone inquiry triage.' },
    { id: 'communications', label: 'Comms', category: 'Commercial & Add-Ons', description: 'MOT/Tax reminders, AI flyers, and customer correspondence.' },
    { id: 'sales', label: 'Car Sales', category: 'Commercial & Add-Ons', description: 'Vehicle sales stock, SOR contracts, and prospect tracking.' },
    { id: 'motorcycleSales', label: 'Motorcycle Sales', category: 'Commercial & Add-Ons', description: 'New & used motorcycle dealership CRM, demo stock, brochures, and sales pipeline.' },
    { id: 'storage', label: 'Vehicle Storage', category: 'Commercial & Add-Ons', description: 'Long-term vehicle storage bays, chargers, and billing.' },
    { id: 'rentals', label: 'Rentals', category: 'Commercial & Add-Ons', description: 'Courtesy and rental fleet bookings, check-in/out reports.' },
];

export const loadCachedPlatformFeatures = (): FeatureEntitlements => {
    try {
        const raw = localStorage.getItem(PLATFORM_FEATURES_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
};

export const saveCachedPlatformFeatures = (features: FeatureEntitlements): void => {
    try {
        localStorage.setItem(PLATFORM_FEATURES_STORAGE_KEY, JSON.stringify(features));
    } catch {
        // Ignore storage errors
    }
};

export const isFeatureEnabled = (featureId: string, entitlements?: FeatureEntitlements): boolean => {
    const def = PLATFORM_FEATURES.find(f => f.id === featureId);
    if (def?.alwaysOn) return true;
    if (!entitlements) return true;
    return entitlements[featureId] !== false;
};
