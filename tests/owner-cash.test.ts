import { describe, expect, it } from 'vitest';
import { drawerFor, setGcashOwner } from '@/modules/cash';
import { moneyMoves } from '@/modules/ledger';
import { voidOrder } from '@/modules/orders';
import { ownerBalances } from '@/modules/owners';
import { editPayment, takePayment } from '@/modules/payments';
import { counterShop } from './counter';
import { dataOf } from './harness';

/** rey's 5 kg order (₱161.00), unpaid, with the drawer, Jake's balance and the ledger read back. */
async function ownerCashShop() {
  const shop = await counterShop();
  const { orderId } = dataOf(await shop.order('rey', { Regular: 5 }));
  const jakeId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
  const ericaId = shop.erica.kind === 'owner' ? shop.erica.ownerId : '';
  const drawer = async () => (await drawerFor(shop.db, shop.now())).expected;
  const balance = async (id: string) => (await ownerBalances(shop.db)).find((o) => o.ownerId === id)!.balance;
  return { ...shop, orderId, jakeId, ericaId, drawer, balance };
}

describe('cash an owner takes away from the counter', () => {
  it('is held by that owner: their balance moves toward owing the shop and the drawer stays as it was', async () => {
    const shop = await ownerCashShop();
    const before = await shop.drawer();
    dataOf(await takePayment(shop.ctx(shop.jake), { orderId: shop.orderId, method: 'cash', offered: 20000 }));
    expect(await shop.drawer()).toBe(before);
    expect(await shop.balance(shop.jakeId)).toBe(-16100);
    expect(await shop.balance(shop.ericaId)).toBe(0);
    const [move] = (await moneyMoves(shop.db)).filter((m) => m.kind === 'payment');
    expect(move).toMatchObject({ cash: 0, ownerId: shop.jakeId, ownerDelta: -16100, description: 'WUY-00001 · rey · cash held by Jake' });
  });

  it('comes back out of that owner’s balance, not the drawer, when the order is voided', async () => {
    const shop = await ownerCashShop();
    dataOf(await takePayment(shop.ctx(shop.jake), { orderId: shop.orderId, method: 'cash' }));
    const before = await shop.drawer();
    // Erica voids it; the refund still comes from the cash Jake holds.
    const ask = await voidOrder(shop.ctx(shop.erica), { orderId: shop.orderId, reason: 'Duplicate' });
    expect(ask).toMatchObject({ kind: 'confirm', detail: 'Refund: ₱161.00 cash from Jake. The order is kept, marked Voided.' });
    dataOf(await voidOrder(shop.ctx(shop.erica), { orderId: shop.orderId, reason: 'Duplicate', confirmToken: ask.kind === 'confirm' ? ask.token : '' }));
    expect(await shop.drawer()).toBe(before);
    expect(await shop.balance(shop.jakeId)).toBe(0);
    expect(await shop.balance(shop.ericaId)).toBe(0);
  });

  it('leaves GCash with the GCash account’s owner, as before', async () => {
    const shop = await ownerCashShop();
    dataOf(await setGcashOwner(shop.ctx(shop.jake), { ownerId: shop.ericaId }));
    const before = await shop.drawer();
    dataOf(await takePayment(shop.ctx(shop.jake), { orderId: shop.orderId, method: 'gcash' }));
    expect(await shop.drawer()).toBe(before);
    expect(await shop.balance(shop.ericaId)).toBe(-16100);
    expect(await shop.balance(shop.jakeId)).toBe(0);
  });

  it('goes to the GCash account’s owner instead once the payment is changed to GCash', async () => {
    const shop = await ownerCashShop();
    dataOf(await setGcashOwner(shop.ctx(shop.jake), { ownerId: shop.ericaId }));
    dataOf(await takePayment(shop.ctx(shop.jake), { orderId: shop.orderId, method: 'cash' }));
    const [p] = (await moneyMoves(shop.db)).filter((m) => m.kind === 'payment');
    const paymentId = (await shop.db.query.payment.findFirst())!.id;
    expect(p.ownerId).toBe(shop.jakeId);
    dataOf(await editPayment(shop.ctx(shop.jake), { paymentId, amount: 16100, method: 'gcash', reason: 'Was GCash' }));
    expect(await shop.balance(shop.jakeId)).toBe(0);
    expect(await shop.balance(shop.ericaId)).toBe(-16100);
  });

  it('still goes into the drawer when taken at the counter, by staff or by an owner on the tablet', async () => {
    const shop = await ownerCashShop();
    const before = await shop.drawer();
    dataOf(await takePayment(shop.ctx({ ...shop.jake, deviceId: shop.deviceId }), { orderId: shop.orderId, method: 'cash', offered: 10000 }));
    dataOf(await takePayment(shop.ctx(shop.vangie), { orderId: shop.orderId, method: 'cash' }));
    expect(await shop.drawer()).toBe(before + 16100);
    expect(await shop.balance(shop.jakeId)).toBe(0);
  });
});
