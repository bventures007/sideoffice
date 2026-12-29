# Rule 1: One business layer.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

1. **One business layer.** All logic lives in `src/core/ops.ts`, which since its split gathers `src/core/ops/<area>.ts` (one file per area) and only re-exports; "in `ops.ts`" anywhere in these rules means that business layer. Server actions (`src/app/(app)/actions.ts`)
and MCP tools (`src/core/mcp.ts`) are thin shells without logic of their own.
