import { describe, expect, it } from 'vitest';
import type { Actor } from '@/domain/result';
import { advanceOrder, editOrder, getOrder, payAndRelease, type EditOrderInput } from '@/modules/orders';
import { saveVoucher, type VoucherInput } from '@/modules/vouchers';
import { counterShop } from './counter';
import { dataOf } from './harness';

const TEN: VoucherInput = { code: 'TEN', kind: 'fixed', value: 1000, minimumServices: 0, startsOn: null, endsOn: null, useLimit: null, oncePerCustomer: true, active: true };

/** Rey's 5 kg Regular (₱161.00), unpaid, and the fix that keeps everything but the voucher. */
async function shopWithOrder() {
  const shop = await counterShop();
  dataOf(await saveVoucher(shop.ctx(shop.jake), TEN));
  dataOf(await saveVoucher(shop.ctx(shop.jake), { ...TEN, code: 'HALF', kind: 'percent', value: 50 }));
  const { orderId } = dataOf(await shop.order('Rey', { Regular: 5 }));
  const fix = (voucherCode: string | null, actor: Actor = shop.jake, more: Partial<EditOrderInput> = {}) =>
    editOrder(shop.ctx(actor), { orderId, lines: shop.lines({ Regular: 5 }), pickupOn: null, instructions: '', voucherCode, reason: 'Forgot the code', ...more });
  return { shop, orderId, fix };
}

describe('owners fixing an order’s voucher', () => {
  it('add, swap and remove it, giving each use back; the total moves with it', async () => {
    const { shop, orderId, fix } = await shopWithOrder();
    expect(dataOf(await fix('ten')) && (await getOrder(shop.db, orderId))).toMatchObject({ voucherCode: 'TEN', total: 15100 });
    dataOf(await fix('HALF'));
    expect(await getOrder(shop.db, orderId)).toMatchObject({ voucherCode: 'HALF', total: 8100 }); // ₱80.50, rounded up
    // TEN's use was given back, so Rey can still use it: once per customer counts live uses only.
    dataOf(await fix('TEN'));
    dataOf(await fix(''));
    expect(await getOrder(shop.db, orderId)).toMatchObject({ voucherCode: null, total: 16100 });
    expect(await fix('NOPE')).toMatchObject({ kind: 'error', field: 'voucher', title: 'No voucher with the code NOPE' });
  });

  it('is for owners: staff fixing the load keep the voucher, and can’t change it', async () => {
    const { shop, fix } = await shopWithOrder();
    dataOf(await fix('TEN'));
    expect(await fix('HALF', shop.vangie)).toMatchObject({ kind: 'error', title: 'Only an owner can change the voucher' });
    // The counter's Fix order sends the code it was given: same code, no change.
    expect(await fix('TEN', shop.vangie, { lines: shop.lines({ Regular: 6 }) })).toMatchObject({ kind: 'success', title: 'WUY-00001 updated · ₱181.00' });
  });

  it('on a collected, fully paid order: the latest payment comes down by the discount, cash first after a split', async () => {
    const { shop, orderId, fix } = await shopWithOrder();
    for (let i = 0; i < 2; i++) dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    dataOf(await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'split', gcash: 10000, offered: 6100 }));
    expect(await fix('HALF')).toMatchObject({ kind: 'success', title: 'WUY-00001 updated · ₱81.00', detail: 'HALF applied. The payment went down by ₱80.00 to match.' });
    const o = (await getOrder(shop.db, orderId))!;
    // ₱80.50 rounds up to ₱81. ₱61 cash is gone and ₱19 came off the GCash: ₱81 paid on an ₱81 order, still collected.
    expect(o).toMatchObject({ status: 'collected', total: 8100, due: 0 });
    expect(o.payments.map((p) => [p.method, p.amount])).toEqual([['gcash', 8100]]);
    // Staff still can’t fix a collected order at all.
    expect(await fix('HALF', shop.vangie)).toMatchObject({ kind: 'error', title: 'WUY-00001 is Collected' });
  });

  it('only lowers payments when a voucher does it: a smaller load still asks to fix the payment first', async () => {
    const { shop } = await shopWithOrder();
    dataOf(await shop.order('Ana', { Regular: 1 }));
    const { orderId } = dataOf(await shop.order('Mae', { Regular: 5 }, { payment: { method: 'cash', offered: 20000 } }));
    const r = await editOrder(shop.ctx(shop.jake), { orderId, lines: shop.lines({ Regular: 3 }), pickupOn: null, instructions: '', reason: 'Wrong kilos' });
    expect(r).toMatchObject({ kind: 'error', field: 'lines', title: '₱161.00 has already been paid on WUY-00003' });
  });
});
