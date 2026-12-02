CREATE TABLE "sync_problem" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"device_id" uuid NOT NULL,
	"change_key" text,
	"kind" text NOT NULL,
	"command" text NOT NULL,
	"input" jsonb,
	"at" timestamp with time zone NOT NULL,
	"by" text,
	"title" text NOT NULL,
	"detail" text,
	"resolved_at" timestamp with time zone,
	"resolved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shop_device" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shop_device" ADD COLUMN "last_sync_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shop_device" ADD COLUMN "waiting_changes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "shop_device" ADD COLUMN "number_blocks" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sync_problem_change_idx" ON "sync_problem" USING btree ("change_key","title");