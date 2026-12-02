import Link from 'next/link';
import { notFound } from 'next/navigation';
import { peso } from '@/domain/money';
import { manilaDateTime } from '@/domain/time';
import { customerPage } from '@/modules/customers';
import { requireOwner } from '@/server/session';
import { Panel, Stat } from '@/ui/kit';

/** One customer's full order history and payments. Adding an old balance and merging are on the Customers page. */
export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireOwner();
  const { id } = await params;
  const c = await customerPage(db, id);
  if (!c) notFound();
  const orderLink = (orderId: string) => `/admin/orders?order=${orderId}`;
  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin/customers" className="text-sm font-semibold text-brand-800">
          ← Customers
        </Link>
        <h1 className="text-2xl font-bold">{c.name}</h1>
        <p className="text-black/60">{c.phone ?? 'No phone'}</p>
        {c.mergedInto && <p className="font-semibold text-amber-800">This record was merged into another customer.</p>}
        {c.merged.length > 0 && <p className="text-sm text-black/60">Already merged in: {c.merged.map((m) => m.name).join(', ')}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Owes" value={peso(c.balance)} />
        <Stat label="Orders" value={String(c.history.filter((h) => h.kind === 'laundry').length)} />
        <Stat label="Paid in total" value={peso(c.payments.reduce((t, p) => t + p.amount, 0))} />
      </div>
      <Panel title="Open orders">
        {c.openOrders.length === 0 ? (
          <p className="text-sm text-black/50">Nothing open.</p>
        ) : (
          <OrderTable rows={c.openOrders} link={orderLink} />
        )}
      </Panel>
      <Panel id="history" title="Order history">
        <OrderTable rows={c.history} link={orderLink} />
      </Panel>
      <Panel id="payments" title="Payments">
        {c.payments.length === 0 ? (
          <p className="text-sm text-black/50">No payments yet.</p>
        ) : (
          <ul className="divide-y divide-black/5 text-sm">
            {c.payments.map((p) => (
              <li key={p.id} className="flex justify-between gap-3 py-2">
                <span>
                  {p.orderNumber} · {p.isRefund ? 'Refund' : p.method === 'cash' ? 'Cash' : 'GCash'} · {p.by} · {manilaDateTime(new Date(p.createdAt))}
                </span>
                <span className="font-semibold">{peso(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function OrderTable({
  rows,
  link,
}: {
  rows: { id: string; number: string; statusLabel: string; day: string; total: number; paid: number; due: number; note: string | null }[];
  link: (id: string) => string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="text-black/60">
          <tr>
            <th className="py-2 pr-3">Order</th>
            <th className="py-2 pr-3">Date</th>
            <th className="py-2 pr-3">Status</th>
            <th className="py-2 pr-3 text-right">Total</th>
            <th className="py-2 pr-3 text-right">Paid</th>
            <th className="py-2 text-right">Due</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/5">
          {rows.map((o) => (
            <tr key={o.id}>
              <td className="py-2 pr-3">
                <Link href={link(o.id)} className="font-semibold text-brand-800 hover:underline">
                  {o.number}
                </Link>
                {o.note && <span className="block text-black/50">{o.note}</span>}
              </td>
              <td className="py-2 pr-3">{o.day}</td>
              <td className="py-2 pr-3">{o.statusLabel}</td>
              <td className="py-2 pr-3 text-right">{peso(o.total)}</td>
              <td className="py-2 pr-3 text-right">{peso(o.paid)}</td>
              <td className={`py-2 text-right font-semibold ${o.due > 0 ? 'text-red-700' : ''}`}>{peso(o.due)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
