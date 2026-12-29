# Rule 28: Overviews share one pattern, simple first and exact behind a click.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

28. **Overviews share one pattern, simple first and exact behind a click.** `src/components/List.tsx`:
`Status` (one sentence on how things stand, right under the header), `Group` (rows that belong together),
`Row` (a name in plain words, one sentence under it, on the right the one fact that matters most; a click
opens it), and inside an opened row first what a founder needs (what it is, the one or two things to do)
and last, closed, `Expert` ("For experts": keys, tool names, the full text, history, removal). Rules,
Skills, Knowledge, Team, KPIs, Sources and Contracts are built this way; the Desk uses the same idea
with its own cards. A new overview uses these components instead of its own list markup. Lists must stay
usable at a company's tenth year: what never stops coming (reports) gets an archive of its own with
paging (`docList` by kind, `docCounts`), and anything that costs a query per row (a rule's trial run) is
worked out when the row is opened (`RuleTrial`), not for the whole page. No tags: area, skill and kind
are the order there is. The
timetable (a calendar) and the journal (a timeline) keep their own form.

**One frame, two widths of content.** Every page of the app stands in the same frame (`Frame` in `src/components/ui.tsx`,
`max-w-[96rem]`), so the left edge, the title and the button at the top right stand still from one page to the next.
Inside it there are two widths and no others. *The whole frame* is the default: whatever is looked over (lists, tables,
tiles, boards, the calendar, the desk, the Office). *`read`* (`max-w-3xl`, from that same left edge, never centred) is
for what is read or filled in: the plan, the settings, a text, a contact, a form of its own. On a page that takes the
whole frame, an opened `Row` and a card with a form or a longer text keep to `max-w-3xl` too. A page uses `Page`; one
with a header of its own (the desk, a member's desk, a room, a detail with its way back) uses `Frame`; a document's
table takes the whole frame from five columns on. No page sets a width or centres itself: `src/components/frame.test.ts`
fails when one does. The header's text block is `max-w-lg`. A team member's desk is `/workplace?m=<key>` (the
co-founder's under `cofounder`); the Office's tiles that lead to it are `teamOffice`; setting members up stays on Team.
A document opens to be read (its content first,
what it hangs on, the download and "Edit" in one line above it); editing is a step of its own (`&edit=1`).
