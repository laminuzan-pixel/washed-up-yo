// Owner investments: money an owner put into the shop (starting capital, a machine, a renovation). A record only:
// no balance, profit, ledger or report reads this table.
import { asc, eq } from 'drizzle-orm';
import { owner, ownerInvestment } from '@/db/schema';
import type { Db, Tx } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import { peso } from '@/domain/money';
import { actorRef, error, ownerOnly, success } from '@/domain/result';
import { manilaDay } from '@/domain/time';
import { recordChange } from './history';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/;

export type InvestmentFields = { ownerId: string; day: string; amount: number; note: string };

/** Every investment, oldest first, each with its owner's name and the total invested up to and including it. */
export async function listInvestments(db: Db) {
  const rows = await db
    .select({ id: ownerInvestment.id, ownerId: ownerInvestment.ownerId, name: owner.name, day: ownerInvestment.day, amount: ownerInvestment.amount, note: ownerInvestment.note })
    .from(ownerInvestment)
    .innerJoin(owner, eq(owner.id, ownerInvestment.ownerId))
    .orderBy(asc(ownerInvestment.day), asc(ownerInvestment.createdAt));
  let total = 0;
  return rows.map((r) => ({ ...r, total: (total += r.amount) }));
}

/** The fields' first problem as a field error, or the cleaned fields. */
async function check(db: Db | Tx, ctx: Ctx, f: InvestmentFields) {
  const [o] = f.ownerId ? await db.select({ id: owner.id }).from(owner).where(eq(owner.id, f.ownerId)) : [];
  if (!o) return error('Choose who put it in', undefined, 'ownerId');
  if (!Number.isInteger(f.amount) || f.amount <= 0) return error('Enter an amount above ₱0', undefined, 'amount');
  if (!DAY.test(f.day ?? '')) return error('Pick the date it went in', undefined, 'day');
  if (f.day > manilaDay(ctx.now)) return error('That date hasn’t come yet', 'Record it on or after the day the money goes in.', 'day');
  const note = f.note?.trim();
  if (!note) return error('Say what it was for', 'e.g. Initial investment, Second dryer.', 'note');
  return { ownerId: o.id, day: f.day, amount: f.amount, note };
}

export async function recordInvestment(ctx: Ctx, input: InvestmentFields & { idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'record investments');
  if (denied) return denied;
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const f = await check(tx, ctx, input);
    if ('kind' in f) return f;
    const [row] = await tx.insert(ownerInvestment).values({ ...f, createdAt: ctx.now, createdBy: actorRef(ctx.actor) }).returning({ id: ownerInvestment.id });
    return success({ id: row.id }, `Investment recorded · ${peso(f.amount)}`, f.note);
  });
}

/** Fixes an investment, with a reason kept in the change history. */
export async function editInvestment(ctx: Ctx, input: InvestmentFields & { id: string; reason: string; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'fix investments');
  if (denied) return denied;
  const reason = input.reason?.trim();
  if (!reason) return error('Give a reason for the fix', 'e.g. Typed ₱15,000 for ₱10,000.', 'reason');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [row] = UUID.test(input.id ?? '') ? await tx.select().from(ownerInvestment).where(eq(ownerInvestment.id, input.id)).for('update') : [];
    if (!row) return error('That investment wasn’t found', 'It may have been removed.');
    const f = await check(tx, ctx, input);
    if ('kind' in f) return f;
    const changed = await recordChange(tx, ctx, { entity: 'investment', entityId: row.id, reason, before: row, after: f });
    if (!changed) return success(null, 'Nothing changed');
    await tx.update(ownerInvestment).set(f).where(eq(ownerInvestment.id, row.id));
    return success(null, `Investment fixed · ${peso(f.amount)}`, f.note);
  });
}

/** Removes an investment entered by mistake; the change history keeps what it was. */
export async function removeInvestment(ctx: Ctx, input: { id: string; reason: string; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'remove investments');
  if (denied) return denied;
  const reason = input.reason?.trim();
  if (!reason) return error('Give a reason for removing it', 'e.g. Entered twice.', 'reason');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [row] = UUID.test(input.id ?? '') ? await tx.select().from(ownerInvestment).where(eq(ownerInvestment.id, input.id)).for('update') : [];
    if (!row) return error('That investment wasn’t found', 'It may already have been removed.');
    const before = { ownerId: row.ownerId, day: row.day, amount: row.amount, note: row.note };
    await recordChange(tx, ctx, { entity: 'investment', entityId: row.id, reason, before, after: { ownerId: null, day: null, amount: 0, note: null } });
    await tx.delete(ownerInvestment).where(eq(ownerInvestment.id, row.id));
    return success(null, `Investment removed · ${peso(row.amount)}`, 'It is kept in the change history.');
  });
}
