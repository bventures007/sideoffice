# Rule 4: Tenant isolation.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

4. **Tenant isolation.** Every table has `workspace_id`, every query filters on it. `Ctx` comes from the session
or the agent token, never from input data.
