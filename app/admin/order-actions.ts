'use server';
// The order panel's actions for an owner on their own login (same commands as the counter, as the owner).
import { revalidatePath } from 'next/cache';
import { searchCustomers } from '@/modules/customers';
import {
  advanceOrder,
  editOrder,
  editOrderDates,
  moveOrders,
  payAndRelease,
  placeOwnOrder,
  releaseOrder,
  undoStatusChange,
  voidOrder,
  type EditOrderInput,
  type OrderDatesInput,
  type PlaceOrderInput,
  type ReleaseInput,
} from '@/modules/orders';
import { editPayment, takePayment, type PaymentInput } from '@/modules/payments';
import { requireOwner } from '@/server/session';
import { checkVoucherCode } from '@/modules/vouchers';

async function asOwner<T>(fn: (ctx: Awaited<ReturnType<typeof requireOwner>>) => Promise<T>) {
  const r = await fn(await requireOwner());
  revalidatePath('/admin', 'layout');
  return r;
}

export async function advanceAction(input: { orderId: string; from?: 'received' | 'washing'; idempotencyKey?: string }) {
  return asOwner((ctx) => advanceOrder(ctx, input));
}

export async function moveOrdersAction(input: { orderIds: string[]; from: 'received' | 'washing' | 'ready'; idempotencyKey?: string }) {
  return asOwner((ctx) => moveOrders(ctx, input));
}

export async function undoAction(input: { orderId: string; to?: string; idempotencyKey?: string }) {
  return asOwner((ctx) => undoStatusChange(ctx, input));
}

export async function takePaymentAction(input: PaymentInput) {
  return asOwner((ctx) => takePayment(ctx, input));
}

export async function releaseAction(input: { orderId: string; idempotencyKey?: string }) {
  return asOwner((ctx) => releaseOrder(ctx, input));
}

export async function payAndReleaseAction(input: ReleaseInput) {
  return asOwner((ctx) => payAndRelease(ctx, input));
}

export async function voidAction(input: { orderId: string; reason: string; confirmToken?: string; idempotencyKey?: string }) {
  return asOwner((ctx) => voidOrder(ctx, input));
}

export async function editPaymentAction(input: { paymentId: string; amount: number; method: 'cash' | 'gcash'; reason?: string; idempotencyKey?: string }) {
  return asOwner((ctx) => editPayment(ctx, input));
}

export async function editOrderAction(input: EditOrderInput) {
  return asOwner((ctx) => editOrder(ctx, input));
}

export async function editOrderDatesAction(input: OrderDatesInput) {
  return asOwner((ctx) => editOrderDates(ctx, input));
}

// ── New order from the dashboard ──────────────────────────────────────────
export async function placeOrderAction(input: PlaceOrderInput) {
  return asOwner((ctx) => placeOwnOrder(ctx, input));
}

export async function checkVoucherAction(input: { code: string; customerId: string | null; total: number }) {
  const { db, now } = await requireOwner();
  return checkVoucherCode(db, { code: input.code, customerId: input.customerId, total: input.total, now });
}

export async function searchCustomersAction(query: string) {
  return searchCustomers((await requireOwner()).db, String(query ?? ''));
}
