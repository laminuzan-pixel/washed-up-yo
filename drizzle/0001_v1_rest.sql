CREATE TABLE "cash_advance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"paid_from" text NOT NULL,
	"reason" text,
	"business_day" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cash_closing" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_day" date NOT NULL,
	"counted" integer NOT NULL,
	"expected" integer NOT NULL,
	"difference" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "cash_closing_business_day_unique" UNIQUE("business_day")
);
--> statement-breakpoint
CREATE TABLE "change_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text NOT NULL,
	"reason" text,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_day" date NOT NULL,
	"category_id" uuid NOT NULL,
	"description" text NOT NULL,
	"amount" integer NOT NULL,
	"paid_by" text NOT NULL,
	"method" text DEFAULT 'cash' NOT NULL,
	"supplier" text,
	"or_invoice_no" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_category" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"group" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "expense_category_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "payroll_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"days" integer NOT NULL,
	"basic" integer NOT NULL,
	"allowance" integer NOT NULL,
	"overtime_minutes" integer NOT NULL,
	"overtime" integer NOT NULL,
	"undertime_minutes" integer NOT NULL,
	"undertime" integer NOT NULL,
	"adjustment" integer DEFAULT 0 NOT NULL,
	"adjustment_reason" text,
	"suggested_deduction" integer DEFAULT 0 NOT NULL,
	"advance_deduction" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payroll_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"pay_date" date NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"paid_from" text,
	"paid_day" date,
	"approved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "payroll_run_period_start_unique" UNIQUE("period_start")
);
--> statement-breakpoint
CREATE TABLE "profit_allocation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"month" text NOT NULL,
	"collected" integer NOT NULL,
	"expenses" integer NOT NULL,
	"payroll" integer NOT NULL,
	"profit" integer NOT NULL,
	"shares" jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"approved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "profit_allocation_month_unique" UNIQUE("month")
);
--> statement-breakpoint
CREATE TABLE "profit_payout" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"allocation_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"amount" integer NOT NULL,
	"method" text NOT NULL,
	"business_day" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "voucher" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"kind" text NOT NULL,
	"value" integer NOT NULL,
	"minimum_services" integer DEFAULT 0 NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"use_limit" integer,
	"once_per_customer" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "voucher_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "voucher_use" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"voucher_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"discount" integer NOT NULL,
	"released_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attendance" ADD COLUMN "approved_overtime_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance" ADD COLUMN "corrected_by" text;--> statement-breakpoint
ALTER TABLE "attendance" ADD COLUMN "correction_reason" text;--> statement-breakpoint
ALTER TABLE "cash_movement" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "cash_movement" ADD COLUMN "owner_delta" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "merged_into" uuid;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "kind" text DEFAULT 'laundry' NOT NULL;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "voucher_id" uuid;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "void_reason" text;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "voided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "voided_by" text;--> statement-breakpoint
ALTER TABLE "owner" ADD COLUMN "profit_share" integer DEFAULT 5000 NOT NULL;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "daily_rate" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "allowance_type" text DEFAULT 'per_day' NOT NULL;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "allowance" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "shift_start" text DEFAULT '08:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "shift_end" text DEFAULT '17:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "cash_advance" ADD CONSTRAINT "cash_advance_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense" ADD CONSTRAINT "expense_category_id_expense_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."expense_category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_line" ADD CONSTRAINT "payroll_line_run_id_payroll_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."payroll_run"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_line" ADD CONSTRAINT "payroll_line_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_payout" ADD CONSTRAINT "profit_payout_allocation_id_profit_allocation_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."profit_allocation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_payout" ADD CONSTRAINT "profit_payout_owner_id_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."owner"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voucher_use" ADD CONSTRAINT "voucher_use_voucher_id_voucher_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."voucher"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voucher_use" ADD CONSTRAINT "voucher_use_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voucher_use" ADD CONSTRAINT "voucher_use_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "change_history_entity_idx" ON "change_history" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "expense_day_idx" ON "expense" USING btree ("business_day");--> statement-breakpoint
CREATE INDEX "voucher_use_voucher_idx" ON "voucher_use" USING btree ("voucher_id");--> statement-breakpoint
ALTER TABLE "cash_movement" ADD CONSTRAINT "cash_movement_owner_id_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."owner"("id") ON DELETE no action ON UPDATE no action;