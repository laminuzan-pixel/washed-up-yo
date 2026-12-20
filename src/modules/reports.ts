// Reports: read-only queries behind the Today page and every report. All money in centavos, dates Manila days.
import { and, asc, desc, eq, gte, inArray, lt, lte, ne, sql } from 'drizzle-orm';
import { attendance, cashClosing, customer, expense, expenseCategory, order, orderLine, orderStatusChange, payment, payrollRun, profitAllocation, staff, voucher } from '@/db/schema';
import type { Db } from '@/db/types';
import { peso } from '@/domain/money';
import { addDays, daysBetween, manilaDay, monthName, payPeriod, shortDay, startOfManilaDay } from '@/domain/time';
import { attendanceReview } from './attendance';
import { listExpenses } from './expenses';
import { listOwners, openToday } from './identity';
import { balancesFrom, gcashOwners, moneyMoves } from './ledger';
import { profitInputs } from './owners';
import { payDateOf } from './payroll';

export type Range = { from: string; to: string };
export type Bucket = 'day' | 'month';

export const bucketOf = (day: string, b: Bucket) => (b === 'day' ? day : day.slice(0, 7));

/** Every day or month in a range, so charts show empty periods as zero. */
export function bucketsIn(r: Range, b: Bucket): string[] {
  const out: string[] = [];
  for (let d = r.from; d <= r.to; d = addDays(d, 1)) {
    const k = bucketOf(d, b);
    if (out[out.length - 1] !== k) out.push(k);
  }
  return out;
}

/** Day buckets up to two months, month buckets beyond. */
export const bucketFor = (r: Range): Bucket => (bucketsIn(r, 'day').length > 62 ? 'month' : 'day');

const monthRange = (month: string): Range => {
  const [y, m] = month.split('-').map(Number);
  return { from: `${month}-01`, to: `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}` };
};

/** Laundry orders (not balance adjustments, not voided) dated in a range. */
async function ordersIn(db: Db, r: Range) {
  return db
    .select({
      id: order.id,
      customerId: order.customerId,
      customerName: customer.name,
      day: order.businessDay,
      createdAt: order.createdAt,
      services: order.services,
      discount: order.discount,
      addOnFee: order.addOnFee,
      total: order.total,
      voucherId: order.voucherId,
    })
    .from(order)
    .innerJoin(customer, eq(customer.id, order.customerId))
    .where(and(eq(order.kind, 'laundry'), ne(order.status, 'voided'), gte(order.businessDay, r.from), lte(order.businessDay, r.to)));
}

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((t, x) => t + f(x), 0);

// ── Money (ticket 20) ─────────────────────────────────────────────────────
/** Gross sales (before vouchers), voucher discounts and net sales: gross − discounts = net, always. */
export async function salesSummary(db: Db, r: Range) {
  const os = await ordersIn(db, r);
  const gross = sum(os, (o) => o.services + o.addOnFee);
  const discounts = sum(os, (o) => o.discount);
  return { orders: os.length, gross, discounts, net: gross - discounts };
}

async function expensesIn(db: Db, r: Range) {
  return db
    .select({ day: expense.businessDay, amount: expense.amount, category: expenseCategory.name, group: expenseCategory.group })
    .from(expense)
    .innerJoin(expenseCategory, eq(expenseCategory.id, expense.categoryId))
    .where(and(gte(expense.businessDay, r.from), lte(expense.businessDay, r.to)));
}

/** Sales vs expenses per bucket. */
export async function salesVsExpenses(db: Db, r: Range, b: Bucket) {
  const [os, es] = await Promise.all([ordersIn(db, r), expensesIn(db, r)]);
  return bucketsIn(r, b).map((k) => {
    const o = os.filter((x) => bucketOf(x.day, b) === k);
    const gross = sum(o, (x) => x.services + x.addOnFee);
    const discounts = sum(o, (x) => x.discount);
    return { bucket: k, gross, discounts, net: gross - discounts, expenses: sum(es.filter((x) => bucketOf(x.day, b) === k), (x) => x.amount) };
  });
}

/**
 * Profit by month, the same figure the owners split: payments collected − expenses − gross payroll (payroll by the
 * month its period starts). Net sales ride along for comparison.
 */
export async function profitByMonth(db: Db, r: Range) {
  const rows = await salesVsExpenses(db, r, 'month');
  return Promise.all(rows.map(async (m) => ({ month: m.bucket, net: m.net, ...(await profitInputs(db, m.bucket)) })));
}

/** Payments collected by method per bucket, net of refunds. */
export async function cashVsGcash(db: Db, r: Range, b: Bucket) {
  const ps = await db
    .select({ day: payment.businessDay, method: payment.method, amount: payment.amount })
    .from(payment)
    .where(and(gte(payment.businessDay, r.from), lte(payment.businessDay, r.to)));
  return bucketsIn(r, b).map((k) => {
    const p = ps.filter((x) => bucketOf(x.day, b) === k);
    return { bucket: k, cash: sum(p.filter((x) => x.method === 'cash'), (x) => x.amount), gcash: sum(p.filter((x) => x.method === 'gcash'), (x) => x.amount) };
  });
}

/** Expenses by group, and by category within each group, largest first. Advances and payroll are not here. */
export async function expenseBreakdown(db: Db, r: Range) {
  const es = await expensesIn(db, r);
  const groups = [...new Set(es.map((e) => e.group))].map((g) => {
    const inGroup = es.filter((e) => e.group === g);
    const categories = [...new Set(inGroup.map((e) => e.category))]
      .map((c) => ({ name: c, amount: sum(inGroup.filter((e) => e.category === c), (e) => e.amount) }))
      .sort((a, b) => b.amount - a.amount);
    return { group: g, amount: sum(inGroup, (e) => e.amount), categories };
  });
  return { total: sum(es, (e) => e.amount), groups: groups.sort((a, b) => b.amount - a.amount) };
}

// ── Operations and customers (ticket 21) ──────────────────────────────────
/** Kilos processed per bucket, split by service (kg services only; pieces are counted apart). */
export async function kilosAndMix(db: Db, r: Range, b: Bucket) {
  const os = await ordersIn(db, r);
  const lines = os.length
    ? await db.select().from(orderLine).where(inArray(orderLine.orderId, os.map((o) => o.id)))
    : [];
  const dayOf = new Map(os.map((o) => [o.id, o.day]));
  const services = [...new Set(lines.filter((l) => l.unit === 'kg').map((l) => l.serviceName))].sort();
  const rows = bucketsIn(r, b).map((k) => {
    const ls = lines.filter((l) => bucketOf(dayOf.get(l.orderId)!, b) === k);
    const row: Record<string, number | string> = { bucket: k, pieces: sum(ls.filter((l) => l.unit === 'piece'), (l) => l.quantity) };
    for (const s of services) row[s] = Math.round(sum(ls.filter((l) => l.unit === 'kg' && l.serviceName === s), (l) => l.quantity * 100)) / 100;
    row.kg = Math.round(sum(services, (s) => (row[s] as number) * 100)) / 100;
    return row as { bucket: string; kg: number; pieces: number } & Record<string, number>;
  });
  return { services, rows };
}

/**
 * Orders washed: laundry orders moved to Ready in the range, counted on the day of their latest move to Ready, with
 * their kilos. An undone move to Ready doesn't count; undoing a release (back to Ready) isn't a wash. Voided orders are left out.
 */
export async function ordersWashed(db: Db, r: Range, b: Bucket) {
  const moves = await db
    .select({ orderId: orderStatusChange.orderId, from: orderStatusChange.from, to: orderStatusChange.to, kind: orderStatusChange.kind, at: orderStatusChange.createdAt })
    .from(orderStatusChange)
    .innerJoin(order, eq(order.id, orderStatusChange.orderId))
    .where(
      and(
        eq(order.kind, 'laundry'),
        ne(order.status, 'voided'),
        gte(orderStatusChange.createdAt, startOfManilaDay(r.from)),
        sql`((${orderStatusChange.kind} = 'advance' and ${orderStatusChange.to} = 'ready') or (${orderStatusChange.kind} = 'undo' and ${orderStatusChange.from} = 'ready'))`,
      ),
    )
    .orderBy(asc(orderStatusChange.id));
  const readyOn = new Map<string, string | null>();
  for (const m of moves) readyOn.set(m.orderId, m.kind === 'advance' ? manilaDay(m.at) : null);
  const washed = [...readyOn].filter((x): x is [string, string] => !!x[1] && x[1] >= r.from && x[1] <= r.to);
  const kgLines = washed.length
    ? await db.select({ orderId: orderLine.orderId, quantity: orderLine.quantity }).from(orderLine).where(and(inArray(orderLine.orderId, washed.map((x) => x[0])), eq(orderLine.unit, 'kg')))
    : [];
  const kgOf = (ids: Set<string>) => Math.round(sum(kgLines.filter((l) => ids.has(l.orderId)), (l) => l.quantity * 100)) / 100;
  const rows = bucketsIn(r, b).map((k) => {
    const ids = new Set(washed.filter((x) => bucketOf(x[1], b) === k).map((x) => x[0]));
    return { bucket: k, orders: ids.size, kg: kgOf(ids) };
  });
  return { orders: washed.length, kg: kgOf(new Set(washed.map((x) => x[0]))), rows };
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Average order value, and orders by weekday and by hour (Manila), for scheduling. */
export async function orderPatterns(db: Db, r: Range) {
  const os = await ordersIn(db, r);
  const net = sum(os, (o) => o.total);
  const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  const hour = (at: Date) => (at.getUTCHours() + 8) % 24;
  const hours = [...new Set(os.map((o) => hour(o.createdAt)))];
  const lo = Math.min(7, ...hours);
  const hi = Math.max(20, ...hours);
  return {
    orders: os.length,
    averageOrderValue: os.length ? Math.round(net / os.length) : 0,
    byWeekday: WEEKDAYS.map((d, i) => {
      const o = os.filter((x) => weekday(x.day) === i);
      return { label: d, orders: o.length, net: sum(o, (x) => x.total) };
    }),
    byHour: Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map((h) => ({
      label: `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`,
      orders: os.filter((x) => hour(x.createdAt) === h).length,
    })),
  };
}

/** New customers (first order in the bucket) vs returning ones, and the top customers by net sales. */
export async function customerMix(db: Db, r: Range, b: Bucket, top = 10) {
  const os = await ordersIn(db, r);
  const firsts = await db
    .select({ customerId: order.customerId, first: sql<string>`min(${order.businessDay})` })
    .from(order)
    .where(and(eq(order.kind, 'laundry'), ne(order.status, 'voided')))
    .groupBy(order.customerId);
  const firstOf = new Map(firsts.map((f) => [f.customerId, String(f.first)]));
  const mix = bucketsIn(r, b).map((k) => {
    const who = new Set(os.filter((o) => bucketOf(o.day, b) === k).map((o) => o.customerId));
    const fresh = [...who].filter((c) => bucketOf(firstOf.get(c)!, b) === k).length;
    return { bucket: k, new: fresh, returning: who.size - fresh };
  });
  const byCustomer = new Map<string, { customerId: string; name: string; orders: number; net: number }>();
  for (const o of os) {
    const c = byCustomer.get(o.customerId) ?? { customerId: o.customerId, name: o.customerName, orders: 0, net: 0 };
    c.orders += 1;
    c.net += o.total;
    byCustomer.set(o.customerId, c);
  }
  const who = new Set(os.map((o) => o.customerId));
  const fresh = [...who].filter((c) => firstOf.get(c)! >= r.from).length;
  return {
    mix,
    totals: { customers: who.size, new: fresh, returning: who.size - fresh },
    top: [...byCustomer.values()].sort((a, b2) => b2.net - a.net || a.name.localeCompare(b2.name)).slice(0, top),
  };
}

/** What's still owed, aged from the order date: 0–7, 8–30 and 30+ days. Voided orders are left out. */
/** Unpaid: what is still owed today on laundry orders taken in the range (voided orders and old balances left out). */
export async function unpaidIn(db: Db, r: Range) {
  const rows = await db
    .select({ due: sql<number>`(${order.total} - coalesce((select sum(p.amount) from payment p where p.order_id = "order".id), 0))::int` })
    .from(order)
    .where(and(eq(order.kind, 'laundry'), ne(order.status, 'voided'), gte(order.businessDay, r.from), lte(order.businessDay, r.to)));
  const owing = rows.filter((o) => o.due > 0);
  return { orders: owing.length, amount: sum(owing, (o) => o.due) };
}

export async function unpaidAging(db: Db, now: Date) {
  const today = manilaDay(now);
  const rows = await db
    .select({
      id: order.id,
      number: order.number,
      customerId: order.customerId,
      name: customer.name,
      day: order.businessDay,
      due: sql<number>`(${order.total} - coalesce((select sum(p.amount) from payment p where p.order_id = "order".id), 0))::int`,
    })
    .from(order)
    .innerJoin(customer, eq(customer.id, order.customerId))
    .where(ne(order.status, 'voided'));
  const owing = rows
    .filter((o) => o.due > 0)
    .map((o) => ({ ...o, age: Math.round((Date.parse(today) - Date.parse(o.day)) / 86_400_000) }))
    .sort((a, b) => b.age - a.age);
  const band = (lo: number, hi: number, label: string) => {
    const xs = owing.filter((o) => o.age >= lo && o.age <= hi);
    return { label, orders: xs.length, amount: sum(xs, (o) => o.due) };
  };
  return { bands: [band(0, 7, 'Up to 7 days'), band(8, 30, '8 – 30 days'), band(31, Infinity, 'Over 30 days')], orders: owing, total: sum(owing, (o) => o.due) };
}

// ── People, owners, vouchers, BIR (ticket 22) ─────────────────────────────
/** Gross payroll as a share of net sales, by month. */
export async function payrollShare(db: Db, r: Range) {
  return (await profitByMonth(db, r)).map((m) => ({ month: m.month, payroll: m.payroll, net: m.net, share: m.net > 0 ? Math.round((m.payroll / m.net) * 1000) / 10 : null }));
}

/** Each owner's balance at the end of each bucket (positive = the shop owes them). */
export async function ownerBalanceTrend(db: Db, r: Range, b: Bucket) {
  const [owners, moves, gOwner] = await Promise.all([listOwners(db), moneyMoves(db, { to: r.to }), gcashOwners(db)]);
  return {
    owners: owners.map((o) => o.name),
    rows: bucketsIn(r, b).map((k) => {
      const end = b === 'day' ? k : monthRange(k).to;
      const bal = balancesFrom(moves.filter((m) => m.day <= end), gOwner);
      return { bucket: k, ...Object.fromEntries(owners.map((o) => [o.name, bal.get(o.id) ?? 0])) } as { bucket: string } & Record<string, number>;
    }),
  };
}

/** Uses and pesos given per voucher, and average order value with and without a voucher. */
export async function voucherReport(db: Db, r: Range) {
  const os = await ordersIn(db, r);
  const codes = await db.select({ id: voucher.id, code: voucher.code }).from(voucher).orderBy(asc(voucher.code));
  const withV = os.filter((o) => o.voucherId);
  const without = os.filter((o) => !o.voucherId);
  const avg = (xs: typeof os) => (xs.length ? Math.round(sum(xs, (o) => o.total) / xs.length) : 0);
  return {
    vouchers: codes
      .map((v) => {
        const used = withV.filter((o) => o.voucherId === v.id);
        return { code: v.code, uses: used.length, given: sum(used, (o) => o.discount), net: sum(used, (o) => o.total) };
      })
      .filter((v) => v.uses > 0),
    given: sum(withV, (o) => o.discount),
    withVoucher: { orders: withV.length, average: avg(withV) },
    withoutVoucher: { orders: without.length, average: avg(without) },
  };
}

/** Expenses missing an OR / invoice no., for BIR follow-up. */
export const missingOr = (db: Db, r: Range) => listExpenses(db, { ...r, missingOr: true });

// ── Today (ticket 19) ─────────────────────────────────────────────────────
/** The owners' day at a glance: orders and kilos in, orders washed, cash and GCash collected, who's on shift. */
export async function todayFigures(db: Db, now: Date) {
  const day = manilaDay(now);
  const r = { from: day, to: day };
  const [os, kilos, money, washed] = await Promise.all([ordersIn(db, r), kilosAndMix(db, r, 'day'), cashVsGcash(db, r, 'day'), ordersWashed(db, r, 'day')]);
  const open = await db
    .select({ name: staff.name, staffId: staff.id, since: attendance.clockIn })
    .from(attendance)
    .innerJoin(staff, eq(staff.id, attendance.staffId))
    .where(openToday(now))
    .orderBy(asc(attendance.clockIn));
  const inToday = new Set(
    (await db.select({ id: attendance.staffId }).from(attendance).where(gte(attendance.clockIn, startOfManilaDay(day)))).map((a) => a.id),
  );
  const active = await db.select().from(staff).where(eq(staff.active, true)).orderBy(asc(staff.name));
  const nowHm = new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(11, 16);
  return {
    day,
    customers: new Set(os.map((o) => o.customerId)).size,
    orders: os.length,
    kg: kilos.rows[0]?.kg ?? 0,
    sales: sum(os, (o) => o.total),
    washed: { orders: washed.orders, kg: washed.kg },
    cash: money[0]?.cash ?? 0,
    gcash: money[0]?.gcash ?? 0,
    onShift: open.map((o) => ({ name: o.name, since: o.since })),
    // Scheduled people whose shift has started but who haven't clocked in today.
    notIn: active.filter((s) => s.dailyRate > 0 && s.shiftStart <= nowHm && s.shiftEnd > nowHm && !inToday.has(s.id)).map((s) => ({ name: s.name, shiftStart: s.shiftStart })),
  };
}

/**
 * What the owners need to act on beyond today's orders: a short or over count, a day nobody closed cash, missing
 * clock-outs, a payday coming with its payroll not paid, and last month's profit split still open.
 */
export async function ownerTodo(db: Db, now: Date) {
  const today = manilaDay(now);
  const out: { bad: boolean; title: string; detail: string; href: string }[] = [];

  const prev = payPeriod(addDays(payPeriod(today).start, -1));
  const lastMonth = addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7);
  // Independent checks, sent together.
  const [[last], [lastSale], review, [run], [worked], [split], [sold]] = await Promise.all([
    // The latest count, today's included, so a short tonight shows tonight.
    db.select().from(cashClosing).where(lte(cashClosing.businessDay, today)).orderBy(desc(cashClosing.businessDay)).limit(1),
    // The latest earlier day that took payments but was never counted, however long ago.
    db.select({ day: payment.businessDay }).from(payment).where(lt(payment.businessDay, today)).orderBy(desc(payment.businessDay)).limit(1),
    attendanceReview(db, { start: prev.start, end: today }, now),
    db.select().from(payrollRun).where(eq(payrollRun.periodStart, prev.start)),
    db.select({ id: attendance.id }).from(attendance).where(and(gte(attendance.clockIn, startOfManilaDay(prev.start)), lt(attendance.clockIn, startOfManilaDay(addDays(prev.end, 1))))).limit(1),
    db.select({ status: profitAllocation.status }).from(profitAllocation).where(eq(profitAllocation.month, lastMonth)),
    db.select({ id: order.id }).from(order).where(and(gte(order.businessDay, `${lastMonth}-01`), lt(order.businessDay, `${today.slice(0, 7)}-01`))).limit(1),
  ]);
  if (last && last.difference !== 0)
    out.push({
      bad: last.difference < 0,
      title: `Cash came up ${last.difference < 0 ? 'short' : 'over'} ${peso(Math.abs(last.difference))} ${last.businessDay === today ? 'today' : `on ${shortDay(last.businessDay)}`}`,
      detail: `Expected ${peso(last.expected)}, counted ${peso(last.counted)}`,
      href: '/admin/cash',
    });
  if (lastSale && (!last || lastSale.day > last.businessDay))
    out.push({ bad: false, title: `Cash wasn’t closed on ${shortDay(lastSale.day)}`, detail: 'The next count covers every day since the last one, so a short can’t be traced to one day.', href: '/admin/cash' });

  const missing = review.filter((r) => r.days.some((d) => d.missingClockOut));
  const missingCount = review.reduce((n, r) => n + r.days.filter((d) => d.missingClockOut).length, 0);
  if (missingCount)
    out.push({ bad: true, title: `${missingCount} missing clock-out${missingCount === 1 ? '' : 's'}`, detail: `${missing.map((r) => r.name).join(', ')} · fix before payroll`, href: '/admin/attendance' });

  const payDay = payDateOf(prev);
  if (worked && run?.status !== 'paid' && daysBetween(today, payDay) <= 3)
    out.push({
      bad: today > payDay,
      title: `${shortDay(prev.start)} – ${shortDay(prev.end)} payroll ${run ? `is ${run.status === 'draft' ? 'still a draft' : 'approved, not paid'}` : 'isn’t made yet'}`,
      detail: today > payDay ? `Payday was ${shortDay(payDay)}` : `Payday ${payDay === today ? 'is today' : shortDay(payDay)}`,
      href: '/admin/payroll',
    });

  if (sold && split?.status !== 'approved')
    out.push({ bad: false, title: `${monthName(lastMonth)}’s profit split isn’t approved`, detail: 'Approving it closes the month’s books.', href: '/admin/owners/profit' });
  return out;
}
