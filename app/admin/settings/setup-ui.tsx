// The Setup area's shared shell: heading and the five tabs. Dialogs come from the Staff area's Dialog.
import Link from 'next/link';
import { s } from '../money/money-ui';
import { Dialog, t } from '../staff/staff-ui';
import u from './setup.module.css';

export { Dialog, s, t, u };

const TABS = [
  ['/admin/settings', 'General'],
  ['/admin/services', 'Services and prices'],
  ['/admin/vouchers', 'Vouchers'],
  ['/admin/categories', 'Expense categories'],
  ['/admin/device', 'Shop device'],
] as const;

/** "Nov 1 – 19" for this month so far. */
export const monthSoFar = (today: string) =>
  `${new Date(`${today}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short' })} 1 – ${Number(today.slice(8))}`;

export const count = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

export function SetupPage({ current, sub, actions, children }: { current: (typeof TABS)[number][0]; sub: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={s.root}>
      <div className={s.head}>
        <div>
          <h1 className={s.h1}>Setup</h1>
          <p className={s.sub}>{sub}</p>
        </div>
        {actions && <div className={s.actions}>{actions}</div>}
      </div>
      <nav className={s.tabs} aria-label="Setup pages">
        {TABS.map(([href, label]) => (
          <Link key={href} href={href} className={s.tab} aria-current={href === current ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
