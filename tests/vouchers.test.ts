import { describe, expect, it } from 'vitest';
import { listServices, serviceOrders } from '@/modules/catalog';
import { addDays, manilaDay } from '@/domain/time';
import { checkVoucherCode, createSingleUseVoucher, listVouchers, saveVoucher, type VoucherInput } from '@/modules/vouchers';
import { getOrder } from '@/modules/orders';
import { counterShop } from './counter';
import { dataOf } from './harness';

const SAVE50: VoucherInput = {
  code: 'save50',
  kind: 'fixed',
  value: 5000,
  minimumServices: 30000,
  startsOn: null,
  endsOn: '2026-12-31',
  useLimit: null,
  oncePerCustomer: true,
  active: true,
};

async function voucherShop() {
  const shop = await counterShop();
  const owner = shop.ctx(shop.jake);
  dataOf(await saveVoucher(owner, SAVE50));
  dataOf(await saveVoucher(owner, { ...SAVE50, code: 'TEN10', kind: 'percent', value: 10, minimumServices: 0, endsOn: '2026-10-31', oncePerCustomer: false }));
  dataOf(await saveVoucher(owner, { ...SAVE50, code: 'FREEBIE', value: 10000, minimumServices: 0, useLimit: 1, oncePerCustomer: false }));
  return shop;
}

describe('vouchers (ported from the prototype)', () => {
  it('refuses SAVE50 below its minimum order total, applies it, and refuses a second use by rey', async () => {
    const shop = await voucherShop();
    expect(await shop.order('rey', { Regular: 8 }, { voucherCode: 'SAVE50' })).toMatchObject({
      kind: 'error',
      field: 'voucher',
      title: 'SAVE50 needs a ₱300.00 order',
    });
    const first = dataOf(await shop.order('rey', { Regular: 12 }, { voucherCode: 'save50', payment: { method: 'cash' } }));
    expect(first.total).toBe(33200);
    expect(await getOrder(shop.db, first.orderId)).toMatchObject({ services: 36000, discount: 5000, addOnFee: 2200, total: 33200, voucherCode: 'SAVE50' });

    const rey = (await getOrder(shop.db, first.orderId))!.customerId;
    expect(await shop.order('rey', { Regular: 15 }, { customer: { id: rey }, voucherCode: 'SAVE50' })).toMatchObject({
      kind: 'error',
      field: 'voucher',
      title: 'rey already used SAVE50',
    });
  });

  it('gives an ended code and a fully used code their own reasons', async () => {
    const shop = await voucherShop();
    expect(await shop.order('miko', { Regular: 10 }, { voucherCode: 'TEN10' })).toMatchObject({ kind: 'error', field: 'voucher', title: 'TEN10 ended Oct 31' });
    dataOf(await shop.order('glong', { Regular: 10 }, { voucherCode: 'FREEBIE' }));
    expect(await shop.order('miko', { Regular: 10 }, { voucherCode: 'FREEBIE' })).toMatchObject({
      kind: 'error',
      field: 'voucher',
      title: 'FREEBIE is fully used',
    });
  });

  it('says why a code is unknown or switched off, in the check order', async () => {
    const shop = await voucherShop();
    expect(await shop.order('a', { Regular: 10 }, { voucherCode: 'NOPE' })).toMatchObject({ title: 'No voucher with the code NOPE' });
    const [ten] = (await listVouchers(shop.db)).filter((v) => v.code === 'TEN10');
    dataOf(await saveVoucher(shop.ctx(shop.jake), { ...SAVE50, id: ten.id, code: 'TEN10', kind: 'percent', value: 10, minimumServices: 0, endsOn: '2026-10-31', active: false }));
    // Switched off is checked before ended.
    expect(await shop.order('a', { Regular: 10 }, { voucherCode: 'TEN10' })).toMatchObject({ title: 'TEN10 was switched off' });
  });

  it('saves the order without a code once it is cleared', async () => {
    const shop = await voucherShop();
    expect((await shop.order('rey', { Regular: 8 }, { voucherCode: 'SAVE50' })).kind).toBe('error');
    expect(dataOf(await shop.order('rey', { Regular: 8 }, { voucherCode: '' })).total).toBe(24000 + 2200);
  });

  it('previews the discount for the counter before saving', async () => {
    const shop = await voucherShop();
    expect(await checkVoucherCode(shop.db, { code: 'save50', customerId: null, total: 36000, now: shop.now() })).toEqual({ ok: true, code: 'SAVE50', discount: 5000 });
    expect(await checkVoucherCode(shop.db, { code: 'TEN10', customerId: null, total: 36000, now: new Date('2026-10-30T10:00:00+08:00') })).toEqual({
      ok: true,
      code: 'TEN10',
      discount: 3600,
    });
  });

  it('takes a percent off the whole order, add-on fee included', async () => {
    const shop = await voucherShop();
    dataOf(await saveVoucher(shop.ctx(shop.jake), { ...SAVE50, code: 'PCT10', kind: 'percent', value: 10, minimumServices: 0, endsOn: null, oncePerCustomer: false }));
    // 12 kg Regular = ₱360 + ₱22 fee = ₱382; 10% = ₱38.20; ₱343.80 rounds up to ₱344.
    const o = dataOf(await shop.order('rey', { Regular: 12 }, { voucherCode: 'PCT10' }));
    expect(await getOrder(shop.db, o.orderId)).toMatchObject({ services: 36020, roundUp: 20, addOnFee: 2200, discount: 3820, total: 34400 });
  });

  it('checks the minimum against the order total, add-on fee included', async () => {
    const shop = await voucherShop();
    // 9.5 kg Regular = ₱285 in services, under SAVE50's ₱300 minimum, but ₱307 with the ₱22 fee.
    const o = dataOf(await shop.order('rey', { Regular: 9.5 }, { voucherCode: 'SAVE50' }));
    expect(await getOrder(shop.db, o.orderId)).toMatchObject({ services: 28500, addOnFee: 2200, discount: 5000, total: 25700 });
  });

  it('never discounts more than the order total', async () => {
    const shop = await voucherShop();
    dataOf(await createSingleUseVoucher(shop.ctx(shop.jake), { value: 100000, note: 'Sorry for the wait' }));
    const [one] = (await listVouchers(shop.db)).filter((v) => v.useLimit === 1 && v.note);
    const o = dataOf(await shop.order('mae', { Regular: 2 }, { voucherCode: one.code }));
    expect(o.total).toBe(0); // ₱60 services + ₱11 fee, all of it discounted; never below zero.
    expect(await shop.order('mae', { Regular: 2 }, { voucherCode: one.code })).toMatchObject({ title: `${one.code} is fully used` });
  });

  it('records each use and lists usage for owners', async () => {
    const shop = await voucherShop();
    dataOf(await shop.order('rey', { Regular: 12 }, { voucherCode: 'SAVE50' }));
    dataOf(await shop.order('ana', { Regular: 20 }, { voucherCode: 'SAVE50' }));
    const save50 = (await listVouchers(shop.db)).find((v) => v.code === 'SAVE50')!;
    expect(save50).toMatchObject({ uses: 2, given: 10000 });
  });

  it('lets only owners create vouchers, and checks the input', async () => {
    const shop = await voucherShop();
    expect(await saveVoucher(shop.ctx(shop.vangie), { ...SAVE50, code: 'X' })).toMatchObject({ kind: 'error', title: 'Only an owner can manage vouchers' });
    expect(await saveVoucher(shop.ctx(shop.jake), { ...SAVE50, code: 'SAVE50' })).toMatchObject({ kind: 'error', field: 'code' });
    expect(await saveVoucher(shop.ctx(shop.jake), { ...SAVE50, code: 'PCT', kind: 'percent', value: 150 })).toMatchObject({ kind: 'error', field: 'value' });
    expect(await saveVoucher(shop.ctx(shop.jake), { ...SAVE50, code: 'DATES', startsOn: '2026-12-31', endsOn: '2026-12-01' })).toMatchObject({ kind: 'error', field: 'endsOn' });
  });

  it('counts a returning customer typed in as a new name for once-per-customer codes', async () => {
    const shop = await voucherShop();
    dataOf(await shop.order('rey', { Regular: 12 }, { voucherCode: 'SAVE50' }));
    expect(await shop.order(' Rey ', { Regular: 12 }, { voucherCode: 'SAVE50' })).toMatchObject({ kind: 'error', title: 'rey already used SAVE50' });
  });
});

describe('voucher and service usage for the Setup pages', () => {
  it('counts uses, discounts and orders per service only within a range of business days', async () => {
    const shop = await voucherShop();
    dataOf(await shop.order('rey', { Regular: 12, White: 2 }, { voucherCode: 'SAVE50' }));
    dataOf(await shop.order('ana', { Regular: 20 }));
    const today = manilaDay(shop.now());
    const yesterday = addDays(today, -1);
    const save50 = (await listVouchers(shop.db, { from: today, to: today })).find((v) => v.code === 'SAVE50')!;
    expect(save50).toMatchObject({ uses: 1, usesIn: 1, givenIn: 5000 });
    expect((await listVouchers(shop.db, { from: yesterday, to: yesterday })).find((v) => v.code === 'SAVE50')).toMatchObject({ uses: 1, usesIn: 0, givenIn: 0 });

    const ids = Object.fromEntries((await listServices(shop.db)).map((s) => [s.name, s.id]));
    const usage = await serviceOrders(shop.db, { from: today, to: today });
    expect([usage.orders, usage.byService.get(ids.Regular), usage.byService.get(ids.White), usage.byService.get(ids.Comforter)]).toEqual([2, 2, 1, undefined]);
    expect((await serviceOrders(shop.db, { from: yesterday, to: yesterday })).orders).toBe(0);
  });
});
