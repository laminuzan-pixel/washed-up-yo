// The schema as SQL, for the shop device to build its own copy of the database from. Server and tests only (reads files).
import { readMigrationFiles } from 'drizzle-orm/migrator';
import type { LocalSchema } from '@/modules/sync';

let cached: LocalSchema | undefined;

export function localSchema(): LocalSchema {
  if (cached) return cached;
  const all = readMigrationFiles({ migrationsFolder: 'drizzle' });
  cached = { hash: all.at(-1)?.hash ?? '', statements: all.flatMap((m) => m.sql).map((s) => s.trim()).filter(Boolean) };
  return cached;
}
