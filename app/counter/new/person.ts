import { actorRef } from '@/domain/result';
import type { Ctx } from '@/db/write';
import { personNames } from '@/modules/identity';
import type { AtCounter } from './intake-ui';

/** Who the new order's bar says is at the counter. */
export async function atCounter(ctx: Ctx): Promise<AtCounter> {
  return { name: (await personNames(ctx.db)).get(actorRef(ctx.actor)) ?? 'Unknown', role: ctx.actor.kind };
}
