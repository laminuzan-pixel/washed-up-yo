// Attendance: per-day review against each staff member's schedule, corrections with a reason, overtime approval.
import { and, asc, eq, gte, lt } from 'drizzle-orm';
import { attendance, staff } from '@/db/schema';
import type { Db, Tx } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import { actorRef, error, ownerOnly, success, warning } from '@/domain/result';
import { addDays, manilaDay, manilaTime, startOfManilaDay } from '@/domain/time';
import { recordChange } from './history';
import { personNames } from './identity';
import { attendanceChanged } from './payroll';

const MIN = 60_000;
/** The instant of "HH:MM" on a Manila business day. */
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+08:00`);

export type AttendanceDay = {
  attendanceId: string;
  day: string;
  clockIn: Date;
  clockOut: Date | null;
  lateMinutes: number;
  earlyMinutes: number;
  missingClockOut: boolean;
  /** Late + early: scheduled time not worked. */
  undertimeMinutes: number;
  /** Time after the scheduled end; counts as overtime only once approved. */
  extraMinutes: number;
  approvedOvertimeMinutes: number;
  correctedBy: string | null;
  correctionReason: string | null;
};

/**
 * Each staff member's days in a range (one row per clock-in), flagged against their schedule, with period totals.
 * A shift still open on an earlier day is a missing clock-out; it counts as worked but adds no undertime.
 */
export async function attendanceReview(q: Db | Tx, range: { start: string; end: string }, now: Date, staffId?: string) {
  const rows = await q
    .select({ a: attendance, s: staff })
    .from(attendance)
    .innerJoin(staff, eq(staff.id, attendance.staffId))
    .where(
      and(
        gte(attendance.clockIn, startOfManilaDay(range.start)),
        lt(attendance.clockIn, startOfManilaDay(addDays(range.end, 1))),
        staffId ? eq(attendance.staffId, staffId) : undefined,
      ),
    )
    .orderBy(asc(staff.name), asc(attendance.clockIn));
  const names = await personNames(q as Db);
  const today = manilaDay(now);
  const byStaff = new Map<string, { staffId: string; name: string; staff: typeof staff.$inferSelect; days: AttendanceDay[] }>();
  // Several clock-ins on one day (a break) are one day: late from its first clock-in, early from its last clock-out.
  const firstOfDay = new Map<string, string>();
  const lastOfDay = new Map<string, string>();
  for (const { a } of rows) {
    const key = `${a.staffId}|${manilaDay(a.clockIn)}`;
    if (!firstOfDay.has(key)) firstOfDay.set(key, a.id);
    lastOfDay.set(key, a.id);
  }
  for (const { a, s } of rows) {
    const day = manilaDay(a.clockIn);
    const start = at(day, s.shiftStart);
    const end = at(day, s.shiftEnd);
    const key = `${a.staffId}|${day}`;
    const late = firstOfDay.get(key) === a.id ? Math.max(0, Math.round((a.clockIn.getTime() - start.getTime()) / MIN)) : 0;
    const early = a.clockOut && lastOfDay.get(key) === a.id ? Math.max(0, Math.round((end.getTime() - a.clockOut.getTime()) / MIN)) : 0;
    const extra = a.clockOut ? Math.max(0, Math.round((a.clockOut.getTime() - end.getTime()) / MIN)) : 0;
    const entry = byStaff.get(s.id) ?? { staffId: s.id, name: s.name, staff: s, days: [] };
    entry.days.push({
      attendanceId: a.id,
      day,
      clockIn: a.clockIn,
      clockOut: a.clockOut,
      lateMinutes: late,
      earlyMinutes: early,
      missingClockOut: !a.clockOut && day < today,
      undertimeMinutes: late + early,
      extraMinutes: extra,
      approvedOvertimeMinutes: a.approvedOvertimeMinutes,
      correctedBy: a.correctedBy ? (names.get(a.correctedBy) ?? 'Unknown') : null,
      correctionReason: a.correctionReason,
    });
    byStaff.set(s.id, entry);
  }
  return [...byStaff.values()].map((e) => ({
    ...e,
    daysWorked: new Set(e.days.map((d) => d.day)).size,
    undertimeMinutes: e.days.reduce((t, d) => t + d.undertimeMinutes, 0),
    overtimeMinutes: e.days.reduce((t, d) => t + d.approvedOvertimeMinutes, 0),
  }));
}

const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** A shift longer than a day is a typo (a wrong date), and would pay days of overtime. */
const MAX_SHIFT_HOURS = 24;
const tooLong = (clockIn: Date, clockOut: Date) =>
  clockOut.getTime() - clockIn.getTime() > MAX_SHIFT_HOURS * 60 * MIN
    ? error(`A shift can’t be longer than ${MAX_SHIFT_HOURS} hours`, 'Check the dates: a forgotten clock-out belongs on the same day.', 'clockOut')
    : null;

/** Fixes a clock-in or clock-out ("YYYY-MM-DDTHH:MM", Manila time). Owner only, with a reason; kept in the change history. */
export async function correctAttendance(ctx: Ctx, input: { attendanceId: string; clockIn: string; clockOut: string | null; reason: string }) {
  const denied = ownerOnly(ctx.actor, 'correct attendance');
  if (denied) return denied;
  if (!LOCAL.test(input.clockIn ?? '')) return error('Enter the clock-in date and time', undefined, 'clockIn');
  if (input.clockOut && !LOCAL.test(input.clockOut)) return error('Enter the clock-out date and time', undefined, 'clockOut');
  const clockIn = new Date(`${input.clockIn}:00+08:00`);
  const clockOut = input.clockOut ? new Date(`${input.clockOut}:00+08:00`) : null;
  if (clockOut && clockOut <= clockIn) return error('Clock-out must be after clock-in', undefined, 'clockOut');
  const long = clockOut && tooLong(clockIn, clockOut);
  if (long) return long;
  if (clockOut && clockOut > ctx.now) return error('Clock-out can’t be in the future', undefined, 'clockOut');
  const reason = input.reason?.trim();
  if (!reason) return error('Give a reason for the correction', 'It is kept with the record.', 'reason');
  return runWrite(ctx.db, undefined, async (tx) => {
    const [a] = /^[0-9a-f-]{36}$/.test(input.attendanceId) ? await tx.select().from(attendance).where(eq(attendance.id, input.attendanceId)) : [];
    if (!a) return error('That attendance record wasn’t found');
    const by = actorRef(ctx.actor);
    await recordChange(tx, ctx, {
      entity: 'attendance',
      entityId: a.id,
      reason,
      before: { clockIn: a.clockIn.toISOString(), clockOut: a.clockOut?.toISOString() ?? null },
      after: { clockIn: clockIn.toISOString(), clockOut: clockOut?.toISOString() ?? null },
    });
    // Overtime approved against the old times can't exceed what the new times allow; the owner approves again.
    await tx.update(attendance).set({ clockIn, clockOut, correctedBy: by, correctionReason: reason, approvedOvertimeMinutes: 0 }).where(eq(attendance.id, a.id));
    const settled = await attendanceChanged(tx, ctx.now, [manilaDay(a.clockIn), manilaDay(clockIn)]);
    if (settled) return settled;
    return success(null, 'Attendance corrected', `${manilaTime(clockIn)} – ${clockOut ? manilaTime(clockOut) : 'still open'}.`);
  });
}

/** Adds a shift nobody clocked (the tablet was down, they forgot). Owner only, with a reason; payroll follows. */
export async function addShift(ctx: Ctx, input: { staffId: string; clockIn: string; clockOut: string; reason: string }) {
  const denied = ownerOnly(ctx.actor, 'add shifts');
  if (denied) return denied;
  if (!LOCAL.test(input.clockIn ?? '')) return error('Enter the clock-in date and time', undefined, 'clockIn');
  if (!LOCAL.test(input.clockOut ?? '')) return error('Enter the clock-out date and time', undefined, 'clockOut');
  const clockIn = new Date(`${input.clockIn}:00+08:00`);
  const clockOut = new Date(`${input.clockOut}:00+08:00`);
  if (clockOut <= clockIn) return error('Clock-out must be after clock-in', undefined, 'clockOut');
  const long = tooLong(clockIn, clockOut);
  if (long) return long;
  if (clockOut > ctx.now) return error('Clock-out can’t be in the future', undefined, 'clockOut');
  const reason = input.reason?.trim();
  if (!reason) return error('Give a reason for adding it', 'e.g. The tablet was down.', 'reason');
  return runWrite(ctx.db, undefined, async (tx) => {
    const [s] = /^[0-9a-f-]{36}$/.test(input.staffId ?? '') ? await tx.select().from(staff).where(eq(staff.id, input.staffId)) : [];
    if (!s) return error('Pick who worked', undefined, 'staffId');
    const [a] = await tx.insert(attendance).values({ staffId: s.id, clockIn, clockOut, correctedBy: actorRef(ctx.actor), correctionReason: reason }).returning({ id: attendance.id });
    await recordChange(tx, ctx, { entity: 'attendance', entityId: a.id, reason, before: { clockIn: null, clockOut: null }, after: { clockIn: clockIn.toISOString(), clockOut: clockOut.toISOString() } });
    const settled = await attendanceChanged(tx, ctx.now, [manilaDay(clockIn)]);
    if (settled) return settled;
    return success(null, `Shift added for ${s.name}`, `${manilaTime(clockIn)} – ${manilaTime(clockOut)}.`);
  });
}

/** Approves overtime minutes on a day, up to the time actually worked after the scheduled end. */
export async function approveOvertime(ctx: Ctx, input: { attendanceId: string; minutes: number }) {
  const denied = ownerOnly(ctx.actor, 'approve overtime');
  if (denied) return denied;
  if (!Number.isInteger(input.minutes) || input.minutes < 0) return error('Enter whole minutes, 0 or more', undefined, 'minutes');
  return runWrite(ctx.db, undefined, async (tx) => {
    const [row] = /^[0-9a-f-]{36}$/.test(input.attendanceId)
      ? await tx.select({ a: attendance, s: staff }).from(attendance).innerJoin(staff, eq(staff.id, attendance.staffId)).where(eq(attendance.id, input.attendanceId))
      : [];
    if (!row) return error('That attendance record wasn’t found');
    const { a, s } = row;
    if (!a.clockOut) return error('This shift has no clock-out yet', 'Correct the clock-out first.');
    if (input.minutes > 0 && tooLong(a.clockIn, a.clockOut)) return error(`This shift is over ${MAX_SHIFT_HOURS} hours`, 'Correct its clock-out first.', 'minutes');
    const extra = Math.max(0, Math.round((a.clockOut.getTime() - at(manilaDay(a.clockIn), s.shiftEnd).getTime()) / MIN));
    if (input.minutes > extra) return error(`At most ${extra} minutes`, `${s.name} worked ${extra} minutes past the scheduled end.`, 'minutes');
    await tx.update(attendance).set({ approvedOvertimeMinutes: input.minutes }).where(eq(attendance.id, a.id));
    const settled = await attendanceChanged(tx, ctx.now, [manilaDay(a.clockIn)]);
    if (settled) return settled;
    return success(null, input.minutes ? `${input.minutes} minutes of overtime approved for ${s.name}` : `Overtime cleared for ${s.name}`);
  });
}

/** Approves each shift as the owner saw it listed. One that can't be approved doesn't hold back the rest. */
export async function approveOvertimes(ctx: Ctx, items: { attendanceId: string; minutes: number }[]) {
  const refused: string[] = [];
  for (const item of items) {
    const r = await approveOvertime(ctx, item);
    if (r.kind === 'error') refused.push(r.title);
  }
  const approved = items.length - refused.length;
  if (!approved && refused.length) return error(refused[0]);
  const title = `Overtime approved for ${approved} ${approved === 1 ? 'shift' : 'shifts'}`;
  return refused.length ? warning(null, title, `${refused.length} not approved: ${[...new Set(refused)].join('. ')}`) : success(null, title);
}
