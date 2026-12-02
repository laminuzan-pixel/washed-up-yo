'use client';
// The reprint page: the slip enlarged, and a bottom bar to pick what to print. Values are the Receipt design's.
import Image from 'next/image';
import { CounterLink as Link } from '../../tablet-client';
import { useState } from 'react';
import logo from '@/ui/washed-up-logo.webp';
import { barButton, choice, choiceOff, choiceOn, primary } from '../../new/intake-ui';
import type { OrderDetail } from '@/modules/orders';
import type { PrintPart } from '@/ui/slip';
import { PrintSlip, PrinterSettings } from '../print-slip';

const PARTS: [PrintPart, string, string][] = [
  ['both', 'Slip and bag tag', 'Print slip and bag tag'],
  ['slip', 'Claim slip', 'Print the claim slip'],
  ['tag', 'Bag tag', 'Print the bag tag'],
];

export function ReceiptView({
  back,
  auto,
  order,
  addOnLabel,
  children,
}: {
  back: { href: string; label: string };
  auto: boolean;
  order: OrderDetail;
  addOnLabel: string;
  children: React.ReactNode;
}) {
  const [part, setPart] = useState<PrintPart>('both');

  return (
    <div className="flex h-[var(--counter-h,100dvh)] flex-col overflow-hidden leading-[normal] print:block print:h-auto print:overflow-visible">
      {/* data-own-bar hides the counter layout's bar. */}
      <header
        data-own-bar
        className="no-print relative z-[2] flex min-h-20 flex-none items-center gap-3.5 border-b-2 border-navy bg-white px-4 py-1.5 shadow-[0_3px_0_var(--color-aqua)] narrow:gap-2 narrow:px-3"
      >
        <Image src={logo} alt="Washed Up Yo" preload sizes="84px" className="h-[52px] w-auto max-w-none flex-none max-[479px]:h-11" />
        <h1 className="font-display text-[24px] font-semibold max-[479px]:hidden">Receipt</h1>
        <div className="ml-auto">
          <PrinterSettings className={`${barButton} border-transparent bg-white`} />
        </div>
        <Link href={back.href} className={`${barButton} border-navy bg-white`}>
          {back.label}
        </Link>
      </header>

      <main className="quiet-scroll flex min-h-0 flex-1 items-start justify-center overflow-y-auto bg-sunken px-4 pt-6 pb-8 narrow:px-3 narrow:pt-5 narrow:pb-7 print:block print:overflow-visible print:bg-white print:p-0!">
        <div data-print={part} className="group/print flex-none rounded border-2 border-navy shadow-sticker print:rounded-none print:border-0 print:shadow-none">
          {children}
        </div>
      </main>

      <footer className="no-print grid flex-none grid-cols-[minmax(0,1fr)_320px] items-center gap-4 border-t-2 border-navy bg-white px-4 pt-2.5 pb-[18px] narrow:grid-cols-[minmax(0,1fr)] narrow:gap-2.5 narrow:px-3 narrow:pb-4">
        <div role="group" aria-label="What to print" className="grid grid-cols-3 gap-2.5">
          {PARTS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={part === key}
              onClick={() => setPart(key)}
              className={`${choice} text-[17px] narrow:text-[14px] narrow:leading-4! ${part === key ? choiceOn : choiceOff}`}
            >
              {label}
            </button>
          ))}
        </div>
        <PrintSlip order={order} addOnLabel={addOnLabel} part={part} auto={auto} label={PARTS.find(([key]) => key === part)![2]} className={primary} />
      </footer>
    </div>
  );
}
