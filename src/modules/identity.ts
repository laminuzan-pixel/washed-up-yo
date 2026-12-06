// Identity: staff records and PINs, owner shop-device PINs, the shop device and its active staff, clock in/out.
import { scrypt } from '@noble/hashes/scrypt.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { and, asc, desc, eq, gte, isNotNull, isNull, lt, notLike, sql } from 'drizzle-orm';
import { attendance, owner, shopDevice, staff } from '@/db/schema';
import type { Db, Tx } from '@/db/types';
import { runWrite, type Ctx } from '@/db/write';
import { actorRef, error, ownerOnly, success, type Actor } from '@/domain/result';
import { addDays, manilaDateTime, manilaDay, manilaTime, payPeriod, shortDay, startOfManilaDay } from '@/domain/time';

const MAX_WRONG_PINS = 5;
const LOCKOUT_MS = 5 * 60_000;

// ── PINs ──────────────────────────────────────────────────────────────────
// Pure-JS crypto, so the shop device checks PINs the same way without internet. Node's scryptSync defaults, so stored PINs still match.
const pinKey = (pin: string, salt: string) => scrypt(pin, salt, { N: 16384, r: 8, p: 1, dkLen: 32 });

function hashPin(pin: string): string {
  const salt = bytesToHex(randomBytes(16));
  return `${salt}:${bytesToHex(pinKey(pin, salt))}`;
}

function pinMatches(pin: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  const a = pinKey(pin, salt);
  const b = hexToBytes(hash);
  // Constant time: every byte is compared whether or not an earlier one differed.
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ (b[i] ?? 0);
  return diff === 0;
}

const pinError = (pin: string) => (/^\d{4}$/.test(pin) ? null : error('Enter a 4-digit PIN', undefined, 'pin'));

type Person = { ref: string; id: string; role: 'staff' | 'owner'; name: string; pinHash: string | null; failedPins: number; lockedUntil: Date | null };

/** A staff member or owner by ref. Deactivated staff only when `evenInactive` (a sync replaying a sign-in). */
async function findPerson(db: Db, ref: string, evenInactive = false): Promise<Person | null> {
  const [role, id] = ref.split(':');
  if (role === 'staff' && /^[0-9a-f-]{36}$/.test(id)) {
    const [s] = await db.select().from(staff).where(and(eq(staff.id, id), evenInactive ? undefined : eq(staff.active, true)));
    return s ? { ref, id, role, name: s.name, pinHash: s.pinHash, failedPins: s.failedPins, lockedUntil: s.lockedUntil } : null;
  }
  if (role === 'owner') {
    const [o] = await db.select().from(owner).where(eq(owner.id, id));
    return o ? { ref, id, role, name: o.name, pinHash: o.pinHash, failedPins: o.failedPins, lockedUntil: o.lockedUntil } : null;
  }
  return null;
}

/**
 * Checks a PIN, counting wrong ones. Runs on its own (not inside the command's transaction) so a wrong
 * attempt is remembered even though the command itself changes nothing.
 */
async function checkPin(db: Db, p: Person, pin: string, now: Date) {
  const table = p.role === 'staff' ? staff : owner;
  const locked = () => error('Too many wrong PINs', `${p.name} can try again at ${manilaTime(p.lockedUntil!)}.`, 'pin');
  if (p.lockedUntil && p.lockedUntil > now) return locked();
  if (p.pinHash && pinMatches(pin, p.pinHash)) {
    if (p.failedPins) await db.update(table).set({ failedPins: 0, lockedUntil: null }).where(eq(table.id, p.id));
    return null;
  }
  // Incremented in SQL so simultaneous wrong attempts all count.
  const [{ failed }] = await db
    .update(table)
    .set({ failedPins: sql`${table.failedPins} + 1` })
    .where(eq(table.id, p.id))
    .returning({ failed: table.failedPins });
  if (failed >= MAX_WRONG_PINS) {
    p.lockedUntil = new Date(now.getTime() + LOCKOUT_MS);
    await db.update(table).set({ failedPins: 0, lockedUntil: p.lockedUntil }).where(eq(table.id, p.id));
    return locked();
  }
  return error('Wrong PIN', `Try again. ${MAX_WRONG_PINS - failed} more wrong ${MAX_WRONG_PINS - failed === 1 ? 'try locks' : 'tries lock'} ${p.name} out for 5 minutes.`, 'pin');
}

// ── Staff management (owners) ─────────────────────────────────────────────
export async function listStaff(db: Db) {
  return db
    .select({
      id: staff.id,
      name: staff.name,
      active: staff.active,
      dailyRate: staff.dailyRate,
      allowanceType: staff.allowanceType,
      allowance: staff.allowance,
      shiftStart: staff.shiftStart,
      shiftEnd: staff.shiftEnd,
    })
    .from(staff)
    .orderBy(asc(staff.name));
}

export type StaffPay = {
  staffId: string;
  dailyRate: number;
  allowanceType: 'per_day' | 'per_payday';
  allowance: number;
  /** "HH:MM", Manila time. */
  shiftStart: string;
  shiftEnd: string;
};

/** Pay and schedule: daily rate, allowance (per day worked or fixed per payday), shift start and end. */
export async function saveStaffPay(ctx: Ctx, input: StaffPay) {
  const denied = ownerOnly(ctx.actor, 'set pay and schedules');
  if (denied) return denied;
  if (!Number.isInteger(input.dailyRate) || input.dailyRate < 0) return error('Enter a daily rate of ₱0 or more', undefined, 'dailyRate');
  if (input.allowanceType !== 'per_day' && input.allowanceType !== 'per_payday') return error('Choose per day or per payday', undefined, 'allowanceType');
  if (!Number.isInteger(input.allowance) || input.allowance < 0) return error('Enter an allowance of ₱0 or more', undefined, 'allowance');
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!hhmm.test(input.shiftStart)) return error('Enter the shift start like 08:00', undefined, 'shiftStart');
  if (!hhmm.test(input.shiftEnd) || input.shiftEnd <= input.shiftStart) return error('The shift must end after it starts', undefined, 'shiftEnd');
  return runWrite(ctx.db, undefined, async (tx) => {
    const { staffId, ...values } = input;
    const [row] = await tx.update(staff).set(values).where(eq(staff.id, staffId)).returning({ name: staff.name });
    if (!row) return error('That staff member no longer exists');
    return success(null, `${row.name}’s pay and schedule saved`, 'New payrolls use them.');
  });
}

export async function addStaff(ctx: Ctx, input: { name: string; pin: string }) {
  const denied = ownerOnly(ctx.actor, 'manage staff');
  if (denied) return denied;
  const name = input.name.trim();
  if (!name) return error('Enter the staff member’s name', undefined, 'name');
  const bad = pinError(input.pin);
  if (bad) return bad;
  return runWrite(ctx.db, undefined, async (tx) => {
    const [row] = await tx.insert(staff).values({ name, pinHash: hashPin(input.pin), createdBy: actorRef(ctx.actor) }).returning({ id: staff.id });
    return success({ id: row.id }, `${name} added`, 'They can clock in on the shop tablet with their PIN.');
  });
}

export async function updateStaff(ctx: Ctx, input: { staffId: string; name: string; active: boolean }) {
  const denied = ownerOnly(ctx.actor, 'manage staff');
  if (denied) return denied;
  const name = input.name.trim();
  if (!name) return error('Enter the staff member’s name', undefined, 'name');
  return runWrite(ctx.db, undefined, async (tx) => {
    const [row] = await tx.update(staff).set({ name, active: input.active }).where(eq(staff.id, input.staffId)).returning({ id: staff.id });
    if (!row) return error('That staff member no longer exists');
    return success(null, `${name} saved`, input.active ? undefined : 'Deactivated: no longer shown on the tablet.');
  });
}

export async function setStaffPin(ctx: Ctx, input: { staffId: string; pin: string }) {
  const denied = ownerOnly(ctx.actor, 'reset PINs');
  if (denied) return denied;
  const bad = pinError(input.pin);
  if (bad) return bad;
  return runWrite(ctx.db, undefined, async (tx) => {
    const [row] = await tx
      .update(staff)
      .set({ pinHash: hashPin(input.pin), failedPins: 0, lockedUntil: null })
      .where(eq(staff.id, input.staffId))
      .returning({ name: staff.name });
    if (!row) return error('That staff member no longer exists');
    return success(null, `${row.name}’s PIN was reset`);
  });
}

/** An owner's own shop-device PIN, which unlocks owner-only counter actions on the tablet. */
/** Whether this owner has set a shop-tablet PIN. */
export async function hasOwnerPin(db: Db, ownerId: string) {
  const [o] = await db.select({ pin: owner.pinHash }).from(owner).where(eq(owner.id, ownerId));
  return !!o?.pin;
}

export async function setOwnerPin(ctx: Ctx, input: { pin: string }) {
  if (ctx.actor.kind !== 'owner') return error('Only an owner can set an owner PIN');
  const bad = pinError(input.pin);
  if (bad) return bad;
  const ownerId = ctx.actor.ownerId;
  return runWrite(ctx.db, undefined, async (tx) => {
    await tx.update(owner).set({ pinHash: hashPin(input.pin), failedPins: 0, lockedUntil: null }).where(eq(owner.id, ownerId));
    return success(null, 'Your shop-device PIN is set', 'Use it on the tablet to unlock owner-only counter actions.');
  });
}

// ── Shop device ───────────────────────────────────────────────────────────
const tokenHash = (token: string) => bytesToHex(sha256(utf8ToBytes(token)));
// A disconnected device keeps its row, which shifts point at, with a hash no token can produce (real ones are hex).
const DISCONNECTED = 'disconnected:';
const connected = notLike(shopDevice.tokenHash, `${DISCONNECTED}%`);

/**
 * Registers a browser as the shop device. The token goes in that browser's cookie; only its hash is stored.
 * There is only ever one: the one it replaces is disconnected, after a warning if it still held unsent work.
 */
export async function registerDevice(ctx: Ctx, input: { name: string; confirmToken?: string }) {
  const denied = ownerOnly(ctx.actor, 'register the shop device');
  if (denied) return denied;
  const token = bytesToHex(randomBytes(32));
  return runWrite(ctx.db, undefined, async (tx) => {
    const old = await tx.select().from(shopDevice).where(connected).for('update');
    const waiting = old.reduce((t, d) => t + d.waitingChanges, 0);
    const confirm = `replace:${old.map((d) => d.id).join(',')}:${waiting}`;
    if (waiting > 0 && input.confirmToken !== confirm)
      return {
        kind: 'confirm',
        title: `The old tablet still has ${waiting} change${waiting === 1 ? '' : 's'} that never arrived`,
        detail: `Connecting this one disconnects it. Sync the old tablet first, or ${waiting === 1 ? 'it' : 'they'}’ll be lost (unless this is that same tablet).`,
        token: confirm,
      } as const;
    for (const d of old) await tx.update(shopDevice).set({ tokenHash: `${DISCONNECTED}${d.id}`, activePerson: null }).where(eq(shopDevice.id, d.id));
    const [row] = await tx
      .insert(shopDevice)
      .values({ name: input.name.trim() || 'Shop tablet', tokenHash: tokenHash(token), createdBy: actorRef(ctx.actor) })
      .returning({ id: shopDevice.id });
    return success({ deviceId: row.id, token }, 'This tablet is now the shop device', 'Staff clock in here with their PIN.');
  });
}

/** The devices that can still open the counter, newest first, with who set each up and who is at it. */
export async function listDevices(db: Db, now: Date) {
  const rows = await db.select().from(shopDevice).where(connected).orderBy(desc(shopDevice.createdAt));
  const names = await personNames(db);
  return rows.map((d) => ({
    id: d.id,
    name: d.name,
    createdAt: d.createdAt,
    by: (d.createdBy && names.get(d.createdBy)) || 'Unknown',
    atCounter: names.get(activeRef(d, now) ?? '') ?? null,
    lastSeenAt: d.lastSeenAt,
    lastSyncAt: d.lastSyncAt,
    waitingChanges: d.waitingChanges,
  }));
}

/** Cuts off a lost or replaced device for good: its token stops matching and nobody is left at it. */
export async function disconnectDevice(ctx: Ctx, input: { deviceId: string }) {
  const denied = ownerOnly(ctx.actor, 'disconnect a shop device');
  if (denied) return denied;
  const gone = error('That device isn’t connected', 'It may already have been disconnected. Refresh the page to check.');
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(input.deviceId ?? '')) return gone;
  return runWrite(ctx.db, undefined, async (tx) => {
    const [row] = await tx
      .update(shopDevice)
      .set({ tokenHash: `${DISCONNECTED}${input.deviceId}`, activePerson: null })
      .where(and(eq(shopDevice.id, input.deviceId), connected))
      .returning({ name: shopDevice.name });
    if (!row) return gone;
    return success(null, `${row.name} disconnected`, 'It can no longer use the counter.');
  });
}

export async function findDevice(db: Db, token: string) {
  const [d] = await db.select().from(shopDevice).where(eq(shopDevice.tokenHash, tokenHash(token)));
  return d ?? null;
}

/**
 * Refuses locking in figures up to `lastDay` while the shop device may still hold work from then: it must have synced
 * since that day ended. A device that has never checked in holds nothing.
 */
export async function tabletBehind(q: Db | Tx, lastDay: string) {
  const [d] = await q.select().from(shopDevice).where(and(connected, isNotNull(shopDevice.lastSeenAt))).orderBy(desc(shopDevice.createdAt)).limit(1);
  if (!d || (d.lastSyncAt && d.lastSyncAt >= startOfManilaDay(addDays(lastDay, 1)))) return null;
  return error(
    d.lastSyncAt ? `The shop tablet hasn’t synced since ${manilaDateTime(d.lastSyncAt)}` : 'The shop tablet hasn’t synced yet',
    `Its work up to ${shortDay(lastDay)} may not be here yet. Connect it to the internet and tap Sync now, then approve.`,
  );
}

/** How often an idle tablet checks in while the shop is open; more often only lets the shop's database sleep less. */
export const CHECK_IN_EVERY_MS = 15 * 60_000;
/** This long without a check-in means the tablet has lost its connection. */
const SILENT_MS = CHECK_IN_EVERY_MS + 5 * 60_000;
const hhmm = (at: Date) => at.toLocaleTimeString('en-GB', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/**
 * The shop tablet looks offline: no check-in for over 20 minutes while the shop is open (between the earliest shift
 * start and the latest shift end of active staff). Outside those hours it is simply switched off.
 */
export async function tabletOffline(db: Db, now: Date) {
  const [d] = await db.select().from(shopDevice).where(and(connected, isNotNull(shopDevice.lastSeenAt))).orderBy(desc(shopDevice.createdAt)).limit(1);
  if (!d?.lastSeenAt || now.getTime() - d.lastSeenAt.getTime() <= SILENT_MS) return null;
  if (!(await shopOpen(db, now))) return null;
  return { since: d.lastSeenAt, waiting: d.waitingChanges };
}

/** Whether the shop is open: between the earliest shift start and the latest shift end of active staff. null when no shift hours are set. */
export async function shopOpen(db: Db, now: Date) {
  const [h] = await db.select({ open: sql<string | null>`min(${staff.shiftStart})`, close: sql<string | null>`max(${staff.shiftEnd})` }).from(staff).where(eq(staff.active, true));
  if (!h.open || !h.close) return null;
  const t = hhmm(now);
  return t >= h.open && t <= h.close;
}

/** Owner tools on the shop device lock again this long after the owner's PIN, so a walk-away doesn't leave them open. */
export const OWNER_UNLOCK_MS = 15 * 60_000;

/**
 * Who is at the device now: its active person, unless that is an owner whose unlock has run out, or staff from an
 * earlier day (their turn ends with the day, so nothing is recorded under someone who isn't on shift).
 */
function activeRef(d: typeof shopDevice.$inferSelect | undefined, now: Date) {
  if (!d?.activePerson) return null;
  const expired = d.activePerson.startsWith('owner:')
    ? !d.activeSince || now.getTime() - d.activeSince.getTime() > OWNER_UNLOCK_MS
    : !d.activeSince || manilaDay(d.activeSince) !== manilaDay(now);
  return expired ? null : d.activePerson;
}

export const noActiveStaff = error('Tap your name and enter your PIN first', 'Nobody is signed in at the counter.');

/** The actor for commands made on the shop device: its active staff member or owner. */
export async function deviceActor(db: Db, deviceId: string, now: Date): Promise<Actor | null> {
  const [d] = await db.select().from(shopDevice).where(eq(shopDevice.id, deviceId));
  const ref = activeRef(d, now);
  if (!ref) return null;
  const p = await findPerson(db, ref);
  if (!p) return null;
  return p.role === 'owner' ? { kind: 'owner', ownerId: p.id, deviceId } : { kind: 'staff', staffId: p.id, deviceId };
}

/**
 * A shift opened today and not yet clocked out. One still open from an earlier day is a missing clock-out:
 * it stays open for an owner to correct, and the next PIN starts a new shift.
 */
export const openToday = (now: Date) => and(isNull(attendance.clockOut), gte(attendance.clockIn, startOfManilaDay(manilaDay(now))));

/** Who can use the tablet: active staff, then owners who have set a PIN. */
export async function listPeople(db: Db, deviceId: string, now: Date) {
  const [d] = await db.select().from(shopDevice).where(eq(shopDevice.id, deviceId));
  const onShift = new Set((await db.select({ id: attendance.staffId }).from(attendance).where(openToday(now))).map((a) => a.id));
  const staffRows = await db.select().from(staff).where(eq(staff.active, true)).orderBy(asc(staff.name));
  const owners = await db.select().from(owner).where(isNotNull(owner.pinHash)).orderBy(asc(owner.name));
  return [
    ...staffRows.map((s) => ({ ref: `staff:${s.id}`, name: s.name, role: 'staff' as const, clockedIn: onShift.has(s.id) })),
    ...owners.map((o) => ({ ref: `owner:${o.id}`, name: o.name, role: 'owner' as const, clockedIn: false })),
  ].map((p) => ({ ...p, active: p.ref === activeRef(d, now) }));
}

// ── Clock in / out ────────────────────────────────────────────────────────
type DeviceCtx = { db: Db; now: Date };

function periodLabel(day: string) {
  const { start, end } = payPeriod(day);
  const month = new Date(`${start}T00:00:00Z`).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  return `${month} ${Number(start.slice(8))}–${Number(end.slice(8))}`;
}

/** Hours worked in the pay period containing `now`, counting an open shift up to now. */
export async function hoursThisPeriod(db: Db, staffId: string, now: Date): Promise<number> {
  const { start, end } = payPeriod(manilaDay(now));
  const rows = await db
    .select()
    .from(attendance)
    .where(
      and(
        eq(attendance.staffId, staffId),
        gte(attendance.clockIn, startOfManilaDay(start)),
        lt(attendance.clockIn, startOfManilaDay(addDays(end, 1))),
      ),
    );
  // A shift left open on an earlier day counts nothing until an owner corrects its clock-out.
  const today = manilaDay(now);
  const ms = rows.reduce((t, a) => t + ((a.clockOut ?? (manilaDay(a.clockIn) === today ? now : a.clockIn)).getTime() - a.clockIn.getTime()), 0);
  return Math.round((ms / 3_600_000) * 100) / 100;
}

/**
 * Tap name → PIN. A staff member not on shift is clocked in; anyone already on shift (or an owner) takes over
 * the tablet and becomes the active staff.
 */
export async function enterPin(ctx: DeviceCtx, input: { deviceId: string; person: string; pin: string }) {
  const p = await findPerson(ctx.db, input.person);
  if (!p || (p.role === 'owner' && !p.pinHash)) return error('Pick your name again', 'That person can’t use the tablet.');
  const wrong = await checkPin(ctx.db, p, input.pin, ctx.now);
  if (wrong) return wrong;
  return startTurn(ctx, input.deviceId, p);
}

/** A sign-in the shop device already checked the PIN for, sent with its sync. Counts even if the staff member was deactivated since. */
export async function signIn(ctx: DeviceCtx, input: { deviceId: string; person: string; idempotencyKey?: string }) {
  const p = await findPerson(ctx.db, input.person, true);
  if (!p) return error('Pick your name again', 'That person can’t use the tablet.');
  return startTurn(ctx, input.deviceId, p, input.idempotencyKey);
}

function startTurn(ctx: DeviceCtx, deviceId: string, p: Person, key?: string) {
  type Entered = { action: 'clockIn' | 'takeover'; name: string; role: 'staff' | 'owner'; hoursThisPeriod: number | null };
  return runWrite<Entered>(ctx.db, key, async (tx) => {
    await tx.update(shopDevice).set({ activePerson: p.ref, activeSince: ctx.now }).where(eq(shopDevice.id, deviceId));
    if (p.role === 'owner')
      return success({ action: 'takeover', name: p.name, role: p.role, hoursThisPeriod: null }, `${p.name} is at the counter`, 'Owner tools are unlocked for 15 minutes.');
    const [open] = await tx.select().from(attendance).where(and(eq(attendance.staffId, p.id), openToday(ctx.now)));
    if (open) return success({ action: 'takeover', name: p.name, role: p.role, hoursThisPeriod: null }, `${p.name} is at the counter`, 'What you do next is recorded under your name.');
    await tx.insert(attendance).values({ staffId: p.id, clockIn: ctx.now, deviceId });
    const hours = await hoursThisPeriod(tx, p.id, ctx.now);
    return success(
      { action: 'clockIn', name: p.name, role: p.role, hoursThisPeriod: hours },
      `${p.name} clocked in at ${manilaTime(ctx.now)}`,
      `${hours} h worked this pay period (${periodLabel(manilaDay(ctx.now))}).`,
    );
  });
}

/** An owner done at the counter hands it back: owner tools lock and the next person enters their PIN. */
export async function lockOwnerTools(ctx: DeviceCtx, input: { deviceId: string }) {
  return runWrite(ctx.db, undefined, async (tx) => {
    const [d] = await tx.select().from(shopDevice).where(eq(shopDevice.id, input.deviceId));
    if (!d?.activePerson?.startsWith('owner:')) return success(null, 'Owner tools are already locked');
    await tx.update(shopDevice).set({ activePerson: null, activeSince: null }).where(eq(shopDevice.id, input.deviceId));
    return success(null, 'Owner tools locked', 'Tap your name to keep working.');
  });
}

export async function clockOut(ctx: DeviceCtx, input: { deviceId: string; person: string; pin: string }) {
  const p = await findPerson(ctx.db, input.person);
  if (!p || p.role !== 'staff') return error('Only staff clock out', 'Owners don’t clock in.');
  const wrong = await checkPin(ctx.db, p, input.pin, ctx.now);
  if (wrong) return wrong;
  return endShift(ctx, input.deviceId, p);
}

/** A clock-out the shop device already checked the PIN for, sent with its sync. */
export async function clockOutChecked(ctx: DeviceCtx, input: { deviceId: string; person: string; idempotencyKey?: string }) {
  const p = await findPerson(ctx.db, input.person, true);
  if (!p || p.role !== 'staff') return error('Only staff clock out', 'Owners don’t clock in.');
  return endShift(ctx, input.deviceId, p, input.idempotencyKey);
}

function endShift(ctx: DeviceCtx, deviceId: string, p: Person, key?: string) {
  return runWrite(ctx.db, key, async (tx) => {
    const [open] = await tx
      .update(attendance)
      .set({ clockOut: ctx.now })
      .where(and(eq(attendance.staffId, p.id), openToday(ctx.now)))
      .returning({ id: attendance.id });
    if (!open) return error(`${p.name} isn’t clocked in`, 'Tap your name to clock in.');
    await tx.update(shopDevice).set({ activePerson: null }).where(and(eq(shopDevice.id, deviceId), eq(shopDevice.activePerson, p.ref)));
    const hours = await hoursThisPeriod(tx, p.id, ctx.now);
    return success(
      { name: p.name, hoursThisPeriod: hours },
      `${p.name} clocked out at ${manilaTime(ctx.now)}`,
      `${hours} h worked this pay period (${periodLabel(manilaDay(ctx.now))}).`,
    );
  });
}

/** Display names for actor refs ("staff:<id>" / "owner:<id>"). */
export async function personNames(db: Db): Promise<Map<string, string>> {
  const [s, o] = await Promise.all([db.select({ id: staff.id, name: staff.name }).from(staff), db.select({ id: owner.id, name: owner.name }).from(owner)]);
  return new Map([...s.map((x) => [`staff:${x.id}`, x.name] as const), ...o.map((x) => [`owner:${x.id}`, x.name] as const)]);
}

export async function listOwners(db: Db) {
  return db.select({ id: owner.id, name: owner.name, profitShare: owner.profitShare }).from(owner).orderBy(asc(owner.name));
}
