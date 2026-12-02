// Catalog: services, add-on fee brackets and label.
import { and, asc, between, eq, ne, sql } from 'drizzle-orm';
import { addOnBracket, order, orderLine, service, setting } from '@/db/schema';
import type { Db } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import type { Bracket, Unit } from '@/domain/pricing';
import { actorRef, error, ownerOnly, success } from '@/domain/result';

export type Service = typeof service.$inferSelect;

export async function listServices(db: Db, opts: { activeOnly?: boolean } = {}): Promise<Service[]> {
  return db
    .select()
    .from(service)
    .where(opts.activeOnly ? eq(service.active, true) : undefined)
    .orderBy(asc(service.name));
}

/** Orders (not voided) per service in a range of business days, and how many orders that is in all. */
export async function serviceOrders(db: Db, range: { from: string; to: string }) {
  const where = and(ne(order.status, 'voided'), between(order.businessDay, range.from, range.to));
  const rows = await db
    .select({ serviceId: orderLine.serviceId, n: sql<number>`count(distinct ${order.id})::int` })
    .from(orderLine)
    .innerJoin(order, eq(order.id, orderLine.orderId))
    .where(where)
    .groupBy(orderLine.serviceId);
  const [all] = await db.select({ n: sql<number>`count(distinct ${order.id})::int` }).from(orderLine).innerJoin(order, eq(order.id, orderLine.orderId)).where(where);
  return { byService: new Map(rows.map((r) => [r.serviceId, r.n])), orders: all.n };
}

export type ServiceInput = { id?: string; name: string; unit: Unit; rate: number; minimumCharge: number; active: boolean };

/** Adds or edits a service. Price changes apply to new orders only: order lines keep their own rate. */
export async function saveService(ctx: Ctx, input: ServiceInput) {
  const denied = ownerOnly(ctx.actor, 'change the price list');
  if (denied) return denied;
  const name = input.name.trim();
  if (!name) return error('Give the service a name', undefined, 'name');
  if (input.unit !== 'kg' && input.unit !== 'piece') return error('Choose per kg or per piece', undefined, 'unit');
  if (!Number.isInteger(input.rate) || input.rate <= 0) return error('Enter a rate above ₱0', undefined, 'rate');
  if (!Number.isInteger(input.minimumCharge) || input.minimumCharge < 0)
    return error('Enter a minimum charge of ₱0 or more', 'Leave it at ₱0 for no minimum.', 'minimumCharge');

  return runWrite(ctx.db, undefined, async (tx) => {
    const values = { name, unit: input.unit, rate: input.rate, minimumCharge: input.minimumCharge, active: input.active };
    if (input.id) {
      const [row] = await tx.update(service).set(values).where(eq(service.id, input.id)).returning({ id: service.id });
      if (!row) return error('That service no longer exists');
      return success({ id: row.id }, `${name} saved`, 'Applies to new orders only. Existing orders keep their price.');
    }
    const [row] = await tx.insert(service).values({ ...values, createdBy: actorRef(ctx.actor) }).returning({ id: service.id });
    return success({ id: row.id }, `${name} saved`);
  });
}

export async function getAddOnSettings(db: Db): Promise<{ label: string; brackets: Bracket[] }> {
  const brackets = await db.select({ fromKg: addOnBracket.fromKg, fee: addOnBracket.fee }).from(addOnBracket).orderBy(asc(addOnBracket.fromKg));
  const [label] = await db.select().from(setting).where(eq(setting.key, 'addOnLabel'));
  return { label: (label?.value as string | undefined) ?? 'Add-on fee', brackets };
}

/** Replaces the whole bracket table and the fee's customer-facing name. */
export async function saveAddOnSettings(ctx: Ctx, input: { label: string; brackets: Bracket[] }) {
  const denied = ownerOnly(ctx.actor, 'change the add-on fee');
  if (denied) return denied;
  const label = input.label.trim();
  if (!label) return error('Give the fee a name customers will see', undefined, 'label');
  const seen = new Set<number>();
  for (const b of input.brackets) {
    if (!(b.fromKg > 0) || !Number.isFinite(b.fromKg)) return error('Each bracket needs a weight above 0 kg', undefined, 'brackets');
    if (!Number.isInteger(b.fee) || b.fee < 0) return error('Each bracket needs a fee of ₱0 or more', undefined, 'brackets');
    if (seen.has(b.fromKg)) return error(`Two brackets start at ${b.fromKg} kg`, 'Remove one of them.', 'brackets');
    seen.add(b.fromKg);
  }
  return runWrite(ctx.db, undefined, async (tx) => {
    const by = actorRef(ctx.actor);
    await tx.delete(addOnBracket);
    if (input.brackets.length) await tx.insert(addOnBracket).values(input.brackets.map((b) => ({ ...b, createdBy: by })));
    await tx
      .insert(setting)
      .values({ key: 'addOnLabel', value: label, createdBy: by })
      .onConflictDoUpdate({ target: setting.key, set: { value: label, createdBy: by } });
    return success(null, `${label} saved`, 'Applies to new orders only.');
  });
}
