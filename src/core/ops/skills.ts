import { type Trigger } from "../triggers";
import { getDb, schema as s } from "@/db";
import { and, eq, sql, or, desc } from "drizzle-orm";
import { SKILL_TEMPLATES, ROLE_TEMPLATES, type RoleTemplate, teamFor, standardSkills } from "../skill-templates";
import { RULE_TEMPLATES } from "../rule-templates";
import { CONTRACT_TEMPLATES } from "../contract-templates";
import { KNOWLEDGE_TEMPLATES } from "../knowledge-templates";
import { inPack, PACK, shaped, type PackKey } from "../packs";
import { standardKpis } from "../kpi-templates";
import { type OwnMember } from "@/db/schema";
import { BRAND } from "@/core/brand";
import { messages } from "../messages";
import { type Ctx, OpsError, act, msg } from "./base";
import { getWorkspace } from "./workspace";
import { WORK_CONTRACT, WORK_CONTRACT_SKILL } from "./nudge";
import { oneLine } from "./mirror";
import { clock } from "./operator";
import { isObj, journalQuery, journalWrite } from "./journal";
import { contractAddTemplates } from "./records";
import { itemCreate } from "./desk";
import { COFOUNDER_KEY, HANDOVER_RULES, dayIn } from "./tasks";
import { STAGE, stageCheck } from "./buildouts";
import { docAddTemplates, docsForSkill, experience } from "./briefing";
import { scheduleSetActive } from "./timetable";
import { agentKey, memberNamed, ownAgentNames } from "./work-reports";
import { ruleAddTemplates, ruleList } from "./rules";
import { SHARED_MAIL_DOMAINS } from "./contacts";
import { syncAllSkillSchedules, syncSkillSchedule } from "./journey";

// ---------- Skills & team ----------

export type SkillInput = { key?: string; name: string; category?: string; summary: string; body: string; kpis?: string[]; trigger?: Trigger };
const slug = (name: string) => name.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);

export async function skillList(workspaceId: string, opts: { activeOnly?: boolean } = {}) {
  const db = await getDb();
  return db
    .select()
    .from(s.skills)
    .where(and(eq(s.skills.workspaceId, workspaceId), opts.activeOnly ? eq(s.skills.active, true) : undefined))
    .orderBy(s.skills.category, s.skills.name);
}

/** A skill's body is handed over in pieces of this many characters (`skillBodyPage`), so no app cuts a long one. */
export const SKILL_BODY = { pageChars: 8000 } as const;
/**
 * One piece of a long text from `offset`, whole lines where it can, and where the next piece starts (`part.next`).
 * A text that fits comes whole without `part`. Used wherever a tool hands over a text that may be longer than an
 * answer holds (a skill's body, a document, a knowledge entry), so it is read on instead of cut.
 */
export function textPage(text: string, offset = 0, size: number = SKILL_BODY.pageChars) {
  const from = Math.max(0, Math.min(offset, text.length));
  let to = Math.min(text.length, from + size);
  if (to < text.length) { const nl = text.lastIndexOf("\n", to); if (nl > from + size / 2) to = nl + 1; }
  return { text: text.slice(from, to), ...(from > 0 || to < text.length ? { part: { from, to, of: text.length, ...(to < text.length ? { next: to } : {}) } } : {}) };
}
/** One piece of a skill's body from `offset`, whole lines where it can, and where the next piece starts. */
export function skillBodyPage(body: string, offset = 0) {
  const p = textPage(body, offset);
  return { body: p.text, ...(p.part ? { bodyPart: p.part } : {}) };
}

export async function skillGet(workspaceId: string, key: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.skills).where(and(eq(s.skills.workspaceId, workspaceId), eq(s.skills.key, key)));
  if (!row) throw new OpsError(`Skill "${key}" does not exist. Use skill_list to see the skills.`);
  return row;
}

/**
 * The active skills as documents in the Agent Skills format (a `SKILL.md` with name and description on top),
 * for applications that load skills by themselves instead of calling `skill_get`. Each carries what
 * `skill_get` delivers: the procedure, this company's rules for it and its knowledge. A team member gets
 * its own skills only. The name is the key with hyphens, as the format wants it.
 */
export async function skillDocuments(workspaceId: string, roleKey?: string) {
  const [skills, roles] = await Promise.all([skillList(workspaceId, { activeOnly: true }), roleKey ? roleList(workspaceId) : []]);
  const mine = roleKey ? new Set(roles.find((r) => r.key === roleKey)?.skillKeys ?? []) : null;
  const oneLine = (v: string) => v.replace(/\s+/g, " ").trim();
  // First the contract every AI keeps, so an application that loads skills by itself has it before any procedure.
  const contract = { key: "work_contract", name: "work-contract", description: WORK_CONTRACT_SKILL.description, markdown: `---\nname: work-contract\ndescription: ${JSON.stringify(WORK_CONTRACT_SKILL.description)}\n---\n\n# ${WORK_CONTRACT_SKILL.title}\n\n${WORK_CONTRACT}\n` };
  return [contract, ...(await Promise.all(
    skills.filter((k) => !mine || mine.has(k.key)).map(async (k) => {
      const [rules, docs] = await Promise.all([ruleList(workspaceId, { skill: k.key }), docsForSkill(workspaceId, k.key)]);
      const name = k.key.replace(/_/g, "-").slice(0, 64);
      const description = oneLine(k.summary || k.name).slice(0, 1000);
      const ruleLines = rules.map((r) => `- **${oneLine(r.title)}**${r.kind === "value" && r.value != null ? `: ${Array.isArray(r.value) ? r.value.join(", ") : r.value}${r.unit ? ` ${r.unit}` : ""}` : ""}. ${oneLine(r.text)}${r.check && r.armed ? " (enforced: an object against it is refused)" : ""} [rule \`${r.key}\`]`);
      const guidelines = docs.filter((d) => "body" in d && d.body);
      const lookups = docs.filter((d) => !("body" in d && d.body));
      const markdown = [
        `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---`,
        `# ${k.name}`,
        k.body.trim(),
        ...(ruleLines.length ? ["## This company's rules for this work", "Where the procedure names a number or a limit, the rule's value is the one that holds.", ruleLines.join("\n")] : []),
        ...guidelines.flatMap((d) => [`## ${d.title}`, String((d as { body?: string }).body).trim()]),
        ...(lookups.length ? ["## Look up when needed", lookups.map((d) => `- ${d.title} (${d.kind}): read it with knowledge_read, id \`${d.id}\``).join("\n")] : []),
      ].join("\n\n") + "\n";
      return { key: k.key, name, description, markdown };
    }),
  ))];
}

/**
 * Activates skills from the library. A skill that was edited keeps its text; it is only switched on again.
 * A skill brings what it needs: its rules, the library contracts it works with and the knowledge documents
 * that name it. Nothing the company already has is overwritten.
 */
export const skillAddTemplates = act(async function skillAddTemplates(ctx: Ctx, keys: string[]) {
  const db = await getDb();
  const locale = msg(ctx).locale;
  const pack = await packOf(ctx.workspaceId);
  const added = [];
  for (const t of SKILL_TEMPLATES.filter((t) => keys.includes(t.key))) {
    const [had] = await db.select({ id: s.skills.id }).from(s.skills).where(and(eq(s.skills.workspaceId, ctx.workspaceId), eq(s.skills.key, t.key)));
    const [row] = await db
      .insert(s.skills)
      .values({ workspaceId: ctx.workspaceId, key: t.key, name: t.name[locale], category: t.category, summary: t.summary[locale], body: t.body[locale], kpis: t.kpis, trigger: t.trigger, updatedBy: ctx.actor })
      // A skill that existed before triggers gets the library's suggestion; one that has its own keeps it.
      .onConflictDoUpdate({ target: [s.skills.workspaceId, s.skills.key], set: { active: true, trigger: sql`coalesce(${s.skills.trigger}, ${JSON.stringify(t.trigger)}::jsonb)` } })
      .returning();
    // A skill added later joins the role the library puts it in, if the workspace has that role, so its
    // timetable entry and its place in the team follow without a second step. A member that comes with every
    // co-founder (the coach) comes with its skill, also into a company that began before it existed.
    const home = ROLE_TEMPLATES.find((r) => r.skills.includes(t.key));
    if (home) {
      if (home.always) await roleFromLibrary(ctx, home);
      const [role] = await db.select().from(s.roles).where(and(eq(s.roles.workspaceId, ctx.workspaceId), eq(s.roles.key, home.key)));
      if (role && !role.skillKeys.includes(t.key)) await db.update(s.roles).set({ skillKeys: [...role.skillKeys, t.key] }).where(eq(s.roles.id, role.id));
    }
    await syncSkillSchedule(ctx, row);
    // The company's rules for this skill come with it, at the library's suggested values.
    await ruleAddTemplates(ctx, RULE_TEMPLATES.filter((r) => !r.onRequest && (r.skills.includes(t.key) || r.skills.length === 0)).map((r) => r.key));
    // So does what it works with: the kinds of objects it names and the documents it looks up, as questions
    // still to be answered. What the company already has is left as it is.
    // A skill may come from another collection's library: what it needs is taken by name, wherever it is listed.
    // Besides those it declares, the kinds of objects its steps work with: a skill of another collection may
    // take for granted what is a starter there and not here.
    const named = [...t.body.en.matchAll(/record_(?:query|save) on [“"]([a-z_]+)[”"]/g)].map((m) => m[1]);
    const contracts = await contractAddTemplates(ctx, CONTRACT_TEMPLATES.filter((c) => t.contracts?.includes(c.name) || named.includes(c.name)).map((c) => c.name));
    const documents = await docAddTemplates(ctx, KNOWLEDGE_TEMPLATES.filter((k) => k.skills.includes(t.key) && (inPack([k], pack).length > 0 || (k.pack ?? "commerce") === (t.pack ?? "commerce"))).map((k) => k.key));
    await journalWrite(ctx, "decision", msg(ctx).skillAdded(row.name), { key: row.key, ...(had ? {} : { name: row.name, summary: row.summary, body: row.body, kpis: row.kpis, trigger: row.trigger, category: row.category, before: null }), ...(contracts.length ? { contracts: contracts.map((c) => c.name) } : {}), ...(documents.length ? { documents: documents.map((d) => ({ id: d.id, title: d.title })) } : {}) }, { type: "skill.activated", refs: [{ kind: "skill", key: row.key }, ...contracts.map((c) => ({ kind: "contract", key: c.name })), ...documents.map((d) => ({ kind: "doc", key: d.id }))] });
    added.push(row);
  }
  return added;
});

/**
 * The whole library of skills, of every collection: a company's collection decides what it starts with, not what
 * it may take. Each with the member it belongs to, whether that member is in the team, whether the company has
 * it switched on, and whether it is of the company's own collection (listed first).
 */
export async function skillLibrary(ctx: Ctx) {
  const locale = msg(ctx).locale;
  const db = await getDb();
  const [have, pack, team] = await Promise.all([db.select({ key: s.skills.key, active: s.skills.active }).from(s.skills).where(eq(s.skills.workspaceId, ctx.workspaceId)), packOf(ctx.workspaceId), db.select({ key: s.roles.key }).from(s.roles).where(eq(s.roles.workspaceId, ctx.workspaceId))]);
  const active = new Set(have.filter((k) => k.active).map((k) => k.key));
  const own = new Set(inPack(SKILL_TEMPLATES, pack).map((t) => t.key));
  return [...SKILL_TEMPLATES]
    .sort((a, b) => Number(own.has(b.key)) - Number(own.has(a.key)))
    .map((t) => {
      const member = ROLE_TEMPLATES.find((r) => r.skills.includes(t.key))?.key ?? null;
      return { key: t.key, name: t.name[locale], area: t.category, summary: t.summary[locale], trigger: t.trigger.kind, standard: Boolean(t.standard), member, memberInTeam: member ? team.some((r) => r.key === member) : null, ownKind: own.has(t.key), added: active.has(t.key) };
    });
}

/**
 * Skills the platform suggests to a company, each with why, counted from what is there and never thought up:
 * work its first day's answers call for that it does not have (a member preselected by an answer, a skill the
 * answers add), and skills that feed a KPI standing off its target. At most `SKILL_SUGGESTIONS`.
 */
export async function skillSuggestions(workspaceId: string) {
  const db = await getDb();
  const [have, pack, past, [hired]] = await Promise.all([
    db.select({ key: s.skills.key, active: s.skills.active }).from(s.skills).where(eq(s.skills.workspaceId, workspaceId)),
    packOf(workspaceId),
    experience(workspaceId),
    journalQuery(workspaceId, { type: "cofounder.hired", limit: 1 }),
  ]);
  const active = new Set(have.filter((k) => k.active).map((k) => k.key));
  const out: { key: string; reason: { kind: "answer"; choice: string; option: string } | { kind: "answers" } | { kind: "kpi"; kpi: string; name: string } }[] = [];
  const add = (key: string, reason: (typeof out)[number]["reason"]) => {
    if (!active.has(key) && !out.some((o) => o.key === key) && SKILL_TEMPLATES.some((t) => t.key === key)) out.push({ key, reason });
  };
  // The first day's answers are journalled beside the other details, each under its question's key.
  const said = (hired?.details ?? {}) as Record<string, unknown>;
  const choices: Record<string, string> = {};
  for (const c of PACK[pack].choices) if (typeof said[c.key] === "string" && said[c.key]) choices[c.key] = said[c.key] as string;
  // A member an answer preselects, whose standard work the company does not have.
  for (const r of inPack(ROLE_TEMPLATES, pack)) {
    const w = r.suggestedWhen;
    const hit = w ? (choices[w.choice] ?? "").split(",").find((v) => w.is.includes(v)) : undefined;
    if (w && hit) for (const key of r.skills) if (SKILL_TEMPLATES.find((t) => t.key === key)?.standard) add(key, { kind: "answer", choice: w.choice, option: hit });
  }
  for (const key of shaped(pack, { choices }).add) add(key, { kind: "answers" });
  // A figure off its target that a skill of the library feeds.
  for (const k of past.offTarget) for (const t of SKILL_TEMPLATES.filter((t) => t.kpis.includes(k.key))) add(t.key, { kind: "kpi", kpi: k.key, name: k.kpi });
  // Taken in turns from each kind of reason, so one reason cannot crowd out the others.
  const byKind = ["answer", "kpi", "answers"].map((kind) => out.filter((o) => o.reason.kind === kind));
  const mixed: typeof out = [];
  for (let i = 0; mixed.length < Math.min(SKILL_SUGGESTIONS, out.length); i++) for (const list of byKind) if (list[i] && mixed.length < SKILL_SUGGESTIONS) mixed.push(list[i]);
  return mixed;
}
export const SKILL_SUGGESTIONS = 5;

/** The human says in their own words what a skill should do; the connected agent finds or writes it. */
export const skillDictate = act(async function skillDictate(ctx: Ctx, sentence: string) {
  const text = sentence.trim();
  if (text.length < 8) throw new OpsError("Say in a full sentence what the skill should do.");
  return itemCreate(ctx, { direction: "to_agent", kind: "task", title: msg(ctx).skillDictated(text.length > 90 ? `${text.slice(0, 90)}…` : text), body: msg(ctx).skillDictateBody(text) });
});

/**
 * Takes one skill from the library, with what it needs (`skillAddTemplates`): its rules at the library's
 * values, the kinds of objects it names and its knowledge documents as questions. One that is switched on is
 * left alone; one that was switched off comes back as the company left it.
 */
export const skillAdd = act(async function skillAdd(ctx: Ctx, key: string) {
  if (!SKILL_TEMPLATES.some((t) => t.key === key)) throw new OpsError(`The library has no skill "${key}". skill_templates shows what is on offer.`);
  const db = await getDb();
  const [was] = await db.select({ active: s.skills.active }).from(s.skills).where(and(eq(s.skills.workspaceId, ctx.workspaceId), eq(s.skills.key, key)));
  if (was?.active) return { added: false as const, key, note: "This skill is already active and was left as it is. Load it with skill_get; improve it with skill_save and its key." };
  const rulesBefore = new Set((await ruleList(ctx.workspaceId)).map((r) => r.key));
  const [row] = await skillAddTemplates(ctx, [key]);
  const rules = (await ruleList(ctx.workspaceId)).filter((r) => !rulesBefore.has(r.key)).map((r) => ({ key: r.key, title: r.title, value: r.value, unit: r.unit, enforced: Boolean(r.check && r.armed) }));
  if (key === STAGE.reviewSkill) await stageCheck(ctx);
  return { added: true as const, key, name: row.name, trigger: row.trigger, ...(rules.length ? { rules, note: "These rules came with the skill at the library's suggested values and hold from now on. Tell the human; a different value is proposed with rule_propose." } : {}) };
});

/** Puts a member of the library into the team, in the company's language. One that is there stays as it is. */
async function roleFromLibrary(ctx: Ctx, r: RoleTemplate) {
  const db = await getDb();
  const locale = msg(ctx).locale;
  const [row] = await db
    .insert(s.roles)
    // The clock of the moment, not the action's start: members added together keep the order they were added in.
    .values({ workspaceId: ctx.workspaceId, key: r.key, name: r.name[locale], description: r.description[locale], skillKeys: r.skills, createdAt: sql`clock_timestamp()` })
    .onConflictDoNothing()
    .returning();
  if (row) await journalWrite(ctx, "decision", msg(ctx).roleSaved(row.name), { key: row.key, name: row.name, description: row.description, skills: row.skillKeys }, { type: "role.saved", refs: [{ kind: "role", key: row.key }] });
}

/** The standard set: the skills every business needs and the starter team that uses them. The rest stays in the library. */
/**
 * The standard set for the work that was handed over (`only`: team members' keys; all when left out): the
 * standard skills of those members, of the members that always come (the coach) and the ones no member owns
 * (the daily report, the weekly review), and the standard KPIs except those that only skills left out would feed.
 */
function standardFor(pack: PackKey, only?: string[], answers?: Parameters<typeof shaped>[1]) {
  const team = inPack(ROLE_TEMPLATES, pack);
  const mine = teamFor(pack, only);
  const left = new Set(team.filter((r) => !mine.includes(r)).flatMap((r) => r.skills));
  const kept = new Set(mine.flatMap((r) => r.skills));
  const standard = standardSkills(pack);
  // What the kind of business adds to or takes from the standard set, as its collection says. A skill only comes if its team member does.
  const { add, drop } = shaped(pack, answers);
  const known = new Set(SKILL_TEMPLATES.map((t) => t.key));
  const skills = [...new Set([...standard, ...add])].filter((k) => known.has(k) && !drop.has(k) && (!left.has(k) || kept.has(k)));
  const fed = (keys: string[]) => new Set(SKILL_TEMPLATES.filter((t) => keys.includes(t.key)).flatMap((t) => t.kpis));
  const [by, lost] = [fed(skills), fed(standard.filter((k) => !skills.includes(k)))];
  return { skills, kpis: standardKpis(pack).filter((k) => by.has(k) || !lost.has(k)) };
}

/** The collection a company works from. */
export async function packOf(workspaceId: string): Promise<PackKey> {
  return (await getWorkspace(workspaceId))?.pack ?? "commerce";
}

export const skillStandardSet = act(async function skillStandardSet(ctx: Ctx, only?: string[], answers?: Parameters<typeof standardFor>[2], own: OwnMember[] = []) {
  const pack = await packOf(ctx.workspaceId);
  // The work the founder's own bots already do is theirs: no library member for it beside them.
  const covered = new Set(own.flatMap((o) => o.covers));
  // The team first, in the library's order, so a skill finds its member when it arrives.
  for (const r of teamFor(pack, only)) if (!covered.has(r.key)) await roleFromLibrary(ctx, r);
  await skillAddTemplates(ctx, standardFor(pack, only, answers).skills);
  // Each of the founder's own bots under its own name, carrying the skills of the work it covers.
  const library = inPack(ROLE_TEMPLATES, pack);
  for (const o of own) await roleSave(ctx, { name: o.name, description: o.does, skillKeys: library.filter((r) => o.covers.includes(r.key)).flatMap((r) => r.skills) });
  await syncAllSkillSchedules(ctx); // the roles now exist, so the managed entries get their role
});

export const skillSave = act(async function skillSave(ctx: Ctx, input: SkillInput, opts: { /** An edit (`skillEdit`): a skill switched off stays off. */ keepActive?: boolean } = {}) {
  const key = input.key || "c_" + slug(input.name);
  if (key === "c_") throw new OpsError("The skill needs a name.");
  const db = await getDb();
  const [was] = await db.select().from(s.skills).where(and(eq(s.skills.workspaceId, ctx.workspaceId), eq(s.skills.key, key)));
  const values = { name: input.name.slice(0, 120), summary: input.summary.slice(0, 400), body: input.body, kpis: input.kpis ?? [], updatedBy: ctx.actor, updatedAt: new Date(), active: opts.keepActive && was ? was.active : true };
  const [row] = await db
    .insert(s.skills)
    .values({ ...values, workspaceId: ctx.workspaceId, key, category: input.category ?? "custom", trigger: input.trigger ?? { kind: "manual" } })
    .onConflictDoUpdate({ target: [s.skills.workspaceId, s.skills.key], set: { ...values, ...(input.category ? { category: input.category } : {}), ...(input.kpis ? {} : { kpis: sql`${s.skills.kpis}` }), ...(input.trigger ? { trigger: input.trigger } : {}) } })
    .returning();
  await syncSkillSchedule(ctx, row);
  await journalWrite(ctx, "decision", msg(ctx).skillSaved(row.name), { key: row.key, name: row.name, summary: row.summary, body: row.body, kpis: row.kpis, trigger: row.trigger, category: row.category, before: was ? { name: was.name, summary: was.summary, body: was.body, kpis: was.kpis, trigger: was.trigger, category: was.category } : null }, { type: "skill.saved", refs: [{ kind: "skill", key: row.key }] });
  return row;
});

/** Ceilings of changing a skill piece by piece (`skillEdit`). */
export const SKILL_EDIT = { replaces: 50 } as const;
export type SkillEditInput = Partial<Omit<SkillInput, "key">> & { key: string; /** Places in the body replaced, each found exactly once. */ replace?: { find: string; with: string }[]; /** Text added at the end of the body. */ append?: string; /** true: a skill switched off is switched on again with the edit; left out, it stays as it is. */ active?: boolean };

/**
 * Changes a skill that exists in the parts given: its name (the key stays, since it stands in the journal and on
 * timetable entries), its sentence, its body whole or piece by piece (places replaced, each found exactly once in
 * the body as it is now, and text appended), its area, KPIs and trigger. What is not given stays as it is, so a
 * long procedure is never lost by an edit of one line. A key that is no skill yet is made from name, summary and
 * body as `skillSave` makes it. One `skill.saved` entry with the state before, through `skillSave`.
 */
export const skillEdit = act(async function skillEdit(ctx: Ctx, input: SkillEditInput) {
  const db = await getDb();
  const [was] = await db.select().from(s.skills).where(and(eq(s.skills.workspaceId, ctx.workspaceId), eq(s.skills.key, input.key)));
  if (!was) {
    if (input.replace?.length || input.append) throw new OpsError(`Skill "${input.key}" does not exist, so nothing can be replaced or appended in it. Make it with name, summary and body.`);
    if (!input.name || !input.summary || !input.body) throw new OpsError(`Skill "${input.key}" does not exist. A new skill needs name, summary and body.`);
    return skillSave(ctx, { ...input, name: input.name, summary: input.summary, body: input.body });
  }
  if (input.body !== undefined && (input.replace?.length || input.append)) throw new OpsError("Give either the whole body or the places to change (replace, append), not both.");
  if ((input.replace?.length ?? 0) > SKILL_EDIT.replaces) throw new OpsError(`At most ${SKILL_EDIT.replaces} places at once.`);
  let body = input.body ?? was.body;
  for (const r of input.replace ?? []) {
    if (!r.find) throw new OpsError("A place to replace needs the text to find.");
    const at = body.indexOf(r.find);
    if (at < 0) throw new OpsError(`Not found in the skill's body: "${r.find.slice(0, 80)}". Read it with skill_get and copy the place exactly.`);
    if (body.indexOf(r.find, at + 1) >= 0) throw new OpsError(`Found more than once in the skill's body: "${r.find.slice(0, 80)}". Give more of the text around it, so it is found exactly once.`);
    body = body.slice(0, at) + r.with + body.slice(at + r.find.length);
  }
  if (input.append) body = `${body.trimEnd()}\n\n${input.append.trim()}`;
  if (!body.trim()) throw new OpsError("A skill's body cannot be empty. To switch a skill off, use skill_remove.");
  const changed = input.name !== undefined || input.summary !== undefined || input.body !== undefined || input.replace?.length || input.append || input.category || input.kpis || input.trigger;
  const row = changed ? await skillSave(ctx, { key: was.key, name: input.name?.trim() || was.name, summary: input.summary?.trim() || was.summary, body, ...(input.category ? { category: input.category } : {}), ...(input.kpis ? { kpis: input.kpis } : {}), ...(input.trigger ? { trigger: input.trigger } : {}) }, { keepActive: true }) : was;
  // Switched on again as a step of its own, so what was paused with it comes back.
  return input.active && !row.active ? skillSetActive(ctx, was.key, true) : row;
});

export const skillSetActive = act(async function skillSetActive(ctx: Ctx, key: string, active: boolean) {
  const db = await getDb();
  const [row] = await db.update(s.skills).set({ active }).where(and(eq(s.skills.workspaceId, ctx.workspaceId), eq(s.skills.key, key))).returning();
  if (!row) throw new OpsError(`Skill "${key}" does not exist`);
  await syncSkillSchedule(ctx, row);
  // Switched off, nothing runs it any more: every timetable entry that runs it pauses with it, its own (managed) and
  // those that name it (a routine moved in, an entry made by hand). Switched on again, what was paused with it comes
  // back; an entry paused on its own before stays paused.
  const others = await db.select({ id: s.schedules.id }).from(s.schedules).where(and(eq(s.schedules.workspaceId, ctx.workspaceId), eq(s.schedules.skillKey, key), eq(s.schedules.managed, false), eq(s.schedules.active, !active)));
  for (const e of others) {
    if (active) {
      const [paused] = await journalQuery(ctx.workspaceId, { type: "schedule.paused", refs: [{ kind: "schedule", key: e.id }], limit: 1 });
      if ((paused?.details as { withSkill?: string } | undefined)?.withSkill !== key) continue;
    }
    await scheduleSetActive(ctx, e.id, active, { withSkill: key });
  }
  await journalWrite(ctx, "decision", active ? msg(ctx).skillAdded(row.name) : msg(ctx).skillRemoved(row.name), { key }, { type: active ? "skill.activated" : "skill.deactivated", refs: [{ kind: "skill", key }] });
  return row;
});

/**
 * The name a team member's connector gets in the founder's AI. The same prefix as the co-founder's own connector
 * (`BRAND`), so its bots stand together there and do not collide with bots the founder already has.
 */
export const memberConnectorName = (name: string) => `${BRAND} · ${name}`;

/**
 * The name the company's connector gets in the founder's AI, and that the sentences to type use: with the
 * company's name, so a founder with two businesses has two connectors the AI cannot confuse. Until the company
 * has a name of its own (not the one every account starts with) it is the plain brand.
 */
export function connectorName(companyName: string) {
  const plain = !companyName.trim() || (["en", "de"] as const).some((l) => messages(l).workspaceName === companyName.trim());
  return plain ? BRAND : `${BRAND} ${companyName.trim()}`;
}
/**
 * A guess at the company's name from the address someone signed in with, to offer on the first day and never to
 * store unasked: the domain's own label in words (`info@kaffee-huber.de` → "Kaffee Huber"). Nothing for the shared
 * mail services, where the domain says nothing about the business.
 */
export function companyNameFromEmail(email: string | null | undefined) {
  const domain = email?.trim().toLowerCase().split("@")[1]?.replace(/\.$/, "");
  if (!domain || SHARED_MAIL_DOMAINS.has(domain)) return null;
  const parts = domain.split(".").filter(Boolean);
  if (parts.length < 2) return null;
  // A second level that only says what kind of domain it is (example.co.uk, example.com.au) is not the name.
  const kindLevel = parts.length >= 3 && ["co", "com", "org", "net", "ac", "gv", "or", "ne"].includes(parts[parts.length - 2]);
  const label = parts[parts.length - (kindLevel ? 3 : 2)];
  if (!label || label.startsWith("xn--")) return null;
  const words = label.split(/[-_]+/).filter(Boolean);
  if (!words.length) return null;
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ").slice(0, 80);
}
/** Fills the connector's name into a text that names it as {connector}. */
export const withConnector = (text: string, name: string) => text.replaceAll("{connector}", name);

export async function roleList(workspaceId: string) {
  const db = await getDb();
  // Members from the library carry the moment they were added (`roleFromLibrary`), so the first day's order holds;
  // for equal times the place of the row decides.
  return db.select().from(s.roles).where(eq(s.roles.workspaceId, workspaceId)).orderBy(s.roles.createdAt, sql`ctid`);
}

export const ROLE_WAYS = ["connected", "by_hand"] as const;
export type RoleWay = (typeof ROLE_WAYS)[number];

/** The value of `reportsTo` for the one member that is the main AI itself: it stands directly under the founder. */
export const LEAD_FOUNDER = "founder";
/** From so many members on, the co-founder is asked to say who leads whom while nobody has. */
export const TEAM_ORDER_FROM = 3;
export const TEAM_ORDER_DO = "Nobody has said yet who leads whom in your team, so the founder's Office cannot show it as an org chart. Read it from the instructions of your members, show the founder once in a few lines how you understand it and ask whether it is right, then set it with team_save (reports_to) for every member: the member it works under, cofounder for one directly under you, founder for the one member that is you yourself under a name of its own. Leave out a member the founder wants to leave open.";

/**
 * Whom a member reports to, as given by an agent or the human (a member's key or name, `cofounder`, `founder`, or
 * nothing to leave it open), checked against the team: somebody who exists, never itself or somebody below it, and
 * only one member may be the main AI.
 */
function leadOf(team: { key: string; name: string; reportsTo: string | null }[], self: string, given: string | null): string | null {
  const low = (given ?? "").trim().toLowerCase();
  if (!low) return null;
  if (low === COFOUNDER_KEY) return COFOUNDER_KEY;
  if (low === LEAD_FOUNDER) {
    const other = team.find((r) => r.reportsTo === LEAD_FOUNDER && r.key !== self);
    if (other) throw new OpsError(`"${other.name}" already is the main AI under its own name; only one member can be. Change whom it reports to first.`);
    return LEAD_FOUNDER;
  }
  const lead = team.find((r) => r.key.toLowerCase() === low) ?? team.find((r) => r.name.toLowerCase() === low);
  if (!lead) throw new OpsError(`There is no team member "${given}" to report to. Name a member (team_list), cofounder for directly under the main AI, or founder for the member that is the main AI itself.`);
  const seen = new Set<string>();
  for (let at: string | null | undefined = lead.key; at && !seen.has(at); at = team.find((r) => r.key === at)?.reportsTo) {
    if (at === self) throw new OpsError(lead.key === self ? "A member cannot report to itself." : `"${lead.name}" already works under this member, so it cannot lead it. Change whom "${lead.name}" reports to first.`);
    seen.add(at);
  }
  return lead.key;
}

export type TeamNode = { key: string; under: TeamNode[] };
/**
 * The team as an organigram, read off `reportsTo`: `lead` is the member that is the main AI itself (it and the main
 * AI are one card), `top` whoever works directly under the main AI, each with those under it, and `open` the members
 * nobody has placed yet, with whoever already works under them. `known` once anyone is placed.
 */
export function teamTree(team: { key: string; reportsTo: string | null }[]) {
  const reached = new Set<string>();
  const under = (key: string): TeamNode[] => team.filter((r) => r.reportsTo === key && !reached.has(r.key)).map((r) => node(r.key));
  const node = (key: string): TeamNode => { reached.add(key); return { key, under: under(key) }; };
  const lead = team.find((r) => r.reportsTo === LEAD_FOUNDER)?.key ?? null;
  if (lead) reached.add(lead);
  const top = team.filter((r) => r.reportsTo === COFOUNDER_KEY || (lead && r.reportsTo === lead)).map((r) => node(r.key));
  const keys = new Set(team.map((r) => r.key));
  const open = team.filter((r) => !r.reportsTo || (r.reportsTo !== COFOUNDER_KEY && r.reportsTo !== LEAD_FOUNDER && !keys.has(r.reportsTo))).map((r) => node(r.key));
  // Nobody ever falls out of sight, whatever the rows say.
  for (const r of team) if (!reached.has(r.key)) open.push(node(r.key));
  return { known: Boolean(lead) || top.length > 0 || open.some((n) => n.under.length > 0), lead, top, open };
}

export const roleSave = act(async function roleSave(ctx: Ctx, input: { key?: string; name: string; description?: string; skillKeys: string[]; /** Left out: stays as it is. */ way?: RoleWay; thinker?: string; /** Whom it reports to (`leadOf`); null or empty leaves it open. */ reportsTo?: string | null }, opts: { /** The move (`importBatch`): the founder's own act of moving in brings the bots that work for the company. */ move?: boolean } = {}) {
  const key = input.key || slug(input.name);
  if (!key) throw new OpsError("The role needs a name.");
  // A bot that chatted or worked here outside the team joins it only by the founder's yes (team_add_propose).
  if (ctx.actor.startsWith("agent:") && !input.key && !opts.move && !(await roleList(ctx.workspaceId)).some((r) => r.key === key) && (await seenAsBot(ctx.workspaceId, input.name))) {
    throw new OpsError(`"${input.name}" chatted or worked here as a bot outside the team: whether it joins is the founder's to decide. Propose it with team_add_propose.`);
  }
  if ((input.way as string) === "worker") throw new OpsError("A worker is set up by the human on the Team page, with its key and budget.");
  if (input.way && !ROLE_WAYS.includes(input.way)) throw new OpsError(`A member's way is one of ${ROLE_WAYS.join(", ")}.`);
  const lead = input.reportsTo !== undefined ? { reportsTo: leadOf(await roleList(ctx.workspaceId), key, input.reportsTo) } : {};
  const db = await getDb();
  const known = new Set((await skillList(ctx.workspaceId)).map((k) => k.key));
  const values = { name: input.name.slice(0, 80), description: (input.description ?? "").slice(0, 400), skillKeys: [...new Set(input.skillKeys)].filter((k) => known.has(k)), ...(input.way ? { way: input.way } : {}), ...(input.thinker !== undefined ? { thinker: input.thinker.trim().slice(0, 80) } : {}), ...lead };
  const [was] = await db.select().from(s.roles).where(and(eq(s.roles.workspaceId, ctx.workspaceId), eq(s.roles.key, key)));
  const [row] = await db
    .insert(s.roles)
    // Its own moment, not the transaction's: members of one batch keep their order (and colour) when one is changed.
    .values({ ...values, workspaceId: ctx.workspaceId, key, createdAt: sql`clock_timestamp()` })
    .onConflictDoUpdate({ target: [s.roles.workspaceId, s.roles.key], set: values })
    .returning();
  await journalWrite(ctx, "decision", msg(ctx).roleSaved(row.name), { key: row.key, name: row.name, description: row.description, skills: row.skillKeys, way: row.way, thinker: row.thinker, reportsTo: row.reportsTo, ...(was ? { before: { name: was.name, description: was.description, skills: was.skillKeys, way: was.way, thinker: was.thinker, reportsTo: was.reportsTo } } : {}) }, { type: "role.saved", refs: [{ kind: "role", key: row.key }] });
  // A skill is one member's work: given to this member, it leaves whoever carried it before, so its timetable entry
  // and its runs follow one member and nothing is done twice.
  const gained = row.skillKeys.filter((k) => !(was?.skillKeys ?? []).includes(k));
  if (gained.length) {
    for (const other of (await roleList(ctx.workspaceId)).filter((r) => r.key !== row.key && r.skillKeys.some((k) => gained.includes(k)))) {
      const kept = other.skillKeys.filter((k) => !gained.includes(k));
      await db.update(s.roles).set({ skillKeys: kept }).where(and(eq(s.roles.workspaceId, ctx.workspaceId), eq(s.roles.key, other.key)));
      await journalWrite(ctx, "decision", msg(ctx).roleSaved(other.name), { key: other.key, name: other.name, description: other.description, skills: kept, way: other.way, thinker: other.thinker, movedTo: row.key, before: { name: other.name, description: other.description, skills: other.skillKeys, way: other.way, thinker: other.thinker } }, { type: "role.saved", refs: [{ kind: "role", key: other.key }, { kind: "role", key: row.key }, ...other.skillKeys.filter((k) => gained.includes(k)).map((k) => ({ kind: "skill", key: k }))] });
    }
  }
  // Work that leaves for another AI by hand brings the company's rules for it: what may go out, and how much of the human's time it takes.
  if (row.way === "by_hand" && was?.way !== "by_hand") await ruleAddTemplates(ctx, HANDOVER_RULES);
  await syncAllSkillSchedules(ctx); // who does a skill may have changed
  return row;
});

/**
 * Changes a member in the parts given (`team_save` with a key): what is left out stays as it is, its description and
 * skills included; `addSkills` and `removeSkills` change its list without naming the whole of it. Through `roleSave`.
 */
export const roleEdit = act(async function roleEdit(ctx: Ctx, input: { key: string; name?: string; description?: string; skillKeys?: string[]; addSkills?: string[]; removeSkills?: string[]; way?: RoleWay; thinker?: string; reportsTo?: string | null }) {
  const was = (await roleList(ctx.workspaceId)).find((r) => r.key === input.key);
  if (!was) throw new OpsError(`There is no team member "${input.key}". The tool team_list lists them; leave the key out for a new one.`);
  if (input.skillKeys && (input.addSkills || input.removeSkills)) throw new OpsError("Give either the whole list of skills or the skills to add and take off, not both.");
  const drop = new Set(input.removeSkills ?? []);
  const skillKeys = input.skillKeys ?? [...new Set([...was.skillKeys, ...(input.addSkills ?? [])])].filter((k) => !drop.has(k));
  return roleSave(ctx, { key: was.key, name: input.name?.trim() || was.name, description: input.description ?? was.description, skillKeys, ...(input.way ? { way: input.way } : {}), ...(input.thinker !== undefined ? { thinker: input.thinker } : {}), ...(input.reportsTo !== undefined ? { reportsTo: input.reportsTo } : {}) });
});

/** At most so many members in one team outline: a team the founder can still keep in view. */
export const TEAM_OUTLINE_MAX = 8;
export type TeamOutlineInput = { members: { name: string; does: string; library?: string; skills?: string[]; reportsTo?: string }[] };

/**
 * A whole team in one step, as worked out with the founder (the team coach's card, or the co-founder's proposal):
 * each member under the name the founder knows it by, with one sentence on what it does, from the library where a
 * member of the same work exists (its key and its skills) and with the library's skills it should carry besides.
 * Everything is checked before anything is written; the skills come with what they need (`skillAddTemplates`), a
 * member that exists keeps the skills it had, and one `team.outlined` entry names the whole team.
 */
export const teamOutline = act(async function teamOutline(ctx: Ctx, input: TeamOutlineInput) {
  const members = input.members ?? [];
  if (!members.length) throw new OpsError("Name the members, each with what it does.");
  if (members.length > TEAM_OUTLINE_MAX) throw new OpsError(`At most ${TEAM_OUTLINE_MAX} members at once: begin with the work that matters most.`);
  const pack = await packOf(ctx.workspaceId);
  const library = inPack(ROLE_TEMPLATES, pack);
  const have = await skillList(ctx.workspaceId);
  const names = new Set<string>();
  const plan = members.map((m) => {
    const name = m.name?.trim().slice(0, 80);
    if (!name) throw new OpsError("Every member needs a name.");
    if (names.has(name.toLowerCase())) throw new OpsError(`"${name}" is named twice.`);
    names.add(name.toLowerCase());
    const lib = m.library ? library.find((r) => r.key === m.library) : undefined;
    if (m.library && !lib) throw new OpsError(`The library has no member "${m.library}" for this company. Leave library out to make one of its own.`);
    const unknown = (m.skills ?? []).filter((k) => !SKILL_TEMPLATES.some((t) => t.key === k) && !have.some((h) => h.key === k));
    if (unknown.length) throw new OpsError(`No skill ${unknown.map((k) => `"${k}"`).join(", ")}: name skills of the library (skill_templates) or of this company.`);
    return { name, does: m.does?.trim().slice(0, 400) ?? "", key: lib?.key, skills: [...new Set([...(lib?.skills ?? []), ...(m.skills ?? [])])], reportsTo: m.reportsTo };
  });
  const db = await getDb();
  const existing = await db.select({ key: s.roles.key, skillKeys: s.roles.skillKeys }).from(s.roles).where(eq(s.roles.workspaceId, ctx.workspaceId));
  await skillAddTemplates(ctx, [...new Set(plan.flatMap((m) => m.skills))].filter((k) => SKILL_TEMPLATES.some((t) => t.key === k)));
  const made: { key: string; name: string; skills: string[] }[] = [];
  for (const m of plan) {
    const key = m.key ?? slug(m.name);
    const before = existing.find((r) => r.key === key)?.skillKeys ?? [];
    const row = await roleSave(ctx, { key, name: m.name, description: m.does, skillKeys: [...new Set([...before, ...m.skills])] });
    made.push({ key: row.key, name: row.name, skills: row.skillKeys });
  }
  // Who leads whom once all are there, since a member may be named before its lead.
  for (const [i, m] of plan.entries()) if (m.reportsTo !== undefined) await roleEdit(ctx, { key: made[i].key, reportsTo: m.reportsTo });
  await journalWrite(ctx, "decision", msg(ctx).teamOutlined(made.length), { members: made }, { type: "team.outlined", refs: made.map((r) => ({ kind: "role", key: r.key })) });
  return { members: made };
});

/** Changes only who does a member's work: its way (and the AI named for it), everything else stays as it is. */
export const roleSetWay = act(async function roleSetWay(ctx: Ctx, key: string, way: RoleWay, thinker?: string) {
  const role = (await roleList(ctx.workspaceId)).find((r) => r.key === key);
  if (!role) throw new OpsError(`Role "${key}" does not exist`);
  return roleSave(ctx, { key, name: role.name, description: role.description, skillKeys: role.skillKeys, way, ...(thinker !== undefined ? { thinker } : {}) });
});

/**
 * Takes a team member away. Its skills stay (they are the co-founder's, the member only bundled them), its
 * accesses end, timetable entries that named it are the co-founder's again, and whoever worked under it moves up to
 * whom it reported to. What it was is in the journal.
 */
export const roleRemove = act(async function roleRemove(ctx: Ctx, key: string) {
  const db = await getDb();
  const [role] = await db.delete(s.roles).where(and(eq(s.roles.workspaceId, ctx.workspaceId), eq(s.roles.key, key))).returning();
  if (!role) throw new OpsError(`Role "${key}" does not exist`);
  const mine = or(eq(s.agentTokens.roleKey, key), ...(role.tokenId ? [eq(s.agentTokens.id, role.tokenId)] : []));
  const ended = await db.delete(s.agentTokens).where(and(eq(s.agentTokens.workspaceId, ctx.workspaceId), mine)).returning({ id: s.agentTokens.id, name: s.agentTokens.name });
  await db.update(s.accounts).set({ roleKeys: sql`${s.accounts.roleKeys} - ${key}::text` }).where(and(eq(s.accounts.workspaceId, ctx.workspaceId), sql`${s.accounts.roleKeys} ? ${key}::text`));
  const freed = await db.update(s.schedules).set({ roleKey: null, agent: "" }).where(and(eq(s.schedules.workspaceId, ctx.workspaceId), eq(s.schedules.roleKey, key))).returning({ id: s.schedules.id });
  const up = role.reportsTo === LEAD_FOUNDER ? COFOUNDER_KEY : role.reportsTo;
  const movedUp = await db.update(s.roles).set({ reportsTo: up }).where(and(eq(s.roles.workspaceId, ctx.workspaceId), eq(s.roles.reportsTo, key))).returning({ key: s.roles.key });
  await journalWrite(ctx, "decision", msg(ctx).roleRemoved(role.name), { before: { key: role.key, name: role.name, description: role.description, skills: role.skillKeys, way: role.way, thinker: role.thinker, reportsTo: role.reportsTo }, accessesEnded: ended, timetableEntries: freed.length, ...(movedUp.length ? { movedUp: { members: movedUp.map((r) => r.key), from: key, to: up } } : {}) }, { type: "role.removed", refs: [{ kind: "role", key: role.key }, ...movedUp.map((r) => ({ kind: "role", key: r.key })), ...ended.map((a) => ({ kind: "access", key: a.id }))] });
  await syncAllSkillSchedules(ctx); // a skill it carried may belong to another member
});

/**
 * The co-founder's way to take a member out of its team: removing one ends that member's accesses and frees its
 * timetable entries, so it is the human's call. The proposal says what would end; with the human's yes the
 * platform removes it (`itemResolve`). Setting or changing a member needs no approval (`roleSave`).
 */
export const roleRemovePropose = act(async function roleRemovePropose(ctx: Ctx, key: string, reason: string) {
  const db = await getDb();
  const [role] = await db.select().from(s.roles).where(and(eq(s.roles.workspaceId, ctx.workspaceId), eq(s.roles.key, key)));
  if (!role) throw new OpsError(`Role "${key}" does not exist`);
  if (!reason.trim()) throw new OpsError("Say with reason why this member should go; the human reads it before deciding.");
  const mine = or(eq(s.agentTokens.roleKey, key), ...(role.tokenId ? [eq(s.agentTokens.id, role.tokenId)] : []));
  const accesses = (await db.select({ id: s.agentTokens.id }).from(s.agentTokens).where(and(eq(s.agentTokens.workspaceId, ctx.workspaceId), mine))).length;
  const entries = (await db.select({ id: s.schedules.id }).from(s.schedules).where(and(eq(s.schedules.workspaceId, ctx.workspaceId), eq(s.schedules.roleKey, key)))).length;
  const body = [reason.trim(), msg(ctx).roleRemovalEffect(role.skillKeys.length, accesses, entries)].join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).roleRemovalProposal(role.name), body, refs: [{ kind: "role", key }] });
  await db.update(s.items).set({ roleRemoval: { key } }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, role: { key: role.key, name: role.name, description: role.description, skills: role.skillKeys }, accesses, timetableEntries: entries, reason }, { type: "role.removal_proposed", refs: [{ kind: "item", key: item.id }, { kind: "role", key }] });
  return { ...item, roleRemoval: { key } };
});

// ---------- Bots of an AI outside the team ----------

/**
 * When the co-founder asks the founder about a bot of an AI that is no member of the team: once it chatted with the
 * founder or reported work on `days` different days within the last `lookDays`; asked again `laterDays` after
 * "later"; at most `brief` of them in the briefing.
 */
export const BOT_ASK = { days: 2, lookDays: 14, laterDays: 14, brief: 5 } as const;
/** What the briefing says about bots outside the team the founder has not decided on. */
export const BOTS_OUTSIDE_DO = "These bots of an AI chatted with the founder or reported work here, under their own name, and are no members of the team. Ask the founder once about each with team_add_propose: one sentence on what it does for the company. The founder decides: yes makes it a member, no means it stays outside and is not asked about again, later asks again in two weeks. Never make one a member yourself (team_save refuses), and never take every bot of an AI into the team: a bot that is only the founder's private helper does not belong to the company.";

type TeamAddChange = { kind: "team.add"; bot: string; name: string; description: string; later?: boolean };

/** The bots left out at the move, by name (`import.bots_left_out`): not counted as missing, and not asked about. */
export async function botsLeftOut(workspaceId: string) {
  const rows = await journalQuery(workspaceId, { type: "import.bots_left_out", limit: 100 });
  const names = new Map<string, { name: string; livesIn: string }>();
  for (const e of rows) {
    const d = (isObj(e.details) ? e.details : {}) as { livesIn?: string; names?: string[] };
    for (const n of d.names ?? []) if (!names.has(agentKey(n))) names.set(agentKey(n), { name: n, livesIn: d.livesIn ?? "" });
  }
  return names;
}

/**
 * The bots of an AI that chatted with the founder (`work_chat`) or reported work (`work_report`) under their own name
 * and are no member of the team (`bot` on the entry): per bot its name, how many chats and reports on how many days,
 * and where the founder stands on it (`asked`: an open proposal; `no`: declined for good; `later` until when). `due`
 * are those to ask about now. Read off the journal and the proposals, never stored; it counts and never judges.
 */
export async function botsOutsideTeam(workspaceId: string, now = clock()) {
  const since = new Date(now.getTime() - BOT_ASK.lookDays * 86400_000);
  const db = await getDb();
  const [ws, roles, chats, reports, own, proposals, leftOut] = await Promise.all([
    getWorkspace(workspaceId),
    roleList(workspaceId),
    journalQuery(workspaceId, { type: "chat.logged", from: since, limit: 1000 }),
    journalQuery(workspaceId, { type: "work.reported", from: since, limit: 1000 }),
    ownAgentNames(workspaceId),
    db.select({ id: s.items.id, status: s.items.status, change: s.items.setupChange, resolvedAt: s.items.resolvedAt }).from(s.items)
      .where(and(eq(s.items.workspaceId, workspaceId), sql`${s.items.setupChange}->>'kind' = 'team.add'`)).orderBy(desc(s.items.createdAt)).limit(500),
    botsLeftOut(workspaceId),
  ]);
  type Seen = { key: string; name: string; chats: number; reports: number; days: Set<string>; firstAt: Date; lastAt: Date };
  const seen = new Map<string, Seen>();
  for (const e of [...chats, ...reports]) {
    const d = (isObj(e.details) ? e.details : {}) as { bot?: unknown; member?: unknown };
    if (typeof d.bot !== "string" || d.member || e.refs.some((r) => r.kind === "by")) continue;
    const key = agentKey(d.bot);
    if (own.has(key) || memberNamed(roles, d.bot) || leftOut.has(key)) continue;
    const b = seen.get(key) ?? { key, name: d.bot, chats: 0, reports: 0, days: new Set<string>(), firstAt: e.at, lastAt: e.at };
    if (e.type === "chat.logged") b.chats++; else b.reports++;
    b.days.add(dayIn(ws.timezone, e.at));
    if (e.at < b.firstAt) b.firstAt = e.at;
    if (e.at > b.lastAt) { b.lastAt = e.at; b.name = d.bot; }
    seen.set(key, b);
  }
  // Where the founder stands on each: the newest proposal about it decides.
  const standing = new Map<string, { id: string; state: "asked" | "no" | "later"; until?: Date }>();
  for (const p of proposals) {
    const c = p.change as TeamAddChange | null;
    if (!c || standing.has(c.bot)) continue;
    if (p.status === "open") standing.set(c.bot, { id: p.id, state: "asked" });
    else if (p.status === "declined") standing.set(c.bot, c.later && p.resolvedAt ? { id: p.id, state: "later", until: new Date(p.resolvedAt.getTime() + BOT_ASK.laterDays * 86400_000) } : { id: p.id, state: "no" });
  }
  const list = [...seen.values()].map((b) => {
    const st = standing.get(b.key);
    const waiting = st?.state === "later" && st.until! > now;
    const due = !st || (st.state === "later" && !waiting) ? b.days.size >= BOT_ASK.days : false;
    return { bot: b.key, name: b.name, chats: b.chats, reports: b.reports, days: b.days.size, firstAt: b.firstAt, lastAt: b.lastAt, due, ...(st && !(st.state === "later" && !waiting) ? { founder: st.state, ...(st.until ? { askAgainAfter: st.until } : {}) } : {}) };
  }).filter((b) => b.founder !== "no").sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime());
  return list;
}

/**
 * The co-founder asks the founder whether a bot of its AI that is no member yet joins the team: an approval that can
 * wait, with what the bot did here so far. Only a bot `botsOutsideTeam` has seen, not yet asked about or declined for
 * good. The founder's yes makes it a member (`roleSave` in `itemResolve`), no keeps it outside for good, later asks
 * again after `BOT_ASK.laterDays`. Journalled `team.add_proposed`.
 */
export const teamAddPropose = act(async function teamAddPropose(ctx: Ctx, input: { bot: string; description: string }) {
  const bot = agentKey(input.bot ?? "");
  if (!bot) throw new OpsError("Name the bot (bot) as it chatted or reported here (botsOutsideTeam in the briefing).");
  const description = oneLine(input.description ?? "").slice(0, 400);
  if (description.length < 10) throw new OpsError("Say in one sentence what the bot does for the company (description); the founder reads it before deciding.");
  const roles = await roleList(ctx.workspaceId);
  const memberAlready = memberNamed(roles, input.bot);
  if (memberAlready) throw new OpsError(`"${input.bot}" is already the team member "${memberAlready}" (team_list).`);
  const db = await getDb();
  const [last] = await db.select({ status: s.items.status, change: s.items.setupChange, resolvedAt: s.items.resolvedAt }).from(s.items)
    .where(and(eq(s.items.workspaceId, ctx.workspaceId), sql`${s.items.setupChange}->>'kind' = 'team.add'`, sql`${s.items.setupChange}->>'bot' = ${bot}`)).orderBy(desc(s.items.createdAt)).limit(1);
  const lastChange = last?.change as TeamAddChange | undefined;
  if (last?.status === "open") throw new OpsError(`The founder was already asked about "${input.bot}"; the question waits on the desk.`);
  if (last?.status === "declined" && !lastChange?.later) throw new OpsError(`The founder said "${input.bot}" does not belong to the company; it is not asked about again.`);
  if (last?.status === "declined" && last.resolvedAt && last.resolvedAt.getTime() + BOT_ASK.laterDays * 86400_000 > clock().getTime()) throw new OpsError(`The founder said later; ask about "${input.bot}" again after ${new Date(last.resolvedAt.getTime() + BOT_ASK.laterDays * 86400_000).toISOString().slice(0, 10)}.`);
  const seen = (await botsOutsideTeam(ctx.workspaceId)).find((b) => b.bot === bot);
  if (!seen) throw new OpsError(`"${input.bot}" has not chatted or reported work here under its own name in the last ${BOT_ASK.lookDays} days as a bot outside the team (botsOutsideTeam in the briefing lists them).`);
  // The member is named as the bot is, so what it did before is found under that name and later chats go to it.
  const name = oneLine(seen.name).slice(0, 80);
  const change: TeamAddChange = { kind: "team.add", bot, name, description };
  const body = [description, msg(ctx).teamAddSeen(seen.name, seen.chats, seen.reports, seen.days)].join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).teamAddProposal(name), body, refs: [{ kind: "agent", key: bot }], canWait: true });
  await db.update(s.items).set({ setupChange: change }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, bot: seen.name, name, description, seen: { chats: seen.chats, reports: seen.reports, days: seen.days, since: seen.firstAt } }, { type: "team.add_proposed", refs: [{ kind: "item", key: item.id }, { kind: "agent", key: bot }] });
  return { ...item, setupChange: change };
});

/** Whether a name was seen here as a bot of an AI outside the team: then only the founder's yes makes it a member. */
async function seenAsBot(workspaceId: string, name: string) {
  const key = agentKey(name);
  if (!key) return false;
  const rows = await journalQuery(workspaceId, { refs: [{ kind: "agent", key }], limit: 20 });
  return rows.some((e) => (e.type === "chat.logged" || e.type === "work.reported") && isObj(e.details) && typeof e.details.bot === "string" && agentKey(e.details.bot) === key);
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { slug, standardFor };
