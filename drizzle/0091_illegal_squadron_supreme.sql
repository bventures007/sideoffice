ALTER TABLE "agent_tokens" ADD COLUMN "looked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_tokens" ADD COLUMN "looked_before" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_tokens" ADD COLUMN "nudge_answered_at" timestamp with time zone;