'use client';
// The editable copy of a saved order's load, shared by the counter's "Fix order" sheet and the owners' panel.
import { useState } from 'react';
import type { OrderDetail } from '@/modules/orders';

export type DraftLine = { key: number; serviceId: string; quantity: string };

export function useOrderDraft(o: OrderDetail) {
  const [lines, setLines] = useState<DraftLine[]>(() => o.lines.map((l, i) => ({ key: i, serviceId: l.serviceId, quantity: String(l.quantity) })));
  const [pickupOn, setPickupOn] = useState(o.pickupOn ?? '');
  const [instructions, setInstructions] = useState(o.instructions ?? '');
  const [voucherCode, setVoucherCode] = useState(o.voucherCode ?? '');
  const [reason, setReason] = useState('');
  const choices = o.serviceChoices;
  const set = (key: number, patch: Partial<DraftLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  return {
    lines,
    choices,
    pickupOn,
    setPickupOn,
    instructions,
    setInstructions,
    voucherCode,
    setVoucherCode,
    reason,
    setReason,
    set,
    remove: (key: number) => setLines((ls) => ls.filter((l) => l.key !== key)),
    add: () => setLines((ls) => [...ls, { key: Math.max(0, ...ls.map((l) => l.key)) + 1, serviceId: choices[0]?.id ?? '', quantity: '' }]),
    input: () => ({
      orderId: o.id,
      lines: lines.map((l) => ({ serviceId: l.serviceId, quantity: Number(l.quantity) || 0 })),
      pickupOn: pickupOn || null,
      instructions,
      voucherCode,
      reason,
    }),
  };
}
