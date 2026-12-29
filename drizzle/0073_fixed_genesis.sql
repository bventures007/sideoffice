ALTER TABLE "mail_messages" ADD COLUMN "read_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "mail_messages_unread" ON "mail_messages" USING btree ("workspace_id","account","date") WHERE "mail_messages"."read_at" is null and "mail_messages"."direction" = 'in' and not "mail_messages"."bulk";--> statement-breakpoint
-- What was archived before this column existed counts as read: only mail arriving from now on is named as new.
UPDATE "mail_messages" SET "read_at" = "archived_at";