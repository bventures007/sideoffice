import { sql, and, eq, gte, desc, ne, isNotNull, gt, lte, asc, lt, or, ilike, inArray, isNull } from "drizzle-orm";
import { schema as s, getDb } from "@/db";
import { zonedToUtc, localDate } from "../schedule";
import { isPushToken, sendPush } from "@/lib/push";
import { inPack } from "../packs";
import { KPI_TEMPLATES } from "../kpi-templates";
import { addDays } from "../calendar";
import { type Ctx, OpsError, act, msg } from "./base";
import { memberNamed, routineReportStep, routineWording, skillBodiesOf } from "./work-reports";
import { getWorkspace } from "./workspace";
import { kpiKeyOf, syncParts } from "./mirror";
import { clock, isPlayground } from "./operator";
import { journalLive, journalQuery, journalWrite } from "./journal";
import { cofounderPresence, founderWaiting, kpiAddTemplates } from "./kpis";
import { itemList, itemResolve } from "./desk";
import { messages } from "../messages";
import { type TaskAdvice, COFOUNDER_KEY, dayIn, dayPlus, founderTaskAnswer, founderTasks, handoverAnswer, handoverLinkFor, handoverList, taskCancel, memberActors, officeAtWork, taskBoard, taskHistory, taskViews, teamOffice } from "./tasks";
import { HEARTBEAT, RUN_UNFINISHED_HOURS, routineCarriers, scheduleList, scheduleOccurrences, type RoutineWho } from "./timetable";
import { calendarList, calendarView } from "./calendars";
import { projectList, projectView } from "./projects";
import { itemGet } from "./mail";
import { filesAbout } from "./files";
import { roleList, teamTree, type TeamNode } from "./skills";
import { bandStanding, bandsNow } from "./journey";
import { selfHost } from "../self-host";
import { companiesWaiting } from "./companies";
import { loginPhonesHeld } from "./logins";

// ---------- Phone app: the desk in a pocket ----------

/**
 * What the desk leaves out of what the co-founder did: the saving of single objects, which says nothing a human
 * needs to read, except where the object is one of the company's own decisions (a project, a rule, a skill …).
 */
export const deskPlumbing = (type: string | null) => /\.(saved|unchanged|attached|detached)$/.test(type ?? "") && !/^(project|rule|skill|contract|doc|brief)\./.test(type ?? "");

/** How much the phone app is handed at once: one screen's worth, the rest by paging. */
export const APP = { decisions: 50, decided: 30, followUps: 20, conversation: 30, feed: 50, points: 40, tasks: 100, live: 150, liveNew: 300 } as const;

/** The open tasks for the phone, to look over: where each stands, with whom, what comes next. Read only; answering stays with the decisions. */
export async function appTasks(workspaceId: string) {
  const [board, roles] = await Promise.all([taskBoard(workspaceId, { with: "open" }), roleList(workspaceId)]);
  return {
    counts: { team: board.counts.team, you: board.counts.you, outside: board.counts.outside }, byWhen: board.byWhen,
    tasks: board.tasks.slice(0, APP.tasks).map((t) => ({
      id: t.id, title: t.title, with: t.with as "team" | "you" | "outside", when: t.when ?? "later", due: t.due ?? null, waitingForThem: t.waitingFor === "them", postponed: t.postponed ?? 0, member: t.to ? roles.find((r) => r.key === t.to)?.name ?? t.to : null,
      memberKey: t.to ?? "cofounder", next: t.next ?? null, link: t.link ?? null, project: t.projectTitle, projectId: t.project ?? null, contact: t.contactName, contactKey: t.contact ?? null, lastMoved: t.lastMoved,
    })),
  };
}

// ---------- The pulse: the company's day, to watch ----------

/** How much the pulse hands over: steps of the run going on or opened, its day, the days of the week, earlier runs to compare. */
export const PULSE = { steps: 12, runSteps: 60, today: 30, weekDays: 7, before: 3, liveMinutes: 30, aheadHours: 48 } as const;
/** An agent's entry worth showing in the pulse: what the desk shows of its work (`deskPlumbing` left out), as SQL. */
const pulseShown = sql`(${s.journal.type} is null or ${s.journal.type} !~ '\\.(saved|unchanged|attached|detached)$' or ${s.journal.type} ~ '^(project|rule|skill|contract|doc|brief)\\.')`;
type PulseState = "running" | "done" | "skipped" | "failed" | "missed" | "waiting" | "planned";

/**
 * Why a time was missed and what helps, read off who carries it (`routineCarriers`), never guessed: whether its AI came
 * after the time at all (`away`: it was not here since, so nothing could run it; `here`: it came and left it), whether
 * that AI is woken by anything (without, it works only while the founder writes to it, so waking it is the remedy), and
 * whether the routine runs in that AI's own app (`runsIn`: it may have run there with no report reaching the office).
 * A run started and never reported is `unreported`. The platform still judges nothing: it names what it can see.
 */
export type PulseMissed = { why: "unreported" | "no_step" | "away" | "here"; elsewhere: string | null; woken: boolean; lastSeen: Date | null; fix: "wake" | "report" | "add_step" | "catch_up" | "by_hand"; /** A run of the sync that reported nothing, though the office saw a comparison come in for it: when. */ comparedAt?: Date };
function pulseMissed(w: RoutineWho, o: { dueAt: Date; runsIn: string | null; instructions: string | null; scheduleId: string }, started: boolean): PulseMissed {
  const elsewhere = o.runsIn?.split(/[,(]/)[0].trim() || null;
  // A routine in another AI whose wording never reports here: the run there may have gone well, the office cannot know.
  const step = elsewhere ? routineReportStep(o.instructions, o.scheduleId) : "ok";
  const noStep = !started && (step === "missing" || step === "no_id");
  const why = started ? "unreported" : noStep ? "no_step" : !w.lastSeen || w.lastSeen < o.dueAt ? "away" : "here";
  const fix = w.carrier === "by_hand" ? "by_hand" : noStep ? "add_step" : why === "away" && !w.woken ? "wake" : elsewhere || why === "unreported" ? "report" : "catch_up";
  return { why, elsewhere, woken: w.woken, lastSeen: w.lastSeen, fix };
}

type Occurrence = Awaited<ReturnType<typeof scheduleOccurrences>>[number];
/** How many comparisons with the AI's app are read to say which runs of the sync happened without a report. */
const COMPARED = { entries: 1000, withinHours: 24 } as const;
/**
 * How each time of the timetable stands, the one reading behind the pulse and the calendar: its state (a time within
 * the heartbeat's grace is still planned, and `due`; one nobody carries waits), and for a missed one why and what helps
 * (`pulseMissed`). A run of the sync that reported nothing names the comparison the office saw come in after its time
 * and before the entry's next one (`comparedAt`): it ran, only its report is missing. Read off, never stored.
 */
export async function occurrenceStanding(workspaceId: string, occ: Occurrence[], now = clock(), known?: Awaited<ReturnType<typeof routineCarriers>>) {
  const grace = now.getTime() - HEARTBEAT.graceMinutes * 60_000;
  const carriers = known ?? await routineCarriers(workspaceId);
  const stateOf = (o: Occurrence): PulseState => o.run ? (o.run.status === "running" ? (o.run.unfinished ? "missed" : "running") : o.run.status as PulseState)
    : o.paused || o.dueAt.getTime() > grace ? "planned" : carriers.byEntry.get(o.scheduleId) === "nobody" ? "waiting" : "missed";
  const missed = occ.filter((o) => stateOf(o) === "missed");
  const [bodies, compared] = await Promise.all([skillBodiesOf(workspaceId, missed.map((o) => o.skillKey)), syncCompared(workspaceId, occ, missed)]);
  return new Map(occ.map((o) => {
    const state = stateOf(o), w = carriers.who.get(o.scheduleId), comparedAt = compared.get(o);
    // Its time came and nothing started yet, while someone carries it: the start is awaited, not missed.
    const due = state === "planned" && !o.paused && o.dueAt.getTime() <= now.getTime() && carriers.byEntry.get(o.scheduleId) !== "nobody";
    return [o, { state, due, ...(state === "missed" && w && !o.beforeCreated ? { missed: { ...pulseMissed(w, { ...o, instructions: routineWording(o.instructions, o.skillKey && bodies.get(o.skillKey)) }, Boolean(o.run)), ...(comparedAt ? { comparedAt } : {}) } as PulseMissed } : {}) }];
  }));
}

/** For missed runs of the sync: the first comparison that came in after each one's time and before the entry's next. */
async function syncCompared(workspaceId: string, occ: Occurrence[], missed: Occurrence[]) {
  const out = new Map<Occurrence, Date>();
  if (!missed.some((o) => o.skillKey)) return out;
  const { syncKeys } = await syncParts(workspaceId);
  const runs = missed.filter((o) => o.skillKey && syncKeys.has(o.skillKey));
  if (!runs.length) return out;
  const times = runs.map((o) => o.dueAt.getTime()), window = COMPARED.withinHours * 3600_000;
  const db = await getDb();
  const seen = await db.select({ at: s.journal.at }).from(s.journal)
    .where(and(eq(s.journal.workspaceId, workspaceId), inArray(s.journal.type, ["mirror.checked", "mirror.reconciled"]), gte(s.journal.at, new Date(Math.min(...times))), lt(s.journal.at, new Date(Math.max(...times) + window))))
    .orderBy(desc(s.journal.at)).limit(COMPARED.entries);
  seen.reverse();
  for (const o of runs) {
    const due = o.dueAt.getTime();
    const next = Math.min(due + window, ...occ.filter((n) => n.scheduleId === o.scheduleId && n.dueAt.getTime() > due).map((n) => n.dueAt.getTime()));
    const hit = seen.find((e) => e.at.getTime() >= due && e.at.getTime() < next);
    if (hit) out.set(o, hit.at);
  }
  return out;
}

/**
 * The company's day, to look at now and then and see that it works (the founder's "pulse", on the phone and in the
 * Office): what the AI does right now with its steps as they come in, or when it comes next and what came out last;
 * the day's timetable entries in order, each planned (`due` once its time came and no run started yet, within the
 * heartbeat's grace; a flag beside the state, so older phone apps that know only the states still read it), running, done with its report, not run, or waiting for an AI where
 * nobody carries it (`routineCarriers`: no time passes against anyone then, and `unstaffed` says how many); how much was done
 * today and how many runs are still to come; and the agents' entries per day of the week. Read off the timetable, its
 * runs, the accesses and the journal; nothing is stored, and what the AI does in its own app without the office is not
 * in it. A step is an agent's journal entry, as the desk shows its work, so the saving of single objects is left out.
 */
export async function companyPulse(workspaceId: string, now = clock()) {
  const db = await getDb();
  const ws = await getWorkspace(workspaceId);
  const day = dayIn(ws.timezone, now);
  const at = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return zonedToUtc(y, m, dd, 0, 0, ws.timezone); };
  const from = at(day), until = at(dayPlus(day, 1)), weekFrom = at(dayPlus(day, 1 - PULSE.weekDays));
  const [presence, occ, perDay, [running], [last], carriers] = await Promise.all([
    cofounderPresence(workspaceId, now),
    scheduleOccurrences(workspaceId, from, new Date(Math.max(until.getTime(), now.getTime() + PULSE.aheadHours * 3600_000)), { now }),
    db.select({ day: sql<string>`to_char(${s.journal.at} at time zone ${ws.timezone}, 'YYYY-MM-DD')`, n: sql<number>`count(*)::int` }).from(s.journal)
      .where(and(eq(s.journal.workspaceId, workspaceId), sql`${s.journal.actor} like 'agent:%'`, gte(s.journal.at, weekFrom), pulseShown)).groupBy(sql`1`),
    db.select({ id: s.scheduleRuns.id, title: s.schedules.title, startedAt: s.scheduleRuns.startedAt, actor: s.scheduleRuns.actor, journalFrom: s.scheduleRuns.journalFrom }).from(s.scheduleRuns)
      .innerJoin(s.schedules, eq(s.schedules.id, s.scheduleRuns.scheduleId))
      .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), eq(s.scheduleRuns.status, "running"), gte(s.scheduleRuns.startedAt, new Date(now.getTime() - RUN_UNFINISHED_HOURS * 3600_000))))
      .orderBy(desc(s.scheduleRuns.startedAt)).limit(1),
    db.select({ id: s.scheduleRuns.id, title: s.schedules.title, at: s.scheduleRuns.finishedAt, summary: s.scheduleRuns.summary, status: s.scheduleRuns.status }).from(s.scheduleRuns)
      .innerJoin(s.schedules, eq(s.schedules.id, s.scheduleRuns.scheduleId))
      .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), ne(s.scheduleRuns.status, "running"), isNotNull(s.scheduleRuns.finishedAt)))
      .orderBy(desc(s.scheduleRuns.finishedAt)).limit(1),
    routineCarriers(workspaceId),
  ]);
  const standing = await occurrenceStanding(workspaceId, occ, now, carriers);
  const shown = occ.filter((o) => !o.paused && !o.beforeCreated && o.coveredBy !== "twin");
  // A series repeated during the day shows what ran and its next time, never every hour of it.
  const today = [...Map.groupBy(shown.filter((o) => o.dueAt < until), (o) => o.scheduleId).values()].flatMap((list) => list[0].withinDay
    ? [...list.filter((o) => o.run), ...list.filter((o) => !o.run && o.dueAt.getTime() > now.getTime()).slice(0, 1)]
    : list)
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())
    .map((o) => {
      const { state, due, missed } = standing.get(o)!;
      const w = carriers.who.get(o.scheduleId);
      return { scheduleId: o.scheduleId, roleKey: o.roleKey, title: o.title, at: o.dueAt, state, due, runId: o.run?.id ?? null, summary: o.run?.summary ?? null, ...(o.run?.matchedBy ? { matchedBy: o.run.matchedBy } : {}), notable: o.run?.notable ?? null, deviation: o.run?.deviation ?? null, figures: o.run?.figures ?? null,
        who: w ? { carrier: w.carrier, member: w.member, ai: w.ai } : null,
        ...(missed ? { missed } : {}) };
    })
    .slice(-PULSE.today);
  const next = shown.find((o) => !o.run && o.dueAt.getTime() > now.getTime());
  // At work: the AI called within minutes. Its steps are those of the run it started, else those of the last half hour.
  const live = presence.activity === "working" ? await (async () => {
    const since = running ? running.startedAt : new Date(now.getTime() - PULSE.liveMinutes * 60_000);
    const steps = await db.select({ id: s.journal.id, at: s.journal.at, summary: s.journal.summary }).from(s.journal)
      .where(and(eq(s.journal.workspaceId, workspaceId), running ? and(eq(s.journal.actor, running.actor), gt(s.journal.id, running.journalFrom)) : sql`${s.journal.actor} like 'agent:%'`, gte(s.journal.at, since), pulseShown))
      .orderBy(desc(s.journal.id)).limit(PULSE.steps);
    return { title: running?.title ?? null, runId: running?.id ?? null, since: running?.startedAt ?? steps.at(-1)?.at ?? presence.lastSeen, tool: presence.lastTool, steps: steps.reverse().map((e) => ({ id: e.id, at: e.at, summary: e.summary })) };
  })() : null;
  const counts = new Map(perDay.map((r) => [r.day, r.n]));
  const week = Array.from({ length: PULSE.weekDays }, (_, i) => dayPlus(day, i + 1 - PULSE.weekDays)).map((d) => ({ day: d, steps: counts.get(d) ?? 0 }));
  return {
    day, ai: presence.primary ?? presence.agents[0]?.name ?? null, state: presence.state, activity: presence.activity, lastSeen: presence.lastSeen,
    live, next: next ? { title: next.title, at: next.dueAt } : null,
    last: last?.at ? { runId: last.id, title: last.title, at: last.at, summary: last.summary, status: last.status } : null,
    today, totals: { steps: counts.get(day) ?? 0, done: today.filter((o) => o.state === "done" || o.state === "skipped").length, coming: today.filter((o) => o.state === "planned").length, due: today.filter((o) => o.due).length, missed: today.filter((o) => o.state === "missed").length, waiting: today.filter((o) => o.state === "waiting").length },
    unstaffed: carriers.unstaffed,
    week,
  };
}

/**
 * One run of a timetable entry, to watch again step by step: the entry, when it started and ended, its report, its
 * steps (the entries its actor wrote during it, the saving of single objects left out but counted) and the last runs
 * of the same entry to compare with. Read off; null when the run is not this workspace's.
 */
export async function companyPulseRun(workspaceId: string, runId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(runId)) return null;
  const db = await getDb();
  const [run] = await db.select({ run: s.scheduleRuns, title: s.schedules.title }).from(s.scheduleRuns)
    .innerJoin(s.schedules, eq(s.schedules.id, s.scheduleRuns.scheduleId))
    .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), eq(s.scheduleRuns.id, runId))).limit(1);
  if (!run) return null;
  const r = run.run;
  const within = and(eq(s.journal.workspaceId, workspaceId), eq(s.journal.actor, r.actor), gt(s.journal.id, r.journalFrom), ...(r.journalTo ? [lte(s.journal.id, r.journalTo)] : []));
  const [steps, [all], before] = await Promise.all([
    // The report that ends it stands apart, as its result, not as a step.
    db.select({ id: s.journal.id, at: s.journal.at, summary: s.journal.summary }).from(s.journal).where(and(within, pulseShown, sql`(${s.journal.type} is null or ${s.journal.type} not in ('schedule.done', 'schedule.skipped', 'schedule.failed'))`)).orderBy(asc(s.journal.id)).limit(PULSE.runSteps),
    db.select({ n: sql<number>`count(*)::int` }).from(s.journal).where(within),
    db.select({ id: s.scheduleRuns.id, dueAt: s.scheduleRuns.dueAt, startedAt: s.scheduleRuns.startedAt, finishedAt: s.scheduleRuns.finishedAt, summary: s.scheduleRuns.summary, status: s.scheduleRuns.status }).from(s.scheduleRuns)
      .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), eq(s.scheduleRuns.scheduleId, r.scheduleId), ne(s.scheduleRuns.id, r.id), ne(s.scheduleRuns.status, "running"), lt(s.scheduleRuns.dueAt, r.dueAt)))
      .orderBy(desc(s.scheduleRuns.dueAt)).limit(PULSE.before),
  ]);
  const minutes = (a: Date, b: Date | null) => (b ? Math.max(0, Math.round((b.getTime() - a.getTime()) / 60_000)) : null);
  return {
    id: r.id, scheduleId: r.scheduleId, title: run.title, status: r.status, dueAt: r.dueAt, startedAt: r.startedAt, finishedAt: r.finishedAt, minutes: minutes(r.startedAt, r.finishedAt),
    summary: r.summary, notable: r.notable, deviation: r.deviation, figures: r.figures, steps, entries: all?.n ?? 0,
    before: before.map((b) => ({ id: b.id, at: b.dueAt, status: b.status, summary: b.summary, minutes: minutes(b.startedAt, b.finishedAt) })),
  };
}

/**
 * The pulse as lanes, the heartbeat picture: how many journal entries one picture reads at most (the newest), how many
 * lanes it draws before the rest is one lane "other" (`members`: per team member, where a team is often larger), how close beats of one lane merge into one, how many run
 * results it names per lane, where "the night" starts (the evening before today, local time), how far back a lane's
 * pulse counts (its steps in the last hour) and how recent its last step must be for it to count as at work now.
 */
export const PULSE_LANES = { entries: 4000, lanes: 6, members: 16, bucketMinutes: 10, notes: 2, asks: 30, approvals: 20, nightFrom: 18, rateMinutes: 60, liveMinutes: 15 } as const;
export type PulseRange = "night" | "today";
export type PulseLanesBy = "member" | "agent";

/**
 * Every agent's work over a stretch of time as one heartbeat picture (desk › Pulse, the phone app): a lane per team
 * member (who wrote an entry, the way the member's desk reads it: the `by` its access stamps, the bot it names, the
 * access of a member; everything else is the co-founder's, `COFOUNDER_KEY`), or, in a company without a team, per agent
 * (access); each entry of the journal a beat (beats close together merge and count), the questions an agent put to
 * the human where they were put, the results of runs that ended, and the human's own answers as lines across all
 * lanes. `range`: "night" from the evening before (`PULSE_LANES.nightFrom`), "today" from midnight. Read only.
 */
export async function pulseLanes(workspaceId: string, opts: { range?: PulseRange; by?: PulseLanesBy; now?: Date } = {}) {
  const db = await getDb();
  const ws = await getWorkspace(workspaceId);
  const now = opts.now ?? clock();
  const range = opts.range ?? "night";
  const day = dayIn(ws.timezone, now);
  const local = (d: string, h: number) => { const [y, m, dd] = d.split("-").map(Number); return zonedToUtc(y, m, dd, h, 0, ws.timezone); };
  const from = range === "today" ? local(day, 0) : local(dayPlus(day, -1), PULSE_LANES.nightFrom);
  const within = (col: typeof s.journal.at | typeof s.journalRefs.at | typeof s.items.createdAt | typeof s.scheduleRuns.finishedAt) => and(gt(col, from), lte(col, now));
  const [rows, asked, runs, answered] = await Promise.all([
    db.select({ id: s.journal.id, at: s.journal.at, actor: s.journal.actor, bot: sql<string | null>`${s.journal.details}->>'bot'` }).from(s.journal)
      .where(and(eq(s.journal.workspaceId, workspaceId), sql`${s.journal.actor} like 'agent:%'`, within(s.journal.at), pulseShown))
      .orderBy(desc(s.journal.id)).limit(PULSE_LANES.entries),
    db.select({ id: s.items.id, at: s.items.createdAt, by: s.items.createdBy, role: s.items.fromRole, title: s.items.title, status: s.items.status }).from(s.items)
      .where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.direction, "to_human"), inArray(s.items.kind, ["approval", "request"]), sql`${s.items.createdBy} like 'agent:%'`, within(s.items.createdAt)))
      .orderBy(desc(s.items.createdAt)).limit(PULSE_LANES.asks),
    db.select({ id: s.scheduleRuns.id, at: s.scheduleRuns.finishedAt, actor: s.scheduleRuns.actor, role: s.schedules.roleKey, summary: s.scheduleRuns.summary }).from(s.scheduleRuns)
      .leftJoin(s.schedules, and(eq(s.schedules.workspaceId, s.scheduleRuns.workspaceId), eq(s.schedules.id, s.scheduleRuns.scheduleId)))
      .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), isNotNull(s.scheduleRuns.summary), ne(s.scheduleRuns.status, "running"), within(s.scheduleRuns.finishedAt)))
      .orderBy(desc(s.scheduleRuns.finishedAt)).limit(PULSE_LANES.members * PULSE_LANES.notes * 2),
    db.select({ id: s.journal.id, at: s.journal.at, actor: s.journal.actor, summary: s.journal.summary, type: s.journal.type }).from(s.journal)
      .where(and(eq(s.journal.workspaceId, workspaceId), sql`${s.journal.actor} like 'human:%'`, sql`${s.journal.type} ~ '^inbox\\.(approval|request)\\.(done|declined)$'`, within(s.journal.at)))
      .orderBy(desc(s.journal.id)).limit(PULSE_LANES.approvals),
  ]);
  const agents = new Set(rows.map((r) => r.actor));
  // Who of the team wrote an entry: the member stamped on it, the bot it names, the access of a member, else the co-founder.
  const oldest = rows.length ? rows[rows.length - 1].id : 0;
  const [{ actors, roles }, stamped] = await Promise.all([
    memberActors(workspaceId),
    rows.length ? db.select({ id: s.journalRefs.journalId, key: s.journalRefs.key }).from(s.journalRefs)
      .where(and(eq(s.journalRefs.workspaceId, workspaceId), eq(s.journalRefs.kind, "by"), within(s.journalRefs.at), gte(s.journalRefs.journalId, oldest)))
      .limit(PULSE_LANES.entries) : Promise.resolve([]),
  ]);
  const byEntry = new Map(stamped.map((r) => [r.id, r.key]));
  const roleKeys = new Set(roles.map((r) => r.key));
  const memberOf = (actor: string, entry?: number, bot?: string | null) => {
    const k = (entry !== undefined ? byEntry.get(entry) : undefined) ?? (bot ? memberNamed(roles, bot) : null) ?? actors.get(actor) ?? COFOUNDER_KEY;
    return roleKeys.has(k) ? k : COFOUNDER_KEY;
  };
  const members = new Set(rows.map((r) => memberOf(r.actor, r.id, r.bot)));
  const by: PulseLanesBy = opts.by ?? (roles.length ? "member" : "agent");
  const keyOf = (r: { id: number; actor: string; bot: string | null }) => (by === "member" ? memberOf(r.actor, r.id, r.bot) : r.actor);
  const cap = by === "member" ? PULSE_LANES.members : PULSE_LANES.lanes;
  // The busiest lanes first; past the last one, everything else is one lane.
  const counts = new Map<string, number>();
  for (const r of rows) { const k = keyOf(r); counts.set(k, (counts.get(k) ?? 0) + 1); }
  const order = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const kept = new Set(order.length > cap ? order.slice(0, cap - 1) : order);
  const laneOf = (k: string) => (kept.has(k) ? k : "other");
  const bucket = PULSE_LANES.bucketMinutes * 60_000;
  const lanes = new Map<string, { key: string; steps: number; hour: number; lastAt: Date | null; beats: Map<number, number>; asks: { at: Date; itemId: string; title: string; open: boolean }[]; notes: { at: Date; runId: string; text: string }[] }>();
  const lane = (k: string) => {
    const key = laneOf(k);
    let l = lanes.get(key);
    if (!l) lanes.set(key, (l = { key, steps: 0, hour: 0, lastAt: null, beats: new Map(), asks: [], notes: [] }));
    return l;
  };
  for (const k of order) lane(k);
  for (const r of rows) {
    const l = lane(keyOf(r));
    const b = Math.floor(r.at.getTime() / bucket);
    l.steps++;
    if (r.at.getTime() > now.getTime() - PULSE_LANES.rateMinutes * 60_000) l.hour++;
    if (!l.lastAt || r.at > l.lastAt) l.lastAt = r.at;
    l.beats.set(b, (l.beats.get(b) ?? 0) + 1);
  }
  // A question stands on the lane of the member or agent that asked it; a result on theirs.
  for (const a of asked.reverse()) {
    const k = by === "member" ? (a.role && roleKeys.has(a.role) ? a.role : memberOf(a.by)) : a.by;
    if (counts.has(k)) lane(k).asks.push({ at: a.at, itemId: a.id, title: a.title, open: a.status === "open" });
  }
  for (const r of runs) {
    const k = by === "member" ? (r.role && roleKeys.has(r.role) ? r.role : memberOf(r.actor ?? "")) : r.actor;
    if (!r.at || !r.summary || !k || !counts.has(k)) continue;
    const l = lane(k);
    if (l.notes.length < PULSE_LANES.notes) l.notes.push({ at: r.at, runId: r.id, text: r.summary });
  }
  // A member's lane carries the member's name and place on the team (its colour, as on the team's pages; the co-founder's none).
  const names = new Map(roles.map((r, i) => [r.key, { name: r.name, tone: i }]));
  return {
    from, to: now, range, by,
    lanes: [...lanes.values()].map((l) => ({
      key: l.key, name: by === "member" ? (names.get(l.key)?.name ?? null) : null, tone: by === "member" ? (names.get(l.key)?.tone ?? null) : null,
      steps: l.steps, asks: l.asks, notes: l.notes.reverse(),
      // The lane's pulse: its steps in the last hour, and whether it is at work now (a step in the last few minutes).
      hour: l.hour, lastAt: l.lastAt, live: Boolean(l.lastAt && now.getTime() - l.lastAt.getTime() <= PULSE_LANES.liveMinutes * 60_000),
      beats: [...l.beats.entries()].sort((a, b) => a[0] - b[0]).map(([b, n]) => ({ at: new Date(b * bucket + bucket / 2), n })),
    })),
    answers: answered.reverse().map((e) => ({ at: e.at, actor: e.actor, summary: e.summary, declined: e.type?.endsWith(".declined") ?? false })),
    totals: { steps: rows.length, agents: agents.size, members: members.size, asks: asked.length, answers: answered.length, cut: rows.length === PULSE_LANES.entries },
  };
}

/** What the desk's first view takes: how far back a pulse is drawn, how soon after asking a step still belongs to the question, and for how many tasks the reason is read. */
export const DESK_TODAY = { pulseHours: 6, askedMinutes: 10, reasons: 12 } as const;
export type DeskAsk = { kind: "question" | "handover" | "task"; id: string; title: string; why: string | null; by: string; since: Date; canWait: boolean; /** For a task: what its agent recommends, and whom it can be handed to. */ advice?: TaskAdvice | null; handTo?: { key: string; name: string | null; has: boolean }[] };

/** Why each task waits on the founder: the last note on it, else its next step, else its text. */
async function taskWhys(workspaceId: string, tasks: Awaited<ReturnType<typeof founderTasks>>) {
  return new Map(await Promise.all(tasks.map(async (t, i) => {
    const note = i < DESK_TODAY.reasons ? (await taskHistory(workspaceId, t.id)).find((e) => e.note)?.note : null;
    return [t.id, note ?? t.next ?? (t.body || null)] as const;
  })));
}

/**
 * The first view of the desk: what hangs on the founder, how each agent's heart beats, and the day's timetable per
 * agent, all read off. An ask is a question to them, a handover only they carry or a task that waits on them (what
 * `founderWaiting` counts), the one standing longest first, those that can wait last. A column is a member right under
 * the main AI together with everybody under it, or every member while nobody is placed; the main AI itself, with the
 * member that is it, is `main`. An agent stands still (`still`) only when it asked something that cannot wait and did
 * nothing since: one that goes on working beside its question is not called still. Who is at work is counted as in the
 * Office (`officeAtWork`); `live` only says that the journal heard of them in the last minutes, for the pulse's tip.
 */
export async function deskToday(workspaceId: string, now = clock()) {
  const [pulse, lanes, roles, items, handovers, tasks, office, plans] = await Promise.all([
    companyPulse(workspaceId, now), pulseLanes(workspaceId, { range: "today", by: "member", now }), roleList(workspaceId),
    itemList(workspaceId, "to_human", "open", 200), handoverList(workspaceId), founderTasks(workspaceId), teamOffice(workspaceId, now), scheduleList(workspaceId),
  ]);
  const planOf = new Map(plans.map((p) => [p.id, p]));
  const atWork = officeAtWork(office);
  const tree = teamTree(roles);
  // The column everybody belongs to: the one of whoever leads them, the main AI's for the rest.
  const columnOf = new Map<string, string>();
  const gather = (n: TeamNode, column: string) => { columnOf.set(n.key, column); for (const u of n.under) gather(u, column); };
  const top = [...tree.top, ...tree.open];
  for (const n of top) gather(n, n.key);
  const column = (key: string | null | undefined) => (key && columnOf.get(key)) || COFOUNDER_KEY;
  const place = new Map(roles.map((r, i) => [r.key, { name: r.name, tone: i }]));

  const whys = await taskWhys(workspaceId, tasks);
  const asks: DeskAsk[] = [
    ...items.filter((i) => i.kind !== "info").map((i) => ({ kind: "question" as const, id: i.id, title: i.title, why: i.body || null, by: i.fromRole ?? COFOUNDER_KEY, since: i.createdAt, canWait: Boolean(i.canWait) })),
    ...handovers.filter((h) => h.handover?.way === "by_hand" && !h.handover.answered).map((h) => ({ kind: "handover" as const, id: h.id, title: h.title, why: null, by: h.from ?? COFOUNDER_KEY, since: h.since, canWait: false })),
    ...tasks.map((t) => ({ kind: "task" as const, id: t.id, title: t.title, why: whys.get(t.id) ?? null, by: t.to ?? COFOUNDER_KEY, since: t.waitsSince, canWait: false, advice: t.advice ?? null, handTo: t.handTo })),
  ].sort((a, b) => Number(a.canWait) - Number(b.canWait) || a.since.getTime() - b.since.getTime());

  const from = Math.max(lanes.from.getTime(), now.getTime() - DESK_TODAY.pulseHours * 3600_000);
  const span = Math.max(1, now.getTime() - from);
  const lane = (key: string, name: string | null, tone: number | null) => {
    const mine = lanes.lanes.filter((l) => l.key !== "other" && column(l.key) === key);
    const lastAt = mine.map((l) => l.lastAt).filter((d) => d !== null).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
    const waits = asks.filter((a) => !a.canWait && column(a.by) === key);
    const stillSince = waits[0]?.since ?? null;
    return {
      key, name, tone, lastAt, live: mine.some((l) => l.live), atWork: atWork.some((k) => column(k) === key), steps: mine.reduce((n, l) => n + l.steps, 0), waits: waits.length,
      still: Boolean(stillSince && (!lastAt || lastAt.getTime() <= waits.at(-1)!.since.getTime() + DESK_TODAY.askedMinutes * 60_000)),
      running: pulse.today.find((o) => o.state === "running" && column(o.roleKey) === key)?.title ?? null,
      beats: mine.flatMap((l) => l.beats).filter((b) => b.at.getTime() >= from).map((b) => ({ x: Math.min(1, (b.at.getTime() - from) / span), n: b.n })).sort((a, b) => a.x - b.x),
    };
  };
  const main = lane(COFOUNDER_KEY, null, null);
  const columns = top.map((n) => lane(n.key, place.get(n.key)?.name ?? n.key, place.get(n.key)?.tone ?? null));
  return {
    now, ai: pulse.ai, asks, main, columns, atWork: atWork.length,
    entries: pulse.today.map((o) => ({ id: `${o.scheduleId}|${o.at.getTime()}`, column: column(o.roleKey), who: o.roleKey && o.roleKey !== column(o.roleKey) ? place.get(o.roleKey)?.name ?? null : null, title: o.title, at: o.at, state: o.state, due: o.due, runId: o.runId, summary: o.summary,
      // What a click on it shows: who does it, what the report said besides, why a time was missed, and what the entry is for.
      by: o.roleKey, ai: o.who?.ai ?? null, notable: o.notable, deviation: o.deviation, figures: o.figures, missed: o.missed ?? null,
      instructions: planOf.get(o.scheduleId)?.instructions || null, recurrence: planOf.get(o.scheduleId)?.recurrence ?? null })),
    columnOf: Object.fromEntries(columnOf) as Record<string, string>,
    names: Object.fromEntries([...place].map(([key, p]) => [key, p])) as Record<string, { name: string; tone: number }>,
  };
}
export type DeskToday = Awaited<ReturnType<typeof deskToday>>;

/** The head of the phone app: which company, how to speak, whether the co-founder is there, how much waits. */
export async function appHome(workspaceId: string) {
  const [ws, presence, waiting] = await Promise.all([
    getWorkspace(workspaceId),
    cofounderPresence(workspaceId),
    // The same count as the desk's "Needs you": decisions, handovers only the founder carries and tasks that wait on them.
    founderWaiting(workspaceId),
  ]);
  return {
    company: ws.name, locale: ws.locale, timezone: ws.timezone, planned: Boolean(ws.mandate),
    cofounder: { state: presence.state, lastSeen: presence.lastSeen, ai: presence.primary ?? presence.agents[0]?.name ?? null, activity: presence.activity },
    decisionsOpen: waiting.count, canWait: waiting.canWait, carry: waiting.carry,
  };
}

/**
 * What waits for the human, the oldest first (it has waited longest): each with what it is (approval, question,
 * request, info), whether it can wait, its text, the form to answer it with and the files that hang on it, by name.
 * The tasks that wait on the founder stand among them (kind `task`, its reason as the text, `member` whose task it is),
 * so every app that knows the list shows them. So do the handovers only they carry (kind `handover`: the text to carry,
 * the AI it is meant for, and the path of the link that holds, `links: false` leaves it out for whoever only looks). Notes (info) come along to be marked read but are not counted: what is
 * counted is `appHome`'s `decisionsOpen`.
 */
export async function appDecisions(workspaceId: string, opts: { links?: boolean } = {}) {
  const rows = (await itemList(workspaceId, "to_human", "open", APP.decisions)).reverse();
  const [tasks, roles, handovers, ws] = await Promise.all([founderTasks(workspaceId), roleList(workspaceId), handoverList(workspaceId), getWorkspace(workspaceId)]);
  const carry = handovers.filter((h) => h.handover?.way === "by_hand" && !h.handover.answered);
  const [files, whys, links] = await Promise.all([
    filesAbout(workspaceId, "item", [...rows, ...tasks, ...carry].map((r) => r.id)), taskWhys(workspaceId, tasks),
    Promise.all(opts.links === false ? [] : carry.map(async (h) => [h.id, await handoverLinkFor(workspaceId, h.id)] as const)).then((l) => new Map(l)),
  ]);
  const name = (key: string | null | undefined) => roles.find((r) => r.key === key)?.name ?? null;
  const asks = rows.map((r) => ({
    id: r.id, kind: r.kind as string, title: r.title, body: r.body, fields: r.form ?? [], since: r.createdAt, canWait: r.canWait,
    from: r.createdBy.startsWith("agent:") ? "cofounder" as const : "platform" as const, taskId: r.taskId, member: name(r.fromRole),
    files: (files.get(r.id) ?? []).map((f) => ({ id: f.id, name: f.name, mime: f.mime })),
  }));
  // The recommendation leads the text, so every app that shows the task shows it.
  const words = messages(ws.locale).founderTask;
  const adviceLine = (t: (typeof tasks)[number]) => !t.advice ? "" : t.advice.do === "self" ? words.adviceSelf(t.advice.text) : words.adviceHand(t.handTo.find((h) => h.key === t.advice!.to)?.name ?? null, t.advice.text);
  const mine: typeof asks = tasks.map((t) => ({
    id: t.id, kind: "task", title: t.title, body: [adviceLine(t), whys.get(t.id)].filter(Boolean).join("\n\n"), fields: [], since: t.waitsSince, canWait: false,
    from: "cofounder" as const, taskId: null, member: name(t.to),
    files: (files.get(t.id) ?? []).map((f) => ({ id: f.id, name: f.name, mime: f.mime })),
  }));
  const toCarry = carry.map((h) => {
    const link = links.get(h.id);
    return {
      id: h.id, kind: "handover", title: h.title, body: h.body, fields: [], since: h.since, canWait: false,
      from: "cofounder" as const, taskId: null, member: name(h.to),
      files: (files.get(h.id) ?? []).map((f) => ({ id: f.id, name: f.name, mime: f.mime })),
      handover: { thinker: roles.find((r) => r.key === h.to)?.thinker || null, link: link ? handoverPath(link.token) : null },
    };
  });
  return [...asks, ...mine, ...toCarry].sort((a, b) => a.since.getTime() - b.since.getTime());
}

/** Where the AI a handover is carried to reads it and hands in, as a path on the platform's address. */
export const handoverPath = (token: string) => `/api/h/${token}`;

/**
 * The founder answers one thing of `appDecisions` on the phone: a question or approval as on the desk (`itemResolve`),
 * a task that waits on them with `founderTaskAnswer` (done: their part is done; declined: given back). An app from
 * before the task's own buttons sends words with "done", which fits too. A task is never closed by it. For a handover
 * they carry, the words are the other AI's answer (`handoverAnswer`), and declined takes it back (`taskCancel`).
 */
export async function appAnswer(ctx: Ctx, id: string, status: "done" | "declined", response: string, answers?: Record<string, unknown>) {
  const item = await itemGet(ctx.workspaceId, id);
  const handover = item?.kind === "task" ? (await taskViews(ctx.workspaceId, [item]))[0].handover : undefined;
  if (handover?.way === "by_hand" && !handover.answered) await (status === "declined" ? taskCancel(ctx, id, response) : handoverAnswer(ctx, id, response));
  else if (item?.kind === "task") await founderTaskAnswer(ctx, id, status === "declined" ? "back" : "done", response);
  else await itemResolve(ctx, id, status, response, answers);
}

/** How an answered question to the human ended, in the phone's words: yes, no, answered in words, or taken back by whoever asked. */
const decidedOutcome = (kind: string, status: string) =>
  status === "cancelled" ? "withdrawn" as const : status === "declined" ? "no" as const : kind === "approval" ? "yes" as const : "answered" as const;

/** A page of what was decided is fetched after this bookmark: when it was decided and its id, newest first. */
const decidedCursor = (at: Date, id: string) => `${at.toISOString()}|${id}`;
function decidedAfter(cursor?: string) {
  const [at, id] = (cursor ?? "").split("|");
  const when = at ? new Date(at) : null;
  return when && !Number.isNaN(when.getTime()) && /^[0-9a-f-]{36}$/i.test(id ?? "") ? { at: when, id } : null;
}

/**
 * What the human decided, newest first, read off the items (never stored apart): approvals, questions and requests
 * that are no longer open, with how each ended and when. Notes marked read are left out, they decided nothing. A
 * page at a time by a bookmark (`after`, `nextCursor`), as far back as the company goes; for looking back, never
 * for answering again.
 */
export async function decidedList(workspaceId: string, opts: { after?: string } = {}) {
  const db = await getDb();
  const i = s.items;
  const after = decidedAfter(opts.after);
  const rows = await db.select().from(i)
    .where(and(
      eq(i.workspaceId, workspaceId), eq(i.direction, "to_human"), sql`${i.resolvedAt} is not null`, sql`${i.status} <> 'open'`, sql`${i.kind} <> 'info'`,
      after ? sql`(${i.resolvedAt}, ${i.id}) < (${after.at.toISOString()}::timestamptz, ${after.id}::uuid)` : undefined,
    ))
    .orderBy(desc(i.resolvedAt), desc(i.id)).limit(APP.decided + 1);
  const page = rows.slice(0, APP.decided);
  return {
    decided: page.map((r) => ({
      id: r.id, kind: r.kind, title: r.title, outcome: decidedOutcome(r.kind, r.status), since: r.createdAt, decidedAt: r.resolvedAt!,
      from: r.createdBy.startsWith("agent:") ? "cofounder" as const : "platform" as const, response: r.status === "cancelled" ? null : r.response || null,
    })),
    nextCursor: rows.length > APP.decided ? decidedCursor(page.at(-1)!.resolvedAt!, page.at(-1)!.id) : null,
  };
}

/**
 * One decision whole, for looking back: what was asked (text, files, the form with the answers given, secrets left
 * out), how it ended, who decided and why, and what came of it: the entries that name it since (`because` the
 * approval, or its key), at most `APP.followUps`, oldest first. An empty list is an answer too: nothing followed yet.
 */
export async function decisionWhole(workspaceId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new OpsError(`Decision ${id} not found`);
  const r = await itemGet(workspaceId, id);
  if (!r || r.direction !== "to_human" || r.kind === "info") throw new OpsError(`Decision ${id} not found`);
  const [files, entries] = await Promise.all([filesAbout(workspaceId, "item", [id]), journalQuery(workspaceId, { refs: [{ kind: "item", key: id }], oldestFirst: true, limit: APP.followUps + 10 })]);
  const by = (actor: string) => (actor.startsWith("human:") ? "you" as const : actor === "advisor" ? "advisor" as const : actor.startsWith("agent:") ? "cofounder" as const : "platform" as const);
  const ending = entries.find((e) => /^inbox\.([a-z_]+\.(done|declined)|withdrawn)$/.test(e.type ?? ""));
  const why = (ending?.details as { reason?: unknown; why?: unknown } | undefined);
  const said = typeof why?.reason === "string" ? why.reason : typeof why?.why === "string" ? why.why : null;
  const answered = r.answers ?? {};
  const followUps = ending ? entries.filter((e) => e.id > ending.id && !(e.type ?? "").startsWith("inbox.") && !deskPlumbing(e.type)).slice(0, APP.followUps) : [];
  return {
    id: r.id, kind: r.kind, title: r.title, body: r.body, since: r.createdAt, canWait: r.canWait,
    from: r.createdBy.startsWith("agent:") ? "cofounder" as const : "platform" as const,
    outcome: r.status === "open" ? "open" as const : decidedOutcome(r.kind, r.status), decidedAt: r.resolvedAt,
    decidedBy: ending ? by(ending.actor) : null, response: r.response || null, reason: r.status === "cancelled" ? null : said,
    answers: (r.form ?? []).filter((f) => f.type !== "secret" && answered[f.name] !== undefined && answered[f.name] !== "").map((f) => ({ label: f.label, value: answered[f.name] })),
    files: (files.get(id) ?? []).map((f) => ({ id: f.id, name: f.name, mime: f.mime, size: f.size })),
    followUps: followUps.map((e) => ({ id: e.id, at: e.at, by: by(e.actor), summary: e.summary, type: e.type })),
  };
}

/**
 * The human's side of the conversation: what they asked of the co-founder, newest last, each with its state in
 * the words of a task (working, input_required, completed, failed, cancelled), the answer once there is one,
 * and the question it waits on.
 */
export async function appConversation(workspaceId: string, opts: { before?: Date } = {}) {
  const db = await getDb();
  const rows = await db.select().from(s.items)
    .where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.direction, "to_agent"), eq(s.items.kind, "task"), sql`${s.items.createdBy} like 'human:%'`, opts.before ? lt(s.items.createdAt, opts.before) : undefined))
    .orderBy(desc(s.items.createdAt)).limit(APP.conversation + 1);
  const views = await taskViews(workspaceId, rows.slice(0, APP.conversation));
  return {
    tasks: views.reverse().map((v) => ({ id: v.id, title: v.title, body: v.body, state: v.state, since: v.since, closedAt: v.closedAt, result: v.result ?? null, waitsOn: v.waitsOn ?? null })),
    more: rows.length > APP.conversation,
  };
}

/**
 * What happened, newest first: the journal as the web shows it, by whoever wrote it (the human, the co-founder,
 * the platform), without the saving of single objects and recorded figures, which the desk leaves out too.
 * Pages backwards by the entry number (`before`), as far back as the journal goes; `query` searches it.
 */
export async function appFeed(workspaceId: string, opts: { before?: number; query?: string } = {}) {
  const db = await getDb();
  const j = s.journal;
  // A search looks through every entry, as the journal's search on the web does; without one, the volume is left out.
  const q = opts.query?.trim().slice(0, 100);
  const rows = await db.select({ id: j.id, at: j.at, actor: j.actor, summary: j.summary, type: j.type }).from(j)
    .where(and(
      eq(j.workspaceId, workspaceId), opts.before ? lt(j.id, opts.before) : undefined,
      q ? or(ilike(j.summary, `%${q}%`), ilike(j.actor, `%${q}%`), sql`${j.details}::text ilike ${`%${q}%`}`) : sql`(${j.type} is null or ${j.type} <> 'kpi.recorded')`,
    ))
    .orderBy(desc(j.id)).limit(APP.feed * 3);
  const shown = (q ? rows : rows.filter((e) => !deskPlumbing(e.type))).slice(0, APP.feed);
  const by = (actor: string) => (actor.startsWith("human:") ? "you" as const : actor.startsWith("agent:") ? "cofounder" as const : "platform" as const);
  return {
    entries: shown.map((e) => ({ id: e.id, at: e.at, by: by(e.actor), summary: e.summary, type: e.type })),
    // The last row read stands for the page: what lies before it is fetched with `before`.
    more: rows.length === APP.feed * 3 || shown.length === APP.feed,
    next: rows.length ? (shown.length === APP.feed ? shown.at(-1)!.id : rows.at(-1)!.id) : null,
  };
}

/**
 * The figures as the desk shows them, for the phone: the same choice and the same reading (`deskFigures`), with at
 * most `APP.points` points per figure, evenly taken, so a small chart stays light. Only read.
 */
/**
 * The live ticker of the phone app: the journal as `journalLive` reads it for the web's Journal › Live, every entry as it
 * comes (a run starting, a step, an AI woken, a decision) and what comes in volume (deliveries through a webhook or a
 * source, figures, single objects saved) folded into one counting line. `after` (the newest entry the phone holds)
 * returns only what came since, so the phone asks every few seconds for little; `last` is the bookmark to ask with next.
 * Who is said as the app says it (you, the co-founder or an AI by its name, automatic), never the raw actor.
 */
export async function appLive(workspaceId: string, opts: { after?: number } = {}) {
  const rows = await journalLive(workspaceId, { after: opts.after, limit: opts.after ? APP.liveNew : APP.live });
  const who = (actor: string) => {
    const [kind, ...rest] = actor.split(":");
    const name = rest.join(":") || null;
    return kind === "human" ? { by: "you" as const, name } : kind === "agent" ? { by: "cofounder" as const, name } : { by: "platform" as const, name: kind === "source" ? name : null };
  };
  return {
    rows: rows.map((r) => r.kind === "event"
      ? { kind: r.kind, id: r.id, at: r.at, ...who(r.actor), type: r.type, summary: r.summary, reason: r.reason }
      : { kind: r.kind, id: r.id, from: r.from, to: r.to, type: r.type, contract: r.contract, source: r.source, count: r.count }),
    last: rows[0]?.id ?? opts.after ?? null,
  };
}

export async function appFigures(workspaceId: string, opts: { period?: DeskPeriod } = {}) {
  const { kpis, chosen } = await deskFigures(workspaceId, opts);
  const thin = <T,>(xs: T[]) => (xs.length <= APP.points ? xs : Array.from({ length: APP.points }, (_, n) => xs[Math.round((n * (xs.length - 1)) / (APP.points - 1))]));
  return {
    chosen, period: opts.period ?? "week",
    figures: kpis.map((k) => ({ key: k.key, name: k.name, unit: k.unit, direction: k.direction, value: k.value, at: k.at, target: k.target, onTarget: k.onTarget, standing: k.standing, change: k.change, changePercent: k.changePercent, points: thin(k.points).map((p) => ({ at: p.at, value: p.value })) })),
  };
}

/** How many phones one person may have hear about decisions, and how much of a title a notification carries. */
export const APP_PUSH = { devicesPerPerson: 10, titleChars: 120 } as const;

/**
 * A phone asks to hear about new decisions. It is kept once, with the person's own company (never a sandbox or the
 * demo: the app passes the own company's context), and hears about every company they hold as well (`phonesOf`).
 * The token is stored as it is and never journalled; registering it again only notes
 * that the phone is still there. A token that belonged to someone else moves to this person.
 */
export const appDeviceRegister = act(async function appDeviceRegister(ctx: Ctx, userId: string, d: { token: string; platform: string }) {
  if (!isPushToken(d.token)) throw new OpsError("This is not a push token of the app.");
  const platform = d.platform === "ios" || d.platform === "android" ? d.platform : "other";
  if (await isPlayground(ctx.workspaceId)) throw new OpsError("A sandbox sends nothing to a phone.");
  const db = await getDb();
  const [known] = await db.select().from(s.appDevices).where(eq(s.appDevices.token, d.token));
  if (known && known.workspaceId === ctx.workspaceId && known.userId === userId) {
    await db.update(s.appDevices).set({ lastSeenAt: clock() }).where(eq(s.appDevices.id, known.id));
    return { id: known.id, added: false };
  }
  const mine = await db.select({ id: s.appDevices.id }).from(s.appDevices).where(and(eq(s.appDevices.workspaceId, ctx.workspaceId), eq(s.appDevices.userId, userId))).orderBy(asc(s.appDevices.lastSeenAt));
  // The phone not seen for longest makes room: someone with a new phone should not have to clear the old one first.
  const drop = mine.slice(0, Math.max(0, mine.length - APP_PUSH.devicesPerPerson + 1)).map((r) => r.id);
  if (known) drop.push(known.id);
  if (drop.length) await db.delete(s.appDevices).where(inArray(s.appDevices.id, drop));
  const [row] = await db.insert(s.appDevices).values({ workspaceId: ctx.workspaceId, userId, token: d.token, platform }).returning();
  await journalWrite(ctx, "fact", msg(ctx).deviceAdded(platform), { device: row.id, platform, replaced: drop.length }, { type: "app.device_added", refs: [{ kind: "device", key: row.id }] });
  return { id: row.id, added: true };
});

/** A phone that signs out, or that Apple or Google say no longer exists, hears nothing more. */
export const appDeviceForget = act(async function appDeviceForget(ctx: Ctx, token: string) {
  const db = await getDb();
  const [gone] = await db.delete(s.appDevices).where(and(eq(s.appDevices.workspaceId, ctx.workspaceId), eq(s.appDevices.token, token))).returning();
  if (!gone) return false;
  await journalWrite(ctx, "fact", msg(ctx).deviceRemoved(gone.platform), { device: gone.id, platform: gone.platform }, { type: "app.device_removed", refs: [{ kind: "device", key: gone.id }] });
  return true;
});

/**
 * The phones that hear about a company: those of its own account, and those of whoever opened it or took it over as a
 * further company (rule 43), kept with that person's own company. Read afresh each time, so ending their access (`companyRelease`)
 * ends this at once.
 */
async function phonesOf(workspaceId: string) {
  const db = await getDb();
  const phone = { token: s.appDevices.token, userId: s.appDevices.userId, workspaceId: s.appDevices.workspaceId, lastSeenAt: s.appDevices.lastSeenAt };
  const max = APP_PUSH.devicesPerPerson * 5;
  const ws = await getWorkspace(workspaceId);
  const people = [ws.heldBy, ws.takenBy].filter((id) => id !== null);
  const [its, holders] = await Promise.all([
    db.select(phone).from(s.appDevices).where(eq(s.appDevices.workspaceId, workspaceId)).limit(max),
    people.length && !ws.pausedAt
      ? db.select(phone).from(s.appDevices).innerJoin(s.workspaces, and(eq(s.workspaces.id, s.appDevices.workspaceId), eq(s.workspaces.ownerId, s.appDevices.userId)))
        .where(and(inArray(s.appDevices.userId, people), isNull(s.workspaces.pausedAt))).limit(max)
      : [],
  ]);
  return { company: ws.name, phones: await loginPhonesHeld([...its, ...holders]) };
}

/**
 * Tells the phones of a company that a decision waits: its kind as the heading and its title, never its body or
 * files, so a lock screen shows no more than the desk's list does. Someone with several companies also reads which one it is,
 * and the icon's number is what waits in all of theirs. A task that comes to wait on the founder and a handover they carry (kind `handover`) are told the same way. Runs after commit, like WhatsApp; a failure never
 * fails the action that put the item there. Journalled once with how many phones it reached.
 */
async function appPushItem(ctx: Ctx, item: { id: string; kind: string; title: string }) {
  // A self-hosted server may keep its titles to itself: they pass through Expo and Apple or Google (rule 44).
  if (selfHost() && process.env.APP_PUSH === "off") return;
  const { company, phones } = await phonesOf(ctx.workspaceId);
  if (!phones.length) return;
  const m = msg(ctx);
  const title = item.title.length > APP_PUSH.titleChars ? `${item.title.slice(0, APP_PUSH.titleChars - 1)}…` : item.title;
  const kind = item.kind === "task" ? m.founderTask.waits : item.kind === "handover" ? m.founderTask.carry : m.item[item.kind as keyof typeof m.item] ?? item.kind;
  // The icon shows what waits, counted as the desk counts (a note counts nowhere), read once the item is kept.
  const people = new Map(await Promise.all([...new Set(phones.map((p) => p.userId))].map(async (id) => [id, await companiesWaiting(id)] as const)));
  const results = await sendPush(phones.map((p) => {
    const theirs = people.get(p.userId)!;
    return { to: p.token, title: theirs.length > 1 ? `${kind} · ${company}` : kind, body: title, data: { itemId: item.id, screen: "decide", company: ctx.workspaceId }, badge: theirs.reduce((n, w) => n + w.waiting, 0) };
  }));
  // A phone that is gone is forgotten where it is kept, which may be the company of the person who opened this one.
  const system = { ...ctx, actor: "system", reason: undefined, because: undefined };
  for (const r of results.filter((x) => x.gone)) await appDeviceForget({ ...system, workspaceId: phones.find((p) => p.token === r.to)!.workspaceId }, r.to);
  const reached = results.filter((r) => r.ok).length;
  const errors = results.flatMap((r) => (r.error ? [r.error] : []));
  // Also when none took it: what the push service said is what tells why a phone stayed quiet.
  await journalWrite(system, "action", m.pushSent(item.title, reached), { itemId: item.id, phones: reached, ...(errors.length ? { errors } : {}) }, { type: "app.pushed", refs: [{ kind: "item", key: item.id }] });
}

/** How long after its last call the co-founder counts as at work, and how long the desk then says it has gone quiet. */
export const PRESENCE = { workingMs: 2 * 60_000, quietMs: 60 * 60_000 };

/** How many figures the desk shows at most: one row that is read at a glance. */
export const DESK_KPIS = 6;

/**
 * The human chooses which figures lie on the desk. A choice, so it is journalled with what was chosen before.
 * A figure of the library the company does not have yet is added on the way, so choosing is one click.
 */
export const kpiSetDesk = act(async function kpiSetDesk(ctx: Ctx, key: string, on: boolean) {
  const db = await getDb();
  const active = () => db.select({ key: s.kpis.key, onDesk: s.kpis.onDesk }).from(s.kpis).where(and(eq(s.kpis.workspaceId, ctx.workspaceId), eq(s.kpis.active, true)));
  let mine = await active();
  const chosen = mine.filter((k) => k.onDesk).map((k) => k.key);
  const known = mine.find((k) => k.key === key);
  if (on && !known?.onDesk && chosen.length >= DESK_KPIS) throw new OpsError(`The desk shows at most ${DESK_KPIS} figures. Take one off first.`);
  if (on && !known && inPack(KPI_TEMPLATES, (await getWorkspace(ctx.workspaceId)).pack).some((k) => k.key === key)) {
    await kpiAddTemplates(ctx, [key]);
    mine = await active();
  }
  const was = mine.find((k) => k.key === key);
  if (!was) throw new OpsError(`KPI "${key}" does not exist`);
  const [row] = await db.update(s.kpis).set({ onDesk: on }).where(and(eq(s.kpis.workspaceId, ctx.workspaceId), eq(s.kpis.key, key))).returning();
  await journalWrite(ctx, "decision", msg(ctx).kpiOnDesk(row.name, on), { key, onDesk: on, before: chosen }, { type: on ? "kpi.desk_on" : "kpi.desk_off", refs: [{ kind: "kpi", key }] });
  return row;
});

/**
 * What the quick choice on the desk offers: the figures lying there, the company's other figures, and those
 * of its collection's library it does not have yet, in the workspace's language.
 */
export async function deskKpiChoices(workspaceId: string) {
  const db = await getDb();
  const ws = await getWorkspace(workspaceId);
  const locale = ws.locale;
  const mine = await db.select({ key: s.kpis.key, name: s.kpis.name, onDesk: s.kpis.onDesk, category: s.kpis.category }).from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), eq(s.kpis.active, true))).orderBy(s.kpis.category, s.kpis.name);
  const have = new Set(mine.map((k) => k.key));
  return {
    max: DESK_KPIS,
    chosen: mine.filter((k) => k.onDesk).map((k) => ({ key: k.key, name: k.name })),
    mine: mine.filter((k) => !k.onDesk).map((k) => ({ key: k.key, name: k.name })),
    library: inPack(KPI_TEMPLATES, ws.pack).filter((k) => !have.has(k.key)).map((k) => ({ key: k.key, name: k.name[locale], category: k.category })),
  };
}

export const DESK_PERIODS = { week: 7, month: 30, quarter: 90 } as const;
export type DeskPeriod = keyof typeof DESK_PERIODS;

/**
 * What the desk shows above the conversation: the figures the human chose, each with where it stands, how it
 * moved against the period before and whether it meets its target; the projects under way with their next
 * step, those not begun yet, and what was finished this week; and what the co-founder did, day by day. It
 * counts and reads; it never judges and never writes a sentence of its own.
 */
/**
 * How many projects the desk holds: those under way, those that come next, the last ones finished. Of each
 * group the page shows the first few (`shown`) and opens the rest with a click.
 */
export const DESK_PROJECTS = { running: 5, next: 5, finished: 5, shown: { running: 1, next: 1, finished: 1 } } as const;

/**
 * The figures of the desk: the ones the human chose (else the first few that have a value), each with its points
 * in the period, how it moved against the period before and where it stands against this month's path or target.
 * The desk and the phone app read the same.
 */
export async function deskFigures(workspaceId: string, opts: { period?: DeskPeriod; now?: Date } = {}) {
  const db = await getDb();
  const now = opts.now ?? new Date();
  const days = DESK_PERIODS[opts.period ?? "week"];
  const from = new Date(now.getTime() - days * 86400_000);
  const before = new Date(now.getTime() - 2 * days * 86400_000);
  const defs = await db.select().from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), eq(s.kpis.active, true))).orderBy(s.kpis.category, s.kpis.name);
  const chosen = defs.filter((k) => k.onDesk);
  const [bands, fresh] = await Promise.all([bandsNow(workspaceId, now), kpiFreshness(workspaceId, now)]);
  const staleOf = new Map(fresh.map((f) => [f.key, f.stale]));
  const kpis = (await Promise.all((chosen.length ? chosen : defs).map(async (k) => {
    const band = bands.get(k.id) ?? null;
    const target = band?.base ?? k.target;
    // Both periods in one read: the one shown and the one before it, to say how the figure moved.
    const values = await db.select({ at: s.kpiValues.at, value: s.kpiValues.value }).from(s.kpiValues)
      .where(and(eq(s.kpiValues.workspaceId, workspaceId), eq(s.kpiValues.kpiId, k.id), gte(s.kpiValues.at, before))).orderBy(desc(s.kpiValues.at)).limit(1000);
    const points = values.filter((v) => v.at >= from).reverse();
    const earlier = values.find((v) => v.at < from);
    const latest = points.at(-1) ?? earlier ?? null;
    const base = points.length ? (earlier ?? (points.length > 1 ? points[0] : null)) : null;
    return {
      key: k.key, name: k.name, unit: k.unit, target, band, standing: bandStanding(latest?.value ?? null, band, k.direction), direction: k.direction as "up" | "down", points,
      value: latest?.value ?? null, at: latest?.at ?? null,
      // An old value says so on its tile, so the founder never takes it for today's.
      stale: latest ? (staleOf.get(k.key) ?? false) : false,
      change: latest && base ? latest.value - base.value : null,
      changePercent: latest && base && base.value !== 0 ? ((latest.value - base.value) / Math.abs(base.value)) * 100 : null,
      onTarget: latest && target !== null ? (k.direction === "up" ? latest.value >= target : latest.value <= target) : null,
    };
  }))).filter((k) => chosen.length > 0 || k.value !== null).slice(0, chosen.length ? DESK_KPIS : 4);
  return { kpis, chosen: chosen.length > 0 };
}

export async function deskBoard(workspaceId: string, opts: { period?: DeskPeriod; now?: Date } = {}) {
  const db = await getDb();
  const now = opts.now ?? new Date();
  const { kpis, chosen } = await deskFigures(workspaceId, { period: opts.period, now });

  const weekAgo = new Date(now.getTime() - 7 * 86400_000);
  const today = now.toISOString().slice(0, 10);
  const [open, closed] = await Promise.all([
    projectList(workspaceId, "open"),
    // The last ones closed, however long ago, so the desk always shows what came of the latest work.
    db.select().from(s.projects).where(and(eq(s.projects.workspaceId, workspaceId), eq(s.projects.status, "done"))).orderBy(desc(s.projects.closedAt)).limit(DESK_PROJECTS.finished),
  ]);
  const views = open.map((p) => ({ ...projectView(p, today), starts: p.steps.find((st) => st.due)?.due ?? null }));
  // Begun is a project with a step behind it; one whose steps are all still open is what comes next.
  const running = views.filter((p) => p.done > 0).sort((a, b) => b.late.length - a.late.length);
  const next = views.filter((p) => p.done === 0).sort((a, b) => (a.starts ?? "9999").localeCompare(b.starts ?? "9999"));
  const stepsDone = [...open, ...closed.filter((p) => p.closedAt && p.closedAt >= weekAgo)].flatMap((p) => p.steps).filter((st) => st.status === "done" && st.doneAt && st.doneAt >= weekAgo.toISOString()).length;

  // What the co-founder did: its own journal entries of the last week, newest first, grouped by the page.
  // Recorded figures and the items themselves are left out: the figures stand above, the items are the conversation.
  const work = await db.select({ id: s.journal.id, at: s.journal.at, actor: s.journal.actor, summary: s.journal.summary, type: s.journal.type }).from(s.journal)
    .where(and(eq(s.journal.workspaceId, workspaceId), gte(s.journal.at, weekAgo), sql`${s.journal.actor} like 'agent:%'`, sql`(${s.journal.type} is null or (${s.journal.type} <> 'kpi.recorded' and ${s.journal.type} not like 'inbox.%'))`)).orderBy(desc(s.journal.id)).limit(500);

  return {
    kpis, chosen,
    projects: { running: running.slice(0, DESK_PROJECTS.running), next: next.slice(0, DESK_PROJECTS.next), more: Math.max(0, running.length - DESK_PROJECTS.running) + Math.max(0, next.length - DESK_PROJECTS.next), finished: closed.map((p) => ({ id: p.id, title: p.title, result: p.result, closedAt: p.closedAt })), stepsDone },
    work,
    timetable: await deskTimetable(workspaceId, now),
  };
}

/** How many of each part the desk shows of the timetable: what was just done, what is due or runs now, what comes. */
export const DESK_TIMETABLE = { past: 2, now: 3, next: 4, calendarDays: 7 } as const;

/**
 * The timetable around now, for the desk: the last runs that were reported (with their summary), what runs or
 * is due and not begun, and what comes next: each entry's next time, and the dates of the company's calendars
 * (of the whole company and of open projects) in the coming days, in one row by time. Only read; a series that
 * runs every few minutes stands once, with its next time.
 */
async function deskTimetable(workspaceId: string, now: Date) {
  const ws = await getWorkspace(workspaceId);
  const db = await getDb();
  const [occ, cals, reported] = await Promise.all([
    scheduleOccurrences(workspaceId, new Date(now.getTime() - 24 * 3600_000), new Date(now.getTime() + 48 * 3600_000), { now }),
    calendarList(workspaceId),
    // The last runs reported, however long ago: what was done last is worth seeing even after a quiet weekend.
    db.select({ title: s.schedules.title, at: s.scheduleRuns.dueAt, status: s.scheduleRuns.status, summary: s.scheduleRuns.summary }).from(s.scheduleRuns)
      .innerJoin(s.schedules, eq(s.schedules.id, s.scheduleRuns.scheduleId))
      .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), ne(s.scheduleRuns.status, "running"), lte(s.scheduleRuns.dueAt, now)))
      .orderBy(desc(s.scheduleRuns.dueAt)).limit(DESK_TIMETABLE.past),
  ]);
  const once = <T extends { scheduleId: string }>(list: T[]) => list.filter((o, i) => list.findIndex((p) => p.scheduleId === o.scheduleId) === i);
  const past = reported.reverse().map((r) => ({ kind: "run" as const, title: r.title, at: r.at, status: r.status as "done" | "skipped" | "failed", summary: r.summary || null }));
  const current = [
    ...occ.filter((o) => o.run?.status === "running").map((o) => ({ ...o, state: o.run!.unfinished ? ("unfinished" as const) : ("running" as const) })),
    ...once(occ.filter((o) => !o.run && !o.paused && o.dueAt <= now).reverse()).map((o) => ({ ...o, state: "due" as const })),
  ].sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime()).slice(-DESK_TIMETABLE.now).map((o) => ({ kind: "run" as const, title: o.title, at: o.dueAt, state: o.state }));
  const runs = once(occ.filter((o) => !o.run && !o.paused && o.dueAt > now)).map((o) => ({ kind: "run" as const, title: o.title, at: o.dueAt, allDay: false }));
  const open = cals.filter((c) => !c.project || c.project.status === "open");
  const d = localDate(now, ws.timezone);
  const from = `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  const dates = open.length ? (await calendarView(workspaceId, open.map((c) => c.key), from, addDays(from, DESK_TIMETABLE.calendarDays - 1))).map((i) => {
    const [y, m, day] = i.date.split("-").map(Number);
    const [hh, mm] = (i.time ?? "00:00").split(":").map(Number);
    return { kind: "date" as const, title: i.title, at: zonedToUtc(y, m, day, hh, mm, ws.timezone), allDay: !i.time, calendar: open.find((c) => c.key === i.calendar)?.name ?? i.calendar };
  // A date of the whole day stays while that day lasts; one with a time is gone once it began.
  }).filter((i) => (i.allDay ? i.at.getTime() + 86400_000 > now.getTime() : i.at > now)) : [];
  const next = [...runs, ...dates].sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, DESK_TIMETABLE.next);
  return { past, now: current, next };
}

/**
 * When a KPI's latest value counts as old: older than `days`, or than `rhythmFactor` times the usual gap between its
 * values (so a weekly figure is not old after two days). Read off its last `history` values, never stored.
 */
export const KPI_STALE = { days: 2, rhythmFactor: 1.5, history: 6, runStart: 30 } as const;

/** What a run and the briefing say about reporting a KPI. */
export const KPI_REPORT_HOW = "Whatever you measure of these KPIs goes into work_report under kpis by its key ({\"<key>\": 12}), as of now; that is what the desk shows. figures are only the run's own counts (a figure named exactly like a KPI key is recorded too). A number you did not measure in this run but carried over goes in with the day it was measured ({\"<key>\": {\"value\": 12, \"at\": \"2026-01-31\"}}): the desk shows the human that day, and an old number sent as today's hides that nobody measured. A number you did measure now and found unchanged goes in with today's day the same way; without a day it keeps its old one. A stale KPI has had no value for longer than usual: measure it if your work reaches it.";

/** Whether a KPI's values (newest first) are old at `now`, and since when its latest stands. Pure, for the desk and the briefing alike. */
export function kpiStaleness(times: Date[], now: Date) {
  const lastAt = times[0] ?? null;
  if (!lastAt) return { lastAt: null, ageDays: null, stale: true };
  const gaps = times.slice(0, -1).map((t, n) => (t.getTime() - times[n + 1].getTime()) / 86400_000).filter((g) => g > 0).sort((a, b) => a - b);
  const usual = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
  const ageDays = (now.getTime() - lastAt.getTime()) / 86400_000;
  return { lastAt, ageDays: Math.round(ageDays * 10) / 10, stale: ageDays > Math.max(KPI_STALE.days, usual * KPI_STALE.rhythmFactor) };
}

/**
 * Every active KPI with the moment of its latest value and whether that is old (`kpiStaleness`). A figure the office
 * counts itself (`counts`) is never old: it follows the objects. One read per KPI, a company has few.
 */
export async function kpiFreshness(workspaceId: string, now = clock()) {
  const db = await getDb();
  const defs = await db.select({ id: s.kpis.id, key: s.kpis.key, name: s.kpis.name, unit: s.kpis.unit, counts: s.kpis.counts }).from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), eq(s.kpis.active, true))).orderBy(s.kpis.name).limit(200);
  return Promise.all(defs.map(async (k) => {
    const values = await db.select({ at: s.kpiValues.at }).from(s.kpiValues).where(and(eq(s.kpiValues.workspaceId, workspaceId), eq(s.kpiValues.kpiId, k.id))).orderBy(desc(s.kpiValues.at)).limit(KPI_STALE.history);
    const f = kpiStaleness(values.map((v) => v.at), now);
    return { key: k.key, name: k.name, unit: k.unit, counted: Boolean(k.counts), ...f, stale: !k.counts && f.stale };
  }));
}

/** Words in a figure's name that say nothing of what it counts. */
const FIGURE_PLAIN = new Set(["total", "count", "number", "new", "open", "day", "daily", "today", "yesterday", "week", "weekly", "month", "monthly", "year"]);

/**
 * Whether a run's figure is named like a KPI without being its key: every word of one stands in the other ("accounts"
 * and "echte_accounts"). A rule of thumb to ask by, never to record by: the two may still count different things.
 */
export function figureLikeKpi(figure: string, kpiKey: string) {
  const words = (k: string) => new Set(k.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w)));
  const a = words(figure), b = words(kpiKey);
  if (figure === kpiKey || !a.size || !b.size) return false;
  const [few, many] = a.size <= b.size ? [a, b] : [b, a];
  return [...few].every((w) => many.has(w)) && [...few].some((w) => !FIGURE_PLAIN.has(w));
}

/** KPIs named by key or by name (as an AI writes them): the keys found, and what found none. */
export async function kpiResolve(workspaceId: string, refs: string[]) {
  const db = await getDb();
  const rows = await db.select({ key: s.kpis.key, name: s.kpis.name }).from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), eq(s.kpis.active, true))).limit(500);
  const found = new Set<string>(); const unknown: string[] = [];
  for (const raw of refs.map((r) => String(r ?? "").trim()).filter(Boolean).slice(0, 50)) {
    const t = raw.toLowerCase();
    const hit = rows.find((k) => k.key === raw) ?? rows.find((k) => k.name.toLowerCase() === t) ?? rows.find((k) => k.key === kpiKeyOf(raw));
    if (hit) found.add(hit.key); else unknown.push(raw.slice(0, 80));
  }
  return { found: [...found], unknown };
}

/**
 * Adds KPIs to the ones a skill measures (never takes one away: skill_save with kpis sets the whole list). Leaves the
 * skill's text and whether it is switched on as they are. Journalled `skill.kpis_set` with the list before. True when it changed.
 */
export const skillKpisAdd = act(async function skillKpisAdd(ctx: Ctx, key: string, kpis: string[]) {
  const db = await getDb();
  const [row] = await db.select({ name: s.skills.name, kpis: s.skills.kpis }).from(s.skills).where(and(eq(s.skills.workspaceId, ctx.workspaceId), eq(s.skills.key, key)));
  if (!row) throw new OpsError(`Skill "${key}" does not exist.`);
  const next = [...new Set([...row.kpis, ...kpis])];
  if (next.length === row.kpis.length) return false;
  await db.update(s.skills).set({ kpis: next, updatedBy: ctx.actor, updatedAt: new Date() }).where(and(eq(s.skills.workspaceId, ctx.workspaceId), eq(s.skills.key, key)));
  await journalWrite(ctx, "decision", msg(ctx).skillSaved(row.name), { key, kpis: next, before: { kpis: row.kpis } }, { type: "skill.kpis_set", refs: [{ kind: "skill", key }, ...next.filter((k) => !row.kpis.includes(k)).map((k) => ({ kind: "kpi", key: k }))] });
  return true;
});

/** What is said about KPIs no skill measures. */
export const KPI_UNMEASURED_HOW = "No active skill names these KPIs as what it measures, so no run is told to report them and their values stay where they were. Name them on the routine that measures them: import_batch (type routine, kpis: [keys]) while moving in, afterwards the skill's kpis. A figure nothing measures any more is taken off the KPIs.";

/**
 * Active KPIs that no active skill names in its `kpis` and the office does not count itself: nothing is told to measure
 * them. Read off, never stored.
 */
export async function kpisUnmeasured(workspaceId: string) {
  const db = await getDb();
  const [defs, skills] = await Promise.all([
    db.select({ key: s.kpis.key, name: s.kpis.name, counts: s.kpis.counts }).from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), eq(s.kpis.active, true))).orderBy(s.kpis.name).limit(200),
    db.select({ kpis: s.skills.kpis }).from(s.skills).where(and(eq(s.skills.workspaceId, workspaceId), eq(s.skills.active, true))).limit(1000),
  ]);
  const measured = new Set(skills.flatMap((k) => k.kpis));
  return defs.filter((k) => !k.counts && !measured.has(k.key)).map((k) => ({ key: k.key, name: k.name }));
}

/** The KPIs' keys, whether each is active, and which the office counts itself. */
async function kpiDefsBrief(workspaceId: string) {
  const db = await getDb();
  const rows = await db.select({ key: s.kpis.key, active: s.kpis.active, counts: s.kpis.counts }).from(s.kpis).where(eq(s.kpis.workspaceId, workspaceId)).limit(500);
  return rows.map((r) => ({ key: r.key, active: r.active, counted: Boolean(r.counts) }));
}

export async function kpiKeys(workspaceId: string) {
  const db = await getDb();
  return db.select({ key: s.kpis.key, name: s.kpis.name, active: s.kpis.active }).from(s.kpis).where(eq(s.kpis.workspaceId, workspaceId));
}

export async function kpiOverview(workspaceId: string, historyLimit = 90, opts: { days?: number; key?: string } = {}) {
  const db = await getDb();
  const since = opts.days ? new Date(Date.now() - opts.days * 86400000) : undefined;
  const defs = await db
    .select()
    .from(s.kpis)
    .where(and(eq(s.kpis.workspaceId, workspaceId), eq(s.kpis.active, true), opts.key ? eq(s.kpis.key, opts.key) : undefined))
    .orderBy(s.kpis.category, s.kpis.name);
  const bands = await bandsNow(workspaceId);
  return Promise.all(
    defs.map(async (k) => {
      const history = await db
        .select({ at: s.kpiValues.at, value: s.kpiValues.value, origin: s.kpiValues.origin, actor: s.kpiValues.actor })
        .from(s.kpiValues)
        .where(and(eq(s.kpiValues.kpiId, k.id), since ? gte(s.kpiValues.at, since) : undefined))
        .orderBy(desc(s.kpiValues.at))
        .limit(historyLimit);
      const band = bands.get(k.id) ?? null;
      // This month's base case is the target while a path has one; the KPI's own target holds otherwise.
      return { ...k, ownTarget: k.target, target: band?.base ?? k.target, band, history: history.reverse() };
    }),
  );
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { appPushItem, kpiDefsBrief };
