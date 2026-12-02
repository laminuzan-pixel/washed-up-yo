// Customers: records, search by name or phone, recent customers.
import { and, asc, desc, eq, inArray, isNull, max, or, sql } from 'drizzle-orm';
import { customer, order, orderLine, payment, voucherUse } from '@/db/schema';
import type { Db } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import { peso } from '@/domain/money';
import { describeLoad, orderNumber, statusLabel } from '@/domain/pricing';
import { actorRef, error, ownerOnly, success } from '@/domain/result';
import { manilaDay } from '@/domain/time';
import { recordChange } from './history';
import { personNames } from './identity';
import { lockOrder, paidOn } from './payments';

/** Lower case, single spaces, trimmed: "  Maria   Santos " and "maria santos" are the same name. */
export const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
const digits = (s: string) => s.replace(/\D/g, '');

/** `owes`: unpaid on all their orders (old balances included), so the counter sees it at drop-off. */
export type CustomerSummary = { id: string; name: string; phone: string | null; owes: number };

/** Part of the normalized name, or at least 3 digits of the phone. */
const matches = (q: string, d: string) =>
  or(
    sql`strpos(${customer.normalizedName}, ${q}) > 0`,
    d.length >= 3 ? sql`strpos(regexp_replace(coalesce(${customer.phone}, ''), '\\D', '', 'g'), ${d}) > 0` : undefined,
  );
// Written out in full for the same reason as paidSum below.
const owes = sql<number>`coalesce((select sum(o.total - coalesce((select sum(p.amount) from payment p where p.order_id = o.id), 0)) from "order" o where o.customer_id = "customer".id and o.status <> 'voided'), 0)::int`;
const summary = { id: customer.id, name: customer.name, phone: customer.phone, owes };

/** Finds customers by part of their name (case- and whitespace-insensitive) or part of their phone. */
export async function searchCustomers(db: Db, query: string, limit = 10): Promise<CustomerSummary[]> {
  const q = normalizeName(query);
  if (!q) return [];
  const d = digits(query);
  return db
    .select(summary)
    .from(customer)
    .where(and(isNull(customer.mergedInto), matches(q, d)))
    // An exact name first, so the limit can never hide it and invite a duplicate.
    .orderBy(desc(sql`${customer.normalizedName} = ${q}`), customer.name)
    .limit(limit);
}

/** Customers with the latest orders, newest first, for one-tap tiles. */
export async function recentCustomers(db: Db, limit = 8): Promise<CustomerSummary[]> {
  const last = max(order.createdAt);
  return db
    .select(summary)
    .from(customer)
    .innerJoin(order, eq(order.customerId, customer.id))
    .where(isNull(customer.mergedInto))
    .groupBy(customer.id)
    .orderBy(desc(last))
    .limit(limit);
}

// ── Owners' customer pages ────────────────────────────────────────────────
// Written out in full: Drizzle drops table names inside sql``, which would turn this into an uncorrelated subquery.
const paidSum = sql<number>`coalesce((select sum(p.amount) from payment p where p.order_id = "order".id), 0)::int`;
const dueOf = sql<number>`(case when ${order.status} = 'voided' then 0 else ${order.total} - ${paidSum} end)::int`;

/** Customers with their order count, last visit and outstanding balance; merged duplicates are left out. */
export async function listCustomers(db: Db, query: string, limit = 100) {
  const q = normalizeName(query);
  return db
    .select({
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      orders: sql<number>`count(${order.id})::int`,
      lastVisit: sql<string | null>`max(${order.businessDay})`,
      balance: sql<number>`coalesce(sum(${dueOf}), 0)::int`,
    })
    .from(customer)
    .leftJoin(order, eq(order.customerId, customer.id))
    .where(and(isNull(customer.mergedInto), q ? matches(q, digits(query)) : undefined))
    .groupBy(customer.id)
    .orderBy(desc(sql`coalesce(sum(${dueOf}), 0)`), asc(customer.name))
    .limit(limit);
}

/** A customer's open orders, order history, payments and outstanding balance. */
export async function customerPage(db: Db, customerId: string) {
  if (!/^[0-9a-f-]{36}$/.test(customerId)) return null;
  const [c] = await db.select().from(customer).where(eq(customer.id, customerId));
  if (!c) return null;
  const orders = await db.select({ o: order, paid: paidSum }).from(order).where(eq(order.customerId, customerId)).orderBy(desc(order.number));
  const lines = orders.length ? await db.select().from(orderLine).where(inArray(orderLine.orderId, orders.map((r) => r.o.id))) : [];
  const history = orders.map(({ o, paid }) => ({
    id: o.id,
    number: orderNumber(o.number),
    kind: o.kind,
    status: o.status,
    statusLabel: o.kind === 'balance_adjustment' ? 'Balance adjustment' : statusLabel[o.status],
    day: o.businessDay,
    load: describeLoad(lines.filter((l) => l.orderId === o.id)),
    total: o.total,
    paid,
    due: o.status === 'voided' ? 0 : o.total - paid,
    note: o.kind === 'balance_adjustment' ? o.instructions : o.voidReason,
  }));
  const ids = orders.map((r) => r.o.id);
  const names = await personNames(db);
  const pays = ids.length ? await db.select().from(payment).where(inArray(payment.orderId, ids)).orderBy(desc(payment.createdAt)) : [];
  const numberOf = new Map(history.map((h) => [h.id, h.number]));
  const merged = await db.select({ id: customer.id, name: customer.name }).from(customer).where(eq(customer.mergedInto, customerId));
  return {
    ...c,
    balance: history.reduce((t, h) => t + h.due, 0),
    openOrders: history.filter((h) => h.due > 0 || (h.status !== 'collected' && h.status !== 'voided')).reverse(),
    history,
    payments: pays.map((p) => ({ ...p, orderNumber: numberOf.get(p.orderId)!, by: names.get(p.createdBy) ?? 'Unknown' })),
    merged,
  };
}

/** Moves every order and voucher use from a duplicate to the kept customer; the duplicate stays only as a pointer. */
export async function mergeCustomers(ctx: Ctx, input: { keepId: string; mergeId: string }) {
  const denied = ownerOnly(ctx.actor, 'merge customers');
  if (denied) return denied;
  if (!input.keepId || !input.mergeId || input.keepId === input.mergeId) return error('Pick two different customers', undefined, 'mergeId');
  return runWrite(ctx.db, undefined, async (tx) => {
    const ids = [input.keepId, input.mergeId].filter((x) => /^[0-9a-f-]{36}$/.test(x));
    const both = ids.length ? await tx.select().from(customer).where(inArray(customer.id, ids)) : [];
    const keep = both.find((c) => c.id === input.keepId);
    const dup = both.find((c) => c.id === input.mergeId);
    if (!keep || !dup || keep.mergedInto || dup.mergedInto) return error('One of those customers wasn’t found', undefined, 'mergeId');
    await tx.update(order).set({ customerId: keep.id }).where(eq(order.customerId, dup.id));
    await tx.update(voucherUse).set({ customerId: keep.id }).where(eq(voucherUse.customerId, dup.id));
    await tx.update(customer).set({ mergedInto: keep.id }).where(eq(customer.id, dup.id));
    if (!keep.phone && dup.phone) await tx.update(customer).set({ phone: dup.phone }).where(eq(customer.id, keep.id));
    return success({ id: keep.id }, `${dup.name} merged into ${keep.name}`, 'Their orders and payments now belong to one customer.');
  });
}

/**
 * Enters an amount a customer owed before launch. It becomes a balance-adjustment order with no lines, already
 * handed over, so it stays off the status board and is collected at the counter like any other payment.
 */
export async function adjustCustomerBalance(ctx: Ctx, input: { customerId: string; amount: number; reason: string; owedSince?: string; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'adjust customer balances');
  if (denied) return denied;
  if (!Number.isInteger(input.amount) || input.amount <= 0) return error('Enter an amount above ₱0', undefined, 'amount');
  const reason = input.reason?.trim();
  if (!reason) return error('Give a reason for the adjustment', 'e.g. Unpaid from the old workbook.', 'reason');
  // The day it was first owed, so unpaid-balance ageing counts from then, not from when it was typed in.
  const today = manilaDay(ctx.now);
  const since = input.owedSince || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || since > today) return error('Pick the day it was first owed', 'Today or earlier.', 'owedSince');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [c] = /^[0-9a-f-]{36}$/.test(input.customerId) ? await tx.select().from(customer).where(eq(customer.id, input.customerId)) : [];
    if (!c) return error('That customer wasn’t found');
    const [o] = await tx
      .insert(order)
      .values({
        customerId: c.id,
        kind: 'balance_adjustment',
        status: 'collected',
        services: 0,
        addOnFee: 0,
        total: input.amount,
        instructions: reason,
        businessDay: since,
        createdAt: ctx.now,
        createdBy: actorRef(ctx.actor),
      })
      .returning();
    return success({ orderId: o.id }, `${peso(input.amount)} added to ${c.name}’s balance`, `As ${orderNumber(o.number)}: collect it at the counter like any payment.`);
  });
}

/**
 * Corrects an old balance entered by mistake, or writes part of it off: its amount can go down to what has been paid
 * on it (₱0 if nothing), never below. Kept in the change history with the reason.
 */
export async function correctCustomerBalance(ctx: Ctx, input: { orderId: string; amount: number; reason: string; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'correct customer balances');
  if (denied) return denied;
  if (!Number.isInteger(input.amount) || input.amount < 0) return error('Enter ₱0 or more', undefined, 'amount');
  const reason = input.reason?.trim();
  if (!reason) return error('Give a reason for the correction', 'e.g. Typed ₱5,000 for ₱500.', 'reason');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const o = /^[0-9a-f-]{36}$/.test(input.orderId ?? '') ? await lockOrder(tx, input.orderId) : null;
    if (!o || o.kind !== 'balance_adjustment') return error('Only an old balance can be corrected this way');
    const paid = await paidOn(tx, o.id);
    if (input.amount < paid) return error(`At least ${peso(paid)}`, `${peso(paid)} has already been paid on it.`, 'amount');
    const changed = await recordChange(tx, ctx, { entity: 'order', entityId: o.id, reason, before: { amount: o.total }, after: { amount: input.amount } });
    if (!changed) return success({ orderId: o.id }, 'Nothing changed');
    await tx.update(order).set({ total: input.amount }).where(eq(order.id, o.id));
    return success({ orderId: o.id }, `${orderNumber(o.number)} corrected to ${peso(input.amount)}`, input.amount === paid ? 'Nothing more is owed on it.' : `${peso(input.amount - paid)} still owed on it.`);
  });
}
