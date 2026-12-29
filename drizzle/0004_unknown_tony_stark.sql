CREATE TABLE "channel_messages" (
	"external_id" text PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"item_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "channels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"address" text,
	"link_code" text,
	"code_expires_at" timestamp with time zone,
	"linked_at" timestamp with time zone,
	"last_inbound_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "channels_kind_address" ON "channels" USING btree ("kind","address");--> statement-breakpoint
CREATE UNIQUE INDEX "channels_code" ON "channels" USING btree ("link_code");--> statement-breakpoint
CREATE INDEX "channels_ws" ON "channels" USING btree ("workspace_id");