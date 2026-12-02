// The order stages as steps (arrows on wide screens), each with its count and what it still owes. Shared by Today and Orders.
import Link from 'next/link';
import { peso } from '@/domain/money';
import type { StatusBoard } from '@/modules/orders';
import { Bone } from '@/ui/skeleton';

export const stages = [
  { key: 'received', label: 'Received', dot: 'bg-glass' },
  { key: 'washing', label: 'Washing', dot: 'bg-bubble' },
  { key: 'ready', label: 'Ready', dot: 'bg-aqua' },
  { key: 'collected', label: 'Collected', dot: 'bg-white' },
] as const;
export type Stage = (typeof stages)[number]['key'];

export const isStage = (s: unknown): s is Stage => stages.some((x) => x.key === s);

const nav = 'grid grid-cols-2 gap-1.5 lg:flex lg:gap-0';
const step = 'stage-step grid flex-1 grid-cols-[auto_auto_1fr] items-center gap-x-2.5 rounded-xl px-3.5 py-4 lg:py-5';
const count = 'row-span-2 font-display text-[34px] leading-none font-semibold tabular-nums';
const idle = 'bg-sunken hover:bg-soap-100 lg:even:bg-glass-100';
const on = 'bg-soap text-white shadow-[inset_0_-5px_0_var(--color-aqua)]';

export function StageSteps({ board, current, href }: { board: StatusBoard; current?: Stage; href: (s: Stage) => string }) {
  return (
    <nav aria-label="Order stage" className={nav}>
      {stages.map((s) => {
        const here = s.key === current;
        const due = board[s.key].reduce((sum, c) => sum + c.due, 0);
        const owing = board[s.key].filter((c) => c.due > 0).length;
        const sub = board[s.key].length === 0 ? 'None yet' : due > 0 ? (owing > 1 ? `${owing} owe ${peso(due)}` : `${peso(due)} due`) : 'All paid';
        return (
          <Link
            key={s.key}
            href={href(s.key)}
            scroll={false}
            aria-current={here ? 'page' : undefined}
            className={`${step} ${here ? on : idle}`}
          >
            <b className={count}>{board[s.key].length}</b>
            <span className={`size-3 rounded-full border-2 border-navy ${s.dot}`} aria-hidden="true" />
            <span className="font-bold">{s.label}</span>
            <small className={`col-span-2 text-[13px] font-semibold ${here ? 'text-white' : due > 0 ? 'text-warning' : 'text-ink-muted'}`}>{sub}</small>
          </Link>
        );
      })}
    </nav>
  );
}

/** The steps while the board loads: real names, the current one lit, counts and sums greyed. */
export function StageStepsSkeleton({ current }: { current?: Stage }) {
  return (
    <div className={nav}>
      {stages.map((s) => (
        <div key={s.key} className={`${step} ${s.key === current ? on : idle}`}>
          <b className={count}>
            <Bone w={1.1} />
          </b>
          <span className={`size-3 rounded-full border-2 border-navy ${s.dot}`} aria-hidden="true" />
          <span className="font-bold">{s.label}</span>
          <small className="col-span-2 text-[13px] font-semibold">
            <Bone w={8} />
          </small>
        </div>
      ))}
    </div>
  );
}
