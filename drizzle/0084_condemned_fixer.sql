ALTER TABLE "items" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "contact_key" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "link" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "next" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "waits_on" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "noted_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "items_ws_kind_status" ON "items" USING btree ("workspace_id","kind","status");