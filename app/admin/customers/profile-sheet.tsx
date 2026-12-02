'use client';
// Phone: the picked customer's profile slides up as a bottom sheet over the list (drag the handle down or tap outside to close).
// Desktop: display: contents, so the profile stays the right-hand panel.
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

const OUT_MS = 220;

export function ProfileSheet({ open, closeHref, children }: { open: boolean; closeHref: string; children: React.ReactNode }) {
  const router = useRouter();
  const [phone, setPhone] = useState(false);
  const [closing, setClosing] = useState(false);
  const [drag, setDrag] = useState<{ from: number; y: number } | null>(null);
  const [settle, setSettle] = useState(0); // where a released drag springs back from
  const leaving = useRef(false);
  const xRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const m = matchMedia('(max-width: 1023px)');
    const sync = () => setPhone(m.matches);
    sync();
    m.addEventListener('change', sync);
    return () => m.removeEventListener('change', sync);
  }, []);

  // A fresh open (or the page closing it) starts from a clean slate.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    setClosing(false);
    setDrag(null);
    setSettle(0);
    leaving.current = false;
  }

  const close = () => {
    if (leaving.current) return;
    leaving.current = true;
    setClosing(true);
    const wait = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : OUT_MS;
    setTimeout(() => router.push(closeHref, { scroll: false }), wait);
  };
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  const sheet = phone && open;
  useEffect(() => {
    if (!sheet) return;
    xRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);

  const offset = drag ? drag.y : settle;
  const motion = closing
    ? 'motion-safe:animate-[sheet-down_.22s_ease-in_forwards]'
    : `motion-safe:animate-[sheet-up_.32s_cubic-bezier(.2,.8,.2,1)] ${drag ? '' : 'transition-transform duration-200 ease-out'}`;

  return (
    <>
      {open && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close profile"
          onClick={close}
          className={`fixed inset-0 z-30 bg-navy/45 lg:hidden ${closing ? 'motion-safe:animate-[fade-out_.22s_ease-in_forwards]' : 'motion-safe:animate-[fade-in_.2s_ease-out]'}`}
        />
      )}
      <div
        role={sheet ? 'dialog' : undefined}
        aria-modal={sheet || undefined}
        aria-labelledby={sheet ? 'prof-h' : undefined}
        style={offset ? { transform: `translateY(${offset}px)` } : undefined}
        className={`lg:contents ${
          open
            ? `fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-40 max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-[28px] bg-white shadow-[0_-2px_0_var(--color-navy)] ${motion}`
            : 'max-lg:hidden'
        }`}
      >
        {open && (
          <div
            className="sticky top-0 z-[2] flex h-11 cursor-grab touch-none justify-center bg-white pt-2.5 lg:hidden"
            onPointerDown={(e) => {
              setDrag({ from: e.clientY, y: 0 });
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => drag && setDrag({ ...drag, y: Math.max(0, e.clientY - drag.from) })}
            onPointerUp={() => {
              if (drag && drag.y > 80) {
                setSettle(drag.y);
                close();
              } else setSettle(0);
              setDrag(null);
            }}
            onPointerCancel={() => {
              setDrag(null);
              setSettle(0);
            }}
          >
            <span className="h-[5px] w-11 rounded-full bg-line-strong" aria-hidden="true" />
            <button
              ref={xRef}
              type="button"
              aria-label="Close profile"
              onClick={close}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute top-1 right-2 grid size-10 place-items-center rounded-full text-ink-muted hover:bg-soap-100"
            >
              <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        )}
        {children}
      </div>
    </>
  );
}
