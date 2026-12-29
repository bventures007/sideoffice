-- The key kind "contact" meant an email address; it is "email" now, so "contact" can name an entry of the address
-- book (docs/PLAN-CONTACTS.md, step 0). Only what is not sealed is brought along: the mail archive's index, the
-- index of current objects, stored contracts and counting rules, and the one library skill text that named it.
-- Journal entries keep the kind they were written with (the journal is never rewritten).
DELETE FROM "mail_refs" c WHERE c."kind" = 'contact' AND EXISTS (SELECT 1 FROM "mail_refs" e WHERE e."workspace_id" = c."workspace_id" AND e."kind" = 'email' AND e."key" = c."key" AND e."message_id" = c."message_id");--> statement-breakpoint
UPDATE "mail_refs" SET "kind" = 'email' WHERE "kind" = 'contact';--> statement-breakpoint
DELETE FROM "record_refs" c WHERE c."kind" = 'contact' AND EXISTS (SELECT 1 FROM "record_refs" e WHERE e."workspace_id" = c."workspace_id" AND e."kind" = 'email' AND e."key" = c."key" AND e."contract" = c."contract" AND e."record_key" = c."record_key");--> statement-breakpoint
UPDATE "record_refs" SET "kind" = 'email' WHERE "kind" = 'contact';--> statement-breakpoint
UPDATE "contracts" SET "refs" = ("refs" - 'contact') || jsonb_build_object('email', "refs"->'contact') WHERE "refs" ? 'contact' AND NOT "refs" ? 'email';--> statement-breakpoint
UPDATE "rules" SET "check" = jsonb_set("check", '{per}', '"email"') WHERE "check"->>'per' = 'contact' AND "check"->>'type' LIKE 'email.%';--> statement-breakpoint
UPDATE "skills" SET "body" = replace(replace("body", '(type support.answered, refs order and contact)', '(type support.answered, refs order and email)'), '(type support.answered, refs order und contact)', '(type support.answered, refs order und email)') WHERE "body" LIKE '%refs order and contact%' OR "body" LIKE '%refs order und contact%';
