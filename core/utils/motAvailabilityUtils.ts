import { AbsenceRequest, Engineer, User } from '../../types';

export interface MotTesterInfo {
    id: string;
    userId?: string;
    name: string;
    entityId?: string;
}

export interface MotTesterDayAvailability {
    date: string;
    totalTesters: number;
    availableTesters: MotTesterInfo[];
    absentTesters: { tester: MotTesterInfo; absence: AbsenceRequest }[];
    hasAvailableTester: boolean;
}

const isMotRoleOrSpec = (value?: string | null): boolean => {
    if (!value) return false;
    const normalized = value.toLowerCase().trim();
    return normalized === 'mot tester' || normalized.includes('mot tester') || /\bmot\b/.test(normalized);
};

/**
 * Resolves all active MOT Testers for a given entity (or all entities if entityId is 'all' / omitted).
 * Checks both User roles ('MOT Tester') and Engineer specializations.
 */
export const getMotTestersForEntity = (
    users: User[] = [],
    engineers: Engineer[] = [],
    entityId?: string
): MotTesterInfo[] => {
    const testersByKey = new Map<string, MotTesterInfo>();
    const matchesEntity = (eid?: string | null) => {
        if (!entityId || entityId === 'all') return true;
        if (!eid) return false;
        return eid === entityId;
    };

    (users || []).forEach(u => {
        if (u.status === 'disabled') return;
        const isTester = Boolean(u.isMotTester) || Boolean(u.motTesterId?.trim()) || isMotRoleOrSpec(u.role);
        if (!isTester) return;
        const effectiveEntityId = u.transferredToEntityId || u.preferredEntityId;
        if (!matchesEntity(effectiveEntityId)) return;

        const key = (u.engineerId || u.id || u.name || '').toLowerCase().trim();
        if (!key) return;
        testersByKey.set(key, {
            id: u.engineerId || u.id,
            userId: u.id,
            name: u.name || u.email || 'MOT Tester',
            entityId: effectiveEntityId || undefined,
        });
    });

    (engineers || []).forEach(eng => {
        if (!isMotRoleOrSpec(eng.specialization)) return;
        const effectiveEntityId = eng.transferredToEntityId || eng.entityId;
        if (!matchesEntity(effectiveEntityId)) return;

        const matchedUser = (users || []).find(
            u =>
                u.id === eng.id ||
                (u.engineerId && u.engineerId === eng.id) ||
                (u.name && eng.name && u.name.toLowerCase().trim() === eng.name.toLowerCase().trim())
        );
        if (matchedUser && matchedUser.status === 'disabled') return;

        const key = (matchedUser?.engineerId || matchedUser?.id || eng.id || eng.name || '').toLowerCase().trim();
        if (!key || testersByKey.has(key)) return;

        testersByKey.set(key, {
            id: eng.id,
            userId: matchedUser?.id || eng.id,
            name: matchedUser?.name || eng.name,
            entityId: effectiveEntityId || undefined,
        });
    });

    return Array.from(testersByKey.values());
};

/**
 * Checks MOT Tester availability on a specific YYYY-MM-DD date against Approved/Pending absences.
 */
export const getMotTesterAvailabilityForDate = (
    date: string,
    entityId: string | undefined,
    users: User[] = [],
    engineers: Engineer[] = [],
    absenceRequests: AbsenceRequest[] = []
): MotTesterDayAvailability => {
    const testers = getMotTestersForEntity(users, engineers, entityId);
    const availableTesters: MotTesterInfo[] = [];
    const absentTesters: { tester: MotTesterInfo; absence: AbsenceRequest }[] = [];

    testers.forEach(tester => {
        const absence = (absenceRequests || []).find(req => {
            if (req.status !== 'Approved' && req.status !== 'Pending') return false;
            const matchesTester =
                req.userId === tester.userId ||
                req.userId === tester.id;
            if (!matchesTester) return false;
            return !!req.startDate && !!req.endDate && req.startDate <= date && date <= req.endDate;
        });

        if (absence) {
            absentTesters.push({ tester, absence });
        } else {
            availableTesters.push(tester);
        }
    });

    return {
        date,
        totalTesters: testers.length,
        availableTesters,
        absentTesters,
        hasAvailableTester: availableTesters.length > 0,
    };
};
