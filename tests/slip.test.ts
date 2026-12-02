import { describe, expect, it } from 'vitest';
import type { OrderDetail } from '@/modules/orders';
import { PAPER_COLUMNS, receipt, toAscii, wrap } from '@/ui/escpos';
import { slipEscpos } from '@/ui/slip';

/** The printed text: drop the commands (ESC @ is 2 bytes; ESC d / ESC a / ESC E / GS ! are 3). */
const printed = (bytes: Uint8Array) =>
  Buffer.from(bytes)
    .toString('latin1')
    .replace(/\x1b@|[\x1b\x1d][\s\S]{2}/g, '')
    .split('\n');

// Every optional part present: phone, voucher, a payment, pickup day, instructions.
const order = {
  number: 'WUY-00042',
  customerName: 'Maria Dela Cruz-Santiago',
  customerPhone: '0917 123 4567',
  createdAt: new Date('2026-11-25T02:30:00Z'),
  lines: [
    { id: 'a', serviceName: 'Wash, dry and fold', unit: 'kg', quantity: 7.5, amount: 26250 },
    { id: 'b', serviceName: 'Comforter', unit: 'piece', quantity: 2, amount: 30000 },
  ],
  addOnFee: 4000,
  discount: 5000,
  voucherCode: 'SUKI50',
  total: 55250,
  paid: 20000,
  due: 35250,
  payments: [{ method: 'cash', amount: 20000, isRefund: false }],
  status: 'received',
  pickupOn: '2026-11-27',
  takenBy: 'Joy',
  load: '7.5 kg Wash, dry and fold + 2 pcs Comforter',
  instructions: 'Separate the whites',
} as unknown as OrderDetail;

describe('escpos', () => {
  it('folds to ASCII', () => expect(toAscii('₱1,250 · −₱50 “ok” Piña')).toBe('P1,250 - -P50 "ok" Pina'));
  it('wraps to the width', () => expect(wrap('abcdefgh x', 3)).toEqual(['abc', 'def', 'gh', 'x']));
  it('wraps big text to half the columns', () => {
    const lines = printed(receipt(32).big().para('a'.repeat(20)).big(false).para('b'.repeat(20)).bytes());
    expect(lines.slice(0, 3)).toEqual(['a'.repeat(16), 'a'.repeat(4), 'b'.repeat(20)]);
  });
});

describe('slip on a thermal printer', () => {
  it.each(Object.keys(PAPER_COLUMNS) as (keyof typeof PAPER_COLUMNS)[])('prints the whole %s mm slip, ASCII and within the paper', (paper) => {
    const columns = PAPER_COLUMNS[paper];
    const bytes = slipEscpos(order, 'Detergent and softener', 'both', paper);
    expect(bytes.every((b) => b < 0x80)).toBe(true);
    const lines = printed(bytes);
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(columns);
    const text = lines.join('\n');
    for (const want of [
      'WASHED UP YO',
      'Claim slip - Nov 25, 10:30 AM',
      'WUY-00042',
      'Maria Dela Cruz-Santiago',
      '0917 123 4567',
      /7\.5 kg Wash, dry and (fold)? +P262\.50/, // the name wraps under the amount on 58 mm
      /2 pcs Comforter +P300\.00/,
      /Detergent and softener +P40\.00/,
      /Voucher SUKI50 +-P50\.00/,
      /TOTAL +P552\.50/,
      /Paid in cash +P200\.00/,
      /DUE AT PICKUP +P352\.50/,
      /Pickup Fri, Nov 27 - taken by\s+Joy/,
      'Present this slip at pickup.',
      '-- cut here --',
      'BAG TAG',
      'Note: Separate the whites',
      /Pickup Fri, Nov 27 +Due P352\.50/,
    ])
      expect(text).toMatch(want);
  });

  it('prints only the part asked for', () => {
    const slip = printed(slipEscpos(order, 'Add-on', 'slip', '58')).join('\n');
    const tag = printed(slipEscpos(order, 'Add-on', 'tag', '58')).join('\n');
    expect(slip).toContain('Present this slip');
    expect(slip).not.toContain('BAG TAG');
    expect(slip).not.toContain('cut here');
    expect(tag).toContain('BAG TAG');
    expect(tag).not.toContain('Claim slip');
  });
});
