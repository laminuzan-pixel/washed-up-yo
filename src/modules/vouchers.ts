// Vouchers: owner-made codes that take a fixed or percentage discount off an order's total, add-on fee included.
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { customer, order, voucher, voucherUse } from '@/db/schema';
import type { Db, Tx } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import { peso } from '@/domain/money';
import { actorRef, error, ownerOnly, success } from '@/domain/result';
import { manilaDay, shortDay } from '@/domain/time';

export type VoucherRow = typeof voucher.$inferSelect;
export type VoucherInput = {
  id?: string;
  code: string;
  kind: 'fixed' | 'percent';
  value: number;
  minimumServices: number;
  startsOn: string | null;
  endsOn: string | null;
  useLimit: number | null;
  oncePerCustomer: boolean;
  active: boolean;
  note?: string | null;
};

export const normalizeCode = (code: string) => code.trim().toUpperCase().replace(/\s+/g, '');

const usesOf = async (q: Db | Tx, voucherId: string, customerId?: string) => {
  const [r] = await q
    .select({ n: sql<number>`count(*)::int` })
    .from(voucherUse)
    .where(and(eq(voucherUse.voucherId, voucherId), isNull(voucherUse.releasedAt), customerId ? eq(voucherUse.customerId, customerId) : undefined));
  return r.n;
};

export type VoucherCheck = { ok: true; code: string; discount: number; voucherId?: string } | { ok: false; reason: string; detail?: string };

/**
 * The check order from the prototype; the first failure is the message:
 * unknown → switched off → ended (or not started) → fully used → already used by this customer → below minimum.
 */
/** The discount a voucher gives on an order total (services + add-on fee, before any discount); never more than the total. */
export const voucherDiscount = (v: Pick<VoucherRow, 'kind' | 'value'>, total: number) =>
  Math.min(v.kind === 'fixed' ? v.value : Math.round((total * v.value) / 100), total);

export async function checkVoucher(q: Db | Tx, v: VoucherRow | undefined, code: string, customerId: string | null, total: number, now: Date): Promise<VoucherCheck> {
  if (!v) return { ok: false, reason: `No voucher with the code ${code}`, detail: 'Check the spelling, or clear the code to continue without it.' };
  const today = manilaDay(now);
  if (!v.active) return { ok: false, reason: `${v.code} was switched off`, detail: 'An owner ended this promo.' };
  if (v.endsOn && today > v.endsOn) return { ok: false, reason: `${v.code} ended ${shortDay(v.endsOn)}` };
  if (v.startsOn && today < v.startsOn) return { ok: false, reason: `${v.code} starts ${shortDay(v.startsOn)}` };
  if (v.useLimit !== null) {
    const n = await usesOf(q, v.id);
    if (n >= v.useLimit) return { ok: false, reason: `${v.code} is fully used`, detail: `Used ${n} of ${v.useLimit} times.` };
  }
  if (v.oncePerCustomer && customerId && (await usesOf(q, v.id, customerId)) > 0) {
    const [c] = await q.select({ name: customer.name }).from(customer).where(eq(customer.id, customerId));
    return { ok: false, reason: `${c?.name ?? 'This customer'} already used ${v.code}`, detail: 'It works once per customer.' };
  }
  if (total < v.minimumServices)
    return { ok: false, reason: `${v.code} needs a ${peso(v.minimumServices)} order`, detail: `This order is ${peso(total)}.` };
  return { ok: true, code: v.code, discount: voucherDiscount(v, total), voucherId: v.id };
}

const byCode = async (q: Db | Tx, code: string, lock = false) => {
  const s = q.select().from(voucher).where(eq(voucher.code, code));
  return (await (lock ? s.for('update') : s))[0];
};

/** The counter's live check while typing a code. */
export async function checkVoucherCode(db: Db, input: { code: string; customerId: string | null; total: number; now: Date }): Promise<VoucherCheck> {
  const code = normalizeCode(input.code);
  const customerId = input.customerId && /^[0-9a-f-]{36}$/.test(input.customerId) ? input.customerId : null;
  const r = await checkVoucher(db, await byCode(db, code), code, customerId, input.total, input.now);
  return r.ok ? { ok: true, code: r.code, discount: r.discount } : r;
}

/** Used inside placeOrder's transaction: locks the voucher so two orders can't take its last use. */
export async function applyVoucher(tx: Tx, rawCode: string, customerId: string | null, total: number, now: Date) {
  const code = normalizeCode(rawCode);
  return checkVoucher(tx, await byCode(tx, code, true), code, customerId, total, now);
}

export async function recordVoucherUse(tx: Tx, ctx: Ctx, use: { voucherId: string; orderId: string; customerId: string; discount: number }) {
  await tx.insert(voucherUse).values({ ...use, createdAt: ctx.now, createdBy: actorRef(ctx.actor) });
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function saveVoucher(ctx: Ctx, input: VoucherInput) {
  const denied = ownerOnly(ctx.actor, 'manage vouchers');
  if (denied) return denied;
  const code = normalizeCode(input.code);
  if (!/^[A-Z0-9-]{2,20}$/.test(code)) return error('Use 2–20 letters, numbers or dashes for the code', undefined, 'code');
  if (input.kind !== 'fixed' && input.kind !== 'percent') return error('Choose pesos off or percent off', undefined, 'kind');
  if (!Number.isInteger(input.value) || input.value <= 0 || (input.kind === 'percent' && input.value > 100))
    return error(input.kind === 'percent' ? 'Enter a percent from 1 to 100' : 'Enter an amount above ₱0', undefined, 'value');
  if (!Number.isInteger(input.minimumServices) || input.minimumServices < 0) return error('Enter a minimum of ₱0 or more', undefined, 'minimumServices');
  const startsOn = input.startsOn || null;
  const endsOn = input.endsOn || null;
  if ((startsOn && !DAY.test(startsOn)) || (endsOn && !DAY.test(endsOn))) return error('Pick a valid date', undefined, endsOn && !DAY.test(endsOn) ? 'endsOn' : 'startsOn');
  if (startsOn && endsOn && endsOn < startsOn) return error('The end date is before the start date', undefined, 'endsOn');
  if (input.useLimit !== null && (!Number.isInteger(input.useLimit) || input.useLimit < 1)) return error('Enter a use limit of 1 or more, or leave it empty', undefined, 'useLimit');

  return runWrite(ctx.db, undefined, async (tx) => {
    const clash = await byCode(tx, code);
    if (clash && clash.id !== input.id) return error(`${code} already exists`, 'Pick another code.', 'code');
    const values = {
      code,
      kind: input.kind,
      value: input.value,
      minimumServices: input.minimumServices,
      startsOn,
      endsOn,
      useLimit: input.useLimit,
      oncePerCustomer: input.oncePerCustomer,
      active: input.active,
      note: input.note?.trim() || null,
    };
    if (input.id) {
      const [row] = await tx.update(voucher).set(values).where(eq(voucher.id, input.id)).returning({ id: voucher.id });
      if (!row) return error('That voucher no longer exists');
      return success({ id: row.id, code }, `${code} saved`, input.active ? undefined : 'Switched off — it can’t be used any more.');
    }
    const [row] = await tx.insert(voucher).values({ ...values, createdAt: ctx.now, createdBy: actorRef(ctx.actor) }).returning({ id: voucher.id });
    return success({ id: row.id, code }, `${code} saved`);
  });
}

export async function setVoucherActive(ctx: Ctx, input: { id: string; active: boolean }) {
  const denied = ownerOnly(ctx.actor, 'manage vouchers');
  if (denied) return denied;
  return runWrite(ctx.db, undefined, async (tx) => {
    const [row] = await tx.update(voucher).set({ active: input.active }).where(eq(voucher.id, input.id)).returning();
    if (!row) return error('That voucher no longer exists');
    return success({ id: row.id }, `${row.code} switched ${input.active ? 'on' : 'off'}`);
  });
}

/** A one-off favour: a fixed amount, one use, traceable by its note. */
export async function createSingleUseVoucher(ctx: Ctx, input: { value: number; note: string }) {
  const denied = ownerOnly(ctx.actor, 'manage vouchers');
  if (denied) return denied;
  if (!input.note?.trim()) return error('Say who or what it’s for', 'The note keeps the favour traceable.', 'note');
  const code = 'ONE-' + crypto.randomUUID().slice(0, 6).toUpperCase();
  return saveVoucher(ctx, { code, kind: 'fixed', value: input.value, minimumServices: 0, startsOn: null, endsOn: null, useLimit: 1, oncePerCustomer: false, active: true, note: input.note });
}

/** Every voucher with its usage, for the owners' list. */
export async function listVouchers(db: Db, range?: { from: string; to: string }) {
  const kept = sql`${voucherUse.releasedAt} is null`;
  // usesIn / givenIn: only uses on orders whose business day is in `range`.
  const inRange = range ? sql`${kept} and ${order.businessDay} between ${range.from} and ${range.to}` : sql`false`;
  const rows = await db
    .select({
      v: voucher,
      uses: sql<number>`count(${voucherUse.id}) filter (where ${kept})::int`,
      given: sql<number>`coalesce(sum(${voucherUse.discount}) filter (where ${kept}), 0)::int`,
      usesIn: sql<number>`count(${voucherUse.id}) filter (where ${inRange})::int`,
      givenIn: sql<number>`coalesce(sum(${voucherUse.discount}) filter (where ${inRange}), 0)::int`,
    })
    .from(voucher)
    .leftJoin(voucherUse, eq(voucherUse.voucherId, voucher.id))
    .leftJoin(order, eq(order.id, voucherUse.orderId))
    .groupBy(voucher.id)
    .orderBy(asc(voucher.code));
  return rows.map((r) => ({ ...r.v, uses: r.uses, given: r.given, usesIn: r.usesIn, givenIn: r.givenIn }));
}

export const describeVoucher = (v: Pick<VoucherRow, 'kind' | 'value' | 'minimumServices' | 'endsOn' | 'useLimit' | 'oncePerCustomer'>) =>
  [
    v.kind === 'fixed' ? `${peso(v.value)} off` : `${v.value}% off`,
    v.minimumServices ? `min ${peso(v.minimumServices)} order` : null,
    v.oncePerCustomer ? 'once per customer' : null,
    v.useLimit ? `${v.useLimit} use${v.useLimit === 1 ? '' : 's'} total` : null,
    v.endsOn ? `until ${shortDay(v.endsOn)}` : null,
  ]
    .filter(Boolean)
    .join(', ');
