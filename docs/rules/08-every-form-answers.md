# Rule 8: Every form answers.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

8. **Every form answers.** Server actions return `ActionResult` (nothing, or `{ error }`) and are used through
`ActionForm`, which shows the busy state, a success toast and the error. Expected failures are `OpsError`s
turned into a message by `attempt()`; never fail silently.
