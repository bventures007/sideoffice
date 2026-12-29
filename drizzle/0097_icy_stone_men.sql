CREATE TABLE "tool_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"provider" text DEFAULT 'composio' NOT NULL,
	"toolkit" text NOT NULL,
	"external_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"connected_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"connected_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "tool_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"scope" text DEFAULT 'all' NOT NULL,
	"scope_key" text DEFAULT '' NOT NULL,
	"mode" text DEFAULT 'read' NOT NULL,
	"actions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"granted_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "tool_connections_ws" ON "tool_connections" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tool_connections_ext" ON "tool_connections" USING btree ("workspace_id","external_id");--> statement-breakpoint
CREATE INDEX "tool_grants_ws" ON "tool_grants" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tool_grants_one" ON "tool_grants" USING btree ("workspace_id","connection_id","scope","scope_key");