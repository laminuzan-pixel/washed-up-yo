// Step 1: type what the scale says, then tap the service it belongs to.
import { addToTag } from '@/domain/intake';
import { peso } from '@/domain/money';
import { priceOrder, roundUpPeso, type Bracket, type PriceableService } from '@/domain/pricing';
import { heading, Keys, Problem, Readout, ring } from './intake-ui';

export function WeighStep({
  services,
  brackets,
  qty,
  typed,
  hasVoucher,
  error,
  onKey,
  onAdd,
}: {
  services: PriceableService[];
  brackets: Bracket[];
  qty: Record<string, number>;
  typed: string;
  hasVoucher: boolean;
  error?: string;
  onKey: (key: string) => void;
  onAdd: (service: PriceableService) => void;
}) {
  const pieces = services.some((s) => s.unit === 'piece');
  /** The order total if this service is tapped, fee included, so it is safe to say out loud. */
  function totalIfTapped(s: PriceableService) {
    const next = addToTag(qty[s.id] ?? 0, typed, s.unit);
    if (next === null) return null;
    const after = Object.entries({ ...qty, [s.id]: next }).map(([serviceId, quantity]) => ({ serviceId, quantity }));
    return roundUpPeso(priceOrder(services, brackets, after).total);
  }
  return (
    <>
      <h2 className={heading}>What does the scale say?</h2>
      <p className="-mt-2 text-[16px] text-ink-muted">
        Type the {pieces ? 'kilos or pieces' : 'kilos'}, then tap the service. Weigh another bag and it adds up.
      </p>
      <Problem text={error} />
      <div className="grid items-start gap-3.5 wide:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 content-start gap-2.5">
          <Readout dark name={pieces ? 'Kilos or pieces' : 'On the scale'} value={typed || '0'} unit={pieces ? undefined : 'kg'} />
          <Keys onKey={onKey} className="min-h-[68px]" />
        </div>
        <div className="grid min-w-0 gap-3">
          {services.map((s) => {
            const after = totalIfTapped(s);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onAdd(s)}
                className={`${ring} grid min-h-[116px] w-full min-w-0 grid-cols-[minmax(0,1fr)] content-center gap-px rounded-2xl border-2 border-navy bg-white px-3.5 py-2.5 text-left shadow-sticker touch-manipulation active:translate-y-1 active:shadow-none`}
              >
                <b className="text-[21px] leading-6 font-bold">
                  {qty[s.id] ? 'Add to ' : ''}
                  {s.name}
                </b>
                <small className="text-[14px] text-ink-muted">
                  {peso(s.rate).replace(/\.00$/, '')} per {s.unit === 'kg' ? 'kg' : 'pc'}
                </small>
                {after !== null && (
                  <strong className="font-display text-[28px] leading-8 font-semibold text-soap-press tabular-nums">
                    {/* A voucher can be a percent or have a minimum, so its discount isn't known until the bag is added. */}
                    {peso(after)} {hasVoucher ? <span className="text-[16px]">before voucher</span> : 'total'}
                  </strong>
                )}
              </button>
            );
          })}
          {services.length === 0 && <p className="text-ink-muted">No services yet. An owner adds them under Services.</p>}
        </div>
      </div>
    </>
  );
}
