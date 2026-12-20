import { describe, expect, it } from 'vitest';
import { recordAdjustment, recordRemittance, setGcashOwner } from '@/modules/cash';
import { adjustCustomerBalance } from '@/modules/customers';
import { listCategories, recordExpense } from '@/modules/expenses';
import { advanceOrder, getOrder, payAndRelease, undoStatusChange, voidOrder } from '@/modules/orders';
import { takePayment } from '@/modules/payments';
import {
  bucketFor,
  bucketsIn,
  cashVsGcash,
  customerMix,
  expenseBreakdown,
  kilosAndMix,
  missingOr,
  orderPatterns,
  ordersWashed,
  ownerBalanceTrend,
  payrollShare,
  profitByMonth,
  salesSummary,
  salesVsExpenses,
  todayFigures,
  unpaidAging,
  unpaidIn,
  voucherReport,
} from '@/modules/reports';
import { saveVoucher } from '@/modules/vouchers';
import { counterShop, voidConfirmed } from './counter';
import { dataOf } from './harness';

const NOV = { from: '2026-11-01', to: '2026-11-30' };

/**
 * Nov 13: rey 12 kg Regular with SAVE50 (₱332, cash); ana 5 kg White (₱211, GCash).
 * Nov 14: rey 10 kg Regular (₱322, unpaid); jobel 6 kg White (₱251) voided; ₱635 plastic, no OR; ₱1,000 rent with OR.
 */
async function reportShop() {
  const shop = await counterShop();
  const cats = Object.fromEntries((await listCategories(shop.db)).map((c) => [c.name, c.id]));
  dataOf(await saveVoucher(shop.ctx(shop.jake), { code: 'SAVE50', kind: 'fixed', value: 5000, minimumServices: 30000, startsOn: null, endsOn: null, useLimit: null, oncePerCustomer: false, active: true }));
  shop.setNow('2026-11-13T10:00:00+08:00');
  const rey1 = dataOf(await shop.order('rey', { Regular: 12 }, { voucherCode: 'SAVE50', payment: { method: 'cash' } }));
  shop.setNow('2026-11-13T15:30:00+08:00');
  const ana = dataOf(await shop.order('ana', { White: 5 }, { payment: { method: 'gcash' } }));
  shop.setNow('2026-11-14T10:15:00+08:00');
  const reyId = (await getOrder(shop.db, rey1.orderId))!.customerId;
  const rey2 = dataOf(await shop.order('rey', { Regular: 10 }, { customer: { id: reyId } }));
  const jobel = dataOf(await shop.order('jobel', { White: 6 }, { payment: { method: 'cash' } }));
  const ask = await voidOrder(shop.ctx(shop.jake), { orderId: jobel.orderId, reason: 'Duplicate' });
  dataOf(await voidOrder(shop.ctx(shop.jake), { orderId: jobel.orderId, reason: 'Duplicate', confirmToken: ask.kind === 'confirm' ? ask.token : '' }));
  dataOf(await recordExpense(shop.ctx(shop.vangie), { categoryId: cats['Plastic bags'], description: 'Plastic', amount: 63500, paidBy: 'shop' }));
  dataOf(await recordExpense(shop.ctx(shop.jake), { categoryId: cats.Rent, description: 'Rent', amount: 100000, paidBy: 'shop', orInvoiceNo: 'R-1' }));
  return { ...shop, reyId, rey1, ana, rey2 };
}

describe('report building blocks', () => {
  it('buckets ranges by day up to two months and by month beyond', () => {
    expect(bucketsIn({ from: '2026-10-30', to: '2026-11-02' }, 'day')).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']);
    expect(bucketsIn({ from: '2026-01-15', to: '2026-03-02' }, 'month')).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(bucketFor(NOV)).toBe('day');
    expect(bucketFor({ from: '2026-01-01', to: '2026-12-31' })).toBe('month');
  });
});

describe('money reports', () => {
  it('shows gross sales, voucher discounts and net sales together, leaving out voided orders', async () => {
    const shop = await reportShop();
    expect(await salesSummary(shop.db, NOV)).toEqual({ orders: 3, gross: 36000 + 2200 + 21100 + 32200, discounts: 5000, net: 33200 + 21100 + 32200 });
    const days = await salesVsExpenses(shop.db, { from: '2026-11-13', to: '2026-11-14' }, 'day');
    expect(days).toEqual([
      { bucket: '2026-11-13', gross: 59300, discounts: 5000, net: 54300, expenses: 0 },
      { bucket: '2026-11-14', gross: 32200, discounts: 0, net: 32200, expenses: 163500 },
    ]);
    for (const d of days) expect(d.gross - d.discounts).toBe(d.net);
  });

  it('computes profit by month from money collected − expenses − gross payroll, the figure the owners split', async () => {
    const shop = await reportShop();
    expect(await profitByMonth(shop.db, NOV)).toEqual([{ month: '2026-11', net: 86500, collected: 54300, expenses: 163500, payroll: 0, profit: -109200 }]);
  });

  it('splits money collected into cash and GCash, net of refunds', async () => {
    const shop = await reportShop();
    expect(await cashVsGcash(shop.db, { from: '2026-11-13', to: '2026-11-14' }, 'day')).toEqual([
      { bucket: '2026-11-13', cash: 33200, gcash: 21100 },
      { bucket: '2026-11-14', cash: 0, gcash: 0 },
    ]);
  });

  it('shows what is still owed on orders from the dates, leaving out voided orders and old balances', async () => {
    const shop = await reportShop();
    dataOf(await adjustCustomerBalance(shop.ctx(shop.jake), { customerId: shop.reyId, amount: 45000, reason: 'Old workbook' }));
    // Nov 13's two orders are paid; rey's ₱322 from Nov 14 is not; jobel's is voided.
    expect(await unpaidIn(shop.db, { from: '2026-11-13', to: '2026-11-14' })).toEqual({ orders: 1, amount: 32200 });
    expect(await unpaidIn(shop.db, { from: '2026-11-13', to: '2026-11-13' })).toEqual({ orders: 0, amount: 0 });
    dataOf(await takePayment(shop.ctx(shop.vangie), { orderId: shop.rey2.orderId, method: 'cash', offered: 10000 }));
    expect(await unpaidIn(shop.db, NOV)).toEqual({ orders: 1, amount: 22200 });
  });

  it('breaks expenses down by group and category', async () => {
    const shop = await reportShop();
    expect(await expenseBreakdown(shop.db, NOV)).toEqual({
      total: 163500,
      groups: [
        { group: 'Other / SGA', amount: 100000, categories: [{ name: 'Rent', amount: 100000 }] },
        { group: 'Inventories', amount: 63500, categories: [{ name: 'Plastic bags', amount: 63500 }] },
      ],
    });
  });
});

describe('operations and customer reports', () => {
  it('counts kilos and the service mix per day', async () => {
    const shop = await reportShop();
    const { services, rows } = await kilosAndMix(shop.db, { from: '2026-11-13', to: '2026-11-14' }, 'day');
    expect(services).toEqual(['Regular', 'White']);
    expect(rows).toEqual([
      { bucket: '2026-11-13', Regular: 12, White: 5, kg: 17, pieces: 0 },
      { bucket: '2026-11-14', Regular: 10, White: 0, kg: 10, pieces: 0 },
    ]);
  });

  it('counts orders washed on the day they were last moved to Ready, with their kilos', async () => {
    const shop = await reportShop();
    const staff = () => shop.ctx(shop.vangie); // a fresh context per step: it carries the clock
    const ready = async (orderId: string) => {
      dataOf(await advanceOrder(staff(), { orderId }));
      dataOf(await advanceOrder(staff(), { orderId }));
    };
    // Nov 14: rey's 12 kg (taken in Nov 13) is washed. ana's 5 kg is moved to Ready by mistake and undone.
    shop.setNow('2026-11-14T16:00:00+08:00');
    const ana5 = shop.ana.orderId;
    await ready(shop.rey1.orderId);
    dataOf(await advanceOrder(staff(), { orderId: ana5 }));
    dataOf(await advanceOrder(staff(), { orderId: ana5 }));
    shop.tick(5);
    dataOf(await undoStatusChange(staff(), { orderId: ana5 }));
    // Nov 15: ana's 5 kg is washed for real; rey's 10 kg is washed, released, and the release undone (not a second wash).
    shop.setNow('2026-11-15T11:00:00+08:00');
    dataOf(await advanceOrder(staff(), { orderId: ana5 }));
    await ready(shop.rey2.orderId);
    dataOf(await payAndRelease(staff(), { orderId: shop.rey2.orderId, method: 'cash' }));
    shop.tick(5);
    dataOf(await undoStatusChange(staff(), { orderId: shop.rey2.orderId }));
    // A voided order doesn't count even once it reached Ready.
    const mae = dataOf(await shop.order('mae', { Regular: 2 }));
    await ready(mae.orderId);
    dataOf(await voidConfirmed(shop.ctx(shop.jake), { orderId: mae.orderId, reason: 'Wrong customer' }));

    expect(await ordersWashed(shop.db, { from: '2026-11-13', to: '2026-11-15' }, 'day')).toEqual({
      orders: 3,
      kg: 27,
      rows: [
        { bucket: '2026-11-13', orders: 0, kg: 0 },
        { bucket: '2026-11-14', orders: 1, kg: 12 },
        { bucket: '2026-11-15', orders: 2, kg: 15 },
      ],
    });
    expect(await ordersWashed(shop.db, { from: '2026-11-14', to: '2026-11-14' }, 'day')).toMatchObject({ orders: 1, kg: 12 });
  });

  it('gives the average order value and the busiest days and hours', async () => {
    const shop = await reportShop();
    const p = await orderPatterns(shop.db, NOV);
    expect(p).toMatchObject({ orders: 3, averageOrderValue: Math.round(86500 / 3) });
    expect(p.byWeekday.find((d) => d.label === 'Fri')).toMatchObject({ orders: 2, net: 54300 });
    expect(p.byWeekday.find((d) => d.label === 'Sat')).toMatchObject({ orders: 1 });
    expect(p.byHour.find((h) => h.label === '10am')!.orders).toBe(2);
    expect(p.byHour.find((h) => h.label === '3pm')!.orders).toBe(1);
  });

  it('tells new customers from returning ones and lists top customers', async () => {
    const shop = await reportShop();
    const { mix, top, totals } = await customerMix(shop.db, { from: '2026-11-13', to: '2026-11-14' }, 'day');
    expect(mix).toEqual([
      { bucket: '2026-11-13', new: 2, returning: 0 },
      { bucket: '2026-11-14', new: 0, returning: 1 },
    ]);
    // Over the whole range rey counts once, as new: his first order is inside it.
    expect(totals).toEqual({ customers: 2, new: 2, returning: 0 });
    expect((await customerMix(shop.db, { from: '2026-11-14', to: '2026-11-14' }, 'day')).totals).toEqual({ customers: 1, new: 0, returning: 1 });
    expect(top.map((c) => [c.name, c.orders, c.net])).toEqual([
      ['rey', 2, 65400],
      ['ana', 1, 21100],
    ]);
  });

  it('ages unpaid balances from the order date, leaving out voided orders', async () => {
    const shop = await reportShop();
    dataOf(await adjustCustomerBalance(shop.ctx(shop.jake), { customerId: shop.reyId, amount: 45000, reason: 'Old workbook' }));
    shop.setNow('2026-11-24T10:00:00+08:00');
    const a = await unpaidAging(shop.db, shop.now());
    expect(a.bands).toEqual([
      { label: 'Up to 7 days', orders: 0, amount: 0 },
      { label: '8 – 30 days', orders: 2, amount: 32200 + 45000 },
      { label: 'Over 30 days', orders: 0, amount: 0 },
    ]);
    dataOf(await takePayment(shop.ctx(shop.vangie), { orderId: shop.rey2.orderId, method: 'cash', offered: 2200 }));
    expect((await unpaidAging(shop.db, new Date('2026-12-20T10:00:00+08:00'))).bands[2]).toEqual({ label: 'Over 30 days', orders: 2, amount: 30000 + 45000 });
  });
});

describe('people, owners, vouchers and BIR reports', () => {
  it('reports voucher uses, pesos given and average order value with and without a voucher', async () => {
    const shop = await reportShop();
    expect(await voucherReport(shop.db, NOV)).toEqual({
      vouchers: [{ code: 'SAVE50', uses: 1, given: 5000, net: 33200 }],
      given: 5000,
      withVoucher: { orders: 1, average: 33200 },
      withoutVoucher: { orders: 2, average: Math.round((21100 + 32200) / 2) },
    });
  });

  it('lists expenses missing an OR / invoice no.', async () => {
    const shop = await reportShop();
    expect((await missingOr(shop.db, NOV)).map((e) => [e.description, e.amount])).toEqual([['Plastic', 63500]]);
  });

  it('shows payroll as a share of net sales (no payroll yet)', async () => {
    const shop = await reportShop();
    expect(await payrollShare(shop.db, NOV)).toEqual([{ month: '2026-11', payroll: 0, net: 86500, share: 0 }]);
  });

  it('tracks each owner’s balance over time', async () => {
    const shop = await reportShop();
    const jakeId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
    dataOf(await setGcashOwner(shop.ctx(shop.jake), { ownerId: jakeId }));
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'owner', ownerId: jakeId, amount: 100000, reason: 'Opening' }));
    dataOf(await recordAdjustment(shop.ctx(shop.jake), { target: 'drawer', amount: 300000, reason: 'Starting cash' }));
    shop.setNow('2026-11-15T10:00:00+08:00');
    dataOf(await recordRemittance(shop.ctx(shop.jake), { ownerId: jakeId, method: 'cash', amount: 20000 }));
    const { owners, rows } = await ownerBalanceTrend(shop.db, { from: '2026-11-13', to: '2026-11-15' }, 'day');
    expect(owners).toEqual(['Erica', 'Jake']);
    // Nov 13: ₱211 GCash into Jake's account. Nov 14: +₱1,000 opening. Nov 15: −₱200 remittance.
    expect(rows.map((r) => [r.bucket, r.Jake, r.Erica])).toEqual([
      ['2026-11-13', -21100, 0],
      ['2026-11-14', 100000 - 21100, 0],
      ['2026-11-15', 100000 - 21100 - 20000, 0],
    ]);
  });
});

describe('today', () => {
  it('sums today’s orders and payments and says who is on shift', async () => {
    const shop = await reportShop();
    const t = await todayFigures(shop.db, shop.now());
    expect(t).toMatchObject({ day: '2026-11-14', customers: 1, orders: 1, kg: 10, sales: 32200, cash: 0, gcash: 0, washed: { orders: 0, kg: 0 } });
    expect(t.onShift.map((s) => s.name)).toEqual(['Vangie']);
  });
});
