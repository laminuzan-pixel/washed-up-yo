import { describe, expect, it } from 'vitest';
import { addToTag, grouped, paidText, pressKey, previewSplit, quickCash } from '@/domain/intake';

describe('weigh-first new order', () => {
  it('takes keys only while the number stays valid', () => {
    const type = (keys: string[], whole = 4) => keys.reduce((text, k) => pressKey(text, k, whole), '');
    expect(type(['1', '8', '.', '5'])).toBe('18.5');
    expect(type(['.', '5'])).toBe('0.5');
    expect(type(['1', '.', '2', '3', '4', '.'])).toBe('1.23');
    expect(type(['1', '2', '3', '4', '5'])).toBe('1234');
    expect(type(['1', '2', 'del'])).toBe('1');
  });

  it('adds another bag without float noise, and keeps pieces whole', () => {
    expect(addToTag(0.1, '0.2', 'kg')).toBe(0.3);
    expect(addToTag(9.5, '9', 'kg')).toBe(18.5);
    expect(addToTag(1, '2', 'piece')).toBe(3);
    expect(addToTag(1, '2.5', 'piece')).toBeNull();
    expect(addToTag(1, '', 'kg')).toBeNull();
    expect(addToTag(1, '0', 'kg')).toBeNull();
  });

  it('groups thousands without losing a half-typed decimal', () => {
    expect(grouped('1000.')).toBe('1,000.');
    expect(grouped('123456.05')).toBe('123,456.05');
  });

  it('offers round amounts above the total', () => {
    expect(quickCash(71900)).toEqual([80000, 100000]);
    expect(quickCash(50000)).toEqual([100000]);
    expect(quickCash(4400)).toEqual([10000, 50000]);
  });

  it('splits a payment: GCash first, cash for the rest, change only from the cash', () => {
    // ₱235 order: ₱100 GCash, cash left empty = exactly the ₱135 rest.
    expect(previewSplit('100', '', 23500)).toMatchObject({ gcash: 10000, gcashError: undefined, rest: 13500, cash: 13500, change: 0, left: 0 });
    // ₱200 cash handed over for the ₱135 rest: ₱65 change.
    expect(previewSplit('100', '200', 23500)).toMatchObject({ cash: 13500, change: 6500, left: 0 });
    // Less cash than the rest: the difference stays due.
    expect(previewSplit('100', '50', 23500)).toMatchObject({ cash: 5000, change: 0, left: 8500 });
    // All of it by GCash leaves nothing for cash.
    expect(previewSplit('235', '', 23500)).toMatchObject({ gcashError: undefined, rest: 0, cash: 0 });
  });

  it('refuses a split without GCash, with more GCash than the order, or with a bad cash amount', () => {
    expect(previewSplit('', '', 23500).gcashError).toBe('Type the GCash amount.');
    expect(previewSplit('0', '', 23500).gcashError).toBe('Type the GCash amount.');
    expect(previewSplit('300', '', 23500).gcashError).toBe('GCash can be at most ₱235.00. Cash covers the rest.');
    expect(previewSplit('100', '0', 23500).cashValid).toBe(false);
  });

  it('names every amount taken', () => {
    expect(paidText([{ method: 'gcash', amount: 10000 }, { method: 'cash', amount: 13500 }])).toBe('₱100.00 GCash + ₱135.00 cash');
    expect(paidText([{ method: 'cash', amount: 23500 }])).toBe('₱235.00 cash');
  });
});
