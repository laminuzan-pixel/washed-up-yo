// The Owners area's shared shell: heading and the tabs, the Profit one counting months to approve.
import Link from 'next/link';
import { monthName } from '@/domain/time';
import { s } from '../money/money-ui';
import { Dialog, t } from '../staff/staff-ui';
import o from './owners.module.css';

export { Dialog, monthName, o, s, t };

const TABS = [
  ['/admin/owners', 'Balances'],
  ['/admin/owners/profit', 'Profit'],
  ['/admin/owners/investment', 'Investment'],
] as const;

export function OwnersPage({ current, sub, drafts, actions, children }: { current: (typeof TABS)[number][0]; sub: React.ReactNode; drafts: number; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={s.root}>
      <div className={s.head}>
        <div>
          <h1 className={s.h1}>Owners</h1>
          <p className={s.sub}>{sub}</p>
        </div>
        {actions && <div className={s.actions}>{actions}</div>}
      </div>
      <nav className={s.tabs} aria-label="Owners pages">
        {TABS.map(([href, label]) => (
          <Link key={href} href={href} className={s.tab} aria-current={href === current ? 'page' : undefined}>
            {label}
            {href === '/admin/owners/profit' && drafts > 0 && (
              <span className={s.tabN} aria-label={`${drafts} to approve`}>
                {drafts}
              </span>
            )}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
