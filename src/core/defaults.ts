/** Starter data for a new workspace. The co-founder can change all of it later via MCP. */
import { CONTRACT_TEMPLATES } from "./contract-templates";
import type { Messages } from "./messages";

export const defaultContracts = (m: Messages) =>
  CONTRACT_TEMPLATES.filter((t) => t.starter && ((t.pack ?? "commerce") === "commerce" || t.pack === "all")).map((t) => ({ name: t.name, rules: t.rules[m.locale], schema: t.schema, refs: t.refs, retention: t.retention ?? null }));
