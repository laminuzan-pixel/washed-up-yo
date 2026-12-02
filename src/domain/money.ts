// All money is integer centavos; these two functions are the only edge conversions.

export function peso(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  return (
    sign +
    '₱' +
    (Math.abs(centavos) / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  );
}

/** "1,000.50" → 100050. Blank → undefined. Anything else unparseable → NaN. */
export function parsePesos(text: string): number | undefined {
  const t = text.replace(/[₱,\s]/g, '');
  if (t === '') return undefined;
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return NaN;
  const [whole, frac = ''] = t.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

/** An amount taken off, shown with a minus sign only when there is one: "−₱50.00", "₱0.00". */
export const minus = (centavos: number) => (centavos ? `−${peso(centavos)}` : peso(0));
