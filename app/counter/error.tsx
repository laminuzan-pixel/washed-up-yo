'use client';
// A counter screen that couldn't read the tablet's copy (say, an update reached the tablet before its data did).
// Syncing rebuilds the copy when there is internet; reloading starts the screen again.
import { useEffect, useState } from 'react';
import { syncNow } from './tablet-client';

export default function CounterError({ error }: { error: unknown }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => console.error(error), [error]);
  return (
    <main className="grid min-h-dvh content-center justify-items-center gap-4 p-6 text-center">
      <h1 className="font-display text-[30px] font-semibold">This screen couldn’t load</h1>
      <p className="max-w-md text-ink-muted">Nothing saved on the tablet was lost. Syncing usually fixes it; it needs internet if the tablet was just updated.</p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await syncNow({ download: true });
          window.location.reload();
        }}
        className="min-h-12 rounded-xl border-2 border-navy bg-white px-5 font-bold disabled:opacity-60"
      >
        {busy ? 'Syncing…' : 'Sync and try again'}
      </button>
    </main>
  );
}
