# Rule 12: Mail is two tools, and a connected mailbox has a sealed archive.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

12. **Mail is two tools, and a connected mailbox has a sealed archive.** Forwarded mail arrives via
`cloudflare/email-worker` at `/api/email` and lands in `raw_items`. Without a mailbox it sends from, the co-founder
sends from that address through the same worker (Cloudflare Email Service, `EMAIL_SEND_URL`/`EMAIL_SEND_SECRET`,
`mail.addressSend`, counted against the package and the shared domain's ceiling by `addressMailGate`, rule 26) with replies directed to `<slug>+<mail id>`, and `emailInbound` files an answer under that
mail's `mail` key, its `thread` and what it was about (`mailAnswering`; `incoming_get` shows `conversation`). A connected Google account is written
through the Gmail API (`src/core/mail.ts`) and, once the human chose how much of its past to take over
(`mailImportStart`: none, the last 30 days, all; widened, never narrowed), copied into an archive: the original of each message, received and sent, unchanged in object storage
under its checksum (`mailStorageKey`), what finds it in `mail_messages` and `mail_refs` (email address, domain,
thread). Providers sit behind one interface (`src/core/mail-providers.ts`); the archive never knows which.
The tick (`/api/mail/tick`, `MAIL_SECRET`, `src/core/mail-archive.ts`) is the first thing the platform
fetches by itself: it fetches and stores, never thinks. It takes the live cursor before listing the past,
lists month by month newest first into `mail_import_queue`, fetches each message as its own job, waits as a
whole when the provider slows down (`waiting` with the reason), asks for a new sign-in (`reconnect`) and
pauses at the package's storage (`full`); never an action waits on a provider. Each batch is one journal
entry (`mailbox.archived`, `mailArchiveBatch`) with a seal over its messages' checksums, never an entry per
message; After the imports the tick reads attachments out of the stored originals (`readAttachments`, `mail_attachments`: name, checksum, text of PDFs and text files, inline and small pictures left out), one entry per batch (`mailbox.attachments_read`, sealed), never asking the provider again and never storing the bytes twice (`mailAttachmentBytes` cuts a download out of the original). A message is never filed under a date later than it reached us or before 1980 (`mailDate`: the provider's date, the Date line, the topmost Received line, else the moment it was archived), and the tick reads such dates again from the original (`mailDatesCorrect`, one entry per batch with each date before and after, `mailbox.dates_corrected`). `mailVerify` holds batches against seals and originals against checksums. A message becomes a
source (`mailbox`) the first time the agent reads it in full, from the archive's original when it is there;
`mail_read` hands back its id (`rawItemId`) for the object made from it. Whatever is made from a mail names it (`mail` on `desk_ask`, `desk_task_give`, `work_report`, `record_save`; `mailSource`, only a message in the archive, never a guess; `items.sourceMail`, so a task or question shows it, and `mailAppThread` shows what came of it, also through its delivery's `raw` key); a link nothing makes certain is proposed (`mail_link_propose`, `mailLinkPropose`) and written by the founder's yes alone (`mail.linked`). What arrives in the mailbox it sends
from after that mailbox was connected, bulk aside, is new mail (`mailNew`, `mail_messages.read_at`): the briefing
names it (`newMail`, at most `MAIL_NEW.brief`) with the skills whose trigger is an event on `mailbox`, until the
agent reads it; the platform never makes a source of a message nobody read. A sent mail names what it is about
(`mail_send` with `refs`), so that object's trace shows it, and carries stored files as attachments (`files`,
within `MAIL_SEND`), each with its checksum in the `email.sent` entry. It may go out under an alias of the mailbox (`from`, only one `mail.sendAsList` offers, listed as `sendsAs` in `mail_accounts`; never from the co-founder's own address), so outreach under a person's name is still sent, counted and journalled here. **Every mail that leaves the mailbox it sends from is in the journal, however it was sent:** through `mail_send` as `email.sent`, past the platform (by hand, or an AI's own connector) as one `email.left` per mail written by the mail tick once the archive has it (`mailSentFile`, `mailSentPending`, `MAIL_SENT`: recipients, subject, when it went out and its whole text, sealed like `email.sent`, the program the original names as a key `mailer`; `mail_messages.sentFiledAt` null until then, set on arrival for everything else, mail from before the mailbox was connected as the co-founder's included); nobody files anything, and there is no duty in the briefing. Who sent it is read off the journal, never stored (`mailSentBy`: the founder's "That was me" in the archive, `mailSentByFounder`, `mail.sent_by_founder`, human only; an AI's `email.sent` or own entry naming the mail; else "Sender unknown"). The desk's conversation shows them as one quiet line per tick (`mailsOut`: how many, when, to whom by a contact's relation only where the address book has the recipient, else how many, and who sent them), never a card, and "Today" counts them. A counting rule per `email`, `contact` or `domain` guards the recipient and counts `email.left` too; any other counting rule on `email.sent` counts only what was sent here (`RECIPIENT_KINDS` in `countGate`).
A message forwarded as an attachment (.eml) is opened by `openForwarded` (`mail-providers.ts`), in the archive
and at `/api/email` alike: its text below the message's, its attachments after the message's own, so positions never move.
A sign-in Google no longer accepts leaves the import waiting (`reconnect`) until the human renews it with "Connect again" (`mailboxReconnect`, `/api/google/connect?again=<id>`): the same mailbox in its role, another account refused before anything is stored, the import going on where it stood, journalled `mailbox.reconnected` with its state before; never make disconnecting the way out of it.
`mail_search` searches the archive once there is one and says per account how far back it reaches
(`searchableFrom`); without one it searches live, copying nothing. Disconnecting ends taking over and keeps
the archive. A mailbox has one of two roles, chosen by where it is connected (`mailboxConnect` with `as`,
`mailboxes.sends`): the co-founder's own mailbox, under Settings › Channels next to forwarding, the one it reads and
writes from (connecting another there makes the one before an archive); or a source under Sources
(`/sources?new=mail`, then `/sources?m=<id>`, the same three steps as any source), old mailboxes of the business
too, which it searches and reads and never sends from (`mail.ts` refuses).
Refresh tokens are stored encrypted (`src/lib/secretbox.ts`) and never leave the server. Every
sent email is journalled in full.
**New mail goes to the member whose work it is** (the post room, `mail_routes`, Channels › Mail distribution, `#post`).
`mailDistribute` in `mailArchiveBatch` gives each fresh message, bulk aside, to the member who has its thread
(`assignedBy` `thread`), else to the first active route that fits (`mailRouteMatches`: sender address or domain,
recipient address or alias, a subject word, attachments, the sender's relation in the address book (`mailSenderRelations`:
the contact its address finds, else the organisation its domain finds, with a person's organisation); never the text, and never a rule on content in the platform),
else to nobody, which means the co-founder (the post room for the rest); one `mail.routed` entry per batch. Only the
human saves, moves and removes routes (`mailRouteSave`, `mailRouteMove`, `mailRouteRemove`, at most `MAIL_ROUTE.max`,
journalled with `before`); the agent tries one on the last `MAIL_ROUTE.trialDays` (`mail_route_trial`) and proposes it
(`mail_route_propose`, a `setupChange` done in `itemResolve`). The co-founder hands mail on with `mail_assign`
(`mailAssign`, `mail.assigned` with who had it); a member may pass on only its own or give it back. `mailWho` narrows
`mailNew` and `wakeCheck` to the reader's own (the co-founder's: the unassigned and the mail of every member it carries, `mailReadsFor`: way `connected` and not in `membersCarried`, read off the accesses like the routines), `mailRead` marks read only one's own,
and only the assignee is nudged, with the count (a member the co-founder carries: the co-founder's AI). Unread after `MAIL_ROUTE.remindHours` it is knocked once more, after
`returnHours` it goes back to the co-founder (`mailAssignedFollowUp` from the mail tick, `mail.returned`, counted in
`experience.mailReturned`). The co-founder's briefing gets `mailWithTeam`; the Office tile, a member's desk (`mailPost`,
the chip "Post") and the founder's desk (late mail) show it. Routes are in backups; never route into rooms, to workers
or to members by hand without the same care.
