'use client';
// Renders the command contract: success = dark toast (Undo when undoable), warning = amber toast,
// error with field = inline under that field (the caller shows it), error without field = red toast.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { CommandResult } from '@/domain/result';
import { Grow, useExit } from './motion';

type Toast = { id: number; kind: 'success' | 'warning' | 'error'; title: string; detail?: string; onUndo?: () => void; leaving?: boolean };
type ToastInput = Omit<Toast, 'id' | 'leaving'>;

/** `failed` queues a Retry and returns a way to drop it (a fresh attempt of the same save replaces it). */
type Network = { failed: (retry: () => void) => () => void };
const FeedbackContext = createContext<{ toast: (t: ToastInput) => void; network: Network }>({ toast: () => {}, network: { failed: () => () => {} } });

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  // Online only (ADR 0001): no queue. A failed save keeps its form state and its idempotency key; Retry resends it.
  const [offline, setOffline] = useState(false);
  // Every save that didn't reach the server, so Retry resends all of them, not just the last.
  const [retries, setRetries] = useState<{ run: () => void }[]>([]);
  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  const network: Network = {
    failed: useCallback((run: () => void) => {
      const entry = { run };
      setRetries((rs) => [...rs, entry]);
      return () => setRetries((rs) => rs.filter((x) => x !== entry));
    }, []),
  };
  const nextId = useRef(1);
  // A dismissed toast fades and folds its row away (200 ms), so the ones above slide down instead of jumping.
  const dismiss = useCallback((id: number) => {
    setToasts((ts) => ts.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    const wait = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200;
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), wait);
  }, []);
  const banner = useExit('offline');
  const toast = useCallback(
    (t: ToastInput) => {
      const id = nextId.current++;
      setToasts((ts) => [...ts.slice(-2), { ...t, id }]);
      // A toast with Undo stays 10 s; the server's 15 s window leaves slack for a slow connection.
      setTimeout(() => dismiss(id), t.onUndo ? 10_000 : 7_000);
    },
    [dismiss],
  );
  const tone = {
    success: 'bg-ink text-white',
    warning: 'bg-amber-100 text-amber-950 ring-1 ring-amber-300 board:bg-warning-100 board:text-ink board:ring-warning-300',
    error: 'bg-red-700 text-white board:bg-danger',
  };
  return (
    <FeedbackContext.Provider value={{ toast, network }}>
      {(offline || retries.length > 0) && (
        // The counter works offline and says so in its own bar; this one would sit over its order sheet.
        <div ref={banner} role="alert" className={`no-print sticky top-0 z-50 ${retries.length ? '' : 'counter:hidden'} grid grid-rows-[1fr] bg-amber-300 text-amber-950 enter-grow`}>
          <div className="flex min-h-0 flex-wrap items-center gap-3 overflow-clip px-4 py-3">
          <p className="flex-1 font-semibold">
            {offline ? 'You’re offline.' : retries.length > 1 ? `${retries.length} saves didn’t reach the server.` : 'The last save didn’t reach the server.'}{' '}
            <span className="font-normal">What you typed is still on screen{retries.length ? '. Tap Retry when the connection is back.' : '.'}</span>
          </p>
          {retries.length > 0 && (
            <button
              className="min-h-11 rounded-xl bg-amber-950 px-5 font-semibold text-white"
              onClick={() => {
                const rs = retries;
                setRetries([]);
                for (const r of rs) r.run();
              }}
            >
              Retry
            </button>
          )}
          </div>
        </div>
      )}
      {children}
      <div aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center px-4 board:bottom-28 board:narrow:bottom-[184px]">
        {toasts.map((t) => (
          <div
            key={t.id}
            data-leaving={t.leaving || undefined}
            className="grid w-full grid-rows-[1fr] transition-[grid-template-rows,opacity,translate] duration-200 ease-in data-leaving:grid-rows-[0fr] data-leaving:translate-y-2 data-leaving:opacity-0 motion-reduce:transition-none"
          >
          <div className={`flex min-h-0 justify-center pt-2 ${t.leaving ? 'overflow-clip' : ''}`}>
          <div
            role={t.kind === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto enter-toast flex w-full max-w-xl items-center gap-4 rounded-2xl px-5 py-4 shadow-lg board:w-max board:max-w-full board:gap-3 board:px-4 board:py-3 board:text-[15px] board:leading-[22px] board:shadow-[0_8px_16px_#11135c1f,0_24px_48px_-8px_#11135c33] ${tone[t.kind]}`}
          >
            <div className="flex-1">
              <p className="font-semibold">{t.title}</p>
              {t.detail && <p className="text-sm opacity-85 board:text-[15px] board:opacity-100">{t.detail}</p>}
            </div>
            {t.onUndo && (
              <button
                className="min-h-11 rounded-xl px-4 font-semibold text-brand-200 underline-offset-4 hover:underline board:min-h-16 board:min-w-16 board:px-2 board:font-bold board:text-aqua"
                onClick={() => {
                  dismiss(t.id);
                  t.onUndo!();
                }}
              >
                Undo
              </button>
            )}
            <button
              aria-label="Dismiss"
              className={`min-h-11 min-w-11 rounded-xl text-xl opacity-70 board:min-h-16 board:min-w-16 board:text-[15px] board:font-bold board:opacity-100 ${t.kind === 'success' ? 'board:text-aqua' : ''}`}
              onClick={() => dismiss(t.id)}
            >
              <span className="board:hidden">×</span>
              <span className="hidden board:inline">OK</span>
            </button>
          </div>
          </div>
          </div>
        ))}
      </div>
    </FeedbackContext.Provider>
  );
}

export const useToast = () => useContext(FeedbackContext).toast;

export type FieldErrors = Record<string, { title: string; detail?: string }>;

/**
 * Runs a server action that returns a CommandResult. Keeps one idempotency key per attempt, so a double tap
 * or a Retry after a network failure records once; a new key is made only after the save went through.
 */
export function useCommand<I, T>(
  action: (input: I & { idempotencyKey: string }) => Promise<CommandResult<T>>,
  opts: { onUndo?: (data: T) => void; quiet?: boolean } = {},
) {
  const toast = useToast();
  const { network } = useContext(FeedbackContext);
  const key = useRef<string | null>(null);
  const runRef = useRef<(input: I) => Promise<CommandResult<T> | undefined>>(null!);
  // A save left waiting for Retry; a fresh attempt settles it so its caller doesn't wait forever.
  const waiting = useRef<((r: undefined) => void) | null>(null);
  const dropRetry = useRef<(() => void) | null>(null);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  async function run(input: I): Promise<CommandResult<T> | undefined> {
    if (pending) return undefined;
    waiting.current?.(undefined);
    waiting.current = null;
    dropRetry.current?.();
    dropRetry.current = null;
    key.current ??= crypto.randomUUID();
    setPending(true);
    setErrors({});
    try {
      const r = await action({ ...input, idempotencyKey: key.current });
      if (!r) return undefined; // the action redirected
      if (r.kind === 'error' && r.field) setErrors({ [r.field]: { title: r.title, detail: r.detail } });
      else if (r.kind === 'error') toast({ kind: 'error', title: r.title, detail: r.detail });
      else if (r.kind !== 'confirm' && !opts.quiet)
        toast({
          kind: r.kind,
          title: r.title,
          detail: r.detail,
          onUndo: r.kind === 'success' && r.undoable && opts.onUndo ? () => opts.onUndo!(r.data) : undefined,
        });
      if (r.kind === 'success' || r.kind === 'warning') key.current = null;
      return r;
    } catch {
      // The key is kept, so a Retry of a save that did reach the server returns the first result.
      // The caller's await resolves with the retried result, so it carries on (e.g. opens the receipt).
      toast({ kind: 'error', title: 'Couldn’t reach the server', detail: 'Nothing on screen was lost. Tap Retry when the connection is back.' });
      return new Promise((resolve) => {
        waiting.current = resolve;
        dropRetry.current = network.failed(() => {
          waiting.current = null;
          dropRetry.current = null;
          runRef.current(input).then(resolve);
        });
      });
    } finally {
      setPending(false);
    }
  }

  runRef.current = run;
  return { run, pending, errors, setErrors };
}

export function FieldError({ error, id }: { error?: { title: string; detail?: string }; id?: string }) {
  if (!error) return null;
  return (
    <Grow>
      <p id={id} role="alert" className="mt-1.5 text-sm text-red-700">
        <span className="font-semibold">{error.title}.</span> {error.detail}
      </p>
    </Grow>
  );
}
