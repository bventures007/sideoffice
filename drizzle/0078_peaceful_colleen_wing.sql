CREATE TABLE "ref_tokens" (
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"digest" text NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ref_tokens_workspace_id_kind_digest_pk" PRIMARY KEY("workspace_id","kind","digest")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ref_tokens_ws_token" ON "ref_tokens" USING btree ("workspace_id","token");