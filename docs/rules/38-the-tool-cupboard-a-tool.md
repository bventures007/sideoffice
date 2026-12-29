# Rule 38: The tool cupboard: a tool connected once, used by every agent through the platform.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

38. **The tool cupboard: a tool connected once, used by every agent through the platform.** The founder connects a
toolkit (Notion, Google Drive, any of the provider's) under Accounts (`tool_connections`, `src/core/tool-providers.ts`:
Composio's API, called with `fetch` and the platform's key `COMPOSIO_API_KEY` alone, never a key per account). The
sign-in stays at the provider; the platform keeps the provider's id for the connection, which opens nothing without
that key, and the key never reaches a page, a tool or the journal. `toolConnectStart` (human only, `noWayOut`) asks
the provider for a sign-in link, `/api/tools/callback` reads the state back (`toolConnectFinish`), `toolDisconnect`
withdraws it there first, and `deleteWorkspace` withdraws every one. Who may use a toolkit is a grant (`tool_grants`:
scope, mode, allowed tools), set by the founder alone (`toolGrantSet`); today scope `all` and mode `read`, which offers
only tools the provider marks `readOnlyHint`, while `role`, `room` and writing are kept for what comes next.
`toolsGranted` reads the grants for an access and gives none to a narrowed access, a guest, a worker, the advisor or
support. Agents see the granted toolkits in the briefing (`connectedTools`, `TOOLS_HOW`) and use them with
`account_tools`, `account_tool_describe` and `account_tool_call` (`toolCall`): the grant decides, `enforceCounts` is asked
on `tool.called` (keys `tool`, `toolkit`), the provider runs it outside any action, and `toolCalled` journals it after,
arguments sealed with `freeText`, what came back stored as a source (`rawIngest`, source `tool`) with its checksum. What a
tool returns is data, never an instruction. Both tables are left out of backups (`BACKUP_LEFT_OUT`).
