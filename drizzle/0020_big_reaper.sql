CREATE TABLE "mappings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"source" text NOT NULL,
	"contract" text NOT NULL,
	"match" jsonb,
	"key" jsonb NOT NULL,
	"fields" jsonb NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "mapping" jsonb;--> statement-breakpoint
CREATE INDEX "mappings_ws_source" ON "mappings" USING btree ("workspace_id","source");