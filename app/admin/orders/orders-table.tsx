'use client';
// The owners' order list: one page of rows at a time, each with its next step, plus ticking several to move them together.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { peso } from '@/domain/money';
import { useCommand } from '@/ui/feedback';
import { Icon } from '@/ui/icons';
import { PayBadge } from '@/ui/pay-badge';
import { advanceAction, moveOrdersAction, releaseAction, undoAction } from '../order-actions';
import type { Stage } from '../stage-steps';

export type OrderRowData = {
  id: string;
  number: string;
  customerName: string;
  load: string;
  total: number;
  due: number;
  paymentStatus: 'Paid' | 'Partial' | 'Unpaid' | null;
  status: Stage | 'voided';
  /** "3 days", "in 9:12 AM", or in search results the stage name. */
  waiting: string;
  old: boolean;
  href: string;
};

const PAGE = 10;
const BULK = { received: 'Start washing', washing: 'Mark ready', ready: 'Mark collected' } as const;
const cols = 'lg:grid-cols-[44px_minmax(0,1.4fr)_104px_minmax(0,1.8fr)_92px_96px_176px_150px] lg:gap-3';
const btn = 'inline-flex min-h-11 items-center justify-center rounded-xl border-[1.5px] border-navy px-3.5 text-sm font-bold whitespace-nowrap disabled:opacity-50';
const primary = `${btn} bg-soap text-white shadow-[0_2px_0_var(--color-navy)] hover:bg-brand-800 disabled:shadow-none`;
const secondary = `${btn} bg-white hover:bg-soap-100`;

export function OrdersTable({ rows, stage, toolbar, emptyText }: { rows: OrderRowData[]; stage: Stage | null; toolbar: React.ReactNode; emptyText: string }) {
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set());
  const move = useCommand(moveOrdersAction);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const at = Math.min(page, pages);
  const visible = rows.slice((at - 1) * PAGE, at * PAGE);
  // Ticks survive paging; an order that left this list (moved, voided) simply drops out.
  const picked = rows.filter((r) => sel.has(r.id));
  const pickedHere = visible.filter((r) => sel.has(r.id)).length;
  const owing = picked.filter((r) => r.due > 0);
  const selectable = stage !== null && stage !== 'collected';
  const blocked = stage === 'ready' && owing.length > 0;

  const tick = (ids: string[], on: boolean) =>
    setSel((s) => {
      const next = new Set(s);
      for (const id of ids) on ? next.add(id) : next.delete(id);
      return next;
    });

  async function moveAll() {
    if (stage === null || stage === 'collected') return;
    const r = await move.run({ orderIds: picked.map((p) => p.id), from: stage });
    if (r && r.kind !== 'error') setSel(new Set());
  }

  return (
    <>
      <section aria-label="Orders" className="min-w-0 overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
        {toolbar}
        <div role="table" aria-label="Orders">
          <div role="row" className={`hidden items-center border-b-2 border-line py-1.5 pr-4 pl-1.5 text-xs font-bold tracking-wider text-ink-muted uppercase lg:grid ${cols}`}>
            <span role="columnheader" className="grid size-11 place-items-center">
              {selectable && visible.length > 0 && (
                <label className="grid size-11 cursor-pointer place-items-center">
                  <span className="sr-only">Select all on this page</span>
                  <input type="checkbox" className="size-5 accent-soap" checked={pickedHere === visible.length} onChange={(e) => tick(visible.map((r) => r.id), e.target.checked)} />
                </label>
              )}
            </span>
            <span role="columnheader">Customer</span>
            <span role="columnheader">Order</span>
            <span role="columnheader">Load</span>
            <span role="columnheader">{stage ? 'Waiting' : 'Stage'}</span>
            <span role="columnheader" className="text-right">
              Total
            </span>
            <span role="columnheader" className="text-right">
              Payment
            </span>
            <span role="columnheader" className="text-right">
              Next step
            </span>
          </div>

          {visible.map((r) => {
            const on = sel.has(r.id);
            return (
              <div
                key={r.id}
                role="row"
                className={`grid grid-cols-[44px_auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 border-b border-line py-2.5 pr-4 pl-1.5 [grid-template-areas:'chk_name_name_amt'_'chk_load_load_pay'_'chk_no_age_act'] last:border-b-0 lg:py-1.5 lg:[grid-template-areas:'chk_name_no_load_age_amt_pay_act'] ${cols} ${on ? 'bg-soap-100' : 'lg:hover:bg-surface'}`}
              >
                <span role="cell" className="self-start [grid-area:chk] lg:self-center">
                  {selectable && (
                    <label className="grid size-11 cursor-pointer place-items-center">
                      <span className="sr-only">Select {r.number}</span>
                      <input type="checkbox" className="size-5 accent-soap" checked={on} onChange={(e) => tick([r.id], e.target.checked)} />
                    </label>
                  )}
                </span>
                <Link role="cell" href={r.href} scroll={false} className="truncate font-bold [grid-area:name] hover:text-soap hover:underline">
                  {r.customerName}
                </Link>
                <span role="cell" className="font-mono text-xs font-semibold text-ink-muted [grid-area:no]">
                  {r.number}
                </span>
                <span role="cell" className="truncate text-sm text-ink-muted [grid-area:load]">
                  {r.load}
                </span>
                <span role="cell" className="[grid-area:age]">
                  <span className={`rounded-full px-2 py-px text-xs font-bold whitespace-nowrap ${r.old ? 'bg-warning-100 text-warning' : 'bg-glass-100 text-ink-muted'}`}>{r.waiting}</span>
                </span>
                <span role="cell" className="text-right font-bold tabular-nums [grid-area:amt]">
                  {peso(r.total)}
                </span>
                <span role="cell" className="justify-self-end [grid-area:pay]">
                  <PayBadge status={r.paymentStatus} due={r.due} />
                </span>
                <span role="cell" className="justify-self-end [grid-area:act]">
                  <NextStep row={r} />
                </span>
              </div>
            );
          })}
          {rows.length === 0 && <p className="px-4 py-6 text-center font-semibold text-ink-muted">{emptyText}</p>}
        </div>

        {rows.length > PAGE && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
            <p className="text-sm font-semibold text-ink-muted">
              Showing {(at - 1) * PAGE + 1}–{(at - 1) * PAGE + visible.length} of {rows.length}
            </p>
            <nav aria-label="Pages" className="flex flex-wrap gap-1">
              <PageButton label="Previous page" disabled={at === 1} onClick={() => setPage(at - 1)}>
                <Icon name="chevron" className="size-[18px] rotate-90" />
              </PageButton>
              {Array.from({ length: pages }, (_, i) => (
                <PageButton key={i} label={`Page ${i + 1}`} current={i + 1 === at} onClick={() => setPage(i + 1)}>
                  {i + 1}
                </PageButton>
              ))}
              <PageButton label="Next page" disabled={at === pages} onClick={() => setPage(at + 1)}>
                <Icon name="chevron" className="size-[18px] -rotate-90" />
              </PageButton>
            </nav>
          </div>
        )}
      </section>

      {selectable && picked.length > 0 && (
        <>
          {/* Room under the list so the pinned bar never covers the last row or the pages. */}
          <div className="h-24" aria-hidden="true" />
          <div
            role="region"
            aria-label="Selected orders"
            className="no-print fixed inset-x-3 bottom-[76px] z-30 mx-auto flex max-w-[1232px] flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-3xl bg-navy px-4 py-3 text-white shadow-[0_4px_0_var(--color-aqua),0_8px_16px_#11135c1f] lg:inset-x-6 lg:bottom-4"
          >
            <p className="font-semibold">
              <b>{picked.length} selected</b>
              {picked.length > pickedHere && ` (${picked.length - pickedHere} on other pages)`} · {peso(picked.reduce((t, r) => t + r.total, 0))}
              {blocked && (
                <span className="block text-[13px] font-bold text-warning-300">
                  {owing.length} still {owing.length === 1 ? 'owes' : 'owe'} {peso(owing.reduce((t, r) => t + r.due, 0))}. Take payment first.
                </span>
              )}
            </p>
            <div className="flex gap-2">
              <button type="button" className={`${btn} border-[#c9d4ff] hover:bg-navy-hover`} onClick={() => setSel(new Set())}>
                Clear
              </button>
              <button type="button" className={primary} disabled={blocked || move.pending} onClick={moveAll}>
                {BULK[stage as keyof typeof BULK]} ({picked.length})
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function PageButton({ label, current, disabled, onClick, children }: { label: string; current?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={current ? 'page' : undefined}
      disabled={disabled}
      onClick={onClick}
      className={`grid h-11 min-w-11 place-items-center rounded-xl border-[1.5px] px-2.5 text-sm font-bold disabled:opacity-45 ${current ? 'border-navy bg-navy text-white' : 'border-line-strong bg-white hover:bg-soap-100'}`}
    >
      {children}
    </button>
  );
}

/** The one thing to do next with this order: move it on, take what's owed, or hand it over. */
function NextStep({ row }: { row: OrderRowData }) {
  const undo = useCommand(undoAction);
  const advance = useCommand(advanceAction, { onUndo: (d) => undo.run({ orderId: d.orderId, to: d.status }) });
  const release = useCommand(releaseAction);
  if (row.status === 'received' || row.status === 'washing')
    return (
      <button type="button" className={secondary} disabled={advance.pending} onClick={() => advance.run({ orderId: row.id, from: row.status as 'received' | 'washing' })}>
        {row.status === 'received' ? 'Start washing' : 'Mark ready'}
      </button>
    );
  if (row.status === 'ready' && row.due > 0)
    return (
      <Link href={row.href} scroll={false} className={primary}>
        Take {peso(row.due)}
      </Link>
    );
  if (row.status === 'ready')
    return (
      <button type="button" className={secondary} disabled={release.pending} onClick={() => release.run({ orderId: row.id })}>
        Hand over
      </button>
    );
  return null;
}

/** The sort picker; each choice is a link so the list stays shareable and the back button works. */
export function SortSelect({ value, hrefs }: { value: string; hrefs: Record<'wait' | 'new' | 'owed', string> }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm font-semibold text-ink-muted lg:ml-auto">
      Sort
      <select
        value={value}
        onChange={(e) => router.push(hrefs[e.target.value as keyof typeof hrefs], { scroll: false })}
        className="min-h-11 rounded-xl border border-line-strong bg-white px-3 text-[15px] font-semibold text-ink"
      >
        <option value="wait">Waiting longest</option>
        <option value="new">Newest first</option>
        <option value="owed">Most owed</option>
      </select>
    </label>
  );
}
