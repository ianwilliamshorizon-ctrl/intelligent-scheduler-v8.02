import { Job, JobSegment, Inquiry } from '../../types';

/** Formats a Date object to YYYY-MM-DD string using UTC values to avoid timezone issues */
export const formatDate = (date: Date): string => {
    if (!date) return '';
    const year = date.getUTCFullYear();
    const month = (date.getUTCMonth() + 1).toString().padStart(2, '0');
    const day = date.getUTCDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
};

/** * Converts date string (YYYY-MM-DD) to Date object, using UTC.
 * FIXED: Added safety check to prevent "split of undefined" crash.
 */
export const dateStringToDate = (dateString: string): Date => {
    if (!dateString || typeof dateString !== 'string') {
        // Return a default date (today) to prevent the app from crashing
        console.warn('dateStringToDate received invalid string:', dateString);
        const now = new Date();
        return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    }
    const parts = dateString.split('-').map(Number);
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
};

/** Gets a relative date (today, tomorrow, etc.) as a YYYY-MM-DD string in UTC */
export const getRelativeDate = (offsetDays: number): string => {
    const today = new Date();
    const utcDate = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
    utcDate.setUTCDate(utcDate.getUTCDate() + offsetDays);
    return formatDate(utcDate);
};

/** Get today's date as YYYY-MM-DD string using local time */
export const getTodayISOString = (): string => {
    const now = new Date();
    const year = now.getFullYear();
    const month = (now.getMonth() + 1).toString().padStart(2, '0');
    const day = now.getDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
};

/** Get a future date as YYYY-MM-DD string using local time */
export const getFutureDateISOString = (daysToAdd: number): string => {
    const date = new Date();
    date.setDate(date.getDate() + daysToAdd);
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
};

/** Adds days to a YYYY-MM-DD date string and returns a new YYYY-MM-DD string (UTC-safe) */
export const addDaysToDateStr = (dateStr: string, daysToAdd: number): string => {
    if (!dateStr) return getRelativeDate(daysToAdd);
    try {
        const parts = dateStr.split('T')[0].split('-');
        const year = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10) - 1;
        const day = parseInt(parts[2], 10);
        const d = new Date(Date.UTC(year, month, day));
        d.setUTCDate(d.getUTCDate() + daysToAdd);
        return formatDate(d);
    } catch {
        return getRelativeDate(daysToAdd);
    }
};

/**
 * Returns the following working day (skipping Saturday and Sunday) as YYYY-MM-DD.
 * e.g. Monday -> Tuesday, Friday -> Monday, Saturday -> Monday, Sunday -> Monday
 */
export const getNextWorkingDay = (fromDate?: Date | string): string => {
    let d: Date;
    if (!fromDate) {
        d = new Date();
    } else if (typeof fromDate === 'string') {
        d = dateStringToDate(fromDate.split('T')[0]);
    } else {
        d = new Date(fromDate.getTime());
    }

    if (isNaN(d.getTime())) {
        d = new Date();
    }

    // Advance to next calendar day
    d.setUTCDate(d.getUTCDate() + 1);

    // Skip Saturday (6) and Sunday (0)
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
        d.setUTCDate(d.getUTCDate() + 1);
    }

    return formatDate(d);
};

/** * Formats a date string (YYYY-MM-DD) into a more readable format.
 * FIXED: Added safety check to prevent crash on undefined.
 */
export const formatReadableDate = (dateString: string): string => {
    if (!dateString) return 'TBD';
    try {
        const date = dateStringToDate(dateString);
        return date.toLocaleDateString('en-GB', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            timeZone: 'UTC' 
        });
    } catch (e) {
        return 'Invalid Date';
    }
};

/** Formats a scheduled arrival date nicely with relative day awareness (e.g. "Today (Thu, 10 Sep 2026)", "Tomorrow (Fri, 11 Sep 2026)", or "Wed, 16 Sep 2026") */
export const formatScheduledArrivalDate = (dateString?: string): string => {
    if (!dateString) return 'Unscheduled';
    try {
        const cleanDate = dateString.split('T')[0];
        const todayStr = getTodayISOString();
        const tomorrowStr = getFutureDateISOString(1);

        const date = dateStringToDate(cleanDate);
        const formatted = date.toLocaleDateString('en-GB', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            timeZone: 'UTC'
        });

        if (cleanDate === todayStr) {
            return `Today (${formatted})`;
        }
        if (cleanDate === tomorrowStr) {
            return `Tomorrow (${formatted})`;
        }
        return formatted;
    } catch {
        return dateString;
    }
};

/**
 * Resolves the effective, live scheduled date for a Job.
 * Prioritizes active (non-cancelled) segment dates over job.scheduledDate,
 * ensuring that if the card was moved on the scheduler, the latest scheduled date is returned.
 */
export const getEffectiveJobScheduledDate = (job?: Job | null): string | null => {
    if (!job) return null;

    if (Array.isArray(job.segments) && job.segments.length > 0) {
        const validSegmentDates = job.segments
            .filter(s => s && s.status !== 'Cancelled' && s.date)
            .map(s => s.date!)
            .sort();

        if (validSegmentDates.length > 0) {
            return validSegmentDates[0];
        }
    }

    if (job.scheduledDate) {
        return job.scheduledDate;
    }

    return null;
};

/**
 * Resolves the effective scheduled date for an inquiry, prioritizing the linked job's
 * live schedule (and segments) over stale dates from when the inquiry card was originally created.
 */
export const getEffectiveInquiryScheduledDate = (inquiry: Inquiry, job?: Job | null): string | null => {
    // 1. Live scheduled date from linked job if present
    const jobDate = getEffectiveJobScheduledDate(job);
    if (jobDate) return jobDate;

    // 2. Explicit expected scheduled date on inquiry
    if (inquiry.expectedScheduledDate) return inquiry.expectedScheduledDate;
    if ((inquiry as any).scheduledDate) return (inquiry as any).scheduledDate;

    // 3. Fallback to follow-up date if inquiry is marked Scheduled
    if (inquiry.status === 'Scheduled' && inquiry.followUpDate) return inquiry.followUpDate;

    return null;
};

/** Adds a number of days to a Date object, returns a new Date object */
export const addDays = (date: Date, days: number): Date => {
    const newDate = new Date(date.valueOf());
    newDate.setUTCDate(newDate.getUTCDate() + days);
    return newDate;
};

/** Calculates the number of full days between two Date objects */
export const daysBetween = (startDate: Date, endDate: Date): number => {
    const oneDay = 1000 * 60 * 60 * 24;
    return Math.floor((endDate.getTime() - startDate.getTime()) / oneDay);
};

/** Gets the next valid working date, skipping Sundays and specified Bank Holidays. */
export const getNextValidWorkingDate = (startDateStr: string, bankHolidays: string[]): string => {
    let date = dateStringToDate(startDateStr);
    date.setUTCDate(date.getUTCDate() + 1);
    
    while (true) {
        const dateStr = formatDate(date);
        const dayOfWeek = date.getUTCDay(); 
        const isHoliday = (bankHolidays || []).includes(dateStr);
        
        if (dayOfWeek !== 0 && !isHoliday) {
            return dateStr;
        }
        date.setUTCDate(date.getUTCDate() + 1);
        if (date.getUTCDate() > 365) break; // Safety break
    }
    return formatDate(date);
};

/** Splits a job into daily 8-hour segments - Fixed with engineerId */
export const splitJobIntoSegments = (job: Pick<Job, 'estimatedHours' | 'scheduledDate' | 'description'>): JobSegment[] => {
    const { estimatedHours, scheduledDate } = job;
    const segments: JobSegment[] = [];
    let remainingHours = estimatedHours;
    let currentDate = scheduledDate ? dateStringToDate(scheduledDate) : dateStringToDate(getRelativeDate(0));
    
    while (remainingHours > 0) {
        const duration = Math.min(remainingHours, 8); 
        
        if (currentDate.getUTCDay() === 0) {
             currentDate.setUTCDate(currentDate.getUTCDate() + 1);
             continue;
        }

        segments.push({
            id: crypto.randomUUID(),
            segmentId: crypto.randomUUID(), 
            description: job.description || 'Job Segment',
            duration: duration, 
            date: formatDate(currentDate),
            scheduledStartSegment: null as any,
            allocatedLift: null as any,
            engineerId: null as any,
            status: 'Unallocated',
        });
        
        remainingHours -= duration;
        currentDate.setUTCDate(currentDate.getUTCDate() + 1); 
    }
    
    return segments;
};

/** Calculates the number of working days between two dates. */
export const calculateWorkingDays = (startDateStr: string, endDateStr: string, holidays: Set<string>): number => {
    if (!startDateStr || !endDateStr) return 0;
    const startDate = dateStringToDate(startDateStr);
    const endDate = dateStringToDate(endDateStr);
    if (startDate > endDate) return 0;

    let count = 0;
    let currentDate = new Date(startDate);
    while (currentDate <= endDate) {
        const dayOfWeek = currentDate.getUTCDay();
        const dateStr = formatDate(currentDate);
        if (dayOfWeek >= 1 && dayOfWeek <= 5 && !(holidays?.has(dateStr))) {
            count++;
        }
        currentDate.setUTCDate(currentDate.getUTCDate() + 1);
    }
    return count;
};

/** Finds the end date after working days. */
export const findEndDateAfterWorkingDays = (startDateStr: string, workingDaysToTake: number, holidays: Set<string>): string => {
    if (!startDateStr || workingDaysToTake <= 0) return startDateStr;
    const isWorkingDay = (date: Date): boolean => {
        const dayOfWeek = date.getUTCDay();
        const dateStr = formatDate(date);
        return dayOfWeek >= 1 && dayOfWeek <= 5 && !(holidays?.has(dateStr));
    };
    let daysLeft = Math.ceil(workingDaysToTake);
    let currentDate = dateStringToDate(startDateStr);
    while(!isWorkingDay(currentDate)) {
        currentDate = addDays(currentDate, 1);
    }
    daysLeft--;
    while (daysLeft > 0) {
        currentDate = addDays(currentDate, 1);
        if (isWorkingDay(currentDate)) {
            daysLeft--;
        }
    }
    return formatDate(currentDate);
};

export const getStartOfWeek = (date: Date): Date => {
    const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const day = d.getUTCDay();
    const diff = d.getUTCDate() - day + (day === 0 ? -6 : 1); 
    return new Date(d.setUTCDate(diff));
};

/** New helper to calculate staff-adjusted capacity */
export const getNetCapacityForDate = (date: string, baseCapacity: number, absencesByDate: Map<string, number>): number => {
    const absenceReduction = absencesByDate.get(date) || 0;
    return Math.max(0, baseCapacity - absenceReduction);
};

/**
 * Calculates total booked workshop hours for a given date (YYYY-MM-DD),
 * counting both allocated and unallocated work while excluding Cancelled, Archived, and Paused jobs/segments.
 */
export const getBookedHoursForDate = (
    jobs: Job[],
    dateStr: string,
    entityId?: string
): number => {
    let total = 0;
    for (const job of jobs || []) {
        if (!job) continue;
        if (entityId && entityId !== 'all' && job.entityId !== entityId) continue;
        if (job.status === 'Cancelled' || job.status === 'Archived' || job.status === 'Paused') continue;

        const segments = Array.isArray(job.segments) ? job.segments : [];
        if (segments.length > 0) {
            for (const segment of segments) {
                if (
                    segment.date === dateStr &&
                    segment.status !== 'Cancelled' &&
                    segment.status !== 'Paused'
                ) {
                    total += Number(segment.duration) || 0;
                }
            }
        } else if (job.scheduledDate === dateStr) {
            total += Number(job.estimatedHours) || 0;
        }
    }
    return total;
};

/** Updated findNextAvailableDate with absence support and segments protection */
export const findNextAvailableDate = (
    startDate: string, 
    jobHours: number, 
    jobs: Job[], 
    maxCapacity: number,
    absencesByDate?: Map<string, number>
): string => {
    let currentDate = dateStringToDate(startDate);
    currentDate.setUTCDate(currentDate.getUTCDate() + 1);

    for (let i = 0; i < 365; i++) {
        if (currentDate.getUTCDay() === 0) {
            currentDate.setUTCDate(currentDate.getUTCDate() + 1);
            continue;
        }

        const dateString = formatDate(currentDate);
        const actualCapacity = absencesByDate 
            ? getNetCapacityForDate(dateString, maxCapacity, absencesByDate)
            : maxCapacity;

        const dailyHours = getBookedHoursForDate(jobs, dateString);

        const hoursToFitOnFirstDay = Math.min(jobHours, 8);
        if (dailyHours + hoursToFitOnFirstDay <= actualCapacity) {
            return dateString;
        }

        currentDate.setUTCDate(currentDate.getUTCDate() + 1);
    }

    return formatDate(currentDate);
};

export const isWithinDateRange = (itemDateString?: string, startDate?: string, endDate?: string): boolean => {
    if (!startDate && !endDate) return true;
    if (!itemDateString) return false;
    const normalizedItemDate = itemDateString.substring(0, 10);
    if (startDate && normalizedItemDate < startDate) return false;
    if (endDate && normalizedItemDate > endDate) return false;
    return true;
};

export interface WorkingDaySlice {
    date: string;
    hours: number;
    dayIndex: number;
    totalDays: number;
}

/**
 * Splits total job hours across consecutive working days (skipping Saturday and Sunday)
 * with a maximum of maxDailyHours (default 8h/day).
 * E.g., 20h job starting Friday:
 * - Day 1 (Friday): 8h
 * - Day 2 (Monday): 8h
 * - Day 3 (Tuesday): 4h
 * Total: 20h across 3 working days (2.5 days working time).
 */
export const getWorkingDaySpan = (
    startDateStr: string,
    totalHours: number,
    maxDailyHours: number = 8
): WorkingDaySlice[] => {
    const slices: WorkingDaySlice[] = [];
    if (!startDateStr || totalHours <= 0) return slices;

    let remainingHours = totalHours;
    let currDate = dateStringToDate(startDateStr.split('T')[0]);

    // If starting date falls on a weekend, advance to next working day
    while (currDate.getUTCDay() === 0 || currDate.getUTCDay() === 6) {
        currDate.setUTCDate(currDate.getUTCDate() + 1);
    }

    const tempDates: { date: string; hours: number }[] = [];
    while (remainingHours > 0) {
        // Skip Saturday (6) and Sunday (0)
        if (currDate.getUTCDay() === 0 || currDate.getUTCDay() === 6) {
            currDate.setUTCDate(currDate.getUTCDate() + 1);
            continue;
        }

        const sliceHours = Math.min(remainingHours, maxDailyHours);
        tempDates.push({
            date: formatDate(currDate),
            hours: sliceHours
        });
        remainingHours -= sliceHours;
        currDate.setUTCDate(currDate.getUTCDate() + 1);
    }

    const totalDays = tempDates.length;
    return tempDates.map((item, idx) => ({
        date: item.date,
        hours: item.hours,
        dayIndex: idx + 1,
        totalDays
    }));
};

