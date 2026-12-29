ALTER TABLE "schedules" ADD COLUMN "managed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "skills" ADD COLUMN "trigger" jsonb;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "sells" text;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "ships" text;--> statement-breakpoint
UPDATE "skills" SET "trigger" = '{"kind": "event", "sources": null}'::jsonb WHERE "key" = 'check_new_orders' AND "trigger" IS NULL;--> statement-breakpoint
UPDATE "skills" SET "trigger" = '{"kind": "schedule", "recurrence": {"freq": "daily", "time": "08:00"}}'::jsonb WHERE "key" = 'chase_stuck_orders' AND "trigger" IS NULL;--> statement-breakpoint
UPDATE "skills" SET "trigger" = '{"kind": "schedule", "recurrence": {"freq": "weekly", "time": "07:30", "weekdays": [1]}}'::jsonb WHERE "key" = 'reconcile_stock' AND "trigger" IS NULL;--> statement-breakpoint
UPDATE "skills" SET "trigger" = '{"kind": "schedule", "recurrence": {"freq": "daily", "time": "07:00"}}'::jsonb WHERE "key" = 'check_reorder_points' AND "trigger" IS NULL;--> statement-breakpoint
UPDATE "skills" SET "trigger" = '{"kind": "event", "sources": ["email"]}'::jsonb WHERE "key" = 'answer_where_is_my_order' AND "trigger" IS NULL;--> statement-breakpoint
UPDATE "skills" SET "trigger" = '{"kind": "event", "sources": ["email"]}'::jsonb WHERE "key" = 'handle_return' AND "trigger" IS NULL;--> statement-breakpoint
UPDATE "skills" SET "trigger" = '{"kind": "manual"}'::jsonb WHERE "key" = 'prepare_reorder' AND "trigger" IS NULL;--> statement-breakpoint
UPDATE "skills" SET "trigger" = '{"kind": "manual"}'::jsonb WHERE "key" = 'chase_late_delivery' AND "trigger" IS NULL;--> statement-breakpoint
UPDATE "skills" SET "trigger" = '{"kind": "schedule", "recurrence": {"freq": "daily", "time": "09:00"}}'::jsonb WHERE "key" = 'match_payments' AND "trigger" IS NULL;--> statement-breakpoint
UPDATE "skills" SET "trigger" = '{"kind": "schedule", "recurrence": {"freq": "monthly", "time": "18:00", "day": "last"}}'::jsonb WHERE "key" = 'month_end_close' AND "trigger" IS NULL;--> statement-breakpoint
UPDATE "skills" SET "trigger" = '{"kind": "manual"}'::jsonb WHERE "trigger" IS NULL;
