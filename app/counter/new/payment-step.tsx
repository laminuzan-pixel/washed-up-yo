// Step 3: how they pay. Nothing is preselected: a method nobody tapped would put money in the drawer count.
import { grouped, quickCash } from '@/domain/intake';
import { peso } from '@/domain/money';
import { previewPayment, type PayMethod } from '../payment-fields';
import { choice, choiceOff, choiceOn, heading, Keys, Problem, Readout } from './intake-ui';

export const methodNames: Record<PayMethod, string> = { cash: 'Cash', gcash: 'GCash', later: 'Pay on pickup' };

export function PaymentStep({
  total,
  hasLoad,
  method,
  amount,
  error,
  onMethod,
  onAmount,
  onKey,
}: {
  total: number;
  hasLoad: boolean;
  method: PayMethod | null;
  amount: string;
  error?: string;
  onMethod: (method: PayMethod) => void;
  /** A quick amount in pesos, or '' for exactly the total. */
  onAmount: (amount: string) => void;
  onKey: (key: string) => void;
}) {
  const p = previewPayment(amount, total);
  const paying = method === 'cash' || method === 'gcash';
  const offered = p.offered ?? total;
  const quick = `${choice} font-display text-[20px] whitespace-nowrap`;
  return (
    <>
      <h2 className={heading}>How are they paying?</h2>
      <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-3 gap-2.5">
        {(Object.keys(methodNames) as PayMethod[]).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => onMethod(m)} className={`${choice} text-[17px] ${method === m ? choiceOn : choiceOff}`}>
            {methodNames[m]}
          </button>
        ))}
      </div>
      <Problem text={error} />
      <div className="grid items-start gap-3.5 wide:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 content-start gap-2.5">
          {paying && <Readout name={method === 'gcash' ? 'GCash received' : 'Cash received'} value={`₱${grouped(amount || (total / 100).toFixed(2))}`} />}
          {method === 'cash' && total > 0 && (
            <div className="grid grid-cols-3 gap-2.5">
              <button type="button" aria-pressed={offered === total} onClick={() => onAmount('')} className={`${quick} ${offered === total ? choiceOn : choiceOff}`}>
                Exact
              </button>
              {quickCash(total).map((n) => (
                <button key={n} type="button" aria-pressed={offered === n} onClick={() => onAmount(String(n / 100))} className={`${quick} ${offered === n ? choiceOn : choiceOff}`}>
                  {peso(n).replace(/\.00$/, '')}
                </button>
              ))}
            </div>
          )}
          {paying && hasLoad && p.valid && p.change > 0 && (
            <Tell tone="bg-warning-300" title={`Give ${peso(p.change)} change`}>
              <span>{method === 'gcash' ? 'In cash, from the drawer.' : 'In cash.'}</span>
            </Tell>
          )}
          {paying && p.valid && p.left > 0 && (
            <Tell tone="bg-warning-100 text-warning" title={`${peso(p.left)} will still be due`}>
              Saved as a partial payment.
            </Tell>
          )}
          {paying && hasLoad && offered === total && <Tell tone="bg-soap-100">{`Records ${peso(total)} by ${method === 'gcash' ? 'GCash' : 'cash'}.`}</Tell>}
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
