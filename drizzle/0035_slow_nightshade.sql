ALTER TABLE "files" ADD COLUMN "refs" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
-- Files stored before this column existed get the keys their "file.stored" journal entry carries (the
-- delivery or the email they came with), so they hang on the same things as files stored from now on.
UPDATE "files" f SET "refs" = coalesce((
  SELECT jsonb_agg(DISTINCT jsonb_build_object('kind', o."kind", 'key', o."key"))
  FROM "journal_refs" fr
  JOIN "journal" j ON j."id" = fr."journal_id" AND j."workspace_id" = f."workspace_id" AND j."type" = 'file.stored'
  JOIN "journal_refs" o ON o."journal_id" = j."id" AND o."workspace_id" = f."workspace_id" AND o."kind" <> 'file'
  WHERE fr."workspace_id" = f."workspace_id" AND fr."kind" = 'file' AND fr."key" = f."id"::text
), '[]'::jsonb) WHERE f."refs" = '[]'::jsonb;
