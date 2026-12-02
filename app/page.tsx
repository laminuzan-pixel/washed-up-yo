import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAuth } from '@/server/auth';
import { currentDevice } from '@/server/device';

export default async function Home() {
  if (await currentDevice()) redirect('/counter');
  if (await getAuth().api.getSession({ headers: await headers() })) redirect('/admin');
  redirect('/login');
}
