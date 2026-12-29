/**
 * The documentation's shape. One page per area of the navigation plus a few overview pages, each in two
 * depths: `short` for any founder, `detail` for those who want to know how the co-founder behaves, which
 * tools it has and what the platform enforces. Texts may hold facts in braces ({skills}), filled in from the
 * system so the numbers cannot go stale; tools are listed from the MCP server by prefix.
 */
import type { Locale } from "@/i18n/locales";

export type L = Record<Locale, string>;
export const l = (en: string, de: string): L => ({ en, de });
export type DocSection = { title: L; text?: L[]; steps?: L[]; bullets?: L[]; /** Shown in the cloud alone, or alone on a server of one's own (rule 44); on both without it. */ only?: "cloud" | "own" };
export type DocGroup = "start" | "work" | "direction" | "archive" | "apps" | "setup";
export type DocPage = { key: string; group: DocGroup; /** The app page this explains, if it has one. */ path: string | null; title: L; lead: L; short: DocSection[]; detail: DocSection[]; /** Tool names, or prefixes ending in "_". */ tools?: string[] };

/** The headings every area page uses, so a reader knows after two pages where to look. */
export const T = {
  steps: l("How to go about it", "So gehst du vor"),
  example: l("An example", "Ein Beispiel"),
  know: l("Good to know", "Gut zu wissen"),
  agent: l("What your AI gets, and when", "Was deine KI bekommt, und wann"),
  enforced: l("Enforced, or only instructed", "Erzwungen oder nur angewiesen"),
  journal: l("What is in the journal", "Was im Journal steht"),
  limits: l("Limits", "Grenzen"),
};
