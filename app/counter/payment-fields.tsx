'use client';
// Method tiles, "Amount received" with a live change preview and partial-payment notice.
import { peso, parsePesos } from '@/domain/money';
import type { OrderDetail } from '@/modules/orders';
import { FieldError, type FieldErrors } from '@/ui/feedback';

export type PayMethod = 'cash' | 'gcash' | 'later';

/** A balance adjustment is already "collected" but still takes payments. */
export const canTakePayment = (o: OrderDetail) => o.status !== 'voided' && (o.status !== 'collected' || o.kind === 'balance_adjustment') && o.due > 0;

/** What will be recorded for an amount typed against what's due. Empty = the full balance. */
export function previewPayment(amountText: string, due: number) {
  const offered = parsePesos(amountText);
  const valid = offered === undefined || (Number.isInteger(offered) && offered > 0);
  const amount = offered === undefined ? due : Math.min(offered, due);
  return { offered, valid, amount, change: offered !== undefined && offered > due ? offered - due : 0, left: due - amount };
}

export function PaymentFields({
  due,
  method,
  setMethod,
  amount,
  setAmount,
  errors,
}: {
  due: number;
  method: PayMethod;
  setMethod: (m: PayMethod) => void;
  amount: string;
  setAmount: (s: string) => void;
  errors: FieldErrors;
}) {
  const p = previewPayment(amount, due);
  const methods: [PayMethod, string][] = [['cash', 'Cash'], ['gcash', 'GCash']];
  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-3 gap-2">
        {methods.map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={method === m}
            onClick={() => setMethod(m)}
            className={`min-h-14 rounded-2xl font-bold ring-1 ${method === m ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white ring-black/15 hover:bg-brand-50'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <FieldError error={errors.method} />
      {method !== 'later' && (
        <>
          <label className="block">
            <span className="text-sm font-medium">Amount received (leave empty for the full {peso(due)})</span>
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={(due / 100).toFixed(2)}
              aria-invalid={!!errors.amount || !p.valid}
              className="mt-1 block min-h-14 w-full rounded-2xl border border-black/15 bg-white px-4 text-2xl font-semibold outline-none focus:border-brand-600"
            />
          </label>
          <FieldError error={errors.amount ?? (p.valid ? undefined : { title: 'Enter an amount above ₱0', detail: 'Or leave it empty to take the full balance.' })} />
          {p.valid && (
            <div className="rounded-2xl bg-brand-50 p-3 text-sm">
              <p>
                Records <strong>{peso(p.amount)}</strong> by {method === 'cash' ? 'cash' : 'GCash'}.
              </p>
              {p.change > 0 && (
                <p className="text-base font-bold text-brand-900">
                  Give {peso(p.change)} change in cash{method === 'gcash' ? ' from the drawer' : ''}.
                </p>
              )}
              {p.left > 0 && <p className="font-semibold text-amber-800">Partial payment: {peso(p.left)} will still be due.</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
