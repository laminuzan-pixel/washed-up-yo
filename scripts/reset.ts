// Wipes the shop back to a fresh install but keeps the owner logins (user, account, session, owner rows, PINs included).
// Everything else goes: orders, customers, staff, devices, cash, expenses, payroll, history, vouchers, settings.
// Services, add-on brackets and expense categories are put back to their starting values.
//   npm run db:reset -- --yes
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { getDb } from '../src/db';
import { seedReference } from '../src/db/seed';

const target = process.env.DATABASE_URL?.replace(/\/\/[^@]*@/, '//') || 'local PGlite (.pglite)';
if (!process.argv.includes('--yes')) {
  console.error(`This deletes all shop data in ${target}, keeping only the owner accounts.\nRun again with --yes to do it.`);
  process.exit(1);
}

const db = getDb();
await db.transaction(async (tx) => {
  await tx.execute(sql`do $$ declare t text; begin
    select string_agg(format('public.%I', tablename), ', ') into t from pg_tables
      where schemaname = 'public' and tablename not in ('user', 'account', 'session', 'owner');
    execute 'truncate ' || t || ' restart identity cascade';
  end $$`);
  // Not owned by a column, so RESTART IDENTITY skips it.
  await tx.execute(sql`alter sequence order_number_seq restart with 1`);
  await tx.execute(sql`delete from "user" where id not in (select id from owner)`);
  await seedReference(tx);
  // The starting categories live in this migration, not in seedReference.
  await tx.execute(sql.raw(readFileSync('drizzle/0002_expense_categories.sql', 'utf8')));
});
console.log(`Reset ${target}: owners kept, everything else back to a fresh install.`);
process.exit(0);
