# Rule 13: Files live in object storage.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

13. **Files live in object storage.** Bytes go through `src/lib/storage.ts` (S3-compatible bucket in production,
local disk in development) and never into Postgres. `ops.fileStore` is the only way in: it stores, extracts
text (`src/core/files.ts`), and journals a `file.stored` fact with keys. Storage keys start with the workspace
id. Downloads are always sent as attachments, never rendered in our origin.
An agent stores what it made or fetched with `file_save` (`ops.fileSave`): exactly one of a text, the
bytes as base64, or an https address that this server fetches through `src/lib/public-fetch.ts` (public
internet only: a named host, the standard port, no private or special address, every redirect checked
again, the name checked by the lookup the connection is made with, ceilings in `FILE_SAVE`). Never fetch
an address someone gave us any other way. A file carries keys saying what it belongs to (`files.refs`:
a project, a desk item, an object by contract and key), written only by `fileStore`, `fileAttach` and
`fileDetach`; a desk item's files are the files with its `item` key (`desk_ask` with `files`). The page
Files (`/files`, in the Archive, not an app: material for campaigns and projects, and found on what it hangs on) lists them by what
they belong to (`?v=list`) or, first, as tiles (a picture by its preview, `fileThumb` through `/api/files/<id>/thumb`:
a small WebP made once from the original, kept beside it under `thumbKey`, at most `THUMB.concurrent` made at once,
loaded lazily, deleted with the original in `deleteWorkspace` and `subjectErase`, and `deleteWorkspace` empties the workspace's whole folder after (`deletePrefix`), so nothing outlives the account; anything else by its type's symbol); an upload says at once what it
belongs to (`FileUpload`: nothing, an open project, or one of the objects last changed, `recordRecent`).
There are no folders: what a file hangs on is its place. Pages
show them with `FileLinks`: a raster picture (png, jpeg, webp, gif; never svg) as an `<img>` preview
that links to the download, anything else as a named link. The download route stays as it is.
**Documents are what is written while working** (`documents` table, `src/core/documents.ts`, page
`/documents` in the Archive, tools `document_*`): a text in markdown or a table (columns and rows), made by agent or
human and changed piece by piece (`documentEdit`: places replaced once, text appended, cells set, rows
appended or removed). Not knowledge (what is true, rule 14) and not a file (bytes that arrive finished and
never change); what a rule must hold for or what is counted is an object of a contract. The content is in
Postgres because it is edited, and every change is journalled with the state before it in full, which is
why `DOCUMENT` keeps the sizes low. A table may hold contact data (`tableCheck`, `personalInTable` in `personal-fields.ts`: columns that look
like a person's, email addresses in cells): it is saved with a `notice` in the answer, on create and on an edit that
adds such, because a document is not erasable per person and a list worked through is better a contract with its
personal fields marked; a recommendation, never a block. Only secrets are refused (`secretsInTable`: columns for
passwords, keys, card or identity document numbers, cells with a password, a key or a card number). A long text is read in pieces, never cut (`textPage`, `document_read` and `knowledge_read` with `offset`, like a skill's body). An edit may name the `version` it read and is refused if someone changed
it since, because a team of agents writes at once. A document hangs on keys like a file (`refs`, through
`documentAttach`/`documentDetach`), and that is how it is found: `attachedTo` names the documents and files
of what an agent opens (`record_query`, `project_list`, `desk_list`, `desk_task_get`, `skill_get`, the
briefing's projects and tasks), by title and id, never the content. Downloads are markdown, CSV, or an
Excel workbook built by hand (`toXlsx`), always as attachments. For the human the word "document" means
only this; a knowledge document is an "entry" ("Eintrag"), and the Archive's Lists (`/books`) show the objects of contracts ("Listen"); for the human such an object is an
"entry" of a list ("Eintrag", "Listeneintrag" where a journal entry is near), never a "record" or "Beleg", and an area of
an access is "Lists" too. "Beleg" stays only where a real receipt or a piece of proof is meant.
