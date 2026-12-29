ALTER TABLE "mailboxes" ADD COLUMN "sends" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Every mailbox connected before this sent; it keeps doing so until the human chooses otherwise.
UPDATE "mailboxes" SET "sends" = true;
