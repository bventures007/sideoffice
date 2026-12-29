# Rule 35: Contacts are every person and organisation the company deals with, once.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

35. **Contacts are every person and organisation the company deals with, once.** The address book (`contacts`,
`contact_ids`, page `/contacts` in Work, "Kontakte" in German, tools `contact_*`) says
who someone is and how to reach them, never how far a sale has come (that is the journey and contracts) and never
a password. A contact is a person or an organisation (`orgKey` ties a person to one; `contactSave` finds an
organisation by its exact name or makes it), with relations from one fixed list (`CONTACT_RELATIONS`), no tags.
Its key is opaque (`c_` and random characters), never made from a name or an address, because it stands in the
sealed journal and must say nothing about the person. What finds it is `contact_ids`: email, phone, domain,
handle, normalised by `contactIdNormal` (an email lower-case, a phone in international form and refused without
its country code, a domain bare, a handle as `service:@name`), each belonging to one contact per workspace;
saving one on a second contact is refused with the first one's name. `alias` is kept for merged keys, and every
lookup by key goes through `contactResolve`. Human and agent set contacts (`contactSave`, only the fields given
change, each one given is `pinned` so later deliveries leave it alone); only the human removes one
(`contactRemove`), its identifiers go with it and an organisation's people stay without one. Journal:
`contact.saved` with `before`, `contact.removed`, under the key `contact`, its organisation's and each identifier
by its kind. A person's data stands apart under `personal` in the entry and the entry's text never names a
person (`messages.contactSaved`), so it can later be sealed and erased per person. The
ref kind `contact` means a contact's key; an email address is the kind `email`. Never the whole book at once:
lists and searches are paged (`CONTACTS.page`), the briefing gets counts per relation, and a contact opens on a
page of its own (`?c=`). Contacts made by hand or by the agent stop at `CONTACTS.maxManual`; customers in bulk
belong to their contract. The advisor does not read contacts (`ADVISOR.hidden`).
**Roles hand identity to the contact.** A customer, a supplier, a booking's guest keeps its own business key, but
who it is lives in the book: a contract may declare `identity` (`ContractIdentity` in `refs.ts`: relation, kind,
which of its fields are name, email, phone, organisation, address, handle, website), and `recordUpsert` hands
those fields to `contactFromRole` (a key in `contact` first, else the contact an email, phone or handle finds,
else a new one), strips them from the object and stores the contact's key in the field `contact`, a key every
object may carry (`SHARED_REF_PATHS`). A delivery never overwrites a pinned field, only adds relations, skips
an identifier that is invalid or someone else's (it stays on the object), and the contacts it makes count
for no ceiling. Library schemas take `anyOf` so a stripped object stays valid; `recordQuery` adds `who` beside
an object with a contact. An order keeps its snapshot of the address.
**Connected.** A delivery whose sender (`from`: an email, or a number) is in `contact_ids` carries the key
`contact` in its `source.received` entry (`contactKeysFor`); a delivery's arrival never makes a contact. Files and documents
hang on a contact by `refs` kind `contact`, a desk item names it in its entry's refs (`desk_ask` with `contact`),
a project in `projects.contact`; each is resolved through `contactResolve` and refused when there is none.
`mailSend` takes a contact's key (`mailTo`: its primary email, the key joins the mail's refs). Mail is found by
the contact's emails in `mail_refs` at read time, never copied onto the contact. `contactConnected` is the one
read of what hangs on a contact (roles through `record_refs`, mail, files, documents, open items, open projects;
an organisation gathers its people's), each list capped (`CONTACT_CONNECTED`); a narrowed access gets no mail,
files or documents through it.
**Clean.** Only the human merges (`contactMerge`: identifiers, relations, team members and people move to the
one kept, empty fields filled, every object, file, document and open project that named the other re-pointed
through its own function, the other key kept as an `alias`; journalled `contact.merged` with both states) and
removes; the agent proposes both (`contact_merge`, `contact_remove`; `contactMergePropose`,
`contactRemovePropose`, a `setupChange` done in `itemResolve`), and the proposal's title names no person. A
contact that objects still name is not removed. `contactSuggestions` counts, never judges: senders of the last
`CONTACT_SUGGEST.days` nobody has, and pairs by the same name or the same last name at one company domain
(shared mail services left out); the briefing gets their number, the page shows them behind a click.
**From mail, without a question.** Who the company writes with both ways within `CONTACT_SUGGEST.days` (they wrote,
and a mail went to them directly, not in copy) becomes a contact by itself (`contactsFromMailRun`, actor `system`,
`contacts.taken_from_mail`; `contactsFromMailTick` hourly, `CONTACT_MAIL`), nothing pinned. Never a question on the
desk: the contacts page shows who came in the last `recentDays` with an undo (`contactsFromMailRecent`), and who only
writes waits there as a suggestion. Newsletters, machine addresses (noreply@) and the company's own never come;
addresses of a function (info@, rechnung@) are only suggested. A human's no is for good: whoever they removed
(`contact.removed`) or did not add (`contactSuggestionsDismiss`, `contacts.suggestions_dismissed`) is found through the
address's token in the journal (`mailDeclined`) and neither suggested nor taken over again; adding by hand still works.
The human chooses `workspaces.contactsMail` in the settings (`contactMailSet`, `contacts.mail_set`): `auto` (default),
`suggest`, `off` (no senders suggested either). A company from before this existed has `contactsMailFrom`, a week
after the migration: nothing is taken over before it, and a notice stands on the desk until answered
(`contactMailNotice`). The craft
page `craft_contacts` says how the book is kept.
**Erased on request.** A person (never an organisation) may ask to see what is kept and to be erased. The agent proposes (`contact_erase`, `subjectErasePropose`: what would go as counts, whether
the request came from one of the contact's own identifiers, the day the law wants an answer by, `ERASURE.answerDays`);
only the human's yes erases (`subjectErase` through `itemResolve`, or on the contact's page with a typed word). What a
contract's `retention` kind (`src/core/retention.ts`, years per country, never in code that names a contract) still
keeps turns erasure into a restriction (`restrictedUntil`): hidden from lists, search, tools and the briefing
(`contactVisible`), refused for changes, erased by the tick (`restrictionsDue`) when the last period ends. Erasing
destroys the person's key, shreds the entries' texts, blanks objects (`recordBlank`), deliveries, mail and files to
their checksums (`erasedAt`; `rawVerify` counts them apart), removes documents about them, forgets their identifiers
(`refForget`) and leaves the contact as `ERASED`; `subject_erasures` outlives the account so `backupRestore` erases
again. The access export (`subjectExport`, `/api/contacts/export`) is the human's alone and journalled with counts;
mentions without a link (`subjectMentions`) are listed, and a journal text is shredded one by one (`entryShred`). A
new table that holds a person's data gets its line in `subjectErase`.
