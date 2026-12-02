import { describe, expect, it } from 'vitest';
import { listServices, saveService } from '@/modules/catalog';
import { peso, parsePesos } from '@/domain/money';
import { dataOf, freshShop } from './harness';

describe('service price list', () => {
  it('starts with the three workbook services', async () => {
    const shop = await freshShop();
    const services = await listServices(shop.db);
    expect(services.map((s) => [s.name, s.unit, s.rate, s.active])).toEqual([
      ['Comforter', 'kg', 7000, true],
      ['Regular', 'kg', 3000, true],
      ['White', 'kg', 4000, true],
    ]);
  });

  it('lets an owner add a per-piece service with a minimum charge', async () => {
    const shop = await freshShop();
    const r = await saveService(shop.ctx(shop.jake), { name: 'Shoes', unit: 'piece', rate: 15000, minimumCharge: 20000, active: true });
    expect(r).toMatchObject({ kind: 'success', title: 'Shoes saved' });
    const shoes = (await listServices(shop.db)).find((s) => s.name === 'Shoes');
    expect(shoes).toMatchObject({ unit: 'piece', rate: 15000, minimumCharge: 20000, active: true });
  });

  it('edits and deactivates a service', async () => {
    const shop = await freshShop();
    const regular = (await listServices(shop.db)).find((s) => s.name === 'Regular')!;
    dataOf(await saveService(shop.ctx(shop.jake), { id: regular.id, name: 'Regular', unit: 'kg', rate: 3500, minimumCharge: 0, active: false }));
    const after = (await listServices(shop.db)).find((s) => s.id === regular.id)!;
    expect(after).toMatchObject({ rate: 3500, active: false });
    expect((await listServices(shop.db, { activeOnly: true })).map((s) => s.name)).not.toContain('Regular');
  });

  it('refuses an invalid rate with the error on the rate field, and saves nothing', async () => {
    const shop = await freshShop();
    const r = await saveService(shop.ctx(shop.jake), { name: 'Bag', unit: 'piece', rate: 0, minimumCharge: 0, active: true });
    expect(r).toMatchObject({ kind: 'error', field: 'rate', title: 'Enter a rate above ₱0' });
    expect((await listServices(shop.db)).map((s) => s.name)).not.toContain('Bag');
  });

  it('refuses a blank name and a negative minimum charge on their fields', async () => {
    const shop = await freshShop();
    expect(await saveService(shop.ctx(shop.jake), { name: '  ', unit: 'kg', rate: 100, minimumCharge: 0, active: true })).toMatchObject({ kind: 'error', field: 'name' });
    expect(await saveService(shop.ctx(shop.jake), { name: 'X', unit: 'kg', rate: 100, minimumCharge: -1, active: true })).toMatchObject({ kind: 'error', field: 'minimumCharge' });
  });
});

describe('money at the edge', () => {
  it('formats centavos as pesos with two decimals', () => {
    expect(peso(71900)).toBe('₱719.00');
    expect(peso(100050)).toBe('₱1,000.50');
  });
  it('parses typed pesos into centavos', () => {
    expect(parsePesos('1,000.5')).toBe(100050);
    expect(parsePesos('')).toBeUndefined();
    expect(parsePesos('abc')).toBeNaN();
  });
});
