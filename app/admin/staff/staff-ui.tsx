// The Staff area's shared shell: heading, the four tabs with their counts, the period switcher and the dialog frame.
import Link from 'next/link';
import type { Db } from '@/db/types';
import { manilaDay, payPeriod } from '@/domain/time';
import { attendanceReview } from '@/modules/attendance';
import { listPayrolls } from '@/modules/payroll';
import { DialogKeys } from '@/ui/dialog-keys';
import { Exit } from '@/ui/motion';
import { s } from '../money/money-ui';
import t from './staff.module.css';

export { s, t };

const TABS = [
  ['/admin/staff', 'Staff'],
  ['/admin/attendance', 'Attendance'],
  ['/admin/payroll', 'Payroll'],
  ['/admin/advances', 'Cash advances'],
] as const;

/** "09:00" → "9:00 AM". */
export const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

/** 75 → "1h 15m", 45 → "45m", 0 → "". */
export const hm = (min: number) => (!min ? '' : min < 60 ? `${min}m` : `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`);

/** "2026-11-01", "2026-11-15" → "Nov 1 – 15"; across months "Oct 16 – Nov 1". */
export function periodLabel(start: string, end: string, year = false) {
  const m = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short' });
  const same = start.slice(0, 7) === end.slice(0, 7);
  if (start === end) return `${m(start)} ${Number(start.slice(8))}${year ? `, ${end.slice(0, 4)}` : ''}`;
  return `${m(start)} ${Number(start.slice(8))} – ${same ? '' : `${m(end)} `}${Number(end.slice(8))}${year ? `, ${end.slice(0, 4)}` : ''}`;
}

/** Days in this pay period that need the owner (missing clock-outs, overtime to approve), and draft payrolls. */
export async function staffCounts(db: Db, now: Date) {
  const [review, runs] = await Promise.all([attendanceReview(db, payPeriod(manilaDay(now)), now), listPayrolls(db)]);
  const needs = review.flatMap((r) => r.days).filter((d) => d.missingClockOut || (d.extraMinutes > 0 && !d.approvedOvertimeMinutes)).length;
  return { needs, drafts: runs.filter((r) => r.status === 'draft').length };
}

export function StaffPage({
  current,
  sub,
  warn,
  counts,
  actions,
  children,
}: {
  current: (typeof TABS)[number][0];
  sub: React.ReactNode;
  warn?: string;
  counts: { needs: number; drafts: number };
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className={s.root}>
      <div className={`${s.head} no-print`}>
        <div>
          <h1 className={s.h1}>Staff</h1>
          <p className={s.sub}>
            {sub}
            {warn && (
              <>
                {' · '}
                <b className={t.warn}>{warn}</b>
              </>
            )}
          </p>
        </div>
        {actions && <div className={`${s.actions} ${t.acts}`}>{actions}</div>}
      </div>
      <nav className={`${s.tabs} no-print`} aria-label="Staff pages">
        {TABS.map(([href, label]) => {
          const n = href === '/admin/attendance' ? counts.needs : href === '/admin/payroll' ? counts.drafts : 0;
          return (
            <Link key={href} href={href} className={s.tab} aria-current={href === current ? 'page' : undefined}>
              {label}
              {n > 0 && (
                <span className={s.tabN} aria-label={href === '/admin/payroll' ? `${n} payroll to approve` : `${n} need you`}>
                  {n}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}

const Chevron = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** ‹ Nov 16 – 30 ›, as links; the next arrow is off when there's nothing after. */
export function PeriodSwitch({ label, prev, next }: { label: string; prev: { href: string; label: string }; next?: { href: string; label: string } }) {
  return (
    <div className={t.per} role="group" aria-label="Pay period">
      <Link href={prev.href} aria-label={`Previous period, ${prev.label}`}>
        <Chevron d="M15 6l-6 6 6 6" />
      </Link>
      <span className={t.perLabel}>{label}</span>
      {next ? (
        <Link href={next.href} aria-label={`Next period, ${next.label}`}>
          <Chevron d="M9 6l6 6-6 6" />
        </Link>
      ) : (
        <span aria-disabled="true" aria-label="Next period">
          <Chevron d="M9 6l6 6-6 6" />
        </span>
      )}
    </div>
  );
}

/** A dialog opened by a ?do= link: a bottom sheet on phones, a centred box on desktop. Closing goes back to `closeHref`. */
export function Dialog({ title, closeHref, hint, wide, children }: { title: string; closeHref: string; hint?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <Exit name={title} className={s.dlgWrap}>
      <Link href={closeHref} scroll={false} className={`${s.dlgScrim} enter-fade`} aria-label="Close" />
      <div className={`${s.dlg} ${wide ? s.dlgWide : ''} enter-rise lg:enter-pop`} role="dialog" aria-modal="true" aria-labelledby="dlg-h">
        <div className={s.dlgHead}>
          <h2 id="dlg-h">{title}</h2>
          <Link href={closeHref} scroll={false} className={s.dlgX} aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </Link>
        </div>
        {hint && <p className={s.hint}>{hint}</p>}
        {children}
      </div>
      <DialogKeys closeHref={closeHref} />
    </Exit>
  );
}
