import { useState, useEffect, useCallback, useRef } from 'react';
import { getAll } from '../db'; // Firestore fetcher
import { idbGet, idbSet, idbClear } from '../db/idb'; // Our new IndexedDB utility

export type UsePersistentStateTuple<T> = [T, React.Dispatch<React.SetStateAction<T>>, () => Promise<void>, boolean];

export interface UsePersistentStateOptions {
    deferMs?: number;
    /** Minimum ms between automatic background Firestore full-collection reads when IndexedDB cache is present. */
    syncTtlMs?: number;
    /** When true, an empty Firestore collection ([]) stays [] instead of falling back to seed initialValue. */
    allowEmptyFromDb?: boolean;
}

const SYNC_TS_PREFIX = 'brooks_sync_ts_v2_';

/**
 * A hook to manage state that is persisted in IndexedDB and synchronized with Firestore.
 * Supports two-phase loading: instant IndexedDB cache hydration followed by background Firestore sync.
 */
export function usePersistentState<T>(
    key: string,
    initialValue: T | (() => T),
    skipLoad = false,
    options?: UsePersistentStateOptions
): UsePersistentStateTuple<T> {
    const deferMs = options?.deferMs ?? 0;
    const syncTtlMs = options?.syncTtlMs ?? 5 * 60 * 1000;
    const allowEmptyFromDb = options?.allowEmptyFromDb ?? false;

    // Initialize state with the provided default initialValue (or empty array if transactional allowEmptyFromDb).
    // The actual state will be loaded asynchronously from IndexedDB and/or Firestore.
    const [state, setState] = useState<T>(() => {
        if (allowEmptyFromDb) return ([] as unknown) as T;
        return typeof initialValue === 'function' ? (initialValue as () => T)() : initialValue;
    });
    
    // Flag to prevent writing to IndexedDB before the initial state has been loaded.
    const [isInitialized, setIsInitialized] = useState(false);
    const [isLoading, setIsLoading] = useState(!skipLoad && deferMs === 0);
    const skipNextIdbWriteRef = useRef(true);
    const stateRef = useRef(state);
    stateRef.current = state;

    // Function to refresh data from Firestore, update IndexedDB cache, and update the component state.
    const refreshStateFromDb = useCallback(async () => {
        if (skipLoad) return;
        try {
            const dbValue = await getAll(key); // Fetches all documents from the Firestore collection.
            const derivedInitialValue = typeof initialValue === 'function' ? (initialValue as () => T)() : initialValue;
            
            const newState = allowEmptyFromDb
                ? (Array.isArray(dbValue) ? dbValue : [])
                : ((dbValue && (dbValue as any[]).length > 0) ? dbValue : derivedInitialValue);

            // Guard: never overwrite non-empty local/cached data with an empty array from a transient Firestore read
            if (
                allowEmptyFromDb &&
                Array.isArray(newState) &&
                newState.length === 0 &&
                Array.isArray(stateRef.current) &&
                stateRef.current.length > 0
            ) {
                console.warn(`[Sync] Firestore returned 0 records for '${key}' while ${stateRef.current.length} cached record(s) exist; keeping cached data.`);
                return;
            }
            
            skipNextIdbWriteRef.current = true;
            await idbSet(key, newState); // Update the IndexedDB cache.
            try { localStorage.setItem(`${SYNC_TS_PREFIX}${key}`, String(Date.now())); } catch {}
            setState(newState as T);     // Update the React state.
        } catch (error) {
            console.error(`[Sync] Failed to refresh '${key}' from Firestore:`, error);
        }
    }, [key, initialValue, skipLoad, allowEmptyFromDb]);

    // Effect to load initial data on component mount (Part 1: instant cache, Part 2: background Firestore sync).
    useEffect(() => {
        if (skipLoad) {
            setIsLoading(false);
            setIsInitialized(false);
            return;
        }
        if (deferMs === 0) {
            setIsLoading(true);
        }

        let isMounted = true;
        let bgTimer: ReturnType<typeof setTimeout> | null = null;

        const loadInitialState = async () => {
            // 1. Try to load from IndexedDB cache for an instant initial render.
            const cachedState = await idbGet<T>(key);
            const hasUsableCache = cachedState !== undefined && (!Array.isArray(cachedState) || cachedState.length > 0);
            
            if (isMounted && cachedState !== undefined) {
                skipNextIdbWriteRef.current = true;
                setState(cachedState);
                // Cache hydrated — unblock UI immediately while Firestore syncs in background
                if (hasUsableCache) {
                    setIsLoading(false);
                    setIsInitialized(true);
                }
            }

            // 2. Refresh data from Firestore in the background only if cache is missing, empty, or stale past syncTtlMs.
            let isCacheFresh = false;
            if (hasUsableCache && syncTtlMs > 0) {
                try {
                    const lastSynced = Number(localStorage.getItem(`${SYNC_TS_PREFIX}${key}`) || 0);
                    if (lastSynced > 0 && Date.now() - lastSynced < syncTtlMs) {
                        isCacheFresh = true;
                    }
                } catch {}
            }

            if (isCacheFresh) {
                if (isMounted) {
                    setIsInitialized(true);
                    setIsLoading(false);
                }
                return;
            }

            const runBgSync = async () => {
                await refreshStateFromDb();
                if (isMounted) {
                    setIsInitialized(true);
                    setIsLoading(false);
                }
            };

            if (deferMs > 0 && hasUsableCache) {
                bgTimer = setTimeout(() => {
                    if (isMounted) {
                        runBgSync();
                    }
                }, deferMs);
            } else {
                await runBgSync();
            }
        };

        loadInitialState();

        return () => {
            isMounted = false;
            if (bgTimer) clearTimeout(bgTimer);
        };
    }, [key, refreshStateFromDb, skipLoad, deferMs, syncTtlMs]);

    // Effect to persist local user state changes to the IndexedDB cache.
    useEffect(() => {
        if (!isInitialized || skipLoad) {
            return;
        }
        if (skipNextIdbWriteRef.current) {
            skipNextIdbWriteRef.current = false;
            return;
        }

        idbSet(key, state).catch(err => console.warn(`[Cache] Failed to save '${key}':`, err));
    }, [key, state, isInitialized, skipLoad]);

    return [state, setState, refreshStateFromDb, isLoading];
}

// Function to clear the entire IndexedDB cache.
export const clearAllPersistentData = async () => {
    await idbClear();
    console.log('All persistent cache data in IndexedDB has been cleared.');
};
