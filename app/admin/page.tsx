import Link from 'next/link';
import { peso } from '@/domain/money';
import { manilaTime } from '@/domain/time';
import { getAddOnSettings } from '@/modules/catalog';
import { listCategories } from '@/modules/expenses';
import { listOwners } from '@/modules/identity';
import { boardBrief, daysWaiting, getOrder, statusBoard, type OrderCard } from '@/modules/orders';
import { ownerTodo, todayFigures } from '@/modules/reports';
import { requireOwner } from '@/server/session';
import { ExpenseForm } from '@/ui/expense-form';
import { Icon, type IconName } from '@/ui/icons';
import { OrderPanel } from '../counter/order-panel';
import { recordExpenseAction } from './actions';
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

/** The owners' day: money first, then what needs them, then orders by stage. */
export default async function TodayPage({ searchParams }: { searchParams: Promise<{ order?: string; stage?: string }> }) {
  const { db, now } = await requireOwner();
  const { order: orderId, stage: stageParam } = await searchParams;
  const stage: Stage = isStage(stageParam) ? stageParam : 'ready';
  const [t, board, categories, owners, addOn, open, todo] = await Promise.all([
    todayFigures(db, now),
    statusBoard(db, now),
    listCategories(db),
    listOwners(db),
    getAddOnSettings(db),
    orderId ? getOrder(db, orderId) : null,
    ownerTodo(db, now),
  ]);
  const brief = boardBrief(board, t.day);
  const payers = [
    { value: 'shop:cash', label: 'Shop cash' },
    { value: 'shop:gcash', label: 'Shop GCash' },
    ...owners.map((o) => ({ value: `owner:${o.id}`, label: `${o.name} (personally)` })),
  ];
  const split = [
    { label: 'Cash', value: t.cash, color: 'bg-soap' },
    { label: 'GCash', value: t.gcash, color: 'bg-aqua' },
    { label: 'Not paid yet', value: brief.dueFromToday, color: 'bg-warning-100' },
  ];
  const splitTotal = split.reduce((s, x) => s + Math.max(0, x.value), 0);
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
          <a href="#quick-expense" className="flex min-h-11 items-center rounded-xl bg-white px-5 font-semibold ring-1 ring-line-strong hover:bg-soap-100">
            Add expense
          </a>
          <Link href="/admin/new-order" className="flex min-h-11 items-center rounded-xl bg-soap px-5 font-semibold text-white hover:bg-brand-800">
            New order
          </Link>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="sales-h" className={`${card} grid gap-x-10 gap-y-3 lg:col-span-2 lg:grid-cols-[auto_1fr] lg:items-center`}>
          <div>
            <p id="sales-h" className="text-xs font-bold tracking-wider text-ink-muted uppercase">
              Sales so far
            </p>
            <p className="font-display text-4xl font-bold tabular-nums">{peso(t.sales)}</p>
            <p className="font-semibold text-ink-muted">
              {t.orders} order{t.orders === 1 ? '' : 's'} · {t.customers} customer{t.customers === 1 ? '' : 's'} · {t.kg.toLocaleString('en-PH')} kg in
            </p>
          </div>
          <div>
            <div className="flex h-3.5 overflow-hidden rounded-full border-2 border-navy bg-sunken" role="img" aria-label={split.map((s) => `${s.label} ${peso(s.value)}`).join(', ')}>
              {splitTotal > 0 && split.map((s) => <span key={s.label} className={s.color} style={{ width: `${(Math.max(0, s.value) / splitTotal) * 100}%` }} />)}
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {split.map((s) => (
                <p key={s.label} className="text-[13px] font-semibold text-ink-muted">
                  <span className={`mr-1.5 inline-block size-2.5 rounded-full border-[1.5px] border-navy ${s.color}`} aria-hidden="true" />
                  {s.label}
                  <b className="block text-[17px] text-ink tabular-nums">{peso(s.value)}</b>
                </p>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="needs-h" className={card}>
          <h2 id="needs-h" className={cardTitle}>
            Needs you <span className="text-sm font-semibold text-ink-muted">{alerts.length}</span>
          </h2>
          {alerts.length === 0 ? (
            <p className="text-ink-muted">Nothing needs you right now.</p>
          ) : (
            <div className="grid gap-2">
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

        <section id="quick-expense" aria-labelledby="exp-h" className={`${card} order-last lg:order-none`}>
          <h2 id="exp-h" className={cardTitle}>
            Quick expense
            <Link href="/admin/expenses" className="text-sm font-bold text-soap hover:underline">
              All expenses
            </Link>
          </h2>
          <ExpenseForm action={recordExpenseAction} categories={categories} payers={payers} compact />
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

      {open && <OrderPanel order={open} canVoid actions={{ ...orderActions }} addOnLabel={addOn.label} closeHref={here()} />}
    </div>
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
