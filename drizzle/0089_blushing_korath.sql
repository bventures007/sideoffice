ALTER TABLE "support_keys" ADD COLUMN "client_id" text;--> statement-breakpoint
ALTER TABLE "support_keys" ADD COLUMN "code_hash" text;--> statement-breakpoint
ALTER TABLE "support_keys" ADD COLUMN "challenge" text;--> statement-breakpoint
ALTER TABLE "support_keys" ADD COLUMN "redirect_uri" text;--> statement-breakpoint
ALTER TABLE "support_keys" ADD COLUMN "code_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "support_keys" ADD CONSTRAINT "support_keys_code_hash_unique" UNIQUE("code_hash");