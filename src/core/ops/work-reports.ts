import { getDb, schema as s } from "@/db";
import { and, eq, inArray, gte, or, lte, sql, desc, isNotNull, ne } from "drizzle-orm";
import { occurrences, RUN_REPORT, type Recurrence, zonedToUtc } from "../schedule";
import { type Ref } from "../refs";
import { type Ctx, OpsError, act, hash, msg } from "./base";
import { type Locale } from "@/i18n/locales";
import { messages } from "../messages";
import { getWorkspace, listAgentTokens } from "./workspace";
import { ruleValueOf } from "./nudge";
import { UUID_RE, oneLine } from "./mirror";
import { clock } from "./operator";
import { ERASED, REMOVED, freeText, isObj, journalQuery, journalWrite } from "./journal";
import { recordGet, recordUpsert } from "./records";
import { kpiRecord } from "./kpis";
import { figureLikeKpi, kpiDefsBrief, kpiFreshness, kpiOverview } from "./pulse";
import { COFOUNDER_KEY, TASKS, type TaskPlaceInput, dayIn, taskBoard, taskNote, taskPlace } from "./tasks";
import { stageCheck } from "./buildouts";
import { docAddTemplates, docWrite, settlingIn } from "./briefing";
import { HEARTBEAT, carriedElsewhere, routineCarriers, runFinish, runStart, scheduleList, scheduleOccurrences } from "./timetable";
import { projectGet } from "./projects";
import { itemGet, mailSentBy, mailsOutCount } from "./mail";
import { mailSource } from "./mail-archive";
import { documentGet, fileAttach, fileGet } from "./files";
import { roleList, skillGet, connectorName } from "./skills";
import { CONTACT_RELATIONS, type ContactRelation, contactIdNormal, contactKeysFor, contactResolve, contactSave, contactVisible } from "./contacts";

// ---------- Work reports: the one door for everything an agent did ----------

/** When an open task counts as stale on the desk: no note for this many hours while its day is this close. */
export const STALE = { quietHours: 24, dueWithinHours: 48, shown: 20 } as const;
/** What one work report may carry at most. */
export const WORK_REPORT = { text: 2000, decisions: 20, contacts: 20, links: 20, files: 10, kpis: 20, records: 20, mailsSent: 50 } as const;
/**
 * What a report's answer holds up to its reporter, so it corrects itself in the same turn (`workReportCheck`): the
 * runs of its member that have no report while this report names no routine (at most `runs`), and mails that left the
 * mailbox within `mailHours` with no sender while this report names none (at most `mails`). Read off, never stored,
 * and only in the answer: the journal keeps the report as it came.
 */
export const WORK_REPORT_CHECK = { runs: 5, mailHours: 3, mails: 30 } as const;
/** The rule every agent is given, in the server's instructions and in every briefing. */
export const WORK_REPORT_RULE =
  "After every finished piece of work (a routine run, a decision, an approval, something sent, a new contact, a pull request, a figure measured) call work_report before you go on: who you are (agent), what was done, what came of it with numbers, decisions with who approved them, new contacts, links and files, the next step; with routine_id when a timetable entry was run, with task_id when it was a task, with mail when it came from a mail (the mail's id; a question, a task or an object made from a mail takes mail too, so it shows the mail and the mail what came of it). Work done in your own chats, in other tools or by bots of your AI counts too. What is not reported here did not happen for the company: a routine without a report shows the founder as missed, a task without a note as stale.";

/** What the briefing says about routines that missed their report, and about stale tasks. */
export const DUPLICATES_DO = "These timetable entries are the same routine twice (same name, one name inside the other word for word, or the same skill; same times, same member, or one naming the member the other is shown under). A report goes to one of them only. Keep one: propose to remove the other with timetable_remove (the founder says yes), the one that is not a skill's (managed) and has no recent reports; if both belong to skills, switch one skill off with skill_remove. If the one to go has a member (role), skill or runs_in the kept one lacks, give the kept one those first with timetable_save. Report with the id of the one you keep. Until then a run of one counts for the other. A group with removalProposed already waits for the founder's yes: leave it.";
export const MISSED_DO = "These timetable entries ran past their time without a report. They are yours to settle, not the founder's: the founder only sees a line once one misses twice in a row. If one ran, report it now with work_report (routine_id and due_at as given); if it did not, report it as skipped or failed with why. Then fix whatever kept it from reporting (a routine in your AI whose prompt lacks the duty to report).";
export const STALE_DO = "These open tasks have had no note for a day while their day is near; the founder sees them as stale. Report where each stands with work_report (task_id, what was done, next), or give it a new day with the reason (desk_task_note).";

export type WorkReportInput = {
  /** Who did the work, as it calls itself: the bot, the routine's AI, the member. */
  agent: string;
  /** The timetable entry that was run, and which planned time (else the latest one not reported). */
  routineId?: string; dueAt?: string;
  /** The task worked on. */
  taskId?: string;
  done: string;
  result?: string;
  figures?: Record<string, unknown>;
  status?: string;
  notable?: string;
  decisions?: { what: string; approvedBy?: string }[];
  contacts?: { name?: string; email?: string; phone?: string; organization?: string; relation?: string; note?: string }[];
  links?: string[];
  files?: string[];
  kpis?: Record<string, unknown>;
  /** Results that moved: objects of a contract by key, with the fields that changed (a status), saved through recordUpsert. */
  records?: { contract: string; key: string; set: Record<string, unknown> }[];
  next?: string;
  /** With a task: on whom it waits now (`TASK_WAITS`), and with the founder what is recommended to them (`TaskAdvice`). */
  waitsOn?: string; advice?: { do: string; to?: string; text: string };
  learned?: string;
  /** The mail the work came from or answered (`mailSource`): its mail, conversation and sender join the report's keys. */
  mail?: string;
  /** Mails this work sent past the office (the AI's own mail connector), by their id in the mailbox: they are then this AI's in the mail archive instead of "Sender unknown". */
  mailsSent?: string[];
  /** What the AI's own app shows of its allowance (`USAGE`), and a limit it ran into since its last report: kept apart as `ai.usage`. */
  usage?: UsageInput;
};

/**
 * What an AI tells of its own allowance in its app (its plan, how much of it is used, when it resets) and of a limit
 * it ran into. The platform cannot see that allowance; it only keeps what the AI says, marked as said by it.
 */
export type UsageInput = { seen?: boolean; share?: number | string; window?: string; resetsAt?: string; plan?: string; limitedAt?: string; limitedUntil?: string; limitedWhat?: string; note?: string };
/** days: how far back the usage is shown; dueHours: how long an AI may go without telling its usage before its briefing asks again; entries: read at most. */
export const USAGE = { days: 30, dueHours: 24, entries: 500 } as const;
/** What the briefing tells an AI about reporting its own usage. */
export const USAGE_DO = "Tell the founder how much of your app's allowance is used, since the office cannot see it: with work_report, under usage, at least once a day (the daily sync is a good place) and right after you ran into a limit. Give what your app really shows: seen true with share (percent used), window (day, week, month, 3 hours …), resets_at and plan; seen false if your app shows you nothing. When you hit a limit (a message that you are out of allowance, rate limited, or must wait), give limited_at, limited_until if it says, and limited_what (what was running). Never guess a number.";

/** A date the AI gave, or null with a note. */
function usageDate(k: string, v: string | undefined, notes: string[]) {
  if (!v?.trim()) return null;
  const d = new Date(v.trim());
  if (Number.isNaN(d.getTime())) { notes.push(`usage.${k} is no date (ISO time, e.g. 2026-12-21T14:00:00Z); left out.`); return null; }
  return d;
}

/**
 * How early a report may come and still count for the coming time of its routine (`routineRunFor` without due_at):
 * at most `minutes` ahead, and at most half the time since the time before, so a routine run every hour takes a
 * report up to half an hour early.
 */
export const EARLY_REPORT = { minutes: 60 } as const;

/**
 * Which run of a timetable entry a report is for: the run under way, the planned time given, else the open planned
 * time nearest to now, looking back `HEARTBEAT.lookBackHours` and ahead as far as `EARLY_REPORT` allows (a past one
 * on a tie), so a routine that reports a little before its time is counted for that time and not for the one before.
 * A time already covered (a run, a run reported before the entry was moved, a twin's run, `coveredTimes`) is not open.
 */
async function routineRunFor(ctx: Ctx, scheduleId: string, dueAt: string | undefined, now: Date, openOnly = false) {
  const db = await getDb();
  const [plan] = UUID_RE.test(scheduleId) ? await db.select().from(s.schedules).where(and(eq(s.schedules.id, scheduleId), eq(s.schedules.workspaceId, ctx.workspaceId))) : [];
  if (!plan) throw new OpsError(`No timetable entry "${scheduleId}". timetable_list lists them; give its id as routine_id.`);
  await carriedElsewhere(ctx, plan);
  const tz = (await getWorkspace(ctx.workspaceId)).timezone;
  const twinIds = scheduleTwins(await scheduleList(ctx.workspaceId)).get(scheduleId) ?? [];
  const runs = await db.select().from(s.scheduleRuns).where(and(eq(s.scheduleRuns.workspaceId, ctx.workspaceId), inArray(s.scheduleRuns.scheduleId, [scheduleId, ...twinIds]), gte(s.scheduleRuns.dueAt, new Date(now.getTime() - (HEARTBEAT.lookBackHours + 24) * 3600_000))));
  const mine = runs.filter((r) => r.scheduleId === scheduleId);
  const runAt = (at: Date) => mine.find((r) => Math.abs(r.dueAt.getTime() - at.getTime()) < SAME_TIME_MS) ?? null;
  if (dueAt) {
    const at = new Date(dueAt);
    if (Number.isNaN(at.getTime())) throw new OpsError("due_at is not a valid date: give the planned time from timetable_due, or leave it out for the latest one.");
    const hit = occurrences(plan.recurrence, new Date(at.getTime() - SAME_TIME_MS), new Date(at.getTime() + SAME_TIME_MS), tz)[0];
    if (!hit) throw new OpsError(`"${plan.title}" is not planned for ${at.toISOString()}. Leave due_at out to report the latest planned time, or take it from timetable_due.`);
    return { plan, dueAt: hit, run: runAt(hit) };
  }
  const running = mine.filter((r) => r.status === "running").sort((a, b) => b.dueAt.getTime() - a.dueAt.getTime())[0];
  if (running) return { plan, dueAt: running.dueAt, run: running };
  const past = occurrences(plan.recurrence, new Date(Math.max(plan.createdAt.getTime() - 86400_000, now.getTime() - HEARTBEAT.lookBackHours * 3600_000)), new Date(now.getTime() + 1), tz);
  // The coming time, if it is near enough: within EARLY_REPORT.minutes and half the time since the one before.
  const coming = occurrences(plan.recurrence, new Date(now.getTime() + 1), new Date(now.getTime() + EARLY_REPORT.minutes * 60_000 + 1), tz)[0];
  const gap = coming && past.length ? coming.getTime() - past.at(-1)!.getTime() : Infinity;
  const ahead = coming && coming.getTime() - now.getTime() <= Math.min(EARLY_REPORT.minutes * 60_000, gap / 2) ? [coming] : [];
  const planned = [...past, ...ahead];
  // A run the office only guessed for a report that named no routine (`routineGuess`) does not hold a time against a
  // report that names this one: that report takes its time and replaces it.
  const holding = openOnly ? mine : mine.filter((r) => !r.matchedBy);
  const covered = coveredTimes(plan.recurrence, planned, holding.map((r) => r.dueAt), runs.filter((r) => r.scheduleId !== scheduleId).map((r) => r.dueAt), tz);
  const open = planned.filter((at) => !covered.has(at.getTime()));
  // Nearest to now wins, a past time on a tie: 08:42 is for today's 09:00, not for yesterday's.
  const nearest = open.sort((a, b) => Math.abs(a.getTime() - now.getTime()) - Math.abs(b.getTime() - now.getTime()) || a.getTime() - b.getTime())[0];
  if (nearest) return { plan, dueAt: nearest, run: openOnly ? null : runAt(nearest) };
  if (openOnly) return null;
  const latest = past.at(-1) ?? null;
  return { plan, dueAt: latest, run: latest ? runAt(latest) : null };
}

/**
 * A report that names no routine is counted for one when the office can tell which (`routineGuess`): an active entry
 * of the member it is from (the co-founder's own when it is from no member) with a planned time still open, at most
 * `hoursBack` hours ago or as early as `EARLY_REPORT` allows. The one such entry is taken ("only"); of several, the
 * one whose title the report names ("title": at least `titleShare` of the title's longer words in what was done).
 * Anything less certain counts for nothing: a run missed is said, a run wrongly ticked off is not.
 */
export const REPORT_GUESS = { hoursBack: 3, titleShare: 0.6, wordChars: 4 } as const;

const guessWords = (x: string) => [...new Set(x.normalize("NFC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= REPORT_GUESS.wordChars))];

async function routineGuess(ctx: Ctx, member: string | null, text: string, now: Date) {
  const db = await getDb();
  const entries = await db.select({ id: s.schedules.id, title: s.schedules.title }).from(s.schedules)
    .where(and(eq(s.schedules.workspaceId, ctx.workspaceId), eq(s.schedules.active, true), member ? eq(s.schedules.roleKey, member) : sql`${s.schedules.roleKey} is null`)).limit(200);
  const open: NonNullable<Awaited<ReturnType<typeof routineRunFor>>>[] = [];
  for (const e of entries) {
    const hit = await routineRunFor(ctx, e.id, undefined, now, true).catch((err) => { if (err instanceof OpsError) return null; throw err; });
    // Only a time already come: a report before it is as likely about something else as about this run.
    if (hit?.dueAt && !hit.run && hit.dueAt.getTime() <= now.getTime() && now.getTime() - hit.dueAt.getTime() <= REPORT_GUESS.hoursBack * 3600_000) open.push(hit);
  }
  if (open.length === 1) return { routine: open[0], by: "only" as const };
  const said = new Set(guessWords(text));
  const named = open.filter((o) => { const w = guessWords(o.plan.title); return w.length > 0 && w.filter((x) => said.has(x)).length / w.length >= REPORT_GUESS.titleShare; });
  return named.length === 1 ? { routine: named[0], by: "title" as const } : null;
}

/**
 * A run the office guessed (`routineGuess`) is opened again when a report names its routine for that time: the
 * guessed outcome was another piece of work's. Journalled `schedule.guess_undone` with the run before in full.
 */
const runGuessUndo = act(async function runGuessUndo(ctx: Ctx, runId: string) {
  const db = await getDb();
  const [before] = await db.select().from(s.scheduleRuns).where(and(eq(s.scheduleRuns.workspaceId, ctx.workspaceId), eq(s.scheduleRuns.id, runId)));
  if (!before?.matchedBy) throw new OpsError("Only a run the office guessed is opened again.");
  const [run] = await db.update(s.scheduleRuns).set({ status: "running", summary: null, notable: null, figures: null, deviation: null, matchedBy: null, finishedAt: null, journalTo: null })
    .where(and(eq(s.scheduleRuns.workspaceId, ctx.workspaceId), eq(s.scheduleRuns.id, runId))).returning();
  await journalWrite(ctx, "observation", msg(ctx).runGuessUndone(before.dueAt.toISOString()), { runId, before }, { type: "schedule.guess_undone", refs: [{ kind: "schedule", key: before.scheduleId }, { kind: "run", key: runId }] });
  return run;
});

/** The team member a name stands for: its key or its name, case aside. */
/** The moment of an ISO date or time; a date alone is noon, so it is that day in every time zone near it. */
function kpiDay(text: string) {
  const at = new Date(/^\d{4}-\d{2}-\d{2}$/.test(text.trim()) ? `${text.trim()}T12:00:00Z` : text);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** The key of the name an agent reports or chats under (`agent` refs): one line, lower case. */
export const agentKey = (name: string) => oneLine(name).slice(0, 100).toLowerCase();
/**
 * What is left of a name once the AI's own names are taken out of it ("Grok · Growth bot" in Grok is "Growth bot"):
 * the bot of that AI it names, or null where the name is only the AI itself.
 */
const botRest = (name: string | null | undefined, own: Set<string>) => {
  const n = oneLine(name ?? "").slice(0, 100);
  if (!n) return null;
  const parts = n.split(/\s*[·|/–—]\s*|\s+-\s+/).map((p) => p.trim()).filter(Boolean);
  const rest = parts.filter((p) => !own.has(agentKey(p)));
  if (!rest.length || own.has(agentKey(n))) return null;
  return rest.length === parts.length ? n : rest.join(" · ");
};
/** The names the workspace's AIs go by themselves: each access's name and the bot it said it is when woken. */
async function ownAgentNames(workspaceId: string) {
  const db = await getDb();
  const rows = await db.select({ name: s.agentTokens.name, bot: s.agentTokens.nudgeBot, wake: s.agentTokens.wakeName }).from(s.agentTokens).where(eq(s.agentTokens.workspaceId, workspaceId)).limit(500);
  return new Set(rows.flatMap((r) => [r.name, r.bot, r.wake]).filter((n): n is string => Boolean(n?.trim())).map(agentKey));
}
/** A thread given as an id (letters, digits and marks without a space, with a digit in it) is no title to show. */
const chatThreadIsId = (t: string) => /^[A-Za-z0-9_:.\/-]+$/.test(t) && /\d/.test(t);

const memberNamed = (roles: { key: string; name: string }[], name: string | null | undefined) => {
  const n = name?.trim().toLowerCase();
  if (!n) return null;
  const exact = roles.find((r) => r.key.toLowerCase() === n || r.name.toLowerCase() === n);
  if (exact) return exact.key;
  // "Grok · Growth bot": a part of the name that names exactly one member.
  const parts = n.split(/\s*[·|/–—]\s*|\s+-\s+/).map((p) => p.trim()).filter(Boolean);
  const hits = [...new Set(roles.filter((r) => parts.some((p) => p === r.key.toLowerCase() || p === r.name.toLowerCase())).map((r) => r.key))];
  return hits.length === 1 ? hits[0] : null;
};

/**
 * The one way every connected agent reports what it did, so nothing depends on it knowing five tools: one call
 * that the platform spreads over what exists. A run of a timetable entry is started if need be and finished with
 * the report (`runStart`, `runFinish`), a task gets the note and the next step (`taskNote`) and the files, new
 * contacts are found by their email or phone or made (`contactSave`), figures by KPI are recorded (`kpiRecord`),
 * what was learned for good goes into the knowledge entry `lessons` (`docWrite`), and one `work.reported` entry
 * keeps the whole report sealed, with decisions and who approved them, links and the next step, under the keys of
 * all of it. Everything is checked before anything is written, so a report is taken whole or refused whole.
 */
export const workReport = act(async function workReport(ctx: Ctx, r: WorkReportInput) {
  const now = clock();
  // Only the core is refused: who did it and what was done. Everything else is taken as far as it fits, and what
  // did not fit comes back as a note and is kept with the report, so a report is never lost over a detail.
  const agent = oneLine(r.agent ?? "").slice(0, 100);
  if (!agent) throw new OpsError("Say who did the work (agent): your name, the bot's or the routine's, the same in every report.");
  const notes: string[] = [];
  const cut = (k: string, v: string | null | undefined) => {
    const t = v?.trim() || null;
    if (t && t.length > WORK_REPORT.text) { notes.push(`${k} was cut to ${WORK_REPORT.text} characters; what is longer belongs in a document (document_create).`); return t.slice(0, WORK_REPORT.text); }
    return t;
  };
  const done = cut("done", r.done) ?? "";
  if (done.length < RUN_REPORT.summaryMin) throw new OpsError(`Say what was done (done), in a sentence of at least ${RUN_REPORT.summaryMin} characters.`);
  const result = cut("result", r.result), next = cut("next", r.next), learned = cut("learned", r.learned), notableGiven = cut("notable", r.notable);
  const status: "done" | "skipped" | "failed" = r.status === "skipped" || r.status === "failed" ? r.status : "done";
  if (r.status && r.status !== "done" && r.status !== status) notes.push(`status "${r.status}" is not done, skipped or failed; reported as done.`);
  const capped = <T,>(k: string, list: T[], max: number) => { if (list.length > max) notes.push(`Only the first ${max} ${k} were taken.`); return list.slice(0, max); };
  // Figures by name: numbers, or texts that are numbers.
  const figureList = Object.entries(r.figures ?? {}).map(([k, v]) => [k, typeof v === "string" && v.trim() !== "" ? Number(v) : v] as const);
  const badFigures = figureList.filter(([, v]) => typeof v !== "number" || !Number.isFinite(v)).map(([k]) => k);
  if (badFigures.length) notes.push(`figures are numbers by name; left out: ${badFigures.join(", ")}.`);
  const figures = figureList.filter(([k]) => !badFigures.includes(k)).length ? Object.fromEntries(figureList.filter(([k]) => !badFigures.includes(k))) as Record<string, number> : null;
  const decisions = capped("decisions", (r.decisions ?? []).map((d) => ({ what: (d?.what ?? "").trim().slice(0, WORK_REPORT.text), approvedBy: d?.approvedBy?.trim().slice(0, 200) || null })).filter((d) => d.what), WORK_REPORT.decisions);
  const allLinks = (r.links ?? []).map((l) => String(l ?? "").trim()).filter(Boolean);
  const badLinks = allLinks.filter((l) => !/^https?:\/\/\S+$/i.test(l) || l.length > 500);
  if (badLinks.length) notes.push(`${badLinks.length} link(s) left out: a link is an address that starts with https://.`);
  const links = capped("links", allLinks.filter((l) => !badLinks.includes(l)), WORK_REPORT.links);
  const files: string[] = [];
  for (const id of capped("files", [...new Set(r.files ?? [])], WORK_REPORT.files)) {
    if (await fileGet(ctx.workspaceId, id).then(() => true, (e) => { if (e instanceof OpsError) return false; throw e; })) files.push(id);
    else notes.push(`File ${id} not found; file_list lists them. Left out.`);
  }
  // A KPI value is a number measured now, or { value, at } for one measured before: the desk shows the day it was measured.
  const measuredAt = new Map<string, Date>();
  const kpiList = capped("KPI values", Object.entries(r.kpis ?? {}).map(([k, v]) => {
    const given = v && typeof v === "object" && "value" in v ? (v as { value: unknown; at?: unknown }) : { value: v, at: undefined };
    if (given.at != null) {
      const at = typeof given.at === "string" ? kpiDay(given.at) : null;
      if (at && at.getTime() <= now.getTime() + 86400_000) measuredAt.set(k, at.getTime() > now.getTime() ? now : at);
      else notes.push(`kpis.${k}: at is the day it was measured, as an ISO date that is not in the future; left out, so the value counts as one without a day.`);
    }
    return [k, typeof given.value === "string" && given.value.trim() !== "" ? Number(given.value) : given.value] as const;
  }), WORK_REPORT.kpis);
  const companyKpis = kpiList.length || figures ? await kpiDefsBrief(ctx.workspaceId) : [];
  const known = new Set(companyKpis.map((k) => k.key));
  const kpis = kpiList.filter(([k, v]) => known.has(k) && typeof v === "number" && Number.isFinite(v)) as [string, number][];
  if (kpis.length < kpiList.length) notes.push(`kpis takes numbers for the company's KPIs by key (kpi_overview); left out: ${kpiList.filter(([k]) => !kpis.some(([x]) => x === k)).map(([k]) => k).join(", ")}. Other counts go into figures.`);
  // A figure named exactly like one of the company's KPIs is that KPI's value: it is recorded, so a count reported
  // under the wrong heading still reaches the desk. A figure the office counts itself is left alone.
  const takes = new Set(companyKpis.filter((k) => k.active && !k.counted).map((k) => k.key));
  const asKpi = Object.entries(figures ?? {}).filter(([k]) => takes.has(k) && !kpis.some(([x]) => x === k)).slice(0, Math.max(0, WORK_REPORT.kpis - kpis.length));
  if (asKpi.length) {
    kpis.push(...asKpi);
    notes.push(`figures ${asKpi.map(([k]) => k).join(", ")} are KPI keys, so they were recorded as KPI values too; next time put them under kpis.`);
  }
  // A contact is taken with what of it is valid; one without a name is left out. The notes name it by its place, never by its data.
  const contacts: { name: string; organization?: string; relation?: ContactRelation; note?: string; ids: { kind: "email" | "phone"; value: string }[] }[] = [];
  capped("contacts", r.contacts ?? [], WORK_REPORT.contacts).forEach((c, n) => {
    const name = c?.name?.trim().slice(0, 200);
    if (!name) { notes.push(`Contact ${n + 1} has no name and was left out.`); return; }
    const relation = c.relation && (CONTACT_RELATIONS as readonly string[]).includes(c.relation) ? (c.relation as ContactRelation) : undefined;
    if (c.relation && !relation) notes.push(`Contact ${n + 1}: relation is one of ${CONTACT_RELATIONS.join(", ")}; left out.`);
    const ids = (["email", "phone"] as const).flatMap((kind) => {
      const v = c[kind]?.trim();
      if (!v) return [];
      const ok = contactIdNormal(kind, v);
      if ("error" in ok) { notes.push(`Contact ${n + 1}: the ${kind} is not valid${kind === "phone" ? " (it needs its country code)" : ""}; saved without it.`); return []; }
      return [{ kind, value: v }];
    });
    contacts.push({ name, ...(c.organization?.trim() ? { organization: c.organization.trim().slice(0, 200) } : {}), ...(relation ? { relation } : {}), ...(c.note?.trim() ? { note: c.note.trim().slice(0, 1000) } : {}), ids });
  });
  let task = r.taskId ? (UUID_RE.test(r.taskId) ? await itemGet(ctx.workspaceId, r.taskId) : null) : null;
  if (r.taskId && (!task || task.kind !== "task")) { notes.push(`Task ${r.taskId} not found (desk_task_list lists them); the report is kept without it.`); task = null; }
  // On whom the task waits now, as desk_task_note takes it; what does not fit comes back as a note.
  const waits: Pick<TaskPlaceInput, "waitsOn" | "advice"> = {};
  if ((r.waitsOn || r.advice) && !task) notes.push("waits_on and advice belong to a task; give its task_id with them. Left out.");
  else if (task && task.status === "open") {
    const fits = (p: TaskPlaceInput) => taskPlace(ctx, p).then(() => true, (e) => { if (!(e instanceof OpsError)) throw e; notes.push(`${e.message} Left out.`); return false; });
    if (r.waitsOn && (await fits({ waitsOn: r.waitsOn }))) waits.waitsOn = r.waitsOn;
    const onFounder = (waits.waitsOn ?? task.waitsOn) === "founder";
    if (r.advice && !onFounder) notes.push("advice is for a task that waits on the founder; give it with waits_on founder. Left out.");
    else if (r.advice && (await fits({ advice: r.advice }))) waits.advice = r.advice;
    if (waits.waitsOn === "founder" && !waits.advice && !task.advice) notes.push("The task waits on the founder without advice, so they do not know what to do. Say it with desk_task_note: advice, with the exact step.");
  }
  let routine: Awaited<ReturnType<typeof routineRunFor>> | null = null;
  if (r.routineId) {
    try { routine = await routineRunFor(ctx, r.routineId, r.dueAt, now); }
    catch (e) { if (!(e instanceof OpsError)) throw e; notes.push(`${e.message} The report is kept without a run.`); }
  }
  const roles = await roleList(ctx.workspaceId);
  // No routine named, and no task: the office looks for the one run it can only be, so a run that went well counts.
  let matchedBy: "only" | "title" | null = null;
  if (!r.routineId && !task) {
    const guess = await routineGuess(ctx, ctx.roleKey ?? memberNamed(roles, agent), [done, result].filter(Boolean).join(" "), now);
    if (guess) {
      routine = guess.routine;
      matchedBy = guess.by;
      notes.push(`Counted as the run of "${guess.routine.plan.title}" at ${guess.routine.dueAt!.toISOString()}, the one open routine ${guess.by === "only" ? "of this member" : "this report names"}. Give routine_id "${guess.routine.plan.id}" yourself next time: the office counts a report without it only when it can tell.`);
    }
  }
  // A routine's report says what was out of the ordinary; left out, the run is kept with that marked as not answered.
  const unanswered = Boolean(routine?.dueAt && !notableGiven);
  if (unanswered) notes.push('notable was not answered: say next time what was out of the ordinary, or "none" if you looked and found nothing. The run is marked as not answered.');
  // Whose work it is, for the day's overview: the member this access works as, the routine's member, a member the agent named.
  const member = ctx.roleKey ?? routine?.plan.roleKey ?? memberNamed(roles, agent);
  // A bot of the AI that is no member: its name is kept as who did it (`bot`), and the founder decides whether it joins.
  const own = member || routine ? null : await ownAgentNames(ctx.workspaceId);
  own?.add(agentKey(ctx.actor.slice("agent:".length)));
  const outside = own ? botRest(agent, own) : null;

  // Now spread it over what exists.
  let run: { id: string; dueAt: Date; status: string } | null = null;
  if (routine?.dueAt) {
    // The office's guess for this time gives way to the report that names the routine.
    if (routine.run && routine.run.status !== "running" && routine.run.matchedBy && r.routineId) routine.run = await runGuessUndo(ctx, routine.run.id);
    if (routine.run && routine.run.status !== "running") notes.push(`The run of "${routine.plan.title}" at ${routine.dueAt.toISOString()} was already reported (${routine.run.status}); this report is kept in the journal beside it.`);
    else {
      const runId = routine.run?.id ?? (await runStart(ctx, routine.plan.id, routine.dueAt)).runId;
      const finished = await runFinish(ctx, runId, status, [done, result].filter(Boolean).join(" "), unanswered ? { notable: null, unanswered: true, figures, ...(matchedBy ? { matchedBy } : {}) } : { notable: notableGiven!, figures, ...(matchedBy ? { matchedBy } : {}) });
      run = { id: finished.id, dueAt: finished.dueAt, status: finished.status };
    }
  } else if (routine) notes.push(`"${routine.plan.title}" has no planned time in the last ${HEARTBEAT.lookBackHours} hours; the report is kept in the journal under the entry.`);
  let noted = false;
  if (task) {
    if (task.status !== "open") notes.push("The task is closed, so it was not noted; the report is kept in the journal under it.");
    else {
      const note = [done, result].filter(Boolean).join(" ").slice(0, TASKS.note);
      await taskNote(ctx, task.id, { note, ...waits, ...(next ? { next: next.slice(0, TASKS.next) } : {}), ...(!task.link && links[0] ? { link: links[0] } : {}) });
      noted = true;
    }
    for (const id of files) await fileAttach(ctx, id, [{ kind: "item", key: task.id }]);
  }
  const people: { key: string; name: string; made: boolean }[] = [];
  for (const [n, c] of contacts.entries()) {
    const [found] = await contactKeysFor(ctx.workspaceId, c.ids);
    if (found) { people.push({ key: found, name: c.name, made: false }); continue; }
    try {
      const row = await contactSave(ctx, { kind: "person", name: c.name, ...(c.organization ? { organization: c.organization } : {}), ...(c.relation ? { relations: [c.relation] } : {}), ...(c.note ? { note: c.note } : {}), ...(c.ids.length ? { add: c.ids } : {}) });
      people.push({ key: row.key, name: row.name, made: true });
    } catch (e) {
      if (!(e instanceof OpsError)) throw e;
      notes.push(`Contact ${n + 1} could not be saved (${e.message.replace(/"[^"]*"/g, "…")}); left out.`);
    }
  }
  for (const [key, value] of kpis) {
    const at = measuredAt.get(key);
    const had = at ? (await kpiOverview(ctx.workspaceId, 1, { key }))[0]?.history ?? [] : [];
    // The same measurement told again is one value, not one a day.
    if (at && had.some((h) => h.value === value && h.at.toISOString().slice(0, 10) === at.toISOString().slice(0, 10))) {
      notes.push(`kpis.${key}: this measurement is known already, so nothing was added. Its value stays as old as it is until someone measures it anew.`);
      continue;
    }
    try {
      const kept = await kpiRecord(ctx, key, value, at);
      if ("note" in kept && kept.note) notes.push(`kpis.${key}: ${kept.note}`);
    }
    catch (e) { if (!(e instanceof OpsError)) throw e; notes.push(`kpis.${key}: ${e.message}`); }
  }
  // What the routine's skill measures and this report left out: said in the notes, so the next run reports it.
  const measures = routine?.plan.skillKey && status === "done" ? (await skillGet(ctx.workspaceId, routine.plan.skillKey).catch(() => null))?.kpis ?? [] : [];
  if (measures.length) {
    const defs = companyKpis.length ? companyKpis : await kpiDefsBrief(ctx.workspaceId);
    const owed = measures.filter((k) => defs.some((d) => d.key === k && d.active && !d.counted) && !kpis.some(([x]) => x === k));
    if (owed.length) notes.push(`This routine's skill measures ${owed.join(", ")}: report their values under kpis by key (${owed.map((k) => `"${k}": <number>`).join(", ")}), every run.`);
  }
  // A count named almost like a KPI that has had no value for long is most likely that KPI's, under a name the desk does
  // not know: asked back at once, while the AI holds the number, and never recorded by guess.
  const near = status === "done" ? Object.entries(figures ?? {}).flatMap(([figure, value]) => companyKpis.filter((k) => k.active && !k.counted && !known.has(figure) && !kpis.some(([x]) => x === k.key) && figureLikeKpi(figure, k.key)).map((k) => ({ figure, value, key: k.key }))) : [];
  if (near.length) {
    const stale = new Set((await kpiFreshness(ctx.workspaceId, now)).filter((k) => k.stale).map((k) => k.key));
    for (const n of near.filter((x) => stale.has(x.key)).slice(0, 5)) notes.push(`figures.${n.figure} looks like the KPI ${n.key}, which has had no value for longer than usual, so the desk shows an old one. If both count the same, record it now (kpi_record ${n.key} ${n.value}) and change the routine's report step to send it under kpis as "${n.key}" every run.`);
  }
  // Results that moved: each through recordUpsert, so the contract, the rules and the journal answer as for any save.
  const moved: { contract: string; key: string; changed: Record<string, { from: unknown; to: unknown }>; created: boolean; allowedBy?: string[] }[] = [];
  for (const [n, rec] of capped("records", r.records ?? [], WORK_REPORT.records).entries()) {
    const contract = String(rec?.contract ?? "").trim(), key = String(rec?.key ?? "").trim();
    if (!contract || !key || !rec.set || typeof rec.set !== "object" || Array.isArray(rec.set)) { notes.push(`Record ${n + 1} needs contract, key and set (the fields that changed); left out.`); continue; }
    try {
      const was = await recordGet(ctx.workspaceId, contract, key);
      const data = { ...((was?.data as Record<string, unknown> | undefined) ?? {}), ...rec.set };
      const saved = await recordUpsert(ctx, contract, key, data);
      if (saved.unchanged) { notes.push(`Record ${contract}/${key} was already so; nothing changed.`); continue; }
      const [last] = await journalQuery(ctx.workspaceId, { type: `${contract}.saved`, refs: [{ kind: contract, key }], limit: 1 });
      // What moved and under which rules, as the save's own entry has it (a person's fields left out there).
      const d = (last?.details ?? null) as { allowedBy?: string[]; changed?: Record<string, { from: unknown; to: unknown }> } | null;
      moved.push({ contract, key, changed: d?.changed ?? {}, created: !was, ...(d?.allowedBy?.length ? { allowedBy: d.allowedBy } : {}) });
    } catch (e) {
      if (!(e instanceof OpsError)) throw e;
      notes.push(`Record ${contract}/${key}: ${e.message}`);
    }
  }
  let lessons: { id: string; title: string } | null = null;
  if (learned) {
    const db = await getDb();
    const [had] = await db.select().from(s.docs).where(and(eq(s.docs.workspaceId, ctx.workspaceId), eq(s.docs.templateKey, "lessons"))).limit(1);
    const doc = had ?? (await docAddTemplates(ctx, ["lessons"]))[0];
    if (doc) {
      const row = await docWrite(ctx, { id: doc.id, title: doc.title, body: `${doc.body.trimEnd()}\n\n- ${dayIn((await getWorkspace(ctx.workspaceId)).timezone, now)} (${agent}): ${oneLine(learned)}` });
      lessons = { id: row.id, title: row.title };
    }
  }
  // Mails it sent past the office: only mail sent from a mailbox of the company, as the archive has it, joins the keys.
  const sentWanted = capped("mails_sent", [...new Set((r.mailsSent ?? []).map((m) => String(m ?? "").trim()).filter(Boolean))], WORK_REPORT.mailsSent);
  const sentFound = sentWanted.length ? await (await getDb()).select({ id: s.mailMessages.id, providerId: s.mailMessages.providerId }).from(s.mailMessages).where(and(
    eq(s.mailMessages.workspaceId, ctx.workspaceId), eq(s.mailMessages.direction, "out"),
    or(inArray(s.mailMessages.providerId, sentWanted), inArray(s.mailMessages.id, sentWanted.filter((m) => UUID_RE.test(m)))),
  )).limit(WORK_REPORT.mailsSent) : [];
  const mailsSent = [...new Set(sentFound.map((m) => m.providerId))];
  const sentMissing = sentWanted.filter((m) => !sentFound.some((f) => f.providerId === m || f.id === m));
  if (sentMissing.length) notes.push(`mails_sent: ${sentMissing.length} not (yet) in the archive of a mailbox the company sends from: ${sentMissing.slice(0, 5).join(", ")}. The archive takes sent mail in within minutes; name them again in your next report.`);
  // The mail it came from: only one in the archive links; another goes back as a note, the report is kept.
  const fromMail = r.mail ? await mailSource(ctx.workspaceId, r.mail).catch((e) => { if (!(e instanceof OpsError)) throw e; notes.push(e.message); return null; }) : null;
  const refs: Ref[] = [
    { kind: "agent", key: agentKey(outside ?? agent) },
    ...(fromMail ? fromMail.refs.filter((m) => m.kind !== "contact" || !people.some((p) => p.key === m.key)) : []),
    ...(member ? [{ kind: "role", key: member }] : []),
    ...(routine ? [{ kind: "schedule", key: routine.plan.id }] : []),
    ...(run ? [{ kind: "run", key: run.id }] : []),
    ...(task ? [{ kind: "item", key: task.id }] : []),
    ...people.map((p) => ({ kind: "contact", key: p.key })),
    ...files.map((id) => ({ kind: "file", key: id })),
    ...kpis.map(([key]) => ({ kind: "kpi", key })),
    ...moved.map((m) => ({ kind: m.contract, key: m.key })),
    ...(lessons ? [{ kind: "doc", key: lessons.id }] : []),
    ...mailsSent.filter((key) => key !== fromMail?.id).map((key) => ({ kind: "mail", key })),
  ];
  // Reported through the main access about one member's work: the entry is that member's (by), and says through which access it came.
  const through = !ctx.roleKey && member ? { ...ctx, roleKey: member } : ctx;
  const entry = await journalWrite(through, status === "done" ? "action" : "observation", msg(ctx).workReported(agent, { routine: routine?.plan.title ?? null, task: Boolean(task), contacts: people.length, decisions: decisions.length }), {
    agent, member, ...(outside ? { bot: outside } : {}), status, done: freeText(done), result: freeText(result), figures, notable: freeText(notableGiven ?? null), ...(unanswered ? { notableAnswered: false } : {}),
    decisions: decisions.map((d) => ({ what: freeText(d.what), approvedBy: freeText(d.approvedBy) })),
    links: links.map(freeText), files, kpis: Object.fromEntries(kpis), ...(measuredAt.size ? { kpisMeasured: Object.fromEntries([...measuredAt].map(([k, at]) => [k, at.toISOString()])) } : {}), next: freeText(next), learned: freeText(learned),
    routine: routine ? { scheduleId: routine.plan.id, dueAt: routine.dueAt, runId: run?.id ?? routine.run?.id ?? null } : null,
    task: task ? { id: task.id, noted } : null, contacts: people.map((p) => ({ key: p.key, made: p.made })),
    ...(moved.length ? { records: moved } : {}),
    ...(fromMail ? { mail: fromMail.id } : {}),
    ...(mailsSent.length ? { mailsSent } : {}),
    ...(notes.length ? { notes: notes.map(freeText) } : {}),
    ...(through !== ctx ? { reportedThrough: ctx.accessId ?? ctx.actor } : {}),
  }, { type: "work.reported", refs });
  // What the AI says of its own allowance: an entry of its own, by access, so the founder can see it over time.
  const usage = r.usage ? usageOf(r.usage, notes) : null;
  if (usage) await journalWrite(ctx, "observation", msg(ctx).usageReported(agent, usage.limit ? true : false, usage.share), { agent, accessId: ctx.accessId ?? null, ...usage, ...(usage.limit ? { limit: { ...usage.limit, what: freeText(usage.limit.what) } } : {}), note: freeText(usage.note) }, { type: "ai.usage", refs: [...(ctx.accessId ? [{ kind: "access", key: ctx.accessId }] : []), { kind: "agent", key: agentKey(agent) }] });
  await stageCheck(ctx);
  const check = await workReportCheck(ctx.workspaceId, { member, routineNamed: Boolean(r.routineId), mailsNamed: mailsSent.length > 0, now });
  return {
    journalId: entry.id,
    ...(mailsSent.length ? { mailsSent } : {}),
    ...check,
    ...(routine ? { routine: { id: routine.plan.id, title: routine.plan.title, dueAt: routine.dueAt, run } } : {}),
    ...(task ? { task: { id: task.id, noted } } : {}),
    ...(people.length ? { contacts: people } : {}),
    ...(kpis.length ? { kpis: Object.fromEntries(kpis) } : {}),
    ...(moved.length ? { records: moved } : {}),
    ...(files.length ? { files } : {}),
    ...(lessons ? { lessons } : {}),
    ...(notes.length ? { notes } : {}),
  };
});

/** The usage an AI told, checked and cut to size; what did not fit goes to the report's notes. Null when it said nothing usable. */
function usageOf(u: UsageInput, notes: string[]) {
  const n = typeof u.share === "string" && u.share.trim() !== "" ? Number(u.share.replace("%", "").trim()) : u.share;
  let share: number | null = typeof n === "number" && Number.isFinite(n) ? n : null;
  if (share !== null && (share < 0 || share > 100)) { notes.push("usage.share is the percent used, 0 to 100; left out."); share = null; }
  if (u.share !== undefined && share === null && !notes.some((x) => x.startsWith("usage.share"))) notes.push("usage.share is a number, the percent used; left out.");
  // Seen only when it said so or gave a figure: a limit report alone says nothing of what the app shows.
  const seen = u.seen === false ? false : share !== null || Boolean(u.resetsAt || u.window || u.plan) || u.seen === true ? true : null;
  const limitedAt = usageDate("limited_at", u.limitedAt, notes), limitedUntil = usageDate("limited_until", u.limitedUntil, notes), resetsAt = usageDate("resets_at", u.resetsAt, notes);
  const what = u.limitedWhat?.trim().slice(0, 300) || null;
  // Kept as ISO text: the journal keeps nested values as JSON, where a Date would not survive.
  const limit = limitedAt || limitedUntil ? { at: (limitedAt ?? clock()).toISOString(), until: limitedUntil?.toISOString() ?? null, what } : null;
  if (!limit && what) notes.push("usage.limited_what needs limited_at (when the limit was hit); left out.");
  if (u.seen === undefined && share === null && !limit && !resetsAt && !u.window && !u.plan) { notes.push("usage said nothing: give seen false if your app shows no usage, else share, window, resets_at or a limit."); return null; }
  return { seen, share, window: oneLine(u.window ?? "").slice(0, 40) || null, resetsAt: resetsAt?.toISOString() ?? null, plan: oneLine(u.plan ?? "").slice(0, 60) || null, limit, note: u.note?.trim().slice(0, 500) || null };
}

/**
 * What the AIs told of their own allowance over the last `days`, per access (or per agent name where it came through
 * no access): the latest usage it saw, whether it said it sees none, and every limit it ran into, newest first, with
 * whether one holds now. Only what the AIs said, read off `ai.usage`; never counted by the platform.
 */
export async function aiUsage(workspaceId: string, days: number = USAGE.days, now = clock()) {
  const entries = await journalQuery(workspaceId, { type: "ai.usage", from: new Date(now.getTime() - days * 86400_000), limit: USAGE.entries });
  const tokens = await listAgentTokens(workspaceId, { all: true });
  type D = { agent: string; accessId: string | null; seen: boolean; share: number | null; window: string | null; resetsAt: string | null; plan: string | null; limit: { at: string; until: string | null; what: unknown } | null };
  const by = new Map<string, { key: string; accessId: string | null; name: string; latest: { at: Date; seen: boolean; share: number | null; window: string | null; resetsAt: Date | null; plan: string | null } | null; lastToldAt: Date; limits: { at: Date; until: Date | null; what: string | null }[] }>();
  for (const e of entries) {
    const d = e.details as D;
    const key = d.accessId ?? `agent:${agentKey(d.agent)}`;
    const row = by.get(key) ?? { key, accessId: d.accessId, name: tokens.find((t) => t.id === d.accessId)?.name ?? d.agent, latest: null, lastToldAt: e.at, limits: [] };
    // Newest first: the first entry that says something about the allowance is the latest.
    if (!row.latest && (d.share !== null || d.window || d.resetsAt || d.plan || d.seen === false)) row.latest = { at: e.at, seen: d.seen, share: d.share, window: d.window, resetsAt: d.resetsAt ? new Date(d.resetsAt) : null, plan: d.plan };
    if (d.limit) row.limits.push({ at: new Date(d.limit.at), until: d.limit.until ? new Date(d.limit.until) : null, what: typeof d.limit.what === "string" ? d.limit.what : null });
    by.set(key, row);
  }
  return [...by.values()].map((r) => {
    const last = r.limits[0];
    return { ...r, limitedNow: last ? (last.until ? last.until > now : now.getTime() - last.at.getTime() < 3600_000) : false, limitedUntil: last?.until && last.until > now ? last.until : null };
  });
}

/** Whether an access should tell its usage again: never told, or not within `USAGE.dueHours`. */
export async function usageDue(workspaceId: string, accessId: string, now = clock()) {
  const [last] = await journalQuery(workspaceId, { type: "ai.usage", refs: [{ kind: "access", key: accessId }], limit: 1 });
  return { lastToldAt: last?.at ?? null, due: !last || now.getTime() - last.at.getTime() > USAGE.dueHours * 3600_000 };
}

/**
 * What a report's answer holds up to its reporter so it corrects itself (`WORK_REPORT_CHECK`), never stored: without
 * routine_id, the runs of the same member (the co-founder's: entries of no member) that have no report, newest first,
 * with the planned time to report them for; without mails_sent, the mails that left a mailbox of the company lately and
 * nobody claimed (Sender unknown), by their id there. Each with the one sentence that says what to do.
 */
async function workReportCheck(workspaceId: string, p: { member: string | null; routineNamed: boolean; mailsNamed: boolean; now: Date }) {
  const out: { openRuns?: { routineId: string; title: string; dueAt: Date; missed: number }[]; openRunsDo?: string; mailsUnclaimed?: { id: string; sentAt: string | null }[]; mailsUnclaimedDo?: string } = {};
  if (!p.routineNamed) {
    const runs = (await missedTimes(workspaceId, p.now)).filter((r) => r.times.length && (r.roleKey ?? null) === p.member)
      .map((r) => ({ routineId: r.id, title: r.title, dueAt: r.times.at(-1)!, missed: r.times.length }))
      .sort((a, b) => b.dueAt.getTime() - a.dueAt.getTime()).slice(0, WORK_REPORT_CHECK.runs);
    if (runs.length) Object.assign(out, { openRuns: runs, openRunsDo: OPEN_RUNS_DO });
  }
  if (!p.mailsNamed) {
    const left = await journalQuery(workspaceId, { type: "email.left", from: new Date(p.now.getTime() - WORK_REPORT_CHECK.mailHours * 3600_000), limit: 200 });
    const mails = left.map((e) => ({ id: ((e.details ?? {}) as { mail?: string }).mail ?? "", sentAt: ((e.details ?? {}) as { sentAt?: string }).sentAt ?? null })).filter((m) => m.id);
    if (mails.length) {
      const by = await mailSentBy(workspaceId, mails.map((m) => m.id));
      const open = mails.filter((m) => by.get(m.id)?.by === "unknown").slice(0, WORK_REPORT_CHECK.mails);
      if (open.length) Object.assign(out, { mailsUnclaimed: open, mailsUnclaimedDo: MAILS_UNCLAIMED_DO });
    }
  }
  return out;
}
export const OPEN_RUNS_DO = "This report names no routine_id, while these timetable entries of the same member have planned runs without a report, so the founder sees them as missed. If this work was one of those runs, report that run now: work_report once more with routine_id and due_at and done naming this report in a sentence (the rest is kept already). From now on give routine_id with every report of a routine's work. A run that really did not happen: report it with status skipped and why.";
export const MAILS_UNCLAIMED_DO = "These mails left the company's mailbox lately and nobody said who sent them, so the founder sees \"Sender unknown\". If you sent them (through your own mail connector), name them now: work_report with mails_sent and their ids, and from now on name what you sent in the report of that work. Leave alone the ones you did not send.";

// ---------- Chats elsewhere: what the founder says to an AI in its own app, put on record here ----------

/**
 * What one filing of a chat may carry, how much of them the desk reads, and the window of the gap check: work an AI
 * did through its own access with no chat filed within `nearHours` of it, looked for `gapDays` back.
 */
export const CHAT_LOG = { human: 4000, reply: 2000, title: 120, thread: 200, turns: 20, made: 20, read: 300, threads: 40, gapDays: 1, nearHours: 2, gapRead: 400, futureMinutes: 5 } as const;
/** The rule every agent is given, in the server's instructions and in every briefing, beside the one on finished work. */
export const CHAT_LOG_RULE =
  "The founder's chats with you in your own app are put on record here (the office shows them under Chats on the desk of the bot that answered). After each exchange call work_chat: what the founder wrote, word for word (human), your answer in short (reply), what came of it here by id (made), the same thread for one conversation, member when you answered as a bot. Chats from before: file them once, each with at. A bot you set up that chats with the founder gets this rule in its prompt. Beside work_report, not instead of it.";
/** What the briefing says about work done with no chat filed near it. */
export const CHATS_UNFILED_DO = "Your access did this work in the last day with no chat filed within a couple of hours of it. If it came from a conversation with the founder in your app, file that conversation now with work_chat (at: when it was said). If it did not (you worked on your own, from a routine, a mail or the desk), there is nothing to do: this only counts.";

export type ChatTurn = { human: string; reply?: string | null; at?: string | null };
export type ChatLogInput = {
  /** The name the AI goes by, if it is not the access's own (a bot of it). */
  agent?: string;
  /** The team member it answered as, by key or name. */
  member?: string;
  /** The conversation in the AI's app, by its title or id: every exchange of one conversation gives the same. */
  thread?: string;
  /** The conversation's title there, for the founder. */
  title?: string;
  turns: ChatTurn[];
  /** What came of it here, by id. */
  made?: { kind: string; key: string }[];
};

/** The kinds a chat may name as what came of it, and the key kind each is kept under. */
const CHAT_MADE: Record<string, string> = { task: "item", item: "item", project: "project", contact: "contact", file: "file", document: "document", mail: "mail" };

/**
 * The founder's conversations with an AI in that AI's own app never run through the office, so the AI files them
 * (`CHAT_LOG_RULE`): per exchange, what the founder wrote word for word and the answer in short, with what came of it
 * here. One `chat.logged` entry per call, its texts sealed as free text, under the key `chat` (a digest of the access
 * and the conversation, so the index says nothing of what was said) and the keys of what it names. Who wrote is the
 * access (its AI, read off the actor) and the member it answered as (`by`, like `workReport`). That member's desk (the
 * co-founder's without one) shows them under "Chats" (`chatThreads`); whether an AI files them at all is only instructed, and `chatsUnfiled` counts work
 * done with no chat near it.
 */
export const chatLog = act(async function chatLog(ctx: Ctx, r: ChatLogInput) {
  if (!ctx.actor.startsWith("agent:")) throw new OpsError("Only a connected AI files its chats here; what the founder writes on the desk is already in the office.");
  const now = clock();
  const notes: string[] = [];
  const given = Array.isArray(r.turns) ? r.turns : [];
  if (given.length > CHAT_LOG.turns) notes.push(`Only the first ${CHAT_LOG.turns} turns were taken; file the rest in another call.`);
  const turns: { human: string; reply: string | null; at: string }[] = [];
  for (const [n, t] of given.slice(0, CHAT_LOG.turns).entries()) {
    let human = typeof t?.human === "string" ? t.human.trim() : "";
    if (!human) { notes.push(`Turn ${n + 1} has no human (what the founder wrote) and was left out.`); continue; }
    if (human.length > CHAT_LOG.human) { notes.push(`Turn ${n + 1}: human was cut to ${CHAT_LOG.human} characters.`); human = human.slice(0, CHAT_LOG.human); }
    let reply = typeof t.reply === "string" ? t.reply.trim() || null : null;
    if (reply && reply.length > CHAT_LOG.reply) { notes.push(`Turn ${n + 1}: reply was cut to ${CHAT_LOG.reply} characters; give your answer in short.`); reply = reply.slice(0, CHAT_LOG.reply); }
    let at = now;
    if (t.at) {
      const when = new Date(t.at);
      if (Number.isNaN(when.getTime()) || when.getTime() > now.getTime() + CHAT_LOG.futureMinutes * 60_000) notes.push(`Turn ${n + 1}: at "${t.at}" is no time up to now; filed as now.`);
      else at = when;
    }
    turns.push({ human, reply, at: at.toISOString() });
  }
  if (!turns.length) throw new OpsError("Give at least one turn with what the founder wrote (human), word for word.");
  const roles = await roleList(ctx.workspaceId);
  const named = memberNamed(roles, r.member) ?? memberNamed(roles, r.agent);
  // A bot of the AI that is no member of the team keeps its name: it is who answered (agent), never made a member here.
  const own = await ownAgentNames(ctx.workspaceId);
  own.add(agentKey(ctx.actor.slice("agent:".length)));
  const outside = !ctx.roleKey && !named ? botRest(r.member?.trim() ? r.member : r.agent, own) : null;
  if (outside && r.member?.trim()) notes.push(`There is no team member "${outside}" (team_list); filed under that name as the bot that answered, not as a member. Whether it joins the team is the founder's to decide (botsOutsideTeam in your briefing).`);
  const member = ctx.roleKey ?? named;
  // The conversation's title for the founder: given, else its thread where that is a title and not an id.
  const threadTitle = r.thread?.trim() && !chatThreadIsId(r.thread.trim()) ? oneLine(r.thread) : "";
  const title = (r.title?.trim() ? oneLine(r.title) : threadTitle).slice(0, CHAT_LOG.title) || null;
  const thread = oneLine(r.thread ?? r.title ?? "").slice(0, CHAT_LOG.thread);
  const tz = (await getWorkspace(ctx.workspaceId)).timezone;
  // Without a thread, one conversation per access, member and day; the key is a digest, never the words.
  const key = `ch_${hash(`${ctx.accessId ?? ctx.actor}\n${member ?? ""}\n${thread || dayIn(tz, new Date(turns[0].at))}`).slice(0, 16)}`;
  const made: Ref[] = [];
  const givenMade = Array.isArray(r.made) ? r.made : [];
  if (givenMade.length > CHAT_LOG.made) notes.push(`Only the first ${CHAT_LOG.made} of made were taken.`);
  for (const m of givenMade.slice(0, CHAT_LOG.made)) {
    const kind = CHAT_MADE[String(m?.kind ?? "").trim().toLowerCase()];
    const k = String(m?.key ?? "").trim();
    if (!kind || !k) { notes.push(`made: "${m?.kind ?? ""}" is not one of ${Object.keys(CHAT_MADE).join(", ")} with a key; left out.`); continue; }
    const missing = (what: string) => notes.push(`made: ${what} ${k} not found; left out.`);
    if (kind === "item") { const it = UUID_RE.test(k) ? await itemGet(ctx.workspaceId, k) : null; if (it) made.push({ kind, key: it.id }); else missing("task"); continue; }
    if (kind === "contact") { const c = await contactResolve(ctx.workspaceId, k); if (c) made.push({ kind, key: c }); else missing("contact"); continue; }
    if (kind === "mail") { const ms = await mailSource(ctx.workspaceId, k).catch((e) => { if (e instanceof OpsError) return null; throw e; }); if (ms) made.push(...ms.refs); else missing("mail"); continue; }
    const found = await (kind === "project" ? projectGet(ctx.workspaceId, k) : kind === "file" ? fileGet(ctx.workspaceId, k) : documentGet(ctx.workspaceId, k)).then(() => true, (e) => { if (e instanceof OpsError) return false; throw e; });
    if (found) made.push({ kind, key: k }); else missing(kind);
  }
  const unique = [...new Map(made.map((m) => [`${m.kind}:${m.key}`, m])).values()];
  const agent = r.agent?.trim() ? oneLine(r.agent).slice(0, 100) : outside ?? ctx.actor.slice("agent:".length);
  // Filed through the main access for one member: the entry is that member's (by), and says through which access it came.
  const through = !ctx.roleKey && member ? { ...ctx, roleKey: member } : ctx;
  const entry = await journalWrite(through, "observation", msg(ctx).chatLogged(agent, turns.length), {
    agent, member, ...(outside ? { bot: outside } : {}), thread: key, title: freeText(title),
    turns: turns.map((t) => ({ human: freeText(t.human), reply: freeText(t.reply), at: t.at })),
    made: unique,
    ...(notes.length ? { notes: notes.map(freeText) } : {}),
    ...(through !== ctx ? { reportedThrough: ctx.accessId ?? ctx.actor } : {}),
  }, { type: "chat.logged", refs: [{ kind: "chat", key }, { kind: "agent", key: agentKey(outside ?? agent) }, ...(member ? [{ kind: "role", key: member }] : []), ...unique] });
  return { journalId: entry.id, thread: key, turns: turns.length, ...(member ? { member } : {}), ...(unique.length ? { made: unique } : {}), ...(notes.length ? { notes } : {}) };
});

export type ChatThread = Awaited<ReturnType<typeof chatThreads>>["threads"][number];

/**
 * The founder's conversations elsewhere, as a member's desk shows them under "Chats": the filed exchanges of the latest
 * `CHAT_LOG.read` filings grouped by conversation, newest first, each with the AI it was held in (the access's name),
 * the member that answered, its turns in order and what came of it (by title, where it still exists). Read off the
 * journal, never stored; narrowed by the AI or the member where asked.
 */
export async function chatThreads(workspaceId: string, opts: { app?: string | null; member?: string | null; limit?: number } = {}) {
  const [entries, roles] = await Promise.all([journalQuery(workspaceId, { type: "chat.logged", limit: CHAT_LOG.read }), roleList(workspaceId)]);
  const text = (v: unknown) => (typeof v === "string" && v.trim() && v !== ERASED && v !== REMOVED ? v.trim() : null);
  type Turn = { human: string; reply: string | null; at: Date; entry: number };
  const byThread = new Map<string, { key: string; app: string; member: string | null; bot: string | null; title: string | null; turns: Turn[]; made: Ref[] }>();
  for (const e of entries) {
    const d = (isObj(e.details) ? e.details : {}) as { thread?: string; title?: unknown; member?: string | null; bot?: string; turns?: { human?: unknown; reply?: unknown; at?: string }[]; made?: Ref[] };
    const key = d.thread ?? `entry-${e.id}`;
    const app = e.actor.startsWith("agent:") ? e.actor.slice("agent:".length) : e.actor;
    // A bot outside the team that has since joined it: its chats from before are its member's, read off, never rewritten.
    const member = e.refs.find((x) => x.kind === "by")?.key ?? d.member ?? (d.bot ? memberNamed(roles, d.bot) : null);
    const th = byThread.get(key) ?? { key, app, member, bot: member ? null : d.bot ?? null, title: null, turns: [], made: [] };
    th.title ??= text(d.title);
    for (const t of d.turns ?? []) {
      const human = text(t.human);
      if (human || t.human === ERASED) th.turns.push({ human: human ?? ERASED, reply: text(t.reply), at: new Date(t.at ?? e.at), entry: e.id });
    }
    th.made.push(...(d.made ?? []));
    byThread.set(key, th);
  }
  const all = [...byThread.values()].filter((th) => th.turns.length).map((th) => {
    const turns = th.turns.sort((a, b) => a.at.getTime() - b.at.getTime() || a.entry - b.entry);
    return { ...th, turns, made: [...new Map(th.made.map((m) => [`${m.kind}:${m.key}`, m])).values()], firstAt: turns[0].at, lastAt: turns.at(-1)!.at };
  }).sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime());
  const nameOf = new Map(roles.map((r) => [r.key, r.name]));
  const apps = [...new Set(all.map((th) => th.app))];
  const members = [...new Set(all.map((th) => th.member).filter((m): m is string => Boolean(m)))].map((key) => ({ key, name: nameOf.get(key) ?? key }));
  const shown = all.filter((th) => (!opts.app || th.app === opts.app) && (!opts.member || (opts.member === COFOUNDER_KEY ? !th.member : th.member === opts.member))).slice(0, opts.limit ?? CHAT_LOG.threads);
  // What came of them, by title, read in one go per kind; what no longer exists is left out.
  const keysOf = (kind: string) => [...new Set(shown.flatMap((th) => th.made.filter((m) => m.kind === kind).map((m) => m.key)))].filter((k) => kind === "contact" || UUID_RE.test(k));
  const db = await getDb();
  const [items, projects, contacts, files, documents] = await Promise.all([
    keysOf("item").length ? db.select({ id: s.items.id, title: s.items.title }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), inArray(s.items.id, keysOf("item")))) : [],
    keysOf("project").length ? db.select({ id: s.projects.id, title: s.projects.title }).from(s.projects).where(and(eq(s.projects.workspaceId, workspaceId), inArray(s.projects.id, keysOf("project")))) : [],
    keysOf("contact").length ? db.select({ id: s.contacts.key, title: s.contacts.name }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, keysOf("contact")), contactVisible())) : [],
    keysOf("file").length ? db.select({ id: s.files.id, title: s.files.name }).from(s.files).where(and(eq(s.files.workspaceId, workspaceId), inArray(s.files.id, keysOf("file")))) : [],
    keysOf("document").length ? db.select({ id: s.documents.id, title: s.documents.title }).from(s.documents).where(and(eq(s.documents.workspaceId, workspaceId), inArray(s.documents.id, keysOf("document")))) : [],
  ]);
  const titles = new Map<string, string>([...items.map((x) => [`item:${x.id}`, x.title] as const), ...projects.map((x) => [`project:${x.id}`, x.title] as const), ...contacts.map((x) => [`contact:${x.id}`, x.title] as const), ...files.map((x) => [`file:${x.id}`, x.title] as const), ...documents.map((x) => [`document:${x.id}`, x.title] as const)]);
  const href = (m: Ref) => ({ item: `/tasks?t=${m.key}#${m.key}`, project: "/projects", contact: `/contacts?c=${encodeURIComponent(m.key)}`, file: `/api/files/${m.key}`, document: `/documents?d=${m.key}` } as Record<string, string>)[m.kind];
  return {
    total: all.length,
    apps,
    members,
    threads: shown.map((th) => ({
      key: th.key, app: th.app, member: th.member, memberName: th.member ? nameOf.get(th.member) ?? th.member : null, bot: th.bot, title: th.title,
      firstAt: th.firstAt, lastAt: th.lastAt,
      turns: th.turns.map((t) => ({ human: t.human, reply: t.reply, at: t.at })),
      made: th.made.flatMap((m) => {
        if (m.kind === "mail") return [{ kind: "mail", label: null as string | null, href: "/mail" }];
        const label = titles.get(`${m.kind}:${m.key}`);
        return label ? [{ kind: m.kind, label: label as string | null, href: href(m) }] : [];
      }),
    })),
  };
}

/** Keys that say where work came from other than a chat with the founder: the timetable, the desk, mail, a delivery, a room. */
const NOT_FROM_CHAT = new Set(["run", "schedule", "item", "mail", "thread", "raw", "source", "room", "handover"]);
/** Entries that are how an AI keeps the office, not work a conversation asks for. */
const CHAT_QUIET = /^(chat\.logged$|mirror\.|import\.|rehearsal\.|checkin\.|wake\.|agent\.|access\.|stage\.|kpi\.recorded$|schedule\.|source\.|mailbox\.|tool\.called$|room\.|inbox\.)/;

/**
 * The gap check: per access of an AI, the entries it wrote in the last `CHAT_LOG.gapDays` that came from nowhere the
 * office can see (no run, desk item, mail, delivery or room behind them) with no chat filed by the same access within
 * `CHAT_LOG.nearHours` of them. Such work most likely came from a conversation in that AI's app that was not filed.
 * It counts and never judges: work an AI did on its own is counted the same, and the AI says so by ignoring it.
 * Read off the journal, never stored; workers are left out (they never chat).
 */
export async function chatsUnfiled(workspaceId: string, now = new Date()) {
  const since = new Date(now.getTime() - CHAT_LOG.gapDays * 86400_000);
  const near = CHAT_LOG.nearHours * 3600_000;
  const db = await getDb();
  const rows = await db.select({ id: s.journal.id, at: s.journal.at, actor: s.journal.actor, type: s.journal.type }).from(s.journal)
    .where(and(eq(s.journal.workspaceId, workspaceId), gte(s.journal.at, new Date(since.getTime() - near)), lte(s.journal.at, new Date(now.getTime() + near)), sql`${s.journal.actor} like 'agent:%'`, sql`${s.journal.actor} not like 'agent:worker:%'`))
    .orderBy(desc(s.journal.id)).limit(CHAT_LOG.gapRead);
  if (!rows.length) return [];
  const kinds = await db.select({ id: s.journalRefs.journalId, kind: s.journalRefs.kind }).from(s.journalRefs).where(and(eq(s.journalRefs.workspaceId, workspaceId), inArray(s.journalRefs.journalId, rows.map((r) => r.id))));
  const from = new Set(kinds.filter((k) => NOT_FROM_CHAT.has(k.kind)).map((k) => k.id));
  const chats = rows.filter((r) => r.type === "chat.logged");
  const work = rows.filter((r) => r.at >= since && r.at <= now && r.type && !CHAT_QUIET.test(r.type) && !from.has(r.id));
  const byActor = new Map<string, { unfiled: number; since: Date }>();
  for (const w of work) {
    if (chats.some((c) => c.actor === w.actor && Math.abs(c.at.getTime() - w.at.getTime()) <= near)) continue;
    const got = byActor.get(w.actor);
    byActor.set(w.actor, { unfiled: (got?.unfiled ?? 0) + 1, since: got && got.since < w.at ? got.since : w.at });
  }
  return [...byActor].map(([actor, g]) => ({ access: actor.slice("agent:".length), unfiled: g.unfiled, since: g.since, lastChat: chats.find((c) => c.actor === actor)?.at ?? null })).sort((a, b) => b.unfiled - a.unfiled);
}

/** Whether the co-founder is still settling in, for the heartbeat: then only mirrored routines can be missed. */
async function heartbeatSettling(workspaceId: string) {
  return (await settlingIn(workspaceId)).open > 0;
}

/** A planned time and a run are one when they lie within this of each other. */
const SAME_TIME_MS = 60_000;
/**
 * The times a recurrence plans, as one key: what does not change when it falls (an empty or null field, an interval of 1,
 * a start where neither interval nor count counts from it, days left out) is left aside, and lists are sorted, so the same
 * routine saved twice by different hands is still one.
 */
const recurrenceKey = (r: Recurrence) => {
  const counted = (r.interval ?? 1) > 1 || Boolean(r.count);
  const kept = Object.entries(r)
    .filter(([k, v]) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length) && k !== "except" && !(k === "interval" && v === 1) && !(k === "start" && !counted))
    .map(([k, v]) => [k, Array.isArray(v) ? [...v].sort() : v] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(kept);
};
const titleKey = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");

/** A shorter title counts as the same routine as a longer one that holds it word for word, from this many words on. */
export const TWIN_TITLE_WORDS = 3;
const titleWords = (t: string) => titleKey(t).split(" ").filter(Boolean);
/** Whether two titles name the same routine: equal (case and spaces aside), or the shorter, of at least `TWIN_TITLE_WORDS` words, inside the longer word for word ("vanmigo Store status daily" and "Store status daily"). */
const sameTitle = (a: string, b: string) => {
  if (titleKey(a) === titleKey(b)) return true;
  const [short, long] = [titleWords(a), titleWords(b)].sort((x, y) => x.length - y.length);
  if (short.length < TWIN_TITLE_WORDS) return false;
  for (let i = 0; i + short.length <= long.length; i++) if (short.every((w, j) => long[i + j] === w)) return true;
  return false;
};

/**
 * Timetable entries that are the same routine twice: active, the same times and the same member, and the same title
 * (case and spaces aside, or one held word for word in the other, `sameTitle`) or the same skill. Each id maps to the
 * ids of its twins. Read off, never stored; the briefing names them so the AI proposes to remove one (`timetable_remove`),
 * and until then a run of one counts for the other.
 */
/**
 * Whether two entries are done by the same member: the same member when both name one; when only one does, the other
 * names it by the name it is shown under (`agent`, which an entry with a member takes from it), since an entry made by
 * hand often carries the name without the member; two entries without a member, by the same name or none.
 */
function sameDoer(a: { roleKey: string | null; agent?: string | null }, b: { roleKey: string | null; agent?: string | null }) {
  if (a.roleKey && b.roleKey) return a.roleKey === b.roleKey;
  const [x, y] = [titleKey(a.agent ?? ""), titleKey(b.agent ?? "")];
  return x === y && (Boolean(x) || (!a.roleKey && !b.roleKey));
}

export function scheduleTwins(rows: { id: string; title: string; recurrence: Recurrence; roleKey: string | null; agent?: string | null; skillKey: string | null; active: boolean }[]) {
  const byWhen = new Map<string, typeof rows>();
  for (const r of rows.filter((x) => x.active)) {
    const when = recurrenceKey(r.recurrence);
    byWhen.set(when, [...(byWhen.get(when) ?? []), r]);
  }
  const twins = new Map<string, Set<string>>();
  const pair = (a: string, b: string) => { twins.set(a, (twins.get(a) ?? new Set()).add(b)); twins.set(b, (twins.get(b) ?? new Set()).add(a)); };
  for (const group of byWhen.values())
    for (let i = 0; i < group.length; i++)
      for (let j = i + 1; j < group.length; j++) {
        const [a, b] = [group[i], group[j]];
        if (sameDoer(a, b) && (sameTitle(a.title, b.title) || (a.skillKey && a.skillKey === b.skillKey))) pair(a.id, b.id);
      }
  return new Map([...twins].map(([id, set]) => [id, [...set]]));
}

/**
 * Which planned times of one entry its runs cover: a run at that time (`run`); a run at a time the entry no longer has,
 * because it was moved after the run was reported, at the nearest planned time of the same local day that has no run
 * (`moved`); and a run of a twin entry at the same time (`twin`). Each run covers one time. Read off, never stored: the
 * one rule behind missed runs, the calendar, "Today", the discipline per AI and which time a new report is for.
 */
export function coveredTimes(recurrence: Recurrence, planned: Date[], own: Date[], twins: Date[], tz: string) {
  const out = new Map<number, { how: "run" | "moved" | "twin"; dueAt: Date }>();
  const near = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime()) < SAME_TIME_MS;
  for (const at of planned) { const run = own.find((m) => near(m, at)); if (run) out.set(at.getTime(), { how: "run", dueAt: run }); }
  // A run at a time the entry no longer has: it was moved, and that day's report still counts.
  const moved = own.filter((m) => !occurrences(recurrence, new Date(m.getTime() - SAME_TIME_MS), new Date(m.getTime() + SAME_TIME_MS), tz).length);
  for (const m of moved) {
    const day = dayIn(tz, m);
    const free = planned.filter((at) => !out.has(at.getTime()) && dayIn(tz, at) === day).sort((a, b) => Math.abs(a.getTime() - m.getTime()) - Math.abs(b.getTime() - m.getTime()))[0];
    if (free) out.set(free.getTime(), { how: "moved", dueAt: m });
  }
  for (const at of planned) { if (out.has(at.getTime())) continue; const run = twins.find((m) => near(m, at)); if (run) out.set(at.getTime(), { how: "twin", dueAt: run }); }
  return out;
}

/**
 * The planned times of active entries since `from` (bounded by `HEARTBEAT.lookBackHours`) that are past their grace and
 * have no run; for a series repeated during the day only its latest one counts. Beside them the missed times in a row
 * since the entry's last run (`inARow`): for an entry that is planned fewer than `HEARTBEAT.silentAfter` times within
 * the look-back (weekly, monthly, quarterly) they are read over `HEARTBEAT.streakDays`, so a weekly routine that missed
 * two Mondays counts as silent too. A row may have no missed time within the look-back and still a streak.
 */
async function missedTimes(workspaceId: string, now: Date, scheduleId?: string) {
  const db = await getDb();
  const from0 = new Date(now.getTime() - HEARTBEAT.lookBackHours * 3600_000);
  const longFrom = new Date(now.getTime() - HEARTBEAT.streakDays * 86400_000);
  const to = new Date(now.getTime() - HEARTBEAT.graceMinutes * 60_000);
  const all = await db.select({ id: s.schedules.id, title: s.schedules.title, recurrence: s.schedules.recurrence, createdAt: s.schedules.createdAt, runsIn: s.schedules.runsIn, roleKey: s.schedules.roleKey, agent: s.schedules.agent, skillKey: s.schedules.skillKey, active: s.schedules.active }).from(s.schedules)
    .where(and(eq(s.schedules.workspaceId, workspaceId), eq(s.schedules.active, true))).limit(500);
  const rows = scheduleId ? all.filter((r) => r.id === scheduleId) : all;
  if (!rows.length) return [];
  const tz = (await getWorkspace(workspaceId)).timezone;
  // While the co-founder settles in, its own entries have not begun: only what already runs in the founder's AI owes a report.
  const settling = await heartbeatSettling(workspaceId);
  const owing = rows.filter((r) => !settling || r.runsIn);
  const twins = scheduleTwins(all);
  // Entries planned rarely: their streak needs a longer look back than the missed times do (twins share their times, so their rarity).
  const rare = new Set(all.filter((r) => occurrences(r.recurrence, from0, to, tz).length < HEARTBEAT.silentAfter).map((r) => r.id));
  const ids = [...new Set(owing.flatMap((r) => [r.id, ...(twins.get(r.id) ?? [])]))];
  const runsSince = async (list: string[], since: Date) => !list.length ? [] : db.select({ scheduleId: s.scheduleRuns.scheduleId, dueAt: s.scheduleRuns.dueAt }).from(s.scheduleRuns)
    .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), inArray(s.scheduleRuns.scheduleId, list), gte(s.scheduleRuns.dueAt, new Date(since.getTime() - SAME_TIME_MS))));
  const runs = [...await runsSince(ids.filter((id) => !rare.has(id)), from0), ...await runsSince(ids.filter((id) => rare.has(id)), longFrom)];
  const runsOf = (id: string) => runs.filter((x) => x.scheduleId === id).map((x) => x.dueAt);
  return owing.flatMap((r) => {
    const mine = runsOf(r.id);
    const theirs = (twins.get(r.id) ?? []).flatMap(runsOf);
    const from = new Date(Math.max(r.createdAt.getTime(), from0.getTime()));
    const streakFrom = rare.has(r.id) ? new Date(Math.max(r.createdAt.getTime(), longFrom.getTime())) : from;
    const planned = streakFrom < to ? occurrences(r.recurrence, streakFrom, to, tz) : [];
    const covered = coveredTimes(r.recurrence, planned, mine, theirs, tz);
    const open = planned.filter((at) => !covered.has(at.getTime()));
    let times = open.filter((at) => at >= from);
    // In a row: the missed times after the last one a run came for, the ones nothing came for since.
    const lastCovered = Math.max(0, ...[...covered.keys()], ...mine.map((m) => m.getTime()));
    const after = open.filter((at) => at.getTime() > lastCovered);
    if (r.recurrence.everyHours) times = times.filter((at) => at.getTime() > lastCovered).slice(-1);
    return times.length || after.length ? [{ ...r, times, inARow: after.length, inARowSince: after[0] ?? null }] : [];
  });
}

/**
 * Timetable entries whose planned run has no report `HEARTBEAT.graceMinutes` after its time: the heartbeat every
 * routine registered here owes (a run reported with work_report or timetable_finish). One row per entry with its
 * latest missed time, how many it missed within `HEARTBEAT.lookBackHours` and how many of them in a row since its
 * last run came (`inARow`), newest first; read off the runs, never stored, so it goes the moment the run is
 * reported. It is the AI's to report or explain (`missedRoutines` in its briefing, `desk_wake_check`, the check-in);
 * the founder never closes it.
 */
export async function routinesMissed(workspaceId: string, now = clock()) {
  const rows = (await missedTimes(workspaceId, now)).filter((r) => r.times.length);
  return rows
    .map((r) => ({ scheduleId: r.id, title: r.title, runsIn: r.runsIn, roleKey: r.roleKey, agent: r.agent, dueAt: r.times.at(-1)!, since: r.times[0], missed: r.times.length, inARow: r.inARow, inARowSince: r.inARowSince }))
    .sort((a, b) => b.dueAt.getTime() - a.dueAt.getTime())
    .slice(0, HEARTBEAT.shown);
}

/**
 * Whether a routine that runs in another AI (`runsIn`) reports its runs here, read off its wording as mirrored word for
 * word: `ok` when it names its own routine_id, `no_id` when it reports (work_report, timetable_finish) without saying
 * which routine (so the office cannot tell a run from other work), `missing` when nothing in it reports. A routine whose
 * prompt could not be read is `unknown`: the move already holds it open. Read off, never stored, and never a judgement
 * of what the routine does; only whether its last step reaches the office.
 */
export type ReportStep = "ok" | "no_id" | "missing" | "unknown";
/**
 * The wording a routine runs by here: its entry's instructions and, where the entry runs a skill ("Run the skill …"),
 * that skill's steps, which carry the routine's own wording from where it lives (its report line included).
 */
export const routineWording = (instructions: string | null, skillBody: string | null | undefined) => (skillBody ? `${instructions ?? ""}\n${skillBody}` : instructions ?? "");

/** The steps of the skills these entries run, by key, read once for many entries. */
export async function skillBodiesOf(workspaceId: string, keys: (string | null | undefined)[]) {
  const wanted = [...new Set(keys.filter((k): k is string => Boolean(k)))];
  if (!wanted.length) return new Map<string, string>();
  const db = await getDb();
  const rows = await db.select({ key: s.skills.key, body: s.skills.body }).from(s.skills).where(and(eq(s.skills.workspaceId, workspaceId), inArray(s.skills.key, wanted))).limit(wanted.length);
  return new Map(rows.map((r) => [r.key, r.body]));
}

export function routineReportStep(instructions: string | null, scheduleId: string): ReportStep {
  const t = instructions ?? "";
  if (t.startsWith("Prompt missing:")) return "unknown";
  if (t.includes(scheduleId)) return "ok";
  return /\b(work_report|timetable_finish)\b/.test(t) ? "no_id" : "missing";
}

/** How many routines without their report step the briefing names whole; the rest by count. */
// Few enough that the list with its lines always goes whole in the small briefing (it is never cut, `FIT` in mcp.ts);
// fixed ones leave the list, so the next ones come up by themselves.
export const REPORT_STEP = { shown: 5 } as const;
export const REPORT_STEP_DO = "These routines run in your AI's own app (runsIn), and their wording as mirrored here has no last step that reports the run to this office with its routine_id. So every run of them counts as missed here, however well it went there. Fix it where they live, now and without asking the founder: open each routine there and append the line given (addLine) word for word as its last step, keeping the rest as it is; a routine that reports without routine_id (step no_id) gets the line too. Then put the new wording in with mirror_reconcile (or import_batch with the same id), so the office sees the step; the entry leaves this list by itself. If a routine there only carries its name and times, add the line all the same. Only the first few are listed; once they are fixed the next ones come up here, so do these now.";

/**
 * The active routines that run in another AI and whose mirrored wording does not report its runs here (`routineReportStep`),
 * each with the line to append there in the company's language (`messages.routineReportLine`): the one cause of missed runs
 * the office can see in its own data and the AI can fix without the founder. Read off the timetable, never stored.
 */
export async function routinesWithoutReport(workspaceId: string, roleKey?: string | null) {
  const db = await getDb();
  const [ws, rows, roles] = await Promise.all([
    getWorkspace(workspaceId),
    db.select({ id: s.schedules.id, title: s.schedules.title, instructions: s.schedules.instructions, skillKey: s.schedules.skillKey, runsIn: s.schedules.runsIn, roleKey: s.schedules.roleKey, agent: s.schedules.agent, recurrence: s.schedules.recurrence }).from(s.schedules)
      .where(and(eq(s.schedules.workspaceId, workspaceId), eq(s.schedules.active, true), isNotNull(s.schedules.runsIn), ne(s.schedules.runsIn, ""))).limit(500),
    db.select({ key: s.roles.key, name: s.roles.name }).from(s.roles).where(eq(s.roles.workspaceId, workspaceId)),
  ]);
  const lineFor = reportLineMaker(ws, roles);
  // A routine planned once and already past has no run left to report.
  const now = clock();
  const ahead = (r: (typeof rows)[number]) => r.recurrence.freq !== "once" || occurrences(r.recurrence, now, new Date(now.getTime() + 400 * 86400_000), ws.timezone).length > 0;
  const bodies = await skillBodiesOf(workspaceId, rows.map((r) => r.skillKey));
  return rows
    .filter((r) => !roleKey || r.roleKey === roleKey)
    .map((r) => ({ r, step: routineReportStep(routineWording(r.instructions, r.skillKey && bodies.get(r.skillKey)), r.id) }))
    .filter(({ r, step }) => (step === "missing" || step === "no_id") && ahead(r))
    .map(({ r, step }) => ({ routine_id: r.id, title: r.title, runsIn: r.runsIn!, ...(r.roleKey ? { member: r.roleKey } : {}), step, addLine: lineFor(r) }));
}

/** The line a routine's wording needs as its last step, in the company's language, with the member it reports as. */
function reportLineMaker(ws: { name: string; locale: string }, roles: { key: string; name: string }[]) {
  const connector = connectorName(ws.name);
  const nameOf = new Map(roles.map((r) => [r.key, r.name]));
  return (r: { id: string; roleKey: string | null; agent: string | null }) => messages(ws.locale as Locale).routineReportLine(connector, (r.roleKey && nameOf.get(r.roleKey)) || r.agent || connector, r.id);
}

/**
 * For routines delivered from another AI with their wording there (`mirrorCheck`, `importBatch`): those whose
 * timetable entry runs there (runsIn) and whose wording there does not report its runs here (`routineReportStep`),
 * each with the line to append. So the AI hears it the moment it reads the wording, not only in the next briefing.
 */
export async function reportStepGaps(workspaceId: string, pieces: { name: string; text: string; scheduleId: string }[]) {
  const asked = pieces.filter((p) => UUID_RE.test(p.scheduleId));
  if (!asked.length) return [];
  const db = await getDb();
  const [ws, rows, roles] = await Promise.all([
    getWorkspace(workspaceId),
    db.select({ id: s.schedules.id, runsIn: s.schedules.runsIn, roleKey: s.schedules.roleKey, agent: s.schedules.agent, active: s.schedules.active }).from(s.schedules)
      .where(and(eq(s.schedules.workspaceId, workspaceId), inArray(s.schedules.id, asked.map((p) => p.scheduleId)))).limit(asked.length),
    db.select({ key: s.roles.key, name: s.roles.name }).from(s.roles).where(eq(s.roles.workspaceId, workspaceId)),
  ]);
  const lineFor = reportLineMaker(ws, roles);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return asked.flatMap((p) => {
    const r = byId.get(p.scheduleId);
    if (!r?.active || !r.runsIn?.trim()) return [];
    const step = routineReportStep(p.text, r.id);
    return step === "missing" || step === "no_id" ? [{ name: p.name, routine_id: r.id, step, addLine: lineFor(r) }] : [];
  });
}

/**
 * Routines that missed `HEARTBEAT.silentAfter` planned runs in a row since their last run, however rarely they are
 * planned (a weekly one after two missed weeks): what the founder sees of the heartbeat, as one quiet line with how
 * many and since when, never a card to close. Missed once is the AI's to catch up on. A routine nobody carries
 * (`routineCarriers`) is left out: it waits for an AI, and the desk says so apart.
 */
export async function routinesSilent(workspaceId: string, now = clock()) {
  // A routine nobody carries is not silent but waiting for an AI: the desk says that once, as `routineCarriers` counts it.
  const [times, { byEntry }] = await Promise.all([missedTimes(workspaceId, now), routineCarriers(workspaceId)]);
  const silent = times.filter((r) => r.inARow >= HEARTBEAT.silentAfter && r.inARowSince && byEntry.get(r.id) !== "nobody");
  return { count: silent.length, since: silent.length ? new Date(Math.min(...silent.map((r) => r.inARowSince!.getTime()))) : null, titles: silent.map((r) => r.title) };
}

/**
 * Whether what runs in another AI is held against the office often enough. The platform cannot look into that AI: a
 * routine's wording changed there (or a bot's instructions) is only seen here when the sync agent compares both sides
 * (`mirror_reconcile` or `mirror_check`, word for word). So where active timetable entries run elsewhere (`runsIn`), it
 * reads when that last happened and whether it is planned (an active entry that runs `SYNC.skill`). Due when it never
 * happened, is older than `SYNC.days`, or nothing plans it. Read off, never stored.
 */
export const SYNC = { days: 2, skill: "sync_check", shown: 5 } as const;
export const SYNC_DUE_DO = "Routines of this company run in another AI (runsIn) and their wording lives there, so a change made there is only seen here when you compare. Compare now: read every routine, bot and saved procedure there in full and put what is new, changed or gone in with mirror_reconcile (one call per place; what changed is kept with its version before, so the founder sees it under the entry's changes). Then make it a rhythm so it never waits on being asked: if planned is false, add the skill sync_check (skill_add) and give it to the member that syncs (team_save), or let a routine there that only names that skill run it. Better still, move a routine's wording here as a skill and let the routine there only name it (WORK_CONTRACT): then a change is made here and needs no comparing.";
export async function syncState(workspaceId: string, now = clock()) {
  const db = await getDb();
  const elsewhere = await db.select({ runsIn: s.schedules.runsIn }).from(s.schedules).where(and(eq(s.schedules.workspaceId, workspaceId), eq(s.schedules.active, true), isNotNull(s.schedules.runsIn), ne(s.schedules.runsIn, "")));
  if (!elsewhere.length) return null;
  const [[reconciled], [checked], [planned]] = await Promise.all([
    journalQuery(workspaceId, { type: "mirror.reconciled", limit: 1 }),
    journalQuery(workspaceId, { type: "mirror.checked", limit: 1 }),
    db.select({ id: s.schedules.id }).from(s.schedules).where(and(eq(s.schedules.workspaceId, workspaceId), eq(s.schedules.active, true), eq(s.schedules.skillKey, SYNC.skill))).limit(1),
  ]);
  const last = [reconciled?.at, checked?.at].filter((d): d is Date => Boolean(d)).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  const days = last ? Math.floor((now.getTime() - last.getTime()) / 86400_000) : null;
  // Where they run, by the name of the AI as the entries give it ("Grok, routine …" → "Grok").
  const places = [...new Set(elsewhere.map((e) => e.runsIn!.split(/[,(]/)[0].trim()).filter(Boolean))].slice(0, SYNC.shown);
  return { routines: elsewhere.length, places, lastSync: last, days, planned: Boolean(planned), due: !last || days! >= SYNC.days || !planned };
}

/**
 * Open tasks that nobody noted for `STALE.quietHours` while their day is at most `STALE.dueWithinHours` away (or
 * past), with the member whose they are: what goes stale before anyone sees. Those waiting on the human are
 * left out; they are the human's to move.
 */
export async function tasksStale(workspaceId: string, now = clock()) {
  const ws = await getWorkspace(workspaceId);
  const board = await taskBoard(workspaceId, {}, now);
  const until = dayIn(ws.timezone, new Date(now.getTime() + STALE.dueWithinHours * 3600_000));
  const quiet = now.getTime() - STALE.quietHours * 3600_000;
  return board.tasks
    .filter((t) => (t.with === "team" || t.with === "outside") && t.due && t.due <= until && (t.notedAt ?? t.since).getTime() < quiet)
    .map((t) => ({ id: t.id, title: t.title, to: t.to ?? null, due: t.due!, overdue: t.when === "overdue", notedAt: t.notedAt ?? null, since: t.since }))
    .slice(0, STALE.shown);
}

/**
 * The day per agent, for the desk: what each one reported today (work_report entries), which of the timetable
 * entries it owns ran and were reported, which are missed and which are still within their grace, and how many
 * of its tasks went stale. An agent is the member the work belongs to, else the name it reports under; work of
 * nobody in particular is the co-founder's (key "cofounder"). Counts and reads; it never judges.
 */
export async function workDay(workspaceId: string, now = clock()) {
  const ws = await getWorkspace(workspaceId);
  const day = dayIn(ws.timezone, now);
  const [y, m, d] = day.split("-").map(Number);
  const from = zonedToUtc(y, m, d, 0, 0, ws.timezone);
  const [roles, reports, chats, occ, stale, mailsSent] = await Promise.all([
    roleList(workspaceId),
    journalQuery(workspaceId, { type: "work.reported", from, limit: 500 }),
    journalQuery(workspaceId, { type: "chat.logged", from, limit: 500 }),
    scheduleOccurrences(workspaceId, from, now, { now }),
    tasksStale(workspaceId, now),
    mailsOutCount(workspaceId, from),
  ]);
  type Row = { key: string; name: string | null; member: string | null; reports: number; chats: number; lastAt: Date | null; last: string | null; routines: { reported: number; missed: number; pending: number }; missed: string[]; stale: number };
  const rows = new Map<string, Row>();
  const row = (member: string | null, agent: string | null) => {
    const key = member ? `role:${member}` : agent ? `agent:${agent.toLowerCase()}` : "cofounder";
    if (!rows.has(key)) rows.set(key, { key, name: member ? roles.find((r) => r.key === member)?.name ?? member : agent, member, reports: 0, chats: 0, lastAt: null, last: null, routines: { reported: 0, missed: 0, pending: 0 }, missed: [], stale: 0 });
    return rows.get(key)!;
  };
  type Said = { agent?: string; member?: string | null; done?: unknown; routine?: { scheduleId?: string } | null };
  const byName = (agent: string | null | undefined) => (memberNamed(roles, agent) ? row(memberNamed(roles, agent), null) : row(null, agent?.trim() || null));
  // An entry nobody was named for belongs to whoever reports its runs.
  const reporter = new Map<string, string>();
  for (const e of [...reports].reverse()) { const dt = (e.details ?? {}) as Said; if (dt.routine?.scheduleId && dt.agent) reporter.set(dt.routine.scheduleId, dt.agent); }
  const owner = new Map<string, Row>();
  const settling = await heartbeatSettling(workspaceId);
  const grace = now.getTime() - HEARTBEAT.graceMinutes * 60_000;
  // A time earlier on the day an entry was made here owes nothing: it ran, if at all, where it lived before.
  for (const [, list] of Map.groupBy(occ.filter((o) => (!o.paused || o.run) && !o.beforeCreated), (o) => o.scheduleId)) {
    const o0 = list[0];
    const r = o0.roleKey ? row(o0.roleKey, null) : byName(o0.agent?.trim() || reporter.get(o0.scheduleId) || null);
    owner.set(o0.scheduleId, r);
    // A series repeated during the day owes a report for its latest time only.
    const counted = o0.withinDay ? [...list.filter((o) => o.run && o.run.status !== "running"), ...list.filter((o) => !o.run || o.run.status === "running").slice(-1)] : list;
    for (const o of counted) {
      // A twin's run is counted with the twin; here it only keeps the time from showing as missed.
      if (o.coveredBy === "twin") continue;
      if (o.run && o.run.status !== "running") r.routines.reported++;
      else if (o.dueAt.getTime() <= grace && !o.run && settling && !o.runsIn) continue;
      else if (o.dueAt.getTime() <= grace && !o.run) { r.routines.missed++; if (!r.missed.includes(o.title)) r.missed.push(o.title); }
      else r.routines.pending++;
    }
  }
  for (const e of reports) {
    const dt = (e.details ?? {}) as Said;
    const r = dt.member ? row(dt.member, null) : (dt.routine?.scheduleId && owner.get(dt.routine.scheduleId)) || byName(dt.agent);
    r.reports++;
    if (!r.lastAt || e.at > r.lastAt) { r.lastAt = e.at; r.last = typeof dt.done === "string" ? dt.done.slice(0, 200) : null; }
  }
  // The founder's chats with a member, or with a bot of the AI outside the team, under its name; the co-founder's own are not counted here.
  for (const e of chats) {
    const dt = (e.details ?? {}) as { member?: string | null; bot?: string };
    const by = e.refs.find((r) => r.kind === "by")?.key ?? dt.member;
    if (by) row(by, null).chats++;
    else if (dt.bot) byName(dt.bot).chats++;
  }
  for (const t of stale) row(t.to, null).stale++;
  const list = [...rows.values()].sort((a, b) => b.routines.missed + b.stale - (a.routines.missed + a.stale) || b.reports - a.reports || (a.name ?? "").localeCompare(b.name ?? ""));
  return { day, from, agents: list, totals: { reports: reports.length, missed: list.reduce((n, r) => n + r.routines.missed, 0), stale: stale.length, reported: list.reduce((n, r) => n + r.routines.reported, 0), mailsOut: mailsSent } };
}

/**
 * How well each agent keeps to the workbench, read off the runs and reports, never stored: per agent (the co-founder,
 * and each member whose own AI carries its routines) with the model it thinks with, the runs its timetable entries
 * should have reported since it was connected (at most `DISCIPLINE.days` back, after `DISCIPLINE.rampDays` to settle
 * in), how many it reported, the share and the last report. Fair by design: a skill without a fixed rhythm owes
 * nothing, a run that failed was reported, an unreported time within the quiet hours (`nudge_quiet_hours`) does not
 * count, and a series repeated during the day owes one report a day. Counts and reads; the light is a threshold on
 * the share, never a judgement of the work.
 */
export const DISCIPLINE = { days: 30, rampDays: 2, good: 0.8, fair: 0.5 } as const;
export type DisciplineState = "ramp" | "no_rhythm" | "keeps" | "gaps" | "silent";
export async function workDiscipline(workspaceId: string, now = clock()) {
  const ws = await getWorkspace(workspaceId);
  const db = await getDb();
  const [tokens, pasted, roles, quiet] = await Promise.all([
    listAgentTokens(workspaceId),
    db.select({ key: s.roles.key, tokenId: s.roles.tokenId }).from(s.roles).where(and(eq(s.roles.workspaceId, workspaceId), isNotNull(s.roles.tokenId))),
    roleList(workspaceId),
    ruleValueOf(workspaceId, "nudge_quiet_hours"),
  ]);
  const keyOf = new Map(pasted.map((r) => [r.tokenId!, r.key]));
  const working = tokens.filter((t) => t.access === "write" && !t.invitationId);
  type Agent = { key: string; member: string | null; name: string; models: string[]; since: Date };
  const agents = new Map<string, Agent>();
  for (const t of working) {
    const member = t.roleKey ?? keyOf.get(t.id) ?? null;
    const key = member ?? "cofounder";
    const a = agents.get(key) ?? { key, member, name: member ? roles.find((r) => r.key === member)?.name ?? member : "cofounder", models: [], since: t.createdAt };
    if (t.clientName && !a.models.includes(t.clientName)) a.models.push(t.clientName);
    if (t.createdAt < a.since) a.since = t.createdAt;
    agents.set(key, a);
  }
  if (!agents.size) return [];
  const earliest = Math.min(...[...agents.values()].map((a) => a.since.getTime()));
  const from = new Date(Math.max(earliest + DISCIPLINE.rampDays * 86400_000, now.getTime() - DISCIPLINE.days * 86400_000));
  const to = new Date(now.getTime() - HEARTBEAT.graceMinutes * 60_000);
  const [occ, reports] = await Promise.all([
    from < to ? scheduleOccurrences(workspaceId, from, to, { now }) : Promise.resolve([]),
    journalQuery(workspaceId, { type: "work.reported", from: new Date(now.getTime() - DISCIPLINE.days * 86400_000), limit: 1000 }),
  ]);
  const [qFrom, qUntil] = Array.isArray(quiet) ? quiet : [quiet, quiet];
  const hourOf = (d: Date) => Number(new Intl.DateTimeFormat("en-US", { timeZone: ws.timezone, hour: "numeric", hourCycle: "h23" }).format(d));
  const inQuiet = (d: Date) => { const h = hourOf(d); return qFrom > qUntil ? h >= qFrom || h < qUntil : h >= qFrom && h < qUntil; };
  const ownerOf = (roleKey: string | null) => (roleKey && agents.has(roleKey) ? roleKey : "cofounder");
  const counts = new Map<string, { expected: number; received: number; lastRun: Date | null }>();
  const tally = (key: string) => counts.get(key) ?? (counts.set(key, { expected: 0, received: 0, lastRun: null }), counts.get(key)!);
  for (const [, list] of Map.groupBy(occ.filter((o) => !o.paused && !o.beforeCreated), (o) => o.scheduleId)) {
    const key = ownerOf(list[0].roleKey);
    const a = agents.get(key);
    if (!a) continue;
    const start = a.since.getTime() + DISCIPLINE.rampDays * 86400_000;
    const owed = list.filter((o) => o.dueAt.getTime() >= start);
    // A series repeated during the day owes one report a day.
    const slots = list[0].withinDay ? [...Map.groupBy(owed, (o) => dayIn(ws.timezone, o.dueAt)).values()].map((day) => day.find((o) => o.run && o.run.status !== "running") ?? day.at(-1)!) : owed;
    const c = tally(key);
    for (const o of slots) {
      if (o.coveredBy === "twin") continue;
      const status = o.run?.status;
      if (status === "failed") continue;
      if (status === "done" || status === "skipped") { c.expected++; c.received++; continue; }
      if (inQuiet(o.dueAt)) continue;
      c.expected++;
    }
    for (const o of list) if (o.run && o.run.status !== "running" && (!c.lastRun || o.dueAt > c.lastRun)) c.lastRun = o.dueAt;
  }
  const lastReport = new Map<string, Date>();
  for (const e of reports) {
    const dt = (e.details ?? {}) as { member?: string | null };
    const by = e.refs.find((r) => r.kind === "by")?.key ?? dt.member ?? null;
    const key = by && agents.has(by) ? by : "cofounder";
    if (!lastReport.has(key) || e.at > lastReport.get(key)!) lastReport.set(key, e.at);
  }
  return [...agents.values()].map((a) => {
    const c = counts.get(a.key) ?? { expected: 0, received: 0, lastRun: null };
    const last = [lastReport.get(a.key), c.lastRun].filter((d): d is Date => !!d).sort((x, y) => y.getTime() - x.getTime())[0] ?? null;
    const share = c.expected ? c.received / c.expected : null;
    const ramp = now.getTime() < a.since.getTime() + DISCIPLINE.rampDays * 86400_000;
    const state: DisciplineState = ramp ? "ramp" : share === null ? "no_rhythm" : share >= DISCIPLINE.good ? "keeps" : share >= DISCIPLINE.fair ? "gaps" : "silent";
    return { key: a.key, member: a.member, name: a.name, models: a.models, since: a.since, expected: c.expected, received: c.received, share, lastReportAt: last, state };
  }).sort((x, y) => (x.member ? 1 : 0) - (y.member ? 1 : 0) || x.name.localeCompare(y.name));
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { memberNamed, ownAgentNames };
