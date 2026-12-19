// The Reports area's shell (heading, tabs, period chips) and its small charts: plain HTML bars and SVG lines, drawn on
// the server, ported from the canvas design. Money is in centavos.
import Link from 'next/link';
import { addDays, daysBetween, monthName, shortDay } from '@/domain/time';
import { DatesForm, hrefWith, periodLinks, rangeLabel, s, type Period } from '../money/money-ui';
import { periodLabel, t } from '../staff/staff-ui';
import c from './reports.module.css';

export { c, s, t };

export const TABS = [
  ['money', 'Money'],
  ['operations', 'Operations and customers'],
  ['people', 'Payroll, owners and vouchers'],
] as const;
export type Tab = (typeof TABS)[number][0];
export const PATH = '/admin/reports';

/** `headline`: the numbers shown above the tabs, the same on every tab. */
export function ReportsPage({ tab, period, missing, headline, children }: { tab: Tab; period: Period; missing: number; headline: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={s.root}>
      <div className={s.head}>
        <div>
          <h1 className={s.h1}>Reports</h1>
          <p className={s.sub}>{rangeLabel(period)}</p>
        </div>
        <div className={s.actions}>
          <a href={`/admin/export?${new URLSearchParams({ report: tab, from: period.from, to: period.to })}`} className={s.btn}>
            <svg className={c.exportIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
            </svg>
            Export to Excel
          </a>
        </div>
      </div>
      {headline}
      <nav className={s.tabs} aria-label="Report pages">
        {TABS.map(([k, label]) => (
          <Link key={k} href={hrefWith(PATH, keep(period), { tab: k === 'money' ? undefined : k })} className={s.tab} aria-current={k === tab ? 'page' : undefined}>
            {label}
            {k === 'people' && missing > 0 && (
              <span className={s.tabN} aria-label={`${missing} ${missing === 1 ? 'expense' : 'expenses'} missing an OR`}>
                {missing}
              </span>
            )}
          </Link>
        ))}
      </nav>
      <div className={s.chips} role="group" aria-label="Period">
        {periodLinks(PATH, { tab: tab === 'money' ? undefined : tab }, period.key).map((p) => (
          <Link key={p.label} href={p.href} replace scroll={false} className={s.chip} aria-pressed={p.on}>
            {p.label}
          </Link>
        ))}
      </div>
      <DatesForm path={PATH} period={period} keep={{ tab: tab === 'money' ? undefined : tab }} />
      {children}
    </div>
  );
}

/** The period's own search params, to keep when switching tabs. */
const keep = (p: Period) => (p.key === 'this' ? {} : p.key === 'last' || p.key === 'today' ? { period: p.key } : { period: 'custom', from: p.from, to: p.to });

// ── Periods ──────────────────────────────────────────────────────────────
type Range = { from: string; to: string };

/** The same days a month earlier when the period starts on the 1st (Nov 1 – 19 → Oct 1 – 19); else the same number of days just before. */
export function previous(p: Range): Range {
  if (p.from.endsWith('-01') && p.from.slice(0, 7) === p.to.slice(0, 7)) {
    const prevEnd = addDays(p.from, -1);
    const day = Math.min(Number(p.to.slice(8)), Number(prevEnd.slice(8)));
    return { from: `${prevEnd.slice(0, 7)}-01`, to: `${prevEnd.slice(0, 7)}-${String(day).padStart(2, '0')}` };
  }
  const days = daysBetween(p.from, p.to) + 1;
  return { from: addDays(p.from, -days), to: addDays(p.from, -1) };
}

/** "▲ 9% vs Oct 1 – 19". */
export function change(now: number, before: number, prev: Range) {
  if (!before) return `nothing to compare in ${periodLabel(prev.from, prev.to)}`;
  const d = ((now - before) / before) * 100;
  return `${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(0)}% vs ${periodLabel(prev.from, prev.to)}`;
}

/** Four months of history ending with `day`'s month: from the 1st three months before it, to `day`. */
export function fourMonthsTo(day: string): Range {
  const [y, m] = day.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 4, 1));
  return { from: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`, to: day };
}

// ── Scales and labels ────────────────────────────────────────────────────
/** The next round number at or above v: 1, 2, 4, 6, 8 or 10 times a power of ten, so a quarter of it reads cleanly. */
export function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 4, 6, 8, 10].map((x) => x * p).find((x) => x >= v)!;
}

/** Centavos as a short axis label: ₱1.5k, ₱20k, ₱500. */
export function pesoK(centavos: number) {
  const a = Math.abs(centavos) / 100;
  return `${centavos < 0 ? '−' : ''}₱${a >= 1000 ? (a % 1000 === 0 ? a / 1000 : (a / 1000).toFixed(1)) + 'k' : Math.round(a)}`;
}

/** Grid lines from the top: max, ¾, ½, ¼, 0. */
export const gridOf = (max: number, fmt: (v: number) => string) => [4, 3, 2, 1, 0].map((i) => fmt((max * i) / 4));

export const pct = (v: number, max: number) => `${((v / max) * 100).toFixed(1)}%`;

/** "2026-11-07" → "Nov 7"; "2026-11" → "Nov". */
export const bucketLabel = (b: string) => (b.length === 10 ? shortDay(b) : monthName(b, false).slice(0, 3));

/** A label every few buckets, about four in all, always the first and the last. */
export function sparseLabels(buckets: string[]) {
  const n = buckets.length;
  const step = Math.max(1, Math.round((n - 1) / 3));
  return buckets.map((b, i) => (i === n - 1 || (i % step === 0 && n - 1 - i >= step / 2) ? bucketLabel(b) : ''));
}

/** Points of a line in a 1000 × 200 box. With `steps`, it holds each value until the next one. */
export function linePoints(vals: number[], lo: number, hi: number, steps = false) {
  const x = (i: number) => (vals.length > 1 ? (i * 1000) / (vals.length - 1) : 500).toFixed(1);
  const y = (v: number) => (200 - ((v - lo) / (hi - lo || 1)) * 200).toFixed(1);
  return vals.map((v, i) => `${steps && i ? `${x(i)},${y(vals[i - 1])} ` : ''}${x(i)},${y(v)}`).join(' ');
}

export const running = (vals: number[]) => {
  let n = 0;
  return vals.map((v) => (n += v));
};

// ── Pieces ───────────────────────────────────────────────────────────────
export function Card({ id, title, note, wide, children }: { id: string; title: string; note?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  return (
    <section className={`${s.card} ${wide ? c.wide : ''}`} aria-labelledby={id}>
      <h2 className={t.h2} id={id}>
        {title} {note && <small>{note}</small>}
      </h2>
      {children}
    </section>
  );
}

function Plot({ grid, small, children }: { grid: string[]; small?: boolean; children: React.ReactNode }) {
  return (
    <div className={`${c.plot} ${small ? c.plotSm : ''}`}>
      <div className={c.grid}>
        {grid.map((v, i) => (
          <span key={i}>
            <em>{v}</em>
          </span>
        ))}
      </div>
      {children}
    </div>
  );
}

/** Lines over time. Each series: values, colour class, its stroke colour. */
export function LineChart({ label, grid, lines, x, small }: { label: string; grid: string[]; lines: { points: string; color: string }[]; x: string[]; small?: boolean }) {
  return (
    <div className={c.chart} role="img" aria-label={label}>
      <Plot grid={grid} small={small}>
        <svg className={c.line} viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
          {lines.map((l, i) => (
            <polyline key={i} points={l.points} style={{ stroke: l.color }} />
          ))}
        </svg>
      </Plot>
      <div className={c.x} aria-hidden="true">
        {x.map((v, i) => (
          <span key={i}>{v}</span>
        ))}
      </div>
    </div>
  );
}

export type BarDatum = { label: string; h: string; h2?: string; value?: string; soft?: boolean; title?: string };

/** Bars, optionally stacked two high. `wide` spaces a few fat bars out; `even` centres every label. */
export function BarChart({ label, grid, bars, x, small, wide, even }: { label: string; grid: string[]; bars: BarDatum[]; x?: string[]; small?: boolean; wide?: boolean; even?: boolean }) {
  return (
    <div className={c.chart} role="img" aria-label={label}>
      <Plot grid={grid} small={small}>
        <div className={`${c.bars} ${wide ? c.barsWide : ''}`}>
          {bars.map((b, i) => (
            <span key={i} className={`${c.bar} ${wide ? c.barWide : ''}`} title={b.title}>
              <i className={`${c.c1} ${b.soft ? c.soft : ''}`} style={{ height: b.h }} />
              {b.h2 !== undefined && <i className={c.c2} style={{ height: b.h2 }} />}
              {b.value !== undefined && <b>{b.value}</b>}
            </span>
          ))}
        </div>
      </Plot>
      <div className={`${c.x} ${wide ? c.xWide : ''} ${even ? c.xEven : ''}`} aria-hidden="true">
        {(x ?? bars.map((b) => b.label)).map((v, i) => (
          <span key={i}>{v}</span>
        ))}
      </div>
    </div>
  );
}

export function Legend({ items }: { items: { color: string; label: string; dash?: boolean }[] }) {
  return (
    <div className={c.legend}>
      {items.map((l) => (
        <span key={l.label}>
          <i className={`${l.color} ${l.dash ? c.dash : ''}`} />
          {l.label}
        </span>
      ))}
    </div>
  );
}

/** A labelled horizontal bar, with an optional list under it. */
export function HRow({ name, value, width, color, valueClass, children }: { name: string; value: string; width: string; color: string; valueClass?: string; children?: React.ReactNode }) {
  return (
    <div className={c.hrow}>
      <b>{name}</b>
      <b className={valueClass}>{value}</b>
      <span className={c.hbar}>
        <i className={color} style={{ width }} />
      </span>
      {children && <ul className={c.cats}>{children}</ul>}
    </div>
  );
}
