CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"service" text NOT NULL,
	"handle" text DEFAULT '' NOT NULL,
	"url" text DEFAULT '' NOT NULL,
	"purpose" text DEFAULT '' NOT NULL,
	"sign_in" text DEFAULT 'unknown' NOT NULL,
	"sign_in_note" text DEFAULT '' NOT NULL,
	"role_keys" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "account_keys" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_ws_key" ON "accounts" USING btree ("workspace_id","key");