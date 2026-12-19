import { describe, expect, it } from 'vitest';
import { listServices, saveAddOnSettings, saveService } from '@/modules/catalog';
import { recentCustomers, searchCustomers } from '@/modules/customers';
import { getOrder, placeOrder, statusBoard } from '@/modules/orders';
import { counterShop } from './counter';
import { dataOf } from './harness';

describe('pricing (ported from the prototype)', () => {
  it('prices 18.5 kg Regular + 3 kg White at ₱719.00 with the 20 kg add-on bracket', async () => {
    const shop = await counterShop();
    const r = await shop.order('arthur', { Regular: 18.5, White: 3 });
    expect(r).toMatchObject({ kind: 'success', title: 'Order WUY-00001 saved · ₱719.00' });
    const o = await getOrder(shop.db, dataOf(r).orderId);
    expect(o).toMatchObject({ services: 67500, addOnFee: 4400, total: 71900, kg: 21.5 });
    expect(o!.lines.map((l) => [l.serviceName, l.quantity, l.rate, l.amount])).toEqual([
      ['Regular', 18.5, 3000, 55500],
      ['White', 3, 4000, 12000],
    ]);
  });

  it('prices 6.35 kg White at ₱265.00 and 5 kg Regular at ₱161.00', async () => {
    const shop = await counterShop();
    expect(dataOf(await shop.order('pheng', { White: 6.35 })).total).toBe(26500);
    expect(dataOf(await shop.order('ric', { Regular: 5 })).total).toBe(16100);
  });

  it('applies a service’s minimum charge to small loads', async () => {
    const shop = await counterShop();
    const { id } = dataOf(await saveService(shop.ctx(shop.jake), { name: 'Shoes', unit: 'piece', rate: 15000, minimumCharge: 20000, active: true }));
    const r = await placeOrder(shop.ctx(shop.vangie), { customer: { name: 'mae' }, lines: [{ serviceId: id, quantity: 1 }], payment: { method: 'later' } });
    // Pieces don't count towards the add-on fee's kilos.
    expect(await getOrder(shop.db, dataOf(r).orderId)).toMatchObject({ services: 20000, addOnFee: 0, total: 20000 });
  });

  it('keeps the price agreed at drop-off when a rate changes later', async () => {
    const shop = await counterShop();
    const ric = dataOf(await shop.order('ric', { Regular: 5 }));
    const regular = (await listServices(shop.db)).find((s) => s.name === 'Regular')!;
    dataOf(await saveService(shop.ctx(shop.jake), { ...regular, rate: 3500 }));
    const dodong = dataOf(await shop.order('dodong', { Regular: 5 }));
    expect((await getOrder(shop.db, ric.orderId))!.total).toBe(16100);
    expect((await getOrder(shop.db, dodong.orderId))!.total).toBe(18600);
  });

  it('uses the owners’ edited add-on bracket table for new orders', async () => {
    const shop = await counterShop();
    dataOf(await saveAddOnSettings(shop.ctx(shop.jake), { label: 'Supplies fee', brackets: [{ fromKg: 0.5, fee: 1500 }, { fromKg: 10, fee: 3000 }] }));
    expect(dataOf(await shop.order('a', { Regular: 9.99 })).total).toBe(31500); // ₱299.70 + ₱15 = ₱314.70, rounded up
    expect(dataOf(await shop.order('b', { Regular: 10 })).total).toBe(30000 + 3000);
  });

  it('rounds a total with centavos up to the next whole peso, and the receipt shows by how much', async () => {
    const shop = await counterShop();
    // 9.45 kg Regular = ₱283.50 + ₱22 fee = ₱305.50 → ₱306.
    const r = await shop.order('aling nena', { Regular: 9.45 });
    expect(r).toMatchObject({ kind: 'success', title: 'Order WUY-00001 saved · ₱306.00' });
    const o = (await getOrder(shop.db, dataOf(r).orderId))!;
    // The round-up rides on the services, so services + fee − discount is still the total.
    expect(o).toMatchObject({ services: 28400, addOnFee: 2200, discount: 0, roundUp: 50, total: 30600 });
    expect(o.lines.map((l) => l.amount)).toEqual([28350]);
    // Even one centavo rounds up; a whole-peso total stays as it is.
    expect(dataOf(await shop.order('b', { Regular: 0.01 })).total).toBe(100);
    expect(dataOf(await shop.order('c', { Regular: 10 })).total).toBe(32200);
  });

  it('refuses a service that was deactivated', async () => {
    const shop = await counterShop();
    const white = (await listServices(shop.db)).find((s) => s.name === 'White')!;
    dataOf(await saveService(shop.ctx(shop.jake), { ...white, active: false }));
    expect(await shop.order('x', { White: 3 })).toMatchObject({ kind: 'error', field: 'lines', title: 'White is no longer offered' });
  });
});

describe('placing an order', () => {
  it('sends an empty customer back to step 1 and an empty load back to step 2, saving nothing', async () => {
    const shop = await counterShop();
    expect(await shop.order('   ', { Regular: 5 })).toMatchObject({ kind: 'error', field: 'customer', title: 'Enter the customer’s name or phone' });
    expect(await shop.order('rey', {})).toMatchObject({ kind: 'error', field: 'lines', title: 'Add at least one service' });
    expect(await shop.order('rey', { Regular: 0 })).toMatchObject({ kind: 'error', field: 'lines' });
    const board = await statusBoard(shop.db, shop.now());
    expect(board.received).toHaveLength(0);
    expect(await searchCustomers(shop.db, 'rey')).toHaveLength(0);
  });

  it('numbers orders sequentially and shows them in Received as Unpaid', async () => {
    const shop = await counterShop();
    await shop.order('arthur', { Regular: 18.5, White: 3 }, { pickupOn: '2026-11-16', instructions: 'Fold shirts' });
    await shop.order('pheng', { White: 6.35 });
    const board = await statusBoard(shop.db, shop.now());
    expect(board.received.map((c) => [c.number, c.customerName, c.load, c.total, c.paymentStatus, c.due])).toEqual([
      ['WUY-00001', 'arthur', '18.5 kg Regular + 3 kg White', 71900, 'Unpaid', 71900],
      ['WUY-00002', 'pheng', '6.35 kg White', 26500, 'Unpaid', 26500],
    ]);
    expect(board.washing).toEqual([]);
  });

  it('records the active staff member, pickup date and instructions', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('arthur', { Regular: 7 }, { pickupOn: '2026-11-16', instructions: 'Fold shirts' }));
    expect(await getOrder(shop.db, orderId)).toMatchObject({ takenBy: 'Vangie', pickupOn: '2026-11-16', instructions: 'Fold shirts', status: 'received' });
  });

  it('reuses an existing customer picked in step 1', async () => {
    const shop = await counterShop();
    const first = dataOf(await shop.order('Glong', { Regular: 5 }));
    const glong = (await searchCustomers(shop.db, 'glong'))[0];
    const second = await placeOrder(shop.ctx(shop.vangie), { customer: { id: glong.id }, lines: shop.lines({ Regular: 3 }), payment: { method: 'later' } });
    expect((await getOrder(shop.db, dataOf(second).orderId))!.customerId).toBe((await getOrder(shop.db, first.orderId))!.customerId);
  });

  it('records one order when the same save is sent twice', async () => {
    const shop = await counterShop();
    const a = await shop.order('rey', { Regular: 5 }, { idempotencyKey: 'k1' });
    const b = await shop.order('rey', { Regular: 5 }, { idempotencyKey: 'k1' });
    expect(b).toEqual(a);
    expect((await statusBoard(shop.db, shop.now())).received).toHaveLength(1);
  });
});

describe('finding customers', () => {
  it('finds by part of a name, ignoring case and extra spaces, or by part of a phone', async () => {
    const shop = await counterShop();
    await placeOrder(shop.ctx(shop.vangie), { customer: { name: '  Maria   Santos ', phone: '0917 555 1234' }, lines: shop.lines({ Regular: 5 }), payment: { method: 'later' } });
    expect((await searchCustomers(shop.db, 'maria santos')).map((c) => c.name)).toEqual(['Maria Santos']);
    expect((await searchCustomers(shop.db, 'SANTOS')).map((c) => c.name)).toEqual(['Maria Santos']);
    expect((await searchCustomers(shop.db, '5551234')).map((c) => c.phone)).toEqual(['0917 555 1234']);
    expect(await searchCustomers(shop.db, 'pedro')).toEqual([]);
  });

  it('offers the most recent customers first', async () => {
    const shop = await counterShop();
    await shop.order('arthur', { Regular: 5 });
    shop.tick(60);
    await shop.order('pheng', { Regular: 5 });
    expect((await recentCustomers(shop.db)).map((c) => c.name)).toEqual(['pheng', 'arthur']);
  });
});
