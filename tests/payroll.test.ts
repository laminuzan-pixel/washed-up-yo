import { describe, expect, it } from 'vitest';
import { approveOvertime, attendanceReview } from '@/modules/attendance';
import { drawerFor, recordAdjustment } from '@/modules/cash';
import { listExpenses } from '@/modules/expenses';
import { addStaff, clockOut, enterPin, registerDevice, saveStaffPay } from '@/modules/identity';
import { approveProfitAllocation, listAllocations, ownerBalances, runProfitAllocation } from '@/modules/owners';
import {
  adjustAdvanceBalance,
  advanceBalances,
  advanceHistory,
  approvePayroll,
  generatePayroll,
  getPayroll,
  giveAdvance,
  grossPayroll,
  payPayroll,
  updatePayrollLine,
} from '@/modules/payroll';
import { dataOf, freshShop } from './harness';

/** Vangie on ₱450/day with ₱50/day allowance, 08:00–17:00. */
async function payrollShop() {
  const shop = await freshShop();
  const { deviceId } = dataOf(await registerDevice(shop.ctx(shop.jake), { name: 'Tablet' }));
  const { id } = dataOf(await addStaff(shop.ctx(shop.jake), { name: 'Vangie', pin: '1111' }));
  dataOf(await saveStaffPay(shop.ctx(shop.jake), { staffId: id, dailyRate: 45000, allowanceType: 'per_day', allowance: 5000, shiftStart: '08:00', shiftEnd: '17:00' }));
  const person = `staff:${id}`;
  const shift = async (day: string, inAt: string, outAt: string) => {
    dataOf(await enterPin({ db: shop.db, now: new Date(`${day}T${inAt}:00+08:00`) }, { deviceId, person, pin: '1111' }));
    dataOf(await clockOut({ db: shop.db, now: new Date(`${day}T${outAt}:00+08:00`) }, { deviceId, person, pin: '1111' }));
  };
  const clockIn = async (day: string, at: string) =>
    dataOf(await enterPin({ db: shop.db, now: new Date(`${day}T${at}:00+08:00`) }, { deviceId, person, pin: '1111' }));
  const jakeId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
  // Cash in the drawer to pay advances and payroll from.
  dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 1000000, reason: 'Starting cash' }));
  return { ...shop, staffId: id, shift, clockIn, jakeId };
}

/** The workbook case: 8 days, 3 h approved overtime, 5 h undertime. */
async function workbookPeriod(shop: Awaited<ReturnType<typeof payrollShop>>) {
  await shop.shift('2026-11-02', '08:00', '20:00'); // 3 h after the shift
  await shop.shift('2026-11-03', '10:00', '17:00'); // 2 h late
  await shop.shift('2026-11-04', '08:00', '14:00'); // 3 h early
  for (const d of ['05', '06', '07', '09', '10']) await shop.shift(`2026-11-${d}`, '08:00', '17:00');
  const [v] = await attendanceReview(shop.db, { start: '2026-11-01', end: '2026-11-15' }, shop.now());
  dataOf(await approveOvertime(shop.ctx(shop.jake), { attendanceId: v.days[0].attendanceId, minutes: 180 }));
}

describe('cash advances', () => {
  it('lowers expected drawer cash when paid from shop cash, and is never an expense', async () => {
    const shop = await payrollShop();
    shop.setNow('2026-11-14T12:00:00+08:00');
    const before = (await drawerFor(shop.db, shop.now())).expected;
    expect(await giveAdvance(shop.ctx(shop.jake), { staffId: shop.staffId, amount: 50000, paidFrom: 'shop' })).toMatchObject({
      kind: 'success',
      title: '₱500.00 cash advance to Vangie',
    });
    expect((await drawerFor(shop.db, shop.now())).expected).toBe(before - 50000);
    expect(await listExpenses(shop.db, {})).toEqual([]);
    expect(await advanceBalances(shop.db)).toMatchObject([{ name: 'Vangie', balance: 50000 }]);
  });

  it('adds an owner-paid advance to that owner’s balance', async () => {
    const shop = await payrollShop();
    dataOf(await giveAdvance(shop.ctx(shop.jake), { staffId: shop.staffId, amount: 30000, paidFrom: `owner:${shop.jakeId}` }));
    expect((await ownerBalances(shop.db)).find((o) => o.name === 'Jake')).toMatchObject({ balance: 30000, text: 'Shop owes Jake ₱300.00' });
  });

  it('sets a starting advance balance by adjustment, with a reason, owner only', async () => {
    const shop = await payrollShop();
    expect(await adjustAdvanceBalance(shop.ctx(shop.jake), { staffId: shop.staffId, amount: 120000, reason: '' })).toMatchObject({ kind: 'error', field: 'reason' });
    expect(await giveAdvance({ ...shop.ctx(shop.jake), actor: { kind: 'staff', staffId: shop.staffId, deviceId: 'x' } }, { staffId: shop.staffId, amount: 1, paidFrom: 'shop' })).toMatchObject({
      kind: 'error',
    });
    dataOf(await adjustAdvanceBalance(shop.ctx(shop.jake), { staffId: shop.staffId, amount: 120000, reason: 'Balance from the workbook' }));
    shop.tick(60);
    dataOf(await adjustAdvanceBalance(shop.ctx(shop.jake), { staffId: shop.staffId, amount: -20000, reason: 'Paid back in cash' }));
    expect((await advanceBalances(shop.db))[0].balance).toBe(100000);
    expect((await advanceHistory(shop.db, shop.staffId)).map((h) => h.amount)).toEqual([-20000, 120000]);
    // Newest first, each with the balance after it, who did it and the reason.
    expect((await advanceHistory(shop.db, shop.staffId)).map((h) => [h.kind, h.balance, h.by, h.from])).toEqual([
      ['adjustment', 100000, 'Jake', 'Paid back in cash'],
      ['adjustment', 120000, 'Jake', 'Balance from the workbook'],
    ]);
  });
});

describe('payroll', () => {
  it('computes the workbook case: ₱3,600 + ₱400 + ₱168.75 − ₱281.25 = ₱3,887.50 before advances', async () => {
    const shop = await payrollShop();
    await workbookPeriod(shop);
    shop.setNow('2026-11-16T09:00:00+08:00');
    const { runId } = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-10' }));
    const run = (await getPayroll(shop.db, runId))!;
    expect(run).toMatchObject({ periodStart: '2026-11-01', periodEnd: '2026-11-15', payDate: '2026-11-20', status: 'draft' });
    expect(run.lines[0]).toMatchObject({ name: 'Vangie', days: 8, basic: 360000, allowance: 40000, overtime: 16875, undertime: 28125, gross: 388750, net: 388750 });
  });

  it('pays the 16th–end period on the 5th and a fixed allowance once per payday', async () => {
    const shop = await payrollShop();
    dataOf(await saveStaffPay(shop.ctx(shop.jake), { staffId: shop.staffId, dailyRate: 45000, allowanceType: 'per_payday', allowance: 30000, shiftStart: '08:00', shiftEnd: '17:00' }));
    await shop.shift('2026-11-17', '08:00', '17:00');
    await shop.shift('2026-11-18', '08:00', '17:00');
    shop.setNow('2026-12-01T09:00:00+08:00');
    const { runId } = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-20' }));
    const run = (await getPayroll(shop.db, runId))!;
    expect(run).toMatchObject({ periodStart: '2026-11-16', periodEnd: '2026-11-30', payDate: '2026-12-05' });
    expect(run.lines[0]).toMatchObject({ days: 2, basic: 90000, allowance: 30000, gross: 120000 });
  });

  it('suggests deducting outstanding advances, lets the owner deduct part, and lowers the balance by what was deducted', async () => {
    const shop = await payrollShop();
    await workbookPeriod(shop);
    dataOf(await giveAdvance(shop.ctx(shop.jake), { staffId: shop.staffId, amount: 100000, paidFrom: 'shop' }));
    shop.setNow('2026-11-16T09:00:00+08:00');
    const { runId } = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-01' }));
    const [line] = (await getPayroll(shop.db, runId))!.lines;
    expect(line).toMatchObject({ suggestedDeduction: 100000, advanceDeduction: 100000, net: 288750 });
    expect(await updatePayrollLine(shop.ctx(shop.jake), { lineId: line.id, advanceDeduction: 150000, adjustment: 0, adjustmentReason: '' })).toMatchObject({
      kind: 'error',
      field: 'advanceDeduction',
    });
    expect(await updatePayrollLine(shop.ctx(shop.jake), { lineId: line.id, advanceDeduction: 40000, adjustment: 5000, adjustmentReason: '' })).toMatchObject({
      kind: 'error',
      field: 'adjustmentReason',
    });
    dataOf(await updatePayrollLine(shop.ctx(shop.jake), { lineId: line.id, advanceDeduction: 40000, adjustment: 5000, adjustmentReason: 'Holiday bonus' }));
    expect((await getPayroll(shop.db, runId))!.lines[0]).toMatchObject({ gross: 393750, net: 353750 });
    dataOf(await approvePayroll(shop.ctx(shop.jake), { runId }));
    expect((await advanceBalances(shop.db))[0].balance).toBe(60000);
  });

  it('can’t be paid before it is approved, and only once; payout moves the drawer or an owner’s balance', async () => {
    const shop = await payrollShop();
    await workbookPeriod(shop);
    shop.setNow('2026-11-20T09:00:00+08:00');
    const { runId } = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-01' }));
    expect(await payPayroll(shop.ctx(shop.jake), { runId, paidFrom: 'shop' })).toMatchObject({ kind: 'error', title: 'Approve the payroll first' });
    dataOf(await approvePayroll(shop.ctx(shop.jake), { runId }));
    expect(await updatePayrollLine(shop.ctx(shop.jake), { lineId: (await getPayroll(shop.db, runId))!.lines[0].id, advanceDeduction: 0, adjustment: 0, adjustmentReason: '' })).toMatchObject({
      kind: 'error',
    });
    const before = (await drawerFor(shop.db, shop.now())).expected;
    dataOf(await payPayroll(shop.ctx(shop.jake), { runId, paidFrom: 'shop' }));
    expect((await drawerFor(shop.db, shop.now())).expected).toBe(before - 388750);
    expect(await payPayroll(shop.ctx(shop.jake), { runId, paidFrom: 'shop' })).toMatchObject({ kind: 'error', title: 'This payroll is already paid' });
    expect(await grossPayroll(shop.db, { from: '2026-11-01', to: '2026-11-30' })).toBe(388750);
  });

  it('adds a payroll an owner paid to that owner’s balance', async () => {
    const shop = await payrollShop();
    await workbookPeriod(shop);
    shop.setNow('2026-11-16T09:00:00+08:00');
    const { runId } = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-01' }));
    dataOf(await approvePayroll(shop.ctx(shop.jake), { runId }));
    dataOf(await payPayroll(shop.ctx(shop.jake), { runId, paidFrom: `owner:${shop.jakeId}` }));
    expect((await ownerBalances(shop.db)).find((o) => o.name === 'Jake')!.balance).toBe(388750);
  });

  it('regenerates a draft from fresh attendance but not an approved payroll', async () => {
    const shop = await payrollShop();
    await shop.shift('2026-11-02', '08:00', '17:00');
    shop.setNow('2026-11-16T09:00:00+08:00');
    const first = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-01' }));
    await shop.shift('2026-11-03', '08:00', '17:00');
    const again = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-01' }));
    expect(again.runId).toBe(first.runId);
    expect((await getPayroll(shop.db, again.runId))!.lines[0].days).toBe(2);
    dataOf(await approvePayroll(shop.ctx(shop.jake), { runId: again.runId }));
    expect(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-01' })).toMatchObject({ kind: 'error' });
  });

  it('won’t approve a second payroll that deducts advances the first already took', async () => {
    const shop = await payrollShop();
    await shop.shift('2026-11-02', '08:00', '17:00');
    await shop.shift('2026-11-17', '08:00', '17:00');
    dataOf(await giveAdvance(shop.ctx(shop.jake), { staffId: shop.staffId, amount: 30000, paidFrom: 'shop' }));
    shop.setNow('2026-12-01T09:00:00+08:00');
    const a = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-01' }));
    const b = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-16' }));
    dataOf(await approvePayroll(shop.ctx(shop.jake), { runId: a.runId }));
    expect(await approvePayroll(shop.ctx(shop.jake), { runId: b.runId })).toMatchObject({ kind: 'error', title: 'Vangie’s advance deduction is more than they owe' });
  });

  it('refuses to build a payroll while a shift has no clock-out', async () => {
    const shop = await payrollShop();
    await shop.shift('2026-11-02', '08:00', '17:00');
    await shop.clockIn('2026-11-03', '08:00');
    shop.setNow('2026-11-16T09:00:00+08:00');
    expect(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-01' })).toMatchObject({
      kind: 'error',
      title: 'Correct 1 missing clock-out first',
      detail: 'Vangie on 2026-11-03. Fix them on the Attendance page.',
    });
  });

  it('won’t build a payroll for a pay period that hasn’t ended', async () => {
    const shop = await payrollShop();
    await shop.shift('2026-11-02', '08:00', '17:00');
    shop.setNow('2026-11-15T18:00:00+08:00');
    expect(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-01' })).toMatchObject({
      kind: 'error',
      title: 'The Nov 1 – Nov 15 pay period hasn’t ended yet',
      field: 'day',
    });
  });

  it('keeps the owner’s adjustments and hand-set deductions when a draft is rebuilt', async () => {
    const shop = await payrollShop();
    await shop.shift('2026-11-02', '08:00', '17:00');
    dataOf(await giveAdvance(shop.ctx(shop.jake), { staffId: shop.staffId, amount: 30000, paidFrom: 'shop' }));
    shop.setNow('2026-11-16T09:00:00+08:00');
    const { runId } = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-01' }));
    const [line] = (await getPayroll(shop.db, runId))!.lines;
    expect(line.advanceDeduction).toBe(30000);
    dataOf(await updatePayrollLine(shop.ctx(shop.jake), { lineId: line.id, adjustment: 2000, adjustmentReason: 'Holiday bonus', advanceDeduction: 10000 }));
    // Attendance changes, then the draft is rebuilt.
    await shop.shift('2026-11-03', '08:00', '17:00');
    const again = await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-01' });
    expect(again).toMatchObject({ kind: 'success', detail: '1 staff · pay date 2026-11-20. Kept your changes to 1 line.' });
    const [rebuilt] = (await getPayroll(shop.db, runId))!.lines;
    expect(rebuilt).toMatchObject({ days: 2, adjustment: 2000, adjustmentReason: 'Holiday bonus', advanceDeduction: 10000 });
  });

  it('approves and pays a draft in one step', async () => {
    const shop = await payrollShop();
    await workbookPeriod(shop);
    shop.setNow('2026-11-20T09:00:00+08:00');
    const { runId } = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-01' }));
    dataOf(await payPayroll(shop.ctx(shop.jake), { runId, paidFrom: 'shop', approve: true }));
    expect(await getPayroll(shop.db, runId)).toMatchObject({ status: 'paid', net: 388750 });
    expect(await grossPayroll(shop.db, { from: '2026-11-01', to: '2026-11-30' })).toBe(388750);
  });

  it('won’t close a month while one of its pay periods had shifts but no approved payroll', async () => {
    const shop = await payrollShop();
    let owner = shop.ctx(shop.jake);
    await shop.shift('2026-11-02', '08:00', '17:00');
    await shop.shift('2026-11-17', '08:00', '17:00');
    shop.setNow('2026-12-01T09:00:00+08:00');
    owner = shop.ctx(shop.jake);
    const first = dataOf(await generatePayroll(owner, { day: '2026-11-01' }));
    dataOf(await approvePayroll(owner, { runId: first.runId }));
    const { allocationId } = dataOf(await runProfitAllocation(owner, { month: '2026-11' }));
    expect(await approveProfitAllocation(owner, { allocationId })).toMatchObject({ kind: 'error', title: 'Approve the Nov 16 – Nov 30 payroll first' });
    const second = dataOf(await generatePayroll(owner, { day: '2026-11-16' }));
    dataOf(await approvePayroll(owner, { runId: second.runId }));
    dataOf(await approveProfitAllocation(owner, { allocationId }));
    const [a] = await listAllocations(shop.db);
    expect(a.payroll).toBe(2 * 50000);
  });
});

describe('payroll follows attendance changes', () => {
  it('rebuilds a draft when overtime is approved, and refuses changes once approved', async () => {
    const shop = await payrollShop();
    await shop.shift('2026-11-02', '08:00', '19:00');
    shop.setNow('2026-11-16T09:00:00+08:00');
    const { runId } = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-02' }));
    const [v] = await attendanceReview(shop.db, { start: '2026-11-01', end: '2026-11-15' }, shop.now());
    const attendanceId = v.days[0].attendanceId;
    dataOf(await approveOvertime(shop.ctx(shop.jake), { attendanceId, minutes: 120 }));
    expect((await getPayroll(shop.db, runId))!.lines[0]).toMatchObject({ overtimeMinutes: 120, overtime: 11250 });
    dataOf(await approvePayroll(shop.ctx(shop.jake), { runId }));
    expect(await approveOvertime(shop.ctx(shop.jake), { attendanceId, minutes: 60 })).toMatchObject({ kind: 'error', title: 'The Nov 1 – Nov 15 payroll is already approved' });
    expect((await getPayroll(shop.db, runId))!.lines[0]).toMatchObject({ overtimeMinutes: 120 });
  });
});
