// Step 3: how they pay. Nothing is preselected: a method nobody tapped would put money in the drawer count.
import { grouped, previewSplit, quickCash } from '@/domain/intake';
import { peso } from '@/domain/money';
import { previewPayment, type PayMethod } from '../payment-fields';
import { choice, choiceOff, choiceOn, heading, Keys, Problem, Readout } from './intake-ui';

/** Split: part GCash, the rest cash. Only at intake. */
export type IntakeMethod = PayMethod | 'split';
export type SplitTarget = 'gcash' | 'cash';

export const methodNames: Record<IntakeMethod, string> = { cash: 'Cash', gcash: 'GCash', split: 'Split', later: 'Pay on pickup' };

export function PaymentStep({
  total,
  hasLoad,
  method,
  amount,
  gcash,
  target,
  error,
  gcashError,
  onMethod,
  onAmount,
  onTarget,
  onKey,
}: {
  total: number;
  hasLoad: boolean;
  method: IntakeMethod | null;
  /** The cash (or GCash) handed over; for a split, the cash for the rest. */
  amount: string;
  /** A split's GCash amount. */
  gcash: string;
  /** Which of a split's two amounts the keypad types into. */
  target: SplitTarget;
  error?: string;
  gcashError?: string;
  onMethod: (method: IntakeMethod) => void;
  /** A quick amount in pesos, or '' for exactly the total (a split's rest). */
  onAmount: (amount: string) => void;
  onTarget: (target: SplitTarget) => void;
  onKey: (key: string) => void;
}) {
  const split = method === 'split' ? previewSplit(gcash, amount, total) : null;
  const p = split ? { valid: split.cashValid, change: split.change, left: split.left, offered: split.offered } : previewPayment(amount, total);
  const paying = method === 'cash' || method === 'gcash' || method === 'split';
  // What the cash buttons are measured against: the whole total, or a split's rest.
  const due = split ? split.rest : total;
  const offered = p.offered ?? due;
  const quick = `${choice} font-display text-[20px] whitespace-nowrap`;
  const showCash = method === 'cash' || (split && target === 'cash');
  return (
    <>
      <h2 className={heading}>How are they paying?</h2>
      <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-4 gap-2.5 max-[479px]:grid-cols-2">
        {(Object.keys(methodNames) as IntakeMethod[]).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => onMethod(m)} className={`${choice} text-[17px] ${method === m ? choiceOn : choiceOff}`}>
            {methodNames[m]}
          </button>
        ))}
      </div>
      <Problem text={error} />
      <div className="grid items-start gap-3.5 wide:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 content-start gap-2.5">
          {split ? (
            <>
              <Readout name="GCash" value={`₱${grouped(gcash || '0')}`} dark={target === 'gcash'} onSelect={() => onTarget('gcash')} />
              <Problem text={gcashError} id="split-gcash-error" />
              <Readout name="Cash received" value={`₱${grouped(amount || (due / 100).toFixed(2))}`} dark={target === 'cash'} onSelect={() => onTarget('cash')} />
            </>
          ) : (
            paying && <Readout name={method === 'gcash' ? 'GCash received' : 'Cash received'} value={`₱${grouped(amount || (total / 100).toFixed(2))}`} />
          )}
          {showCash && due > 0 && (
            <div className="grid grid-cols-3 gap-2.5">
              <button type="button" aria-pressed={offered === due} onClick={() => onAmount('')} className={`${quick} ${offered === due ? choiceOn : choiceOff}`}>
                Exact
              </button>
              {quickCash(due).map((n) => (
                <button key={n} type="button" aria-pressed={offered === n} onClick={() => onAmount(String(n / 100))} className={`${quick} ${offered === n ? choiceOn : choiceOff}`}>
                  {peso(n).replace(/\.00$/, '')}
                </button>
              ))}
            </div>
          )}
          {paying && hasLoad && p.valid && p.change > 0 && !split?.gcashError && (
            <Tell tone="bg-warning-300" title={`Give ${peso(p.change)} change`}>
              <span>{method === 'gcash' ? 'In cash, from the drawer.' : 'In cash.'}</span>
            </Tell>
          )}
          {paying && p.valid && p.left > 0 && !split?.gcashError && (
            <Tell tone="bg-warning-100 text-warning" title={`${peso(p.left)} will still be due`}>
              Saved as a partial payment.
            </Tell>
          )}
          {split && hasLoad && !split.gcashError && split.cashValid && (
            <Tell tone="bg-soap-100">{`Records ${peso(split.gcash)} GCash + ${peso(split.cash)} cash.`}</Tell>
          )}
          {!split && paying && hasLoad && offered === total && <Tell tone="bg-soap-100">{`Records ${peso(total)} by ${method === 'gcash' ? 'GCash' : 'cash'}.`}</Tell>}
          {method === 'later' && (
            <Tell tone="bg-warning-100 text-warning" title={`${peso(total)} at pickup`}>
              Saved as unpaid.
            </Tell>
          )}
        </div>
        {paying && <Keys onKey={onKey} className="min-h-16" />}
      </div>
    </>
  );
}

function Tell({ tone, title, children }: { tone: string; title?: string; children: React.ReactNode }) {
  return (
    <p role="status" className={`grid gap-px rounded-2xl px-3.5 py-2.5 text-[15px] ${tone}`}>
      {title && <b className="font-display text-[23px] leading-[27px] font-semibold">{title}</b>}
      {children}
    </p>
  );
}
