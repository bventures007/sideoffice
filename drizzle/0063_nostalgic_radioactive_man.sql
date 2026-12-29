CREATE TABLE "mail_import_queue" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"mailbox_id" uuid NOT NULL,
	"provider_id" text NOT NULL,
	"month" text NOT NULL,
	"state" text DEFAULT 'waiting' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_try" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "mail_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"mailbox_id" uuid NOT NULL,
	"account" text NOT NULL,
	"scope" text NOT NULL,
	"state" text DEFAULT 'running' NOT NULL,
	"reason" text,
	"resume_at" timestamp with time zone,
	"enum_before" timestamp with time zone NOT NULL,
	"enum_page" text,
	"enum_done" boolean DEFAULT false NOT NULL,
	"strikes" integer DEFAULT 0 NOT NULL,
	"lease_until" timestamp with time zone,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mail_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"account" text NOT NULL,
	"provider_id" text NOT NULL,
	"message_id" text,
	"thread_id" text,
	"direction" text NOT NULL,
	"from" text DEFAULT '' NOT NULL,
	"to" text DEFAULT '' NOT NULL,
	"cc" text DEFAULT '' NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"date" timestamp with time zone NOT NULL,
	"labels" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"storage_key" text NOT NULL,
	"attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"bulk" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mail_refs" (
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"message_id" uuid NOT NULL,
	CONSTRAINT "mail_refs_workspace_id_kind_key_message_id_pk" PRIMARY KEY("workspace_id","kind","key","message_id")
);
--> statement-breakpoint
ALTER TABLE "mailboxes" ADD COLUMN "live_cursor" text;--> statement-breakpoint
CREATE UNIQUE INDEX "mail_queue_ws_box_id" ON "mail_import_queue" USING btree ("workspace_id","mailbox_id","provider_id");--> statement-breakpoint
CREATE INDEX "mail_queue_ws_box_state" ON "mail_import_queue" USING btree ("workspace_id","mailbox_id","state","month");--> statement-breakpoint
CREATE UNIQUE INDEX "mail_imports_ws_mailbox" ON "mail_imports" USING btree ("workspace_id","mailbox_id");--> statement-breakpoint
CREATE INDEX "mail_imports_due" ON "mail_imports" USING btree ("state","lease_until");--> statement-breakpoint
CREATE UNIQUE INDEX "mail_messages_ws_account_id" ON "mail_messages" USING btree ("workspace_id","account","provider_id");--> statement-breakpoint
CREATE INDEX "mail_messages_ws_date" ON "mail_messages" USING btree ("workspace_id","date");--> statement-breakpoint
CREATE INDEX "mail_messages_ws_thread" ON "mail_messages" USING btree ("workspace_id","thread_id");--> statement-breakpoint
CREATE INDEX "mail_messages_ws_archived" ON "mail_messages" USING btree ("workspace_id","account","archived_at");--> statement-breakpoint
CREATE INDEX "mail_messages_text" ON "mail_messages" USING gin (to_tsvector('simple', "subject" || ' ' || "text"));--> statement-breakpoint
CREATE INDEX "mail_refs_ws_message" ON "mail_refs" USING btree ("workspace_id","message_id");