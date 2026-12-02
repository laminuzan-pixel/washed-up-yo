import { describe, expect, it } from 'vitest';
import { change, fourMonthsTo, linePoints, niceMax, pesoK, previous, sparseLabels } from '../app/admin/reports/report-ui';

describe('report charts', () => {
  it('rounds the top of a scale so its quarters read cleanly', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(5_280_000)).toBe(6_000_000);
    expect(niceMax(38)).toBe(40);
    expect(niceMax(100)).toBe(100);
  });

  it('labels axes in short pesos', () => {
    expect(pesoK(150000)).toBe('₱1.5k');
    expect(pesoK(2000000)).toBe('₱20k');
    expect(pesoK(50000)).toBe('₱500');
    expect(pesoK(-150000)).toBe('−₱1.5k');
    expect(pesoK(0)).toBe('₱0');
  });

  it('labels about four buckets, always the first and the last', () => {
    const days = Array.from({ length: 19 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`);
    expect(sparseLabels(days).filter(Boolean)).toEqual(['Nov 1', 'Nov 7', 'Nov 13', 'Nov 19']);
    expect(sparseLabels(['2026-11-01'])).toEqual(['Nov 1']);
  });

  it('holds a stepped line level until the next value', () => {
    expect(linePoints([0, 10], 0, 10, true)).toBe('0.0,200.0 1000.0,200.0 1000.0,0.0');
    expect(linePoints([0, 10], 0, 10)).toBe('0.0,200.0 1000.0,0.0');
  });
});

describe('report periods', () => {
  it('compares a month so far with the same days of the month before', () => {
    expect(previous({ from: '2026-11-01', to: '2026-11-19' })).toEqual({ from: '2026-10-01', to: '2026-10-19' });
    expect(previous({ from: '2026-03-01', to: '2026-03-31' })).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(previous({ from: '2026-01-01', to: '2026-01-31' })).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });

  it('compares other ranges with as many days just before', () => {
    expect(previous({ from: '2026-11-10', to: '2026-11-14' })).toEqual({ from: '2026-11-05', to: '2026-11-09' });
  });

  it('says how it changed, or that there is nothing to compare', () => {
    const oct = { from: '2026-10-01', to: '2026-10-19' };
    expect(change(109, 100, oct)).toBe('▲ 9% vs Oct 1 – 19');
    expect(change(90, 100, oct)).toBe('▼ 10% vs Oct 1 – 19');
    expect(change(5, 0, oct)).toBe('nothing to compare in Oct 1 – 19');
    // A single day reads as one date.
    expect(change(110, 100, { from: '2026-11-19', to: '2026-11-19' })).toBe('▲ 10% vs Nov 19');
    expect(previous({ from: '2026-11-20', to: '2026-11-20' })).toEqual({ from: '2026-11-19', to: '2026-11-19' });
  });

  it('shows four months of history, across a new year', () => {
    expect(fourMonthsTo('2026-11-19')).toEqual({ from: '2026-08-01', to: '2026-11-19' });
    expect(fourMonthsTo('2026-02-10')).toEqual({ from: '2025-11-01', to: '2026-02-10' });
  });
});
