import { describe, expect, it } from 'vitest';
import { attendance } from '@/db/schema';
import { recordAdjustment, recordRemittance, setGcashOwner } from '@/modules/cash';
import { editExpense, listCategories, recordExpense } from '@/modules/expenses';
import { moneyMoves } from '@/modules/ledger';
import {
  approveProfitAllocation,
  balanceText,
  listAllocations,
  ownerBalances,
  ownerStatement,
  recordProfitPayout,
  runProfitAllocation,
  setProfitShares,
} from '@/modules/owners';
import { voidOrder } from '@/modules/orders';
import { counterShop } from './counter';
import { dataOf } from './harness';

async function ownersShop() {
  const shop = await counterShop();
  // These tests are about the split, not payroll: no shifts to pay, so a month can close without one.
  await shop.db.delete(attendance);
  const cats = Object.fromEntries((await listCategories(shop.db)).map((c) => [c.name, c.id]));
  const jakeId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
  const ericaId = shop.erica.kind === 'owner' ? shop.erica.ownerId : '';
  return { ...shop, cats, jakeId, ericaId };
}

describe('owner balances', () => {
  it('reads as a sentence, never a bare minus sign', () => {
    expect(balanceText('Jake', 150000)).toBe('Shop owes Jake ₱1,500.00');
    expect(balanceText('Jake', -2500)).toBe('Jake owes the shop ₱25.00');
    expect(balanceText('Jake', 0)).toBe('Jake and the shop are even');
  });

  it('reproduces a month of workbook-style movements', async () => {
    const shop = await ownersShop();
    const owner = shop.ctx(shop.jake);
    dataOf(await setGcashOwner(owner, { ownerId: shop.ericaId }));
    // Jake pays the rent and electricity personally; Erica buys detergent.
    dataOf(await recordExpense(owner, { categoryId: shop.cats.Rent, description: 'Rent', amount: 1500000, paidBy: `owner:${shop.jakeId}`, orInvoiceNo: 'R-11' }));
    dataOf(await recordExpense(owner, { categoryId: shop.cats.Electricity, description: 'Meralco', amount: 452050, paidBy: `owner:${shop.jakeId}`, orInvoiceNo: 'M-1' }));
    dataOf(await recordExpense(owner, { categoryId: shop.cats.Detergent, description: 'Detergent', amount: 131500, paidBy: `owner:${shop.ericaId}`, orInvoiceNo: 'SI 214' }));
    // Customers pay ₱211 and ₱300 by GCash into Erica's account; the ₱35 change leaves the drawer.
    dataOf(await shop.order('miko', { White: 5 }, { payment: { method: 'gcash' } }));
    dataOf(await shop.order('pheng', { White: 6.35 }, { payment: { method: 'gcash', offered: 30000 } }));
    // ₱5,000 of drawer cash is remitted to Jake; an adjustment carries Erica's opening balance.
    dataOf(await recordAdjustment(owner, { target: 'drawer', amount: 600000, reason: 'Starting cash' }));
    dataOf(await recordRemittance(owner, { ownerId: shop.jakeId, method: 'cash', amount: 500000 }));
    dataOf(await recordAdjustment(owner, { target: 'owner', ownerId: shop.ericaId, amount: 200000, reason: 'Opening balance from Sheet7' }));

    const balances = Object.fromEntries((await ownerBalances(shop.db)).map((b) => [b.name, b]));
    expect(balances.Jake).toMatchObject({ balance: 1500000 + 452050 - 500000, text: 'Shop owes Jake ₱14,520.50' });
    expect(balances.Erica).toMatchObject({ balance: 131500 + 200000 - 21100 - 30000, text: 'Shop owes Erica ₱2,804.00' });

    // The statement adds up to the same balances, and the day's GCash payments into Erica's account are one row.
    const rows = await ownerStatement(shop.db);
    for (const b of Object.values(balances)) expect(rows.filter((r) => r.ownerId === b.ownerId).at(-1)!.balance).toBe(b.balance);
    expect(rows.find((r) => r.kind === 'gcash_in')).toMatchObject({ name: 'Erica', what: '2 order payments into Erica’s GCash', change: -(21100 + 26500) });
    expect(rows.find((r) => r.kind === 'remittance')).toMatchObject({ name: 'Jake', change: -500000 });
    expect(rows.find((r) => r.change === 1500000)!.what).toBe('Rent, paid personally');
  });

  it('raises the GCash owner’s balance again when a GCash payment is refunded', async () => {
    const shop = await ownersShop();
    dataOf(await setGcashOwner(shop.ctx(shop.jake), { ownerId: shop.ericaId }));
    const { orderId } = dataOf(await shop.order('miko', { White: 5 }, { payment: { method: 'gcash' } }));
    const ask = await voidOrder(shop.ctx(shop.jake), { orderId, reason: 'Wrong order' });
    dataOf(await voidOrder(shop.ctx(shop.jake), { orderId, reason: 'Wrong order', confirmToken: ask.kind === 'confirm' ? ask.token : '' }));
    expect((await ownerBalances(shop.db)).find((b) => b.name === 'Erica')!.balance).toBe(0);
  });

  it('lists every money movement in the ledger by date', async () => {
    const shop = await ownersShop();
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 200000, reason: 'Starting cash' }));
    shop.tick(60);
    dataOf(await shop.order('arthur', { Regular: 10 }, { payment: { method: 'cash', offered: 50000 } }));
    shop.tick(60);
    dataOf(await recordExpense(shop.ctx(shop.vangie), { categoryId: shop.cats['Plastic bags'], description: 'Plastic', amount: 63500, paidBy: 'shop' }));
    shop.tick(60);
    dataOf(await recordRemittance(shop.ctx(shop.jake), { ownerId: shop.jakeId, method: 'cash', amount: 100000 }));
    const moves = await moneyMoves(shop.db, { from: '2026-11-14', to: '2026-11-14' });
    expect(moves.map((m) => [m.kind, m.cash])).toEqual([
      ['adjustment', 200000],
      ['payment', 32200],
      ['expense', -63500],
      ['remittance', -100000],
    ]);
  });
});

describe('profit allocation and payouts', () => {
  it('splits payments collected − expenses − gross payroll by the owners’ shares, and limits payouts to each share', async () => {
    const shop = await ownersShop();
    let owner = shop.ctx(shop.jake);
    expect(await setProfitShares(owner, { shares: [{ ownerId: shop.jakeId, share: 6000 }, { ownerId: shop.ericaId, share: 3000 }] })).toMatchObject({ kind: 'error' });
    dataOf(await setProfitShares(owner, { shares: [{ ownerId: shop.jakeId, share: 6000 }, { ownerId: shop.ericaId, share: 4000 }] }));
    dataOf(await shop.order('arthur', { Regular: 10 }, { payment: { method: 'cash' } }));
    dataOf(await shop.order('miko', { White: 5 }, { payment: { method: 'gcash' } }));
    dataOf(await shop.order('unpaid', { Regular: 30 }));
    dataOf(await recordExpense(owner, { categoryId: shop.cats.Supplies, description: 'Supplies', amount: 10000, paidBy: 'shop', orInvoiceNo: '1' }));

    const r = await runProfitAllocation(owner, { month: '2026-11' });
    expect(r).toMatchObject({ kind: 'success' });
    let [a] = await listAllocations(shop.db);
    expect(a).toMatchObject({ month: '2026-11', collected: 53300, expenses: 10000, payroll: 0, profit: 43300, status: 'draft' });
    expect(a.shares.map((s) => [s.name, s.share, s.amount])).toEqual([
      ['Erica', 4000, 17320],
      ['Jake', 6000, 25980],
    ]);
    expect(await recordProfitPayout(owner, { allocationId: a.id, ownerId: shop.jakeId, amount: 1000, method: 'cash' })).toMatchObject({
      kind: 'error',
      title: 'Approve the allocation first',
    });
    expect(await approveProfitAllocation(owner, { allocationId: a.id })).toMatchObject({ kind: 'error', title: 'November 2026 hasn’t ended yet' });
    shop.setNow('2026-12-01T09:00:00+08:00');
    owner = shop.ctx(shop.jake);
    dataOf(await approveProfitAllocation(owner, { allocationId: a.id }));
    expect(await runProfitAllocation(owner, { month: '2026-11' })).toMatchObject({ kind: 'error' });
    dataOf(await recordProfitPayout(owner, { allocationId: a.id, ownerId: shop.jakeId, amount: 20000, method: 'cash' }));
    expect(await recordProfitPayout(owner, { allocationId: a.id, ownerId: shop.jakeId, amount: 6000, method: 'cash' })).toMatchObject({
      kind: 'error',
      field: 'amount',
      title: 'At most ₱59.80 is left of Jake’s share',
    });
    [a] = await listAllocations(shop.db);
    expect(a.shares.find((s) => s.name === 'Jake')).toMatchObject({ paid: 20000 });
    // Profit payouts are not owner-balance repayments.
    expect((await ownerBalances(shop.db)).find((b) => b.name === 'Jake')!.balance).toBe(0);
  });

  it('lowers what the GCash owner owes when their own profit is paid from the shop GCash', async () => {
    const shop = await ownersShop();
    let owner = shop.ctx(shop.jake);
    dataOf(await setGcashOwner(owner, { ownerId: shop.ericaId }));
    dataOf(await shop.order('miko', { White: 5 }, { payment: { method: 'gcash' } }));
    dataOf(await runProfitAllocation(owner, { month: '2026-11' }));
    const [a] = await listAllocations(shop.db);
    shop.setNow('2026-12-01T09:00:00+08:00');
    owner = shop.ctx(shop.jake);
    dataOf(await approveProfitAllocation(owner, { allocationId: a.id }));
    const before = (await ownerBalances(shop.db)).find((b) => b.name === 'Erica')!.balance;
    dataOf(await recordProfitPayout(owner, { allocationId: a.id, ownerId: shop.ericaId, amount: 10000, method: 'gcash' }));
    // ₱100 left the shop GCash in her account and is now hers: she owes the shop ₱100 less, and the statement agrees.
    const after = (await ownerBalances(shop.db)).find((b) => b.name === 'Erica')!.balance;
    expect(after).toBe(before + 10000);
    expect((await ownerStatement(shop.db)).filter((r) => r.name === 'Erica').at(-1)).toMatchObject({ kind: 'profit_payout', change: 10000, balance: after });
  });

  it('keeps a draft up to date and approves the latest figures', async () => {
    const shop = await ownersShop();
    let owner = shop.ctx(shop.jake);
    dataOf(await shop.order('arthur', { Regular: 10 }, { payment: { method: 'cash' } }));
    dataOf(await runProfitAllocation(owner, { month: '2026-11' }));
    dataOf(await recordExpense(owner, { categoryId: shop.cats.Supplies, description: 'Supplies', amount: 10000, paidBy: 'shop', orInvoiceNo: '1' }));
    let [a] = await listAllocations(shop.db);
    expect(a).toMatchObject({ collected: 32200, expenses: 10000, profit: 22200, status: 'draft' });
    shop.setNow('2026-12-01T09:00:00+08:00');
    owner = shop.ctx(shop.jake);
    dataOf(await approveProfitAllocation(owner, { allocationId: a.id }));
    [a] = await listAllocations(shop.db);
    expect(a).toMatchObject({ profit: 22200, status: 'approved' });
    expect(a.shares.reduce((n, s) => n + s.amount, 0)).toBe(22200);
  });

  it('closes an approved month: nothing dated in it can be added or changed', async () => {
    const shop = await ownersShop();
    let owner = shop.ctx(shop.jake);
    const { id } = dataOf(await recordExpense(owner, { categoryId: shop.cats.Supplies, description: 'Supplies', amount: 10000, paidBy: 'shop', orInvoiceNo: '1' }));
    dataOf(await runProfitAllocation(owner, { month: '2026-11' }));
    shop.setNow('2026-12-02T09:00:00+08:00');
    owner = shop.ctx(shop.jake);
    const [a] = await listAllocations(shop.db);
    dataOf(await approveProfitAllocation(owner, { allocationId: a.id }));
    expect(await recordExpense(owner, { categoryId: shop.cats.Supplies, description: 'Late receipt', amount: 5000, paidBy: 'shop', day: '2026-11-30' })).toMatchObject({
      kind: 'error',
      title: 'November 2026 is closed',
      field: 'day',
    });
    expect(await editExpense(owner, { id, categoryId: shop.cats.Supplies, description: 'Supplies', amount: 20000, paidBy: 'shop', reason: 'Wrong amount' })).toMatchObject({
      kind: 'error',
      title: 'November 2026 is closed',
    });
    // Moving it out of the closed month is refused too; today's date still works.
    expect(await editExpense(owner, { id, categoryId: shop.cats.Supplies, description: 'Supplies', amount: 10000, paidBy: 'shop', day: '2026-12-01', reason: 'Wrong day' })).toMatchObject({ kind: 'error' });
    expect(await recordExpense(owner, { categoryId: shop.cats.Supplies, description: 'Late receipt', amount: 5000, paidBy: 'shop', orInvoiceNo: '2' })).toMatchObject({ kind: 'success' });
  });

  it('pays profit from money the owner already took home, lowering what they owe the shop', async () => {
    const shop = await ownersShop();
    let owner = shop.ctx(shop.jake);
    dataOf(await shop.order('arthur', { Regular: 10 }, { payment: { method: 'cash' } }));
    dataOf(await recordRemittance(owner, { ownerId: shop.jakeId, method: 'cash', amount: 30000 }));
    dataOf(await runProfitAllocation(owner, { month: '2026-11' }));
    shop.setNow('2026-12-01T09:00:00+08:00');
    owner = shop.ctx(shop.jake);
    const [a] = await listAllocations(shop.db);
    dataOf(await approveProfitAllocation(owner, { allocationId: a.id }));
    const jake = async () => (await ownerBalances(shop.db)).find((b) => b.name === 'Jake')!.balance;
    expect(await jake()).toBe(-30000);
    const drawer = (await moneyMoves(shop.db)).reduce((n, m) => n + m.cash, 0);
    dataOf(await recordProfitPayout(owner, { allocationId: a.id, ownerId: shop.jakeId, amount: 10000, method: 'held' }));
    expect(await jake()).toBe(-20000);
    expect((await moneyMoves(shop.db)).reduce((n, m) => n + m.cash, 0)).toBe(drawer);
    const rows = await ownerStatement(shop.db);
    expect(rows.at(-1)).toMatchObject({ kind: 'profit_payout', what: 'Profit for 2026-11, kept from shop money they held', change: 10000, balance: -20000 });
  });
});

describe('changing the GCash account owner', () => {
  it('keeps GCash already received with whoever had the account then', async () => {
    const shop = await ownersShop();
    dataOf(await setGcashOwner(shop.ctx(shop.jake), { ownerId: shop.jakeId }));
    dataOf(await shop.order('miko', { White: 5 }, { payment: { method: 'gcash' } })); // ₱211 into Jake's account
    shop.tick(3600);
    dataOf(await setGcashOwner(shop.ctx(shop.jake), { ownerId: shop.ericaId }));
    shop.tick(60);
    dataOf(await shop.order('ana', { Regular: 5 }, { payment: { method: 'gcash' } })); // ₱161 into Erica's
    const b = Object.fromEntries((await ownerBalances(shop.db)).map((o) => [o.name, o.balance]));
    expect(b).toEqual({ Erica: -16100, Jake: -21100 });
    expect((await ownerStatement(shop.db)).map((m) => [m.name, m.change])).toEqual([
      ['Jake', -21100],
      ['Erica', -16100],
    ]);
  });
});
