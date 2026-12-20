// Demo data for showing the app: ~5 weeks of a believable shop, built through the app's own commands so every
// derived figure (balances, drawer counts, reports) is exactly what real use would produce.
// Run once on a database that has had `db:seed` and no orders yet:  npm run db:seed-demo
//
// Demo PINs on the shop tablet: Vangie 1111, Noli 2222, Mae 3333; owners Jake 9999, Erica 8888.
// The seed registers its own "Seed tablet" device; register the real tablet under Settings → Shop device.
import { eq, sql } from 'drizzle-orm';
import { getDb } from '../src/db';
import { order, owner } from '../src/db/schema';
import type { Actor, CommandResult } from '../src/domain/result';
import { addDays, manilaDay } from '../src/domain/time';
import { approveOvertime, attendanceReview } from '../src/modules/attendance';
import { closeCash, expectedCash, recordAdjustment, recordRemittance, setGcashOwner } from '../src/modules/cash';
import { listServices } from '../src/modules/catalog';
import { adjustCustomerBalance } from '../src/modules/customers';
import { listCategories, recordExpense } from '../src/modules/expenses';
import { addStaff, clockOut, enterPin, registerDevice, saveStaffPay, setOwnerPin } from '../src/modules/identity';
import { advanceOrder, payAndRelease, placeOrder, releaseOrder, voidOrder } from '../src/modules/orders';
import { approveProfitAllocation, recordProfitPayout, runProfitAllocation } from '../src/modules/owners';
import { takePayment } from '../src/modules/payments';
import { approvePayroll, generatePayroll, giveAdvance, payPayroll } from '../src/modules/payroll';
import { createSingleUseVoucher, saveVoucher } from '../src/modules/vouchers';
import { seedInvestments } from './seed-investments';

const db = getDb();
const NOW = new Date();
const TODAY = manilaDay(NOW);
const START = addDays(TODAY, -35);

const [{ n: existing }] = await db.select({ n: sql<number>`count(*)::int` }).from(order);
if (existing > 0) throw new Error(`This database already has ${existing} orders. The demo seed only runs on an empty shop.`);

// Repeatable randomness, so every run tells the same story.
let seed = 20261117;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
const at = (day: string, hour: number) => new Date(new Date(`${day}T00:00:00+08:00`).getTime() + Math.round(hour * 60) * 60_000);

let failures = 0;
function ok<T>(r: CommandResult<T>, what: string): T | undefined {
  if (r.kind === 'success' || r.kind === 'warning') return r.data;
  failures++;
  console.warn(`  ! ${what}: ${r.title}${'detail' in r && r.detail ? ` (${r.detail})` : ''}`);
  return undefined;
}

// ── People ────────────────────────────────────────────────────────────────
const owners = await db.select().from(owner);
const ownerId = (name: string) => {
  const o = owners.find((x) => x.name === name);
  if (!o) throw new Error(`Owner ${name} not found; run db:seed first.`);
  return o.id;
};
const jake: Actor = { kind: 'owner', ownerId: ownerId('Jake') };
const erica: Actor = { kind: 'owner', ownerId: ownerId('Erica') };
const asJake = (now: Date) => ({ db, actor: jake, now });
const setupAt = at(START, 7);

ok(await setOwnerPin(asJake(setupAt), { pin: '9999' }), 'Jake PIN');
ok(await setOwnerPin({ db, actor: erica, now: setupAt }, { pin: '8888' }), 'Erica PIN');
const { deviceId } = ok(await registerDevice(asJake(setupAt), { name: 'Seed tablet' }), 'device')!;
ok(await setGcashOwner(asJake(setupAt), { ownerId: ownerId('Erica') }), 'GCash owner');

type Staff = { id: string; name: string; pin: string; start: number; end: number; days: number[] };
const staffSpec = [
  { name: 'Vangie', pin: '1111', dailyRate: 45000, allowanceType: 'per_day' as const, allowance: 5000, shiftStart: '08:00', shiftEnd: '17:00', days: [1, 2, 3, 4, 5, 6] },
  { name: 'Noli', pin: '2222', dailyRate: 43000, allowanceType: 'per_day' as const, allowance: 5000, shiftStart: '10:00', shiftEnd: '19:00', days: [0, 2, 3, 4, 5, 6] },
  { name: 'Mae', pin: '3333', dailyRate: 40000, allowanceType: 'per_payday' as const, allowance: 100000, shiftStart: '08:00', shiftEnd: '17:00', days: [0, 1] },
];
const staff: Staff[] = [];
for (const s of staffSpec) {
  const { id } = ok(await addStaff(asJake(setupAt), { name: s.name, pin: s.pin }), `add ${s.name}`)!;
  ok(await saveStaffPay(asJake(setupAt), { staffId: id, dailyRate: s.dailyRate, allowanceType: s.allowanceType, allowance: s.allowance, shiftStart: s.shiftStart, shiftEnd: s.shiftEnd }), `pay ${s.name}`);
  staff.push({ id, name: s.name, pin: s.pin, start: Number(s.shiftStart.slice(0, 2)), end: Number(s.shiftEnd.slice(0, 2)), days: s.days });
}
const actorOf = (s: Staff): Actor => ({ kind: 'staff', staffId: s.id, deviceId });
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const onShift = (day: string, hour: number) => staff.filter((s) => s.days.includes(weekday(day)) && hour >= s.start && hour < s.end);

// ── Catalog ───────────────────────────────────────────────────────────────
const services = Object.fromEntries((await listServices(db)).map((s) => [s.name, s.id]));
const cats = Object.fromEntries((await listCategories(db)).map((c) => [c.name, c.id]));
ok(
  await saveVoucher(asJake(setupAt), { code: 'TEN10', kind: 'percent', value: 10, minimumServices: 0, startsOn: START, endsOn: addDays(START, 13), useLimit: null, oncePerCustomer: true, active: true, note: 'Opening promo' }),
  'TEN10',
);
ok(
  await saveVoucher(asJake(at(addDays(START, 14), 7)), { code: 'SAVE50', kind: 'fixed', value: 5000, minimumServices: 30000, startsOn: addDays(START, 14), endsOn: addDays(TODAY, 45), useLimit: null, oncePerCustomer: true, active: true, note: 'Suki promo' }),
  'SAVE50',
);
ok(await createSingleUseVoucher(asJake(at(addDays(START, 20), 9)), { value: 10000, note: 'Ate Lorna — late pickup apology' }), 'single-use');

// ── Customers ─────────────────────────────────────────────────────────────
const NAMES = [
  'Arthur Dela Cruz', 'Glong', 'Rey Santos', 'Pheng', 'Jobel', 'Miko', 'Ana Reyes', 'Mang Tomas', 'Aling Nena', 'Bea Villanueva',
  'Carlo Mendoza', 'Dodong', 'Ric Bautista', 'Lorna', 'Joy Ramos', 'Kuya Ben', 'Mae Castillo', 'Paolo Garcia', 'Tess', 'Junjun',
  'Liza Torres', 'Marvin', 'Nonoy', 'Grace Lim', 'Rowena', 'Jessa', 'Boyet', 'Cherry Aquino', 'Ellen', 'Kim Navarro',
  'Toto', 'Rosalie', 'Edgar Flores', 'Inday', 'Nikki Uy', 'Ramil', 'Sheila', 'Dianne Cruz', 'Jun Pascual', 'Vilma',
];
const phone = () => `09${Math.floor(between(15, 99))} ${String(Math.floor(between(100, 999)))} ${String(Math.floor(between(1000, 9999)))}`;
// Regulars come often; the long tail comes once or twice.
const weights = NAMES.map((_, i) => (i < 12 ? 5 : i < 25 ? 2 : 1));
const known = new Map<string, string>(); // name → customer id once created
const usedVoucher = new Set<string>();
const pickCustomer = () => {
  let r = rand() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < NAMES.length; i++) if ((r -= weights[i]) < 0) return NAMES[i];
  return NAMES[0];
};

// ── The simulation: timed events, run in order ───────────────────────────
type Event = { at: Date; run: () => Promise<void> };
const events: Event[] = [];
const add = (when: Date, run: () => Promise<void>) => {
  if (when <= NOW) events.push({ at: when, run });
};

const round = (x: number, step: number) => Number((Math.round(x / step) * step).toFixed(2));
const offeredFor = (due: number) => {
  const r = rand();
  const step = r < 0.4 ? 10000 : r < 0.75 ? 50000 : r < 0.9 ? 100000 : 0;
  return step ? Math.ceil(due / step) * step : due; // exact change sometimes
};

const voidPlan = new Set([Math.floor(between(40, 80)), Math.floor(between(150, 200))]);
const neverPickedUp = new Set([Math.floor(between(120, 160)), Math.floor(between(170, 210)), Math.floor(between(215, 240))]);
let orderNo = 0;

for (let day = START; day <= TODAY; day = addDays(day, 1)) {
  const d = day;
  const wd = weekday(d);

  // Shifts: clock in near the start (sometimes late), out near the end (sometimes overtime).
  for (const s of staff.filter((x) => x.days.includes(wd))) {
    const late = rand() < 0.25 ? between(5, 25) / 60 : rand() < 0.5 ? -between(0, 10) / 60 : 0;
    const out = rand() < 0.12 ? between(0.5, 1.5) : rand() < 0.06 ? -between(0.25, 1) : between(0, 0.15);
    add(at(d, s.start + late), async () => {
      ok(await enterPin({ db, now: at(d, s.start + late) }, { deviceId, person: `staff:${s.id}`, pin: s.pin }), `${s.name} in`);
    });
    add(at(d, s.end + out), async () => {
      ok(await clockOut({ db, now: at(d, s.end + out) }, { deviceId, person: `staff:${s.id}`, pin: s.pin }), `${s.name} out`);
    });
  }

  // Orders: busier on weekends.
  const count = Math.round(between(8, 13) + (wd === 0 || wd === 6 ? 4 : 0));
  for (let i = 0; i < count; i++) {
    const hour = between(8.2, 18.5);
    const when = at(d, hour);
    const n = ++orderNo;
    const name = pickCustomer();
    add(when, async () => {
      const who = onShift(d, hour)[0] ?? staff[0];
      const ctx = { db, actor: actorOf(who), now: when };
      const kind = rand();
      const lines =
        kind < 0.62
          ? [{ serviceId: services.Regular, quantity: round(between(3, 14), 0.05) }]
          : kind < 0.82
            ? [
                { serviceId: services.Regular, quantity: round(between(4, 12), 0.05) },
                { serviceId: services.White, quantity: round(between(1.5, 5), 0.05) },
              ]
            : kind < 0.92
              ? [{ serviceId: services.White, quantity: round(between(2, 8), 0.05) }]
              : [{ serviceId: services.Comforter, quantity: round(between(2, 6), 0.05) }];
      const r = rand();
      const payment = r < 0.42 ? ({ method: 'cash' } as const) : r < 0.58 ? ({ method: 'gcash' } as const) : ({ method: 'later' } as const);
      const id = known.get(name);
      const today = manilaDay(when);
      const voucherCode =
        !usedVoucher.has(name) && rand() < 0.18 ? (today <= addDays(START, 13) ? 'TEN10' : today >= addDays(START, 14) ? 'SAVE50' : '') : '';
      const base = {
        customer: id ? { id } : { name, ...(rand() < 0.65 ? { phone: phone() } : {}) },
        lines,
        pickupOn: addDays(today, rand() < 0.7 ? 1 : 2),
        instructions: rand() < 0.1 ? pick(['Hiwalay ang puti', 'Fold only, no hanger', 'Extra fabcon', 'Rush — needed by 5pm']) : '',
        payment: { method: 'later' } as const,
      };
      let placed = await placeOrder(ctx, { ...base, voucherCode });
      if (placed.kind === 'error' && placed.field === 'voucher') placed = await placeOrder(ctx, base);
      const o = ok(placed, `order ${n}`);
      if (!o) return;
      if (voucherCode) usedVoucher.add(name);
      known.set(name, (await db.select({ c: order.customerId }).from(order).where(eq(order.id, o.orderId)))[0].c);

      // Paid at drop-off (sometimes only a deposit), or on pickup.
      if (payment.method !== 'later') {
        const deposit = rand() < 0.08 ? round(o.total * 0.5, 1000) : undefined;
        ok(
          await takePayment(ctx, { orderId: o.orderId, method: payment.method, offered: deposit ?? (payment.method === 'cash' ? offeredFor(o.total) : o.total) }),
          `pay ${n}`,
        );
      }

      // Washing within a few hours, Ready later that day or the next morning.
      const washAt = new Date(when.getTime() + between(0.5, 3) * 3_600_000);
      const readyAt = new Date(when.getTime() + between(4, 9) * 3_600_000);
      const readyDay = manilaDay(readyAt) === today && readyAt < at(today, 19) ? readyAt : at(addDays(today, 1), between(8.5, 11));
      const wanted = at(addDays(today, rand() < 0.55 ? 1 : rand() < 0.8 ? 2 : Math.ceil(between(3, 6))), between(9, 19));
      // Nobody collects before it's Ready.
      const pickupAt = wanted > readyDay ? wanted : new Date(readyDay.getTime() + between(1, 3) * 3_600_000);
      const step = async (t: Date, fn: (c: { db: typeof db; actor: Actor; now: Date }) => Promise<CommandResult<unknown>>, what: string) => {
        const h = (t.getTime() - at(manilaDay(t), 0).getTime()) / 3_600_000;
        const s = onShift(manilaDay(t), h)[0] ?? staff[0];
        ok(await fn({ db, actor: actorOf(s), now: t }), what);
      };

      if (voidPlan.has(n)) {
        add(new Date(when.getTime() + 40 * 60_000), async () => {
          const c = asJake(new Date(when.getTime() + 40 * 60_000));
          const reason = n % 2 ? 'Customer cancelled, took the laundry back' : 'Encoded twice by mistake';
          const ask = await voidOrder(c, { orderId: o.orderId, reason });
          ok(ask.kind === 'confirm' ? await voidOrder(c, { orderId: o.orderId, reason, confirmToken: ask.token }) : ask, `void ${n}`);
        });
        return;
      }
      add(washAt, () => step(washAt, (c) => advanceOrder(c, { orderId: o.orderId }), `wash ${n}`));
      add(readyDay, () => step(readyDay, (c) => advanceOrder(c, { orderId: o.orderId }), `ready ${n}`));
      if (neverPickedUp.has(n)) return;
      add(pickupAt, () =>
        step(
          pickupAt,
          async (c) => {
            const pay = await payAndRelease(c, { orderId: o.orderId, method: rand() < 0.72 ? 'cash' : 'gcash' });
            return pay.kind === 'error' ? releaseOrder(c, { orderId: o.orderId }) : pay;
          },
          `release ${n}`,
        ),
      );
    });
  }

  // Expenses through the month.
  const dom = Number(d.slice(8));
  const exp = (hour: number, who: Actor | 'staff', input: Parameters<typeof recordExpense>[1]) =>
    add(at(d, hour), async () => {
      const actor = who === 'staff' ? actorOf(onShift(d, hour)[0] ?? staff[0]) : who;
      ok(await recordExpense({ db, actor, now: at(d, hour) }, { ...input, day: d }), `expense ${input.description}`);
    });
  if (dom === 1) exp(9, jake, { categoryId: cats.Rent, description: `Rent ${d.slice(0, 7)}`, amount: 1500000, paidBy: `owner:${jake.kind === 'owner' ? jake.ownerId : ''}`, supplier: 'Landlord', orInvoiceNo: `AR-${d.slice(5, 7)}01` });
  if (dom === 8) exp(10, erica, { categoryId: cats.Electricity, description: 'Meralco bill', amount: round(between(420000, 520000), 100), paidBy: `owner:${erica.kind === 'owner' ? erica.ownerId : ''}`, supplier: 'Meralco', orInvoiceNo: `ME-${Math.floor(between(100000, 999999))}` });
  if (dom === 12) exp(11, 'staff', { categoryId: cats.Water, description: 'Water bill', amount: round(between(70000, 95000), 100), paidBy: 'shop', supplier: 'Water district', orInvoiceNo: `WD-${Math.floor(between(10000, 99999))}` });
  if (dom === 15) exp(9, jake, { categoryId: cats.Internet, description: 'PLDT Fibr', amount: 169900, paidBy: `owner:${jake.kind === 'owner' ? jake.ownerId : ''}`, supplier: 'PLDT', orInvoiceNo: `PL-${Math.floor(between(1000000, 9999999))}` });
  if (wd === 2) exp(10.5, 'staff', { categoryId: cats.Detergent, description: 'Detergent, 2 sacks', amount: 131500, paidBy: 'shop', supplier: 'Puregold', orInvoiceNo: rand() < 0.7 ? `SI ${Math.floor(between(10000, 99999))}` : '' });
  if (wd === 4) exp(11, 'staff', { categoryId: cats['Fabric conditioner'], description: 'Fabcon gallon', amount: 48000, paidBy: 'shop', orInvoiceNo: rand() < 0.5 ? `SI ${Math.floor(between(10000, 99999))}` : '' });
  if (wd === 5) exp(14, 'staff', { categoryId: cats['Plastic bags'], description: 'Plastic', amount: 63500, paidBy: 'shop' });
  if (dom % 10 === 3) exp(15, 'staff', { categoryId: cats.LPG, description: 'LPG refill', amount: 110000, paidBy: 'shop', supplier: 'Petron', orInvoiceNo: `PT-${Math.floor(between(1000, 9999))}` });
  if (dom === 20) exp(13, erica, { categoryId: cats['Repairs and maintenance'], description: 'Dryer belt replaced', amount: 85000, paidBy: `owner:${erica.kind === 'owner' ? erica.ownerId : ''}`, supplier: 'Kuya Jun repairs' });

  // Saturday: remit what's above ₱3,000 in the drawer to Jake.
  if (wd === 6)
    add(at(d, 18.75), async () => {
      const expected = await expectedCash(db, d);
      if (expected > 500000) ok(await recordRemittance(asJake(at(d, 18.75)), { ownerId: jake.kind === 'owner' ? jake.ownerId : '', method: 'cash', amount: round(expected - 300000, 10000) }), 'remittance');
    });

  // Closing count at 19:30, mostly exact, now and then a little off.
  if (d < TODAY)
    add(at(d, 19.5), async () => {
      const expected = await expectedCash(db, d);
      const off = rand() < 0.8 ? 0 : pick([-5000, -2000, -1000, 1000, 2000, -500]);
      const closer = onShift(d, 18.5)[0] ?? staff[0];
      ok(await closeCash({ db, actor: actorOf(closer), now: at(d, 19.5) }, { counted: Math.max(0, expected + off) }), `close ${d}`);
    });
}

// Opening float, an old unpaid balance, advances.
add(at(START, 7.5), async () => {
  ok(await recordAdjustment(asJake(at(START, 7.5)), { target: 'drawer', amount: 300000, reason: 'Starting cash for the drawer' }), 'opening float');
});
add(at(addDays(START, 9), 12), async () => {
  ok(await giveAdvance(asJake(at(addDays(START, 9), 12)), { staffId: staff[0].id, amount: 50000, paidFrom: 'shop' }), 'advance Vangie');
});
add(at(addDays(START, 24), 16), async () => {
  ok(await giveAdvance(asJake(at(addDays(START, 24), 16)), { staffId: staff[1].id, amount: 100000, paidFrom: `owner:${jake.kind === 'owner' ? jake.ownerId : ''}` }), 'advance Noli');
});
add(at(addDays(START, 2), 20), async () => {
  const id = known.get('Mang Tomas');
  if (id) ok(await adjustCustomerBalance(asJake(at(addDays(START, 2), 20)), { customerId: id, amount: 45000, reason: 'Unpaid from the old workbook (Sept)' }), 'old balance');
});

// Payroll and profit for each finished pay period / month, a few days after it ends.
const periods: { start: string; end: string }[] = [];
for (let d = START; d <= TODAY; d = addDays(d, 1)) {
  const end = Number(d.slice(8)) === 15 || addDays(d, 1).slice(8) === '01' ? d : null;
  if (end && end < TODAY) periods.push({ start: Number(end.slice(8)) === 15 ? `${end.slice(0, 7)}-01` : `${end.slice(0, 7)}-16`, end });
}
for (const p of periods) {
  const reviewAt = at(addDays(p.end, 1), 20.5);
  add(reviewAt, async () => {
    // Approve most of the overtime people actually worked.
    for (const s of await attendanceReview(db, p, reviewAt))
      for (const day of s.days) if (day.extraMinutes >= 30 && rand() < 0.75) ok(await approveOvertime(asJake(reviewAt), { attendanceId: day.attendanceId, minutes: Math.floor(day.extraMinutes / 15) * 15 }), 'overtime');
    const run = ok(await generatePayroll(asJake(reviewAt), { day: p.end }), `payroll ${p.start}`);
    if (run) ok(await approvePayroll(asJake(reviewAt), { runId: run.runId }), `approve ${p.start}`);
    const payDay = Number(p.end.slice(8)) === 15 ? `${p.end.slice(0, 7)}-20` : addDays(addDays(p.end, 1), 4);
    const payAt = at(payDay, 18);
    add(payAt, async () => {
      if (run) ok(await payPayroll(asJake(payAt), { runId: run.runId, paidFrom: `owner:${jake.kind === 'owner' ? jake.ownerId : ''}` }), `pay ${p.start}`);
    });
  });
}
const months = [...new Set(periods.filter((p) => p.end.slice(8) !== '15').map((p) => p.end.slice(0, 7)))];
for (const m of months) {
  const runAt = at(`${addDays(`${m}-01`, 32).slice(0, 7)}-04`, 21); // the 4th of the next month
  add(runAt, async () => {
    const a = ok(await runProfitAllocation(asJake(runAt), { month: m }), `profit ${m}`);
    if (!a) return;
    ok(await approveProfitAllocation(asJake(runAt), { allocationId: a.allocationId }), `approve profit ${m}`);
    ok(await recordProfitPayout({ db, actor: erica, now: runAt }, { allocationId: a.allocationId, ownerId: erica.kind === 'owner' ? erica.ownerId : '', amount: 500000, method: 'gcash' }), 'profit payout');
  });
}

// Events added while running (pickups, voids, payouts) are merged in by time.
let done = 0;
while (events.length) {
  events.sort((a, b) => a.at.getTime() - b.at.getTime());
  const e = events.shift()!;
  await e.run();
  if (++done % 100 === 0) console.log(`  ${done} steps… (${manilaDay(e.at)})`);
}
await seedInvestments(db);
console.log(`Demo shop seeded: ${orderNo} orders from ${START} to ${TODAY}, ${done} steps, ${failures} refused.`);
await (db as unknown as { $client?: { close?: () => Promise<void>; end?: () => Promise<void> } }).$client?.close?.();
process.exit(0);
