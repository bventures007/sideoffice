import { getDb, schema as s } from "@/db";
import { and, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { type Ctx, act, msg } from "./base";
import { getWorkspace } from "./workspace";
import { clock } from "./operator";
import { journalQuery, journalWrite } from "./journal";
import { figureLikeKpi, kpiFreshness, kpisUnmeasured } from "./pulse";
import { cofounderPresence } from "./kpis";
import { itemCreate } from "./desk";
import { taskCancel } from "./tasks";
import { operatorReadable } from "./company";

// ---------- The office check: the platform looks for what nobody noticed ----------

/**
 * How the office checks itself: how far back it reads runs, how many failed runs in a row are a finding, how many
 * tasks it keeps open at once, after how many days it asks again when a task was closed and the finding still stands,
 * how often one company is looked at, and which companies (an AI called within `aliveDays`). An AI that came and has
 * been silent for `silentDays` while work waits for it is a finding, until `silentUntilDays`: after that nobody expects it.
 */
export const OFFICE_CHECK = { runDays: 14, failedInARow: 3, open: 5, againDays: 3, everyMinutes: 60, aliveDays: 7, silentDays: 3, silentUntilDays: 30 } as const;

/** One thing that does not add up. `key` stays the same while it stands, whatever the cause looks like meanwhile. */
export type OfficeFinding =
  | { key: string; kind: "kpi_misnamed"; kpi: string; name: string; days: number | null; figure: string; value: number; routine: string; scheduleId: string }
  | { key: string; kind: "kpi_unmeasured" | "kpi_quiet"; kpi: string; name: string; days: number }
  | { key: string; kind: "routine_failing"; scheduleId: string; routine: string; times: number }
  | { key: string; kind: "ai_silent"; ai: string; days: number };

/**
 * What does not add up in a company, read off and never stored: a KPI whose value is old, with the cause the office
 * can see (a routine reports the number under another name; no active skill measures it; one does and still no value
 * came), a routine whose last runs all failed, and an AI that stopped coming while work waits for it. A KPI that never had a value is a finding only where a number for
 * it is being reported. It names what it sees and never records or changes anything by guess.
 */
export async function officeCheck(workspaceId: string, now = clock()): Promise<OfficeFinding[]> {
  const db = await getDb();
  const [fresh, unmeasured, runs, presence, [plan], [task]] = await Promise.all([
    kpiFreshness(workspaceId, now),
    kpisUnmeasured(workspaceId),
    db.select({ scheduleId: s.scheduleRuns.scheduleId, title: s.schedules.title, dueAt: s.scheduleRuns.dueAt, status: s.scheduleRuns.status, figures: s.scheduleRuns.figures })
      .from(s.scheduleRuns).innerJoin(s.schedules, eq(s.schedules.id, s.scheduleRuns.scheduleId))
      .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), eq(s.schedules.active, true), ne(s.scheduleRuns.status, "running"), gte(s.scheduleRuns.dueAt, new Date(now.getTime() - OFFICE_CHECK.runDays * 86400_000))))
      .orderBy(desc(s.scheduleRuns.dueAt)).limit(1000),
    cofounderPresence(workspaceId, now),
    db.select({ id: s.schedules.id }).from(s.schedules).where(and(eq(s.schedules.workspaceId, workspaceId), eq(s.schedules.active, true))).limit(1),
    db.select({ id: s.items.id }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.direction, "to_agent"), eq(s.items.status, "open"))).limit(1),
  ]);
  const kpiKeys = new Set(fresh.map((k) => k.key));
  const nobody = new Set(unmeasured.map((k) => k.key));
  const found: OfficeFinding[] = [];
  for (const k of fresh.filter((x) => x.stale)) {
    const key = `kpi:${k.key}`;
    // The latest run since its last value that counted something named like it.
    const hit = runs.filter((r) => r.status === "done" && (!k.lastAt || r.dueAt > k.lastAt)).flatMap((r) => {
      const figure = Object.keys(r.figures ?? {}).find((f) => !kpiKeys.has(f) && figureLikeKpi(f, k.key));
      return figure ? [{ figure, value: r.figures![figure], routine: r.title, scheduleId: r.scheduleId }] : [];
    })[0];
    if (hit) found.push({ key, kind: "kpi_misnamed", kpi: k.key, name: k.name, days: k.ageDays, ...hit });
    else if (k.ageDays !== null) found.push({ key, kind: nobody.has(k.key) ? "kpi_unmeasured" : "kpi_quiet", kpi: k.key, name: k.name, days: k.ageDays });
  }
  for (const [scheduleId, list] of Map.groupBy(runs, (r) => r.scheduleId)) {
    const ok = list.findIndex((r) => r.status !== "failed");
    const times = ok < 0 ? list.length : ok;
    if (times >= OFFICE_CHECK.failedInARow) found.push({ key: `routine:${scheduleId}`, kind: "routine_failing", scheduleId, routine: list[0].title, times });
  }
  const silent = presence.lastSeen ? (now.getTime() - presence.lastSeen.getTime()) / 86400_000 : 0;
  if (silent >= OFFICE_CHECK.silentDays && silent < OFFICE_CHECK.silentUntilDays && (plan || task)) found.push({ key: "ai", kind: "ai_silent", ai: presence.primary ?? presence.agents[0]?.name ?? "", days: silent });
  return found;
}

/**
 * Acts on the check: every finding becomes one task for the co-founder's AI (`check.found`), at most
 * `OFFICE_CHECK.open` open at once, and a task whose finding is gone is taken back by the office itself
 * (`check.settled`). A silent AI is no task: nobody would read it (`ai_silent` is for the human, `ops/ahead.ts`). One the AI closed while the finding still stands is asked again after `againDays`.
 */
export const officeCheckRun = act(async function officeCheckRun(ctx: Ctx, now: Date = clock()) {
  const findings = (await officeCheck(ctx.workspaceId, now)).filter((f) => f.kind !== "ai_silent");
  const standing = new Set(findings.map((f) => f.key));
  const db = await getDb();
  const asked = (await journalQuery(ctx.workspaceId, { type: "check.found", limit: 200 })).flatMap((e) => {
    const key = e.refs.find((r) => r.kind === "check")?.key, itemId = e.refs.find((r) => r.kind === "item")?.key;
    return key && itemId ? [{ key, itemId }] : [];
  });
  const items = asked.length ? await db.select({ id: s.items.id, title: s.items.title, status: s.items.status, resolvedAt: s.items.resolvedAt }).from(s.items).where(and(eq(s.items.workspaceId, ctx.workspaceId), inArray(s.items.id, asked.map((a) => a.itemId)))) : [];
  const itemOf = new Map(items.map((i) => [i.id, i]));
  const m = msg(ctx);
  let settled = 0, filed = 0, open = 0;
  const waits = new Set<string>();
  for (const { key, itemId } of asked) {
    const item = itemOf.get(itemId);
    if (!item) continue;
    if (item.status !== "open") {
      if (item.resolvedAt && now.getTime() - item.resolvedAt.getTime() < OFFICE_CHECK.againDays * 86400_000) waits.add(key);
    } else if (standing.has(key)) { waits.add(key); open++; }
    else {
      await taskCancel(ctx, itemId, m.checkSettled);
      await journalWrite(ctx, "fact", m.checkSettledEntry(item.title), { key, itemId }, { type: "check.settled", refs: [{ kind: "check", key }, { kind: "item", key: itemId }] });
      settled++;
    }
  }
  for (const f of findings.filter((x) => !waits.has(x.key)).slice(0, Math.max(0, OFFICE_CHECK.open - open))) {
    const about = f.kind === "routine_failing" ? { kind: "schedule", key: f.scheduleId } : { kind: "kpi", key: f.kpi };
    const text = m.checkTask(f);
    const item = await itemCreate(ctx, { direction: "to_agent", kind: "task", title: text.title.slice(0, 200), body: text.body, refs: [about] });
    await journalWrite(ctx, "observation", text.title, { ...f, itemId: item.id }, { type: "check.found", refs: [{ kind: "check", key: f.key }, about, { kind: "item", key: item.id }] });
    filed++;
  }
  return { findings: findings.length, filed, settled };
});

/** When this server last looked at a company; after a restart it looks again, which changes nothing by itself. */
const lookedAt = new Map<string, number>();

/** The tick's part: every company whose AI is at work, each at most once per `everyMinutes`; what fails is logged and tried next time. */
export async function officeCheckTick(now = new Date()) {
  const db = await getDb();
  const alive = await db.selectDistinct({ id: s.agentTokens.workspaceId }).from(s.agentTokens).where(gte(s.agentTokens.lastUsedAt, new Date(now.getTime() - OFFICE_CHECK.aliveDays * 86400_000))).limit(1000);
  let filed = 0, settled = 0;
  for (const { id: workspaceId } of alive) {
    if (now.getTime() - (lookedAt.get(workspaceId) ?? 0) < OFFICE_CHECK.everyMinutes * 60_000) continue;
    lookedAt.set(workspaceId, now.getTime());
    try {
      const locale = (await getWorkspace(workspaceId)).locale as Ctx["locale"];
      const r = await officeCheckRun({ workspaceId, actor: "system", locale }, now);
      filed += r.filed;
      settled += r.settled;
    } catch (e) {
      lookedAt.delete(workspaceId);
      console.error("office check", workspaceId, e);
    }
  }
  return { filed, settled };
}

/** What the check finds now in every company the operator may read (`operatorReadable`), as text. Read only, files nothing. */
export async function operatorDebugCheck(own: string[], now = clock()) {
  const lines: string[] = [];
  for (const w of await operatorReadable(own)) {
    const found = await officeCheck(w.id, now);
    lines.push(`${w.name} (${w.id})${w.sandbox ? " [sandbox]" : ""}: ${found.length ? `${found.length} found` : "nothing found"}`);
    for (const f of found) {
      lines.push(f.kind === "ai_silent"
        ? `  ${f.kind}  "${f.ai}" silent for ${Math.floor(f.days)} days while work waits for it`
        : f.kind === "routine_failing"
        ? `  ${f.kind}  "${f.routine}" [${f.scheduleId}] failed ${f.times} times in a row`
        : `  ${f.kind}  ${f.kpi} ${f.days === null ? "never had a value" : `without a value for ${f.days} days`}${f.kind === "kpi_misnamed" ? `; "${f.routine}" [${f.scheduleId}] reports ${f.figure} = ${f.value}` : ""}`);
    }
  }
  return lines.join("\n");
}
