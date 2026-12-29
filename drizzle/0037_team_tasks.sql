ALTER TABLE "items" ADD COLUMN "from_role" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "to_role" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "task_id" uuid;