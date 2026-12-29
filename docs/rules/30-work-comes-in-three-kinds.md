# Rule 30: Work comes in three kinds.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

30. **Work comes in three kinds.** What recurs is a timetable entry. A single thing asked of the human is an
desk item. Work with a beginning, an end and several steps is a project (`projects` table, page
`/projects`, shown as "Goals", "Ziele" in German (once "Vorhaben"); the code and the tools still say project, an exception to rule 10 until the tools are renamed; its "New goal" takes the area tapped and one sentence, typed or spoken, as a task for the co-founder that plans it, `projectDictate`, never a form for the goal itself; `ops.projectSave`, `projectStep`, `projectStepSave`, `projectStepRemove`, `projectClose`, tools `project_*`):
a title, a goal, the days it begins and ends, steps in order, each open, done or skipped, and where it has
them a budget and the figure it should move (`kpi`, `kpiTarget`). Human and agent may both plan
and tick. The briefing lists the open ones with the next step and what is late (`projectView`); nothing
is sent, and of a project only its budget is enforced. An object belongs to a project by carrying its id
in a field `project`, a key every object may have whatever its contract declares (`SHARED_REF_PATHS`,
`objectRefs`; never call `extractRefs` on an object directly). The budget is held by one sum rule
(`spend_project`: expenses per project, the limit taken from the project through `limitFrom` and
`OWN_LIMITS`), which comes with the first budget; a project without one has no limit of its own. Only a
human sets a budget (`projectSetBudget`, or `projectSave` as a human); from an agent it becomes a proposal
(`projectBudgetPropose`, set by the yes in `itemResolve`). Closing fixes the account (`projects.account`):
cost against budget, and the figure at the start and at the end, side by side and without a conclusion. A project ends with a sentence on what came of it and is not reopened.
Its whole life is one journal trace by the key `project`. The skill `run_project` (every collection)
says how to plan and close one; a collection's own skills build on it (`plan_launch`). Do not add
owners, dependencies or boards: the order of the steps is the plan.
