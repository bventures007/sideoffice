# Rule 15: Navigation shows the day; the rest waits in the Archive.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

15. **Navigation shows the day; the rest waits in the Archive.** The people this is for are not technical, so the
sidebar holds what a founder needs every day and nothing more. Today ("Heute"; once "Work") is what the human does every day, what is alive first and what one looks up after it: Desk, Office, Timetable, the mail archive (`/mail`, fixed and never an app, also before a mailbox is connected: then it says how), Tasks, Contacts, then the apps the workspace added, because the founder comes to see whether something needs them and what happens, and what waits on them in Tasks already stands on the desk (the
Timetable (`/schedule`: opens in three days with every member shown until the person picks a view, `timetable_view_picked`, written only by a pick; where today is shown with its hours, a line stands at the time it is now, by the company's clock, `clockIn`), Office (`/workplace`: the team at work as an org chart (`OrgChart`, `teamTree`: one card says one thing, the main AI and the member that is it are one card, members not placed stand apart, an indented list on a small screen) once anyone is placed, or as tiles, the person's pick kept per device (`OFFICE_VIEW`); before that only the tiles; then Rooms (`/rooms`) as its tab, `OfficeTabs`; rooms have no entry of their own; the Pulse is the desk's tab `?v=pulse` (`PulsePanel`, `/workplace/pulse` only redirects), `companyPulse`: what the AI does now with its steps coming in, or when it comes next and what came out last, today's runs (a time nobody carries waiting for an AI, not missed; `occurrenceStanding` is the one reading of a time's state, its grace (`due`) and why it was missed, shared with the calendar on `/schedule`, where the entry that runs the sync also says how it stands, `syncStanding`, and a run of it without a report names the comparison that came in, `comparedAt`), the week; a run watched again with `companyPulseRun`; read off the timetable, its runs, the accesses and the journal, never stored), Contacts, then the apps the workspace added). Direction ("Richtung"; once "Where we are going")
is what the company wants and how far it came (Our plan (`/plan`), Goals (`/projects`, the page of projects), Figures ("Kennzahlen"; the KPIs), Journey (whom it serves, step by step, and
where each figure should stand), Budget, Sparring). Below a line and without a group name stand the Archive (`/archive`) and Settings; there is no group "How we work" any more. The pages
the tool needs more than the founder does are marked `deep` in the sidebar and wait in the Archive, one row each
with the count that says whether a look is worth it (`archiveCounts`): Documents, Files, Lists (`/books`, the objects
of every contract; once an app, now here because the AI makes them whether or not anyone switched anything on), Journal (what
came of the work) and Knowledge, Rules, Skills ("Fähigkeiten"), Team (who, from stage 3), Accounts (how the co-founder works); on one of them the Archive is
marked as the page one is on. The Archive stands in the sidebar from stage 1. The sidebar's foot holds no line on who is at work; the bar along the top of every page while an AI is at work is only for running alongside. A person may have every page in the sidebar instead (Profile, the cookie `NAV_ALL`,
per device); then the Archive entry goes. Search finds every page either way, and documents and files also stand
where they belong. An app the workspace added stands under Today; the store
where apps are found, added and removed is the tab Apps of Settings (`/apps`). Setup is one link,
Settings, a page of tabs (`src/components/SettingsTabs.tsx`): Company (`/settings`: name, time zone, package,
backup, deleting the company), AI & access (`/connect`, for the human "KI & Zugänge"; the code and the agent
still say Connections), Channels (`/channels`: WhatsApp and the co-founder's own email), Sources, Contracts, Apps. The
account menu holds only what concerns the person: the profile (`/profile`: who is signed in, appearance, the
sidebar's pages, language, shortcuts), help and signing out. A new page a founder needs every day goes into the
sidebar; one that is mainly for the co-founder or for looking things up is `deep` and gets its row in the
Archive. A new page goes where
its purpose puts it (`src/components/Sidebar.tsx`). Before adding a page, ask whether its content
changes anything; a page of settings that change nothing is removed.

**The desk is the one place where the human and the co-founder meet** (the one page wider than `max-w-3xl`); there is no inbox beside it.
**It opens on the overview** (`today`, `desk/Today.tsx`, read by `deskToday`; not while the setup is the desk's own view), which shows the four things the landing page promises
and nothing else: what hangs on the founder, the heartbeat, the day's calendar and the journal. Everything that waits stands on one tray (`founderWaiting`'s things: questions, handovers by hand,
tasks that wait on the founder), the longest standing first, the first three large and the rest as rows, each answered right there; those the AI goes on without are only named under "Can wait". A yes in one tap is offered only
for a plain approval with no change of the setup, file or document behind it; every other opens in full in a dialog, the same content as its card under "Decide". The heartbeat is the team's chart: the main AI, and under it a column for each member
right below it with everybody under that member folded in (`teamTree`). An agent is said to stand still, with a flat red line, only when it asked something that cannot wait and did nothing since;
red is used for nothing else there. The calendar hangs under the same columns: what is done is filled with its result, what runs has an edge, what comes is only its name; the main AI's own runs get a last column. A click on an entry never leads away: it opens a dialog to read only (`EntryView`: who, when, how it stands, the whole report or why there is none, what it is for), and buttons there lead to the run's steps and to the entry opened for changing in the timetable (`/schedule?o=`); a question standing in the day opens in full to be answered. The journal line says entries are sealed and leads to the check; it never claims a check that did not run.
Between the tray and the heartbeat stand the figures the founder marked (`kpis.onDesk`, the star on the page Figures and in every figure's dialog), as the same tiles as on an agent's desk (`figureTile`, `FigureTiles`: value against the one before, small line, target or the sign that it is missing, the day it was measured and how often it is fetched, the curve and the way to have that changed behind a click); none marked, only the quiet "+ Figure". Goals, mail and ideas do not stand on the overview; no further block goes there.
**The conversation and the lists** are the other views (`?v=`), a dashboard that fits one screen of a monitor without scrolling, with the overview as their first tab: a
header line, then two parts that each scroll by themselves (the figures the founder chose stand as one list at the head of the narrower one, with the period above them; none chosen, none shown). The wide middle is
the conversation in the shape of a messenger with the field to write below it; chips above it switch the
same place to a list (`?v=`; every tab reads the whole page again, so the desk's reads start as early as they can and wait on each other only where one needs another, the tabs are prefetched in full (`prefetch`), so a click shows them at once (as fresh as the prefetch, a few minutes at most), and a tab not yet prefetched shows its underline at once, pulsing, until the page is there (`TabPending`, `useLinkStatus`); as tabs with a sign like the phone app's: "Decide" (`need`, the count on it, built like "Tasks": a small heading, the same cards, and when empty one quiet card with a check (`EmptyCard`, the same on Tasks)), "Pulse" (`pulse`, `PulsePanel`, not while the start runs alongside; on top every agent's heartbeat (`pulseLanes`, drawn by `PulseLanes` `full`: since the evening before or since midnight, `?pr=today`; a lane per team member (the writer read as `memberFeed` reads it: the `by` ref, `details.bot`, the member's access, else the co-founder `COFOUNDER_KEY`; named and coloured by the member's place on the team, the co-founder ink, at most `PULSE_LANES.members`), per agent (access) only in a company without a team; no switch for the lanes; every journal step a beat in a heart monitor's shape (P, a sharp spike, T; taller the more it holds, beats closer than `BEAT.merge` of the width one), no paper grid but faint hour lines at the ticks, a green beating dot at "now" while the lane wrote within `PULSE_LANES.liveMinutes` (`live`), its pulse on the right: steps within `PULSE_LANES.rateMinutes` (`hour`, "quiet" at none) over the steps of the range; questions put to the human red where they were put, a run's last result under its lane, grey once answered (no lines across for the human's answers: the founder found them saying nothing); no week bars below any more), only there on the web: the founder took the side line and the strip over "Decide" out again, so the desk stays calm (a question's card still has its anchor `#item-<id>`); read only, nothing stored for it; under the day's numbers the newest lines of the one live ticker, `LiveTicker` with `liveRows`, the same as Journal › Live: rendered first by the page, then asking `/api/live` for only what came since, never reading the desk again for it), "Conversation" (`talk`) and "Tasks" (`mine`: the founder's tasks with the AI, then what a worker is on or is being checked, "Handed out"; old `?v=out` links land there), the field to write below each, the ideas a small card on the side ("I have 4 ideas", the first with "Do it", "All" opening `?v=grow`) and the command centre a tab of the Office, `/workplace/sync`, with one quiet line on the desk while pieces differ): during the one-sentence start, "Setup" (`start`, a companion and never a gate: the
default throughout, since what the AI puts in is what there is to watch, and every page stays open meanwhile; `desk/Setup.tsx`: one bar of two stations (`stationsOf`: take
over, the office) with one number (the pieces confirmed word for word, else the steps done), the setup as a conversation (`setupFeed`) and "Your turn" only when something is the human's; meanwhile the
start cards, the choice of figures and their period wait, the side shows only what it did last and the header names
the station; it all goes once every step is done), "Needs you" (open questions as cards, each saying whether it is an approval
or a question, answered right on the card; an approval has a third answer, "Change" (`itemResolve` with `change`: declined with the founder's words, nothing run, and a task "Change and ask again" to whoever asked); only the founder's decisions, the handovers only they carry and the tasks that wait on them (`founderTasks`), never a
missed run or other tidying up; counted once by `founderWaiting`, which the headline, the chip and the sidebar's
foot all read, saying "need you" and how many can wait; an AI takes back its own question that settled with
`desk_withdraw`, `itemWithdraw`, journalled `inbox.withdrawn`) and "With your co-founder" (what the human asked: the open ones first, each to be taken back or closed
by the human, then what is closed) and "Handed out" (`out`: the handovers of members that work by hand,
rule 31, as the same cards: with the human, being checked, then what came of them this week with the
verdict, `handoversClosed`). A handover still with the human is under "Needs you" as well. "Ideas" (`grow`, once "Build out",
German "Ideen") offers, once the company is set up, what would make the co-founder better and is missing (`buildOuts`: read off what is there, never stored;
a team, the journey, the plan's open parts, figures and paths, a total budget, a mailbox, the AI doing the work woken (`aiWoken`: its nudge address answered, or a rhythm of its own it reported),
the weekly review, the skills `skillSuggestions` names), at most `BUILD_OUT.shown` cards, each said in the AI's first person as what it would take over (`buildOut.offer`), with its ways: "Do it" first
(a task in fixed words, `buildOutTask`, `messages.buildOut`, or one click where nothing is to decide, `buildOutDo`), a coach, or the page where the founder does it (`buildOut.go`); "not now" (`buildOutDismiss`,
`buildout.dismissed`) hides one for `BUILD_OUT.dismissDays`; the cross on the side's card (`buildOutsRest`, `buildout.rested`, naming every idea known by then) puts all of them away: a quiet line stays as the way there and the briefing says to offer none unasked (`BUILD_OUT_REST_HOW`), until an idea comes that was not known (`fresh`, shown first) or `dismissDays` are over, from the second time on only for a new one (`resting`); they come quick wins first (`BUILD_OUT_KEYS`: mailbox, being woken, weekly review, a tool for the cupboard (rule 38, only where this server offers it, from stage 1 and counted towards no stage, `BUILD_OUT_UNCOUNTED`), budget, plan, then team, skills, journey, figures), and little reported lately (`quiet`) puts team and skills
right behind those three; only those of the company's stage are offered, with a line on the stage and how many of its cards are done; the co-founder's briefing carries the same list (`buildOuts`, `BUILD_OUT_HOW`). Never a gate.
**Only what has something behind it is shown.** A chip appears once something is in it (the conversation always,
the command centre only once set up). **The stage shows what has something to say** (`companyStage`, `STAGE`, read
off, never stored): 1, the work, for watching (running alongside and the first days: the pages of Today, the Archive and Settings
only, no "Direction", no Team, no apps the founder has not switched on (one switched on always stands, `appsShown`), and on the desk no figures, no command centre
and no projects tab; the build-outs mailbox, being woken and weekly review come at once, the rest stands greyed with when it comes and what is done stays ticked off, `buildOuts` `steps`); 2, routine, once work was reported on `STAGE.routineDays` days since the start or a build-out of stage 1 is done (a mailbox connected, the weekly review switched on; `stageCheck` in `mailboxConnected` and `skillAdd`) (projects and
KPIs, the desk's figures); 3, steering, once a run of the weekly review was
reported (plan, journey, budget, Team, the apps, the rest of the build-outs,
`STAGE_BUILD_OUTS`). A stage reached is
journalled once by `stageCheck` (`stage.reached`, a fixed text, after `runFinish`, `workReport` and `shadowEnd`) and
never taken back. The founder may unlock every stage under Profile (`stageUnlock`, `stage.unlocked`/`stage.locked`).
Only a company of the one-sentence start is staged; one built by `hire`, a demo company and a sandbox stand at 3, and
a sandbox is shown in a stage only for a demo (`/demo?stage=`, cookie `STAGE_VIEW`, never honoured in a real company).
Before stage 3 a card at the foot of the sidebar shows the stage, what comes next and how far the company is towards it, and opens the sandbox; folded by the founder it is one line that opens it, whole again by itself only when its progress moved (`stageCard`, `stageProgressKey`, `stageCardSeen`, journalled `stagecard.seen`), and hidden altogether under Profile (`stageCardHide`, `stagecard.hidden`/`stagecard.shown`), per account, never per device. A page's stage is on its sidebar
entry (`stage`, `navShown` in `src/components/nav-shown.ts`, the deep pages in the Archive unless `NAV_ALL`); search
finds every page whatever the stage. Never add an empty placeholder ("your figures will appear here") or a tour: what
is empty is not shown.
A list is never mixed into the conversation: while something waits, the chip carries the count, and
nothing in the conversation repeats it. The narrower right part holds the co-founder (name, presence
dot, the card behind a click) and below it two tabs (`?s=`): what the two work on (the projects) and
what it did last (a log of its journal entries, without the saving of single objects). Keep it compact: a new part must not make the page scroll.
In detail: one sentence on how things stand (`desk.headline`:
what needs the human, figures off target, late steps); the figures the human chose (`kpis.onDesk`,
`ops.kpiSetDesk`, at most `DESK_KPIS`; chosen with one click in the quick choice on the desk itself,
`ops.deskKpiChoices`, which also offers the library's figures and adds one on the way) as lines of one list at the head of the side with the change against the period before and the chart
behind a click; the projects under way, what comes next (a project with no step done yet) and what was
finished this week; what waits for the human, pinned and answered right there; then the conversation by
day, newest at the bottom, the human's tasks on the right with their state (sent, picked up, done; picked up is `items.seenAt`, set by `itemsDelivered` when the briefing, `desk_list` or `desk_task_get` hands the item to the AI it is for, never guessed from activity; while the founder's word waits, the side says whether the office knocked at the wake-up address, when, and what came back, or that none is set up) and the
co-founder on the left. Its name carries a dot that says whether it is there (`ops.cofounderPresence`,
read off `agent_tokens.lastUsedAt`: green within a day, orange longer ago, red never) and opens its
card, in the manner of a contact: how to reach it (desk, WhatsApp, email, each with what is still to
set up), the last things it did, which AI it thinks with. `ops.deskBoard` is the one function
that gathers figures, projects and the day's work; it counts and reads, and the platform still writes no
sentence of its own (the day's line is a count of the co-founder's journal entries). The count in the
navigation hangs on the Desk. Tools that put something there or read it are `desk_*`; `desk_list` hands every item short, with the total, the open ones in the order to work them off (`deskWorkOrder`: what cannot wait first, the oldest first), a page at a time, and one item whole by its `id`; `/inbox` only
redirects. Journal entries about these items keep the type `inbox.*`, because the journal is never
rewritten and experience is read by type. Do not split the page again by direction, and do not add a
second dashboard: a new thing to see at a glance goes into one of these parts.

**Every other desk is built the same way** (`src/components/WorkDesk.tsx`: `DeskFrame`, `DeskStatus`, `FigureTiles`,
`DeskChips`, `DeskFilters`, `DeskFeed`, `DeskBox`), so the founder finds the same thing in the same place on any of
them: who and whether there with one sentence, at most four figures, the conversation in the wide middle (newest at
the bottom, chips switching the same place to what it needs from the founder, its tasks, what it handed on and the founder's chats with it (rule 2), the
field to give it a task below), and on the side its appointments, its projects with what it waits on, and what it
has, closed. A task on it, and in a room (its list, the line it came from, what is pinned, its dates), opens in place, with what the page Tasks shows of it (`TaskDetail`, one component for all; its history
once asked for, `?t=`, in a room `?task=`; the rooms shown on Goals and on a contact's page do the same, `lineTasks`), never by leading away to Tasks. A member's desk (`Member.tsx`) reads `memberView` and `memberFeed`; it shows this
one member only, without the rail of rooms and others that stands beside a room (rule 37), because the founder comes to
see what this one does; "← Office" at the top left leads back, on every screen, and on a wide screen it
fills the screen's height (`DeskFrame` and `DeskFeed` with `fill`) so the conversation has the room; a part with
nothing in it (no figures) is not shown. The conversation is read off the journal, never stored: an entry written through a member's access carries the
key `by` (stamped by `journalWrite` from `ctx.roleKey`), and what others said to it carries it as `role` (tasks
given to it and their answers, room lines naming it); each line says its kind (`FEED_KINDS`), with whom and why.
A member's figures are those its skills and its projects should move, its projects those of its tasks and those its
entries named lately (`projectsTouched`). The parts take lines and figures as props and hold no data; a room's desk is built from them too (rule 37),
and a working group can be; the founder's desk keeps its own form for now.
