import { describe, expect, it } from 'vitest';
import { manilaDay } from '@/domain/time';
import { advanceOrder, getOrder, payAndRelease, statusBoard } from '@/modules/orders';
import { editPayment, moneyTotals, takePayment } from '@/modules/payments';
import { counterShop, voidConfirmed } from './counter';
import { dataOf } from './harness';

describe('paying at drop-off', () => {
  it('records only the ₱719 due from ₱1,000 cash and shows ₱281 change', async () => {
    const shop = await counterShop();
    const r = await shop.order('arthur', { Regular: 18.5, White: 3 }, { payment: { method: 'cash', offered: 100000 } });
    expect(r).toMatchObject({
      kind: 'success',
      title: 'Order WUY-00001 saved · ₱719.00',
      detail: '₱719.00 by cash · fully paid. Give ₱281.00 change in cash.',
      data: { change: 28100 },
    });
    expect(await getOrder(shop.db, dataOf(r).orderId)).toMatchObject({ paid: 71900, due: 0, paymentStatus: 'Paid' });
    expect(await moneyTotals(shop.db, manilaDay(shop.now()))).toEqual({ cash: 71900, gcash: 0 });
  });

  it('saves less than the total as a partial payment (a deposit)', async () => {
    const shop = await counterShop();
    const r = await shop.order('pheng', { White: 6.35 }, { payment: { method: 'gcash', offered: 20000 } });
    expect(r).toMatchObject({ detail: '₱200.00 by GCash · ₱65.00 still due.' });
    expect((await statusBoard(shop.db, shop.now())).received[0]).toMatchObject({ paymentStatus: 'Partial', due: 6500 });
  });

  it('takes the full total when the amount is left empty', async () => {
    const shop = await counterShop();
    const r = await shop.order('jobel', { White: 6 }, { payment: { method: 'cash' } });
    expect(await getOrder(shop.db, dataOf(r).orderId)).toMatchObject({ total: 25100, paid: 25100, paymentStatus: 'Paid' });
  });

  it('refuses a zero amount under the amount field', async () => {
    const shop = await counterShop();
    expect(await shop.order('jobel', { White: 6 }, { payment: { method: 'cash', offered: 0 } })).toMatchObject({ kind: 'error', field: 'amount' });
  });
});

describe('split payment at drop-off', () => {
  // 6 kg White = ₱251.00 in all.
  it('records GCash and cash as two payments, with change only from the cash', async () => {
    const shop = await counterShop();
    const r = await shop.order('jobel', { White: 6 }, { payment: { method: 'split', gcash: 15000, offered: 15000 } });
    expect(r).toMatchObject({ kind: 'success', detail: '₱150.00 GCash + ₱101.00 cash · fully paid. Give ₱49.00 change in cash.', data: { change: 4900 } });
    const o = await getOrder(shop.db, dataOf(r).orderId);
    expect(o).toMatchObject({ paid: 25100, due: 0, paymentStatus: 'Paid' });
    expect(o!.payments.map((p) => [p.method, p.amount]).sort()).toEqual([['cash', 10100], ['gcash', 15000]]);
    // No GCash change left the drawer: the day's money is exactly the two payments.
    expect(await moneyTotals(shop.db, manilaDay(shop.now()))).toEqual({ cash: 10100, gcash: 15000 });
  });

  it('takes the exact rest in cash when the cash amount is left empty', async () => {
    const shop = await counterShop();
    const r = await shop.order('jobel', { White: 6 }, { payment: { method: 'split', gcash: 15000 } });
    expect(r).toMatchObject({ detail: '₱150.00 GCash + ₱101.00 cash · fully paid.', data: { change: 0 } });
  });

  it('saves less than the total as a partial payment', async () => {
    const shop = await counterShop();
    const r = await shop.order('jobel', { White: 6 }, { payment: { method: 'split', gcash: 10000, offered: 5000 } });
    expect(r).toMatchObject({ detail: '₱100.00 GCash + ₱50.00 cash · ₱101.00 still due.' });
    expect(await getOrder(shop.db, dataOf(r).orderId)).toMatchObject({ paid: 15000, due: 10100, paymentStatus: 'Partial' });
  });

  it('refuses GCash above the order total, or no GCash at all, under the GCash field and saves nothing', async () => {
    const shop = await counterShop();
    expect(await shop.order('jobel', { White: 6 }, { payment: { method: 'split', gcash: 30000 } })).toMatchObject({
      kind: 'error',
      field: 'gcash',
      title: 'GCash can be at most ₱251.00',
    });
    expect(await shop.order('jobel', { White: 6 }, { payment: { method: 'split', gcash: 0 } })).toMatchObject({ kind: 'error', field: 'gcash' });
    expect((await statusBoard(shop.db, shop.now())).received).toEqual([]);
  });

  it('refunds each method in full when the order is voided', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('jobel', { White: 6 }, { payment: { method: 'split', gcash: 15000, offered: 20000 } }));
    expect(await voidConfirmed(shop.ctx(shop.jake), { orderId, reason: 'Double entry' })).toMatchObject({ kind: 'success', detail: '₱251.00 refunded.' });
    expect(await moneyTotals(shop.db, manilaDay(shop.now()))).toEqual({ cash: 0, gcash: 0 });
  });
});

describe('taking a payment later', () => {
  it('records ₱65 from ₱100 GCash on ₱65 due, with ₱35 GCash in and ₱35 cash out of the drawer', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('pheng', { White: 6.35 }, { payment: { method: 'gcash', offered: 20000 } }));
    const r = await takePayment(shop.ctx(shop.vangie), { orderId, method: 'gcash', offered: 10000 });
    expect(r).toMatchObject({ kind: 'success', title: '₱65.00 GCash received for WUY-00001', detail: 'Fully paid. Give ₱35.00 change in cash.', data: { amount: 6500, change: 3500 } });
    expect(await getOrder(shop.db, orderId)).toMatchObject({ paid: 26500, paymentStatus: 'Paid' });
    // GCash: ₱200 + ₱65 + ₱35 change kept in GCash; drawer: ₱35 handed back.
    expect(await moneyTotals(shop.db, manilaDay(shop.now()))).toEqual({ cash: -3500, gcash: 30000 });
  });

  it('takes the full balance when the amount is empty, and updates the payment status', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('ric', { Regular: 5 }));
    expect((await getOrder(shop.db, orderId))!.paymentStatus).toBe('Unpaid');
    dataOf(await takePayment(shop.ctx(shop.vangie), { orderId, method: 'cash', offered: 6100 }));
    expect(await getOrder(shop.db, orderId)).toMatchObject({ paymentStatus: 'Partial', due: 10000 });
    expect(await takePayment(shop.ctx(shop.vangie), { orderId, method: 'cash' })).toMatchObject({ title: '₱100.00 cash received for WUY-00001', detail: 'Fully paid.' });
    expect((await getOrder(shop.db, orderId))!.paymentStatus).toBe('Paid');
  });

  it('refuses a payment on a fully paid order', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('ric', { Regular: 5 }, { payment: { method: 'cash' } }));
    expect(await takePayment(shop.ctx(shop.vangie), { orderId, method: 'cash', offered: 1000 })).toMatchObject({ kind: 'error', title: 'WUY-00001 is already fully paid' });
  });

  it('records one payment when the same submission arrives twice', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('ric', { Regular: 5 }));
    const a = await takePayment(shop.ctx(shop.vangie), { orderId, method: 'cash', offered: 5000, idempotencyKey: 'tap-1' });
    const b = await takePayment(shop.ctx(shop.vangie), { orderId, method: 'cash', offered: 5000, idempotencyKey: 'tap-1' });
    expect(b).toEqual(a);
    expect((await getOrder(shop.db, orderId))!.paid).toBe(5000);
  });

  it('never overpays when two payments for the full balance arrive at once', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('ric', { Regular: 5 }));
    const results = await Promise.all([
      takePayment(shop.ctx(shop.vangie), { orderId, method: 'cash', idempotencyKey: 'a' }),
      takePayment(shop.ctx(shop.vangie), { orderId, method: 'gcash', idempotencyKey: 'b' }),
    ]);
    expect(results.map((r) => r.kind).sort()).toEqual(['error', 'success']);
    expect((await getOrder(shop.db, orderId))!.paid).toBe(16100);
  });
});

describe('fixing a payment on a released order', () => {
  it('can change the method but never leave released laundry unpaid', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('ana', { Regular: 5 }));
    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    dataOf(await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'cash' }));
    const p = (await getOrder(shop.db, orderId))!.payments[0];
    expect(await editPayment(shop.ctx(shop.vangie), { paymentId: p.id, amount: 100, method: 'cash' })).toMatchObject({ kind: 'error', field: 'amount', title: 'WUY-00001 was already released' });
    dataOf(await editPayment(shop.ctx(shop.vangie), { paymentId: p.id, amount: p.amount, method: 'gcash' }));
    expect(await getOrder(shop.db, orderId)).toMatchObject({ due: 0, paymentStatus: 'Paid' });
  });
});
