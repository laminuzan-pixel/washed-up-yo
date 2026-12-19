// The bag tag fills in as the order is taken, and doubles as the step navigation.
import { peso } from '@/domain/money';
import { describeLoad, type priceOrder } from '@/domain/pricing';
import { ring } from './intake-ui';

export type Step = 'load' | 'name' | 'pay';

const slot = 'min-w-0 border-2';
const slotTone = (on: boolean) => (on ? 'border-soap bg-soap-100' : 'border-line');
const slotButton = `${ring} grid min-h-16 w-full min-w-0 content-center rounded-[14px] px-3 py-1.5 text-left touch-manipulation`;

export function BagTag({
  step,
  go,
  quote,
  addOnLabel,
  voucher,
  total,
  customer,
  payment,
  bags,
  onRemove,
}: {
  step: Step;
  go: (step: Step) => void;
  quote: ReturnType<typeof priceOrder>;
  addOnLabel: string;
  voucher: { code: string; discount: number } | null;
  total: number;
  customer: string;
  payment: string;
  /** Each bag weighed per service; Remove takes off the last one. */
  bags: Record<string, number[]>;
  onRemove: (serviceId: string) => void;
}) {
  const pieces = quote.lines.filter((l) => l.unit === 'piece').reduce((t, l) => t + l.quantity, 0);
  const load = [quote.kg ? `${quote.kg} kg` : '', pieces ? `${pieces} ${pieces === 1 ? 'pc' : 'pcs'}` : ''].filter(Boolean).join(' + ');
  const row = 'flex justify-between gap-2 border-t border-line px-3 py-2 text-[14px]';
  return (
    <div className="flex min-h-0 min-w-0 rounded-b-3xl bg-navy p-0.5 [clip-path:polygon(36px_0,calc(100%_-_36px)_0,100%_36px,100%_100%,0_100%,0_36px)]">
      <aside
        aria-label="Bag tag"
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 rounded-b-[22px] bg-white px-3.5 pt-3.5 pb-3 [clip-path:polygon(35px_0,calc(100%_-_35px)_0,100%_35px,100%_100%,0_100%,0_35px)]"
      >
        <span aria-hidden="true" className="size-[26px] flex-none self-center rounded-full border-[5px] border-glass bg-aqua-100" />
        <div className="grid min-w-0 content-start gap-2 wide:-m-1 wide:min-h-0 wide:flex-1 wide:overflow-y-auto wide:p-1">
          <div className={`${slot} rounded-2xl ${slotTone(step === 'load')}`}>
            <button type="button" onClick={() => go('load')} aria-current={step === 'load' ? 'step' : undefined} className={slotButton}>
              <SlotText on={step === 'load'} title="1 · Load" value={load || 'Nothing weighed yet'} />
            </button>
            {quote.lines.map((l) => (
              <div key={l.serviceId} className="flex items-center gap-1.5 border-t border-line pl-3 tabular-nums">
                <b className="min-w-0 flex-1 text-[16px] leading-[19px] font-bold">{describeLoad([l])}</b>
                <span className="whitespace-nowrap">{peso(l.amount)}</span>
                <button
                  type="button"
                  onClick={() => onRemove(l.serviceId)}
                  aria-label={(bags[l.serviceId]?.length ?? 0) > 1 ? `Remove the last ${l.serviceName} bag` : `Remove ${l.serviceName}`}
                  className={`${ring} min-h-16 min-w-[72px] px-2 text-[13px] font-bold text-danger touch-manipulation`}
                >
                  {(bags[l.serviceId]?.length ?? 0) > 1 ? `−${bags[l.serviceId].at(-1)} ${l.unit === 'kg' ? 'kg' : bags[l.serviceId].at(-1) === 1 ? 'pc' : 'pcs'}` : 'Remove'}
                </button>
              </div>
            ))}
            {quote.lines.length > 0 && (
              <p className={`${row} text-ink-muted`}>
                <span>
                  {addOnLabel} ({quote.kg} kg)
                </span>
                <span>{peso(quote.addOnFee)}</span>
              </p>
            )}
            {voucher && voucher.discount > 0 && (
              <p className={`${row} text-success`}>
                <span>Voucher {voucher.code}</span>
                <span>−{peso(voucher.discount)}</span>
              </p>
            )}
            {total > quote.total - (voucher?.discount ?? 0) && (
              <p className={`${row} text-ink-muted`}>
                <span>Rounded up</span>
                <span>+{peso(total - (quote.total - (voucher?.discount ?? 0)))}</span>
              </p>
            )}
          </div>
          <button type="button" onClick={() => go('name')} aria-current={step === 'name' ? 'step' : undefined} className={`${slot} ${slotTone(step === 'name')} ${slotButton}`}>
            <SlotText on={step === 'name'} title="2 · Customer" value={customer} />
          </button>
          <button type="button" onClick={() => go('pay')} aria-current={step === 'pay' ? 'step' : undefined} className={`${slot} ${slotTone(step === 'pay')} ${slotButton}`}>
            <SlotText on={step === 'pay'} title="3 · Payment" value={payment} />
          </button>
        </div>
        <p aria-live="polite" className="flex flex-none flex-wrap items-baseline justify-between gap-x-2.5 border-t-2 border-dashed border-line-strong pt-2">
          <span className="font-bold">Total</span>
          <b className="font-display text-[36px] leading-[42px] font-bold whitespace-nowrap tabular-nums">{peso(total)}</b>
        </p>
      </aside>
    </div>
  );
}

function SlotText({ on, title, value }: { on: boolean; title: string; value: string }) {
  return (
    <>
      <small className={`text-[12px] font-bold tracking-[.06em] uppercase ${on ? 'text-soap-press' : 'text-ink-muted'}`}>{title}</small>
      <b className="text-[19px] leading-[23px] font-bold wrap-anywhere">{value}</b>
    </>
  );
}
