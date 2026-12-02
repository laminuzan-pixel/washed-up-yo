// Pure rules of the weigh-first new order: what a key does, how bags add up, which cash buttons to offer.
import type { Unit } from './pricing';

/** The text after one key, with at most `whole` digits before the point and 2 after. A key that doesn't fit is ignored. */
export function pressKey(text: string, key: string, whole: number): string {
  let next = key === 'del' ? text.slice(0, -1) : text + key;
  if (next === '.') next = '0.';
  return new RegExp(`^\\d{0,${whole}}(\\.\\d{0,2})?$`).test(next) ? next : text;
}

/** A typed amount with thousands separators, keeping a half-typed decimal: "1000." → "1,000." */
export function grouped(text: string): string {
  const [whole, decimals] = text.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (decimals === undefined ? '' : `.${decimals}`);
}

/** What a service holds after one more bag, or null when the typed number doesn't fit it (pieces are whole). */
export function addToTag(current: number, typed: string, unit: Unit): number | null {
  const n = Number(typed);
  if (!(n > 0) || (unit === 'piece' && !Number.isInteger(n))) return null;
  return Math.round((current + n) * 100) / 100;
}

/** Up to two round amounts above the total that a customer is likely to hand over, in centavos. */
export function quickCash(total: number): number[] {
  const amounts = [10000, 50000, 100000].map((step) => Math.ceil(total / step) * step).filter((n) => n > total);
  return [...new Set(amounts)].sort((a, b) => a - b).slice(0, 2);
}
