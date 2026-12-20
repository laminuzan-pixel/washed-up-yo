// What each Excel export contains. Reports add their tables here.
import type { Db } from '@/db/types';
import type { Sheet } from '@/server/excel';
import { and, asc, gte, lte } from 'drizzle-orm';
import { cashClosing, payrollRun } from '@/db/schema';
import { manilaTime } from '@/domain/time';
import { attendanceReview } from './attendance';
import { listCustomers } from './customers';
import { listExpenses } from './expenses';
import { listInvestments } from './investments';
import { personNames } from './identity';
import { getPayroll } from './payroll';
import { MOVE_LABEL, moneyMoves, type MoveKind } from './ledger';
import { orderNumber } from '@/domain/pricing';
import {
  bucketFor,
  cashVsGcash,
  customerMix,
  expenseBreakdown,
  kilosAndMix,
  missingOr,
  orderPatterns,
  ownerBalanceTrend,
  payrollShare,
  profitByMonth,
  salesVsExpenses,
  unpaidAging,
  voucherReport,
} from './reports';

export type ReportName = 'ledger' | 'money' | 'operations' | 'people' | 'expenses' | 'payroll' | 'attendance' | 'closings' | 'customers' | 'investments';
type Range = { from: string; to: string };

export async function exportSheets(db: Db, report: ReportName, range: Range, params: Record<string, string>): Promise<Sheet[] | null> {
  if (report === 'ledger') {
    const names = await personNames(db);
    const kind = params.kind as MoveKind | undefined;
    const moves = (await moneyMoves(db, range)).filter((m) => !kind || m.kind === kind);
    return [
      {
        name: 'Ledger',
        columns: [
          { header: 'Date', key: 'day', width: 12 },
          { header: 'Kind', key: 'kind' },
          { header: 'What', key: 'description', width: 44 },
          { header: 'Drawer', key: 'cash', money: true },
          { header: 'GCash', key: 'gcash', money: true },
          { header: 'Owner', key: 'owner' },
          { header: 'Owner balance change', key: 'ownerDelta', money: true },
          { header: 'By', key: 'by' },
        ],
        rows: moves.map((m) => ({
          day: m.day,
          kind: MOVE_LABEL[m.kind],
          description: m.description,
          cash: m.cash,
          gcash: m.gcash,
          owner: m.ownerId ? names.get(`owner:${m.ownerId}`) : '',
          ownerDelta: m.ownerDelta,
          by: names.get(m.by) ?? '',
        })),
      },
    ];
  }
  if (report === 'expenses') {
    const rows = await listExpenses(db, range);
    return [
      {
        name: 'Expenses',
        columns: [
          { header: 'Date', key: 'businessDay', width: 12 },
          { header: 'Group', key: 'group', width: 20 },
          { header: 'Category', key: 'categoryName', width: 22 },
          { header: 'What', key: 'description', width: 30 },
          { header: 'Supplier', key: 'supplier', width: 20 },
          { header: 'OR / Invoice no.', key: 'orInvoiceNo' },
          { header: 'Paid from', key: 'paidByName' },
          { header: 'Amount', key: 'amount', money: true },
          { header: 'Recorded by', key: 'by' },
        ],
        rows,
      },
    ];
  }
  if (report === 'payroll') {
    const runs = await db.select().from(payrollRun).where(and(gte(payrollRun.periodStart, range.from), lte(payrollRun.periodStart, range.to))).orderBy(asc(payrollRun.periodStart));
    const rows = [];
    for (const r of runs)
      for (const l of (await getPayroll(db, r.id))!.lines)
        rows.push({ period: `${r.periodStart} – ${r.periodEnd}`, payDate: r.payDate, status: r.status, ...l, adjustmentReason: l.adjustmentReason ?? '' });
    return [
      {
        name: 'Payroll',
        columns: [
          { header: 'Period', key: 'period', width: 24 },
          { header: 'Pay date', key: 'payDate', width: 12 },
          { header: 'Status', key: 'status' },
          { header: 'Staff', key: 'name' },
          { header: 'Days', key: 'days' },
          { header: 'Basic', key: 'basic', money: true },
          { header: 'Allowance', key: 'allowance', money: true },
          { header: 'Overtime', key: 'overtime', money: true },
          { header: 'Undertime', key: 'undertime', money: true },
          { header: 'Adjustment', key: 'adjustment', money: true },
          { header: 'Adjustment reason', key: 'adjustmentReason', width: 24 },
          { header: 'Gross', key: 'gross', money: true },
          { header: 'Advance deducted', key: 'advanceDeduction', money: true },
          { header: 'Net pay', key: 'net', money: true },
        ],
        rows,
      },
    ];
  }
  if (report === 'attendance') {
    const review = await attendanceReview(db, { start: range.from, end: range.to }, new Date());
    return [
      {
        name: 'Attendance',
        columns: [
          { header: 'Date', key: 'day', width: 12 },
          { header: 'Staff', key: 'name' },
          { header: 'In', key: 'in' },
          { header: 'Out', key: 'out' },
          { header: 'Late (min)', key: 'lateMinutes' },
          { header: 'Early (min)', key: 'earlyMinutes' },
          { header: 'After shift (min)', key: 'extraMinutes' },
          { header: 'Overtime approved (min)', key: 'approvedOvertimeMinutes' },
          { header: 'Correction', key: 'correctionReason', width: 28 },
        ],
        rows: review.flatMap((r) =>
          r.days.map((d) => ({ ...d, name: r.name, in: manilaTime(d.clockIn), out: d.clockOut ? manilaTime(d.clockOut) : 'No clock-out', correctionReason: d.correctionReason ?? '' })),
        ),
      },
    ];
  }
  if (report === 'closings') {
    const names = await personNames(db);
    const rows = await db.select().from(cashClosing).where(and(gte(cashClosing.businessDay, range.from), lte(cashClosing.businessDay, range.to))).orderBy(asc(cashClosing.businessDay));
    return [
      {
        name: 'Cash closings',
        columns: [
          { header: 'Date', key: 'businessDay', width: 12 },
          { header: 'Expected', key: 'expected', money: true },
          { header: 'Counted', key: 'counted', money: true },
          { header: 'Difference', key: 'difference', money: true },
          { header: 'Counted by', key: 'by' },
        ],
        rows: rows.map((r) => ({ ...r, by: names.get(r.createdBy) ?? '' })),
      },
    ];
  }
  if (report === 'investments') {
    // Every entry, whatever the range: the running total only adds up from the first one.
    return [
      {
        name: 'Investments',
        columns: [
          { header: 'Date', key: 'day', width: 12 },
          { header: 'Owner', key: 'name' },
          { header: 'What it was for', key: 'note', width: 32 },
          { header: 'Amount', key: 'amount', money: true },
          { header: 'Total after', key: 'total', money: true },
        ],
        rows: await listInvestments(db),
      },
    ];
  }
  if (report === 'customers') {
    const rows = (await listCustomers(db, '', 100_000)).filter((c) => c.balance > 0);
    return [
      {
        name: 'Customer balances',
        columns: [
          { header: 'Customer', key: 'name', width: 24 },
          { header: 'Phone', key: 'phone' },
          { header: 'Orders', key: 'orders' },
          { header: 'Last visit', key: 'lastVisit', width: 12 },
          { header: 'Owes', key: 'balance', money: true },
        ],
        rows,
      },
    ];
  }
  const b = bucketFor(range);
  // Profit rows are whole months (collected, expenses and payroll always are), so net sales must cover whole months too.
  const months = { from: `${range.from.slice(0, 7)}-01`, to: range.to };
  const period = { header: b === 'day' ? 'Day' : 'Month', key: 'bucket', width: 12 };
  if (report === 'money') {
    const [trend, profit, methods, exp] = await Promise.all([salesVsExpenses(db, range, b), profitByMonth(db, months), cashVsGcash(db, range, b), expenseBreakdown(db, range)]);
    return [
      {
        name: 'Sales vs expenses',
        columns: [period, { header: 'Gross sales', key: 'gross', money: true }, { header: 'Voucher discounts', key: 'discounts', money: true }, { header: 'Net sales', key: 'net', money: true }, { header: 'Expenses', key: 'expenses', money: true }],
        rows: trend,
      },
      {
        name: 'Profit by month',
        columns: [{ header: 'Month', key: 'month' }, { header: 'Net sales', key: 'net', money: true }, { header: 'Collected', key: 'collected', money: true }, { header: 'Expenses', key: 'expenses', money: true }, { header: 'Gross payroll', key: 'payroll', money: true }, { header: 'Profit', key: 'profit', money: true }],
        rows: profit,
      },
      { name: 'Cash vs GCash', columns: [period, { header: 'Cash', key: 'cash', money: true }, { header: 'GCash', key: 'gcash', money: true }], rows: methods },
      {
        name: 'Expenses',
        columns: [{ header: 'Group', key: 'group', width: 22 }, { header: 'Category', key: 'category', width: 24 }, { header: 'Amount', key: 'amount', money: true }],
        rows: exp.groups.flatMap((g) => g.categories.map((c) => ({ group: g.group, category: c.name, amount: c.amount }))),
      },
    ];
  }
  if (report === 'operations') {
    const [kilos, patterns, customers, aging] = await Promise.all([kilosAndMix(db, range, b), orderPatterns(db, range), customerMix(db, range, b), unpaidAging(db, new Date())]);
    return [
      { name: 'Kilos by service', columns: [period, ...kilos.services.map((s) => ({ header: `${s} (kg)`, key: s })), { header: 'Total kg', key: 'kg' }, { header: 'Pieces', key: 'pieces' }], rows: kilos.rows },
      { name: 'Busiest days', columns: [{ header: 'Day', key: 'label' }, { header: 'Orders', key: 'orders' }, { header: 'Net sales', key: 'net', money: true }], rows: patterns.byWeekday },
      { name: 'Busiest hours', columns: [{ header: 'Hour', key: 'label' }, { header: 'Orders', key: 'orders' }], rows: patterns.byHour },
      { name: 'New vs returning', columns: [period, { header: 'New', key: 'new' }, { header: 'Returning', key: 'returning' }], rows: customers.mix },
      { name: 'Top customers', columns: [{ header: 'Customer', key: 'name', width: 24 }, { header: 'Orders', key: 'orders' }, { header: 'Net sales', key: 'net', money: true }], rows: customers.top },
      {
        name: 'Unpaid by age',
        columns: [{ header: 'Order', key: 'order' }, { header: 'Customer', key: 'name', width: 24 }, { header: 'Order date', key: 'day' }, { header: 'Days', key: 'age' }, { header: 'Due', key: 'due', money: true }],
        rows: aging.orders.map((o) => ({ ...o, order: orderNumber(o.number) })),
      },
    ];
  }
  if (report === 'people') {
    const [share, balances, vouchers, missing] = await Promise.all([payrollShare(db, months), ownerBalanceTrend(db, range, b), voucherReport(db, range), missingOr(db, range)]);
    return [
      {
        name: 'Payroll share',
        columns: [{ header: 'Month', key: 'month' }, { header: 'Gross payroll', key: 'payroll', money: true }, { header: 'Net sales', key: 'net', money: true }, { header: 'Share (%)', key: 'share' }],
        rows: share,
      },
      { name: 'Owner balances', columns: [period, ...balances.owners.map((o) => ({ header: o, key: o, money: true }))], rows: balances.rows },
      { name: 'Vouchers', columns: [{ header: 'Code', key: 'code' }, { header: 'Uses', key: 'uses' }, { header: 'Given', key: 'given', money: true }, { header: 'Order totals', key: 'net', money: true }], rows: vouchers.vouchers },
      {
        name: 'Missing OR',
        columns: [{ header: 'Date', key: 'businessDay' }, { header: 'What', key: 'description', width: 30 }, { header: 'Category', key: 'categoryName', width: 22 }, { header: 'Paid from', key: 'paidByName' }, { header: 'Supplier', key: 'supplier' }, { header: 'Amount', key: 'amount', money: true }],
        rows: missing,
      },
    ];
  }
  return null;
}
