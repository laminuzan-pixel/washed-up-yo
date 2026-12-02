'use client';
// One expense form for the Today page (compact) and the owners' Record / Edit expense dialogs.
import { useState } from 'react';
import { parsePesos } from '@/domain/money';
import type { CommandResult } from '@/domain/result';
import { FieldError, useCommand } from '@/ui/feedback';
import { inputClass, PrimaryButton } from '@/ui/kit';
import { uploadReceiptAction } from '../../app/admin/actions';
import m from '../../app/admin/money/money.module.css';

type Category = { id: string; name: string; group: string };
type Payer = { value: string; label: string };
type Problem = { title: string; detail?: string };
export type ExpenseAction = (input: {
  categoryId: string;
  description: string;
  amount: number;
  paidBy: string;
  method?: 'cash' | 'gcash';
  supplier?: string;
  orInvoiceNo?: string;
  receiptKey?: string;
  day?: string;
  id?: string;
  reason?: string;
  idempotencyKey?: string;
}) => Promise<CommandResult<unknown>>;

/** Phone photos are several MB; a 2000px JPEG keeps an OR readable at a few hundred KB. PDFs and odd formats go as they are. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

const Clip = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 11.5l-8.6 8.6a5 5 0 01-7.1-7.1l8.6-8.6a3.3 3.3 0 014.7 4.7l-8.6 8.6a1.7 1.7 0 01-2.4-2.4l7.9-7.9" />
  </svg>
);

export function ExpenseForm({
  action,
  categories,
  payers,
  initial,
  onDone,
  submitLabel = 'Save expense',
  compact,
  onCancel,
}: {
  /** Today page: six categories, then amount · paid from · Save on one row; details tucked away. Otherwise the owners' dialog form. */
  compact?: boolean;
  onCancel?: () => void;
  action: ExpenseAction;
  categories: Category[];
  /** Who can be "paid from". */
  payers: Payer[];
  initial?: Partial<{ id: string; categoryId: string; description: string; amount: number; paidBy: string; method: 'cash' | 'gcash'; supplier: string | null; orInvoiceNo: string | null; receiptKey: string | null; businessDay: string }>;
  onDone?: () => void;
  submitLabel?: string;
}) {
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [amount, setAmount] = useState(initial?.amount ? (initial.amount / 100).toFixed(2) : '');
  const [payer, setPayer] = useState(initial ? `${initial.paidBy}${initial.paidBy === 'shop' ? `:${initial.method ?? 'cash'}` : ''}` : (payers[0]?.value ?? 'shop:cash'));
  const [supplier, setSupplier] = useState(initial?.supplier ?? '');
  const [orNo, setOrNo] = useState(initial?.orInvoiceNo ?? '');
  const [day, setDay] = useState(initial?.businessDay ?? '');
  const [reason, setReason] = useState('');
  const [receipt, setReceipt] = useState(initial?.receiptKey ? { key: initial.receiptKey, name: 'Receipt attached', view: `/admin/expenses/receipt/${initial.id}` } : null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<Problem>();
  const [allCategories, setAllCategories] = useState(!compact);
  const { run, pending, errors } = useCommand(action);

  async function attach(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    setUploading(true);
    setUploadError(undefined);
    try {
      const form = new FormData();
      form.set('file', await shrink(picked));
      const r = await uploadReceiptAction(form);
      if (r.kind === 'error') setUploadError(r);
      else if (r.kind === 'success') setReceipt({ key: r.data.key, name: picked.name, view: '' });
    } catch {
      setUploadError({ title: 'The attachment didn’t upload', detail: 'Check the connection and attach it again.' });
    } finally {
      setUploading(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const [paidBy, method] = payer.startsWith('shop') ? ['shop', payer.split(':')[1] as 'cash' | 'gcash'] : [payer, 'cash' as const];
    const r = await run({
      id: initial?.id,
      categoryId,
      description,
      amount: parsePesos(amount) ?? NaN,
      paidBy,
      method,
      supplier,
      orInvoiceNo: orNo,
      receiptKey: compact ? undefined : (receipt?.key ?? ''),
      day: day || undefined,
      reason: initial?.id ? reason : undefined,
    });
    if (r?.kind === 'success' || r?.kind === 'warning') {
      if (!initial) {
        setDescription('');
        setAmount('');
        setOrNo('');
        setSupplier('');
      }
      onDone?.();
    }
  }

  const shown = allCategories ? categories : categories.filter((c, i) => i < 6 || c.id === categoryId);

  if (compact)
    return (
      <form onSubmit={submit} className="space-y-3">
        <fieldset>
          <legend className="text-sm font-medium">What for</legend>
          <div className="mt-1 flex flex-wrap gap-2" role="radiogroup">
            {shown.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={categoryId === c.id}
                onClick={() => setCategoryId(c.id)}
                className={`min-h-11 rounded-xl px-3 text-sm font-semibold ring-1 ${categoryId === c.id ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white ring-black/15 hover:bg-brand-50'}`}
              >
                {c.name}
              </button>
            ))}
            {shown.length < categories.length && (
              <button type="button" onClick={() => setAllCategories(true)} className="min-h-11 rounded-xl px-3 text-sm font-semibold text-brand-800 ring-1 ring-black/15 hover:bg-brand-50">
                More…
              </button>
            )}
          </div>
          <FieldError error={errors.categoryId} />
        </fieldset>
        <div className="grid items-start gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <label className="block">
            <span className="text-sm font-medium">Amount (₱)</span>
            <input className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.amount} />
            <FieldError error={errors.amount} />
          </label>
          <label className="block">
            <span className="text-sm font-medium">Paid from</span>
            <select className={inputClass} value={payer} onChange={(e) => setPayer(e.target.value)} aria-invalid={!!errors.paidBy}>
              {payers.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            <FieldError error={errors.paidBy} />
          </label>
          <PrimaryButton type="submit" disabled={pending} className="sm:mt-6">
            {pending ? 'Saving…' : 'Save'}
          </PrimaryButton>
        </div>
        <details className="group">
          <summary className="cursor-pointer text-sm font-bold text-brand-800">+ Add details or OR number</summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium">Details (optional)</span>
              <input className={inputClass} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Plastic, 2 rolls" />
            </label>
            <label className="block">
              <span className="text-sm font-medium">OR / Invoice no. (optional)</span>
              <input className={inputClass} value={orNo} onChange={(e) => setOrNo(e.target.value)} />
            </label>
          </div>
        </details>
        <FieldError error={errors.day} />
      </form>
    );

  return (
    <form onSubmit={submit} className={m.form} aria-label={initial?.id ? 'Edit expense' : 'Record an expense'}>
      <div className={m.formRow}>
        <label className={m.label}>
          Amount (₱)
          <input autoFocus={!initial} className={m.input} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.amount} />
          <FieldError error={errors.amount} />
        </label>
        <label className={m.label}>
          Category
          <select className={m.input} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-invalid={!!errors.categoryId}>
            <option value="">Choose…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <FieldError error={errors.categoryId} />
        </label>
        <label className={m.label}>
          Paid from
          <select className={m.input} value={payer} onChange={(e) => setPayer(e.target.value)} aria-invalid={!!errors.paidBy}>
            {payers.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <FieldError error={errors.paidBy} />
        </label>
        <label className={m.label}>
          Date (empty = today)
          <input type="date" className={m.input} value={day} onChange={(e) => setDay(e.target.value)} aria-invalid={!!errors.day} />
          <FieldError error={errors.day} />
        </label>
        <label className={`${m.label} ${m.wide}`}>
          Details (optional)
          <input className={m.input} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. 2 sacks of detergent" />
        </label>
        <label className={m.label}>
          Supplier (optional)
          <input className={m.input} value={supplier} onChange={(e) => setSupplier(e.target.value)} />
        </label>
        <label className={m.label}>
          OR / Invoice no. (optional)
          <input className={m.input} value={orNo} onChange={(e) => setOrNo(e.target.value)} />
        </label>
        <div className={`${m.label} ${m.wide}`}>
          Attachment (optional)
          {receipt ? (
            <div className={`${m.attach} ${m.attached}`}>
              <Clip />
              <span>{receipt.name}</span>
              {receipt.view && (
                <a className={m.link} href={receipt.view} target="_blank" rel="noopener">
                  View
                </a>
              )}
              <button type="button" className={m.link} onClick={() => setReceipt(null)}>
                Remove
              </button>
            </div>
          ) : (
            <label className={m.attach} aria-busy={uploading}>
              <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={attach} disabled={uploading} aria-invalid={!!(uploadError ?? errors.receiptKey)} />
              <Clip />
              <span>{uploading ? 'Uploading…' : 'Attach a photo or PDF of the OR'}</span>
            </label>
          )}
          <FieldError error={uploadError ?? errors.receiptKey} />
        </div>
        {initial?.id && (
          <label className={`${m.label} ${m.wide}`}>
            Reason for the change (needed after that day’s cash closing)
            <input className={m.input} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!errors.reason} />
            <FieldError error={errors.reason} />
          </label>
        )}
      </div>
      <div className={m.dlgFoot}>
        <button type="button" onClick={onCancel} className={`${m.btn} ${m.ghost}`}>
          Cancel
        </button>
        <button type="submit" disabled={pending || uploading} className={`${m.btn} ${m.primary}`}>
          {pending ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
