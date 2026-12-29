ALTER TABLE "docs" ADD COLUMN "kind" text DEFAULT 'facts' NOT NULL;--> statement-breakpoint
ALTER TABLE "docs" ADD COLUMN "area" text DEFAULT 'custom' NOT NULL;--> statement-breakpoint
ALTER TABLE "docs" ADD COLUMN "skills" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "docs" ADD COLUMN "template_key" text;