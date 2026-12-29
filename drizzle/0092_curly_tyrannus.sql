CREATE TABLE "room_lines" (
	"workspace_id" uuid NOT NULL,
	"room_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"journal_id" bigint NOT NULL,
	"actor" text NOT NULL,
	"role_key" text,
	"mentions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reply_to" integer,
	"task_id" uuid,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "room_lines_workspace_id_room_id_seq_pk" PRIMARY KEY("workspace_id","room_id","seq")
);
--> statement-breakpoint
CREATE TABLE "room_reads" (
	"workspace_id" uuid NOT NULL,
	"room_id" uuid NOT NULL,
	"reader" text NOT NULL,
	"seq" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "room_reads_workspace_id_room_id_reader_pk" PRIMARY KEY("workspace_id","room_id","reader")
);
--> statement-breakpoint
CREATE TABLE "rooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"on_kind" text NOT NULL,
	"on_key" text DEFAULT '' NOT NULL,
	"wake" text DEFAULT 'mentions' NOT NULL,
	"last_seq" integer DEFAULT 0 NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "rooms_ws_on" ON "rooms" USING btree ("workspace_id","on_kind","on_key");