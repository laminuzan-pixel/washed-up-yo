// An owner records a new order from the dashboard: the counter's three steps, online, as that owner.
import Link from 'next/link';
import { paidText } from '@/domain/intake';
import { peso } from '@/domain/money';
import { addDays, manilaDay } from '@/domain/time';
import { getAddOnSettings, listServices } from '@/modules/catalog';
import { recentCustomers } from '@/modules/customers';
import { getOrder } from '@/modules/orders';
import { requireOwner } from '@/server/session';
import { atCounter } from '../../counter/new/person';
import { AdminNewOrder } from './new-order';

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ saved?: string; change?: string }> }) {
  const ctx = await requireOwner();
  const { saved, change } = await searchParams;
  if (saved) return <Saved id={saved} change={Number(change)} />;

  const [services, addOn, recent, person] = await Promise.all([listServices(ctx.db, { activeOnly: true }), getAddOnSettings(ctx.db), recentCustomers(ctx.db), atCounter(ctx)]);
  const today = manilaDay(ctx.now);
  const after = addDays(today, 2);
  const days = [
    { day: today, name: 'Today' },
    { day: addDays(today, 1), name: 'Tomorrow' },
    { day: after, name: new Date(`${after}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' }) },
  ];
  // As on the counter: cheapest first, the everyday load on top.
  const byRate = [...services].sort((a, b) => a.rate - b.rate || a.name.localeCompare(b.name));
  return <AdminNewOrder services={byRate} brackets={addOn.brackets} addOnLabel={addOn.label} recent={recent} person={person} days={days} />;
}

const link = 'flex min-h-12 items-center justify-center rounded-xl px-5 font-semibold';

/** After saving: the number for the bag, what to hand back, and where the bag tag prints (the tablet, not here). */
async function Saved({ id, change: reported }: { id: string; change: number }) {
  const { db } = await requireOwner();
  const o = await getOrder(db, id);
  if (!o)
    return (
      <p className="rounded-2xl bg-white p-5 font-semibold ring-1 ring-line">
        That order wasn’t found. <Link href="/admin/new-order" className="text-soap underline">Start a new order</Link>
      </p>
    );
  const payments = o.payments.filter((p) => !p.isRefund);
  // Display only: the change the save reported. It can only exist on an order that was paid in full.
  const change = payments.length && o.due === 0 && Number.isInteger(reported) && reported > 0 ? reported : 0;
  const money = change
    ? { title: 'Give change', amount: change, tone: 'bg-warning-300' }
    : o.due > 0
      ? { title: payments.length ? 'Still due at pickup' : 'Collect at pickup', amount: o.due, tone: 'bg-warning-100' }
      : { title: 'Fully paid', amount: o.total, tone: 'bg-success-100' };

  return (
    <div className="mx-auto grid max-w-[860px] gap-4">
      <h1 role="status" className="font-display text-3xl font-semibold lg:text-4xl">
        Order saved
      </h1>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="grid content-center gap-1 rounded-2xl border-2 border-navy bg-white p-5">
          <p className="font-code text-[32px] leading-10 font-bold">{o.number}</p>
          <p className="text-xl font-bold wrap-anywhere">{o.customerName}</p>
          <p className="text-ink-muted">{o.load}</p>
        </section>
        <section className={`grid content-center gap-1 rounded-2xl border-2 border-navy p-5 ${money.tone}`}>
          <h2 className="text-lg font-bold">{money.title}</h2>
          <b className="font-display text-5xl font-bold tabular-nums">{peso(money.amount)}</b>
          <p>{payments.length ? `${paidText(payments)} recorded.` : 'Saved as unpaid.'}
            {payments.some((p) => p.method === 'cash') && ' The cash is with you, not in the drawer.'}</p>
        </section>
      </div>
      <p className="rounded-2xl bg-soap-100 p-4">
        <b>No bag tag prints here.</b> Reprint it from the shop tablet: once it syncs, open {o.number} there and tap Print order summary.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Link href={`/admin/orders?order=${o.id}`} className={`${link} bg-white ring-1 ring-line-strong hover:bg-soap-100`}>
          Open the order
        </Link>
        <Link href="/admin" className={`${link} bg-white ring-1 ring-line-strong hover:bg-soap-100`}>
          Back to Today
        </Link>
        <Link href="/admin/new-order" className={`${link} bg-soap text-white hover:bg-brand-800`}>
          Next order
        </Link>
      </div>
    </div>
  );
}
