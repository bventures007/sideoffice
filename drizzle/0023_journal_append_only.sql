-- The journal is append-only, and from here on the database itself holds to that: an entry cannot be changed
-- or deleted. Two things remain possible, both narrow and both visible:
--   sealing an entry that has no hash yet (from before the chain existed), without changing a word of it;
--   erasing a whole account, inside a transaction that says so (cofounder.erase) and leaves a row in "erasures".
CREATE OR REPLACE FUNCTION journal_append_only() RETURNS trigger AS $fn$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('cofounder.erase', true) = 'on' THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.hash IS NULL AND NEW.hash IS NOT NULL
     AND NEW.id = OLD.id AND NEW.workspace_id = OLD.workspace_id AND NEW.at = OLD.at AND NEW.actor = OLD.actor
     AND NEW.kind = OLD.kind AND NEW.type IS NOT DISTINCT FROM OLD.type AND NEW.summary = OLD.summary
     AND NEW.details IS NOT DISTINCT FROM OLD.details THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'The journal is append-only: % is not allowed', TG_OP;
END;
$fn$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION journal_refs_append_only() RETURNS trigger AS $fn$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('cofounder.erase', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'The journal''s key index is append-only: % is not allowed', TG_OP;
END;
$fn$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION journal_no_truncate() RETURNS trigger AS $fn$
BEGIN
  RAISE EXCEPTION 'The journal is append-only: it cannot be emptied';
END;
$fn$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER journal_append_only BEFORE UPDATE OR DELETE ON "journal" FOR EACH ROW EXECUTE FUNCTION journal_append_only();
--> statement-breakpoint
CREATE TRIGGER journal_refs_append_only BEFORE UPDATE OR DELETE ON "journal_refs" FOR EACH ROW EXECUTE FUNCTION journal_refs_append_only();
--> statement-breakpoint
CREATE TRIGGER journal_no_truncate BEFORE TRUNCATE ON "journal" FOR EACH STATEMENT EXECUTE FUNCTION journal_no_truncate();
--> statement-breakpoint
CREATE TRIGGER journal_refs_no_truncate BEFORE TRUNCATE ON "journal_refs" FOR EACH STATEMENT EXECUTE FUNCTION journal_no_truncate();
