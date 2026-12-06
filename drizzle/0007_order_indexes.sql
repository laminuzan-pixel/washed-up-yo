CREATE INDEX "order_business_day_idx" ON "order" USING btree ("business_day");--> statement-breakpoint
CREATE INDEX "order_line_order_idx" ON "order_line" USING btree ("order_id");