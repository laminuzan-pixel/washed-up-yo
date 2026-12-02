// Seam 1: commands run against in-memory Postgres (PGlite) with the real migrations applied.
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/db/schema';
import { seedOwner, seedReference } from '@/db/seed';
import type { Db } from '@/db/types';
import type { Actor, CommandResult } from '@/domain/result';

let template: Promise<{ client: PGlite; jakeId: string; ericaId: string }> | undefined;

function buildTemplate() {
  return (async () => {
    const client = new PGlite();
    const db = drizzle(client, { schema }) as unknown as Db;
    await migrate(drizzle(client), { migrationsFolder: 'drizzle' });
    await seedReference(db);
    const jakeId = await seedOwner(db, { name: 'Jake', email: 'jake@wuy.test' });
    const ericaId = await seedOwner(db, { name: 'Erica', email: 'erica@wuy.test' });
    return { client, jakeId, ericaId };
  })();
}

/** A fresh, seeded database per test (cloned from one migrated template per file). */
export async function freshShop() {
  template ??= buildTemplate();
  const t = await template;
  const db = drizzle((await t.client.clone()) as PGlite, { schema }) as unknown as Db;
  const jake: Actor = { kind: 'owner', ownerId: t.jakeId };
  const erica: Actor = { kind: 'owner', ownerId: t.ericaId };
  let now = new Date('2026-11-14T09:00:00+08:00');
  return {
    db,
    jake,
    erica,
    now: () => now,
    /** Moves the shop clock forward. */
    tick(seconds: number) {
      now = new Date(now.getTime() + seconds * 1000);
    },
    setNow(iso: string) {
      now = new Date(iso);
    },
    ctx(actor: Actor) {
      return { db, actor, now };
    },
  };
}

/** Narrows a result to its data, failing the test with the result's message otherwise. */
export function dataOf<T>(r: CommandResult<T>): T {
  if (r.kind !== 'success' && r.kind !== 'warning') throw new Error(`Expected success, got ${r.kind}: ${r.title} ${'detail' in r ? (r.detail ?? '') : ''}`);
  return r.data;
}
