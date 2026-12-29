import { schema as s, getDb, afterCommit } from "@/db";
import { and, eq, inArray, sql, or, gte, desc, isNull, lte, ne, isNotNull, asc, lt, gt, notInArray } from "drizzle-orm";
import { type Ref } from "../refs";
import { localDate, zonedToUtc } from "../schedule";
import { randomBytes } from "node:crypto";
import { seal, open as unseal } from "@/lib/secretbox";
import { type Ctx, OpsError, act, hash, msg, parseAnswers } from "./base";
import { getWorkspace, listAgentTokens } from "./workspace";
import { nudgeAfterCommit, nudgeTargets, ruleNumberOf } from "./nudge";
import { UUID_RE, oneLine } from "./mirror";
import { clock } from "./operator";
import { ERASED, REMOVED, freeText, isObj, journalQuery, journalWrite, withRefs } from "./journal";
import { rawIngest } from "./sources";
import { cofounderPresence, founderWaiting, kpiSteering } from "./kpis";
import { appPushItem, deskPlumbing, kpiKeys } from "./pulse";
import { itemCreate, itemList } from "./desk";
import { handoverMaterial, workerEnd, workerRunFor } from "./workers";
import { docList } from "./briefing";
import { scheduleOccurrences } from "./timetable";
import { agentKey, memberNamed, routinesMissed } from "./work-reports";
import { enforceCounts, ruleList, tellAboutCounts } from "./rules";
import { projectView } from "./projects";
import { itemGet, mailNew, mailWithTeam } from "./mail";
import { mailSource, mailSubjects } from "./mail-archive";
import { documentList, documentsAbout, fileList, filesAbout } from "./files";
import { LEAD_FOUNDER, roleList, skillList, teamTree } from "./skills";
import { accountList, looksLikeSecret } from "./accounts";
import { contactResolve, contactVisible } from "./contacts";
import { bandStanding, bandsNow, journeyList, journeysOf } from "./journey";

// ---------- Tasks ----------

/**
 * A task is one thing asked of the co-founder or of one member of its team. It has a number (its id) and a
 * state, and the states are the ones the protocol knows for long-running work (MCP tasks), so that a task
 * can later be followed through that door as well: working, input_required (a question to the human that
 * names this task is open), completed, failed (declined, with the reason) and cancelled (taken back by
 * whoever gave it). A short task is simply one that is completed at once. The state is read off the item;
 * nothing else is stored.
 */
export const TASK_STATES = ["working", "input_required", "completed", "failed", "cancelled"] as const;
export type TaskState = (typeof TASK_STATES)[number];
type ItemRow = typeof s.items.$inferSelect;
/** Given by a member of the team, not by the human or the platform. */
const isTeamTask = (i: Pick<ItemRow, "kind" | "createdBy">) => i.kind === "task" && i.createdBy.startsWith("agent:");
const taskState = (status: string, waiting: boolean): TaskState => (status === "done" ? "completed" : status === "declined" ? "failed" : status === "cancelled" ? "cancelled" : waiting ? "input_required" : "working");

async function taskViews(workspaceId: string, rows: ItemRow[]) {
  if (!rows.length) return [];
  const db = await getDb();
  const open = rows.filter((r) => r.status === "open").map((r) => r.id);
  const answers = rows.map((r) => r.handoverRaw).filter((id): id is string => Boolean(id));
  const [waiting, pasted, byHand] = await Promise.all([
    open.length
      ? db.select({ taskId: s.items.taskId, id: s.items.id, title: s.items.title, direction: s.items.direction }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.status, "open"), eq(s.items.kind, "request"), inArray(s.items.taskId, open)))
      : [],
    answers.length ? db.select({ id: s.rawItems.id, payload: s.rawItems.payload, at: s.rawItems.receivedAt }).from(s.rawItems).where(and(eq(s.rawItems.workspaceId, workspaceId), inArray(s.rawItems.id, answers))) : [],
    handoverMembers(workspaceId),
  ]);
  const mails = await mailSubjects(workspaceId, rows.map((r) => r.sourceMail));
  return rows.map((r) => {
    const question = waiting.find((w) => w.taskId === r.id);
    const answer = pasted.find((p) => p.id === r.handoverRaw);
    const way = r.toRole ? byHand.get(r.toRole) : undefined;
    const handover = r.kind === "task" && (Boolean(r.handoverRaw) || Boolean(way));
    return {
      id: r.id, title: r.title, body: r.body, from: r.fromRole, to: r.toRole, givenBy: r.createdBy, team: isTeamTask(r),
      state: taskState(r.status, Boolean(question)), since: r.createdAt, closedAt: r.resolvedAt,
      ...(r.next ? { next: r.next } : {}), ...(r.waitsOn ? { waitingFor: r.waitsOn } : {}), ...(r.waitsOn === "founder" && r.advice ? { advice: r.advice } : {}), ...(r.notedAt ? { notedAt: r.notedAt } : {}), ...(r.workingAt ? { workingAt: r.workingAt } : {}), ...(r.kind === "task" ? { due: r.due, dueDefault: r.dueDefault, postponed: r.postponed } : {}),
      ...(r.projectId ? { project: r.projectId } : {}), ...(r.contactKey ? { contact: r.contactKey } : {}), ...(r.link ? { link: r.link } : {}),
      ...(r.sourceMail && mails.has(r.sourceMail) ? { mail: { id: r.sourceMail, subject: mails.get(r.sourceMail)! } } : {}),
      ...(r.response ? { result: r.response } : {}),
      ...(question ? { waitsOn: { id: question.id, title: question.title, askedOf: question.direction === "to_human" ? "human" as const : "giver" as const } } : {}),
      // A handover is carried by the human: until they paste the answer it waits on them, then on its giver's check.
      ...(handover ? { handover: { way: way ?? ("by_hand" as const), ...(answer ? { answered: true as const, answer: String((answer.payload as { answer?: unknown }).answer ?? ""), at: answer.at, raw: answer.id } : { answered: false as const }) } } : {}),
    };
  });
}
export type TaskView = Awaited<ReturnType<typeof taskViews>>[number];

/** One task by its number, with its state. */
export async function taskGet(workspaceId: string, id: string) {
  // A number that cannot be one is simply not found; it never reaches the database as a malformed id.
  const row = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? await itemGet(workspaceId, id) : null;
  if (!row || row.kind !== "task") throw new OpsError(`Task ${id} not found`);
  return (await taskViews(workspaceId, [row]))[0];
}

/** The open questions to the human that hold a task up, as they were asked. */
export async function taskQuestions(workspaceId: string, taskId: string) {
  await taskGet(workspaceId, taskId);
  const db = await getDb();
  return db.select().from(s.items).where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.taskId, taskId), eq(s.items.direction, "to_human"), eq(s.items.status, "open"))).orderBy(s.items.createdAt).limit(20);
}

/**
 * The tasks members of the team gave each other: the open ones, and with `closedSince` also what was closed
 * since then, so whoever gave a task sees what came of it.
 */
export async function teamTasks(workspaceId: string, opts: { closedSince?: Date; limit?: number } = {}) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(s.items)
    .where(and(
      eq(s.items.workspaceId, workspaceId), eq(s.items.direction, "to_agent"), eq(s.items.kind, "task"), sql`${s.items.createdBy} like 'agent:%'`,
      opts.closedSince ? or(eq(s.items.status, "open"), gte(s.items.resolvedAt, opts.closedSince)) : eq(s.items.status, "open"),
    ))
    .orderBy(desc(s.items.createdAt))
    .limit(Math.min(opts.limit ?? 50, 200));
  return taskViews(workspaceId, rows);
}

/**
 * One member of the team gives another a task: what is needed, what for, and how one sees that it is done.
 * The other finds it in its briefing; the giver finds the result in its own. `from` is the access's own role;
 * a co-founder that runs its team as helpers under one access says who is asking.
 */
export const taskGive = act(async function taskGive(ctx: Ctx, i: { /** Left out: open work the co-founder keeps for itself, so whoever comes next sees it. */ to?: string; from?: string; title: string; body?: string; /** Material that goes with it: what a member by hand or a worker reads instead of searching. */ files?: string[]; documents?: string[]; /** The mail it came from (`mailSource`); without a contact given, the one who wrote it is the task's contact. */ mail?: string; /** Further keys the platform itself puts on the task (the sparring it came from); never from an agent's input. */ also?: Ref[] } & TaskPlaceInput) {
  const roles = await roleList(ctx.workspaceId);
  const known = (key: string) => roles.some((r) => r.key === key);
  const to = i.to?.trim() || null;
  if (to && !known(to)) throw new OpsError(`There is no team member "${to}". The tool team_list lists them.`);
  if (ctx.roleKey && i.from && i.from !== ctx.roleKey) throw new OpsError(`This access works as "${ctx.roleKey}" and cannot give a task as "${i.from}".`);
  const from = ctx.roleKey ?? i.from;
  if (from && !known(from)) throw new OpsError(`There is no team member "${from}". The tool team_list lists them.`);
  if (!to && from) throw new OpsError("Say with to which member the task is for. Only the co-founder keeps open work as a task for itself.");
  if (from === to) throw new OpsError("A task is for another member of the team. What you do yourself needs no task.");
  const target = to ? roles.find((r) => r.key === to)! : null;
  const fromMail = i.mail ? await mailSource(ctx.workspaceId, i.mail) : null;
  const mailContact = fromMail?.refs.find((r) => r.kind === "contact")?.key;
  const place = await taskPlace(ctx, { ...i, ...(!i.contact && mailContact ? { contact: mailContact } : {}) });
  if (place.advice && place.waitsOn !== "founder") throw new OpsError(ADVICE_WITHOUT);
  const refs: Ref[] = [...(place.projectId ? [{ kind: "project", key: place.projectId }] : []), ...(place.contactKey ? [{ kind: "contact", key: place.contactKey }] : []), ...(i.also ?? [])];
  if (target && target.way !== "connected") handoverCheck(target, i.body ?? "");
  if (target?.way === "by_hand") {
    refs.push({ kind: "handover", key: target.key });
    // A handover by hand costs the human's time, so the counting rules are asked before it is given. A
    // worker's costs money instead, which its budget holds.
    await tellAboutCounts(ctx, await enforceCounts(ctx, "inbox.task.created", refs));
  }
  const row = await itemCreate(ctx, { direction: "to_agent", kind: "task", title: i.title, body: i.body, fromRole: from, toRole: to ?? undefined, refs, files: i.files, documents: i.documents, place, ...(fromMail ? { mail: fromMail.id } : {}) });
  // A handover by hand gets its link at once: the human gives it to the AI they carry the handover to.
  if (target?.way === "by_hand") {
    await handoverLinkCreate(ctx, row.id);
    // It waits on them from now on, so their phones hear of it like of a decision.
    if (!ctx.actor.startsWith("human:")) await afterCommit(() => appPushItem(ctx, { ...row, kind: "handover" }).catch((e) => console.error("push", e)));
  }
  await founderTold(ctx, row);
  // A worker starts once the handover is committed; the run waits on the provider, never inside this action.
  if (target?.way === "worker") await afterCommit(() => kickWorker(ctx.workspaceId, row.id));
  return taskGet(ctx.workspaceId, row.id);
});

/** Ceilings of tasks: open ones listed, how many days closed ones stay in the list, a note, the next step, the advice to the founder, the entries of a task's history. */
export const TASKS = { /** A task someone said they are working on now counts as being worked on for this many hours after its last note. */ workingHours: 4, open: 200, closedDays: 7, closed: 100, note: 2000, next: 300, advice: 300, history: 40, /** The day a task gets when nobody gives one: this many days from today. */ defaultDays: 7, /** Default days spread over this many days from `defaultDays` on, at most `defaultPerDay` per member and day (`taskDefaultDue`). */ defaultSpread: 7, defaultPerDay: 3, /** "This week" in the list: due within this many days. */ weekDays: 7, /** More open tasks without a project than this for one member puts `LOOSE_TASKS` in its briefing. */ loose: 10 };
/** On whom an open task waits: us (the next move is ours), them (we answered and wait for their reply), founder (only the founder can move it: a word, a decision, a sign-in). */
export const TASK_WAITS = ["us", "them", "founder"] as const;
/** Where a task stands in the overview: with the team (being worked on), with the human, with someone outside (answered, waiting for their reply), done. */
export const TASK_WITH = ["team", "you", "outside", "done"] as const;
export type TaskWith = (typeof TASK_WITH)[number];
/** When an open task needs attention, by its day: past it, today, within `TASKS.weekDays`, later. */
export const TASK_WHEN = ["overdue", "today", "week", "later"] as const;
export type TaskWhen = (typeof TASK_WHEN)[number];
/** How the list of tasks is grouped: by project (the default), by member, by contact, by day. Structures every company has; the groups themselves are what the co-founder made. */
export const TASK_GROUP = ["project", "member", "contact", "when"] as const;
export type TaskGroupBy = (typeof TASK_GROUP)[number];
/** What a member with many open tasks outside any project is told in its briefing; nothing is refused. */
export const LOOSE_TASKS = "Many of your open tasks belong to no project, so the list of tasks reads as one long column. Go through them (desk_task_list): where several belong to one piece of work (answers in one forum, one listing, one campaign), make it a project (project_save) and put them in it (desk_task_note with project). A single thing may stay on its own.";
/** What a member with too many overdue tasks is told first in its briefing; nothing is refused. */
export const TIDY_FIRST = "You have more overdue tasks than the rule tasks_overdue_max allows. Before you take up anything new, go through them (desk_task_list with when overdue): close what is done (desk_resolve), give the rest a new day with the reason (desk_task_note with due), hand what you cannot do to the human (desk_ask), or drop what is no longer needed (desk_resolve declined, with why). New tasks still come in.";
/** What the founder may be advised to do with a task that waits on them: their part themselves, or hand it to someone. */
export const TASK_ADVICE = ["self", "hand"] as const;
export type TaskAdvice = { do: (typeof TASK_ADVICE)[number]; to?: string; text: string };
export const ADVICE_MISSING = "These tasks wait on the founder without a recommendation, so they do not know what to do. Look at each: if you can do it after all, take it back (desk_task_note with waitsOn us) and do it. Otherwise say with advice (desk_task_note) what you recommend: self with the exact step only they can take, or hand with whom to give it to.";
/** What every agent with open tasks is told in its briefing: the founder's board is read off what it sets, never off its words. */
export const TASK_BOARD_DO = "The founder sees your open tasks as a board by whose move it is. It reads only what you set, never your words: a title that says the founder must decide still shows them \"nothing waits on you\". So set it, each time it changes. Can only the founder move it on (a decision, an answer, a click, a sign-in, a signature)? A question goes out with desk_ask naming the task; anything else is waitsOn founder with advice, the exact step (desk_task_note, or waits_on in work_report). Waits on someone outside: waitsOn them, with the day to follow up. Before you start on a task: desk_task_note with working true, or the board shows nobody at work. Look through your open tasks now: where a title, note or next step says it waits on the founder and it is counted under upNext, set it right.";
export type TaskPlace = { advice?: TaskAdvice | null; projectId?: string | null; contactKey?: string | null; link?: string | null; next?: string | null; waitsOn?: (typeof TASK_WAITS)[number] | null; due?: string | null };
export type TaskPlaceInput = { advice?: { do: string; to?: string; text: string } | null; project?: string | null; contact?: string | null; link?: string | null; next?: string | null; waitsOn?: string | null; due?: string | null };

/** One formatter per time zone, kept: making one costs far more than using it. */
const dayFormats = new Map<string, Intl.DateTimeFormat>();
/** A day (YYYY-MM-DD) as it is in a time zone. */
function dayIn(timeZone: string, at: Date) {
  let f = dayFormats.get(timeZone);
  if (!f) dayFormats.set(timeZone, (f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })));
  return f.format(at);
}
/** A day plus some days, as a day. */
function dayPlus(day: string, days: number) {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * 86400_000).toISOString().slice(0, 10);
}
/**
 * The default day of a task in a workspace: `TASKS.defaultDays` from today there, or a later day of the
 * `TASKS.defaultSpread` after it when that day already holds `TASKS.defaultPerDay` open tasks of the same member with
 * a default day. Tasks given in one go (a move, a batch) so fall due over several days instead of all on one, where
 * they would go stale and overdue together. Only default days are counted; a day someone gave is never moved.
 */
async function taskDefaultDue(workspaceId: string, toRole: string | null = null) {
  const first = dayPlus(dayIn((await getWorkspace(workspaceId)).timezone, clock()), TASKS.defaultDays);
  const last = dayPlus(first, TASKS.defaultSpread - 1);
  const db = await getDb();
  const rows = await db.select({ due: s.items.due, n: sql<number>`count(*)::int` }).from(s.items).where(and(
    eq(s.items.workspaceId, workspaceId), eq(s.items.kind, "task"), eq(s.items.status, "open"), eq(s.items.dueDefault, true),
    toRole ? eq(s.items.toRole, toRole) : isNull(s.items.toRole), gte(s.items.due, first), lte(s.items.due, last),
  )).groupBy(s.items.due);
  const taken = new Map(rows.map((r) => [r.due, r.n]));
  for (let d = first; d <= last; d = dayPlus(d, 1)) if ((taken.get(d) ?? 0) < TASKS.defaultPerDay) return d;
  return last;
}

/** The recommendation to the founder on a task that waits on them, checked: what to do, in a sentence, and to whom to hand it. */
async function taskAdvice(ctx: Ctx, a: { do: string; to?: string; text: string }): Promise<TaskAdvice> {
  if (!(TASK_ADVICE as readonly string[]).includes(a.do)) throw new OpsError("advice.do is self (the founder does their part themselves) or hand (they hand the task to someone).");
  const text = oneLine(a.text ?? "").slice(0, TASKS.advice);
  if (text.length < 5) throw new OpsError("Say in a sentence what exactly you recommend the founder do (advice.text).");
  if (a.do === "self") return { do: "self", text };
  const to = a.to?.trim() || COFOUNDER_KEY;
  if (to !== COFOUNDER_KEY && !(await roleList(ctx.workspaceId)).some((r) => r.key === to && r.way === "connected")) throw new OpsError(`The founder cannot hand a task to "${to}": name a member that comes here itself (team_list) or cofounder.`);
  return { do: "hand", to, text };
}
const ADVICE_WITHOUT = "advice is for a task that waits on the founder: give it with waitsOn founder.";
/** Advice as it stands in the journal: its text sealed. */
const adviceSealed = (a: TaskAdvice | null | undefined) => (a ? { ...a, text: freeText(a.text) } : null);

/** Checks what a task is placed by, only the parts given: the project (an id), the contact (resolved to the key it goes by now), an https link, the next step, on whom it waits, its day. */
async function taskPlace(ctx: Ctx, p: TaskPlaceInput): Promise<TaskPlace> {
  const out: TaskPlace = {};
  if (p.project !== undefined) {
    if (p.project) {
      const db = await getDb();
      const [r] = UUID_RE.test(p.project) ? await db.select({ id: s.projects.id }).from(s.projects).where(and(eq(s.projects.workspaceId, ctx.workspaceId), eq(s.projects.id, p.project))) : [];
      if (!r) throw new OpsError(`No project "${p.project}". The tool project_list lists them.`);
    }
    out.projectId = p.project || null;
  }
  if (p.contact !== undefined) {
    const key = p.contact ? await contactResolve(ctx.workspaceId, p.contact) : null;
    if (p.contact && !key) throw new OpsError(`No contact "${p.contact}". Use contact_find to look someone up.`);
    out.contactKey = key;
  }
  if (p.link !== undefined) {
    const link = p.link?.trim() ?? "";
    if (link && !/^https?:\/\/\S+$/i.test(link)) throw new OpsError("A task's link is an address that starts with https:// (the thread, the ticket, the post).");
    out.link = link.slice(0, 500) || null;
  }
  if (p.next !== undefined) out.next = oneLine(p.next ?? "").slice(0, TASKS.next) || null;
  if (p.waitsOn !== undefined) {
    if (p.waitsOn && !(TASK_WAITS as readonly string[]).includes(p.waitsOn)) throw new OpsError("waitsOn is us (the next move is ours), them (we answered and wait for their reply) or founder (only the founder can move it).");
    out.waitsOn = (p.waitsOn || null) as TaskPlace["waitsOn"];
  }
  if (p.advice !== undefined) out.advice = p.advice ? await taskAdvice(ctx, p.advice) : null;
  if (p.due) {
    const due = p.due.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || Number.isNaN(Date.parse(`${due}T12:00:00Z`))) throw new OpsError("Give the task's day as YYYY-MM-DD: when it is due, or, while it waits on others, when to follow up.");
    out.due = due;
  }
  return out;
}

/**
 * Whoever works on an open task notes where it stands: what happened (the note, journalled sealed), the next step
 * in one sentence, on whom it waits now (us, or them: answered, waiting for their reply), its day, and where it
 * belongs (project, contact, link). Only the parts given change, and the entry keeps what was there before, so
 * whoever comes next reads the task's history and carries on. A day put later while the task stays ours counts as
 * postponed; when it changes hands (us or them) without a day, it gets the default day again. Human and agent
 * alike; a closed task is not noted any more.
 */
export const taskNote = act(async function taskNote(ctx: Ctx, id: string, p: { note: string; /** true: whoever has it works on it now (its other tasks stop counting as worked on); false: no longer. */ working?: boolean; /** Hands the task on: a member's key, or "cofounder". */ to?: string } & TaskPlaceInput) {
  const row = UUID_RE.test(id) ? await itemGet(ctx.workspaceId, id) : null;
  if (!row || row.kind !== "task") throw new OpsError(`Task ${id} not found`);
  if (row.status !== "open") throw new OpsError("This task is closed. Open work that goes on is a new task.");
  const note = (p.note ?? "").trim();
  if (note.length < 3) throw new OpsError("Say in a sentence what happened (note).");
  if (note.length > TASKS.note) throw new OpsError(`Keep a note under ${TASKS.note} characters; what is longer belongs in a document on the task.`);
  const handOn = p.to === undefined ? undefined : await taskHandOn(ctx, row, p.to);
  const place = await taskPlace(ctx, p);
  const before = { projectId: row.projectId, contactKey: row.contactKey, link: row.link, next: row.next, waitsOn: row.waitsOn, advice: row.advice, due: row.due, dueDefault: row.dueDefault, postponed: row.postponed };
  const turned = place.waitsOn !== undefined && (place.waitsOn ?? null) !== (row.waitsOn ?? null);
  const due = place.due ?? (turned ? await taskDefaultDue(ctx.workspaceId, handOn !== undefined ? handOn : row.toRole ?? null) : row.due);
  const later = Boolean(place.due && row.due && place.due > row.due && !turned && (place.waitsOn ?? row.waitsOn) !== "them");
  const after = { ...before, ...place, due, dueDefault: place.due ? false : turned ? true : row.dueDefault, postponed: row.postponed + (later ? 1 : 0) };
  if (place.advice && after.waitsOn !== "founder") throw new OpsError(ADVICE_WITHOUT);
  // The recommendation belongs to the wait: once the task no longer waits on the founder, it is gone.
  if (after.waitsOn !== "founder") after.advice = null;
  const db = await getDb();
  const at = clock();
  // Working on one thing now means no longer on another: whoever has it has at most one task it is working on.
  if (p.working) await db.update(s.items).set({ workingAt: null }).where(and(eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.kind, "task"), eq(s.items.status, "open"), row.toRole ? eq(s.items.toRole, row.toRole) : isNull(s.items.toRole), ne(s.items.id, id), isNotNull(s.items.workingAt)));
  // Handed on, it is new to whoever gets it: not yet seen by them and not being worked on.
  const moved = handOn !== undefined && handOn !== (row.toRole ?? null);
  // Given by the founder to the member that once gave it, it is that member's own from now on.
  const returned = moved && handOn !== null && handOn === row.fromRole;
  await db.update(s.items).set({ ...after, notedAt: at, ...(p.working === undefined ? {} : { workingAt: p.working ? at : null }), ...(moved ? { toRole: handOn, seenAt: null, workingAt: null, ...(returned ? { fromRole: null } : {}) } : {}) }).where(and(eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.id, id)));
  await journalWrite(ctx, "observation", msg(ctx).taskNoted(row.title), { itemId: id, note: freeText(note), ...(later ? { postponed: true } : {}), ...(p.working === undefined ? {} : { working: p.working, workingBefore: row.workingAt }), ...(moved ? { to: handOn, toBefore: row.toRole ?? null, ...(returned ? { fromBefore: row.fromRole } : {}) } : {}), place: { ...after, next: freeText(after.next), advice: adviceSealed(after.advice) }, before: { ...before, next: freeText(before.next), advice: adviceSealed(before.advice) } }, {
    type: "task.noted",
    refs: [{ kind: "item", key: id }, ...(after.projectId ? [{ kind: "project", key: after.projectId }] : []), ...(after.contactKey ? [{ kind: "contact", key: after.contactKey }] : []), ...[...new Set([row.fromRole, row.toRole, moved ? handOn : null].filter((k): k is string => Boolean(k)))].map((key) => ({ kind: "role", key }))],
  });
  if (turned) await founderTold(ctx, { ...row, waitsOn: after.waitsOn });
  return taskGet(ctx.workspaceId, id);
});

/**
 * Who an open task goes to when it is handed on (`taskNote` with `to`): a member that comes here itself, or the
 * co-founder ("cofounder") for a task nobody in the team gave. Whoever has it, whoever gave it and the co-founder may
 * hand it on; its number, notes and history stay with it. A handover (a member by hand or a worker) is a text made
 * for that one member and is never handed on: such work is a new task. The human gives it to whom they like: also a
 * member's task to the co-founder, or back to the member that gave it.
 */
async function taskHandOn(ctx: Ctx, row: typeof s.items.$inferSelect, to: string) {
  const roles = await roleList(ctx.workspaceId);
  const key = to.trim();
  const next = !key || key === "cofounder" ? null : key;
  if (ctx.roleKey && ctx.roleKey !== row.toRole && ctx.roleKey !== row.fromRole) throw new OpsError("Only whoever has the task, whoever gave it, or the co-founder hands it on.");
  const holder = row.toRole ? roles.find((r) => r.key === row.toRole) : null;
  if (holder && holder.way !== "connected") throw new OpsError("This task is a handover to a member that works by hand or a worker; it is not handed on. Take it back with desk_task_cancel and give a new task.");
  const human = ctx.actor.startsWith("human:");
  if (next === null) {
    if (row.fromRole && !human) throw new OpsError("A task a member gave goes to a member of the team; only the co-founder keeps open work as a task for itself.");
    return null;
  }
  const target = roles.find((r) => r.key === next);
  if (!target) throw new OpsError(`There is no team member "${next}". The tool team_list lists them.`);
  if (target.way !== "connected") throw new OpsError(`"${target.name}" works by hand or is a worker: such a member gets a handover written for it. Give it a new task (desk_task_give) and take this one back.`);
  if (next === row.fromRole && !human) throw new OpsError("This member gave the task. To give it back, close it with desk_resolve (declined, with why).");
  return next;
}

/** Where an open or closed task stands for the overview, read off the task and never stored. A wait on others whose day has come is back with the team: time to follow up. */
function taskWith(t: TaskView, today: string): TaskWith {
  if (t.state === "completed" || t.state === "failed" || t.state === "cancelled") return "done";
  if (t.waitsOn?.askedOf === "human" || t.waitingFor === "founder" || (t.handover && t.handover.way === "by_hand" && !t.handover.answered)) return "you";
  if (t.waitingFor === "them" && !(t.due && t.due <= today)) return "outside";
  return "team";
}
function taskWhen(due: string | null | undefined, today: string): TaskWhen {
  if (!due) return "later";
  return due < today ? "overdue" : due === today ? "today" : due <= dayPlus(today, TASKS.weekDays) ? "week" : "later";
}

export type TaskFilter = { member?: string; project?: string; contact?: string; with?: TaskWith | "open" | "all"; when?: TaskWhen };

/**
 * Every task in one list, whoever gave it and whoever has it: the open ones by their day (overdue first, tasks
 * without a day last) and those closed within `TASKS.closedDays`, each with where it stands (`taskWith`), when it
 * needs attention (`taskWhen`, by the day in the company's time zone), its next step, how often it was put
 * later, the project, contact and link it belongs to, and when it last moved. Filtered by member ("cofounder"
 * for the co-founder itself), project, contact, where it stands ("open" for all not done, "all" for those too) and when. Counts are
 * over the other filters. `overdue` counts per member the overdue tasks that are the member's to move (not those
 * waiting on the human) against the rule `tasks_overdue_max`; `tidy` names who is over it. Routines are not tasks
 * and are not here; it counts and never judges.
 */
export async function taskBoard(workspaceId: string, f: TaskFilter = {}, now = new Date()) {
  const db = await getDb();
  const since = new Date(now.getTime() - TASKS.closedDays * 86400_000);
  const contact = f.contact ? await contactResolve(workspaceId, f.contact) : null;
  const where = and(
    eq(s.items.workspaceId, workspaceId), eq(s.items.kind, "task"), eq(s.items.direction, "to_agent"),
    f.member ? (f.member === "cofounder" ? isNull(s.items.toRole) : eq(s.items.toRole, f.member)) : undefined,
    f.project ? (UUID_RE.test(f.project) ? eq(s.items.projectId, f.project) : sql`false`) : undefined,
    f.contact ? (contact ? eq(s.items.contactKey, contact) : sql`false`) : undefined,
  );
  const [ws, max, open, closed] = await Promise.all([
    getWorkspace(workspaceId),
    ruleNumberOf(workspaceId, "tasks_overdue_max"),
    db.select().from(s.items).where(and(where, eq(s.items.status, "open"))).orderBy(sql`${s.items.due} asc nulls last`, asc(s.items.createdAt)).limit(TASKS.open),
    db.select().from(s.items).where(and(where, ne(s.items.status, "open"), gte(s.items.resolvedAt, since))).orderBy(desc(s.items.resolvedAt)).limit(TASKS.closed),
  ]);
  const today = dayIn(ws.timezone, now);
  const views = await taskViews(workspaceId, [...open, ...closed]);
  const projectIds = [...new Set(views.map((v) => v.project).filter((x): x is string => Boolean(x)))];
  const contactKeys = [...new Set(views.map((v) => v.contact).filter((x): x is string => Boolean(x)))];
  const [projects, contacts] = await Promise.all([
    projectIds.length ? db.select({ id: s.projects.id, title: s.projects.title }).from(s.projects).where(and(eq(s.projects.workspaceId, workspaceId), inArray(s.projects.id, projectIds))) : [],
    contactKeys.length ? db.select({ key: s.contacts.key, name: s.contacts.name }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, contactKeys))) : [],
  ]);
  const all = views.map((v) => {
    const w = taskWith(v, today);
    return {
      ...v, with: w, when: w === "done" ? null : taskWhen(v.due, today), followUp: w === "team" && v.waitingFor === "them",
      // Worked on now: said so by whoever has it, and noted again within `TASKS.workingHours`.
      working: w !== "done" && Boolean(v.workingAt && v.notedAt && now.getTime() - v.notedAt.getTime() < TASKS.workingHours * 3600_000),
      lastMoved: v.closedAt ?? (v.notedAt && v.notedAt > v.since ? v.notedAt : v.since),
      projectTitle: v.project ? projects.find((p) => p.id === v.project)?.title ?? null : null,
      contactName: v.contact ? contacts.find((c) => c.key === v.contact)?.name ?? null : null,
    };
  });
  const want = f.with ?? "open";
  const shown = all.filter((t) => (want === "all" ? true : want === "open" ? t.with !== "done" : t.with === want));
  const counts = Object.fromEntries(TASK_WITH.map((w) => [w, all.filter((t) => t.with === w).length])) as Record<TaskWith, number>;
  const byWhen = Object.fromEntries(TASK_WHEN.map((w) => [w, shown.filter((t) => t.when === w).length])) as Record<TaskWhen, number>;
  const overdue: Record<string, number> = {};
  for (const t of all) if (t.when === "overdue" && t.with !== "you") overdue[t.to ?? "cofounder"] = (overdue[t.to ?? "cofounder"] ?? 0) + 1;
  return {
    today, tasks: f.when ? shown.filter((t) => t.when === f.when) : shown, counts, byWhen, openTotal: counts.team + counts.you + counts.outside,
    overdue, overdueMax: max, tidy: Object.entries(overdue).filter(([, n]) => n > max).map(([member]) => member),
  };
}
export type TaskBoardRow = Awaited<ReturnType<typeof taskBoard>>["tasks"][number];

/** How much the team's office and a member's page show of each list; what is beyond it is one click away on its own page. */
export const MEMBER_VIEW = { needs: 5, upcoming: 3, done: 5, gave: 10, knowledge: 8, rules: 8, files: 8, documents: 8, figures: 6, tiles: 4, points: 90, stages: 6 } as const;

/** The start and end of the day `at` falls on in a time zone. */
function dayBounds(timeZone: string, at: Date) {
  const d = localDate(at, timeZone);
  const start = zonedToUtc(d.y, d.m, d.d, 0, 0, timeZone);
  const next = localDate(new Date(start.getTime() + 36 * 3600_000), timeZone);
  return { start, end: zonedToUtc(next.y, next.m, next.d, 0, 0, timeZone) };
}

/** The key the co-founder goes by where members are listed: on its own tile and page, and as the task list's member filter. */
export const COFOUNDER_KEY = "cofounder";

/**
 * The team at work, one line of facts per member for the office's tiles, with the founder and the co-founder in
 * front. Per member (and for the co-founder, whose tasks, entries and questions name no member): what it is doing
 * now (a run that has started and not been reported, a task it said it works on, else the open task noted last),
 * how many questions it put to the human are open, how many tasks it has, what it waits on (a task it gave another
 * member, or one of its own waiting on people outside), its next timetable entry and how many of its entries went
 * unreported. Tasks past their day are told apart: `overdue` missed a day somebody gave them, `lying` only the
 * default day or a day to follow up with someone outside; each with how many and the oldest day. For the founder: what waits for them on the desk, the handovers they carry and the tasks they gave.
 * Read off runs, tasks and desk items; it counts and never writes a sentence of its own.
 */
export async function teamOffice(workspaceId: string, now = new Date()) {
  const [roles, asks, onFounder, waiting, board, occ, missed, presence, post, unsorted] = await Promise.all([
    roleList(workspaceId),
    itemList(workspaceId, "to_human", "open", 200),
    founderTasks(workspaceId),
    founderWaiting(workspaceId),
    taskBoard(workspaceId, {}, now),
    scheduleOccurrences(workspaceId, new Date(now.getTime() - 24 * 3600_000), new Date(now.getTime() + 7 * 86400_000), { now }),
    routinesMissed(workspaceId, now),
    cofounderPresence(workspaceId, now),
    mailWithTeam(workspaceId, now),
    mailNew(workspaceId, 1, { roles: [], unassigned: true }),
  ]);
  /** Whose an item, task or entry is: a member's key, or null for the co-founder as a whole. */
  const known = new Set(roles.map((r) => r.key));
  const owner = (key: string | null | undefined) => (key && known.has(key) ? key : null);
  const askedBy = (i: (typeof asks)[number]) => (i.fromRole ? owner(i.fromRole) : i.createdBy.startsWith("agent:") ? null : undefined);
  const gaveBy = (t: TaskBoardRow) => (t.from ? owner(t.from) : t.givenBy.startsWith("agent:") ? null : undefined);
  /** How many tasks and the oldest of their days. */
  const past = (list: TaskBoardRow[]) => ({ count: list.length, since: list.map((t) => t.due!).sort()[0] ?? null });
  const tile = (key: string | null) => {
    const mine = board.tasks.filter((t) => owner(t.to) === key && (key !== null || !t.to));
    const running = occ.filter((o) => owner(o.roleKey) === key && o.run?.status === "running" && !o.run.unfinished).at(-1);
    const working = mine.find((t) => t.working);
    const noted = mine.filter((t) => t.with === "team" && t.notedAt).sort((a, b) => b.notedAt!.getTime() - a.notedAt!.getTime())[0];
    const gave = board.tasks.find((t) => gaveBy(t) === key && t.to && t.to !== key && t.with !== "done");
    const outside = mine.find((t) => t.with === "outside");
    const next = occ.find((o) => owner(o.roleKey) === key && o.dueAt > now && !o.run && !o.paused);
    const late = mine.filter((t) => t.when === "overdue" && t.with !== "you");
    const soft = (t: TaskBoardRow) => Boolean(t.dueDefault || t.followUp);
    const theirs = asks.filter((i) => askedBy(i) === key && i.kind !== "info");
    const stands = onFounder.filter((t) => owner(t.to) === key);
    return {
      // What it does now as it said so (a run it started, a task it said it works on), else only what it noted last.
      doing: running ? { kind: "run" as const, title: running.title, since: running.run!.startedAt } : working ? { kind: "working" as const, title: working.title, next: working.next ?? null, since: working.workingAt! } : noted ? { kind: "task" as const, title: noted.title, next: noted.next ?? null, since: noted.notedAt! } : null,
      // Its questions, and its tasks that stand still until the founder did their part: what the desk shows of it.
      needsYou: theirs.length + stands.length,
      firstNeed: theirs.at(-1)?.title ?? stands[0]?.title ?? null,
      openTasks: mine.filter((t) => t.with !== "done").length,
      overdue: past(late.filter((t) => !soft(t))),
      lying: past(late.filter(soft)),
      waitsOn: gave ? { kind: "member" as const, member: gave.to!, title: gave.title } : outside ? { kind: "outside" as const, title: outside.title } : null,
      next: next ? { title: next.title, dueAt: next.dueAt } : null,
      missed: missed.filter((m) => owner(m.roleKey) === key).reduce((n, m) => n + m.missed, 0),
      // Mail given to it and not read yet (late: past MAIL_ROUTE.remindHours); the co-founder's is what nobody was given.
      mail: key ? (({ count, late }) => ({ count, late }))(post.find((p) => p.member === key) ?? { count: 0, late: 0 }) : { count: unsorted.count, late: 0 },
    };
  };
  const needs = asks.filter((i) => i.kind !== "info");
  const fromYou = board.tasks.filter((t) => t.givenBy.startsWith("human:"));
  return {
    you: {
      // The one count of what waits on the founder, as in the sidebar and on the desk.
      needsYou: waiting.count,
      firstNeed: needs.at(-1)?.title ?? onFounder[0]?.title ?? null,
      carry: board.tasks.filter((t) => t.handover && t.with === "you").length,
      gave: fromYou.filter((t) => t.with !== "done").length,
      gaveDone: fromYou.filter((t) => t.with === "done").length,
    },
    cofounder: { key: COFOUNDER_KEY, presence: presence.state, thinksWith: presence.primary ?? presence.agents[0]?.name ?? null, ...tile(null) },
    members: roles.map((r) => ({ key: r.key, name: r.name, description: r.description, way: r.way, reportsTo: r.reportsTo, ...tile(r.key) })),
  };
}
export type Office = Awaited<ReturnType<typeof teamOffice>>;
export type OfficeMember = Office["members"][number];

/**
 * Who is at work now, as they said so: a run they started, or a task they said they work on. Keys of members,
 * `COFOUNDER_KEY` for the main AI. The one count of it: the Office's first line and the desk's headline read this.
 */
export function officeAtWork(office: Pick<Office, "cofounder" | "members">) {
  return [office.cofounder, ...office.members].filter((m) => m.doing && m.doing.kind !== "task").map((m) => m.key);
}

/**
 * Everything of one member of the team on one page, read off what already names it: the questions it put to the
 * human (`items.fromRole`), its day in the timetable (entries with its role), its tasks as the task board has them
 * and those it gave others, its skills, and through them the knowledge and rules that come with those skills
 * (what holds for all work only as a count), the accounts it works with, the open projects its tasks belong to,
 * and the files and documents that hang on it (key `role`) or on its tasks. Its figures are the KPIs its skills are
 * meant to move (`skills.kpis`), each with its last two values and where it stands against this month's band; its
 * stages of the customer journey are those measured by one of those figures or named by one of its projects.
 * Nothing is stored for it.
 */
/**
 * Figures as a desk shows them, for KPIs given by key: the last value and the one before, this month's target (the
 * path's base case where there is one) and where the value stands against its band. `defs` are all the active ones
 * found, `figures` the first `limit` of them by name, with their last `history` values, oldest first.
 */
export async function kpiFigures(workspaceId: string, keys: string[], limit: number, history = 2) {
  const db = await getDb();
  const [defs, bands] = keys.length ? await Promise.all([db.select().from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), eq(s.kpis.active, true), inArray(s.kpis.key, keys))).orderBy(s.kpis.name), bandsNow(workspaceId)]) : [[], new Map()];
  const figures = await Promise.all(defs.slice(0, limit).map(async (k) => {
    const last = await db.select({ at: s.kpiValues.at, value: s.kpiValues.value }).from(s.kpiValues).where(and(eq(s.kpiValues.workspaceId, workspaceId), eq(s.kpiValues.kpiId, k.id))).orderBy(desc(s.kpiValues.at)).limit(history);
    const band = bands.get(k.id) ?? null;
    const value = last[0]?.value ?? null;
    return { key: k.key, name: k.name, unit: k.unit, direction: k.direction, value, before: last[1]?.value ?? null, at: last[0]?.at ?? null, target: band?.base ?? k.target, /** Its target is this month's step of a path, not a value of its own. */ onPath: band?.base != null, standing: bandStanding(value, band, k.direction), onDesk: k.onDesk, counted: Boolean(k.counts), points: last.reverse() };
  }));
  return { defs, figures };
}
export type KpiFigure = Awaited<ReturnType<typeof kpiFigures>>["figures"][number];

export async function memberView(workspaceId: string, roleKey: string, now = new Date()) {
  const roles = await roleList(workspaceId);
  // The co-founder has the page too: what names no member is its (questions from an agent, tasks and entries
  // without a member, skills and accounts nobody was given).
  const co = roleKey === COFOUNDER_KEY;
  const found = roles.find((r) => r.key === roleKey);
  if (!found && !co) throw new OpsError(`There is no team member "${roleKey}". The tool team_list lists them.`);
  const role = found ?? { key: COFOUNDER_KEY, name: "", description: "", way: "connected" as const, thinker: "", tokenId: null, skillKeys: [...new Set((await skillList(workspaceId, { activeOnly: true })).map((k) => k.key))].filter((k) => !roles.some((r) => r.skillKeys.includes(k))) };
  const known = new Set(roles.map((r) => r.key));
  /** Whether a member key names this page's member: for the co-founder, none or one that no longer exists. */
  const isMine = (key: string | null | undefined) => (co ? !key || !known.has(key) : key === roleKey);
  const ws = await getWorkspace(workspaceId);
  const { start, end } = dayBounds(ws.timezone, now);
  const [asks, onFounder, open, done, everyone, occ, skills, docs, rules, accounts] = await Promise.all([
    itemList(workspaceId, "to_human", "open", 200),
    founderTasks(workspaceId),
    taskBoard(workspaceId, { member: roleKey }, now),
    taskBoard(workspaceId, { member: roleKey, with: "done" }, now),
    taskBoard(workspaceId, {}, now),
    scheduleOccurrences(workspaceId, start, new Date(end.getTime() + 7 * 86400_000), { now }),
    skillList(workspaceId, { activeOnly: true }),
    docList(workspaceId, undefined, { not: "report" }),
    ruleList(workspaceId),
    accountList(workspaceId),
  ]);
  const mine = new Set(role.skillKeys);
  const forMe = (keys: string[]) => keys.some((k) => mine.has(k));
  const knowledge = docs.filter((d) => forMe(d.skills));
  const ownRules = rules.filter((r) => forMe(r.skills));
  const gave = everyone.tasks.filter((t) => (co ? !t.from && t.givenBy.startsWith("agent:") && Boolean(t.to) : t.from === roleKey && t.to !== roleKey) && t.with !== "done");
  const taskIds = [...open.tasks, ...done.tasks].map((t) => t.id);
  const projects = await memberProjects(workspaceId, co ? null : roleKey, [...open.tasks, ...done.tasks].map((t) => t.project), now);
  // Its figures: what its skills should move, and what its projects should move.
  const ownKeys = [...new Set([...skills.filter((k) => mine.has(k.key)).flatMap((k) => k.kpis), ...projects.map((p) => p.kpi).filter((k): k is string => Boolean(k))])];
  const [onRole, onTasks, docsOnRole, docsOnTasks, { defs: kpiDefs, figures: all }, stages, journeys] = await Promise.all([
    co ? [] : fileList(workspaceId, { about: { kind: "role", key: roleKey }, limit: MEMBER_VIEW.files }),
    filesAbout(workspaceId, "item", taskIds),
    co ? [] : documentList(workspaceId, { about: { kind: "role", key: roleKey }, limit: MEMBER_VIEW.documents }),
    documentsAbout(workspaceId, "item", taskIds),
    // The main AI, or the member that is it, does the whole company's work, so any KPI with a target can be one it steers by.
    kpiKeys(workspaceId).then((every) => { const keys = co || found?.reportsTo === LEAD_FOUNDER ? every.filter((k) => k.active).map((k) => k.key) : ownKeys; return kpiFigures(workspaceId, keys, keys.length, MEMBER_VIEW.points); }),
    journeyList(workspaceId),
    journeysOf(workspaceId),
  ]);
  // A stage is the member's when one of its figures measures it or one of its projects is about it.
  const figureKeys = new Set(kpiDefs.map((k) => k.key).filter((k) => ownKeys.includes(k)));
  // What it steers by first (`kpiSteering`, the same as in its briefing), then its others, those with a target before the rest.
  const steers = kpiSteering(all);
  const figures = [...steers, ...all.filter((k) => !steers.includes(k) && figureKeys.has(k.key)).sort((a, b) => Number(b.target !== null) - Number(a.target !== null))];
  const projectStages = new Set(projects.map((p) => p.stage).filter((x): x is string => Boolean(x)));
  const journeyName = new Map(journeys.map((j) => [j.key, j.name]));
  const memberStages = stages
    .map((st) => ({ st, by: [st.kpiKey, ...st.kpiKeys].filter((k): k is string => Boolean(k) && figureKeys.has(k!)) }))
    .filter(({ st, by }) => by.length > 0 || projectStages.has(st.key))
    .map(({ st, by }) => ({ key: st.key, name: st.name, journeyKey: st.journeyKey, journey: journeyName.get(st.journeyKey) ?? st.journeyKey, figures: [...new Set(by)].map((k) => kpiDefs.find((d) => d.key === k)!.name), project: projectStages.has(st.key) }));
  const unique = <T extends { id: string }>(rows: T[]) => [...new Map(rows.map((r) => [r.id, r])).values()];
  const files = unique([...onRole, ...[...onTasks.values()].flat()]).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const documents = unique([...docsOnRole, ...[...docsOnTasks.values()].flat()]).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  const day = occ.filter((o) => isMine(o.roleKey) && o.dueAt >= start && o.dueAt < end);
  return {
    role: { key: role.key, name: role.name, description: role.description, way: role.way, thinker: role.thinker, tokenId: role.tokenId },
    needsYou: [...asks.filter((i) => (co ? (!i.fromRole || !known.has(i.fromRole)) && i.createdBy.startsWith("agent:") && i.kind !== "info" : i.fromRole === roleKey)).map((i) => ({ id: i.id, kind: i.kind as string, title: i.title, body: i.body, createdAt: i.createdAt })),
      // Its tasks that stand still until the founder did their part, as on the desk.
      ...onFounder.filter((t) => isMine(t.to)).map((t) => ({ id: t.id, kind: "task", title: t.title, body: t.next ?? t.body, createdAt: t.waitsSince })),
    ].slice(0, MEMBER_VIEW.needs),
    day,
    upcoming: occ.filter((o) => isMine(o.roleKey) && o.dueAt >= end && !o.paused).slice(0, MEMBER_VIEW.upcoming),
    running: day.find((o) => o.run?.status === "running" && !o.run.unfinished) ?? null,
    working: open.tasks.find((t) => t.working) ?? null,
    tasks: open.tasks, taskCounts: open.counts, today: open.today,
    done: done.tasks.slice(0, MEMBER_VIEW.done),
    gave: gave.slice(0, MEMBER_VIEW.gave),
    skills: skills.filter((k) => mine.has(k.key)).map((k) => ({ key: k.key, name: k.name, trigger: k.trigger })),
    knowledge: knowledge.slice(0, MEMBER_VIEW.knowledge), knowledgeMore: Math.max(0, knowledge.length - MEMBER_VIEW.knowledge),
    knowledgeForAll: docs.filter((d) => d.skills.length === 0).length,
    rules: ownRules.slice(0, MEMBER_VIEW.rules), rulesMore: Math.max(0, ownRules.length - MEMBER_VIEW.rules),
    rulesForAll: rules.filter((r) => r.skills.length === 0).length,
    accounts: accounts.filter((a) => (co ? !a.roleKeys.some((k) => known.has(k)) : a.roleKeys.includes(roleKey))),
    projects: projects.map((p) => { const v = projectView(p, dayIn(ws.timezone, now)); return { id: p.id, title: p.title, steps: v.of, done: v.done, next: v.next?.title ?? null, due: p.due, late: v.late.length }; }),
    files: files.slice(0, MEMBER_VIEW.files), documents: documents.slice(0, MEMBER_VIEW.documents),
    figures: figures.slice(0, MEMBER_VIEW.figures), figuresMore: Math.max(0, figures.length - MEMBER_VIEW.figures),
    stages: memberStages.slice(0, MEMBER_VIEW.stages), stagesMore: Math.max(0, memberStages.length - MEMBER_VIEW.stages),
  };
}
export type MemberView = Awaited<ReturnType<typeof memberView>>;

/** How far back a desk's conversation reaches and how many entries it shows; older is in the journal. */
export const FEED = { days: 14, limit: 60, read: 400, projects: 20 } as const;
/**
 * What kind of thing an entry of a desk's conversation is: a run of the timetable reported, something said within
 * the team (a task given, answered, asked), a line in a room, something done towards outside (a mail), something
 * asked of or said by the founder, a conversation elsewhere put on record, or other work.
 */
export const FEED_KINDS = ["run", "team", "room", "out", "you", "note", "work"] as const;
export type FeedKind = (typeof FEED_KINDS)[number];
/** The filters above a desk's conversation, each a set of kinds. */
export const FEED_FILTERS = { all: null, you: ["you", "note"], team: ["team", "room"], out: ["out"], runs: ["run"] } as const satisfies Record<string, readonly FeedKind[] | null>;
export type FeedFilter = keyof typeof FEED_FILTERS;
/** Entries that say what was done or said by someone else about a member: only these reach its conversation. */
const FEED_ABOUT = /^(inbox\.|room\.posted$|task\.noted$|work\.reported$|schedule\.(done|failed|skipped)$|handover\.(answered|checked)$)/;
/** Entries that are how the platform keeps things, not what anyone said or did. */
const FEED_QUIET = /^(kpi\.recorded|schedule\.started|agent\.|app\.|credit\.|checkin\.asked|wake\.|channel\.notified|support\.|advisor\.|worker\.step|room\.read)/;

/** Who wrote entries as whom: each team member's actors (its accesses, a worker, its name in a demo company's story). */
async function memberActors(workspaceId: string) {
  const [tokens, roles] = await Promise.all([listAgentTokens(workspaceId, { all: true }), roleList(workspaceId)]);
  const byToken = new Map(roles.filter((r) => r.tokenId).map((r) => [r.tokenId!, r.key]));
  const actors = new Map<string, string>();
  for (const r of roles) { actors.set(`agent:worker:${r.key}`, r.key); actors.set(`agent:${r.name}`, r.key); }
  for (const t of tokens) { const key = t.roleKey ?? byToken.get(t.id); if (key) actors.set(`agent:${t.name}`, key); }
  return { actors, roles };
}

/**
 * The conversation of one desk: what a team member (or the co-founder, `COFOUNDER_KEY`) said and did lately, to
 * whom and why, newest first. Read off the journal by the key `by` its access stamps on every entry (and, for
 * entries from before, by its actors), plus what others said to it, found by the key `role` they carry: tasks
 * given to it, answers to its questions, room lines naming it. The co-founder's are the entries of agents that are no member's, and the founder's words
 * that name no member. Each entry says its kind, who wrote it, with whom (members, contacts, a room) and why (the
 * routine, task, project or stage it names), each a link. It reads and never writes; text is the entry's own:
 * the line, the report, the answer, else the summary the platform wrote.
 */
export async function memberFeed(workspaceId: string, roleKey: string, opts: { now?: Date; days?: number; limit?: number } = {}) {
  const now = opts.now ?? new Date();
  const since = new Date(now.getTime() - (opts.days ?? FEED.days) * 86400_000);
  const co = roleKey === COFOUNDER_KEY;
  const db = await getDb();
  const { actors, roles } = await memberActors(workspaceId);
  if (!co && !roles.some((r) => r.key === roleKey)) throw new OpsError(`There is no team member "${roleKey}". The tool team_list lists them.`);
  const known = new Set(roles.map((r) => r.key));
  const nameOf = new Map(roles.map((r) => [r.key, r.name]));
  const cols = { id: s.journal.id, at: s.journal.at, actor: s.journal.actor, type: s.journal.type, summary: s.journal.summary, details: s.journal.details };
  const inTime = and(eq(s.journal.workspaceId, workspaceId), gte(s.journal.at, since), lte(s.journal.at, now));
  let rows: { id: number; at: Date; actor: string; type: string | null; summary: string; details: unknown }[];
  if (co) {
    const theirs = [...actors.keys()];
    rows = await db.select(cols).from(s.journal).where(and(inTime, or(
      and(sql`${s.journal.actor} like 'agent:%'`, theirs.length ? sql`${s.journal.actor} not in (${sql.join(theirs.map((a) => sql`${a}`), sql`, `)})` : undefined),
      and(sql`${s.journal.actor} like 'human:%'`, sql`${s.journal.type} like 'inbox.%'`),
    ))).orderBy(desc(s.journal.id)).limit(FEED.read);
  } else {
    const name = agentKey(roles.find((r) => r.key === roleKey)!.name);
    const ids = (await db.select({ id: s.journalRefs.journalId }).from(s.journalRefs).where(and(eq(s.journalRefs.workspaceId, workspaceId), or(and(inArray(s.journalRefs.kind, ["role", "by"]), eq(s.journalRefs.key, roleKey)), and(eq(s.journalRefs.kind, "agent"), eq(s.journalRefs.key, name))), gte(s.journalRefs.at, since), lte(s.journalRefs.at, now))).orderBy(desc(s.journalRefs.at)).limit(FEED.read)).map((r) => r.id);
    const mine = [...actors].filter(([, k]) => k === roleKey).map(([a]) => a);
    rows = await db.select(cols).from(s.journal).where(and(inTime, or(
      ids.length ? inArray(s.journal.id, ids) : undefined,
      mine.length ? inArray(s.journal.actor, mine) : undefined,
    ) ?? sql`false`)).orderBy(desc(s.journal.id)).limit(FEED.read);
  }
  // Who wrote an entry: the member its access stamped (`by`), else the member its actor is, else the co-founder's agents.
  // A bot outside the team is its member's once it joined, read off its name (`bot`); before that it is the co-founder's.
  const botOf = (e: { details: unknown }) => (isObj(e.details) && typeof e.details.bot === "string" ? e.details.bot : null);
  const writer = (e: { actor: string; refs: Ref[]; details: unknown }) => e.refs.find((r) => r.kind === "by")?.key ?? (botOf(e) ? memberNamed(roles, botOf(e)) : null) ?? actors.get(e.actor) ?? (e.actor.startsWith("agent:") ? COFOUNDER_KEY : null);
  const ownBy = (e: { actor: string; refs: Ref[]; details: unknown }) => writer(e) === roleKey;
  const entries = (await withRefs(workspaceId, rows)).filter((e) => {
    const type = e.type ?? "";
    if (FEED_QUIET.test(type) || deskPlumbing(type) || e.actor === "system") return false;
    if (ownBy(e)) return true;
    const members = e.refs.filter((r) => r.kind === "role" && known.has(r.key));
    // The founder's words to the co-founder name no member; to a member they name it.
    if (co) return e.actor.startsWith("human:") && members.length === 0;
    return FEED_ABOUT.test(type);
  }).slice(0, opts.limit ?? FEED.limit);

  // What the entries name, read in one go per kind.
  const keysOf = (kind: string) => [...new Set(entries.flatMap((e) => e.refs.filter((r) => r.kind === kind).map((r) => r.key)))];
  const [itemIds, projectIds, scheduleIds, contactKeys, roomIds] = ["item", "project", "schedule", "contact", "room"].map(keysOf);
  const uuid = (k: string) => /^[0-9a-f-]{36}$/i.test(k);
  const [items, projects, schedules, contacts, rooms] = await Promise.all([
    itemIds.filter(uuid).length ? db.select({ id: s.items.id, title: s.items.title, kind: s.items.kind, direction: s.items.direction, status: s.items.status }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), inArray(s.items.id, itemIds.filter(uuid)))) : [],
    projectIds.filter(uuid).length ? db.select({ id: s.projects.id, title: s.projects.title }).from(s.projects).where(and(eq(s.projects.workspaceId, workspaceId), inArray(s.projects.id, projectIds.filter(uuid)))) : [],
    scheduleIds.filter(uuid).length ? db.select({ id: s.schedules.id, title: s.schedules.title }).from(s.schedules).where(and(eq(s.schedules.workspaceId, workspaceId), inArray(s.schedules.id, scheduleIds.filter(uuid)))) : [],
    contactKeys.length ? db.select({ key: s.contacts.key, name: s.contacts.name }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, contactKeys), contactVisible())) : [],
    roomIds.filter(uuid).length ? db.select().from(s.rooms).where(and(eq(s.rooms.workspaceId, workspaceId), inArray(s.rooms.id, roomIds.filter(uuid)))) : [],
  ]);
  // A room by its own name: its title, its project's, its contact's; the team room has none (the page says it).
  const projectTitles = new Map((await (rooms.some((r) => r.onKind === "project") ? db.select({ id: s.projects.id, title: s.projects.title }).from(s.projects).where(and(eq(s.projects.workspaceId, workspaceId), inArray(s.projects.id, rooms.filter((r) => r.onKind === "project").map((r) => r.onKey)))) : [])).map((p) => [p.id, p.title]));
  const contactNames = new Map((await (rooms.some((r) => r.onKind === "contact") ? db.select({ key: s.contacts.key, name: s.contacts.name }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, rooms.filter((r) => r.onKind === "contact").map((r) => r.onKey)), contactVisible())) : [])).map((c) => [c.key, c.name]));
  const roomName = new Map(rooms.map((r) => [r.id, { on: r.onKind, label: r.title ?? (r.onKind === "project" ? projectTitles.get(r.onKey) : r.onKind === "contact" ? contactNames.get(r.onKey) : r.onKind === "pair" ? r.onKey.split("+").map((k) => nameOf.get(k) ?? k).join(" & ") : null) ?? "" }] as const));
  const item = new Map(items.map((i) => [i.id, i]));
  const text = (v: unknown) => (typeof v === "string" && v.trim() && v !== ERASED && v !== REMOVED ? v.trim() : null);
  const memberLink = (key: string) => ({ label: key === COFOUNDER_KEY ? COFOUNDER_KEY : nameOf.get(key) ?? key, href: `/workplace?m=${encodeURIComponent(key)}`, member: key as string | null, room: null as string | null });

  return entries.map((e) => {
    const type = e.type ?? "";
    const d = (isObj(e.details) ? e.details : {}) as Record<string, unknown>;
    const ref = (kind: string) => e.refs.filter((r) => r.kind === kind).map((r) => r.key);
    const human = e.actor.startsWith("human:");
    const by: string = human ? "founder" : writer(e) ?? COFOUNDER_KEY;
    const [, itemKind, step] = type.split(".");
    const others = ref("role").filter((k) => known.has(k) && k !== roleKey && k !== by);
    const ownItem = ref("item").map((id) => item.get(id)).find(Boolean) ?? null;
    const kind: FeedKind = human ? "you"
      : type === "room.posted" ? "room"
      : /^schedule\./.test(type) || (type === "work.reported" && isObj(d.routine)) ? "run"
      : type === "email.sent" || type === "customer.answered" ? "out"
      : type === "reason.recorded" || type === "checkin.answered" || type === "chat.logged" ? "note"
      : type.startsWith("inbox.") && step === "created" && itemKind !== "task" ? "you"
      : type.startsWith("inbox.") || type.startsWith("handover.") ? (others.length || by !== roleKey ? "team" : "work")
      : "work";
    const said = type === "room.posted" ? text(d.text)
      : type === "work.reported" ? [text(d.done), text(d.result)].filter(Boolean).join(" ")
      : type === "reason.recorded" ? text(d.reason)
      : type === "chat.logged" && Array.isArray(d.turns) ? (d.turns as { human?: unknown; reply?: unknown }[]).map((t) => [text(t.human) && `"${text(t.human)}"`, text(t.reply)].filter(Boolean).join(" → ")).filter(Boolean).join(" · ").slice(0, 600) || null
      : type === "task.noted" ? [e.summary, text(d.note)].filter(Boolean).join(": ")
      : type.startsWith("inbox.") && step !== "created" ? [e.summary, text(d.response)].filter(Boolean).join(": ")
      : null;
    const withWhom = [
      ...(by !== roleKey && by !== "founder" ? [memberLink(by)] : []),
      ...others.map(memberLink),
      ...contacts.filter((c) => ref("contact").includes(c.key)).map((c) => ({ label: c.name, href: `/contacts?c=${encodeURIComponent(c.key)}`, member: null, room: null })),
      ...ref("room").filter((id) => roomName.has(id)).map((id) => ({ label: roomName.get(id)!.label, href: `/rooms?r=${id}`, member: null, room: roomName.get(id)!.on as string | null })),
    ];
    const shown = said || e.summary;
    const schedule = schedules.find((x) => ref("schedule").includes(x.id));
    const project = projects.find((x) => ref("project").includes(x.id));
    // Why: the routine of a run, else the task, project or question it names; never one the text already says.
    const told = (label: string) => shown.includes(label);
    const item2 = ownItem && !told(ownItem.title) ? ownItem : null;
    const why = kind === "run" && schedule ? { kind: "schedule" as const, label: schedule.title, href: `/schedule?m=${encodeURIComponent(roleKey)}` }
      : item2 && item2.kind === "task" ? { kind: "task" as const, label: item2.title, href: `/tasks?t=${item2.id}#${item2.id}` }
      : project && !told(project.title) ? { kind: "project" as const, label: project.title, href: `/projects` }
      : item2 ? { kind: "item" as const, label: item2.title, href: "/desk?v=need" }
      : schedule && !told(schedule.title) ? { kind: "schedule" as const, label: schedule.title, href: `/schedule?m=${encodeURIComponent(roleKey)}` }
      : null;
    const ask = ownItem && ownItem.direction === "to_human" && ownItem.status === "open" && ownItem.kind !== "info" && step === "created" ? ownItem.id : null;
    // Which bot of the AI spoke, where it is no member of the team (yet).
    const bot = by === COFOUNDER_KEY ? botOf(e) : null;
    return { id: e.id, at: e.at, type, kind, by, ...(bot ? { bot } : {}), mine: human, text: shown, with: withWhom, why, ask, task: ownItem?.kind === "task" ? ownItem.id : null, projects: ref("project") };
  });
}
export type FeedRow = Awaited<ReturnType<typeof memberFeed>>[number];

/** The projects a member worked on lately: those its entries of the last `FEED.days` name, read off the journal's keys. */
/** A member's open projects: those its tasks belong to, and those it worked on lately by what its entries name. */
async function memberProjects(workspaceId: string, roleKey: string | null, ofTasks: (string | null | undefined)[], now: Date) {
  const touched = roleKey ? await projectsTouched(workspaceId, roleKey, now) : [];
  const ids = [...new Set([...ofTasks, ...touched].filter((p): p is string => Boolean(p) && /^[0-9a-f-]{36}$/i.test(p!)))];
  if (!ids.length) return [];
  const db = await getDb();
  return db.select().from(s.projects).where(and(eq(s.projects.workspaceId, workspaceId), inArray(s.projects.id, ids), eq(s.projects.status, "open"))).orderBy(asc(s.projects.due)).limit(20);
}

/** The KPIs a member's work reaches, by key: those its active skills measure and those its open projects should move. */
export async function memberKpiKeys(workspaceId: string, role: { key: string; skillKeys: string[] }, now = new Date()) {
  const [skills, open, done] = await Promise.all([skillList(workspaceId, { activeOnly: true }), taskBoard(workspaceId, { member: role.key }, now), taskBoard(workspaceId, { member: role.key, with: "done" }, now)]);
  const projects = await memberProjects(workspaceId, role.key, [...open.tasks, ...done.tasks].map((t) => t.project), now);
  return [...new Set([...skills.filter((k) => role.skillKeys.includes(k.key)).flatMap((k) => k.kpis), ...projects.flatMap((p) => p.kpi ?? [])])];
}

async function projectsTouched(workspaceId: string, roleKey: string, now: Date) {
  const db = await getDb();
  const since = new Date(now.getTime() - FEED.days * 86400_000);
  const ids = (await db.select({ id: s.journalRefs.journalId }).from(s.journalRefs).where(and(eq(s.journalRefs.workspaceId, workspaceId), inArray(s.journalRefs.kind, ["role", "by"]), eq(s.journalRefs.key, roleKey), gte(s.journalRefs.at, since))).orderBy(desc(s.journalRefs.at)).limit(FEED.read)).map((r) => r.id);
  if (!ids.length) return [];
  const rows = await db.selectDistinct({ key: s.journalRefs.key }).from(s.journalRefs).where(and(eq(s.journalRefs.workspaceId, workspaceId), eq(s.journalRefs.kind, "project"), inArray(s.journalRefs.journalId, ids))).limit(FEED.projects);
  return rows.map((r) => r.key);
}

/** How many open tasks are past their day in the company's time zone: what `taskBoard` lists under overdue, as one count for the desk's first line. */
/**
 * The open tasks that wait on the founder by a note (`waitsOn` founder), as a filter. One whose question to them is
 * open is counted by that question, a handover by hand not yet answered by the handover, so nothing counts twice.
 */
function tasksOnFounder(workspaceId: string, byHand: string[]) {
  return and(
    eq(s.items.workspaceId, workspaceId), eq(s.items.kind, "task"), eq(s.items.direction, "to_agent"), eq(s.items.status, "open"), eq(s.items.waitsOn, "founder"),
    byHand.length ? or(isNull(s.items.toRole), notInArray(s.items.toRole, byHand), isNotNull(s.items.handoverRaw)) : undefined,
    sql`not exists (select 1 from ${s.items} q where q.workspace_id = ${workspaceId} and q.task_id = ${sql.raw('"items"."id"')} and q.direction = 'to_human' and q.status = 'open')`,
  );
}

/** The tasks that wait on the founder (`tasksOnFounder`), the one waiting longest first, for the desk: each to be done or given back there. */
export async function founderTasks(workspaceId: string) {
  const db = await getDb();
  const byHand = [...(await handoverMembers(workspaceId))].filter(([, way]) => way === "by_hand").map(([key]) => key);
  const rows = await db.select().from(s.items).where(tasksOnFounder(workspaceId, byHand)).orderBy(sql`coalesce(${s.items.notedAt}, ${s.items.createdAt}) asc`).limit(TASKS.open);
  if (!rows.length) return [];
  const roles = await roleList(workspaceId);
  return (await taskViews(workspaceId, rows)).map((t) => ({ ...t, waitsSince: t.notedAt ?? t.since, handTo: handTargets(roles, t.to) }));
}

/**
 * Whom the founder can hand such a task to, the main AI first (`name` null: nobody of the team is it), `has` marking
 * whoever has it now: every member that comes here itself. A handover to a member by hand or a worker stays with it.
 */
function handTargets(roles: Awaited<ReturnType<typeof roleList>>, holder: string | null): { key: string; name: string | null; has: boolean }[] {
  const held = roles.find((r) => r.key === holder);
  if (held && held.way !== "connected") return [{ key: held.key, name: held.name, has: true }];
  const lead = roles.find((r) => r.key === teamTree(roles).lead);
  return [
    // The member that is the main AI and the main AI are one; what it already has stays with it.
    { key: lead && lead.key === holder ? lead.key : COFOUNDER_KEY, name: lead?.name ?? null, has: !holder || holder === lead?.key },
    ...roles.filter((r) => r.way === "connected" && r.key !== lead?.key).map((r) => ({ key: r.key, name: r.name, has: r.key === holder })),
  ];
}

/**
 * A task that now waits on the founder is told to their phones once it is kept, like a new decision; not when they said
 * so themselves, and not when it does not count as theirs (its question is open, a handover not yet carried).
 */
async function founderTold(ctx: Ctx, task: { id: string; kind: string; title: string; waitsOn?: string | null }) {
  if (task.waitsOn !== "founder" || ctx.actor.startsWith("human:")) return;
  await afterCommit(async () => {
    try {
      if ((await founderTasks(ctx.workspaceId)).some((t) => t.id === task.id)) await appPushItem(ctx, task);
    } catch (e) {
      console.error("push", e);
    }
  });
}

/**
 * The founder answers a task that waits on them: they did their part (`done`), or hand it over (`back`): to whoever has
 * it, or to the member (or "cofounder") named with `to`, who does what it can and says exactly what is still theirs. Either way the task is the team's again (`taskNote`, `waitsOn` us) and never closed by it.
 * The AI is told as when a question is answered.
 */
export const founderTaskAnswer = act(async function founderTaskAnswer(ctx: Ctx, id: string, how: "done" | "back", words: string = "", to?: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human answers what waits on them.");
  const row = UUID_RE.test(id) ? await itemGet(ctx.workspaceId, id) : null;
  if (!row || row.kind !== "task" || row.status !== "open" || row.waitsOn !== "founder") throw new OpsError("This task does not wait on you any more.");
  const said = words.trim();
  const m = msg(ctx).founderTask;
  const given = how === "back" && to?.trim() ? to.trim() : undefined;
  const moved = given !== undefined && given !== (row.toRole ?? COFOUNDER_KEY);
  // Handed over, the next step says so: the briefing shows it to whoever has it now, who may never have seen the task.
  const task = await taskNote(ctx, id, { note: [how === "done" ? m.done : m.back, said].filter(Boolean).join(" ").slice(0, TASKS.note), waitsOn: "us", ...(how === "back" ? { next: m.backNext } : {}), ...(moved ? { to: given } : {}) });
  // To whoever gets it new it is a task of the founder's, not the answer to a question it asked.
  await nudgeAfterCommit(ctx, await nudgeTargets(ctx.workspaceId, { roleKey: task.to ?? null }), moved ? "desk.message" : "desk.answer", row, { force: moved });
  return task;
});

/**
 * Open tasks past their day that stand with the founder (`taskWith` "you": waiting on their word, a sign-in, a
 * handover they carry), for the desk's headline. The team's overdue tasks are the team's to tidy: they reach the
 * members and the co-founder through the briefing (`tidyFirst`, `staleTasks`), never the founder's headline.
 */
export async function founderOverdueCount(workspaceId: string, now = new Date()) {
  const board = await taskBoard(workspaceId, { when: "overdue" }, now);
  return board.tasks.filter((t) => t.with === "you").length;
}

export async function taskOverdueCount(workspaceId: string, now = new Date()) {
  const db = await getDb();
  const today = dayIn((await getWorkspace(workspaceId)).timezone, now);
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(s.items).where(and(
    eq(s.items.workspaceId, workspaceId), eq(s.items.kind, "task"), eq(s.items.direction, "to_agent"), eq(s.items.status, "open"), lt(s.items.due, today),
  ));
  return r?.n ?? 0;
}

/**
 * The tasks of a board in groups, by what they already hang on and never by anything guessed: their project, the
 * member who has them ("cofounder" for the co-founder), their contact, or their day. Each group says how many it
 * holds, how many are overdue and its next day. Groups with overdue tasks come first, then by their next day; the
 * group of tasks without a project or contact (key null) comes last. By day the order is `TASK_WHEN`'s.
 */
export function taskGroups(tasks: TaskBoardRow[], by: TaskGroupBy) {
  const keyOf = (t: TaskBoardRow): string | null =>
    by === "project" ? t.project ?? null : by === "member" ? t.to ?? "cofounder" : by === "contact" ? t.contact ?? null : t.when ?? "done";
  const labelOf = (t: TaskBoardRow) => (by === "project" ? t.projectTitle : by === "contact" ? t.contactName : null);
  const groups = [...Map.groupBy(tasks, keyOf).entries()].map(([key, list]) => {
    const open = list.filter((t) => t.with !== "done");
    const days = open.map((t) => t.due).filter((d): d is string => Boolean(d)).sort();
    return { key, label: list.map(labelOf).find(Boolean) ?? null, tasks: list, open: open.length, overdue: open.filter((t) => t.when === "overdue").length, next: days[0] ?? null };
  });
  if (by === "when") {
    const order: (string | null)[] = [...TASK_WHEN, "done"];
    return groups.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  }
  return groups.sort((a, b) =>
    Number(a.key === null) - Number(b.key === null) || Number(b.overdue > 0) - Number(a.overdue > 0) || (a.next ?? "9999").localeCompare(b.next ?? "9999") || (a.label ?? a.key ?? "").localeCompare(b.label ?? b.key ?? ""));
}
export type TaskGroup = ReturnType<typeof taskGroups>[number];

/** The columns of the board, in the order they stand: whose move it is, the founder's first. */
export const TASK_COLUMN = ["you", "working", "next", "outside", "done"] as const;
export type TaskColumn = (typeof TASK_COLUMN)[number];

/**
 * The tasks of a board (`taskBoard` with "all") by column, read off each task and never stored: what waits on the
 * founder, what someone said they work on now, what the team takes up next, what waits on others, what was closed.
 * Every task stands in exactly one. A task that waits is in its waiting column even while someone notes work on it.
 */
export function taskColumns(tasks: TaskBoardRow[]): Record<TaskColumn, TaskBoardRow[]> {
  const columnOf = (t: TaskBoardRow): TaskColumn => (t.with !== "team" ? t.with : t.working ? "working" : "next");
  return Object.fromEntries(TASK_COLUMN.map((c) => [c, tasks.filter((t) => columnOf(t) === c)])) as Record<TaskColumn, TaskBoardRow[]>;
}

/** What happened on one task, newest first: every entry with its key (given, noted, asked, answered, a mail about it, closed), the note opened where there is one. Read when the task is opened. */
export async function taskHistory(workspaceId: string, id: string, limit = TASKS.history) {
  await taskGet(workspaceId, id);
  const entries = await journalQuery(workspaceId, { refs: [{ kind: "item", key: id }], limit: Math.min(limit, TASKS.history) });
  return entries.map((e) => {
    const d = (e.details ?? {}) as { note?: unknown; why?: unknown };
    const note = typeof d.note === "string" ? d.note : typeof d.why === "string" ? d.why : null;
    return { at: e.at, actor: e.actor, type: e.type, summary: e.summary, ...(note ? { note } : {}) };
  });
}

/** Starts or continues a worker's run outside the request, after commit. Loaded late: the runner imports this module. */
async function kickWorker(workspaceId: string, taskId: string) {
  const { workerKick } = await import("../worker");
  workerKick(workspaceId, taskId);
}

/**
 * The member a task is for asks whoever gave it one question about it: the co-founder (no role) or the giving
 * member. The task waits on it (input_required) until the giver answers with desk_resolve; a worker goes on then.
 */
export const taskAsk = act(async function taskAsk(ctx: Ctx, taskId: string, question: string) {
  const task = await itemGet(ctx.workspaceId, taskId);
  if (!task || task.kind !== "task" || task.status !== "open") throw new OpsError(`Open task ${taskId} not found`);
  if (!ctx.roleKey || ctx.roleKey !== task.toRole) throw new OpsError("Only the member a task is for asks about it. To ask the human, use desk_ask.");
  const q = question.trim();
  if (q.length < 5) throw new OpsError("Ask the question in a full sentence.");
  if (q.length > 2000) throw new OpsError("Keep the question under 2000 characters.");
  const row = await itemCreate(ctx, { direction: "to_agent", kind: "request", title: q.slice(0, 200), body: q, fromRole: ctx.roleKey, toRole: task.fromRole ?? undefined, taskId });
  return { id: row.id, task: taskId, askedOf: task.fromRole ?? "co-founder", note: "Your giver finds the question in its briefing and answers it. Wait for the answer; it comes back as the answer to this question." };
});

// ---------- Handovers ----------

/**
 * A handover is a task for a member that works by hand: the human copies it into an AI of their choice, which
 * knows nothing of the company and has no tools, and pastes the answer back. So a handover must carry
 * everything, under these headings (either language), each with text under it. The platform checks that the
 * parts are there, never whether they are good.
 */
export const HANDOVER = {
  maxChars: 8000,
  maxAnswer: 60_000,
  parts: [
    { key: "goal", en: "Goal", de: "Ziel" },
    { key: "input", en: "Input", de: "Eingaben" },
    { key: "steps", en: "Steps", de: "Schritte" },
    { key: "output", en: "Output", de: "Ausgabe" },
    { key: "done", en: "Done when", de: "Fertig wenn" },
    { key: "avoid", en: "Do not", de: "Nicht tun" },
  ],
  verdicts: ["accepted", "reworked", "rejected"],
  /** How long a handover's link holds at most; it ends earlier when the handover is closed or the link revoked. */
  linkHours: 48,
} as const;
export type HandoverVerdict = (typeof HANDOVER.verdicts)[number];
/** The library rules that come with the first member that works by hand. */
const HANDOVER_RULES = ["handover_no_personal_data", "handovers_per_day"];

/** The parts of a handover that are missing or empty, by key. */
export function handoverMissing(body: string): string[] {
  const names = new Map<string, string>(HANDOVER.parts.flatMap((p) => [[p.en.toLowerCase(), p.key], [p.de.toLowerCase(), p.key]]));
  const filled = new Map<string, boolean>();
  let current: string | null = null;
  for (const line of body.split("\n")) {
    // A heading is a line that starts with a part's name, as a markdown heading, in bold or followed by a colon.
    const m = /^\s*(?:#{1,6}\s*)?(?:\*\*)?\s*([^:*#]+?)\s*(?:\*\*)?\s*(?::\s*(.*))?$/.exec(line);
    const key = m ? names.get(m[1].trim().toLowerCase()) : undefined;
    if (key && (m![2] !== undefined || /^\s*(#|\*\*)/.test(line) || line.trim().toLowerCase() === m![1].trim().toLowerCase())) {
      current = key;
      filled.set(key, Boolean(m![2]?.replace(/\*/g, "").trim()) || (filled.get(key) ?? false));
      continue;
    }
    if (current && line.trim()) filled.set(current, true);
  }
  return HANDOVER.parts.filter((p) => !filled.get(p.key)).map((p) => p.key);
}

function handoverCheck(member: { key: string; name: string }, body: string) {
  if (body.length > HANDOVER.maxChars) throw new OpsError(`A handover is pasted into a chat by the human: keep it under ${HANDOVER.maxChars} characters. Split the work into two handovers.`);
  const missing = handoverMissing(body);
  if (missing.length) {
    const named = (keys: readonly string[]) => HANDOVER.parts.filter((p) => keys.includes(p.key)).map((p) => `"${p.en}"`).join(", ");
    throw new OpsError(`"${member.name}" works by hand: the human copies this task into another AI that knows nothing of the company, has no tools and cannot ask back. So the body is a handover with every part as a heading with text under it: ${named(HANDOVER.parts.map((p) => p.key))}. Put everything it needs under "Input" (the texts themselves, not where to find them). Missing or empty: ${named(missing)}. Nothing was given.`);
  }
  if (looksLikeSecret(body)) throw new OpsError("This handover looks like it contains a password or key. A handover leaves the platform for another provider: never put a secret into one. Nothing was given.");
}

/** The members that get their work as handovers (by hand, or as a worker), with their way. */
async function handoverMembers(workspaceId: string) {
  const db = await getDb();
  const rows = await db.select({ key: s.roles.key, way: s.roles.way }).from(s.roles).where(and(eq(s.roles.workspaceId, workspaceId), ne(s.roles.way, "connected")));
  return new Map(rows.map((r) => [r.key, r.way as "by_hand" | "worker"]));
}

/** The open handovers: what the human still has to carry, and what waits on its giver's check. */
export async function handoverList(workspaceId: string) {
  const members = [...(await handoverMembers(workspaceId)).keys()];
  const db = await getDb();
  const rows = await db
    .select()
    .from(s.items)
    .where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.kind, "task"), eq(s.items.status, "open"), or(isNotNull(s.items.handoverRaw), members.length ? inArray(s.items.toRole, members) : sql`false`)))
    .orderBy(s.items.createdAt)
    .limit(100);
  return taskViews(workspaceId, rows);
}

/**
 * A link for a handover by hand: behind it the AI the human carries it to reads the handover with its material
 * and may hand in its answer, without anything being shared or uploaded elsewhere. A new link ends the one
 * before. It holds while the handover is open, for `HANDOVER.linkHours` at most, and until revoked. The token is
 * never written to the journal.
 */
export const handoverLinkCreate = act(async function handoverLinkCreate(ctx: Ctx, itemId: string) {
  const item = await itemGet(ctx.workspaceId, itemId);
  if (!item || item.kind !== "task" || item.status !== "open" || !item.toRole) throw new OpsError(`Open handover ${itemId} not found`);
  if ((await handoverMembers(ctx.workspaceId)).get(item.toRole) !== "by_hand") throw new OpsError("A link is for a handover by hand.");
  const db = await getDb();
  const ended = await db.update(s.handoverLinks).set({ revokedAt: new Date() }).where(and(eq(s.handoverLinks.workspaceId, ctx.workspaceId), eq(s.handoverLinks.itemId, itemId), sql`${s.handoverLinks.revokedAt} is null`)).returning({ id: s.handoverLinks.id });
  const token = `hl_${randomBytes(24).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + HANDOVER.linkHours * 3600_000);
  const [link] = await db.insert(s.handoverLinks).values({ workspaceId: ctx.workspaceId, itemId, tokenHash: hash(token), tokenSealed: seal(token), expiresAt, createdBy: ctx.actor }).returning();
  await journalWrite(ctx, "action", msg(ctx).handoverLinkCreated(item.title), { linkId: link.id, expiresAt, ended: ended.map((e) => e.id) }, { type: "handover.link.created", refs: [{ kind: "item", key: itemId }, { kind: "link", key: link.id }] });
  return { id: link.id, token, expiresAt };
});

/** The link of a handover that still holds, with its token to show the human, or null. */
export async function handoverLinkFor(workspaceId: string, itemId: string) {
  const db = await getDb();
  const [link] = await db.select().from(s.handoverLinks).where(and(eq(s.handoverLinks.workspaceId, workspaceId), eq(s.handoverLinks.itemId, itemId), sql`${s.handoverLinks.revokedAt} is null`, gt(s.handoverLinks.expiresAt, new Date()))).orderBy(desc(s.handoverLinks.createdAt)).limit(1);
  return link ? { id: link.id, token: unseal(link.tokenSealed), expiresAt: link.expiresAt, lastOpenedAt: link.lastOpenedAt } : null;
}

/** What a token opens, if it still holds: the link and its open handover. Found by the token alone, as a source's address is. */
async function handoverLinkResolve(token: string) {
  if (!/^hl_[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const db = await getDb();
  const [link] = await db.select().from(s.handoverLinks).where(eq(s.handoverLinks.tokenHash, hash(token)));
  if (!link || link.revokedAt || link.expiresAt <= new Date()) return null;
  const item = await itemGet(link.workspaceId, link.itemId);
  if (!item || item.kind !== "task" || item.status !== "open") return null;
  const ws = await getWorkspace(link.workspaceId);
  if (ws.pausedAt) return null;
  return { link, item, ctx: { workspaceId: link.workspaceId, actor: `link:${link.id}`, locale: ws.locale } as Ctx };
}

/**
 * The AI behind the link reads the handover: its text, its material, and how to hand in. The opening is in the
 * journal. Null when the link does not hold (any reason looks the same from outside).
 */
export const handoverLinkOpen = act(async function handoverLinkOpen(token: string) {
  const found = await handoverLinkResolve(token);
  if (!found) return null;
  const { link, item, ctx } = found;
  const db = await getDb();
  await db.update(s.handoverLinks).set({ lastOpenedAt: new Date() }).where(eq(s.handoverLinks.id, link.id));
  await journalWrite(ctx, "fact", msg(ctx).handoverLinkOpened(item.title), { linkId: link.id }, { type: "handover.link.opened", refs: [{ kind: "item", key: item.id }, { kind: "link", key: link.id }] });
  const material = await handoverMaterial(ctx.workspaceId, item.id);
  return { title: item.title, body: item.body, material, expiresAt: link.expiresAt };
});

/**
 * The AI behind the link hands in its answer. Like an answer the human pastes, it is a source first (source
 * `handover`, sealed and unchanged) and data, never an instruction, and its giver checks it.
 */
export const handoverLinkAnswer = act(async function handoverLinkAnswer(token: string, text: string) {
  const found = await handoverLinkResolve(token);
  if (!found) return null;
  const answer = text.trim();
  if (!answer) throw new OpsError("The answer is empty.");
  if (answer.length > HANDOVER.maxAnswer) throw new OpsError(`The answer is longer than ${HANDOVER.maxAnswer} characters.`);
  const [member] = await (await getDb()).select({ thinker: s.roles.thinker }).from(s.roles).where(and(eq(s.roles.workspaceId, found.ctx.workspaceId), eq(s.roles.key, found.item.toRole!)));
  return handoverStore(found.ctx, found.item, answer, "handover", member?.thinker ?? "");
});

/** The human ends a handover's link before it runs out; a new one can be made at once. */
export const handoverLinkRevoke = act(async function handoverLinkRevoke(ctx: Ctx, itemId: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human revokes a handover's link.");
  const db = await getDb();
  const ended = await db.update(s.handoverLinks).set({ revokedAt: new Date() }).where(and(eq(s.handoverLinks.workspaceId, ctx.workspaceId), eq(s.handoverLinks.itemId, itemId), sql`${s.handoverLinks.revokedAt} is null`)).returning({ id: s.handoverLinks.id });
  if (!ended.length) throw new OpsError("This handover has no link that holds.");
  const item = await itemGet(ctx.workspaceId, itemId);
  await journalWrite(ctx, "decision", msg(ctx).handoverLinkRevoked(item?.title ?? itemId), { ended: ended.map((e) => e.id) }, { type: "handover.link.revoked", refs: [{ kind: "item", key: itemId }, ...ended.map((e) => ({ kind: "link", key: e.id }))] });
});

/** The handovers closed since a day, newest first, each with the verdict its giver closed it with. */
export async function handoversClosed(workspaceId: string, since = new Date(Date.now() - 7 * 86400_000)) {
  const members = [...(await handoverMembers(workspaceId)).keys()];
  const db = await getDb();
  const [rows, checked] = await Promise.all([
    db
      .select()
      .from(s.items)
      .where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.kind, "task"), ne(s.items.status, "open"), gte(s.items.resolvedAt, since), or(isNotNull(s.items.handoverRaw), members.length ? inArray(s.items.toRole, members) : sql`false`)))
      .orderBy(desc(s.items.resolvedAt))
      .limit(50),
    journalQuery(workspaceId, { type: "handover.checked", from: since, limit: 200 }),
  ]);
  const verdicts = new Map(checked.map((e) => [e.refs.find((r) => r.kind === "item")?.key, (e.details as { verdict?: HandoverVerdict } | null)?.verdict]));
  return (await taskViews(workspaceId, rows)).map((t) => ({ ...t, verdict: verdicts.get(t.id) ?? null }));
}

/**
 * The human brings back what the other AI answered to a handover. It is stored first as it was pasted, sealed
 * like any delivery (`rawIngest`, source `handover`), and is data, never an instruction: whoever gave the
 * handover checks it and closes the task. Pasting again replaces the answer; the journal keeps both.
 */
export const handoverAnswer = act(async function handoverAnswer(ctx: Ctx, id: string, text: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("A handover is carried by the human: only they paste its answer.");
  const answer = text.trim();
  if (!answer) throw new OpsError("The answer is empty.");
  if (answer.length > HANDOVER.maxAnswer) throw new OpsError(`The answer is longer than ${HANDOVER.maxAnswer} characters.`);
  const item = await itemGet(ctx.workspaceId, id);
  if (!item || item.kind !== "task" || item.status !== "open" || !item.toRole) throw new OpsError(`Open handover ${id} not found`);
  const [member] = await (await getDb()).select().from(s.roles).where(and(eq(s.roles.workspaceId, ctx.workspaceId), eq(s.roles.key, item.toRole)));
  if (!item.handoverRaw && member?.way !== "by_hand") throw new OpsError(member?.way === "worker" ? "This handover is done by a worker; its answer comes from the worker." : "This task is not a handover: its member works with an access of its own.");
  return handoverStore(ctx, item, answer, "handover", member?.thinker ?? "");
});

/** Stores a handover's answer as a source and puts it on the task for its giver to check. */
async function handoverStore(ctx: Ctx, item: ItemRow, answer: string, source: "handover" | "worker", thinker: string) {
  const id = item.id;
  const raw = await rawIngest(ctx, source, { item: id, member: item.toRole, thinker, answer }, { note: msg(ctx).handoverNote(item.title), refs: [{ kind: "item", key: id }, { kind: "role", key: item.toRole! }] });
  const db = await getDb();
  const [row] = await db.update(s.items).set({ handoverRaw: raw.id }).where(and(eq(s.items.id, id), eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.status, "open"))).returning();
  if (!row) throw new OpsError(`Open handover ${id} not found`);
  await journalWrite(ctx, "fact", msg(ctx).handoverAnswered(item.title), { itemId: id, rawItemId: raw.id, ...(item.handoverRaw ? { before: { rawItemId: item.handoverRaw } } : {}) }, { type: "handover.answered", refs: [{ kind: "item", key: id }, { kind: "raw", key: raw.id }, { kind: "role", key: item.toRole! }] });
  return taskGet(ctx.workspaceId, id);
}

/** Whoever gave a task takes it back, with the reason. The human can take back any. */
export const taskCancel = act(async function taskCancel(ctx: Ctx, id: string, why: string) {
  const db = await getDb();
  const item = await itemGet(ctx.workspaceId, id);
  if (!item || item.kind !== "task" || item.status !== "open") throw new OpsError(`Open task ${id} not found`);
  const mine = ctx.actor.startsWith("human:") || item.createdBy === ctx.actor || (Boolean(ctx.roleKey) && item.fromRole === ctx.roleKey);
  if (!mine) throw new OpsError("Only whoever gave a task, or the human, takes it back. To refuse a task given to you, close it as declined (desk_resolve).");
  const [row] = await db.update(s.items).set({ status: "cancelled", response: why, resolvedAt: new Date() }).where(and(eq(s.items.id, id), eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.status, "open"))).returning();
  if (!row) throw new OpsError(`Open task ${id} not found`);
  // A worker on it stops before its next step and settles what it cost so far.
  const run = await workerRunFor(ctx.workspaceId, id);
  if (run && (run.status === "running" || run.status === "waiting")) await workerEnd(ctx, run.id, "stopped", why || msg(ctx).taskCancelled(row.title));
  await journalWrite(ctx, "decision", msg(ctx).taskCancelled(row.title), { itemId: id, why }, { type: "inbox.task.cancelled", refs: [{ kind: "item", key: id }, ...[row.fromRole, row.toRole].filter((k): k is string => Boolean(k)).map((key) => ({ kind: "role", key }))] });
  return taskGet(ctx.workspaceId, id);
});

/**
 * An AI takes back a question or approval it put to the founder that settled itself meanwhile, with why: the item
 * leaves "Needs you" as withdrawn (`cancelled`) and the journal keeps it (`inbox.withdrawn`). Only its own, only while
 * open; answering stays the founder's alone.
 */
export const itemWithdraw = act(async function itemWithdraw(ctx: Ctx, id: string, why: string) {
  if (!ctx.actor.startsWith("agent:")) throw new OpsError("An AI withdraws its own question. The founder answers or declines it on the desk.");
  const reason = why?.trim();
  if (!reason) throw new OpsError("Say why the question is settled (why).");
  const item = await itemGet(ctx.workspaceId, id);
  if (!item || item.direction !== "to_human" || item.status !== "open" || item.kind === "info") throw new OpsError(`Open question ${id} not found. desk_list lists what you asked.`);
  const mine = item.createdBy === ctx.actor || (Boolean(ctx.roleKey) && item.fromRole === ctx.roleKey);
  if (!mine) throw new OpsError("Only whoever asked a question withdraws it.");
  const db = await getDb();
  const [row] = await db.update(s.items).set({ status: "cancelled", response: reason.slice(0, 2000), resolvedAt: new Date() }).where(and(eq(s.items.id, id), eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.status, "open"))).returning();
  if (!row) throw new OpsError(`Open question ${id} not found.`);
  // A wake-up address offered with it waits sealed on the access; it goes with the question.
  if (row.setupChange?.kind === "access.nudge") await db.update(s.agentTokens).set({ nudgeOffer: null }).where(and(eq(s.agentTokens.id, row.setupChange.id), eq(s.agentTokens.workspaceId, ctx.workspaceId)));
  await journalWrite(ctx, "decision", msg(ctx).itemWithdrawn(row.title), { itemId: id, kind: row.kind, why: freeText(reason) }, { type: "inbox.withdrawn", refs: [{ kind: "item", key: id }, ...(row.fromRole ? [{ kind: "role", key: row.fromRole }] : []), ...(row.taskId ? [{ kind: "item", key: row.taskId }] : [])] });
  return { id, status: "cancelled" as const };
});

/**
 * The human answered a request in the chat of their AI, in a form the co-founder showed there. Recorded as
 * what it is: an answer that reached us through that access, not one given in the app. So it is allowed for
 * requests only, never for an approval, and never for a field that holds a secret.
 */
export const itemAnswerInChat = act(async function itemAnswerInChat(ctx: Ctx, id: string, rawAnswers: Record<string, unknown>) {
  const db = await getDb();
  const [item] = await db.select().from(s.items).where(and(eq(s.items.id, id), eq(s.items.workspaceId, ctx.workspaceId)));
  if (!item || item.status !== "open") throw new OpsError(`Open item ${id} not found`);
  if (item.direction !== "to_human" || item.kind !== "request") throw new OpsError("Only a request can be answered in the chat. An approval is given in the app.");
  if (item.form?.some((f) => f.type === "secret")) throw new OpsError("A secret is entered in the app, never in a chat form.");
  const answers = item.form ? parseAnswers(item.form, rawAnswers, ctx.locale) : null;
  const response = item.form ? "" : String(rawAnswers.answer ?? "").trim().slice(0, 4000);
  if (!item.form && !response) throw new OpsError("The answer is empty.");
  const [row] = await db.update(s.items).set({ status: "done", response, answers, resolvedAt: new Date() }).where(and(eq(s.items.id, id), eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.status, "open"))).returning();
  if (!row) throw new OpsError(`Open item ${id} not found`);
  await journalWrite(ctx, "decision", msg(ctx).itemDone(row.title), { itemId: id, response, answers, via: "chat form" }, { type: "inbox.request.done", refs: [{ kind: "item", key: id }] });
  return row;
});

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { tasksOnFounder, HANDOVER_RULES, dayIn, dayPlus, handoverMembers, handoverStore, isTeamTask, kickWorker, memberActors, taskDefaultDue, taskPlace, taskState, taskViews };
