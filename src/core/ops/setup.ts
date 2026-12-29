import { getDb, schema as s } from "@/db";
import { eq, and, inArray, sql } from "drizzle-orm";
import { STANDARD_SKILL_KEYS, teamFor, SKILL_TEMPLATES, ROLE_TEMPLATES } from "../skill-templates";
import { inPack, type PackKey, isPack, PACK, PACKS } from "../packs";
import { STANDARD_KPI_KEYS } from "../kpi-templates";
import { type OwnMember } from "@/db/schema";
import { type Locale } from "@/i18n/locales";
import { SOURCE_PROVIDERS } from "../source-catalog";
import { CONTRACT_TEMPLATES } from "../contract-templates";
import { type Ctx, OpsError, act, msg } from "./base";
import { getWorkspace, issueToken, revokeAgentToken, setMandate } from "./workspace";
import { ownMembers } from "./nudge";
import { clock } from "./operator";
import { journalWrite } from "./journal";
import { contractAddTemplates } from "./records";
import { kpiAddTemplates } from "./kpis";
import { stageCheck } from "./buildouts";
import { docAddTemplates } from "./briefing";
import { packOf, skillStandardSet, standardFor } from "./skills";
import { journeySave } from "./journey";

// ---------- Business model & setup ----------

export const SELLS = ["d2c", "marketplace", "b2b", "mixed"] as const;
export const SHIPS = ["own", "3pl", "dropship"] as const;

export const setBusiness = act(async function setBusiness(ctx: Ctx, b: { sells: (typeof SELLS)[number]; ships: (typeof SHIPS)[number] }) {
  const db = await getDb();
  const w = await getWorkspace(ctx.workspaceId);
  await db.update(s.workspaces).set(b).where(eq(s.workspaces.id, ctx.workspaceId));
  await journalWrite(ctx, "decision", msg(ctx).businessSet, { ...b, before: { sells: w?.sells ?? null, ships: w?.ships ?? null } }, { type: "business.set" });
});

/** What the standard set of the first collection, commerce, brings. */
export const SETUP = {
  skills: STANDARD_SKILL_KEYS.length,
  roles: teamFor("commerce").length,
  scheduled: inPack(SKILL_TEMPLATES, "commerce").filter((t) => t.standard && t.trigger.kind === "schedule").length,
  onArrival: inPack(SKILL_TEMPLATES, "commerce").filter((t) => t.standard && t.trigger.kind === "event").length,
  kpis: STANDARD_KPI_KEYS.length,
};

/** One step: skills with their triggers, the team, the timetable entries that follow, and the standard KPIs. */
export const setupOperations = act(async function setupOperations(ctx: Ctx, only?: string[], answers?: Parameters<typeof standardFor>[2], own: OwnMember[] = []) {
  await skillStandardSet(ctx, only, answers, own);
  await kpiAddTemplates(ctx, standardFor(await packOf(ctx.workspaceId), only, answers).kpis);
});

/**
 * The first day in one step: which kind of co-founder (the collection), then its answers (for commerce: what
 * the business sells and to whom, who ships, which work the co-founder takes over, which systems it works with) become the brief, the team and the standard set of skills. Work that was not
 * handed over is not set up at all: no team member, no skills, no KPIs for it. The systems go into the brief, so
 * the co-founder connects them without asking again. The account takes the language the human answered in.
 */
export const hire = act(async function hire(given: Ctx, a: { pack?: string; sells: string; choices?: Record<string, string>; to?: string; ships?: string; takes: string[]; systems: string[]; locale?: Locale; own?: OwnMember[] }) {
  const what = a.sells.replace(/\s+/g, " ").trim().slice(0, 400);
  if (!what) throw new OpsError("Say in a sentence what the business sells.");
  const pack: PackKey = isPack(a.pack) ? a.pack : "commerce";
  const p = PACK[pack];
  const db = await getDb();
  await db.update(s.workspaces).set({ pack, ...(a.locale ? { locale: a.locale } : {}) }).where(eq(s.workspaces.id, given.workspaceId));
  const ctx: Ctx = { ...given, ...(a.locale ? { locale: a.locale } : {}) };
  const locale = msg(ctx).locale;
  // Work that can be handed over; a member that always comes is not asked about.
  const team = inPack(ROLE_TEMPLATES, pack).filter((r) => !r.always);
  const takes = team.map((r) => r.key).filter((k) => a.takes.includes(k));
  if (takes.length === 0) throw new OpsError("Choose at least one kind of work to hand over.");
  const used = inPack(SOURCE_PROVIDERS, pack).filter((sp) => a.systems.includes(sp.key));
  const systems = used.map((sp) => sp.name);
  // Each tap question has an answer; one that was not given or is not on offer falls back to the first option.
  const given2 = { ...a.choices, ...(a.to ? { to: a.to } : {}), ...(a.ships ? { ships: a.ships } : {}) } as Record<string, string>;
  // A sentence is kept as said; several taps keep the ones on offer, joined by commas.
  const answer = (c: (typeof p.choices)[number]) => {
    const said = (given2[c.key] ?? "").replace(/\s+/g, " ").trim();
    if (c.kind === "text") return said.slice(0, 300);
    if (c.kind === "many") return said.split(",").filter((k) => c.options.some((o) => o.key === k)).join(",");
    return c.options.find((o) => o.key === said)?.key ?? c.options[0].key;
  };
  const choices = Object.fromEntries(p.choices.map((c) => [c.key, answer(c)]));
  await journalWrite(ctx, "decision", msg(ctx).hired, { pack, sells: what, ...choices, takes, systems }, { type: "cofounder.hired" }); // the type stays whatever the product is called: the journal is never rewritten
  if (pack === "commerce") {
    await setBusiness(ctx, { sells: choices.to as (typeof SELLS)[number], ships: choices.ships as (typeof SHIPS)[number] });
  } else await packStarters(ctx, pack);
  // Only what was answered goes into the plan: a question left open falls back for the set-up, not as a fact.
  const facts = p.choices
    .map((c) => {
      if (!choices[c.key] || !given2[c.key]) return undefined;
      if (c.kind === "text") return `${c.fact?.[locale] ?? ""}${choices[c.key]}`;
      if (c.kind === "many") return `${c.fact?.[locale] ?? ""}${c.options.filter((o) => choices[c.key].split(",").includes(o.key)).map((o) => o.name[locale]).join(", ")}.`;
      return p.facts[c.key]?.[choices[c.key]]?.[locale];
    })
    .filter((line): line is string => Boolean(line));
  const expect = team.filter((r) => takes.includes(r.key)).map((r) => r.expect?.[locale]).filter((line): line is string => Boolean(line));
  await setMandate(ctx, msg(ctx).briefFrom(what, expect, systems, facts));
  await setupOperations(ctx, takes, { choices, groups: [...new Set(used.map((sp) => sp.group))] }, ownMembers(a.own, takes));
  // Who the customer is starts the customer journey, in the shape the way they buy suggests.
  const cast = p.choices.find((c) => c.cast && choices[c.key]);
  const shapeOf = p.choices.find((c) => c.template)?.template?.[choices[p.choices.find((c) => c.template)!.key]];
  if (cast) await journeySave(ctx, { name: msg(ctx).journeyDefaultName, ...(shapeOf ? { template: shapeOf } : {}), cast: { who: choices[cast.key] } });
  // How this kind of work is done well (written), the agreement (as questions), and the place for what is learned.
  await docAddTemplates(ctx, [p.playbook, "working_agreement", "lessons", "handoff"]);
  return getWorkspace(ctx.workspaceId);
});

/** A new account starts with commerce's kinds of objects; another collection brings its own starters instead. */
async function packStarters(ctx: Ctx, pack: PackKey) {
  const db = await getDb();
  const before = await db.delete(s.contracts).where(and(eq(s.contracts.workspaceId, ctx.workspaceId), inArray(s.contracts.name, CONTRACT_TEMPLATES.filter((t) => (t.pack ?? "commerce") === "commerce").map((t) => t.name)), sql`not exists (select 1 from ${s.records} where ${s.records.workspaceId} = ${ctx.workspaceId} and ${s.records.contract} = ${s.contracts.name})`)).returning({ name: s.contracts.name });
  if (before.length) await journalWrite(ctx, "action", msg(ctx).contractsCleared, { before: before.map((c) => c.name) }, { type: "contract.removed" });
  await contractAddTemplates(ctx, inPack(CONTRACT_TEMPLATES, pack).filter((t) => t.starter).map((t) => t.name));
}

/**
 * Where a company stands in its start, read off what is there, and the one place that says it: `new` (no plan
 * yet: the first day's way in is shown), `alongside` (the one-sentence start, `simpleStartBegin`, until the founder
 * opens the office with `shadowEnd`), `set_up`.
 */
export const startState = (ws: { mandate: string | null; shadowSince: Date | null } | null | undefined): "new" | "alongside" | "set_up" =>
  !ws?.mandate ? "new" : ws.shadowSince ? "alongside" : "set_up";

/**
 * The one-sentence start, the one way a company begins, by the founder alone: like
 * running alongside another AI, the company gets the first collection on offer, its starters, a plan with its parts open
 * and the papers, and the founder's AI one order: put in everything it knows and everything that runs, word for word, and
 * report every finished piece of work from now on. Its steps are `SIMPLE_STEPS`; the founder ends it on the desk, and
 * then the desk's build-outs offer the rest (no hire, no settling-in steps).
 */
export const simpleStartBegin = act(async function simpleStartBegin(given: Ctx, a: { locale?: Locale } = {}) {
  if (!given.actor.startsWith("human:")) throw new OpsError("Only the founder chooses how the co-founder begins.");
  if (startState(await getWorkspace(given.workspaceId)) !== "new") throw new OpsError("This company is set up already.");
  const pack: PackKey = PACKS.find((k) => !PACK[k].preview) ?? "growth";
  const db = await getDb();
  const since = clock();
  await db.update(s.workspaces).set({ pack, shadowSince: since, simpleStart: since, ...(a.locale ? { locale: a.locale } : {}) }).where(eq(s.workspaces.id, given.workspaceId));
  const ctx: Ctx = { ...given, ...(a.locale ? { locale: a.locale } : {}) };
  await journalWrite(ctx, "decision", msg(ctx).simpleStarted, { pack, shadowSince: since, simpleStart: since, before: { shadowSince: null, simpleStart: null } }, { type: "start.simple" });
  await packStarters(ctx, pack);
  await setMandate(ctx, msg(ctx).briefSimple);
  // No sync_check: what is moved in lives here from then on; it is added only where something must stay there.
  await docAddTemplates(ctx, ["inventory", "handoff"]);
  return getWorkspace(ctx.workspaceId);
});

/** What the briefing tells the co-founder while it sets up with the one-sentence start (`runningAlongside.what`). */
export const SIMPLE = "The founder started you with one sentence and asked for one thing: put in here everything you know about them and the business and everything that runs (bots, routines, open work, projects, contacts, accounts, figures), so they see it at a glance, and from now on report every finished piece of work here. Go through the open steps of settlingIn in one sitting, without waiting between them and without asking what you can find out yourself; move says how to put things in. Do not advise or plan meanwhile: once the founder has opened the office, the desk offers what would make you better (team, journey, plan, figures, budgets) and they choose. A task the founder gives you on the desk meanwhile is the founder asking: do it, close it (desk_resolve) and report it. A second AI connected as the co-founder stands by meanwhile (alongsideLead): give it nothing. A bot the founder asks to take itself over (they paste the desk's message into it) imports only its own pieces with import_batch, without totals; the totals stay with you. Do not call yourself done while settlingIn still has an open step: say which step is open and what it waits on. Write what you take over in the company's language, except a bot's or routine's own text, which stays word for word. Once settlingIn has no open step, tell the founder in one sentence that everything is in, what still waits for their click on the desk (open approvals, by name), and that they can open the office there.";

/** Putting everything in with the one-sentence start (`SIMPLE_STEPS`, step `taken`): no list first, no yes asked for. */
const SIMPLE_TAKE = (paper: string) => `Put in everything you know about the founder and the business and everything that runs in the AI you run in and in every tool of the company you reach: what you remember about the company, every bot, group of bots, routine, saved procedure, page, connector, open piece of work, project, contact, figure and file. Do not ask whether to: the founder asked for exactly this. Use import_batch, one type per call as move says; files with file_save. If there is little or nothing there, write down what you know of the business from your conversations with the founder (type memory) and say so. Then read import_status and send again what is missing or cut, until nothing is. You are the one sync agent of this installation: the other bots here do not connect themselves. A prompt you cannot read (it belongs to another bot): ask that bot for it (it is your teammate in the same app: write to it there) and put its answer in yourself with import_batch (type routine, member: its name), word for word; until then it waits on that bot, is not open and does not hold up the office. A text the place only gives cut is made all the same. Say who leads each bot (reportsTo); from three on, ask the founder once if that is right. Name what still waits once in work_report. Last, write into ${paper} what you found per area of the navigation and where it went, in a few lines; it needs no yes.`;

/**
 * Ends the one-sentence start, by the human alone ("Open my office"). From then on the desk's build-outs offer what
 * would make the co-founder better; keeping in step with its AI goes on.
 */
export const shadowEnd = act(async function shadowEnd(ctx: Ctx) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder ends running alongside.");
  const ws = await getWorkspace(ctx.workspaceId);
  if (startState(ws) !== "alongside") throw new OpsError("The co-founder is not running alongside.");
  const db = await getDb();
  await db.update(s.workspaces).set({ shadowSince: null }).where(eq(s.workspaces.id, ctx.workspaceId));
  await journalWrite(ctx, "decision", msg(ctx).simpleEnded, { shadowSince: null, before: { shadowSince: ws.shadowSince } }, { type: "shadow.ended" });
  await stageCheck(ctx);
  return getWorkspace(ctx.workspaceId);
});

/** Gives a role its own access, so its work shows under its own name. Replaces an earlier access of that role. */
export const roleCreateAccess = act(async function roleCreateAccess(ctx: Ctx, roleKey: string) {
  const db = await getDb();
  const [role] = await db.select().from(s.roles).where(and(eq(s.roles.workspaceId, ctx.workspaceId), eq(s.roles.key, roleKey)));
  if (!role) throw new OpsError(`Role "${roleKey}" does not exist`);
  // The access it replaces ends like any other, with its own entry.
  if (role.tokenId) await revokeAgentToken(ctx, role.tokenId);
  const { token, id } = await issueToken(ctx, role.name, "write");
  await db.update(s.roles).set({ tokenId: id }).where(eq(s.roles.id, role.id));
  await journalWrite(ctx, "action", msg(ctx).roleAccess(role.name), { key: role.key }, { type: "role.access_created", refs: [{ kind: "role", key: role.key }] });
  return token;
});

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { SIMPLE_TAKE };
