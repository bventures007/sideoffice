CREATE TABLE "product_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"event_name" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"email" text,
	"category" text,
	"text" text NOT NULL,
	"url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "product_events_ws_event" ON "product_events" USING btree ("workspace_id","event_name");--> statement-breakpoint
CREATE INDEX "product_feedback_at" ON "product_feedback" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "product_feedback_user_at" ON "product_feedback" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "product_feedback_ws" ON "product_feedback" USING btree ("workspace_id");--> statement-breakpoint
-- The accounts that are here already get their steps with the days they happened, from what is stored, or each of them
-- would look new at its next call. Demos, sandboxes and companies a coach still prepares are left out, as in the code.
CREATE TEMPORARY TABLE "product_backfill" AS
SELECT w.*, coalesce(w."taken_by", CASE WHEN w."owner_id" LIKE 'held-%' THEN w."held_by" ELSE w."owner_id" END) AS "person"
FROM "workspaces" w
WHERE w."owner_id" <> 'demo' AND w."owner_id" NOT LIKE 'demo-%' AND w."owner_id" NOT LIKE 'play-%' AND w."owner_id" NOT LIKE 'pending-%';
--> statement-breakpoint
INSERT INTO "product_events" ("workspace_id", "user_id", "event_name", "metadata", "created_at")
SELECT x."id", x."person", x."event", '{"backfilled": true}'::jsonb, x."at" FROM (
  SELECT "id", "person", 'account_created' AS "event", "created_at" AS "at" FROM "product_backfill" WHERE "owner_id" NOT LIKE 'held-%'
  UNION ALL
  SELECT "id", "person", 'pro_trial_started', coalesce("activated_at", "created_at") FROM "product_backfill" WHERE "owner_id" NOT LIKE 'held-%' AND "access" = 'active'
  UNION ALL
  SELECT b."id", b."person", 'mcp_connected', t."at" FROM "product_backfill" b
    CROSS JOIN LATERAL (SELECT min(a."created_at") AS "at" FROM "agent_tokens" a WHERE a."workspace_id" = b."id" AND a."last_used_at" IS NOT NULL) t WHERE t."at" IS NOT NULL
  UNION ALL
  SELECT b."id", b."person", 'first_agent_entry', j."at" FROM "product_backfill" b
    CROSS JOIN LATERAL (SELECT e."at" FROM "journal" e WHERE e."workspace_id" = b."id" AND e."actor" LIKE 'agent:%' AND e."actor" NOT LIKE 'agent:worker:%' ORDER BY e."at" LIMIT 1) j
  UNION ALL
  SELECT b."id", b."person", 'checkout_started', j."at" FROM "product_backfill" b
    CROSS JOIN LATERAL (SELECT e."at" FROM "journal" e WHERE e."workspace_id" = b."id" AND e."type" = 'plan.requested' ORDER BY e."at" LIMIT 1) j
) x WHERE x."person" IS NOT NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DROP TABLE "product_backfill";
