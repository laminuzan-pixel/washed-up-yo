import 'server-only';
import { cookies } from 'next/headers';
import { getDb } from '@/db';
import type { Ctx } from '@/db/write';
import { deviceActor, findDevice } from '@/modules/identity';

export const DEVICE_COOKIE = 'wuy_device';

/** The shop device this browser is signed in as, if any. */
export async function currentDevice() {
  const token = (await cookies()).get(DEVICE_COOKIE)?.value;
  return token ? findDevice(getDb(), token) : null;
}

/** The command context for the person at the counter, or null when nobody has entered a PIN. */
export async function counterCtx(): Promise<Ctx | null> {
  const device = await currentDevice();
  if (!device) return null;
  const db = getDb();
  const now = new Date();
  const actor = await deviceActor(db, device.id, now);
  return actor ? { db, actor, now } : null;
}

export { noActiveStaff } from '@/modules/identity';
