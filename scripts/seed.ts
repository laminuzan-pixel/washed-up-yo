// Seeds a new, empty database: services, add-on brackets and the two owner logins.
import { getDb } from '../src/db';
import { seedOwner, seedReference } from '../src/db/seed';

const db = getDb();
await seedReference(db);
for (const name of ['Jake', 'Erica']) {
  const email = process.env[`${name.toUpperCase()}_EMAIL`];
  const password = process.env[`${name.toUpperCase()}_PASSWORD`];
  if (!email || !password) throw new Error(`Set ${name.toUpperCase()}_EMAIL and ${name.toUpperCase()}_PASSWORD`);
  await seedOwner(db, { name, email, password });
}
console.log('Seeded services, add-on brackets and owners.');
process.exit(0);
