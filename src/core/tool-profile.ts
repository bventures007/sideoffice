// Which tools an access is offered: all of them (null, every access made before profiles), or the core profile with
// the groups it opened (`tools_more`). A short list keeps an AI's app from choking on a hundred tools and keeps the
// two-call contract (briefing in, work_report out) in front. A group is a tool's prefix (desk, timetable, rule, ...),
// read off the tools the access may have anyway: opening one never gives an access more than its rights and zones.

/** `move`: while the start runs alongside, the move profile holds in place of the core (never stored, set by `toolsWhile`). */
export type ToolProfile = { profile: "core"; open: string[]; move?: boolean };

/**
 * The core profile: the two calls, what a working day needs, results of the company's own (contracts, records, rules,
 * counted figures, projects), and the way to the rest (27). Figures go out with
 * work_report (its figures), so kpi_record is not in it; digging in the journal (journal_query) is opened when needed.
 */
export const CORE_TOOLS = new Set([
  "briefing", "work_report", "work_chat", "work_today", "help_read",
  "desk_ask", "desk_withdraw", "desk_resolve", "desk_wake_check", "desk_task_give", "desk_task_note",
  "skill_get", "knowledge_read", "knowledge_write",
  "record_query", "room_post", "timetable_wake", "tools_more",
  // A result with a status is an object of a contract of the company's own; its rules bind, and a figure counts it.
  "contract_list", "contract_get", "contract_save", "contract_templates", "contract_add", "record_save", "record_save_many",
  "rule_list", "rule_propose", "rule_trial", "rule_blocklist_propose", "kpi_define", "project_save",
  // Work lives in documents (a plan, a list worked through); reading one whole and ticking a line off needs no group opened.
  "document_list", "document_read", "document_create", "document_edit",
  // A bot of the AI that works here outside the team is the founder's to take in; the briefing asks for this one call.
  "team_add_propose",
  // A sparring of the founder's is recorded from day one, often by an AI that was just connected.
  "sparring_start",
]);

/**
 * The move profile, while the one-sentence start runs alongside: the briefing, the import in batches and where it
 * stands, what the three steps of settling in need (report, be woken, the papers), the founder's tasks meanwhile, and
 * the way to the rest. Anything else is reached through tools_more (a group, or `call` by name), as in the core.
 */
export const MOVE_TOOLS = new Set([
  "briefing", "help_read", "work_report", "work_chat", "import_batch", "import_status", "tools_more",
  "knowledge_read", "knowledge_write", "file_save", "contract_save", "record_save", "kpi_define", "rule_blocklist_propose", "desk_ask", "desk_withdraw", "desk_resolve", "desk_wake_check", "timetable_wake",
]);

/** What a new access starts with; existing ones keep every tool until the founder switches. */
export const NEW_ACCESS_TOOLS = "core" as const;

/** The group a tool belongs to: its prefix, or its whole name where it has none (briefing). */
export const toolGroup = (name: string) => name.split("_")[0];

export const offersTool = (profile: ToolProfile | null | undefined, name: string) =>
  !profile || (profile.move ? MOVE_TOOLS : CORE_TOOLS).has(name) || profile.open.includes(toolGroup(name)) || profile.open.includes(EVERY_GROUP);

/** Every group at once: only for the catalogue of every tool there is (`toolCatalog`), never stored on an access. */
export const EVERY_GROUP = "*";

export const profileFor = (tools: "core" | "full"): ToolProfile | null => (tools === "core" ? { profile: "core", open: [] } : null);
