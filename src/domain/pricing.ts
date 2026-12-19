// Pure order pricing, shared by the placeOrder command and the counter's running summary.

export type Unit = 'kg' | 'piece';
export type PriceableService = { id: string; name: string; unit: Unit; rate: number; minimumCharge: number };
export type Bracket = { fromKg: number; fee: number };
export type LineInput = { serviceId: string; quantity: number };
export type PricedLine = {
  serviceId: string;
  serviceName: string;
  unit: Unit;
  quantity: number;
  rate: number;
  amount: number;
};

/** Quantity × rate, rounded to the centavo, never below the minimum charge. Quantities have 2 decimals. */
export function lineAmount(quantity: number, rate: number, minimumCharge: number): number {
  return Math.max(Math.round((Math.round(quantity * 100) * rate) / 100), minimumCharge);
}

/** The largest bracket whose threshold is ≤ total kg; nothing below the first bracket. */
export function addOnFee(brackets: Bracket[], kg: number): number {
  return brackets.reduce((best, b) => (kg >= b.fromKg && (!best || b.fromKg > best.fromKg) ? b : best), null as Bracket | null)?.fee ?? 0;
}

export function priceOrder(services: PriceableService[], brackets: Bracket[], lines: LineInput[]) {
  const priced: PricedLine[] = [];
  for (const l of lines) {
    const s = services.find((x) => x.id === l.serviceId);
    if (!s || !(l.quantity > 0)) continue;
    priced.push({
      serviceId: s.id,
      serviceName: s.name,
      unit: s.unit,
      quantity: l.quantity,
      rate: s.rate,
      amount: lineAmount(l.quantity, s.rate, s.minimumCharge),
    });
  }
  const kg = Math.round(priced.filter((l) => l.unit === 'kg').reduce((t, l) => t + l.quantity * 100, 0)) / 100;
  const servicesTotal = priced.reduce((t, l) => t + l.amount, 0);
  const fee = priced.length ? addOnFee(brackets, kg) : 0;
  return { lines: priced, kg, services: servicesTotal, addOnFee: fee, total: servicesTotal + fee };
}

/** Order totals are whole pesos: a total with any centavos rounds up to the next peso. */
export const roundUpPeso = (amount: number) => Math.ceil(amount / 100) * 100;

export type OrderStatus = 'received' | 'washing' | 'ready' | 'collected' | 'voided';
export const statusLabel: Record<OrderStatus, string> = {
  received: 'Received',
  washing: 'Washing',
  ready: 'Ready',
  collected: 'Collected',
  voided: 'Voided',
};

export type PaymentStatus = 'Unpaid' | 'Partial' | 'Paid';
/** Derived from payments, never stored. */
export function paymentStatus(total: number, paid: number): PaymentStatus {
  if (paid <= 0) return 'Unpaid';
  return total - paid > 0 ? 'Partial' : 'Paid';
}

export const orderNumber = (n: number) => 'WUY-' + String(n).padStart(5, '0');

export function describeLoad(lines: { serviceName: string; unit: Unit; quantity: number }[]): string {
  return lines.map((l) => `${l.quantity} ${l.unit === 'kg' ? 'kg' : l.quantity === 1 ? 'pc' : 'pcs'} ${l.serviceName}`).join(' + ');
}
