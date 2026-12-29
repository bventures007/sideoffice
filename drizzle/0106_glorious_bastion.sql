ALTER TABLE "kpi_values" ADD COLUMN "origin" text DEFAULT 'reported' NOT NULL;--> statement-breakpoint
ALTER TABLE "kpi_values" ADD COLUMN "actor" text;--> statement-breakpoint
ALTER TABLE "kpis" ADD COLUMN "counts" jsonb;--> statement-breakpoint
ALTER TABLE "rules" ADD COLUMN "control" jsonb;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "blocklist" text;