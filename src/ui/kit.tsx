// Shared direction-B building blocks. Touch targets are at least 44 px.
import { useExit } from './motion';

export const inputClass =
  'mt-1 flex w-full min-h-12 rounded-xl border border-black/15 bg-white px-3 text-base outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200 aria-invalid:border-red-600';

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement>;

export function PrimaryButton({ className = '', ...p }: ButtonProps) {
  return (
    <button
      {...p}
      className={`min-h-12 rounded-xl bg-brand-700 px-5 font-semibold text-white hover:bg-brand-800 disabled:opacity-50 ${className}`}
    />
  );
}

export function SecondaryButton({ className = '', ...p }: ButtonProps) {
  return (
    <button
      {...p}
      className={`min-h-12 rounded-xl bg-white px-5 font-semibold text-ink ring-1 ring-black/15 hover:bg-brand-50 disabled:opacity-50 ${className}`}
    />
  );
}

export function Panel({ id, title, children, className = '' }: { id?: string; title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={`scroll-mt-20 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5 ${className}`}>
      {title && <h2 className="mb-4 text-lg font-bold">{title}</h2>}
      {children}
    </section>
  );
}

/** The summary confirmation before money moves: Confirm / Go back. */
export function ConfirmDialog({
  title,
  detail,
  confirmLabel = 'Confirm',
  danger,
  pending,
  onConfirm,
  onCancel,
}: {
  title: string;
  detail: string;
  confirmLabel?: string;
  danger?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div ref={useExit(title)} className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 enter-fade" onClick={onCancel}>
      <div role="alertdialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl enter-pop" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-xl font-bold">{title}</h2>
        <p className="mt-2 text-black/70">{detail}</p>
        <div className="mt-6 grid grid-cols-2 gap-2">
          <SecondaryButton onClick={onCancel}>Go back</SecondaryButton>
          <button
            autoFocus
            disabled={pending}
            onClick={onConfirm}
            className={`min-h-12 rounded-xl px-5 font-semibold text-white disabled:opacity-50 ${danger ? 'bg-red-700 hover:bg-red-800' : 'bg-brand-700 hover:bg-brand-800'}`}
          >
            {pending ? 'Saving…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5">
      <p className="text-sm text-black/60">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {hint && <p className="text-xs text-black/50">{hint}</p>}
    </div>
  );
}
