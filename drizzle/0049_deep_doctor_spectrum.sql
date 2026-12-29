CREATE TABLE "funnel_stages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"key" text NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"need" text DEFAULT '' NOT NULL,
	"offer" text DEFAULT '' NOT NULL,
	"signal" text DEFAULT '' NOT NULL,
	"signal_strength" text DEFAULT '' NOT NULL,
	"holds_back" text DEFAULT '' NOT NULL,
	"kpi_key" text,
	"kpi_keys" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"evidence" text DEFAULT 'assumed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kpi_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"kpi_id" uuid NOT NULL,
	"period" text NOT NULL,
	"scenario" text NOT NULL,
	"value" double precision NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "stage" text;--> statement-breakpoint
CREATE UNIQUE INDEX "funnel_stages_ws_key" ON "funnel_stages" USING btree ("workspace_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "kpi_targets_ws_kpi_period" ON "kpi_targets" USING btree ("workspace_id","kpi_id","period","scenario");