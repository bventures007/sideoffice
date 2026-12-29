CREATE TABLE "funnel_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_type" text NOT NULL,
	"workspace_id" uuid,
	"user_id" text,
	"utm_source" text,
	"utm_medium" text,
	"utm_campaign" text,
	"referrer_host" text,
	"landing_path" text,
	"locale" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "funnel_events_type_at" ON "funnel_events" USING btree ("event_type","created_at");--> statement-breakpoint
CREATE INDEX "funnel_events_ws" ON "funnel_events" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "funnel_events_user" ON "funnel_events" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "funnel_events_once_user" ON "funnel_events" USING btree ("user_id","event_type") WHERE event_type in ('signup_completed', 'waitlist_joined', 'trial_started');--> statement-breakpoint
CREATE UNIQUE INDEX "funnel_events_once_ws" ON "funnel_events" USING btree ("workspace_id","event_type") WHERE event_type = 'mcp_connected';--> statement-breakpoint
-- What `product_events` and the accounts already know starts the counts, with the days it happened. The page a visit began
-- on is known only as the story; ends of a subscription and deleted accounts from before are not known.
INSERT INTO "funnel_events" ("event_type", "workspace_id", "user_id", "landing_path", "locale", "created_at")
SELECT x."event", w."id", x."person", CASE w."story" WHEN 'control' THEN '/' WHEN 'heartbeat' THEN '/heartbeat' WHEN 'decide' THEN '/decide' END, w."locale", x."at"
FROM (
  SELECT "workspace_id", "user_id" AS "person", "created_at" AS "at", CASE "event_name"
    WHEN 'account_created' THEN 'signup_completed' WHEN 'pro_trial_started' THEN 'trial_started' WHEN 'mcp_connected' THEN 'mcp_connected' WHEN 'pro_paid' THEN 'pro_subscribed'
    WHEN 'checkout_started' THEN CASE WHEN "metadata"->>'via' = 'checkout' THEN 'pro_checkout_started' END END AS "event"
  FROM "product_events"
  UNION ALL
  SELECT p."workspace_id", p."user_id", v."created_at", 'waitlist_joined' FROM "product_events" p JOIN "workspaces" v ON v."id" = p."workspace_id"
  WHERE p."event_name" = 'account_created' AND (v."access" = 'waiting' OR v."activated_at" IS NOT NULL)
) x JOIN "workspaces" w ON w."id" = x."workspace_id"
WHERE x."event" IS NOT NULL
ON CONFLICT DO NOTHING;
