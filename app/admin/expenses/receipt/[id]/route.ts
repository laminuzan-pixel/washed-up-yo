// Opens an expense's attached OR: owners only, through a link that stops working after five minutes.
import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { expense } from '@/db/schema';
import { requireOwner } from '@/server/session';
import { presignGet } from '@/server/storage';

export async function GET(_req: NextRequest, ctx: RouteContext<'/admin/expenses/receipt/[id]'>) {
  const { db } = await requireOwner();
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response('Not found', { status: 404 });
  const [row] = await db.select({ key: expense.receiptKey }).from(expense).where(eq(expense.id, id));
  if (!row?.key) return new Response('No receipt attached', { status: 404 });
  redirect(presignGet(row.key));
}
