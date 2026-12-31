# Rule 25: A company can be taken out whole and put back.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

25. **A company can be taken out whole and put back.** `ops.exportWorkspace` returns every table of a
workspace (`BACKUP_TABLES`) with the journal and its chain; `src/lib/backup.ts` streams it as a zip with
`backup.json` first, readable copies under `readable/` (`readableCopies` in `src/core/backup-readable.ts`: documents as
markdown or CSV, knowledge as markdown, each contract's objects as one CSV, and a note in the company's language naming
what is left out and the places that still keep things, `placesElsewhere`; never read back) and each stored file under
`files/<storage key>` (`/api/export`). Settings › Company names those places too (`backupElsewhere`). `ops.backupRestore`
(`/api/restore`, offered with the ways in) puts it into a NEW account only (`backupCheck`: no brief, no rows
beyond the starter contracts) and never into one in use, because it replaces the account. The account
becomes that company with its original workspace id, so keys, storage keys and hashes are what they
were; journal entries get new numbers in their old order and the chain must verify before and after.
Left out on purpose: agent accesses and invitations (with their event subscriptions), mailbox keys, the mail archive and its import (until a backup can stream
it; `backup.json` is held in memory), the WhatsApp link, workers and their runs, the advisor's conversations and usage, and the operator's `product_events`, `funnel_events` and `product_feedback` (feedback is in the journal). From the backup's `workspace` only
the fields in `WORKSPACE_FROM_BACKUP` are taken; never the owner, and never anything this server decides
about an account (a plan, a limit). A new table that belongs to a workspace goes into `BACKUP_TABLES` and
into `deleteWorkspace`, or it is silently missing from every backup. Export is never limited by a plan.

**What hangs on the server's secret travels under a password** (`src/core/backup-keys.ts`). The data keys
(`subject_keys`, `entry_keys`), the digests of `ref_tokens`, a source's address and a waiting blocklist proposal are sealed
or keyed with `SECRETS_KEY`. `exportWorkspace(ctx, { password })` puts them into one box only the password opens (`keys`,
version 2; the tables say `boxed` in their place) and `keysUnpack` seals them anew with the secret of the server it is put
back on. A digest cannot be turned round, so the identifier behind it is looked for in what the company holds; one that
stands nowhere any more loses its row. Never put the digest key itself into a backup: it is the whole server's. The
password is stored and journalled nowhere (the entry says only that there was one), and the page says that it protects
the sealed parts alone. Without a password the backup is version 1, as it always was, with a mark of the server's secret (`sealedBy`). `backupCheck` opens every key
before anything is changed and refuses otherwise (`BackupLocked`: password missing, wrong, another server's key, or the company still here; the page has its own words for each). An
erased person's key is null and stays so; a backup from before the erasure still holds it, and only the server that
erased them knows to do it again. A new column sealed with `seal` or `digest` in a table of `BACKUP_TABLES` goes into
`backup-keys.ts`.
