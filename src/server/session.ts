import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/db';
import type { Ctx } from '@/db/write';
import { getAuth } from './auth';

/** The signed-in owner's command context, or a redirect to the login page. Owner pages and actions call this. */
export async function requireOwner(): Promise<Ctx & { name: string }> {
  const s = await getAuth().api.getSession({ headers: await headers() });
  if (!s) redirect('/login');
  return { db: getDb(), actor: { kind: 'owner', ownerId: s.user.id }, now: new Date(), name: s.user.name };
}
