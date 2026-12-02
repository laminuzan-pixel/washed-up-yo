'use client';
// The Counter: three lanes of one column, the next step on each card, the counter's tools along the bottom.
import Image from 'next/image';
import { CounterLink as Link, go } from './tablet-client';

import { useEffect, useRef, useState } from 'react';
import { peso } from '@/domain/money';
import type { OrderCard } from '@/modules/orders';
import { useCommand } from '@/ui/feedback';
import { PayBadge } from '@/ui/pay-badge';
import { Block, Bone, Loading, rows } from '@/ui/skeleton';
import logo from '@/ui/washed-up-logo.webp';
import { advanceAction, undoAction } from './actions';
import { CloseCashDialog } from './close-cash-dialog';
import { barItem, newOrder, showScrollbar, useSettled, whenSettled } from './counter-ui';
import { ExpenseDialog, type Category, type Payer, type TodayExpense } from './expense-dialog';
import { barButton, choiceOn, input, Problem, ring, WhoLabel, type AtCounter } from './new/intake-ui';

export type BoardCard = Pick<OrderCard, 'id' | 'number' | 'status' | 'customerName' | 'load' | 'total' | 'due' | 'paymentStatus'> & {
  /** "26 days", "9:12 AM", or the status in search results. */
  age: string;
  old: boolean;
  href: string;
};

const STAGES = [
  ['received', 'Received'],
  ['washing', 'Washing'],
  ['ready', 'Ready'],
] as const;
type Stage = (typeof STAGES)[number][0];

// Shared with BoardSkeleton, so the loading board is the board.
const root = 'flex h-[var(--counter-h,100dvh)] flex-col overflow-hidden leading-[normal]';
const bar = 'no-print relative z-[2] flex min-h-20 flex-none items-center gap-3.5 border-b-2 border-navy bg-white px-4 py-1.5 shadow-[0_3px_0_var(--color-aqua)] narrow:gap-2 narrow:px-3';
const logoClass = 'h-[52px] w-auto max-w-none flex-none max-[479px]:h-11';
const searchForm = 'max-w-[560px] min-w-0 flex-auto';
const searchInput = `${input} block px-4 text-[19px] narrow:px-2.5 narrow:text-[16px]`;
const body = 'flex min-h-0 flex-1 flex-col gap-2.5 px-4 pt-4 pb-3 narrow:p-3';
const tabs = 'hidden flex-none grid-cols-3 gap-2 narrow:grid';
const tab = `${ring} grid min-h-16 min-w-0 content-center justify-items-center rounded-2xl border-2 border-navy p-1 text-[14px] font-bold touch-manipulation`;
const lanes = 'grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-3 narrow:grid-cols-[minmax(0,1fr)]';
const laneBox = 'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-3xl bg-sunken';
const laneHead = 'flex min-h-16 flex-none items-center gap-[9px] border-b-4 px-3.5 pt-2.5 pb-2';
const laneDot = 'size-3.5 flex-none rounded-full border-2 border-navy';
const laneTitle = 'min-w-0 font-display text-[24px] leading-7 font-semibold whitespace-nowrap';
const laneCount = 'min-w-[34px] rounded-full bg-white px-2.5 py-0.5 text-center font-bold tabular-nums';
const laneList = 'quiet-scroll grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-y-auto px-3 pt-3 pb-4 [@media(hover:hover)_and_(pointer:fine)]:pr-px';
const foot = 'grid flex-none grid-cols-[auto_auto_auto_minmax(0,1fr)] gap-3 border-t-2 border-navy bg-white px-4 pt-2.5 pb-[18px] narrow:grid-cols-3 narrow:gap-2 narrow:px-3 narrow:pt-2 narrow:pb-4';
const footItem = `${barItem} bg-white shadow-sticker-sm hover:bg-soap-100`;
const tile = 'flex min-w-0 flex-col rounded-2xl border-2 border-navy bg-white shadow-sticker-sm';
const tileBody = 'grid min-h-[104px] w-full min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] content-start items-baseline gap-x-2 gap-y-1 rounded-[14px] px-3 py-2.5 text-left';
const tileStep = 'min-h-16 rounded-b-[14px] border-t-2 border-navy bg-soap text-[18px] font-bold text-white';

const stageColor = {
  received: { dot: 'bg-glass', rule: 'border-glass' },
  washing: { dot: 'bg-bubble', rule: 'border-bubble' },
  ready: { dot: 'bg-aqua', rule: 'border-aqua' },
  collected: { dot: 'bg-white', rule: 'border-white' },
};

export function CounterBoard({
  person,
  me,
  cards,
  results,
  q,
  notFound,
  categories,
  payers,
  expenses,
  closedToday,
  sheet,
}: {
  person: AtCounter;
  /** "staff:<id>" / "owner:<id>" of the active person. */
  me: string;
  cards: Record<Stage | 'collected', BoardCard[]>;
  results: BoardCard[] | null;
  q: string;
  notFound: boolean;
  categories: Category[];
  payers: Payer[];
  expenses: TodayExpense[];
  closedToday: boolean;
  /** The open order, over the board. */
  sheet: React.ReactNode;
}) {

  const [stage, setStage] = useState<Stage>('ready');
  const [showDone, setShowDone] = useState(false);
  const [dialog, setDialog] = useState<'expense' | 'cash' | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  // A moved card leaves and the next one slides under the finger.
  const settled = useSettled(STAGES.map(([key]) => cards[key].map((c) => c.id).join()).join('|'));

  useEffect(() => () => clearTimeout(typing.current), []);
  // Back and Forward change the query; while someone types, the box is ahead of it.
  useEffect(() => {
    if (searchBox.current && searchBox.current !== document.activeElement) searchBox.current.value = q;
  }, [q, sheet]);

  function search(text: string) {
    clearTimeout(typing.current);
    go(text.trim() ? `/counter?q=${encodeURIComponent(text.trim())}` : '/counter', { replace: true, scroll: false });
  }
  function leaveSearch() {
    clearTimeout(typing.current);
    if (searchBox.current) searchBox.current.value = '';
    if (q) search('');
  }

  const done = showDone && !results;
  const single = !!results || done;
  const owing = cards.ready.filter((c) => c.due > 0);
  const lane = (key: Stage | 'collected', title: string, list: BoardCard[], extra?: { owe?: string; away?: boolean }) => (
    <section
      key={single ? title : key}
      aria-label={title}
      className={`${laneBox} ${extra?.away ? 'narrow:hidden' : ''}`}
    >
      <div className={`${laneHead} ${stageColor[key].rule}`}>
        <span aria-hidden="true" className={`${laneDot} ${stageColor[key].dot}`} />
        <h2 className={laneTitle}>{title}</h2>
        <span className={laneCount}>{list.length}</span>
        {extra?.owe && <span className="ml-auto min-w-0 text-right text-[14px] leading-[17px] font-bold text-warning">{extra.owe}</span>}
      </div>
      <div
        onScroll={showScrollbar}
        // With a mouse the reserved scrollbar is the right-hand padding, so cards stay centred.
        className={laneList}
      >
        {list.map((c) => (
          <OrderTile key={c.id} card={c} settled={settled} />
        ))}
        {list.length === 0 && <p className="px-1 py-4 text-[16px] font-semibold text-ink-muted">No orders here.</p>}
      </div>
    </section>
  );

  return (
    <>
      <div data-board inert={!!sheet || !!dialog} className={root}>
        {/* data-own-bar hides the counter layout's bar. */}
        <header data-own-bar className={bar}>
          <Image src={logo} alt="Washed Up Yo" preload sizes="84px" className={logoClass} />
          <form
            action="/counter"
            role="search"
            className={searchForm}
            onSubmit={(e) => {
              e.preventDefault();
              search(searchBox.current?.value ?? '');
            }}
          >
            <input
              ref={searchBox}
              name="q"
              type="search"
              autoComplete="off"
              defaultValue={q}
              placeholder="Name, phone or no."
              aria-label="Search orders"
              onChange={(e) => {
                const text = e.target.value;
                clearTimeout(typing.current);
                typing.current = setTimeout(() => search(text), 250);
              }}
              className={searchInput}
            />
          </form>
          {/* Owner pages still ask for the owner's own login; the counter PIN alone doesn't open them. */}
          {person.role === 'owner' && (
            <Link href="/admin" className={`${barButton} ml-auto flex-none border-navy bg-white`}>
              Owner pages
            </Link>
          )}
          <Link href="/counter?v=people" aria-label={`${person.name}, ${person.role}. Switch person`} className={`${barButton} ${person.role === 'owner' ? '' : 'ml-auto'} flex-none border-navy bg-white`}>
            <WhoLabel person={person} switchClass="narrow:hidden" />
          </Link>
        </header>

        <main className={body}>
          {notFound && <Problem text="That order wasn’t found." />}
          <div role="group" aria-label="Order status" className={tabs}>
            {STAGES.map(([key, title]) => {
              const on = !single && stage === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setStage(key);
                    setShowDone(false);
                    leaveSearch();
                  }}
                  className={`${tab} ${on ? choiceOn : 'bg-white'}`}
                >
                  <b className="font-display text-[24px] leading-[26px]">{cards[key].length}</b>
                  <span>{title}</span>
                </button>
              );
            })}
          </div>
          <div
            // A search still waiting to run would replace the order being opened.
            onClickCapture={() => clearTimeout(typing.current)}
            className={`${lanes} ${single ? 'grid-cols-[minmax(0,520px)] justify-center' : 'grid-cols-3'}`}
          >
            {results
              ? lane('collected', 'Results', results)
              : done
                ? lane('collected', 'Collected today', cards.collected)
                : STAGES.map(([key, title]) =>
                    lane(key, title, cards[key], {
                      away: key !== stage,
                      owe: key === 'ready' && owing.length > 0 ? `${owing.length} ${owing.length === 1 ? 'owes' : 'owe'} ${peso(owing.reduce((t, c) => t + c.due, 0))}` : '',
                    }),
                  )}
          </div>
        </main>

        <footer className={foot}>
          <button type="button" onClick={() => setDialog('expense')} className={footItem}>
            Expense
          </button>
          <button type="button" disabled={closedToday} onClick={() => setDialog('cash')} className={footItem}>
            {closedToday ? 'Cash closed today' : 'Close cash'}
          </button>
          <button
            type="button"
            aria-pressed={done}
            onClick={() => {
              setShowDone(!done);
              leaveSearch();
            }}
            className={`${barItem} ${done ? choiceOn : 'bg-white shadow-sticker-sm hover:bg-soap-100'}`}
          >
            {done ? 'Back to the lanes' : `Collected today · ${cards.collected.length}`}
          </button>
          <Link href="/counter?v=new" className={newOrder}>
            + New order
          </Link>
        </footer>
      </div>

      {sheet}
      {dialog === 'expense' && (
        <ExpenseDialog categories={categories} payers={payers} today={expenses} me={me} closedToday={closedToday} onClose={() => setDialog(null)} />
      )}
      {dialog === 'cash' && <CloseCashDialog onClose={() => setDialog(null)} />}
    </>
  );
}

function OrderTile({ card: c, settled }: { card: BoardCard; settled: boolean }) {
  // Commands per card, so a retry after a failed save can't reuse another order's key.
  const undo = useCommand(undoAction);
  const advance = useCommand(advanceAction, { onUndo: (d) => undo.run({ orderId: d.orderId, to: d.status }) });
  const from = c.status === 'received' || c.status === 'washing' ? c.status : null;
  return (
    <article className={tile}>
      <Link
        href={c.href}
        scroll={false}
        className={`${tileBody} touch-manipulation hover:bg-soap-100 focus-visible:shadow-[inset_0_0_0_4px_var(--color-soap)] focus-visible:outline-2 focus-visible:outline-transparent`}
      >
        <b className="text-[19px] leading-[23px] wrap-anywhere">{c.customerName}</b>
        <span className="font-code text-[13px] leading-[18px] font-semibold whitespace-nowrap text-ink-muted">{c.number}</span>
        <span className="col-span-full truncate text-[14px] leading-[18px] text-ink-muted">{c.load}</span>
        <span className="col-span-full flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1">
          <PayBadge status={c.paymentStatus} due={c.due} total={c.total} owed />
          <span className={`text-[13px] leading-[18px] whitespace-nowrap ${c.old ? 'font-bold text-warning' : 'font-semibold text-ink-muted'}`}>{c.age}</span>
        </span>
      </Link>
      {from && (
        <button
          type="button"
          // `from` stops a stale screen moving an order two steps.
          {...whenSettled(settled && !advance.pending, () => advance.run({ orderId: c.id, from }))}
          className={`${tileStep} touch-manipulation focus-visible:shadow-[inset_0_0_0_4px_var(--color-navy)] focus-visible:outline-2 focus-visible:outline-transparent active:bg-soap-press`}
        >
          {from === 'received' ? 'Start washing' : 'Mark ready'}
        </button>
      )}
    </article>
  );
}

/** The board while the tablet opens its copy: the real bar, lanes and tools, with the orders greyed. */
export function BoardSkeleton() {
  const lane = (key: Stage, title: string) => (
    <section key={key} className={`${laneBox} ${key !== 'ready' ? 'narrow:hidden' : ''}`}>
      <div className={`${laneHead} ${stageColor[key].rule}`}>
        <span aria-hidden="true" className={`${laneDot} ${stageColor[key].dot}`} />
        <h2 className={laneTitle}>{title}</h2>
        <span className={laneCount}>
          <Bone w={1} />
        </span>
      </div>
      <div className={`${laneList} overflow-hidden`}>
        {rows(4, () => (
          <div className={tile}>
            <div className={tileBody}>
              <b className="text-[19px] leading-[23px]">
                <Bone w={10} />
              </b>
              <span className="font-code text-[13px] leading-[18px]">
                <Bone w={9} />
              </span>
              <span className="col-span-full text-[14px] leading-[18px]">
                <Bone w={18} />
              </span>
              <span className="col-span-full flex items-center justify-between">
                <span className="inline-flex rounded-full bg-glass-100 px-2.5 py-0.5 text-xs leading-[18px]">
                  <Bone w={9} />
                </span>
                <span className="text-[13px] leading-[18px]">
                  <Bone w={6} />
                </span>
              </span>
            </div>
            {key !== 'ready' && <div className={`${tileStep} opacity-60`} />}
          </div>
        ))}
      </div>
    </section>
  );
  return (
    <Loading label="the counter" className={root}>
      <header className={bar}>
        <Image src={logo} alt="Washed Up Yo" preload sizes="84px" className={logoClass} />
        <div className={searchForm}>
          <div className={`${searchInput} flex items-center text-ink-subtle`}>Name, phone or no.</div>
        </div>
        <Block className="ml-auto h-16 w-[198px] flex-none narrow:w-[138px]" />
      </header>
      <main className={body}>
        <div className={tabs}>
          {STAGES.map(([key, title]) => (
            <span key={key} className={`${tab} ${key === 'ready' ? choiceOn : 'bg-white'}`}>
              <b className="font-display text-[24px] leading-[26px]">
                <Bone w={1.4} />
              </b>
              <span>{title}</span>
            </span>
          ))}
        </div>
        <div className={`${lanes} grid-cols-3`}>{STAGES.map(([key, title]) => lane(key, title))}</div>
      </main>
      <footer className={foot}>
        <span className={footItem}>Expense</span>
        <span className={footItem}>Close cash</span>
        <span className={footItem}>
          Collected today · <Bone w={1} />
        </span>
        <span className={newOrder}>+ New order</span>
      </footer>
    </Loading>
  );
}
