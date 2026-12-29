CREATE TABLE "mailboxes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"email" text NOT NULL,
	"refresh_token_enc" text NOT NULL,
	"connected_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "inbox_slug" text;--> statement-breakpoint
CREATE UNIQUE INDEX "mailboxes_ws_email" ON "mailboxes" USING btree ("workspace_id","email");--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_inbox_slug_unique" UNIQUE("inbox_slug");