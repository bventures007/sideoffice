CREATE TABLE "worker_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"role_key" text NOT NULL,
	"task_id" uuid NOT NULL,
	"status" text NOT NULL,
	"messages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"steps" integer DEFAULT 0 NOT NULL,
	"questions" integer DEFAULT 0 NOT NULL,
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"cost" double precision DEFAULT 0 NOT NULL,
	"expense_key" text,
	"waiting_on" uuid,
	"lease_until" timestamp with time zone,
	"reason" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "workers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"role_key" text NOT NULL,
	"api" text NOT NULL,
	"base_url" text NOT NULL,
	"model" text NOT NULL,
	"key_sealed" text NOT NULL,
	"price_in" double precision NOT NULL,
	"price_out" double precision NOT NULL,
	"max_steps" integer NOT NULL,
	"max_cost" double precision NOT NULL,
	"web_hosts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "handover_raw" uuid;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "way" text DEFAULT 'connected' NOT NULL;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "thinker" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "worker_runs_ws_task" ON "worker_runs" USING btree ("workspace_id","task_id");--> statement-breakpoint
CREATE INDEX "worker_runs_status" ON "worker_runs" USING btree ("status","lease_until");--> statement-breakpoint
CREATE UNIQUE INDEX "workers_ws_role" ON "workers" USING btree ("workspace_id","role_key");