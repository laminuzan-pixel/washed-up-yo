// Order numbers the shop device hands out on its own, from blocks the system reserved for it.

export type NumberBlock = { from: number; to: number };

/** The number to use next, at or after `next`: inside a reserved block, or straight past the last one once they run out. */
export function nextNumber(blocks: NumberBlock[], next: number): number {
  for (const b of blocks) if (next <= b.to) return Math.max(next, b.from);
  return next;
}

/** Reserved numbers still unused from `next` on. */
export const numbersLeft = (blocks: NumberBlock[], next: number) => blocks.reduce((t, b) => t + Math.max(0, b.to - Math.max(next, b.from) + 1), 0);
