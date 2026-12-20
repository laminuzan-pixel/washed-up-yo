'use server';
// Thin owner actions: resolve the owner from the session, call one command, refresh the pages that show it.
import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { saveAddOnSettings, saveService, type ServiceInput } from '@/modules/catalog';
import type { Bracket } from '@/domain/pricing';
import { addStaff, disconnectDevice, registerDevice, saveStaffPay, setOwnerPin, setStaffPin, updateStaff, type StaffPay } from '@/modules/identity';
import { getAuth } from '@/server/auth';
import { DEVICE_COOKIE } from '@/server/device';
import { requireOwner } from '@/server/session';
import { putObject } from '@/server/storage';
import { error, success } from '@/domain/result';
import { createSingleUseVoucher, saveVoucher, setVoucherActive, type VoucherInput } from '@/modules/vouchers';
import { editExpense, recordExpense, removeExpense, saveCategory, type ExpenseFields, type ExpenseInput } from '@/modules/expenses';
import { recordAdjustment, recordRemittance, recountCash, setGcashOwner, type AdjustTarget } from '@/modules/cash';
import type { ExpenseGroup } from '@/db/schema';
import { adjustCustomerBalance, correctCustomerBalance, mergeCustomers } from '@/modules/customers';
import { addShift, approveOvertime, approveOvertimes, correctAttendance } from '@/modules/attendance';
import { adjustAdvanceBalance, approvePayroll, generatePayroll, giveAdvance, payPayroll, updatePayrollLine } from '@/modules/payroll';
import { approveProfitAllocation, recordProfitPayout, runProfitAllocation, setProfitShares } from '@/modules/owners';
import { resolveSyncProblem } from '@/modules/sync';
import { editInvestment, recordInvestment, removeInvestment, type InvestmentFields } from '@/modules/investments';

export async function saveServiceAction(input: ServiceInput) {
  const r = await saveService(await requireOwner(), input);
  revalidatePath('/admin/services');
  return r;
}

export async function saveAddOnAction(input: { label: string; brackets: Bracket[] }) {
  const r = await saveAddOnSettings(await requireOwner(), input);
  revalidatePath('/admin/settings');
  return r;
}

export async function addStaffAction(input: { name: string; pin: string }) {
  const r = await addStaff(await requireOwner(), input);
  revalidatePath('/admin/staff');
  return r;
}

export async function updateStaffAction(input: { staffId: string; name: string; active: boolean }) {
  const r = await updateStaff(await requireOwner(), input);
  revalidatePath('/admin/staff');
  return r;
}

export async function setStaffPinAction(input: { staffId: string; pin: string }) {
  return setStaffPin(await requireOwner(), input);
}

export async function setOwnerPinAction(input: { pin: string }) {
  return setOwnerPin(await requireOwner(), input);
}

/** Turns this browser into the shop device and signs the owner out of it, so owner pages are unreachable here. */
export async function registerDeviceAction(input: { name: string; confirmToken?: string }) {
  const r = await registerDevice(await requireOwner(), input);
  if (r.kind !== 'success') return r;
  (await cookies()).set(DEVICE_COOKIE, r.data.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365 * 5,
  });
  await getAuth().api.signOut({ headers: await headers() });
  // The form opens the counter itself: a redirect here reaches the client as a failed call, which shows a false
  // "Couldn't reach the server". The token stays in the cookie only.
  return { ...r, data: { deviceId: r.data.deviceId } };
}

export async function resolveSyncProblemAction(input: { id: string }) {
  const r = await resolveSyncProblem(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function disconnectDeviceAction(input: { deviceId: string }) {
  const r = await disconnectDevice(await requireOwner(), input);
  revalidatePath('/admin/device');
  return r;
}

export async function saveVoucherAction(input: VoucherInput) {
  const r = await saveVoucher(await requireOwner(), input);
  revalidatePath('/admin/vouchers');
  return r;
}

export async function setVoucherActiveAction(input: { id: string; active: boolean }) {
  const r = await setVoucherActive(await requireOwner(), input);
  revalidatePath('/admin/vouchers');
  return r;
}

export async function singleUseVoucherAction(input: { value: number; note: string }) {
  const r = await createSingleUseVoucher(await requireOwner(), input);
  revalidatePath('/admin/vouchers');
  return r;
}

export async function recordExpenseAction(input: ExpenseInput) {
  const r = await recordExpense(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

const RECEIPT_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

/** Stores the photo or PDF of an OR and returns its key; the expense saves the key with its other fields. */
export async function uploadReceiptAction(form: FormData) {
  await requireOwner();
  const file = form.get('file');
  if (!(file instanceof File) || !RECEIPT_TYPES[file.type]) return error('Attach a photo (JPG, PNG) or a PDF', undefined, 'receiptKey');
  if (file.size > 4 * 1024 * 1024) return error('That file is over 4 MB', 'Take a smaller photo, or scan it again at a lower size.', 'receiptKey');
  const key = `receipts/${crypto.randomUUID()}.${RECEIPT_TYPES[file.type]}`;
  try {
    await putObject(key, new Uint8Array(await file.arrayBuffer()), file.type);
  } catch (e) {
    console.error(e);
    return error('The attachment didn’t upload', 'Check the connection and attach it again.', 'receiptKey');
  }
  return success({ key }, 'Attachment uploaded');
}

export async function removeExpenseAction(input: { id: string; reason: string; idempotencyKey?: string }) {
  const r = await removeExpense(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function editExpenseAction(input: ExpenseFields & { id?: string; reason?: string; idempotencyKey?: string }) {
  const r = await editExpense(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function saveCategoryAction(input: { id?: string; name: string; group: ExpenseGroup }) {
  const r = await saveCategory(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function adjustmentAction(input: { target: AdjustTarget; amount: number; reason: string; ownerId?: string; idempotencyKey?: string }) {
  const r = await recordAdjustment(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function remittanceAction(input: { ownerId: string; method: 'cash' | 'gcash'; amount: number; note?: string; idempotencyKey?: string }) {
  const r = await recordRemittance(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function recountAction(input: { day: string; counted: number; reason: string; idempotencyKey?: string }) {
  const r = await recountCash(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function gcashOwnerAction(input: { ownerId: string }) {
  const r = await setGcashOwner(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function customerBalanceAction(input: { customerId: string; amount: number; reason: string; owedSince?: string; idempotencyKey?: string }) {
  const r = await adjustCustomerBalance(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function correctBalanceAction(input: { orderId: string; amount: number; reason: string; idempotencyKey?: string }) {
  const r = await correctCustomerBalance(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function mergeCustomersAction(input: { keepId: string; mergeId: string }) {
  const r = await mergeCustomers(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function saveStaffPayAction(input: StaffPay) {
  const r = await saveStaffPay(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function correctAttendanceAction(input: { attendanceId: string; clockIn: string; clockOut: string | null; reason: string }) {
  const r = await correctAttendance(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function addShiftAction(input: { staffId: string; clockIn: string; clockOut: string; reason: string }) {
  const r = await addShift(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function approveOvertimeAction(input: { attendanceId: string; minutes: number }) {
  const r = await approveOvertime(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function approveAllOvertimeAction(input: { items: { attendanceId: string; minutes: number }[] }) {
  const r = await approveOvertimes(await requireOwner(), input.items);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function giveAdvanceAction(input: { staffId: string; amount: number; paidFrom: string; idempotencyKey?: string }) {
  const r = await giveAdvance(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function adjustAdvanceAction(input: { staffId: string; amount: number; reason: string; idempotencyKey?: string }) {
  const r = await adjustAdvanceBalance(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function generatePayrollAction(input: { day: string }) {
  const r = await generatePayroll(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function updatePayrollLineAction(input: { lineId: string; adjustment: number; adjustmentReason: string; advanceDeduction: number }) {
  const r = await updatePayrollLine(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function approvePayrollAction(input: { runId: string }) {
  const r = await approvePayroll(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function payPayrollAction(input: { runId: string; paidFrom: string; approve?: boolean; idempotencyKey?: string }) {
  const r = await payPayroll(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function profitSharesAction(input: { shares: { ownerId: string; share: number }[] }) {
  const r = await setProfitShares(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function runProfitAction(input: { month: string }) {
  const r = await runProfitAllocation(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function approveProfitAction(input: { allocationId: string }) {
  const r = await approveProfitAllocation(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function profitPayoutAction(input: { allocationId: string; ownerId: string; amount: number; method: 'cash' | 'gcash' | 'held'; idempotencyKey?: string }) {
  const r = await recordProfitPayout(await requireOwner(), input);
  revalidatePath('/admin', 'layout');
  return r;
}

export async function recordInvestmentAction(input: InvestmentFields & { idempotencyKey?: string }) {
  const r = await recordInvestment(await requireOwner(), input);
  revalidatePath('/admin/owners/investment');
  return r;
}

export async function editInvestmentAction(input: InvestmentFields & { id: string; reason: string; idempotencyKey?: string }) {
  const r = await editInvestment(await requireOwner(), input);
  revalidatePath('/admin/owners/investment');
  return r;
}

export async function removeInvestmentAction(input: { id: string; reason: string; idempotencyKey?: string }) {
  const r = await removeInvestment(await requireOwner(), input);
  revalidatePath('/admin/owners/investment');
  return r;
}
