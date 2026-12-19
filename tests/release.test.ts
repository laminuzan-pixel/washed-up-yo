import { describe, expect, it } from 'vitest';
import { manilaDay } from '@/domain/time';
import { advanceOrder, getOrder, payAndRelease, releaseOrder, statusBoard } from '@/modules/orders';
import { moneyTotals } from '@/modules/payments';
import { counterShop } from './counter';
import { dataOf } from './harness';

async function readyOrder(shop: Awaited<ReturnType<typeof counterShop>>, orderId: string) {
  dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
  dataOf(await advanceOrder(shop.ctx(shop.vangie), { orderId }));
}

describe('release (prototype "Paid drop-off")', () => {
  it('releases a fully paid Ready order to Collected and records who released it', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('arthur', { Regular: 18.5, White: 3 }, { payment: { method: 'cash', offered: 100000 } }));
    await readyOrder(shop, orderId);
    shop.tick(60);
    expect(await releaseOrder(shop.ctx(shop.vangie), { orderId })).toMatchObject({ kind: 'success', title: 'WUY-00001 released to arthur' });
    const o = await getOrder(shop.db, orderId);
    expect(o!.status).toBe('collected');
    expect(o!.history.at(-1)).toMatchObject({ kind: 'release', to: 'collected', by: 'Vangie' });
    expect((await statusBoard(shop.db, shop.now())).collected.map((c) => c.number)).toEqual(['WUY-00001']);
  });

  it('refuses orders that aren’t Ready', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('arthur', { Regular: 5 }, { payment: { method: 'cash' } }));
    expect(await releaseOrder(shop.ctx(shop.vangie), { orderId })).toMatchObject({ kind: 'error', title: 'WUY-00001 isn’t Ready', detail: 'It’s Received. Only Ready orders can be released.' });
    expect(await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'cash' })).toMatchObject({ kind: 'error', title: 'WUY-00001 isn’t Ready' });
  });
});

describe('"Take ₱X and release" (prototype "Pay on pickup")', () => {
  it('refuses plain release while money is due, keeps a short payment without releasing, then releases with GCash change', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('pheng', { White: 6.35 }));
    await readyOrder(shop, orderId);

    expect(await releaseOrder(shop.ctx(shop.vangie), { orderId })).toMatchObject({
      kind: 'error',
      title: '₱265.00 still due on WUY-00001',
      detail: 'Use “Take ₱265.00 and release”.',
    });

    const short = await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'gcash', offered: 20000 });
    expect(short).toMatchObject({ kind: 'warning', title: '₱200.00 GCash received · not released', detail: '₱65.00 still due on WUY-00001.' });
    expect(await getOrder(shop.db, orderId)).toMatchObject({ status: 'ready', due: 6500, paymentStatus: 'Partial' });

    const done = await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'gcash', offered: 10000 });
    expect(done).toMatchObject({
      kind: 'success',
      title: '₱65.00 received · WUY-00001 released to pheng',
      detail: 'Marked Collected. Give ₱35.00 change in cash.',
      data: { released: true, change: 3500 },
    });
    expect(await getOrder(shop.db, orderId)).toMatchObject({ status: 'collected', due: 0, paymentStatus: 'Paid' });
    expect(await moneyTotals(shop.db, manilaDay(shop.now()))).toEqual({ cash: -3500, gcash: 30000 });
  });

  it('takes the full balance and releases when the amount is left empty', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('ric', { Regular: 5 }));
    await readyOrder(shop, orderId);
    expect(await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'cash' })).toMatchObject({ kind: 'success', title: '₱161.00 received · WUY-00001 released to ric' });
  });

  it('points to plain Release when nothing is due', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('ric', { Regular: 5 }, { payment: { method: 'cash' } }));
    await readyOrder(shop, orderId);
    expect(await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'cash' })).toMatchObject({ kind: 'error', title: 'Nothing is due on WUY-00001', detail: 'Use Release.' });
  });
});

describe('"Take ₱X and release" with a split', () => {
  it('takes GCash and cash for the rest, gives change from the cash, and releases', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('pheng', { White: 6.35 }));
    await readyOrder(shop, orderId);
    // ₱265 due: ₱100 GCash, ₱200 cash for the ₱165 rest.
    expect(await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'split', gcash: 10000, offered: 20000 })).toMatchObject({
      kind: 'success',
      title: '₱100.00 GCash + ₱165.00 cash received · WUY-00001 released to pheng',
      detail: 'Marked Collected. Give ₱35.00 change in cash.',
      data: { amount: 26500, change: 3500, due: 0, released: true },
    });
    const o = await getOrder(shop.db, orderId);
    expect(o!.status).toBe('collected');
    expect(o!.payments.map((p) => [p.method, p.amount]).sort()).toEqual([['cash', 16500], ['gcash', 10000]]);
  });

  it('keeps both payments but doesn’t release when the cash falls short', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('pheng', { White: 6.35 }));
    await readyOrder(shop, orderId);
    expect(await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'split', gcash: 10000, offered: 10000 })).toMatchObject({
      kind: 'warning',
      title: '₱100.00 GCash + ₱100.00 cash received · not released',
      detail: '₱65.00 still due on WUY-00001.',
    });
    expect(await getOrder(shop.db, orderId)).toMatchObject({ status: 'ready', due: 6500 });
  });

  it('refuses no GCash, or more GCash than is due, and takes nothing', async () => {
    const shop = await counterShop();
    const { orderId } = dataOf(await shop.order('pheng', { White: 6.35 }, { payment: { method: 'cash', offered: 10000 } }));
    await readyOrder(shop, orderId);
    expect(await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'split', gcash: 0 })).toMatchObject({ kind: 'error', field: 'gcash' });
    // ₱165 is still due after the ₱100 paid at drop-off.
    expect(await payAndRelease(shop.ctx(shop.vangie), { orderId, method: 'split', gcash: 20000 })).toMatchObject({ kind: 'error', field: 'gcash', title: 'GCash can be at most ₱165.00' });
    expect(await getOrder(shop.db, orderId)).toMatchObject({ status: 'ready', due: 16500 });
  });
});
