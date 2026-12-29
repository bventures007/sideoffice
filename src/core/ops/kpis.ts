import { getDb, schema as s } from "@/db";
import { and, eq, sql, inArray, desc, gte, ne, isNull } from "drizzle-orm";
import { KPI_TEMPLATES } from "../kpi-templates";
import { type Ctx, OpsError, act, msg } from "./base";
import { itemCreate } from "./desk";
import { getWorkspace, listAgentTokens } from "./workspace";
import { WAKE, wakeState } from "./nudge";
import { visitRhythm } from "./mirror";
import { clock } from "./operator";
import { journalQuery, journalWrite } from "./journal";
import { LEAD_FOUNDER, roleList } from "./skills";
import { contractGet } from "./records";
import { PRESENCE, kpiKeys } from "./pulse";
import { dayIn, handoverMembers, tasksOnFounder, kpiFigures, memberKpiKeys } from "./tasks";

// ---------- KPIs ----------

export const kpiUpsert = act(async function kpiUpsert(
  ctx: Ctx,
  k: { key: string; name: string; unit?: string; target?: number | null; direction?: "up" | "down"; category?: string; counts?: { contract: string; field: string; is: string[] } | null },
) {
  const db = await getDb();
  const counts = k.counts ? await kpiCountsCheck(ctx.workspaceId, k.counts) : k.counts;
  // A count out of a fixed total reads "3 / 15": "/15", "von 15" and "of 15" are written that way.
  const unit = (k.unit ?? "").trim().replace(/^(?:\/|of|von)\s*(\d[\d.,]*)$/i, "/ $1");
  const set = { name: k.name, unit, direction: k.direction ?? "up", active: true, ...(k.category ? { category: k.category } : {}), ...(k.target !== undefined ? { target: k.target } : {}), ...(counts !== undefined ? { counts } : {}) };
  const [row] = await db
    .insert(s.kpis)
    .values({ workspaceId: ctx.workspaceId, key: k.key, ...set })
    .onConflictDoUpdate({ target: [s.kpis.workspaceId, s.kpis.key], set })
    .returning();
  await journalWrite(ctx, "decision", msg(ctx).kpiDefined(row.name), row, { type: "kpi.defined", refs: [{ kind: "kpi", key: row.key }] });
  if (row.counts) await kpiRecount(ctx, row.counts.contract);
  return row;
});

export const kpiSetTarget = act(async function kpiSetTarget(ctx: Ctx, key: string, target: number | null) {
  const db = await getDb();
  const [was] = await db.select({ target: s.kpis.target }).from(s.kpis).where(and(eq(s.kpis.workspaceId, ctx.workspaceId), eq(s.kpis.key, key)));
  const [row] = await db
    .update(s.kpis)
    .set({ target })
    .where(and(eq(s.kpis.workspaceId, ctx.workspaceId), eq(s.kpis.key, key)))
    .returning();
  if (!row) throw new OpsError(`KPI "${key}" does not exist`);
  await journalWrite(ctx, "decision", msg(ctx).kpiTarget(row.name, target === null ? null : `${target} ${row.unit}`.trim()), { key, target, before: was?.target ?? null }, { type: "kpi.target_set", refs: [{ kind: "kpi", key }] });
  return row;
});

export type KpiOrigin = "counted" | "imported" | "reported";

/**
 * Records a value. An agent's number equal to the last one, without the day it was measured, is not a new measurement:
 * routines carry old numbers over in good faith, and stamped as today's one would hide from the desk and the office's
 * check that nobody measured. It keeps its day (`keptFrom`) and nothing is written, until someone sends it with `at`.
 */
export const kpiRecord = act(async function kpiRecord(ctx: Ctx, key: string, value: number, at?: Date, origin: KpiOrigin = "reported") {
  const db = await getDb();
  const [k] = await db.select().from(s.kpis).where(and(eq(s.kpis.workspaceId, ctx.workspaceId), eq(s.kpis.key, key)));
  if (!k) throw new OpsError(`KPI "${key}" does not exist. Create it with kpi_define first.`);
  // A figure the office counts itself takes no value from anyone: it would no longer say what is there.
  if (k.counts && origin !== "counted") throw new OpsError(`"${k.name}" is counted by the office itself (${k.counts.contract} with ${k.counts.field} ${k.counts.is.join(" or ")}). Change the objects, not the figure.`);
  if (origin === "reported" && !at) {
    const [last] = await db.select({ value: s.kpiValues.value, at: s.kpiValues.at }).from(s.kpiValues).where(and(eq(s.kpiValues.workspaceId, ctx.workspaceId), eq(s.kpiValues.kpiId, k.id))).orderBy(desc(s.kpiValues.at)).limit(1);
    if (last?.value === value) {
      const { timezone } = await getWorkspace(ctx.workspaceId), day = dayIn(timezone, last.at), today = dayIn(timezone, clock());
      return { key, value, origin, keptFrom: day, ...(day < today ? { note: `${value} is the value of ${day} already, so it keeps that day. If you measured it just now and it is unchanged, send it with the day: value ${value}, at "${today}". If you carried it over, read it at its source.` } : {}) };
    }
  }
  await db.insert(s.kpiValues).values({ workspaceId: ctx.workspaceId, kpiId: k.id, value, origin, actor: ctx.actor, ...(at ? { at } : {}) });
  // A value measured on another day than today says so, so the feed never shows an old measurement as today's.
  const tz = at ? (await getWorkspace(ctx.workspaceId)).timezone : null;
  const measured = at && tz && dayIn(tz, at) !== dayIn(tz, clock()) ? dayIn(tz, at) : null;
  await journalWrite(ctx, "fact", msg(ctx).kpiValue(k.name, `${value} ${k.unit}`.trim(), measured), { key, value, at, origin }, { type: "kpi.recorded", refs: [{ kind: "kpi", key }] });
  return { key, value, origin };
});

/**
 * How each KPI gets its values: the routine whose report last brought one (the keys of its `work.reported` entry), else
 * the one whose skill names the KPI as what it measures; null where none does. Read off, never stored, so the human
 * sees beside a value how often it is fetched.
 */
export async function kpiSources(workspaceId: string, keys: string[]) {
  if (!keys.length) return {};
  const db = await getDb();
  const [plans, skills] = await Promise.all([
    db.select({ id: s.schedules.id, title: s.schedules.title, recurrence: s.schedules.recurrence, skillKey: s.schedules.skillKey, runsIn: s.schedules.runsIn }).from(s.schedules).where(and(eq(s.schedules.workspaceId, workspaceId), eq(s.schedules.active, true))).limit(500),
    db.select({ key: s.skills.key, kpis: s.skills.kpis }).from(s.skills).where(and(eq(s.skills.workspaceId, workspaceId), eq(s.skills.active, true))).limit(500),
  ]);
  return Object.fromEntries(await Promise.all(keys.map(async (key) => {
    const reports = await journalQuery(workspaceId, { type: "work.reported", refs: [{ kind: "kpi", key }], limit: 10 });
    const last = reports.flatMap((e) => e.refs.filter((x) => x.kind === "schedule").map((x) => plans.find((p) => p.id === x.key)))
      .find((p) => p && p.recurrence.freq !== "once");
    const plan = last ?? plans.find((p) => p.recurrence.freq !== "once" && skills.some((k) => k.key === p.skillKey && k.kpis.includes(key)));
    return [key, plan ? { id: plan.id, title: plan.title, recurrence: plan.recurrence, runsIn: plan.runsIn } : null] as const;
  })));
}
export type KpiSource = NonNullable<Awaited<ReturnType<typeof kpiSources>>[string]>;

/**
 * The human reads an old date on a figure and says what should be different ("every morning"), or only that it be
 * measured anew: a task for the main AI, with the value, its day and the routine that brings it, so it can put it right.
 */
export const kpiAsk = act(async function kpiAsk(ctx: Ctx, key: string, text?: string) {
  const db = await getDb();
  const [k] = await db.select().from(s.kpis).where(and(eq(s.kpis.workspaceId, ctx.workspaceId), eq(s.kpis.key, key), eq(s.kpis.active, true)));
  if (!k) throw new OpsError(`KPI "${key}" does not exist`);
  if (k.counts) throw new OpsError(`"${k.name}" is counted by the office itself, so there is nothing to fetch.`);
  const [[last], sources, ws] = await Promise.all([
    db.select({ at: s.kpiValues.at, value: s.kpiValues.value }).from(s.kpiValues).where(and(eq(s.kpiValues.workspaceId, ctx.workspaceId), eq(s.kpiValues.kpiId, k.id))).orderBy(desc(s.kpiValues.at)).limit(1),
    kpiSources(ctx.workspaceId, [key]), getWorkspace(ctx.workspaceId),
  ]);
  const m = msg(ctx), said = (text ?? "").trim().slice(0, 1000), source = sources[key];
  return itemCreate(ctx, {
    direction: "to_agent", kind: "task", title: (said ? m.kpiAskTitle(k.name) : m.kpiMeasureTitle(k.name)).slice(0, 200),
    body: m.kpiAskBody({ key, said, last: last ? { value: `${last.value} ${k.unit}`.trim(), day: dayIn(ws.timezone, last.at) } : null, routine: source ? { id: source.id, title: source.title, runsIn: source.runsIn } : null }),
    refs: [{ kind: "kpi", key }, ...(source ? [{ kind: "schedule", key: source.id }] : [])],
  });
});

/** What a counted figure counts: a contract that exists, and a plain field of it. */
async function kpiCountsCheck(workspaceId: string, c: { contract: string; field: string; is: string[] }) {
  const contract = await contractGet(workspaceId, c.contract).catch(() => null);
  if (!contract) throw new OpsError(`There is no contract "${c.contract}" to count. Make it first (contract_save).`);
  const props = ((contract.schema as { properties?: Record<string, unknown> }).properties ?? {});
  if (!(c.field in props)) throw new OpsError(`The contract "${c.contract}" has no field "${c.field}" to count by. Its fields: ${Object.keys(props).join(", ")}.`);
  if (!c.is.length || c.is.some((v) => !String(v).trim())) throw new OpsError("Say which values count (is: one or more).");
  return { contract: c.contract, field: c.field, is: c.is.map(String) };
}

/** How many objects a counted figure finds now, read off the current state. */
async function kpiCountNow(workspaceId: string, c: { contract: string; field: string; is: string[] }) {
  const db = await getDb();
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.records).where(and(eq(s.records.workspaceId, workspaceId), eq(s.records.contract, c.contract), inArray(sql<string>`${s.records.data} ->> ${c.field}`, c.is)));
  return n;
}

/**
 * Counts again every figure that counts objects of this contract, and records a value where it changed (origin
 * `counted`, actor `system`). Called where objects change, so the figure follows what is there, never an AI's word.
 */
async function kpiRecount(ctx: Ctx, contract: string) {
  const db = await getDb();
  const rows = await db.select().from(s.kpis).where(and(eq(s.kpis.workspaceId, ctx.workspaceId), eq(s.kpis.active, true), sql`${s.kpis.counts} ->> 'contract' = ${contract}`)).limit(20);
  for (const k of rows) {
    const n = await kpiCountNow(ctx.workspaceId, k.counts!);
    const [last] = await db.select({ value: s.kpiValues.value }).from(s.kpiValues).where(and(eq(s.kpiValues.workspaceId, ctx.workspaceId), eq(s.kpiValues.kpiId, k.id))).orderBy(desc(s.kpiValues.at)).limit(1);
    if (!last || last.value !== n) await kpiRecord({ ...ctx, actor: "system" }, k.key, n, undefined, "counted");
  }
}

/** Adds KPIs from the library (or re-activates them). Names follow the workspace language. */
export const kpiAddTemplates = act(async function kpiAddTemplates(ctx: Ctx, keys: string[]) {
  const db = await getDb();
  const locale = msg(ctx).locale;
  const added = [];
  for (const t of KPI_TEMPLATES.filter((t) => keys.includes(t.key))) {
    const [row] = await db
      .insert(s.kpis)
      .values({ workspaceId: ctx.workspaceId, key: t.key, name: t.name[locale], unit: t.unit, direction: t.direction, category: t.category })
      .onConflictDoUpdate({ target: [s.kpis.workspaceId, s.kpis.key], set: { active: true } })
      .returning();
    await journalWrite(ctx, "decision", msg(ctx).kpiAdded(row.name), { key: row.key }, { type: "kpi.added", refs: [{ kind: "kpi", key: row.key }] });
    added.push(row);
  }
  return added;
});

export const kpiSetActive = act(async function kpiSetActive(ctx: Ctx, key: string, active: boolean) {
  const db = await getDb();
  const [row] = await db.update(s.kpis).set({ active }).where(and(eq(s.kpis.workspaceId, ctx.workspaceId), eq(s.kpis.key, key))).returning();
  if (!row) throw new OpsError(`KPI "${key}" does not exist`);
  await journalWrite(ctx, "decision", active ? msg(ctx).kpiAdded(row.name) : msg(ctx).kpiRemoved(row.name), { key }, { type: active ? "kpi.added" : "kpi.removed", refs: [{ kind: "kpi", key }] });
  return row;
});

/**
 * Whether the co-founder is there, read off its accesses: every call an agent makes notes the moment
 * (`agent_tokens.lastUsedAt`). "now" is a call within five minutes, "recent" within a day, "away" longer ago,
 * "never" when no agent has called yet. With it the last things it did, for the card that says who it is.
 */
export async function cofounderPresence(workspaceId: string, now = new Date()) {
  const db = await getDb();
  const tokens = await listAgentTokens(workspaceId);
  // One rhythm for the co-founder, whichever of its accesses it came through.
  const visitTimes = tokens.flatMap((a) => a.visits.map((v) => new Date(v)));
  // What prompted a visit: a knock at its address, or something the founder wrote to it on the desk.
  const since = new Date(Math.min(now.getTime(), ...visitTimes.map((v) => v.getTime())) - WAKE.promptedMs);
  const prompted = visitTimes.length ? [
    ...(await db.select({ at: s.journal.at }).from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), eq(s.journal.type, "agent.nudged"), gte(s.journal.at, since))).orderBy(desc(s.journal.id)).limit(200)).map((r) => r.at),
    ...(await db.select({ at: s.items.createdAt }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.direction, "to_agent"), sql`starts_with(${s.items.createdBy}, 'human:')`, gte(s.items.createdAt, since))).orderBy(desc(s.items.createdAt)).limit(200)).map((r) => r.at),
  ] : [];
  const rhythm = visitRhythm(visitTimes, now, prompted);
  const primaryId = (await getWorkspace(workspaceId)).primaryAccessId;
  const agents = tokens.map((a) => ({ name: a.name, primary: a.id === primaryId, lastUsedAt: a.lastUsedAt, lastTool: a.lastTool, wakeEveryMinutes: a.wakeEveryMinutes, wakeWhere: a.wakeWhere, wakeName: a.wakeName, wakeReportedAt: a.wakeReportedAt })).sort((a, b) => (b.lastUsedAt?.getTime() ?? 0) - (a.lastUsedAt?.getTime() ?? 0));
  const lastSeen = agents[0]?.lastUsedAt ?? null;
  // The AI the human chose for the co-founder comes first, so the card names it; the others stand by.
  const primary = agents.find((a) => a.primary)?.name ?? null;
  if (primary) agents.sort((a, b) => Number(b.primary) - Number(a.primary));
  const ago = lastSeen ? now.getTime() - lastSeen.getTime() : null;
  // At work: a call within the last two minutes, with the tool it called. Quiet: no call since, within the hour;
  // an AI in a chat only works while it answers, so after that nothing goes on until it is written to or woken.
  const activity = ago === null ? "none" as const : ago < PRESENCE.workingMs ? "working" as const : ago < PRESENCE.quietMs ? "quiet" as const : "none" as const;
  const lastTool = agents[0]?.lastTool ?? null;
  const state: "now" | "recent" | "away" | "never" = ago === null ? "never" : ago < 5 * 60_000 ? "now" : ago < 86400_000 ? "recent" : "away";
  const recent = await db.select({ id: s.journal.id, at: s.journal.at, summary: s.journal.summary }).from(s.journal)
    .where(and(eq(s.journal.workspaceId, workspaceId), sql`${s.journal.actor} like 'agent:%'`, sql`(${s.journal.type} is null or (${s.journal.type} <> 'kpi.recorded' and ${s.journal.type} not like 'inbox.%'))`)).orderBy(desc(s.journal.id)).limit(4);
  return { state, lastSeen, agents, primary, recent, activity, lastTool, rhythm, wake: wakeState(agents, rhythm, now) };
}

/**
 * What waits on the founder, counted once for every place that says so (the desk's headline and its chip "Needs
 * you", the phone app): open approvals, questions and requests put to them, and the handovers by hand
 * only they can carry, and the tasks somebody noted as waiting on them (`founderTasks`): nothing may wait on the
 * founder without being counted here. `canWait` is how many of the questions the AI goes on without meanwhile. Never a missed run,
 * a note or anything the AI can tidy itself; what is answered, withdrawn or carried drops out by itself.
 */
export async function founderWaiting(workspaceId: string) {
  const db = await getDb();
  const byHand = [...(await handoverMembers(workspaceId))].filter(([, way]) => way === "by_hand").map(([key]) => key);
  const [asks, [carry], [onThem]] = await Promise.all([
    db.select({ canWait: s.items.canWait, n: sql<number>`count(*)::int` }).from(s.items)
      .where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.direction, "to_human"), eq(s.items.status, "open"), ne(s.items.kind, "info"))).groupBy(s.items.canWait),
    byHand.length
      ? db.select({ n: sql<number>`count(*)::int` }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.kind, "task"), eq(s.items.status, "open"), inArray(s.items.toRole, byHand), isNull(s.items.handoverRaw)))
      : Promise.resolve([{ n: 0 }]),
    db.select({ n: sql<number>`count(*)::int` }).from(s.items).where(tasksOnFounder(workspaceId, byHand)),
  ]);
  const questions = asks.reduce((n, r) => n + r.n, 0);
  const canWait = asks.find((r) => r.canWait)?.n ?? 0;
  const tasks = onThem?.n ?? 0;
  return { count: questions + (carry?.n ?? 0) + tasks, questions, carry: carry?.n ?? 0, tasks, canWait };
}

/** How many figures an agent is told to steer by at once: more, and none of them steers anything. */
export const AGENT_KPIS = { max: 3 } as const;
/** What an agent is told beside its figures, in its briefing and at the start of every run. */
export const AGENT_KPIS_DO = "These are the figures your work is for: those your skills and projects measure that have a target, the furthest from it first. Everything you do should help move them towards it, directly or indirectly: choose and order your work by that, look at them before you begin, and where one is off its target say in your report what you did about it. A target is the founder's to change. They never stand above a rule, a budget or a task the founder gave you.";

/** Whether a value holds its target, by the KPI's direction; null without either. */
export const kpiOnTarget = (k: { value: number | null; target: number | null; direction: string }) =>
  k.value === null || k.target === null ? null : k.direction === "down" ? k.value <= k.target : k.value >= k.target;

/**
 * The figures an agent steers by, out of those its work reaches: only ones with a target, the furthest from it first
 * (as a share of the target), then those without a value yet, then those that hold. At most `AGENT_KPIS.max`.
 */
export function kpiSteering<T extends { value: number | null; target: number | null; direction: string }>(figures: T[]): T[] {
  const off = (k: T) => {
    const holds = kpiOnTarget(k);
    if (holds === null) return 0;
    return holds ? -1 : Math.abs(k.target! - k.value!) / (Math.abs(k.target!) || Math.abs(k.value!) || 1);
  };
  return figures.filter((k) => k.target !== null).sort((a, b) => off(b) - off(a)).slice(0, AGENT_KPIS.max);
}

/**
 * The figures an agent works for as it is told them (`yourKpis` in the briefing and at `runStart`): each with its
 * value, this month's target, whether it holds and which way it moved. Read off what already names them (a member's
 * skills and projects; every KPI for the main AI, which does the whole company's work); null when none has a target.
 */
export async function agentKpisBrief(workspaceId: string, agent?: string | null) {
  const role = agent ? (await roleList(workspaceId)).find((r) => r.key === agent) : undefined;
  const keys = role && role.reportsTo !== LEAD_FOUNDER ? await memberKpiKeys(workspaceId, role) : (await kpiKeys(workspaceId)).filter((k) => k.active).map((k) => k.key);
  const figures = kpiSteering((await kpiFigures(workspaceId, keys, keys.length)).figures);
  if (!figures.length) return null;
  const kpis = figures.map((k) => {
    const up = k.direction !== "down";
    const onTarget = kpiOnTarget(k);
    return {
      key: k.key, name: k.name, unit: k.unit, value: k.value, at: k.at, target: k.target, better: up ? "higher" : "lower",
      ...(onTarget === null ? {} : { onTarget }),
      ...(k.standing ? { standing: k.standing } : {}),
      ...(k.value !== null && k.before !== null ? { before: k.before, trend: k.value === k.before ? "flat" : (k.value > k.before) === up ? "improving" : "worsening" } : {}),
    };
  });
  return { do: AGENT_KPIS_DO, kpis };
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { kpiRecount };
