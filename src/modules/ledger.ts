// The ledger: every money movement as one dated list. Drawer cash, GCash and owner balances derive from it.
import { and, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import {
  cashAdvance,
  cashMovement,
  customer,
  expense,
  expenseCategory,
  order,
  owner,
  payment,
  payrollLine,
  payrollRun,
  profitAllocation,
  profitPayout,
  setting,
  staff,
} from '@/db/schema';
import type { Db, Tx } from '@/db/types';
import { orderNumber } from '@/domain/pricing';

export type MoveKind =
  | 'payment'
  | 'refund'
  | 'gcash_change'
  | 'adjustment'
  | 'remittance'
  | 'expense'
  | 'cash_advance'
  | 'payroll_payout'
  | 'profit_payout';

export type Move = {
  at: Date;
  day: string;
  kind: MoveKind;
  description: string;
  /** Change to the drawer. */
  cash: number;
  /** Change to the shop GCash account. */
  gcash: number;
  /** An owner whose balance this changes directly (paid for the shop: +, received: −). */
  ownerId: string | null;
  ownerDelta: number;
  by: string;
  link?: string;
};

export const MOVE_LABEL: Record<MoveKind, string> = {
  payment: 'Payment',
  refund: 'Refund',
  gcash_change: 'GCash change',
  adjustment: 'Adjustment',
  remittance: 'Remittance',
  expense: 'Expense',
  cash_advance: 'Cash advance',
  payroll_payout: 'Payroll payout',
  profit_payout: 'Profit payout',
};

type Range = { from?: string; to?: string };
const inRange = (col: PgColumn, r: Range): SQL | undefined => and(r.from ? gte(col, r.from) : undefined, r.to ? lte(col, r.to) : undefined);
const ownerOf = (paidBy: string) => (paidBy.startsWith('owner:') ? paidBy.slice('owner:'.length) : null);

/**
 * Every money movement in a day range, oldest first.
 * shortcut: reads whole tables per range and merges in JS; fine for one shop's volume, move to SQL UNION if it grows.
 */
export async function moneyMoves(q: Db | Tx, r: Range = {}): Promise<Move[]> {
  const moves: Move[] = [];
  // Independent reads, sent together: one round trip's wait instead of six.
  const [pays, cashMoves, exps, advs, runs, profits] = await Promise.all([
    q
      .select({ p: payment, number: order.number, name: customer.name, holder: owner.name })
      .from(payment)
      .innerJoin(order, eq(order.id, payment.orderId))
      .innerJoin(customer, eq(customer.id, order.customerId))
      .leftJoin(owner, eq(owner.id, payment.heldBy))
      .where(inRange(payment.businessDay, r)),
    q.select().from(cashMovement).where(inRange(cashMovement.businessDay, r)),
    q
      .select({ e: expense, category: expenseCategory.name })
      .from(expense)
      .innerJoin(expenseCategory, eq(expenseCategory.id, expense.categoryId))
      .where(inRange(expense.businessDay, r)),
    q.select({ a: cashAdvance, name: staff.name }).from(cashAdvance).innerJoin(staff, eq(staff.id, cashAdvance.staffId)).where(inRange(cashAdvance.businessDay, r)),
    q
      .select({
        run: payrollRun,
        net: sql<number>`coalesce(sum(${payrollLine.basic} + ${payrollLine.allowance} + ${payrollLine.overtime} - ${payrollLine.undertime} + ${payrollLine.adjustment} - ${payrollLine.advanceDeduction}), 0)::int`,
      })
      .from(payrollRun)
      .leftJoin(payrollLine, eq(payrollLine.runId, payrollRun.id))
      .where(and(eq(payrollRun.status, 'paid'), inRange(payrollRun.paidDay, r)))
      .groupBy(payrollRun.id),
    q
      .select({ p: profitPayout, month: profitAllocation.month })
      .from(profitPayout)
      .innerJoin(profitAllocation, eq(profitAllocation.id, profitPayout.allocationId))
      .where(inRange(profitPayout.businessDay, r)),
  ]);

  for (const { p, number, name, holder } of pays) {
    // Cash an owner took away from the counter: they hold it, so they owe the shop that much (a refund, that much less).
    const held = p.method === 'cash' ? p.heldBy : null;
    moves.push({
      at: p.createdAt,
      day: p.businessDay,
      kind: p.isRefund ? 'refund' : 'payment',
      description: `${orderNumber(number)} · ${name} · ${p.method === 'gcash' ? 'GCash' : held ? `cash held by ${holder}` : 'cash'}`,
      cash: p.method === 'cash' && !held ? p.amount : 0,
      gcash: p.method === 'gcash' ? p.amount : 0,
      ownerId: held,
      ownerDelta: held ? -p.amount : 0,
      by: p.createdBy,
      link: `/admin/orders?order=${p.orderId}`,
    });
  }

  for (const m of cashMoves)
    moves.push({
      at: m.createdAt,
      day: m.businessDay,
      kind: m.kind as MoveKind,
      description: m.reason ?? '',
      cash: m.cash,
      gcash: m.gcash,
      ownerId: m.ownerId,
      ownerDelta: m.ownerDelta,
      by: m.createdBy,
      link: m.orderId ? `/admin/orders?order=${m.orderId}` : undefined,
    });

  for (const { e, category } of exps) {
    const owner = ownerOf(e.paidBy);
    moves.push({
      at: e.createdAt,
      day: e.businessDay,
      kind: 'expense',
      description: `${e.description} · ${category}${e.orInvoiceNo ? '' : ' · no OR'}`,
      cash: !owner && e.method === 'cash' ? -e.amount : 0,
      gcash: !owner && e.method === 'gcash' ? -e.amount : 0,
      ownerId: owner,
      ownerDelta: owner ? e.amount : 0,
      by: e.createdBy,
      link: `/admin/expenses?edit=${e.id}`,
    });
  }

  for (const { a, name } of advs) {
    const owner = ownerOf(a.paidFrom);
    moves.push({
      at: a.createdAt,
      day: a.businessDay,
      kind: a.paidFrom === 'adjustment' ? 'adjustment' : 'cash_advance',
      description: a.paidFrom === 'adjustment' ? `${name}’s advance balance · ${a.reason ?? ''}` : `Cash advance · ${name}`,
      cash: a.paidFrom === 'shop' ? -a.amount : 0,
      gcash: 0,
      ownerId: owner,
      ownerDelta: owner ? a.amount : 0,
      by: a.createdBy,
    });
  }

  for (const { run, net } of runs) {
    const owner = ownerOf(run.paidFrom ?? 'shop');
    const gcash = run.paidFrom === 'shop:gcash';
    moves.push({
      at: run.paidAt ?? run.createdAt,
      day: run.paidDay!,
      kind: 'payroll_payout',
      description: `Payroll ${run.periodStart} – ${run.periodEnd}`,
      cash: owner || gcash ? 0 : -net,
      gcash: gcash ? -net : 0,
      ownerId: owner,
      ownerDelta: owner ? net : 0,
      by: run.approvedBy ?? run.createdBy,
      link: `/admin/payroll?run=${run.id}`,
    });
  }

  for (const { p, month } of profits)
    moves.push({
      at: p.createdAt,
      day: p.businessDay,
      kind: 'profit_payout',
      description: `Profit for ${month}`,
      cash: p.method === 'cash' ? -p.amount : 0,
      gcash: p.method === 'gcash' ? -p.amount : 0,
      ownerId: p.ownerId,
      // Kept from money they hold: they owe the shop that much less.
      ownerDelta: p.method === 'held' ? p.amount : 0,
      by: p.createdBy,
    });

  return moves.sort((a, b) => a.day.localeCompare(b.day) || a.at.getTime() - b.at.getTime());
}

/** The owner the shop's GCash account belongs to, if set. */
export async function gcashOwner(q: Db | Tx): Promise<string | null> {
  const [row] = await q.select().from(setting).where(eq(setting.key, 'gcashOwner'));
  return (row?.value as string | undefined) ?? null;
}

/** Who owned the shop GCash from when, oldest first. Before the first change, the owner set at the time counts from the start. */
export type GcashOwners = { ownerId: string; from: string }[];

export async function gcashOwners(q: Db | Tx): Promise<GcashOwners> {
  const rows = await q.select().from(setting).where(inArray(setting.key, ['gcashOwner', 'gcashOwnerHistory']));
  const history = rows.find((r) => r.key === 'gcashOwnerHistory')?.value as GcashOwners | undefined;
  if (history?.length) return history;
  const current = rows.find((r) => r.key === 'gcashOwner')?.value as string | undefined;
  return current ? [{ ownerId: current, from: new Date(0).toISOString() }] : [];
}

/** The GCash account's owner at an instant. */
export function gcashOwnerAt(owners: GcashOwners, at: Date): string | null {
  let id: string | null = null;
  for (const o of owners) if (new Date(o.from) <= at) id = o.ownerId;
  return id;
}

/**
 * What the shop and each owner owe each other: what they paid for the shop, minus remittances, plus adjustments,
 * and for the GCash account's owner at the time minus every peso that entered the shop GCash (plus every peso that left it).
 * Positive = the shop owes the owner.
 */
export function balancesFrom(moves: Move[], owners: GcashOwners) {
  const out = new Map<string, number>();
  const add = (id: string, n: number) => out.set(id, (out.get(id) ?? 0) + n);
  for (const m of moves) {
    if (m.ownerId && m.ownerDelta) add(m.ownerId, m.ownerDelta);
    // Every shop-GCash move changes what the account's holder owes, a payout to the holder too: that money
    // leaves the shop GCash and becomes theirs, so they owe the shop that much less.
    const gOwner = m.gcash ? gcashOwnerAt(owners, m.at) : null;
    if (gOwner) add(gOwner, -m.gcash);
  }
  return out;
}
