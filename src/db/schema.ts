import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgSequence,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts('created_at').notNull().defaultNow();
/** "owner:<id>" / "staff:<id>"; null only for seeded reference rows. */
const createdBy = () => text('created_by');

// ── Better Auth (owner logins) ────────────────────────────────────────────
export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: ts('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
});

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: ts('access_token_expires_at'),
  refreshTokenExpiresAt: ts('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: ts('expires_at').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

// ── Identity ──────────────────────────────────────────────────────────────
/** One row per owner; id is the Better Auth user id. */
export const owner = pgTable('owner', {
  id: text('id').primaryKey().references(() => user.id),
  name: text('name').notNull(),
  pinHash: text('pin_hash'),
  failedPins: integer('failed_pins').notNull().default(0),
  lockedUntil: ts('locked_until'),
  /** Profit share in basis points (5000 = 50%). Placeholder until the client gives the real split. */
  profitShare: integer('profit_share').notNull().default(5000),
  createdAt: createdAt(),
});

export const staff = pgTable('staff', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  pinHash: text('pin_hash').notNull(),
  active: boolean('active').notNull().default(true),
  dailyRate: integer('daily_rate').notNull().default(0),
  allowanceType: text('allowance_type', { enum: ['per_day', 'per_payday'] }).notNull().default('per_day'),
  allowance: integer('allowance').notNull().default(0),
  /** "HH:MM", Manila time. */
  shiftStart: text('shift_start').notNull().default('08:00'),
  shiftEnd: text('shift_end').notNull().default('17:00'),
  failedPins: integer('failed_pins').notNull().default(0),
  lockedUntil: ts('locked_until'),
  createdAt: createdAt(),
  createdBy: createdBy(),
});

export const shopDevice = pgTable('shop_device', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  /** The active staff member or owner, as "staff:<id>" / "owner:<id>". */
  activePerson: text('active_person'),
  /** When the active person entered their PIN; an owner's unlock runs out after OWNER_UNLOCK_MS. */
  activeSince: ts('active_since'),
  /** Any check-in from the tablet, even one that couldn't send everything. */
  lastSeenAt: ts('last_seen_at'),
  /** The last check-in that left no waiting changes and handed the tablet the latest data. */
  lastSyncAt: ts('last_sync_at'),
  /** Waiting changes the tablet still held at its last check-in. */
  waitingChanges: integer('waiting_changes').notNull().default(0),
  /** Order numbers reserved for the tablet: [{ from, to }], oldest first. */
  numberBlocks: jsonb('number_blocks').$type<{ from: number; to: number }[]>().notNull().default([]),
  createdAt: createdAt(),
  createdBy: createdBy(),
});

/** A waiting change that clashed with admin, or something an owner should know about a sync. Kept until resolved. */
export const syncProblem = pgTable('sync_problem', {
  id: uuid('id').primaryKey().defaultRandom(),
  deviceId: uuid('device_id').notNull(),
  /** The waiting change's key; null for problems about the sync itself (the tablet's clock). */
  changeKey: text('change_key'),
  /** refused: the change was not applied. noted: it was applied, but an owner should look. */
  kind: text('kind', { enum: ['refused', 'noted'] }).notNull(),
  command: text('command').notNull(),
  input: jsonb('input'),
  /** When it happened on the tablet. */
  at: ts('at').notNull(),
  by: text('by'),
  title: text('title').notNull(),
  detail: text('detail'),
  resolvedAt: ts('resolved_at'),
  resolvedBy: text('resolved_by'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('sync_problem_change_idx').on(t.changeKey, t.title)]);

export const attendance = pgTable(
  'attendance',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    staffId: uuid('staff_id').notNull().references(() => staff.id),
    clockIn: ts('clock_in').notNull(),
    clockOut: ts('clock_out'),
    deviceId: uuid('device_id').references(() => shopDevice.id),
    approvedOvertimeMinutes: integer('approved_overtime_minutes').notNull().default(0),
    correctedBy: text('corrected_by'),
    correctionReason: text('correction_reason'),
  },
  (t) => [index('attendance_staff_idx').on(t.staffId, t.clockIn)],
);

// ── Catalog ───────────────────────────────────────────────────────────────
export const service = pgTable('service', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  unit: text('unit', { enum: ['kg', 'piece'] }).notNull(),
  rate: integer('rate').notNull(),
  minimumCharge: integer('minimum_charge').notNull().default(0),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
  createdBy: createdBy(),
});

export const addOnBracket = pgTable('add_on_bracket', {
  id: serial('id').primaryKey(),
  fromKg: numeric('from_kg', { precision: 8, scale: 2, mode: 'number' }).notNull(),
  fee: integer('fee').notNull(),
  createdAt: createdAt(),
  createdBy: createdBy(),
});

export const setting = pgTable('setting', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  createdAt: createdAt(),
  createdBy: createdBy(),
});

// ── Customers ─────────────────────────────────────────────────────────────
export const customer = pgTable(
  'customer',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    phone: text('phone'),
    mergedInto: uuid('merged_into'),
    createdAt: createdAt(),
    createdBy: createdBy(),
  },
  (t) => [index('customer_name_idx').on(t.normalizedName)],
);

// ── Orders ────────────────────────────────────────────────────────────────
export const orderNumberSeq = pgSequence('order_number_seq', { startWith: 1 });

export const order = pgTable(
  'order',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    number: integer('number').notNull().unique().default(sql`nextval('order_number_seq')`),
    customerId: uuid('customer_id').notNull().references(() => customer.id),
    /** A balance adjustment is an order with no lines carrying a customer's old unpaid amount. */
    kind: text('kind', { enum: ['laundry', 'balance_adjustment'] }).notNull().default('laundry'),
    status: text('status', { enum: ['received', 'washing', 'ready', 'collected', 'voided'] }).notNull(),
    services: integer('services').notNull(),
    discount: integer('discount').notNull().default(0),
    addOnFee: integer('add_on_fee').notNull(),
    total: integer('total').notNull(),
    pickupOn: date('pickup_on'),
    instructions: text('instructions'),
    businessDay: date('business_day').notNull(),
    collectedAt: ts('collected_at'),
    voucherId: uuid('voucher_id'),
    voidReason: text('void_reason'),
    voidedAt: ts('voided_at'),
    voidedBy: text('voided_by'),
    createdAt: createdAt(),
    createdBy: createdBy().notNull(),
  },
  (t) => [index('order_status_idx').on(t.status), index('order_customer_idx').on(t.customerId), index('order_business_day_idx').on(t.businessDay)],
);

export const orderLine = pgTable(
  'order_line',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id').notNull().references(() => order.id),
    serviceId: uuid('service_id').notNull().references(() => service.id),
    serviceName: text('service_name').notNull(),
    unit: text('unit', { enum: ['kg', 'piece'] }).notNull(),
    quantity: numeric('quantity', { precision: 10, scale: 2, mode: 'number' }).notNull(),
    rate: integer('rate').notNull(),
    amount: integer('amount').notNull(),
  },
  // Every order card, receipt and report reads lines by order.
  (t) => [index('order_line_order_idx').on(t.orderId)],
);

export const orderStatusChange = pgTable(
  'order_status_change',
  {
    id: serial('id').primaryKey(),
    orderId: uuid('order_id').notNull().references(() => order.id),
    from: text('from').notNull(),
    to: text('to').notNull(),
    kind: text('kind', { enum: ['advance', 'undo', 'release', 'void'] }).notNull(),
    createdAt: createdAt(),
    createdBy: createdBy().notNull(),
  },
  (t) => [index('order_status_change_order_idx').on(t.orderId)],
);

// ── Payments and cash ─────────────────────────────────────────────────────
export const payment = pgTable(
  'payment',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id').notNull().references(() => order.id),
    method: text('method', { enum: ['cash', 'gcash'] }).notNull(),
    /** Negative for refunds. */
    amount: integer('amount').notNull(),
    isRefund: boolean('is_refund').notNull().default(false),
    /** Cash an owner took away from the counter (on the dashboard): it is in their hands, not the drawer. */
    heldBy: text('held_by').references(() => owner.id),
    businessDay: date('business_day').notNull(),
    createdAt: createdAt(),
    createdBy: createdBy().notNull(),
  },
  (t) => [index('payment_order_idx').on(t.orderId), index('payment_day_idx').on(t.businessDay)],
);

export const cashMovement = pgTable(
  'cash_movement',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessDay: date('business_day').notNull(),
    kind: text('kind', {
      enum: ['adjustment', 'remittance', 'gcash_change', 'cash_advance', 'payroll_payout', 'expense'],
    }).notNull(),
    cash: integer('cash').notNull().default(0),
    gcash: integer('gcash').notNull().default(0),
    orderId: uuid('order_id').references(() => order.id),
    /** Remittances and owner-balance adjustments name the owner; ownerDelta is the change to their balance. */
    ownerId: text('owner_id').references(() => owner.id),
    ownerDelta: integer('owner_delta').notNull().default(0),
    reason: text('reason'),
    createdAt: createdAt(),
    createdBy: createdBy().notNull(),
  },
  (t) => [index('cash_movement_day_idx').on(t.businessDay)],
);

/** A repeated client key returns the first result instead of writing again. */
export const idempotencyKey = pgTable('idempotency_key', {
  key: text('key').primaryKey(),
  result: jsonb('result').notNull(),
  createdAt: createdAt(),
});

// ── Vouchers ──────────────────────────────────────────────────────────────
export const voucher = pgTable('voucher', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull().unique(),
  kind: text('kind', { enum: ['fixed', 'percent'] }).notNull(),
  /** Centavos for fixed, whole percent for percent. */
  value: integer('value').notNull(),
  /** Minimum order total (services + add-on fee, before the discount). The name predates vouchers covering the add-on fee. */
  minimumServices: integer('minimum_services').notNull().default(0),
  startsOn: date('starts_on'),
  endsOn: date('ends_on'),
  useLimit: integer('use_limit'),
  oncePerCustomer: boolean('once_per_customer').notNull().default(false),
  active: boolean('active').notNull().default(true),
  note: text('note'),
  createdAt: createdAt(),
  createdBy: createdBy(),
});

export const voucherUse = pgTable(
  'voucher_use',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    voucherId: uuid('voucher_id').notNull().references(() => voucher.id),
    orderId: uuid('order_id').notNull().references(() => order.id),
    customerId: uuid('customer_id').notNull().references(() => customer.id),
    discount: integer('discount').notNull(),
    /** Set when the order is voided, so the use no longer counts. */
    releasedAt: ts('released_at'),
    createdAt: createdAt(),
    createdBy: createdBy().notNull(),
  },
  (t) => [index('voucher_use_voucher_idx').on(t.voucherId)],
);

// ── Expenses ──────────────────────────────────────────────────────────────
export const EXPENSE_GROUPS = ['Salaries', 'Utilities', 'Capital expenditures', 'Inventories', 'Supplies', 'Other / SGA'] as const;
export type ExpenseGroup = (typeof EXPENSE_GROUPS)[number];

export const expenseCategory = pgTable('expense_category', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  group: text('group', { enum: EXPENSE_GROUPS }).notNull(),
  createdAt: createdAt(),
  createdBy: createdBy(),
});

export const expense = pgTable(
  'expense',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessDay: date('business_day').notNull(),
    categoryId: uuid('category_id').notNull().references(() => expenseCategory.id),
    description: text('description').notNull(),
    amount: integer('amount').notNull(),
    /** "shop" (shop cash or the shop GCash) or "owner:<id>" when an owner paid personally. */
    paidBy: text('paid_by').notNull(),
    method: text('method', { enum: ['cash', 'gcash'] }).notNull().default('cash'),
    supplier: text('supplier'),
    orInvoiceNo: text('or_invoice_no'),
    /** Object-storage key of the photo or PDF of the OR, e.g. "receipts/<uuid>.jpg". */
    receiptKey: text('receipt_key'),
    createdAt: createdAt(),
    createdBy: createdBy().notNull(),
  },
  (t) => [index('expense_day_idx').on(t.businessDay)],
);

// ── Cash closing ──────────────────────────────────────────────────────────
export const cashClosing = pgTable('cash_closing', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessDay: date('business_day').notNull().unique(),
  counted: integer('counted').notNull(),
  expected: integer('expected').notNull(),
  difference: integer('difference').notNull(),
  createdAt: createdAt(),
  createdBy: createdBy().notNull(),
});

// ── Payroll ───────────────────────────────────────────────────────────────
export const cashAdvance = pgTable('cash_advance', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffId: uuid('staff_id').notNull().references(() => staff.id),
  /** Negative only for adjustments that lower the balance. */
  amount: integer('amount').notNull(),
  /** "shop" (drawer cash), "owner:<id>", or "adjustment" (no money moved). */
  paidFrom: text('paid_from').notNull(),
  reason: text('reason'),
  businessDay: date('business_day').notNull(),
  createdAt: createdAt(),
  createdBy: createdBy().notNull(),
});

export const payrollRun = pgTable('payroll_run', {
  id: uuid('id').primaryKey().defaultRandom(),
  periodStart: date('period_start').notNull().unique(),
  periodEnd: date('period_end').notNull(),
  payDate: date('pay_date').notNull(),
  status: text('status', { enum: ['draft', 'approved', 'paid'] }).notNull().default('draft'),
  /** "shop" or "owner:<id>". */
  paidFrom: text('paid_from'),
  paidDay: date('paid_day'),
  paidAt: ts('paid_at'),
  approvedBy: text('approved_by'),
  createdAt: createdAt(),
  createdBy: createdBy().notNull(),
});

export const payrollLine = pgTable('payroll_line', {
  id: uuid('id').primaryKey().defaultRandom(),
  runId: uuid('run_id').notNull().references(() => payrollRun.id),
  staffId: uuid('staff_id').notNull().references(() => staff.id),
  days: integer('days').notNull(),
  basic: integer('basic').notNull(),
  allowance: integer('allowance').notNull(),
  overtimeMinutes: integer('overtime_minutes').notNull(),
  overtime: integer('overtime').notNull(),
  undertimeMinutes: integer('undertime_minutes').notNull(),
  undertime: integer('undertime').notNull(),
  adjustment: integer('adjustment').notNull().default(0),
  adjustmentReason: text('adjustment_reason'),
  suggestedDeduction: integer('suggested_deduction').notNull().default(0),
  advanceDeduction: integer('advance_deduction').notNull().default(0),
});

// ── Owners ────────────────────────────────────────────────────────────────
export const profitAllocation = pgTable('profit_allocation', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** "YYYY-MM". */
  month: text('month').notNull().unique(),
  collected: integer('collected').notNull(),
  expenses: integer('expenses').notNull(),
  payroll: integer('payroll').notNull(),
  profit: integer('profit').notNull(),
  /** [{ ownerId, share (basis points), amount }]. */
  shares: jsonb('shares').notNull(),
  status: text('status', { enum: ['draft', 'approved'] }).notNull().default('draft'),
  approvedBy: text('approved_by'),
  createdAt: createdAt(),
  createdBy: createdBy().notNull(),
});

export const profitPayout = pgTable('profit_payout', {
  id: uuid('id').primaryKey().defaultRandom(),
  allocationId: uuid('allocation_id').notNull().references(() => profitAllocation.id),
  ownerId: text('owner_id').notNull().references(() => owner.id),
  amount: integer('amount').notNull(),
  /** "held": kept from shop money the owner already holds (remittances, the shop GCash), so no cash moves. */
  method: text('method', { enum: ['cash', 'gcash', 'held'] }).notNull(),
  businessDay: date('business_day').notNull(),
  createdAt: createdAt(),
  createdBy: createdBy().notNull(),
});

// ── Owner investments (a record only: no balance, profit or report reads it) ──
export const ownerInvestment = pgTable(
  'owner_investment',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: text('owner_id').notNull().references(() => owner.id),
    /** The day the money went in. */
    day: date('day').notNull(),
    amount: integer('amount').notNull(),
    /** What it was for, e.g. "Initial investment" or "Second dryer". */
    note: text('note').notNull(),
    createdAt: createdAt(),
    createdBy: createdBy().notNull(),
  },
  (t) => [index('owner_investment_day_idx').on(t.day)],
);

// ── Change history (append-only: the app has no update or delete path) ───
export const changeHistory = pgTable(
  'change_history',
  {
    id: serial('id').primaryKey(),
    entity: text('entity').notNull(),
    entityId: text('entity_id').notNull(),
    reason: text('reason'),
    before: jsonb('before'),
    after: jsonb('after'),
    createdAt: createdAt(),
    createdBy: createdBy().notNull(),
  },
  (t) => [index('change_history_entity_idx').on(t.entity, t.entityId)],
);
