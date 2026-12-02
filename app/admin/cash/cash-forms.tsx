'use client';
// The forms inside the Cash dialogs. Each closes its dialog once saved.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { parsePesos } from '@/domain/money';
import { FieldError, useCommand } from '@/ui/feedback';
import { adjustmentAction, gcashOwnerAction, recountAction, remittanceAction } from '../actions';
import s from '../money/money.module.css';

type Owner = { id: string; name: string };
type Common = { closeHref: string; context: React.ReactNode };

/** Signed pesos: "-50" lowers a balance. */
const signedPesos = (t: string) => {
  const neg = t.trim().startsWith('-') || t.trim().startsWith('−');
  const v = parsePesos(t.replace(/^[\s−-]+/, ''));
  return v === undefined ? NaN : neg ? -v : v;
};

function Foot({ closeHref, pending, label }: { closeHref: string; pending: boolean; label: string }) {
  return (
    <div className={s.dlgFoot}>
      <Link href={closeHref} scroll={false} className={`${s.btn} ${s.ghost}`}>
        Cancel
      </Link>
      <button type="submit" disabled={pending} className={`${s.btn} ${s.primary}`}>
        {pending ? 'Saving…' : label}
      </button>
    </div>
  );
}

export function AdjustmentForm({ owners, closeHref, context }: { owners: Owner[] } & Common) {
  const router = useRouter();
  const [target, setTarget] = useState<'drawer' | 'gcash' | 'owner'>('drawer');
  const [ownerId, setOwnerId] = useState(owners[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const { run, pending, errors } = useCommand(adjustmentAction);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await run({ target, ownerId: target === 'owner' ? ownerId : undefined, amount: signedPesos(amount), reason });
    if (r?.kind === 'success') router.push(closeHref, { scroll: false });
  }
  return (
    <form onSubmit={submit} className={s.form} aria-label="Adjustment">
      <div className={s.formRow}>
        <label className={s.label}>
          Adjust
          <select className={s.input} value={target} onChange={(e) => setTarget(e.target.value as typeof target)}>
            <option value="drawer">Drawer cash</option>
            <option value="gcash">Shop GCash</option>
            <option value="owner">An owner’s balance</option>
          </select>
        </label>
        {target === 'owner' && (
          <label className={s.label}>
            Owner
            <select className={s.input} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <FieldError error={errors.ownerId} />
          </label>
        )}
        <label className={s.label}>
          Amount (₱, − to take away)
          <input className={s.input} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.amount} />
          <FieldError error={errors.amount} />
        </label>
        <label className={`${s.label} ${s.wide}`}>
          Reason
          <input className={s.input} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. starting cash in the drawer" aria-invalid={!!errors.reason} />
          <FieldError error={errors.reason} />
        </label>
      </div>
      {context}
      <Foot closeHref={closeHref} pending={pending} label="Save adjustment" />
    </form>
  );
}

export function RemittanceForm({ owners, closeHref, context }: { owners: Owner[] } & Common) {
  const router = useRouter();
  const [ownerId, setOwnerId] = useState(owners[0]?.id ?? '');
  const [method, setMethod] = useState<'cash' | 'gcash'>('cash');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const { run, pending, errors } = useCommand(remittanceAction);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await run({ ownerId, method, amount: parsePesos(amount) ?? NaN, note });
    if (r?.kind === 'success') router.push(closeHref, { scroll: false });
  }
  return (
    <form onSubmit={submit} className={s.form} aria-label="Record a remittance">
      <div className={s.formRow}>
        <label className={s.label}>
          From
          <select className={s.input} value={method} onChange={(e) => setMethod(e.target.value as 'cash' | 'gcash')}>
            <option value="cash">Drawer cash</option>
            <option value="gcash">Shop GCash</option>
          </select>
        </label>
        <label className={s.label}>
          To
          <select className={s.input} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <label className={s.label}>
          Amount (₱)
          <input className={s.input} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.amount} />
          <FieldError error={errors.amount} />
        </label>
        <label className={s.label}>
          Note (optional)
          <input className={s.input} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      {context}
      <Foot closeHref={closeHref} pending={pending} label="Record remittance" />
    </form>
  );
}

export function GcashOwnerForm({ owners, current, closeHref, context }: { owners: Owner[]; current: string | null } & Common) {
  const router = useRouter();
  const [ownerId, setOwnerId] = useState(current ?? owners[0]?.id ?? '');
  const { run, pending } = useCommand(gcashOwnerAction);
  return (
    <form
      className={s.form}
      aria-label="Shop GCash account"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run({ ownerId });
        if (r?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <label className={s.label}>
        The shop GCash is on
        <select className={s.input} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
          {owners.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}’s phone
            </option>
          ))}
        </select>
      </label>
      {context}
      <Foot closeHref={closeHref} pending={pending} label="Save" />
    </form>
  );
}

/** A count typed wrong at closing: the real count, with a reason. */
export function RecountForm({ day, counted, closeHref, context }: { day: string; counted: number } & Common) {
  const router = useRouter();
  const [amount, setAmount] = useState((counted / 100).toFixed(2));
  const [reason, setReason] = useState('');
  const { run, pending, errors } = useCommand(recountAction);
  return (
    <form
      className={s.form}
      aria-label="Fix the cash count"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run({ day, counted: parsePesos(amount) ?? NaN, reason });
        if (r?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <div className={s.formRow}>
        <label className={s.label}>
          Cash actually counted (₱)
          <input className={s.input} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.counted} />
          <FieldError error={errors.counted} />
        </label>
        <label className={s.label}>
          Reason
          <input className={s.input} placeholder="e.g. Typed ₱1,770 for ₱1,077" value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!errors.reason} />
          <FieldError error={errors.reason} />
        </label>
      </div>
      {context}
      <Foot closeHref={closeHref} pending={pending} label="Save the fix" />
    </form>
  );
}
