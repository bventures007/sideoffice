ALTER TABLE "items" ADD COLUMN "role_removal" jsonb;--> statement-breakpoint
-- The tool "team" became team_list when the team got tools to change it (team_save, team_remove), so its name
-- follows the area like every other. Library skills name it as "(team)"; stored copies are brought along so
-- an agent is never told to call a tool that no longer exists. The journal is never rewritten.
INSERT INTO "journal" ("workspace_id", "actor", "kind", "type", "summary", "details")
SELECT DISTINCT "workspace_id", 'system', 'action', 'skill.tools_renamed', 'Tool names in skills brought up to date', '{"renamed":{"team":"team_list"}}'::jsonb
FROM "skills" WHERE "body" LIKE '%(team)%';
--> statement-breakpoint
UPDATE "skills" SET "body" = replace("body", '(team)', '(team_list)') WHERE "body" LIKE '%(team)%';
