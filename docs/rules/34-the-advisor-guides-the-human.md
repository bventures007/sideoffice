# Rule 34: The advisor guides the human through the platform; it is not a second co-founder.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

34. **The advisor guides the human through the platform; it is not a second co-founder.** A panel beside every
page (`src/components/Advisor.tsx`, the compass at the top right, loaded only while open) where the human asks
how things work and has their setup checked. It thinks on the platform's key from the environment alone
(`ADVISOR_KEY`, optional `ADVISOR_API`, `ADVISOR_URL`, per mode the model and prices; `ops.advisorSetup`),
never on a key per account. **It is built to cost cents a question**, so keep it that way: the model is not
handed the MCP tools. It gets `ops.advisorBrief` (how the company is set up, built without a model, names and
keys only) and the documentation of the page the human is on, in a system text the provider caches
(`LlmConfig.cache`, priced by `llmCost`), plus two tools of the runner's own (`src/core/advisor.ts`): `look`
reads one area through the MCP server (`ctx.advisor`, `ops.advisorOffers`, never `ADVISOR.hidden`: mail,
customers' data, file and document content, a source's address), and `prepare` loads the one write tool of
`ADVISOR.writes` a change needs (how the company is set up plus `desk_task_give`; the daily work stays the
co-founder's). Two modes (`ADVISOR.modes`): a question on a small model with a short answer, and the thorough
check on a larger one, counted per day against `Plan.advisorChecks`; each with a ceiling of steps and of areas looked up per answer, and with the models' own thinking turned off (`LlmConfig.think`), because it spends the answer's cap on nothing the human sees. A change is never made on the model's
word: the runner holds one call as `pending`, and only the human's click in their own session runs it,
exactly as shown (`advisorConfirm`, then `advisorExecute` as actor `advisor` with `because` the
conversation); an approval that call put on the desk is answered by the same click. Writing instead of
clicking closes it as not run. Its actor is `advisor`, never `agent:…`, so nothing it does counts as the
co-founder's work. `ops.advisorFindings` is what the platform counts about a setup, shown before the first
question. Every model call is stored per workspace and day (`advisor_usage`, `advisorAllowance`, also in
`planUsage`) and braked at the package's `advisorMonthly` (US dollars of our purchase cost a month, for all companies of the account); above it the advisor
rests until the next month and nothing else stops. Conversations and usage are left out of backups.
**The journey coach is the advisor's one coaching role.** A conversation of its own (`advisor_chats.mode`
"coach", begun fresh by `advisorCoach` from the customer journey's intro, kept whatever the panel sends next)
on the model of questions (`ADVISOR.modes.coach`), with its guide in `COACH` (`src/core/advisor.ts`): one short
question at a time about one real customer, until the main journey and its ways in can be drawn, then one
`journey_outline` (`ops.journeyOutline`: a whole outline only into a main journey with no stage; to one already told, only ways
in) the human runs with one click
like any change. Once a journey is told, the growth coach (mode "growth", its own guide and tools, begun from the
journey's card or a stage) works out how the business grows (it first asks whether the business runs or is beginning; a beginning one is worked from the goal back, with shares named as assumptions and no guessed numbers of today; it does the arithmetic itself: sets what is missing as assumptions, works back from the goal, cross-checks against what the ways in can bring, recommends, and asks only what fits) (`GROWTH`: inflow per way
in with its touchpoints, flow per stage, the loop back; the bottleneck of the three) and settles at most
`JOURNEY_FIGURES_MAX` figures at their stages, with targets, today's values, the main one on the desk, and the ideas
as tasks on their stages (`journey_figures`, `ops.journeyFigures`, checked whole before anything is written); a
stage can be challenged alone from its page; where the founder has no number it proposes an estimate, said to be one.
Advisor and coach take work off the founder: they write or propose what they can and offer to set it up
("Soll ich das für dich übernehmen?"), always through a card the founder runs. Last, the coach asks the goal (where in twelve
months and in three years), works back to each figure with the founder and proposes the paths in a few numbers
(`kpi_paths_propose`, `ops.kpiPathsPropose`: today's value, and the end value per case, drawn straight by `kpiRamp`),
one approval the founder's click answers; writing the goal into the plan it hands to the co-founder as a task. Two more coaches
set up what the desk's "Build out" offers (`COACH_MODES`, `isCoachMode`, `COACH_TOOLS` in `src/core/advisor.ts`): the team
coach (mode "team", guide `TEAM`, the library's members handed over) ends in one `team_outline` (`ops.teamOutline`: a whole
team, checked whole before anything is written, at most `TEAM_OUTLINE_MAX`), and the plan coach (mode "plan", guide `PLAN`,
the plan in full handed over) ends in one `plan_propose` whose approval the same click answers. The coaches do
no other work; do not add further roles to the advisor without the same care.
**A conversation can be debugged only once the human reports it.** Every model step is kept on the chat
(`advisor_chats.steps`: model, time, tokens, cut off at the cap, or the error, `advisorFail`); an error and a
report show the conversation's short code (`advisorCode`). "Report a problem" (`advisorReport`, journalled)
marks it, and only reported conversations reach the operator, as text (`advisorReports` on `/admin`, the one
look across workspaces besides `operatorOverview`). Never show the operator a conversation nobody reported.
Conversations are never deleted by the founder's use: the panel lists the earlier ones (`advisorHistory`) and opens
one again (`advisorReopen`, journalled), which makes it the latest.
**Where the human switched it on, it thinks ahead** (`workspaces.advisorAhead`, `advisorAheadSet`; on trial: only the
operator is offered the switch, under Settings). `aheadTick` (`src/core/ahead.ts`, on `/api/worker/tick`) takes up each
finding of the office's check (rule 42) once (`aheadSync`, table `advisor_hints`, one open row per problem) and works out
one proposal on the small model, in one short call: the material is handed over (`aheadContext`: the skills, routines and
last run reports the finding hangs on), nothing is looked up. It proposes no tool call but a small change of its own
(`AheadProposal`: text added or changed in one place, a KPI a skill measures, a routine paused, a KPI taken off), which
`aheadCall` checks and turns into one tool call, when it is proposed and again when it runs, so nothing written since is
overwritten. A finding whose remedy is known (`ai_silent`) gets its text without a model. The proposal stands where the
problem is (`AheadCard`: figures, timetable; one line on the desk, `AheadBand`), never a button without one. **Nothing
runs without the human's click** (`aheadDecide`, `aheadExecute`, as actor `advisor` with `because` the hint) in the mode
`suggest`. In the mode `auto` it runs its own proposal (`aheadSelf`, `advisor.self`) only where all of this holds: the kind is in
`AHEAD_AUTO` (what can be taken back; never an answer in the human's name, a task closed, a KPI taken off or a task that
waits on the founder), the human said yes to `autoYes` of the last `autoOf` proposals of that kind (`aheadTrust`; its own
runs are no evidence), and fewer than `autoPerDay` ran that day. An approval such a change raises stays on the desk
unanswered. Every reversible change, whoever ran it, keeps what undoing needs (`aheadBefore`, `advisor_hints.undo`):
`aheadUndo` takes back only the change itself and refuses when it can no longer be told apart; taking back one it ran
itself starts the count for that kind anew. What it did itself stands on the desk for `ownDays` (`aheadView().own`).
What goes to the model for this (`aheadContext`, and the problem itself, both through `aheadMask`) is promised in the privacy policy,
in annex 2 of the DPA and on the documentation pages: more of it, or another provider, changes those first (rule 27). It is thought about anew only when the problem looks different or a change that
was run did not help after `AHEAD.restDays`. The brake: at most `AHEAD.share` of `advisorMonthly` (`aheadLeft`) and
`AHEAD.perDay` problems a day; its cost counts in `advisor_usage` too. `aheadCounts` (shown beside the switch) says what
it brings: proposed, run, declined, how many problems were gone after a yes, and the cost. It takes up **work that lies** the same way (`aheadLying`): a task of the team `overdueDays` past its day (or past it
at all after `postponed` postponements), a task that waits on the founder without a recommendation (`advice`, rule 31)
and a question to them, each after `waitDays`; never approvals, handovers, workers' or the platform's own tasks, questions
that can wait, or anything that asks for a secret or is about a restricted person. The office's check does not list these
and files no task for them. The changes are `move_task` (next step, day, perhaps another member), `close_task` and
`answer_question` (checked against the question's form; sent as the human's own answer, shown in full before the yes);
they run through the business layer, not as tools of the advisor's. At most `AHEAD.openMax` such proposals stand open at
once, so the desk never fills with them and nothing is thought about that nobody reads. What goes to the model passes
`aheadMask` (addresses, phone and account numbers out; names in running text stay). A task counts as settled only once
it is closed, not when it got a new day. `subjectErase` empties the hints about a person's items (`aheadErase`). Before it is offered to other
companies the privacy page and the data processing agreement must say so: they say the model is asked only on request.
