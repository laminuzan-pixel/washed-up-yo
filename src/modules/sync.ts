// Sync: the shop device works on its own copy of the data and sends its waiting changes here to be applied.
import { and, asc, eq, gte, isNull, lte, sql, type SQL } from 'drizzle-orm';
import { order, shopDevice, staff, syncProblem } from '@/db/schema';
import type { Db, Tx } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import { peso } from '@/domain/money';
import { actorRef, error, ownerOnly, success, type Actor, type CommandResult } from '@/domain/result';
import { numbersLeft } from '@/domain/numbers';
import { orderNumber } from '@/domain/pricing';
import { addDays, manilaDay, shortDay, startOfManilaDay } from '@/domain/time';
import { clockOutChecked, lockOwnerTools, personNames, signIn } from './identity';
import { closeCash } from './cash';
import { editExpense, recordExpense } from './expenses';
import { advanceOrder, editOrder, payAndRelease, placeOrder, releaseOrder, undoStatusChange, voidOrder, type PlaceOrderInput } from './orders';
import { editPayment, takePayment } from './payments';

/** One piece of counter work done on the tablet: a command, who did it and when, by the tablet's clock. */
export type WaitingChange = { key: string; command: string; at: string; actor: Actor; input: unknown };

type Command = (ctx: Ctx, input: never) => Promise<CommandResult<unknown>>;

/** The counter commands the tablet can run without internet. Each runs the same way on the tablet and here. */
export const OFFLINE_COMMANDS = {
  // The tablet checks PINs itself, so these arrive without one.
  signIn,
  clockOut: clockOutChecked,
  lockOwnerTools,
  placeOrder,
  advanceOrder,
  undoStatusChange,
  takePayment,
  releaseOrder,
  payAndRelease,
  recordExpense,
  closeCash,
} satisfies Record<string, Command>;

const unknown: Command = async () => error('This tablet is running an older version', 'Update it and sync again.');

type Problem = { kind: 'refused' | 'noted'; title: string; detail?: string };

/** Applies the tablet's waiting changes in order, each as it happened on the tablet, keeping every problem for the owners. */
export async function applyChanges(db: Db, deviceId: string, now: Date, changes: WaitingChange[]) {
  let applied = 0;
  let problems = 0;
  for (const c of changes) {
    // A change that breaks is kept for the owners; it must never hold back every change after it.
    const r = await applyOne(db, c).catch((e: unknown) => {
      console.error(`Sync: change ${c.key} (${c.command}) failed`, e);
      return { ok: false, problems: [{ kind: 'refused' as const, title: 'The shop couldn’t apply this change', detail: 'Check the order or record it again by hand.' }] };
    });
    if (r.ok) applied++;
    problems += r.problems.length;
    // Keyed by change and title, so a change sent again isn't listed twice.
    for (const p of r.problems)
      await db
        .insert(syncProblem)
        .values({ deviceId, changeKey: c.key, command: c.command, input: c.input, at: new Date(c.at), by: actorRef(c.actor), ...p })
        .onConflictDoNothing();
  }
  return { applied, problems };
}

/** Runs one waiting change: here for real, and on the tablet again over fresh data while it is still waiting. */
export async function applyOne(db: Db, c: WaitingChange): Promise<{ ok: boolean; problems: Problem[] }> {
  const run = (Object.hasOwn(OFFLINE_COMMANDS, c.command) ? OFFLINE_COMMANDS[c.command as keyof typeof OFFLINE_COMMANDS] : unknown) as Command;
  const ctx = { db, actor: c.actor, now: new Date(c.at) };
  const { voucherTaken, ...rest } = c.input as { voucherTaken?: PlaceOrderInput['voucherTaken'] };
  const input = { ...rest, idempotencyKey: c.key };
  const problems: Problem[] = [];
  let r: CommandResult<unknown>;
  try {
    r = await run(ctx, input as never);
  } catch (e) {
    // Past the end of its blocks the tablet counts on by itself; a number taken meanwhile gets a new one.
    if (!(c.command === 'placeOrder' && takenNumber(e))) throw e;
    r = await placeOrder(ctx, { ...(input as PlaceOrderInput), number: undefined, voucherTaken });
    if (r.kind === 'success' || r.kind === 'warning') {
      const was = orderNumber((input as PlaceOrderInput).number!);
      problems.push({ kind: 'noted', title: `${was} was already taken, so the order is now ${(r.data as { number: string }).number}`, detail: 'Write the new number on its receipt and bag tag.' });
    }
  }
  // The customer already paid the discounted price and left, so a refused voucher keeps its discount.
  if (r.kind === 'error' && r.field === 'voucher' && c.command === 'placeOrder' && voucherTaken) {
    const refused = r.title;
    r = await placeOrder(ctx, { ...(input as PlaceOrderInput), voucherCode: undefined, voucherTaken });
    if (r.kind !== 'error') problems.push({ kind: 'noted', title: refused, detail: 'The discount the customer got at the counter was kept.' });
  }
  if (r.kind === 'error' || r.kind === 'confirm') return { ok: false, problems: [...problems, { kind: 'refused', title: r.title, detail: r.detail }] };

  const onTablet = (c.input as { expectedOnTablet?: number }).expectedOnTablet;
  // Commands like lockOwnerTools succeed with no data.
  const expected = (r.data as { expected?: number } | null | undefined)?.expected;
  if (c.command === 'closeCash' && onTablet !== undefined && expected !== undefined && expected !== onTablet)
    problems.push({
      kind: 'noted',
      title: `${shortDay(manilaDay(ctx.now))} cash count: expected ${peso(expected)}, not ${peso(onTablet)}`,
      detail: `The drawer changed in admin before the tablet’s count arrived. Over or short is worked out from ${peso(expected)}.`,
    });
  if (c.command === 'signIn' && c.actor.kind === 'staff') {
    const [s] = await db.select({ name: staff.name, active: staff.active }).from(staff).where(eq(staff.id, c.actor.staffId));
    if (s && !s.active) problems.push({ kind: 'noted', title: `${s.name} signed in after being deactivated`, detail: 'The tablet hadn’t synced since. Their shift was still recorded.' });
  }
  return { ok: true, problems };
}

const takenNumber = (e: unknown) => {
  const pg = (e as { cause?: { code?: string; constraint?: string } }).cause ?? (e as { code?: string; constraint?: string });
  return pg.code === '23505' && pg.constraint === 'order_number_unique';
};

/** How many order numbers the tablet keeps in hand, so it can take orders through a long outage. */
export const NUMBERS_IN_HAND = 1000;

export type CheckIn = { tabletNow: string; waiting: number; nextNumber: number };

/**
 * The tablet reporting in after sending its changes: records what it still holds and tops up its order numbers.
 * `waiting` is what it couldn't send yet; with none left the tablet is fully synced.
 */
export async function checkIn(db: Db, deviceId: string, now: Date, report: CheckIn) {
  return db.transaction(async (tx) => {
    const [d] = await tx.select().from(shopDevice).where(eq(shopDevice.id, deviceId)).for('update');
    // A tablet whose storage was cleared starts counting again; carry it on past the numbers it already used.
    let nextNumber = report.nextNumber;
    for (const b of d.numberBlocks) {
      const [u] = await tx.select({ n: sql<number | null>`max(${order.number})` }).from(order).where(and(gte(order.number, b.from), lte(order.number, b.to)));
      if (u.n !== null) nextNumber = Math.max(nextNumber, u.n + 1);
    }
    const numberBlocks = d.numberBlocks.filter((b) => b.to >= nextNumber);
    const short = NUMBERS_IN_HAND - numbersLeft(numberBlocks, nextNumber);
    if (short > 0) {
      // Taken from the shared sequence, so orders made in admin meanwhile get numbers after the block.
      // Both drivers (Neon, PGlite) return { rows }; the shared Db type can't say so.
      const { rows } = (await tx.execute(sql`select nextval('order_number_seq') as n`)) as unknown as { rows: { n: string | number }[] };
      const from = Number(rows[0].n);
      await tx.execute(sql`select setval('order_number_seq', ${from + short - 1})`);
      numberBlocks.push({ from, to: from + short - 1 });
    }
    await tx
      .update(shopDevice)
      .set({ numberBlocks, lastSeenAt: now, waitingChanges: report.waiting, ...(report.waiting === 0 ? { lastSyncAt: now } : {}) })
      .where(eq(shopDevice.id, deviceId));
    await checkClock(tx, deviceId, now, new Date(report.tabletNow));
    return { numberBlocks, nextNumber };
  });
}

const CLOCK_SLACK_MS = 5 * 60_000;

/** Offline, every time comes from the tablet's clock, so one that is off is worth an owner's look. */
async function checkClock(tx: Tx, deviceId: string, now: Date, tabletNow: Date) {
  const off = tabletNow.getTime() - now.getTime();
  if (!(Math.abs(off) > CLOCK_SLACK_MS)) return;
  const [open] = await tx.select({ id: syncProblem.id }).from(syncProblem).where(and(eq(syncProblem.deviceId, deviceId), eq(syncProblem.command, 'clock'), isNull(syncProblem.resolvedAt)));
  if (open) return;
  const ms = Math.abs(off);
  const [n, unit] = ms >= 86_400_000 ? [Math.round(ms / 86_400_000), 'day'] : ms >= 3_600_000 ? [Math.round(ms / 3_600_000), 'hour'] : [Math.round(ms / 60_000), 'minute'];
  await tx.insert(syncProblem).values({
    deviceId,
    kind: 'noted',
    command: 'clock',
    at: now,
    title: `The tablet’s clock was ${n} ${unit}${n === 1 ? '' : 's'} ${off < 0 ? 'behind' : 'ahead'}`,
    detail: 'Orders, payments and clock-ins it saved offline may have the wrong time. Fix them under Attendance and the order itself.',
  });
}

// ── What the tablet downloads ─────────────────────────────────────────────
/** Days of history the tablet keeps: enough for a pay period, the month so far and recent searches. */
const HISTORY_DAYS = 40;

/**
 * Table name → its rows as Postgres JSON, ready for json_populate_recordset on the tablet. `tables` is null when nothing
 * changed since the download whose `hash` the tablet sent, so an idle tablet doesn't pull the whole copy again.
 */
export type Snapshot = { deviceId: string; hash: string; tables: Record<string, unknown[]> | null };

const rowsOf = async <T>(q: Db | Tx, query: SQL) => ((await q.execute(query)) as unknown as { rows: T[] }).rows;

/**
 * The tablet's copy: everything the counter reads, with history cut to the last HISTORY_DAYS (or back to the last cash
 * count, which the drawer is worked out from). Open orders, and orders with money moved in that time, come whatever their age.
 * Built in one query; with `known` equal to its hash only the hash leaves the database.
 * shortcut: the whole copy whenever anything changed (a few hundred KB for one shop); send only what changed if it grows past a few MB.
 */
export async function snapshot(db: Db, deviceId: string, now: Date, known?: string): Promise<Snapshot> {
  const today = manilaDay(now);
  const [last] = await rowsOf<{ day: string | null }>(db, sql`select max(business_day)::text as day from cash_closing where business_day <= ${today}`);
  const recent = addDays(today, -HISTORY_DAYS);
  const from = last.day && last.day < recent ? last.day : last.day ? recent : '1970-01-01';
  const since = startOfManilaDay(from).toISOString();
  const kept = sql`(select id from "order" where status in ('received', 'washing', 'ready') or kind = 'balance_adjustment'
    or business_day >= ${from} or collected_at >= ${since} or voided_at >= ${since}
    or id in (select order_id from payment where business_day >= ${from})
    or id in (select order_id from cash_movement where business_day >= ${from} and order_id is not null))`;
  const dated = sql`business_day >= ${from}`;
  const pick: [string, SQL | null][] = [
    ['service', null],
    ['add_on_bracket', null],
    ['setting', null],
    ['expense_category', null],
    ['voucher', null],
    ['voucher_use', null],
    ['staff', null],
    ['owner', null],
    ['customer', null],
    ['profit_allocation', null],
    ['payroll_run', null],
    ['payroll_line', null],
    ['shop_device', sql`id = ${deviceId}`],
    ['order', sql`id in ${kept}`],
    ['order_line', sql`order_id in ${kept}`],
    ['order_status_change', sql`order_id in ${kept}`],
    ['payment', sql`order_id in ${kept}`],
    ['cash_movement', dated],
    ['expense', dated],
    ['cash_advance', dated],
    ['profit_payout', dated],
    ['cash_closing', dated],
    ['attendance', sql`clock_in >= ${since} or clock_out is null`],
  ];
  const tables = sql.join(
    pick.map(([name, where]) => sql`${name}::text, (select coalesce(json_agg(t), '[]'::json) from (select * from ${sql.identifier(name)} ${where ? sql`where ${where}` : sql``}) t)`),
    sql`, `,
  );
  // Every check-in rewrites the device's own sync fields; they mustn't make an unchanged copy look new.
  const [r] = await rowsOf<{ hash: string; tables: Snapshot['tables'] }>(
    db,
    sql`select hash, case when hash = ${known ?? ''} then null else j end as tables from (
      select j, md5(((j::jsonb - 'shop_device') || jsonb_build_object('shop_device',
        (select jsonb_agg(d - 'last_seen_at' - 'last_sync_at' - 'waiting_changes' - 'number_blocks') from jsonb_array_elements(j::jsonb -> 'shop_device') d)))::text) as hash
      from (select json_build_object(${tables}) as j) s) x`,
  );
  return { deviceId, hash: r.hash, tables: r.tables };
}

// ── The sync endpoint ─────────────────────────────────────────────────────
/**
 * One round trip from the tablet: a batch of waiting changes (and how many it still holds), its clock and next order
 * number, and at most one online-only command, run once everything before it has been applied. With nothing left to send
 * it gets fresh data when it asks (download), which it does after sending work, on Sync now, and every few minutes.
 */
export type SyncRequest = {
  changes: WaitingChange[];
  remaining: number;
  tabletNow: string;
  nextNumber: number;
  download?: boolean;
  schemaHash?: string;
  /** The hash of the tablet's last download; only sent when its copy has nothing of its own since. */
  snapshotHash?: string;
  online?: WaitingChange;
};
export type SyncResponse = Awaited<ReturnType<typeof handleSync>>;
/** The schema as SQL statements, sent with a download when the tablet's copy is built from an older one. */
export type LocalSchema = { hash: string; statements: string[] };

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Checks a request body from the tablet. The device comes from its cookie, so every actor is pinned to it; anything
 * malformed is refused whole rather than applied in part.
 */
export function parseSyncRequest(body: unknown, deviceId: string): SyncRequest | null {
  const b = body as Partial<SyncRequest> | null;
  const change = (c: unknown): WaitingChange | null => {
    const x = c as Partial<WaitingChange> | null;
    const a = x?.actor as Partial<Actor> | undefined;
    const who =
      a?.kind === 'staff' && UUID_RE.test(String(a.staffId)) ? { kind: 'staff' as const, staffId: String(a.staffId), deviceId }
      : a?.kind === 'owner' && typeof a.ownerId === 'string' && a.ownerId ? { kind: 'owner' as const, ownerId: a.ownerId, deviceId }
      : null;
    if (!x || typeof x.key !== 'string' || !x.key || typeof x.command !== 'string' || typeof x.at !== 'string' || isNaN(Date.parse(x.at))) return null;
    if (!who || !x.input || typeof x.input !== 'object') return null;
    // Sign-ins and clock-outs name a device: only ever the one that sent them.
    const input = 'deviceId' in x.input ? { ...x.input, deviceId } : x.input;
    return { key: x.key, command: x.command, at: x.at, actor: who, input };
  };
  if (!b || !Array.isArray(b.changes) || b.changes.length > 500) return null;
  const changes = b.changes.map(change);
  const online = b.online === undefined ? undefined : change(b.online);
  if (changes.some((c) => !c) || online === null) return null;
  if (!Number.isInteger(b.remaining) || b.remaining! < 0 || !Number.isInteger(b.nextNumber) || typeof b.tabletNow !== 'string' || isNaN(Date.parse(b.tabletNow))) return null;
  return {
    changes: changes as WaitingChange[],
    remaining: b.remaining!,
    nextNumber: b.nextNumber!,
    tabletNow: b.tabletNow,
    ...(typeof b.schemaHash === 'string' ? { schemaHash: b.schemaHash } : {}),
    ...(typeof b.snapshotHash === 'string' ? { snapshotHash: b.snapshotHash } : {}),
    ...(b.download === false ? { download: false } : {}),
    ...(online ? { online } : {}),
  };
}

/** Counter commands that need the latest figures, so they only run with internet. */
export const ONLINE_COMMANDS = { voidOrder, editOrder, editPayment, editExpense } satisfies Record<string, Command>;

export async function handleSync(db: Db, deviceId: string, now: Date, req: SyncRequest, schema: LocalSchema) {
  const result = await applyChanges(db, deviceId, now, req.changes);
  let online: CommandResult<unknown> | null = null;
  if (req.online && req.remaining === 0) {
    const c = req.online;
    const run = (Object.hasOwn(ONLINE_COMMANDS, c.command) ? ONLINE_COMMANDS[c.command as keyof typeof ONLINE_COMMANDS] : unknown) as Command;
    online = await run({ db, actor: c.actor, now }, { ...(c.input as object), idempotencyKey: c.key } as never);
  }
  const { numberBlocks, nextNumber } = await checkIn(db, deviceId, now, { tabletNow: req.tabletNow, waiting: req.remaining, nextNumber: req.nextNumber });
  const done = req.remaining === 0;
  return {
    ...result,
    online,
    numberBlocks,
    nextNumber,
    done,
    // A copy built from an older schema is rebuilt, so it always gets the full download.
    snapshot: done && req.download !== false ? await snapshot(db, deviceId, now, req.schemaHash === schema.hash ? req.snapshotHash : undefined) : null,
    schema: done && req.download !== false && req.schemaHash !== schema.hash ? schema : null,
  };
}

/** An owner has dealt with a sync problem (fixed the order, recorded the money) and takes it off the list. */
export async function resolveSyncProblem(ctx: Ctx, input: { id: string }) {
  const denied = ownerOnly(ctx.actor, 'resolve sync problems');
  if (denied) return denied;
  if (!/^[0-9a-f-]{36}$/.test(input.id ?? '')) return error('That sync problem wasn’t found');
  return runWrite(ctx.db, undefined, async (tx) => {
    const [row] = await tx
      .update(syncProblem)
      .set({ resolvedAt: ctx.now, resolvedBy: actorRef(ctx.actor) })
      .where(and(eq(syncProblem.id, input.id), isNull(syncProblem.resolvedAt)))
      .returning({ title: syncProblem.title });
    if (!row) return error('That sync problem was already resolved');
    return success(null, 'Marked resolved', row.title);
  });
}

/** Sync problems an owner hasn't resolved yet, oldest first. */
export async function listSyncProblems(db: Db) {
  const rows = await db.select().from(syncProblem).where(isNull(syncProblem.resolvedAt)).orderBy(asc(syncProblem.at));
  const names = await personNames(db);
  return rows.map((p) => ({ ...p, by: (p.by && names.get(p.by)) || 'Unknown' }));
}
