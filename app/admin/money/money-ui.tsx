// The Money area's shared shell: heading, the four tabs, period helpers and statement bits.
import Link from 'next/link';
import type { Db } from '@/db/types';
import { peso } from '@/domain/money';
import { addDays } from '@/domain/time';
import { listExpenses } from '@/modules/expenses';
import s from './money.module.css';

export { s };

const TABS = [
  ['/admin/money', 'Ledger'],
  ['/admin/expenses', 'Expenses'],
  ['/admin/cash', 'Cash and remittances'],
  ['/admin/history', 'Change history'],
] as const;

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "+₱206.00" / "−₱780.00", or empty for zero. */
export const signed = (centavos: number) => (centavos ? `${centavos > 0 ? '+' : '−'}${peso(Math.abs(centavos))}` : '');

/** "2026-11-19" → "Thu, Nov 19". */
export const dayLabel = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });

/** Groups rows by business day, keeping their order. */
export function byDay<T>(rows: T[], dayOf: (r: T) => string) {
  const out: { day: string; rows: T[] }[] = [];
  for (const r of rows) {
    const d = dayOf(r);
    if (out.at(-1)?.day !== d) out.push({ day: d, rows: [] });
    out.at(-1)!.rows.push(r);
  }
  return out;
}

/** A link to this page with some search params changed; empty values are dropped. */
export function hrefWith(path: string, current: Record<string, string | undefined>, change: Record<string, string | undefined> = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...current, ...change })) if (v) p.set(k, v);
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

export type Period = { key: 'today' | 'this' | 'last' | 'custom'; from: string; to: string };

/** This month (the default), today, last month, or picked dates. */
export function periodOf(q: { period?: string; from?: string; to?: string }, today: string): Period {
  const monthStart = `${today.slice(0, 7)}-01`;
  if (q.period === 'today') return { key: 'today', from: today, to: today };
  if (q.period === 'last') {
    const lastEnd = addDays(monthStart, -1);
    return { key: 'last', from: `${lastEnd.slice(0, 7)}-01`, to: lastEnd };
  }
  if (q.period === 'custom' || q.from || q.to) return { key: 'custom', from: q.from || monthStart, to: q.to || today };
  return { key: 'this', from: monthStart, to: today };
}

/** "November 1 – 19, 2026", or "October 3 – November 19, 2026" across months. */
export function rangeLabel({ from, to }: { from: string; to: string }) {
  const f = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
  const year = to.slice(0, 4);
  if (from === to) return `${f(from, { month: 'long', day: 'numeric' })}, ${year}`;
  if (from.slice(0, 7) === to.slice(0, 7)) return `${f(from, { month: 'long' })} ${Number(from.slice(8))} – ${Number(to.slice(8))}, ${year}`;
  return `${f(from, { month: 'long', day: 'numeric' })}${from.slice(0, 4) !== year ? `, ${from.slice(0, 4)}` : ''} – ${f(to, { month: 'long', day: 'numeric' })}, ${year}`;
}

export const PERIODS = [
  ['today', 'Today'],
  ['this', 'This month'],
  ['last', 'Last month'],
  ['custom', 'Pick dates'],
] as const;

/** The period choices as links that keep the page's other filters. */
export function periodLinks(path: string, current: Record<string, string | undefined>, key: Period['key']) {
  return PERIODS.map(([k, label]) => ({ label, on: k === key, href: hrefWith(path, current, { period: k === 'this' ? undefined : k, from: undefined, to: undefined }) }));
}

/** Expenses still missing an OR this month: the badge on the Expenses tab. */
export async function missingOrCount(db: Db, today: string) {
  return (await listExpenses(db, { from: `${today.slice(0, 7)}-01`, to: today, missingOr: true })).length;
}

export function MoneyPage({ current, sub, missing, actions, children }: { current: (typeof TABS)[number][0]; sub: React.ReactNode; missing: number; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={s.root}>
      <div className={s.head}>
        <div>
          <h1 className={s.h1}>Money</h1>
          <p className={s.sub}>{sub}</p>
        </div>
        {actions && <div className={s.actions}>{actions}</div>}
      </div>
      <nav className={s.tabs} aria-label="Money pages">
        {TABS.map(([href, label]) => (
          <Link key={href} href={href} className={s.tab} aria-current={href === current ? 'page' : undefined}>
            {label}
            {href === '/admin/expenses' && missing > 0 && (
              <span className={s.tabN} aria-label={`${missing} missing an OR`}>
                {missing}
              </span>
            )}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}

/** "Pick dates": a from–to form that keeps the page's other filters. */
export function DatesForm({ path, period, keep }: { path: string; period: Period; keep: Record<string, string | undefined> }) {
  if (period.key !== 'custom') return null;
  return (
    <form action={path} className={s.dates}>
      <input type="hidden" name="period" value="custom" />
      {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <label className={s.label}>
        From
        <input type="date" name="from" defaultValue={period.from} className={s.input} />
      </label>
      <label className={s.label}>
        To
        <input type="date" name="to" defaultValue={period.to} className={s.input} />
      </label>
      <button className={s.btn}>Show</button>
    </form>
  );
}

export function Total({ label, value, note, warn, valueClass }: { label: string; value: string; note: string; warn?: boolean; valueClass?: string }) {
  return (
    <div className={`${s.total} ${warn ? s.totalWarn : ''}`}>
      <p>{label}</p>
      <b className={valueClass}>{value}</b>
      <small>{note}</small>
    </div>
  );
}

/** The Filters row while a page loads: the button and the idle note as they first show, with the page's actions. */
export function FiltersSkeleton({ idle, children }: { idle: string; children?: React.ReactNode }) {
  return (
    <div className={s.mf}>
      <span className={s.mfFilter}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16M7 12h10M10 17h4" />
        </svg>
        Filters
      </span>
      <div className={s.mfActive}>
        <span className={s.hint}>Showing {idle}</span>
      </div>
      {children && <span className={s.mfRowEnd}>{children}</span>}
    </div>
  );
}
