// Orders: placement and pricing, order lines (price snapshot), status moves, undo, release.
import { and, asc, desc, eq, gt, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { customer, order, orderLine, owner, orderStatusChange, payment, service, voucher, voucherUse } from '@/db/schema';
import type { Db, Tx } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import { peso } from '@/domain/money';
import { describeLoad, orderNumber, paymentStatus, priceOrder, roundUpPeso, type LineInput, type OrderStatus } from '@/domain/pricing';
import { actorRef, error, ownerOnly, success, warning } from '@/domain/result';
import { daysBetween, manilaDateTime, manilaDay, startOfManilaDay } from '@/domain/time';
import { checkEdit, monthClosed } from './cash';
import { getAddOnSettings } from './catalog';
import { normalizeName } from './customers';
import { recordChange } from './history';
import { personNames } from './identity';
import { balanceOf, changeText, checkOffered, lockOrder, methodLabel, paidOn, recordPayment, type Method, type OrderRow } from './payments';
import { applyVoucher, normalizeCode, recordVoucherUse, voucherDiscount } from './vouchers';

export type PlaceOrderInput = {
  /** A returning customer's phone is saved only when none is on file. */
  customer: { id: string; phone?: string } | { name: string; phone?: string };
  lines: LineInput[];
  pickupOn?: string | null;
  instructions?: string;
  /** Split: an exact GCash amount, with cash (offered, or the exact rest when empty) covering the rest. Change comes only from cash. */
  payment: { method: 'later' } | { method: Method; offered?: number } | { method: 'split'; gcash: number; offered?: number };
  /** One voucher per order; blank means none. */
  voucherCode?: string;
  /** Set by the shop device, which picks the ids and order number itself so they stay the same once synced. */
  ids?: { order: string; customer?: string };
  number?: number;
  /** A discount the customer already got at the counter. Only a sync passes it, and only once the voucher was refused. */
  voucherTaken?: { voucherId: string; discount: number };
  idempotencyKey?: string;
};

/** Step 1 customer → step 2 load → step 3 payment. Errors name the field so the flow returns to that step. */
export async function placeOrder(ctx: Ctx, input: PlaceOrderInput) {
  const c = input.customer;
  const newName = 'name' in c ? c.name.trim().replace(/\s+/g, ' ') : null;
  if ('name' in c ? !newName : !c.id) return error('Enter the customer’s name or phone', 'Pick a customer or type a new name.', 'customer');

  const services = await ctx.db.select().from(service);
  for (const l of input.lines) {
    const s = services.find((x) => x.id === l.serviceId);
    if (l.quantity > 0 && (!s || !s.active)) return error(`${s?.name ?? 'That service'} is no longer offered`, 'Remove it from the load.', 'lines');
    if (l.quantity > 0 && Math.round(l.quantity * 100) / 100 !== l.quantity) return error('Use at most 2 decimals for kilos and pieces', undefined, 'lines');
  }
  const { brackets } = await getAddOnSettings(ctx.db);
  const priced = priceOrder(services, brackets, input.lines);
  if (priced.lines.length === 0) return error('Add at least one service', 'Tap a service and enter the kilos or pieces.', 'lines');

  const pay = input.payment;
  if (pay.method !== 'later') {
    if (pay.method !== 'cash' && pay.method !== 'gcash' && pay.method !== 'split') return error('Choose Cash, GCash, Split or Pay on pickup', undefined, 'method');
    if (pay.method === 'split' && !(Number.isInteger(pay.gcash) && pay.gcash > 0)) return error('Enter the GCash amount', 'It must be above ₱0.', 'gcash');
    const bad = checkOffered(pay.offered);
    if (bad) return bad;
  }
  const pickupOn = input.pickupOn || null;
  if (pickupOn && !/^\d{4}-\d{2}-\d{2}$/.test(pickupOn)) return error('Pick a pickup date', undefined, 'pickupOn');
  if (pickupOn && pickupOn < manilaDay(ctx.now)) return error('The pickup date has passed', 'Pick today or a later day.', 'pickupOn');

  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const by = actorRef(ctx.actor);
    let customerId: string;
    let customerName: string;
    if (newName) {
      const phone = 'phone' in c ? c.phone?.trim() || null : null;
      const [row] = await tx.insert(customer).values({ id: input.ids?.customer, name: newName, normalizedName: normalizeName(newName), phone, createdAt: ctx.now, createdBy: by }).returning();
      customerId = row.id;
      customerName = row.name;
    } else {
      const id = (c as { id: string }).id;
      const [row] = /^[0-9a-f-]{36}$/.test(id) ? await tx.select().from(customer).where(eq(customer.id, id)) : [];
      if (!row) return error('That customer wasn’t found', 'Search again or type a new name.', 'customer');
      const phone = 'phone' in c ? c.phone?.trim() : '';
      if (phone && !row.phone) await tx.update(customer).set({ phone }).where(eq(customer.id, row.id));
      customerId = row.id;
      customerName = row.name;
    }

    // Vouchers discount the whole order total, add-on fee included.
    let discount = 0;
    let voucherId: string | null = null;
    if (input.voucherTaken) {
      discount = Math.min(input.voucherTaken.discount, priced.total);
      voucherId = input.voucherTaken.voucherId;
    } else if (input.voucherCode?.trim()) {
      // A returning customer typed in as a new name still counts as that customer for once-per-customer codes.
      const [same] = newName
        ? await tx.select({ id: customer.id }).from(customer).where(and(eq(customer.normalizedName, normalizeName(newName)), ne(customer.id, customerId))).limit(1)
        : [];
      const v = await applyVoucher(tx, input.voucherCode, newName ? (same?.id ?? null) : customerId, priced.total, ctx.now);
      if (!v.ok) return error(v.reason, v.detail, 'voucher');
      discount = v.discount;
      voucherId = v.voucherId!;
    }
    // Totals are whole pesos. The round-up rides on the services, so gross − discounts still equals the total.
    const total = roundUpPeso(priced.total - discount);
    const roundUp = total - (priced.total - discount);
    if (pay.method === 'split' && pay.gcash > total)
      return error(`GCash can be at most ${peso(total)}`, 'That’s the whole order. Cash covers the rest; change comes only from cash.', 'gcash');

    const [o] = await tx
      .insert(order)
      .values({
        id: input.ids?.order,
        number: input.number,
        customerId,
        status: 'received',
        services: priced.services + roundUp,
        discount,
        voucherId,
        addOnFee: priced.addOnFee,
        total,
        pickupOn,
        instructions: input.instructions?.trim() || null,
        businessDay: manilaDay(ctx.now),
        createdAt: ctx.now,
        createdBy: by,
      })
      .returning();
    await tx.insert(orderLine).values(priced.lines.map((l) => ({ ...l, orderId: o.id })));
    if (voucherId) await recordVoucherUse(tx, ctx, { voucherId, orderId: o.id, customerId, discount });
    const no = orderNumber(o.number);

    let payText = 'Pay on pickup — saved as unpaid.';
    let change = 0;
    if (pay.method === 'split') {
      const g = await recordPayment(tx, ctx, o, 'gcash', pay.gcash, o.total);
      const c = g.due > 0 ? await recordPayment(tx, ctx, o, 'cash', pay.offered, g.due) : { amount: 0, change: 0, due: 0 };
      change = c.change;
      payText = `${peso(g.amount)} GCash + ${peso(c.amount)} cash` + (c.due > 0 ? ` · ${peso(c.due)} still due.` : ' · fully paid.') + changeText(c.change);
    } else if (pay.method !== 'later') {
      const r = await recordPayment(tx, ctx, o, pay.method, pay.offered, o.total);
      change = r.change;
      payText = `${peso(r.amount)} by ${methodLabel(pay.method)}` + (r.due > 0 ? ` · ${peso(r.due)} still due.` : ' · fully paid.') + changeText(r.change);
    }
    return success({ orderId: o.id, number: no, customerName, total: o.total, change }, `Order ${no} saved · ${peso(o.total)}`, payText);
  });
}

/**
 * An owner's new order from the dashboard: online, on their own login (not a tablet session), with the shop picking
 * the number and ids. What only the tablet's sync may set (its ids and number, a voucher already given) is ignored.
 * Cash taken here, the cash part of a split too, is held by that owner.
 */
export async function placeOwnOrder(ctx: Ctx, input: PlaceOrderInput) {
  const denied = ownerOnly(ctx.actor, 'record orders from the dashboard');
  if (denied) return denied;
  if (ctx.actor.kind === 'owner' && ctx.actor.deviceId) return error('Use the counter’s New order', 'On the shop tablet, orders are taken at the counter.');
  const { customer, lines, pickupOn, instructions, payment, voucherCode, idempotencyKey } = input;
  return placeOrder(ctx, { customer, lines, pickupOn, instructions, payment, voucherCode, idempotencyKey });
}

// ── Fixing a saved order ──────────────────────────────────────────────────
export type EditOrderInput = {
  orderId: string;
  lines: LineInput[];
  pickupOn: string | null;
  instructions: string;
  /** Owners only: a code sets or swaps the voucher, blank removes it. Left out (or the same code) keeps it. */
  voucherCode?: string | null;
  reason?: string;
  idempotencyKey?: string;
};

/**
 * Fixes a saved order's load, pickup date or note, on the same rules as fixing a payment: staff their own orders
 * before that day's cash closing, owners any time (with a reason once it is closed). Services already on the order
 * keep the price agreed at drop-off; the voucher is worked out again; the total can't drop below what's been paid.
 * Owners can also fix collected orders and set, swap or remove the voucher; the sales move with the new total.
 */
export async function editOrder(ctx: Ctx, input: EditOrderInput) {
  for (const l of input.lines ?? [])
    if (l.quantity > 0 && Math.round(l.quantity * 100) / 100 !== l.quantity) return error('Use at most 2 decimals for kilos and pieces', undefined, 'lines');
  const pickupOn = input.pickupOn || null;
  if (pickupOn && !/^\d{4}-\d{2}-\d{2}$/.test(pickupOn)) return error('Pick a pickup date', undefined, 'pickupOn');
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const o = /^[0-9a-f-]{36}$/.test(input.orderId ?? '') ? await lockOrder(tx, input.orderId) : undefined;
    if (!o || o.kind !== 'laundry') return error('That order wasn’t found');
    const no = orderNumber(o.number);
    if (o.status === 'voided' || (o.status === 'collected' && ctx.actor.kind !== 'owner'))
      return error(`${no} is ${label(o.status)}`, o.status === 'voided' ? 'Voided orders stay as they are.' : 'Only orders still in the shop can be fixed. Ask an owner.');
    const denied = await checkEdit(tx, ctx, { createdBy: o.createdBy, day: o.businessDay }, input.reason);
    if (denied) return denied;
    if (pickupOn && pickupOn < o.businessDay) return error('The pickup date is before the drop-off', `${no} came in on ${o.businessDay}.`, 'pickupOn');

    const old = await tx.select().from(orderLine).where(eq(orderLine.orderId, o.id)).orderBy(asc(orderLine.serviceName));
    const services = (await tx.select().from(service)).map((s) => {
      const agreed = old.find((l) => l.serviceId === s.id);
      return agreed ? { ...s, rate: agreed.rate, active: true } : s;
    });
    for (const l of input.lines) {
      const s = services.find((x) => x.id === l.serviceId);
      if (l.quantity > 0 && (!s || !s.active)) return error(`${s?.name ?? 'That service'} is no longer offered`, 'Remove it from the load.', 'lines');
    }
    const { brackets } = await getAddOnSettings(tx);
    const priced = priceOrder(services, brackets, input.lines);
    if (!priced.lines.length) return error('Add at least one service', 'To cancel the whole order, an owner voids it.', 'lines');

    let discount = 0;
    const [v] = o.voucherId ? await tx.select().from(voucher).where(eq(voucher.id, o.voucherId)) : [];
    const wanted = input.voucherCode == null ? undefined : normalizeCode(input.voucherCode);
    const swap = wanted !== undefined && wanted !== (v?.code ?? '');
    if (swap && ctx.actor.kind !== 'owner') return error('Only an owner can change the voucher', undefined, 'voucher');
    // A corrected load below the voucher's minimum loses the voucher (its use is given back), so the fix can still be saved.
    const keepVoucher = !swap && !!v && priced.total >= v.minimumServices;
    if (v && keepVoucher) discount = voucherDiscount(v, priced.total);
    // A new code is checked as on the day the order came in.
    const added = swap && wanted ? await applyVoucher(tx, wanted, o.customerId, priced.total, o.createdAt) : null;
    if (added && !added.ok) return error(added.reason, added.detail, 'voucher');
    if (added?.ok) discount = added.discount;
    const total = roundUpPeso(priced.total - discount);
    const roundUp = total - (priced.total - discount);
    const paid = await paidOn(tx, o.id);
    if (total < paid && !added) return error(`${peso(paid)} has already been paid on ${no}`, `The new total, ${peso(total)}, can’t be less. Fix the payment first.`, 'lines');
    // A voucher added to a paid order means the customer paid that much less: the latest payments come down to match,
    // cash before GCash within one split (change only ever came from cash).
    const cuts: { p: typeof payment.$inferSelect; to: number }[] = [];
    for (const p of total < paid ? await tx.select().from(payment).where(and(eq(payment.orderId, o.id), eq(payment.isRefund, false))).orderBy(desc(payment.createdAt), sql`${payment.method} = 'cash' desc`) : []) {
      const left = paid - total - cuts.reduce((n, c) => n + c.p.amount - c.to, 0);
      if (left <= 0) break;
      const denied = await checkEdit(tx, ctx, { createdBy: p.createdBy, day: p.businessDay }, input.reason);
      if (denied) return { ...denied, field: 'reason' as const };
      cuts.push({ p, to: p.amount - Math.min(left, p.amount) });
    }
    const newVoucher = added?.ok ? { id: added.voucherId!, code: added.code } : keepVoucher ? v : null;

    const instructions = input.instructions?.trim() || null;
    const changed = await recordChange(tx, ctx, {
      entity: 'order',
      entityId: o.id,
      reason: input.reason,
      before: { load: describeLoad(old), amount: o.total, voucher: v?.code ?? null, pickupOn: o.pickupOn, instructions: o.instructions },
      after: { load: describeLoad(priced.lines), amount: total, voucher: newVoucher?.code ?? null, pickupOn, instructions },
    });
    if (!changed) return success({ orderId: o.id }, 'Nothing changed');
    await tx.delete(orderLine).where(eq(orderLine.orderId, o.id));
    await tx.insert(orderLine).values(priced.lines.map((l) => ({ ...l, orderId: o.id })));
    await tx.update(order).set({ services: priced.services + roundUp, discount, addOnFee: priced.addOnFee, total, pickupOn, instructions, voucherId: newVoucher?.id ?? null }).where(eq(order.id, o.id));
    const use = and(eq(voucherUse.orderId, o.id), isNull(voucherUse.releasedAt));
    if (keepVoucher) await tx.update(voucherUse).set({ discount }).where(use);
    else if (v) await tx.update(voucherUse).set({ releasedAt: ctx.now }).where(use);
    if (added?.ok) await recordVoucherUse(tx, ctx, { voucherId: added.voucherId!, orderId: o.id, customerId: o.customerId, discount });
    for (const { p, to } of cuts) {
      await recordChange(tx, ctx, { entity: 'payment', entityId: p.id, reason: input.reason, before: { amount: p.amount, method: p.method }, after: { amount: to, method: p.method } });
      if (to) await tx.update(payment).set({ amount: to }).where(eq(payment.id, p.id));
      else await tx.delete(payment).where(eq(payment.id, p.id));
    }
    if (cuts.length) return success({ orderId: o.id }, `${no} updated · ${peso(total)}`, `${newVoucher!.code} applied. The payment went down by ${peso(paid - total)} to match.`);
    const dropped = v && !swap && !keepVoucher ? `${v.code} no longer applies (it needs a ${peso(v.minimumServices)} order), so it was removed. ` : '';
    return success({ orderId: o.id }, `${no} updated · ${peso(total)}`, dropped + (total > paid ? `${peso(total - paid)} still due.` : 'Fully paid.'));
  });
}

// ── Fixing an order's dates (owners) ─────────────────────────────────────
/** The move that made the order Ready now (an undone one doesn't count), and the release that made it Collected. */
const datedMoves = <M extends { kind: string; to: string }>(status: string, moves: M[]) => ({
  readyMove: status === 'ready' || status === 'collected' ? moves.findLast((m) => m.kind === 'advance' && m.to === 'ready') : undefined,
  releaseMove: status === 'collected' ? moves.findLast((m) => m.kind === 'release') : undefined,
});

/** ISO date-times; leave one out to keep it. */
export type OrderDatesInput = { orderId: string; dropOff?: string; ready?: string; collected?: string; reason: string; idempotencyKey?: string };

/**
 * Corrects when an order came in (its drop-off, which moves its sales), was moved to Ready (which moves its washed
 * count) or was released. Owner only, with a reason, on any order that isn't voided. The dates stay in order and in
 * the past, a date is only set once the order reached it, and closed months stay as they are. Payments keep their dates.
 */
export async function editOrderDates(ctx: Ctx, input: OrderDatesInput) {
  const denied = ownerOnly(ctx.actor, 'fix an order’s dates');
  if (denied) return denied;
  if (!input.reason?.trim()) return error('Give a reason for the change', 'Dates move sales and the washed count, so every change is kept with its reason.', 'reason');
  const asked: Partial<Record<'dropOff' | 'ready' | 'collected', Date>> = {};
  for (const field of ['dropOff', 'ready', 'collected'] as const) {
    const v = input[field];
    if (!v) continue;
    const at = new Date(v);
    if (Number.isNaN(at.getTime())) return error('Pick a date and time', undefined, field);
    if (at > ctx.now) return error('That’s in the future', 'Pick a time that has already passed.', field);
    asked[field] = at;
  }
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const o = /^[0-9a-f-]{36}$/.test(input.orderId ?? '') ? await lockOrder(tx, input.orderId) : undefined;
    if (!o || o.kind !== 'laundry') return error('That order wasn’t found');
    const no = orderNumber(o.number);
    if (o.status === 'voided') return error(`${no} is Voided`, 'A voided order’s dates stay as they are.');
    const moves = await tx.select().from(orderStatusChange).where(eq(orderStatusChange.orderId, o.id)).orderBy(asc(orderStatusChange.id));
    const { readyMove, releaseMove } = datedMoves(o.status, moves);
    if (asked.ready && !readyMove) return error(`${no} isn’t Ready yet`, 'Move it to Ready first, then fix the time.', 'ready');
    if (asked.collected && !releaseMove) return error(`${no} isn’t Collected yet`, 'Release it first, then fix the time.', 'collected');

    const dropOff = asked.dropOff ?? o.createdAt;
    const ready = asked.ready ?? readyMove?.createdAt;
    const collected = asked.collected ?? releaseMove?.createdAt;
    const timeOf = (m: (typeof moves)[number]) => (m.id === readyMove?.id ? ready! : m.id === releaseMove?.id ? collected! : m.createdAt);
    const early = moves.find((m) => timeOf(m) < dropOff);
    if (early) {
      const field = early.id === readyMove?.id ? 'ready' : early.id === releaseMove?.id ? 'collected' : 'dropOff';
      return error('A move can’t be before the drop-off', `${no} came in ${manilaDateTime(dropOff)} but was moved to ${label(early.to)} ${manilaDateTime(timeOf(early))}.`, field);
    }
    if (ready && collected && collected < ready) return error('Collected can’t be before Ready', `${no} was moved to Ready ${manilaDateTime(ready)}.`, asked.collected ? 'collected' : 'ready');

    const dropMoved = dropOff.getTime() !== o.createdAt.getTime();
    const locked =
      (dropMoved ? await monthClosed(tx, o.businessDay) : null) ??
      (await Promise.all(Object.entries(asked).map(([, at]) => monthClosed(tx, manilaDay(at))))).find(Boolean) ??
      null;
    if (locked) return locked;

    const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
    const changed = await recordChange(tx, ctx, {
      entity: 'order',
      entityId: o.id,
      reason: input.reason,
      before: { dropOff: iso(o.createdAt), readyAt: iso(readyMove?.createdAt), collectedAt: iso(releaseMove?.createdAt) },
      after: { dropOff: iso(dropOff), readyAt: iso(ready), collectedAt: iso(collected) },
    });
    if (!changed) return success({ orderId: o.id }, 'Nothing changed');
    await tx.update(order).set({ createdAt: dropOff, businessDay: manilaDay(dropOff), ...(releaseMove ? { collectedAt: collected } : {}) }).where(eq(order.id, o.id));
    if (readyMove) await tx.update(orderStatusChange).set({ createdAt: ready! }).where(eq(orderStatusChange.id, readyMove.id));
    if (releaseMove) await tx.update(orderStatusChange).set({ createdAt: collected! }).where(eq(orderStatusChange.id, releaseMove.id));
    return success({ orderId: o.id }, `${no} dates updated`, 'Payments keep their own dates.');
  });
}

// ── Status moves ──────────────────────────────────────────────────────────
const FLOW: OrderStatus[] = ['received', 'washing', 'ready'];
const label = (s: string) => s[0].toUpperCase() + s.slice(1);
const UNDO_WINDOW_MS = 15_000;

async function recordStatus(tx: Tx, ctx: Ctx, o: OrderRow, to: OrderStatus, kind: 'advance' | 'undo' | 'release' | 'void') {
  await tx
    .update(order)
    .set({ status: to, collectedAt: to === 'collected' ? ctx.now : null })
    .where(eq(order.id, o.id));
  await tx.insert(orderStatusChange).values({ orderId: o.id, from: o.status, to, kind, createdAt: ctx.now, createdBy: actorRef(ctx.actor) });
}

/** Moves an order one step forward: Received → Washing → Ready. Undoable. */
export async function advanceOrder(ctx: Ctx, input: { orderId: string; from?: OrderStatus; idempotencyKey?: string }) {
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const o = await lockOrder(tx, input.orderId);
    if (!o) return error('Pick an order first', 'That order wasn’t found.');
    const no = orderNumber(o.number);
    // A stale screen must not push an order two steps.
    if (input.from && o.status !== input.from) return error(`${no} is already ${label(o.status)}`, 'Someone moved it. The list is up to date now.');
    if (o.status === 'ready') return error(`${no} is already Ready`, 'Use Release when the customer picks it up.');
    if (o.status === 'collected' || o.status === 'voided') return error(`${no} is ${label(o.status)}`, 'Its status can’t move any more.');
    const to = FLOW[FLOW.indexOf(o.status) + 1];
    await recordStatus(tx, ctx, o, to, 'advance');
    return success({ orderId: o.id, status: to }, `${no} moved to ${label(to)}`, undefined, true);
  });
}

/**
 * Reverts the order's last move (a step forward, or a release) if the same person made it within 15 seconds and
 * nothing else touched the order. A payment taken with the release stays: the order is back to Ready, paid.
 */
export async function undoStatusChange(ctx: Ctx, input: { orderId: string; to?: string; idempotencyKey?: string }) {
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const o = await lockOrder(tx, input.orderId);
    if (!o) return error('Pick an order first', 'That order wasn’t found.');
    const no = orderNumber(o.number);
    const [last] = await tx.select().from(orderStatusChange).where(eq(orderStatusChange.orderId, o.id)).orderBy(desc(orderStatusChange.id)).limit(1);
    if (!last || (last.kind !== 'advance' && last.kind !== 'release')) return error('Nothing to undo', `${no} has no status move to undo.`);
    // Each toast undoes its own move; an older toast must not undo a newer one.
    if (input.to && last.to !== input.to) return error('That move was already followed by another', `${no} is ${label(o.status)} now. Undo the latest move instead.`);
    if (last.createdBy !== actorRef(ctx.actor)) return error('Can’t undo someone else’s move', `Only the person who moved ${no} can undo it.`);
    if (ctx.now.getTime() - last.createdAt.getTime() > UNDO_WINDOW_MS) return error('Too late to undo', `Undo works for 15 seconds after a move. ${no} stays ${label(o.status)}.`);
    const [touched] = await tx.select({ id: payment.id }).from(payment).where(and(eq(payment.orderId, o.id), gt(payment.createdAt, last.createdAt))).limit(1);
    if (touched) return error('Can’t undo', `${no} took a payment after it was moved.`);
    await recordStatus(tx, ctx, o, last.from as OrderStatus, 'undo');
    return success({ orderId: o.id, status: last.from }, `${no} is back to ${label(last.from)}`);
  });
}

/**
 * Moves several orders one step from the same stage: Received → Washing → Ready, or a paid Ready → Collected.
 * Each order is its own write, so one that can't move (still owes, moved by someone else) doesn't stop the rest.
 */
export async function moveOrders(ctx: Ctx, input: { orderIds: string[]; from: 'received' | 'washing' | 'ready'; idempotencyKey?: string }) {
  if (!input.orderIds.length) return error('Pick some orders first');
  const results = [];
  for (const orderId of input.orderIds) {
    const idempotencyKey = input.idempotencyKey && `${input.idempotencyKey}:${orderId}`;
    results.push(input.from === 'ready' ? await releaseOrder(ctx, { orderId, idempotencyKey }) : await advanceOrder(ctx, { orderId, from: input.from, idempotencyKey }));
  }
  const moved = results.filter((r) => r.kind === 'success').length;
  const failed = results.filter((r) => r.kind === 'error');
  const to = input.from === 'ready' ? 'Collected' : label(FLOW[FLOW.indexOf(input.from) + 1]);
  const title = `${moved} order${moved === 1 ? '' : 's'} moved to ${to}`;
  if (!failed.length) return success({ moved }, title);
  const why = [failed[0].title, failed[0].detail].filter(Boolean).join('. ');
  if (!moved) return failed.length === 1 ? failed[0] : error(`None of the ${failed.length} orders moved`, why);
  return warning({ moved }, `${title}, ${failed.length} didn’t`, why);
}

// ── Release ───────────────────────────────────────────────────────────────
async function customerName(tx: Tx, o: OrderRow) {
  const [c] = await tx.select({ name: customer.name }).from(customer).where(eq(customer.id, o.customerId));
  return c.name;
}

/** Hands a fully paid Ready order to the customer: Ready → Collected. */
export async function releaseOrder(ctx: Ctx, input: { orderId: string; idempotencyKey?: string }) {
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const o = await lockOrder(tx, input.orderId);
    if (!o) return error('Pick an order first', 'That order wasn’t found.');
    const no = orderNumber(o.number);
    if (o.status !== 'ready') return error(`${no} isn’t Ready`, `It’s ${label(o.status)}. Only Ready orders can be released.`);
    const due = balanceOf(o, await paidOn(tx, o.id));
    if (due > 0) return error(`${peso(due)} still due on ${no}`, `Use “Take ${peso(due)} and release”.`);
    await recordStatus(tx, ctx, o, 'collected', 'release');
    return success({ orderId: o.id }, `${no} released to ${await customerName(tx, o)}`, 'Marked Collected.', true);
  });
}

/**
 * "Take ₱X and release": takes the payment and releases only if nothing is left due; otherwise the payment is
 * kept, the order stays Ready, and the warning says what's still due.
 */
/** Cash or GCash, or a split: `gcash` by GCash and the rest in cash (`offered` is the cash handed over). */
export type ReleaseInput =
  | { orderId: string; method: Method; offered?: number; idempotencyKey?: string }
  | { orderId: string; method: 'split'; gcash: number; offered?: number; idempotencyKey?: string };

export async function payAndRelease(ctx: Ctx, input: ReleaseInput) {
  if (input.method !== 'cash' && input.method !== 'gcash' && input.method !== 'split') return error('Choose Cash, GCash or Split', undefined, 'method');
  if (input.method === 'split' && !(Number.isInteger(input.gcash) && input.gcash > 0)) return error('Enter the GCash amount', 'It must be above ₱0.', 'gcash');
  const bad = checkOffered(input.offered);
  if (bad) return bad;
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const o = await lockOrder(tx, input.orderId);
    if (!o) return error('Pick an order first', 'That order wasn’t found.');
    const no = orderNumber(o.number);
    if (o.status !== 'ready') return error(`${no} isn’t Ready`, `It’s ${label(o.status)}. Only Ready orders can be released.`);
    const due = balanceOf(o, await paidOn(tx, o.id));
    if (due <= 0) return error(`Nothing is due on ${no}`, 'Use Release.');
    let r: { amount: number; change: number; due: number };
    let taken: string;
    if (input.method === 'split') {
      if (input.gcash > due) return error(`GCash can be at most ${peso(due)}`, 'That’s all that’s due. Cash covers the rest; change comes only from cash.', 'gcash');
      const g = await recordPayment(tx, ctx, o, 'gcash', input.gcash, due);
      const c = g.due > 0 ? await recordPayment(tx, ctx, o, 'cash', input.offered, g.due) : { amount: 0, change: 0, due: 0 };
      r = { amount: g.amount + c.amount, change: c.change, due: c.due };
      taken = `${peso(g.amount)} GCash + ${peso(c.amount)} cash`;
    } else {
      r = await recordPayment(tx, ctx, o, input.method, input.offered, due);
      taken = `${peso(r.amount)} ${methodLabel(input.method)}`;
    }
    const data = { orderId: o.id, ...r, released: r.due === 0 };
    if (r.due > 0) return warning(data, `${taken} received · not released`, `${peso(r.due)} still due on ${no}.` + changeText(r.change));
    await recordStatus(tx, ctx, o, 'collected', 'release');
    const what = input.method === 'split' ? taken : peso(r.amount);
    return success(data, `${what} received · ${no} released to ${await customerName(tx, o)}`, 'Marked Collected.' + changeText(r.change), true);
  });
}

// ── Void ──────────────────────────────────────────────────────────────────
/**
 * Owner only, with a reason. With payments the first call returns a confirmation naming the refund by method;
 * the confirmed call refunds each method in full, marks the order Voided and releases its voucher use.
 */
export async function voidOrder(ctx: Ctx, input: { orderId: string; reason: string; confirmToken?: string; idempotencyKey?: string }) {
  const denied = ownerOnly(ctx.actor, 'void orders');
  if (denied) return denied;
  return runWrite(ctx.db, input.idempotencyKey, async (tx) => {
    const o = await lockOrder(tx, input.orderId);
    if (!o) return error('Pick an order first', 'That order wasn’t found.');
    const no = orderNumber(o.number);
    if (o.status === 'voided') return error(`${no} is already voided`);
    if (o.status === 'collected')
      return error(`${no} was already collected`, 'Collected orders can’t be voided. Record customer compensation as an expense instead.');
    const reason = input.reason?.trim();
    if (!reason) return error('Give a reason for the void', 'Say why, so every void is explained.', 'reason');

    // Cash an owner holds is refunded by that owner, not from the drawer.
    const byMethod = await tx
      .select({ method: payment.method, heldBy: payment.heldBy, holder: owner.name, paid: sql<number>`sum(${payment.amount})::int` })
      .from(payment)
      .leftJoin(owner, eq(owner.id, payment.heldBy))
      .where(eq(payment.orderId, o.id))
      .groupBy(payment.method, payment.heldBy, owner.name)
      .orderBy(asc(payment.method), asc(payment.heldBy));
    const refunds = byMethod.filter((m) => m.paid > 0);
    const paid = refunds.reduce((t, m) => t + m.paid, 0);
    const token = `void:${o.id}:${refunds.map((m) => `${m.method}${m.heldBy ? `@${m.heldBy}` : ''}=${m.paid}`).join(',')}`;
    // Every void is confirmed: with money taken the summary names the refund; without, it can't be undone either.
    if (input.confirmToken !== token)
      return {
        kind: 'confirm',
        title: paid > 0 ? `Void ${no} and refund ${peso(paid)}?` : `Void ${no}?`,
        detail:
          paid > 0
            ? 'Refund: ' + refunds.map((m) => `${peso(m.paid)} ${m.method === 'gcash' ? 'GCash' : m.heldBy ? `cash from ${m.holder}` : 'cash from the drawer'}`).join(' + ') + '. The order is kept, marked Voided.'
            : 'Nothing was paid. The order is kept, marked Voided, and can’t be moved again.',
        token,
      } as const;

    const by = actorRef(ctx.actor);
    const businessDay = manilaDay(ctx.now);
    for (const m of refunds)
      await tx.insert(payment).values({ orderId: o.id, method: m.method, amount: -m.paid, isRefund: true, heldBy: m.heldBy, businessDay, createdAt: ctx.now, createdBy: by });
    await recordStatus(tx, ctx, o, 'voided', 'void');
    await tx.update(order).set({ voidReason: reason, voidedAt: ctx.now, voidedBy: by }).where(eq(order.id, o.id));
    const was = o.status.charAt(0).toUpperCase() + o.status.slice(1);
    await recordChange(tx, ctx, { entity: 'order', entityId: o.id, reason, before: { status: was, refunded: null }, after: { status: 'Voided', refunded: paid || null } });
    await tx.update(voucherUse).set({ releasedAt: ctx.now }).where(and(eq(voucherUse.orderId, o.id), isNull(voucherUse.releasedAt)));
    return success({ orderId: o.id, refunded: paid }, `${no} voided`, paid > 0 ? `${peso(paid)} refunded.` : 'No money had been taken.');
  });
}

// ── Queries ───────────────────────────────────────────────────────────────
export type OrderCard = {
  id: string;
  number: string;
  status: OrderStatus;
  customerName: string;
  load: string;
  total: number;
  paid: number;
  due: number;
  paymentStatus: ReturnType<typeof paymentStatus> | null;
  pickupOn: string | null;
  createdAt: Date;
};

async function toCards(db: Db, rows: { o: OrderRow; customerName: string }[]): Promise<OrderCard[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.o.id);
  const [lines, paid] = await Promise.all([
    db.select().from(orderLine).where(inArray(orderLine.orderId, ids)),
    db
      .select({ orderId: payment.orderId, paid: sql<number>`sum(${payment.amount})::int` })
      .from(payment)
      .where(inArray(payment.orderId, ids))
      .groupBy(payment.orderId),
  ]);
  return rows.map(({ o, customerName }) => {
    const p = paid.find((x) => x.orderId === o.id)?.paid ?? 0;
    return {
      id: o.id,
      number: orderNumber(o.number),
      status: o.status,
      customerName,
      load: describeLoad(lines.filter((l) => l.orderId === o.id)),
      total: o.total,
      paid: p,
      due: balanceOf(o, p),
      paymentStatus: o.status === 'voided' ? null : paymentStatus(o.total, p),
      pickupOn: o.pickupOn,
      createdAt: o.createdAt,
    };
  });
}

const cardRows = (db: Db) => db.select({ o: order, customerName: customer.name }).from(order).innerJoin(customer, eq(customer.id, order.customerId));

/** Orders in Received, Washing and Ready, plus those collected today. */
export async function statusBoard(db: Db, now: Date) {
  const rows = await cardRows(db)
    .where(or(inArray(order.status, FLOW), and(eq(order.status, 'collected'), gte(order.collectedAt, startOfManilaDay(manilaDay(now))))))
    .orderBy(asc(order.number));
  const cards = await toCards(db, rows);
  const col = (s: OrderStatus) => cards.filter((c) => c.status === s);
  return { received: col('received'), washing: col('washing'), ready: col('ready'), collected: col('collected') };
}

export type StatusBoard = Awaited<ReturnType<typeof statusBoard>>;

/** Days since drop-off, by Manila business day. */
export const daysWaiting = (c: OrderCard, today: string) => daysBetween(manilaDay(c.createdAt), today);

/** What the owners' Today page flags from the board: money still owed and laundry left too long. */
export function boardBrief(board: StatusBoard, today: string, longWait = 14) {
  const sumDue = (cs: OrderCard[]) => cs.reduce((t, c) => t + c.due, 0);
  const owing = board.ready.filter((c) => c.due > 0);
  const waiting = board.ready.filter((c) => daysWaiting(c, today) >= longWait).sort((a, b) => +a.createdAt - +b.createdAt);
  const droppedToday = [...board.received, ...board.washing, ...board.ready, ...board.collected].filter((c) => manilaDay(c.createdAt) === today);
  return {
    owing: { count: owing.length, due: sumDue(owing) },
    waiting: { count: waiting.length, oldest: waiting[0] ?? null },
    unpaidDropOffs: board.received.filter((c) => c.due > 0 && manilaDay(c.createdAt) === today),
    /** Still owed on orders that came in today, and how many of them still owe something. */
    dueFromToday: sumDue(droppedToday),
    unpaidToday: droppedToday.filter((c) => c.due > 0).length,
  };
}

/** Finds orders by number ("412", "WUY-00412"), customer name or phone. Newest first. */
export async function searchOrders(db: Db, query: string, limit = 20): Promise<OrderCard[]> {
  const q = normalizeName(query);
  if (!q) return [];
  const n = /^(wuy-?)?0*(\d+)$/.exec(q)?.[2];
  const d = query.replace(/\D/g, '');
  const rows = await cardRows(db)
    .where(
      or(
        n ? eq(order.number, Number(n)) : undefined,
        sql`strpos(${customer.normalizedName}, ${q}) > 0`,
        d.length >= 3 ? sql`strpos(regexp_replace(coalesce(${customer.phone}, ''), '\\D', '', 'g'), ${d}) > 0` : undefined,
      ),
    )
    .orderBy(desc(order.number))
    .limit(limit);
  return toCards(db, rows);
}

/** Everything the order panel shows. */
export async function getOrder(db: Db, orderId: string) {
  if (!/^[0-9a-f-]{36}$/.test(orderId)) return null;
  const [row] = await cardRows(db).where(eq(order.id, orderId));
  if (!row) return null;
  // Everything below needs only the order row, so it goes in one round trip's wait.
  const [[card], lines, [c], names, history, payments, [v], others, offered] = await Promise.all([
    toCards(db, [row]),
    db.select().from(orderLine).where(eq(orderLine.orderId, orderId)).orderBy(asc(orderLine.serviceName)),
    db.select().from(customer).where(eq(customer.id, row.o.customerId)),
    personNames(db),
    db.select().from(orderStatusChange).where(eq(orderStatusChange.orderId, orderId)).orderBy(asc(orderStatusChange.id)),
    db.select().from(payment).where(eq(payment.orderId, orderId)).orderBy(asc(payment.createdAt)),
    row.o.voucherId ? db.select({ code: voucher.code }).from(voucher).where(eq(voucher.id, row.o.voucherId)) : [],
    // What the customer still owes on their other orders, so it is asked for at pickup too.
    db
      .select({ id: order.id, due: sql<number>`(${order.total} - coalesce((select sum(p.amount) from payment p where p.order_id = "order".id), 0))::int` })
      .from(order)
      .where(and(eq(order.customerId, row.o.customerId), ne(order.id, orderId), ne(order.status, 'voided'))),
    // What "Fix order" can pick: services offered now, plus any no longer offered that are already on this order.
    db.select({ id: service.id, name: service.name, unit: service.unit }).from(service).where(eq(service.active, true)).orderBy(asc(service.name)),
  ]);
  const owing = others.filter((x) => x.due > 0);
  const { readyMove, releaseMove } = datedMoves(row.o.status, history);
  const serviceChoices = [...offered, ...lines.filter((l) => !offered.some((s) => s.id === l.serviceId)).map((l) => ({ id: l.serviceId, name: l.serviceName, unit: l.unit }))];
  return {
    serviceChoices,
    otherDue: owing.reduce((t, x) => t + x.due, 0),
    otherOrdersOwing: owing.length,
    kind: row.o.kind,
    voucherCode: v?.code ?? null,
    voidReason: row.o.voidReason,
    voidedBy: row.o.voidedBy ? (names.get(row.o.voidedBy) ?? 'Unknown') : null,
    businessDay: row.o.businessDay,
    ...card,
    customerId: c.id,
    customerPhone: c.phone,
    services: row.o.services,
    /** What the total was rounded up by to reach a whole peso: services beyond the lines' own amounts. */
    roundUp: lines.length ? Math.max(0, row.o.services - lines.reduce((t, l) => t + l.amount, 0)) : 0,
    discount: row.o.discount,
    addOnFee: row.o.addOnFee,
    kg: Math.round(lines.filter((l) => l.unit === 'kg').reduce((t, l) => t + l.quantity * 100, 0)) / 100,
    pickupOn: row.o.pickupOn,
    instructions: row.o.instructions,
    takenBy: names.get(row.o.createdBy) ?? 'Unknown',
    createdBy: row.o.createdBy,
    lines,
    /** The times "Fix dates" can change; null until the order gets there. */
    readyAt: readyMove?.createdAt ?? null,
    collectedAt: releaseMove?.createdAt ?? null,
    history: history.map((h) => ({ from: h.from, to: h.to, kind: h.kind, at: h.createdAt, by: names.get(h.createdBy) ?? 'Unknown' })),
    payments: payments.map((p) => ({ id: p.id, method: p.method, amount: p.amount, isRefund: p.isRefund, day: p.businessDay, createdBy: p.createdBy, at: p.createdAt, by: names.get(p.createdBy) ?? 'Unknown' })),
  };
}

export type OrderDetail = NonNullable<Awaited<ReturnType<typeof getOrder>>>;
