-- What a human asks of the co-founder is called a task everywhere ("Aufgabe"); it used to be stored as a
-- directive. Journal entries written before keep their type (inbox.directive.*): the journal is never rewritten.
UPDATE "items" SET "kind" = 'task' WHERE "kind" = 'directive';
