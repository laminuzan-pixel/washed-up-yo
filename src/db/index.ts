import { PGlite } from '@electric-sql/pglite';
import { neonConfig, Pool } from '@neondatabase/serverless';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-serverless';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import ws from 'ws';
import * as schema from './schema';
import type { Db } from './types';

const g = globalThis as { __db?: Db };

/**
 * The app's database: the Neon WebSocket pool (interactive transactions and row locks) when DATABASE_URL
 * is a Postgres URL; a local PGlite file database when it is unset or "pglite:<dir>" (dev only).
 */
export function getDb(): Db {
  if (g.__db) return g.__db;
  const url = process.env.DATABASE_URL ?? '';
  if (url === '' || url.startsWith('pglite:')) {
    g.__db = drizzlePglite(new PGlite(url.slice('pglite:'.length) || '.pglite'), { schema }) as unknown as Db;
  } else {
    neonConfig.webSocketConstructor = ws;
    g.__db = drizzleNeon({ client: new Pool({ connectionString: url }), schema }) as unknown as Db;
  }
  return g.__db;
}
