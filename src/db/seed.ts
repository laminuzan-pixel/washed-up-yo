import { account, addOnBracket, owner, service, setting, user } from './schema';
import type { Db } from './types';

/** Workbook add-on fee brackets: [from kg, fee in centavos]. */
export const SEED_BRACKETS: [number, number][] = [
  [1, 1100], [7, 2200], [14, 3300], [20, 4400], [26, 5500], [32, 6600],
  [44, 8800], [50, 9900], [56, 11000], [68, 13200], [74, 14300], [80, 15400],
];

/** Reference data every install starts with. Idempotent only on an empty database. */
export async function seedReference(db: Db) {
  await db.insert(service).values([
    { name: 'Regular', unit: 'kg', rate: 3000 },
    { name: 'White', unit: 'kg', rate: 4000 },
    { name: 'Comforter', unit: 'kg', rate: 7000 },
  ]);
  await db.insert(addOnBracket).values(SEED_BRACKETS.map(([fromKg, fee]) => ({ fromKg, fee })));
  await db.insert(setting).values({ key: 'addOnLabel', value: 'Add-on fee' });
}

/** An owner login (Better Auth user + credential account) and its owner row. */
export async function seedOwner(db: Db, o: { name: string; email: string; password?: string }) {
  const id = crypto.randomUUID();
  await db.insert(user).values({ id, name: o.name, email: o.email, emailVerified: true });
  if (o.password) {
    const { hashPassword } = await import('better-auth/crypto');
    await db.insert(account).values({
      id: crypto.randomUUID(),
      accountId: id,
      providerId: 'credential',
      userId: id,
      password: await hashPassword(o.password),
    });
  }
  await db.insert(owner).values({ id, name: o.name });
  return id;
}
