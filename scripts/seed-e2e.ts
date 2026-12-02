// Builds a fresh database for the end-to-end tests and the shop-device cookie they use.
// Run by Playwright's webServer before the dev server starts (DATABASE_URL=pglite:./.pglite-e2e).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { getDb } from '../src/db';
import { seedOwner, seedReference } from '../src/db/seed';
import type { Actor } from '../src/domain/result';
import { recordAdjustment } from '../src/modules/cash';
import { addStaff, deviceActor, enterPin, registerDevice } from '../src/modules/identity';
import { advanceOrder, placeOrder } from '../src/modules/orders';
import { listServices } from '../src/modules/catalog';
import { saveVoucher } from '../src/modules/vouchers';

const dir = (process.env.DATABASE_URL ?? '').replace(/^pglite:/, '');
if (!dir.includes('e2e')) throw new Error('Refusing to seed: DATABASE_URL must point at the e2e database.');
rmSync(dir, { recursive: true, force: true });

const db = getDb();
await migrate(db as never, { migrationsFolder: 'drizzle' });
await seedReference(db);
const jakeId = await seedOwner(db, { name: 'Jake', email: 'jake@wuy.test', password: 'e2e-password-only' });
const now = new Date();
const owner: Actor = { kind: 'owner', ownerId: jakeId };
const ok = <T>(r: { kind: string; data?: T; title: string }) => {
  if (r.kind !== 'success' && r.kind !== 'warning') throw new Error(r.title);
  return r.data as T;
};

const { deviceId, token } = ok(await registerDevice({ db, actor: owner, now }, { name: 'Counter tablet' }));
const { id: vangieId } = ok<{ id: string }>(await addStaff({ db, actor: owner, now }, { name: 'Vangie', pin: '1111' }));
ok(await enterPin({ db, now }, { deviceId, person: `staff:${vangieId}`, pin: '1111' }));
const vangie = (await deviceActor(db, deviceId, now))!;

ok(await recordAdjustment({ db, actor: owner, now }, { target: 'drawer', amount: 200000, reason: 'Starting cash' }));
ok(
  await saveVoucher({ db, actor: owner, now }, { code: 'TEN10', kind: 'percent', value: 10, minimumServices: 0, startsOn: null, endsOn: '2026-10-31', useLimit: null, oncePerCustomer: false, active: true }),
);

// pheng's 6.35 kg White, unpaid and Ready: the "Take ₱265.00 and release" case.
const white = (await listServices(db)).find((s) => s.name === 'White')!;
const { orderId } = ok<{ orderId: string }>(await placeOrder({ db, actor: vangie, now }, { customer: { name: 'pheng' }, lines: [{ serviceId: white.id, quantity: 6.35 }], payment: { method: 'later' } }));
ok(await advanceOrder({ db, actor: vangie, now }, { orderId }));
ok(await advanceOrder({ db, actor: vangie, now }, { orderId }));

mkdirSync('e2e/.auth', { recursive: true });
writeFileSync(
  'e2e/.auth/device.json',
  JSON.stringify({ cookies: [{ name: 'wuy_device', value: token, domain: 'localhost', path: '/', expires: -1, httpOnly: true, secure: false, sameSite: 'Lax' }], origins: [] }),
);
writeFileSync('e2e/.auth/seed.json', JSON.stringify({ readyOrderId: orderId }));
await (db as unknown as { $client: { close(): Promise<void> } }).$client.close();
console.log('E2E database ready.');
process.exit(0);
