import { readMigrationFiles } from 'drizzle-orm/migrator';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // Receipt photos and PDFs are uploaded through a server action (photos are shrunk in the browser first).
  experimental: { serverActions: { bodySizeLimit: '5mb' } },
  serverExternalPackages: ['@electric-sql/pglite'],
  // The end-to-end tests run their own dev server next to the normal one.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The sync route sends the shop tablet the schema to build its own copy from.
  outputFileTracingIncludes: { '/api/counter/sync': ['./drizzle/**/*'] },
  // The schema this build's counter code expects; the tablet won't run it on a copy built from an older one.
  env: { NEXT_PUBLIC_SCHEMA_HASH: readMigrationFiles({ migrationsFolder: 'drizzle' }).at(-1)?.hash ?? '' },
  async headers() {
    // The tablet must always pick up a new service worker, or it keeps serving an old counter.
    return [{ source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }] }];
  },
};

export default config;
