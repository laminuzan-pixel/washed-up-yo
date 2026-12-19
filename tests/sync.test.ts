import { describe, expect, it } from 'vitest';
import { listClosings, recordAdjustment } from '@/modules/cash';
import { addStaff, deviceActor, hoursThisPeriod, listDevices, registerDevice, tabletOffline, updateStaff } from '@/modules/identity';
import { advanceOrder, getOrder, statusBoard } from '@/modules/orders';
import { nextNumber, numbersLeft } from '@/domain/numbers';
import { applyChanges, checkIn, listSyncProblems, parseSyncRequest, resolveSyncProblem, type WaitingChange } from '@/modules/sync';
import { saveVoucher, setVoucherActive } from '@/modules/vouchers';
import { approveProfitAllocation, listAllocations, runProfitAllocation } from '@/modules/owners';
import { approvePayroll, generatePayroll, payPayroll } from '@/modules/payroll';
import { counterShop, voidConfirmed } from './counter';
import { dataOf } from './harness';

/** A waiting change as the tablet sends it: made by `actor` at the tablet's time `at`. */
const change = (key: string, at: string, actor: WaitingChange['actor'], command: string, input: unknown): WaitingChange => ({ key, at, actor, command, input });

describe('waiting changes from the shop device', () => {
  it('are saved with the tablet’s time, order id and order number', async () => {
    const shop = await counterShop();
    const orderId = '7d1c2c4e-8f0a-4b8e-9c3e-111111111111';
    const at = '2026-11-13T15:20:00.000Z';
    const r = await applyChanges(shop.db, shop.deviceId, shop.now(), [
      change('k1', at, shop.vangie, 'placeOrder', { ids: { order: orderId }, number: 501, customer: { name: 'Maria Santos' }, lines: shop.lines({ Regular: 5 }), payment: { method: 'later' } }),
    ]);

    expect(r).toEqual({ applied: 1, problems: 0 });
    const o = await getOrder(shop.db, orderId);
    expect(o).toMatchObject({ number: 'WUY-00501', customerName: 'Maria Santos', takenBy: 'Vangie', createdAt: new Date(at) });
  });

  it('keep a split payment taken offline as its two payments', async () => {
    const shop = await counterShop();
    const orderId = '7d1c2c4e-8f0a-4b8e-9c3e-333333333333';
    const r = await applyChanges(shop.db, shop.deviceId, shop.now(), [
      change('k1', '2026-11-14T01:00:00.000Z', shop.vangie, 'placeOrder', {
        ids: { order: orderId },
        number: 501,
        customer: { name: 'Maria' },
        lines: shop.lines({ White: 6 }),
        payment: { method: 'split', gcash: 15000, offered: 20000 },
      }),
    ]);
    expect(r).toEqual({ applied: 1, problems: 0 });
    const o = await getOrder(shop.db, orderId);
    expect(o).toMatchObject({ paid: 25100, paymentStatus: 'Paid' });
    expect(o!.payments.map((p) => [p.method, p.amount]).sort()).toEqual([['cash', 10100], ['gcash', 15000]]);
  });

  it('keep a split taken offline at release as its two payments, and release the order', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('pheng', { White: 6.35 }));
    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    const r = await applyChanges(shop.db, shop.deviceId, shop.now(), [
      change('k1', '2026-11-14T01:00:00.000Z', shop.vangie, 'payAndRelease', { orderId, method: 'split', gcash: 10000, offered: 20000 }),
    ]);
    expect(r).toEqual({ applied: 1, problems: 0 });
    const o = await getOrder(shop.db, orderId);
    expect(o).toMatchObject({ status: 'collected', due: 0 });
    expect(o!.payments.map((p) => [p.method, p.amount]).sort()).toEqual([['cash', 16500], ['gcash', 10000]]);
  });

  it('sent twice, after a sync cut off halfway, are saved once', async () => {
    const shop = await counterShop();
    const orderId = '7d1c2c4e-8f0a-4b8e-9c3e-222222222222';
    const changes = [
      change('k1', '2026-11-14T01:00:00.000Z', shop.vangie, 'placeOrder', { ids: { order: orderId }, number: 501, customer: { name: 'Maria' }, lines: shop.lines({ Regular: 5 }), payment: { method: 'later' } }),
      change('k2', '2026-11-14T01:01:00.000Z', shop.vangie, 'takePayment', { orderId, method: 'cash', offered: 10000 }),
    ];
    await applyChanges(shop.db, shop.deviceId, shop.now(), changes.slice(0, 1));
    await applyChanges(shop.db, shop.deviceId, shop.now(), changes);

    const board = await statusBoard(shop.db, shop.now());
    expect(board.received.map((c) => [c.number, c.paid])).toEqual([['WUY-00501', 10000]]);
  });

  it('that clash with an owner’s change in admin are kept as sync problems, and the owner’s change stands', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('Maria', { Regular: 5 }));
    dataOf(await voidConfirmed(shop.ctx(shop.jake), { orderId, reason: 'Customer cancelled' }));

    const r = await applyChanges(shop.db, shop.deviceId, shop.now(), [change('k1', '2026-11-14T01:30:00.000Z', shop.vangie, 'advanceOrder', { orderId })]);

    expect(r).toEqual({ applied: 0, problems: 1 });
    expect((await getOrder(shop.db, orderId))?.status).toBe('voided');
    expect(await listSyncProblems(shop.db)).toMatchObject([
      { kind: 'refused', command: 'advanceOrder', title: 'WUY-00001 is Voided', by: 'Vangie', at: new Date('2026-11-14T01:30:00.000Z') },
    ]);
  });

  it('that return no data, like locking owner tools, apply without a sync problem', async () => {
    const shop = await counterShop();
    const r = await applyChanges(shop.db, shop.deviceId, shop.now(), [change('k1', '2026-11-14T01:30:00.000Z', shop.jake, 'lockOwnerTools', { deviceId: shop.deviceId })]);

    expect(r).toEqual({ applied: 1, problems: 0 });
    expect(await listSyncProblems(shop.db)).toEqual([]);
  });

  it('keep a voucher discount the customer already got, even if an owner switched the voucher off meanwhile', async () => {
    const shop = await counterShop();
    const { id: voucherId } = dataOf(
      await saveVoucher(shop.ctx(shop.jake), { code: 'SAVE50', kind: 'fixed', value: 5000, minimumServices: 0, startsOn: null, endsOn: null, useLimit: 1, oncePerCustomer: false, active: true }),
    );
    dataOf(await setVoucherActive(shop.ctx(shop.jake), { id: voucherId, active: false }));
    const orderId = '7d1c2c4e-8f0a-4b8e-9c3e-333333333333';

    const r = await applyChanges(shop.db, shop.deviceId, shop.now(), [
      change('k1', '2026-11-14T01:00:00.000Z', shop.vangie, 'placeOrder', {
        ids: { order: orderId },
        customer: { name: 'Maria' },
        lines: shop.lines({ Regular: 5 }),
        payment: { method: 'later' },
        voucherCode: 'SAVE50',
        voucherTaken: { voucherId, discount: 5000 },
      }),
    ]);

    expect(r).toEqual({ applied: 1, problems: 1 });
    expect(await getOrder(shop.db, orderId)).toMatchObject({ discount: 5000, voucherCode: 'SAVE50' });
    expect(await listSyncProblems(shop.db)).toMatchObject([{ kind: 'noted', command: 'placeOrder', title: 'SAVE50 was switched off' }]);
  });

  it('record a shift for staff deactivated since the tablet last synced, and flag it', async () => {
    const shop = await counterShop();
    const rose = dataOf(await addStaff(shop.ctx(shop.jake), { name: 'Rose', pin: '2222' })).id;
    dataOf(await updateStaff(shop.ctx(shop.jake), { staffId: rose, name: 'Rose', active: false }));
    const roseActor = { kind: 'staff' as const, staffId: rose, deviceId: shop.deviceId };

    const r = await applyChanges(shop.db, shop.deviceId, shop.now(), [
      change('k1', '2026-11-14T00:00:00.000Z', roseActor, 'signIn', { deviceId: shop.deviceId, person: `staff:${rose}` }),
      change('k2', '2026-11-14T02:00:00.000Z', roseActor, 'clockOut', { deviceId: shop.deviceId, person: `staff:${rose}` }),
    ]);

    expect(r).toEqual({ applied: 2, problems: 1 });
    expect(await hoursThisPeriod(shop.db, rose, new Date('2026-11-14T03:00:00.000Z'))).toBe(2);
    expect(await listSyncProblems(shop.db)).toMatchObject([{ kind: 'noted', title: 'Rose signed in after being deactivated', by: 'Rose' }]);
  });

  it('keep an offline cash count, and flag it when the drawer changed in admin before it arrived', async () => {
    const shop = await counterShop();
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 50000, reason: 'Starting cash' }));

    const r = await applyChanges(shop.db, shop.deviceId, shop.now(), [
      change('k1', '2026-11-14T10:00:00.000Z', shop.vangie, 'closeCash', { counted: 0, expectedOnTablet: 0 }),
    ]);

    expect(r).toEqual({ applied: 1, problems: 1 });
    expect(await listClosings(shop.db)).toMatchObject([{ businessDay: '2026-11-14', counted: 0, expected: 50000, difference: -50000 }]);
    expect(await listSyncProblems(shop.db)).toMatchObject([
      { kind: 'noted', title: 'Nov 14 cash count: expected ₱500.00, not ₱0.00', detail: 'The drawer changed in admin before the tablet’s count arrived. Over or short is worked out from ₱500.00.' },
    ]);
  });
});

describe('order numbers for the shop device', () => {
  it('reserve 1,000 numbers after the highest one used, so orders made in admin meanwhile take numbers after them', async () => {
    const shop = await counterShop();
    dataOf(await shop.order('Maria', { Regular: 5 }));

    const { numberBlocks } = await checkIn(shop.db, shop.deviceId, shop.now(), { tabletNow: shop.now().toISOString(), waiting: 0, nextNumber: 2 });

    expect(numberBlocks).toEqual([{ from: 2, to: 1001 }]);
    expect(dataOf(await shop.order('Ana', { Regular: 3 })).number).toBe('WUY-01002');
  });

  it('are topped up to 1,000 unused, keeping what is left of the current block', async () => {
    const shop = await counterShop();
    const report = (nextNumber: number) => checkIn(shop.db, shop.deviceId, shop.now(), { tabletNow: shop.now().toISOString(), waiting: 0, nextNumber });
    await report(1);
    dataOf(await shop.order('Ana', { Regular: 3 }));

    const { numberBlocks } = await report(901);

    expect(numberBlocks).toEqual([
      { from: 1, to: 1000 },
      { from: 1002, to: 1901 },
    ]);
  });

  it('on the tablet continue into the next block, then straight past the last one', () => {
    const blocks = [
      { from: 1, to: 2 },
      { from: 10, to: 11 },
    ];
    expect([1, 2, 3, 11, 12].map((n) => nextNumber(blocks, n))).toEqual([1, 2, 10, 11, 12]);
    expect(numbersLeft(blocks, 2)).toBe(3);
  });

  it('that someone else took meanwhile are replaced, and the owners are told the new number', async () => {
    const shop = await counterShop();
    dataOf(await shop.order('Ana', { Regular: 3 }));

    await applyChanges(shop.db, shop.deviceId, shop.now(), [
      change('k1', '2026-11-14T01:00:00.000Z', shop.vangie, 'placeOrder', { ids: { order: '7d1c2c4e-8f0a-4b8e-9c3e-444444444444' }, number: 1, customer: { name: 'Maria' }, lines: shop.lines({ Regular: 5 }), payment: { method: 'later' } }),
    ]);

    expect((await getOrder(shop.db, '7d1c2c4e-8f0a-4b8e-9c3e-444444444444'))?.number).toBe('WUY-00002');
    expect(await listSyncProblems(shop.db)).toMatchObject([{ kind: 'noted', title: 'WUY-00001 was already taken, so the order is now WUY-00002', detail: 'Write the new number on its receipt and bag tag.' }]);
  });
});

describe('sync status for the owners', () => {
  it('shows the last sync only once the tablet holds no waiting changes, with what it last reported', async () => {
    const shop = await counterShop();
    const report = (waiting: number) => checkIn(shop.db, shop.deviceId, shop.now(), { tabletNow: shop.now().toISOString(), waiting, nextNumber: 1 });
    await report(3);
    expect((await listDevices(shop.db, shop.now()))[0]).toMatchObject({ lastSeenAt: shop.now(), lastSyncAt: null, waitingChanges: 3 });

    shop.tick(60);
    await report(0);
    expect((await listDevices(shop.db, shop.now()))[0]).toMatchObject({ lastSeenAt: shop.now(), lastSyncAt: shop.now(), waitingChanges: 0 });
  });

  it('flags a tablet clock more than 5 minutes off, once until resolved', async () => {
    const shop = await counterShop();
    const twoDaysBehind = new Date(shop.now().getTime() - 2 * 86_400_000).toISOString();
    for (const tabletNow of [twoDaysBehind, twoDaysBehind, new Date(shop.now().getTime() + 4 * 60_000).toISOString()])
      await checkIn(shop.db, shop.deviceId, shop.now(), { tabletNow, waiting: 0, nextNumber: 1 });

    expect(await listSyncProblems(shop.db)).toMatchObject([
      { kind: 'noted', command: 'clock', title: 'The tablet’s clock was 2 days behind', detail: 'Orders, payments and clock-ins it saved offline may have the wrong time. Fix them under Attendance and the order itself.' },
    ]);
  });
});

describe('owners approving while the tablet may still hold work', () => {
  const synced = (shop: Awaited<ReturnType<typeof counterShop>>, at: string) =>
    checkIn(shop.db, shop.deviceId, new Date(at), { tabletNow: at, waiting: 0, nextNumber: 1 });

  it('can’t approve a payroll until the tablet has synced after its pay period ended', async () => {
    const shop = await counterShop();
    await synced(shop, '2026-10-31T10:00:00+08:00');
    const { runId } = dataOf(await generatePayroll(shop.ctx(shop.jake), { day: '2026-10-20' }));

    expect(await approvePayroll(shop.ctx(shop.jake), { runId })).toMatchObject({
      kind: 'error',
      title: 'The shop tablet hasn’t synced since Oct 31, 10:00 AM',
      detail: 'Its work up to Oct 31 may not be here yet. Connect it to the internet and tap Sync now, then approve.',
    });
    expect(await payPayroll(shop.ctx(shop.jake), { runId, paidFrom: 'shop', approve: true })).toMatchObject({ kind: 'error', title: 'The shop tablet hasn’t synced since Oct 31, 10:00 AM' });

    await synced(shop, '2026-11-01T08:00:00+08:00');
    dataOf(await approvePayroll(shop.ctx(shop.jake), { runId }));
  });

  it('can’t approve a month’s profit allocation until the tablet has synced after the month ended', async () => {
    const shop = await counterShop();
    await synced(shop, '2026-10-31T10:00:00+08:00');
    dataOf(await runProfitAllocation(shop.ctx(shop.jake), { month: '2026-10' }));
    const [a] = await listAllocations(shop.db);

    expect(await approveProfitAllocation(shop.ctx(shop.jake), { allocationId: a.id })).toMatchObject({ kind: 'error', title: 'The shop tablet hasn’t synced since Oct 31, 10:00 AM' });

    await synced(shop, '2026-11-02T08:00:00+08:00');
    dataOf(await approveProfitAllocation(shop.ctx(shop.jake), { allocationId: a.id }));
  });
});

describe('the one shop device', () => {
  it('is replaced by connecting a new one, which disconnects the old', async () => {
    const shop = await counterShop();
    const { deviceId } = dataOf(await registerDevice(shop.ctx(shop.jake), { name: 'New tablet' }));

    expect((await listDevices(shop.db, shop.now())).map((d) => d.id)).toEqual([deviceId]);
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toBeNull();
  });

  it('is only replaced after a warning when the old tablet last reported changes it hadn’t sent', async () => {
    const shop = await counterShop();
    await checkIn(shop.db, shop.deviceId, shop.now(), { tabletNow: shop.now().toISOString(), waiting: 12, nextNumber: 1 });

    const ask = await registerDevice(shop.ctx(shop.jake), { name: 'New tablet' });
    expect(ask).toMatchObject({
      kind: 'confirm',
      title: 'The old tablet still has 12 changes that never arrived',
      detail: 'Connecting this one disconnects it. Sync the old tablet first, or they’ll be lost (unless this is that same tablet).',
    });
    expect((await listDevices(shop.db, shop.now())).map((d) => d.id)).toEqual([shop.deviceId]);

    const { deviceId } = dataOf(await registerDevice(shop.ctx(shop.jake), { name: 'New tablet', confirmToken: ask.kind === 'confirm' ? ask.token : '' }));
    expect((await listDevices(shop.db, shop.now())).map((d) => d.id)).toEqual([deviceId]);
  });
});

describe('resolving sync problems', () => {
  it('is for owners, and takes the problem off the list', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('Maria', { Regular: 5 }));
    dataOf(await voidConfirmed(shop.ctx(shop.jake), { orderId, reason: 'Customer cancelled' }));
    await applyChanges(shop.db, shop.deviceId, shop.now(), [change('k1', '2026-11-14T01:30:00.000Z', shop.vangie, 'advanceOrder', { orderId })]);
    const [p] = await listSyncProblems(shop.db);

    expect(await resolveSyncProblem(shop.ctx(shop.vangie), { id: p.id })).toMatchObject({ kind: 'error' });
    dataOf(await resolveSyncProblem(shop.ctx(shop.erica), { id: p.id }));
    expect(await listSyncProblems(shop.db)).toEqual([]);
  });
});

describe('the offline banner in admin', () => {
  it('shows when the tablet hasn’t checked in for over 20 minutes during the staff’s shift hours', async () => {
    const shop = await counterShop();
    await checkIn(shop.db, shop.deviceId, new Date('2026-11-14T09:00:00+08:00'), { tabletNow: '2026-11-14T01:00:00.000Z', waiting: 2, nextNumber: 1 });

    expect(await tabletOffline(shop.db, new Date('2026-11-14T09:19:00+08:00'))).toBeNull();
    expect(await tabletOffline(shop.db, new Date('2026-11-14T09:25:00+08:00'))).toEqual({ since: new Date('2026-11-14T09:00:00+08:00'), waiting: 2 });
    // Vangie's shift is 08:00–17:00: after closing the tablet is simply off.
    expect(await tabletOffline(shop.db, new Date('2026-11-14T20:00:00+08:00'))).toBeNull();
  });
});

describe('a sync request from the tablet', () => {
  const ok = { changes: [], remaining: 0, nextNumber: 1, tabletNow: '2026-11-14T01:00:00.000Z' };
  const device = '11111111-2222-4333-8444-555555555555';
  const staffId = '66666666-7777-4888-9999-000000000000';

  it('is pinned to the device its cookie names, whatever the body says', () => {
    const c = { key: 'k', command: 'advanceOrder', at: ok.tabletNow, actor: { kind: 'staff', staffId, deviceId: 'someone-else' }, input: { orderId: 'x' } };
    expect(parseSyncRequest({ ...ok, changes: [c] }, device)?.changes[0].actor).toEqual({ kind: 'staff', staffId, deviceId: device });
  });

  it('is refused whole when anything in it is malformed', () => {
    const c = { key: 'k', command: 'advanceOrder', at: ok.tabletNow, actor: { kind: 'staff', staffId }, input: {} };
    for (const bad of [null, {}, { ...ok, remaining: -1 }, { ...ok, tabletNow: 'soon' }, { ...ok, changes: [c, { ...c, at: 'never' }] }, { ...ok, changes: [{ ...c, actor: { kind: 'admin' } }] }, { ...ok, online: { ...c, input: null } }])
      expect(parseSyncRequest(bad, device)).toBeNull();
  });
});

describe('a waiting change that breaks', () => {
  it('is kept as a sync problem and doesn’t hold back the changes after it', async () => {
    const shop = await counterShop();
    const r = await applyChanges(shop.db, shop.deviceId, shop.now(), [
      change('k1', '2026-11-14T01:00:00.000Z', shop.vangie, 'placeOrder', { customer: { name: 42 }, lines: shop.lines({ Regular: 5 }), payment: { method: 'later' } }),
      change('k2', '2026-11-14T01:01:00.000Z', shop.vangie, 'placeOrder', { customer: { name: 'Ana' }, lines: shop.lines({ Regular: 3 }), payment: { method: 'later' } }),
    ]);

    expect(r).toEqual({ applied: 1, problems: 1 });
    expect(await listSyncProblems(shop.db)).toMatchObject([{ kind: 'refused', command: 'placeOrder', title: 'The shop couldn’t apply this change' }]);
  });

  it('can only touch the device that sent it', () => {
    const c = { key: 'k', command: 'signIn', at: '2026-11-14T01:00:00.000Z', actor: { kind: 'staff', staffId: '66666666-7777-4888-9999-000000000000' }, input: { deviceId: 'old-device', person: 'staff:x' } };
    const req = parseSyncRequest({ changes: [c], remaining: 0, nextNumber: 1, tabletNow: c.at }, '11111111-2222-4333-8444-555555555555');
    expect(req?.changes[0].input).toEqual({ deviceId: '11111111-2222-4333-8444-555555555555', person: 'staff:x' });
  });
});
