CREATE TABLE "advisor_hints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"key" text NOT NULL,
	"look" text NOT NULL,
	"title" text NOT NULL,
	"finding" jsonb NOT NULL,
	"status" text DEFAULT 'thinking' NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"call" jsonb,
	"cost" double precision DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"gone" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "advisor_ahead" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "advisor_hints_open" ON "advisor_hints" USING btree ("workspace_id","key") WHERE "advisor_hints"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "advisor_hints_ws" ON "advisor_hints" USING btree ("workspace_id","created_at");