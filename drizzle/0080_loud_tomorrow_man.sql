CREATE TABLE "subject_erasures" (
	"workspace_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"erased_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subject_erasures_workspace_id_subject_pk" PRIMARY KEY("workspace_id","subject")
);
--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "erased_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "restricted_until" text;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "retention" text;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "erased_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mail_messages" ADD COLUMN "erased_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "raw_items" ADD COLUMN "erased_at" timestamp with time zone;