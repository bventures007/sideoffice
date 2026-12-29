CREATE TABLE "contact_ids" (
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"value" text NOT NULL,
	"contact_key" text NOT NULL,
	"primary" boolean DEFAULT false NOT NULL,
	CONSTRAINT "contact_ids_workspace_id_kind_value_pk" PRIMARY KEY("workspace_id","kind","value")
);
--> statement-breakpoint
CREATE TABLE "contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"key" text NOT NULL,
	"kind" text DEFAULT 'person' NOT NULL,
	"name" text NOT NULL,
	"org_key" text,
	"position" text DEFAULT '' NOT NULL,
	"relations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"website" text DEFAULT '' NOT NULL,
	"locale" text DEFAULT '' NOT NULL,
	"channel" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"role_keys" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pinned" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "contact_ids_ws_contact" ON "contact_ids" USING btree ("workspace_id","contact_key");--> statement-breakpoint
CREATE UNIQUE INDEX "contacts_ws_key" ON "contacts" USING btree ("workspace_id","key");--> statement-breakpoint
CREATE INDEX "contacts_ws_org" ON "contacts" USING btree ("workspace_id","org_key");