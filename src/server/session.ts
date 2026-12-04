import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getDb } from '@/db';
import type { Ctx } from '@/db/write';
import { getAuth } from './auth';

/**
 * The signed-in owner's command context, or a redirect to the login page. Owner pages and actions call this.
 * Cached per request, so the layout and the page share one session lookup.
 */
export const requireOwner = cache(async (): Promise<Ctx & { name: string }> => {
  const s = await getAuth().api.getSession({ headers: await headers() });
  if (!s) redirect('/login');
  return { db: getDb(), actor: { kind: 'owner', ownerId: s.user.id }, now: new Date(), name: s.user.name };
});
