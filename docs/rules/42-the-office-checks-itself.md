# Rule 42: The office checks itself.

Part of the architecture rules in `CLAUDE.md`.

42. **The office checks itself.** The founder is never the one who has to notice that something stopped adding up.
`officeCheck` (`src/core/ops/check.ts`) reads off, never stores, what does not: a KPI whose value is old
(`kpiFreshness`), with the cause the office can see (`kpi_misnamed`: a run since then reported a figure named like it,
`figureLikeKpi`; `kpi_unmeasured`: no active skill measures it; `kpi_quiet`: one does and no value came), and a routine
whose last `OFFICE_CHECK.failedInARow` runs all failed (`routine_failing`), and an AI that came and has been silent for
`silentDays` while work waits for it (`ai_silent`: never a task, since nobody would read it; the advisor tells the human where
it thinks ahead, rule 34). A KPI that never had a value is a finding
only where a number for it is being reported. `officeCheckRun` gives each finding to the co-founder's AI as one task
(`check.found`, key `check`), at most `open` at once, takes the task back itself once the finding is gone
(`check.settled`) and asks again `againDays` after the AI closed one that still stands. `officeCheckTick` (on
`/api/worker/tick`) does so for every company whose AI called within `aliveDays`, at most once per `everyMinutes`.
**It asks, it never guesses:** a figure that looks like a KPI is never recorded as one; `work_report` asks back in its
notes at once, while the AI holds the number, when that KPI is stale.
**Seen from outside:** `/api/admin/debug?check=1` lists the findings of every company the operator may read and files
nothing. A new kind of finding is a new `kind` in `officeCheck` with its text in `messages.checkTask` (both languages),
its line in `operatorDebugCheck` and a case in `src/core/flow/check.test.ts`; add one whenever the founder had to report
something the office could have seen.
