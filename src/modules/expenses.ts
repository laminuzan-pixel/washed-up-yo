// Expenses: money already spent on the shop, by shop cash / the shop GCash or by an owner personally.
import { and, asc, desc, eq, gte, isNull, lte, or } from 'drizzle-orm';
import { EXPENSE_GROUPS, expense, expenseCategory, type ExpenseGroup } from '@/db/schema';
import type { Db } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import { peso } from '@/domain/money';
import { actorRef, error, ownerOnly, success, warning } from '@/domain/result';
import { manilaDay } from '@/domain/time';
import { checkEdit, monthClosed } from './cash';
import { recordChange } from './history';
import { personNames } from './identity';

export const SHOP = 'shop';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/;

export async function listCategories(db: Db) {
  return db.select().from(expenseCategory).orderBy(asc(expenseCategory.group), asc(expenseCategory.name));
}

export async function saveCategory(ctx: Ctx, input: { id?: string; name: string; group: ExpenseGroup }) {
  const denied = ownerOnly(ctx.actor, 'change expense categories');
  if (denied) return denied;
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!name) return error('Give the category a name', undefined, 'name');
  if (!EXPENSE_GROUPS.includes(input.group)) return error('Pick a group', undefined, 'group');
  return runWrite(ctx.db, undefined, async (tx) => {
    const [clash] = await tx.select().from(expenseCategory).where(eq(expenseCategory.name, name));
    if (clash && clash.id !== input.id) return error(`${name} already exists`, undefined, 'name');
    if (input.id) {
      const [row] = await tx.update(expenseCategory).set({ name, group: input.group }).where(eq(expenseCategory.id, input.id)).returning();
      if (!row) return error('That category no longer exists');
      return success({ id: row.id }, `${name} saved`, `In ${input.group}.`);
    }
    const [row] = await tx.insert(expenseCategory).values({ name, group: input.group, createdAt: ctx.now, createdBy: actorRef(ctx.actor) }).returning();
    return success({ id: row.id }, `${name} added`, `In ${input.group}.`);
  });
}

/** Keys uploadReceiptAction hands out; anything else is refused so an expense can't point at another object. */
export const RECEIPT_KEY = /^receipts\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;

export type ExpenseInput = {
  categoryId: string;
  description: string;
  amount: number;
  /** "shop" or "owner:<id>". */
  paidBy: string;
  method?: 'cash' | 'gcash';
  supplier?: string;
  orInvoiceNo?: string;
  /** Storage key from uploadReceiptAction; '' removes the attachment, undefined leaves it as it is. */
  receiptKey?: string;
  /** Owners may date an expense; staff record today's. */
  day?: string;
  idempotencyKey?: string;
};

export type ExpenseFields = Omit<ExpenseInput, 'idempotencyKey'>;

/** Shared checks for recording and editing. Returns the cleaned values or an error naming the field. */
export async function checkExpense(ctx: Ctx, input: ExpenseFields) {
  if (!Number.isInteger(input.amount) || input.amount <= 0) return error('Enter an amount above ₱0', undefined, 'amount');
  if (!input.categoryId || !UUID.test(input.categoryId)) return error('Pick what the expense was for', undefined, 'categoryId');
  const [cat] = await ctx.db.select().from(expenseCategory).where(eq(expenseCategory.id, input.categoryId));
  if (!cat) return error('Pick what the expense was for', undefined, 'categoryId');
  const paidBy = input.paidBy || SHOP;
  if (paidBy !== SHOP && !paidBy.startsWith('owner:')) return error('Choose who paid', undefined, 'paidBy');
  if (ctx.actor.kind === 'staff' && paidBy !== SHOP)
    return error('Staff can only record shop-cash expenses', 'Expenses an owner paid personally are recorded by that owner.', 'paidBy');
  const today = manilaDay(ctx.now);
  const day = input.day || today;
  if (!DAY.test(day)) return error('Pick a valid date', undefined, 'day');
  if (ctx.actor.kind === 'staff' && day !== today) return error('Staff record today’s expenses only', 'Ask an owner to record an older one.', 'day');
  if (day > today) return error('The date is in the future', undefined, 'day');
  const locked = await monthClosed(ctx.db, day);
  if (locked) return { ...locked, field: 'day' };
  const method = input.method === 'gcash' ? 'gcash' : 'cash';
  if (input.receiptKey && !RECEIPT_KEY.test(input.receiptKey)) return error('That attachment didn’t upload — attach it again', undefined, 'receiptKey');
  return {
    values: {
      categoryId: cat.id,
      description: input.description?.trim().replace(/\s+/g, ' ') || cat.name,
      amount: input.amount,
      paidBy,
      method,
      supplier: input.supplier?.trim() || null,
      orInvoiceNo: input.orInvoiceNo?.trim() || null,
      businessDay: day,
      ...(input.receiptKey !== undefined && { receiptKey: input.receiptKey || null }),
    } as const,
  };
}

export const expenseResult = <T>(data: T, v: { description: string; amount: number; orInvoiceNo: string | null }, verb = 'saved') =>
  v.orInvoiceNo
    ? success(data, `Expense ${verb} · ${v.description} ${peso(v.amount)}`, `OR / Invoice no. ${v.orInvoiceNo}.`)
    : warning(data, `Expense ${verb} · ${v.description} ${peso(v.amount)}`, 'No OR / Invoice no. — it will show as missing in the BIR report.');

export async function recordExpense(ctx: Ctx, input: ExpenseInput) {
  const checked = await checkExpense(ctx, input);
  if ('kind' in checked) return checked;
  const v = checked.values;
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [row] = await tx.insert(expense).values({ ...v, createdAt: ctx.now, createdBy: actorRef(ctx.actor) }).returning({ id: expense.id });
    return expenseResult({ id: row.id }, v);
  });
}

export type ExpenseFilter = {
  from?: string;
  to?: string;
  categoryId?: string;
  group?: string;
  paidBy?: string;
  missingOr?: boolean;
};

export async function listExpenses(db: Db, f: ExpenseFilter) {
  const rows = await db
    .select({ e: expense, categoryName: expenseCategory.name, group: expenseCategory.group })
    .from(expense)
    .innerJoin(expenseCategory, eq(expenseCategory.id, expense.categoryId))
    .where(
      and(
        f.from ? gte(expense.businessDay, f.from) : undefined,
        f.to ? lte(expense.businessDay, f.to) : undefined,
        f.categoryId && UUID.test(f.categoryId) ? eq(expense.categoryId, f.categoryId) : undefined,
        f.group ? eq(expenseCategory.group, f.group as ExpenseGroup) : undefined,
        f.paidBy ? eq(expense.paidBy, f.paidBy) : undefined,
        f.missingOr ? or(isNull(expense.orInvoiceNo), eq(expense.orInvoiceNo, '')) : undefined,
      ),
    )
    .orderBy(desc(expense.businessDay), desc(expense.createdAt));
  const names = await personNames(db);
  return rows.map(({ e, categoryName, group }) => ({
    ...e,
    categoryName,
    group,
    paidByName: e.paidBy === SHOP ? (e.method === 'gcash' ? 'Shop GCash' : 'Shop cash') : (names.get(e.paidBy) ?? 'Unknown'),
    by: names.get(e.createdBy) ?? 'Unknown',
  }));
}

export type ExpenseRow = Awaited<ReturnType<typeof listExpenses>>[number];

/** Edits an expense under the closing rules and records the change. */
export async function editExpense(ctx: Ctx, input: ExpenseFields & { id?: string; reason?: string; idempotencyKey?: string }) {
  if (!UUID.test(input.id ?? '')) return error('That expense wasn’t found');
  const id = input.id!;
  const [old] = await ctx.db.select().from(expense).where(eq(expense.id, id));
  if (!old) return error('That expense wasn’t found');
  const checked = await checkExpense(ctx, { ...input, day: input.day || old.businessDay });
  if ('kind' in checked) return checked;
  const v = checked.values;
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [row] = await tx.select().from(expense).where(eq(expense.id, id)).for('update');
    const denied = await checkEdit(tx, ctx, { createdBy: row.createdBy, day: row.businessDay }, input.reason, v.businessDay);
    if (denied) return denied;
    const before = Object.fromEntries(Object.keys(v).map((k) => [k, row[k as keyof typeof row]]));
    const changed = await recordChange(tx, ctx, { entity: 'expense', entityId: row.id, reason: input.reason, before, after: v });
    if (!changed) return success({ id: row.id }, 'Nothing changed');
    await tx.update(expense).set(v).where(eq(expense.id, row.id));
    return expenseResult({ id: row.id }, v, 'updated');
  });
}

/**
 * Removes an expense entered by mistake (a duplicate, a wrong entry). Owner only, always with a reason; the change
 * history keeps the whole record, and a closed month still can't change.
 */
export async function removeExpense(ctx: Ctx, input: { id: string; reason: string; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'remove expenses');
  if (denied) return denied;
  const reason = input.reason?.trim();
  if (!reason) return error('Give a reason for removing it', 'e.g. Entered twice.', 'reason');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [row] = UUID.test(input.id ?? '') ? await tx.select().from(expense).where(eq(expense.id, input.id)).for('update') : [];
    if (!row) return error('That expense wasn’t found', 'It may already have been removed.');
    const locked = await checkEdit(tx, ctx, { createdBy: row.createdBy, day: row.businessDay }, reason);
    if (locked) return locked;
    const { id, createdAt, createdBy, ...kept } = row;
    void createdAt;
    void createdBy;
    await recordChange(tx, ctx, { entity: 'expense', entityId: id, reason, before: kept, after: { ...Object.fromEntries(Object.keys(kept).map((k) => [k, null])), amount: 0 } });
    await tx.delete(expense).where(eq(expense.id, id));
    return success(null, `Expense removed · ${peso(row.amount)}`, 'It is kept in the change history.');
  });
}
