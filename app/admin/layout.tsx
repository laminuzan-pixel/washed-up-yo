import Image from 'next/image';
import Link from 'next/link';
import { manilaDateTime } from '@/domain/time';
import { tabletOffline } from '@/modules/identity';
import { statusBoard } from '@/modules/orders';
import { listSyncProblems } from '@/modules/sync';
import { currentDevice } from '@/server/device';
import { requireOwner } from '@/server/session';
import { Icon } from '@/ui/icons';
import logo from '@/ui/washed-up-logo.webp';
import { AdminBottomTabs, AdminNav, AdminTabs } from './nav';
import { SignOutButton } from './sign-out';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await requireOwner();
  const [board, device, offline, problems] = await Promise.all([statusBoard(me.db, me.now), currentDevice(), tabletOffline(me.db, me.now), listSyncProblems(me.db)]);
  // The Orders badge: ready orders that still owe money.
  const owing = board.ready.filter((c) => c.due > 0).length;
  const onDevice = !!device;
  return (
    <div className="min-h-screen pb-24 lg:pb-0">
      <header className="no-print sticky top-0 z-20 border-b-2 border-navy bg-white shadow-[0_3px_0_var(--color-aqua)]">
        <div className="mx-auto flex max-w-7xl items-center gap-2 py-1.5 pr-3 pl-4 lg:px-6">
          <Link href="/admin" aria-label="Washed Up Yo, Today" className="shrink-0">
            <Image src={logo} alt="Washed Up Yo" preload className="h-12 w-auto lg:h-14" sizes="84px" />
          </Link>
          <AdminNav owing={owing} />
          <form action="/admin/orders" role="search" className="ml-auto hidden w-72 items-center gap-2 rounded-xl border border-line-strong bg-white px-3 focus-within:border-soap focus-within:ring-2 focus-within:ring-brand-200 xl:flex">
            <Icon name="search" className="size-[18px] text-ink-muted" />
            <input name="q" aria-label="Find an order or customer" placeholder="Find an order or customer" className="min-h-11 w-full bg-transparent text-[15px] outline-none placeholder:text-ink-muted" />
          </form>
          <Link href="/admin/orders" aria-label="Find an order or customer" className="ml-auto grid size-11 place-items-center rounded-xl hover:bg-soap-100 xl:hidden">
            <Icon name="search" />
          </Link>
          {/* Only on the shop tablet: leaving signs the owner out so staff can't reach these pages. */}
          {onDevice && (
            <SignOutButton to="/counter" icon="device" className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl border-2 border-navy px-3 text-sm font-bold whitespace-nowrap hover:bg-soap-100">
              <span className="sm:hidden">Counter</span>
              <span className="hidden sm:inline">Back to counter</span>
            </SignOutButton>
          )}
          <span className="flex items-center gap-2 text-sm font-bold">
            <span className="hidden lg:inline">{me.name}</span>
            <span className="grid size-9 place-items-center rounded-full border-2 border-navy bg-aqua font-display font-semibold" aria-hidden="true">
              {me.name.slice(0, 1).toUpperCase()}
            </span>
          </span>
        </div>
      </header>
      {(offline || problems.length > 0) && (
        <div role="status" className="no-print border-b border-warning-300 bg-warning-100 text-[15px] text-ink">
          <div className="mx-auto flex max-w-[1288px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 lg:px-6">
            {offline && (
              <p className="m-0">
                <b>Shop tablet offline since {manilaDateTime(offline.since)}.</b> Changes you make here may clash with the counter.
                {offline.waiting > 0 && ` It last reported ${offline.waiting} change${offline.waiting === 1 ? '' : 's'} waiting.`}
              </p>
            )}
            {problems.length > 0 && (
              <Link href="/admin/device" className="font-bold text-warning underline underline-offset-2">
                {problems.length} sync problem{problems.length === 1 ? '' : 's'} to look at
              </Link>
            )}
          </div>
        </div>
      )}
      {/* 1240px of content, as on the canvas pages. */}
      <main className="mx-auto max-w-[1288px] p-4 lg:px-6 lg:py-6">
        <AdminTabs />
        {children}
      </main>
      <AdminBottomTabs owing={owing} />
    </div>
  );
}
