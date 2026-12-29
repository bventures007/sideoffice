import { type Recurrence, recurrenceProblem, moved, localDate, zonedToUtc, occurrences, RUN_REPORT } from "../schedule";
import { getDb, schema as s } from "@/db";
import { sql, and, eq, inArray, ne, gte, lt, desc, max, isNotNull, gt, lte } from "drizzle-orm";
import { type Ref } from "../refs";
import { SKILL_TEMPLATES } from "../skill-templates";
import { type Ctx, OpsError, act, msg, sameData } from "./base";
import { getWorkspace, listAgentTokens } from "./workspace";
import { UUID_RE } from "./mirror";
import { clock } from "./operator";
import { freeText, journalWrite, withRefs } from "./journal";
import { agentKpisBrief } from "./kpis";
import { KPI_REPORT_HOW, KPI_STALE, kpiFreshness } from "./pulse";
import { itemCreate } from "./desk";
import { stageCheck } from "./buildouts";
import { coveredTimes, scheduleTwins } from "./work-reports";
import { roleList, skillGet } from "./skills";
import { accountBrief, accountList } from "./accounts";
import { skillSetTrigger } from "./journey";

// ---------- Timetable ----------

/** `runsIn`: where the work still runs when it was taken over (see `schedules.runsIn`); null moves it here, undefined leaves it. */
export type ScheduleInput = { id?: string; title: string; instructions?: string; agent?: string; recurrence: Recurrence; skillKey?: string | null; roleKey?: string | null; accountKeys?: string[]; runsIn?: string | null };

/** The accounts a timetable entry names must exist; the order given is kept, repeats are dropped. */
async function knownAccounts(workspaceId: string, keys: string[]) {
  const have = new Set((await accountList(workspaceId)).map((a) => a.key));
  const unknown = keys.filter((k) => !have.has(k));
  if (unknown.length) throw new OpsError(`No account "${unknown.join(", ")}". Use account_list to see the accounts, or account_save to add one.`);
  return [...new Set(keys)];
}

/** The timetable's twins as groups, for the co-founder's briefing: each entry with its id, whether a skill owns it, and the last time it reported. */
export async function routinesDuplicate(workspaceId: string) {
  const rows = await scheduleList(workspaceId);
  const twins = scheduleTwins(rows);
  if (!twins.size) return [];
  const db = await getDb();
  const last = await db.select({ scheduleId: s.scheduleRuns.scheduleId, at: sql<Date>`max(${s.scheduleRuns.dueAt})` }).from(s.scheduleRuns)
    .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), inArray(s.scheduleRuns.scheduleId, [...twins.keys()]), ne(s.scheduleRuns.status, "running"))).groupBy(s.scheduleRuns.scheduleId);
  // A removal already proposed and waiting for the founder's yes is not proposed again.
  const proposed = await db.select({ id: s.items.id, change: s.items.setupChange }).from(s.items)
    .where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.status, "open"), sql`${s.items.setupChange}->>'kind' = 'schedule.remove'`)).limit(200);
  const waitingOn = new Map(proposed.map((p) => [(p.change as { id: string }).id, p.id]));
  const seen = new Set<string>();
  return [...twins].flatMap(([id, others]) => {
    if (seen.has(id)) return [];
    const group = [id, ...others].map((x) => rows.find((r) => r.id === x)!).filter(Boolean);
    group.forEach((r) => seen.add(r.id));
    const asked = group.map((r) => waitingOn.get(r.id)).find(Boolean);
    return [{ title: group[0].title, ...(asked ? { removalProposed: asked } : {}), entries: group.map((r) => { const at = last.find((l) => l.scheduleId === r.id)?.at; return { routine_id: r.id, title: r.title, managed: r.managed, ...(r.skillKey ? { skill: r.skillKey } : {}), lastReportedFor: at ? new Date(at) : null }; }) }];
  });
}

/** The active entry a new one would be the twin of (`scheduleTwins`): the same times and member, and the same title or skill. */
async function scheduleTwinOf(workspaceId: string, c: { title: string; recurrence: Recurrence; roleKey: string | null; agent?: string; skillKey: string | null }) {
  const rows = await scheduleList(workspaceId);
  const twins = scheduleTwins([...rows, { id: "", ...c, active: true }]).get("") ?? [];
  return rows.find((r) => twins.includes(r.id)) ?? null;
}

export const scheduleSave = act(async function scheduleSave(ctx: Ctx, input: ScheduleInput) {
  const problem = recurrenceProblem(input.recurrence);
  if (problem) throw new OpsError(`Invalid recurrence: ${problem}`);
  const db = await getDb();
  const skill = input.skillKey ? await skillGet(ctx.workspaceId, input.skillKey) : null;
  const role = input.roleKey ? (await roleList(ctx.workspaceId)).find((r) => r.key === input.roleKey) : null;
  if (input.roleKey && !role) throw new OpsError(`Role "${input.roleKey}" does not exist. Use team to see the roles.`);
  const accountKeys = input.accountKeys !== undefined ? await knownAccounts(ctx.workspaceId, input.accountKeys) : undefined;
  // The role does the work: without an explicit name, the entry is shown under the role's name.
  const runsIn = input.runsIn === undefined ? undefined : input.runsIn?.trim().slice(0, 200) || null;
  const values = { title: input.title, instructions: input.instructions ?? "", agent: input.agent || role?.name || "", recurrence: input.recurrence, skillKey: skill?.key ?? null, roleKey: role?.key ?? null, ...(accountKeys ? { accountKeys } : {}), ...(runsIn !== undefined ? { runsIn } : {}) };
  if (input.id) {
    const [current] = await db.select({ managed: s.schedules.managed, skillKey: s.schedules.skillKey, accountKeys: s.schedules.accountKeys, runsIn: s.schedules.runsIn }).from(s.schedules).where(and(eq(s.schedules.id, input.id), eq(s.schedules.workspaceId, ctx.workspaceId)));
    // An entry that belongs to a skill takes its title and instruction from the skill; what can be changed here
    // is when it runs, and that goes through the skill's trigger so the two never disagree.
    if (current?.managed && current.skillKey) {
      await skillSetTrigger(ctx, current.skillKey, { kind: "schedule", recurrence: input.recurrence });
      // Which accounts it works with is the entry's own, even when the skill owns when it runs.
      // So is where it still runs: a skill's work can have been taken over from elsewhere too.
      const ownChange = { ...(accountKeys && accountKeys.join() !== current.accountKeys.join() ? { accountKeys } : {}), ...(runsIn !== undefined && runsIn !== current.runsIn ? { runsIn } : {}) };
      if (Object.keys(ownChange).length) {
        await db.update(s.schedules).set(ownChange).where(eq(s.schedules.id, input.id));
        await journalWrite(ctx, "decision", msg(ctx).scheduleSaved(input.title), { scheduleId: input.id, ...ownChange, before: { accountKeys: current.accountKeys, runsIn: current.runsIn } }, { type: "schedule.saved", refs: [{ kind: "schedule", key: input.id }, ...[...(accountKeys ?? []), ...current.accountKeys].map((k) => ({ kind: "account", key: k }))] });
      }
      const [moved] = await db.select().from(s.schedules).where(eq(s.schedules.id, input.id));
      return moved;
    }
  }
  // An AI never makes the same routine twice: a new entry with the title or skill, times and member of one there is refused.
  if (!input.id && !ctx.actor.startsWith("human:")) {
    const twin = await scheduleTwinOf(ctx.workspaceId, { title: values.title, recurrence: values.recurrence, roleKey: values.roleKey, agent: values.agent, skillKey: values.skillKey });
    if (twin) throw new OpsError(`"${twin.title}" is in the timetable already with these times (id ${twin.id}). Report its runs with that id as routine_id, or change it with timetable_save and its id; a second entry would be the same routine twice.`);
  }
  const [was] = input.id ? await db.select().from(s.schedules).where(and(eq(s.schedules.id, input.id), eq(s.schedules.workspaceId, ctx.workspaceId))) : [];
  const [row] = input.id
    ? await db.update(s.schedules).set(values).where(and(eq(s.schedules.id, input.id), eq(s.schedules.workspaceId, ctx.workspaceId))).returning()
    : await db.insert(s.schedules).values({ ...values, workspaceId: ctx.workspaceId, createdBy: ctx.actor, createdAt: clock() }).returning();
  if (!row) throw new OpsError(`Timetable entry ${input.id} not found`);
  await journalWrite(ctx, "decision", msg(ctx).scheduleSaved(row.title), { scheduleId: row.id, ...values, before: was ? { title: was.title, instructions: was.instructions, agent: was.agent, recurrence: was.recurrence, skillKey: was.skillKey, roleKey: was.roleKey, accountKeys: was.accountKeys, runsIn: was.runsIn } : null }, { type: "schedule.saved", refs: [{ kind: "schedule", key: row.id }, ...(row.skillKey ? [{ kind: "skill", key: row.skillKey }] : []), ...[...new Set([...row.accountKeys, ...(was?.accountKeys ?? [])])].map((k) => ({ kind: "account", key: k }))] });
  return row;
});

/**
 * Changes a timetable entry in the parts given (`timetable_save` with an id): what is left out stays as it is, its
 * title and times included, so changing who does it or its instructions never sends the rest again and never clears
 * the skill, member or instructions it had. `null` clears skill, member or where it runs. Through `scheduleSave`.
 */
export const scheduleEdit = act(async function scheduleEdit(ctx: Ctx, input: Partial<Omit<ScheduleInput, "id">> & { id: string }) {
  const db = await getDb();
  const [was] = await db.select().from(s.schedules).where(and(eq(s.schedules.id, input.id), eq(s.schedules.workspaceId, ctx.workspaceId)));
  if (!was) throw new OpsError(`Timetable entry ${input.id} not found. timetable_list lists them.`);
  const has = (k: keyof typeof input) => input[k] !== undefined;
  return scheduleSave(ctx, {
    id: was.id,
    title: input.title?.trim() || was.title,
    recurrence: input.recurrence ?? was.recurrence,
    instructions: has("instructions") ? input.instructions : was.instructions,
    // The name shown follows a new member unless one is given.
    agent: has("agent") ? input.agent : has("roleKey") ? undefined : was.agent,
    skillKey: has("skillKey") ? input.skillKey : was.skillKey,
    roleKey: has("roleKey") ? input.roleKey : was.roleKey,
    ...(has("accountKeys") ? { accountKeys: input.accountKeys } : {}),
    ...(has("runsIn") ? { runsIn: input.runsIn } : {}),
  });
});

/**
 * Moves an entry in the calendar: one occurrence is dragged, the series behind it follows (`moved`). An entry
 * that belongs to a skill is moved through the skill's trigger, so the two never disagree.
 */
export const scheduleMove = act(async function scheduleMove(ctx: Ctx, id: string, from: string, to: string, time: string) {
  const db = await getDb();
  const [current] = await db.select().from(s.schedules).where(and(eq(s.schedules.id, id), eq(s.schedules.workspaceId, ctx.workspaceId)));
  if (!current) throw new OpsError(`Timetable entry ${id} not found`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new OpsError("A move needs the day it comes from, the day it goes to and a time");
  const next = moved(current.recurrence, from, to, time);
  const problem = recurrenceProblem(next);
  if (problem) throw new OpsError(`Invalid recurrence: ${problem}`);
  await recurrenceWrite(ctx, current, next);
  return { id, title: current.title, recurrence: next, undo: { id, before: current.recurrence, after: next } satisfies ScheduleMoveUndo };
});

export type ScheduleMoveUndo = { id: string; before: Recurrence; after: Recurrence };

/**
 * Takes a move back ("Undo" after a drop): the entry repeats again exactly as before it. Moving it back by hand
 * would not always do that (a Monday dropped on a Wednesday the entry already had). Only while nothing else changed it.
 */
export const scheduleMoveUndo = act(async function scheduleMoveUndo(ctx: Ctx, { id, before, after }: ScheduleMoveUndo) {
  const db = await getDb();
  const [current] = await db.select().from(s.schedules).where(and(eq(s.schedules.id, id), eq(s.schedules.workspaceId, ctx.workspaceId)));
  if (!current) throw new OpsError(`Timetable entry ${id} not found`);
  if (!sameData(current.recurrence, after)) throw new OpsError(msg(ctx).moveUndoLate);
  const problem = recurrenceProblem(before);
  if (problem) throw new OpsError(`Invalid recurrence: ${problem}`);
  await recurrenceWrite(ctx, current, before);
  return { id, title: current.title, recurrence: before };
});

/** Sets when an entry repeats: a skill's own entry through its skill, any other directly. */
async function recurrenceWrite(ctx: Ctx, current: typeof s.schedules.$inferSelect, next: Recurrence) {
  const { id } = current;
  if (current.managed && current.skillKey) {
    await skillSetTrigger(ctx, current.skillKey, { kind: "schedule", recurrence: next });
  } else {
    const db = await getDb();
    await db.update(s.schedules).set({ recurrence: next }).where(eq(s.schedules.id, id));
    await journalWrite(ctx, "decision", msg(ctx).scheduleSaved(current.title), { scheduleId: id, recurrence: next, before: current.recurrence }, { type: "schedule.moved", refs: [{ kind: "schedule", key: id }] });
  }
}

/** Takes a timetable entry out for good, with its full state in the journal. A skill's own entry goes with its skill. */
export const scheduleRemove = act(async function scheduleRemove(ctx: Ctx, id: string) {
  const db = await getDb();
  const [current] = await db.select().from(s.schedules).where(and(eq(s.schedules.id, id), eq(s.schedules.workspaceId, ctx.workspaceId)));
  if (!current) throw new OpsError(`Timetable entry ${id} not found`);
  if (current.managed) throw new OpsError(`"${current.title}" belongs to the skill "${current.skillKey}". Change or deactivate the skill instead.`);
  await db.delete(s.schedules).where(and(eq(s.schedules.id, id), eq(s.schedules.workspaceId, ctx.workspaceId)));
  const { workspaceId: _w, ...before } = current;
  await journalWrite(ctx, "decision", msg(ctx).scheduleRemoved(current.title), { scheduleId: id, before }, { type: "schedule.removed", refs: [{ kind: "schedule", key: id }, ...(current.skillKey ? [{ kind: "skill", key: current.skillKey }] : [])] });
  return { id, title: current.title };
});

/**
 * An AI proposes to take a timetable entry out (`timetable_remove`), above all one of two entries that are the same
 * routine (`scheduleTwins`, named in the briefing as `duplicateRoutines`). Only the founder's yes removes it
 * (`scheduleRemove` through `itemResolve`, journalled with the entry before); an entry that belongs to a skill goes by
 * switching the skill off instead.
 */
export const scheduleRemovePropose = act(async function scheduleRemovePropose(ctx: Ctx, id: string, reason: string) {
  const db = await getDb();
  const [row] = UUID_RE.test(id) ? await db.select().from(s.schedules).where(and(eq(s.schedules.id, id), eq(s.schedules.workspaceId, ctx.workspaceId))) : [];
  if (!row) throw new OpsError(`No timetable entry "${id}". timetable_list lists them.`);
  if (row.managed) throw new OpsError(`"${row.title}" belongs to the skill "${row.skillKey}": it goes with the skill (skill_remove), or remove its twin instead.`);
  if (!reason.trim()) throw new OpsError("Say with reason why this entry should go; the founder reads it before deciding.");
  const twins = scheduleTwins(await scheduleList(ctx.workspaceId)).get(id) ?? [];
  const body = [reason.trim(), msg(ctx).scheduleRemovalEffect(twins.length)].join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).scheduleRemovalProposal(row.title), body, refs: [{ kind: "schedule", key: id }] });
  const change = { kind: "schedule.remove" as const, id, title: row.title };
  await db.update(s.items).set({ setupChange: change }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, scheduleId: id, twins, reason: freeText(reason.trim()) }, { type: "schedule.removal_proposed", refs: [{ kind: "item", key: item.id }, { kind: "schedule", key: id }] });
  return { ...item, setupChange: change };
});

export const scheduleSetActive = act(async function scheduleSetActive(ctx: Ctx, id: string, active: boolean, opts: { /** Paused or resumed with this skill (`skillSetActive`), so switching it on again brings back what switching it off paused. */ withSkill?: string } = {}) {
  const db = await getDb();
  const [current] = await db.select().from(s.schedules).where(and(eq(s.schedules.id, id), eq(s.schedules.workspaceId, ctx.workspaceId)));
  if (current?.managed) throw new OpsError(`"${current.title}" belongs to the skill "${current.skillKey}". Change or deactivate the skill instead.`);
  const [row] = await db.update(s.schedules).set({ active }).where(and(eq(s.schedules.id, id), eq(s.schedules.workspaceId, ctx.workspaceId))).returning();
  if (!row) throw new OpsError(`Timetable entry ${id} not found`);
  await journalWrite(ctx, "decision", active ? msg(ctx).scheduleResumed(row.title) : msg(ctx).schedulePaused(row.title), { scheduleId: id, ...(opts.withSkill ? { withSkill: opts.withSkill } : {}) }, { type: active ? "schedule.resumed" : "schedule.paused", refs: [{ kind: "schedule", key: id }, ...(opts.withSkill ? [{ kind: "skill", key: opts.withSkill }] : [])] });
  return row;
});

export async function scheduleList(workspaceId: string) {
  const db = await getDb();
  return db.select().from(s.schedules).where(eq(s.schedules.workspaceId, workspaceId)).orderBy(s.schedules.createdAt);
}

/**
 * Every planned occurrence in [from, to) with its run, if one was reported. With `paused`, a paused entry also
 * shows where it would run from now on (marked `paused`), for the calendar; nothing of that is ever due.
 */
export async function scheduleOccurrences(workspaceId: string, from: Date, to: Date, opts: { paused?: boolean; now?: Date } = {}) {
  const db = await getDb();
  const [ws, plans, runs] = await Promise.all([
    getWorkspace(workspaceId),
    scheduleList(workspaceId),
    db.select().from(s.scheduleRuns).where(and(eq(s.scheduleRuns.workspaceId, workspaceId), gte(s.scheduleRuns.dueAt, from), lt(s.scheduleRuns.dueAt, to))),
  ]);
  const runOf = new Map(runs.map((r) => [`${r.scheduleId}|${r.dueAt.getTime()}`, r]));
  const twins = scheduleTwins(plans);
  const runsOf = (id: string) => runs.filter((r) => r.scheduleId === id).map((r) => r.dueAt);
  return plans
    .flatMap((p) => {
      // An entry counts from the day it was created: it is never overdue for days before it existed.
      const born = localDate(p.createdAt, ws.timezone);
      const since = zonedToUtc(born.y, born.m, born.d, 0, 0, ws.timezone);
      // A paused entry has no past it missed: what it would do is shown from now on only.
      const begin = new Date(Math.max(from.getTime(), since.getTime(), p.active ? 0 : (opts.now ?? new Date()).getTime()));
      const planned = (p.active || opts.paused) && begin < to ? occurrences(p.recurrence, begin, to, ws.timezone) : [];
      // A run reported before the entry was moved counts for the new time of that day; a twin's run counts for its twin.
      const covered = coveredTimes(p.recurrence, planned, runsOf(p.id), (twins.get(p.id) ?? []).flatMap(runsOf), ws.timezone);
      const movedRuns = new Set([...covered.values()].filter((c) => c.how === "moved").map((c) => c.dueAt.getTime()));
      // A paused or changed plan still shows what was actually reported, once.
      const reported = runs.filter((r) => r.scheduleId === p.id && !movedRuns.has(r.dueAt.getTime())).map((r) => r.dueAt);
      const times = [...new Set([...planned, ...reported].map((d) => d.getTime()))];
      return times.map((t) => {
        const cover = covered.get(t);
        const run = runOf.get(`${p.id}|${t}`) ?? (cover && cover.how !== "run" ? runs.find((r) => r.dueAt.getTime() === cover.dueAt.getTime() && (cover.how === "moved" ? r.scheduleId === p.id : twins.get(p.id)?.includes(r.scheduleId))) : undefined);
        return { scheduleId: p.id, title: p.title, agent: p.agent, instructions: p.instructions, skillKey: p.skillKey, roleKey: p.roleKey, accountKeys: p.accountKeys, runsIn: p.runsIn, dueAt: new Date(t), ...(p.recurrence.everyHours ? { withinDay: true } : {}), ...(!run && t < p.createdAt.getTime() ? { beforeCreated: true } : {}), ...(cover && cover.how !== "run" ? { coveredBy: cover.how } : {}), paused: !p.active && !run, run: run ? { id: run.id, status: run.status, summary: run.summary, matchedBy: run.matchedBy, notable: run.notable, deviation: run.deviation, figures: run.figures, startedAt: run.startedAt, unfinished: isUnfinished(run, opts.now) } : null };
      });
    })
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}

/** A run that was started and has no report this many hours later was left behind. */
export const RUN_UNFINISHED_HOURS = RUN_REPORT.unfinishedHours;
const isUnfinished = (run: { status: string; startedAt: Date }, now = new Date()) => run.status === "running" && now.getTime() - run.startedAt.getTime() > RUN_UNFINISHED_HOURS * 3600_000;

/** Runs started and never reported, however long ago: they stay in front of the agent until it reports them. */
async function runsUnfinished(workspaceId: string, now = new Date()) {
  const db = await getDb();
  return db
    .select({ runId: s.scheduleRuns.id, scheduleId: s.scheduleRuns.scheduleId, title: s.schedules.title, dueAt: s.scheduleRuns.dueAt, startedAt: s.scheduleRuns.startedAt, by: s.scheduleRuns.actor })
    .from(s.scheduleRuns)
    .innerJoin(s.schedules, eq(s.schedules.id, s.scheduleRuns.scheduleId))
    .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), eq(s.scheduleRuns.status, "running"), lt(s.scheduleRuns.startedAt, new Date(now.getTime() - RUN_UNFINISHED_HOURS * 3600_000))))
    .orderBy(s.scheduleRuns.startedAt)
    .limit(50);
}

/**
 * What the agent should do now: due in the last 48 hours without a finished run, plus the next 24 hours, and
 * every run it started and never reported (`unfinished`), which stays here until timetable_finish closes it.
 */
export async function scheduleDue(workspaceId: string, now = new Date()) {
  const [all, unfinished] = await Promise.all([scheduleOccurrences(workspaceId, new Date(now.getTime() - 48 * 3600000), new Date(now.getTime() + 24 * 3600000), { now }), runsUnfinished(workspaceId, now)]);
  // An entry repeated during the day catches up with its latest due time only: missed earlier ones are not each worked off.
  const latest = new Map<string, number>();
  for (const o of all) if (o.withinDay && !o.run && o.dueAt <= now) latest.set(o.scheduleId, Math.max(latest.get(o.scheduleId) ?? 0, o.dueAt.getTime()));
  // A time before the entry was saved is not due: it counts from when it was made, not from the start of that day.
  const open = all.filter((o) => !("beforeCreated" in o && o.beforeCreated) && (!o.run || o.run.status === "running") && !o.run?.unfinished && !(o.withinDay && !o.run && o.dueAt <= now && o.dueAt.getTime() < latest.get(o.scheduleId)!));
  // An entry that still runs elsewhere is done there: it is started here only by the run it mirrors, to report it.
  const slim = (o: (typeof all)[number]) => ({ scheduleId: o.scheduleId, title: o.title, agent: o.agent, role: o.roleKey, skill: o.skillKey, ...(o.accountKeys.length ? { accounts: o.accountKeys } : {}), ...(o.runsIn ? { runsIn: o.runsIn } : {}), instructions: o.instructions, dueAt: o.dueAt, runId: o.run?.id ?? null });
  return { dueNow: open.filter((o) => o.dueAt <= now).map(slim), upcoming: open.filter((o) => o.dueAt > now).map(slim), unfinished };
}

/**
 * When a timetable entry counts as missed: a planned time `graceMinutes` past without a run reported for it,
 * looked for this far back. Every entry that is not paused is expected to report each run, mirrored or not;
 * while the co-founder settles in, only the mirrored ones (`runsIn`), since its own entries begin once it works regularly.
 */
export const HEARTBEAT = { graceMinutes: 60, lookBackHours: 48, shown: 20, silentAfter: 2, streakDays: 200 } as const;
/**
 * Work taken over that still runs elsewhere (`schedules.runsIn`), with the runs reported here and how many of
 * them were clean (done, nothing out of the ordinary): the co-founder proposes the move once there are
 * `MOVE_AFTER_CLEAN_RUNS`.
 */
export async function takenOverView(workspaceId: string, now = new Date()) {
  const db = await getDb();
  const every = await scheduleList(workspaceId);
  const rows = every.filter((r) => r.runsIn && r.active);
  if (!rows.length) return [];
  const [ws] = await db.select({ timezone: s.workspaces.timezone }).from(s.workspaces).where(eq(s.workspaces.id, workspaceId));
  const tz = ws?.timezone ?? "Europe/Berlin";
  // A twin's run counts for its twin, as everywhere else (`coveredTimes`).
  const twins = scheduleTwins(every);
  const ids = [...new Set(rows.flatMap((r) => [r.id, ...(twins.get(r.id) ?? [])]))];
  const runs = await db.select({ scheduleId: s.scheduleRuns.scheduleId, status: s.scheduleRuns.status, notable: s.scheduleRuns.notable, dueAt: s.scheduleRuns.dueAt }).from(s.scheduleRuns)
    .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), inArray(s.scheduleRuns.scheduleId, ids)));
  return rows.map((r) => {
    const own = runs.filter((x) => x.scheduleId === r.id);
    const theirs = runs.filter((x) => twins.get(r.id)?.includes(x.scheduleId));
    const all = [...own, ...theirs];
    const mine = own.filter((x) => x.status !== "running");
    const clean = mine.filter((x) => x.status === "done" && !x.notable).length;
    // Silent: the routine there should have run (by its rhythm, with some grace) and nothing was reported here since.
    // This is the one part of mirroring the platform observes instead of taking the agent's word.
    const last = all.reduce<Date | null>((m, x) => (!m || x.dueAt > m ? x.dueAt : m), null);
    const from = new Date(Math.max(r.createdAt.getTime(), (last?.getTime() ?? 0) + 1, now.getTime() - SILENT.lookBackDays * 86400_000));
    const to = new Date(now.getTime() - SILENT.graceHours * 3600_000);
    const planned = from < to ? occurrences(r.recurrence, from, to, tz) : [];
    // A run reported before the entry was moved still counts for that day.
    const covered = coveredTimes(r.recurrence, planned, own.map((x) => x.dueAt), theirs.map((x) => x.dueAt), tz);
    const missed = planned.filter((at) => !covered.has(at.getTime()));
    return { scheduleId: r.id, title: r.title, skillKey: r.skillKey ?? null, runsIn: r.runsIn!, runsHere: mine.length, cleanRuns: clean, readyToMove: clean >= MOVE_AFTER_CLEAN_RUNS, lastReportedFor: last, silentSince: missed[0] ?? null, missedRuns: missed.length };
  });
}
/** When a mirrored routine counts as silent: the heartbeat's grace, the same as missed on the desk, looked for this far back. */
export const SILENT = { graceHours: HEARTBEAT.graceMinutes / 60, lookBackDays: 14 };
export const MOVE_AFTER_CLEAN_RUNS = 2;

/** The last reports of one timetable entry, newest first: what the run before found, so the next one looks for it. */
async function runReportsOf(workspaceId: string, scheduleId: string, limit = 3) {
  const db = await getDb();
  return db
    .select({ dueAt: s.scheduleRuns.dueAt, status: s.scheduleRuns.status, summary: s.scheduleRuns.summary, notable: s.scheduleRuns.notable, deviation: s.scheduleRuns.deviation, figures: s.scheduleRuns.figures })
    .from(s.scheduleRuns)
    .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), eq(s.scheduleRuns.scheduleId, scheduleId), ne(s.scheduleRuns.status, "running")))
    .orderBy(desc(s.scheduleRuns.dueAt))
    .limit(limit);
}

/** What a run reports when it ends. `notable` is always answered: "none" says it looked and found nothing. */
/** `unanswered` keeps a run whose report left notable out (work_report), marked as such, instead of refusing it. */
export type RunReport = { notable: string | null; unanswered?: boolean; figures?: Record<string, number> | null; deviation?: string | null; /** The office found the run for a report that named none (`routineGuess`). */ matchedBy?: "only" | "title" };
const NOTHING = /^(none|nothing|no|-|–|n\/a|keine?s?|nichts|nein)\.?$/i;

/** A run counts for the skill it followed, the role that did it and the accounts it worked with, so each gets a timeline of its runs. */
const planRefs = (plan: { skillKey: string | null; roleKey: string | null; accountKeys?: string[] }): Ref[] => [...(plan.skillKey ? [{ kind: "skill", key: plan.skillKey }] : []), ...(plan.roleKey ? [{ kind: "role", key: plan.roleKey }] : []), ...(plan.accountKeys ?? []).map((k) => ({ kind: "account", key: k }))];

async function lastJournalId(workspaceId: string) {
  const db = await getDb();
  const [r] = await db.select({ id: max(s.journal.id) }).from(s.journal).where(eq(s.journal.workspaceId, workspaceId));
  return r?.id ?? 0;
}

/**
 * The team member behind an agent's actor ("agent:<access name>"), by its name: the desk says which member wrote,
 * never which AI it thinks with. An access name a co-founder's access shares is left out, so nothing is misnamed.
 */
export async function actorMembers(workspaceId: string) {
  const [tokens, roles] = await Promise.all([listAgentTokens(workspaceId), roleList(workspaceId)]);
  const nameOf = new Map(roles.map((r) => [r.key, r.name]));
  const keyOf = new Map(roles.filter((r) => r.tokenId).map((r) => [r.tokenId!, r.key]));
  const members = new Map<string, string>();
  const shared = new Set<string>();
  for (const t of tokens) {
    const member = nameOf.get(t.roleKey ?? keyOf.get(t.id) ?? "");
    const actor = `agent:${t.name}`;
    if (!member || (members.has(actor) && members.get(actor) !== member)) shared.add(actor);
    else members.set(actor, member);
  }
  for (const actor of shared) members.delete(actor);
  return members;
}

/**
 * The team members whose own AI comes through their own address (`/api/mcp/<role key>`), with that access's name:
 * a member's routines are then that AI's, so a product bot can think with ChatGPT while the co-founder thinks with
 * Grok, and nothing runs twice. Read off the accesses, never stored.
 */
export async function membersCarried(workspaceId: string) {
  const db = await getDb();
  const [tokens, pasted] = await Promise.all([listAgentTokens(workspaceId), db.select({ key: s.roles.key, tokenId: s.roles.tokenId }).from(s.roles).where(and(eq(s.roles.workspaceId, workspaceId), isNotNull(s.roles.tokenId)))]);
  // Either approved at the member's address (the access names its member) or a key made for the member and pasted.
  const keyOf = new Map(pasted.map((r) => [r.tokenId!, r.key]));
  const carried = new Map<string, string>();
  for (const t of tokens) {
    const member = t.roleKey ?? keyOf.get(t.id);
    if (member && !t.invitationId && t.access === "write" && !carried.has(member)) carried.set(member, t.name);
  }
  return carried;
}

/**
 * Who carries a routine (rule 2): the member's own AI where its member has one (`membersCarried`), a person by hand,
 * a worker the platform runs, else the co-founder's AI (one of the company's own accesses, the main or any other).
 * `nobody` when the AI that would carry it never called: no access for it, or none that ever came. A time such a routine
 * passes is not missed but waiting for an AI, so neither the pulse nor the desk counts it against anyone, and the
 * founder sees at once, not after missed runs, how many routines have nobody (`unstaffed`). Read off the active
 * timetable entries, the members and the accesses, never stored; the same for every company.
 */
export const CARRIER_KINDS = ["member", "cofounder", "by_hand", "worker", "nobody"] as const;
export type RoutineCarrier = (typeof CARRIER_KINDS)[number];
/** Who carries one routine, by name: the member (none for the co-founder's own), the AI it thinks with, when that AI last called, whether anything wakes it. */
export type RoutineWho = { carrier: RoutineCarrier; member: string | null; ai: string | null; lastSeen: Date | null; woken: boolean };
export async function routineCarriers(workspaceId: string) {
  const db = await getDb();
  const [entries, roles, tokens] = await Promise.all([
    db.select({ id: s.schedules.id, title: s.schedules.title, roleKey: s.schedules.roleKey }).from(s.schedules).where(and(eq(s.schedules.workspaceId, workspaceId), eq(s.schedules.active, true))),
    db.select({ key: s.roles.key, name: s.roles.name, way: s.roles.way, tokenId: s.roles.tokenId, thinker: s.roles.thinker }).from(s.roles).where(eq(s.roles.workspaceId, workspaceId)),
    listAgentTokens(workspaceId),
  ]);
  const primaryId = (await getWorkspace(workspaceId)).primaryAccessId;
  const wayOf = new Map(roles.map((r) => [r.key, r.way]));
  const memberOfToken = new Map(roles.filter((r) => r.tokenId).map((r) => [r.tokenId!, r.key]));
  // A member's own accesses, and whether any of them ever called; the rest that may write are the co-founder's.
  const own = new Map<string, boolean>();
  let cofounderCame = false;
  for (const t of tokens) {
    if (t.invitationId || t.access !== "write") continue;
    const member = t.roleKey ?? memberOfToken.get(t.id);
    if (member) own.set(member, (own.get(member) ?? false) || Boolean(t.lastUsedAt));
    else if (t.lastUsedAt) cofounderCame = true;
  }
  const carrierOf = (roleKey: string | null): RoutineCarrier => {
    const way = roleKey ? wayOf.get(roleKey) : undefined;
    if (way === "by_hand") return "by_hand";
    if (way === "worker") return "worker";
    if (roleKey && own.has(roleKey)) return own.get(roleKey) ? "member" : "nobody";
    return cofounderCame ? "cofounder" : "nobody";
  };
  const byEntry = new Map(entries.map((e) => [e.id, carrierOf(e.roleKey)]));
  // Who that is by name, and the AI it thinks with: when it last called and whether anything wakes it (an address, or a
  // rhythm of its own it reported). The co-founder's is the AI the founder chose, else the one that called last.
  const writers = tokens.filter((t) => !t.invitationId && t.access === "write");
  const latest = (list: typeof writers) => [...list].sort((a, b) => (b.lastUsedAt?.getTime() ?? 0) - (a.lastUsedAt?.getTime() ?? 0))[0];
  const cofounderAi = writers.find((t) => t.id === primaryId) ?? latest(writers.filter((t) => !(t.roleKey ?? memberOfToken.get(t.id))));
  const whoOf = (roleKey: string | null): RoutineWho => {
    const carrier = carrierOf(roleKey);
    const role = roleKey ? roles.find((r) => r.key === roleKey) : undefined;
    const ai = carrier === "member" || (carrier === "nobody" && role && own.has(role.key))
      ? latest(writers.filter((t) => (t.roleKey ?? memberOfToken.get(t.id)) === roleKey))
      : carrier === "cofounder" || carrier === "nobody" ? cofounderAi : undefined;
    return {
      carrier, member: role?.name ?? null, ai: carrier === "by_hand" ? role?.thinker || null : ai?.name ?? null,
      lastSeen: ai?.lastUsedAt ?? null, woken: Boolean(ai && (ai.nudgeUrl || ai.wakeEveryMinutes)),
    };
  };
  const who = new Map(entries.map((e) => [e.id, whoOf(e.roleKey)]));
  const nobody = entries.filter((e) => byEntry.get(e.id) === "nobody");
  return { byEntry, who, unstaffed: { count: nobody.length, titles: nobody.map((e) => e.title).slice(0, HEARTBEAT.shown), cofounderCame } };
}

/** What the briefing tells the co-founder about routines a member's own AI carries. */
export const CARRIED = "Routines marked carriedBy belong to a team member whose own AI comes through its own address: that AI runs and reports them. Do not start them (timetable_start refuses); if one is missed, give that member a task (desk_task_give) or tell the founder.";

/**
 * An agent may not start a routine of a member that has its own AI, unless it is that member: the routine is that
 * AI's, and a second run elsewhere would do the work twice. The human (closing what was missed) is never held.
 */
async function carriedElsewhere(ctx: Ctx, plan: { title: string; roleKey: string | null }) {
  if (!plan.roleKey || !ctx.actor.startsWith("agent:") || ctx.roleKey === plan.roleKey) return;
  const carrier = (await membersCarried(ctx.workspaceId)).get(plan.roleKey);
  if (carrier) throw new OpsError(`"${plan.title}" belongs to the team member "${plan.roleKey}", whose own AI ("${carrier}") carries it through its own address. Leave it to that AI so nothing runs twice; if it is stuck, give that member a task with desk_task_give or tell the founder.`);
}

export const runStart = act(async function runStart(ctx: Ctx, scheduleId: string, dueAt: Date) {
  const db = await getDb();
  const [plan] = await db.select().from(s.schedules).where(and(eq(s.schedules.id, scheduleId), eq(s.schedules.workspaceId, ctx.workspaceId)));
  if (!plan) throw new OpsError(`Timetable entry ${scheduleId} not found`);
  if (Number.isNaN(dueAt.getTime())) throw new OpsError("due_at is not a valid date");
  await carriedElsewhere(ctx, plan);
  const ws = await getWorkspace(ctx.workspaceId);
  const hit = occurrences(plan.recurrence, new Date(dueAt.getTime() - 60000), new Date(dueAt.getTime() + 60000), ws.timezone)[0];
  if (!hit) throw new OpsError(`"${plan.title}" is not planned for ${dueAt.toISOString()}. Use timetable_due to get the exact due times.`);
  const journalFrom = await lastJournalId(ctx.workspaceId);
  const [run] = await db
    .insert(s.scheduleRuns)
    .values({ workspaceId: ctx.workspaceId, scheduleId, dueAt: hit, actor: ctx.actor, journalFrom })
    .onConflictDoNothing()
    .returning();
  if (!run) throw new OpsError(`A run for "${plan.title}" at ${hit.toISOString()} already exists. Finish it with timetable_finish.`);
  await journalWrite(ctx, "action", msg(ctx).runStarted(plan.title), { runId: run.id, scheduleId }, { type: "schedule.started", refs: [{ kind: "schedule", key: scheduleId }, { kind: "run", key: run.id }, ...planRefs(plan)] });
  // The procedure comes along, so the agent does not have to fetch it separately, and so do the last reports of
  // this entry: what the runs before found is what this one looks at first.
  const [skill, lastReports] = await Promise.all([plan.skillKey ? skillGet(ctx.workspaceId, plan.skillKey).catch(() => null) : null, runReportsOf(ctx.workspaceId, scheduleId)]);
  // And the accounts this run works with: which one, what it is for, and where its sign-in is.
  const accounts = plan.accountKeys.length ? (await accountList(ctx.workspaceId)).filter((a) => plan.accountKeys.includes(a.key)).map(accountBrief) : [];
  // The figures this kind of run counts, from the library, so every run of it reports the same ones; for a skill
  // of the company's own the agent names them itself.
  const figures = SKILL_TEMPLATES.find((t) => t.key === plan.skillKey)?.report ?? [];
  // And the company's KPIs this run may measure, by key, with when each last got a value: what it counts of them goes
  // under kpis in its report, so the desk follows. The skill's own first, then the rest, those the office counts left out.
  const linked = new Set(skill?.kpis ?? []);
  const kpis = (await kpiFreshness(ctx.workspaceId)).filter((k) => !k.counted)
    .sort((a, b) => Number(linked.has(b.key)) - Number(linked.has(a.key)))
    .slice(0, KPI_STALE.runStart)
    .map((k) => ({ key: k.key, name: k.name, unit: k.unit, lastAt: k.lastAt, ...(k.stale ? { stale: true } : {}), ...(linked.has(k.key) ? { ofThisSkill: true } : {}) }));
  // And the figures the agent doing it works for: what this run should help move.
  const yourKpis = await agentKpisBrief(ctx.workspaceId, plan.roleKey ?? ctx.roleKey);
  return { runId: run.id, title: plan.title, instructions: plan.instructions, dueAt: hit, ...(yourKpis ? { yourKpis } : {}), skill: skill && { key: skill.key, name: skill.name, body: skill.body }, lastReports, report: { figures, ...(figures.length ? {} : { note: "Name the figures you count yourself, and use the same names in every run of this entry." }), ...(kpis.length ? { kpis, kpisHow: KPI_REPORT_HOW } : {}) }, ...(accounts.length ? { accounts } : {}) };
});

/**
 * Ends a run with its report: what was done (`summary`), what was out of the ordinary (`notable`, always
 * answered, "none" when nothing was), what it counted (`figures`) and where it did not follow its skill
 * (`deviation`). A run that ends without a report is refused, because the report is what the next run and the
 * weekly review learn from.
 */
export const runFinish = act(async function runFinish(ctx: Ctx, runId: string, status: "done" | "skipped" | "failed", summary: string, report: RunReport) {
  if ((summary?.trim().length ?? 0) < RUN_REPORT.summaryMin) throw new OpsError("summary is required: say what you did and what came of it, in two or three sentences.");
  if (!report?.unanswered && (report?.notable == null || !String(report.notable).trim())) throw new OpsError('notable is required: say what was out of the ordinary, or "none" if you looked and found nothing.');
  const said = report.notable?.trim() ?? "";
  const notable = !said || NOTHING.test(said) ? null : said;
  const deviation = report.deviation?.trim() && !NOTHING.test(report.deviation.trim()) ? report.deviation.trim() : null;
  const figures = report.figures && Object.keys(report.figures).length ? report.figures : null;
  if (figures && Object.values(figures).some((v) => typeof v !== "number" || !Number.isFinite(v))) throw new OpsError("figures must be numbers by name, for example {\"checked\": 14}.");
  const db = await getDb();
  const [open] = await db
    .select({ run: s.scheduleRuns, title: s.schedules.title, plan: s.schedules })
    .from(s.scheduleRuns)
    .innerJoin(s.schedules, eq(s.schedules.id, s.scheduleRuns.scheduleId))
    .where(and(eq(s.scheduleRuns.id, runId), eq(s.scheduleRuns.workspaceId, ctx.workspaceId)));
  if (!open) throw new OpsError(`Run ${runId} not found`);
  if (open.run.status !== "running") throw new OpsError(`Run ${runId} is already ${open.run.status}`);
  const entry = await journalWrite(ctx, status === "done" ? "action" : "observation", msg(ctx).runFinished(open.title, status, summary), { runId, summary, notable, figures, deviation, ...(report.unanswered ? { notableAnswered: false } : {}), ...(report.matchedBy ? { matchedBy: report.matchedBy } : {}) }, { type: `schedule.${status}`, refs: [{ kind: "schedule", key: open.run.scheduleId }, { kind: "run", key: runId }, ...planRefs(open.plan)] });
  const [run] = await db
    .update(s.scheduleRuns)
    .set({ status, summary: summary.trim(), notable, figures, deviation, matchedBy: report.matchedBy ?? null, finishedAt: new Date(), journalTo: entry.id })
    .where(eq(s.scheduleRuns.id, runId))
    .returning();
  await stageCheck(ctx);
  return run;
});

/** A run with everything its agent wrote to the journal while doing it. */
export async function runGet(workspaceId: string, runId: string) {
  const db = await getDb();
  const [row] = await db
    .select({ run: s.scheduleRuns, schedule: s.schedules })
    .from(s.scheduleRuns)
    .innerJoin(s.schedules, eq(s.schedules.id, s.scheduleRuns.scheduleId))
    .where(and(eq(s.scheduleRuns.id, runId), eq(s.scheduleRuns.workspaceId, workspaceId)));
  if (!row) throw new OpsError(`Run ${runId} not found`);
  const entries = await db
    .select()
    .from(s.journal)
    .where(
      and(
        eq(s.journal.workspaceId, workspaceId),
        eq(s.journal.actor, row.run.actor),
        gt(s.journal.id, row.run.journalFrom),
        row.run.journalTo ? lte(s.journal.id, row.run.journalTo) : undefined,
      ),
    )
    .orderBy(s.journal.id)
    .limit(500);
  return { ...row, unfinished: isUnfinished(row.run), entries: await withRefs(workspaceId, entries) };
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { carriedElsewhere, isUnfinished, runsUnfinished, scheduleTwinOf };
