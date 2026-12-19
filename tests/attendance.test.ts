import { describe, expect, it } from 'vitest';
import { approveOvertime, approveOvertimes, attendanceReview, correctAttendance } from '@/modules/attendance';
import { listHistory } from '@/modules/history';
import { addStaff, clockOut, enterPin, saveStaffPay } from '@/modules/identity';
import { freshShop, dataOf } from './harness';
import { overtimeSteps } from '@/domain/time';
import { registerDevice } from '@/modules/identity';

async function attendanceShop() {
  const shop = await freshShop();
  const { deviceId } = dataOf(await registerDevice(shop.ctx(shop.jake), { name: 'Tablet' }));
  const { id } = dataOf(await addStaff(shop.ctx(shop.jake), { name: 'Vangie', pin: '1111' }));
  dataOf(await saveStaffPay(shop.ctx(shop.jake), { staffId: id, dailyRate: 45000, allowanceType: 'per_day', allowance: 5000, shiftStart: '08:00', shiftEnd: '17:00' }));
  const person = `staff:${id}`;
  const shift = async (inAt: string, outAt?: string) => {
    dataOf(await enterPin({ db: shop.db, now: new Date(inAt) }, { deviceId, person, pin: '1111' }));
    if (outAt) dataOf(await clockOut({ db: shop.db, now: new Date(outAt) }, { deviceId, person, pin: '1111' }));
  };
  return { ...shop, staffId: id, shift };
}

const PERIOD = { start: '2026-11-01', end: '2026-11-15' };

describe('attendance review', () => {
  it('flags late clock-ins, early clock-outs and missing clock-outs per day', async () => {
    const shop = await attendanceShop();
    await shop.shift('2026-11-02T08:00:00+08:00', '2026-11-02T17:00:00+08:00');
    await shop.shift('2026-11-03T08:20:00+08:00', '2026-11-03T16:30:00+08:00');
    await shop.shift('2026-11-04T07:55:00+08:00');
    shop.setNow('2026-11-14T09:00:00+08:00');
    const [v] = await attendanceReview(shop.db, PERIOD, shop.now());
    expect(v.days.map((d) => [d.day, d.lateMinutes, d.earlyMinutes, d.missingClockOut, d.undertimeMinutes])).toEqual([
      ['2026-11-02', 0, 0, false, 0],
      ['2026-11-03', 20, 30, false, 50],
      ['2026-11-04', 0, 0, true, 0],
    ]);
    expect(v).toMatchObject({ daysWorked: 3, undertimeMinutes: 50, overtimeMinutes: 0 });
  });

  it('counts overtime only once an owner approves it, up to the time actually worked', async () => {
    const shop = await attendanceShop();
    await shop.shift('2026-11-02T08:00:00+08:00', '2026-11-02T20:00:00+08:00');
    let [v] = await attendanceReview(shop.db, PERIOD, shop.now());
    expect(v.days[0]).toMatchObject({ extraMinutes: 180, approvedOvertimeMinutes: 0 });
    expect(v.overtimeMinutes).toBe(0);
    const id = v.days[0].attendanceId;
    expect(await approveOvertime(shop.ctx(shop.jake), { attendanceId: id, minutes: 200 })).toMatchObject({ kind: 'error', field: 'minutes' });
    expect(await approveOvertime(shop.ctx({ kind: 'staff', staffId: shop.staffId, deviceId: shop.staffId }), { attendanceId: id, minutes: 60 })).toMatchObject({ kind: 'error' });
    dataOf(await approveOvertime(shop.ctx(shop.jake), { attendanceId: id, minutes: 120 }));
    [v] = await attendanceReview(shop.db, PERIOD, shop.now());
    expect(v.overtimeMinutes).toBe(120);
  });

  it('approves several overtimes at once, and one that is refused doesn’t hold back the rest', async () => {
    const shop = await attendanceShop();
    await shop.shift('2026-11-02T08:00:00+08:00', '2026-11-02T20:00:00+08:00');
    await shop.shift('2026-11-03T08:00:00+08:00', '2026-11-03T18:00:00+08:00');
    let [v] = await attendanceReview(shop.db, PERIOD, shop.now());
    const [a, b] = v.days.map((d) => d.attendanceId);
    const items = [{ attendanceId: a, minutes: 999 }, { attendanceId: b, minutes: 60 }];
    expect(await approveOvertimes(shop.ctx(shop.jake), items)).toMatchObject({ kind: 'warning', title: 'Overtime approved for 1 shift' });
    [v] = await attendanceReview(shop.db, PERIOD, shop.now());
    expect(v.overtimeMinutes).toBe(60);
    dataOf(await approveOvertimes(shop.ctx(shop.jake), [{ attendanceId: a, minutes: 180 }]));
    [v] = await attendanceReview(shop.db, PERIOD, shop.now());
    expect(v.overtimeMinutes).toBe(240);
  });

  it('corrects a clock-out with a reason, recording who made it', async () => {
    const shop = await attendanceShop();
    await shop.shift('2026-11-04T08:00:00+08:00');
    let [v] = await attendanceReview(shop.db, PERIOD, new Date('2026-11-10T09:00:00+08:00'));
    const id = v.days[0].attendanceId;
    expect(await correctAttendance(shop.ctx(shop.jake), { attendanceId: id, clockIn: '2026-11-04T08:00', clockOut: '2026-11-04T17:00', reason: '' })).toMatchObject({
      kind: 'error',
      field: 'reason',
    });
    expect(await correctAttendance(shop.ctx(shop.jake), { attendanceId: id, clockIn: '2026-11-04T08:00', clockOut: '2026-11-04T07:00', reason: 'x' })).toMatchObject({
      kind: 'error',
      field: 'clockOut',
    });
    dataOf(await correctAttendance(shop.ctx(shop.jake), { attendanceId: id, clockIn: '2026-11-04T08:00', clockOut: '2026-11-04T17:00', reason: 'Forgot to clock out' }));
    [v] = await attendanceReview(shop.db, PERIOD, new Date('2026-11-10T09:00:00+08:00'));
    expect(v.days[0]).toMatchObject({ missingClockOut: false, correctedBy: 'Jake', correctionReason: 'Forgot to clock out' });
    expect(await listHistory(shop.db, { entity: 'attendance' })).toMatchObject([{ reason: 'Forgot to clock out', by: 'Jake' }]);
  });
});

describe('a break in the day', () => {
  it('counts late from the first clock-in and early from the last clock-out, once a day', async () => {
    const shop = await attendanceShop();
    await shop.shift('2026-11-02T08:20:00+08:00', '2026-11-02T12:00:00+08:00');
    await shop.shift('2026-11-02T13:00:00+08:00', '2026-11-02T16:50:00+08:00');
    const [v] = await attendanceReview(shop.db, PERIOD, shop.now());
    expect(v.days.map((d) => [d.lateMinutes, d.earlyMinutes])).toEqual([
      [20, 0],
      [0, 10],
    ]);
    expect(v).toMatchObject({ daysWorked: 1, undertimeMinutes: 30 });
  });
});

describe('choices for approving part of the overtime', () => {
  it('offers every 30 minutes below the overtime, then all of it', () => {
    expect(overtimeSteps(100)).toEqual([30, 60, 90, 100]); // 1h 40m → 30m, 1h, 1h 30m, all
    expect(overtimeSteps(60)).toEqual([30, 60]); // exactly 1h → 30m, all
    expect(overtimeSteps(90)).toEqual([30, 60, 90]);
    expect(overtimeSteps(20)).toEqual([20]); // under 30 minutes: only all of it
  });
});
