ALTER TABLE "workspaces" ADD COLUMN "held_by" text;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "sign_in_email" text;--> statement-breakpoint
CREATE INDEX "workspaces_held" ON "workspaces" USING btree ("held_by");--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_sign_in_email_unique" UNIQUE("sign_in_email");