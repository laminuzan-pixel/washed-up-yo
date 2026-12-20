import Link from 'next/link';
import { peso } from '@/domain/money';
import { manilaTime } from '@/domain/time';
import { drawerFor } from '@/modules/cash';
import { getAddOnSettings } from '@/modules/catalog';
import { listCategories } from '@/modules/expenses';
import { listOwners } from '@/modules/identity';
import { boardBrief, daysWaiting, getOrder, statusBoard, type OrderCard } from '@/modules/orders';
import { ownerTodo, todayFigures } from '@/modules/reports';
import { requireOwner } from '@/server/session';
import { Icon, type IconName } from '@/ui/icons';
import { OrderPanel } from '../counter/order-panel';
import { Dialog, s as moneyCss } from './staff/staff-ui';
import { recordExpenseAction } from './actions';
import { NewExpense } from './expenses/edit-expense';
import * as orderActions from './order-actions';
import { isStage, stages, StageSteps, type Stage } from './stage-steps';


const sortNote: Record<Stage, string> = {
  received: 'Oldest first.',
  washing: 'In the machines now.',
  ready: 'Waiting longest first.',
  collected: 'Picked up today.',
};

const ROWS = 8;
const card = 'min-w-0 rounded-2xl border border-line bg-white p-4 shadow-sm lg:p-5';
const cardTitle = 'mb-3 flex items-center justify-between gap-2 text-lg font-bold';
const money = 'flex min-w-0 flex-col gap-5 rounded-2xl p-5 shadow-sm lg:gap-6 lg:p-7';
const eyebrow = 'text-xs font-bold tracking-wider text-ink-muted uppercase';
const bigNumber = 'font-display text-4xl leading-tight font-semibold tabular-nums lg:text-5xl';
const kg = (n: number) => n.toLocaleString('en-PH', { maximumFractionDigits: 2 });

/** The owners' day: money first, then what needs them, then orders by stage. */
export default async function TodayPage({ searchParams }: { searchParams: Promise<{ order?: string; stage?: string; expense?: string }> }) {
  const { db, now } = await requireOwner();
  const { order: orderId, stage: stageParam, expense } = await searchParams;
  const stage: Stage = isStage(stageParam) ? stageParam : 'ready';
  const [t, board, categories, owners, addOn, open, todo, drawer] = await Promise.all([
    todayFigures(db, now),
    statusBoard(db, now),
    listCategories(db),
    listOwners(db),
    getAddOnSettings(db),
    orderId ? getOrder(db, orderId) : null,
    ownerTodo(db, now),
    drawerFor(db, now),
  ]);
  const brief = boardBrief(board, t.day);
  const payers = [
    { value: 'shop:cash', label: 'Shop cash' },
    { value: 'shop:gcash', label: 'Shop GCash' },
    ...owners.map((o) => ({ value: `owner:${o.id}`, label: `${o.name} (personally)` })),
  ];
  const collected = t.cash + t.gcash;
  const cashShare = collected > 0 ? (Math.max(0, t.cash) / collected) * 100 : 0;
  const here = (extra = '') => `/admin?stage=${stage}${extra}`;
  const rows = board[stage];
  const longDate = new Date(`${t.day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });

  const alerts: { tone: string; icon: IconName; title: string; detail: string; href: string }[] = [];
  if (brief.owing.count)
    alerts.push({
      tone: 'bg-warning-100',
      icon: 'money',
      title: `${brief.owing.count} ready order${brief.owing.count === 1 ? '' : 's'} not fully paid`,
      detail: `${peso(brief.owing.due)} to collect at pickup`,
      href: '/admin?stage=ready',
    });
  if (brief.waiting.oldest)
    alerts.push({
      tone: 'bg-glass-100',
      icon: 'clock',
      title: `${brief.waiting.count} order${brief.waiting.count === 1 ? '' : 's'} waiting over 2 weeks`,
      detail: `Oldest: ${brief.waiting.oldest.customerName}, ${brief.waiting.oldest.number}, ${daysWaiting(brief.waiting.oldest, t.day)} days`,
      href: '/admin?stage=ready',
    });
  for (const c of brief.unpaidDropOffs)
    alerts.push({
      tone: 'bg-danger-100',
      icon: 'alert',
      title: `${c.customerName} dropped off ${c.due < c.total ? 'part-paid' : 'unpaid'}`,
      detail: `${c.number} · ${peso(c.due)} due · received ${manilaTime(c.createdAt)}`,
      href: `/admin?stage=received&order=${c.id}`,
    });
  for (const x of todo) alerts.push({ tone: x.bad ? 'bg-danger-100' : 'bg-warning-100', icon: 'alert', title: x.title, detail: x.detail, href: x.href });
  for (const s of t.notIn)
    alerts.push({ tone: 'bg-danger-100', icon: 'staff', title: `${s.name} isn’t in`, detail: `Shift started ${s.shiftStart}`, href: '/admin/attendance' });

  return (
    <div className="space-y-4 lg:space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid justify-items-start gap-1.5">
          <div>
            <h1 className="font-display text-3xl font-semibold lg:text-4xl">Today</h1>
            <p className="font-semibold text-ink-muted">{longDate}</p>
          </div>
          <Link href="/admin/attendance" className="flex min-h-9 items-center gap-2 rounded-full bg-success-100 px-3.5 text-sm font-bold text-success">
            <span className={`size-2 rounded-full ${t.onShift.length ? 'bg-success' : 'bg-line-strong'}`} aria-hidden="true" />
            {t.onShift.length ? `On shift: ${t.onShift.map((s) => s.name).join(', ')}` : 'Nobody is clocked in'}
          </Link>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={here('&expense=1')} scroll={false} className="flex min-h-11 items-center rounded-xl bg-white px-5 font-semibold ring-1 ring-line-strong hover:bg-soap-100">
            Add expense
          </Link>
          <Link href="/admin/new-order" className="flex min-h-11 items-center rounded-xl bg-soap px-5 font-semibold text-white hover:bg-brand-800">
            New order
          </Link>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
        <section aria-labelledby="sofar-h" className={`${money} border border-line bg-white`}>
          <h2 id="sofar-h" className={eyebrow}>
            Today so far
          </h2>
          <div className="grid gap-3.5">
            <div className="grid gap-1.5">
              <p className="font-semibold text-ink-muted">Collected today</p>
              <p className={bigNumber}>{peso(collected)}</p>
            </div>
            <div className="flex h-3.5 overflow-hidden rounded-full border-2 border-navy bg-sunken" role="img" aria-label={`Cash ${peso(t.cash)}, GCash ${peso(t.gcash)}`}>
              {collected > 0 && (
                <>
                  <span className="bg-soap" style={{ width: `${cashShare}%` }} />
                  <span className="bg-aqua" style={{ width: `${100 - cashShare}%` }} />
                </>
              )}
            </div>
            <p className="flex gap-7 text-sm font-semibold text-ink-muted">
              <span>
                <Dot className="bg-soap" />
                Cash <b className="text-ink tabular-nums">{peso(t.cash)}</b>
              </span>
              <span>
                <Dot className="bg-aqua" />
                GCash <b className="text-ink tabular-nums">{peso(t.gcash)}</b>
              </span>
            </p>
          </div>
          <div className="mt-auto grid grid-cols-3 gap-4 border-t border-line pt-5">
            <Count label="Taken in" value={t.orders} sub={`${kg(t.kg)} kg`} />
            <Count label="Washed, now Ready" short="Now Ready" value={t.washed.orders} sub={`${kg(t.washed.kg)} kg`} />
            <Count label="Picked up" value={board.collected.length} sub="by customers" />
          </div>
        </section>

        <section aria-labelledby="money-h" className={`${money} bg-navy text-white`}>
          <h2 id="money-h" className={`${eyebrow} text-on-navy-muted`}>
            Money right now
          </h2>
          <div className="grid gap-1.5">
            <p className="font-semibold text-on-navy-muted">Not paid yet</p>
            <p className={`${bigNumber} text-warning-300`}>{peso(brief.dueFromToday)}</p>
            <p className="text-sm text-on-navy-muted">
              {brief.unpaidToday
                ? `Still owed on ${brief.unpaidToday} of today’s ${t.orders} order${t.orders === 1 ? '' : 's'}. Customers pay it at pickup.`
                : 'Every order taken in today is paid.'}
            </p>
          </div>
          <div className="mt-auto grid gap-3 sm:grid-cols-2">
            <Pocket label="Total cash" value={peso(drawer.expected)} note={`In the drawer now, ${peso(t.cash)} of it came in today`} />
            <Pocket label="Total GCash" value={peso(drawer.gcashTotal)} note={`In the shop’s GCash account, ${peso(t.gcash)} of it came in today`} />
          </div>
        </section>

        <section aria-labelledby="needs-h" className={`${card} lg:col-span-2`}>
          <h2 id="needs-h" className={cardTitle}>
            Needs you <span className="text-sm font-semibold text-ink-muted">{alerts.length}</span>
          </h2>
          {alerts.length === 0 ? (
            <p className="text-ink-muted">Nothing needs you right now.</p>
          ) : (
            <div className="grid gap-2 lg:grid-cols-2">
              {alerts.map((a) => (
                <Link key={a.title} href={a.href} scroll={false} className={`flex min-h-11 items-center gap-3 rounded-xl p-3 ${a.tone}`}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-navy bg-white" aria-hidden="true">
                    <Icon name={a.icon} className="size-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1 leading-5">
                    <b className="block">{a.title}</b>
                    <span className="text-[13px] text-ink-muted">{a.detail}</span>
                  </span>
                  <span className="shrink-0 text-sm font-bold text-soap">View</span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="orders-h" className={`${card} lg:col-span-2`}>
          <h2 id="orders-h" className={cardTitle}>
            Orders
            <Link href="/admin/orders" className="text-sm font-bold text-soap hover:underline">
              Open board
            </Link>
          </h2>
          <StageSteps board={board} current={stage} href={(s) => `/admin?stage=${s}`} />
          <p className="mt-3 text-[13px] font-semibold text-ink-muted">{sortNote[stage]}</p>

          <div role="table" aria-label={`${stages.find((s) => s.key === stage)!.label} orders`}>
            <div role="row" className="hidden grid-cols-[minmax(0,1.6fr)_120px_minmax(0,2fr)_110px_110px_190px] gap-3 border-b-2 border-line py-2.5 text-xs font-bold tracking-wider text-ink-muted uppercase lg:grid">
              <span role="columnheader">Customer</span>
              <span role="columnheader">Order</span>
              <span role="columnheader">Load</span>
              <span role="columnheader">Waiting</span>
              <span role="columnheader" className="text-right">
                Total
              </span>
              <span role="columnheader" className="text-right">
                Payment
              </span>
            </div>
            {rows.slice(0, ROWS).map((c) => (
              <OrderRow key={c.id} c={c} today={t.day} href={here(`&order=${c.id}`)} />
            ))}
            {rows.length === 0 && <p className="py-3 text-ink-muted">{stage === 'collected' ? 'Nothing picked up yet today.' : 'No orders here.'}</p>}
          </div>
          {rows.length > ROWS && (
            <Link href="/admin/orders" className="mt-3 flex min-h-11 items-center justify-center rounded-xl font-semibold ring-1 ring-line-strong hover:bg-soap-100">
              Show all {rows.length} {stage} orders
            </Link>
          )}
        </section>
      </div>

      {expense && (
        // The dialog and its form take their colours from the Money stylesheet's root.
        <div className={moneyCss.root}>
          <Dialog title="Add expense" closeHref={here()} wide>
            <NewExpense categories={categories} payers={payers} action={recordExpenseAction} closeHref={here()} />
          </Dialog>
        </div>
      )}
      {open && <OrderPanel order={open} canVoid actions={{ ...orderActions }} addOnLabel={addOn.label} closeHref={here()} />}
    </div>
  );
}

const Dot = ({ className }: { className: string }) => <span className={`mr-2 inline-block size-2.5 rounded-full border-[1.5px] border-navy ${className}`} aria-hidden="true" />;

/** A day count with its kilos. `short` is the label on phones, where three of these share one row. */
function Count({ label, short = label, value, sub }: { label: string; short?: string; value: number; sub: string }) {
  return (
    <p className="grid content-start gap-1 text-sm text-ink-muted">
      <span className="lg:hidden">{short}</span>
      <span className="max-lg:hidden">{label}</span>
      <b className="text-[22px] leading-6 text-ink tabular-nums">
        {value} <span className="text-[13px] font-semibold text-ink-muted">order{value === 1 ? '' : 's'}</span>
      </b>
      <span className="text-[13px]">{sub}</span>
    </p>
  );
}

function Pocket({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <p className="grid gap-1 rounded-2xl bg-navy-hover px-4 py-4 text-sm text-on-navy-muted">
      {label}
      <b className="font-display text-2xl leading-7 text-white tabular-nums">{value}</b>
      <span className="text-[13px]">{note}</span>
    </p>
  );
}

const payTone = { Paid: 'bg-success-100 text-success', Partial: 'bg-warning-100 text-warning', Unpaid: 'bg-danger-100 text-danger' };

function OrderRow({ c, today, href }: { c: OrderCard; today: string; href: string }) {
  const days = daysWaiting(c, today);
  const waiting = days === 0 ? `in ${manilaTime(c.createdAt)}` : `${days} day${days === 1 ? '' : 's'}`;
  return (
    <Link
      href={href}
      scroll={false}
      role="row"
      className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] gap-x-2 gap-y-0.5 border-b border-line py-3 [grid-template-areas:'name_name_name_amt'_'load_load_load_pay'_'no_age_._.'] last:border-b-0 hover:bg-soap-100 lg:grid-cols-[minmax(0,1.6fr)_120px_minmax(0,2fr)_110px_110px_190px] lg:items-center lg:gap-3 lg:[grid-template-areas:'name_no_load_age_amt_pay']"
    >
      <span role="cell" className="truncate font-bold [grid-area:name]">
        {c.customerName}
      </span>
      <span role="cell" className="font-mono text-[13px] font-semibold text-ink-muted [grid-area:no]">
        {c.number}
      </span>
      <span role="cell" className="truncate text-sm text-ink-muted [grid-area:load]">
        {c.load}
      </span>
      <span role="cell" className="[grid-area:age]">
        <span className={`rounded-full px-2 py-px text-xs font-bold ${days >= 14 ? 'bg-warning-100 text-warning' : 'bg-glass-100 text-ink-muted'}`}>{waiting}</span>
      </span>
      <span role="cell" className="text-right font-bold tabular-nums [grid-area:amt]">
        {peso(c.total)}
      </span>
      <span role="cell" className="justify-self-end [grid-area:pay]">
        {c.paymentStatus ? (
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${payTone[c.paymentStatus]}`}>
            {c.paymentStatus === 'Partial' ? `Partial · ${peso(c.due)} due` : c.paymentStatus}
          </span>
        ) : (
          <span className="rounded-full bg-glass-100 px-2.5 py-0.5 text-xs font-bold text-ink-muted">Voided</span>
        )}
      </span>
    </Link>
  );
}
