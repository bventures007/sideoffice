ALTER TABLE "logins" ALTER COLUMN "password_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "logins" ADD COLUMN "invite_hash" text;--> statement-breakpoint
ALTER TABLE "logins" ADD COLUMN "invite_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "logins" ADD CONSTRAINT "logins_invite_hash_unique" UNIQUE("invite_hash");