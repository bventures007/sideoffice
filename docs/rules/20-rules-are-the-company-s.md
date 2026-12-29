# Rule 20: Rules are the company's own decisions.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

20. **Rules are the company's own decisions.** Values (a number with a unit) and behaviours (a sentence that
holds) live in the `rules` table and on the Rules page under Setup, with a library of suggestions
(`src/core/rule-templates.ts`). Not in Knowledge (facts, free text), not in a contract (the shape of data),
not in a skill's text (which should stay able to follow the library): a library skill names a rule by its
key instead of a number. Only a human sets a rule (`ops.ruleSave`); an agent proposes (`rule_propose`). Rules
come along with the skills that name them and are delivered with `skill_get`. A value with a `check` is
enforced in `recordUpsert`: above the limit an object is only stored with the id of an approval the human
said yes to. A new limit is a rule with a `check`, never code that names a contract. A check is a condition
on one plain field of one contract's objects (greater, less, is, is not, missing) and a consequence
(approval, reject, notify); `ruleMet` is the one test, used on save and in the trial run. A hard rule a
human builds starts unarmed and shows what it would have met (`ruleDryRun`; an agent reads it with `rule_trial`) before it is armed
(`ruleArm`). It holds for whoever saves, human or agent. A counting rule (`CountCheck`) limits how many
journal entries of one type there may be about the same key within some days, or with `per` `"*"` (`COUNT_ALL`) over
all of them, whatever key (a day's ceiling without a key). It is asked before
something is done, at the gates where the platform can still say no (`enforceCounts`): `mailSend`,
`recordUpsert` and an entry an agent writes (`journalWriteChecked`). A new action that should be
countable needs its gate before the action, never a check inside `journalWrite`. With `with` a counting rule holds only for an action that also carries a key of that kind and counts only entries that carried one (outreach mails per programme, not the answers). A sum rule (`SumCheck`)
adds the saved object's amount to the amounts of other objects that share a key and compares with a limit:
the rule's value for everyone, or a field on that key's own object (the customer's credit limit). It reads
the current state through `record_refs`, the key index of what is there now, which is kept in step by
`recordUpsert`, `recordRemove` and `stateRebuild` and written nowhere else. A human can say a rule in their
own words (`ruleDictate`): the agent proposes it with a check (`rule_propose`), and the human's yes sets it
through `itemResolve`, as a trial.
**With control.** A rule with a check may run "with control" (`rules.control`, `RULE_CONTROL`: the first `first` cases
it let through since `since`, then every `every`th): the action runs and saves or sends, and a sample of what it let
through comes to the desk as information, never as an approval (`ruleControlSample`, counted off the `allowed_by`
refs, never stored). Only the human sets it (`ruleControlSet`, journalled `rule.control_set` with `before`); an agent
proposes a rule with `control` (`rule_propose`), which holds at once with control from the yes.
**Money has budgets.** What goes out is an `expense` (a starter contract of every collection), recorded
before it is spent, and it names its `category`: one lower-case word, free, never a fixed list. A budget
is a sum rule over one month's expenses of one category (`spend_<category>_month`, `categoryCheck`;
advertising stays `ad_budget_month` on campaigns). The total budget (`spend_month`, marked `view.all`)
counts every expense whatever its category; `spend_day` is a safeguard across all of them, never called
a budget. A co-founder is a team of agents and can decide a hundred small things in a night, so a limit
per case is never enough: a new kind of spending gets a budget, never a per-case limit alone. The
library's budgets are suggestions that come with the skills that spend from them; the categories are the
company's own, and the co-founder proposes the ones that fit the business in its first days. What the
agent pays elsewhere and does not record we cannot see, and `own_usage_share` (the AI's own limit) is
only told, never measured: say so wherever it is described.
**One word for the human: budget.** Never "pot" (it was our word, not theirs), and not "limit" or
"target" for the amount. The page says total budget, budgets per category, without a budget, safeguard;
a budget of 0 is shown as "ask every time". A budget's short name is the library's `label` or, for one
of the company's own, the rule's title, which is what the human typed (`budgetName`).
**The budget is a view, never a second store.** `ops.budgetView` (page `/budget`, tool `budget_read`, and
every briefing) reads the sum rules per month and the objects they add up, and says per budget: amount,
spent, committed (approved, not yet paid), planned, left, forecast; expenses whose category has no budget
are listed apart (`unbudgeted`) so nothing slips through unseen. Which of a rule's amounts are out and
which only planned is said on the rule (`SumCheck.view`, for a stored rule without one the library's of
the same key), never in code that names a contract. The forecast only adds up what is known (spent,
committed, planned, and costs marked `recurring` last month that this month has not seen); never project
from the pace so far. A past month is shown against the budget it had then, read from the journal
(`limitAt`). What costs a query per row beyond the count (its entries, the six months before) is read
when the row is opened (`budgetEntries`, `BudgetEntries`).
**Setting one.** `budgetTarget` is the one place that says which budget someone means: a key, a
category's word, a name in either language, "total" or "day"; what matches nothing is a category of the
company's own. The human sets a budget with `budgetSet` (the page's "New", the total at the top, a row
without a budget) and enters an expense with `expenseRecord` (held to the same rules, refused in words
before anything is saved). The co-founder has the same two doors, thin and on top of what exists:
`budget_record` (`expenseRecord`, which ends in `recordUpsert`, so the rules answer as for any save) and
`budget_propose` (`budgetPropose`, a `rulePropose` in the page's words). A budget holds at once (`armed`
on the proposal), unlike any other rule with a check, which starts as a trial. A rule set for the first
time under a library key takes the library's check with it (`ruleSave`). A library rule marked
`onRequest` never comes by itself.
