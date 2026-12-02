// The shop device's sync: it posts its waiting changes and gets back fresh data. See src/modules/sync.ts.
import { getDb } from '@/db';
import { localSchema } from '@/db/migrations';
import { handleSync, parseSyncRequest } from '@/modules/sync';
import { currentDevice } from '@/server/device';

export async function POST(request: Request) {
  const device = await currentDevice();
  if (!device) return Response.json({ error: 'This browser isn’t the shop device' }, { status: 401 });
  const req = parseSyncRequest(await request.json().catch(() => null), device.id);
  if (!req) return Response.json({ error: 'That sync request was malformed' }, { status: 400 });
  return Response.json(await handleSync(getDb(), device.id, new Date(), req, localSchema()));
}
