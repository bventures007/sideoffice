-- The inbox became part of the desk, so its tools follow the page: inbox_* is now desk_*. Skills and open
-- tasks already stored name the tools in their text; they are brought along, so an agent is never told to
-- call a tool that no longer exists. Journal entries keep their type (inbox.*): the journal is never rewritten.
INSERT INTO "journal" ("workspace_id", "actor", "kind", "type", "summary", "details")
SELECT DISTINCT "workspace_id", 'system', 'action', 'skill.tools_renamed', 'Tool names in skills brought up to date', '{"renamed":{"inbox_*":"desk_*"}}'::jsonb
FROM "skills" WHERE "body" LIKE '%inbox\_ask%' OR "body" LIKE '%inbox\_list%' OR "body" LIKE '%inbox\_resolve%' OR "body" LIKE '%inbox\_task\_%';
--> statement-breakpoint
UPDATE "skills" SET "body" = replace(replace(replace(replace(replace(replace("body", 'inbox_ask', 'desk_ask'), 'inbox_list', 'desk_list'), 'inbox_resolve', 'desk_resolve'), 'inbox_task_give', 'desk_task_give'), 'inbox_task_get', 'desk_task_get'), 'inbox_task_cancel', 'desk_task_cancel') WHERE "body" LIKE '%inbox\_ask%' OR "body" LIKE '%inbox\_list%' OR "body" LIKE '%inbox\_resolve%' OR "body" LIKE '%inbox\_task\_%';
--> statement-breakpoint
UPDATE "items" SET "body" = replace(replace(replace(replace(replace(replace("body", 'inbox_ask', 'desk_ask'), 'inbox_list', 'desk_list'), 'inbox_resolve', 'desk_resolve'), 'inbox_task_give', 'desk_task_give'), 'inbox_task_get', 'desk_task_get'), 'inbox_task_cancel', 'desk_task_cancel') WHERE "status" = 'open' AND ("body" LIKE '%inbox\_ask%' OR "body" LIKE '%inbox\_list%' OR "body" LIKE '%inbox\_resolve%' OR "body" LIKE '%inbox\_task\_%');
