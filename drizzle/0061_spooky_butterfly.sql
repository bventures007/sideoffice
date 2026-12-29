ALTER TABLE "advisor_chats" ADD COLUMN "steps" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "advisor_chats" ADD COLUMN "reported_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "advisor_chats" ADD COLUMN "report_note" text;