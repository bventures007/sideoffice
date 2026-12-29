ALTER TABLE "room_lines" ADD COLUMN "woken" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "room_lines" ADD COLUMN "acks" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "room_lines" ADD COLUMN "thread_closed_at" timestamp with time zone;