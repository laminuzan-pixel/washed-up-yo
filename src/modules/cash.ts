// Cash: adjustments, remittances, the GCash account's owner, expected drawer cash and the cash closing.
import { and, asc, desc, eq, gt, lte } from 'drizzle-orm';
import { cashClosing, cashMovement, owner, profitAllocation, setting } from '@/db/schema';
import type { Db, Tx } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import { peso } from '@/domain/money';
import { actorRef, error, ownerOnly, success, warning } from '@/domain/result';
import { manilaDay, monthName } from '@/domain/time';
import { recordChange } from './history';
import { personNames } from './identity';
import { gcashOwners, moneyMoves, type Move } from './ledger';

/**
 * Expected drawer cash: the latest cash count up to that day, plus every cash movement after it (adjustments,
 * cash payments and refunds, GCash change, shop-cash expenses, advances, payouts, remittances).
 */
export async function expectedCash(q: Db | Tx, day: string) {
  const [last] = await lastCount(q, day);
  return cashAfter(last, await moneyMoves(q, { from: last?.businessDay, to: day }));
}

const lastCount = (q: Db | Tx, day: string) => q.select().from(cashClosing).where(lte(cashClosing.businessDay, day)).orderBy(desc(cashClosing.businessDay)).limit(1);

/** The count plus the cash moves after it; `moves` may reach back before the count. */
function cashAfter(last: typeof cashClosing.$inferSelect | undefined, moves: Move[]) {
  // On the counted day, only what happened after the count. Something recorded on a later day but dated the counted day
  // (a forgotten expense) already left the drawer before the count, so it is in the count, not after it.
  const afterCount = (m: Move) =>
    !last || m.day > last.businessDay || (m.day === last.businessDay && m.at > last.createdAt && manilaDay(m.at) === m.day);
  return (last?.counted ?? 0) + moves.filter(afterCount).reduce((t, m) => t + m.cash, 0);
}

/**
 * Refuses taking more cash out of the drawer than it should hold. Money paid out by an owner has to come from
 * somewhere real; without this the expected drawer goes negative and every later count reads as "over".
 */
export async function drawerCovers(q: Db | Tx, now: Date, amount: number, field = 'amount') {
  const have = await expectedCash(q, manilaDay(now));
  if (amount <= have) return null;
  return error(`The drawer should only have ${peso(Math.max(0, have))}`, `${peso(amount)} can’t come out of it. Pay from GCash or personally, or fix the drawer count first.`, field);
}

/** The drawer for the owners' pages: expected cash now, and GCash received today (kept apart from the drawer). */
export async function drawerFor(db: Db, now: Date) {
  const day = manilaDay(now);
  // Every figure here comes from one read of the ledger.
  const [[last], all] = await Promise.all([lastCount(db, day), moneyMoves(db, { to: day })]);
  const today = all.filter((m) => m.day === day);
  return {
    day,
    expected: cashAfter(last, all),
    // Received only: GCash spent today (an expense, a payout) is in the shop GCash total, not in "GCash in today".
    // A refund nets off, so this matches the Today page's GCash after a void.
    gcashToday: today.reduce((t, m) => t + (m.kind === 'refund' ? m.gcash : Math.max(0, m.gcash)), 0),
    gcashTotal: all.reduce((t, m) => t + m.gcash, 0),
  };
}

export type AdjustTarget = 'drawer' | 'gcash' | 'owner';

/** How starting figures and corrections enter the system. Signed amount; a reason is required. */
export async function recordAdjustment(ctx: Ctx, input: { target: AdjustTarget; amount: number; reason: string; ownerId?: string; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'make adjustments');
  if (denied) return denied;
  if (!Number.isInteger(input.amount) || input.amount === 0) return error('Enter an amount other than ₱0', 'Use a minus sign to lower a balance.', 'amount');
  const reason = input.reason?.trim();
  if (!reason) return error('Give a reason for the adjustment', 'It is kept with the adjustment.', 'reason');
  if (!['drawer', 'gcash', 'owner'].includes(input.target)) return error('Choose what to adjust', undefined, 'target');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    let ownerName = '';
    if (input.target === 'owner') {
      const [o] = input.ownerId ? await tx.select().from(owner).where(eq(owner.id, input.ownerId)) : [];
      if (!o) return error('Choose an owner', undefined, 'ownerId');
      ownerName = o.name;
    }
    await tx.insert(cashMovement).values({
      businessDay: manilaDay(ctx.now),
      kind: 'adjustment',
      cash: input.target === 'drawer' ? input.amount : 0,
      gcash: input.target === 'gcash' ? input.amount : 0,
      ownerId: input.target === 'owner' ? input.ownerId : null,
      ownerDelta: input.target === 'owner' ? input.amount : 0,
      reason,
      createdAt: ctx.now,
      createdBy: actorRef(ctx.actor),
    });
    const what = input.target === 'drawer' ? 'Drawer cash' : input.target === 'gcash' ? 'Shop GCash' : `${ownerName}’s balance`;
    return success(null, `${what} adjusted by ${peso(input.amount)}`, reason);
  });
}

/** Shop cash or GCash handed to an owner: lowers the drawer (or GCash) and what the shop owes that owner. */
export async function recordRemittance(ctx: Ctx, input: { ownerId: string; method: 'cash' | 'gcash'; amount: number; note?: string; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'record remittances');
  if (denied) return denied;
  if (!Number.isInteger(input.amount) || input.amount <= 0) return error('Enter an amount above ₱0', undefined, 'amount');
  if (input.method !== 'cash' && input.method !== 'gcash') return error('Choose cash or GCash', undefined, 'method');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [o] = input.ownerId ? await tx.select().from(owner).where(eq(owner.id, input.ownerId)) : [];
    if (!o) return error('Choose who received it', undefined, 'ownerId');
    const short = input.method === 'cash' && (await drawerCovers(tx, ctx.now, input.amount));
    if (short) return short;
    await tx.insert(cashMovement).values({
      businessDay: manilaDay(ctx.now),
      kind: 'remittance',
      cash: input.method === 'cash' ? -input.amount : 0,
      gcash: input.method === 'gcash' ? -input.amount : 0,
      ownerId: o.id,
      ownerDelta: -input.amount,
      reason: `Remittance to ${o.name}${input.note?.trim() ? ` · ${input.note.trim()}` : ''}`,
      createdAt: ctx.now,
      createdBy: actorRef(ctx.actor),
    });
    return success(null, `${peso(input.amount)} ${input.method === 'cash' ? 'cash' : 'GCash'} remitted to ${o.name}`);
  });
}

export async function setGcashOwner(ctx: Ctx, input: { ownerId: string }) {
  const denied = ownerOnly(ctx.actor, 'set the GCash account owner');
  if (denied) return denied;
  return runWrite(ctx.db, undefined, async (tx) => {
    const [o] = input.ownerId ? await tx.select().from(owner).where(eq(owner.id, input.ownerId)) : [];
    if (!o) return error('Choose an owner', undefined, 'ownerId');
    const by = actorRef(ctx.actor);
    // Dated, so GCash already received stays with whoever owned the account then.
    const history = await gcashOwners(tx);
    if (history.at(-1)?.ownerId === o.id) return success(null, `The shop GCash already belongs to ${o.name}`);
    // The first owner set held the account from the start; a later change counts from now.
    const next = [...history, { ownerId: o.id, from: (history.length ? ctx.now : new Date(0)).toISOString() }];
    for (const [key, value] of [['gcashOwner', o.id], ['gcashOwnerHistory', next]] as const)
      await tx.insert(setting).values({ key, value, createdBy: by }).onConflictDoUpdate({ target: setting.key, set: { value, createdBy: by } });
    return success(null, `The shop GCash belongs to ${o.name}`, 'GCash from now on counts as received by them. Earlier GCash stays with whoever had the account.');
  });
}

/** The end-of-day count: staff see the expected cash, enter what they counted, and the difference is saved. */
export async function closeCash(ctx: Ctx, input: { counted: number; idempotencyKey?: string }) {
  if (!Number.isInteger(input.counted) || input.counted < 0) return error('Enter the cash you counted', 'Count every bill and coin in the drawer.', 'counted');
  const day = manilaDay(ctx.now);
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [done] = await tx.select().from(cashClosing).where(eq(cashClosing.businessDay, day));
    if (done) return error('Cash is already closed for today', `Counted ${peso(done.counted)}.`);
    const expected = await expectedCash(tx, day);
    const difference = input.counted - expected;
    // Two closings at once: the second loses on the unique day and gets the same message as a later attempt.
    const [saved] = await tx
      .insert(cashClosing)
      .values({ businessDay: day, counted: input.counted, expected, difference, createdAt: ctx.now, createdBy: actorRef(ctx.actor) })
      .onConflictDoNothing()
      .returning({ id: cashClosing.id });
    if (!saved) return error('Cash is already closed for today', 'Someone else just closed it.');
    const data = { counted: input.counted, expected, difference };
    if (difference === 0) return success(data, 'Cash closed · drawer matches', `${peso(input.counted)} counted.`);
    return warning(data, `Cash closed · ${difference > 0 ? 'over' : 'short'} ${peso(Math.abs(difference))}`, `Expected ${peso(expected)}, counted ${peso(input.counted)}.`);
  });
}

/**
 * Fixes a cash count typed wrong, owner only, with a reason. The next day's closing started from this count, so its
 * expected cash and difference move by the same amount.
 */
export async function recountCash(ctx: Ctx, input: { day: string; counted: number; reason: string; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'fix a cash count');
  if (denied) return denied;
  if (!Number.isInteger(input.counted) || input.counted < 0) return error('Enter the cash that was counted', undefined, 'counted');
  const reason = input.reason?.trim();
  if (!reason) return error('Give a reason for the fix', 'e.g. Typed ₱1,770 for ₱1,077.', 'reason');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [row] = /^\d{4}-\d{2}-\d{2}$/.test(input.day ?? '') ? await tx.select().from(cashClosing).where(eq(cashClosing.businessDay, input.day)).for('update') : [];
    if (!row) return error('That cash closing wasn’t found');
    const locked = await monthClosed(tx, row.businessDay);
    if (locked) return locked;
    const delta = input.counted - row.counted;
    const changed = await recordChange(tx, ctx, { entity: 'cash_closing', entityId: row.id, reason, before: { counted: row.counted }, after: { counted: input.counted } });
    if (!changed) return success(null, 'Nothing changed');
    const difference = input.counted - row.expected;
    await tx.update(cashClosing).set({ counted: input.counted, difference }).where(eq(cashClosing.id, row.id));
    const [next] = await tx.select().from(cashClosing).where(gt(cashClosing.businessDay, row.businessDay)).orderBy(asc(cashClosing.businessDay)).limit(1).for('update');
    if (next) await tx.update(cashClosing).set({ expected: next.expected + delta, difference: next.difference - delta }).where(eq(cashClosing.id, next.id));
    return success(null, `Count fixed · ${peso(input.counted)}`, difference === 0 ? 'The drawer matched that day.' : `${difference > 0 ? 'Over' : 'Short'} ${peso(Math.abs(difference))} that day.`);
  });
}

export async function isClosed(q: Db | Tx, day: string) {
  const [c] = await q.select({ id: cashClosing.id }).from(cashClosing).where(eq(cashClosing.businessDay, day));
  return !!c;
}

export async function listClosings(db: Db, limit = 60) {
  const rows = await db.select().from(cashClosing).orderBy(desc(cashClosing.businessDay)).limit(limit);
  const names = await personNames(db);
  return rows.map((r) => ({ ...r, by: names.get(r.createdBy) ?? 'Unknown' }));
}

/**
 * Who may change a money record: before that day's cash closing, staff fix their own same-day entries and owners
 * anything; after it, only owners, with a reason. Every change lands in the change history either way.
 */
export async function checkEdit(q: Db | Tx, ctx: Ctx, row: { createdBy: string; day: string }, reason: string | undefined, newDay = row.day) {
  const locked = (await monthClosed(q, row.day)) ?? (await monthClosed(q, newDay));
  if (locked) return locked;
  const closed = (await isClosed(q, row.day)) || (newDay !== row.day && (await isClosed(q, newDay)));
  if (ctx.actor.kind === 'staff') {
    if (row.createdBy !== actorRef(ctx.actor)) return error('You can only fix your own entries', 'Ask an owner to change this one.');
    if (row.day !== manilaDay(ctx.now)) return error('You can only fix today’s entries', 'Ask an owner to change an older one.');
    if (closed) return error('Cash is already closed for that day', 'Ask an owner to change it.');
    return null;
  }
  if (closed && !reason?.trim()) return error('Give a reason for the change', 'That day’s cash is already closed, so every change needs a reason.', 'reason');
  return null;
}

/**
 * A month whose profit split is approved is closed: nothing dated in it may be added or changed, or the split and the
 * reports would drift apart. Returns the error to show, or null while the month is open.
 */
export async function monthClosed(q: Db | Tx, day: string) {
  const month = day.slice(0, 7);
  const [a] = await q.select({ id: profitAllocation.id }).from(profitAllocation).where(and(eq(profitAllocation.month, month), eq(profitAllocation.status, 'approved')));
  return a ? error(`${monthName(month)} is closed`, 'Its profit split is approved, so its money records stay as they are. Record it with today’s date instead.') : null;
}
