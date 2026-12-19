'use client';
// The order sheet's three forms: take payment, fix a payment, void (owners only).
import { useState } from 'react';
import { grouped, pressKey, previewSplit, quickCash } from '@/domain/intake';
import { parsePesos, peso } from '@/domain/money';
import type { OrderDetail } from '@/modules/orders';
import { useCommand } from '@/ui/feedback';
import { editOrderAction, editPaymentAction, payAndReleaseAction, takePaymentAction, undoAction, voidAction } from './actions';
import { useOrderDraft } from './order-draft';
import { AmountPad, Confirm, note, Problems, small, whenSettled } from './counter-ui';
import { button, choice, choiceOff, choiceOn, field, heading, input, Keys, label, primary, Problem, Readout } from './new/intake-ui';
import type { SplitTarget } from './new/payment-step';
import { Due, Sheet } from './sheet';
import { previewPayment } from './payment-fields';

type Method = 'cash' | 'gcash';
type FormProps = { order: OrderDetail; settled: boolean; onBack: () => void; onClose: () => void };

const backButton = `${small} min-h-[72px]! px-3 shadow-sticker-sm`;
const textInput = `${input} px-4 text-[21px]`;

const METHOD_NAMES = { cash: 'Cash', gcash: 'GCash', split: 'Split' };

/** Cash / GCash, and Split where it is offered (taking payment and releasing). */
function Methods<M extends Method | 'split'>({ value, onPick, split }: { value: M; onPick: (m: M) => void; split?: boolean }) {
  const options = (split ? ['cash', 'gcash', 'split'] : ['cash', 'gcash']) as M[];
  return (
    <div role="radiogroup" aria-label="Payment method" className={`grid gap-2.5 ${split ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {options.map((m) => (
        <button key={m} type="button" role="radio" aria-checked={value === m} onClick={() => onPick(m)} className={`${choice} text-[17px] ${value === m ? choiceOn : choiceOff}`}>
          {METHOD_NAMES[m]}
        </button>
      ))}
    </div>
  );
}

function BackAnd({ onBack, children }: { onBack: () => void; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5">
      <button type="button" onClick={onBack} className={backButton}>
        Back
      </button>
      {children}
    </div>
  );
}

export function TakePayment({ order: o, release = true, settled, onBack, onClose }: FormProps & { release?: boolean }) {
  const [method, setMethod] = useState<Method | 'split'>('cash');
  // '' is the full balance (for a split, the rest after GCash).
  const [amount, setAmount] = useState('');
  const [other, setOther] = useState(false);
  // A split: its GCash amount, and which amount the keypad types into.
  const [gcash, setGcash] = useState('');
  const [target, setTarget] = useState<SplitTarget>('gcash');
  const pay = useCommand(takePaymentAction);
  const undo = useCommand(undoAction);
  const payRelease = useCommand(payAndReleaseAction, { onUndo: (d) => undo.run({ orderId: d.orderId, to: 'collected' }) });

  const releasing = o.status === 'ready' && release;
  const command = releasing ? payRelease : pay;
  const split = method === 'split' ? previewSplit(gcash, amount, o.due) : null;
  const p = split
    ? split.gcashError
      ? // The button keeps showing what's due until the GCash amount can be saved.
        { valid: false, amount: o.due, change: 0, left: 0, offered: undefined }
      : { valid: split.cashValid, amount: split.gcash + split.cash, change: split.change, left: split.left, offered: split.offered }
    : previewPayment(amount, o.due);
  const how = method === 'cash' ? 'cash' : 'GCash';
  const records = split ? `${peso(split.gcash)} GCash + ${peso(split.cash)} cash` : `${peso(p.amount)} by ${how}`;
  // Round-up bills are for cash; a GCash transfer above the due is typed with Other.
  const quickFor = (due: number, cash: boolean) => [{ text: 'Exact', value: '' }, ...(cash ? quickCash(due) : []).map((n) => ({ text: peso(n).replace(/\.00$/, ''), value: String(n / 100) }))];
  const quick = quickFor(o.due, method === 'cash');

  function key(k: string) {
    if (split && target === 'gcash') return setGcash(pressKey(gcash, k, 6));
    setAmount(pressKey(other ? amount : '', k, 6));
    setOther(true);
  }

  async function take() {
    // Split is offered only when releasing.
    const r = split
      ? await payRelease.run({ orderId: o.id, method: 'split', gcash: split.gcash, offered: split.offered })
      : await command.run({ orderId: o.id, method: method as Method, offered: p.offered });
    if (r?.kind !== 'success' && r?.kind !== 'warning') return;
    // A part payment leaves the order open, with what is still due.
    if (releasing && r.kind === 'success') onClose();
    else onBack();
  }

  return (
    <Sheet
      order={o}
      onClose={onClose}
      onKey={key}
      foot={
        <>
          {split && split.gcashError ? null : p.valid ? (
            <p aria-live="polite" className={`grid gap-px rounded-2xl px-3.5 py-2.5 text-[15px] ${p.change ? 'bg-warning-300' : p.left ? 'bg-warning-100 text-warning' : 'bg-soap-100'}`}>
              <b className="font-display text-[23px] leading-[27px] font-semibold">
                {p.change ? `Give ${peso(p.change)} change` : p.left ? `${peso(p.left)} will still be due` : 'Exact amount'}
              </b>
              <span className={p.change ? 'text-ink' : 'text-ink-muted'}>
                Records {records}.{p.change && method === 'gcash' ? ' Change comes from the drawer.' : ''}
              </span>
            </p>
          ) : (
            <Problem text="Enter an amount above ₱0, or tap Exact." />
          )}
          <BackAnd onBack={onBack}>
            <button type="button" disabled={!p.valid || command.pending} {...whenSettled(settled, take)} className={primary}>
              {command.pending ? 'Saving…' : releasing && !p.left ? `Take ${peso(p.amount)} and release` : split ? `Take ${peso(p.amount)}` : `Take ${peso(p.amount)} ${how}`}
            </button>
          </BackAnd>
        </>
      }
    >
      <div className="grid gap-2.5">
        <Due due={o.due} />
        <Methods
          value={method}
          split={releasing}
          onPick={(m) => {
            setMethod(m);
            // A cash round-up bill picked before switching to GCash would record GCash change.
            if (m === 'gcash' && !other) setAmount('');
            if (m === 'split') {
              setAmount('');
              setGcash('');
              setTarget('gcash');
              setOther(false);
            }
          }}
        />
        {split ? (
          <>
            <Readout name="GCash" value={`₱${grouped(gcash || '0')}`} dark={target === 'gcash'} onSelect={() => setTarget('gcash')} />
            {/* A GCash amount above what's due shows as it's typed. */}
            <Problem text={split.gcash > o.due ? split.gcashError : undefined} />
            <Readout
              name="Cash received"
              value={`₱${grouped(amount || (split.rest / 100).toFixed(2))}`}
              dark={target === 'cash'}
              onSelect={() => {
                setTarget('cash');
                setOther(false);
              }}
            />
            {target === 'cash' && split.rest > 0 && (
              <div className="grid grid-cols-3 gap-2.5">
                {quickFor(split.rest, true).map((x) => {
                  const on = !other && amount === x.value;
                  return (
                    <button
                      key={x.text}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setAmount(x.value);
                        setOther(false);
                      }}
                      className={`${choice} text-[17px] ${on ? choiceOn : choiceOff}`}
                    >
                      {x.text}
                    </button>
                  );
                })}
              </div>
            )}
            <Keys onKey={key} className="min-h-16" />
          </>
        ) : (
          <>
            <p className={label}>Amount received</p>
            <div className="grid grid-cols-2 gap-2.5">
              {quick.map((x) => {
                const on = !other && amount === x.value;
                return (
                  <button
                    key={x.text}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setAmount(x.value);
                      setOther(false);
                    }}
                    className={`${choice} text-[17px] ${on ? choiceOn : choiceOff}`}
                  >
                    {x.text}
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={other}
                onClick={() => {
                  setAmount('');
                  setOther(true);
                }}
                className={`${choice} text-[17px] ${other ? choiceOn : choiceOff}`}
              >
                Other
              </button>
            </div>
            {other && <AmountPad compact name="Received" value={amount ? `₱${grouped(amount)}` : peso(o.due)} onKey={key} />}
          </>
        )}
        <Problems errors={command.errors} />
      </div>
    </Sheet>
  );
}

export function FixPayment({ order: o, payment, settled, onBack, onClose }: FormProps & { payment: OrderDetail['payments'][number] }) {
  const [amount, setAmount] = useState(String(payment.amount / 100));
  const [method, setMethod] = useState<Method>(payment.method);
  const [reason, setReason] = useState('');
  const fix = useCommand(editPaymentAction);
  const value = parsePesos(amount);

  async function save() {
    const r = await fix.run({ paymentId: payment.id, amount: value ?? NaN, method, reason });
    if (r?.kind === 'success') onBack();
  }

  return (
    <Sheet
      order={o}
      onClose={onClose}
      foot={
        <BackAnd onBack={onBack}>
          <button type="button" disabled={!value || fix.pending} {...whenSettled(settled, save)} className={primary}>
            {fix.pending ? 'Saving…' : 'Save fix'}
          </button>
        </BackAnd>
      }
    >
      <h3 className={heading}>Fix payment</h3>
      <label className={field}>
        Amount (₱)
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!fix.errors.amount} className={textInput} />
      </label>
      <Methods value={method} onPick={setMethod} />
      <label className={field}>
        Reason (needed after that day’s cash closing)
        <input value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!fix.errors.reason} className={textInput} />
      </label>
      <Problems errors={fix.errors} />
    </Sheet>
  );
}

/** A load, pickup date or note typed wrong at drop-off: fixed in place, on the same rules as fixing a payment. */
export function FixOrder({ order: o, settled, onBack, onClose }: FormProps) {
  const d = useOrderDraft(o);
  const fix = useCommand(editOrderAction);

  async function save() {
    const r = await fix.run(d.input());
    if (r?.kind === 'success') onBack();
  }

  return (
    <Sheet
      order={o}
      onClose={onClose}
      foot={
        <BackAnd onBack={onBack}>
          <button type="button" disabled={fix.pending} {...whenSettled(settled, save)} className={primary}>
            {fix.pending ? 'Saving…' : 'Save fix'}
          </button>
        </BackAnd>
      }
    >
      <h3 className={heading}>Fix order</h3>
      <p className={label}>Load</p>
      {d.lines.map((l) => (
        <div key={l.key} className="grid grid-cols-[minmax(0,1fr)_110px_auto] gap-2">
          <select aria-label="Service" value={l.serviceId} onChange={(e) => d.set(l.key, { serviceId: e.target.value })} className={`${input} px-3 text-[18px]`}>
            {d.choices.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            aria-label={`${d.choices.find((s) => s.id === l.serviceId)?.unit === 'piece' ? 'Pieces' : 'Kilos'}`}
            inputMode="decimal"
            value={l.quantity}
            onChange={(e) => d.set(l.key, { quantity: e.target.value })}
            aria-invalid={!!fix.errors.lines}
            className={textInput}
          />
          <button type="button" aria-label="Remove this service" onClick={() => d.remove(l.key)} className={`${small} px-4`}>
            ×
          </button>
        </div>
      ))}
      <button type="button" onClick={d.add} className={`${small} px-5`}>
        Add a service
      </button>
      <label className={field}>
        Pickup date
        <input type="date" min={o.businessDay} value={d.pickupOn} onChange={(e) => d.setPickupOn(e.target.value)} aria-invalid={!!fix.errors.pickupOn} className={textInput} />
      </label>
      <label className={field}>
        Note
        <input value={d.instructions} onChange={(e) => d.setInstructions(e.target.value)} className={textInput} />
      </label>
      <label className={field}>
        Reason (needed after that day’s cash closing)
        <input value={d.reason} onChange={(e) => d.setReason(e.target.value)} aria-invalid={!!fix.errors.reason} className={textInput} />
      </label>
      <Problems errors={fix.errors} />
    </Sheet>
  );
}

/** Reason, then, if money was taken, confirm the refund. */
export function VoidOrder({ order: o, settled, onBack, onClose }: FormProps) {
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState<{ title: string; detail: string; token: string } | null>(null);
  const v = useCommand(voidAction);

  async function submit(confirmToken?: string) {
    const r = await v.run({ orderId: o.id, reason, confirmToken });
    setConfirm(r?.kind === 'confirm' ? r : null);
    if (r?.kind === 'success') onClose();
  }

  return (
    <>
      <Sheet
        order={o}
        onClose={onClose}
        inert={!!confirm}
        foot={
          <BackAnd onBack={onBack}>
            <button
              type="button"
              disabled={!reason.trim() || v.pending}
              {...whenSettled(settled, () => submit())}
              className={`${button} min-h-[72px] w-full border-navy bg-danger px-3.5 text-[20px] leading-[1.15] text-white shadow-sticker hover:brightness-[.88] active:translate-y-0.5 active:shadow-none`}
            >
              {v.pending ? 'Saving…' : 'Void with this reason'}
            </button>
          </BackAnd>
        }
      >
        <h3 className={heading}>Void this order</h3>
        <label className={field}>
          Reason for the void
          <input value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!v.errors.reason} className={textInput} />
        </label>
        <p className={note}>The order is kept and marked Voided.</p>
        <Problems errors={v.errors} />
      </Sheet>
      {confirm && (
        <Confirm
          title={confirm.title}
          detail={confirm.detail}
          go={confirm.title.includes('refund') ? 'Confirm refund and void' : 'Confirm void'}
          danger
          pending={v.pending}
          onConfirm={() => submit(confirm.token)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  );
}
