// The order slip's wording, shared by the on-screen/print-dialog slip (app/counter/receipt/receipt-slip.tsx)
// and the thermal printer's copy (slipEscpos below). Change both in the same commit.
import { peso } from '@/domain/money';
import { describeLoad } from '@/domain/pricing';
import { manilaDateTime } from '@/domain/time';
import type { OrderDetail } from '@/modules/orders';
import { methodLabel } from '@/modules/payments';
import { PAPER_COLUMNS, receipt, type Paper } from './escpos';

/** What goes through the printer: the claim slip and the bag tag, or one of them. */
export type PrintPart = 'both' | 'slip' | 'tag';

/** "2026-11-25" → "Wed, Nov 25". */
const pickupDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });

/** "Paid in cash", "Paid by GCash", or just "Paid" when it came both ways. */
function paidBy(o: OrderDetail) {
  const methods = [...new Set(o.payments.filter((p) => !p.isRefund).map((p) => p.method))];
  if (methods.length !== 1) return 'Paid';
  return methods[0] === 'cash' ? 'Paid in cash' : `Paid by ${methodLabel(methods[0])}`;
}

/** Every line of the slip and bag tag, in order. Left/right pairs are a row with the amount flush right. */
export function slipText(o: OrderDetail, addOnLabel: string) {
  const pickup = o.pickupOn ? pickupDay(o.pickupOn) : null;
  return {
    shop: 'WASHED UP YO',
    heading: `Claim slip · ${manilaDateTime(new Date(o.createdAt))}`,
    lines: o.lines.map((l) => ({ id: l.id, name: describeLoad([l]), amount: peso(l.amount) })),
    addOn: [addOnLabel, peso(o.addOnFee)] as const,
    voucher: o.discount > 0 ? ([`Voucher ${o.voucherCode}`, `−${peso(o.discount)}`] as const) : null,
    roundUp: o.roundUp > 0 ? (['Rounded up', `+${peso(o.roundUp)}`] as const) : null,
    total: ['TOTAL', peso(o.total)] as const,
    paid: o.paid > 0 ? ([paidBy(o), peso(o.paid)] as const) : null,
    // A voided order owes nothing because it was refunded, not because it was paid.
    band: (o.status === 'voided' ? ['VOIDED', 'Nothing due'] : o.due > 0 ? ['DUE AT PICKUP', peso(o.due)] : ['PAID IN FULL', peso(o.total)]) as readonly [string, string],
    taken: pickup ? `Pickup ${pickup} · taken by ${o.takenBy}` : `Taken by ${o.takenBy}`,
    footer: 'Present this slip at pickup.',
    cut: 'cut here',
    tagHeading: 'BAG TAG',
    note: o.instructions ? `Note: ${o.instructions}` : null,
    tagFoot: [pickup ? `Pickup ${pickup}` : 'No pickup date', o.status === 'voided' ? 'Voided' : o.due > 0 ? `Due ${peso(o.due)}` : 'Paid'] as const,
  };
}

/** The same slip as ESC/POS bytes for a thermal printer, `paper` wide. */
export function slipEscpos(o: OrderDetail, addOnLabel: string, part: PrintPart, paper: Paper) {
  const t = slipText(o, addOnLabel);
  const columns = PAPER_COLUMNS[paper];
  const r = receipt(columns);
  if (part !== 'tag') {
    r.center().bold().para(t.shop).bold(false).para(t.heading).big().para(o.number).big(false).left().rule();
    r.bold().para(o.customerName).bold(false);
    if (o.customerPhone) r.para(o.customerPhone);
    r.rule();
    for (const l of t.lines) r.row(l.name, l.amount);
    r.row(...t.addOn);
    if (t.voucher) r.row(...t.voucher);
    if (t.roundUp) r.row(...t.roundUp);
    r.bold().row(...t.total).bold(false);
    if (t.paid) r.row(...t.paid);
    r.bold().row(...t.band).bold(false).rule().para(t.taken).blank().center().para(t.footer).left();
  }
  if (part === 'both') r.blank().para(`-- ${t.cut} ${'-'.repeat(columns - t.cut.length - 4)}`).blank();
  if (part !== 'slip') {
    r.center().para(t.tagHeading).big().para(o.number).big(false).bold().para(o.customerName).bold(false).para(o.load);
    if (t.note) r.para(t.note);
    r.left().rule('=').bold().row(...t.tagFoot).bold(false);
  }
  return r.feed(4).bytes();
}
