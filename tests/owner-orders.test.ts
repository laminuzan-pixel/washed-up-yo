import { describe, expect, it } from 'vitest';
import { drawerFor } from '@/modules/cash';
import { getOrder, placeOwnOrder, type PlaceOrderInput } from '@/modules/orders';
import { ownerBalances } from '@/modules/owners';
import { checkIn, snapshot } from '@/modules/sync';
import { saveVoucher } from '@/modules/vouchers';
import { counterShop } from './counter';
import { dataOf } from './harness';

/** Rey's 5 kg Regular: ₱161.00. */
const order = (shop: Awaited<ReturnType<typeof counterShop>>, extra: Partial<PlaceOrderInput> = {}): PlaceOrderInput => ({
  customer: { name: 'Rey' },
  lines: shop.lines({ Regular: 5 }),
  payment: { method: 'later' },
  ...extra,
});

describe('owners recording an order from the dashboard', () => {
  it('saves it as that owner, numbered after the tablet’s reserved block, and the tablet gets it on its next sync', async () => {
    const shop = await counterShop();
    const { numberBlocks } = await checkIn(shop.db, shop.deviceId, shop.now(), { tabletNow: shop.now().toISOString(), waiting: 0, nextNumber: 1 });
    // The tablet's own ids and number are ignored: the shop picks them.
    const r = dataOf(await placeOwnOrder(shop.ctx(shop.jake), { ...order(shop), number: 5, ids: { order: '7d1c2c4e-8f0a-4b8e-9c3e-999999999999' } }));
    expect(r.number).toBe(`WUY-0${numberBlocks.at(-1)!.to + 1}`);
    expect(r.orderId).not.toBe('7d1c2c4e-8f0a-4b8e-9c3e-999999999999');
    expect(await getOrder(shop.db, r.orderId)).toMatchObject({ takenBy: 'Jake', status: 'received' });

    const { tables } = await snapshot(shop.db, shop.deviceId, shop.now());
    expect((tables!.order as { id: string }[]).map((o) => o.id)).toContain(r.orderId);
  });

  it('keeps the cash, and the cash part of a split, with that owner instead of the drawer', async () => {
    const shop = await counterShop();
    const jakeId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
    const before = (await drawerFor(shop.db, shop.now())).expected;
    dataOf(await placeOwnOrder(shop.ctx(shop.jake), order(shop, { payment: { method: 'cash', offered: 20000 } })));
    const { orderId } = dataOf(await placeOwnOrder(shop.ctx(shop.jake), order(shop, { customer: { name: 'Ana' }, payment: { method: 'split', gcash: 6100, offered: 10000 } })));
    expect((await drawerFor(shop.db, shop.now())).expected).toBe(before);
    // ₱161 cash, then ₱100 cash of the second order's split; its ₱61 GCash goes to the GCash account as before.
    expect((await ownerBalances(shop.db)).find((o) => o.ownerId === jakeId)!.balance).toBe(-(16100 + 10000));
    expect((await getOrder(shop.db, orderId))!.payments.map((p) => [p.method, p.amount]).sort()).toEqual([['cash', 10000], ['gcash', 6100]]);
  });

  it('checks vouchers and pickup dates as the counter does, and never takes a voucher the sync would pass', async () => {
    const shop = await counterShop();
    const owner = shop.ctx(shop.jake);
    dataOf(await saveVoucher(owner, { code: 'TEN', kind: 'fixed', value: 1000, minimumServices: 0, startsOn: null, endsOn: null, useLimit: null, oncePerCustomer: false, active: true }));
    expect(dataOf(await placeOwnOrder(owner, order(shop, { voucherCode: 'TEN' }))).total).toBe(15100);
    expect(await placeOwnOrder(owner, order(shop, { voucherCode: 'NOPE' }))).toMatchObject({ kind: 'error', field: 'voucher' });
    expect(await placeOwnOrder(owner, order(shop, { pickupOn: '2026-11-01' }))).toMatchObject({ kind: 'error', field: 'pickupOn', title: 'The pickup date has passed' });
    // A discount only a sync may carry over is ignored here.
    const r = dataOf(await placeOwnOrder(owner, { ...order(shop), voucherTaken: { voucherId: '7d1c2c4e-8f0a-4b8e-9c3e-888888888888', discount: 5000 } }));
    expect(r.total).toBe(16100);
  });

  it('is for an owner on their own login only: not staff, not an owner on the shop tablet', async () => {
    const shop = await counterShop();
    expect(await placeOwnOrder(shop.ctx(shop.vangie), order(shop))).toMatchObject({ kind: 'error', title: 'Only an owner can record orders from the dashboard' });
    expect(await placeOwnOrder(shop.ctx({ ...shop.jake, deviceId: shop.deviceId }), order(shop))).toMatchObject({ kind: 'error', title: 'Use the counter’s New order' });
  });
});
