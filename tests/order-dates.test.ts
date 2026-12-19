import { describe, expect, it } from 'vitest';
import { attendance } from '@/db/schema';
import { listHistory } from '@/modules/history';
import { approveProfitAllocation, listAllocations, runProfitAllocation } from '@/modules/owners';
import { advanceOrder, editOrderDates, getOrder, payAndRelease } from '@/modules/orders';
import { moneyTotals } from '@/modules/payments';
import { ordersWashed, salesSummary } from '@/modules/reports';
import { counterShop, voidConfirmed } from './counter';
import { dataOf } from './harness';

const at = (s: string) => `${s}+08:00`;
const day = (d: string) => ({ from: d, to: d });

/** rey's 5 kg: in Nov 13 10:00, Washing 12:00, Ready Nov 14 09:00, paid and released Nov 14 17:00. The clock then reads Nov 15. */
async function datesShop() {
  const shop = await counterShop();
  const staff = () => shop.ctx(shop.vangie);
  shop.setNow(at('2026-11-13T10:00:00'));
  const { orderId } = dataOf(await shop.order('rey', { Regular: 5 }));
  shop.setNow(at('2026-11-13T12:00:00'));
  dataOf(await advanceOrder(staff(), { orderId }));
  shop.setNow(at('2026-11-14T09:00:00'));
  dataOf(await advanceOrder(staff(), { orderId }));
  shop.setNow(at('2026-11-14T17:00:00'));
  dataOf(await payAndRelease(staff(), { orderId, method: 'cash' }));
  shop.setNow(at('2026-11-15T10:00:00'));
  return { ...shop, orderId, owner: () => shop.ctx(shop.jake) };
}

describe('owners fixing an order’s dates', () => {
  it('moves the sales with the drop-off and the washed count with the Ready time; payments keep their day', async () => {
    const shop = await datesShop();
    const r = await editOrderDates(shop.owner(), {
      orderId: shop.orderId,
      dropOff: at('2026-11-12T18:00:00'),
      ready: at('2026-11-13T15:00:00'),
      collected: at('2026-11-14T16:00:00'),
      reason: 'Entered on the tablet a day late',
    });
    expect(r).toMatchObject({ kind: 'success', title: 'WUY-00001 dates updated' });

    expect((await salesSummary(shop.db, day('2026-11-12'))).orders).toBe(1);
    expect((await salesSummary(shop.db, day('2026-11-13'))).orders).toBe(0);
    expect((await ordersWashed(shop.db, day('2026-11-13'), 'day')).orders).toBe(1);
    expect((await ordersWashed(shop.db, day('2026-11-14'), 'day')).orders).toBe(0);
    expect((await moneyTotals(shop.db, '2026-11-14')).cash).toBe(16100);
    // The order panel shows the new times.
    expect(await getOrder(shop.db, shop.orderId)).toMatchObject({
      createdAt: new Date(at('2026-11-12T18:00:00')),
      readyAt: new Date(at('2026-11-13T15:00:00')),
      collectedAt: new Date(at('2026-11-14T16:00:00')),
    });

    const [h] = await listHistory(shop.db, { entity: 'order', entityId: shop.orderId });
    expect(h).toMatchObject({
      reason: 'Entered on the tablet a day late',
      before: { dropOff: '2026-11-13T02:00:00.000Z', readyAt: '2026-11-14T01:00:00.000Z', collectedAt: '2026-11-14T09:00:00.000Z' },
      after: { dropOff: '2026-11-12T10:00:00.000Z', readyAt: '2026-11-13T07:00:00.000Z', collectedAt: '2026-11-14T08:00:00.000Z' },
    });
  });

  it('keeps the dates in order and in the past', async () => {
    const shop = await datesShop();
    const fix = (dates: { dropOff?: string; ready?: string; collected?: string }) => editOrderDates(shop.owner(), { orderId: shop.orderId, reason: 'Fix', ...dates });
    // Washing was at 12:00 on Nov 13, so the drop-off can't be after it.
    expect(await fix({ dropOff: at('2026-11-13T13:00:00') })).toMatchObject({ kind: 'error', field: 'dropOff', title: 'A move can’t be before the drop-off' });
    expect(await fix({ ready: at('2026-11-13T09:00:00') })).toMatchObject({ kind: 'error', field: 'ready', title: 'A move can’t be before the drop-off' });
    expect(await fix({ ready: at('2026-11-14T18:00:00') })).toMatchObject({ kind: 'error', field: 'ready', title: 'Collected can’t be before Ready' });
    expect(await fix({ dropOff: at('2026-11-16T10:00:00') })).toMatchObject({ kind: 'error', field: 'dropOff', title: 'That’s in the future' });
    expect(await fix({ dropOff: 'yesterday-ish' })).toMatchObject({ kind: 'error', field: 'dropOff' });
  });

  it('sets a date only once the order reached it, and never on a voided order', async () => {
    const shop = await datesShop();
    const { orderId } = dataOf(await shop.order('ana', { White: 5 }));
    expect(await getOrder(shop.db, orderId)).toMatchObject({ readyAt: null, collectedAt: null });
    expect(await editOrderDates(shop.owner(), { orderId, ready: at('2026-11-15T09:00:00'), reason: 'Fix' })).toMatchObject({ kind: 'error', field: 'ready', title: 'WUY-00002 isn’t Ready yet' });
    expect(await editOrderDates(shop.owner(), { orderId, collected: at('2026-11-15T09:00:00'), reason: 'Fix' })).toMatchObject({ kind: 'error', field: 'collected' });
    dataOf(await voidConfirmed(shop.owner(), { orderId, reason: 'Duplicate' }));
    expect(await editOrderDates(shop.owner(), { orderId, dropOff: at('2026-11-15T08:00:00'), reason: 'Fix' })).toMatchObject({ kind: 'error', title: 'WUY-00002 is Voided' });
  });

  it('needs an owner and a reason', async () => {
    const shop = await datesShop();
    const input = { orderId: shop.orderId, dropOff: at('2026-11-13T09:00:00') };
    expect(await editOrderDates(shop.owner(), { ...input, reason: ' ' })).toMatchObject({ kind: 'error', field: 'reason' });
    expect(await editOrderDates(shop.ctx(shop.vangie), { ...input, reason: 'Fix' })).toMatchObject({ kind: 'error', title: 'Only an owner can fix an order’s dates' });
  });

  it('leaves closed months alone: no drop-off taken in one moves, and no date moves into one', async () => {
    const shop = await datesShop();
    await shop.db.delete(attendance); // no shifts to pay, so November can close without a payroll
    dataOf(await runProfitAllocation(shop.owner(), { month: '2026-11' }));
    shop.setNow(at('2026-12-02T09:00:00'));
    const [a] = await listAllocations(shop.db);
    dataOf(await approveProfitAllocation(shop.owner(), { allocationId: a.id }));

    expect(await editOrderDates(shop.owner(), { orderId: shop.orderId, dropOff: at('2026-11-13T09:00:00'), reason: 'Fix' })).toMatchObject({ kind: 'error', title: 'November 2026 is closed' });
    const { orderId } = dataOf(await shop.order('ana', { White: 5 }));
    expect(await editOrderDates(shop.owner(), { orderId, dropOff: at('2026-11-30T17:00:00'), reason: 'Fix' })).toMatchObject({ kind: 'error', title: 'November 2026 is closed' });
    shop.setNow(at('2026-12-02T11:00:00'));
    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    expect(await editOrderDates(shop.owner(), { orderId, ready: at('2026-12-02T10:30:00'), reason: 'Pressed late' })).toMatchObject({ kind: 'success' });
  });
});
