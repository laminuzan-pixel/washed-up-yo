import { describe, expect, it } from 'vitest';
import { daysBetween } from '@/domain/time';
import { boardBrief, type OrderCard, type StatusBoard } from '@/modules/orders';

const card = (number: string, status: OrderCard['status'], createdAt: string, total: number, paid: number): OrderCard => ({
  id: number,
  number,
  status,
  customerName: number,
  load: '5 kg Regular',
  pickupOn: null,
  total,
  paid,
  due: total - paid,
  paymentStatus: paid >= total ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid',
  createdAt: new Date(createdAt),
});

describe('Today brief', () => {
  // 2026-11-19 in Manila; 08:00 Manila is 00:00 UTC.
  const board: StatusBoard = {
    received: [card('WUY-00411', 'received', '2026-11-19T01:12:00Z', 24250, 0), card('WUY-00412', 'received', '2026-11-19T02:40:00Z', 16500, 16500)],
    washing: [],
    ready: [
      card('WUY-00162', 'ready', '2026-10-24T03:00:00Z', 37600, 37600),
      card('WUY-00227', 'ready', '2026-10-31T03:00:00Z', 23950, 0),
      card('WUY-00343', 'ready', '2026-11-04T03:00:00Z', 20600, 10000),
      card('WUY-00376', 'ready', '2026-11-11T03:00:00Z', 15800, 0),
    ],
    collected: [],
  };

  it('counts ready orders that owe money, laundry waiting 2+ weeks and unpaid drop-offs', () => {
    const b = boardBrief(board, '2026-11-19');
    expect(b.owing).toEqual({ count: 3, due: 23950 + 10600 + 15800 });
    expect(b.waiting.count).toBe(3);
    expect(b.waiting.oldest?.number).toBe('WUY-00162');
    expect(b.unpaidDropOffs.map((c) => c.number)).toEqual(['WUY-00411']);
    expect(b.dueFromToday).toBe(24250);
    expect(b.unpaidToday).toBe(1);
  });

  it('counts business days', () => {
    expect(daysBetween('2026-10-24', '2026-11-19')).toBe(26);
    expect(daysBetween('2026-11-19', '2026-11-19')).toBe(0);
  });
});
