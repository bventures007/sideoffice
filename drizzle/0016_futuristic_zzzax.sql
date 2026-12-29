CREATE TABLE "record_refs" (
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"contract" text NOT NULL,
	"record_key" text NOT NULL,
	CONSTRAINT "record_refs_workspace_id_kind_key_contract_record_key_pk" PRIMARY KEY("workspace_id","kind","key","contract","record_key")
);
--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "proposal" jsonb;--> statement-breakpoint
CREATE INDEX "record_refs_record" ON "record_refs" USING btree ("workspace_id","contract","record_key");