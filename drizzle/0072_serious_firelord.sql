ALTER TABLE "workspaces" ADD COLUMN "primary_access_id" uuid;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "primary_since" timestamp with time zone;