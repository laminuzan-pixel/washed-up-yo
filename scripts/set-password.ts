// Sets a new login password for an existing user: npm run db:set-password -- <email> <new password>
import { hashPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../src/db';
import { account, user } from '../src/db/schema';

const [email, password] = process.argv.slice(2);
if (!email || !password) throw new Error('Usage: npm run db:set-password -- <email> <new password>');
if (password.length < 8) throw new Error('Password must be at least 8 characters.');

const db = getDb();
const [u] = await db.select({ id: user.id }).from(user).where(eq(user.email, email.toLowerCase()));
if (!u) throw new Error(`No user with email ${email}`);
const done = await db
  .update(account)
  .set({ password: await hashPassword(password) })
  .where(and(eq(account.userId, u.id), eq(account.providerId, 'credential')))
  .returning({ id: account.id });
if (!done.length) throw new Error(`${email} has no password login to change.`);
console.log(`Password changed for ${email}.`);
process.exit(0);
