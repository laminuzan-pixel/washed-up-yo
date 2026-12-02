import Link from 'next/link';
import { peso } from '@/domain/money';
import { manilaDay, manilaTime } from '@/domain/time';
import { getAddOnSettings } from '@/modules/catalog';
import { daysWaiting, getOrder, searchOrders, statusBoard, type OrderCard } from '@/modules/orders';
import { requireOwner } from '@/server/session';
import { Icon } from '@/ui/icons';
import { OrderPanel } from '../../counter/order-panel';
import * as orderActions from '../order-actions';
import { isStage, stages, StageSteps, type Stage } from '../stage-steps';
import { OrdersTable, SortSelect, type OrderRowData } from './orders-table';

const LONG_WAIT = 14;
const shows = [
  { key: 'all', label: 'All' },
  { key: 'owes', label: 'Owes money' },
  { key: 'old', label: 'Over 2 weeks' },
] as const;
type Show = (typeof shows)[number]['key'];
type Sort = 'wait' | 'new' | 'owed';
type Params = { stage: Stage; show: Show; sort: Sort; q: string; order?: string };

const statusName = { received: 'Received', washing: 'Washing', ready: 'Ready', collected: 'Collected', voided: 'Voided' };

/** Every order in the shop by stage: the stage steps from Today, one sortable list, and moving several at once. */
export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ stage?: string; show?: string; sort?: string; q?: string; order?: string }> }) {
  const { db, now } = await requireOwner();
  const sp = await searchParams;
  const q = sp.q?.trim() ?? '';
  const p: Params = {
    stage: isStage(sp.stage) ? sp.stage : 'ready',
    show: shows.some((s) => s.key === sp.show) ? (sp.show as Show) : 'all',
    sort: sp.sort === 'new' || sp.sort === 'owed' ? sp.sort : 'wait',
    q,
  };
  const [board, found, open, addOn] = await Promise.all([
    statusBoard(db, now),
    q ? searchOrders(db, q, 50) : null,
    sp.order ? getOrder(db, sp.order) : null,
    getAddOnSettings(db),
  ]);
  const today = manilaDay(now);

  const url = (over: Partial<Params> = {}) => {
    const v = { ...p, ...over };
    const s = new URLSearchParams();
    if (v.q) s.set('q', v.q);
    else {
      if (v.stage !== 'ready') s.set('stage', v.stage);
      if (v.show !== 'all') s.set('show', v.show);
    }
    if (v.sort !== 'wait') s.set('sort', v.sort);
    if (v.order) s.set('order', v.order);
    const qs = s.toString();
    return qs ? `/admin/orders?${qs}` : '/admin/orders';
  };

  const toRow = (c: OrderCard): OrderRowData => {
    const days = daysWaiting(c, today);
    return {
      id: c.id,
      number: c.number,
      customerName: c.customerName,
      load: c.load,
      total: c.total,
      due: c.due,
      paymentStatus: c.paymentStatus,
      status: c.status as OrderRowData['status'],
      waiting: q ? statusName[c.status] : days === 0 ? `in ${manilaTime(c.createdAt)}` : `${days} day${days === 1 ? '' : 's'}`,
      old: c.status === 'ready' && days >= LONG_WAIT,
      href: url({ order: c.id }),
    };
  };
  const byAge = (a: OrderCard, b: OrderCard) => +a.createdAt - +b.createdAt;
  const sorts = { wait: byAge, new: (a: OrderCard, b: OrderCard) => byAge(b, a), owed: (a: OrderCard, b: OrderCard) => b.due - a.due || byAge(a, b) };
  const inStage = [...(found ?? board[p.stage])].sort(sorts[p.sort]).map(toRow);
  const keep = (r: OrderRowData, show: Show) => (show === 'owes' ? r.due > 0 : show === 'old' ? r.old : true);
  const rows = q ? inStage : inStage.filter((r) => keep(r, p.show));

  const inShop = [...board.received, ...board.washing, ...board.ready];
  const owed = inShop.reduce((t, c) => t + c.due, 0);
  const oldest = Math.max(0, ...board.ready.map((c) => daysWaiting(c, today)));
  const stageLabel = stages.find((s) => s.key === p.stage)!.label.toLowerCase();

  const toolbar = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3">
      <form action="/admin/orders" role="search" className="flex min-w-0 flex-[1_1_240px] items-center gap-2 rounded-xl border border-line-strong bg-white px-3 focus-within:border-soap focus-within:ring-2 focus-within:ring-brand-200 lg:max-w-sm">
        <Icon name="search" className="size-[18px] shrink-0 text-ink-muted" />
        <input name="q" defaultValue={q} aria-label="Search orders" placeholder="Order no., name or phone" className="min-h-11 w-full min-w-0 bg-transparent text-[15px] outline-none placeholder:text-ink-muted" />
      </form>
      {q ? (
        <p className="flex items-center gap-3 font-semibold text-ink-muted">
          {rows.length} match{rows.length === 1 ? '' : 'es'} for “{q}”
          <Link href={url({ q: '' })} className="flex min-h-11 items-center font-bold text-soap hover:underline">
            Clear
          </Link>
        </p>
      ) : (
        <nav aria-label="Show" className="flex flex-wrap gap-1.5">
          {shows.map((s) => {
            const on = s.key === p.show;
            return (
              <Link
                key={s.key}
                href={url({ show: s.key })}
                scroll={false}
                aria-current={on ? 'page' : undefined}
                className={`flex min-h-10 items-center rounded-full border-[1.5px] px-3.5 text-sm font-bold ${on ? 'border-navy bg-navy text-white' : 'border-line-strong bg-white hover:bg-soap-100'}`}
              >
                {s.label}
                <span className={`ml-1.5 min-w-[22px] rounded-full px-1.5 text-center text-xs leading-5 ${on ? 'bg-navy-hover' : 'bg-sunken'}`}>{inStage.filter((r) => keep(r, s.key)).length}</span>
              </Link>
            );
          })}
        </nav>
      )}
      <SortSelect value={p.sort} hrefs={{ wait: url({ sort: 'wait' }), new: url({ sort: 'new' }), owed: url({ sort: 'owed' }) }} />
    </div>
  );

  return (
    <div className="space-y-4 lg:space-y-5">
      <div>
        <h1 className="font-display text-3xl font-semibold lg:text-4xl">Orders</h1>
        <p className="font-semibold text-ink-muted">
          <b className="text-ink">{inShop.length} in the shop</b>
          {owed > 0 && <span className="font-bold text-warning"> · {peso(owed)} still owed</span>}
          {oldest > 0 && ` · oldest waiting ${oldest} day${oldest === 1 ? '' : 's'}`}
        </p>
      </div>

      <StageSteps board={board} current={q ? undefined : p.stage} href={(s) => url({ stage: s, show: 'all', q: '' })} />

      <OrdersTable
        key={`${q}|${p.stage}|${p.show}|${p.sort}`}
        rows={rows}
        stage={q ? null : p.stage}
        toolbar={toolbar}
        emptyText={q ? `No orders match “${q}”.` : p.stage === 'collected' && p.show === 'all' ? 'Nothing picked up yet today.' : `No ${stageLabel} orders here.`}
      />

      {open && (
        <OrderPanel order={open} canVoid actions={{ ...orderActions }} addOnLabel={addOn.label} closeHref={url()} />
      )}
    </div>
  );
}
