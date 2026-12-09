import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { storage } from '../config/firebaseConfig';
import { getItem, setItem } from '../db';
import { TestRideBooking } from '../../types';

const TEST_RIDES_STORAGE_KEY = 'brooks_test_rides';

export const getTestRideBookings = async (): Promise<TestRideBooking[]> => {
    try {
        const list = await getItem<TestRideBooking[]>(TEST_RIDES_STORAGE_KEY);
        return Array.isArray(list) ? list : [];
    } catch (err) {
        console.error('Failed to load test ride bookings:', err);
        return [];
    }
};

export const saveTestRideBookings = async (list: TestRideBooking[]): Promise<void> => {
    await setItem(TEST_RIDES_STORAGE_KEY, list);
};

export const upsertTestRideBooking = async (booking: TestRideBooking): Promise<TestRideBooking[]> => {
    const existing = await getTestRideBookings();
    const exists = existing.some(b => b.id === booking.id);
    const next = exists
        ? existing.map(b => (b.id === booking.id ? booking : b))
        : [booking, ...existing];
    await saveTestRideBookings(next);
    return next;
};

export const uploadDrivingLicencePhoto = async (
    bookingId: string,
    side: 'front' | 'back',
    file: File
): Promise<{ url: string; path: string }> => {
    const ext = (file.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '');
    const storagePath = `compliance-ids/${bookingId}/licence_${side}_${Date.now()}.${ext}`;
    const storageRef = ref(storage, storagePath);

    await uploadBytes(storageRef, file, {
        contentType: file.type || 'image/jpeg',
    });
    const url = await getDownloadURL(storageRef);
    return { url, path: storagePath };
};

export const purgeBookingLicenceMedia = async (booking: TestRideBooking): Promise<TestRideBooking> => {
    const paths = [booking.licenceFrontPath, booking.licenceBackPath].filter(Boolean) as string[];
    for (const path of paths) {
        try {
            await deleteObject(ref(storage, path));
        } catch (err) {
            console.warn('Licence media delete warning (may already be purged):', err);
        }
    }
    const updated: TestRideBooking = {
        ...booking,
        licenceFrontUrl: undefined,
        licenceFrontPath: undefined,
        licenceBackUrl: undefined,
        licenceBackPath: undefined,
        dvlaCheckCode: undefined,
        licencePurgedAt: new Date().toISOString(),
    };
    await upsertTestRideBooking(updated);
    return updated;
};

export const computeLicenceExpiryIso = (daysFromNow = 14): string => {
    const d = new Date();
    d.setDate(d.getDate() + daysFromNow);
    return d.toISOString();
};
