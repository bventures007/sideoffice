CREATE TABLE "mail_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"account" text NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"text" text
);
--> statement-breakpoint
ALTER TABLE "mail_messages" ADD COLUMN "attachments_state" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "mail_attachments_message_position" ON "mail_attachments" USING btree ("workspace_id","message_id","position");--> statement-breakpoint
CREATE INDEX "mail_attachments_ws_sha" ON "mail_attachments" USING btree ("workspace_id","sha256");--> statement-breakpoint
CREATE INDEX "mail_attachments_text" ON "mail_attachments" USING gin (to_tsvector('simple', "name" || ' ' || coalesce("text", '')));--> statement-breakpoint
CREATE INDEX "mail_messages_attachments_pending" ON "mail_messages" USING btree ("workspace_id","account") WHERE "mail_messages"."attachments_state" = 'pending';--> statement-breakpoint
UPDATE "mail_messages" SET "attachments_state" = 'none' WHERE jsonb_array_length("attachments") = 0;
