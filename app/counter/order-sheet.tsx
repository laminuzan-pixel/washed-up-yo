'use client';
// One order at the counter: its money and next step, then taking payment, fixing a payment, or voiding it.
import { CounterLink as Link, go } from './tablet-client';

import { useState } from 'react';
import { peso } from '@/domain/money';
import { describeLoad } from '@/domain/pricing';
import { manilaDateTime, shortDay } from '@/domain/time';
import type { OrderDetail } from '@/modules/orders';
import { useCommand } from '@/ui/feedback';
import { advanceAction, releaseAction, undoAction } from './actions';
import { fixButton, small, useSettled, whenSettled } from './counter-ui';
import { primary, ring, secondary } from './new/intake-ui';
import { statusName } from './order-panel';
import { canTakePayment } from './payment-fields';
import { Due, Sheet } from './sheet';
import { FixOrder, FixPayment, TakePayment, VoidOrder } from './sheet-forms';

type View = { name: 'summary' } | { name: 'pay'; release: boolean } | { name: 'void' } | { name: 'fix'; paymentId: string } | { name: 'edit' };

export function OrderSheet({
  order: o,
  dropped,
  addOnLabel,
  closeHref,
  isOwner,
  me,
  today,
  closedToday,
}: {
  order: OrderDetail;
  /** "Dropped off 26 days ago by Vangie". */
  dropped: string;
  addOnLabel: string;
  closeHref: string;
  isOwner: boolean;
  /** The active person; staff may fix only their own payments. */
  me: string;
  today: string;
  closedToday: boolean;
}) {
  // Staff fix their own entries from today, before cash closing; owners anything (the server asks them for a reason).
  const canFix = (createdBy: string, day: string) => isOwner || (createdBy === me && day === today && !closedToday);

  const [view, setView] = useState<View>({ name: 'summary' });
  const undo = useCommand(undoAction);
  const advance = useCommand(advanceAction, { onUndo: (d) => undo.run({ orderId: d.orderId, to: d.status }) });
  const release = useCommand(releaseAction, { onUndo: (d) => undo.run({ orderId: d.orderId, to: 'collected' }) });
  const settled = useSettled(view);

  const close = () => go(closeHref, { scroll: false });
  const back = () => setView({ name: 'summary' });
  const from = o.status === 'received' || o.status === 'washing' ? o.status : null;
  const ready = o.status === 'ready';
  const canPay = canTakePayment(o);
  const fixing = view.name === 'fix' ? o.payments.find((p) => p.id === view.paymentId) : undefined;

  if (view.name === 'pay' && canPay) return <TakePayment order={o} release={view.release} settled={settled} onBack={back} onClose={close} />;
  if (view.name === 'edit') return <FixOrder order={o} settled={settled} onBack={back} onClose={close} />;
  if (view.name === 'void') return <VoidOrder order={o} settled={settled} onBack={back} onClose={close} />;
  if (fixing) return <FixPayment order={o} payment={fixing} settled={settled} onBack={back} onClose={close} />;

  return (
    <Sheet
      order={o}
      onClose={close}
      foot={
        <>
          {from && (
            <button
              type="button"
              disabled={advance.pending}
              {...whenSettled(settled, async () => {
                const r = await advance.run({ orderId: o.id, from });
                if (r?.kind === 'success') close();
              })}
              className={primary}
            >
              {from === 'received' ? 'Start washing' : 'Mark ready'}
            </button>
          )}
          {canPay && !ready && (
            <button type="button" onClick={() => setView({ name: 'pay', release: false })} className={secondary}>
              Take payment
            </button>
          )}
          {ready && o.due === 0 && (
            <button
              type="button"
              disabled={release.pending}
              {...whenSettled(settled, async () => {
                const r = await release.run({ orderId: o.id });
                if (r?.kind === 'success') close();
              })}
              className={primary}
            >
              Release to {o.customerName}
            </button>
          )}
          {ready && o.due > 0 && (
            <button type="button" {...whenSettled(settled, () => setView({ name: 'pay', release: true }))} className={primary}>
              Take {peso(o.due)} and release
            </button>
          )}
          {/* Paid ahead (a GCash transfer, a friend paying) while the laundry stays on the shelf. */}
          {ready && canPay && (
            <button type="button" onClick={() => setView({ name: 'pay', release: false })} className={secondary}>
              Take payment, keep it here
            </button>
          )}
          <Link href={`/counter?v=receipt&id=${o.id}`} className={`${small} w-full px-5 shadow-sticker-sm`}>
            Print order summary
          </Link>
        </>
      }
    >
      {o.status === 'voided' && (
        <p className="rounded-xl bg-glass-100 px-3.5 py-2.5 text-[15px] leading-5">
          Voided by {o.voidedBy}: {o.voidReason}
        </p>
      )}
      <ul className="grid gap-1.5 text-[16px] tabular-nums">
        {o.lines.map((l) => (
          <li key={l.id} className="flex justify-between gap-2.5">
            <span>{describeLoad([l])}</span>
            <span className="whitespace-nowrap">{peso(l.amount)}</span>
          </li>
        ))}
        <li className="flex justify-between gap-2.5 text-ink-muted">
          <span>{addOnLabel}</span>
          <span className="whitespace-nowrap">{peso(o.addOnFee)}</span>
        </li>
        {o.discount > 0 && (
          <li className="flex justify-between gap-2.5 text-success">
            <span>Voucher {o.voucherCode}</span>
            <span className="whitespace-nowrap">−{peso(o.discount)}</span>
          </li>
        )}
        {o.roundUp > 0 && (
          <li className="flex justify-between gap-2.5 text-ink-muted">
            <span>Rounded up</span>
            <span className="whitespace-nowrap">+{peso(o.roundUp)}</span>
          </li>
        )}
      </ul>
      <p className="flex items-baseline justify-between gap-2.5 border-t border-line pt-2.5 tabular-nums">
        <span>Total</span>
        <b className="whitespace-nowrap">{peso(o.total)}</b>
      </p>
      <p className="flex items-baseline justify-between gap-2.5 text-ink-muted tabular-nums">
        <span>Paid</span>
        <b className="whitespace-nowrap">{peso(o.paid)}</b>
      </p>
      {o.due > 0 && <Due due={o.due} />}
      {o.otherDue > 0 && (
        <p className="rounded-xl bg-warning-100 px-3.5 py-2.5 text-[15px] leading-5 font-bold text-warning">
          {o.customerName} also owes {peso(o.otherDue)} on {o.otherOrdersOwing === 1 ? 'another order' : `${o.otherOrdersOwing} other orders`}.
        </p>
      )}
      {(o.pickupOn || o.instructions) && (
        <div className="border-t border-line pt-2.5 text-[15px] leading-5">
          {o.pickupOn && <p>Pickup: {shortDay(o.pickupOn)}</p>}
          {o.instructions && <p>Note: {o.instructions}</p>}
        </div>
      )}
      <details>
        <summary className={`${ring} flex min-h-16 cursor-pointer items-center gap-2 font-bold text-soap`}>History</summary>
        <div className="text-[14px] leading-[22px] text-ink-muted">
          <p>{dropped}</p>
          {o.payments.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2.5">
              <p>
                {p.isRefund ? `Refund ${peso(-p.amount)}` : peso(p.amount)} {p.method === 'cash' ? 'cash' : 'GCash'} by {p.by} · {manilaDateTime(new Date(p.at))}
              </p>
              {!p.isRefund && o.status !== 'voided' && canFix(p.createdBy, p.day) && (
                <button type="button" onClick={() => setView({ name: 'fix', paymentId: p.id })} className={`${fixButton} px-3.5`}>
                  Fix
                </button>
              )}
            </div>
          ))}
          {o.history.map((h, i) => (
            <p key={i}>
              {h.kind === 'undo' ? 'Undo: ' : ''}
              {statusName[h.from as keyof typeof statusName]} → {statusName[h.to as keyof typeof statusName]} by {h.by} · {manilaDateTime(new Date(h.at))}
            </p>
          ))}
        </div>
      </details>
      {o.kind === 'laundry' && o.status !== 'voided' && o.status !== 'collected' && canFix(o.createdBy, o.businessDay) && (
        <button type="button" onClick={() => setView({ name: 'edit' })} className={`${fixButton} w-full px-5`}>
          Fix order
        </button>
      )}
      {isOwner && o.status !== 'voided' && o.status !== 'collected' && (
        <button
          type="button"
          onClick={() => setView({ name: 'void' })}
          className={`${ring} min-h-16 w-full rounded-xl border-2 border-danger bg-white px-5 text-[16px] leading-[1.2] font-bold text-danger touch-manipulation hover:bg-soap-100`}
        >
          Void order
        </button>
      )}
    </Sheet>
  );
}
