import { describe, expect, it } from 'vitest';
import type { Actor } from '@/domain/result';
import { adjustCustomerBalance, correctCustomerBalance, customerPage, listCustomers, mergeCustomers, recentCustomers, searchCustomers } from '@/modules/customers';
import { advanceOrder, getOrder, payAndRelease } from '@/modules/orders';
import { takePayment } from '@/modules/payments';
import { counterShop, voidConfirmed } from './counter';
import { dataOf } from './harness';

describe('customer pages', () => {
  it('derives a customer’s balance from unpaid orders, leaving out voided ones', async () => {
    const shop = await counterShop();
    const a = dataOf(await shop.order('glong', { Regular: 5 }));
    const rey = (await getOrder(shop.db, a.orderId))!.customerId;
    const b = dataOf(await shop.order('x', { Regular: 10 }, { customer: { id: rey }, payment: { method: 'cash', offered: 10000 } }));
    const c = dataOf(await shop.order('x', { Regular: 3 }, { customer: { id: rey } }));
    dataOf(await voidConfirmed(shop.ctx(shop.jake), { orderId: c.orderId, reason: 'Duplicate' }));
    const page = (await customerPage(shop.db, rey))!;
    expect(page.balance).toBe(16100 + (32200 - 10000));
    expect(page.openOrders.map((o) => o.number)).toEqual(['WUY-00001', 'WUY-00002']);
    expect(page.history.map((o) => o.number)).toEqual(['WUY-00003', 'WUY-00002', 'WUY-00001']);
    expect(page.payments.map((p) => p.amount)).toEqual([10000]);
    expect((await listCustomers(shop.db, ''))[0]).toMatchObject({ name: 'glong', balance: 38300, orders: 3 });
    void b;
  });

  it('keeps fully paid, collected orders out of the open list but in the history', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('ana', { Regular: 5 }));
    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
    dataOf(await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'cash' }));
    const page = (await customerPage(shop.db, (await getOrder(shop.db, orderId))!.customerId))!;
    expect(page).toMatchObject({ balance: 0, openOrders: [] });
    expect(page.history).toHaveLength(1);
  });

  it('merges a duplicate into the kept customer and hides it from search', async () => {
    const shop = await counterShop();
    const a = dataOf(await shop.order('glong', { Regular: 5 }));
    const b = dataOf(await shop.order('glong ', { Regular: 3 }, { customer: { name: 'Glong', phone: '0917 555 1234' } }));
    const keep = (await getOrder(shop.db, a.orderId))!.customerId;
    const dup = (await getOrder(shop.db, b.orderId))!.customerId;
    expect(await mergeCustomers(shop.ctx(shop.vangie), { keepId: keep, mergeId: dup })).toMatchObject({ kind: 'error', title: 'Only an owner can merge customers' });
    expect(await mergeCustomers(shop.ctx(shop.jake), { keepId: keep, mergeId: keep })).toMatchObject({ kind: 'error' });
    expect(await mergeCustomers(shop.ctx(shop.jake), { keepId: keep, mergeId: dup })).toMatchObject({ kind: 'success', title: 'Glong merged into glong' });
    expect(await searchCustomers(shop.db, 'glong')).toEqual([{ id: keep, name: 'glong', phone: '0917 555 1234', owes: 16100 + 10100 }]);
    expect((await recentCustomers(shop.db)).map((c) => c.id)).toEqual([keep]);
    expect((await customerPage(shop.db, keep))!.history).toHaveLength(2);
    expect((await getOrder(shop.db, b.orderId))!.customerName).toBe('glong');
  });

  it('lists an exact name first, so the limit never hides it and invites a duplicate', async () => {
    const shop = await counterShop();
    for (const name of ['Adriana', 'Alana', 'Ana']) dataOf(await shop.order(name, { Regular: 2 }));
    expect((await searchCustomers(shop.db, ' ANA ', 2)).map((c) => c.name)).toEqual(['Ana', 'Adriana']);
  });

  it('collects an old unpaid amount entered as a balance adjustment like any other payment', async () => {
    const shop = await counterShop();
    const a = dataOf(await shop.order('mang tomas', { Regular: 5 }, { payment: { method: 'cash' } }));
    const id = (await getOrder(shop.db, a.orderId))!.customerId;
    expect(await adjustCustomerBalance(shop.ctx(shop.jake), { customerId: id, amount: 45000, reason: ' ' })).toMatchObject({ kind: 'error', field: 'reason' });
    const adj = dataOf(await adjustCustomerBalance(shop.ctx(shop.jake), { customerId: id, amount: 45000, reason: 'Unpaid from the old workbook' }));
    expect((await customerPage(shop.db, id))!.balance).toBe(45000);
    const found = await shop.db.query.order.findFirst({ where: (o, { eq }) => eq(o.id, adj.orderId) });
    expect(found).toMatchObject({ kind: 'balance_adjustment', total: 45000 });
    dataOf(await takePayment(shop.ctx(shop.vangie), { orderId: adj.orderId, method: 'cash', offered: 20000 }));
    expect((await customerPage(shop.db, id))!.balance).toBe(25000);
  });
});

describe('old balances', () => {
  it('age from the day they were first owed and can be corrected down to what was paid', async () => {
    const shop = await counterShop();
    const { orderId: first } = dataOf(await shop.order('rey', { Regular: 5 }));
    const rey = (await getOrder(shop.db, first))!.customerId;
    expect(await adjustCustomerBalance(shop.ctx(shop.jake), { customerId: rey, amount: 500000, reason: 'Workbook', owedSince: '2026-12-01' })).toMatchObject({ kind: 'error', field: 'owedSince' });
    const { orderId } = dataOf(await adjustCustomerBalance(shop.ctx(shop.jake), { customerId: rey, amount: 500000, reason: 'Workbook', owedSince: '2026-09-30' }));
    expect((await customerPage(shop.db, rey))!.history.find((o) => o.id === orderId)).toMatchObject({ day: '2026-09-30' });
    dataOf(await takePayment(shop.ctx(shop.vangie), { orderId, method: 'cash', offered: 20000 }));
    const fix = (amount: number, actor: Actor = shop.jake) => correctCustomerBalance(shop.ctx(actor), { orderId, amount, reason: 'Typed ₱5,000 for ₱500' });
    expect(await fix(50000, shop.vangie)).toMatchObject({ kind: 'error' });
    expect(await fix(10000)).toMatchObject({ kind: 'error', field: 'amount', title: 'At least ₱200.00' });
    expect(await correctCustomerBalance(shop.ctx(shop.jake), { orderId: first, amount: 0, reason: 'x' })).toMatchObject({ kind: 'error' });
    expect(await fix(50000)).toMatchObject({ kind: 'success', detail: '₱300.00 still owed on it.' });
    expect(await getOrder(shop.db, orderId)).toMatchObject({ total: 50000, due: 30000 });
  });
});
