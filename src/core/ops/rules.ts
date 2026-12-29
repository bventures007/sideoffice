import { type RuleValue, type AnyCheck, isSum, RULE_EFFECTS, isCount, RULE_OPS, RULE_TEMPLATES, ruleMet, type CountCheck, typeMatches, type RuleCheck, type SumCheck, among, exempt, moneyView, categoryOf, MONTH_CAP_RULE, budgetKey, categoryCheck, PROJECT_BUDGET_RULE } from "../rule-templates";
import { getDb, schema as s } from "@/db";
import { and, eq, gte, sql, desc, inArray, ne } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { inPack } from "../packs";
import { objectRefs, type Ref, normalise } from "../refs";
import { localDate } from "../schedule";
import { type Locale } from "@/i18n/locales";
import { type AccessScope, scopeMonth } from "../access-scope";
import { type Ctx, OpsError, act, msg } from "./base";
import { getWorkspace } from "./workspace";
import { clock } from "./operator";
import { type JournalKind, PERSONAL_REF_KINDS, freeText, journalQuery, journalWrite, refsToFind, untoken } from "./journal";
import { contractAddTemplates, contractGet, recordGet, recordUpsert, recordsByRef } from "./records";
import { itemCreate } from "./desk";
import { DAY, projectGet, projectList } from "./projects";
import { itemGet } from "./mail";
import { packOf, skillList, slug } from "./skills";

// ---------- Rules: what this company decided for itself ----------

export type RuleInput = { key?: string; area?: string; kind: "value" | "behaviour"; title: string; text?: string; value?: RuleValue | null; unit?: string; skills?: string[]; check?: AnyCheck; /** Holds at once instead of starting as a trial: a budget, whose check the platform wrote itself. */ armed?: boolean };

const shown = (value: RuleValue | null | undefined, unit: string) => (value == null ? null : `${Array.isArray(value) ? value.join(", ") : value}${unit ? ` ${unit}` : ""}`);

/** The kinds of journal entries written lately, as suggestions for what a counting rule can count. */
export async function journalTypes(workspaceId: string, days = 30) {
  const db = await getDb();
  const rows = await db.select({ type: s.journal.type }).from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), gte(s.journal.at, new Date(Date.now() - days * 86400000)), sql`${s.journal.type} is not null`)).groupBy(s.journal.type).limit(200);
  return rows.map((r) => r.type!).sort();
}

/** The rules of a workspace; with `skill`, those that come along with that skill plus the ones that hold for all work. */
export async function ruleList(workspaceId: string, opts: { skill?: string } = {}) {
  const db = await getDb();
  const rows = await db.select().from(s.rules).where(eq(s.rules.workspaceId, workspaceId)).orderBy(s.rules.area, s.rules.kind, s.rules.title).limit(500);
  return opts.skill ? rows.filter((r) => r.skills.length === 0 || r.skills.includes(opts.skill!)) : rows;
}

/** Throws when a rule cannot work as described. Asked when a rule is set and already when one is proposed. */
async function ruleProblem(workspaceId: string, input: RuleInput) {
  if (!input.title.trim()) throw new OpsError("A rule needs a title");
  if (input.kind === "value" && (input.value == null || (Array.isArray(input.value) ? input.value.length === 0 || input.value.some((n) => !Number.isFinite(n)) : !Number.isFinite(input.value)))) throw new OpsError("A value rule needs a number, or several numbers separated by commas");
  if (isSum(input.check)) {
    const c = input.check;
    await contractGet(workspaceId, c.contract);
    await contractGet(workspaceId, c.over.contract);
    if (c.limitFrom && !(c.limitFrom.contract in OWN_LIMITS)) await contractGet(workspaceId, c.limitFrom.contract);
    if (!c.field.trim() || !c.over.field.trim() || !/^[a-z][a-z0-9_]*$/.test(c.per)) throw new OpsError("A sum rule needs the two amounts to add and the kind of key they share, for example customer");
    if (!c.limitFrom && (input.kind !== "value" || typeof input.value !== "number")) throw new OpsError("A sum rule needs one number: the limit that holds for everyone");
    if (!RULE_EFFECTS.includes(c.effect)) throw new OpsError("Unknown consequence");
  } else if (isCount(input.check)) {
    const c = input.check;
    if (!/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*(\.\*)?$/.test(c.type)) throw new OpsError("Name the kind of journal entry to count, for example email.sent or invoice.reminded");
    if (c.per !== COUNT_ALL && !/^[a-z][a-z0-9_]*$/.test(c.per)) throw new OpsError(`Name the kind of key to count by, for example customer or contact, or "${COUNT_ALL}" for every entry of that type whatever it is about`);
    if (c.with !== undefined && !/^[a-z][a-z0-9_]*$/.test(c.with)) throw new OpsError("with names a kind of key, for example outreach");
    if (!Number.isInteger(c.days) || c.days < 1 || c.days > 365) throw new OpsError("The period is between 1 and 365 days");
    if (input.kind !== "value" || typeof input.value !== "number" || !Number.isInteger(input.value) || input.value < 0) throw new OpsError("A counting rule needs a whole number: how often at most");
    if (c.effect !== "reject" && c.effect !== "notify") throw new OpsError("A counting rule refuses or reports");
  } else if (input.check) {
    const c = input.check;
    await contractGet(workspaceId, c.contract);
    if (!c.field.trim()) throw new OpsError("A hard rule needs the field it looks at");
    if (!RULE_OPS.includes(c.op ?? "gt") || !RULE_EFFECTS.includes(c.effect ?? "approval")) throw new OpsError("Unknown comparison or consequence");
    const numeric = (c.op ?? "gt") === "gt" || c.op === "lt";
    if (numeric && (input.kind !== "value" || typeof input.value !== "number")) throw new OpsError("Greater than and less than compare with one number");
    if ((c.op === "eq" || c.op === "ne") && !c.equals?.trim()) throw new OpsError("Say what the field is compared with");
  }
}

/** Sets a rule (new without key, or changed). Only a human does this; an agent proposes with `rulePropose`. */
export const ruleSave = act(async function ruleSave(ctx: Ctx, input: RuleInput) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human sets rules. Propose one with rule_propose.");
  const title = input.title.trim();
  const db = await getDb();
  await ruleProblem(ctx.workspaceId, input);
  const key = input.key ?? `${slug(title)}_${randomBytes(2).toString("hex")}`;
  const [before] = await db.select().from(s.rules).where(and(eq(s.rules.workspaceId, ctx.workspaceId), eq(s.rules.key, key)));
  const known = new Set((await skillList(ctx.workspaceId)).map((k) => k.key));
  // A rule set for the first time under a key of the library is that library rule with the company's value:
  // it brings what the library enforces with it (a category proposed by the co-founder is a category, not just a number).
  const lib = !before && !input.check ? inPack(RULE_TEMPLATES, await packOf(ctx.workspaceId)).find((r) => r.key === key && r.kind === input.kind) : undefined;
  const set = {
    kind: input.kind,
    title,
    text: input.text?.trim() ?? before?.text ?? lib?.text[msg(ctx).locale] ?? "",
    value: input.kind === "value" ? input.value! : null,
    unit: input.unit?.trim() ?? before?.unit ?? lib?.unit ?? "",
    area: input.area ?? before?.area ?? lib?.area ?? "custom",
    skills: input.skills ? input.skills.filter((k) => known.has(k)) : (before?.skills ?? lib?.skills ?? []),
    updatedBy: ctx.actor,
    updatedAt: new Date(),
    // A hard rule a human builds starts unarmed: it is tried against what is there before it can block anything.
    ...(input.check ? { check: input.check, ...(before ? {} : { armed: input.armed === true }) } : lib?.check ? { check: lib.check } : {}),
  };
  if (lib?.check && "contract" in lib.check) await contractAddTemplates(ctx, [lib.check.contract]);
  if (before?.check && !input.check && typeof set.value !== "number" && !(isSum(before.check) && before.check.limitFrom) && (isCount(before.check) || isSum(before.check) || (before.check.op ?? "gt") === "gt" || before.check.op === "lt")) throw new OpsError("This rule is enforced against one number");
  const [row] = await db.insert(s.rules).values({ workspaceId: ctx.workspaceId, key, ...set }).onConflictDoUpdate({ target: [s.rules.workspaceId, s.rules.key], set }).returning();
  await journalWrite(ctx, "decision", msg(ctx).ruleSaved(row.title, shown(row.value, row.unit)), { key, kind: row.kind, value: row.value, unit: row.unit, text: row.text, skills: row.skills, check: row.check, before: before ? { value: before.value, text: before.text } : null }, { type: "rule.saved", refs: [{ kind: "rule", key }] });
  return row;
});

export const ruleRemove = act(async function ruleRemove(ctx: Ctx, key: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human removes rules.");
  const db = await getDb();
  const [row] = await db.delete(s.rules).where(and(eq(s.rules.workspaceId, ctx.workspaceId), eq(s.rules.key, key))).returning();
  if (!row) throw new OpsError(`Rule "${key}" does not exist`);
  await journalWrite(ctx, "decision", msg(ctx).ruleRemoved(row.title), { key, value: row.value, text: row.text }, { type: "rule.removed", refs: [{ kind: "rule", key }] });
  return { key };
});

/** Adds rules from the library with their suggested values. One that exists keeps what the company set. */
export const ruleAddTemplates = act(async function ruleAddTemplates(ctx: Ctx, keys: string[]) {
  const db = await getDb();
  const locale = msg(ctx).locale;
  const added = [];
  for (const t of RULE_TEMPLATES.filter((t) => keys.includes(t.key))) {
    const [row] = await db
      .insert(s.rules)
      .values({ workspaceId: ctx.workspaceId, key: t.key, area: t.area, kind: t.kind, title: t.title[locale], text: t.text[locale], value: t.value ?? null, unit: t.unit ?? "", skills: t.skills, check: t.check ?? null, updatedBy: ctx.actor })
      .onConflictDoNothing()
      .returning();
    if (!row) continue;
    await journalWrite(ctx, "decision", msg(ctx).ruleSaved(row.title, shown(row.value, row.unit)), { key: row.key, kind: row.kind, value: row.value, unit: row.unit, text: row.text, skills: row.skills, source: "library" }, { type: "rule.saved", refs: [{ kind: "rule", key: row.key }] });
    added.push(row);
  }
  return added;
});

/** The library rules that belong to the workspace's active skills, and those that hold for all work. */
export const ruleAddForSkills = act(async function ruleAddForSkills(ctx: Ctx) {
  const active = new Set((await skillList(ctx.workspaceId, { activeOnly: true })).map((k) => k.key));
  return ruleAddTemplates(ctx, RULE_TEMPLATES.filter((t) => !t.onRequest && (t.skills.length === 0 || t.skills.some((k) => active.has(k)))).map((t) => t.key));
});

/**
 * An agent's way to a rule: it puts a proposal to the human as an approval question, with the check written out
 * in words. Nothing changes until the human says yes; then the platform sets the rule itself (`itemResolve`),
 * and one with a check starts as a trial.
 */
export const rulePropose = act(async function rulePropose(ctx: Ctx, p: { title: string; kind: "value" | "behaviour"; value?: RuleValue; unit?: string; text?: string; reason: string; key?: string; check?: AnyCheck; armed?: boolean; /** Holds at once and shows the founder samples of what it lets through (`ruleControlSet`). */ control?: boolean; /** The question's title, where "proposed rule" is not the word for it. */ heading?: string }) {
  if (p.control && !p.check) throw new OpsError("Only a rule the office checks (check) can run under control.");
  const proposal = { key: p.key, kind: p.kind, title: p.title.trim(), text: p.text, value: p.value, unit: p.unit, check: p.check, ...(p.armed || p.control ? { armed: true } : {}), ...(p.control ? { control: true } : {}) };
  await ruleProblem(ctx.workspaceId, proposal);
  const value = p.kind === "value" ? shown(p.value, p.unit ?? "") : null;
  // A budget is said in its own words and holds at once; any other rule with a check is written out and starts as a trial.
  const body = (p.heading ? [p.reason, p.armed ? p.text : null] : [p.check ? msg(ctx).ruleCheckText(p.check, value) : value, p.text, p.reason, p.check && !p.armed && !p.control ? msg(ctx).ruleTrialNote : null, p.control ? msg(ctx).ruleControlNote(RULE_CONTROL.first, RULE_CONTROL.every) : null]).filter(Boolean).join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: p.heading ?? msg(ctx).ruleProposal(proposal.title), body, refs: p.key ? [{ kind: "rule", key: p.key }] : [] });
  const db = await getDb();
  await db.update(s.items).set({ proposal }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, proposal, reason: p.reason }, { type: "rule.proposed", refs: [{ kind: "item", key: item.id }, ...(p.key ? [{ kind: "rule", key: p.key }] : [])] });
  return { ...item, proposal };
});

/**
 * The co-founder proposes a new text of the plan: the one page both go by (what we are, what it takes over,
 * where we want to be, what counts now, what we do not do, what could become dangerous). It never sets the
 * plan itself: the whole proposed text goes to the human as an approval, and their yes sets it (`itemResolve`).
 */
export const planPropose = act(async function planPropose(ctx: Ctx, p: { plan: string; reason: string }) {
  const plan = p.plan.trim();
  if (plan.length < 40) throw new OpsError("Propose the whole plan as it should read, not a fragment.");
  if (plan.length > 12000) throw new OpsError("The plan is one page. Keep it under 12,000 characters.");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).planProposal, body: `${p.reason.trim()}\n\n${plan}` });
  const db = await getDb();
  await db.update(s.items).set({ planChange: plan }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, plan, reason: p.reason, before: (await getWorkspace(ctx.workspaceId))?.mandate ?? null }, { type: "brief.proposed", refs: [{ kind: "item", key: item.id }] });
  return { ...item, planChange: plan };
});

/** The human says a rule in their own words; the connected agent is asked to turn it into one and propose it. */
export const ruleDictate = act(async function ruleDictate(ctx: Ctx, sentence: string) {
  const text = sentence.trim();
  if (text.length < 8) throw new OpsError("Say the rule in a full sentence");
  return itemCreate(ctx, { direction: "to_agent", kind: "task", title: msg(ctx).ruleDictated(text.length > 90 ? `${text.slice(0, 90)}…` : text), body: msg(ctx).ruleDictateBody(text) });
});

/** Arms or disarms a hard rule. Unarmed it changes nothing; the Rules page shows what it would have met. */
export const ruleArm = act(async function ruleArm(ctx: Ctx, key: string, armed: boolean) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human arms rules.");
  const db = await getDb();
  const [row] = await db.update(s.rules).set({ armed }).where(and(eq(s.rules.workspaceId, ctx.workspaceId), eq(s.rules.key, key), sql`${s.rules.check} is not null`)).returning();
  if (!row) throw new OpsError(`Rule "${key}" does not exist or has nothing to enforce`);
  await journalWrite(ctx, "decision", msg(ctx).ruleArmed(row.title, armed), { key, armed, check: row.check, value: row.value }, { type: armed ? "rule.armed" : "rule.disarmed", refs: [{ kind: "rule", key }] });
  return row;
});

/**
 * The trial run of one rule by its key, for whoever wants to know what it meets before it is armed or changed:
 * how many objects or entries of the last days it looked at, how many it would have met (or met, when armed),
 * and the first keys of those. A rule without a check is only told to the agent and has nothing to try.
 */
export async function ruleTrial(workspaceId: string, key: string, days = 30) {
  const rule = (await ruleList(workspaceId)).find((r) => r.key === key);
  if (!rule) throw new OpsError(`There is no rule "${key}". rule_list shows them.`);
  const run = await ruleDryRun(workspaceId, rule, Math.min(Math.max(Math.round(days), 1), 365));
  if (!run) return { key, title: rule.title, enforced: false as const, note: "This rule has no check: it is told to you and not enforced, so there is nothing to try." };
  return { key, title: rule.title, enforced: true as const, armed: rule.armed, value: rule.value, unit: rule.unit, check: rule.check, ...run };
}

/**
 * The trial run: which of the objects changed in the last days would this rule have met? Runs on the current
 * state, so an object counts as it is now, not as each earlier version was.
 */
export async function ruleDryRun(workspaceId: string, rule: { check: AnyCheck | null; value: RuleValue | null }, days = 30) {
  if (!rule.check) return null;
  const db = await getDb();
  if (isCount(rule.check)) {
    // Replays the period: an entry would have been one too many if the rule's number of entries about the
    // same key already lay within the rule's days before it.
    const c = rule.check;
    const max = typeof rule.value === "number" ? rule.value : 0;
    const family = c.type.endsWith(".*") ? c.type.slice(0, -1) : null;
    const entries = await db
      .select({ key: s.journalRefs.key, at: s.journalRefs.at })
      .from(s.journalRefs)
      .innerJoin(s.journal, eq(s.journal.id, s.journalRefs.journalId))
      .where(and(eq(s.journalRefs.workspaceId, workspaceId), eq(s.journalRefs.kind, c.per), gte(s.journalRefs.at, new Date(Date.now() - (days + c.days) * 86400000)), eq(s.journal.workspaceId, workspaceId), family ? sql`starts_with(${s.journal.type}, ${family})` : eq(s.journal.type, c.type), countWith(workspaceId, c.with)))
      .orderBy(s.journalRefs.at)
      .limit(5000);
    const from = Date.now() - days * 86400000;
    const over = new Set<string>();
    let met = 0, checked = 0;
    for (const [key, list] of Map.groupBy(entries, (e) => e.key)) {
      list.forEach((e, i) => {
        if (e.at.getTime() < from) return;
        checked += 1;
        const before = list.slice(0, i).filter((p) => p.at.getTime() > e.at.getTime() - c.days * 86400000).length;
        if (before >= max) { met += 1; over.add(key); }
      });
    }
    return { days, checked, met, keys: await untoken(workspaceId, c.per, [...over].slice(0, 20)) };
  }
  const check = rule.check;
  if (isSum(check)) {
    // Each object changed lately is asked as if it were saved now, against what the others add up to today.
    const c = await contractGet(workspaceId, check.contract).catch(() => null);
    const recent = await db.select({ key: s.records.key, data: s.records.data }).from(s.records).where(and(eq(s.records.workspaceId, workspaceId), eq(s.records.contract, check.contract), gte(s.records.updatedAt, new Date(Date.now() - days * 86400000)))).orderBy(desc(s.records.updatedAt)).limit(300);
    const hits = [];
    for (const r of recent) if ((await sumExceeded(workspaceId, { check, value: rule.value }, r.key, r.data, objectRefs(check.contract, c?.refs, r.data))).length) hits.push(r.key);
    return { days, checked: recent.length, met: hits.length, keys: hits.slice(0, 20) };
  }
  const rows = await db
    .select({ key: s.records.key, data: s.records.data })
    .from(s.records)
    .where(and(eq(s.records.workspaceId, workspaceId), eq(s.records.contract, check.contract), gte(s.records.updatedAt, new Date(Date.now() - days * 86400000))))
    .orderBy(desc(s.records.updatedAt))
    .limit(2000);
  const hits = rows.filter((r) => ruleMet(check, rule.value, r.data)).map((r) => r.key);
  return { days, checked: rows.length, met: hits.length, keys: hits.slice(0, 20) };
}

/**
 * The counting rules, asked before something is done: would one more entry of this type about these keys be
 * one too many? Refuses where a rule says so and returns the rules that only want the human told. Called at
 * the gates where the platform can still say no: sending mail, saving an object, an entry an agent writes.
 */
/** A counting rule's `with`: only entries that also carry a key of that kind. */
const countWith = (workspaceId: string, kind?: string) =>
  kind ? sql`exists (select 1 from ${s.journalRefs} w where w.workspace_id = ${workspaceId} and w.journal_id = ${s.journal.id} and w.kind = ${kind})` : undefined;

/** A counting rule's `per` that counts every entry of its type, whatever it is about (at most so many a day over all). */
export const COUNT_ALL = "*";

type RuleRow = typeof s.rules.$inferSelect;

/**
 * The counting rules asked before something is done. Refuses where one is exceeded (after journalling the stop),
 * returns the notices to tell the human about, and the rules that applied and let it through (`allowed`), so the
 * entry can say which rule it ran under and a rule with control can sample it.
 */
/** The keys that say who received a mail: a counting rule per one of them guards that recipient (`countGate`). */
const RECIPIENT_KINDS = new Set(["email", "contact", "domain"]);

async function countGate(ctx: Ctx, type: string, refs: Ref[]) {
  const db = await getDb();
  const rows = await db.select().from(s.rules).where(and(eq(s.rules.workspaceId, ctx.workspaceId), eq(s.rules.armed, true), sql`${s.rules.check} ->> 'count' = 'true'`)).limit(50);
  const notices: { rule: RuleRow; kind: string; key: string }[] = [];
  const allowed: RuleRow[] = [];
  for (const rule of rows) {
    const c = rule.check as CountCheck;
    if (!typeMatches(c.type, type) || typeof rule.value !== "number") continue;
    if (c.with && !refs.some((r) => r.kind === c.with)) continue;
    const family = c.type.endsWith(".*") ? c.type.slice(0, -1) : null;
    const since = new Date(clock().getTime() - c.days * 86400000);
    // A rule that guards a recipient (per email, contact or domain) counts every mail that went to them, the founder's by
    // hand and any sent past the platform (`email.left`) too; a rule on the pace of the AIs counts only what they sent here.
    const guardsRecipient = RECIPIENT_KINDS.has(c.per) && (c.type === "email.sent" || family === "email.");
    const ofType = guardsRecipient ? (family ? sql`starts_with(${s.journal.type}, ${family})` : inArray(s.journal.type, ["email.sent", "email.left"]))
      : family ? and(sql`starts_with(${s.journal.type}, ${family})`, ne(s.journal.type, "email.left")) : eq(s.journal.type, c.type);
    const over: Ref[] = [];
    let applied = false;
    if (c.per === COUNT_ALL) {
      applied = true;
      const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.journal).where(and(eq(s.journal.workspaceId, ctx.workspaceId), gte(s.journal.at, since), ofType, countWith(ctx.workspaceId, c.with)));
      if (n >= rule.value) over.push({ kind: COUNT_ALL, key: String(n) });
    } else {
      for (const ref of normalise(refs).filter((r) => r.kind === c.per)) {
        applied = true;
        const [{ n }] = await db
          .select({ n: sql<number>`count(*)::int` })
          .from(s.journalRefs)
          .innerJoin(s.journal, eq(s.journal.id, s.journalRefs.journalId))
          .where(and(eq(s.journalRefs.workspaceId, ctx.workspaceId), eq(s.journalRefs.kind, ref.kind), inArray(s.journalRefs.key, await refsToFind(ctx.workspaceId, ref)), gte(s.journalRefs.at, since), eq(s.journal.workspaceId, ctx.workspaceId), ofType, countWith(ctx.workspaceId, c.with)));
        if (n >= rule.value) over.push({ ...ref, key: ref.key, n } as Ref & { n: number });
      }
    }
    if (!applied) continue;
    if (!over.length) { allowed.push(rule); continue; }
    for (const ref of over) {
      if (c.effect === "notify") { notices.push({ rule, kind: ref.kind, key: ref.kind === COUNT_ALL ? "all" : ref.key }); continue; }
      if (ref.kind === COUNT_ALL) {
        await ruleStopped(ctx, rule, []);
        throw new OpsError(`Rule "${rule.title}": at most ${rule.value} × ${c.type} in ${c.days} days over all, and there are ${ref.key} already. Not done.${rule.text ? ` ${rule.text}` : ""}`);
      }
      await ruleStopped(ctx, rule, [ref]);
      throw new OpsError(`Rule "${rule.title}": at most ${rule.value} × ${c.type} per ${c.per} in ${c.days} days, and ${ref.kind} "${ref.key}" already has ${(ref as Ref & { n: number }).n}. Not done.${rule.text ? ` ${rule.text}` : ""}`);
    }
  }
  return { notices, allowed };
}

async function enforceCounts(ctx: Ctx, type: string, refs: Ref[]) {
  return (await countGate(ctx, type, refs)).notices;
}

/** "With control": the first cases of a rule are always shown, then every so many; a founder may set both. */
export const RULE_CONTROL = { first: 3, every: 5, max: 1000 } as const;

/** The keys an entry carries for the rules it ran under: one `allowed_by` per rule, which is also what control counts. */
const allowedRefs = (rules: { key: string }[]): Ref[] => rules.map((r) => ({ kind: "allowed_by", key: r.key }));

/**
 * After an entry was written under rules that let it through: for each rule with control, the how-manyth case it
 * is since control began, and a note on the desk for the first `first` and then every `every` (an information, never
 * an approval). The note names the rule and what was done; the entry itself is in the journal under the same keys.
 */
async function ruleControlSample(ctx: Ctx, rules: RuleRow[], entry: { id: string | number; summary: string; type: string | null }, about: Ref[]) {
  const db = await getDb();
  for (const rule of rules) {
    if (!rule.control) continue;
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.journalRefs).where(and(eq(s.journalRefs.workspaceId, ctx.workspaceId), eq(s.journalRefs.kind, "allowed_by"), eq(s.journalRefs.key, rule.key), gte(s.journalRefs.at, new Date(rule.control.since))));
    const { first, every } = rule.control;
    if (n > first && (n - first) % every !== 0) continue;
    await itemCreate({ ...ctx, actor: "system" }, { direction: "to_human", kind: "info", title: msg(ctx).ruleSample(rule.title, n), body: msg(ctx).ruleSampleBody(entry.summary, entry.type ?? ""), refs: [{ kind: "rule", key: rule.key }, { kind: "journal", key: String(entry.id) }, ...about] });
  }
}

/** What changed in an object's plain fields (texts, numbers, yes/no), before and after: a status's step at a glance. */
function plainChanges(before: unknown, after: unknown) {
  const plain = (v: unknown) => v == null || ["string", "number", "boolean"].includes(typeof v);
  const b = (before && typeof before === "object" ? before : {}) as Record<string, unknown>;
  const a = (after && typeof after === "object" ? after : {}) as Record<string, unknown>;
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (!plain(b[k]) || !plain(a[k]) || b[k] === a[k]) continue;
    if ([b[k], a[k]].some((v) => typeof v === "string" && v.length > 80)) continue;
    out[k] = { from: b[k] ?? null, to: a[k] ?? null };
  }
  return out;
}

/**
 * Sets a rule's control (human only): while it is on, what the rule lets through still runs, and the first `first`
 * cases and then every `every`-th come to the desk as a note. Off with null. Journalled with what was before.
 */
export const ruleControlSet = act(async function ruleControlSet(ctx: Ctx, key: string, control: { first?: number; every?: number } | null) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder puts a rule under control.");
  const db = await getDb();
  const [rule] = await db.select().from(s.rules).where(and(eq(s.rules.workspaceId, ctx.workspaceId), eq(s.rules.key, key)));
  if (!rule) throw new OpsError(`Rule "${key}" not found`);
  if (!rule.check) throw new OpsError(`"${rule.title}" is said in words and checked by nobody; only a rule the office checks can run under control.`);
  const whole = (v: number | undefined, d: number, least: number) => (v === undefined || !Number.isFinite(v) ? d : Math.max(least, Math.min(RULE_CONTROL.max, Math.round(v))));
  const next = control ? { first: whole(control.first, RULE_CONTROL.first, 0), every: whole(control.every, RULE_CONTROL.every, 1), since: rule.control?.since ?? clock().toISOString() } : null;
  await db.update(s.rules).set({ control: next, updatedBy: ctx.actor, updatedAt: new Date() }).where(eq(s.rules.id, rule.id));
  await journalWrite(ctx, "decision", msg(ctx).ruleControlSet(rule.title, next), { key, control: next, before: rule.control ?? null }, { type: "rule.control_set", refs: [{ kind: "rule", key }] });
  return { key, control: next };
});

/** Tells the human about counting rules that were exceeded: one open note per rule and key. */
async function tellAboutCounts(ctx: Ctx, notices: Awaited<ReturnType<typeof enforceCounts>>) {
  const db = await getDb();
  for (const { rule, kind, key } of notices) {
    const title = msg(ctx).ruleCountNotice(rule.title, kind, key);
    const [open] = await db.select({ id: s.items.id }).from(s.items).where(and(eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.title, title), eq(s.items.status, "open"))).limit(1);
    if (!open) await itemCreate(ctx, { direction: "to_human", kind: "info", title, body: rule.text, refs: [{ kind, key }, { kind: "rule", key: rule.key }] });
  }
}

/**
 * The reasoning behind something, kept with it: what was discussed and why it was decided, in the words of
 * whoever knows. The conversation between a human and their agent does not run through the platform, so the
 * agent files the part that matters. It does not change what it explains; it stands beside it under the same keys.
 */
export const reasonRecord = act(async function reasonRecord(ctx: Ctx, about: Ref[], reason: string, conversation?: string) {
  const refs = normalise(about);
  if (!refs.length) throw new OpsError("Say what the reason is about: the keys of the rule, contract, order or other thing it explains");
  if (reason.trim().length < 10) throw new OpsError("Give the reason in a full sentence");
  return journalWrite(ctx, "decision", msg(ctx).reasonRecorded(refs.map((r) => (PERSONAL_REF_KINDS.has(r.kind) ? r.kind : `${r.kind} ${r.key}`)).join(", ")), { reason: freeText(reason.trim()), ...(conversation?.trim() ? { conversation: freeText(conversation.trim().slice(0, 20000)) } : {}) }, { type: "reason.recorded", refs });
});

/** A journal entry an agent writes itself. It is the record of something done, so the counting rules are asked first. */
export const journalWriteChecked = act(async function journalWriteChecked(ctx: Ctx, kind: JournalKind, summary: string, details?: unknown, stamp: { type?: string; refs?: Ref[] } = {}) {
  const type = stamp.type ?? "note";
  const { notices, allowed } = stamp.type ? await countGate(ctx, stamp.type, stamp.refs ?? []) : { notices: [], allowed: [] };
  const entry = await journalWrite(ctx, kind, summary, allowed.length ? { ...(details && typeof details === "object" && !Array.isArray(details) ? details : { details }), allowedBy: allowed.map((r) => r.key) } : details, { type, refs: [...(stamp.refs ?? []), ...allowedRefs(allowed)] });
  await ruleControlSample(ctx, allowed, { id: entry.id, summary: entry.summary, type: entry.type }, stamp.refs ?? []);
  await tellAboutCounts(ctx, notices);
  return entry;
});

/**
 * What the platform itself holds to when an object is saved. Every armed hard rule of the object's contract is
 * tested; which objects and fields is declared on the rule (`check`), so a new hard rule is data, not code.
 * Refuses the object where a rule says so, and returns the rules that only want the human told.
 */
/** A rule said no. That is a fact worth keeping: what stopped the co-founder, how often, is experience. */
async function ruleStopped(ctx: Ctx, rule: { key: string; title: string }, about: Ref[]) {
  await journalWrite(ctx, "fact", msg(ctx).ruleStopped(rule.title), { rule: rule.key }, { type: "rule.stopped", refs: [{ kind: "rule", key: rule.key }, ...about] });
}

async function enforceRules(ctx: Ctx, contract: string, key: string, data: unknown, refs: Ref[]) {
  const workspaceId = ctx.workspaceId;
  const db = await getDb();
  const rows = await db.select().from(s.rules).where(and(eq(s.rules.workspaceId, workspaceId), eq(s.rules.armed, true), sql`${s.rules.check} ->> 'contract' = ${contract}`)).limit(50);
  const d = (data ?? {}) as Record<string, unknown>;
  const notices = [];
  const allowed: RuleRow[] = [];
  for (const rule of rows) {
    const check = rule.check as RuleCheck | SumCheck;
    let what: string;
    // A rule that holds for this object and is kept: it let the save through (rule 2, the entry says so).
    const applies = among(d, check.when) && !exempt(d, check.unless) && (!isSum(check) || normalise(refs).some((r) => r.kind === check.per));
    if (isSum(check)) {
      const [over] = await sumExceeded(workspaceId, { check, value: rule.value }, key, data, refs);
      if (!over) { if (applies) allowed.push(rule); continue; }
      what = `Rule "${rule.title}" applies: ${check.over.contract}.${check.over.field} of ${check.per} "${over.key}" add up to ${over.sum}, with this ${contract} (${over.own}) that is ${over.sum + over.own}, above the limit of ${over.limit}${rule.unit ? ` ${rule.unit}` : ""}.`;
    } else {
      if (!ruleMet(check, rule.value, data)) { if (applies) allowed.push(rule); continue; }
      what = `Rule "${rule.title}"${rule.value == null ? "" : ` (${shown(rule.value, rule.unit)})`} applies: ${contract}.${check.field} is ${d[check.field] == null ? "missing" : JSON.stringify(d[check.field])}.`;
    }
    const effect = check.effect ?? "approval";
    if (effect === "notify") {
      notices.push(rule);
    } else if (effect === "reject") {
      await ruleStopped(ctx, rule, [{ kind: contract, key }]);
      throw new OpsError(`${what} This object is not stored.${rule.text ? ` ${rule.text}` : ""}`);
    } else {
      const field = check.approvalField ?? "approval";
      const approval = d[field];
      const item = typeof approval === "string" && /^[0-9a-f-]{36}$/i.test(approval) ? await itemGet(workspaceId, approval) : null;
      if (!item || item.direction !== "to_human" || item.kind !== "approval" || item.status !== "done") {
        await ruleStopped(ctx, rule, [{ kind: contract, key }]);
        throw new OpsError(`${what} That needs the human's approval. Ask with desk_ask (kind approval), wait for a yes, and save again with "${field}" set to the id of that question.`);
      }
    }
  }
  return { notices, allowed };
}

/**
 * For a sum rule: per shared key, what the other objects add up to, what this one adds, and the limit that
 * holds for that key (its own where the key's object carries one, otherwise the rule's). Returns the keys over
 * their limit. Reads the current state through the key index, so it costs that key's objects, not the table.
 */
async function sumExceeded(workspaceId: string, rule: { check: SumCheck; value: RuleValue | null }, key: string, data: unknown, refs: Ref[]) {
  const c = rule.check;
  const d = (data ?? {}) as Record<string, unknown>;
  if (!among(d, c.when) || exempt(d, c.unless)) return [];
  const own = typeof d[c.field] === "number" ? (d[c.field] as number) : 0;
  const out = [];
  for (const ref of normalise(refs).filter((r) => r.kind === c.per)) {
    const others = await recordsByRef(workspaceId, c.over.contract, ref);
    const sum = others.filter((o) => !(c.over.contract === c.contract && o.key === key) && among(o.data, c.over.when)).reduce((n, o) => n + (typeof o.data[c.over.field] === "number" ? (o.data[c.over.field] as number) : 0), 0);
    let limit = typeof rule.value === "number" ? rule.value : null;
    if (c.limitFrom) {
      const from = c.limitFrom;
      const own = from.contract in OWN_LIMITS ? await OWN_LIMITS[from.contract](workspaceId, ref.key, from.field) : (await recordsByRef(workspaceId, from.contract, ref, 1))[0]?.data[from.field];
      if (typeof own === "number") limit = own;
    }
    if (limit !== null && sum + own > limit) out.push({ key: ref.key, sum, own, limit });
  }
  return out;
}

/**
 * Things with a key of their own that are not objects of a contract. A sum rule may take its limit from one
 * (`limitFrom`): a project's budget holds for the expenses that carry the project's key.
 */
const OWN_LIMITS: Record<string, (workspaceId: string, key: string, field: string) => Promise<unknown>> = {
  project: async (workspaceId, key, field) => (field === "budget" ? ((await projectGet(workspaceId, key).catch(() => null))?.budget ?? null) : null),
};

// ---------- Budget: what may be spent, what was spent, and what is still to come ----------

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const monthShift = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
const amountOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
type Money = { spent: number; committed: number; planned: number };
type MoneyRule = { key: string; check: SumCheck };

/**
 * One object's money as a sum rule reads it: what the rule counts is either out (`spent`) or promised
 * (`committed`); what is only a plan does not count yet (`planned`). Which is which is said on the rule
 * (`view`), never here, so a new kind of spending needs no code.
 */
function moneyOf(rule: MoneyRule, data: Record<string, unknown>): Money {
  const c = rule.check;
  const view = moneyView(rule.key, c);
  if (!among(data, c.when)) return { spent: 0, committed: 0, planned: 0 };
  if (among(data, c.over.when)) {
    const amount = amountOf(data[c.over.field]);
    const spent = view.spent?.field ? amountOf(data[view.spent.field]) : view.spent?.when && among(data, view.spent.when) ? amount : 0;
    return { spent, committed: Math.max(amount - spent, 0), planned: 0 };
  }
  return { spent: 0, committed: 0, planned: view.planned && among(data, view.planned) ? amountOf(data[c.field]) : 0 };
}
const addMoney = (list: Money[]): Money => list.reduce((a, b) => ({ spent: a.spent + b.spent, committed: a.committed + b.committed, planned: a.planned + b.planned }), { spent: 0, committed: 0, planned: 0 });

/** What a rule's value was at a moment, read from the journal: a past month keeps the limit it had. */
async function limitAt(workspaceId: string, ruleKey: string, before: Date) {
  const [entry] = await journalQuery(workspaceId, { refs: [{ kind: "rule", key: ruleKey }], type: "rule.saved", to: before, limit: 1 });
  const value = (entry?.details as { value?: unknown } | null)?.value;
  return typeof value === "number" ? value : null;
}

/** The day and the month it is for this company, in its own time zone. */
async function localToday(workspaceId: string) {
  const ws = await getWorkspace(workspaceId);
  const d = localDate(clock(), ws.timezone);
  const day = `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  return { day, month: day.slice(0, 7) };
}

/** The sum rules that are budgets: one contract's amounts added up per month, and the brake per day. */
async function moneyRules(workspaceId: string) {
  const rules = (await ruleList(workspaceId)).flatMap((r) => (isSum(r.check) && r.check.contract === r.check.over.contract ? [{ ...r, check: r.check }] : []));
  const month = rules.filter((r) => r.check.per === "month");
  const spansAll = (r: (typeof rules)[number]) => moneyView(r.key, r.check).all === true;
  return { budgets: month.filter((r) => !spansAll(r)), cap: month.find(spansAll) ?? null, brake: rules.find((r) => r.check.per === "day") ?? null };
}

/** The unit money is counted in here: the one the company's budgets carry. */
export async function moneyUnit(workspaceId: string) {
  const { budgets, cap, brake } = await moneyRules(workspaceId);
  return [...budgets, ...(cap ? [cap] : []), ...(brake ? [brake] : [])].find((r) => r.unit)?.unit ?? "€";
}
const moneyText = async (ctx: Ctx, amount: number) => `${amount.toLocaleString(msg(ctx).locale === "de" ? "de-DE" : "en-GB", { maximumFractionDigits: 2 })} ${await moneyUnit(ctx.workspaceId)}`;

/** What makes two months' entries the same recurring cost: who is paid, or what for. */
const costName = (data: Record<string, unknown>) => String(data.vendor ?? data.what ?? data.subject ?? "").trim().toLowerCase();

/** A budget's short name: the library's for one of its own, otherwise the rule's title, which is what the human called it. */
const budgetName = (rule: { key: string; title: string }, locale: Locale) => RULE_TEMPLATES.find((t) => t.key === rule.key)?.label?.[locale] ?? rule.title;
/** A category's name where it has no budget: the library's where the library knows the word, otherwise the word. */
const categoryName = (word: string, locale: Locale) => RULE_TEMPLATES.find((t) => categoryOf(t.check) === word)?.label?.[locale] ?? word;
/** The check every expense is read with where no budget of its own applies: the library's ceiling on the month. */
const ALL_EXPENSES = { key: MONTH_CAP_RULE, check: RULE_TEMPLATES.find((t) => t.key === MONTH_CAP_RULE)!.check as SumCheck };

/**
 * The budget of one month. On top the total budget (a sum rule across all categories, where the company set
 * one), then one budget per category: what may go out, what went out, what is promised, what is planned, what
 * is left, and for a month that is not over what it will come to. Expenses in a category that has no budget
 * are listed apart, so nothing slips through unseen; they count against the total only. The forecast only adds
 * up what is known: spent, promised, planned, and costs marked recurring last month that this month has not
 * seen yet. It never projects from the pace so far. A past month is shown against the budget it had then.
 * Counts and reads; decides nothing. It sees what was recorded as an expense or a campaign, nothing else.
 */
/** A month an access narrowed to a period may look at, or the refusal that names the period. */
function scopeMonthCheck(scope: AccessScope | undefined, month: string) {
  if (!scopeMonth(scope, month)) throw new OpsError(`This access sees ${scope?.from ?? "…"} to ${scope?.to ?? "…"} only. Give a month within it.`);
}

export async function budgetView(workspaceId: string, opts: { month?: string; scope?: AccessScope } = {}) {
  const today = await localToday(workspaceId);
  const month = opts.month ?? today.month;
  if (!MONTH.test(month)) throw new OpsError("Give the month as YYYY-MM.");
  scopeMonthCheck(opts.scope, month);
  const locale = (await getWorkspace(workspaceId)).locale;
  const { budgets, cap: capRule, brake } = await moneyRules(workspaceId);
  const loaded = new Map<string, Promise<Awaited<ReturnType<typeof recordsByRef>>>>();
  const load = (contract: string, kind: string, key: string) => {
    const id = `${contract}\u0000${kind}\u0000${key}`;
    if (!loaded.has(id)) loaded.set(id, recordsByRef(workspaceId, contract, { kind, key }, 2000));
    return loaded.get(id)!;
  };
  const ahead = month >= today.month;
  const row = async (rule: (typeof budgets)[number]) => {
    const objects = await load(rule.check.contract, "month", month);
    const money = addMoney(objects.map((o) => moneyOf(rule, o.data)));
    // A cost marked recurring last month that this month does not show yet is still to come.
    let expected = 0;
    if (ahead) {
      const here = new Set(objects.filter((o) => among(o.data, rule.check.when)).map((o) => costName(o.data)));
      for (const o of await load(rule.check.contract, "month", monthShift(month, -1))) {
        if (o.data.recurring === true && among(o.data, rule.check.when) && among(o.data, rule.check.over.when) && !here.has(costName(o.data))) expected += amountOf(o.data[rule.check.over.field]);
      }
    }
    const limit = month < today.month ? await limitAt(workspaceId, rule.key, new Date(`${monthShift(month, 1)}-01T00:00:00Z`)) : typeof rule.value === "number" ? rule.value : null;
    const counted = money.spent + money.committed;
    const forecast = ahead ? counted + money.planned + expected : null;
    return { key: rule.key, name: budgetName(rule, locale), category: categoryOf(rule.check), title: rule.title, unit: rule.unit, armed: rule.armed, contract: rule.check.contract, limit, ...money, expected, left: limit === null ? null : limit - counted, forecast, over: limit !== null && counted > limit, willBeOver: limit !== null && forecast !== null && forecast > limit };
  };
  const rows = await Promise.all(budgets.map(row));
  // The total budget counts every expense, whatever its category; it stands above the budgets and is never added to them.
  const cap = capRule ? await row(capRule) : null;
  // Expenses whose category has no budget, by category. They are held by the total budget only.
  const contract = ALL_EXPENSES.check.contract;
  const covered = budgets.filter((r) => r.check.contract === contract);
  const loose = (await load(contract, "month", month)).filter((o) => !covered.some((r) => among(o.data, r.check.when)));
  const unbudgeted = [...Map.groupBy(loose, (o) => String(o.data.category ?? ""))].flatMap(([word, list]) => {
    const money = addMoney(list.map((o) => moneyOf(ALL_EXPENSES, o.data)));
    return money.spent + money.committed + money.planned > 0 ? [{ key: budgetKey(word), category: word, name: categoryName(word, locale), ...money }] : [];
  }).sort((a, b) => b.spent + b.committed - (a.spent + a.committed));
  const sum = <T,>(list: T[], pick: (r: T) => number | null) => list.reduce((n, r) => n + (pick(r) ?? 0), 0);
  const all = [...rows, ...unbudgeted];
  const total = { limit: sum(rows, (r) => r.limit), spent: sum(all, (r) => r.spent), committed: sum(all, (r) => r.committed), planned: sum(all, (r) => r.planned), expected: sum(rows, (r) => r.expected), forecast: ahead ? sum(rows, (r) => r.forecast) + sum(unbudgeted, (r) => r.spent + r.committed + r.planned) : null };
  // The safeguard across all budgets, for today only: it is what stops a night of many small decisions.
  const day = brake && month === today.month ? { key: brake.key, name: budgetName(brake, locale), title: brake.title, unit: brake.unit, armed: brake.armed, limit: typeof brake.value === "number" ? brake.value : null, counted: addMoney((await load(brake.check.contract, "day", today.day)).map((o) => moneyOf(brake, o.data))) } : null;
  const open = (await projectList(workspaceId, "open")).slice(0, 50);
  const projects = (await Promise.all(open.map(async (p) => ({ id: p.id, title: p.title, start: p.start, due: p.due, ...(await projectMoney(workspaceId, p)) })))).filter((p) => p.budget !== null || p.spent + p.committed + p.planned > 0);
  return { month, thisMonth: today.month, today: today.day, unit: [...(cap ? [cap] : []), ...rows].find((r) => r.unit)?.unit ?? day?.unit ?? "€", cap, budgets: rows, unbudgeted, total, day: day ? { ...day, counted: day.counted.spent + day.counted.committed } : null, projects };
}

/**
 * One budget opened: the objects of the month behind its numbers, newest first, and the six months before with
 * the budget each had. Also for a category without a budget, by the key its budget would have. Worked out
 * when someone opens the row, not for every row on the page.
 */
export async function budgetEntries(workspaceId: string, budget: string, opts: { month?: string; scope?: AccessScope } = {}) {
  const today = await localToday(workspaceId);
  const month = opts.month ?? today.month;
  if (!MONTH.test(month)) throw new OpsError("Give the month as YYYY-MM.");
  scopeMonthCheck(opts.scope, month);
  const locale = (await getWorkspace(workspaceId)).locale;
  const money = await moneyRules(workspaceId);
  const word = /^spend_([a-z][a-z0-9_]*)_month$/.exec(budget)?.[1];
  const stored = [...money.budgets, ...(money.cap ? [money.cap] : [])].find((r) => r.key === budget);
  const rule = stored ?? (word ? { key: budget, title: categoryName(word, locale), unit: await moneyUnit(workspaceId), value: null, check: categoryCheck(word) } : null);
  if (!rule) throw new OpsError(`"${budget}" is not a budget. budget_read without budget lists them by key.`);
  const c = rule.check;
  const items = (await recordsByRef(workspaceId, c.contract, { kind: "month", key: month }, 2000)).flatMap((o) => {
    const m = moneyOf(rule, o.data);
    const amount = m.spent + m.committed + m.planned;
    if (!among(o.data, c.when) || (amount === 0 && !among(o.data, c.over.when))) return [];
    const text = (field: string) => (typeof o.data[field] === "string" && o.data[field] ? (o.data[field] as string) : null);
    return [{ contract: c.contract, key: o.key, what: text("what") ?? text("subject") ?? text("title") ?? o.key, ...m, state: m.planned > 0 ? ("planned" as const) : m.committed > 0 ? ("committed" as const) : ("spent" as const), day: text("day") ?? text("start"), vendor: text("vendor") ?? text("channel"), approval: text(c.approvalField ?? "approval"), project: text("project"), recurring: o.data.recurring === true }];
  }).sort((a, b) => (b.day ?? "").localeCompare(a.day ?? "")).slice(0, 200);
  const history = [];
  for (let back = 6; back >= 1; back--) {
    const m = monthShift(month, -back);
    if (!scopeMonth(opts.scope, m)) continue;
    const then = addMoney((await recordsByRef(workspaceId, c.contract, { kind: "month", key: m }, 2000)).map((o) => moneyOf(rule, o.data)));
    history.push({ month: m, limit: !stored ? null : m < today.month ? await limitAt(workspaceId, rule.key, new Date(`${monthShift(m, 1)}-01T00:00:00Z`)) : typeof rule.value === "number" ? rule.value : null, spent: then.spent, committed: then.committed });
  }
  return { key: rule.key, name: stored ? budgetName(stored, locale) : rule.title, unit: rule.unit, month, items, history };
}

/**
 * Which budget someone means. A budget is said by its key, by a category's word (tools), by its name in either
 * language (Tools und Abos), or as "total" for the whole month and "day" for the safeguard. What matches none
 * of the company's budgets nor the library's is a category of the company's own: its name is what was said,
 * its word the name in lower case.
 */
async function budgetTarget(workspaceId: string, said: string) {
  const text = said.trim();
  const alias = text.toLowerCase() === "total" ? MONTH_CAP_RULE : text.toLowerCase() === "day" ? "spend_day" : text;
  const money = await moneyRules(workspaceId);
  const have = [...money.budgets, ...(money.cap ? [money.cap] : []), ...(money.brake ? [money.brake] : [])];
  const library = inPack(RULE_TEMPLATES, await packOf(workspaceId)).filter((t) => isSum(t.check) && t.check.contract === t.check.over.contract && (t.check.per === "month" || t.check.per === "day"));
  const word = slug(alias);
  const libraryMatch = library.find((t) => t.key === alias || categoryOf(t.check) === word || (t.label && Object.values(t.label).some((name) => slug(name) === word)));
  const there = have.find((r) => r.key === alias || r.key === libraryMatch?.key || categoryOf(r.check) === word || slug(r.title) === word);
  if (there) return { kind: "existing" as const, rule: there };
  if (libraryMatch) return { kind: "library" as const, template: libraryMatch };
  if (!/^[a-z][a-z0-9_]*$/.test(word)) throw new OpsError("Give the budget a name that begins with a letter, for example Freelancers.");
  return { kind: "own" as const, word, name: text.slice(0, 60) };
}

/**
 * What can be added on the Budget page: the library's budgets this company does not have yet as suggestions,
 * the categories an expense can be entered into (those with a budget and the library's), whether there is a
 * total budget, and the projects an expense can be entered for.
 */
export async function budgetChoices(workspaceId: string) {
  const [have, pack, projects] = await Promise.all([ruleList(workspaceId), packOf(workspaceId), projectList(workspaceId, "open")]);
  const locale = (await getWorkspace(workspaceId)).locale;
  const there = new Set(have.map((r) => r.key));
  const library = inPack(RULE_TEMPLATES, pack).filter((t) => isSum(t.check) && t.check.per === "month" && t.check.contract === t.check.over.contract);
  const suggestions = library.filter((t) => !there.has(t.key) && !(isSum(t.check) && t.check.view?.all)).map((t) => ({ key: t.key, name: t.label?.[locale] ?? t.title[locale], unit: t.unit ?? "", suggested: typeof t.value === "number" ? t.value : 0 }));
  // An expense names its category by a word; the budget gives that word its name for the human.
  const categories = new Map<string, string>();
  for (const r of have) { const word = categoryOf(r.check); if (word) categories.set(word, budgetName(r, locale)); }
  for (const t of library) { const word = categoryOf(t.check); if (word && !categories.has(word)) categories.set(word, t.label?.[locale] ?? word); }
  return { suggestions, hasTotal: there.has(MONTH_CAP_RULE), categories: [...categories].map(([value, name]) => ({ value, name })), projects: projects.map((p) => ({ id: p.id, title: p.title })) };
}

/**
 * The human sets a budget: the total for the month, one of the library's, one the company has (which changes
 * its amount), or one of their own by a name they choose. A budget is a rule that adds up the expenses of its
 * category per month and holds at once. What it adds up comes along where it is missing.
 */
export const budgetSet = act(async function budgetSet(ctx: Ctx, b: { budget: string; limit: number }) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human sets a budget. Propose one with budget_propose.");
  if (!Number.isFinite(b.limit) || b.limit < 0) throw new OpsError("A budget is an amount of zero or more.");
  const target = await budgetTarget(ctx.workspaceId, b.budget);
  if (target.kind === "existing") return ruleSave(ctx, { key: target.rule.key, kind: "value", title: target.rule.title, value: b.limit });
  if (target.kind === "library") {
    const t = target.template;
    if (isSum(t.check)) await contractAddTemplates(ctx, [t.check.contract]);
    const [added] = await ruleAddTemplates(ctx, [t.key]);
    return added.value === b.limit ? added : ruleSave(ctx, { key: t.key, kind: "value", title: added.title, value: b.limit });
  }
  await contractAddTemplates(ctx, ["expense"]);
  return ruleSave(ctx, { key: budgetKey(target.word), kind: "value", title: target.name, text: msg(ctx).budgetOwnText(target.name, target.word), value: b.limit, unit: await moneyUnit(ctx.workspaceId), area: "steering", check: categoryCheck(target.word), armed: true });
});

/**
 * An expense said in plain fields instead of as an object: the Budget page's form for the human and
 * `budget_record` for the co-founder. It becomes an ordinary expense through `recordUpsert`, so contract,
 * budgets and journal hold as for any other. Without a key it is new; with the key of one that exists, the
 * fields given change it (planned, then approved, then spent). Its category may be said by word or by name;
 * one that matches no budget is a category of its own, held by the total budget only. For the co-founder the
 * rules answer as always: above a budget it needs the human's yes. A human who enters one above a budget is
 * told so in plain words before anything is saved, because they are also the one who can raise it.
 */
export const expenseRecord = act(async function expenseRecord(ctx: Ctx, e: { key?: string; category?: string; what?: string; amount?: number; day?: string; status?: "planned" | "approved" | "spent" | "cancelled"; vendor?: string; project?: string; recurring?: boolean; approval?: string; about?: string }) {
  await contractAddTemplates(ctx, ["expense"]);
  const before = e.key ? ((await recordGet(ctx.workspaceId, "expense", e.key))?.data as Record<string, unknown> | undefined) : undefined;
  if (e.key && !before) throw new OpsError(`There is no expense "${e.key}". Leave key out to record a new one.`);
  const what = (e.what ?? (before?.what as string | undefined) ?? "").trim().slice(0, 200);
  if (!what) throw new OpsError("Say what the money was for.");
  const amount = e.amount ?? (before?.amount as number | undefined);
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) throw new OpsError("Give the amount as a number above zero.");
  let category = before?.category as string | undefined;
  if (e.category?.trim()) {
    const target = await budgetTarget(ctx.workspaceId, e.category);
    const word = target.kind === "own" ? target.word : categoryOf(target.kind === "existing" ? target.rule.check : target.template.check);
    if (!word) throw new OpsError("Name the category the money is for (tools, refunds, a category of your own), not the total budget.");
    category = word;
  }
  if (!category) throw new OpsError("Name the category it is paid from.");
  const day = e.day || (before?.day as string | undefined) || (await localToday(ctx.workspaceId)).day;
  if (!DAY.test(day)) throw new OpsError("Give the day as YYYY-MM-DD.");
  if (e.project) await projectGet(ctx.workspaceId, e.project);
  const human = ctx.actor.startsWith("human:");
  const data: Record<string, unknown> = { ...(before ?? {}), category, what, amount, month: day.slice(0, 7), day, status: e.status ?? (before?.status as string | undefined) ?? (human ? "spent" : "planned") };
  for (const [field, value] of Object.entries({ vendor: e.vendor?.trim().slice(0, 120), project: e.project, approval: e.approval, about: e.about?.trim().slice(0, 200) })) if (value) data[field] = value;
  if (e.recurring !== undefined) { if (e.recurring) data.recurring = true; else delete data.recurring; }
  const key = e.key ?? `${category}:${day}-${slug(what).slice(0, 24) || "expense"}-${randomBytes(2).toString("hex")}`;
  if (human) {
    const contract = await contractGet(ctx.workspaceId, "expense");
    const refs = objectRefs("expense", contract.refs, data);
    const locale = msg(ctx).locale;
    for (const rule of await ruleList(ctx.workspaceId)) {
      if (!rule.armed || !isSum(rule.check) || rule.check.contract !== "expense" || (rule.check.effect ?? "approval") === "notify") continue;
      const [over] = await sumExceeded(ctx.workspaceId, { check: rule.check, value: rule.value }, key, data, refs);
      if (over) throw new OpsError(`This takes "${budgetName(rule, locale)}" to ${over.sum + over.own}, above its budget of ${over.limit}${rule.unit ? ` ${rule.unit}` : ""}. Raise the budget first, or enter it as planned.`);
    }
  }
  return recordUpsert(ctx, "expense", key, data);
});

/**
 * The co-founder proposes a budget: for a category the company has, one of the library's, one of the company's
 * own by a new name, the total for the month ("total") or the safeguard per day ("day"). It is a rule proposal
 * like any other (`rulePropose`), said in the words of the Budget page; the human's yes sets it, and a new
 * budget holds at once.
 */
export const budgetPropose = act(async function budgetPropose(ctx: Ctx, p: { budget: string; limit: number; reason: string }) {
  if (!Number.isFinite(p.limit) || p.limit < 0) throw new OpsError("A budget is an amount of zero or more.");
  const target = await budgetTarget(ctx.workspaceId, p.budget);
  const locale = msg(ctx).locale;
  const unit = await moneyUnit(ctx.workspaceId);
  const heading = async (name: string, perDay = false) => msg(ctx).budgetLimitProposal(name, await moneyText(ctx, p.limit), perDay);
  if (target.kind === "existing") return rulePropose(ctx, { key: target.rule.key, kind: "value", title: target.rule.title, value: p.limit, unit: target.rule.unit, reason: p.reason, heading: await heading(budgetName(target.rule, locale), target.rule.check.per === "day") });
  if (target.kind === "library") { const t = target.template; return rulePropose(ctx, { key: t.key, kind: "value", title: t.title[locale], value: p.limit, unit: t.unit ?? unit, reason: p.reason, heading: await heading(t.label?.[locale] ?? t.title[locale], isSum(t.check) && t.check.per === "day") }); }
  await contractAddTemplates(ctx, ["expense"]);
  return rulePropose(ctx, { key: budgetKey(target.word), kind: "value", title: target.name, text: msg(ctx).budgetOwnText(target.name, target.word), value: p.limit, unit, check: categoryCheck(target.word), armed: true, reason: p.reason, heading: await heading(target.name) });
});

/**
 * What a project has cost so far against its budget: the expenses that carry its key, read the way the rule
 * that holds a project to its budget reads them. Works whether or not the company has that rule.
 */
export async function projectMoney(workspaceId: string, project: { id: string; budget: number | null }) {
  const check = RULE_TEMPLATES.find((t) => t.key === PROJECT_BUDGET_RULE)!.check as SumCheck;
  const rule = { key: PROJECT_BUDGET_RULE, check };
  const money = addMoney((await recordsByRef(workspaceId, check.over.contract, { kind: "project", key: project.id }, 2000)).map((o) => moneyOf(rule, o.data)));
  const counted = money.spent + money.committed;
  return { budget: project.budget, ...money, left: project.budget === null ? null : project.budget - counted, over: project.budget !== null && counted > project.budget };
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { type Money, allowedRefs, countGate, enforceCounts, enforceRules, moneyText, plainChanges, ruleControlSample, shown, tellAboutCounts };
