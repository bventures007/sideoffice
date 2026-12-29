ALTER TABLE "workspaces" DROP CONSTRAINT "workspaces_sign_in_email_unique";--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "taken_by" text;--> statement-breakpoint
CREATE INDEX "workspaces_taken" ON "workspaces" USING btree ("taken_by");--> statement-breakpoint
CREATE INDEX "workspaces_sign_in" ON "workspaces" USING btree ("sign_in_email");