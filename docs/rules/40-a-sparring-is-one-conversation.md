# Rule 40: A sparring is one conversation in one fixed shape.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

40. **A sparring is one conversation in one fixed shape.** The founder meets a sparring partner (a coach, a mentor)
about the business (`sparrings`, page `/sparring` in Work from stage 1 once there is a coach or a sparring (`sparringInNav`; until then "Find
a coach" in the account menu opens the same page as coaching's advertisement alone), tools `sparring_*`, area `sparring`). It is planned (when on the company's clock, where, who, what about; `sparringPlan`, by
human or AI, the page's "New sparring" being the founder's own appointment, or said there in their own words by voice or typed, which becomes a task for the AI to plan it, `sparringDictate`), begun by a sentence to the AI
(`sparringStart`: the one running, else the planned one nearest to now within `SPARRING.nearHours`, else one made
for now; the co-founder's briefing names it as `sparringToday`), noted unsorted while it runs (`sparringNote`),
sorted into fixed parts (`sparringCapture`: points of `SPARRING_KINDS`, a decision with its why; actions with who of
`SPARRING_WHO` or a member's key, done when and a day; what became of each action of the closed sparring before,
read off at read time, never stored as a link) and closed only when complete (`sparringClose` refuses, naming what
is missing: summary, every earlier action answered (a completed task answers for itself), actions or `noActions`,
the next one or none with why). Closing gives each action as a task carrying the key `sparring` (`taskGive` with
`also`: to a member, else kept by the co-founder waiting on the founder or on them for the coach) and plans the next
sparring; the state of an action is read off its task. The procedure is the fixed text `SPARRING_HOW`, the same for
every company, never a skill to add. Every step is journalled under `sparring` with its words sealed as free text;
a closed sparring is never reopened. The partner works in the founder's account with them, or as their coach (rule 41).
