# Rule 14: Skills are procedures, Knowledge is facts.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

14. **Skills are procedures, Knowledge is facts.** A skill ("Fähigkeit" for the German human; `skills` table, library in
`src/core/skill-templates.ts`) says how to do one kind of work, as numbered steps that name the MCP tools.
Knowledge (the `docs` table, tools `brain_*`, shown as "Knowledge") says what is true about the business.
A document has a kind (guideline, facts, template, report) and may name the skills it belongs to. With
`skill_get` the agent gets its guidelines in full and its facts and templates by title; reports are only
filed. The library (`src/core/knowledge-templates.ts`) holds what is true about a company as headings
and questions, never content, and a document still equal to its template, or to an earlier wording of it (`earlier`, kept when a
template is rewritten), counts as missing (`knowledgeGaps`), so the page can show what the active skills look up and nobody has written.
Craft is the one exception (`src/core/craft.ts`, templates marked `written`): how a kind of work is done
well is the same for every company, so it comes written and counts as knowledge from the start. One
document per collection says how its work is done well (`PACK[…].playbook`: what to understand first, how
to check the founder's goal, principles, levers, what to leave), and short pages on one piece of work
each come with the skills that do it. Craft never states a fact about a company and never a platform's
limit as a number. It is written for a team of agents: nothing in it may assume that hands are short;
what is scarce is the founder's attention and the budget the work runs on.
Agents get active skills in the briefing and load one with `skill_get`. A role (`roles`) bundles skills for
a sub-agent and may have its own access, which sets `ctx.roleKey`. Timetable entries name a skill and a
role; their runs carry `skill` and `role` refs. A role is removed with `roleRemove`: its skills stay,
its accesses end, its timetable entries are freed. An agent sets a member itself (`team_save`) but only
proposes to remove one (`team_remove`, `ops.roleRemovePropose`; the human's yes removes it in
`itemResolve`); an access for a member is created by the human alone.
**Who leads whom** is one field, `roles.reportsTo`: another member's key, `cofounder` (directly under the main AI),
`founder` (it is the main AI itself under a name of its own, a chief of staff; at most one) or null while nobody said.
It is a tree for the org chart in the Office (rule 15), read by `teamTree`, checked in `roleSave` (`leadOf`: never itself
or somebody below it); it never limits who may give whom a task. Work between equals is not stored: tasks
(`fromRole`, `toRole`) and rooms say it. The move brings it (`import_batch`, type bot, `reportsTo`, set once all bots
of the batch are there; an item with only name and `reportsTo` corrects it and leaves the bot's text as checked), then
`team_save` (`reports_to`) and `team_outline`. The AI reads it from its bots' instructions and asks the founder once;
from `TEAM_ORDER_FROM` members on with nobody placed the co-founder's briefing asks for it (`teamOrder`). The founder may
set it on the Team page (rule 39, reason 1). When a lead is removed, whoever worked under it moves up.
**What an agent works for** is never chosen a second time: it is read off what already names its figures, the KPIs of
its active skills and open projects (`memberKpiKeys`; every KPI for the main AI and for the member that is the main AI
itself). Of those it steers by the ones with a target, the furthest from it first, at most `AGENT_KPIS.max`
(`kpiSteering`): a target set by the human is all it takes. They reach it as `yourKpis` (`agentKpisBrief`: value, this
month's target, trend) in every small briefing, never cut, at `runStart` for whoever's run it is, and in an AI
employee's prompt; a handover by hand does not carry them, because it leaves the house. A figure without a target only
shows where it stands, and its tile on the agent's desk says so and lets the human set one there. (`roles.kpiKeys` and
`workspaces.cofounderKpis` held a choice of its own for a day and are no longer read.)
**A bot outside the team** (a bot of the AI that chats with the founder or reports work under its own name and is no
member) keeps that name on its entries (`bot` in `chatLog` and `workReport`, `botRest` taking the AI's own access names
out, the key `agent`), shown where it already belongs (Chats, the co-founder's desk, "Today"), never made a member by
it. It joins the team only by the founder's yes: `botsOutsideTeam` (read off, never stored) names the ones seen on
`BOT_ASK.days` days in the briefing of the AI doing the work (`botsOutsideTeam`, `BOTS_OUTSIDE_DO`), which asks once with
`team_add_propose` (`teamAddPropose`, a `setupChange` `team.add` that can wait): yes makes the member under the bot's
name, no ends asking for good, later (`itemResolve` with `later`) asks again after `BOT_ASK.laterDays`; `roleSave`
refuses an agent a name seen as such a bot. Once a member of that name exists, what the bot did before is read as its
own. The move takes in the bots that work for the company and names the founder's private helpers once in `leftOut`
(`import.bots_left_out`, `botsLeftOut`: not missing, not asked about); never take every bot of an AI into the team. A library member marked `always` (the coach) is not work
handed over: it comes with every co-founder, is no choice of its own and arrives with its skill
(`teamFor`, `roleFromLibrary`).
The library marks the skills every business needs as `standard`; only those come with the one-step setup,
the rest is added when the business needs it and then joins the role the library puts it in. Skills are
written for volume: what a sender delivers in a contract's shape is stored without the agent, and the
agent works on exceptions. A skill brings what it needs when it is added (`skillAddTemplates`): its rules,
the library contracts it declares (`contracts` on the template; a test fails when a skill names a
non-starter contract it does not declare) and the knowledge documents that name it, as questions. What
exists is never overwritten. An agent takes from the library on purpose with `skill_templates` /
`skill_add` (which names the rules that came with it, for the agent to tell the human), `contract_templates` /
`contract_add` and `knowledge_templates` / `knowledge_add`, and switches a skill off with `skill_remove`; a skill's text never tells it to ask the
human to add one or to upload what it can store itself. A test checks that every tool, KPI and contract a library skill names exists.
A skill is changed in the parts given (`skillEdit`, `skill_save` with a key: name, summary, places replaced once each, text appended; never cleared by an edit, a switched-off one stays off unless `active`) and handed over whole in pieces (`skillBodyPage`, `SKILL_BODY`, `skill_get` with `offset`), never cut. Switched off (`skillSetActive`), every timetable entry that runs it pauses with it (`withSkill` on the `schedule.paused` entry), and switching it on brings back only those. A skill is one member's work: given to one (`roleSave`), it leaves the member that had it (`movedTo`); `roleEdit` and `scheduleEdit` change a member or an entry in the parts given. Every skill has a trigger (`src/core/triggers.ts`): schedule, event (raw data arriving from given sources)
or manual. A schedule trigger owns exactly one `managed` timetable entry, kept in step by
`syncSkillSchedule`; never edit a managed entry directly. Event skills are matched to waiting raw data in
the briefing (`waiting`) and on the Data page. The platform never starts an agent, with one exception: a
worker (rule 31), run on credits or on the human's own key, only for the handovers given to it, and only
within what it may spend (credits left, or a budget).
**Nudging.** The platform does knock, where the human set it up: an access may carry a nudge address (a
routine's webhook that starts an AI that is always on, `agentNudgeSet`, human only, public https, its secret
sealed; the AI may propose its own with `timetable_wake` (url and secret, the one wake path; `secretFrom` where it cannot read the secret its app made, so the founder pastes it with the yes; `name` the bot it wakes, which names the approval), refused without a secret unless it says the address has none (`noSecret`; kept so, it shows as "Wake-up unprotected" under AI & access), the secret waiting sealed on the access in
`nudge_offer`, never on the item, and the human's yes sets it in `itemResolve`), and the platform POSTs to it (`core/nudge.ts`: Standard Webhooks for a `whsec_` secret, else a bearer
token) when the human writes a task to that AI or answers its question (`itemCreate`, `itemResolve`, after
commit), when new mail arrives in the mailbox the co-founder sends from (`mailNudge` in `mailArchiveBatch`: the
accesses of the members whose skills handle mailbox mail, else the co-founder's own chosen AI; the count only, at any
hour, since mail comes from outside and its skill says whether it waits, not again until that AI called in since the
last knock about mail), and by fixed rules from the tick (`nudgeTick` on `/api/worker/tick`): again where it did not answer,
then one line to the human (`agent.unanswered`), and a check-in ("how is it going?", `checkinAsk`) where an AI
with open work fell silent (for the co-founder its setting up counts while it does not wait for the yes, `cofounderSetupOpen`), outside the quiet hours. The rules are the library's `nudge_*` values, which come
with the first address as the platform's (actor `system`, listed on the approval before the yes). A nudge names the desk item and how to fetch it; it never carries the item's content,
and the platform thinks nothing while nudging: the AI reads and answers through MCP. A check-in is answered in a
fixed shape (`desk_checkin`, `checkinAnswer`: state, summary, next, what it needs), kept as `checkin.answered`
without being read, acknowledged with a fixed text, and what the AI needs becomes a question on the desk. Every
nudge is journalled with what the address answered. Nothing is nudged from a sandbox or a paused account. Whether an
access is reached is read off, never stored (`nudgeReach`, `accessReach`, `REACH`): its last nudge against when
it last looked in (`agentAt` notes a call of `briefing` or `room_read` in `lookedAt`; `desk_wake_check` only reads, `nudgeAnsweredAt`), shown
under AI & access as a dot and words. An AI that looks in on a schedule calls `desk_wake_check` (`wakeCheck`,
counts only, says whether to fetch the briefing; the co-founder's also counts, as `teamTasksDue`, the tasks due today
or overdue of members with no AI of their own, `mailReadsFor`, that wait on nobody else), and until a nudge is seen to reach it its briefing carries
`wakeUp`: fixed texts per app read off `clientName` (`src/core/wake-setup.ts`), never thought up.
**Asking is scarce.** A question the agent goes on without is asked with `can_wait` (`items.canWait`), shown under
"Needs you" as one that can wait, below the rest, leaves the chip quiet and never makes the founder's turn; draft first and go on with a proposal
as a marked assumption instead of waiting.
**The one-sentence start** (the one way a company begins). While an account has
no brief, the app layout shows the ways in on the Desk (`FirstDayWays`): start with the AI the founder works with
(`DockStart`, one tap picks Grok, ChatGPT or Claude), and the examples (a sandbox, rule 27) as the side way, a link
below (`minor`). There is no way without an AI and no questions to answer. `startSimple` begins `simpleStartBegin`
(human only, `workspaces.shadowSince` and `workspaces.simpleStart`, journalled `start.simple`): the first collection
on offer, a plan whose parts are marked open (`planOpen`), the papers `inventory` and `handoff` as questions and only
`sync_check`; no team, no coach, no consulting. It runs alongside ("First takeover"/"Erste Übernahme" for the founder
and in the AI's texts; ending it never ends keeping in step) with one order in the briefing (`SIMPLE`, under
`runningAlongside`) and the desk's sentence (`simpleSentence`): everything put in and checked, reported, woken
(`SIMPLE_STEPS`: `taken`, one complete `mirror_check` of names, kinds and links or `import_batch` until nothing counted is missing (`importComplete`), shown on the desk by area as
`mirrorInventory`; `reported`, a `work.reported` since the start; `woken`, read off `takeoverReadiness`). `settlingIn`
reads them off the company's state (never a stored tick) and has no steps outside this start. The takeover runs in
one sync agent per installation (`reconcile` refuses another access that reconciled the same place within `RECONCILE.days`, unless it is the same AI connected again and the old access has been quiet since: `sameAiAgain`), "SideOffice Sync" (the desk's sentence per AI: Grok makes that bot itself and only says
where it is, elsewhere the founder makes a project of that name; `syncRole`; with several companies "SideOffice <company> Sync" and a sentence that keeps the others out, rule 43); the other bots of that installation do not
connect: what only one of them knows (the wording of its routines) the sync agent asks it for and puts in itself with
`member`, and until then it waits on that bot (`waiting_bots` in `takeoverReadiness`, `waitingOnBots` in `import_status`),
never counted as off. The desk shows each further bot's progress (`botOnboarding`: a member mirrored from a piece of
kind `bot`; routines word for word, waiting on it, last report; read off, never stored); only a bot in another
installation or on another platform connects through its member's own address, shown on its card. A routine with
`member` is carried by that member through its skill. The first briefing of an access from before "Open my office"
says once that its tool list is out of date (`toolListOutdated`); a task the founder gives on the desk meanwhile is the founder asking; a second AI connected as the
co-founder while none is chosen stands by for the one that connected first (`alongsideLead`, read off the accesses,
`ALONGSIDE_SECOND`, in the briefing, `wakeCheck`, nudges and `takeoverReadiness`), and a member's AI gets
`ALONGSIDE_MEMBER` and its tasks. The desk's view meanwhile is the setup (`desk/Setup.tsx`, "Setup"/"Einrichtung"):
connecting the picked AI (`?ai=`, noticed by itself), one sentence to send (one button to copy, what helps behind
"Not working?"), one bar of two stations (`stationsOf`: taking over, the office) with the pieces confirmed word for
word, the setup as a conversation read off the journal (`setupFeed`: the AI's entries and, per `mirror.checked`, what
it delivered and what the check found) with what is still open at the check (`takeoverReadiness`, `off` by name), and
"Your turn" only for what needs the founder (its wake question a task in fixed words, `setupAsk` "wake",
`messages.setupAsk`). Once all three are done the founder ends it ("Open my office", `shadowEnd`, `shadow.ended`; also
alone under AI & access; offered on the desk as soon as anything is in, with the steps still open, so it never waits on
a step the AI cannot finish; a routine whose prompt belongs to another bot is made, open on purpose, and counts as in
for `importComplete`; `no_backup` never holds it up); no hire follows, and the desk's build-outs (rule 15) offer the rest. Outside running
alongside, wherever something is mirrored, the desk's "Command centre" (`center`) shows one checksum over the mirror
(`mirrorChecksum`, computed from the platform's own hashes), the last checks and "Check sync" (`setupAsk` "sync").
Where a company stands is one function, `startState` (new, alongside, set up); nothing else asks. There is no
empty start and no switching a set-up company into running alongside.
The plan ("Our plan" for the human; stored as the workspace's `mandate` and journalled as `brief.set`) is
the one page both go by and what the agent reads first: what the business is, what the co-founder takes
over, where it wants to be in three years and in twelve months, what counts this quarter, what it deliberately does not do,
what could become dangerous. It begins with its parts marked open (`planOpen`); the co-founder proposes the whole
text (`plan_propose`, `ops.planPropose`, offered by the plan coach and the build-outs) and only the human's
yes sets it (`itemResolve`). There is no separate brief any more. It has a page of its own, `/plan` ("Our plan", first under "Direction"), read first and edited behind a click.
**Building from answers.** `ops.hire` is no longer a way in for a founder: it builds a whole company from answers
and is used by the demo companies (rule 27) and the tests. It turns the answers into the brief, the team and the
skills that fit that kind of business (`standardFor`, `PACK[…].shape`), and a sentence about the customer (`cast`)
into the first customer journey with its template, in the language of the answers; it brings the playbook,
`working_agreement`, `lessons` and `handoff`. `ops.setupOperations` is the one step that brings skills, team,
timetable entries and KPIs together. The papers a demo company shows (`understanding`, `goal`, `concept`,
`findings`, `working_agreement`) it writes as ordinary knowledge entries; nothing measures them as steps.
**Mirroring.** The platform cannot look into the founder's AI, so whatever lives there (bots, routines, pages,
saved procedures, connectors) is mirrored here by the agent, word for word, in the same turn (`MIRROR`, in every
briefing): a bot is a member under its name there, letter for letter, with its instructions as a guideline, a group
of bots there a working group (a room with that name and those members, mirror kind `group`, target `room`), a routine a timetable entry with `runsIn` and
its prompt, a procedure a skill, a connector an account, open work held there a task for that member (or a project
with steps) closed here when it is done there; a page is never a second dashboard (figures become KPIs,
a report a report, a working surface a document with its link). What that AI learns, does through connectors of
its own and is told in a conversation there goes into Knowledge, the journal (with what it acted on as a source
first) and `journal_reason`, so the company could leave that AI and keep everything. Mirroring is a move, done
once, in batches (`import_batch`, `ops.importBatch`: one type per call, up to `IMPORT.items`, each item made through the ordinary functions and checked by `mirrorCheck` in the same call, found again by its id there in `mirrors.external_id`, a skill already here by that name or key taken instead of a second one (`skillAdoptable`; a routine named after a library skill only runs it, its steps and entry kept), a routine a skill with its prompt as steps and a timetable entry that runs it (its `member`, `paused`); an entry made for it before the mirror knew it (by hand or by `timetable_save`) is taken over, never a second beside it: the one entry its wording names by id (its report line), else the one of that bot whose `runsIn` names the routine, else the one of that bot with its title (`entryOfRoutine`), its rhythm and skill then set from there, a figure (`kpi`) a KPI with its value now; at most `MIRROR_CHECK.textChars` per item and `totalChars` per batch, an item over that refused alone with why; `import_status`, `importStatus`: per place and kind imported, missing against the last `totals`, and apart by name truncated, maybeTruncated, cutAtSource, promptMissing, open; a text delivered cut is `truncated`, one of exactly a round length `maybe_truncated`, never in step, `mirrorLooksCut`; one its source only ever gives cut (`truncatedAtSource`) is `cut_at_source`, taken and not open; a routine without a rhythm there (`trigger` event or manual, `sources`, `on`) a skill with that trigger and no entry, switched off with `paused`; a routine with no prompt there at all, by design, is taken as it is (`noPrompt` with its recurrence: its entry says so, nothing open); a routine without a readable prompt is made all the same, with its recurrence its timetable entry marked "Prompt missing", without one a skill saying so, switched off, and stays open as `text_missing` until the prompt comes (imported but `incomplete` in both answers); kpi items of one figure with different `at`, or its `history`, are a measurement series, each value recorded once at its time; a routine's timetable entry counts as checked when its piece points at the skill it runs), no longer a standing duty: every briefing carries `WORK_CONTRACT` (five lines: briefing
in, the work lives here and a routine there only names the skill to run, `work_report` out, the desk for a yes,
`tools_more`; also on AI & access to paste into each further bot or routine, and the first skill document, `work-contract`), and the move's rule (`MIRROR`) as `move` in its place while the start runs alongside, naming only tools of the move profile (`MOVE_TOOLS`; a test reads the move's briefing for any tool it names and is not offered). The skill `sync_check`
comes by itself no more; the agent adds it only where something must stay in the other AI. While active entries still name another AI (`runsIn`) and the last `mirror_reconcile` or `mirror_check` is older than `SYNC.days`, or none, or no active entry runs `sync_check`, the co-founder's briefing carries `syncDue` (`syncState`, `SYNC_DUE_DO`, read off, never stored) and the desk one quiet line; never a gate. What changed there since is put in by the one sync agent of that place as a day's delta (`reconcile`, tool `mirror_reconcile`, journalled `mirror.reconciled`, refused for a second access within `RECONCILE.days`): new and changed through `importBatch`, a piece gone there only proposed for removal (`mirror.remove`, done by the yes in `itemResolve` through `mirrorRemove`; a timetable entry goes by `scheduleRemove`, `schedule.removed` with `before`), and what waited on a bot's text reported `complete`. A `work_report` through
the main access about exactly one member's work (`memberNamed`: its key, its name or one part of the agent's name) is
that member's entry (`by`), with `reportedThrough`. The platform observes two parts itself: a mirrored routine that stops reporting
(`takenOverView` `silentSince`, `SILENT`, by `coveredTimes` like missed runs), marked in the timetable and as a line on the desk; and whether a mirror
is word for word (`mirrorCheck`, tool `mirror_check`, table `mirrors`): the agent delivers each piece as it is
there with its full text and names what it became here, and the platform hashes both sides itself, never taking
a checksum from an AI; one `mirror.checked` entry per check with the checksums, never the texts twice. That the
agent named everything there it cannot prove. A piece gone there leaves the mirror only by `drop`, in a check.
**The move mark.** What is mirrored and taken over word for word may move into the office for good (`mirrorMove`,
tool `mirror_move`, mirror state `moved`, journalled `mirror.moved` with the state before; `back` undoes it,
`mirror.moved_back`): a Notion page that became a document, a database that became a contract (target kind
`contract`). From then on `importBatch` refuses it, `mirrorCheck` leaves it as it is and never counts it gone,
`reconcile` proposes nothing when it is deleted there, and every briefing names it (`movedHere`, `mirrorsMoved`), so
there are never two states of one thing; the answer carries a fixed note for the place left behind
(`messages.movedNotice`), which the agent puts there. The library skill `move_list` (every
collection, manual) walks a list kept elsewhere through it: read whole, a kind of data, `record_save_many`, the count
compared, `mirror_check` with target `contract`, `mirror_move`.
Whether another AI could take over now is `takeoverReadiness` (`READY`): read off the mirror, routines elsewhere
never checked, silent ones, the handover note's age, unreported runs, whether the AI doing the work is woken once
something is mirrored (`not_woken`, from `wakeState`, or a nudge address that answered its last knock, `accessReach`) and a second AI; whether mail comes directly (`mailDirect`, a
mailbox connected) is told beside it, never a gap; a card under AI & access,
and `readyToHandOver` in the briefing of the AI doing the work. Once a second AI is connected, ready also means
rehearsed: the founder alone starts a rehearsal with an AI that is not the one it thinks with (`rehearsalStart`,
journalled `rehearsal.asked`, nudged where it has an address); its briefing then says to read everything, change
nothing and answer once (`rehearsal`, `REHEARSE`) with `desk_rehearsal` (`rehearsalAnswer`: what it would do
tomorrow, what is missing, what is unclear, kept as `rehearsal.answered` with the count of entries that access wrote
meanwhile). What it missed goes to the AI doing the work (`rehearsal_missing`), and only a rehearsal within
`REHEARSAL.freshDays` with nothing missing closes it; the platform never judges the answer, and the start does not
wait on it. Since 2026-12-21 two more gaps count: `only_there` (connectors `missing_here`, told apart from `off`: connected there, lost with that account, and only the founder can connect them again) and `sync_lag` (a place whose routines run there, `runsIn`, without any comparison (`lastComparison`) for more than `READY.lagHours`), and `rebuilding` while a new account is set up (below).
**Readiness over time.** The tick (`/api/worker/tick`, `readinessTick`) measures every company with a mirror (`readinessWorkspaces`) through `readinessMeasure`, which journals `readiness.changed` (ready, the gap keys and counts, `before`) only when ready or the set of gap keys changed; nothing is stored beside the journal. `readinessHistory` reads those entries back for `READINESS_HISTORY.days`: the stretches, one cell per day with its ready share (null where nothing was measured), the share of all measured time, since when the latest state holds and when it was last ready. Since 2026-12-21 neither the desk nor AI & access shows it as a verdict: a change of gaps or their counts is journalled, so the latest entry is what is open as of the last measurement, and the status of the AI reads it from there (below).
**The sync backlog** (the promise of switching an account, `SYNC_PROMISE`). How far the office lags behind the AI it mirrors is time, not a verdict: `syncBacklog` reads the minutes since `cleanAt`, the last sync after which nothing was open (`takeoverReadiness.syncedAt`, the oldest sync of a place whose routines run there, else the latest of any, with `unsynced` = pieces off plus pieces not set up again in a new account at 0); a sync that leaves pieces open does not move it; services connected only there (`onlyThere`) are told beside it, never part of it. The tick journals each clean moment once (`syncMeasure`, `sync.clean` with the clean time before it), and `syncHistory` reads them back for `SYNC_PROMISE.days` as a saw-tooth (grows with the clock, drops at a clean sync) with the share of the time within `SYNC_PROMISE.minutes`, and as `buckets` of `SYNC_PROMISE.bucketHours` with the share of each within the promise; measured from the first comparison, so the time before the first clean sync counts as past the promise (null only before anything was compared). The desk reads it as the tick measured it last (`syncBacklog` with `measured`: the latest `readiness.changed` and `sync.clean` entries and the latest comparison; never `takeoverReadiness` live, which is too heavy for every click on the desk) and shows it as a ring around the presence dot of the main AI (`SyncRing`: closed when everything is kept, opening with the minutes, warning colour past the promise), with a hover card (`SyncHover`: what is left of the promise, the backlog, what is open, the last comparison). Its dialog is the one place of the AI's status ("System status" under AI & access links to it, `/desk#status`): the backlog now, the bars of the last days, the share, "sync now" (`setupAsk` sync), what is still open from the latest measurement, with the first `GAP_NAMES` of its pieces by kind and name (`readiness.changed` keeps them, and a change of them is a change; `gapNames` also reads the older `names`), with whose it is to close (the gaps except a second AI, a rehearsal and `sync_lag`; `only_there` is the founder's), whether mail comes directly, and the founder's "changed the account" form (`mirrorPlaces`). Under AI & access stay only running alongside and the rehearsal with a second AI. To keep the promise, `sync_check` runs every hour round the clock (the delta; everything on Fridays; an empty `mirror_reconcile` records a comparison with nothing changed), and `syncDue` (routines run elsewhere, no comparison within the promise, backlog past it or never clean) makes the wake check say `syncBehind` and puts `syncBehind` (`SYNC_BEHIND_DO`) in the briefing of the AI doing the work.

**Gone there, and kept out.** A comparison is a check or a reconcile the AI made (`lastComparison`: `mirror.checked`, `mirror.reconciled`); what the founder does to the mirror (kept out, removed, taken back) compares nothing and never counts as one, for the backlog, its history, `syncDue` or the time a place was last compared. A piece deleted there, or switched off or replaced there for good (a bot deactivated, a routine taken over by another), is reported as `deleted` to `mirror_reconcile`, becomes `gone_there` with a removal proposal on the desk, and is its own gap (`gone_there`, the founder's, like `only_there`): it is never part of `unsynced`, so it holds up nothing. What runs there and is none of the office's business the founder keeps out on purpose (`mirrorIgnore`, human only, from the dialog of the main AI next to the open pieces): what it became here goes as on removal (`mirrorTargetRemove`; for a bot also its member here), the piece stays in the mirror as `ignored` (journalled `mirror.ignored` with its state before), is refused by `importBatch`, left as it is by `mirrorCheck` and `reconcile`, named under `ignored` in `import_status`, and counts as neither open nor missing; `mirrorIgnored` lists them for the dialog, the sync's own pieces are never kept out (`mirrorSyncPieces`: the routine `sync_check` by its skill or the entry that runs it, the member that carries it, matched by its name, and every routine of that member, its wake-up; `mirrorIgnore` refuses them and the dialog shows "part of the sync" instead of the button), and `mirrorUnignore` takes one back (`missing_here`, so the next sync brings it in). The ignore and its undo measure readiness and the sync again at once, so the desk shows it.

**The sync keeps itself going.** The AI does not come by itself; it comes when woken and does that wake's work. So the platform keeps the sync alive at every `readinessTick` (`syncKeep`, after `syncMeasure`): an active entry that runs the sync (its skill is one of the sync keys) here, not there, and runs less often than every three hours (or on the hourly rhythm the office itself set before the promise was three hours) is set to `SYNC_RHYTHM` (`scheduleSave`, journalled with its rhythm before; a founder's rhythm of one to three hours round the clock is kept, a window of a few hours is not); while `syncDue`, every wake to the main AI (no `roleKey`) carries `nudgeSyncToo`; once nothing was compared for `SYNC_KEEP.wakeAfterMinutes` (before the promise runs out, as `syncDue` would read it that much later) and no `sync.due` wake went out for `SYNC_KEEP.nudgeEveryMinutes`, the main AI gets one of its own (event `sync.due`, forced past the coalescing gap and the quiet hours, with the minutes since the last comparison as `count` and the pieces still open by name as `open`); and once nothing was compared for `SYNC_KEEP.founderAfterHours`, the founder gets one info item on the desk (`syncStalled`, journalled `sync.stalled`), once per stall: a new comparison starts the count again. The promise is three hours (`SYNC_PROMISE.minutes` 180, bars of `bucketHours` 3): what it keeps is what was made in the AI's own app, which changes now and then; the company's own work is in the office anyway. Where a piece differs, `mirrorCheck` keeps the first line where there and here part on its row (`mirrors.difference`, null otherwise); `syncOpenPieces` names the open pieces (not the founder's connectors only there, at most `SYNC_OPEN_MAX`) with it, for `syncDue` (`pieces`, in the briefing's `syncBehind`), the `sync.due` wake and the support diagnosis (`diag=sync`, "Where it differs").
**A new account of the same AI.** When the AI things were mirrored from moves to a new account (a new Grok account after the old one is gone), the founder says so under AI & access (`aiAccountChange`, human only, journalled `cofounder.account_changed` with the old primary as `before`): the new access becomes the primary (`cofounderSwitch`), the old accesses named are revoked (`revokeAgentToken`), and the connectors of that place become one desk task for the founder, since only they can sign in. What has to be set up again is `REBUILD.kinds` (bot, group, routine, procedure, connector); the rest lives here. `rebuildState` reads off that entry and the mirror whether each such piece was found again by a check since (`in_step`, `present` or `cut_at_source`, checked after the change); never stored. Meanwhile a complete `mirror_check` keeps a piece still to be set up as it is (`notYetRebuilt`) instead of `gone_there`, and `reconcile` refuses to propose its removal. The new access's briefing carries `rebuild` (`REBUILD_DO`, counts, the open pieces), and `mirror_rebuild` (`mirrorRebuildList`, read-only) hands every piece over word for word from what is kept here, with a routine's rhythm and member, at any time and with `rebuilt` while it runs. `cofounderTakeOver` no longer counts routines whose `runsIn` names the same app as the new access's own when the switch came from an access of that app or from an account change.
