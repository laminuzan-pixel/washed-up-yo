// Payments: recording payments with change, payment status, taking a payment on an order.
import { eq, sql } from 'drizzle-orm';
import { cashMovement, order, payment } from '@/db/schema';
import type { Db, Tx } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import { peso } from '@/domain/money';
import { orderNumber } from '@/domain/pricing';
import { actorRef, error, success, type ErrorResult } from '@/domain/result';
import { manilaDay } from '@/domain/time';
import { checkEdit } from './cash';
import { recordChange } from './history';

export type Method = 'cash' | 'gcash';
export type OrderRow = typeof order.$inferSelect;

/** Locks the order row for the rest of the transaction, so two taps can't both pay the same balance. */
export async function lockOrder(tx: Tx, orderId: string): Promise<OrderRow | undefined> {
  if (!/^[0-9a-f-]{36}$/.test(orderId)) return undefined;
  const [row] = await tx.select().from(order).where(eq(order.id, orderId)).for('update');
  return row;
}

/** Net money received on an order (refunds are negative payments). */
export async function paidOn(db: Db, orderId: string): Promise<number> {
  const [r] = await db.select({ paid: sql<number>`coalesce(sum(${payment.amount}), 0)::int` }).from(payment).where(eq(payment.orderId, orderId));
  return r.paid;
}

export const balanceOf = (o: OrderRow, paid: number) => (o.status === 'voided' ? 0 : o.total - paid);

export function checkOffered(offered: number | undefined): ErrorResult | null {
  if (offered === undefined) return null;
  return Number.isInteger(offered) && offered > 0 ? null : error('Enter an amount above ₱0', 'Or leave it empty to take the full balance.', 'amount');
}

/**
 * Records a payment of never more than what's due. Change is always handed back in cash: for a GCash
 * overpayment the extra stays in GCash and the change leaves the drawer. An empty amount means the full balance.
 */
export async function recordPayment(tx: Tx, ctx: Ctx, o: OrderRow, method: Method, offered: number | undefined, due: number) {
  const amount = Math.min(offered ?? due, due);
  const change = offered !== undefined && offered > due ? offered - due : 0;
  const businessDay = manilaDay(ctx.now);
  const by = actorRef(ctx.actor);
  // An owner off the counter tablet keeps the cash they take; it never reaches the drawer.
  const heldBy = method === 'cash' && ctx.actor.kind === 'owner' && !ctx.actor.deviceId ? ctx.actor.ownerId : null;
  await tx.insert(payment).values({ orderId: o.id, method, amount, heldBy, businessDay, createdAt: ctx.now, createdBy: by });
  if (change && method === 'gcash')
    await tx.insert(cashMovement).values({
      businessDay,
      kind: 'gcash_change',
      gcash: change,
      cash: -change,
      orderId: o.id,
      reason: `GCash change for ${orderNumber(o.number)}`,
      createdAt: ctx.now,
      createdBy: by,
    });
  return { amount, change, due: due - amount };
}

export const methodLabel = (m: Method) => (m === 'cash' ? 'cash' : 'GCash');
export const changeText = (change: number) => (change ? ` Give ${peso(change)} change in cash.` : '');

export type PaymentInput = { orderId: string; method: Method; offered?: number; idempotencyKey?: string };

/** Takes Cash or GCash on an unpaid or partial order. */
export async function takePayment(ctx: Ctx, input: PaymentInput) {
  if (input.method !== 'cash' && input.method !== 'gcash') return error('Choose Cash or GCash', undefined, 'method');
  const bad = checkOffered(input.offered);
  if (bad) return bad;
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const o = await lockOrder(tx, input.orderId);
    if (!o) return error('Pick an order first', 'That order wasn’t found.');
    const no = orderNumber(o.number);
    if (o.status === 'voided') return error(`${no} is voided`, 'Voided orders can’t take payments.');
    const due = balanceOf(o, await paidOn(tx, o.id));
    if (due <= 0) return error(`${no} is already fully paid`, 'No payment recorded.');
    const r = await recordPayment(tx, ctx, o, input.method, input.offered, due);
    return success(
      { ...r, orderNumber: no },
      `${peso(r.amount)} ${methodLabel(input.method)} received for ${no}`,
      (r.due > 0 ? `${peso(r.due)} still due.` : 'Fully paid.') + changeText(r.change),
    );
  });
}

/** Cash and GCash received today: payments and refunds plus other movements such as GCash change. */
export async function moneyTotals(db: Db, day: string) {
  const [p] = await db
    .select({
      cash: sql<number>`coalesce(sum(${payment.amount}) filter (where ${payment.method} = 'cash'), 0)::int`,
      gcash: sql<number>`coalesce(sum(${payment.amount}) filter (where ${payment.method} = 'gcash'), 0)::int`,
    })
    .from(payment)
    .where(eq(payment.businessDay, day));
  const [m] = await db
    .select({ cash: sql<number>`coalesce(sum(${cashMovement.cash}), 0)::int`, gcash: sql<number>`coalesce(sum(${cashMovement.gcash}), 0)::int` })
    .from(cashMovement)
    .where(eq(cashMovement.businessDay, day));
  return { cash: p.cash + m.cash, gcash: p.gcash + m.gcash };
}

/**
 * Fixes a payment's amount or method under the closing rules, within what the order still allows.
 * shortcut: GCash change already paid out for this payment is left as it was; void and re-take if that is wrong.
 */
export async function editPayment(ctx: Ctx, input: { paymentId: string; amount: number; method: Method; reason?: string; idempotencyKey?: string }) {
  if (!/^[0-9a-f-]{36}$/.test(input.paymentId ?? '')) return error('That payment wasn’t found');
  if (!Number.isInteger(input.amount) || input.amount <= 0) return error('Enter an amount above ₱0', undefined, 'amount');
  if (input.method !== 'cash' && input.method !== 'gcash') return error('Choose Cash or GCash', undefined, 'method');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [p] = await tx.select().from(payment).where(eq(payment.id, input.paymentId));
    if (!p || p.isRefund) return error('That payment can’t be changed', p ? 'Refunds come from voids and stay as they are.' : undefined);
    const o = (await lockOrder(tx, p.orderId))!;
    const no = orderNumber(o.number);
    if (o.status === 'voided') return error(`${no} is voided`, 'Its payments were refunded and stay as they are.');
    // Laundry only leaves fully paid; a released order's payments must keep covering it (the method can still be fixed).
    if (o.status === 'collected' && o.kind !== 'balance_adjustment' && input.amount < p.amount)
      return error(`${no} was already released`, `Its payments must still cover ${peso(o.total)}. Only the method can be changed.`, 'amount');
    const denied = await checkEdit(tx, ctx, { createdBy: p.createdBy, day: p.businessDay }, input.reason);
    if (denied) return denied;
    const most = balanceOf(o, await paidOn(tx, o.id)) + p.amount;
    if (input.amount > most) return error(`At most ${peso(most)} for this payment`, `${no} totals ${peso(o.total)}.`, 'amount');
    const after = { amount: input.amount, method: input.method };
    const changed = await recordChange(tx, ctx, { entity: 'payment', entityId: p.id, reason: input.reason, before: { amount: p.amount, method: p.method }, after });
    if (!changed) return success({ paymentId: p.id }, 'Nothing changed');
    // Changed to GCash, it went to the GCash account, not into an owner's hands.
    await tx.update(payment).set({ ...after, ...(input.method === 'gcash' ? { heldBy: null } : {}) }).where(eq(payment.id, p.id));
    return success({ paymentId: p.id }, `Payment updated · ${peso(input.amount)} ${methodLabel(input.method)} for ${no}`);
  });
}
