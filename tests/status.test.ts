import { describe, expect, it } from 'vitest';
import { addStaff, deviceActor, enterPin } from '@/modules/identity';
import { advanceOrder, getOrder, moveOrders, releaseOrder, searchOrders, statusBoard, undoStatusChange } from '@/modules/orders';
import { takePayment } from '@/modules/payments';
import { counterShop } from './counter';
import { dataOf } from './harness';

describe('status moves', () => {
  it('moves one step at a time: Received → Washing → Ready, recording who and when', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('arthur', { Regular: 5 }));
    expect(await advanceOrder(shop.ctx(shop.vangie), { orderId })).toMatchObject({ kind: 'success', title: 'WUY-00001 moved to Washing', undoable: true });
    shop.tick(60);
    expect(await advanceOrder(shop.ctx(shop.vangie), { orderId })).toMatchObject({ title: 'WUY-00001 moved to Ready' });
    const o = await getOrder(shop.db, orderId);
    expect(o!.status).toBe('ready');
    expect(o!.history.map((h) => [h.from, h.to, h.by, h.at.toISOString()])).toEqual([
      ['received', 'washing', 'Vangie', '2026-11-14T01:00:00.000Z'],
      ['washing', 'ready', 'Vangie', '2026-11-14T01:01:00.000Z'],
    ]);
    expect((await statusBoard(shop.db, shop.now())).ready.map((c) => c.number)).toEqual(['WUY-00001']);
  });

  it('refuses to move a Ready order on (that is a release) and a Collected order at all', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('arthur', { Regular: 5 }, { payment: { method: 'cash' } }));
    await advanceOrder(shop.ctx(shop.vangie), { orderId });
    await advanceOrder(shop.ctx(shop.vangie), { orderId });
    expect(await advanceOrder(shop.ctx(shop.vangie), { orderId })).toMatchObject({ kind: 'error', title: 'WUY-00001 is already Ready', detail: 'Use Release when the customer picks it up.' });
    dataOf(await releaseOrder(shop.ctx(shop.vangie), { orderId }));
    expect(await advanceOrder(shop.ctx(shop.vangie), { orderId })).toMatchObject({ kind: 'error', title: 'WUY-00001 is Collected' });
  });
});

describe('undo', () => {
  it('reverts the last move within 15 seconds', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('jobel', { White: 6 }));
    await advanceOrder(shop.ctx(shop.vangie), { orderId });
    shop.tick(14);
    expect(await undoStatusChange(shop.ctx(shop.vangie), { orderId })).toMatchObject({ kind: 'success', title: 'WUY-00001 is back to Received' });
    expect((await getOrder(shop.db, orderId))!.status).toBe('received');
    // The undo itself is not undoable.
    expect(await undoStatusChange(shop.ctx(shop.vangie), { orderId })).toMatchObject({ kind: 'error', title: 'Nothing to undo' });
  });

  it('is refused after the 15-second window', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('jobel', { White: 6 }));
    await advanceOrder(shop.ctx(shop.vangie), { orderId });
    shop.tick(16);
    expect(await undoStatusChange(shop.ctx(shop.vangie), { orderId })).toMatchObject({ kind: 'error', title: 'Too late to undo' });
    expect((await getOrder(shop.db, orderId))!.status).toBe('washing');
  });

  it('is refused for a different person', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('jobel', { White: 6 }));
    await advanceOrder(shop.ctx(shop.vangie), { orderId });
    const { id } = dataOf(await addStaff(shop.ctx(shop.jake), { name: 'Rose', pin: '2222' }));
    await enterPin({ db: shop.db, now: shop.now() }, { deviceId: shop.deviceId, person: `staff:${id}`, pin: '2222' });
    const rose = (await deviceActor(shop.db, shop.deviceId, shop.now()))!;
    expect(await undoStatusChange(shop.ctx(rose), { orderId })).toMatchObject({ kind: 'error', title: 'Can’t undo someone else’s move' });
  });

  it('is refused once something else touched the order', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('jobel', { White: 6 }));
    await advanceOrder(shop.ctx(shop.vangie), { orderId });
    shop.tick(3);
    dataOf(await takePayment(shop.ctx(shop.vangie), { orderId, method: 'cash', offered: 10000 }));
    expect(await undoStatusChange(shop.ctx(shop.vangie), { orderId })).toMatchObject({ kind: 'error', title: 'Can’t undo' });
  });
});

describe('order search', () => {
  it('finds by order number, customer name or phone', async () => {
    const shop = await counterShop();
    await shop.order('arthur', { Regular: 5 });
    await shop.order('Pheng', { White: 6.35 }, { customer: { name: 'Pheng', phone: '0917-123-4567' } });
    expect((await searchOrders(shop.db, 'WUY-00002')).map((c) => c.customerName)).toEqual(['Pheng']);
    expect((await searchOrders(shop.db, '1')).map((c) => c.customerName)).toEqual(['arthur']);
    expect((await searchOrders(shop.db, 'PHE')).map((c) => c.number)).toEqual(['WUY-00002']);
    expect((await searchOrders(shop.db, '1234567')).map((c) => c.number)).toEqual(['WUY-00002']);
  });
});

describe('moving several orders at once', () => {
  it('moves each order one step and refuses ones that changed stage or still owe', async () => {
    const shop = await counterShop();
    const a = dataOf(await shop.order('arthur', { Regular: 5 }, { payment: { method: 'cash' } })).orderId;
    const b = dataOf(await shop.order('bea', { White: 4 })).orderId;
    const c = dataOf(await shop.order('carlo', { Regular: 6 }, { payment: { method: 'cash' } })).orderId;
    await advanceOrder(shop.ctx(shop.vangie), { orderId: c }); // c is already Washing

    expect(await moveOrders(shop.ctx(shop.jake), { orderIds: [a, b, c], from: 'received' })).toMatchObject({
      kind: 'warning',
      title: '2 orders moved to Washing, 1 didn’t',
      detail: 'WUY-00003 is already Washing. Someone moved it. The list is up to date now.',
    });
    expect((await getOrder(shop.db, c))!.status).toBe('washing');

    expect(await moveOrders(shop.ctx(shop.jake), { orderIds: [a, b, c], from: 'washing' })).toMatchObject({ kind: 'success', title: '3 orders moved to Ready' });
    // b was placed pay-later, so releasing it is refused while a goes out.
    expect(await moveOrders(shop.ctx(shop.jake), { orderIds: [a, b], from: 'ready' })).toMatchObject({ kind: 'warning', title: '1 order moved to Collected, 1 didn’t' });
    expect((await getOrder(shop.db, a))!.status).toBe('collected');
    expect((await getOrder(shop.db, b))!.status).toBe('ready');
  });
});
