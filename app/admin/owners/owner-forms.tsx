'use client';
// The Owners area's dialog forms; each closes its dialog once saved.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { parsePesos, peso } from '@/domain/money';
import { monthName as fullMonth } from '@/domain/time';
import { FieldError, useCommand } from '@/ui/feedback';
import { approveProfitAction, profitPayoutAction, profitSharesAction, runProfitAction } from '../actions';
import s from '../money/money.module.css';
import o from './owners.module.css';

function Foot({ closeHref, pending, label, disabled }: { closeHref: string; pending: boolean; label: string; disabled?: boolean }) {
  return (
    <div className={s.dlgFoot}>
      <Link href={closeHref} scroll={false} className={`${s.btn} ${s.ghost}`}>
        Cancel
      </Link>
      <button type="submit" disabled={pending || disabled} className={`${s.btn} ${s.primary}`}>
        {pending ? 'Saving…' : label}
      </button>
    </div>
  );
}

/** A bad month string reads as "that month" until it is fixed. */
const monthName = (month: string, year = true) => (/^\d{4}-\d{2}$/.test(month) ? fullMonth(month, year) : 'that month');

/** Run (or rerun, while a draft) a month's profit allocation. */
export function RunMonthForm({ initial, months, closeHref }: { initial: string; months: { month: string; status: string }[]; closeHref: string }) {
  const router = useRouter();
  const [month, setMonth] = useState(initial);
  const { run, pending, errors } = useCommand(runProfitAction);
  const status = months.find((m) => m.month === month)?.status;
  return (
    <form
      className={s.form}
      aria-label="Run a month"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await run({ month }))?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <label className={s.label}>
        Month
        <input type="month" className={s.input} value={month} onChange={(e) => setMonth(e.target.value)} aria-invalid={!!errors.month} />
        <FieldError error={errors.month} />
      </label>
      <p className={s.dlgCtx}>
        {status === 'draft'
          ? `${monthName(month, false)} already has a draft. Running it again recalculates it with the latest payments, expenses and payroll.`
          : status === 'approved'
            ? `${monthName(month)} is approved, so it can’t be run again.`
            : `Adds up ${monthName(month)}’s payments, expenses and payroll, and splits the profit by today’s shares.`}
      </p>
      <Foot closeHref={closeHref} pending={pending} label={`Run ${monthName(month, false)}`} disabled={status === 'approved'} />
    </form>
  );
}

/** Approve a draft month: its figures and split become final. */
export function ApproveForm({ allocationId, month, closeHref, children }: { allocationId: string; month: string; closeHref: string; children: React.ReactNode }) {
  const router = useRouter();
  const { run, pending } = useCommand(approveProfitAction);
  return (
    <form
      className={s.form}
      aria-label={`Approve ${monthName(month)}`}
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await run({ allocationId }))?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      {children}
      <Foot closeHref={closeHref} pending={pending} label={`Approve ${monthName(month, false)}`} />
    </form>
  );
}

/** Record a profit payout from drawer cash, the shop GCash, or shop money the owner already holds. */
export function PayProfitForm({ allocationId, ownerId, left, closeHref }: { allocationId: string; ownerId: string; left: number; closeHref: string }) {
  const router = useRouter();
  const [amount, setAmount] = useState((left / 100).toFixed(2));
  const [method, setMethod] = useState<'cash' | 'gcash' | 'held'>('cash');
  const { run, pending, errors } = useCommand(profitPayoutAction);
  const value = parsePesos(amount);
  return (
    <form
      className={s.form}
      aria-label="Pay profit"
      onSubmit={async (e) => {
        e.preventDefault();
        if (value === undefined || Number.isNaN(value)) return;
        if ((await run({ allocationId, ownerId, amount: value, method }))?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <div className={s.formRow}>
        <label className={s.label}>
          Amount (₱)
          <input className={s.input} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.amount} />
          <FieldError error={errors.amount} />
        </label>
        <label className={s.label}>
          Paid from
          <select className={s.input} value={method} onChange={(e) => setMethod(e.target.value as 'cash' | 'gcash' | 'held')}>
            <option value="cash">Drawer cash</option>
            <option value="gcash">Shop GCash</option>
            <option value="held">Money they took home</option>
          </select>
        </label>
      </div>
      <p className={s.hint}>
        {method === 'held'
          ? 'Nothing leaves the drawer: they keep this much of the shop money they already hold, so they owe the shop that much less.'
          : 'Recorded as a profit payout, not a balance repayment.'}
      </p>
      <Foot closeHref={closeHref} pending={pending} label={value !== undefined && !Number.isNaN(value) && value > 0 ? `Pay ${peso(value)}` : 'Pay'} disabled={value === undefined || Number.isNaN(value) || value <= 0} />
    </form>
  );
}

/** Every owner's share of profit, in percent; they must add up to 100. */
export function SharesForm({ owners, closeHref }: { owners: { id: string; name: string; profitShare: number }[]; closeHref: string }) {
  const router = useRouter();
  const [shares, setShares] = useState(Object.fromEntries(owners.map((x) => [x.id, String(x.profitShare / 100)])));
  const { run, pending, errors } = useCommand(profitSharesAction);
  const total = owners.reduce((n, x) => n + (Number(shares[x.id]) || 0), 0);
  return (
    <form
      className={s.form}
      aria-label="Profit shares"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run({ shares: owners.map((x) => ({ ownerId: x.id, share: Math.round(Number(shares[x.id]) * 100) })) });
        if (r?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <div className={s.formRow}>
        {owners.map((x) => (
          <label key={x.id} className={s.label}>
            {x.name} (%)
            <input className={s.input} inputMode="decimal" value={shares[x.id]} onChange={(e) => setShares((v) => ({ ...v, [x.id]: e.target.value }))} aria-invalid={!!errors.shares} />
          </label>
        ))}
      </div>
      <FieldError error={errors.shares} />
      <p className={`${s.dlgCtx} ${Math.round(total * 100) === 10000 ? '' : o.ctxWarn}`}>
        Adds up to <b>{Math.round(total * 100) / 100}%</b>. Drafts use the new shares when rerun; approved months keep theirs.
      </p>
      <Foot closeHref={closeHref} pending={pending} label="Save shares" />
    </form>
  );
}
