'use client';
// The counter runs on the tablet's own copy of the data (PGlite in IndexedDB) and syncs with the shop in the background,
// so it keeps working without internet. Screens read the copy through useLocal and move with go(), which never asks the
// server for anything.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Db } from '@/db/types';
import type { CommandResult } from '@/domain/result';
import type { SyncRequest, SyncResponse } from '@/modules/sync';
import type { Tablet, TabletCommand } from '@/offline/tablet';

// ── The tablet ────────────────────────────────────────────────────────────
let opening: Promise<Tablet> | null = null;

/** Opens the tablet's copy once per page; it lives in IndexedDB, so it survives reloads and power cuts. */
export function tablet(): Promise<Tablet> {
  opening ??= (async () => {
    const [{ PGlite }, { drizzle }, schema, { createTablet, prepareLocal }] = await Promise.all([
      import('@electric-sql/pglite'),
      import('drizzle-orm/pglite'),
      import('@/db/schema'),
      import('@/offline/tablet'),
    ]);
    await holdCounter();
    const client = new PGlite('idb://wuy-counter');
    await client.waitReady;
    const db = drizzle(client, { schema }) as unknown as Db;
    await prepareLocal(db);
    return createTablet(db, { now: () => new Date(), send });
  })();
  return opening;
}

/** Told when this window starts and stops waiting for another window to close the counter. */
const blocked = new Set<(waiting: boolean) => void>();

/**
 * Waits until no other window (the installed app, a browser tab) has the counter open. Each window keeps the copy in
 * memory and writes all of it back to IndexedDB, so two at once would erase each other's unsynced work.
 * shortcut: no guard where Web Locks are missing (plain http, not the shop tablet); add one if the counter runs there.
 */
async function holdCounter() {
  if (!navigator.locks) return;
  const { held } = await navigator.locks.query();
  if (held?.some((l) => l.name === 'wuy-counter')) blocked.forEach((l) => l(true));
  // Kept until this window closes, which hands the counter to a window waiting for it.
  await new Promise<void>((got) => void navigator.locks.request('wuy-counter', () => (got(), new Promise<never>(() => {}))));
  blocked.forEach((l) => l(false));
}

/** Thrown when the shop says this browser is no longer the shop device. */
export class Disconnected extends Error {}

/** Wi-Fi that's connected with no internet behind it can hang a request for minutes; give up and count it as offline. */
const SEND_TIMEOUT_MS = 60_000;

async function send(req: SyncRequest): Promise<SyncResponse> {
  const r = await fetch('/api/counter/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(req),
    cache: 'no-store',
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  if (r.status === 401) throw new Disconnected('This tablet was disconnected');
  if (!r.ok) throw new Error(`The shop answered ${r.status}`);
  return r.json();
}

// Anything that changed the copy tells the screens to read it again.
const listeners = new Set<() => void>();
export const changed = () => listeners.forEach((l) => l());

let syncSoon: ReturnType<typeof setTimeout> | undefined;
/** Syncs a moment after the last change, so a burst of taps goes up in one request. */
const scheduleSync = () => {
  clearTimeout(syncSoon);
  syncSoon = setTimeout(() => void syncNow(), 1500);
};

type SyncResult = Awaited<ReturnType<Tablet['sync']>>;
// Every sync's outcome, whoever started it, so the offline bar is never behind.
const results = new Set<(r: SyncResult) => void>();

export async function syncNow(opts?: { download?: boolean }) {
  const r = await (await tablet()).sync(opts);
  results.forEach((l) => l(r));
  changed();
  return r;
}

/** Runs a counter command on the tablet's copy; it reaches the shop on the next sync. */
export async function runLocal<T = unknown>(command: TabletCommand, input: object): Promise<CommandResult<T>> {
  const r = await (await tablet()).run(command, input as Record<string, unknown>).catch((e) => {
    // The screen shows a generic message; the console keeps what actually broke.
    console.error(`Counter command ${command} failed`, e);
    throw e;
  });
  changed();
  if (r.kind === 'success' || r.kind === 'warning') scheduleSync();
  return r as CommandResult<T>;
}

/** Runs a command that needs the latest figures on the shop itself; without internet it says so. */
export async function runOnline<T = unknown>(command: string, input: object): Promise<CommandResult<T>> {
  const r = await (await tablet()).online(command, input as Record<string, unknown>);
  changed();
  return r as CommandResult<T>;
}

// ── Screens ───────────────────────────────────────────────────────────────
export type TabletStatus = Awaited<ReturnType<Tablet['status']>> & { online: boolean | null; disconnected: boolean; syncing: boolean };

const StatusContext = createContext<{ status: TabletStatus | null; sync: () => void; elsewhere: boolean }>({ status: null, sync: () => {}, elsewhere: false });
export const useTabletStatus = () => useContext(StatusContext);

/** How often the tablet considers a check-in; it skips the ones idle() says aren't needed. */
const EVERY_MS = 60_000;

/** Keeps the copy in sync: at start, every 15 minutes while the shop is open (every minute while work waits), when the connection comes back, and after every change. */
export function TabletProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Awaited<ReturnType<Tablet['status']>> | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [elsewhere, setElsewhere] = useState(false);

  const refresh = useCallback(async () => setStatus(await (await tablet()).status()), []);

  /** Staff tapping Sync now (or the connection coming back) also wants the shop's latest data. */
  const sync = useCallback(async () => {
    setSyncing(true);
    await syncNow({ download: true });
    setSyncing(false);
  }, []);

  useEffect(() => {
    const heard = (r: SyncResult) => {
      setOnline(r.ok);
      setDisconnected(!r.ok && r.error === 'This tablet was disconnected');
    };
    const offline = () => setOnline(false);
    // Skipped after hours and between the 15-minute check-ins, so the shop’s database can sleep; a change or Sync now still syncs.
    const tick = async () => {
      if (!(await (await tablet()).idle())) void syncNow();
    };
    listeners.add(refresh);
    results.add(heard);
    blocked.add(setElsewhere);
    void refresh().then(sync);
    const timer = setInterval(tick, EVERY_MS);
    window.addEventListener('online', sync);
    window.addEventListener('offline', offline);
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      void navigator.serviceWorker.register('/sw.js', { scope: '/' });
      // Once the copy is open (PGlite's files have loaded), the worker keeps what loaded before it took over.
      void Promise.all([navigator.serviceWorker.ready, tablet()]).then(([sw]) => sw.active?.postMessage({ keep: performance.getEntriesByType('resource').map((e) => e.name) }));
    }
    // Days of offline work live in IndexedDB; ask the browser never to clear it to make room.
    void navigator.storage?.persist?.();
    return () => {
      listeners.delete(refresh);
      results.delete(heard);
      blocked.delete(setElsewhere);
      clearInterval(timer);
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', offline);
    };
  }, [refresh, sync]);

  return <StatusContext.Provider value={{ status: status && { ...status, online, disconnected, syncing }, sync, elsewhere }}>{children}</StatusContext.Provider>;
}

/**
 * Reads the tablet's copy, again after every change. `null` while the first read runs.
 * shortcut: every screen re-reads on any change; fine at one shop's size, narrow it by table if screens get slow.
 */
export function useLocal<T>(load: (db: Db) => Promise<T>, deps: unknown[]): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    const read = async () => {
      try {
        const v = await load((await tablet()).db);
        if (live) setValue(v);
      } catch (e) {
        // Thrown during render, so the counter's error screen shows instead of a blank one.
        if (live)
          setValue(() => {
            throw e;
          });
      }
    };
    void read();
    listeners.add(read);
    return () => {
      live = false;
      listeners.delete(read);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

/** Moves between counter screens without the server: the URL changes and useSearchParams follows. */
export function go(href: string, { replace = false, scroll = true } = {}) {
  window.history[replace ? 'replaceState' : 'pushState'](null, '', href);
  if (scroll) window.scrollTo({ top: 0 });
}

/** A link between counter screens. Links anywhere else (the owner pages) load normally. */
export function CounterLink({ href, children, scroll = true, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; scroll?: boolean }) {
  return (
    <a
      href={href}
      {...rest}
      onClick={(e) => {
        rest.onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || !href.startsWith('/counter')) return;
        e.preventDefault();
        go(href, { scroll });
      }}
    >
      {children}
    </a>
  );
}
