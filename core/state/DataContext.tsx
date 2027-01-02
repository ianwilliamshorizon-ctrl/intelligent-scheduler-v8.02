import React, { createContext, useContext, useMemo, useCallback, useRef, useEffect } from 'react';
import { saveDocument } from '../db';
import * as T from '../../types';
import { usePersistentState, UsePersistentStateTuple } from './usePersistentState';
import { useApp } from './AppContext';
import {
    getInitialJobs, getInitialVehicles, getInitialCustomers, getInitialEngineers,
    getInitialEstimates, getInitialInvoices, getInitialPurchaseOrders,
    getInitialSuppliers, getInitialParts, getInitialServicePackages, getInitialTaxRates,
    getInitialBusinessEntities, getInitialLifts, getInitialSaleVehicles,
    getInitialSaleOverheadPackages, getInitialStorageBookings, getInitialRentalVehicles,
    getInitialRentalBookings, getInitialStorageLocations, getInitialBatteryChargers,
    getInitialNominalCodes, getInitialNominalCodeRules, getInitialPurchases,
    getInitialAbsenceRequests, getInitialProspects, getInitialInquiries,
    getInitialReminders, getInitialAuditLog, getInitialRoles, getInitialInspectionDiagrams,
    getInitialInspectionTemplates, getInitialDiscountCodes, getInitialFinancialBaselines,
    getInitialTrainingRecords, STANDARD_GENERIC_SERVICE_PACKAGES
} from '../data/initialData';

// Defines the shape of the context, including all data collections and setters.
interface DataContextType {
    jobs: T.Job[]; setJobs: React.Dispatch<React.SetStateAction<T.Job[]>>;
    vehicles: T.Vehicle[]; setVehicles: React.Dispatch<React.SetStateAction<T.Vehicle[]>>;
    customers: T.Customer[]; setCustomers: React.Dispatch<React.SetStateAction<T.Customer[]>>;
    estimates: T.Estimate[]; setEstimates: React.Dispatch<React.SetStateAction<T.Estimate[]>>;
    invoices: T.Invoice[]; setInvoices: React.Dispatch<React.SetStateAction<T.Invoice[]>>;
    purchaseOrders: T.PurchaseOrder[]; setPurchaseOrders: React.Dispatch<React.SetStateAction<T.PurchaseOrder[]>>;
    purchases: T.Purchase[]; setPurchases: React.Dispatch<React.SetStateAction<T.Purchase[]>>;
    parts: T.Part[]; setParts: React.Dispatch<React.SetStateAction<T.Part[]>>;
    servicePackages: T.ServicePackage[]; setServicePackages: React.Dispatch<React.SetStateAction<T.ServicePackage[]>>;
    suppliers: T.Supplier[]; setSuppliers: React.Dispatch<React.SetStateAction<T.Supplier[]>>;
    engineers: T.Engineer[]; setEngineers: React.Dispatch<React.SetStateAction<T.Engineer[]>>;
    lifts: T.Lift[]; setLifts: React.Dispatch<React.SetStateAction<T.Lift[]>>;
    rentalVehicles: T.RentalVehicle[]; setRentalVehicles: React.Dispatch<React.SetStateAction<T.RentalVehicle[]>>;
    rentalBookings: T.RentalBooking[]; setRentalBookings: React.Dispatch<React.SetStateAction<T.RentalBooking[]>>;
    saleVehicles: T.SaleVehicle[]; setSaleVehicles: React.Dispatch<React.SetStateAction<T.SaleVehicle[]>>;
    saleOverheadPackages: T.SaleOverheadPackage[]; setSaleOverheadPackages: React.Dispatch<React.SetStateAction<T.SaleOverheadPackage[]>>;
    prospects: T.Prospect[]; setProspects: React.Dispatch<React.SetStateAction<T.Prospect[]>>;
    storageBookings: T.StorageBooking[]; setStorageBookings: React.Dispatch<React.SetStateAction<T.StorageBooking[]>>;
    storageLocations: T.StorageLocation[]; setStorageLocations: React.Dispatch<React.SetStateAction<T.StorageLocation[]>>;
    batteryChargers: T.BatteryCharger[]; setBatteryChargers: React.Dispatch<React.SetStateAction<T.BatteryCharger[]>>;
    nominalCodes: T.NominalCode[]; setNominalCodes: React.Dispatch<React.SetStateAction<T.NominalCode[]>>;
    nominalCodeRules: T.NominalCodeRule[]; setNominalCodeRules: React.Dispatch<React.SetStateAction<T.NominalCodeRule[]>>;
    absenceRequests: T.AbsenceRequest[]; setAbsenceRequests: React.Dispatch<React.SetStateAction<T.AbsenceRequest[]>>;
    inquiries: T.Inquiry[]; setInquiries: React.Dispatch<React.SetStateAction<T.Inquiry[]>>;
    reminders: T.Reminder[]; setReminders: React.Dispatch<React.SetStateAction<T.Reminder[]>>;
    auditLog: T.AuditLogEntry[]; setAuditLog: React.Dispatch<React.SetStateAction<T.AuditLogEntry[]>>;
    businessEntities: T.BusinessEntity[]; setBusinessEntities: React.Dispatch<React.SetStateAction<T.BusinessEntity[]>>;
    taxRates: T.TaxRate[]; setTaxRates: React.Dispatch<React.SetStateAction<T.TaxRate[]>>;
    roles: T.Role[]; setRoles: React.Dispatch<React.SetStateAction<T.Role[]>>;
    inspectionDiagrams: T.InspectionDiagram[]; setInspectionDiagrams: React.Dispatch<React.SetStateAction<T.InspectionDiagram[]>>;
    inspectionTemplates: T.InspectionTemplate[]; setInspectionTemplates: React.Dispatch<React.SetStateAction<T.InspectionTemplate[]>>;
    discountCodes: T.DiscountCode[]; setDiscountCodes: React.Dispatch<React.SetStateAction<T.DiscountCode[]>>;
    financialBaselines: T.FinancialBaseline[]; setFinancialBaselines: React.Dispatch<React.SetStateAction<T.FinancialBaseline[]>>;
    trainingRecords: T.TrainingRecord[]; setTrainingRecords: React.Dispatch<React.SetStateAction<T.TrainingRecord[]>>;
    forceRefresh: (collectionKey: keyof any) => Promise<void>;
    isDataLoaded: boolean; // Flag to indicate if all data has been loaded.
    saveRecord: <T extends { id: string }>(collectionKey: string, record: T) => Promise<T>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { isAuthenticated } = useApp();
    const searchParams = new URLSearchParams(window.location.search);
    const isCustomerView = searchParams.get('view') === 'customer' && !!searchParams.get('estimateId');
    const skipLoad = isCustomerView || !isAuthenticated;

    const stateHooks = {
        // Tier 1A: Fast basic startup info (blocks initial isDataLoaded only on lightweight config & active jobs)
        brooks_jobs: usePersistentState<T.Job[]>('brooks_jobs', getInitialJobs, skipLoad, { syncTtlMs: 30 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_engineers: usePersistentState<T.Engineer[]>('brooks_engineers', getInitialEngineers, skipLoad, { syncTtlMs: 60 * 60 * 1000 }),
        brooks_lifts: usePersistentState<T.Lift[]>('brooks_lifts', getInitialLifts, skipLoad, { syncTtlMs: 60 * 60 * 1000 }),
        brooks_businessEntities: usePersistentState<T.BusinessEntity[]>('brooks_businessEntities', getInitialBusinessEntities, skipLoad, { syncTtlMs: 4 * 60 * 60 * 1000 }),
        brooks_taxRates: usePersistentState<T.TaxRate[]>('brooks_taxRates', getInitialTaxRates, skipLoad, { syncTtlMs: 4 * 60 * 60 * 1000 }),
        brooks_roles: usePersistentState<T.Role[]>('brooks_roles', getInitialRoles, skipLoad, { syncTtlMs: 4 * 60 * 60 * 1000 }),

        // Tier 1B: Large core datasets (instant IDB cache hydration + 120ms non-blocking background preload)
        brooks_vehicles: usePersistentState<T.Vehicle[]>('brooks_vehicles', getInitialVehicles, skipLoad, { deferMs: 120, syncTtlMs: 60 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_customers: usePersistentState<T.Customer[]>('brooks_customers', getInitialCustomers, skipLoad, { deferMs: 120, syncTtlMs: 60 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_estimates: usePersistentState<T.Estimate[]>('brooks_estimates', getInitialEstimates, skipLoad, { deferMs: 180, syncTtlMs: 30 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_inquiries: usePersistentState<T.Inquiry[]>('brooks_inquiries', getInitialInquiries, skipLoad, { deferMs: 240, syncTtlMs: 30 * 60 * 1000, allowEmptyFromDb: true }),

        // Tier 2A: Secondary workshop collections (staggered background sync + long cache TTL for catalog/static data)
        brooks_servicePackages: usePersistentState<T.ServicePackage[]>('brooks_servicePackages', getInitialServicePackages, skipLoad, { deferMs: 450, syncTtlMs: 6 * 60 * 60 * 1000 }),
        brooks_parts: usePersistentState<T.Part[]>('brooks_parts', getInitialParts, skipLoad, { deferMs: 550, syncTtlMs: 12 * 60 * 60 * 1000 }),
        brooks_invoices: usePersistentState<T.Invoice[]>('brooks_invoices', getInitialInvoices, skipLoad, { deferMs: 650, syncTtlMs: 30 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_purchaseOrders: usePersistentState<T.PurchaseOrder[]>('brooks_purchaseOrders', getInitialPurchaseOrders, skipLoad, { deferMs: 750, syncTtlMs: 30 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_purchases: usePersistentState<T.Purchase[]>('brooks_purchases', getInitialPurchases, skipLoad, { deferMs: 850, syncTtlMs: 30 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_suppliers: usePersistentState<T.Supplier[]>('brooks_suppliers', getInitialSuppliers, skipLoad, { deferMs: 950, syncTtlMs: 6 * 60 * 60 * 1000 }),
        brooks_absenceRequests: usePersistentState<T.AbsenceRequest[]>('brooks_absenceRequests', getInitialAbsenceRequests, skipLoad, { deferMs: 950, syncTtlMs: 30 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_reminders: usePersistentState<T.Reminder[]>('brooks_reminders', getInitialReminders, skipLoad, { deferMs: 1050, syncTtlMs: 30 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_inspectionDiagrams: usePersistentState<T.InspectionDiagram[]>('brooks_inspectionDiagrams', getInitialInspectionDiagrams, skipLoad, { deferMs: 1150, syncTtlMs: 4 * 60 * 60 * 1000 }),
        brooks_inspectionTemplates: usePersistentState<T.InspectionTemplate[]>('brooks_inspectionTemplates', getInitialInspectionTemplates, skipLoad, { deferMs: 1150, syncTtlMs: 4 * 60 * 60 * 1000 }),

        // Tier 2B: Commercial suites & heavy audit/ledger logs (background sync + 30m-4h cache TTL)
        brooks_rentalVehicles: usePersistentState<T.RentalVehicle[]>('brooks_rentalVehicles', getInitialRentalVehicles, skipLoad, { deferMs: 1300, syncTtlMs: 60 * 60 * 1000 }),
        brooks_rentalBookings: usePersistentState<T.RentalBooking[]>('brooks_rentalBookings', getInitialRentalBookings, skipLoad, { deferMs: 1350, syncTtlMs: 30 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_saleVehicles: usePersistentState<T.SaleVehicle[]>('brooks_saleVehicles', getInitialSaleVehicles, skipLoad, { deferMs: 1400, syncTtlMs: 30 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_saleOverheadPackages: usePersistentState<T.SaleOverheadPackage[]>('brooks_saleOverheadPackages', getInitialSaleOverheadPackages, skipLoad, { deferMs: 1450, syncTtlMs: 4 * 60 * 60 * 1000 }),
        brooks_prospects: usePersistentState<T.Prospect[]>('brooks_prospects', getInitialProspects, skipLoad, { deferMs: 1500, syncTtlMs: 30 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_storageBookings: usePersistentState<T.StorageBooking[]>('brooks_storageBookings', getInitialStorageBookings, skipLoad, { deferMs: 1550, syncTtlMs: 60 * 60 * 1000, allowEmptyFromDb: true }),
        brooks_storageLocations: usePersistentState<T.StorageLocation[]>('brooks_storageLocations', getInitialStorageLocations, skipLoad, { deferMs: 1600, syncTtlMs: 4 * 60 * 60 * 1000 }),
        brooks_batteryChargers: usePersistentState<T.BatteryCharger[]>('brooks_batteryChargers', getInitialBatteryChargers, skipLoad, { deferMs: 1650, syncTtlMs: 60 * 60 * 1000 }),
        brooks_nominalCodes: usePersistentState<T.NominalCode[]>('brooks_nominalCodes', getInitialNominalCodes, skipLoad, { deferMs: 1700, syncTtlMs: 4 * 60 * 60 * 1000 }),
        brooks_nominalCodeRules: usePersistentState<T.NominalCodeRule[]>('brooks_nominalCodeRules', getInitialNominalCodeRules, skipLoad, { deferMs: 1750, syncTtlMs: 4 * 60 * 60 * 1000 }),
        brooks_discountCodes: usePersistentState<T.DiscountCode[]>('brooks_discountCodes', getInitialDiscountCodes, skipLoad, { deferMs: 1800, syncTtlMs: 4 * 60 * 60 * 1000 }),
        brooks_financialBaselines: usePersistentState<T.FinancialBaseline[]>('brooks_financialBaselines', getInitialFinancialBaselines, skipLoad, { deferMs: 1850, syncTtlMs: 4 * 60 * 60 * 1000 }),
        brooks_trainingRecords: usePersistentState<T.TrainingRecord[]>('brooks_trainingRecords', getInitialTrainingRecords, skipLoad, { deferMs: 1900, syncTtlMs: 4 * 60 * 60 * 1000 }),
        brooks_auditLog: usePersistentState<T.AuditLogEntry[]>('brooks_auditLog', getInitialAuditLog, skipLoad, { deferMs: 2000, syncTtlMs: 24 * 60 * 60 * 1000, allowEmptyFromDb: true }),
    };
    
    const stateHooksRef = useRef(stateHooks);
    stateHooksRef.current = stateHooks;
    const inFlightRef = useRef<Map<string, Promise<void>>>(new Map());
    const lastManualRefreshRef = useRef<Map<string, number>>(new Map());

    const forceRefresh = useCallback(async (collectionKey: keyof typeof stateHooks) => {
        const keyStr = String(collectionKey);
        const resolvedKey = (keyStr.startsWith('brooks_') ? keyStr : `brooks_${keyStr}`) as keyof typeof stateHooks;
        const hook = stateHooksRef.current[resolvedKey] as UsePersistentStateTuple<any[]> | undefined;
        if (!hook || typeof hook[2] !== 'function') return;

        // Coalesce concurrent refreshes and throttle rapid repeat calls (<5s)
        const existing = inFlightRef.current.get(resolvedKey);
        if (existing) {
            await existing;
            return;
        }
        const lastAt = lastManualRefreshRef.current.get(resolvedKey) || 0;
        if (Date.now() - lastAt < 5000) return;

        const promise = (async () => {
            try {
                await hook[2]();
                lastManualRefreshRef.current.set(resolvedKey, Date.now());
            } finally {
                inFlightRef.current.delete(resolvedKey);
            }
        })();
        inFlightRef.current.set(resolvedKey, promise);
        await promise;
    }, []);

    const saveRecord = useCallback(async <T extends { id: string }>(collectionKey: string, record: T): Promise<T> => {
        const hookKey = `brooks_${collectionKey}` as keyof typeof stateHooks;
        const hook = stateHooksRef.current[hookKey];

        if (!hook) {
            throw new Error(`Invalid collection key for saveRecord: ${collectionKey}`);
        }

        const [, setState] = hook as unknown as UsePersistentStateTuple<T[]>;

        // 1. Update local state
        setState(currentItems => {
            const existingIndex = currentItems.findIndex(item => item.id === record.id);
            if (existingIndex > -1) {
                const newItems = [...currentItems];
                newItems[existingIndex] = record;
                return newItems;
            } else {
                return [...currentItems, record];
            }
        });

        // 2. Persist to Firestore
        try {
            const col = collectionKey.startsWith('brooks_') ? collectionKey : `brooks_${collectionKey}`;
            await saveDocument(col, record);
        } catch (error) {
            console.error(`[saveRecord Error] Failed to persist to ${collectionKey}:`, error);
            throw error;
        }
        
        return record;
    }, []);

    const loadingFlags = Object.values(stateHooks).map(([, , , isLoading]) => isLoading);
    const isDataLoaded = useMemo(() => {
        return loadingFlags.every(flag => !flag);
    }, [loadingFlags]);

    // Auto-seed missing standard universal packages into database only after servicePackages itself has loaded
    const [servicePackages, setServicePackages, , isServicePackagesLoading] = stateHooks.brooks_servicePackages;
    const hasCheckedStandardPackagesRef = useRef(false);
    useEffect(() => {
        if (!isDataLoaded || isServicePackagesLoading || skipLoad || hasCheckedStandardPackagesRef.current) return;
        hasCheckedStandardPackagesRef.current = true;

        if (!Array.isArray(servicePackages)) return;
        const existingIds = new Set(servicePackages.map(p => p.id));
        const missing = STANDARD_GENERIC_SERVICE_PACKAGES.filter(p => !existingIds.has(p.id));

        if (missing.length > 0) {
            console.log(`[AutoSeed] Seeding ${missing.length} missing standard generic service packages to database...`);
            setServicePackages(prev => {
                const updated = [...(prev || [])];
                for (const pkg of missing) {
                    if (!updated.some(u => u.id === pkg.id)) {
                        updated.push(pkg);
                    }
                }
                return updated;
            });

            // Asynchronously persist missing standard packages to Firestore
            missing.forEach(pkg => {
                saveDocument('brooks_servicePackages', pkg).catch(err => {
                    console.warn(`[AutoSeed] Failed to persist package ${pkg.id}:`, err);
                });
            });
        }
    }, [isDataLoaded, skipLoad, servicePackages, setServicePackages]);

    const states = Object.values(stateHooks).map(([state]) => state);
    const value = useMemo(() => {
        const contextValue: Partial<DataContextType> = { forceRefresh, isDataLoaded, saveRecord };
        for (const key in stateHooks) {
            const [state, setState] = stateHooks[key as keyof typeof stateHooks];
            const plainKey = key.replace('brooks_','') as keyof Omit<DataContextType, 'forceRefresh' | 'isDataLoaded' | 'saveRecord'>;
            contextValue[plainKey] = state as any;
            (contextValue as any)[`set${plainKey.charAt(0).toUpperCase() + plainKey.slice(1)}`] = setState;
        }
        return contextValue as DataContextType;
    }, [forceRefresh, isDataLoaded, saveRecord, ...states]);

    return (
        <DataContext.Provider value={value}>
            {isDataLoaded ? children : (
                <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 dark:bg-gray-900">
                    <div className="w-16 h-16 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                    <h2 className="mt-4 text-xl font-semibold text-gray-900 dark:text-white">Synchronizing System Data</h2>
                    <p className="mt-2 text-gray-500 dark:text-gray-400">Please wait while we load your workspace...</p>
                </div>
            )}
        </DataContext.Provider>
    );
};

export const DataContextProvider = DataProvider;

export const useData = () => {
    const context = useContext(DataContext);
    if (!context) {
        // Return a safe mock state for use outside providers (e.g., during printing)
        return {
            jobs: [], setJobs: () => {},
            vehicles: [], setVehicles: () => {},
            customers: [], setCustomers: () => {},
            estimates: [], setEstimates: () => {},
            invoices: [], setInvoices: () => {},
            purchaseOrders: [], setPurchaseOrders: () => {},
            purchases: [], setPurchases: () => {},
            parts: [], setParts: () => {},
            servicePackages: [], setServicePackages: () => {},
            suppliers: [], setSuppliers: () => {},
            engineers: [], setEngineers: () => {},
            lifts: [], setLifts: () => {},
            rentalVehicles: [], setRentalVehicles: () => {},
            rentalBookings: [], setRentalBookings: () => {},
            saleVehicles: [], setSaleVehicles: () => {},
            saleOverheadPackages: [], setSaleOverheadPackages: () => {},
            prospects: [], setProspects: () => {},
            storageBookings: [], setStorageBookings: () => {},
            storageLocations: [], setStorageLocations: () => {},
            batteryChargers: [], setBatteryChargers: () => {},
            nominalCodes: [], setNominalCodes: () => {},
            nominalCodeRules: [], setNominalCodeRules: () => {},
            absenceRequests: [], setAbsenceRequests: () => {},
            inquiries: [], setInquiries: () => {},
            reminders: [], setReminders: () => {},
            auditLog: [], setAuditLog: () => {},
            businessEntities: [], setBusinessEntities: () => {},
            taxRates: [], setTaxRates: () => {},
            roles: [], setRoles: () => {},
            inspectionDiagrams: [], setInspectionDiagrams: () => {},
            inspectionTemplates: [], setInspectionTemplates: () => {},
            discountCodes: [], setDiscountCodes: () => {},
            financialBaselines: [], setFinancialBaselines: () => {},
            trainingRecords: [], setTrainingRecords: () => {},
            forceRefresh: async () => {},
            isDataLoaded: true,
            saveRecord: async (_col: string, record: any) => record
        } as DataContextType;
    }
    return context;
};

export default DataProvider;
