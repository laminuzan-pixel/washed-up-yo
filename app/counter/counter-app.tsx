'use client';
// The counter app: keeps the tablet's copy in sync, says how that is going, and shows the screen the URL asks for.
import { Suspense, useEffect, useState } from 'react';
import { manilaDateTime } from '@/domain/time';
import { BoardSkeleton } from './counter-board';
import { CounterScreens, ScreenSkeleton } from './screens';
import { TabletProvider, useTabletStatus } from './tablet-client';

const DAY_MS = 86_400_000;
const FEW_NUMBERS = 100;

export function CounterApp({ view }: { view?: string }) {
  return (
    <TabletProvider>
      <Gate view={view} />
    </TabletProvider>
  );
}

function Gate({ view }: { view?: string }) {
  const { status, sync, elsewhere } = useTabletStatus();
  // Two windows on one copy would erase each other's work, so this one waits and opens once the other closes.
  if (elsewhere)
    return (
      <main className="grid min-h-dvh content-center justify-items-center gap-4 p-6 text-center">
        <h1 className="font-display text-[30px] font-semibold">The counter is open in another window</h1>
        <p className="max-w-md text-ink-muted">Close it there and the counter opens here. Nothing saved on the tablet was lost.</p>
      </main>
    );
  // Opening the tablet's copy takes a moment (longer on a cold start): show the screen's shape, not a blank page.
  if (!status)
    return <ScreenSkeleton view={view} />;
  // An update reached the tablet before the data shaped for it: the counter waits for one sync rather than misread its copy.
  const built = process.env.NEXT_PUBLIC_SCHEMA_HASH;
  if (status.ready && built && status.schemaHash !== built)
    return (
      <main className="grid min-h-dvh content-center justify-items-center gap-4 p-6 text-center">
        <h1 className="font-display text-[30px] font-semibold">Updating the shop tablet</h1>
        <p className="max-w-md text-ink-muted">
          {status.syncing || status.online === null
            ? 'Getting the shop’s data in the new format…'
            : 'It needs internet once to finish the update. Nothing saved on the tablet was lost.'}
        </p>
        {!status.syncing && (
          <button type="button" onClick={sync} className="min-h-12 rounded-xl border-2 border-navy bg-white px-5 font-bold">
            Try again
          </button>
        )}
      </main>
    );
  if (!status.ready)
    return (
      <main className="grid min-h-dvh content-center justify-items-center gap-4 p-6 text-center">
        <h1 className="font-display text-[30px] font-semibold">Setting up the shop tablet</h1>
        <p className="max-w-md text-ink-muted">
          {status.disconnected
            ? 'This tablet was disconnected from the shop. An owner can set it up again under Setup, Shop device.'
            : status.syncing || status.online === null
              ? 'Downloading the shop’s orders, customers and prices…'
              : 'It needs internet once to download the shop’s data. After that it works offline too.'}
        </p>
        {!status.syncing && !status.disconnected && (
          <button type="button" onClick={sync} className="min-h-12 rounded-xl border-2 border-navy bg-white px-5 font-bold">
            Try again
          </button>
        )}
      </main>
    );
  // The screens fill what the sync bar leaves: they size themselves by --counter-h instead of the whole viewport.
  return (
    // data-waiting tells end-to-end tests when the tablet has handed everything to the shop.
    <div data-counter data-waiting={status.waiting} className="flex h-dvh flex-col print:block print:h-auto">
      <SyncBar />
      <div className="min-h-0 flex-1 overflow-y-auto [--counter-h:100%] print:overflow-visible">
        <Suspense fallback={<BoardSkeleton />}>
          <CounterScreens />
        </Suspense>
      </div>
    </div>
  );
}

/**
 * Says whether the tablet is reaching the shop, only when there is something to say: offline, work waiting to sync,
 * data older than a day, order numbers running low, this tablet disconnected, or its storage not protected.
 */
function SyncBar() {
  const { status: s, sync } = useTabletStatus();
  const [kept, setKept] = useState(true);
  // Asked again for its answer (the browser gives the same one): refused, it may clear unsynced work when space runs low.
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') void navigator.storage?.persist?.().then(setKept);
  }, []);
  if (!s) return null;
  const stale = !s.lastSyncAt || Date.now() - s.lastSyncAt.getTime() > DAY_MS;
  const fewNumbers = s.numbersLeft < FEW_NUMBERS;
  if (!s.disconnected && s.online !== false && !s.waiting && !stale && !fewNumbers && kept) return null;
  const parts = [
    s.disconnected ? 'This tablet was disconnected from the shop. Ask an owner to set it up again.' : s.online === false ? 'Offline. Everything still works and is saved on this tablet.' : null,
    s.waiting ? `${s.waiting} change${s.waiting === 1 ? '' : 's'} waiting to sync.` : null,
    stale ? `Last synced ${s.lastSyncAt ? manilaDateTime(s.lastSyncAt) : 'never'}. Prices and vouchers may be out of date.` : null,
    fewNumbers ? `Only ${s.numbersLeft} order numbers left. Sync soon.` : null,
    kept ? null : 'This browser may clear work saved on the tablet if storage runs low. Open the counter from its home-screen icon, and sync often.',
  ].filter(Boolean);
  return (
    <div role="status" className={`no-print flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-1.5 text-[15px] font-semibold ${s.online === false || s.disconnected ? 'bg-warning-300' : 'bg-warning-100'}`}>
      <p className="m-0 min-w-0 flex-1">{parts.join(' ')}</p>
      {!s.disconnected && (
        <button type="button" onClick={sync} disabled={s.syncing} className="min-h-10 flex-none rounded-xl border-2 border-navy bg-white px-4 font-bold disabled:opacity-60">
          {s.syncing ? 'Syncing…' : 'Sync now'}
        </button>
      )}
    </div>
  );
}
