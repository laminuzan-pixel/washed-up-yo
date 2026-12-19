// All business dates are Asia/Manila calendar dates (UTC+8, no daylight saving).

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });

/** The Manila business day of an instant, as YYYY-MM-DD. */
export function manilaDay(at: Date): string {
  return dayFormat.format(at);
}

/** The instant a Manila business day starts. */
export function startOfManilaDay(day: string): Date {
  return new Date(`${day}T00:00:00+08:00`);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Whole days from one business day to another ("2026-11-01" → "2026-11-19" is 18). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** The pay period containing a day: the 1st–15th or the 16th–end of month. */
export function payPeriod(day: string): { start: string; end: string } {
  const [y, m, d] = day.split('-').map(Number);
  const mm = String(m).padStart(2, '0');
  if (d <= 15) return { start: `${y}-${mm}-01`, end: `${y}-${mm}-15` };
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${y}-${mm}-16`, end: `${y}-${mm}-${last}` };
}

export function manilaTime(at: Date): string {
  return at.toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' });
}

export function manilaDateTime(at: Date): string {
  return at.toLocaleString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** "2026-10-31" → "Oct 31". */
export function shortDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
}

/** "2026-10" → "October 2026", or "October" without the year. */
export function monthName(month: string, year = true): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', ...(year ? { year: 'numeric' } : {}) });
}

/** The choices for approving part of a shift's overtime: every 30 minutes below it, then all of it (100 → 30, 60, 90, 100). */
export const overtimeSteps = (extra: number) => [...Array.from({ length: Math.ceil(extra / 30) - 1 }, (_, i) => (i + 1) * 30), extra];
