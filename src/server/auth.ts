import 'server-only';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { getDb } from '@/db';
import { account, session, user, verification } from '@/db/schema';

const create = () =>
  betterAuth({
    database: drizzleAdapter(getDb(), { provider: 'pg', schema: { user, session, account, verification } }),
    emailAndPassword: { enabled: true, disableSignUp: true },
    plugins: [nextCookies()],
    // next dev falls back to 3001+ when 3000 is busy; BETTER_AUTH_URL only names one port.
    trustedOrigins: process.env.NODE_ENV === 'development' ? ['http://localhost:*'] : [],
  });

const g = globalThis as { __auth?: ReturnType<typeof create> };

/** Owner logins only. There is no sign-up: the two owners are created by the seed script. Built on first use, not at import. */
export const getAuth = () => (g.__auth ??= create());
