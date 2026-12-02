import { describe, expect, it } from 'vitest';
import { closeCash, drawerFor, listClosings, recordAdjustment, recordRemittance, setGcashOwner } from '@/modules/cash';
import { listCategories, recordExpense } from '@/modules/expenses';
import { counterShop } from './counter';
import { dataOf } from './harness';

describe('cash closing (ported from the prototype)', () => {
  it('expects ₱1,687 and reports a ₱1,677 count as short ₱10', async () => {
    const shop = await counterShop();
    const plastic = (await listCategories(shop.db)).find((c) => c.name === 'Plastic bags')!;
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 200000, reason: 'Starting cash' }));
    dataOf(await shop.order('arthur', { Regular: 10 }, { payment: { method: 'cash', offered: 50000 } }));
    dataOf(await shop.order('miko', { White: 5 }, { payment: { method: 'gcash' } }));
    dataOf(await recordExpense(shop.ctx(shop.vangie), { categoryId: plastic.id, description: 'Plastic', amount: 63500, paidBy: 'shop' }));

    const today = await drawerFor(shop.db, shop.now());
    expect(today).toMatchObject({ expected: 168700, gcashToday: 21100 });

    const r = await closeCash(shop.ctx(shop.vangie), { counted: 167700 });
    expect(r).toMatchObject({ kind: 'warning', title: 'Cash closed · short ₱10.00', detail: 'Expected ₱1,687.00, counted ₱1,677.00.' });
    expect(await listClosings(shop.db)).toMatchObject([{ expected: 168700, counted: 167700, difference: -1000, by: 'Vangie' }]);
    expect(await closeCash(shop.ctx(shop.vangie), { counted: 167700 })).toMatchObject({ kind: 'error', title: 'Cash is already closed for today' });
    // After the count the drawer starts from what was counted.
    expect((await drawerFor(shop.db, shop.now())).expected).toBe(167700);
    shop.tick(60);
    dataOf(await shop.order('late', { Regular: 5 }, { payment: { method: 'cash' } }));
    expect((await drawerFor(shop.db, shop.now())).expected).toBe(167700 + 16100);
  });

  it('says when the drawer matches or is over', async () => {
    const shop = await counterShop();
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 100000, reason: 'Starting cash' }));
    expect(await closeCash(shop.ctx(shop.vangie), { counted: 100000 })).toMatchObject({ kind: 'success', title: 'Cash closed · drawer matches' });
    shop.setNow('2026-11-15T20:00:00+08:00');
    // The next day starts from what was counted.
    expect(await closeCash(shop.ctx(shop.vangie), { counted: 100500 })).toMatchObject({ kind: 'warning', title: 'Cash closed · over ₱5.00' });
  });

  it('carries the last count forward and counts GCash change and cash remittances', async () => {
    const shop = await counterShop();
    const jakeId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 200000, reason: 'Starting cash' }));
    dataOf(await closeCash(shop.ctx(shop.vangie), { counted: 199000 }));
    shop.setNow('2026-11-15T10:00:00+08:00');
    // ₱265 order paid with ₱300 GCash: ₱35 change leaves the drawer.
    dataOf(await shop.order('pheng', { White: 6.35 }, { payment: { method: 'gcash', offered: 30000 } }));
    dataOf(await recordRemittance(shop.ctx(shop.jake), { ownerId: jakeId, method: 'cash', amount: 50000 }));
    expect(await drawerFor(shop.db, shop.now())).toMatchObject({ expected: 199000 - 3500 - 50000, gcashToday: 30000 });
  });

  it('keeps adjustments and remittances to owners, and needs a reason for adjustments', async () => {
    const shop = await counterShop();
    const jakeId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
    expect(await recordAdjustment(shop.ctx(shop.vangie), { target: 'drawer', amount: 100, reason: 'x' })).toMatchObject({ kind: 'error', title: 'Only an owner can make adjustments' });
    expect(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 100, reason: ' ' })).toMatchObject({ kind: 'error', field: 'reason' });
    expect(await recordRemittance(shop.ctx(shop.vangie), { ownerId: jakeId, method: 'cash', amount: 100 })).toMatchObject({ kind: 'error', title: 'Only an owner can record remittances' });
    expect(await recordRemittance(shop.ctx(shop.jake), { ownerId: jakeId, method: 'cash', amount: 0 })).toMatchObject({ kind: 'error', field: 'amount' });
    expect(await setGcashOwner(shop.ctx(shop.vangie), { ownerId: jakeId })).toMatchObject({ kind: 'error' });
    dataOf(await setGcashOwner(shop.ctx(shop.jake), { ownerId: jakeId }));
  });

  it('refuses a negative count', async () => {
    const shop = await counterShop();
    expect(await closeCash(shop.ctx(shop.vangie), { counted: -1 })).toMatchObject({ kind: 'error', field: 'counted' });
  });
});

describe('an expense recorded late', () => {
  it('dated the counted day, it explains that count and leaves the next day’s drawer alone', async () => {
    const shop = await counterShop();
    const plastic = (await listCategories(shop.db)).find((c) => c.name === 'Plastic bags')!;
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 100000, reason: 'Starting cash' }));
    // ₱200 left the drawer for plastic, unrecorded: the count comes up short.
    expect(await closeCash(shop.ctx(shop.vangie), { counted: 80000 })).toMatchObject({ title: 'Cash closed · short ₱200.00' });
    shop.setNow('2026-11-15T10:00:00+08:00');
    dataOf(await recordExpense(shop.ctx(shop.jake), { categoryId: plastic.id, description: 'Plastic', amount: 20000, paidBy: 'shop', day: '2026-11-14' }));
    expect((await drawerFor(shop.db, shop.now())).expected).toBe(80000);
  });
});
