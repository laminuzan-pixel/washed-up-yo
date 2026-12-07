'use client';
// What the board, the order sheet and the counter's dialogs share. Values are the Counter design's.
import { useEffect, useRef, useState } from 'react';
import type { FieldErrors } from '@/ui/feedback';
import { useExit } from '@/ui/motion';
import { button, heading, Keys, Problem, secondary } from './new/intake-ui';

const press = 'active:translate-y-0.5 active:shadow-none';
const lift = 'active:translate-y-1 active:bg-soap-press active:shadow-none';

/** A 16px button. The caller adds the side padding and the text colour. */
export const small = `${button} min-h-16 gap-2 border-navy bg-white text-[16px] leading-[1.2] hover:bg-soap-100 ${press}`;
export const closeButton = `${small} px-3 text-ink`;
export const fixButton = `${small} text-soap shadow-sticker-sm`;
export const barItem = `${button} min-h-16 gap-2 border-navy px-5 text-[18px] leading-[1.2] whitespace-nowrap narrow:px-1 narrow:text-[14px] narrow:whitespace-normal ${press}`;
export const newOrder = `${button} min-h-[72px] gap-2 border-navy bg-soap px-5 text-[22px] leading-[1.2] whitespace-nowrap text-white shadow-sticker narrow:col-span-full narrow:row-start-1 narrow:px-1 narrow:whitespace-normal ${lift}`;
export const scrim = 'fixed inset-0 bg-navy/40 leading-[normal] text-ink outline-none';

const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();

/** Shows a `quiet-scroll` area's bar until 0.8 s after it last moved. */
export function showScrollbar(e: React.UIEvent<HTMLElement>) {
  const el = e.currentTarget;
  el.dataset.scrolling = '';
  clearTimeout(timers.get(el));
  timers.set(el, setTimeout(() => delete el.dataset.scrolling, 800));
}

const UNSETTLED = Symbol('unsettled');

/** False for a moment after `view` changes, so the second half of a double tap can't press what just appeared under it. */
export function useSettled(view: unknown) {
  const [settled, setSettled] = useState<unknown>(UNSETTLED);
  useEffect(() => {
    const t = setTimeout(() => setSettled(() => view), 400);
    return () => clearTimeout(t);
  }, [view]);
  return settled === view;
}

/** Props of a button that waits for `settled`. Not `disabled`, which would flash it faded. */
export const whenSettled = (settled: boolean, onClick: () => void) => ({ 'aria-disabled': !settled || undefined, onClick: () => settled && onClick() });

/**
 * A layer over the board. Not a modal <dialog>: that would hide the toasts and the offline Retry under it.
 * The caller makes what is behind it inert.
 */
export function Overlay({
  name,
  role = 'dialog',
  className,
  onClose,
  onKey,
  inert,
  exitKey,
  children,
}: {
  name: string;
  /** Overlays sharing it swap in place instead of one sliding out while the other slides in. */
  exitKey?: string;
  role?: 'dialog' | 'alertdialog';
  className: string;
  onClose: () => void;
  /** A keypad key typed on a keyboard. */
  onKey?: (key: string) => void;
  inert?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const settled = useSettled('open');
  const downOnScrim = useRef(false);
  const exit = useExit(exitKey ?? name, ref);
  useEffect(() => {
    opener.current ??= document.activeElement;
    return () => {
      // After the board stops being inert, or the focus would be refused.
      setTimeout(() => {
        if (!ref.current && opener.current?.isConnected) (opener.current as HTMLElement).focus?.();
      });
    };
  }, []);
  // A button that was pressed can disappear with its view, and Escape and typing would go with it.
  useEffect(() => {
    if (!inert && !ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true });
  });

  function keyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') return onClose();
    if (!onKey || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest('input')) return;
    if (/^[\d.]$/.test(e.key)) onKey(e.key);
    else if (e.key === 'Backspace') onKey('del');
  }

  return (
    <div
      ref={exit}
      tabIndex={-1}
      role={role}
      aria-modal="true"
      aria-label={name}
      inert={inert}
      onKeyDown={keyDown}
      onPointerDown={(e) => {
        // Selecting text can end on the scrim, and so can a double tap's second half: neither is a tap to close.
        downOnScrim.current = settled && e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (downOnScrim.current && e.target === e.currentTarget) onClose();
      }}
      className={`${scrim} enter-fade ${className}`}
    >
      {children}
    </div>
  );
}

/** Expense and Close cash: the head and foot stay put, the middle scrolls. Full screen on a phone. */
export function Dialog({
  name,
  title,
  narrowBox,
  onClose,
  onKey,
  inert,
  foot,
  children,
}: {
  name: string;
  title: string;
  narrowBox?: boolean;
  onClose: () => void;
  onKey?: (key: string) => void;
  inert?: boolean;
  foot: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Overlay name={name} onClose={onClose} onKey={onKey} inert={inert} className="z-40 flex items-center justify-center p-4 narrow:p-0">
      <section
        className={`flex max-h-full w-full flex-col overflow-hidden rounded-3xl border-2 border-navy bg-white enter-pop narrow:enter-rise narrow:h-full narrow:max-w-none narrow:rounded-none narrow:border-0 ${narrowBox ? 'max-w-[480px]' : 'max-w-[940px]'}`}
      >
        <header className="flex flex-none items-center justify-between gap-3 px-[18px] pt-3 pb-2">
          <h2 className={heading}>{title}</h2>
          <button type="button" onClick={onClose} className={closeButton}>
            Close
          </button>
        </header>
        <div onScroll={showScrollbar} className="quiet-scroll grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-[18px] pt-1.5 pb-3.5">
          {children}
        </div>
        <footer className="grid flex-none gap-2.5 border-t-2 border-dashed border-line-strong px-[18px] pt-2.5 pb-4">{foot}</footer>
      </section>
    </Overlay>
  );
}

/** The summary before money moves: Go back / Confirm. */
export function Confirm({
  title,
  detail,
  go,
  danger,
  pending,
  onConfirm,
  onCancel,
}: {
  title: string;
  detail: string;
  go: string;
  danger?: boolean;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const settled = useSettled(title);
  return (
    <Overlay name={title} role="alertdialog" onClose={onCancel} className="z-50 flex items-center justify-center p-4">
      <section className="flex max-h-full w-full max-w-[480px] flex-col gap-2.5 overflow-hidden rounded-3xl border-2 border-navy bg-white p-[22px] enter-pop">
        <h2 className={heading}>{title}</h2>
        <p className={note}>{detail}</p>
        <div className="mt-2.5 grid grid-cols-2 gap-3">
          <button type="button" onClick={onCancel} className={`${secondary} min-h-[72px]! px-2.5!`}>
            Go back
          </button>
          <button
            type="button"
            disabled={pending}
            {...whenSettled(settled, onConfirm)}
            className={`${button} min-h-[72px] gap-2 border-navy px-2.5 text-[18px] leading-[1.2] text-white shadow-sticker ${danger ? `bg-danger hover:brightness-[.88] ${press}` : `bg-soap hover:bg-brand-800 ${lift}`}`}
          >
            {pending ? 'Saving…' : go}
          </button>
        </div>
      </section>
    </Overlay>
  );
}

export const note = 'text-[15px] leading-5 text-ink-muted';

/** The number above a keypad, and the keypad. */
export function AmountPad({ name, value, compact, onKey }: { name: string; value: string; compact?: boolean; onKey: (key: string) => void }) {
  return (
    <>
      <p aria-live="polite" className={`flex flex-wrap items-baseline justify-between gap-x-2.5 rounded-2xl border-2 border-navy bg-white ${compact ? 'min-h-16 px-3.5 py-1' : 'min-h-[76px] px-4 py-2'}`}>
        <span className="self-center text-[16px] font-bold text-ink-muted">{name}</span>
        <span className={`ml-auto font-display font-bold whitespace-nowrap tabular-nums ${compact ? 'text-[36px] leading-[44px]' : 'text-[44px] leading-[52px]'}`}>{value}</span>
      </p>
      <Keys onKey={onKey} className="min-h-16" />
    </>
  );
}

/** Every field error of a command, so none can fail silently. */
export function Problems({ errors }: { errors: FieldErrors }) {
  const box = useRef<HTMLDivElement>(null);
  const shown = Object.values(errors).map((e) => e.title).join('|');
  // A message below the fold of a scrolling sheet would make Save look like it did nothing.
  useEffect(() => {
    if (shown) box.current?.firstElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [shown]);
  return (
    <div ref={box} className="contents">
      {Object.entries(errors).map(([field, e]) => (
        <Problem key={field} text={[e.title, e.detail].filter(Boolean).join('. ')} />
      ))}
    </div>
  );
}
