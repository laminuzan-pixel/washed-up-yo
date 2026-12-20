'use client';
// The counter's commands, run on the tablet's own copy so they work without internet (see tablet-client.tsx). The names
// and inputs match the owner pages' server actions, so the shared screens take either.
import type { CommandResult } from '@/domain/result';
import { manilaDay } from '@/domain/time';
import { expectedCash } from '@/modules/cash';
import { searchCustomers } from '@/modules/customers';
import type { ExpenseFields, ExpenseInput } from '@/modules/expenses';
import type { EditOrderInput, PlaceOrderInput, ReleaseInput } from '@/modules/orders';
import type { PaymentInput } from '@/modules/payments';
import { checkVoucherCode } from '@/modules/vouchers';
import { runLocal, runOnline, tablet } from './tablet-client';

type Status = 'received' | 'washing';
// What the shared screens expect back, as the server actions returned it.
type OrderMove = CommandResult<{ orderId: string; status: string }>;
type Paid = CommandResult<{ orderId: string; amount: number; change: number; due: number; released?: boolean }>;

export const enterPinAction = (input: { person: string; pin: string }) => runLocal('enterPin', input);
export const lockOwnerToolsAction = (input: object = {}) => runLocal('lockOwnerTools', input);
export const clockOutAction = (input: { person: string; pin: string }) => runLocal('clockOut', input);

export async function searchCustomersAction(query: string) {
  return searchCustomers((await tablet()).db, query);
}

export async function checkVoucherAction(input: { code: string; customerId: string | null; total: number }) {
  const t = await tablet();
  return (await t.actor()) ? checkVoucherCode(t.db, { ...input, now: new Date() }) : { ok: false as const, reason: 'No one is clocked in' };
}

/** The cash the drawer should hold right now, from the tablet's copy; null when no one is clocked in. */
export async function expectedCashAction() {
  const t = await tablet();
  return (await t.actor()) ? expectedCash(t.db, manilaDay(new Date())) : null;
}

export const placeOrderAction = (input: PlaceOrderInput) =>
  runLocal<{ orderId: string; number: string; customerName: string; total: number; change: number }>('placeOrder', input);
export const advanceAction = (input: { orderId: string; from?: Status; idempotencyKey?: string }) => runLocal('advanceOrder', input) as Promise<OrderMove>;
export const undoAction = (input: { orderId: string; to?: string; idempotencyKey?: string }) => runLocal('undoStatusChange', input) as Promise<OrderMove>;
export const takePaymentAction = (input: PaymentInput) => runLocal('takePayment', input) as Promise<Paid>;
export const releaseAction = (input: { orderId: string; idempotencyKey?: string }) => runLocal('releaseOrder', input) as Promise<CommandResult<{ orderId: string }>>;
export const payAndReleaseAction = (input: ReleaseInput) => runLocal('payAndRelease', input) as Promise<Paid>;
export const recordExpenseAction = (input: ExpenseInput) => runLocal('recordExpense', input);
export const closeCashAction = (input: { counted: number; idempotencyKey?: string }) =>
  runLocal<{ counted: number; expected: number; difference: number }>('closeCash', input);

// These change saved records, so they run on the shop against its latest figures.
export const voidAction = (input: { orderId: string; reason: string; confirmToken?: string; idempotencyKey?: string }) =>
  runOnline<{ orderId: string; refunded: number }>('voidOrder', input);
export const editExpenseAction = (input: ExpenseFields & { id?: string; reason?: string; idempotencyKey?: string }) => runOnline<{ id: string }>('editExpense', input);
export const editPaymentAction = (input: { paymentId: string; amount: number; method: 'cash' | 'gcash'; reason?: string; idempotencyKey?: string }) =>
  runOnline<{ paymentId: string }>('editPayment', input);
export const editOrderAction = (input: EditOrderInput) => runOnline<{ orderId: string }>('editOrder', input);
