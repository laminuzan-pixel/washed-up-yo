import { describe, expect, it } from 'vitest';
import { manilaDay } from '@/domain/time';
import { advanceOrder, getOrder, payAndRelease, statusBoard, undoStatusChange, voidOrder } from '@/modules/orders';
import { listHistory } from '@/modules/history';
import { moneyTotals, takePayment } from '@/modules/payments';
import { saveVoucher } from '@/modules/vouchers';
import { counterShop, voidConfirmed } from './counter';
import { dataOf } from './harness';

describe('void and refunds (ported from the prototype’s “Mistakes and voids”)', () => {
  it('walks jobel’s paid ₱251 order from a mistaken move to a confirmed cash refund', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('jobel', { White: 6 }, { payment: { method: 'cash' } }));
    const day = manilaDay(shop.now());
    expect((await moneyTotals(shop.db, day)).cash).toBe(25100);

    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    dataOf(await undoStatusChange(shop.ctx(shop.vangie), { orderId }));

    expect(await voidOrder(shop.ctx(shop.vangie), { orderId, reason: 'Customer took it back' })).toMatchObject({
      kind: 'error',
      title: 'Only an owner can void orders',
    });
    expect(await voidOrder(shop.ctx(shop.jake), { orderId, reason: '  ' })).toMatchObject({ kind: 'error', field: 'reason' });

    const ask = await voidOrder(shop.ctx(shop.jake), { orderId, reason: 'Customer took it back' });
    expect(ask).toMatchObject({ kind: 'confirm', title: 'Void WUY-00001 and refund ₱251.00?', detail: expect.stringContaining('₱251.00 cash from the drawer') });
    // Nothing changed until it is confirmed.
    expect((await getOrder(shop.db, orderId))!.status).toBe('received');
    expect((await moneyTotals(shop.db, day)).cash).toBe(25100);

    const done = await voidOrder(shop.ctx(shop.jake), { orderId, reason: 'Customer took it back', confirmToken: ask.kind === 'confirm' ? ask.token : '' });
    expect(done).toMatchObject({ kind: 'success', title: 'WUY-00001 voided', detail: '₱251.00 refunded.' });
    const o = (await getOrder(shop.db, orderId))!;
    expect(o).toMatchObject({ status: 'voided', voidReason: 'Customer took it back', voidedBy: 'Jake', paymentStatus: null, due: 0 });
    expect(o.payments.map((p) => [p.method, p.amount, p.isRefund])).toEqual([
      ['cash', 25100, false],
      ['cash', -25100, true],
    ]);
    expect((await moneyTotals(shop.db, day)).cash).toBe(0);
    expect(await listHistory(shop.db, { entity: 'order', entityId: orderId })).toMatchObject([
      { reason: 'Customer took it back', by: 'Jake', before: { status: 'Received', refunded: null }, after: { status: 'Voided', refunded: 25100 } },
    ]);
    // Kept, never deleted — but off the board.
    expect(Object.values(await statusBoard(shop.db, shop.now())).flat()).toHaveLength(0);
  });

  it('refunds each method for its full paid amount', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('pheng', { White: 6.35 }, { payment: { method: 'gcash', offered: 20000 } }));
    dataOf(await takePayment(shop.ctx(shop.vangie), { orderId, method: 'cash', offered: 5000 }));
    const ask = await voidOrder(shop.ctx(shop.jake), { orderId, reason: 'Double entry' });
    expect(ask).toMatchObject({ kind: 'confirm', title: 'Void WUY-00001 and refund ₱250.00?', detail: 'Refund: ₱50.00 cash from the drawer + ₱200.00 GCash. The order is kept, marked Voided.' });
    dataOf(await voidOrder(shop.ctx(shop.jake), { orderId, reason: 'Double entry', confirmToken: ask.kind === 'confirm' ? ask.token : '' }));
    expect(await moneyTotals(shop.db, manilaDay(shop.now()))).toEqual({ cash: 0, gcash: 0 });
  });

  it('confirms a void of an unpaid order too, with nothing to refund', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('ric', { Regular: 5 }));
    expect(await voidOrder(shop.ctx(shop.jake), { orderId, reason: 'Wrong customer' })).toMatchObject({ kind: 'confirm', title: 'Void WUY-00001?' });
    expect(await getOrder(shop.db, orderId)).toMatchObject({ status: 'received' });
    expect(await voidConfirmed(shop.ctx(shop.jake), { orderId, reason: 'Wrong customer' })).toMatchObject({ kind: 'success', detail: 'No money had been taken.' });
  });

  it('refuses a stale confirmation if a payment came in since', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('ric', { Regular: 5 }, { payment: { method: 'cash', offered: 5000 } }));
    const ask = await voidOrder(shop.ctx(shop.jake), { orderId, reason: 'Wrong customer' });
    dataOf(await takePayment(shop.ctx(shop.vangie), { orderId, method: 'cash' }));
    const again = await voidOrder(shop.ctx(shop.jake), { orderId, reason: 'Wrong customer', confirmToken: ask.kind === 'confirm' ? ask.token : '' });
    expect(again).toMatchObject({ kind: 'confirm', title: 'Void WUY-00001 and refund ₱161.00?' });
  });

  it('refuses Collected and already Voided orders', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('arthur', { Regular: 10 }));
    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    dataOf(await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'cash' }));
    expect(await voidOrder(shop.ctx(shop.jake), { orderId, reason: 'Shirt came back stained' })).toMatchObject({
      kind: 'error',
      title: 'WUY-00001 was already collected',
      detail: expect.stringContaining('customer compensation'),
    });

    const other = dataOf(await shop.order('ric', { Regular: 5 }));
    dataOf(await voidConfirmed(shop.ctx(shop.jake), { orderId: other.orderId, reason: 'Test' }));
    expect(await voidOrder(shop.ctx(shop.jake), { orderId: other.orderId, reason: 'Test' })).toMatchObject({ kind: 'error', title: 'WUY-00002 is already voided' });
    expect(await takePayment(shop.ctx(shop.vangie), { orderId: other.orderId, method: 'cash' })).toMatchObject({ kind: 'error', title: 'WUY-00002 is voided' });
  });

  it('releases a voided order’s voucher use so the customer can use it again', async () => {
    const shop = await counterShop();
    dataOf(
      await saveVoucher(shop.ctx(shop.jake), { code: 'SAVE50', kind: 'fixed', value: 5000, minimumServices: 30000, startsOn: null, endsOn: null, useLimit: null, oncePerCustomer: true, active: true }),
    );
    const first = dataOf(await shop.order('rey', { Regular: 12 }, { voucherCode: 'SAVE50' }));
    const rey = (await getOrder(shop.db, first.orderId))!.customerId;
    dataOf(await voidConfirmed(shop.ctx(shop.jake), { orderId: first.orderId, reason: 'Re-entering' }));
    expect(dataOf(await shop.order('rey', { Regular: 12 }, { customer: { id: rey }, voucherCode: 'SAVE50' })).total).toBe(33200);
  });
});
