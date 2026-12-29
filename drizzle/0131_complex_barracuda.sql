ALTER TABLE "advisor_hints" ADD COLUMN "auto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "advisor_hints" ADD COLUMN "undo" jsonb;