ALTER TABLE "agent_tokens" ADD COLUMN "wake_every_minutes" integer;--> statement-breakpoint
ALTER TABLE "agent_tokens" ADD COLUMN "wake_where" text;--> statement-breakpoint
ALTER TABLE "agent_tokens" ADD COLUMN "wake_name" text;--> statement-breakpoint
ALTER TABLE "agent_tokens" ADD COLUMN "wake_reported_at" timestamp with time zone;