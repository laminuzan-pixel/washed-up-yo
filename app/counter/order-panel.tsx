'use client';
// The owners' order panel: lines, money, status, and every action on one order. The counter has its own order-sheet.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { peso, parsePesos } from '@/domain/money';
import { describeLoad } from '@/domain/pricing';
import { manilaDateTime, shortDay } from '@/domain/time';
import type { OrderDetail } from '@/modules/orders';
import { FieldError, useCommand } from '@/ui/feedback';
import { ConfirmDialog, inputClass, PrimaryButton, SecondaryButton } from '@/ui/kit';
import { useExit } from '@/ui/motion';
import { correctBalanceAction } from '../admin/actions';
import type * as ownerActions from '../admin/order-actions';
import { useOrderDraft } from './order-draft';
import { canTakePayment, PaymentFields, previewPayment, type PayMethod } from './payment-fields';

export const statusName = { received: 'Received', washing: 'Washing', ready: 'Ready', collected: 'Collected', voided: 'Voided' };

export type OrderActions = Pick<
  typeof ownerActions,
  'advanceAction' | 'undoAction' | 'releaseAction' | 'takePaymentAction' | 'payAndReleaseAction' | 'voidAction' | 'editPaymentAction' | 'editOrderAction' | 'editOrderDatesAction'
>;

export function OrderPanel({
  order: o,
  addOnLabel,
  closeHref,
  canVoid,
  actions,
  receiptHref = `/receipt/${o.id}`,
}: {
  order: OrderDetail;
  addOnLabel: string;
  closeHref: string;
  canVoid: boolean;
  actions: OrderActions;
  receiptHref?: string;
}) {
  const { advanceAction, undoAction, releaseAction, takePaymentAction, payAndReleaseAction } = actions;
  const router = useRouter();
  const [method, setMethod] = useState<PayMethod>('cash');
  const [amount, setAmount] = useState('');
  const [releasing, setReleasing] = useState(false);
  const [payOnly, setPayOnly] = useState(false);
  const undo = useCommand(undoAction);
  const advance = useCommand(advanceAction, { onUndo: (d) => undo.run({ orderId: d.orderId, to: d.status }) });
  const onUndo = { onUndo: (d: { orderId: string }) => undo.run({ orderId: d.orderId, to: 'collected' }) };
  const release = useCommand(releaseAction, onUndo);
  const pay = useCommand(takePaymentAction);
  const payRelease = useCommand(payAndReleaseAction, onUndo);

  const canPay = canTakePayment(o);
  const p = previewPayment(amount, o.due);
  const offered = p.offered;
  const next = o.status === 'received' ? 'Washing' : o.status === 'washing' ? 'Ready' : null;
  const close = () => router.push(closeHref, { scroll: false });
  const exit = useExit(`Order ${o.number}`);

  return (
    <div ref={exit} className="fixed inset-0 z-40 flex justify-end bg-black/30 enter-fade" onClick={close}>
      <aside
        role="dialog"
        aria-label={`Order ${o.number}`}
        className="h-full w-full max-w-lg overflow-y-auto bg-[#f4f7f6] p-5 shadow-xl enter-side"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-black/50">{o.number}</p>
            <h2 className="text-2xl font-bold">{o.customerName}</h2>
            {o.customerPhone && <p className="text-sm text-black/60">{o.customerPhone}</p>}
          </div>
          <button aria-label="Close" onClick={close} className="min-h-12 min-w-12 rounded-xl bg-white text-2xl ring-1 ring-black/10">
            ×
          </button>
        </div>

        <div className="mb-4 flex flex-wrap gap-2 text-sm font-bold">
          <span className="rounded-full bg-brand-900 px-3 py-1 text-white">{statusName[o.status]}</span>
          {o.paymentStatus && <span className="rounded-full bg-white px-3 py-1 ring-1 ring-black/10">{o.paymentStatus}</span>}
          {o.voucherCode && <span className="rounded-full bg-white px-3 py-1 ring-1 ring-black/10">Voucher {o.voucherCode}</span>}
        </div>
        {o.status === 'voided' && (
          <p className="mb-4 rounded-2xl bg-black/5 p-3 text-sm">
            Voided by {o.voidedBy}: {o.voidReason}
          </p>
        )}

        <section className="mb-4 rounded-2xl bg-white p-4 ring-1 ring-black/5">
          <ul className="space-y-1">
            {o.lines.map((l) => (
              <li key={l.id} className="flex justify-between gap-2">
                <span>
                  {describeLoad([l])} <span className="text-sm text-black/50">× {peso(l.rate)}</span>
                </span>
                <span>{peso(l.amount)}</span>
              </li>
            ))}
            <li className="flex justify-between gap-2 text-black/70">
              <span>{addOnLabel}</span>
              <span>{peso(o.addOnFee)}</span>
            </li>
            {o.discount > 0 && (
              <li className="flex justify-between gap-2 text-brand-800">
                <span>Voucher {o.voucherCode}</span>
                <span>−{peso(o.discount)}</span>
              </li>
            )}
            {o.roundUp > 0 && (
              <li className="flex justify-between gap-2 text-black/70">
                <span>Rounded up</span>
                <span>+{peso(o.roundUp)}</span>
              </li>
            )}
          </ul>
          <dl className="mt-3 space-y-1 border-t border-black/10 pt-3">
            <Row label="Total" value={peso(o.total)} strong />
            <Row label="Paid" value={peso(o.paid)} />
            <Row label="Still due" value={peso(o.due)} strong={o.due > 0} />
          </dl>
          {o.otherDue > 0 && (
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">
              {o.customerName} also owes {peso(o.otherDue)} on {o.otherOrdersOwing === 1 ? 'another order' : `${o.otherOrdersOwing} other orders`}.
            </p>
          )}
          {(o.pickupOn || o.instructions) && (
            <div className="mt-3 border-t border-black/10 pt-3 text-sm">
              {o.pickupOn && <p>Pickup: {shortDay(o.pickupOn)}</p>}
              {o.instructions && <p>Instructions: {o.instructions}</p>}
            </div>
          )}
        </section>

        <div className="space-y-3">
          {next && (
            <PrimaryButton
              className="min-h-16 w-full text-lg"
              disabled={advance.pending}
              // `from` stops a stale panel moving an order two steps.
              onClick={() => advance.run({ orderId: o.id, from: o.status as 'received' | 'washing' })}
            >
              Move to {next}
            </PrimaryButton>
          )}

          {o.status === 'ready' && o.due === 0 && (
            <PrimaryButton className="min-h-16 w-full text-lg" disabled={release.pending} onClick={() => release.run({ orderId: o.id })}>
              Release to {o.customerName}
            </PrimaryButton>
          )}

          {o.status === 'ready' && o.due > 0 && !releasing && !payOnly && (
            <>
              <PrimaryButton className="min-h-16 w-full text-lg" onClick={() => setReleasing(true)}>
                Take {peso(o.due)} and release
              </PrimaryButton>
              <SecondaryButton className="min-h-12 w-full" onClick={() => setPayOnly(true)}>
                Take payment, keep it here
              </SecondaryButton>
            </>
          )}

          {canPay && (o.status !== 'ready' || releasing || payOnly) && (
            <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/5">
              <h3 className="font-bold">{releasing ? `Take ${peso(o.due)} and release` : 'Take payment'}</h3>
              <PaymentFields due={o.due} method={method} setMethod={setMethod} amount={amount} setAmount={setAmount} errors={releasing ? payRelease.errors : pay.errors} />
              <div className="flex gap-2">
                {(releasing || payOnly) && (
                  <SecondaryButton
                    className="min-h-14 flex-1"
                    onClick={() => {
                      setReleasing(false);
                      setPayOnly(false);
                    }}
                  >
                    Go back
                  </SecondaryButton>
                )}
                <PrimaryButton
                  className="min-h-14 flex-[2] text-lg"
                  disabled={!p.valid || pay.pending || payRelease.pending}
                  onClick={async () => {
                    const input = { orderId: o.id, method: method === 'gcash' ? ('gcash' as const) : ('cash' as const), offered };
                    const r = await (releasing ? payRelease : pay).run(input);
                    if (r?.kind === 'success' || r?.kind === 'warning') {
                      setAmount('');
                      setReleasing(false);
                      setPayOnly(false);
                    }
                  }}
                >
                  {releasing && p.left === 0 ? `Confirm: take ${peso(p.amount)} and release` : `Take ${peso(p.amount)} ${method === 'gcash' ? 'GCash' : 'cash'}`}
                </PrimaryButton>
              </div>
            </section>
          )}

          <Link href={receiptHref} className="flex min-h-12 items-center justify-center rounded-xl bg-white font-semibold ring-1 ring-black/15">
            Print order summary
          </Link>

          {o.kind === 'laundry' && o.status !== 'voided' && <FixOrderSection order={o} editOrderAction={actions.editOrderAction} />}
          {o.kind === 'laundry' && o.status !== 'voided' && <FixDatesSection order={o} editOrderDatesAction={actions.editOrderDatesAction} />}
          {canVoid && o.status !== 'voided' && o.status !== 'collected' && <VoidSection orderId={o.id} voidAction={actions.voidAction} />}
          {canVoid && o.kind === 'balance_adjustment' && <CorrectBalance order={o} />}
        </div>

        <section className="mt-6 text-sm text-black/60">
          <h3 className="mb-1 font-bold text-black/80">History</h3>
          <p>
            Taken by {o.takenBy} · {manilaDateTime(new Date(o.createdAt))}
          </p>
          {o.payments.map((p) => (
            <PaymentLine
              key={p.id}
              payment={p}
              canFix={!p.isRefund && o.status !== 'voided' && canVoid}
              editPaymentAction={actions.editPaymentAction}
            />
          ))}
          {o.history.map((h, i) => (
            <p key={`h${i}`}>
              {h.kind === 'undo' ? 'Undo: ' : ''}
              {statusName[h.from as keyof typeof statusName]} → {statusName[h.to as keyof typeof statusName]} by {h.by} · {manilaDateTime(new Date(h.at))}
            </p>
          ))}
        </section>
      </aside>
    </div>
  );
}

/** A payment in the history, with a "Fix" form for a typo (the closing rules are checked on the server). */
function PaymentLine({
  payment: p,
  canFix,
  editPaymentAction,
}: {
  payment: OrderDetail['payments'][number];
  canFix: boolean;
  editPaymentAction: OrderActions['editPaymentAction'];
}) {
  const [fixing, setFixing] = useState(false);
  const [amount, setAmount] = useState((p.amount / 100).toFixed(2));
  const [method, setMethod] = useState<'cash' | 'gcash'>(p.method);
  const [reason, setReason] = useState('');
  const fix = useCommand(editPaymentAction);
  return (
    <div>
      <p className="flex items-center justify-between gap-2">
        <span>
          {p.isRefund ? `Refund ${peso(-p.amount)}` : peso(p.amount)} {p.method === 'cash' ? 'cash' : 'GCash'} by {p.by} · {manilaDateTime(new Date(p.at))}
        </span>
        {canFix && !fixing && (
          <button className="min-h-11 px-2 font-semibold text-brand-800" onClick={() => setFixing(true)}>
            Fix
          </button>
        )}
      </p>
      {fixing && (
        <form
          className="my-2 grid gap-2 rounded-xl bg-white p-3 text-black ring-1 ring-black/10 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await fix.run({ paymentId: p.id, amount: parsePesos(amount) ?? NaN, method, reason });
            if (r?.kind === 'success') setFixing(false);
          }}
        >
          <label className="block">
            <span className="text-xs font-medium">Amount (₱)</span>
            <input className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!fix.errors.amount} />
            <FieldError error={fix.errors.amount} />
          </label>
          <label className="block">
            <span className="text-xs font-medium">Method</span>
            <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value as 'cash' | 'gcash')}>
              <option value="cash">Cash</option>
              <option value="gcash">GCash</option>
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium">Reason (needed after that day’s cash closing)</span>
            <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!fix.errors.reason} />
            <FieldError error={fix.errors.reason} />
          </label>
          <SecondaryButton type="button" onClick={() => setFixing(false)}>
            Go back
          </SecondaryButton>
          <PrimaryButton type="submit" disabled={fix.pending}>
            Save fix
          </PrimaryButton>
        </form>
      )}
    </div>
  );
}

/** Owner only: Void with reason → (if money was taken) confirm the refund. */
function VoidSection({ orderId, voidAction }: { orderId: string; voidAction: OrderActions['voidAction'] }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState<{ title: string; detail: string; token: string } | null>(null);
  const v = useCommand(voidAction);
  async function submit(confirmToken?: string) {
    const r = await v.run({ orderId, reason, confirmToken });
    setConfirm(r?.kind === 'confirm' ? r : null);
  }
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="min-h-12 w-full rounded-xl font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50">
        Void order
      </button>
    );
  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-red-200">
      <label className="block">
        <span className="text-sm font-medium">Reason for the void</span>
        <input autoFocus className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!v.errors.reason} />
      </label>
      <FieldError error={v.errors.reason} />
      <div className="flex gap-2">
        <SecondaryButton className="flex-1" onClick={() => setOpen(false)}>
          Go back
        </SecondaryButton>
        <button disabled={v.pending} onClick={() => submit()} className="min-h-12 flex-[2] rounded-xl bg-red-700 px-5 font-semibold text-white hover:bg-red-800 disabled:opacity-50">
          Void with this reason
        </button>
      </div>
      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          detail={confirm.detail}
          confirmLabel={confirm.title.includes('refund') ? 'Confirm refund and void' : 'Confirm void'}
          danger
          pending={v.pending}
          onConfirm={() => submit(confirm.token)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </section>
  );
}

/** The load, voucher, pickup date or note typed wrong at drop-off, or the voucher forgotten. Collected orders too. */
function FixOrderSection({ order: o, editOrderAction }: { order: OrderDetail; editOrderAction: OrderActions['editOrderAction'] }) {
  const [open, setOpen] = useState(false);
  const d = useOrderDraft(o);
  const fix = useCommand(editOrderAction);
  if (!open)
    return (
      <SecondaryButton className="min-h-12 w-full" onClick={() => setOpen(true)}>
        Fix order
      </SecondaryButton>
    );
  return (
    <form
      className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/5"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await fix.run(d.input()))?.kind === 'success') setOpen(false);
      }}
    >
      <h3 className="font-bold">Fix order</h3>
      {d.lines.map((l) => (
        <div key={l.key} className="grid grid-cols-[minmax(0,1fr)_96px_auto] items-end gap-2">
          <select aria-label="Service" className={inputClass} value={l.serviceId} onChange={(e) => d.set(l.key, { serviceId: e.target.value })}>
            {d.choices.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input aria-label="Kilos or pieces" className={inputClass} inputMode="decimal" value={l.quantity} onChange={(e) => d.set(l.key, { quantity: e.target.value })} aria-invalid={!!fix.errors.lines} />
          <SecondaryButton type="button" aria-label="Remove this service" onClick={() => d.remove(l.key)}>
            ×
          </SecondaryButton>
        </div>
      ))}
      <FieldError error={fix.errors.lines} />
      <SecondaryButton type="button" className="w-full" onClick={d.add}>
        Add a service
      </SecondaryButton>
      <label className="block">
        <span className="text-sm font-medium">Pickup date</span>
        <input type="date" className={inputClass} value={d.pickupOn} onChange={(e) => d.setPickupOn(e.target.value)} aria-invalid={!!fix.errors.pickupOn} />
      </label>
      <FieldError error={fix.errors.pickupOn} />
      <label className="block">
        <span className="text-sm font-medium">Voucher code (clear it to remove)</span>
        <input
          className={`${inputClass} font-code uppercase`}
          value={d.voucherCode}
          onChange={(e) => d.setVoucherCode(e.target.value)}
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={!!fix.errors.voucher}
        />
      </label>
      <FieldError error={fix.errors.voucher} />
      <label className="block">
        <span className="text-sm font-medium">Note</span>
        <input className={inputClass} value={d.instructions} onChange={(e) => d.setInstructions(e.target.value)} />
      </label>
      <label className="block">
        <span className="text-sm font-medium">Reason (needed after that day’s cash closing)</span>
        <input className={inputClass} value={d.reason} onChange={(e) => d.setReason(e.target.value)} aria-invalid={!!fix.errors.reason} />
      </label>
      <FieldError error={fix.errors.reason} />
      <div className="flex gap-2">
        <SecondaryButton type="button" className="flex-1" onClick={() => setOpen(false)}>
          Go back
        </SecondaryButton>
        <PrimaryButton type="submit" className="flex-[2]" disabled={fix.pending}>
          {fix.pending ? 'Saving…' : 'Save fix'}
        </PrimaryButton>
      </div>
    </form>
  );
}

/** A date-time as a Manila "YYYY-MM-DDTHH:MM" for a datetime-local input, and back to an exact time. */
const toLocal = (at: Date | string) => new Date(new Date(at).getTime() + 8 * 3_600_000).toISOString().slice(0, 16);
const fromLocal = (v: string) => `${v}:00+08:00`;

/** When it came in, was moved to Ready or was released, typed in late or pressed late. Only the times it has reached. */
function FixDatesSection({ order: o, editOrderDatesAction }: { order: OrderDetail; editOrderDatesAction: OrderActions['editOrderDatesAction'] }) {
  const was = { dropOff: toLocal(o.createdAt), ready: o.readyAt ? toLocal(o.readyAt) : '', collected: o.collectedAt ? toLocal(o.collectedAt) : '' };
  const [open, setOpen] = useState(false);
  const [dates, setDates] = useState(was);
  const [reason, setReason] = useState('');
  const fix = useCommand(editOrderDatesAction);
  if (!open)
    return (
      <SecondaryButton
        className="min-h-12 w-full"
        onClick={() => {
          setDates(was);
          setOpen(true);
        }}
      >
        Fix dates
      </SecondaryButton>
    );
  const fields = [
    ['dropOff', 'Drop-off'],
    ...(o.readyAt ? [['ready', 'Moved to Ready']] : []),
    ...(o.collectedAt ? [['collected', 'Collected']] : []),
  ] as ['dropOff' | 'ready' | 'collected', string][];
  return (
    <form
      className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/5"
      onSubmit={async (e) => {
        e.preventDefault();
        // Only the times that changed are sent; the rest stay as they are.
        const changed = Object.fromEntries(fields.filter(([k]) => dates[k] !== was[k]).map(([k]) => [k, fromLocal(dates[k])]));
        if ((await fix.run({ orderId: o.id, reason, ...changed }))?.kind === 'success') setOpen(false);
      }}
    >
      <h3 className="font-bold">Fix dates</h3>
      <p className="text-sm text-black/60">The drop-off moves the order’s sales; the Ready time moves its washed count. Payments keep their dates.</p>
      {fields.map(([k, label]) => (
        <label key={k} className="block">
          <span className="text-sm font-medium">{label}</span>
          <input type="datetime-local" className={inputClass} value={dates[k]} onChange={(e) => setDates({ ...dates, [k]: e.target.value })} aria-invalid={!!fix.errors[k]} />
          <FieldError error={fix.errors[k]} />
        </label>
      ))}
      <label className="block">
        <span className="text-sm font-medium">Reason</span>
        <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Pressed Ready a day late" aria-invalid={!!fix.errors.reason} />
        <FieldError error={fix.errors.reason} />
      </label>
      <div className="flex gap-2">
        <SecondaryButton type="button" className="flex-1" onClick={() => setOpen(false)}>
          Go back
        </SecondaryButton>
        <PrimaryButton type="submit" className="flex-[2]" disabled={fix.pending}>
          {fix.pending ? 'Saving…' : 'Save dates'}
        </PrimaryButton>
      </div>
    </form>
  );
}

/** An old balance typed wrong, or partly written off: lower it, down to what's been paid on it, with a reason. */
function CorrectBalance({ order: o }: { order: OrderDetail }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState((o.total / 100).toFixed(2));
  const [reason, setReason] = useState('');
  const fix = useCommand(correctBalanceAction);
  if (!open)
    return (
      <SecondaryButton className="min-h-12 w-full" onClick={() => setOpen(true)}>
        Correct this old balance
      </SecondaryButton>
    );
  return (
    <form
      className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/5"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await fix.run({ orderId: o.id, amount: parsePesos(amount) ?? NaN, reason });
        if (r?.kind === 'success') setOpen(false);
      }}
    >
      <label className="block">
        <span className="text-sm font-medium">Correct amount (₱) · at least {peso(o.paid)}, already paid</span>
        <input className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!fix.errors.amount} />
      </label>
      <FieldError error={fix.errors.amount} />
      <label className="block">
        <span className="text-sm font-medium">Reason</span>
        <input className={inputClass} placeholder="e.g. Typed ₱5,000 for ₱500" value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!fix.errors.reason} />
      </label>
      <FieldError error={fix.errors.reason} />
      <div className="flex gap-2">
        <SecondaryButton type="button" className="flex-1" onClick={() => setOpen(false)}>
          Go back
        </SecondaryButton>
        <PrimaryButton type="submit" className="flex-[2]" disabled={fix.pending}>
          {fix.pending ? 'Saving…' : 'Save the correction'}
        </PrimaryButton>
      </div>
    </form>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? 'text-lg font-bold' : ''}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
