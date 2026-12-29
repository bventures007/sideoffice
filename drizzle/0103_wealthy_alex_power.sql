ALTER TABLE "agent_tokens" ADD COLUMN "tools" jsonb;--> statement-breakpoint
ALTER TABLE "oauth_codes" ADD COLUMN "tools" text;