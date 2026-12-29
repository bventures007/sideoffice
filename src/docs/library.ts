/**
 * The libraries as public pages: how it begins, how the work is done well, every skill with its steps, the rules
 * and the contracts. Read from the same
 * templates a workspace is set up from, so what is shown is what one gets.
 */
import { CONTRACT_TEMPLATES as ALL_CONTRACT_TEMPLATES } from "@/core/contract-templates";
import { KPI_CATEGORIES, KPI_TEMPLATES as ALL_KPI_TEMPLATES, type KpiCategory } from "@/core/kpi-templates";
import { RULE_TEMPLATES as ALL_RULE_TEMPLATES } from "@/core/rule-templates";
import { SKILL_TEMPLATES as ALL_SKILL_TEMPLATES } from "@/core/skill-templates";
import type { Locale } from "@/i18n/locales";
import { l, type L } from "./shape";
import { inPack, PUBLIC_PACK, SIMPLE_STEPS } from "@/core/packs";
import { KNOWLEDGE_TEMPLATES } from "@/core/knowledge-templates";
import { en } from "@/i18n/en";
import { de } from "@/i18n/de";

// The public pages describe the collection on offer to everyone (PUBLIC_PACK), never commerce.
const SKILL_TEMPLATES = inPack(ALL_SKILL_TEMPLATES, PUBLIC_PACK);
const KPI_TEMPLATES = inPack(ALL_KPI_TEMPLATES, PUBLIC_PACK);
const RULE_TEMPLATES = inPack(ALL_RULE_TEMPLATES, PUBLIC_PACK);
const CONTRACT_TEMPLATES = inPack(ALL_CONTRACT_TEMPLATES, PUBLIC_PACK);

export const AREAS: Record<KpiCategory, L> = {
  fulfilment: l("Shipping", "Versand"),
  inventory: l("Warehouse", "Lager"),
  customers: l("Customers", "Kunden"),
  purchasing: l("Purchasing", "Einkauf"),
  finance: l("Finance", "Finanzen"),
  channels: l("Sales channels", "Verkaufskanäle"),
  content: l("Content", "Inhalte"),
  community: l("Community", "Community"),
  visibility: l("Visibility", "Sichtbarkeit"),
  numbers: l("Numbers", "Zahlen"),
  steering: l("Steering", "Steuerung"),
};

export const LIB_TEXT = {
  title: l("What your AI can do", "Was deine KI kann"),
  lead: l("Every procedure it works by, step by step, with the rules it keeps to and the figures it moves. {skills} procedures; you start with the ones that fit the work you hand over, about {standard}, and switch on what your business needs.", "Jeder Ablauf, nach dem sie arbeitet, Schritt für Schritt, mit den Regeln, an die sie sich hält, und den Kennzahlen, die sie bewegt. {skills} Abläufe; du startest mit denen, die zur übergebenen Arbeit passen, etwa {standard}, und schaltest dazu, was dein Geschäft braucht."),
  first: l("How it begins", "So fängt sie an"),
  firstLead: l("How it begins: one sentence from you, then these steps by itself. The same list is on your desk, ticked as things really happen; then you open the office.", "Wie sie anfängt: ein Satz von dir, dann diese Schritte von selbst. Dieselbe Liste steht auf deinem Schreibtisch und wird abgehakt, wenn es wirklich geschehen ist; dann öffnest du das Büro."),
  craft: l("How the work is done well", "So macht man es richtig"),
  craftLead: l("It does not start from what you happen to have. It brings a picture of how this work is done professionally, written down from the first day, and you can change every line of it.", "Sie geht nicht von dem aus, was zufällig da ist. Sie bringt ein Bild davon mit, wie man diese Arbeit professionell macht, vom ersten Tag an aufgeschrieben, und du kannst jede Zeile ändern."),
  skills: l("Procedures", "Abläufe"),
  rules: l("Rules you can set", "Regeln, die du festlegen kannst"),
  rulesLead: l("Suggestions with starting values. You decide each value; only you can.", "Vorschläge mit Startwerten. Jeden Wert legst du fest; das kannst nur du."),
  contracts: l("The data it keeps", "Die Daten, die sie führt"),
  contractsLead: l("Each kind of object has a fixed shape, so what gets in is complete.", "Jede Datenart hat eine feste Form, damit vollständig ist, was hereinkommt."),
  standard: l("part of the start", "gehört zum Start"),
  enforced: l("enforced", "wird geprüft"),
  fields: l("Fields", "Felder"),
  steps: l("How it goes about it", "So geht sie vor"),
  rulesFor: l("Rules it keeps to here", "Regeln, an die sie sich dabei hält"),
  kpis: l("Figures it moves", "Kennzahlen, die sie bewegt"),
  runs: l("When it runs", "Wann er läuft"),
  trigger: { schedule: l("On a schedule", "Nach Zeitplan"), event: l("Whenever something arrives", "Immer wenn etwas eingeht"), manual: l("When asked", "Auf Zuruf") },
  note: l("The steps are written for your AI, which is why they name its tools.", "Die Schritte sind für deine KI geschrieben; deshalb tauchen darin ihre Werkzeuge auf."),
  all: l("All procedures", "Alle Abläufe"),
  cta: l("Start free", "Kostenlos starten"),
  link: l("Everything it can do", "Alles, was sie kann"),
};

const shown = (value: unknown, unit?: string) => (value === undefined || value === null ? "" : `${Array.isArray(value) ? value.join(" / ") : value}${unit ? ` ${unit}` : ""}`);

export type SkillView = ReturnType<typeof skillView> & {};

export function skillView(key: string, locale: Locale) {
  const s = SKILL_TEMPLATES.find((t) => t.key === key);
  if (!s) return null;
  const lines = s.body[locale].split("\n").map((x) => x.trim()).filter(Boolean);
  return {
    key: s.key,
    name: s.name[locale],
    summary: s.summary[locale],
    area: AREAS[s.category][locale],
    standard: Boolean(s.standard),
    trigger: LIB_TEXT.trigger[s.trigger.kind][locale],
    intro: lines.filter((x) => !/^\d+\.\s/.test(x)),
    steps: lines.filter((x) => /^\d+\.\s/.test(x)).map((x) => x.replace(/^\d+\.\s/, "")),
    rules: RULE_TEMPLATES.filter((r) => r.skills.includes(s.key)).map((r) => ({ title: r.title[locale], value: shown(r.value, r.unit), text: r.text[locale], enforced: Boolean(r.check) })),
    kpis: s.kpis.map((k) => KPI_TEMPLATES.find((t) => t.key === k)?.name[locale]).filter((x): x is string => Boolean(x)),
  };
}

/** The index: skills by area, the rules and the contracts. */
export function libraryIndex(locale: Locale) {
  const labels: Record<string, string> = { en, de }[locale].desk.settling;
  return {
    // How the co-founder begins as the Desk shows it (the one-sentence start), and the craft that comes written.
    first: SIMPLE_STEPS.map((key) => ({ key, text: labels[key] })),
    craft: inPack(KNOWLEDGE_TEMPLATES, PUBLIC_PACK).filter((t) => t.written).map((t) => ({ key: t.key, title: t.title[locale] })),
    areas: KPI_CATEGORIES.filter((c) => SKILL_TEMPLATES.some((s) => s.category === c)).map((c) => ({ title: AREAS[c][locale], skills: SKILL_TEMPLATES.filter((s) => s.category === c).map((s) => ({ key: s.key, name: s.name[locale], summary: s.summary[locale], standard: Boolean(s.standard) })) })).filter((a) => a.skills.length),
    rules: RULE_TEMPLATES.map((r) => ({ key: r.key, title: r.title[locale], value: shown(r.value, r.unit), text: r.text[locale], enforced: Boolean(r.check) })),
    contracts: CONTRACT_TEMPLATES.map((c) => ({ name: c.name, title: c.title[locale], fields: Object.keys((c.schema as { properties?: Record<string, unknown> }).properties ?? {}) })),
  };
}

export const libFill = (text: string) => text.replace("{skills}", String(SKILL_TEMPLATES.length)).replace("{standard}", String(SKILL_TEMPLATES.filter((s) => s.standard).length));

export function skillMarkdown(v: NonNullable<ReturnType<typeof skillView>>, locale: Locale) {
  const x = LIB_TEXT;
  return [
    `# ${v.name}`, v.summary, `${v.area} · ${x.runs[locale]}: ${v.trigger}`,
    `## ${x.steps[locale]}`, ...v.intro, v.steps.map((s, i) => `${i + 1}. ${s}`).join("\n"),
    ...(v.rules.length ? [`## ${x.rulesFor[locale]}`, v.rules.map((r) => `- ${r.title}${r.value ? ` ${r.value}` : ""}: ${r.text}`).join("\n")] : []),
    ...(v.kpis.length ? [`## ${x.kpis[locale]}`, v.kpis.map((k) => `- ${k}`).join("\n")] : []),
  ].join("\n\n");
}
