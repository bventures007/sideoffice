CREATE TABLE "credit_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"amount" integer NOT NULL,
	"pool" text NOT NULL,
	"month" text NOT NULL,
	"what" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "plan" text DEFAULT 'start' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "trial_until" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "credit_entries_ws_pool_month" ON "credit_entries" USING btree ("workspace_id","pool","month");