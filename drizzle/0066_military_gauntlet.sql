ALTER TABLE "agent_tokens" ADD COLUMN "nudge_url" text;--> statement-breakpoint
ALTER TABLE "agent_tokens" ADD COLUMN "nudge_secret" text;--> statement-breakpoint
ALTER TABLE "agent_tokens" ADD COLUMN "nudged_at" timestamp with time zone;