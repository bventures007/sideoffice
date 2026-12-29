ALTER TABLE "agent_tokens" ADD COLUMN "scope" jsonb;--> statement-breakpoint
ALTER TABLE "oauth_codes" ADD COLUMN "scope" jsonb;