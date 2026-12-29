# Rule 10: Agent access.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

10. **Agent access.** Tools are named after what the human sees in the navigation, in English, as
`<area>_<verb>`: `desk_`, `timetable_`, `rule_`, `skill_`, `knowledge_`, `team_`, `account_`, `journal_`, `kpi_`, `source_`,
`incoming_`, `translation_`, `contract_`, `document_`, `file_`, `mail_`, `project_`, `budget_`, `journey_`, `room_`. (`work_report`, `work_chat` and `work_today` are the one way every agent reports finished work and files the founder's chats in its own app, rule 2, across every area and in none of `ACCESS_AREAS`; `help_read` reads the documentation; `plan_propose` proposes the plan; `mirror_` holds the founder's AI against this company, across every area and in none of `ACCESS_AREAS`, rule 14.; `tools_more` opens further tools for an access with the core profile, rule 24; `import_batch` and `import_status` are the one-time move in batches, rule 14.) A new tool takes its area's prefix; when a page
is renamed its tools follow, with a migration that brings the names in stored skill texts along. The
objects of contracts are `record_*`, because "document" means a working document (rule 13). MCP tools that change nothing are listed in `READ_ONLY` in `src/core/mcp.ts`; every other
tool is refused for read-only tokens. A new read tool must be added to that list.
Reading may still leave a trace the platform writes itself (`mail_read` records the email as a source);
that is the flight recorder at work, not the agent changing something.
