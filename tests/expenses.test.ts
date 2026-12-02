import { describe, expect, it } from 'vitest';
import { editExpense, listCategories, listExpenses, recordExpense, saveCategory } from '@/modules/expenses';
import { counterShop } from './counter';
import { dataOf } from './harness';

async function expenseShop() {
  const shop = await counterShop();
  const cats = Object.fromEntries((await listCategories(shop.db)).map((c) => [c.name, c]));
  return { ...shop, cats };
}

describe('expenses', () => {
  it('starts with categories in the six groups', async () => {
    const shop = await expenseShop();
    const groups = new Set(Object.values(shop.cats).map((c) => c.group));
    expect([...groups].sort()).toEqual(['Capital expenditures', 'Inventories', 'Other / SGA', 'Salaries', 'Supplies', 'Utilities']);
    expect(shop.cats['Customer compensation'].group).toBe('Other / SGA');
  });

  it('saves a staff shop-cash expense without an OR / invoice no. with a warning, flagged as missing', async () => {
    const shop = await expenseShop();
    const r = await recordExpense(shop.ctx(shop.vangie), { categoryId: shop.cats['Plastic bags'].id, description: 'Plastic', amount: 63500, paidBy: 'shop' });
    expect(r).toMatchObject({
      kind: 'warning',
      title: 'Expense saved · Plastic ₱635.00',
      detail: 'No OR / Invoice no. — it will show as missing in the BIR report.',
    });
    const [e] = await listExpenses(shop.db, { missingOr: true });
    expect(e).toMatchObject({ description: 'Plastic', amount: 63500, paidByName: 'Shop cash', categoryName: 'Plastic bags', group: 'Inventories', by: 'Vangie' });
  });

  it('refuses a staff attempt to record an expense an owner paid, under “Paid from”', async () => {
    const shop = await expenseShop();
    const r = await recordExpense(shop.ctx(shop.vangie), {
      categoryId: shop.cats.Detergent.id,
      description: 'Detergent',
      amount: 131500,
      paidBy: `owner:${shop.jake.kind === 'owner' ? shop.jake.ownerId : ''}`,
      orInvoiceNo: 'SI 000214',
    });
    expect(r).toMatchObject({ kind: 'error', field: 'paidBy', title: 'Staff can only record shop-cash expenses' });
  });

  it('lets owners record expenses paid by either owner, with supplier and OR / invoice no., dated in the past', async () => {
    const shop = await expenseShop();
    const ericaId = shop.erica.kind === 'owner' ? shop.erica.ownerId : '';
    const r = await recordExpense(shop.ctx(shop.jake), {
      categoryId: shop.cats.Electricity.id,
      description: 'Meralco October',
      amount: 452050,
      paidBy: `owner:${ericaId}`,
      method: 'gcash',
      supplier: 'Meralco',
      orInvoiceNo: 'OR 778812',
      day: '2026-10-31',
    });
    expect(r).toMatchObject({ kind: 'success', title: 'Expense saved · Meralco October ₱4,520.50' });
    // The month comes from the date: the bill is filed under October.
    expect(await listExpenses(shop.db, { from: '2026-10-01', to: '2026-10-31' })).toMatchObject([{ paidByName: 'Erica', supplier: 'Meralco', businessDay: '2026-10-31' }]);
    expect(await listExpenses(shop.db, { from: '2026-11-01', to: '2026-11-30' })).toEqual([]);
  });

  it('filters by category, group and paid from', async () => {
    const shop = await expenseShop();
    const jakeId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
    dataOf(await recordExpense(shop.ctx(shop.jake), { categoryId: shop.cats.Water.id, description: 'Water', amount: 80000, paidBy: `owner:${jakeId}`, orInvoiceNo: '1' }));
    dataOf(await recordExpense(shop.ctx(shop.vangie), { categoryId: shop.cats.LPG.id, description: 'LPG refill', amount: 95000, paidBy: 'shop', orInvoiceNo: '2' }));
    expect((await listExpenses(shop.db, { group: 'Utilities' })).map((e) => e.description)).toEqual(['Water']);
    expect((await listExpenses(shop.db, { categoryId: shop.cats.LPG.id })).map((e) => e.description)).toEqual(['LPG refill']);
    expect((await listExpenses(shop.db, { paidBy: 'shop' })).map((e) => e.description)).toEqual(['LPG refill']);
    expect(await listExpenses(shop.db, { missingOr: true })).toEqual([]);
  });

  it('checks the input and keeps staff on today', async () => {
    const shop = await expenseShop();
    const base = { categoryId: shop.cats.Supplies.id, description: 'Tape', amount: 5000, paidBy: 'shop' };
    expect(await recordExpense(shop.ctx(shop.vangie), { ...base, amount: 0 })).toMatchObject({ kind: 'error', field: 'amount' });
    expect(await recordExpense(shop.ctx(shop.vangie), { ...base, categoryId: '' })).toMatchObject({ kind: 'error', field: 'categoryId' });
    expect(await recordExpense(shop.ctx(shop.vangie), { ...base, day: '2026-11-01' })).toMatchObject({ kind: 'error', field: 'day' });
    // Without a description the category name is used.
    dataOf(await recordExpense(shop.ctx(shop.vangie), { ...base, description: ' ', orInvoiceNo: '9' }));
    expect((await listExpenses(shop.db, {}))[0].description).toBe('Supplies');
  });

  it('lets owners add, rename and regroup categories', async () => {
    const shop = await expenseShop();
    const { id } = dataOf(await saveCategory(shop.ctx(shop.jake), { name: 'Softener', group: 'Supplies' }));
    dataOf(await saveCategory(shop.ctx(shop.jake), { id, name: 'Fabric softener', group: 'Inventories' }));
    expect((await listCategories(shop.db)).find((c) => c.id === id)).toMatchObject({ name: 'Fabric softener', group: 'Inventories' });
    expect(await saveCategory(shop.ctx(shop.vangie), { name: 'X', group: 'Supplies' })).toMatchObject({ kind: 'error' });
    expect(await saveCategory(shop.ctx(shop.jake), { name: 'Rent', group: 'Supplies' })).toMatchObject({ kind: 'error', field: 'name' });
  });

  it('keeps an attached receipt through edits that leave it out, and refuses keys it didn’t hand out', async () => {
    const shop = await expenseShop();
    const base = { categoryId: shop.cats.Detergent.id, description: 'Detergent', amount: 50000, paidBy: 'shop' };
    expect(await recordExpense(shop.ctx(shop.jake), { ...base, receiptKey: '../owners/secret.pdf' })).toMatchObject({ kind: 'error', field: 'receiptKey' });
    const key = 'receipts/0b6f3c2e-6c55-4c55-9b1a-3f1c2d4e5f60.jpg';
    const { id } = dataOf(await recordExpense(shop.ctx(shop.jake), { ...base, receiptKey: key })) as { id: string };
    await editExpense(shop.ctx(shop.jake), { ...base, id, amount: 55000 }); // e.g. the counter's form, which has no attachment
    expect((await listExpenses(shop.db, {}))[0]).toMatchObject({ amount: 55000, receiptKey: key });
    await editExpense(shop.ctx(shop.jake), { ...base, id, receiptKey: '' });
    expect((await listExpenses(shop.db, {}))[0].receiptKey).toBeNull();
  });
});
