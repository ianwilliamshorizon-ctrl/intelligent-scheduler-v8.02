export * from '../../types';

import { 
    doc, 
    getDoc, 
    setDoc, 
    deleteDoc, 
    collection, 
    getDocs,
    onSnapshot, 
    runTransaction,
    query, 
    WithFieldValue,
    writeBatch
} from 'firebase/firestore';

// We import the single source of truth for 'auth' and 'db' 
// which is now correctly configured to use (default)
import { auth, db, storage } from '../config/firebaseConfig';
import { ref, uploadString, getDownloadURL, listAll, deleteObject } from 'firebase/storage';
import { idbSet, idbGet, idbKeys, idbDel } from './idb';
import { normalizeCustomer } from '../utils/customerUtils';

/**
 * COLLECTION NAMES
 */
export const COLLECTIONS = {
    PACKAGES: 'brooks_servicePackages',
    SETTINGS: 'brooks_settings',
    COUNTERS: 'brooks_counters'
};

/**
 * STORAGE TYPE HELPERS
 */
export const getStorageType = () => 'firestore';
export const getStorageTypeString = () => 'firestore';

/**
 * DATA CLEANING
 * Ensures undefined values don't crash Firestore
 */
const cleanDataForFirestore = (data: any) => {
    return JSON.parse(JSON.stringify(data, (key, value) => 
        value === undefined ? null : value
    ));
};

/**
 * REAL-TIME SUBSCRIPTION
 */
export const subscribeToCollection = <T>(
    collectionName: string, 
    callback: (data: T[]) => void
): () => void => {
    if (!db) return () => {};
    const q = query(collection(db, collectionName));
    return onSnapshot(q, { includeMetadataChanges: true }, (snapshot) => {
        if (snapshot.metadata.fromCache && snapshot.docs.length === 0) return; 

        const items = snapshot.docs.map(doc => {
            const data = {
                ...doc.data(),
                id: doc.id
            };
            return (collectionName === 'brooks_customers' ? normalizeCustomer(data) : data);
        }) as unknown as T[];
        
        // Alphabetical sorting logic from your original file
        const sortedItems = items.sort((a: any, b: any) => {
            const valA = (a.name || a.label || a.id || '').toLowerCase();
            const valB = (b.name || b.label || b.id || '').toLowerCase();
            if (valA instanceof Date && valB instanceof Date) {
                return valA.getTime() - valB.getTime();
            }
            return valA.localeCompare(valB);
        });
        
        callback(sortedItems);
    }, (error) => {
        console.error(`[Firestore Subscription Error] ${collectionName}:`, error);
    });
};

/**
 * FETCH ALL DOCUMENTS
 */
export const getAll = async <T>(collectionName: string): Promise<T[]> => {
    if (!db) {
        throw new Error(`[Firestore getAll] Firestore not initialized for ${collectionName}`);
    }
    try {
        const snapshot = await getDocs(collection(db, collectionName));
        return snapshot.docs.map(doc => {
            const data = { ...doc.data(), id: doc.id };
            return (collectionName === 'brooks_customers' ? normalizeCustomer(data) : data);
        }) as T[];
    } catch (err: any) {
        if (err?.code === 'unavailable') {
            console.warn(`[Firestore getAll Warning] ${collectionName} is unavailable offline.`);
        } else {
            console.error(`[Firestore getAll Error] ${collectionName}:`, err);
        }
        throw err;
    }
};

/**
 * FETCH SINGLE DOCUMENT BY ID
 */
export const getDocument = async <T>(collectionName: string, docId: string): Promise<T | null> => {
    if (!db) return null;
    try {
        const snap = await getDoc(doc(db, collectionName, docId));
        if (snap.exists()) {
            const data = { ...snap.data(), id: snap.id };
            return (collectionName === 'brooks_customers' ? normalizeCustomer(data) : data) as unknown as T;
        }
    } catch (err: any) {
        if (err?.code === 'unavailable') {
            console.warn(`[Firestore getDocument Warning] ${collectionName}/${docId} is unavailable offline.`);
        } else {
            console.error(`[Firestore getDocument Error] ${collectionName}/${docId}:`, err);
        }
    }
    return null;
};

/**
 * SAVE/UPDATE DOCUMENT
 */
export const saveDocument = async <T extends { id: string }> (
    collectionName: string, 
    data: WithFieldValue<T>
): Promise<void> => {
    if (!db) return;
    const docId = String(data.id);
    const docRef = doc(db, collectionName, docId);
    try {
        const payload = collectionName === 'brooks_customers' ? normalizeCustomer(data as any) : data;
        const cleaned = cleanDataForFirestore(payload);
        await setDoc(docRef, cleaned, { merge: true });
        console.log(`✅ [DB] Document Saved: ${collectionName}/${docId}`);
    } catch (err) {
        console.error(`❌ [DB] Save Failed: ${docId}`, err);
        throw err;
    }
};

/**
 * DELETE DOCUMENT
 */
export const deleteDocument = async (collectionName: string, docId: string): Promise<void> => {
    if (!db) return;
    try {
        await deleteDoc(doc(db, collectionName, docId));
        console.log(`🗑️ [DB] Document Deleted: ${docId}`);
    } catch (err) {
        console.error(`❌ [DB] Delete Failed: ${docId}`, err);
    }
};

/**
 * SEQUENCE GENERATOR (TRANSACTIONAL)
 * Used for Job IDs and other incrementing numbers
 */
export const generateSequenceId = async (prefix: string, entityShortCode: string): Promise<string> => {
    if (!db) return `${entityShortCode}${prefix}${Math.floor(100000 + Math.random() * 900000)}`;
    const counterRef = doc(db, COLLECTIONS.COUNTERS, `${entityShortCode}_${prefix}`);
    try {
        const newId = await runTransaction(db, async (transaction) => {
            const counterDoc = await transaction.get(counterRef);
            let currentCount = counterDoc.exists() ? (counterDoc.data() as any).count || 0 : 0;
            const nextCount = currentCount + 1;
            transaction.set(counterRef, { count: nextCount }, { merge: true });
            return nextCount;
        });
        return `${entityShortCode}${prefix}${String(newId).padStart(6, '0')}`;
    } catch (e) {
        console.error("Sequence Error:", e);
        // Fallback to random ID if transaction fails
        return `${entityShortCode}${prefix}${Math.floor(100000 + Math.random() * 900000)}`;
    }
};

/**
 * RESTORE A FULL COLLECTION (IndexedDB + Firestore batch replace)
 */
export const restoreCollectionData = async (collectionKey: string, records: any[]): Promise<void> => {
    const safeRecords = Array.isArray(records) ? records.filter(r => r && r.id) : [];
    try {
        await idbSet(collectionKey, safeRecords);
    } catch (e) {
        console.warn(`[Restore] IndexedDB update warning for ${collectionKey}:`, e);
    }

    if (!db) return;

    const colRef = collection(db, collectionKey);
    const incomingIds = new Set(safeRecords.map(r => String(r.id)));
    const existingSnap = await getDocs(colRef);

    const ops: Array<{ type: 'set' | 'delete'; id: string; data?: any }> = [];
    existingSnap.forEach(docSnap => {
        if (!incomingIds.has(docSnap.id)) {
            ops.push({ type: 'delete', id: docSnap.id });
        }
    });
    for (const rec of safeRecords) {
        ops.push({ type: 'set', id: String(rec.id), data: cleanDataForFirestore(rec) });
    }

    const batchLimit = 400;
    for (let i = 0; i < ops.length; i += batchLimit) {
        const batch = writeBatch(db);
        const chunk = ops.slice(i, i + batchLimit);
        for (const op of chunk) {
            const refDoc = doc(colRef, op.id);
            if (op.type === 'delete') {
                batch.delete(refDoc);
            } else {
                batch.set(refDoc, op.data);
            }
        }
        await batch.commit();
    }
};

/**
 * SIMPLE KEY/VALUE STORAGE (SETTINGS)
 */
export const setItem = async (key: string, value: any) => {
    if (key.startsWith('brooks_') && Array.isArray(value)) {
        await restoreCollectionData(key, value);
        return;
    }
    if (!db) return;
    const docRef = doc(db, COLLECTIONS.SETTINGS, key);
    const cleanValue = cleanDataForFirestore(value);
    const payload = (typeof cleanValue !== 'object' || Array.isArray(cleanValue)) 
        ? { value: cleanValue } : cleanValue;
    await setDoc(docRef, payload, { merge: true });
};

/**
 * GET SETTING
 */
export const getItem = async <T>(key: string): Promise<T | null> => {
    if (!db) return null;
    try {
        const snap = await getDoc(doc(db, COLLECTIONS.SETTINGS, key));
        if (snap.exists()) {
            const data = snap.data();
            return (data.value !== undefined ? data.value : data) as T;
        }
    } catch (err: any) {
        if (err?.code === 'unavailable') {
            console.warn(`[DB getItem Warning] ${key} is unavailable offline.`);
        } else {
            console.error(`[DB getItem Error] ${key}:`, err);
        }
    }
    return null;
};

/**
 * CLEAR STORE
 */
export const clearStore = async () => {
    console.warn("Manual clear required in Firebase Console for Firestore storage.");
};

/**
 * FIREBASE STORAGE HELPERS (For Large Backups)
 */
export const uploadToStorage = async (path: string, data: any): Promise<string> => {
    if (!storage) throw new Error("Storage not initialized");
    const storageRef = ref(storage, path);
    const jsonString = JSON.stringify(data);
    await uploadString(storageRef, jsonString, 'raw', { contentType: 'application/json' });
    return await getDownloadURL(storageRef);
};

export const downloadFromStorage = async <T>(path: string): Promise<T | null> => {
    if (!storage) return null;
    const storageRef = ref(storage, path);
    try {
        const url = await getDownloadURL(storageRef);
        const response = await fetch(url);
        return await response.json() as T;
    } catch (err) {
        console.error(`[Storage Download Error] ${path}:`, err);
        return null;
    }
};

export const listStorageFiles = async (directory: string): Promise<string[]> => {
    if (!storage) return [];
    const listRef = ref(storage, directory);
    try {
        const res = await listAll(listRef);
        return res.items.map(item => item.fullPath);
    } catch (err) {
        console.error(`[Storage List Error] ${directory}:`, err);
        return [];
    }
};

export const deleteFromStorage = async (path: string): Promise<void> => {
    if (!storage) return;
    const storageRef = ref(storage, path);
    try {
        await deleteObject(storageRef);
    } catch (err) {
        console.error(`[Storage Delete Error] ${path}:`, err);
    }
};

// Re-exporting auth, db and storage to maintain compatibility
export { auth, db, storage };