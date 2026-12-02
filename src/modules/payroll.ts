// Payroll: cash advances (never expenses, ADR 0005) and the pay-period payroll: generate → review → approve → pay once.
import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { cashAdvance, owner, payrollLine, payrollRun, staff } from '@/db/schema';
import type { Db, Tx } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import { peso } from '@/domain/money';
import { actorRef, error, ownerOnly, success } from '@/domain/result';
import { addDays, manilaDay, payPeriod, shortDay } from '@/domain/time';
import { attendanceReview } from './attendance';
import { drawerCovers } from './cash';
import { personNames, tabletBehind } from './identity';

const UUID = /^[0-9a-f-]{36}$/;

/** "shop" (the drawer), "shop:gcash" or "owner:<id>", checked against the owners. */
async function checkPayer(q: Db | Tx, paidFrom: string) {
  if (paidFrom === 'shop') return 'Shop cash';
  if (paidFrom === 'shop:gcash') return 'Shop GCash';
  const id = paidFrom?.startsWith('owner:') ? paidFrom.slice(6) : '';
  const [o] = id ? await q.select().from(owner).where(eq(owner.id, id)) : [];
  return o ? o.name : null;
}

// ── Cash advances ─────────────────────────────────────────────────────────
export async function giveAdvance(ctx: Ctx, input: { staffId: string; amount: number; paidFrom: string; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'give cash advances');
  if (denied) return denied;
  if (!Number.isInteger(input.amount) || input.amount <= 0) return error('Enter an amount above ₱0', undefined, 'amount');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [s] = UUID.test(input.staffId ?? '') ? await tx.select().from(staff).where(eq(staff.id, input.staffId)) : [];
    if (!s) return error('Pick a staff member', undefined, 'staffId');
    const payer = await checkPayer(tx, input.paidFrom);
    if (!payer) return error('Choose who paid it', undefined, 'paidFrom');
    const short = input.paidFrom === 'shop' && (await drawerCovers(tx, ctx.now, input.amount));
    if (short) return short;
    await tx.insert(cashAdvance).values({ staffId: s.id, amount: input.amount, paidFrom: input.paidFrom, businessDay: manilaDay(ctx.now), createdAt: ctx.now, createdBy: actorRef(ctx.actor) });
    return success(null, `${peso(input.amount)} cash advance to ${s.name}`, `Paid from ${payer}. Deducted from a later payroll; not an expense.`);
  });
}

/** Sets or corrects an advance balance without moving money (e.g. the balance carried over from the workbook). */
export async function adjustAdvanceBalance(ctx: Ctx, input: { staffId: string; amount: number; reason: string; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'adjust advance balances');
  if (denied) return denied;
  if (!Number.isInteger(input.amount) || input.amount === 0) return error('Enter an amount other than ₱0', 'Use a minus sign to lower the balance.', 'amount');
  const reason = input.reason?.trim();
  if (!reason) return error('Give a reason for the adjustment', undefined, 'reason');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [s] = UUID.test(input.staffId ?? '') ? await tx.select().from(staff).where(eq(staff.id, input.staffId)) : [];
    if (!s) return error('Pick a staff member', undefined, 'staffId');
    await tx.insert(cashAdvance).values({ staffId: s.id, amount: input.amount, paidFrom: 'adjustment', reason, businessDay: manilaDay(ctx.now), createdAt: ctx.now, createdBy: actorRef(ctx.actor) });
    return success(null, `${s.name}’s advance balance adjusted by ${peso(input.amount)}`, reason);
  });
}

/** Advances given minus what approved payrolls deducted. */
async function advanceBalanceOf(q: Db | Tx, staffId: string, exceptRunId?: string) {
  const [given] = await q.select({ n: sql<number>`coalesce(sum(${cashAdvance.amount}), 0)::int` }).from(cashAdvance).where(eq(cashAdvance.staffId, staffId));
  const [deducted] = await q
    .select({ n: sql<number>`coalesce(sum(${payrollLine.advanceDeduction}), 0)::int` })
    .from(payrollLine)
    .innerJoin(payrollRun, eq(payrollRun.id, payrollLine.runId))
    .where(and(eq(payrollLine.staffId, staffId), inArray(payrollRun.status, ['approved', 'paid']), exceptRunId ? sql`${payrollRun.id} <> ${exceptRunId}` : undefined));
  return given.n - deducted.n;
}

export async function advanceBalances(db: Db) {
  const people = await db.select().from(staff).orderBy(asc(staff.name));
  const out = [];
  for (const s of people) {
    const balance = await advanceBalanceOf(db, s.id);
    if (s.active || balance) out.push({ staffId: s.id, name: s.name, balance });
  }
  return out;
}

/** Advances, adjustments and payroll deductions for one staff member, newest first. */
export async function advanceHistory(db: Db, staffId: string) {
  const names = await personNames(db);
  const given = await db.select().from(cashAdvance).where(eq(cashAdvance.staffId, staffId)).orderBy(desc(cashAdvance.createdAt));
  const deductions = await db
    .select({ l: payrollLine, r: payrollRun })
    .from(payrollLine)
    .innerJoin(payrollRun, eq(payrollRun.id, payrollLine.runId))
    .where(and(eq(payrollLine.staffId, staffId), inArray(payrollRun.status, ['approved', 'paid'])));
  const rows = [
    ...given.map((a) => ({
      at: a.createdAt,
      day: a.businessDay,
      amount: a.amount,
      kind: (a.paidFrom === 'adjustment' ? 'adjustment' : 'advance') as 'advance' | 'adjustment' | 'deduction',
      what: a.paidFrom === 'adjustment' ? `Adjustment: ${a.reason}` : `Advance from ${a.paidFrom === 'shop' ? 'shop cash' : (names.get(a.paidFrom) ?? 'an owner')}`,
      /** Where the money came from, or the run / reason. */
      from: a.paidFrom === 'adjustment' ? (a.reason ?? '') : a.paidFrom === 'shop' ? 'From the drawer' : `From ${names.get(a.paidFrom) ?? 'an owner'}, personally`,
      by: names.get(a.createdBy) ?? '',
      /** The payroll that took it off; deductions only. */
      period: null as { start: string; end: string } | null,
    })),
    ...deductions
      .filter((d) => d.l.advanceDeduction)
      .map((d) => ({
        at: d.r.createdAt,
        day: d.r.payDate,
        amount: -d.l.advanceDeduction,
        kind: 'deduction' as const,
        what: `Deducted from payroll ${d.r.periodStart} – ${d.r.periodEnd}`,
        from: '',
        period: { start: d.r.periodStart, end: d.r.periodEnd },
        by: d.r.approvedBy ? (names.get(d.r.approvedBy) ?? '') : '',
      })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime() || a.amount - b.amount);
  // Balance after each movement, oldest first; then newest first for the statement.
  let balance = 0;
  return rows.map((r) => ({ ...r, balance: (balance += r.amount) })).reverse();
}

// ── Payroll ───────────────────────────────────────────────────────────────
/** 1st–15th is paid on the 20th; 16th–end on the 5th of the next month. */
export function payDateOf(period: { start: string; end: string }) {
  if (period.start.endsWith('-01')) return `${period.start.slice(0, 8)}20`;
  return `${addDays(period.end, 1).slice(0, 8)}05`;
}

/** Overtime and undertime are priced at the daily rate ÷ 8 per hour. */
const perMinutes = (dailyRate: number, minutes: number) => Math.round((dailyRate * minutes) / 480);

const gross = (l: typeof payrollLine.$inferSelect) => l.basic + l.allowance + l.overtime - l.undertime + l.adjustment;

/** Builds (or rebuilds, while still a draft) the payroll for the pay period containing `day`. */
export async function generatePayroll(ctx: Ctx, input: { day: string }) {
  const denied = ownerOnly(ctx.actor, 'run payroll');
  if (denied) return denied;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.day ?? '')) return error('Pick a day in the pay period', undefined, 'day');
  const period = payPeriod(input.day);
  // A payroll built mid-period would leave out the days still to come.
  if (period.end >= manilaDay(ctx.now))
    return error(`The ${shortDay(period.start)} – ${shortDay(period.end)} pay period hasn’t ended yet`, `Make its payroll from ${shortDay(addDays(period.end, 1))}.`, 'day');
  return runWrite(ctx.db, undefined, async (tx) => {
    let [run] = await tx.select().from(payrollRun).where(eq(payrollRun.periodStart, period.start)).for('update');
    if (run && run.status !== 'draft') return error(`The ${period.start} – ${period.end} payroll is already ${run.status}`, 'Approved payrolls can’t be regenerated.');
    if (!run)
      [run] = await tx
        .insert(payrollRun)
        .values({ periodStart: period.start, periodEnd: period.end, payDate: payDateOf(period), createdAt: ctx.now, createdBy: actorRef(ctx.actor) })
        .returning();
    const built = await buildLines(tx, run, ctx.now);
    if ('kind' in built) return built;
    return success(
      { runId: run.id },
      `Payroll for ${period.start} – ${period.end} ready to review`,
      `${built.staff} staff · pay date ${run.payDate}.${built.changes ? ` Kept your changes to ${built.changes} line${built.changes === 1 ? '' : 's'}.` : ''}`,
    );
  });
}

/** (Re)builds a draft run's lines from attendance, keeping the owner's own changes: adjustments, and deductions set by hand. */
async function buildLines(tx: Tx, run: typeof payrollRun.$inferSelect, now: Date) {
  const period = { start: run.periodStart, end: run.periodEnd };
  const kept = new Map<string, typeof payrollLine.$inferSelect>();
  for (const l of await tx.select().from(payrollLine).where(eq(payrollLine.runId, run.id))) kept.set(l.staffId, l);
  await tx.delete(payrollLine).where(eq(payrollLine.runId, run.id));
  const review = await attendanceReview(tx, period, now);
  // A shift with no clock-out has no hours to pay; it must be corrected first.
  const open = review.flatMap((r) => r.days.filter((d) => !d.clockOut).map((d) => `${r.name} on ${d.day}`));
  if (open.length) return error(`Correct ${open.length} missing clock-out${open.length === 1 ? '' : 's'} first`, `${open.join(', ')}. Fix them on the Attendance page.`);
  for (const r of review) {
    const s = r.staff;
    const days = r.daysWorked;
    const allowance = s.allowanceType === 'per_day' ? days * s.allowance : days > 0 ? s.allowance : 0;
    const basic = days * s.dailyRate;
    const overtime = perMinutes(s.dailyRate, r.overtimeMinutes);
    const undertime = perMinutes(s.dailyRate, r.undertimeMinutes);
    const old = kept.get(s.id);
    const adjustment = old?.adjustment ?? 0;
    const owed = Math.max(0, await advanceBalanceOf(tx, s.id, run.id));
    const suggested = Math.min(owed, Math.max(0, basic + allowance + overtime - undertime + adjustment));
    const handSet = old && old.advanceDeduction !== old.suggestedDeduction;
    await tx.insert(payrollLine).values({
      runId: run.id,
      staffId: s.id,
      days,
      basic,
      allowance,
      overtimeMinutes: r.overtimeMinutes,
      overtime,
      undertimeMinutes: r.undertimeMinutes,
      undertime,
      adjustment,
      adjustmentReason: old?.adjustmentReason ?? null,
      suggestedDeduction: suggested,
      advanceDeduction: handSet ? Math.min(old.advanceDeduction, suggested) : suggested,
    });
  }
  const changes = [...kept.values()].filter((l) => l.adjustment || l.advanceDeduction !== l.suggestedDeduction).length;
  return { staff: review.length, changes };
}

/**
 * Keeps payroll in step with an attendance change on `days`: a draft for that pay period is rebuilt; an approved or
 * paid one refuses the change (the caller's transaction rolls back), since its pay is settled.
 */
export async function attendanceChanged(tx: Tx, now: Date, days: string[]) {
  for (const start of new Set(days.map((d) => payPeriod(d).start))) {
    const [run] = await tx.select().from(payrollRun).where(eq(payrollRun.periodStart, start)).for('update');
    if (!run) continue;
    if (run.status !== 'draft')
      return error(
        `The ${shortDay(run.periodStart)} – ${shortDay(run.periodEnd)} payroll is already ${run.status}`,
        'Its pay is settled. Add the difference as an adjustment on the next payroll.',
      );
    const built = await buildLines(tx, run, now);
    if ('kind' in built) return built;
  }
  return null;
}

/** Owner review of one line: a reasoned adjustment and how much of the advance balance to deduct. */
export async function updatePayrollLine(ctx: Ctx, input: { lineId: string; adjustment: number; adjustmentReason: string; advanceDeduction: number }) {
  const denied = ownerOnly(ctx.actor, 'change payroll');
  if (denied) return denied;
  if (!Number.isInteger(input.adjustment)) return error('Enter the adjustment in pesos', undefined, 'adjustment');
  if (input.adjustment !== 0 && !input.adjustmentReason?.trim()) return error('Give a reason for the adjustment', undefined, 'adjustmentReason');
  if (!Number.isInteger(input.advanceDeduction) || input.advanceDeduction < 0) return error('Enter a deduction of ₱0 or more', undefined, 'advanceDeduction');
  return runWrite(ctx.db, undefined, async (tx) => {
    const [row] = UUID.test(input.lineId ?? '')
      ? await tx.select({ l: payrollLine, r: payrollRun }).from(payrollLine).innerJoin(payrollRun, eq(payrollRun.id, payrollLine.runId)).where(eq(payrollLine.id, input.lineId))
      : [];
    if (!row) return error('That payroll line wasn’t found');
    if (row.r.status !== 'draft') return error('This payroll is already approved', 'Approved payrolls can’t be changed.');
    const owed = Math.max(0, await advanceBalanceOf(tx, row.l.staffId, row.r.id));
    const g = gross({ ...row.l, adjustment: input.adjustment });
    const most = Math.min(owed, Math.max(0, g));
    if (input.advanceDeduction > most) return error(`Deduct at most ${peso(most)}`, `Outstanding advances: ${peso(owed)}.`, 'advanceDeduction');
    await tx
      .update(payrollLine)
      .set({ adjustment: input.adjustment, adjustmentReason: input.adjustmentReason?.trim() || null, advanceDeduction: input.advanceDeduction })
      .where(eq(payrollLine.id, row.l.id));
    return success(null, 'Payroll line saved', `Net pay ${peso(g - input.advanceDeduction)}.`);
  });
}

/** Approves a locked draft run in place, or says why it can't be. */
async function approveIn(tx: Tx, ctx: Ctx, run: typeof payrollRun.$inferSelect) {
  // Clock-ins done offline must reach the period before its pay is locked.
  const behind = await tabletBehind(tx, run.periodEnd);
  if (behind) return behind;
  // Another payroll may have been approved since this draft was built; never deduct more than is still owed.
  const lines = await tx.select({ l: payrollLine, name: staff.name }).from(payrollLine).innerJoin(staff, eq(staff.id, payrollLine.staffId)).where(eq(payrollLine.runId, run.id));
  for (const { l, name } of lines) {
    const owed = Math.max(0, await advanceBalanceOf(tx, l.staffId, run.id));
    if (l.advanceDeduction > owed) return error(`${name}’s advance deduction is more than they owe`, `They owe ${peso(owed)} now. Lower the deduction, then approve.`);
  }
  await tx.update(payrollRun).set({ status: 'approved', approvedBy: actorRef(ctx.actor) }).where(eq(payrollRun.id, run.id));
  return null;
}

export async function approvePayroll(ctx: Ctx, input: { runId: string }) {
  const denied = ownerOnly(ctx.actor, 'approve payroll');
  if (denied) return denied;
  return runWrite(ctx.db, undefined, async (tx) => {
    const [run] = UUID.test(input.runId ?? '') ? await tx.select().from(payrollRun).where(eq(payrollRun.id, input.runId)).for('update') : [];
    if (!run) return error('That payroll wasn’t found');
    if (run.status !== 'draft') return error(`This payroll is already ${run.status}`);
    const refused = await approveIn(tx, ctx, run);
    if (refused) return refused;
    return success(null, `Payroll ${run.periodStart} – ${run.periodEnd} approved`, 'Advance deductions now count. Record the payout on payday.');
  });
}

/**
 * Records the payout once: from shop cash (lowers the drawer) or by an owner (raises their balance).
 * With `approve`, a draft is approved and paid in one step.
 */
export async function payPayroll(ctx: Ctx, input: { runId: string; paidFrom: string; approve?: boolean; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'pay payroll');
  if (denied) return denied;
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const [run] = UUID.test(input.runId ?? '') ? await tx.select().from(payrollRun).where(eq(payrollRun.id, input.runId)).for('update') : [];
    if (!run) return error('That payroll wasn’t found');
    if (run.status === 'draft' && !input.approve) return error('Approve the payroll first', 'Review every line, then approve it.');
    if (run.status === 'paid') return error('This payroll is already paid', `Paid on ${run.paidDay}.`);
    const payer = await checkPayer(tx, input.paidFrom);
    if (!payer) return error('Choose who paid it', undefined, 'paidFrom');
    if (run.status === 'draft') {
      const refused = await approveIn(tx, ctx, run);
      if (refused) return refused;
    }
    const lines = await tx.select().from(payrollLine).where(eq(payrollLine.runId, run.id));
    const net = lines.reduce((t, l) => t + gross(l) - l.advanceDeduction, 0);
    const short = input.paidFrom === 'shop' && (await drawerCovers(tx, ctx.now, net, 'paidFrom'));
    if (short) return short;
    await tx.update(payrollRun).set({ status: 'paid', paidFrom: input.paidFrom, paidDay: manilaDay(ctx.now), paidAt: ctx.now }).where(eq(payrollRun.id, run.id));
    return success(null, `Payroll paid · ${peso(net)}`, `From ${payer}.`);
  });
}

export async function listPayrolls(db: Db) {
  return db.select().from(payrollRun).orderBy(desc(payrollRun.periodStart));
}

export async function getPayroll(db: Db, runId: string) {
  if (!UUID.test(runId ?? '')) return null;
  const [run] = await db.select().from(payrollRun).where(eq(payrollRun.id, runId));
  if (!run) return null;
  const lines = await db.select({ l: payrollLine, name: staff.name }).from(payrollLine).innerJoin(staff, eq(staff.id, payrollLine.staffId)).where(eq(payrollLine.runId, runId)).orderBy(asc(staff.name));
  const names = await personNames(db);
  const out = lines.map(({ l, name }) => ({ ...l, name, gross: gross(l), net: gross(l) - l.advanceDeduction }));
  return {
    ...run,
    paidFromName: run.paidFrom ? (run.paidFrom === 'shop' ? 'Shop cash' : run.paidFrom === 'shop:gcash' ? 'Shop GCash' : (names.get(run.paidFrom) ?? 'Unknown')) : null,
    lines: out,
    gross: out.reduce((t, l) => t + l.gross, 0),
    net: out.reduce((t, l) => t + l.net, 0),
  };
}

/**
 * Gross payroll (before advance deductions) of approved or paid payrolls whose period starts in a range.
 * Advances are never costs, so this is the only place salary cost comes from.
 */
export async function grossPayroll(q: Db | Tx, range: { from: string; to: string }) {
  const [r] = await q
    .select({ n: sql<number>`coalesce(sum(${payrollLine.basic} + ${payrollLine.allowance} + ${payrollLine.overtime} - ${payrollLine.undertime} + ${payrollLine.adjustment}), 0)::int` })
    .from(payrollLine)
    .innerJoin(payrollRun, eq(payrollRun.id, payrollLine.runId))
    .where(and(inArray(payrollRun.status, ['approved', 'paid']), gte(payrollRun.periodStart, range.from), lte(payrollRun.periodStart, range.to)));
  return r.n;
}
