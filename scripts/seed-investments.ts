// Demo owner investments (starting capital, machines, fit-out), recorded through the app's own command.
// Runs inside `db:seed-demo`; on a demo shop seeded before investments existed:  npx tsx --env-file-if-exists=.env scripts/seed-investments.ts
import { pathToFileURL } from 'node:url';
import { sql } from 'drizzle-orm';
import { getDb } from '../src/db';
import { owner, ownerInvestment } from '../src/db/schema';
import type { Db } from '../src/db/types';
import { recordInvestment } from '../src/modules/investments';

const ENTRIES = [
  { who: 'Erica', day: '2026-01-05', amount: 1000000, note: 'Initial investment' },
  { who: 'Jake', day: '2026-01-05', amount: 1000000, note: 'Initial investment' },
  { who: 'Jake', day: '2026-02-14', amount: 1850000, note: 'Second dryer' },
  { who: 'Erica', day: '2026-04-02', amount: 420000, note: 'Shelves and laundry baskets' },
  { who: 'Jake', day: '2026-08-20', amount: 350000, note: 'Shop sign' },
  { who: 'Erica', day: '2026-11-03', amount: 500000, note: 'Extra capital' },
];

export async function seedInvestments(db: Db) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(ownerInvestment);
  if (n > 0) return console.log(`Investments already recorded (${n}); left as they are.`);
  const owners = new Map((await db.select({ id: owner.id, name: owner.name }).from(owner)).map((o) => [o.name, o.id]));
  for (const e of ENTRIES) {
    const ownerId = owners.get(e.who);
    if (!ownerId) throw new Error(`No owner named ${e.who}.`);
    const r = await recordInvestment({ db, actor: { kind: 'owner', ownerId }, now: new Date(`${e.day}T10:00:00+08:00`) }, { ownerId, day: e.day, amount: e.amount, note: e.note });
    if (r.kind !== 'success') throw new Error(`${e.note}: ${r.title}`);
  }
  console.log(`Recorded ${ENTRIES.length} owner investments.`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = getDb();
  await seedInvestments(db);
  await (db as unknown as { $client?: { close?: () => Promise<void> } }).$client?.close?.();
  process.exit(0);
}
