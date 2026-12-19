import type { OrderDetail } from '@/modules/orders';
import { slipText } from '@/ui/slip';

const row = 'flex justify-between gap-[2mm] [&>span:last-child]:whitespace-nowrap';
const rule = 'my-[1.5mm] border-0 border-t border-dashed border-black';
// The part left out fades on screen and stays off the paper.
const claimPart = 'transition-opacity duration-150 group-data-[print=tag]/print:opacity-[.22] print:group-data-[print=tag]/print:hidden';
const tagPart = 'transition-opacity duration-150 group-data-[print=slip]/print:opacity-[.22] print:group-data-[print=slip]/print:hidden';

/**
 * The 58 mm strip: the customer's claim slip, a cut line, then a bag tag to tape to the bag.
 * Its wording lives in slipText (src/ui/slip.ts), shared with the thermal printer's copy (slipEscpos): change both together.
 * `preview` is the reprint page's copy: enlarged on screen only (a 58 mm page is phone-narrow too), with a note beside each part.
 */
export function ReceiptSlip({ order: o, addOnLabel, preview }: { order: OrderDetail; addOnLabel: string; preview?: boolean }) {
  const t = slipText(o, addOnLabel);
  const note = (text: string) =>
    preview && (
      <span
        aria-hidden="true"
        className="absolute top-0 right-[calc(100%+20px)] hidden w-[140px] border-r-[3px] border-aqua px-2 py-1 text-right font-sans text-[12px] leading-[15px] font-bold text-ink wide:block print:hidden"
      >
        {text}
      </span>
    );
  return (
    <>
      <style>{`@page { size: 58mm auto; margin: 2mm; } @media print { body { background: white; } }`}</style>
      <article
        aria-label={`Receipt ${o.number}`}
        className={`w-[58mm] bg-white px-[2mm] pt-[3mm] pb-[4mm] font-code text-[11px] leading-[1.4] text-black [overflow-wrap:anywhere] print:w-[54mm] print:p-0 ${preview ? '[@media_screen]:[zoom:1.2] [@media_screen_and_(width<900px)]:[zoom:1.3]' : 'mx-auto'}`}
      >
        <div className={`relative ${claimPart}`}>
          {note('For the customer: they show it at pickup')}
          <p className="text-center text-[13px] font-bold tracking-[.08em]">{t.shop}</p>
          <p className="text-center">{t.heading}</p>
          <p className="my-[1mm] text-center text-[20px] leading-[1.2] font-bold">{o.number}</p>
          <hr className={rule} />
          <p className="font-bold">{o.customerName}</p>
          {o.customerPhone && <p>{o.customerPhone}</p>}
          <hr className={rule} />
          {t.lines.map((l) => (
            <p key={l.id} className={row}>
              <span>{l.name}</span>
              <span>{l.amount}</span>
            </p>
          ))}
          <Row className={row} pair={t.addOn} />
          {t.voucher && <Row className={row} pair={t.voucher} />}
          {t.roundUp && <Row className={row} pair={t.roundUp} />}
          <Row className={`${row} text-[13px] font-bold`} pair={t.total} />
          {t.paid && <Row className={row} pair={t.paid} />}
          <Row className={`${row} mt-[1mm] bg-black px-[1.2mm] py-[.8mm] font-bold text-white [print-color-adjust:exact]`} pair={t.band} />
          <hr className={rule} />
          <p>{t.taken}</p>
          <p className="mt-[2.5mm] text-center">{t.footer}</p>
        </div>
        <p aria-hidden="true" className={`-mx-[2mm] my-[3mm] flex items-center gap-[1.5mm] border-t border-dashed border-black pt-[.6mm] text-[10px] print:group-data-[print=slip]/print:hidden print:group-data-[print=tag]/print:hidden`}>
          <span className="-mt-[2.6mm] bg-white px-[1mm] text-[13px]">✂</span>
          {t.cut}
        </p>
        <div className={`relative grid gap-[.6mm] ${tagPart}`}>
          {note('Tape it to the bag: no more writing the number by hand')}
          <p className="text-center">{t.tagHeading}</p>
          <p className="text-center text-[26px] leading-[1.15] font-bold">{o.number}</p>
          <p className="text-center text-[15px] leading-[1.2] font-bold">{o.customerName}</p>
          <p className="text-center">{o.load}</p>
          {t.note && <p className="text-center">{t.note}</p>}
          <Row className={`${row} mt-[1.5mm] border-t-2 border-black pt-[1mm] font-bold`} pair={t.tagFoot} />
        </div>
      </article>
    </>
  );
}

const Row = ({ className, pair: [left, right] }: { className: string; pair: readonly [string, string] }) => (
  <p className={className}>
    <span>{left}</span>
    <span>{right}</span>
  </p>
);
