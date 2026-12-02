// Applies drizzle/ migrations to DATABASE_URL (Neon) or the local PGlite database.
import { migrate as migrateNeon } from 'drizzle-orm/neon-serverless/migrator';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { getDb } from '../src/db';

const db = getDb();
const local = !process.env.DATABASE_URL || process.env.DATABASE_URL.startsWith('pglite:');
await (local ? migratePglite : migrateNeon)(db as any, { migrationsFolder: 'drizzle' });
console.log('Migrations applied.');
process.exit(0);
