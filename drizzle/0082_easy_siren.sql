CREATE TABLE "mirrors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"lives_in" text NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"link" text DEFAULT '' NOT NULL,
	"target" text,
	"target_key" text,
	"source_hash" text,
	"local_hash" text,
	"state" text NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "mirrors_ws_piece" ON "mirrors" USING btree ("workspace_id","lives_in","kind","name");