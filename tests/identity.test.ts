import { describe, expect, it } from 'vitest';
import { saveService } from '@/modules/catalog';
import {
  addStaff,
  clockOut,
  deviceActor,
  disconnectDevice,
  enterPin,
  findDevice,
  listDevices,
  listPeople,
  registerDevice,
  setOwnerPin,
  setStaffPin,
  updateStaff,
} from '@/modules/identity';
import { attendanceReview } from '@/modules/attendance';
import { dataOf, freshShop } from './harness';

async function shopWithDevice() {
  const shop = await freshShop();
  const device = dataOf(await registerDevice(shop.ctx(shop.jake), { name: 'Counter tablet' }));
  const vangie = dataOf(await addStaff(shop.ctx(shop.jake), { name: 'Vangie', pin: '1111' })).id;
  const rose = dataOf(await addStaff(shop.ctx(shop.jake), { name: 'Rose', pin: '2222' })).id;
  dataOf(await setOwnerPin(shop.ctx(shop.jake), { pin: '9999' }));
  const pin = (person: string, p: string) => enterPin({ db: shop.db, now: shop.now() }, { deviceId: device.deviceId, person, pin: p });
  return { ...shop, deviceId: device.deviceId, token: device.token, vangie: `staff:${vangie}`, rose: `staff:${rose}`, jakeRef: `owner:${shop.jake.kind === 'owner' ? shop.jake.ownerId : ''}`, pin };
}

describe('shop device', () => {
  it('is registered by an owner and found again by its token', async () => {
    const shop = await shopWithDevice();
    expect(await findDevice(shop.db, shop.token)).toMatchObject({ id: shop.deviceId, name: 'Counter tablet' });
    expect(await findDevice(shop.db, 'not-a-token')).toBeNull();
  });

  it('has no actor until someone enters a PIN', async () => {
    const shop = await shopWithDevice();
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toBeNull();
  });

  it('can only be registered by an owner', async () => {
    const shop = await shopWithDevice();
    const staff = { kind: 'staff' as const, staffId: shop.vangie.slice(6), deviceId: shop.deviceId };
    expect(await registerDevice(shop.ctx(staff), { name: 'x' })).toMatchObject({ kind: 'error' });
  });

  it('is disconnected by either owner: its token stops working, nobody is at it, and a replacement carries on', async () => {
    const shop = await shopWithDevice();
    await shop.pin(shop.vangie, '1111');
    expect((await listDevices(shop.db, shop.now())).find((d) => d.id === shop.deviceId)).toMatchObject({ name: 'Counter tablet', by: 'Jake', atCounter: 'Vangie' });

    dataOf(await disconnectDevice(shop.ctx(shop.erica), { deviceId: shop.deviceId }));

    expect(await findDevice(shop.db, shop.token)).toBeNull();
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toBeNull();
    expect(await listDevices(shop.db, shop.now())).toEqual([]);
    const spare = dataOf(await registerDevice(shop.ctx(shop.jake), { name: 'Spare tablet' }));
    expect(await findDevice(shop.db, spare.token)).toMatchObject({ id: spare.deviceId });
    // A shift started on the lost tablet can still be ended on another one.
    expect(await clockOut({ db: shop.db, now: shop.now() }, { deviceId: spare.deviceId, person: shop.vangie, pin: '1111' })).toMatchObject({ kind: 'success' });
  });

  it('can only be disconnected by an owner', async () => {
    const shop = await shopWithDevice();
    const staff = { kind: 'staff' as const, staffId: shop.vangie.slice(6), deviceId: shop.deviceId };
    expect(await disconnectDevice(shop.ctx(staff), { deviceId: shop.deviceId })).toMatchObject({ kind: 'error' });
    expect(await findDevice(shop.db, shop.token)).not.toBeNull();
  });

  it('refuses to disconnect a device that is unknown or already disconnected', async () => {
    const shop = await shopWithDevice();
    expect(await disconnectDevice(shop.ctx(shop.jake), { deviceId: 'not-an-id' })).toMatchObject({ kind: 'error' });
    expect(await disconnectDevice(shop.ctx(shop.jake), { deviceId: '-'.repeat(36) })).toMatchObject({ kind: 'error' });
    expect(await disconnectDevice(shop.ctx(shop.jake), { deviceId: '00000000-0000-4000-8000-000000000000' })).toMatchObject({ kind: 'error' });
    dataOf(await disconnectDevice(shop.ctx(shop.jake), { deviceId: shop.deviceId }));
    expect(await disconnectDevice(shop.ctx(shop.jake), { deviceId: shop.deviceId })).toMatchObject({ kind: 'error' });
  });
});

describe('clock in, takeover and clock out', () => {
  it('clocks a staff member in with their PIN and makes them the active staff', async () => {
    const shop = await shopWithDevice();
    const r = await shop.pin(shop.vangie, '1111');
    expect(r).toMatchObject({ kind: 'success', title: 'Vangie clocked in at 9:00 AM', data: { action: 'clockIn' } });
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toEqual({ kind: 'staff', staffId: shop.vangie.slice(6), deviceId: shop.deviceId });
    const people = await listPeople(shop.db, shop.deviceId, shop.now());
    expect(people.find((p) => p.ref === shop.vangie)).toMatchObject({ clockedIn: true, active: true });
  });

  it('lets a clocked-in colleague take over the tablet without a second clock-in', async () => {
    const shop = await shopWithDevice();
    await shop.pin(shop.vangie, '1111');
    await shop.pin(shop.rose, '2222');
    shop.tick(60);
    const r = await enterPin({ db: shop.db, now: shop.now() }, { deviceId: shop.deviceId, person: shop.vangie, pin: '1111' });
    expect(r).toMatchObject({ kind: 'success', title: 'Vangie is at the counter', data: { action: 'takeover' } });
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toMatchObject({ kind: 'staff', staffId: shop.vangie.slice(6) });
  });

  it('clocks out and shows the hours worked this pay period', async () => {
    const shop = await shopWithDevice();
    await shop.pin(shop.vangie, '1111');
    shop.tick(8.5 * 3600);
    const r = await clockOut({ db: shop.db, now: shop.now() }, { deviceId: shop.deviceId, person: shop.vangie, pin: '1111' });
    expect(r).toMatchObject({ kind: 'success', title: 'Vangie clocked out at 5:30 PM', data: { hoursThisPeriod: 8.5 } });
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toBeNull();
    // Next day's clock-in reports the period's running total.
    shop.setNow('2026-11-15T08:00:00+08:00');
    const next = await enterPin({ db: shop.db, now: shop.now() }, { deviceId: shop.deviceId, person: shop.vangie, pin: '1111' });
    expect(next).toMatchObject({ data: { hoursThisPeriod: 8.5 }, detail: '8.5 h worked this pay period (Nov 1–15).' });
  });

  it('refuses to clock out someone who is not clocked in', async () => {
    const shop = await shopWithDevice();
    const r = await clockOut({ db: shop.db, now: shop.now() }, { deviceId: shop.deviceId, person: shop.vangie, pin: '1111' });
    expect(r).toMatchObject({ kind: 'error', title: 'Vangie isn’t clocked in' });
  });

  it('turns an owner PIN into an owner actor on the device, with no clock-in', async () => {
    const shop = await shopWithDevice();
    const r = await shop.pin(shop.jakeRef, '9999');
    expect(r).toMatchObject({ kind: 'success', title: 'Jake is at the counter', detail: 'Owner tools are unlocked for 15 minutes.' });
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toEqual({ ...shop.jake, deviceId: shop.deviceId });
  });

  it('refuses an owner-only command from a staff actor', async () => {
    const shop = await shopWithDevice();
    await shop.pin(shop.vangie, '1111');
    const actor = (await deviceActor(shop.db, shop.deviceId, shop.now()))!;
    const r = await saveService(shop.ctx(actor), { name: 'Cheap', unit: 'kg', rate: 100, minimumCharge: 0, active: true });
    expect(r).toMatchObject({ kind: 'error', title: 'Only an owner can change the price list' });
  });
});

describe('wrong PINs', () => {
  it('says the PIN is wrong under the PIN field', async () => {
    const shop = await shopWithDevice();
    expect(await shop.pin(shop.vangie, '0000')).toMatchObject({ kind: 'error', field: 'pin', title: 'Wrong PIN' });
    expect(await deviceActor(shop.db, shop.deviceId, shop.now())).toBeNull();
  });

  it('locks that person out for 5 minutes after five wrong PINs, even with the right one', async () => {
    const shop = await shopWithDevice();
    for (let i = 0; i < 4; i++) await shop.pin(shop.vangie, '0000');
    expect(await shop.pin(shop.vangie, '0000')).toMatchObject({ kind: 'error', field: 'pin', title: 'Too many wrong PINs', detail: 'Vangie can try again at 9:05 AM.' });
    expect(await shop.pin(shop.vangie, '1111')).toMatchObject({ kind: 'error', title: 'Too many wrong PINs' });
    // Others are not affected.
    expect(await shop.pin(shop.rose, '2222')).toMatchObject({ kind: 'success' });
    shop.tick(5 * 60);
    expect(await shop.pin(shop.vangie, '1111')).toMatchObject({ kind: 'success' });
  });
});

describe('managing staff', () => {
  it('requires a 4-digit PIN', async () => {
    const shop = await freshShop();
    expect(await addStaff(shop.ctx(shop.jake), { name: 'Ana', pin: '12a4' })).toMatchObject({ kind: 'error', field: 'pin', title: 'Enter a 4-digit PIN' });
    expect(await addStaff(shop.ctx(shop.jake), { name: ' ', pin: '1234' })).toMatchObject({ kind: 'error', field: 'name' });
  });

  it('resets a PIN and deactivates a staff member, who then disappears from the tablet', async () => {
    const shop = await shopWithDevice();
    const id = shop.vangie.slice(6);
    dataOf(await setStaffPin(shop.ctx(shop.jake), { staffId: id, pin: '4321' }));
    expect(await shop.pin(shop.vangie, '1111')).toMatchObject({ kind: 'error', title: 'Wrong PIN' });
    expect(await shop.pin(shop.vangie, '4321')).toMatchObject({ kind: 'success' });
    dataOf(await updateStaff(shop.ctx(shop.jake), { staffId: id, name: 'Vangie', active: false }));
    expect((await listPeople(shop.db, shop.deviceId, shop.now())).map((p) => p.name)).toEqual(['Rose', 'Jake']); // Erica has no PIN yet
    expect(await shop.pin(shop.vangie, '4321')).toMatchObject({ kind: 'error' });
  });
});

describe('a forgotten clock-out', () => {
  it('starts a new shift the next morning and leaves the old one for an owner to correct', async () => {
    const shop = await shopWithDevice();
    await shop.pin(shop.vangie, '1111'); // Nov 14, never clocked out
    shop.setNow('2026-11-15T08:00:00+08:00');
    expect(await shop.pin(shop.vangie, '1111')).toMatchObject({ kind: 'success', data: { action: 'clockIn', hoursThisPeriod: 0 } });
    expect((await listPeople(shop.db, shop.deviceId, shop.now())).find((p) => p.ref === shop.vangie)).toMatchObject({ clockedIn: true });
    shop.setNow('2026-11-15T17:00:00+08:00');
    expect(await clockOut({ db: shop.db, now: shop.now() }, { deviceId: shop.deviceId, person: shop.vangie, pin: '1111' })).toMatchObject({ data: { hoursThisPeriod: 9 } });
    const [v] = await attendanceReview(shop.db, { start: '2026-11-01', end: '2026-11-15' }, shop.now());
    expect(v.days.map((d) => [d.day, d.missingClockOut])).toEqual([
      ['2026-11-14', true],
      ['2026-11-15', false],
    ]);
    expect(v.daysWorked).toBe(2);
  });
});
