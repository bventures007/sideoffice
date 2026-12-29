CREATE TABLE "coach_seats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"coach_user_id" text NOT NULL,
	"coach_email" text NOT NULL,
	"coach_name" text NOT NULL,
	"status" text DEFAULT 'preparing' NOT NULL,
	"invite_email" text NOT NULL,
	"code_hash" text NOT NULL,
	"code_sealed" text NOT NULL,
	"areas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"invitation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	CONSTRAINT "coach_seats_code_hash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
CREATE TABLE "coaches" (
	"email" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"added_by" text NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "coach_seats_coach" ON "coach_seats" USING btree ("coach_user_id");--> statement-breakpoint
CREATE INDEX "coach_seats_ws" ON "coach_seats" USING btree ("workspace_id");