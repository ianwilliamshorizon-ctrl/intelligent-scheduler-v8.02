import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Calendar, Clock, Car, Bike, Plus } from 'lucide-react';
import { TestRideBooking } from '../../types';
import { addDays, formatDate, getStartOfWeek } from '../../core/utils/dateUtils';

interface TestRideCalendarProps {
    bookings: TestRideBooking[];
    isMotorcycle?: boolean;
    onSelectBooking: (booking: TestRideBooking) => void;
    onCreateAtSlot: (dateStr: string, timeStr: string) => void;
}

const TIME_SLOTS = [
    '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
    '12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00',
    '15:30', '16:00', '16:30', '17:00',
];

const getSlotBucket = (time?: string): string => {
    if (!time) return '10:00';
    const [hStr, mStr] = time.split(':');
    const h = parseInt(hStr || '10', 10);
    const m = parseInt(mStr || '0', 10);
    const roundedMin = m >= 30 ? '30' : '00';
    const candidate = `${String(h).padStart(2, '0')}:${roundedMin}`;
    return TIME_SLOTS.includes(candidate) ? candidate : (h < 9 ? '08:30' : '17:00');
};

export const TestRideCalendar: React.FC<TestRideCalendarProps> = ({
    bookings,
    isMotorcycle = false,
    onSelectBooking,
    onCreateAtSlot,
}) => {
    const [weekStart, setWeekStart] = useState<Date>(() => getStartOfWeek(new Date()));

    const weekDays = useMemo(() => {
        return Array.from({ length: 7 }, (_, i) => {
            const d = addDays(weekStart, i);
            const dateStr = formatDate(d);
            return {
                dateStr,
                dayName: d.toLocaleDateString('en-GB', { weekday: 'short' }),
                dayNum: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
            };
        });
    }, [weekStart]);

    const todayStr = useMemo(() => formatDate(new Date()), []);

    const bookingsByCell = useMemo(() => {
        const map = new Map<string, TestRideBooking[]>();
        bookings.forEach(b => {
            if (b.status === 'Cancelled') return;
            const slot = getSlotBucket(b.scheduledTime);
            const key = `${b.scheduledDate}__${slot}`;
            const list = map.get(key) || [];
            list.push(b);
            map.set(key, list);
        });
        return map;
    }, [bookings]);

    const weekLabel = `${weekDays[0].dayNum} – ${weekDays[6].dayNum}`;

    return (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            {/* Calendar Header */}
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <Calendar size={18} className="text-indigo-600" />
                    <div>
                        <h3 className="text-sm font-black text-slate-900">
                            {isMotorcycle ? 'Test Ride Calendar (Dates & Times)' : 'Test Drive / Ride Calendar (Dates & Times)'}
                        </h3>
                        <p className="text-[11px] text-slate-500">
                            Click any empty time slot to book, or click a booking to view/check out.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => setWeekStart(prev => addDays(prev, -7))}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                        title="Previous Week"
                    >
                        <ChevronLeft size={16} />
                    </button>
                    <button
                        type="button"
                        onClick={() => setWeekStart(getStartOfWeek(new Date()))}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                        This Week ({weekLabel})
                    </button>
                    <button
                        type="button"
                        onClick={() => setWeekStart(prev => addDays(prev, 7))}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                        title="Next Week"
                    >
                        <ChevronRight size={16} />
                    </button>
                </div>
            </div>

            {/* Weekly Date x Time Grid */}
            <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                <table className="w-full min-w-[820px] border-collapse text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200">
                        <tr>
                            <th className="w-20 px-2 py-2.5 text-right text-[10px] font-black uppercase text-slate-500 border-r border-slate-200">
                                Time
                            </th>
                            {weekDays.map(day => {
                                const isToday = day.dateStr === todayStr;
                                return (
                                    <th
                                        key={day.dateStr}
                                        className={`px-2 py-2 text-center border-r border-slate-200 last:border-r-0 ${
                                            isToday ? 'bg-indigo-50 text-indigo-900' : 'text-slate-700'
                                        }`}
                                    >
                                        <div className="font-black uppercase text-[10px]">{day.dayName}</div>
                                        <div className="text-xs font-bold">{day.dayNum}</div>
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {TIME_SLOTS.map(slot => (
                            <tr key={slot} className="hover:bg-slate-50/40">
                                <td className="px-2 py-2 text-right font-mono font-bold text-[11px] text-slate-500 border-r border-slate-200 bg-slate-50/60 whitespace-nowrap">
                                    <span className="inline-flex items-center gap-1">
                                        <Clock size={10} className="text-slate-400" />
                                        {slot}
                                    </span>
                                </td>
                                {weekDays.map(day => {
                                    const cellBookings = bookingsByCell.get(`${day.dateStr}__${slot}`) || [];
                                    const isToday = day.dateStr === todayStr;
                                    return (
                                        <td
                                            key={`${day.dateStr}_${slot}`}
                                            className={`p-1 border-r border-slate-100 last:border-r-0 align-top min-w-[115px] h-11 group relative ${
                                                isToday ? 'bg-indigo-50/20' : ''
                                            }`}
                                        >
                                            {cellBookings.length > 0 ? (
                                                <div className="space-y-1">
                                                    {cellBookings.map(b => (
                                                        <button
                                                            key={b.id}
                                                            type="button"
                                                            onClick={() => onSelectBooking(b)}
                                                            className={`w-full text-left px-2 py-1 rounded-lg border text-[10px] font-bold shadow-2xs transition cursor-pointer ${
                                                                b.status === 'Checked Out'
                                                                    ? 'bg-indigo-600 text-white border-indigo-700'
                                                                    : b.status === 'Returned'
                                                                        ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                                                        : 'bg-amber-100 text-amber-950 border-amber-300 hover:bg-amber-200'
                                                            }`}
                                                        >
                                                            <div className="flex items-center gap-1 truncate">
                                                                {b.assetCategory === 'motorcycle' ? <Bike size={10} /> : <Car size={10} />}
                                                                <span className="truncate">{b.scheduledTime} {b.customerName}</span>
                                                            </div>
                                                            <div className="truncate opacity-85 font-normal">
                                                                {b.registration || (b.keyNumber ? `Key #${b.keyNumber}` : b.vehicleLabel)}
                                                            </div>
                                                        </button>
                                                    ))}
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => onCreateAtSlot(day.dateStr, slot)}
                                                    className="w-full h-full min-h-[32px] rounded-md opacity-0 group-hover:opacity-100 hover:bg-indigo-50 text-indigo-600 flex items-center justify-center transition cursor-pointer"
                                                    title={`Book at ${day.dayNum} ${slot}`}
                                                >
                                                    <Plus size={13} />
                                                </button>
                                            )}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
