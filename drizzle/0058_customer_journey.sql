CREATE TABLE "journeys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"key" text NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"template" text DEFAULT 'free' NOT NULL,
	"cast" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "journeys_ws_key" ON "journeys" USING btree ("workspace_id","key");--> statement-breakpoint
ALTER TABLE "funnel_stages" RENAME TO "journey_stages";--> statement-breakpoint
ALTER TABLE "journey_stages" RENAME CONSTRAINT "funnel_stages_pkey" TO "journey_stages_pkey";--> statement-breakpoint
ALTER INDEX "funnel_stages_ws_key" RENAME TO "journey_stages_ws_key";--> statement-breakpoint
ALTER TABLE "journey_stages" ADD COLUMN "journey_key" text DEFAULT 'customer' NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_stages" ALTER COLUMN "journey_key" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "journey_stages" ADD COLUMN "scene" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_stages" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
INSERT INTO "journeys" ("workspace_id", "key", "position", "name", "template") SELECT DISTINCT st."workspace_id", 'customer', 0, CASE WHEN w."locale" = 'de' THEN 'Der Kunde' ELSE 'The customer' END, 'purchase' FROM "journey_stages" st JOIN "workspaces" w ON w."id" = st."workspace_id";
