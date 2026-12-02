'use client';
// The order sheet's frame, shared by its summary and its forms.
import { peso } from '@/domain/money';
import type { OrderDetail } from '@/modules/orders';
import { PayBadge } from '@/ui/pay-badge';
import { closeButton, Overlay, showScrollbar } from './counter-ui';
import { statusName } from './order-panel';

export function Due({ due }: { due: number }) {
  return (
    <p className="flex items-baseline justify-between gap-2.5 font-bold text-warning tabular-nums">
      <span>Still due</span>
      <b className="font-display text-[30px] leading-[34px] whitespace-nowrap">{peso(due)}</b>
    </p>
  );
}

/** The sheet itself: the head and the action stay put, the middle scrolls. */
export function Sheet({
  order: o,
  onClose,
  onKey,
  inert,
  foot,
  children,
}: {
  order: OrderDetail;
  onClose: () => void;
  onKey?: (key: string) => void;
  inert?: boolean;
  foot: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Overlay name={`Order ${o.number}`} onClose={onClose} onKey={onKey} inert={inert} className="z-20 flex justify-end">
      <aside className="flex h-full w-[480px] max-w-full flex-col enter-side rounded-l-3xl border-l-2 border-navy bg-white narrow:rounded-none narrow:border-l-0">
        <header className="grid flex-none grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-0.5 px-4 pt-3.5 pb-2.5">
          <div>
            <p className="font-code text-[13px] leading-[18px] font-semibold whitespace-nowrap text-ink-muted">{o.number}</p>
            <h2 className="font-display text-[28px] leading-8 font-semibold wrap-anywhere">{o.customerName}</h2>
            <p className="text-[14px] text-ink-muted tabular-nums">{o.customerPhone}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-soap-100 px-2.5 py-0.5 text-xs leading-[18px] font-bold whitespace-nowrap text-soap-press before:size-1.5 before:rounded-full before:bg-current before:content-['']">
                {statusName[o.status]}
              </span>
              {o.paymentStatus && <PayBadge status={o.paymentStatus} due={o.due} owed />}
            </div>
          </div>
          <button type="button" onClick={onClose} className={closeButton}>
            Close
          </button>
        </header>
        <div onScroll={showScrollbar} className="quiet-scroll grid min-h-0 flex-1 content-start gap-2.5 overflow-y-auto px-4 pt-1 pb-3 enter-swap">
          {children}
        </div>
        <footer className="grid flex-none gap-2.5 border-t-2 border-dashed border-line-strong px-4 pt-2.5 pb-[18px] enter-swap">{foot}</footer>
      </aside>
    </Overlay>
  );
}
