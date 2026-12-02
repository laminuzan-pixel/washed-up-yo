// The design system's payment Badge: a dot and Paid / Partial · ₱X due / Unpaid (Voided when there's no status).
import { peso } from '@/domain/money';

const tone = { Paid: 'bg-success-100 text-success', Partial: 'bg-warning-100 text-warning', Unpaid: 'bg-danger-100 text-danger' };

/** `owed` also puts the amount on Unpaid (and the total on Paid, given `total`), for the counter, which has no total beside it. */
export function PayBadge({ status, due, owed, total }: { status: 'Paid' | 'Partial' | 'Unpaid' | null; due: number; owed?: boolean; total?: number }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs leading-[18px] font-bold whitespace-nowrap before:size-1.5 before:rounded-full before:bg-current before:content-[''] ${status ? tone[status] : 'bg-glass-100 text-ink-muted'}`}
    >
      {status === 'Partial'
        ? `Partial · ${peso(due)} due`
        : status === 'Unpaid' && owed
          ? `Unpaid · ${peso(due)}`
          : status === 'Paid' && owed && total !== undefined
            ? `Paid · ${peso(total)}`
            : (status ?? 'Voided')}
    </span>
  );
}
