import { redirect } from 'next/navigation';
import { currentDevice } from '@/server/device';

/**
 * Counter screens need this browser to be the shop device. Offline, the service worker serves the page it kept, and the
 * tablet works from its own copy until it can sync again.
 */
export default async function CounterLayout({ children }: { children: React.ReactNode }) {
  if (!(await currentDevice())) redirect('/login');
  return <div className="flex min-h-dvh flex-col">{children}</div>;
}
