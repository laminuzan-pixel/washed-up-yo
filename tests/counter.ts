import type { Actor } from '@/domain/result';
import { listServices } from '@/modules/catalog';
import { addStaff, deviceActor, enterPin, registerDevice } from '@/modules/identity';
import { placeOrder, voidOrder } from '@/modules/orders';
import { dataOf, freshShop } from './harness';

type ServiceName = 'Regular' | 'White' | 'Comforter';

/** A shop with Vangie clocked in on the tablet, and helpers to place orders as her. */
export async function counterShop() {
  const shop = await freshShop();
  const { deviceId } = dataOf(await registerDevice(shop.ctx(shop.jake), { name: 'Tablet' }));
  const { id } = dataOf(await addStaff(shop.ctx(shop.jake), { name: 'Vangie', pin: '1111' }));
  dataOf(await enterPin({ db: shop.db, now: shop.now() }, { deviceId, person: `staff:${id}`, pin: '1111' }));
  const vangie = (await deviceActor(shop.db, deviceId, shop.now())) as Actor;
  const svc = Object.fromEntries((await listServices(shop.db)).map((s) => [s.name, s.id])) as Record<ServiceName, string>;
  const lines = (q: Partial<Record<ServiceName, number>>) =>
    Object.entries(q).map(([name, quantity]) => ({ serviceId: svc[name as ServiceName], quantity: quantity! }));
  /** Places an order as Vangie, paying later unless told otherwise. */
  const order = async (customer: string, q: Partial<Record<ServiceName, number>>, extra: Partial<Parameters<typeof placeOrder>[1]> = {}) =>
    placeOrder(shop.ctx(vangie), { customer: { name: customer }, lines: lines(q), payment: { method: 'later' }, ...extra });
  return { ...shop, deviceId, vangie, svc, lines, order };
}

/** Voids an order and confirms it, as the owner does on screen (every void asks first). */
export async function voidConfirmed(ctx: Parameters<typeof voidOrder>[0], input: { orderId: string; reason: string }) {
  const ask = await voidOrder(ctx, input);
  return ask.kind === 'confirm' ? voidOrder(ctx, { ...input, confirmToken: ask.token }) : ask;
}
