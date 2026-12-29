CREATE TABLE "entry_keys" (
	"workspace_id" uuid NOT NULL,
	"id" text NOT NULL,
	"journal_id" bigint,
	"key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"shredded_at" timestamp with time zone,
	CONSTRAINT "entry_keys_workspace_id_id_pk" PRIMARY KEY("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "subject_keys" (
	"workspace_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"erased_at" timestamp with time zone,
	"restricted_until" text,
	CONSTRAINT "subject_keys_workspace_id_subject_pk" PRIMARY KEY("workspace_id","subject")
);
--> statement-breakpoint
CREATE INDEX "entry_keys_ws_entry" ON "entry_keys" USING btree ("workspace_id","journal_id");