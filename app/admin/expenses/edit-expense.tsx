'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FieldError, useCommand } from '@/ui/feedback';
import { inputClass } from '@/ui/kit';
import { removeExpenseAction } from '../actions';
import { ExpenseForm, type ExpenseAction } from '@/ui/expense-form';

type Expense = {
  id: string;
  categoryId: string;
  description: string;
  amount: number;
  paidBy: string;
  method: 'cash' | 'gcash';
  supplier: string | null;
  orInvoiceNo: string | null;
  receiptKey: string | null;
  businessDay: string;
};
type Props = { categories: { id: string; name: string; group: string }[]; payers: { value: string; label: string }[]; action: ExpenseAction; closeHref: string };

/** The Record an expense dialog's form; saving or Cancel closes it. */
export function NewExpense({ categories, payers, action, closeHref }: Props) {
  const router = useRouter();
  const close = () => router.push(closeHref, { scroll: false });
  return <ExpenseForm action={action} categories={categories} payers={payers} onDone={close} onCancel={close} />;
}

/** The Edit expense dialog's form: changes after that day's cash closing need a reason, and all land in the change history. */
export function EditExpense({ expense, categories, payers, action, closeHref }: Props & { expense: Expense }) {
  const router = useRouter();
  const close = () => router.push(closeHref, { scroll: false });
  return (
    <>
      <ExpenseForm action={action} categories={categories} payers={payers} initial={expense} onDone={close} onCancel={close} submitLabel="Save changes" />
      <RemoveExpense id={expense.id} onDone={close} />
    </>
  );
}

/** A duplicate or wrong entry: removed with a reason, and kept in the change history. */
function RemoveExpense({ id, onDone }: { id: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const remove = useCommand(removeExpenseAction);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-12 w-full rounded-xl font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50">
        Remove this expense
      </button>
    );
  return (
    <form
      className="space-y-3 rounded-2xl p-4 ring-1 ring-red-200"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await remove.run({ id, reason }))?.kind === 'success') onDone();
      }}
    >
      <label className="block">
        <span className="text-sm font-medium">Why remove it?</span>
        <input autoFocus className={inputClass} placeholder="e.g. Entered twice" value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!remove.errors.reason} />
      </label>
      <FieldError error={remove.errors.reason} />
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="min-h-12 flex-1 rounded-xl bg-white px-5 font-semibold ring-1 ring-black/15">
          Keep it
        </button>
        <button type="submit" disabled={remove.pending} className="min-h-12 flex-[2] rounded-xl bg-red-700 px-5 font-semibold text-white hover:bg-red-800 disabled:opacity-50">
          {remove.pending ? 'Removing…' : 'Remove with this reason'}
        </button>
      </div>
    </form>
  );
}
