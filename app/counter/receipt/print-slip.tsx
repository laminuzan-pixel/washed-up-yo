'use client';
// The slip's Print button and this tablet's printer settings. The printing itself is in src/ui/printer.ts.
import { useEffect, useState } from 'react';
import type { Paper } from '@/ui/escpos';
import type { OrderDetail } from '@/modules/orders';
import { DEFAULTS, loadSettings, METHODS, type Method, PrintError, printSlip, saveSettings } from '@/ui/printer';
import { slipEscpos, type PrintPart } from '@/ui/slip';
import { ring } from '../new/intake-ui';

/** Prints the slip by this tablet's method. `auto` prints once on open (after saving an order). */
export function PrintSlip({
  order,
  addOnLabel,
  part = 'both',
  auto = false,
  label,
  className,
}: {
  order: OrderDetail;
  addOnLabel: string;
  part?: PrintPart;
  auto?: boolean;
  label: string;
  className: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function print() {
    setError('');
    setBusy(true);
    try {
      await printSlip((paper) => slipEscpos(order, addOnLabel, part, paper));
    } catch (e) {
      setError(e instanceof PrintError ? e.message : 'Couldn’t print. Try again.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!auto) return;
    void print();
    // Printed once: a reload or coming back to this screen mustn't print it again.
    const url = new URL(window.location.href);
    url.searchParams.delete('print');
    window.history.replaceState(window.history.state, '', url);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on open
  }, [auto]);

  return (
    <div className="grid gap-2">
      <button type="button" onClick={print} disabled={busy} aria-busy={busy} className={className}>
        {busy ? 'Printing…' : label}
      </button>
      {error && (
        <p role="alert" className="rounded-xl bg-danger-100 px-3.5 py-2.5 text-[15px] leading-5 font-bold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const field = `${ring} min-h-12 rounded-xl border-2 border-navy bg-white px-3 text-[16px] font-normal`;

/** How this tablet prints: the print dialog, a Bluetooth thermal printer, or the RawBT app. Saved on the tablet. */
export function PrinterSettings({ className }: { className: string }) {
  const [settings, setSettings] = useState(DEFAULTS); // defaults first, so server and client render the same
  useEffect(() => setSettings(loadSettings()), []);

  function change(next: Partial<typeof settings>) {
    const v = { ...settings, ...next };
    setSettings(v);
    saveSettings(v);
  }

  return (
    <details className="relative">
      <summary className={`${className} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>Printer settings</summary>
      <div className="absolute top-[calc(100%+8px)] right-0 z-10 grid w-[min(300px,calc(100vw-32px))] gap-3 rounded-xl border-2 border-navy bg-white p-4 shadow-sticker">
        <label className="grid gap-1 text-[15px] font-bold">
          Print with
          <select className={field} value={settings.method} onChange={(e) => change({ method: e.currentTarget.value as Method })}>
            {Object.entries(METHODS).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {/* The print dialog's slip is 58 mm whatever the paper: the printer's own settings pick the page there. */}
        {settings.method !== 'browser' && (
          <label className="grid gap-1 text-[15px] font-bold">
            Paper
            <select className={field} value={settings.paper} onChange={(e) => change({ paper: e.currentTarget.value as Paper })}>
              <option value="58">58 mm</option>
              <option value="80">80 mm</option>
            </select>
          </label>
        )}
        <p className="text-[14px] text-ink-muted">Saved on this tablet only.</p>
      </div>
    </details>
  );
}
