import { describe, expect, it } from 'vitest';
import { describeHistory, listHistory } from '@/modules/history';
import { editInvestment, listInvestments, recordInvestment, removeInvestment } from '@/modules/investments';
import { ownerBalances } from '@/modules/owners';
import { counterShop } from './counter';
import { dataOf } from './harness';

describe('owner investments', () => {
  it('records each owner’s money with a running total, and touches no balance', async () => {
    const shop = await counterShop();
    const before = await ownerBalances(shop.db);
    const jakeId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
    const ericaId = shop.erica.kind === 'owner' ? shop.erica.ownerId : '';
    expect(await recordInvestment(shop.ctx(shop.jake), { ownerId: jakeId, day: '2026-01-05', amount: 1000000, note: ' Initial investment ' })).toMatchObject({
      kind: 'success',
      title: 'Investment recorded · ₱10,000.00',
    });
    dataOf(await recordInvestment(shop.ctx(shop.jake), { ownerId: ericaId, day: '2026-01-05', amount: 1000000, note: 'Initial investment' }));
    dataOf(await recordInvestment(shop.ctx(shop.erica), { ownerId: jakeId, day: '2026-02-14', amount: 1850000, note: 'Second dryer' }));
    expect((await listInvestments(shop.db)).map((i) => [i.name, i.note, i.amount, i.total])).toEqual([
      ['Jake', 'Initial investment', 1000000, 1000000],
      ['Erica', 'Initial investment', 1000000, 2000000],
      ['Jake', 'Second dryer', 1850000, 3850000],
    ]);
    expect(await ownerBalances(shop.db)).toEqual(before);
  });

  it('refuses a missing owner, amount, date or note, a future date, and staff', async () => {
    const shop = await counterShop();
    const ownerId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
    const good = { ownerId, day: '2026-01-05', amount: 1000000, note: 'Initial investment' };
    const as = (more: object) => recordInvestment(shop.ctx(shop.jake), { ...good, ...more });
    expect(await as({ ownerId: '' })).toMatchObject({ kind: 'error', field: 'ownerId' });
    expect(await as({ amount: 0 })).toMatchObject({ kind: 'error', field: 'amount' });
    expect(await as({ day: '' })).toMatchObject({ kind: 'error', field: 'day' });
    expect(await as({ day: '2099-01-01' })).toMatchObject({ kind: 'error', field: 'day', title: 'That date hasn’t come yet' });
    expect(await as({ note: '  ' })).toMatchObject({ kind: 'error', field: 'note' });
    expect(await recordInvestment(shop.ctx(shop.vangie), good)).toMatchObject({ kind: 'error' });
    expect(await listInvestments(shop.db)).toEqual([]);
  });

  it('fixes and removes an entry with a reason, both kept in the change history', async () => {
    const shop = await counterShop();
    const ownerId = shop.jake.kind === 'owner' ? shop.jake.ownerId : '';
    const { id } = dataOf(await recordInvestment(shop.ctx(shop.jake), { ownerId, day: '2026-01-05', amount: 1500000, note: 'Initial investment' }));
    const fix = { id, ownerId, day: '2026-01-05', amount: 1000000, note: 'Initial investment' };
    expect(await editInvestment(shop.ctx(shop.jake), { ...fix, reason: '' })).toMatchObject({ kind: 'error', field: 'reason' });
    expect(await editInvestment(shop.ctx(shop.jake), { ...fix, reason: 'Typed ₱15,000 for ₱10,000' })).toMatchObject({ kind: 'success', title: 'Investment fixed · ₱10,000.00' });
    expect(await editInvestment(shop.ctx(shop.jake), { ...fix, reason: 'Again' })).toMatchObject({ kind: 'success', title: 'Nothing changed' });
    const [h] = await describeHistory(shop.db, await listHistory(shop.db, { entity: 'investment' }));
    expect(h).toMatchObject({ record: 'Investment', name: 'Initial investment · Jan 5', reason: 'Typed ₱15,000 for ₱10,000', changes: [{ field: 'Amount', before: '₱15,000.00', after: '₱10,000.00' }] });

    expect(await removeInvestment(shop.ctx(shop.jake), { id, reason: 'Entered twice' })).toMatchObject({ kind: 'success', title: 'Investment removed · ₱10,000.00' });
    expect(await listInvestments(shop.db)).toEqual([]);
    expect(await listHistory(shop.db, { entity: 'investment' })).toHaveLength(2);
    expect(await removeInvestment(shop.ctx(shop.jake), { id, reason: 'Again' })).toMatchObject({ kind: 'error' });
  });
});
