ALTER TABLE "items" ADD COLUMN "due" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "due_default" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "postponed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Open tasks from before get a week from now, marked as the default, so none is left without a day.
UPDATE "items" SET "due" = to_char((now() AT TIME ZONE w."timezone") + interval '7 days', 'YYYY-MM-DD'), "due_default" = true FROM "workspaces" w WHERE w."id" = "items"."workspace_id" AND "items"."kind" = 'task' AND "items"."status" = 'open' AND "items"."due" IS NULL;
