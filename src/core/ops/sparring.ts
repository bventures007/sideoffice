import { schema as s, getDb } from "@/db";
import { randomBytes } from "node:crypto";
import { zonedToUtc, localDate } from "../schedule";
import { and, eq, desc, ne, lt, inArray, gte, lte } from "drizzle-orm";
import { type SparringNote, type SparringAction, type SparringPoint, type SparringReview, type SparringNext } from "@/db/schema";
import { type Ctx, OpsError, act, msg } from "./base";
import { getWorkspace } from "./workspace";
import { clock } from "./operator";
import { freeText, journalWrite } from "./journal";
import { itemCreate } from "./desk";
import { type TaskState, taskGive, taskState } from "./tasks";
import { DAY } from "./projects";
import { roleList } from "./skills";

// ---------- Sparring ----------

/** Ceilings of a sparring: kept low because every change is journalled whole. */
export const SPARRING = { list: 100, notes: 300, noteChars: 4000, points: 120, pointChars: 1000, actions: 40, titleChars: 160, fieldChars: 500, summaryChars: 2000, /** The sparring meant by "today": not closed, and within this many hours of now. */ nearHours: 12 } as const;
export const SPARRING_KINDS = ["insight", "decision", "idea", "question"] as const;
/** Who an action of a sparring is for, besides a member of the team by its key. */
export const SPARRING_WHO = ["founder", "coach", "cofounder"] as const;
export const SPARRING_OUTCOMES = ["done", "open", "dropped"] as const;

/** The fixed shape of a sparring, handed to the AI with sparring_start and sparring_get: the same for every company. */
export const SPARRING_HOW = `(Tools: sparring_note, sparring_capture and sparring_close are in the group sparring: open it with tools_more if your list lacks them.)
This is a sparring: the founder and their sparring partner (a coach, a mentor) talk about the business, and you keep the record in one fixed shape. They may jump between topics; you keep the order.
1. Before: read carriedOver (the actions of the sparring before, with the state of their tasks) and say in three lines what stands open and what the figures in your briefing say.
2. While it runs: whatever matters goes in at once with sparring_note, unsorted, in their words. Never wait to sort, and never leave something out because it seems small.
3. Sort as you go or at the end with sparring_capture: insights, decisions (each with why), ideas for the parking place (creative, not work yet), open questions and risks; actions, each with what, who (founder, coach, cofounder, or a team member's key), by when, and how one sees that it is done; and for every action in carriedOver what became of it (done, open, dropped). Ask the two for what is missing rather than inventing it.
4. Close with sparring_close: what it came to in three sentences, and the next sparring (when, what about, what must be ready by then) or why there is none. It is refused, naming what is missing, until every part is there. Closing turns each action into a task and plans the next sparring.
5. Then tell both in five lines what was decided and what happens next.`;

type SparringRow = typeof s.sparrings.$inferSelect;
type SparringPointInput = { kind: string; text: string; why?: string };
type SparringActionInput = { title: string; who: string; due?: string | null; doneWhen: string };
type SparringReviewInput = { action: string; outcome: string; note?: string };
type SparringNextInput = { at?: string; focus?: string; ready?: string; none?: boolean; why?: string };

const sparringId = () => randomBytes(6).toString("hex");
const clip = (v: string | undefined | null, n: number) => (v ?? "").trim().slice(0, n);

/** A moment given for a sparring: YYYY-MM-DD HH:MM (or with a T) on the company's clock, an instant with its offset, or a day alone (10:00). */
function sparringMoment(at: string, timeZone: string) {
  const v = at.trim();
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))) return new Date(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(v);
  if (!m) throw new OpsError(`Give the time as YYYY-MM-DD HH:MM on the company's clock (${timeZone}), not "${at}".`);
  return zonedToUtc(Number(m[1]), Number(m[2]), Number(m[3]), m[4] ? Number(m[4]) : 10, m[5] ? Number(m[5]) : 0, timeZone);
}

/** The sparrings of a company, the latest first. */
export async function sparringList(workspaceId: string, status?: SparringRow["status"]) {
  const db = await getDb();
  return db.select().from(s.sparrings).where(and(eq(s.sparrings.workspaceId, workspaceId), status ? eq(s.sparrings.status, status) : undefined)).orderBy(desc(s.sparrings.at)).limit(SPARRING.list);
}

/**
 * Whether Sparring stands in the founder's sidebar (rule 40): once they have a coach, or a sparring is already there.
 * Without either, a founder finds coaching through "Find a coach" in the account menu instead.
 */
export async function sparringInNav(workspaceId: string) {
  const db = await getDb();
  const [[seat], [sparring]] = await Promise.all([
    db.select({ id: s.coachSeats.id }).from(s.coachSeats).where(and(eq(s.coachSeats.workspaceId, workspaceId), eq(s.coachSeats.status, "active"))).limit(1),
    db.select({ id: s.sparrings.id }).from(s.sparrings).where(eq(s.sparrings.workspaceId, workspaceId)).limit(1),
  ]);
  return { coach: Boolean(seat), shown: Boolean(seat || sparring) };
}

export async function sparringGet(workspaceId: string, id: string) {
  const db = await getDb();
  const [row] = /^[0-9a-f-]{36}$/i.test(id) ? await db.select().from(s.sparrings).where(and(eq(s.sparrings.workspaceId, workspaceId), eq(s.sparrings.id, id))) : [];
  if (!row) throw new OpsError(`Sparring ${id} not found. sparring_list lists them.`);
  return row;
}

/** The closed sparring before this one: the one whose actions this one answers for. */
async function sparringBefore(workspaceId: string, row: SparringRow) {
  const db = await getDb();
  const [before] = await db.select().from(s.sparrings).where(and(eq(s.sparrings.workspaceId, workspaceId), eq(s.sparrings.status, "closed"), ne(s.sparrings.id, row.id), lt(s.sparrings.at, row.at))).orderBy(desc(s.sparrings.at)).limit(1);
  return before ?? null;
}

/** The state of the tasks actions became, by task id, read off the tasks (never kept on the sparring). */
export async function sparringTaskStates(workspaceId: string, rows: SparringRow[]) {
  const ids = rows.flatMap((r) => r.actions.map((a) => a.taskId)).filter((id): id is string => Boolean(id));
  if (!ids.length) return new Map<string, TaskState>();
  const db = await getDb();
  const items = await db.select({ id: s.items.id, status: s.items.status }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), inArray(s.items.id, ids)));
  return new Map(items.map((i) => [i.id, taskState(i.status, false)]));
}

/** What a sparring still needs before it can be closed, in words for the AI: empty when it may be closed. */
function sparringMissing(row: SparringRow, carried: { id: string; title: string; answered: boolean }[], close?: { next?: SparringNextInput; noActions?: boolean }) {
  const missing: string[] = [];
  if (!row.summary.trim()) missing.push("summary: what it came to, in three sentences (sparring_capture or sparring_close with summary)");
  const open = carried.filter((c) => !c.answered);
  if (open.length) missing.push(`review: what became of each action of the sparring before (${open.map((c) => `${c.id} "${c.title}"`).join(", ")}), each done, open or dropped`);
  if (!row.actions.length && !close?.noActions) missing.push("actions: what happens now, each with who, by when and how one sees it is done; or no_actions: true if this sparring decided none");
  if (close && !close.next?.none && !(close.next?.at && close.next?.focus?.trim())) missing.push("next: when the next sparring is (at) and what it is about (focus); or none: true with why");
  return missing;
}

/** A sparring as the AI and the page need it: the record, the actions with their tasks' state, and what the one before left open. */
export async function sparringView(workspaceId: string, row: SparringRow) {
  const before = await sparringBefore(workspaceId, row);
  const states = await sparringTaskStates(workspaceId, before ? [row, before] : [row]);
  const answered = new Map(row.review.map((r) => [r.actionId, r]));
  const carried = (before?.actions ?? []).map((a) => {
    const state = a.taskId ? states.get(a.taskId) : undefined;
    const said = answered.get(a.id);
    // A task that was completed answers for itself; anything else is said in this sparring.
    return { id: a.id, title: a.title, who: a.who, due: a.due, doneWhen: a.doneWhen, ...(a.taskId ? { task: a.taskId, taskState: state ?? null } : {}), ...(said ? { outcome: said.outcome, note: said.note } : state === "completed" ? { outcome: "done" as const } : {}), answered: Boolean(said) || state === "completed" };
  });
  return {
    ...row,
    actions: row.actions.map((a) => ({ ...a, ...(a.taskId ? { taskState: states.get(a.taskId) ?? null } : {}) })),
    ...(before ? { before: { id: before.id, title: before.title, at: before.at, summary: before.summary } } : {}),
    carriedOver: carried,
    ...(row.status === "closed" ? {} : { missingToClose: sparringMissing(row, carried) }),
  };
}

/** The sparring meant by "we have a sparring today": the one running (whenever it was planned), else the planned one nearest to now within `SPARRING.nearHours`. */
export async function sparringNow(workspaceId: string) {
  const db = await getDb();
  const now = clock().getTime();
  // One that was begun stays the one meant until it is closed, whenever it was planned for.
  const [running] = await db.select().from(s.sparrings).where(and(eq(s.sparrings.workspaceId, workspaceId), eq(s.sparrings.status, "running"))).orderBy(desc(s.sparrings.startedAt)).limit(1);
  if (running) return running;
  const rows = await db.select().from(s.sparrings).where(and(eq(s.sparrings.workspaceId, workspaceId), eq(s.sparrings.status, "planned"), gte(s.sparrings.at, new Date(now - SPARRING.nearHours * 3600_000)), lte(s.sparrings.at, new Date(now + SPARRING.nearHours * 3600_000)))).limit(20);
  return rows.sort((a, b) => Math.abs(a.at.getTime() - now) - Math.abs(b.at.getTime() - now))[0] ?? null;
}

/** The record of a sparring as the journal keeps it: every word of it is free text, sealed. */
const sparringRecord = (r: SparringRow) => ({ title: r.title, at: r.at, place: r.place, people: r.people, focus: r.focus, status: r.status, protocol: freeText({ summary: r.summary, points: r.points, actions: r.actions, review: r.review, next: r.next }) });

/**
 * Plans a sparring (no id) or changes one that is not closed: what it is called, when, where, who takes part and what
 * it should be about. Human and AI alike.
 */
/** The founder says a sparring in their own words (spoken or typed); it becomes a task for the co-founder to plan it, sorted into its parts with sparring_plan. */
export const sparringDictate = act(async function sparringDictate(ctx: Ctx, words: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder hands a sparring over in their own words; plan it with sparring_plan.");
  const text = words.trim();
  if (text.length < 8) throw new OpsError("Say in a sentence when and what the sparring is about.");
  if (text.length > 4000) throw new OpsError("That is too long for one sparring. Say the essentials in a few sentences.");
  return itemCreate(ctx, { direction: "to_agent", kind: "task", title: msg(ctx).sparringDictated(text.length > 90 ? `${text.slice(0, 90)}…` : text), body: msg(ctx).sparringDictateBody(text) });
});

export const sparringPlan = act(async function sparringPlan(ctx: Ctx, p: { id?: string; title?: string; at?: string; place?: string; people?: string; focus?: string }) {
  const ws = await getWorkspace(ctx.workspaceId);
  const before = p.id ? await sparringGet(ctx.workspaceId, p.id) : null;
  if (before?.status === "closed") throw new OpsError("This sparring is closed. Plan the next one.");
  const title = p.title === undefined ? (before?.title ?? msg(ctx).sparringTitle) : clip(p.title, SPARRING.titleChars) || msg(ctx).sparringTitle;
  if (!before && !p.at) throw new OpsError("Say when the sparring is (at: YYYY-MM-DD HH:MM).");
  const at = p.at ? sparringMoment(p.at, ws.timezone) : before!.at;
  const keep = (given: string | undefined, old: string | undefined) => (given === undefined ? (old ?? "") : clip(given, SPARRING.fieldChars));
  const values = { title, at, place: keep(p.place, before?.place), people: keep(p.people, before?.people), focus: keep(p.focus, before?.focus) };
  const db = await getDb();
  const [row] = before
    ? await db.update(s.sparrings).set(values).where(and(eq(s.sparrings.id, before.id), eq(s.sparrings.workspaceId, ctx.workspaceId))).returning()
    : await db.insert(s.sparrings).values({ ...values, workspaceId: ctx.workspaceId, createdBy: ctx.actor, createdAt: clock() }).returning();
  const plan = (r: SparringRow) => ({ title: r.title, at: r.at, place: r.place, people: r.people, focus: freeText(r.focus) });
  await journalWrite(ctx, "decision", before ? msg(ctx).sparringChanged(row.title) : msg(ctx).sparringPlanned(row.title), { sparringId: row.id, ...plan(row), ...(before ? { before: plan(before) } : {}) }, { type: before ? "sparring.changed" : "sparring.planned", refs: [{ kind: "sparring", key: row.id }] });
  return row;
});

/**
 * "We have a sparring today": finds the sparring meant (`sparringNow`, or the one named), or plans one for now when
 * none is near, and marks it running. Hands back the record so far, what the one before left open, and how it is run.
 */
export const sparringStart = act(async function sparringStart(ctx: Ctx, p: { id?: string; title?: string; place?: string; people?: string; focus?: string } = {}) {
  let row = p.id ? await sparringGet(ctx.workspaceId, p.id) : await sparringNow(ctx.workspaceId);
  if (row?.status === "closed") throw new OpsError("This sparring is closed. Plan the next one with sparring_plan.");
  if (!row) {
    const ws = await getWorkspace(ctx.workspaceId);
    const now = localDate(clock(), ws.timezone);
    const time = new Intl.DateTimeFormat("en-GB", { timeZone: ws.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(clock());
    row = await sparringPlan(ctx, { title: p.title, at: `${now.y}-${String(now.m).padStart(2, "0")}-${String(now.d).padStart(2, "0")} ${time}`, place: p.place, people: p.people, focus: p.focus });
  } else if (p.title !== undefined || p.place !== undefined || p.people !== undefined || p.focus !== undefined) {
    row = await sparringPlan(ctx, { id: row.id, title: p.title, place: p.place, people: p.people, focus: p.focus });
  }
  if (row.status === "planned") {
    const db = await getDb();
    [row] = await db.update(s.sparrings).set({ status: "running", startedAt: clock() }).where(and(eq(s.sparrings.id, row.id), eq(s.sparrings.workspaceId, ctx.workspaceId))).returning();
    await journalWrite(ctx, "action", msg(ctx).sparringStarted(row.title), { sparringId: row.id }, { type: "sparring.started", refs: [{ kind: "sparring", key: row.id }] });
  }
  return { ...(await sparringView(ctx.workspaceId, row)), how: SPARRING_HOW };
});

/** The sparring a write is about: the one named, else the one running or near now; never a closed one. */
async function sparringOpen(ctx: Ctx, id?: string) {
  const row = id ? await sparringGet(ctx.workspaceId, id) : await sparringNow(ctx.workspaceId);
  if (!row) throw new OpsError("No sparring is running or near. Start one with sparring_start, or name it with id (sparring_list).");
  if (row.status === "closed") throw new OpsError("This sparring is closed; its record stays as it is. Plan the next one with sparring_plan.");
  return row;
}

/** Whatever is said goes in at once, unsorted, in the words it was said: notes are sorted later and never lost. */
export const sparringNote = act(async function sparringNote(ctx: Ctx, p: { id?: string; text: string }) {
  const text = clip(p.text, SPARRING.noteChars);
  if (!text) throw new OpsError("A note needs its text.");
  const row = await sparringOpen(ctx, p.id);
  if (row.notes.length >= SPARRING.notes) throw new OpsError(`A sparring holds at most ${SPARRING.notes} notes. Sort what is there (sparring_capture) and write longer notes.`);
  const note: SparringNote = { id: sparringId(), text, at: clock().toISOString(), by: ctx.actor };
  const db = await getDb();
  const [saved] = await db.update(s.sparrings).set({ notes: [...row.notes, note] }).where(and(eq(s.sparrings.id, row.id), eq(s.sparrings.workspaceId, ctx.workspaceId))).returning();
  await journalWrite(ctx, "action", msg(ctx).sparringNoted(row.title), { sparringId: row.id, noteId: note.id, text: freeText(text) }, { type: "sparring.noted", refs: [{ kind: "sparring", key: row.id }] });
  return { sparring: saved.id, title: saved.title, note: note.id, notes: saved.notes.length };
});

/** The actions of a sparring checked for who and when; who is founder, coach, cofounder or a team member's key. */
async function sparringActions(ctx: Ctx, given: SparringActionInput[]) {
  const roles = await roleList(ctx.workspaceId);
  return given.map((a): SparringAction => {
    const title = clip(a.title, SPARRING.pointChars);
    if (!title) throw new OpsError("An action needs to say what is done.");
    const who = a.who.trim();
    if (!(SPARRING_WHO as readonly string[]).includes(who) && !roles.some((r) => r.key === who)) throw new OpsError(`"${who}" is nobody here: an action is for ${SPARRING_WHO.join(", ")} or a team member's key (team_list).`);
    if (a.due && !DAY.test(a.due)) throw new OpsError(`Give the day of "${title}" as YYYY-MM-DD.`);
    const doneWhen = clip(a.doneWhen, SPARRING.fieldChars);
    if (!doneWhen) throw new OpsError(`Say for "${title}" how one sees that it is done (done_when).`);
    return { id: sparringId(), title, who, due: a.due || null, doneWhen };
  });
}

/**
 * Sorts what was said into the fixed parts: points (insight, decision with why, idea, question), actions, what became of
 * the actions of the sparring before, and the summary; `remove` takes points or actions out by id. Only what is given
 * changes, and the journal keeps the record before.
 */
export const sparringCapture = act(async function sparringCapture(ctx: Ctx, p: { id?: string; summary?: string; points?: SparringPointInput[]; actions?: SparringActionInput[]; review?: SparringReviewInput[]; remove?: string[] }) {
  const row = await sparringOpen(ctx, p.id);
  const gone = new Set(p.remove ?? []);
  const points: SparringPoint[] = [...row.points.filter((x) => !gone.has(x.id)), ...(p.points ?? []).map((x) => {
    if (!(SPARRING_KINDS as readonly string[]).includes(x.kind)) throw new OpsError(`A point is one of ${SPARRING_KINDS.join(", ")}, not "${x.kind}".`);
    const text = clip(x.text, SPARRING.pointChars);
    if (!text) throw new OpsError("A point needs its text.");
    const why = clip(x.why, SPARRING.pointChars);
    if (x.kind === "decision" && !why) throw new OpsError(`Say why for the decision "${text}" (why).`);
    return { id: sparringId(), kind: x.kind as SparringPoint["kind"], text, ...(why ? { why } : {}) };
  })];
  if (points.length > SPARRING.points) throw new OpsError(`A sparring holds at most ${SPARRING.points} points.`);
  const actions = [...row.actions.filter((x) => !gone.has(x.id)), ...(await sparringActions(ctx, p.actions ?? []))];
  if (actions.length > SPARRING.actions) throw new OpsError(`A sparring holds at most ${SPARRING.actions} actions. Put what belongs together into one, or into a project.`);
  let review = row.review;
  if (p.review?.length) {
    const before = await sparringBefore(ctx.workspaceId, row);
    review = [...row.review];
    for (const r of p.review) {
      const action = before?.actions.find((a) => a.id === r.action);
      if (!action || !before) throw new OpsError(`"${r.action}" is no action of the sparring before. carriedOver in sparring_get lists them.`);
      if (!(SPARRING_OUTCOMES as readonly string[]).includes(r.outcome)) throw new OpsError(`What became of an action is ${SPARRING_OUTCOMES.join(", ")}, not "${r.outcome}".`);
      const note = clip(r.note, SPARRING.fieldChars);
      review = [...review.filter((x) => x.actionId !== action.id), { sparringId: before.id, actionId: action.id, title: action.title, outcome: r.outcome as SparringReview["outcome"], ...(note ? { note } : {}) }];
    }
  }
  const summary = p.summary === undefined ? row.summary : clip(p.summary, SPARRING.summaryChars);
  const db = await getDb();
  const [saved] = await db.update(s.sparrings).set({ points, actions, review, summary }).where(and(eq(s.sparrings.id, row.id), eq(s.sparrings.workspaceId, ctx.workspaceId))).returning();
  await journalWrite(ctx, "action", msg(ctx).sparringCaptured(row.title), { sparringId: row.id, protocol: freeText({ summary, points, actions, review }), before: freeText({ summary: row.summary, points: row.points, actions: row.actions, review: row.review }) }, { type: "sparring.captured", refs: [{ kind: "sparring", key: row.id }] });
  return sparringView(ctx.workspaceId, saved);
});

/**
 * Closes a sparring, only when every part is there (refused, naming what is missing): the summary, what became of each
 * action of the sparring before, the actions of this one (or none on purpose), and the next sparring (or why there is
 * none). Each action becomes a task on the desk, carrying the sparring's key: for a team member given to it, the rest
 * kept by the co-founder, waiting on the founder or on the coach where it is theirs. The next sparring is planned.
 */
export const sparringClose = act(async function sparringClose(ctx: Ctx, p: { id?: string; summary?: string; next?: SparringNextInput; noActions?: boolean }) {
  let row = await sparringOpen(ctx, p.id);
  if (p.summary !== undefined) {
    await sparringCapture(ctx, { id: row.id, summary: p.summary });
    row = await sparringGet(ctx.workspaceId, row.id);
  }
  const view = await sparringView(ctx.workspaceId, row);
  const missing = sparringMissing(row, view.carriedOver, { next: p.next, noActions: p.noActions });
  if (missing.length) throw new OpsError(`This sparring cannot be closed yet. Missing: ${missing.join("; ")}.`);
  const ws = await getWorkspace(ctx.workspaceId);
  const roles = await roleList(ctx.workspaceId);
  // A member's access gives tasks to other members only; what is kept by the co-founder is closed with its access.
  if (ctx.roleKey && row.actions.some((a) => !roles.some((r) => r.key === a.who) || a.who === ctx.roleKey)) throw new OpsError("Close this sparring through the co-founder's access: its actions for the founder, the coach and the co-founder are kept by the co-founder.");
  const nextAt = p.next && !p.next.none && p.next.at ? sparringMoment(p.next.at, ws.timezone) : null;
  if (nextAt && nextAt <= row.at) throw new OpsError("The next sparring comes after this one.");
  const day = new Intl.DateTimeFormat(ws.locale === "de" ? "de-DE" : "en-GB", { timeZone: ws.timezone, day: "numeric", month: "long", year: "numeric" }).format(row.at);
  const actions: SparringAction[] = [];
  for (const a of row.actions) {
    const member = roles.some((r) => r.key === a.who) ? a.who : undefined;
    const task = await taskGive(ctx, { to: member, title: a.title, body: msg(ctx).sparringTaskBody(row.title, day, a.doneWhen), due: a.due, waitsOn: a.who === "founder" ? "founder" : a.who === "coach" ? "them" : null, also: [{ kind: "sparring", key: row.id }] });
    actions.push({ ...a, taskId: task.id });
  }
  let next: SparringNext;
  if (nextAt && p.next) {
    const planned = await sparringPlan(ctx, { title: row.title, at: nextAt.toISOString(), place: row.place, people: row.people, focus: p.next.focus });
    next = { at: nextAt.toISOString(), focus: clip(p.next.focus, SPARRING.fieldChars), ...(p.next.ready?.trim() ? { ready: clip(p.next.ready, SPARRING.fieldChars) } : {}), id: planned.id };
  } else next = { none: true, why: clip(p.next?.why, SPARRING.fieldChars) || "-" };
  const db = await getDb();
  const [closed] = await db.update(s.sparrings).set({ status: "closed", closedAt: clock(), actions, next, review: [...row.review, ...view.carriedOver.filter((c) => c.answered && !row.review.some((r) => r.actionId === c.id)).map((c) => ({ sparringId: view.before!.id, actionId: c.id, title: c.title, outcome: "done" as const, note: msg(ctx).sparringTaskDone }))] }).where(and(eq(s.sparrings.id, row.id), eq(s.sparrings.workspaceId, ctx.workspaceId))).returning();
  await journalWrite(ctx, "decision", msg(ctx).sparringClosed(row.title, actions.length), { sparringId: row.id, ...sparringRecord(closed), tasks: actions.map((a) => a.taskId) }, { type: "sparring.closed", refs: [{ kind: "sparring", key: row.id }, ...actions.map((a) => ({ kind: "item", key: a.taskId! })), ...("id" in next && next.id ? [{ kind: "sparring", key: next.id }] : [])] });
  return sparringView(ctx.workspaceId, closed);
});

/** The sparring of today as the co-founder's briefing names it, with what to do when the human says it begins. */
export async function sparringBrief(workspaceId: string) {
  const row = await sparringNow(workspaceId);
  if (!row) return null;
  return { id: row.id, title: row.title, at: row.at, status: row.status, ...(row.focus ? { focus: row.focus } : {}), how: "When the human says you have a sparring (today), this is the one: call sparring_start, take notes with sparring_note as it runs, sort them with sparring_capture and close it with sparring_close. Open them with tools_more (group sparring), or where your app does not list them, run them through tools_more with call." };
}
