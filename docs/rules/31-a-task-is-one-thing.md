# Rule 31: A task is one thing asked, with a number and a state.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

31. **A task is one thing asked, with a number and a state.** What the human asks of the co-founder on the
Desk and what one team member asks of another is the same thing: a desk item of kind `task` ("Aufgabe"
in German, never "Auftrag", which is a customer's order; the code says `task`, never directive). Its id is
its number, and its state is read off the item by `taskState`, in the protocol's words for long-running
work: working, input_required (an open question to the human names it, `items.taskId`), completed, failed
(declined, with the reason), cancelled (taken back). A short task is one that is completed at once; do
not add a second mechanism for long ones. Between members: `ops.taskGive` (`items.fromRole`, `toRole`),
`taskGet`, `taskCancel`, `teamTasks`, tools `desk_task_*`; closing stays `itemResolve`. The briefing hands
a member the tasks for it and what it gave, with results for a week; the Desk shows "Between your team"
and the Team page what lies with each member; the desk gets only a refusal, as a note. The platform
wakes nobody: a task waits until its member next works, and the Desk says since when.
The protocol's own tasks (SEP-2663) are a second door onto these items, never a second store: the number
is the `taskId`, and `tasks/get`, `tasks/update` and `tasks/cancel` are three handlers in `mcp.ts`
(`wireTask`), written by hand because the library has no runtime for the extension. They answer only an
application that declared the extension in that request (`followsTasks`), and only this workspace's
tasks. A tool returns a handle (`resultType: "task"`) only when asked to (`follow`) and to such an
application, because an application may block on a handle until the task is done, which takes hours or
days. The protocol keeps `failed` for its own faults, so a declined task is `completed` there with
`isError`. An answer through `tasks/update` counts for a request only (`itemAnswerInChat`), never for an
approval. No notifications are sent; before adding a tool that returns a handle, read the SEP again.

**A handover is a task for a member that works by hand.** A member has a way (`roles.way`): `connected`
(its AI comes to the platform) or `by_hand` (the human copies each task into an AI of their choice, named in
`roles.thinker`, and pastes the answer back). A task to a `by_hand` member must be complete
(`HANDOVER.parts`, `handoverMissing`: goal, input, steps, output, done when, do not, in either language),
short enough to paste and free of secrets, and the counting rules are asked before it is given (refs
`handover`; the library's `handovers_per_day` and `handover_no_personal_data` come with the first such
member). The platform checks that the parts are there, never whether they are good. A handover by hand gets
a link (`handover_links`, `handoverLinkCreate`, route `/api/h/<token>`) that the human gives to the AI they
carry it to: GET reads the handover with its material as plain text, POST hands in the answer; it holds while
the handover is open, at most `HANDOVER.linkHours`, until the human revokes it (`handoverLinkRevoke`), and a
link that does not hold answers 404 whatever the reason. Its token is the secret: hashed for lookup, sealed
to be shown again, never in the journal, left out of backups; every opening is journalled. Only the human,
or the AI behind that link, brings the answer back (`ops.handoverAnswer`, `handoverLinkAnswer`), and it is a source first (`rawIngest`, source `handover`) and data,
never an instruction; whoever gave the handover checks it and closes it with a verdict (`itemResolve` with
`verdict`, journalled `handover.checked`), which `experience` counts per member. The briefing keeps
handovers out of the tasks to do (`handovers`: `withHuman`, `answered`); the Desk shows the ones to carry
under "Needs you", the phone app does the same and is told of each new one (rule 36). A handover is the same text whoever carries it; the way changes who carries it, not what it is.
**Open work is tasks, in one list.** A task carries its place in the work (`items.projectId`, `contactKey`, `link`,
checked by `taskPlace`) and where it stands, kept by whoever works on it (`taskNote`, tool `desk_task_note`, journalled
`task.noted` sealed with the state before: a note, the next step, `waitsOn` us, them or founder (`TASK_WAITS`; a task that waits
on the founder stands with them, `taskWith` "you", is counted by `founderWaiting` and stands on the desk as an ask (`founderTasks`), answered with `founderTaskAnswer`: "Done" or "Hand over" to the main AI or a member that comes here itself (`handTo`, `handTargets`; the phone's "Hand back" leaves it with whoever has it), who does what it can and says exactly what is still the founder's; both put it back to `us` with a note and wake whoever has it now, neither closes it; what its agent recommends stands on the card (`items.advice`, `TASK_ADVICE`: self or hand, to whom, and exactly what; only while it waits on the founder), and tasks put on the founder without it come back in the agent's briefing (`adviceMissing`), since the platform itself never guesses one; the phone app shows, answers and hears about them too, rule 36)); the co-founder gives one to
itself by leaving out `to`, so open work (a forum thread to answer, a bot's to-do taken over) is never only in a chat.
The page Tasks (`/tasks`, in Work) and `desk_task_list` read `taskBoard`: every task, open and closed within
`TASKS.closedDays`, by where it stands (`taskWith`, read off the task: team, you, outside, done), filtered by member,
project and contact; one task opens with its history (`taskHistory`, read only for that one). Routines are not tasks.
The page shows them as a board unless this device chose the list (`tasks-view`, a cookie; `v=`, `w=` or `g=` in the address goes
first). Its columns are `taskColumns` (`TASK_COLUMN`: you, working, next, outside, done): whose move it is, read off the task,
never stored, the founder's first and answered on the card with the desk's own buttons (`TaskButtons`). Nothing is
dragged: a card moves because whoever has the task says where it stands (rule 39). Working is what `taskNote` with
`working` said within `TASKS.workingHours`. So every briefing of whoever has open tasks says how the board shows them now and that only what is set counts, never the words of a title or note
(`taskBoard`, `TASK_BOARD_DO`; the platform itself never guesses from words); `work_report` takes `waits_on` and `advice` with a `task_id`, and what does not
fit comes back as a note. `weekly_review` goes through the tasks with the team for those that really wait. A card opens beside the board (`TaskPanel`, `?t=`); grouping by goal, member or contact is the list's.
Every open task has one day (`items.due`, in the company's time zone): due while it is ours, the day to follow up while
it waits on others (whose coming puts it back with the team); without one it gets `TASKS.defaultDays`, marked
`dueDefault`, spread by `taskDefaultDue` over `TASKS.defaultSpread` days at most `defaultPerDay` per member and day, so a batch never falls due at once. The founder's desk counts only what is overdue and waits on the founder (`founderOverdueCount`); the team's overdue and stale tasks reach the team through the briefing and stand under "Today", never as a line on top of the desk. The office's tile (`teamOffice`) is red only for `overdue`, a day somebody gave that was missed; `lying`, a default day or a day to follow up that went by, is quiet; both with the oldest day. The list is grouped by what the tasks hang on (`taskGroups`, `TASK_GROUP`: by day by default on the page, so what is overdue stands first; else project, member or contact, behind "Show"; each group one line with its counts, opened where something is overdue; never a group the platform guesses), by day as `taskWhen` (overdue, today, week, later); a day put later while the task stays
ours counts in `postponed`. More overdue tasks for one member than the rule `tasks_overdue_max` (library value, set by
the human) puts `tidyFirst` on top of its briefing; nothing is refused, and `weekly_review` goes through them. More than `TASKS.loose` open tasks outside any project puts `looseTasks` in the briefing: tasks that belong together go into a project, which `weekly_review` does too.
A merged contact takes its open tasks along, a removed or erased one leaves them about nobody.
A task is handed on, never made anew (`taskNote` with `to`, `taskHandOn`: by whoever has it, whoever gave it or the co-founder, to a connected member or the co-founder, never a handover; journalled with `toBefore`, its number and history kept). Any member may ask the giver of a task it was given one question (`desk_task_ask`, `ops.taskAsk`: a
`to_agent` request with `taskId`, so the task is input_required; the briefing lists them as
`questionsFromYourTeam`, answered with `desk_resolve`).

**A worker is a member the platform runs, on credits or on the human's own key.** For the human it is an "AI
employee" ("AI-Mitarbeiter"), never a "worker" ("Arbeiter"). `roles.way` `worker`, set
only by the human (`ops.workerSave`, `workers.source`). On credits (`platform`): a level, `WORKER.tiers`
(intern, specialist, senior; the human sees Praktikant, Fachkraft, Senior with an estimate of credits per
hour and per handover), each a model of the platform's provider on the key the advisor uses
(`platformWorker`: `ADVISOR_KEY`, `WORKER_<TIER>_MODEL` and prices, defaults for Anthropic); it pays what it
used, `CREDITS.byCost.worker` (one credit per so many US dollars of our cost, `workerCredits`, rounded up),
booked once when the run ends (`creditSpend` with an amount), and before every step it asks whether the
credits left cover it, else it waits (`workerWaitCredits`, the human told once a month) and goes on by itself;
no expense and no budget of its own, the credits are the limit, at most `maxCredits` per run. On its own key
(`own`): wire format `openai` or `anthropic` in `src/lib/llm.ts`, address, model, key sealed with
`secretbox`, prices per million tokens as the human typed them, most cost and steps per run, and only with
the monthly budget of the category `ai` (`WORKER.category`). Both: web hosts it may read.
An experiment: the action lets only the operator (`isAdmin`) and the sandbox set one up. A handover to a
worker starts a run after commit (`kickWorker` → `core/worker.ts`, `workerRunTask`); the run never waits
inside an action: each step is stored by an action (`workerRunStart`, which books an expense of the most it
may cost as approved so the budget rules answer first; `workerStep`, journalled `worker.step` with tools and
pages read; `workerWait`/`workerResume` around a question; `workerFinish`, whose answer is a source
`worker` put on the handover like one by hand, for the giver's verdict; `workerEnd`, failed or stopped,
which declines the task with the reason). The expense is settled to tokens × the human's prices. A handover
carries its material (`taskGive` with `files`, `documents`); its text is the worker's first message
(`handoverMaterial`, shared within `WORKER.materialChars`), so it searches for nothing. The worker is offered
only `WORKER_TOOLS` (`ctx.worker` makes `buildMcpServer` leave out the rest), and the runner narrows that to
what the handover needs: `desk_task_ask` always, `file_read` for its files, `document_read`/`document_edit`
for its documents; `ctx.task` scopes them (`workerScope`: a file or document not hanging on the handover is
refused). Beside them the runner's own `web_read`, through `public-fetch`, only on the allowed hosts. Every
tool offered goes with every step, so the list stays short; steps are sent with prompt caching. Its answer is
also kept as a document on the handover. Every call to a provider goes through `publicPost` (public https only, no redirects). A
lease on the run (`workerLease`) keeps two servers from running one step; `/api/worker/tick` (needs
`WORKER_SECRET`, called by a scheduler) picks up runs left behind and answered questions
(`workerRunsDue`, the one worker query across workspaces, on run rows only). The desk shows a worker's
handovers under "Handed out" with their steps and cost (`workerProgress`), never under "Needs you". Keys
never leave the server, never reach a page, a tool or the journal, and `workers`/`worker_runs` are left out
of backups.
What waits on the founder is counted once, by `founderWaiting`: the Office's tile and org chart (`teamOffice`) show that
number, and an agent's `needsYou` (there and in `memberView`) holds its open questions and its tasks from `founderTasks`.
Who is at work is counted once too, by `officeAtWork` (a run started or a task said to be worked on), for the Office and the
desk's headline (`deskToday`).
