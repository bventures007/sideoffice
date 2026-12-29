ALTER TABLE "roles" ADD COLUMN "kpi_keys" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "cofounder_kpis" jsonb DEFAULT '[]'::jsonb NOT NULL;