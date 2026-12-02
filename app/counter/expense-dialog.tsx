'use client';
// An expense at the counter: what for, how much on the keypad, and today's list with Fix.
import { useState } from 'react';
import { grouped, pressKey } from '@/domain/intake';
import { parsePesos, peso } from '@/domain/money';
import { useCommand } from '@/ui/feedback';
import { editExpenseAction, recordExpenseAction } from './actions';
import { AmountPad, Dialog, fixButton, Problems, useSettled, whenSettled } from './counter-ui';
import { choice, choiceOff, choiceOn, field, input, label, primary } from './new/intake-ui';

export type Category = { id: string; name: string };
export type Payer = { value: string; label: string };
export type TodayExpense = {
  id: string;
  categoryId: string;
  categoryName: string;
  description: string;
  amount: number;
  paidBy: string;
  method: 'cash' | 'gcash';
  supplier: string | null;
  orInvoiceNo: string | null;
  businessDay: string;
  createdBy: string;
  by: string;
};

// shortcut: the everyday six go by name, so a renamed one drops to More; use a usage count if the shop renames them.
const EVERYDAY = ['Detergent', 'Fabric conditioner', 'Plastic bags', 'LPG', 'Water', 'Electricity'];
const textInput = `${input} px-4 text-[17px]`;

type Props = { categories: Category[]; payers: Payer[]; today: TodayExpense[]; me: string; closedToday: boolean; onClose: () => void };

export function ExpenseDialog(props: Props) {
  const [fixing, setFixing] = useState<TodayExpense | null>(null);
  // Remounted per expense, so each keeps its own fields and idempotency key.
  return <ExpenseEntry key={fixing?.id ?? 'new'} {...props} editing={fixing} onFix={setFixing} />;
}

function ExpenseEntry({
  categories,
  payers,
  today,
  me,
  closedToday,
  onClose,
  editing,
  onFix,
}: Props & { editing: TodayExpense | null; onFix: (expense: TodayExpense) => void }) {
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? '');
  const [details, setDetails] = useState(editing?.description ?? '');
  const [orNo, setOrNo] = useState(editing?.orInvoiceNo ?? '');
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState(editing ? String(editing.amount / 100) : '');
  const [payer, setPayer] = useState(editing ? (editing.paidBy === 'shop' ? `shop:${editing.method}` : editing.paidBy) : payers[0].value);
  const [all, setAll] = useState(false);
  const record = useCommand(recordExpenseAction);
  const edit = useCommand(editExpenseAction);
  const settled = useSettled(editing);
  const command = editing ? edit : record;

  const rank = (c: Category) => (EVERYDAY.indexOf(c.name) + 1 || EVERYDAY.length + 1);
  const ordered = [...categories].sort((a, b) => rank(a) - rank(b));
  const shown = ordered.filter((c, i) => all || i < EVERYDAY.length || c.id === categoryId);
  const value = parsePesos(amount) ?? 0;
  const fromShop = payer.startsWith('shop');
  const payerName = payers.find((p) => p.value === payer)?.label ?? (payer === 'shop:gcash' ? 'Shop GCash' : 'An owner');
  const go = !categoryId ? 'Pick what it was for' : !(value > 0) ? 'Enter the amount' : `${editing ? 'Save fix' : 'Save expense'} · ${peso(value)}`;
  const key = (k: string) => setAmount(pressKey(amount, k, 6));

  async function save() {
    const fields = {
      categoryId,
      description: details,
      amount: value,
      paidBy: fromShop ? 'shop' : payer,
      method: payer === 'shop:gcash' ? ('gcash' as const) : ('cash' as const),
      supplier: editing?.supplier ?? '',
      orInvoiceNo: orNo,
    };
    const r = editing ? await edit.run({ ...fields, id: editing.id, day: editing.businessDay, reason }) : await record.run(fields);
    if (r?.kind === 'success' || r?.kind === 'warning') onClose();
  }

  return (
    <Dialog
      name="Record an expense"
      title={editing ? 'Fix expense' : fromShop ? 'Expense from shop cash' : 'Expense you paid'}
      onClose={onClose}
      onKey={key}
      foot={
        <button type="button" disabled={!categoryId || !(value > 0) || command.pending} {...whenSettled(settled, save)} className={primary}>
          {command.pending ? 'Saving…' : go}
        </button>
      }
    >
      <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-start gap-[18px] narrow:grid-cols-[minmax(0,1fr)]">
        <div className="grid min-w-0 gap-2.5">
          <p className={label}>What for</p>
          <div role="radiogroup" aria-label="What for" className="grid grid-cols-3 gap-2.5 narrow:grid-cols-2">
            {shown.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={categoryId === c.id}
                onClick={() => setCategoryId(c.id)}
                className={`${choice} text-[15px] leading-[17px]! ${categoryId === c.id ? choiceOn : choiceOff}`}
              >
                {c.name}
              </button>
            ))}
            {shown.length < categories.length && (
              <button type="button" onClick={() => setAll(true)} className={`${choice} text-[15px] leading-[17px]! ${choiceOff}`}>
                More
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5 narrow:grid-cols-[minmax(0,1fr)]">
            <label className={field}>
              Details (optional)
              <input placeholder="Plastic, 2 rolls" value={details} onChange={(e) => setDetails(e.target.value)} className={textInput} />
            </label>
            <label className={field}>
              OR / Invoice no. (optional)
              <input value={orNo} onChange={(e) => setOrNo(e.target.value)} className={textInput} />
            </label>
          </div>
          {payers.length > 1 && (
            <>
              <p className={label}>Paid from</p>
              <div role="radiogroup" aria-label="Paid from" className="grid grid-cols-2 gap-2.5">
                {payers.map((p) => (
                  <button key={p.value} type="button" role="radio" aria-checked={payer === p.value} onClick={() => setPayer(p.value)} className={`${choice} text-[15px] ${payer === p.value ? choiceOn : choiceOff}`}>
                    {p.label}
                  </button>
                ))}
              </div>
            </>
          )}
          {editing && (
            <label className={field}>
              Reason for the change
              <input value={reason} onChange={(e) => setReason(e.target.value)} className={textInput} />
            </label>
          )}
          <Problems errors={command.errors} />
          {!editing && today.length > 0 && (
            <div className="border-t border-line pt-1.5">
              <h3 className={label}>Today’s expenses</h3>
              <ul>
                {today.map((e) => (
                  <li key={e.id} className="flex min-h-[72px] items-center justify-between gap-2.5 text-[15px]">
                    <span>
                      {e.description || e.categoryName} · {peso(e.amount)}
                      <small className="block text-[12.5px] text-ink-muted">by {e.by}</small>
                    </span>
                    {e.createdBy === me && !closedToday && (
                      <button type="button" onClick={() => onFix(e)} className={`${fixButton} px-5`}>
                        Fix
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="grid min-w-0 gap-2.5">
          <p className={label}>Amount</p>
          <AmountPad name={payerName} value={`₱${grouped(amount || '0')}`} onKey={key} />
        </div>
      </div>
    </Dialog>
  );
}
