import { describe, expect, it } from 'vitest';
import { addToTag, grouped, pressKey, quickCash } from '@/domain/intake';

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
});
