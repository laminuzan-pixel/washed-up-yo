// The counter and owner process fixes: undoing a release, the owner unlock, fixing a saved order, removing an
// expense, redoing a count, adding a missed shift, month-end and the owners' to-do list, and the extra exports.
import { describe, expect, it } from 'vitest';
import { addShift, attendanceReview, correctAttendance } from '@/modules/attendance';
import { closeCash, drawerFor, recordAdjustment, recordRemittance, recountCash, setGcashOwner } from '@/modules/cash';
import { listServices, saveService } from '@/modules/catalog';
import { listCategories, listExpenses, recordExpense, removeExpense } from '@/modules/expenses';
import { exportSheets } from '@/modules/exports';
import { listHistory } from '@/modules/history';
import { addStaff, clockOut, deviceActor, enterPin, listPeople, lockOwnerTools, setOwnerPin } from '@/modules/identity';
import { advanceOrder, editOrder, getOrder, payAndRelease, releaseOrder, undoStatusChange } from '@/modules/orders';
import { moneyMoves } from '@/modules/ledger';
import { approveProfitAllocation, ownerBalances, runProfitAllocation } from '@/modules/owners';
import { takePayment } from '@/modules/payments';
import { generatePayroll, getPayroll, giveAdvance, payPayroll } from '@/modules/payroll';
import { ownerTodo } from '@/modules/reports';
import { saveVoucher } from '@/modules/vouchers';
import { counterShop } from './counter';
import { dataOf } from './harness';

async function readyOrder(shop: Awaited<ReturnType<typeof counterShop>>, kg = 5) {
  const { orderId } = dataOf(await shop.order('ana', { Regular: kg }));
  dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
  dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
  return orderId;
}

describe('undoing a release', () => {
  it('puts a released order back to Ready within 15 seconds', async () => {
    const shop = await counterShop();
    const orderId = await readyOrder(shop);
    dataOf(await takePayment(shop.ctx(shop.vangie), { orderId, method: 'cash' }));
    expect(await releaseOrder(shop.ctx(shop.vangie), { orderId })).toMatchObject({ kind: 'success', undoable: true });
    shop.tick(5);
    expect(await undoStatusChange(shop.ctx(shop.vangie), { orderId })).toMatchObject({ kind: 'success', title: 'WUY-00001 is back to Ready' });
    expect(await getOrder(shop.db, orderId)).toMatchObject({ status: 'ready', due: 0 });
  });

  it('keeps the payment when "Take ₱X and release" is undone', async () => {
    const shop = await counterShop();
    const orderId = await readyOrder(shop);
    expect(await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'gcash' })).toMatchObject({ kind: 'success', undoable: true });
    dataOf(await undoStatusChange(shop.ctx(shop.vangie), { orderId }));
    expect(await getOrder(shop.db, orderId)).toMatchObject({ status: 'ready', due: 0, paymentStatus: 'Paid' });
  });

  it('lets a Ready order be paid without releasing it', async () => {
    const shop = await counterShop();
    const orderId = await readyOrder(shop);
    dataOf(await takePayment(shop.ctx(shop.vangie), { orderId, method: 'gcash' }));
    expect(await getOrder(shop.db, orderId)).toMatchObject({ status: 'ready', due: 0 });
  });
});

describe('owner tools on the tablet', () => {
  it('lock 15 minutes after the owner’s PIN, or when the owner locks them', async () => {
    const shop = await counterShop();
    dataOf(await setOwnerPin(shop.ctx(shop.jake), { pin: '9999' }));
    const jake = `owner:${shop.jake.kind === 'owner' ? shop.jake.ownerId : ''}`;
    const pin = () => enterPin({ db: shop.db, now: shop.now() }, { deviceId: shop.deviceId, person: jake, pin: '9999' });
    dataOf(await pin());
    shop.tick(14 * 60);
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toMatchObject({ kind: 'owner' });
    shop.tick(2 * 60);
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toBeNull();
    expect((await listPeople(shop.db, shop.deviceId, shop.now())).some((p) => p.active)).toBe(false);
    dataOf(await pin());
    dataOf(await lockOwnerTools({ db: shop.db, now: shop.now() }, { deviceId: shop.deviceId }));
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toBeNull();
  });
});

describe('what a customer owes elsewhere', () => {
  it('shows on the order and on the customer tile', async () => {
    const shop = await counterShop();
    const first = dataOf(await shop.order('rey', { Regular: 5 }));
    const rey = (await getOrder(shop.db, first.orderId))!.customerId;
    const second = dataOf(await shop.order('x', { Regular: 3 }, { customer: { id: rey } }));
    expect(await getOrder(shop.db, second.orderId)).toMatchObject({ otherDue: 16100, otherOrdersOwing: 1 });
  });
});

describe('fixing a saved order', () => {
  it('reprices the load at the price agreed at drop-off, and works the voucher out again', async () => {
    const shop = await counterShop();
    dataOf(await saveVoucher(shop.ctx(shop.jake), { code: 'TEN', kind: 'percent', value: 10, minimumServices: 0, startsOn: null, endsOn: null, useLimit: null, oncePerCustomer: false, active: true }));
    const { orderId } = dataOf(await shop.order('ana', { Regular: 5 }, { voucherCode: 'TEN' }));
    const regular = (await listServices(shop.db)).find((s) => s.name === 'Regular')!;
    dataOf(await saveService(shop.ctx(shop.jake), { id: regular.id, name: 'Regular', unit: 'kg', rate: 4000, minimumCharge: 0, active: true }));
    const r = await editOrder(shop.ctx(shop.vangie), { orderId, lines: [{ serviceId: regular.id, quantity: 6 }], pickupOn: '2026-11-16', instructions: 'No fabcon' });
    // 6 kg × ₱30 (not the new ₱40) = ₱180, + ₱11 fee = ₱191, less 10% of the whole order = ₱171.90, rounded up to ₱172.
    expect(r).toMatchObject({ kind: 'success', title: 'WUY-00001 updated · ₱172.00' });
    expect(await getOrder(shop.db, orderId)).toMatchObject({ services: 18010, roundUp: 10, discount: 1910, total: 17200, pickupOn: '2026-11-16', instructions: 'No fabcon' });
    const [h] = await listHistory(shop.db, { entity: 'order', entityId: orderId });
    expect(h).toMatchObject({ before: { load: '5 kg Regular', amount: 14500 }, after: { load: '6 kg Regular', amount: 17200 } });
  });

  it('keeps the total at or above what was paid, and follows the closing rules', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('ana', { Regular: 5 }, { payment: { method: 'cash' } }));
    const regular = (await getOrder(shop.db, orderId))!.lines[0].serviceId;
    const fix = (kg: number, actor = shop.vangie, reason?: string) => editOrder(shop.ctx(actor), { orderId, lines: [{ serviceId: regular, quantity: kg }], pickupOn: null, instructions: '', reason });
    expect(await fix(3)).toMatchObject({ kind: 'error', field: 'lines', title: '₱161.00 has already been paid on WUY-00001' });
    expect(await fix(0)).toMatchObject({ kind: 'error', field: 'lines' });
    const { id: rose } = dataOf(await addStaff(shop.ctx(shop.jake), { name: 'Rose', pin: '2222' }));
    expect(await fix(6, { kind: 'staff', staffId: rose, deviceId: shop.deviceId })).toMatchObject({ kind: 'error', title: 'You can only fix your own entries' });
    dataOf(await closeCash(shop.ctx(shop.vangie), { counted: 16100 }));
    expect(await fix(6)).toMatchObject({ kind: 'error', title: 'Cash is already closed for that day' });
    expect(await fix(6, shop.jake)).toMatchObject({ kind: 'error', field: 'reason' });
    expect(await fix(6, shop.jake, 'Weighed wrong')).toMatchObject({ kind: 'success', detail: '₱30.00 still due.' });
  });
});

describe('removing an expense', () => {
  it('is owner only, needs a reason, and stays in the change history', async () => {
    const shop = await counterShop();
    const plastic = (await listCategories(shop.db)).find((c) => c.name === 'Plastic bags')!;
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 100000, reason: 'Start' }));
    const { id } = dataOf(await recordExpense(shop.ctx(shop.vangie), { categoryId: plastic.id, description: 'Plastic', amount: 20000, paidBy: 'shop' }));
    expect(await removeExpense(shop.ctx(shop.vangie), { id, reason: 'Twice' })).toMatchObject({ kind: 'error' });
    expect(await removeExpense(shop.ctx(shop.jake), { id, reason: ' ' })).toMatchObject({ kind: 'error', field: 'reason' });
    dataOf(await removeExpense(shop.ctx(shop.jake), { id, reason: 'Entered twice' }));
    expect(await listExpenses(shop.db, {})).toEqual([]);
    expect((await drawerFor(shop.db, shop.now())).expected).toBe(100000);
    expect((await listHistory(shop.db, { entity: 'expense', entityId: id }))[0]).toMatchObject({ reason: 'Entered twice', before: { amount: 20000 }, after: { amount: 0 } });
  });
});

describe('redoing a cash count', () => {
  it('fixes the count and moves the next day’s closing by the same amount', async () => {
    const shop = await counterShop();
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 100000, reason: 'Start' }));
    dataOf(await closeCash(shop.ctx(shop.vangie), { counted: 10000 })); // meant ₱1,000.00
    shop.setNow('2026-11-15T20:00:00+08:00');
    expect(await closeCash(shop.ctx(shop.vangie), { counted: 100000 })).toMatchObject({ title: 'Cash closed · over ₱900.00' });
    expect(await recountCash(shop.ctx(shop.vangie), { day: '2026-11-14', counted: 100000, reason: 'Typo' })).toMatchObject({ kind: 'error' });
    expect(await recountCash(shop.ctx(shop.jake), { day: '2026-11-14', counted: 100000, reason: 'Typed ₱100 for ₱1,000' })).toMatchObject({ kind: 'success', detail: 'The drawer matched that day.' });
    const [d15, d14] = (await exportSheets(shop.db, 'closings', { from: '2026-11-14', to: '2026-11-15' }, {}))![0].rows.reverse();
    expect(d14).toMatchObject({ counted: 100000, difference: 0 });
    expect(d15).toMatchObject({ expected: 100000, difference: 0 });
  });
});

describe('a missed shift', () => {
  it('is added with a reason and rebuilds a draft payroll', async () => {
    const shop = await counterShop();
    const vangieId = shop.vangie.kind === 'staff' ? shop.vangie.staffId : '';
    dataOf(await clockOut({ db: shop.db, now: new Date('2026-11-14T17:00:00+08:00') }, { deviceId: shop.deviceId, person: `staff:${vangieId}`, pin: '1111' }));
    shop.setNow('2026-11-16T09:00:00+08:00');
    const { runId } = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-14' }));
    expect((await getPayroll(shop.db, runId))!.lines[0]).toMatchObject({ days: 1 });
    expect(await addShift(shop.ctx(shop.jake), { staffId: vangieId, clockIn: '2026-11-13T08:00', clockOut: '2026-11-13T17:00', reason: '' })).toMatchObject({ field: 'reason' });
    dataOf(await addShift(shop.ctx(shop.jake), { staffId: vangieId, clockIn: '2026-11-13T08:00', clockOut: '2026-11-13T17:00', reason: 'Tablet was down' }));
    expect((await getPayroll(shop.db, runId))!.lines[0]).toMatchObject({ days: 2 });
    const [v] = await attendanceReview(shop.db, { start: '2026-11-01', end: '2026-11-15' }, shop.now());
    expect(v.days[0]).toMatchObject({ day: '2026-11-13', correctionReason: 'Tablet was down' });
  });
});

describe('month-end', () => {
  it('names every payroll still to approve at once', async () => {
    const shop = await counterShop();
    const vangieId = shop.vangie.kind === 'staff' ? shop.vangie.staffId : '';
    dataOf(await clockOut({ db: shop.db, now: new Date('2026-11-14T17:00:00+08:00') }, { deviceId: shop.deviceId, person: `staff:${vangieId}`, pin: '1111' }));
    dataOf(await enterPin({ db: shop.db, now: new Date('2026-11-20T08:00:00+08:00') }, { deviceId: shop.deviceId, person: `staff:${vangieId}`, pin: '1111' }));
    dataOf(await clockOut({ db: shop.db, now: new Date('2026-11-20T17:00:00+08:00') }, { deviceId: shop.deviceId, person: `staff:${vangieId}`, pin: '1111' }));
    shop.setNow('2026-12-02T09:00:00+08:00');
    const { allocationId } = dataOf(await runProfitAllocation(shop.ctx(shop.jake), { month: '2026-11' }));
    expect(await approveProfitAllocation(shop.ctx(shop.jake), { allocationId })).toMatchObject({ kind: 'error', title: 'Approve the Nov 1 – Nov 15 and Nov 16 – Nov 30 payrolls first' });
  });
});

describe('the owners’ to-do list', () => {
  it('flags a short count, a day nobody closed, a missing clock-out and payday', async () => {
    const shop = await counterShop();
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 100000, reason: 'Start' }));
    dataOf(await closeCash(shop.ctx(shop.vangie), { counted: 99000 })); // Nov 14, short ₱10; Vangie never clocks out
    shop.setNow('2026-11-15T10:00:00+08:00');
    dataOf(await shop.order('ana', { Regular: 5 }, { payment: { method: 'cash' } }));
    shop.setNow('2026-11-17T09:00:00+08:00');
    const todo = await ownerTodo(shop.db, shop.now());
    expect(todo.map((x) => x.title)).toEqual([
      'Cash came up short ₱10.00 on Nov 14',
      // Two days later, Nov 15's uncounted sales are still flagged.
      'Cash wasn’t closed on Nov 15',
      '1 missing clock-out',
      'Nov 1 – Nov 15 payroll isn’t made yet',
    ]);
    shop.setNow('2026-11-16T09:00:00+08:00');
    expect((await ownerTodo(shop.db, shop.now())).map((x) => x.title)).toContain('Cash wasn’t closed on Nov 15');
  });
});

describe('Excel exports', () => {
  it('cover expenses, payroll, attendance, cash closings and who owes', async () => {
    const shop = await counterShop();
    dataOf(await shop.order('ana', { Regular: 5 }));
    for (const report of ['expenses', 'payroll', 'attendance', 'closings', 'customers'] as const) {
      const sheets = await exportSheets(shop.db, report, { from: '2026-11-01', to: '2026-11-30' }, {});
      expect(sheets?.length, report).toBe(1);
    }
    expect((await exportSheets(shop.db, 'customers', { from: '2026-11-01', to: '2026-11-30' }, {}))![0].rows).toMatchObject([{ name: 'ana', balance: 16100 }]);
  });
});

describe('smaller counter fixes', () => {
  it('saves a phone for a returning customer only when none is on file', async () => {
    const shop = await counterShop();
    const first = dataOf(await shop.order('rey', { Regular: 5 }));
    const rey = (await getOrder(shop.db, first.orderId))!.customerId;
    const second = dataOf(await shop.order('x', { Regular: 3 }, { customer: { id: rey, phone: '0917 111 2222' } }));
    expect(await getOrder(shop.db, second.orderId)).toMatchObject({ customerPhone: '0917 111 2222' });
    const third = dataOf(await shop.order('x', { Regular: 3 }, { customer: { id: rey, phone: '0999 000 0000' } }));
    expect(await getOrder(shop.db, third.orderId)).toMatchObject({ customerPhone: '0917 111 2222' });
  });

  it('refuses a pickup date that has passed', async () => {
    const shop = await counterShop();
    expect(await shop.order('ana', { Regular: 5 }, { pickupOn: '2026-11-13' })).toMatchObject({ kind: 'error', field: 'pickupOn' });
    expect(await shop.order('ana', { Regular: 5 }, { pickupOn: '2026-11-14' })).toMatchObject({ kind: 'success' });
  });
});

describe('paying payroll from the shop GCash', () => {
  it('takes it out of GCash, not the drawer, and lowers what the GCash owner holds', async () => {
    const shop = await counterShop();
    const jakeId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
    dataOf(await setGcashOwner(shop.ctx(shop.jake), { ownerId: jakeId }));
    const vangieId = shop.vangie.kind === 'staff' ? shop.vangie.staffId : '';
    dataOf(await clockOut({ db: shop.db, now: new Date('2026-11-14T17:00:00+08:00') }, { deviceId: shop.deviceId, person: `staff:${vangieId}`, pin: '1111' }));
    shop.setNow('2026-11-20T09:00:00+08:00');
    const { runId } = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-11-14' }));
    const net = (await getPayroll(shop.db, runId))!.net;
    expect(await payPayroll(shop.ctx(shop.jake), { runId, paidFrom: 'shop:gcash', approve: true })).toMatchObject({ kind: 'success', detail: 'From Shop GCash.' });
    const [move] = (await moneyMoves(shop.db, { from: '2026-11-20', to: '2026-11-20' })).filter((m) => m.kind === 'payroll_payout');
    expect(move).toMatchObject({ cash: 0, gcash: -net, ownerId: null });
    expect((await ownerBalances(shop.db)).find((o) => o.name === 'Jake')!.balance).toBe(net);
  });
});

describe('walkthrough fixes', () => {
  it('ends a staff member’s turn on the tablet with their day', async () => {
    const shop = await counterShop();
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toMatchObject({ kind: 'staff' });
    shop.setNow('2026-11-15T08:00:00+08:00');
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toBeNull();
    expect((await listPeople(shop.db, shop.deviceId, shop.now())).some((p) => p.active)).toBe(false);
  });

  it('refuses a corrected or added shift longer than 24 hours', async () => {
    const shop = await counterShop();
    const staffId = shop.vangie.kind === 'staff' ? shop.vangie.staffId : '';
    shop.setNow('2026-11-25T21:00:00+08:00');
    const [v] = await attendanceReview(shop.db, { start: '2026-11-01', end: '2026-11-25' }, shop.now());
    const typo = { attendanceId: v.days[0].attendanceId, clockIn: '2026-11-14T08:00', clockOut: '2026-11-22T16:00', reason: 'Clock-out' };
    expect(await correctAttendance(shop.ctx(shop.jake), typo)).toMatchObject({ kind: 'error', field: 'clockOut', title: 'A shift can’t be longer than 24 hours' });
    dataOf(await correctAttendance(shop.ctx(shop.jake), { ...typo, clockOut: '2026-11-14T17:00' }));
    expect(await addShift(shop.ctx(shop.jake), { staffId, clockIn: '2026-11-16T08:00', clockOut: '2026-11-18T08:00', reason: 'Missed' })).toMatchObject({ kind: 'error', field: 'clockOut' });
  });

  it('won’t take more cash out of the drawer than it holds', async () => {
    const shop = await counterShop();
    const jakeId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
    const staffId = shop.vangie.kind === 'staff' ? shop.vangie.staffId : '';
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 100000, reason: 'Float' }));
    expect(await recordRemittance(shop.ctx(shop.jake), { ownerId: jakeId, method: 'cash', amount: 100100 })).toMatchObject({ kind: 'error', field: 'amount', title: 'The drawer should only have ₱1,000.00' });
    expect(await giveAdvance(shop.ctx(shop.jake), { staffId, amount: 100100, paidFrom: 'shop' })).toMatchObject({ kind: 'error' });
    // Paid personally, or within what's there, still works.
    dataOf(await giveAdvance(shop.ctx(shop.jake), { staffId, amount: 100100, paidFrom: `owner:${jakeId}` }));
    dataOf(await recordRemittance(shop.ctx(shop.jake), { ownerId: jakeId, method: 'cash', amount: 100000 }));
    expect((await drawerFor(shop.db, shop.now())).expected).toBe(0);
  });

  it('lets each toast undo only its own move', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('ana', { Regular: 5 }));
    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    expect(await undoStatusChange(shop.ctx(shop.vangie), { orderId, to: 'washing' })).toMatchObject({ kind: 'error', title: 'That move was already followed by another' });
    expect(await undoStatusChange(shop.ctx(shop.vangie), { orderId, to: 'ready' })).toMatchObject({ kind: 'success', title: 'WUY-00001 is back to Washing' });
  });

  it('drops a voucher the corrected load no longer qualifies for, and says so', async () => {
    const shop = await counterShop();
    dataOf(await saveVoucher(shop.ctx(shop.jake), { code: 'SAVE50', kind: 'fixed', value: 5000, minimumServices: 30000, startsOn: null, endsOn: null, useLimit: null, oncePerCustomer: false, active: true }));
    const { orderId } = dataOf(await shop.order('ana', { Regular: 11 }, { voucherCode: 'SAVE50' }));
    const r = await editOrder(shop.ctx(shop.vangie), { orderId, lines: [{ serviceId: shop.svc.Regular, quantity: 8 }], pickupOn: null, instructions: '', reason: '' });
    expect(r).toMatchObject({ kind: 'success', detail: expect.stringContaining('SAVE50 no longer applies') });
    expect(await getOrder(shop.db, orderId)).toMatchObject({ voucherCode: null, total: 8 * 3000 + 2200 });
    const [h] = await listHistory(shop.db, { entity: 'order', entityId: orderId });
    expect(h).toMatchObject({ before: { voucher: 'SAVE50' }, after: { voucher: null } });
  });

  it('counts only money received in "GCash in today"', async () => {
    const shop = await counterShop();
    const jakeId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
    dataOf(await shop.order('miko', { White: 5 }, { payment: { method: 'gcash' } }));
    dataOf(await recordRemittance(shop.ctx(shop.jake), { ownerId: jakeId, method: 'gcash', amount: 10000 }));
    expect(await drawerFor(shop.db, shop.now())).toMatchObject({ gcashToday: 21100, gcashTotal: 11100 });
  });

  it('shows tonight’s short count on the owners’ to-do list straight away', async () => {
    const shop = await counterShop();
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 100000, reason: 'Start' }));
    dataOf(await closeCash(shop.ctx(shop.vangie), { counted: 99000 }));
    expect((await ownerTodo(shop.db, shop.now())).map((x) => x.title)).toContain('Cash came up short ₱10.00 today');
  });
});
