'use client';
// The counter's screens, read from the tablet's own copy. One page switches between them by the URL (?v=), so moving
// around never needs the server.
import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import type { Db } from '@/db/types';
import type { Ctx } from '@/db/write';
import { paidText } from '@/domain/intake';
import { peso } from '@/domain/money';
import { actorRef } from '@/domain/result';
import { addDays, daysBetween, manilaDay, manilaTime, shortDay } from '@/domain/time';
import { isClosed } from '@/modules/cash';
import { getAddOnSettings, listServices } from '@/modules/catalog';
import { recentCustomers } from '@/modules/customers';
import { listCategories, listExpenses } from '@/modules/expenses';
import { listPeople } from '@/modules/identity';
import { daysWaiting, getOrder, searchOrders, statusBoard, type OrderCard } from '@/modules/orders';
import { methodLabel } from '@/modules/payments';
import Image from 'next/image';
import logo from '@/ui/washed-up-logo.webp';
import { Block, Loading } from '@/ui/skeleton';
import { BoardSkeleton, CounterBoard, type BoardCard } from './counter-board';
import { IntakeBar, label, primary, secondary, type AtCounter } from './new/intake-ui';
import { NewOrderFlow, type IntakePlace } from './new/new-order-flow';
import { checkVoucherAction, placeOrderAction, searchCustomersAction } from './actions';
import { atCounter } from './new/person';
import { OrderSheet } from './order-sheet';
import { SheetSkeleton } from './sheet';
import { PeoplePicker, PeopleSkeleton } from './people/people-picker';
import { PrintSlip } from './receipt/print-slip';
import { ReceiptView } from './receipt/[id]/receipt-view';
import { ReceiptSlip } from './receipt/receipt-slip';
import { CounterLink as Link, go, tablet, useLocal } from './tablet-client';

const LONG_WAIT = 14;

/** Who is at the counter now, by the tablet's copy; null when nobody has entered a PIN. */
async function counterCtx(): Promise<Ctx | null> {
  const t = await tablet();
  const actor = await t.actor();
  return actor ? { db: t.db, actor, now: new Date() } : null;
}

/** Loads a screen that needs someone at the counter; sends the tablet to the names otherwise. */
function useCounter<T>(load: (ctx: Ctx) => Promise<T>, deps: unknown[]) {
  const v = useLocal(async () => {
    const ctx = await counterCtx();
    return ctx ? { data: await load(ctx), ctx } : 'nobody';
  }, deps);
  useEffect(() => {
    if (v === 'nobody') go('/counter?v=people', { replace: true });
  }, [v]);
  return v === 'nobody' ? null : v;
}

export function CounterScreens() {
  const sp = useSearchParams();
  const v = sp.get('v');
  const id = sp.get('id') ?? '';
  if (v === 'people') return <PeopleScreen />;
  if (v === 'new') return <NewOrderScreen />;
  if (v === 'saved') return <SavedScreen id={id} print={sp.get('print') === '1'} change={Number(sp.get('change'))} />;
  if (v === 'receipt') return <ReceiptScreen id={id} print={sp.get('print') === '1'} />;
  return <BoardScreen q={sp.get('q')?.trim() ?? ''} order={sp.get('order') ?? ''} />;
}

function BoardScreen({ q, order }: { q: string; order: string }) {
  const r = useCounter(
    async ({ db, now, actor }) => {
      const today = manilaDay(now);
      const [board, found, addOn, categories, expenses, closedToday, person] = await Promise.all([
        statusBoard(db, now),
        q ? searchOrders(db, q) : null,
        getAddOnSettings(db),
        listCategories(db),
        // Staff see the drawer's expenses only; what an owner paid personally is theirs.
        listExpenses(db, { from: today, to: today, ...(actor.kind === 'owner' ? {} : { paidBy: 'shop' }) }),
        isClosed(db, today),
        atCounter({ db, now, actor }),
      ]);
      return { board, found, addOn, categories, expenses, closedToday, person, today };
    },
    [q],
  );
  // Read apart from the board, so a tapped card's sheet opens at once and the board doesn't reload under it.
  const read = useLocal(async (db) => (order ? { id: order, o: await getOrder(db, order) } : null), [order]);
  if (!r) return <BoardSkeleton />;
  const { data, ctx } = r;
  const { board, found, addOn, categories, expenses, closedToday, person, today } = data;
  // undefined while the tapped order is still being read (the last read was another order's), null when it isn't there.
  const open = read?.id === order ? read.o : undefined;
  const me = actorRef(ctx.actor);
  // Staff record shop-cash expenses only; an owner at the counter can also record one they paid personally.
  const payers = [{ value: 'shop:cash', label: 'Shop cash' }, ...(ctx.actor.kind === 'owner' ? [{ value: me, label: 'Me, personally' }] : [])];
  const closeHref = q ? `/counter?q=${encodeURIComponent(q)}` : '/counter';

  const toCard = (c: OrderCard): BoardCard => {
    const days = daysWaiting(c, today);
    // Only a search shows Voided orders or ones collected on an earlier day: their wait means nothing.
    const over = !!q && (c.status === 'collected' || c.status === 'voided');
    // The pickup the shop promised, once it is today or past: that card needs to be Ready.
    const inShop = c.status !== 'collected' && c.status !== 'voided';
    const promised = inShop && c.pickupOn && c.pickupOn <= today ? (c.pickupOn === today ? 'Pickup today' : `Pickup was ${shortDay(c.pickupOn)}`) : null;
    return {
      id: c.id,
      number: c.number,
      status: c.status,
      customerName: c.customerName,
      load: c.load,
      total: c.total,
      due: c.due,
      paymentStatus: c.paymentStatus,
      age: over ? (c.status === 'collected' ? 'Collected' : 'Voided') : (promised ?? (days ? `${days} ${days === 1 ? 'day' : 'days'}` : manilaTime(c.createdAt))),
      old: !over && c.status !== 'collected' && (days >= LONG_WAIT || (!!promised && c.status !== 'ready')),
      href: `${closeHref}${q ? '&' : '?'}order=${c.id}`,
    };
  };

  const ago = open ? daysBetween(manilaDay(open.createdAt), today) : 0;
  const when = open && (ago ? `${ago} ${ago === 1 ? 'day' : 'days'} ago` : `today at ${manilaTime(open.createdAt)}`);

  return (
    <CounterBoard
      person={person}
      me={me}
      cards={{ received: board.received.map(toCard), washing: board.washing.map(toCard), ready: board.ready.map(toCard), collected: board.collected.map(toCard) }}
      results={found?.map(toCard) ?? null}
      q={q}
      categories={categories}
      payers={payers}
      expenses={expenses}
      closedToday={closedToday}
      sheet={
        !order ? null : !open ? (
          <SheetSkeleton missing={open === null} onClose={() => go(closeHref, { scroll: false })} />
        ) : (
          <OrderSheet
            key={open.id}
            order={open}
            dropped={`Dropped off ${when} by ${open.takenBy}`}
            addOnLabel={addOn.label}
            closeHref={closeHref}
            isOwner={ctx.actor.kind === 'owner'}
            me={me}
            today={today}
            closedToday={closedToday}
          />
        )
      }
    />
  );
}

/** The counter's new order: against the tablet's copy, then the saved screen that prints the bag tag. */
const counterPlace: IntakePlace = {
  placeOrder: placeOrderAction,
  checkVoucher: checkVoucherAction,
  searchCustomers: searchCustomersAction,
  navigate: go,
  home: '/counter',
  switchHref: '/counter?v=people',
  // Change isn't stored on the order, so the saved screen is told.
  savedHref: (r) => `/counter?v=saved&id=${r.orderId}&print=1${r.change ? `&change=${r.change}` : ''}`,
};

function NewOrderScreen() {
  const r = useCounter(async (ctx) => {
    const [services, addOn, recent, person] = await Promise.all([listServices(ctx.db, { activeOnly: true }), getAddOnSettings(ctx.db), recentCustomers(ctx.db), atCounter(ctx)]);
    return { services, addOn, recent, person, today: manilaDay(ctx.now) };
  }, []);
  if (!r) return <Opening title="New order" />;
  const { services, addOn, recent, person, today } = r.data;
  const after = addDays(today, 2);
  const days = [
    { day: today, name: 'Today' },
    { day: addDays(today, 1), name: 'Tomorrow' },
    { day: after, name: new Date(`${after}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' }) },
  ];
  // Cheapest first, the everyday load on top; A–Z would put Comforter first.
  const byRate = [...services].sort((a, b) => a.rate - b.rate || a.name.localeCompare(b.name));
  return <NewOrderFlow place={counterPlace} services={byRate} brackets={addOn.brackets} addOnLabel={addOn.label} recent={recent} person={person} days={days} />;
}

/** After a new order: the number on the printed bag tag, what to hand back, and the receipt printing from this same screen. */
function SavedScreen({ id, print, change: reported }: { id: string; print: boolean; change: number }) {
  const r = useCounter(async (ctx) => ({ o: await getOrder(ctx.db, id), addOn: await getAddOnSettings(ctx.db), person: await atCounter(ctx) }), [id]);
  if (!r) return <Opening />;
  const { o, addOn, person } = r.data;
  if (!o) return <Missing person={person} />;
  const payments = o.payments.filter((p) => !p.isRefund);
  const payment = payments[0];
  // Display only: the change the save reported. It can only exist on an order that was paid in full.
  const change = payment && o.due === 0 && Number.isInteger(reported) && reported > 0 ? reported : 0;
  const money = change
    ? { title: 'Give change', amount: change, tone: 'bg-warning-300' }
    : !payment && o.due > 0
      ? { title: 'Collect at pickup', amount: o.due, tone: 'bg-warning-100' }
      : o.due > 0
        ? { title: 'Still due at pickup', amount: o.due, tone: 'bg-warning-100' }
        : { title: 'Fully paid', amount: o.total, tone: 'bg-success-100' };
  const panel = 'grid min-h-[220px] content-center gap-2 border-2 border-navy p-6';

  return (
    <>
      <div className="no-print flex min-h-[var(--counter-h,100dvh)] flex-col leading-[normal]">
        <IntakeBar person={person} />
        <main className="grid flex-1 content-center gap-[18px] p-4">
          <h2 role="status" className="text-center font-display text-[36px] leading-10 font-semibold">
            Order saved
          </h2>
          <div className="mx-auto grid w-full max-w-[860px] gap-4 wide:grid-cols-2">
            <div className={`${panel} rounded-b-3xl border-t-8 bg-white`}>
              <p className={label}>Cut off the bag tag and tape it on</p>
              <p className="font-code text-[40px] leading-[48px] font-bold whitespace-nowrap max-[479px]:text-[32px]">{o.number}</p>
              <p className="text-[24px] font-bold wrap-anywhere">{o.customerName}</p>
              <p className="text-ink-muted">{o.load}</p>
            </div>
            <div className={`${panel} rounded-3xl ${money.tone}`}>
              <h3 className="text-[22px] font-bold">{money.title}</h3>
              <b className="font-display text-[60px] leading-[66px] font-bold whitespace-nowrap tabular-nums max-[479px]:text-[44px]">{peso(money.amount)}</b>
              <p>
                {payments.length > 1 ? `${paidText(payments)} recorded.` : payment ? `${peso(payment.amount)} recorded by ${methodLabel(payment.method)}.` : 'Saved as unpaid.'}
                {change > 0 && payments.length === 1 && payment.method === 'gcash' && ' Hand the change back from the drawer.'}
              </p>
            </div>
          </div>
          <div className="mx-auto grid w-full max-w-[860px] gap-3 wide:grid-cols-[1fr_1fr_1.4fr] wide:items-start">
            <PrintSlip order={o} addOnLabel={addOn.label} auto={print} label="Print receipt again" className={secondary} />
            <Link href="/counter" className={secondary}>
              Back to board
            </Link>
            <Link href="/counter?v=new" className={primary}>
              Next customer
            </Link>
          </div>
        </main>
      </div>
      <div className="hidden print:block">
        <ReceiptSlip order={o} addOnLabel={addOn.label} />
      </div>
    </>
  );
}

/** Reprints the claim slip and bag tag, by this tablet's printer settings. */
function ReceiptScreen({ id, print }: { id: string; print: boolean }) {
  const r = useCounter(async (ctx) => ({ o: await getOrder(ctx.db, id), addOn: await getAddOnSettings(ctx.db), person: await atCounter(ctx) }), [id]);
  if (!r) return <Opening />;
  const { o, addOn, person } = r.data;
  if (!o) return <Missing person={person} />;
  return (
    <ReceiptView back={{ href: '/counter', label: 'Back to board' }} auto={print} order={o} addOnLabel={addOn.label}>
      <ReceiptSlip order={o} addOnLabel={addOn.label} preview />
    </ReceiptView>
  );
}

function PeopleScreen() {
  const people = useLocal(async (db: Db) => {
    const t = await tablet();
    const deviceId = await t.deviceId();
    return deviceId ? listPeople(db, deviceId, new Date()) : null;
  }, []);
  if (!people) return <PeopleSkeleton />;
  return <PeoplePicker people={people} />;
}

/** What the screen for this URL looks like while it loads, for when the tablet's copy isn't open yet. */
export function ScreenSkeleton({ view: v }: { view?: string }) {
  if (v === 'people') return <PeopleSkeleton />;
  if (v === 'new') return <Opening title="New order" />;
  if (v === 'saved' || v === 'receipt') return <Opening />;
  return <BoardSkeleton />;
}

/** The counter's bar over an empty screen: the order and receipt screens fill in from the tablet in a moment. */
function Opening({ title }: { title?: string }) {
  return (
    <Loading label={title ?? 'the order'} className="flex min-h-[var(--counter-h,100dvh)] flex-col leading-[normal]">
      <header className="no-print relative z-[2] flex flex-none items-center gap-x-3.5 border-b-2 border-navy bg-white px-4 py-1.5 shadow-[0_3px_0_var(--color-aqua)]">
        <Image src={logo} alt="Washed Up Yo" preload sizes="84px" className="h-[52px] w-auto max-[479px]:h-11" />
        {title && <h1 className="font-display text-[24px] font-semibold max-[479px]:hidden">{title}</h1>}
        <Block className="ml-auto h-16 w-[150px]" />
      </header>
      <main className="grid flex-1 place-items-center p-4">
        <p className="font-bold text-ink-muted motion-safe:animate-pulse">Opening…</p>
      </main>
    </Loading>
  );
}

function Missing({ person }: { person: AtCounter }) {
  return (
    <div className="flex min-h-[var(--counter-h,100dvh)] flex-col">
      <IntakeBar person={person} />
      <main className="grid flex-1 content-center justify-items-center gap-4 p-4 text-center">
        <h2 className="font-display text-[28px] font-semibold">That order isn’t on this tablet</h2>
        <p className="text-ink-muted">It may be older than what the tablet keeps. Search for it on the board, or look it up on the owner pages.</p>
        <Link href="/counter" className={secondary}>
          Back to board
        </Link>
      </main>
    </div>
  );
}
