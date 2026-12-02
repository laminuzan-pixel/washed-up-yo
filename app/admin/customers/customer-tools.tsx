'use client';
// Inside the Customers page dialogs: Add an old unpaid balance, and Merge a duplicate (search, then the Merge button).
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { parsePesos, peso } from '@/domain/money';
import { FieldError, useCommand } from '@/ui/feedback';
import { customerBalanceAction, mergeCustomersAction } from '../actions';
import s from '../money/money.module.css';

export function BalanceForm({ customerId, name, owes, closeHref }: { customerId: string; name: string; owes: number; closeHref: string }) {
  const router = useRouter();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [since, setSince] = useState('');
  const { run, pending, errors } = useCommand(customerBalanceAction);
  const centavos = parsePesos(amount) ?? 0;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await run({ customerId, amount: parsePesos(amount) ?? NaN, reason, owedSince: since || undefined });
    if (r?.kind === 'success') router.push(closeHref, { scroll: false });
  }
  return (
    // display: contents, so the fields, the owed line and the buttons sit on the dialog's own spacing.
    <form onSubmit={submit} aria-label="Add an old unpaid balance" className="contents">
      <div className={s.formRow}>
        <label className={s.label}>
          Amount owed (₱)
          <input className={s.input} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.amount} />
          <FieldError error={errors.amount} />
        </label>
        <label className={s.label}>
          Reason
          <input className={s.input} placeholder="e.g. Unpaid from the old workbook" value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!errors.reason} />
          <FieldError error={errors.reason} />
        </label>
        <label className={s.label}>
          Owed since (optional)
          <input className={s.input} type="date" value={since} onChange={(e) => setSince(e.target.value)} aria-invalid={!!errors.owedSince} />
          <FieldError error={errors.owedSince} />
        </label>
      </div>
      <p className={s.dlgCtx}>
        Owes now <b>{peso(owes)}</b> · after this <b>{peso(owes + Math.max(centavos, 0))}</b>
      </p>
      <div className={s.dlgFoot}>
        <Link href={closeHref} scroll={false} className={`${s.btn} ${s.ghost}`}>
          Cancel
        </Link>
        <button type="submit" disabled={pending} className={`${s.btn} ${s.primary}`}>
          {pending ? 'Saving…' : centavos > 0 ? `Add ${peso(centavos)} to ${name}` : 'Add to balance'}
        </button>
      </div>
    </form>
  );
}

/** Search for the duplicate; the list under it follows the URL's ?dup=. */
export function MergeSearch({ path, query }: { path: string; query: string }) {
  const router = useRouter();
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const go = (text: string) => router.replace(`${path}&dup=${encodeURIComponent(text.trim())}`, { scroll: false });
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        clearTimeout(typing.current);
        go(new FormData(e.currentTarget).get('dup') as string);
      }}
      className="relative block"
    >
      <svg className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16l4 4" />
      </svg>
      <input
        name="dup"
        type="search"
        autoComplete="off"
        placeholder="Name or phone"
        aria-label="Find the duplicate"
        defaultValue={query}
        onChange={(e) => {
          const text = e.target.value;
          clearTimeout(typing.current);
          typing.current = setTimeout(() => go(text), 250);
        }}
        className={`${s.input} pl-[38px]!`}
      />
    </form>
  );
}

export function MergeButton({ keepId, mergeId, label, doneHref, backHref }: { keepId: string; mergeId: string; label: string; doneHref: string; backHref: string }) {
  const router = useRouter();
  const { run, pending, errors } = useCommand(mergeCustomersAction);
  return (
    <>
      <FieldError error={errors.mergeId} />
      <div className={s.dlgFoot}>
        <Link href={backHref} scroll={false} className={`${s.btn} ${s.ghost}`}>
          Back
        </Link>
        <button
          type="button"
          disabled={pending}
          onClick={async () => {
            const r = await run({ keepId, mergeId });
            if (r?.kind === 'success') router.push(doneHref, { scroll: false });
          }}
          className={`${s.btn} ${s.danger}`}
        >
          {pending ? 'Merging…' : label}
        </button>
      </div>
    </>
  );
}
