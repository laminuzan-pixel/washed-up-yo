import { eq } from 'drizzle-orm';
import type { Actor, CommandResult } from '@/domain/result';
import { idempotencyKey } from './schema';
import type { Db, Tx } from './types';

/** What every command runs with. `now` is passed in so tests control the clock. */
export type Ctx = { db: Db; actor: Actor; now: Date };

class Abort {
  constructor(readonly result: CommandResult<never>) {}
}

/**
 * Runs a writing command in one transaction. An error or confirm result rolls back, so "nothing changed"
 * holds even if the command wrote before deciding. A repeated idempotency key returns the first result.
 */
export async function runWrite<T>(
  db: Db,
  key: string | undefined,
  fn: (tx: Tx) => Promise<CommandResult<T>>,
): Promise<CommandResult<T>> {
  const stored = async (q: Db | Tx) =>
    key ? (await q.select().from(idempotencyKey).where(eq(idempotencyKey.key, key)))[0] : undefined;
  try {
    return await db.transaction(async (tx) => {
      const hit = await stored(tx);
      if (hit) return hit.result as CommandResult<T>;
      const result = await fn(tx);
      if (result.kind === 'error' || result.kind === 'confirm') throw new Abort(result);
      if (key) await tx.insert(idempotencyKey).values({ key, result });
      return result;
    });
  } catch (e) {
    if (e instanceof Abort) return e.result;
    // Two concurrent submissions of one key: the loser's insert hits the primary key; return the winner's result.
    const hit = await stored(db).catch(() => undefined);
    if (hit) return hit.result as CommandResult<T>;
    throw e;
  }
}
