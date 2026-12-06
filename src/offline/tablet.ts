// The shop device's side of offline mode: it works on its own copy of the data, keeps every change it makes as a
// waiting change, and syncs them to the shop whenever it can. Runs in the browser (PGlite in IndexedDB) and in tests.
import { eq, sql } from 'drizzle-orm';
import { order } from '@/db/schema';
import type { Db } from '@/db/types';
import { nextNumber, numbersLeft, type NumberBlock } from '@/domain/numbers';
import { error, type Actor, type CommandResult } from '@/domain/result';
import { CHECK_IN_EVERY_MS, clockOut, deviceActor, enterPin, lockOwnerTools, noActiveStaff, shopOpen } from '@/modules/identity';
import { applyOne, OFFLINE_COMMANDS, type LocalSchema, type Snapshot, type SyncRequest, type SyncResponse, type WaitingChange } from '@/modules/sync';

export type TabletLink = { now: () => Date; send: (req: SyncRequest) => Promise<SyncResponse> };

/** Commands the counter runs on the tablet: the offline ones, plus PIN entry, whose PIN is checked here and never sent. */
export type TabletCommand = keyof typeof OFFLINE_COMMANDS | 'enterPin';

/** Waiting changes per round trip, so a long outage's backlog doesn't go up as one huge request. */
const BATCH = 200;

/** Fresh data at least this often while online; sooner after the tablet sends work, or on Sync now. */
const DOWNLOAD_EVERY_MS = 10 * 60_000;

type PinLock = { tbl: 'staff' | 'owner'; id: string; failed_pins: number; locked_until: string | null };

/** Wrong-PIN counts and lockouts happen on the tablet; a download from the shop mustn't wipe them. */
const pinLocks = (tx: Db, now: Date) =>
  rows<PinLock>(
    tx,
    sql`select 'staff' as tbl, id::text, failed_pins, locked_until from staff where failed_pins > 0 or locked_until > ${now}
        union all select 'owner', id, failed_pins, locked_until from owner where failed_pins > 0 or locked_until > ${now}`,
  );

async function restorePinLocks(tx: Db, locks: PinLock[]) {
  for (const l of locks)
    await tx.execute(
      sql`update ${sql.identifier(l.tbl)} set failed_pins = greatest(failed_pins, ${l.failed_pins}), locked_until = greatest(locked_until, ${l.locked_until}::timestamptz) where id::text = ${l.id}`,
    );
}

/** Tables the tablet fills from its download. Its own work in progress lives in the "local" schema, which a download never touches. */
const SERIAL_TABLES = ['add_on_bracket', 'order_status_change'];

/** Readies a database to be the tablet's copy: its waiting changes and settings get a schema no download touches. */
export async function prepareLocal(db: Db) {
  await db.execute(sql`create schema if not exists local`);
  await db.execute(sql`create table if not exists local.meta (key text primary key, value jsonb not null)`);
  await db.execute(
    sql`create table if not exists local.outbox (seq serial primary key, key text not null unique, command text not null, at text not null, actor jsonb not null, input jsonb not null)`,
  );
}

/**
 * Builds the shop's tables from the schema the shop sent, replacing whatever was there. Foreign keys go: the copy holds
 * only recent history, so an old order's customer may not be in it.
 */
async function buildSchema(tx: Db, schema: LocalSchema) {
  await tx.execute(sql`drop schema if exists public cascade`);
  await tx.execute(sql`drop schema if exists drizzle cascade`);
  await tx.execute(sql`create schema public`);
  for (const s of schema.statements) await tx.execute(sql.raw(s));
  await tx.execute(sql`do $$ declare r record; begin
    for r in select conrelid::regclass as t, conname from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace loop
      execute format('alter table %s drop constraint %I', r.t, r.conname);
    end loop; end $$`);
}

const rows = async <T>(db: Db, q: ReturnType<typeof sql>) => ((await db.execute(q)) as unknown as { rows: T[] }).rows;

/** Replaces the tablet's copy with a fresh download, inside the caller's transaction. */
async function loadSnapshot(tx: Db, tables: NonNullable<Snapshot['tables']>) {
  const names = Object.keys(tables);
  // Local command results go too: the waiting changes replayed next must run again, not hit their earlier result.
  await tx.execute(sql.raw(`truncate ${[...names, 'idempotency_key', 'change_history'].map((n) => `"${n}"`).join(', ')}`));
  for (const n of names)
    if (tables[n].length) await tx.execute(sql`insert into ${sql.identifier(n)} select * from json_populate_recordset(null::${sql.identifier(n)}, ${JSON.stringify(tables[n])}::json)`);
  for (const n of SERIAL_TABLES) await tx.execute(sql.raw(`select setval(pg_get_serial_sequence('"${n}"', 'id'), coalesce((select max(id) from "${n}"), 0) + 1, false)`));
}

/** One transaction on the copy: a power cut leaves all of it or none (never an order on the tablet that won't sync). */
const atomically = <T>(db: Db, fn: (tx: Db) => Promise<T>) => db.transaction((tx) => fn(tx as unknown as Db));

export function createTablet(db: Db, link: TabletLink) {
  // One local write at a time: a command and a download-and-replay must not interleave.
  let chain: Promise<unknown> = Promise.resolve();
  const lock = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = chain.then(fn);
    chain = p.catch(() => undefined);
    return p;
  };
  const getMeta = async <T>(key: string, q = db): Promise<T | undefined> => (await rows<{ value: T }>(q, sql`select value from local.meta where key = ${key}`))[0]?.value;
  const setMeta = (key: string, value: unknown, q = db) =>
    q.execute(sql`insert into local.meta (key, value) values (${key}, ${JSON.stringify(value)}::jsonb) on conflict (key) do update set value = excluded.value`);
  const waiting = (q = db) => rows<WaitingChange>(q, sql`select key, command, at, actor, input from local.outbox order by seq`);
  const queue = (q: Db, c: WaitingChange) =>
    q.execute(sql`insert into local.outbox (key, command, at, actor, input) values (${c.key}, ${c.command}, ${c.at}, ${JSON.stringify(c.actor)}::jsonb, ${JSON.stringify(c.input)}::jsonb)`);

  const deviceId = () => getMeta<string>('deviceId');
  const actor = async () => {
    const id = await deviceId();
    return id ? deviceActor(db, id, link.now()) : null;
  };

  /** Runs a counter command on the copy and keeps it as a waiting change. */
  function run(command: TabletCommand, input: Record<string, unknown>): Promise<CommandResult<unknown>> {
    return lock(() => atomically(db, (db) => runIn(db, command, input)));
  }

  async function runIn(db: Db, command: TabletCommand, input: Record<string, unknown>): Promise<CommandResult<unknown>> {
    const id = await getMeta<string>('deviceId', db);
    if (!id) return error('This tablet isn’t set up yet', 'Connect it to the internet once so it can download the shop’s data.');
    const now = link.now();
    // The screen's key, so a double tap or a Retry is the same change: it gives the first result and isn't queued twice.
    const key = typeof input.idempotencyKey === 'string' && input.idempotencyKey ? input.idempotencyKey : crypto.randomUUID();
    const again = (await rows(db, sql`select 1 from local.outbox where key = ${key}`)).length > 0;
    const keep = async (command: string, by: Actor, input: unknown) => queue(db, { key, command, at: now.toISOString(), actor: by, input });

    if (command === 'enterPin') {
      const r = await enterPin({ db, now }, { deviceId: id, person: String(input.person), pin: String(input.pin) });
      const by = await deviceActor(db, id, now);
      if (r.kind === 'success' && by) await keep('signIn', by, { deviceId: id, person: input.person });
      return r;
    }
    if (command === 'clockOut') {
      const person = String(input.person);
      const r = await clockOut({ db, now }, { deviceId: id, person, pin: String(input.pin) });
      if (r.kind === 'success') await keep('clockOut', { kind: 'staff', staffId: person.slice('staff:'.length), deviceId: id }, { deviceId: id, person });
      return r;
    }
    const by = await deviceActor(db, id, now);
    if (command === 'lockOwnerTools') {
      const r = await lockOwnerTools({ db, now }, { deviceId: id });
      if (by) await keep('lockOwnerTools', by, { deviceId: id });
      return r;
    }
    if (!by) return noActiveStaff;

    let full: Record<string, unknown> = { ...input, idempotencyKey: key };
    if (again) return OFFLINE_COMMANDS[command]({ db, actor: by, now }, full as never);
    let number: number | undefined;
    if (command === 'placeOrder') {
      // The ids and order number are picked here, so the order keeps them once it reaches the shop.
      number = nextNumber((await getMeta<NumberBlock[]>('numberBlocks', db)) ?? [], (await getMeta<number>('nextNumber', db)) ?? 1);
      const isNew = !!input.customer && typeof input.customer === 'object' && 'name' in input.customer;
      full = { ...full, number, ids: { order: crypto.randomUUID(), ...(isNew ? { customer: crypto.randomUUID() } : {}) } };
    }
    const r = await OFFLINE_COMMANDS[command]({ db, actor: by, now }, full as never);
    if (r.kind !== 'success' && r.kind !== 'warning') return r;

    const { idempotencyKey: _, ...sent } = full;
    if (command === 'placeOrder') {
      await setMeta('nextNumber', number! + 1, db);
      const [o] = await db.select({ voucherId: order.voucherId, discount: order.discount }).from(order).where(eq(order.id, (r.data as { orderId: string }).orderId));
      // Kept with the change so the discount stands even if the voucher is switched off before it syncs.
      if (o?.voucherId) sent.voucherTaken = { voucherId: o.voucherId, discount: o.discount };
    }
    if (command === 'closeCash') sent.expectedOnTablet = (r.data as { expected: number }).expected;
    await keep(command, by, sent);
    return r;
  }

  /** After a round trip: drops what the shop received and, with a download, rebuilds the copy and replays what still waits. */
  const took = (sent: WaitingChange[], res: SyncResponse) =>
    lock(() =>
      atomically(db, async (tx) => {
        for (const c of sent) await tx.execute(sql`delete from local.outbox where key = ${c.key}`);
        await setMeta('numberBlocks', res.numberBlocks, tx);
        // Orders it made before its storage was cleared reached the shop; don't hand out their numbers again.
        if (res.nextNumber > ((await getMeta<number>('nextNumber', tx)) ?? 1)) await setMeta('nextNumber', res.nextNumber, tx);
        if (res.done) await setMeta('lastSyncAt', link.now().toISOString(), tx);
        if (!res.snapshot) return;
        await setMeta('downloadedAt', link.now().toISOString(), tx);
        // Nothing changed at the shop since the last download, and the copy has nothing of its own: keep it.
        if (!res.snapshot.tables) return;
        if (res.schema) {
          await buildSchema(tx, res.schema);
          await setMeta('schemaHash', res.schema.hash, tx);
        }
        const locks = await pinLocks(tx, link.now());
        await loadSnapshot(tx, res.snapshot.tables);
        await restorePinLocks(tx, locks);
        await setMeta('deviceId', res.snapshot.deviceId, tx);
        await setMeta('snapshotHash', res.snapshot.hash, tx);
        for (const c of await waiting(tx)) await applyOne(tx, c);
      }),
    );

  const report = async () => ({ tabletNow: link.now().toISOString(), nextNumber: (await getMeta<number>('nextNumber')) ?? 1, schemaHash: await getMeta<string>('schemaHash') });

  let syncing: Promise<{ ok: boolean; problems?: number; error?: string }> | null = null;

  /**
   * Sends every waiting change, then downloads fresh data if it sent any, was asked to (Sync now), or hasn't for
   * DOWNLOAD_EVERY_MS. Never throws: { ok: false } means the shop couldn't be reached.
   */
  function sync({ download = false } = {}) {
    syncing ??= (async () => {
      try {
        let problems = 0;
        for (;;) {
          const all = await waiting();
          const changes = all.slice(0, BATCH);
          const last = await getMeta<string>('downloadedAt');
          const want = download || changes.length > 0 || !last || link.now().getTime() - Date.parse(last) > DOWNLOAD_EVERY_MS;
          // Only a copy with nothing of its own since its last download may keep it; anything sent needs the shop's result.
          const snapshotHash = !download && changes.length === 0 ? await getMeta<string>('snapshotHash') : undefined;
          const res = await link.send({ changes, remaining: all.length - changes.length, download: want, ...(await report()), ...(snapshotHash ? { snapshotHash } : {}) });
          problems += res.problems;
          await took(changes, res);
          // Done only with nothing waiting: work done during the round trip goes up in another one.
          if (res.done && (await waiting()).length === 0) return { ok: true, problems };
        }
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      } finally {
        syncing = null;
      }
    })();
    return syncing;
  }

  /**
   * Runs a command that needs the latest figures (a void, a fix to a saved order or payment) on the shop itself, after
   * sending everything waiting. Without internet it says so instead.
   */
  async function online(command: string, input: Record<string, unknown>): Promise<CommandResult<unknown>> {
    await syncing;
    const by = await actor();
    if (!by) return noActiveStaff;
    const all = await waiting();
    if (all.length > BATCH) {
      const first = await sync();
      if (!first.ok) return needsInternet;
    }
    const changes = await waiting();
    try {
      const res = await link.send({ changes, remaining: 0, ...(await report()), online: { key: crypto.randomUUID(), command, at: link.now().toISOString(), actor: by, input } });
      await took(changes, res);
      return res.online ?? needsInternet;
    } catch {
      return needsInternet;
    }
  }

  async function status() {
    const lastSyncAt = await getMeta<string>('lastSyncAt');
    const blocks = (await getMeta<NumberBlock[]>('numberBlocks')) ?? [];
    return {
      waiting: (await waiting()).length,
      lastSyncAt: lastSyncAt ? new Date(lastSyncAt) : null,
      numbersLeft: numbersLeft(blocks, (await getMeta<number>('nextNumber')) ?? 1),
      ready: !!(await deviceId()),
      schemaHash: (await getMeta<string>('schemaHash')) ?? null,
    };
  }

  /**
   * Nothing waiting, and the shop closed or a check-in went through less than CHECK_IN_EVERY_MS ago: a check-in now would
   * only keep the shop's database from sleeping. A failed one is retried every tick, so a reconnect is noticed at once.
   */
  const idle = async () => {
    if (!(await deviceId()) || (await waiting()).length > 0) return false;
    const last = await getMeta<string>('lastSyncAt');
    const now = link.now();
    return (await shopOpen(db, now)) === false || (!!last && now.getTime() - Date.parse(last) < CHECK_IN_EVERY_MS);
  };

  return { db, run, online, sync, status, actor, deviceId, idle };
}

export type Tablet = ReturnType<typeof createTablet>;

const needsInternet = error('This needs internet', 'Connect the tablet to the internet and try again. Everything else works offline.');
