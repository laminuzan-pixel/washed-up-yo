import { describe, expect, it } from 'vitest';
import * as historyModule from '@/modules/history';
import { closeCash } from '@/modules/cash';
import { editExpense, listCategories, listExpenses, recordExpense } from '@/modules/expenses';
import { getOrder } from '@/modules/orders';
import { editPayment } from '@/modules/payments';
import { addStaff, deviceActor, enterPin } from '@/modules/identity';
import { counterShop } from './counter';
import { dataOf } from './harness';

async function historyShop() {
  const shop = await counterShop();
  const cat = (await listCategories(shop.db)).find((c) => c.name === 'Supplies')!;
  const expenseId = dataOf(await recordExpense(shop.ctx(shop.vangie), { categoryId: cat.id, description: 'Tape', amount: 5000, paidBy: 'shop' })).id;
  const base = { categoryId: cat.id, description: 'Tape', amount: 5000, paidBy: 'shop' };
  return { ...shop, cat, expenseId, base };
}

describe('change history and editing money records', () => {
  it('lets staff fix their own same-day entry before closing, and records it', async () => {
    const shop = await historyShop();
    const r = await editExpense(shop.ctx(shop.vangie), { ...shop.base, id: shop.expenseId, amount: 5500, orInvoiceNo: 'OR 12' });
    expect(r).toMatchObject({ kind: 'success', title: 'Expense updated · Tape ₱55.00' });
    expect((await listExpenses(shop.db, {}))[0]).toMatchObject({ amount: 5500, orInvoiceNo: 'OR 12' });
    const [h] = await historyModule.listHistory(shop.db, { entity: 'expense', entityId: shop.expenseId });
    expect(h).toMatchObject({ by: 'Vangie', reason: null, before: { amount: 5000, orInvoiceNo: null }, after: { amount: 5500, orInvoiceNo: 'OR 12' } });
  });

  it('refuses staff edits after closing, and edits of someone else’s entry', async () => {
    const shop = await historyShop();
    const { id: noliId } = dataOf(await addStaff(shop.ctx(shop.jake), { name: 'Noli', pin: '2222' }));
    dataOf(await enterPin({ db: shop.db, now: shop.now() }, { deviceId: shop.deviceId, person: `staff:${noliId}`, pin: '2222' }));
    const noli = (await deviceActor(shop.db, shop.deviceId, shop.now()))!;
    expect(await editExpense(shop.ctx(noli), { ...shop.base, id: shop.expenseId, amount: 1 })).toMatchObject({
      kind: 'error',
      title: 'You can only fix your own entries',
    });
    dataOf(await closeCash(shop.ctx(shop.vangie), { counted: 0 }));
    expect(await editExpense(shop.ctx(shop.vangie), { ...shop.base, id: shop.expenseId, amount: 1 })).toMatchObject({
      kind: 'error',
      title: 'Cash is already closed for that day',
    });
  });

  it('needs an owner’s reason after closing and keeps before and after', async () => {
    const shop = await historyShop();
    dataOf(await closeCash(shop.ctx(shop.vangie), { counted: 0 }));
    expect(await editExpense(shop.ctx(shop.jake), { ...shop.base, id: shop.expenseId, amount: 4500 })).toMatchObject({ kind: 'error', field: 'reason' });
    dataOf(await editExpense(shop.ctx(shop.jake), { ...shop.base, id: shop.expenseId, amount: 4500, reason: 'Receipt says ₱45' }));
    expect(await historyModule.listHistory(shop.db, {})).toMatchObject([
      { entity: 'expense', by: 'Jake', reason: 'Receipt says ₱45', before: { amount: 5000 }, after: { amount: 4500 } },
    ]);
  });

  it('lets staff fix a payment they took today, within what is due', async () => {
    const shop = await historyShop();
    const { orderId } = dataOf(await shop.order('ric', { Regular: 5 }, { payment: { method: 'cash', offered: 10000 } }));
    const [p] = (await getOrder(shop.db, orderId))!.payments;
    expect(await editPayment(shop.ctx(shop.vangie), { paymentId: p.id, amount: 20000, method: 'cash' })).toMatchObject({ kind: 'error', field: 'amount' });
    const r = await editPayment(shop.ctx(shop.vangie), { paymentId: p.id, amount: 10000, method: 'gcash' });
    expect(r).toMatchObject({ kind: 'success', title: 'Payment updated · ₱100.00 GCash for WUY-00001' });
    expect((await getOrder(shop.db, orderId))!.payments[0]).toMatchObject({ method: 'gcash', amount: 10000 });
    expect(await historyModule.listHistory(shop.db, { entity: 'payment' })).toMatchObject([{ before: { method: 'cash' }, after: { method: 'gcash' } }]);
  });

  it('describes each change in words: the record, and labelled before and after values', async () => {
    const shop = await historyShop();
    const { orderId } = dataOf(await shop.order('ric', { Regular: 5 }, { payment: { method: 'cash', offered: 10000 } }));
    const [p] = (await getOrder(shop.db, orderId))!.payments;
    dataOf(await editPayment(shop.ctx(shop.vangie), { paymentId: p.id, amount: 10000, method: 'gcash' }));
    dataOf(await editExpense(shop.ctx(shop.vangie), { ...shop.base, id: shop.expenseId, amount: 5500, orInvoiceNo: 'OR 12' }));
    const [exp, pay] = await historyModule.describeHistory(shop.db, await historyModule.listHistory(shop.db, {}));
    expect(exp).toMatchObject({ record: 'Expense', name: expect.stringMatching(/^Tape · [A-Z][a-z]{2} \d+$/) });
    expect(exp.changes).toEqual([
      { field: 'Amount', before: '₱50.00', after: '₱55.00' },
      { field: 'OR no.', before: '—', after: 'OR 12' },
    ]);
    expect(pay).toMatchObject({ record: 'Payment', name: 'WUY-00001 · ric', changes: [{ field: 'Method', before: 'Cash', after: 'GCash' }] });
  });

  it('has no way to change or delete history entries', () => {
    expect(Object.keys(historyModule).sort()).toEqual(['describeHistory', 'listHistory', 'recordChange']);
  });
});
