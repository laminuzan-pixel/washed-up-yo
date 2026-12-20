// Change history: append-only. This module only adds and reads entries; nothing updates or deletes them.
import { and, desc, eq, inArray } from 'drizzle-orm';
import { attendance, cashClosing, changeHistory, customer, expense, expenseCategory, order, ownerInvestment, payment, staff } from '@/db/schema';
import type { Db, Tx } from '@/db/types';
import type { Ctx } from '@/db/write';
import { peso } from '@/domain/money';
import { orderNumber } from '@/domain/pricing';
import { actorRef } from '@/domain/result';
import { manilaDateTime, manilaDay, manilaTime, shortDay } from '@/domain/time';
import { personNames } from './identity';

/** Records only the fields that changed. Returns false when nothing changed. */
export async function recordChange(
  tx: Tx,
  ctx: Ctx,
  entry: { entity: string; entityId: string; reason?: string | null; before: Record<string, unknown>; after: Record<string, unknown> },
) {
  const keys = Object.keys(entry.after).filter((k) => JSON.stringify(entry.before[k] ?? null) !== JSON.stringify(entry.after[k] ?? null));
  if (!keys.length) return false;
  const pick = (o: Record<string, unknown>) => Object.fromEntries(keys.map((k) => [k, o[k] ?? null]));
  await tx.insert(changeHistory).values({
    entity: entry.entity,
    entityId: entry.entityId,
    reason: entry.reason?.trim() || null,
    before: pick(entry.before),
    after: pick(entry.after),
    createdAt: ctx.now,
    createdBy: actorRef(ctx.actor),
  });
  return true;
}

const FIELD: Record<string, string> = {
  amount: 'Amount',
  method: 'Method',
  categoryId: 'Category',
  description: 'Details',
  paidBy: 'Paid from',
  supplier: 'Supplier',
  orInvoiceNo: 'OR no.',
  ownerId: 'Owner',
  day: 'Date',
  note: 'What it was for',
  receiptKey: 'Receipt',
  businessDay: 'Date',
  clockIn: 'Clocked in',
  clockOut: 'Clocked out',
  load: 'Load',
  voucher: 'Voucher',
  pickupOn: 'Pickup',
  instructions: 'Note',
  counted: 'Counted',
  status: 'Status',
  refunded: 'Refunded',
  dropOff: 'Drop-off',
  readyAt: 'Ready',
  collectedAt: 'Collected',
};
const RECORD: Record<string, string> = { expense: 'Expense', payment: 'Payment', attendance: 'Attendance', order: 'Order', cash_closing: 'Cash closing', investment: 'Investment' };

/**
 * Change history in words: each entry's record ("Expense", "LPG refill · Nov 17") and its changes as labelled before/after
 * text ("Amount", "₱1,010.00" → "₱1,100.00").
 */
export async function describeHistory(db: Db, rows: Awaited<ReturnType<typeof listHistory>>) {
  const ids = (entity: string) => [...new Set(rows.filter((r) => r.entity === entity).map((r) => r.entityId))];
  const [expenses, payments, shifts, orders, closings, investments, categories, names] = await Promise.all([
    ids('expense').length ? db.select({ id: expense.id, description: expense.description, day: expense.businessDay, category: expenseCategory.name }).from(expense).innerJoin(expenseCategory, eq(expenseCategory.id, expense.categoryId)).where(inArray(expense.id, ids('expense'))) : [],
    ids('payment').length ? db.select({ id: payment.id, number: order.number, name: customer.name }).from(payment).innerJoin(order, eq(order.id, payment.orderId)).innerJoin(customer, eq(customer.id, order.customerId)).where(inArray(payment.id, ids('payment'))) : [],
    ids('attendance').length ? db.select({ id: attendance.id, at: attendance.clockIn, name: staff.name }).from(attendance).innerJoin(staff, eq(staff.id, attendance.staffId)).where(inArray(attendance.id, ids('attendance'))) : [],
    ids('order').length ? db.select({ id: order.id, number: order.number, name: customer.name }).from(order).innerJoin(customer, eq(customer.id, order.customerId)).where(inArray(order.id, ids('order'))) : [],
    ids('cash_closing').length ? db.select({ id: cashClosing.id, day: cashClosing.businessDay }).from(cashClosing).where(inArray(cashClosing.id, ids('cash_closing'))) : [],
    ids('investment').length ? db.select({ id: ownerInvestment.id, note: ownerInvestment.note, day: ownerInvestment.day }).from(ownerInvestment).where(inArray(ownerInvestment.id, ids('investment'))) : [],
    db.select({ id: expenseCategory.id, name: expenseCategory.name }).from(expenseCategory),
    personNames(db),
  ]);
  const label = new Map<string, string>([
    ...expenses.map((e) => [e.id, `${e.description || e.category} · ${shortDay(e.day)}`] as const),
    ...closings.map((c) => [c.id, `Cash count · ${shortDay(c.day)}`] as const),
    ...investments.map((i) => [i.id, `${i.note} · ${shortDay(i.day)}`] as const),
    ...[...payments, ...orders].map((p) => [p.id, `${orderNumber(p.number)} · ${p.name}`] as const),
    ...shifts.map((a) => [a.id, `${a.name} · ${new Date(`${manilaDay(a.at)}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })}`] as const),
  ]);
  const category = new Map(categories.map((c) => [c.id, c.name]));
  const show = (key: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return '—';
    if ((key === 'amount' || key === 'counted' || key === 'refunded') && typeof v === 'number') return peso(v);
    if (key === 'receiptKey') return 'Attached';
    if (key === 'method') return v === 'gcash' ? 'GCash' : v === 'cash' ? 'Cash' : String(v);
    if (key === 'categoryId') return category.get(String(v)) ?? 'Unknown';
    if (key === 'paidBy') return v === 'shop' ? 'Shop' : `${names.get(String(v)) ?? 'Unknown'} (personally)`;
    if (key === 'businessDay' || key === 'pickupOn' || key === 'day') return shortDay(String(v));
    if (key === 'ownerId') return names.get(`owner:${v}`) ?? 'Unknown';
    if (key === 'clockIn' || key === 'clockOut') return manilaTime(new Date(String(v)));
    if (key === 'dropOff' || key === 'readyAt' || key === 'collectedAt') return manilaDateTime(new Date(String(v)));
    return String(v);
  };
  return rows.map((r) => ({
    ...r,
    record: RECORD[r.entity] ?? r.entity,
    name: label.get(r.entityId) ?? 'Removed record',
    changes: Object.keys(r.after).map((k) => ({ field: FIELD[k] ?? k, before: show(k, r.before[k]), after: show(k, r.after[k]) })),
  }));
}

export async function listHistory(db: Db, f: { entity?: string; entityId?: string; limit?: number }) {
  const rows = await db
    .select()
    .from(changeHistory)
    .where(and(f.entity ? eq(changeHistory.entity, f.entity) : undefined, f.entityId ? eq(changeHistory.entityId, f.entityId) : undefined))
    .orderBy(desc(changeHistory.id))
    .limit(f.limit ?? 200);
  const names = await personNames(db);
  return rows.map((r) => ({
    ...r,
    before: r.before as Record<string, unknown>,
    after: r.after as Record<string, unknown>,
    by: names.get(r.createdBy) ?? 'Unknown',
  }));
}
