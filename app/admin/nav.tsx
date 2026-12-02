'use client';
// Owner navigation: five areas up front, the rest under More. Desktop: top bar + dropdown. Phone: bottom tabs + sheet.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon, type IconName } from '@/ui/icons';
import { useExit } from '@/ui/motion';
import { SignOutButton } from './sign-out';

type Area = { label: string; href: string; icon: IconName; tabs: [string, string][] };

const primary: Area[] = [
  { label: 'Today', href: '/admin', icon: 'today', tabs: [] },
  { label: 'Orders', href: '/admin/orders', icon: 'orders', tabs: [] },
  { label: 'Customers', href: '/admin/customers', icon: 'customers', tabs: [] },
  {
    label: 'Money',
    href: '/admin/money',
    icon: 'money',
    tabs: [
      ['/admin/money', 'Ledger'],
      ['/admin/expenses', 'Expenses'],
      ['/admin/cash', 'Cash and remittances'],
      ['/admin/history', 'Change history'],
    ],
  },
  {
    label: 'Staff',
    href: '/admin/staff',
    icon: 'staff',
    tabs: [
      ['/admin/staff', 'Staff'],
      ['/admin/attendance', 'Attendance'],
      ['/admin/payroll', 'Payroll'],
      ['/admin/advances', 'Cash advances'],
    ],
  },
];

const extra: Area[] = [
  { label: 'Owners', href: '/admin/owners', icon: 'owners', tabs: [] },
  { label: 'Reports', href: '/admin/reports', icon: 'reports', tabs: [] },
  {
    label: 'Setup',
    href: '/admin/settings',
    icon: 'settings',
    tabs: [
      ['/admin/settings', 'General'],
      ['/admin/services', 'Services and prices'],
      ['/admin/vouchers', 'Vouchers'],
      ['/admin/categories', 'Expense categories'],
      ['/admin/device', 'Shop device'],
    ],
  },
];

const areas = [...primary, ...extra];

/** What sits under More, grouped. */
const moreGroups: { title: string; links: [string, string, IconName][] }[] = [
  {
    title: 'Money',
    links: [
      ['/admin/owners', 'Owners', 'owners'],
      ['/admin/reports', 'Reports', 'reports'],
    ],
  },
  {
    title: 'Staff',
    links: [
      ['/admin/attendance', 'Attendance', 'clock'],
      ['/admin/payroll', 'Payroll', 'calendar'],
      ['/admin/advances', 'Cash advances', 'coin'],
    ],
  },
  {
    title: 'Setup',
    links: [
      ['/admin/settings', 'General', 'settings'],
      ['/admin/services', 'Services and prices', 'tag'],
      ['/admin/vouchers', 'Vouchers', 'ticket'],
      ['/admin/categories', 'Expense categories', 'folder'],
      ['/admin/device', 'Shop device', 'device'],
    ],
  },
];

const areaOf = (path: string) =>
  areas.find((a) => a.tabs.some(([href]) => path === href || path.startsWith(href + '/'))) ??
  areas.find((a) => a.href !== '/admin' && path.startsWith(a.href)) ??
  areas[0];

const isAt = (path: string, href: string) => path === href || path.startsWith(href + '/');

/** Closes on navigation and on Escape. */
function useMenu() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return { path, open, setOpen };
}

export function AdminNav({ owing }: { owing: number }) {
  const { path, open, setOpen } = useMenu();
  const menu = useExit<HTMLDivElement>('more-menu');
  const current = areaOf(path);
  const inMore = !primary.includes(current);
  return (
    <nav aria-label="Owner areas" className="hidden items-center gap-1 lg:flex">
      {primary.map((a) => (
        <Link
          key={a.href}
          href={a.href}
          aria-current={a === current ? 'page' : undefined}
          className={`flex min-h-11 items-center gap-2 rounded-xl px-3.5 text-[15px] font-bold hover:bg-soap-100 ${a === current ? 'bg-soap-100 text-soap' : ''}`}
        >
          <Icon name={a.icon} />
          {a.label}
          {a.label === 'Orders' && owing > 0 && (
            <span className="rounded-full bg-warning-300 px-1.5 text-xs leading-[18px] font-bold text-ink" aria-label={`${owing} ready orders owe money`}>
              {owing}
            </span>
          )}
        </Link>
      ))}
      <div className="relative">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="more-menu"
          onClick={() => setOpen(!open)}
          className={`flex min-h-11 items-center gap-2 rounded-xl px-3.5 text-[15px] font-bold ${open ? 'bg-navy text-white' : inMore ? 'bg-soap-100 text-soap' : 'hover:bg-soap-100'}`}
        >
          <Icon name="more" />
          More
          <Icon name="chevron" className="size-4" />
        </button>
        {open && (
          <>
            <button type="button" aria-label="Close More" tabIndex={-1} className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
            <div
              ref={menu}
              id="more-menu"
              className="absolute top-[calc(100%+10px)] right-0 z-40 grid w-[600px] origin-top-right enter-drop grid-cols-3 gap-4 rounded-3xl border-2 border-navy bg-white p-5 shadow-[0_4px_0_var(--color-navy),0_24px_48px_-8px_#11135c33]"
            >
              {moreGroups.map((g) => (
                <div key={g.title}>
                  <h3 className="mb-1.5 text-xs font-bold tracking-wider text-ink-muted uppercase">{g.title}</h3>
                  {g.links.map(([href, label, icon]) => (
                    <Link
                      key={href}
                      href={href}
                      aria-current={isAt(path, href) ? 'page' : undefined}
                      className="flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 text-[15px] font-semibold hover:bg-soap-100 aria-[current=page]:text-soap"
                    >
                      <Icon name={icon} className="size-[18px]" />
                      {label}
                    </Link>
                  ))}
                  {g.title === 'Setup' && <SignOutButton className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-2.5 text-[15px] font-semibold hover:bg-soap-100" />}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </nav>
  );
}

/** The phone sheet: Staff moves in here, since the bottom bar holds only five tabs. */
const sheetGroups = [
  { title: 'Staff and money', links: [['/admin/staff', 'Staff', 'staff'] as [string, string, IconName], ...moreGroups[1].links, ...moreGroups[0].links] },
  moreGroups[2],
];

/** Phones and small tablets: five big tabs at the bottom; More opens a sheet of tiles. */
export function AdminBottomTabs({ owing }: { owing: number }) {
  const { path, open, setOpen } = useMenu();
  const sheetScrim = useExit<HTMLButtonElement>('more-scrim');
  const sheet = useExit<HTMLDivElement>('more-sheet');
  const topButton = useExit<HTMLButtonElement>('to-top');
  const current = areaOf(path);
  const moreActive = open || !primary.slice(0, 4).includes(current);
  const tab = 'relative isolate grid min-h-[62px] place-items-center content-center gap-0.5 text-xs font-bold';
  const pill = <span className="absolute top-[7px] -z-10 h-[30px] w-[52px] rounded-full bg-soap-100" aria-hidden="true" />;
  // Back-to-top once the owner has scrolled past a screen of a long list.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > window.innerHeight);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const toTop = () =>
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  return (
    <div className="no-print lg:hidden">
      {scrolled && !open && (
        <button
          type="button"
          aria-label="Back to top"
          onClick={toTop}
          ref={topButton}
          className="fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-20 grid size-12 place-items-center rounded-full enter-pop border-2 border-navy bg-white shadow-[0_2px_0_var(--color-navy)] active:translate-y-0.5 active:shadow-none"
        >
          <Icon name="up" className="size-[22px]" />
        </button>
      )}
      {open && (
        <>
          <button ref={sheetScrim} type="button" aria-label="Close More" className="fixed inset-0 z-30 bg-navy/45 enter-fade" onClick={() => setOpen(false)} />
          <div ref={sheet} role="dialog" aria-label="More pages" className="fixed inset-x-0 bottom-[64px] z-40 enter-rise grid max-h-[75vh] gap-3 overflow-y-auto rounded-t-[28px] bg-white shadow-[0_-2px_0_var(--color-navy)] px-4 pt-2.5 pb-5">
            <span className="h-[5px] w-11 justify-self-center rounded-full bg-line-strong" aria-hidden="true" />
            {sheetGroups.map((g) => (
              <div key={g.title} className="grid gap-2">
                <h3 className="mx-1 text-xs font-bold tracking-wider text-ink-muted uppercase">{g.title}</h3>
                <div className="grid grid-cols-3 gap-2">
                  {g.links.map(([href, label, icon]) => (
                    <Link
                      key={href}
                      href={href}
                      aria-current={isAt(path, href) ? 'page' : undefined}
                      className="grid min-h-[76px] place-items-center content-center gap-1 rounded-2xl border-2 border-navy bg-white p-1.5 text-center text-[13px] font-bold shadow-[0_2px_0_var(--color-navy)] active:translate-y-0.5 active:shadow-none aria-[current=page]:bg-soap-100"
                    >
                      <Icon name={icon} />
                      {label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            <SignOutButton className="flex min-h-12 items-center justify-center gap-2 rounded-xl font-semibold hover:bg-soap-100" />
          </div>
        </>
      )}
      <nav aria-label="Owner areas" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t-2 border-navy bg-white pb-[env(safe-area-inset-bottom)] text-ink-muted">
        {primary.slice(0, 4).map((a) => (
          <Link key={a.href} href={a.href} aria-current={a === current && !open ? 'page' : undefined} className={`${tab} aria-[current=page]:text-soap`}>
            {a === current && !open && pill}
            {a.label === 'Orders' && owing > 0 && (
              <span className="absolute top-2 left-[calc(50%+6px)] size-2.5 rounded-full border-2 border-navy bg-warning-300" aria-label={`${owing} ready orders owe money`} />
            )}
            <Icon name={a.icon} className="size-[22px]" />
            {a.label}
          </Link>
        ))}
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`${tab} ${moreActive ? 'text-soap' : ''}`}
        >
          {moreActive && pill}
          <Icon name="more" className="size-[22px]" />
          More
        </button>
      </nav>
    </div>
  );
}

export function AdminTabs() {
  const path = usePathname();
  const { tabs, label } = areaOf(path);
  // Money, Staff and Setup draw their own tabs under their heading.
  if (!tabs.length || ['Money', 'Staff', 'Setup'].includes(label)) return null;
  return (
    <nav aria-label="Sections" className="mb-4 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map(([href, label]) => {
        const active = isAt(path, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`-mb-px shrink-0 border-b-[3px] px-3 py-2.5 text-sm font-semibold whitespace-nowrap ${active ? 'border-soap text-soap' : 'border-transparent text-ink-muted hover:text-ink'}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
