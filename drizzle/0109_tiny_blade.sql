ALTER TABLE "mail_messages" ADD COLUMN "sent_filed_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "mail_messages_sent_unfiled" ON "mail_messages" USING btree ("workspace_id","account") WHERE "mail_messages"."sent_filed_at" is null;--> statement-breakpoint
UPDATE "mail_messages" SET "sent_filed_at" = "archived_at" WHERE NOT ("direction" = 'out' AND EXISTS (SELECT 1 FROM "mailboxes" b WHERE b."workspace_id" = "mail_messages"."workspace_id" AND lower(b."email") = "mail_messages"."account" AND b."sends" AND "mail_messages"."date" >= b."created_at"));
