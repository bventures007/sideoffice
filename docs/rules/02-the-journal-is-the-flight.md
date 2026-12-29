# Rule 2: The journal is the flight recorder.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

2. **The journal is the flight recorder.** Every mutating function in `ops.ts` writes a journal entry with a
`type` (what happened, e.g. `order.saved`) and `refs` (the business keys it is about). The journal is
append-only: no update, no delete. Keys go into `journal_refs` (and the team member whose access wrote it as `by`); records get theirs from the `refs` paths their
contract declares (`src/core/refs.ts`), so new kinds of objects are indexed without code. Read by key with
`journalQuery`, never by scanning text.
**Sealed.** Each entry carries a hash over its content, its keys and the hash of the workspace's entry
before it (`entryHash`, checked by `journalVerify`), and the database refuses to update, delete or truncate
`journal` and `journal_refs` (triggers in migration 0023). The one exception is erasing a whole account
(`deleteWorkspace`), which says so inside its transaction and leaves a row in `erasures`. Never disable the
triggers and never write to the journal except through `journalWrite`.
**Atomic.** A change and its entries are one transaction: every exported function of `ops.ts` that writes is
an action (`export const x = act(async function x(…) {…})`), and `getDb()` hands everything inside it the
action's transaction (`atomic` in `src/db/index.ts`), so an action called by another takes part. A refusal
(`OpsError`) keeps what was written before it, because it may be a journalled fact (`rule.stopped`); any other
error rolls the action back. Nothing waits on the outside world inside an action: storage, downloads and mail
providers come before it, and what goes out to a phone is sent after commit (`afterCommit`). The few functions
that are not actions are listed in the coverage test with the reason.
**Complete.** An entry always has a `type`. A change records what was there before next to what is there
now (`before`), in full, so the journal alone can show any earlier version of a rule, skill, document,
contract or setting. A thing's history is read off these entries by its key, never stored (`changeHistory`, `CHANGE_SUBJECTS`: the types that change it and its fields, each entry against its own `before`; shown with `ChangeLog`, long texts as a line diff, `src/lib/text-diff.ts`); a kind of thing gets a history by its line there (skills on their page, timetable entries at `/schedule?e=`), and an entry that brings a thing into being carries it in full with `before: null`. Why is part of the record: `ctx.reason` (a form's "reason" field through `ctxOf`, an
agent tool's `reason` through `withReason`) and `ctx.because` (the approval a change follows from) are
written into every entry the action produces; a proposal is journalled in full whatever becomes of it;
and `journal_reason` lets an agent file what was said in a conversation the platform never sees. A test
fails when a function in `ops.ts` writes to the database without a journal entry.
**Which rule let it run.** A save, a mail or an agent's entry that a rule with a check met and let through carries
the rule's keys (`allowedBy` in its details, refs of kind `allowed_by`), and a save names its plain fields before and
after (`changed`, `plainChanges`, personal fields left out), so the founder sees why it ran by itself. Such briefings
also carry `advancedToday` (what `work_report` moved in the last day).
**Experience.** The journal is also what the co-founder knows of the past: `ops.experience` counts the last
thirty days (what the human declined, what they said yes to and no entry with that item's key followed
(`agreedButOpen`), which rules stopped work via `rule.stopped`, what was planned and not done since
regular work began with the first run, KPIs off
target, stuck deliveries, and what the timetable's runs reported: failed or skipped per entry, things out of
the ordinary, deviations from a skill, runs left without a report (`runReports`)) and the briefing hands it
over; it counts and never judges.
**A KPI says how old its value is.** `kpiFreshness` (`kpiStaleness`, `KPI_STALE`: older than `days` or than `rhythmFactor` times the usual gap between its values; a counted KPI never) is read off, never stored: the briefing names stale KPIs as work to do now (`kpisStale`, with `KPI_REPORT_HOW`), `runStart` hands over the company's KPIs by key with when each last got a value (`report.kpis`, the skill's own first), and the desk's tile shows the day of an old value with an orange dot instead of a change. **A value is as old as its measurement, not as its report.** `work_report` takes a KPI as a number (measured now) or as `{ value, at }` (measured then); the same measurement told again adds no value, and a number equal to the last one without a day is no new measurement either (`kpiRecord`, so `kpi_record` too): it keeps the day it has, writes nothing, and the answer says how to send it when it was measured now and is unchanged (`at` today). So a routine that carries a number over cannot make it look fresh by accident, and the check's task stays open until someone measured. Every tile (`figureTile`) says the day and the rhythm of the routine that brings it (`kpiSources`: the last report with that KPI, else the skill that measures it), and its dialog lets the human say what should be different or have it measured now (`kpiAsk`, a task for the main AI): whoever reads an old date can put it right there. **A KPI has a skill that measures it.** A skill names the KPIs it measures (`skills.kpis`); a routine moved in names them too (`import_batch` item `kpis`, by key or name, added through `skillKpisAdd`, journalled `skill.kpis_set` with the list before, never taken away there), and `kpisUnmeasured` (active, not counted, in no active skill's `kpis`; read off, never stored) is listed in `import_status`, the co-founder's briefing (`KPI_UNMEASURED_HOW`) and beside the gaps of `takeoverReadiness`, never as a gap; a routine's `work_report` that leaves out a KPI its skill measures gets a note naming it.
**Every run ends with a report.** `runFinish` refuses a run without a summary and without an answer on what
was out of the ordinary ("none" is an answer); figures by name and a deviation from the skill go with it. A
run started and not reported within `RUN_REPORT.unfinishedHours` stays under `unfinished` in `scheduleDue`
until it is reported. A routine that runs in another AI (`runsIn`) and whose mirrored wording does not report with its own routine_id (`routineReportStep`) is handed to the AI in the small briefing (`routinesWithoutReport`, `REPORT_STEP_DO`) with the line to append there (`messages.routineReportLine`), at most `REPORT_STEP.shown` and never cut to fit (`FIT.briefing` keeps it whole), and said again in `mirror_check`'s answer for each routine delivered without the step (`reportStepGaps`, `reportStepMissing`), and leaves the list once the new wording comes in; the pulse names that cause (`pulseMissed`: who carries it, why missed, what helps; `routineCarriers` `who`), and `/api/admin/debug?ws=<id>&diag=routines` shows it per access and entry (`operatorDebugRoutines`). The wording checked is the entry's instructions with the steps of the skill it runs (`routineWording`, `skillBodiesOf`). A report that names no routine and no task counts for the one run it can only be (`routineGuess`, `REPORT_GUESS`): the one active entry of its member (the co-founder's own for none) with a time already come and open at most `hoursBack` hours ago (never one still ahead), else of several the one whose title it names; anything less certain counts for nothing. Such a run carries `schedule_runs.matched_by` (`only`, `title`), shown in the pulse, and the report's answer gives the routine_id for next time; a later report that names that routine for that time opens the guessed run again and takes it (`runGuessUndo`, `schedule.guess_undone` with the run before). `runStart` hands over the last reports of the same entry and the figures to count
(`report` on every scheduled library skill; a test checks it), so runs are comparable and learn from each
other.
**Every finished piece of work is reported, through one door.** The server's instructions and every briefing
carry `WORK_REPORT_RULE`: after a run, a decision, an approval, something sent, a new contact, a PR or a figure,
every connected agent calls `work_report` (`ops.workReport`), which refuses only a report without who and what
was done, takes everything else as far as it fits (what does not fit comes back as `notes` and is kept sealed with
the report; a routine's report without `notable` keeps its run marked `notableAnswered: false`, counted in
`runReports.notableUnanswered`), and spreads it over what exists (`runStart`/`runFinish` for `routine_id`, `taskNote` and `fileAttach` for `task_id`,
`contactSave` unless an email or phone finds one, `kpiRecord` (also for a figure named exactly like an active KPI key that is not counted, said in `notes`), `recordUpsert` for `records` (an object's status moved on: contract, key and the fields set, at most `WORK_REPORT.records`), a line in `lessons`) and keeps it as one sealed
`work.reported` entry; never add a second reporting path beside it. Its answer holds the reporter to account so it corrects itself without the founder (`workReportCheck`, `WORK_REPORT_CHECK`, read off, only in the answer): without `routine_id`, the same member's runs without a report (`openRuns`, `OPEN_RUNS_DO`); without `mails_sent`, the mails that left the mailbox lately with no sender (`mailsUnclaimed`, `MAILS_UNCLAIMED_DO`); `mails_sent` names mail the AI sent through its own connector by its id in the archive, a `mail` ref that makes `mailSentBy` name it. **An AI tells its own allowance; the platform never counts it.** `work_report` takes `usage` (what the AI's own app shows: `share` in percent, `window`, `resets_at`, `plan`, or `seen: false` where it shows nothing; and a limit it ran into: `limited_at`, `limited_until`, `limited_what`), checked by `usageOf` (a bad value is left out with a note, never guessed) and journalled as an `ai.usage` entry of its own, refs the access and the agent. The briefing asks for it (`usage`, `USAGE_DO`, `due` when the access told nothing for `USAGE.dueHours`, `usageDue`); `aiUsage` reads it off per access over `USAGE.days` (latest figure, every limit, `limitedNow` while `limited_until` lies ahead or within an hour of a limit without one) for the card under AI & access and the desk's red line.
**The founder's chats elsewhere are filed too, through one door.** What the founder writes to an AI in that AI's own
app never runs through the office, so beside `WORK_REPORT_RULE` every agent gets `CHAT_LOG_RULE` and calls
`work_chat` (`ops.chatLog`) after each exchange: the founder's words word for word, the answer in short, what came of
it by id (`made`: task, project, contact, file, document, mail), one sealed `chat.logged` entry per call under the
key `chat` (a digest of the access, the member and the conversation, never the words), the member it answered as
stamped as `by` like `workReport`. The desk of the member that answered (the co-founder's without one) shows them under the chip "Chats"
(`chatThreads`, read off, never stored: per conversation, with the AI, the access's name; shown as one running chat, newest at the bottom where it opens, `ChatStream`) and as a note in its feed; the founder's own desk does not. That every
chat is filed is only instructed; `chatsUnfiled` counts an access's work of the last `CHAT_LOG.gapDays` with nothing
the office sees behind it (`NOT_FROM_CHAT`: no run, desk item, mail, delivery or room) and no chat within
`CHAT_LOG.nearHours`, one quiet line under Chats on the co-founder's desk and `chatsUnfiled` in that AI's briefing; it counts, never judges. The platform measures what it can: a timetable
entry without a run `HEARTBEAT.graceMinutes` after its time is missed (`routinesMissed`, read off the runs, never
stored; while the start's steps are open only entries with `runsIn`; `SILENT` uses the same grace; the AI's to report or explain, never the founder's to close: in its briefing (`missedRoutines`), in `desk_wake_check` (`missedRuns`) and as open work for the check-in; the founder sees only entries missed `HEARTBEAT.silentAfter` times in a row since their last run, however rarely they are planned (`inARow`, read over `HEARTBEAT.streakDays` for a weekly or rarer one, `routinesSilent`), as one quiet line in the desk's conversation without a button). Who carries an entry is `routineCarriers` (read off the entries, members and accesses, never stored: the member's own AI, a person by hand, a worker, else the co-founder's AI; `nobody` when the AI that would carry it never called): an entry nobody carries is not missed but waiting for an AI, counted at once as `unstaffed` (one line on the desk, a card in the pulse, a mark in the timetable, a count on `/admin`) and left out of `routinesSilent`; the build-out "team" waits for an AI and is never one click. Which time a report without `due_at` is for is `routineRunFor`: the open planned time nearest to now, looking ahead only to the coming time within `EARLY_REPORT.minutes` and half the gap since the time before, a past one on a tie; a time is covered (`coveredTimes`) by its run, by a run at a time the entry no longer has (moved: the nearest planned time of that local day, read off, never rewritten) or by a twin's run. Twins (`scheduleTwins`: active, same title (`sameTitle`: or the shorter, of `TWIN_TITLE_WORDS` words or more, inside the longer word for word) or skill, same recurrence, same member (`sameDoer`: where only one names a member, the other's shown name `agent` names it)) an agent cannot make (`scheduleSave` refuses with the id, `importBatch` reuses it); the briefing names them, the small one too, and `desk_wake_check` counts those not yet proposed (`duplicateRoutines`, `DUPLICATES_DO`, `routinesDuplicate`), and the agent proposes removing one (`timetable_remove`, `scheduleRemovePropose`, a `setupChange` done in `itemResolve`). An open task
without a note for `STALE.quietHours` while due within `STALE.dueWithinHours` is stale (`tasksStale`), and
`workDay` counts the day per agent (the desk's tab "Today", tool `work_today`). How well each AI keeps to the workbench is `workDiscipline` (under AI & access and in the Office): per agent and model, the runs its entries owed since it was connected against those reported, the last report and a light; read off the runs, never stored, fair (no fixed rhythm owes nothing, a failed run was reported, an unreported time in the quiet hours does not count, a series within the day owes one a day) and silent for `DISCIPLINE.rampDays` after connecting. What
is concluded for good is written by the agent into the knowledge document `lessons`, and the skill
`monthly_outlook` turns past and goals into proposals. Self-criticism is two skills of every collection, never
a mechanism of its own: `weekly_review` checks results, five pieces of its own work and what is missing;
`challenge_week` is the same look from outside, done by the team member `coach`, which files questions the
next review answers. Both must stay free of any one collection's objects and figures (a test checks it). A refusal by a rule is a fact and is journalled
(`ruleStopped`) before the error is thrown.
**No person in the index.** A key of a kind in `PERSONAL_REF_KINDS` (`email`, `phone`) is never written to
`journal_refs` as it is: `journalWrite` swaps it for a random token (`ref_tokens`, found by a keyed digest of the
identifier, `digest` in `secretbox.ts`), and every reader by key (`journalQuery`, `enforceCounts`) looks the token up
(`refsToFind`, which also finds entries written before tokens). Erasing a person takes their rows out of
`ref_tokens` (`refForget`), so their identifiers find nothing any more.
**Personal data and free text are sealed.** What is a person's is marked with `personal(contact, value)` (a
person's part of a contact entry, the fields a contract marks `"x-personal": true`, the address of a sent mail) and
free text with `freeText(value)` (every `reason`, a desk item's body and answer, `journal_reason`, a document's
content, a mail's subject and body); `journalWrite` seals them before the hash, a person's with their key
(`subject_keys`, one per contact, made on first use; without a contact the entry's), free text with a key of the
entry's own (`entry_keys`). Readers get them opened (`journalOpen`, through `withRefs`, `journalSearch` and
`stateFromJournal`); what can no longer be opened reads `ERASED` or `REMOVED`. A text the platform writes into an
entry's summary never names a person or an address (`messages.mailSent`). Sealed text is not searched. Never write a
person's data into an entry unmarked, and never read `journal.details` around `journalOpen`. Because the journal never
forgets, a contract says what of it is a person's before its first object: `assertPersonalMarked` (`unmarkedPersonal` in
`src/core/personal-fields.ts`, a rule of thumb on names and formats) refuses one whose fields look like an email, a phone
number or a person's name and are neither in `identity` nor marked `"x-personal"` (`true`, or `false` for no one's), in
`contractUpsert`, `contractPropose` and `contractAddTemplates`, so for human, agent and library alike; the builder ticks such
fields by itself, and a test holds the library to it. An object that names several people keeps each as a contact's key.
**Scale rule:** every journal query starts with `workspace_id` and every index leads with it, so a lookup
costs one workspace's data, not the table's, and tenants can later be split across partitions or databases.
Never add a query on `journal` or `journal_refs` that is not bound to one workspace, and always pass a limit.
**Everything that comes in is a source first.** Email, webhook, WhatsApp message: each goes through
`ops.rawIngest`, which stores the payload unchanged in `raw_items` and writes one `source.received` entry
with the keys `source` and `raw` and the checksum of the payload (`payloadSeal`), so the original is sealed
like the journal. For email the message as it arrived is also kept as a file (`originalFileId`); adding what
was stored for a delivery is `rawComplete`, which journals the new checksum (`source.completed`), and
nothing else changes a payload. `rawVerify` (on "Check that nothing was changed") checks every delivery. Reading, converting and acting on it is a second step and never replaces the original.
**The current state is a view.** `records` holds only the latest version of each object, for speed. Every
save writes the object's full state to the journal, removal is its own event (`<contract>.removed`), and
`stateFromJournal` rebuilds the whole table (`stateCheck`, `stateRebuild`). Never write to `records` except
through `recordUpsert`, `recordRemove`, `recordBlank` (erasure) and `stateRebuild`, or the journal stops being the truth.
