ALTER TABLE "workspaces" ADD COLUMN "contacts_mail" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "contacts_mail_from" timestamp with time zone;--> statement-breakpoint
-- Companies that are here already are told first (a notice on the desk): people from mail become contacts a week from now.
UPDATE "workspaces" SET "contacts_mail_from" = now() + interval '7 days';
