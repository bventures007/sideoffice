CREATE TABLE "journal_refs" (
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"journal_id" bigint NOT NULL,
	CONSTRAINT "journal_refs_workspace_id_kind_key_at_journal_id_pk" PRIMARY KEY("workspace_id","kind","key","at","journal_id")
);
--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "refs" jsonb;--> statement-breakpoint
ALTER TABLE "journal" ADD COLUMN "type" text;--> statement-breakpoint
CREATE INDEX "journal_refs_entry" ON "journal_refs" USING btree ("journal_id");--> statement-breakpoint
CREATE INDEX "journal_ws_type_at" ON "journal" USING btree ("workspace_id","type","at");