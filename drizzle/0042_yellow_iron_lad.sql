ALTER TABLE "items" ADD COLUMN "budget_change" jsonb;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "start" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "budget" double precision;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "kpi" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "kpi_target" double precision;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "account" jsonb;