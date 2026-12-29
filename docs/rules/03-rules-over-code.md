# Rule 3: Rules over code.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

3. **Rules over code.** A new kind of data is a contract (JSON schema + plain-language rules), not new table or
mapping code. Incoming data lands unchanged in `raw_items`; the agent interprets it, the platform only
validates against the schema (`recordUpsert`). When to make an object: a rule should hold for it, it must
be found or linked by a key, it changes over time, it is counted, or several sources deliver it
differently; what is read once stays a raw item. A long list is read with `recordFind` (tool `record_query` with `where`,
`sort`, `count`, `cursor`: a bookmark (`nextCursor`, keyset over the sort and `updated_at`, `key`), never an offset to walk a list, the count capped at `RECORD_FIND.countMax` (`totalCapped`); the Lists page leafs the same way (`recordPage` with `after`/`before`) and searches through the trigram index on key and content (`records_search`, `records_key_search`, `records_contains` for `@>`, each leading with workspace and contract); a new way to read `records` uses them; compared by plain fields, only with values of their own kind, a page at a time, never the
whole list at once). An agent changes only the fields it names (`recordPatch`, `record_save` with `merge` and
`unset`) and saves many objects of one contract in one call (`recordSaveMany`, tool `record_save_many`, at most
`RECORD_MANY.items`, each through `recordUpsert`, a refusal that item's alone). A trace of an object (`journalTrace`) begins with the
delivery it came from and carries the original payload only on request.
