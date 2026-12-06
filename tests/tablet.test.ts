// Seam: the shop device's own copy of the data, synced to the shop through the same handler the API route uses.
import { describe, expect, it } from 'vitest';
import { localSchema } from '@/db/migrations';
import { setOwnerPin } from '@/modules/identity';
import { statusBoard } from '@/modules/orders';
import { handleSync, type SyncRequest, type SyncResponse } from '@/modules/sync';
import { createTablet, prepareLocal } from '@/offline/tablet';
import { counterShop } from './counter';
import { dataOf, freshShop } from './harness';

/** A tablet with an empty local database, reaching the shop while `online` is true. */
async function tabletFor(shop: Awaited<ReturnType<typeof counterShop>>) {
  const local = (await freshShop()).db;
  await prepareLocal(local);
  const link = { online: true, during: null as null | (() => Promise<unknown>), last: null as null | SyncResponse };
  const tablet = createTablet(local, {
    now: () => shop.now(),
    send: async (req: SyncRequest) => {
      if (!link.online) throw new TypeError('Failed to fetch');
      const res = await handleSync(shop.db, shop.deviceId, shop.now(), req, localSchema());
      link.last = res;
      await link.during?.();
      return res;
    },
  });
  return { tablet, local, link };
}

const vangieRef = (shop: Awaited<ReturnType<typeof counterShop>>) => `staff:${shop.vangie.kind === 'staff' ? shop.vangie.staffId : ''}`;

describe('the shop device’s own copy', () => {
  it('gets the shop’s open orders on its first sync, and signs staff in with their PIN without internet', async () => {
    const shop = await counterShop();
    dataOf(await shop.order('Maria', { Regular: 5 }));
    const { tablet, local, link } = await tabletFor(shop);
    expect(await tablet.sync()).toMatchObject({ ok: true });

    link.online = false;
    expect((await statusBoard(local, shop.now())).received.map((c) => c.customerName)).toEqual(['Maria']);
    expect(await tablet.run('enterPin', { person: vangieRef(shop), pin: '0000' })).toMatchObject({ kind: 'error', title: 'Wrong PIN' });
    dataOf(await tablet.run('enterPin', { person: vangieRef(shop), pin: '1111' }));
    expect(await tablet.actor()).toMatchObject({ kind: 'staff', staffId: shop.vangie.kind === 'staff' && shop.vangie.staffId });
  });

  it('shows work done offline at once, keeps it waiting, and hands it to the shop on the next sync with its reserved number', async () => {
    const shop = await counterShop();
    const { tablet, local, link } = await tabletFor(shop);
    await tablet.sync();
    link.online = false;
    dataOf(await tablet.run('enterPin', { person: vangieRef(shop), pin: '1111' }));
    const placed = dataOf(await tablet.run('placeOrder', { customer: { name: 'Ana' }, lines: shop.lines({ Regular: 4 }), payment: { method: 'cash' } }));

    expect(placed).toMatchObject({ number: 'WUY-00001' });
    expect((await statusBoard(local, shop.now())).received.map((c) => [c.number, c.customerName])).toEqual([['WUY-00001', 'Ana']]);
    expect(await tablet.sync()).toMatchObject({ ok: false });
    expect(await tablet.status()).toMatchObject({ waiting: 2 });

    link.online = true;
    expect(await tablet.sync()).toMatchObject({ ok: true });
    expect(await tablet.status()).toMatchObject({ waiting: 0, lastSyncAt: shop.now() });
    expect((await statusBoard(shop.db, shop.now())).received.map((c) => [c.number, c.customerName, c.due])).toEqual([['WUY-00001', 'Ana', 0]]);
  });

  it('started over with empty storage, carries on after the order numbers it already used', async () => {
    const shop = await counterShop();
    const first = await tabletFor(shop);
    await first.tablet.sync();
    dataOf(await first.tablet.run('enterPin', { person: vangieRef(shop), pin: '1111' }));
    dataOf(await first.tablet.run('placeOrder', { customer: { name: 'Ana' }, lines: shop.lines({ Regular: 4 }), payment: { method: 'later' } }));
    await first.tablet.sync();

    const again = await tabletFor(shop);
    await again.tablet.sync();
    dataOf(await again.tablet.run('enterPin', { person: vangieRef(shop), pin: '1111' }));
    expect(dataOf(await again.tablet.run('placeOrder', { customer: { name: 'Ben' }, lines: shop.lines({ Regular: 2 }), payment: { method: 'later' } }))).toMatchObject({ number: 'WUY-00002' });
  });

  it('keeps a wrong-PIN lockout through a download from the shop', async () => {
    const shop = await counterShop();
    const { tablet } = await tabletFor(shop);
    await tablet.sync();
    for (let i = 0; i < 5; i++) await tablet.run('enterPin', { person: vangieRef(shop), pin: '0000' });

    await tablet.sync({ download: true });

    expect(await tablet.run('enterPin', { person: vangieRef(shop), pin: '1111' })).toMatchObject({ kind: 'error', title: 'Too many wrong PINs' });
  });

  it('checks in every sync but downloads fresh data only after sending work, when asked, or every 10 minutes', async () => {
    const shop = await counterShop();
    const { tablet, local } = await tabletFor(shop);
    await tablet.sync();
    dataOf(await shop.order('Maria', { Regular: 5 }));
    const onBoard = async () => (await statusBoard(local, shop.now())).received.map((c) => c.customerName);

    shop.tick(60);
    await tablet.sync();
    expect(await onBoard()).toEqual([]);
    await tablet.sync({ download: true });
    expect(await onBoard()).toEqual(['Maria']);

    dataOf(await shop.order('Ana', { Regular: 2 }));
    shop.tick(11 * 60);
    await tablet.sync();
    expect(await onBoard()).toEqual(['Maria', 'Ana']);
  });

  it('keeps its copy when nothing changed at the shop since its last download, without pulling it again', async () => {
    const shop = await counterShop();
    const { tablet, local, link } = await tabletFor(shop);
    await tablet.sync();
    const onBoard = async () => (await statusBoard(local, shop.now())).received.map((c) => c.customerName);

    shop.tick(11 * 60);
    await tablet.sync();
    expect(link.last?.snapshot).toMatchObject({ tables: null });

    dataOf(await shop.order('Maria', { Regular: 5 }));
    shop.tick(11 * 60);
    await tablet.sync();
    expect(link.last?.snapshot?.tables).not.toBeNull();
    expect(await onBoard()).toEqual(['Maria']);

    // Its own work always gets the shop's result back, even if the shop's copy came out the same.
    dataOf(await tablet.run('enterPin', { person: vangieRef(shop), pin: '1111' }));
    await tablet.sync();
    expect(link.last?.snapshot?.tables).not.toBeNull();
  });

  it('checks in every 15 minutes while open and not after closing, unless work is waiting, so the shop’s database can sleep', async () => {
    const shop = await counterShop();
    const { tablet, link } = await tabletFor(shop);
    expect(await tablet.idle()).toBe(false); // not set up yet
    await tablet.sync();
    expect(await tablet.idle()).toBe(true); // 09:00, Vangie's shift is 08:00–17:00, and it just checked in
    shop.tick(15 * 60);
    expect(await tablet.idle()).toBe(false);
    link.online = false;
    await tablet.sync();
    expect(await tablet.idle()).toBe(false); // a failed check-in is tried again at the next tick
    link.online = true;
    dataOf(await tablet.run('enterPin', { person: vangieRef(shop), pin: '1111' }));
    shop.tick(11 * 60 * 60);
    expect(await tablet.idle()).toBe(false); // 20:00, but her sign-in still waits to go up
    await tablet.sync();
    expect(await tablet.idle()).toBe(true);
  });

  it('keeps work done while a sync was on its way, and sends it before calling the sync done', async () => {
    const shop = await counterShop();
    const { tablet, local, link } = await tabletFor(shop);
    await tablet.sync();
    dataOf(await tablet.run('enterPin', { person: vangieRef(shop), pin: '1111' }));
    link.during = async () => {
      link.during = null;
      dataOf(await tablet.run('placeOrder', { customer: { name: 'Late' }, lines: shop.lines({ Regular: 2 }), payment: { method: 'later' } }));
    };

    await tablet.sync();

    expect((await statusBoard(local, shop.now())).received.map((c) => c.customerName)).toEqual(['Late']);
    expect(await tablet.status()).toMatchObject({ waiting: 0 });
    expect((await statusBoard(shop.db, shop.now())).received.map((c) => c.customerName)).toEqual(['Late']);
  });

  it('runs an owner’s void on the shop itself, after what is waiting, and says it needs internet without it', async () => {
    const shop = await counterShop();
    dataOf(await setOwnerPin(shop.ctx(shop.jake), { pin: '9999' }));
    const { tablet, local, link } = await tabletFor(shop);
    await tablet.sync();
    link.online = false;
    dataOf(await tablet.run('enterPin', { person: `owner:${shop.jake.kind === 'owner' ? shop.jake.ownerId : ''}`, pin: '9999' }));
    const { orderId } = dataOf(await tablet.run('placeOrder', { customer: { name: 'Ana' }, lines: shop.lines({ Regular: 4 }), payment: { method: 'later' } })) as { orderId: string };

    expect(await tablet.online('voidOrder', { orderId, reason: 'Duplicate' })).toMatchObject({ kind: 'error', title: 'This needs internet' });

    link.online = true;
    const ask = await tablet.online('voidOrder', { orderId, reason: 'Duplicate' });
    expect(ask).toMatchObject({ kind: 'confirm', title: 'Void WUY-00001?' });
    dataOf(await tablet.online('voidOrder', { orderId, reason: 'Duplicate', confirmToken: ask.kind === 'confirm' ? ask.token : '' }));
    expect((await statusBoard(local, shop.now())).received).toEqual([]);
    expect((await statusBoard(shop.db, shop.now())).received).toEqual([]);
  });
});
