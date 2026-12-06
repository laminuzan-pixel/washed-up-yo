// Owners: balances with the shop, profit shares, the monthly profit allocation and profit payouts.
import { and, asc, desc, eq, gte, inArray, lt, lte, sql } from 'drizzle-orm';
import { attendance, expense, owner, payment, payrollRun, profitAllocation, profitPayout } from '@/db/schema';
import type { Db, Tx } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import { peso } from '@/domain/money';
import { actorRef, error, ownerOnly, success } from '@/domain/result';
import { addDays, manilaDay, monthName, shortDay, startOfManilaDay } from '@/domain/time';
import { drawerCovers } from './cash';
import { listOwners, tabletBehind } from './identity';
import { balancesFrom, gcashOwner, gcashOwnerAt, gcashOwners, moneyMoves, type Move, type MoveKind } from './ledger';
import { grossPayroll } from './payroll';

/** "Shop owes Jake ₱X" / "Jake owes the shop ₱X": never a bare minus sign. */
export function balanceText(name: string, balance: number) {
  if (balance > 0) return `Shop owes ${name} ${peso(balance)}`;
  if (balance < 0) return `${name} owes the shop ${peso(-balance)}`;
  return `${name} and the shop are even`;
}

/** `allMoves`: the whole ledger already being read for the same page, so it isn't read twice. */
export async function ownerBalances(db: Db, upTo?: string, allMoves?: Promise<Move[]>) {
  const [owners, moves, gOwner, history] = await Promise.all([listOwners(db), (!upTo && allMoves) || moneyMoves(db, { to: upTo }), gcashOwner(db), gcashOwners(db)]);
  const b = balancesFrom(moves, history);
  return owners.map((o) => ({ ownerId: o.id, name: o.name, balance: b.get(o.id) ?? 0, text: balanceText(o.name, b.get(o.id) ?? 0), holdsGcash: o.id === gOwner }));
}

export type OwnerMove = { day: string; at: Date; kind: MoveKind | 'gcash_in'; ownerId: string; name: string; what: string; change: number; balance: number };

/**
 * Every change to an owner's balance, oldest first, with their balance after it. Adds up exactly as balancesFrom does;
 * order payments into the GCash owner's account are one row a day.
 */
export async function ownerStatement(db: Db, allMoves?: Promise<Move[]>): Promise<OwnerMove[]> {
  const [owners, moves, history] = await Promise.all([listOwners(db), allMoves ?? moneyMoves(db), gcashOwners(db)]);
  const nameOf = (id: string | null) => owners.find((o) => o.id === id)?.name ?? 'an owner';
  const first = (text: string) => text.split(' · ')[0];
  const describe = (m: Move, id: string) => {
    const own = m.ownerId === id && m.ownerDelta !== 0;
    switch (m.kind) {
      case 'expense':
        return `${first(m.description)}, ${own ? 'paid personally' : 'from the shop GCash'}`;
      case 'cash_advance':
        return `Advance to ${m.description.split(' · ')[1] ?? 'staff'}, paid personally`;
      case 'payroll_payout':
        return `${m.description.replace(/(\d{4}-\d{2}-\d{2}) – (\d{4}-\d{2}-\d{2})/, (_, a: string, b: string) => `${shortDay(a)} – ${shortDay(b)}`)}, paid personally`;
      case 'remittance':
        return m.description || (m.cash ? `Drawer cash handed to ${nameOf(id)}` : `Shop GCash sent to ${nameOf(id)}`);
      case 'profit_payout':
        return own ? `${m.description}, kept from shop money they held` : `${m.description} to ${nameOf(m.ownerId)}, from the shop GCash`;
      case 'adjustment':
        return m.description || 'Balance adjustment';
      default:
        return m.description;
    }
  };

  type Row = Omit<OwnerMove, 'balance'> & { payments?: number };
  const rows: Row[] = [];
  const gcashDay = new Map<string, Row>();
  for (const m of moves) {
    const gOwner = m.gcash ? gcashOwnerAt(history, m.at) : null;
    const fromGcash = gOwner && m.gcash ? -m.gcash : 0;
    if (m.kind === 'payment' && fromGcash) {
      const day = gcashDay.get(`${m.day}|${gOwner}`);
      if (day) Object.assign(day, { at: m.at, change: day.change + fromGcash, payments: day.payments! + 1 });
      else {
        const row: Row = { day: m.day, at: m.at, kind: 'gcash_in', ownerId: gOwner!, name: nameOf(gOwner), what: '', change: fromGcash, payments: 1 };
        gcashDay.set(`${m.day}|${gOwner}`, row);
        rows.push(row);
      }
      continue;
    }
    const deltas = new Map<string, number>();
    if (m.ownerId && m.ownerDelta) deltas.set(m.ownerId, m.ownerDelta);
    if (fromGcash) deltas.set(gOwner!, (deltas.get(gOwner!) ?? 0) + fromGcash);
    for (const [id, change] of deltas) if (change) rows.push({ day: m.day, at: m.at, kind: m.kind, ownerId: id, name: nameOf(id), what: describe(m, id), change });
  }

  const bal = new Map<string, number>();
  return rows
    .sort((a, b) => a.day.localeCompare(b.day) || a.at.getTime() - b.at.getTime())
    .map(({ payments, ...r }) => {
      bal.set(r.ownerId, (bal.get(r.ownerId) ?? 0) + r.change);
      const what = payments ? `${payments} order payment${payments === 1 ? '' : 's'} into ${r.name}’s GCash` : r.what;
      return { ...r, what, balance: bal.get(r.ownerId)! };
    });
}

// ── Profit ────────────────────────────────────────────────────────────────
export async function setProfitShares(ctx: Ctx, input: { shares: { ownerId: string; share: number }[] }) {
  const denied = ownerOnly(ctx.actor, 'set profit shares');
  if (denied) return denied;
  if (input.shares.some((s) => !Number.isInteger(s.share) || s.share < 0)) return error('Enter whole percentages, 0 or more', undefined, 'shares');
  const total = input.shares.reduce((t, s) => t + s.share, 0);
  if (total !== 10000) return error('Shares must add up to 100%', `They add up to ${total / 100}%.`, 'shares');
  return runWrite(ctx.db, undefined, async (tx) => {
    const owners = await tx.select().from(owner);
    if (owners.length !== input.shares.length || owners.some((o) => !input.shares.find((s) => s.ownerId === o.id))) return error('Give every owner a share', undefined, 'shares');
    for (const s of input.shares) await tx.update(owner).set({ profitShare: s.share }).where(eq(owner.id, s.ownerId));
    return success(null, 'Profit shares saved', input.shares.map((s) => `${owners.find((o) => o.id === s.ownerId)!.name} ${s.share / 100}%`).join(', ') + '.');
  });
}

type Share = { ownerId: string; name: string; share: number; amount: number };
const monthRange = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return { from: `${month}-01`, to: `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}` };
};

/** Payments collected (net of refunds), expenses (whoever paid) and gross payroll for a month. */
export async function profitInputs(q: Db | Tx, month: string) {
  const r = monthRange(month);
  const [p] = await q.select({ n: sql<number>`coalesce(sum(${payment.amount}), 0)::int` }).from(payment).where(and(gte(payment.businessDay, r.from), lte(payment.businessDay, r.to)));
  const [e] = await q.select({ n: sql<number>`coalesce(sum(${expense.amount}), 0)::int` }).from(expense).where(and(gte(expense.businessDay, r.from), lte(expense.businessDay, r.to)));
  const payroll = await grossPayroll(q, r);
  return { collected: p.n, expenses: e.n, payroll, profit: p.n - e.n - payroll };
}

/** The month's figures and their split by today's shares; the last owner takes the rounding. */
async function splitOf(q: Db | Tx, month: string) {
  const figures = await profitInputs(q, month);
  const owners = await q.select().from(owner).orderBy(asc(owner.name));
  let left = Math.max(0, figures.profit);
  const shares: Share[] = owners.map((o, i) => {
    const amount = i === owners.length - 1 ? left : Math.round((Math.max(0, figures.profit) * o.profitShare) / 10000);
    left -= amount;
    return { ownerId: o.id, name: o.name, share: o.profitShare, amount };
  });
  return { ...figures, shares };
}

/** Computes (or recomputes, while a draft) the month's allocation: payments collected − expenses − gross payroll, split by shares. */
export async function runProfitAllocation(ctx: Ctx, input: { month: string }) {
  const denied = ownerOnly(ctx.actor, 'run the profit allocation');
  if (denied) return denied;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month ?? '')) return error('Pick a month', undefined, 'month');
  if (input.month > manilaDay(ctx.now).slice(0, 7)) return error('That month hasn’t started yet', undefined, 'month');
  return runWrite(ctx.db, undefined, async (tx) => {
    const [existing] = await tx.select().from(profitAllocation).where(eq(profitAllocation.month, input.month)).for('update');
    if (existing?.status === 'approved') return error(`${input.month} is already approved`, 'Approved allocations stay as they are.');
    const values = { ...(await splitOf(tx, input.month)), createdAt: ctx.now, createdBy: actorRef(ctx.actor) };
    const [row] = existing
      ? await tx.update(profitAllocation).set(values).where(eq(profitAllocation.id, existing.id)).returning()
      : await tx.insert(profitAllocation).values({ month: input.month, ...values }).returning();
    return success({ allocationId: row.id }, `Profit for ${input.month}: ${peso(values.profit)}`, values.profit > 0 ? 'Review the split, then approve it.' : 'No profit to split this month.');
  });
}

/**
 * Why a month can't be closed yet: it hasn't ended, or a pay period in it had shifts but no approved payroll (the
 * 16th–end payroll is paid on the 5th, so it is easy to close the month before it).
 */
async function notReadyToClose(q: Db | Tx, month: string, today: string) {
  if (month >= today.slice(0, 7)) return error(`${monthName(month)} hasn’t ended yet`, 'Approve it once the month is over; until then its figures keep changing.');
  const r = monthRange(month);
  // Every payroll still to approve at once, so month-end isn't one refusal at a time.
  const waiting: string[] = [];
  for (const p of [{ start: r.from, end: `${month}-15` }, { start: `${month}-16`, end: r.to }]) {
    const [run] = await q.select().from(payrollRun).where(and(eq(payrollRun.periodStart, p.start), inArray(payrollRun.status, ['approved', 'paid'])));
    if (run) continue;
    const [worked] = await q
      .select({ id: attendance.id })
      .from(attendance)
      .where(and(gte(attendance.clockIn, startOfManilaDay(p.start)), lt(attendance.clockIn, startOfManilaDay(addDays(p.end, 1)))))
      .limit(1);
    if (worked) waiting.push(`${shortDay(p.start)} – ${shortDay(p.end)}`);
  }
  if (waiting.length)
    return error(
      `Approve the ${waiting.join(' and ')} payroll${waiting.length > 1 ? 's' : ''} first`,
      `${monthName(month)}’s profit has to take ${waiting.length > 1 ? 'them' : 'it'} off. Make and approve ${waiting.length > 1 ? 'them' : 'it'} on the Payroll page.`,
    );
  return null;
}

/** Locks the month: its figures are recomputed one last time, split, and its money records can no longer change. */
export async function approveProfitAllocation(ctx: Ctx, input: { allocationId: string }) {
  const denied = ownerOnly(ctx.actor, 'approve the profit allocation');
  if (denied) return denied;
  return runWrite(ctx.db, undefined, async (tx) => {
    const [a] = /^[0-9a-f-]{36}$/.test(input.allocationId ?? '') ? await tx.select().from(profitAllocation).where(eq(profitAllocation.id, input.allocationId)).for('update') : [];
    if (!a) return error('That allocation wasn’t found');
    if (a.status === 'approved') return error(`${a.month} is already approved`);
    const notReady = (await notReadyToClose(tx, a.month, manilaDay(ctx.now))) ?? (await tabletBehind(tx, monthRange(a.month).to));
    if (notReady) return notReady;
    const figures = await splitOf(tx, a.month);
    await tx.update(profitAllocation).set({ ...figures, status: 'approved', approvedBy: actorRef(ctx.actor) }).where(eq(profitAllocation.id, a.id));
    return success(null, `${a.month} profit allocation approved`, `Profit ${peso(figures.profit)}. ${monthName(a.month)} is now closed.`);
  });
}

/** Money paid to an owner from an approved allocation, never more than their share. Not an owner-balance repayment. */
export async function recordProfitPayout(ctx: Ctx, input: { allocationId: string; ownerId: string; amount: number; method: 'cash' | 'gcash' | 'held'; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'record profit payouts');
  if (denied) return denied;
  if (!Number.isInteger(input.amount) || input.amount <= 0) return error('Enter an amount above ₱0', undefined, 'amount');
  if (!['cash', 'gcash', 'held'].includes(input.method)) return error('Choose where the money comes from', undefined, 'method');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [a] = /^[0-9a-f-]{36}$/.test(input.allocationId ?? '') ? await tx.select().from(profitAllocation).where(eq(profitAllocation.id, input.allocationId)).for('update') : [];
    if (!a) return error('That allocation wasn’t found');
    if (a.status !== 'approved') return error('Approve the allocation first');
    const share = (a.shares as Share[]).find((s) => s.ownerId === input.ownerId);
    if (!share) return error('Choose an owner', undefined, 'ownerId');
    const [paid] = await tx
      .select({ n: sql<number>`coalesce(sum(${profitPayout.amount}), 0)::int` })
      .from(profitPayout)
      .where(and(eq(profitPayout.allocationId, a.id), eq(profitPayout.ownerId, input.ownerId)));
    const left = share.amount - paid.n;
    if (input.amount > left) return error(`At most ${peso(Math.max(0, left))} is left of ${share.name}’s share`, `${share.name}’s share for ${a.month} is ${peso(share.amount)}.`, 'amount');
    const short = input.method === 'cash' && (await drawerCovers(tx, ctx.now, input.amount));
    if (short) return short;
    await tx.insert(profitPayout).values({
      allocationId: a.id,
      ownerId: input.ownerId,
      amount: input.amount,
      method: input.method,
      businessDay: manilaDay(ctx.now),
      createdAt: ctx.now,
      createdBy: actorRef(ctx.actor),
    });
    return success(null, `${peso(input.amount)} profit paid to ${share.name}`, input.method === 'held' ? 'Kept from shop money they already held; no cash moved.' : `From ${input.method === 'cash' ? 'drawer cash' : 'the shop GCash'}.`);
  });
}

export async function listAllocations(db: Db) {
  const rows = await db.select().from(profitAllocation).orderBy(desc(profitAllocation.month));
  const payouts = await db.select().from(profitPayout);
  const out = [];
  for (const row of rows) {
    // A draft always shows the latest figures, so what the owners approve is what they saw.
    const a = row.status === 'draft' ? { ...row, ...(await splitOf(db, row.month)) } : row;
    out.push(a);
  }
  return out.map((a) => ({
    ...a,
    shares: (a.shares as Share[])
      .map((s) => ({ ...s, paid: payouts.filter((p) => p.allocationId === a.id && p.ownerId === s.ownerId).reduce((t, p) => t + p.amount, 0) }))
      .sort((x, y) => x.name.localeCompare(y.name)),
    payouts: payouts.filter((p) => p.allocationId === a.id),
  }));
}
