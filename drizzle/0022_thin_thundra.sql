CREATE TABLE "erasures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"erased_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor" text NOT NULL,
	"entries" integer NOT NULL,
	"last_hash" text
);
--> statement-breakpoint
ALTER TABLE "journal" ADD COLUMN "prev_hash" text;--> statement-breakpoint
ALTER TABLE "journal" ADD COLUMN "hash" text;