CREATE TABLE "mail_routes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"from_match" text DEFAULT '' NOT NULL,
	"to_match" text DEFAULT '' NOT NULL,
	"subject_match" text DEFAULT '' NOT NULL,
	"has_attachment" boolean,
	"role_key" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mail_messages" ADD COLUMN "assigned_role" text;--> statement-breakpoint
ALTER TABLE "mail_messages" ADD COLUMN "assigned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mail_messages" ADD COLUMN "assigned_by" text;--> statement-breakpoint
ALTER TABLE "mail_messages" ADD COLUMN "reminded_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "mail_routes_ws" ON "mail_routes" USING btree ("workspace_id","position");--> statement-breakpoint
CREATE INDEX "mail_messages_assigned_open" ON "mail_messages" USING btree ("assigned_at") WHERE "mail_messages"."assigned_role" is not null and "mail_messages"."read_at" is null;