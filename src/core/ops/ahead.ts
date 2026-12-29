import { getDb, schema as s } from "@/db";
import { and, asc, desc, ne, eq, gt, gte, inArray, isNull, sql } from "drizzle-orm";
import { type Ref } from "../refs";
import { type HintStatus } from "@/db/schema";
import { FormError, parseAnswers } from "../forms";
import { messages } from "../messages";
import { type Ctx, OpsError, act, msg } from "./base";
import { ADVISOR, advisorAllowance, advisorSetup, advisorSpend } from "./advisor";
import { clock } from "./operator";
import { freeText, journalWrite } from "./journal";
import { type OfficeFinding, officeCheck } from "./check";
import { getWorkspace } from "./workspace";
import { contactVisible } from "./contacts";
import { looksLikeSecret } from "./accounts";
import { itemGet } from "./mail";
import { nudgeAfterCommit, nudgeTargets } from "./nudge";
import { ruleList } from "./rules";
import { TASKS, dayIn, dayPlus, founderTasks, taskBoard, taskHistory, taskNote } from "./tasks";
import { planAccount } from "./plans";
import { scheduleEdit, scheduleList, scheduleSetActive } from "./timetable";
import { roleList, skillEdit, skillList } from "./skills";

// ---------- The advisor thinks ahead: a fix worked out before the human asks ----------

/**
 * Where the human switched it on (`advisorAheadSet`), the advisor works out one proposal for each thing the
 * office's check finds (`officeCheck`), on the small model, and shows it where the problem is. It thinks about a
 * problem once, and anew only when the problem looks different or a change that was run did not help. Nothing
 * runs without the human's click, except in the mode "auto": there it does itself what can be taken back and what the
 * human said yes to `autoYes` times of the last `autoOf` (`aheadTrust`), at most `autoPerDay` a day, shown for `ownDays`. `share` is the part of the advisor's monthly allowance it may use, so the
 * human's own questions always have room; `perDay` the most problems it thinks about a day; `steps` how often
 * the model may correct itself. After `restDays` a change that was run and did not help is thought about anew,
 * after `retryHours` a thought that failed. The runner is `core/ahead.ts`.
 *
 * Beside the findings it takes up work that lies (`aheadLying`): a task of the team `overdueDays` past its day (or
 * past it at all once it was put later `postponed` times), a task that waits on the founder without a
 * recommendation and a question to them, each after `waitDays`. Of these at most `openMax` proposals stand open at once.
 */
export const AHEAD = { share: 0.5, perDay: 5, steps: 3, maxTokens: 900, restDays: 3, retryHours: 24, everyMinutes: 60, overdueDays: 3, postponed: 3, waitDays: 2, openMax: 5, moveDays: 30, notes: 8, past: 10, autoOf: 5, autoYes: 4, autoPerDay: 3, ownDays: 7, runs: 5, textChars: 600, addChars: 1500, skillChars: 6000, instructionChars: 3000 } as const;

type Hint = typeof s.advisorHints.$inferSelect;
export type AheadHint = Hint;
/** Work that lies: an open task or question, by its item. `contact` is whom it is about, so an erasure reaches the entry. */
export type AheadLying = { key: string; kind: "task_stuck" | "task_waiting" | "question_open"; itemId: string; days: number; contact?: string };
export type AheadProblem = OfficeFinding | AheadLying;
const isLying = (f: AheadProblem): f is AheadLying => "itemId" in f;
/** What it may propose, as small changes of its own that `aheadCall` turns into one tool call: never a text written anew, only added to or changed in one place. */
export type AheadProposal =
  | { name: "change_skill"; args: { key: string; append?: string; find?: string; with?: string; measures?: string[] } }
  | { name: "add_to_routine"; args: { id: string; text: string } }
  | { name: "pause_routine"; args: { id: string } }
  | { name: "drop_kpi"; args: { key: string } }
  | { name: "move_task"; args: { next: string; due: string; to?: string } }
  | { name: "close_task"; args: { why: string } }
  | { name: "answer_question"; args: { answer?: string; fields?: Record<string, unknown> } };
/** Which changes fit which finding. A silent AI is nothing a change here can mend. */
export const AHEAD_CHANGES: Record<AheadProblem["kind"], AheadProposal["name"][]> = {
  kpi_misnamed: ["change_skill", "add_to_routine"],
  kpi_unmeasured: ["change_skill", "add_to_routine", "drop_kpi"],
  kpi_quiet: ["change_skill", "add_to_routine", "drop_kpi"],
  routine_failing: ["change_skill", "add_to_routine", "pause_routine"],
  ai_silent: [],
  task_stuck: ["move_task", "close_task"],
  task_waiting: ["move_task", "close_task"],
  question_open: ["answer_question"],
};

/**
 * What the advisor may do by itself in the mode "auto", by the kind of change: only what can be taken back. Never an
 * answer in the human's name, a task closed, a KPI taken off, or a task taken from the founder's hands (`task_waiting`).
 */
export const AHEAD_AUTO = ["change_skill", "add_to_routine", "pause_routine", "move_task"] as const satisfies AheadProposal["name"][];
export type AheadAuto = (typeof AHEAD_AUTO)[number];

const hintRefs = (h: Pick<Hint, "id" | "finding">): Ref[] => {
  const f = h.finding as unknown as AheadProblem;
  if (isLying(f)) return [{ kind: "advisor", key: h.id }, { kind: "item", key: f.itemId }, ...(f.contact ? [{ kind: "contact", key: f.contact }] : [])];
  return [{ kind: "advisor", key: h.id }, ...(f.kind === "ai_silent" ? [] : [f.kind === "routine_failing" ? { kind: "schedule", key: f.scheduleId } : { kind: "kpi", key: f.kpi }])];
};
/** What makes a problem the same one: not how long it stands, but what it is. */
const lookOf = (f: AheadProblem) => (f.kind === "kpi_misnamed" ? `${f.kind}:${f.scheduleId}:${f.figure}` : f.kind);
const onlyHuman = (ctx: Ctx) => {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human decides about what the advisor worked out.");
};

/** The human sets how far the advisor thinks ahead: not at all, proposing, or also doing small things itself (`aheadTrust` says which). */
export const advisorAheadSet = act(async function advisorAheadSet(ctx: Ctx, advisorAhead: "off" | "suggest" | "auto") {
  onlyHuman(ctx);
  const before = (await getWorkspace(ctx.workspaceId)).advisorAhead;
  if (before === advisorAhead) return { advisorAhead };
  await (await getDb()).update(s.workspaces).set({ advisorAhead }).where(eq(s.workspaces.id, ctx.workspaceId));
  await journalWrite(ctx, "decision", msg(ctx).aheadSet(advisorAhead), { advisorAhead, before: { advisorAhead: before } }, { type: "advisor.ahead_set" });
  return { advisorAhead };
});

/** The companies whose advisor thinks ahead: ids only, for the tick. */
export async function aheadWorkspaces() {
  const db = await getDb();
  return (await db.select({ id: s.workspaces.id }).from(s.workspaces).where(and(ne(s.workspaces.advisorAhead, "off"), isNull(s.workspaces.pausedAt))).limit(1000)).map((w) => w.id);
}

/** What thinking ahead may still cost the account this month, in US dollars: its share, and never more than the advisor has left. */
export async function aheadLeft(workspaceId: string, now = clock()) {
  const db = await getDb();
  const { ids } = await planAccount(await getWorkspace(workspaceId));
  const month = new Date(`${now.toISOString().slice(0, 7)}-01T00:00:00Z`);
  const [row] = await db.select({ used: sql<number>`coalesce(sum(${s.advisorHints.cost}), 0)::float8` }).from(s.advisorHints).where(and(inArray(s.advisorHints.workspaceId, ids), gte(s.advisorHints.createdAt, month)));
  const all = await advisorAllowance(workspaceId);
  return Math.max(0, Math.min(all.left, all.limit * AHEAD.share - row.used));
}

/** The items open hints are about that are still open themselves. */
async function openItems(workspaceId: string, hints: Hint[]) {
  const ids = hints.flatMap((h) => { const f = h.finding as unknown as AheadProblem; return isLying(f) ? [f.itemId] : []; });
  if (!ids.length) return new Map<string, typeof s.items.$inferSelect>();
  const rows = await (await getDb()).select().from(s.items).where(and(eq(s.items.workspaceId, workspaceId), inArray(s.items.id, ids), eq(s.items.status, "open")));
  return new Map(rows.map((r) => [r.id, r]));
}

const openHints = async (workspaceId: string) => (await getDb()).select().from(s.advisorHints).where(and(eq(s.advisorHints.workspaceId, workspaceId), isNull(s.advisorHints.closedAt))).orderBy(desc(s.advisorHints.createdAt)).limit(100);

/** Whether a problem that still stands is to be thought about anew. */
function again(h: Hint, look: string, now: Date) {
  const hours = (now.getTime() - (h.decidedAt ?? h.createdAt).getTime()) / 3600_000;
  if (h.status === "thinking") return hours >= 1; // a server restart left it behind
  if (h.status === "failed") return hours >= AHEAD.retryHours;
  // A change that was run gets its time, whatever the problem looks like meanwhile; then it did not help.
  if (h.status === "running" || h.status === "done" || h.status === "broke") return hours >= AHEAD.restDays * 24;
  return h.look !== look;
}

/**
 * Open work that lies, longest first. Left out: what someone works on now, handovers and workers' tasks (they have
 * their own way), the platform's own tasks (their cause is a finding, or a step of settling in), a task whose question
 * is open (the question is what lies), one that has a recommendation already, approvals (the yes is one click already
 * and is the human's judgement), questions that can wait, and anything that asks for or holds a secret or is about a
 * restricted person.
 */
export async function aheadLying(workspaceId: string, now = clock()): Promise<AheadLying[]> {
  const db = await getDb();
  const [board, waiting, questions, roles] = await Promise.all([
    taskBoard(workspaceId, { with: "open" }, now), founderTasks(workspaceId),
    db.select().from(s.items).where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.direction, "to_human"), eq(s.items.kind, "request"), eq(s.items.status, "open"), eq(s.items.canWait, false), isNull(s.items.setupChange))).orderBy(asc(s.items.createdAt)).limit(TASKS.open),
    roleList(workspaceId),
  ]);
  const since = (at: Date) => (now.getTime() - at.getTime()) / 86400_000;
  const itself = (to: string | null) => !to || roles.some((x) => x.key === to && x.way === "connected");
  const found: (AheadLying & { text: string })[] = [];
  for (const q of questions) {
    if (since(q.createdAt) < AHEAD.waitDays || q.form?.some((x) => x.type === "secret")) continue;
    found.push({ key: `question:${q.id}`, kind: "question_open", itemId: q.id, days: since(q.createdAt), text: `${q.title}\n${q.body}`, ...(q.contactKey ? { contact: q.contactKey } : {}) });
  }
  const mine = (x: { handover?: unknown; givenBy: string; to: string | null }) => !x.handover && x.givenBy !== "system" && itself(x.to);
  for (const x of waiting) {
    if (!mine(x) || x.advice || since(x.waitsSince) < AHEAD.waitDays) continue;
    found.push({ key: `task:${x.id}`, kind: "task_waiting", itemId: x.id, days: since(x.waitsSince), text: `${x.title}\n${x.body}`, ...(x.contact ? { contact: x.contact } : {}) });
  }
  for (const x of board.tasks) {
    if (x.with !== "team" || x.waitsOn || x.working || !x.due || !mine(x)) continue;
    const late = (Date.parse(board.today) - Date.parse(x.due)) / 86400_000;
    if (late < (x.postponed && x.postponed >= AHEAD.postponed ? 1 : AHEAD.overdueDays)) continue;
    found.push({ key: `task:${x.id}`, kind: "task_stuck", itemId: x.id, days: late, text: `${x.title}\n${x.body}`, ...(x.contact ? { contact: x.contact } : {}) });
  }
  const about = [...new Set(found.flatMap((f) => f.contact ?? []))];
  const seen = new Set(about.length ? (await db.select({ key: s.contacts.key }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, about), contactVisible()))).map((c) => c.key) : []);
  return found.filter((f) => !looksLikeSecret(f.text) && (!f.contact || seen.has(f.contact))).sort((a, b) => b.days - a.days).map(({ text: _, ...f }) => f);
}

/**
 * Brings the open hints in line with what the check finds now: one whose problem is gone is closed, and each
 * problem not thought about yet is taken up (one row, so two servers never think about the same one), as far
 * as the day and the month allow. Hands back what is to be thought about. While the AI is silent that is the
 * cause of the rest, so nothing else is taken up.
 */
export const aheadSync = act(async function aheadSync(ctx: Ctx, now: Date = clock()) {
  const ws = await getWorkspace(ctx.workspaceId);
  if (ws.advisorAhead === "off") return [];
  const db = await getDb();
  const [office, lying] = await Promise.all([officeCheck(ctx.workspaceId, now), aheadLying(ctx.workspaceId, now)]);
  const found: AheadProblem[] = [...office, ...lying];
  const standing = new Set(found.map((f) => f.key));
  const m = msg(ctx);
  const open = new Map<string, Hint>();
  const hints = await openHints(ctx.workspaceId);
  const alive = await openItems(ctx.workspaceId, hints);
  for (const h of hints) {
    const f = h.finding as unknown as AheadProblem;
    // A task put on its way is settled once it is closed, not already because it has a new day.
    if (standing.has(h.key) || (isLying(f) && h.status === "done" && alive.has(f.itemId))) { open.set(h.key, h); continue; }
    await db.update(s.advisorHints).set({ closedAt: now, gone: true }).where(eq(s.advisorHints.id, h.id));
    await journalWrite(ctx, "fact", m.aheadGone(h.title), { hint: h.id, key: h.key, status: h.status }, { type: "advisor.hint_closed", refs: hintRefs(h) });
  }
  const silent = found.filter((f) => f.kind === "ai_silent");
  const due = (silent.length ? silent : found).filter((f) => { const h = open.get(f.key); return !h || again(h, lookOf(f), now); });
  if (!due.length) return [];
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.advisorHints).where(and(eq(s.advisorHints.workspaceId, ctx.workspaceId), gte(s.advisorHints.createdAt, new Date(now.getTime() - 86400_000))));
  // Advice that needs no model costs nothing and is never held back.
  let room = advisorSetup() && (await aheadLeft(ctx.workspaceId, now)) > 0 ? Math.max(0, AHEAD.perDay - n) : 0;
  let lyingRoom = AHEAD.openMax - [...open.values()].filter((h) => h.status === "ready" && isLying(h.finding as unknown as AheadProblem)).length;
  const taken: Hint[] = [];
  for (const f of due) {
    if (isLying(f) && lyingRoom <= 0) continue;
    if (f.kind !== "ai_silent" && room-- <= 0) continue;
    if (isLying(f)) lyingRoom--;
    const old = open.get(f.key);
    if (old) await db.update(s.advisorHints).set({ closedAt: now }).where(eq(s.advisorHints.id, old.id));
    const title = isLying(f) ? alive.get(f.itemId)?.title ?? (await itemGet(ctx.workspaceId, f.itemId))?.title ?? "" : f.kind === "ai_silent" ? m.aheadSilentTitle(f.ai, Math.floor(f.days)) : m.checkTask(f).title;
    const [row] = await db.insert(s.advisorHints).values({ workspaceId: ctx.workspaceId, key: f.key, look: lookOf(f), title: title.slice(0, 200), finding: { ...f }, createdAt: now }).onConflictDoNothing().returning();
    if (!row) continue;
    await journalWrite(ctx, "observation", m.aheadBegun(row.title), { hint: row.id, ...f, ...(old ? { before: { hint: old.id, status: old.status } } : {}) }, { type: "advisor.ahead", refs: hintRefs(row) });
    taken.push(row);
  }
  return taken;
});

/** Addresses, phone and account numbers taken out of what goes to the model; names in running text and the ids a proposal needs stay. */
export const aheadMask = (text: string) => text.split(/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/gi).map((part, i) => (i % 2 ? part : maskPart(part))).join("");
const maskPart = (text: string) => text
  .replace(/[^\s<>()"',;:]+@[^\s<>()"',;:]+\.[a-z]{2,}/gi, "[email]")
  .replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g, "[number]")
  .replace(/\+?\(?\d[\d\s/().-]{7,}\d/g, (m) => (m.replace(/\D/g, "").length >= 9 ? "[number]" : m));

/** What the model gets to think about one lying task or question: what it says, what happened on it, the project, the company's plan and rules, who is in the team, and how the founder answered before. */
async function lyingContext(workspaceId: string, f: AheadLying, now: Date) {
  const item = await itemGet(workspaceId, f.itemId);
  if (!item) return "";
  const db = await getDb();
  const cut = (v: string | null | undefined, n: number) => { const t = v ?? ""; return t.length > n ? `${t.slice(0, n)}… (cut)` : t; };
  const of = item.kind === "task" ? item : item.taskId ? await itemGet(workspaceId, item.taskId) : null;
  const [ws, roles, rules, notes, project, past] = await Promise.all([
    getWorkspace(workspaceId), roleList(workspaceId), ruleList(workspaceId),
    of ? taskHistory(workspaceId, of.id) : [],
    of?.projectId ? db.select({ title: s.projects.title, goal: s.projects.goal }).from(s.projects).where(and(eq(s.projects.workspaceId, workspaceId), eq(s.projects.id, of.projectId))) : [],
    f.kind === "question_open" ? db.select({ title: s.items.title, response: s.items.response, answers: s.items.answers }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.direction, "to_human"), eq(s.items.kind, "request"), eq(s.items.status, "done"), isNull(s.items.setupChange))).orderBy(desc(s.items.resolvedAt)).limit(AHEAD.past) : [],
  ]);
  const taskLines = (x: typeof item) => `"${x.title}"\n${cut(x.body, AHEAD.instructionChars)}\nIts next step: ${x.next ?? "(none)"}\nIts day: ${x.due ?? "(none)"}, put later ${x.postponed} times\nWaits on: ${x.waitsOn ?? "us"}\nWho has it: ${x.toRole ?? "the main AI"}`;
  const parts = [`Today is ${dayIn(ws.timezone, now)}.`];
  if (item.kind === "task") parts.push(`The task:\n${taskLines(item)}`);
  else {
    parts.push(`The question to the founder:\n"${item.title}"\n${cut(item.body, AHEAD.instructionChars)}`);
    if (item.form) parts.push(`It is answered in these fields:\n${item.form.map((x) => `- ${x.name} (${x.type}${x.required ? ", required" : ""}): ${x.label}${x.options ? ` | one of: ${x.options.join(" / ")}` : ""}${x.help ? ` | ${x.help}` : ""}`).join("\n")}`);
    if (of) parts.push(`The task that waits on it:\n${taskLines(of)}`);
  }
  const moved = notes.filter((n) => !n.type?.startsWith("advisor.")).slice(0, AHEAD.notes);
  if (moved.length) parts.push(`What happened on the task, newest first:\n${moved.map((n) => `- ${n.at.toISOString().slice(0, 10)} ${n.summary}${n.note ? `: ${cut(n.note, AHEAD.textChars)}` : ""}`).join("\n")}`);
  if (project[0]) parts.push(`Its project: ${project[0].title}\n${cut(project[0].goal, AHEAD.textChars)}`);
  if (ws.mandate) parts.push(`The company's plan:\n${cut(ws.mandate, AHEAD.instructionChars)}`);
  if (rules.length) parts.push(`The company's rules:\n${rules.slice(0, 40).map((x) => `- ${x.title}${x.text ? `: ${cut(x.text, 200)}` : ""}`).join("\n")}`);
  const others = roles.filter((x) => x.way === "connected");
  if (item.kind === "task") parts.push(`The team:\n${others.map((x) => `- ${x.name} [key ${x.key}]: ${cut(x.description, 200)}`).join("\n") || "(only the main AI)"}`);
  const said = past.filter((x) => (x.response?.trim() || x.answers) && !looksLikeSecret(`${x.response} ${JSON.stringify(x.answers)}`));
  if (said.length) parts.push(`What the founder answered to earlier questions, newest first:\n${said.map((x) => `- ${x.title} -> ${cut([x.response, x.answers ? JSON.stringify(x.answers) : ""].filter(Boolean).join(" "), 300)}`).join("\n")}`);
  return aheadMask(parts.join("\n\n"));
}

/** What the model gets to think about one finding: the problem, and the skills, routines and reports it hangs on. Nothing of customers' data beyond what a run's report says. */
export async function aheadContext(workspaceId: string, f: AheadProblem, now = clock()) {
  if (isLying(f)) return lyingContext(workspaceId, f, now);
  const [skills, plans] = await Promise.all([skillList(workspaceId, { activeOnly: true }), scheduleList(workspaceId)]);
  const db = await getDb();
  const cut = (v: string | null | undefined, n: number) => { const t = v ?? ""; return t.length > n ? `${t.slice(0, n)}… (cut)` : t; };
  const active = plans.filter((p) => p.active);
  const routineLine = (p: (typeof plans)[number]) => `- "${p.title}" [id ${p.id}]${p.skillKey ? `, runs the skill ${p.skillKey}` : ""}${p.managed ? ", its instructions are the skill's" : ""}`;
  const skillLine = (k: (typeof skills)[number]) => `- ${k.name} [key ${k.key}]: ${cut(k.summary, 160)}${k.kpis.length ? ` Measures: ${k.kpis.join(", ")}` : ""}`;
  const skillWhole = (k: (typeof skills)[number]) => `The skill ${k.name} [key ${k.key}], which measures ${k.kpis.join(", ") || "no KPI"}:\n${cut(k.body, AHEAD.skillChars)}`;
  const parts: string[] = [];
  if (f.kind === "kpi_misnamed" || f.kind === "routine_failing") {
    const p = plans.find((x) => x.id === f.scheduleId);
    const k = p?.skillKey ? skills.find((x) => x.key === p.skillKey) : undefined;
    if (p) parts.push(`The routine:\n${routineLine(p)}${p.runsIn ? `\nIt still runs elsewhere: ${p.runsIn}` : ""}\nIts own instructions:\n${cut(p.instructions, AHEAD.instructionChars) || "(none)"}`);
    if (k) parts.push(skillWhole(k));
    const runs = await db.select({ dueAt: s.scheduleRuns.dueAt, status: s.scheduleRuns.status, summary: s.scheduleRuns.summary, notable: s.scheduleRuns.notable, deviation: s.scheduleRuns.deviation, figures: s.scheduleRuns.figures }).from(s.scheduleRuns).where(and(eq(s.scheduleRuns.workspaceId, workspaceId), eq(s.scheduleRuns.scheduleId, f.scheduleId))).orderBy(desc(s.scheduleRuns.dueAt)).limit(AHEAD.runs);
    parts.push(`Its last runs, newest first:\n${runs.map((r) => `- ${r.dueAt.toISOString().slice(0, 16)} ${r.status}: ${cut(r.summary, AHEAD.textChars) || "(no words)"}${r.notable ? ` | Notable: ${cut(r.notable, AHEAD.textChars)}` : ""}${r.deviation ? ` | Did otherwise: ${cut(r.deviation, AHEAD.textChars)}` : ""}${r.figures ? ` | Figures: ${JSON.stringify(r.figures)}` : ""}`).join("\n") || "(none)"}`);
  } else if (f.kind !== "ai_silent") {
    const measuring = skills.filter((k) => k.kpis.includes(f.kpi)).slice(0, 2);
    parts.push(...measuring.map(skillWhole));
    parts.push(`The active skills:\n${skills.slice(0, 40).map(skillLine).join("\n") || "(none)"}`);
    parts.push(`The active routines:\n${active.slice(0, 40).map(routineLine).join("\n") || "(none)"}`);
  }
  return aheadMask(parts.join("\n\n"));
}

/** A proposal for a lying task or question, checked against how it stands now. An answer leaves no field open that it does not name. */
async function lyingCall(workspaceId: string, f: AheadLying, p: { name: string; args: Record<string, unknown> }): Promise<{ tool: string; args: Record<string, unknown> }> {
  const row = await itemGet(workspaceId, f.itemId);
  if (!row || row.status !== "open") throw new OpsError("This is closed already.");
  const str = (k: string) => (typeof p.args[k] === "string" ? (p.args[k] as string).trim() : "");
  const short = (k: string, max: number) => { if (str(k).length > max) throw new OpsError(`${k} is too long: at most ${max} characters.`); return str(k); };
  if (p.name === "answer_question") {
    const answer = short("answer", AHEAD.addChars);
    if (!row.form) {
      if (!answer) throw new OpsError("answer is missing.");
      return { tool: "answer", args: { response: answer, answers: {} } };
    }
    const fields = (p.args.fields && typeof p.args.fields === "object" ? p.args.fields : {}) as Record<string, unknown>;
    const open = row.form.filter((x) => (x.required || x.type === "boolean" || x.type === "choice") && (fields[x.name] === undefined || fields[x.name] === ""));
    if (open.length) throw new OpsError(`fields must answer ${open.map((x) => x.name).join(", ")}.`);
    try {
      parseAnswers(row.form, fields, messages("en"));
    } catch (e) {
      if (e instanceof FormError) throw new OpsError(e.message);
      throw e;
    }
    const kept = Object.fromEntries(row.form.filter((x) => fields[x.name] !== undefined).map((x) => [x.name, fields[x.name]]));
    if (!Object.keys(kept).length) throw new OpsError("fields is missing: a value for each field you can answer.");
    return { tool: "answer", args: { response: answer, answers: kept } };
  }
  // Since the proposal someone took it up, or it no longer waits on the founder: then it is no longer what was judged.
  if ((row.waitsOn === "founder") !== (f.kind === "task_waiting")) throw new OpsError("This task stands differently by now.");
  if (p.name === "close_task") {
    if (!short("why", 500)) throw new OpsError("why is missing.");
    return { tool: "desk_resolve", args: { why: str("why") } };
  }
  const next = short("next", TASKS.next), due = str("due"), to = str("to");
  if (!next) throw new OpsError("next is missing: the one next step.");
  const today = dayIn((await getWorkspace(workspaceId)).timezone, clock());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || Number.isNaN(Date.parse(due)) || due > dayPlus(today, AHEAD.moveDays)) throw new OpsError(`due must be a day (YYYY-MM-DD) from today on, at most ${AHEAD.moveDays} days ahead.`);
  if (to && to !== row.toRole) {
    const target = (await roleList(workspaceId)).find((x) => x.key === to);
    if (!target || target.way !== "connected" || to === row.fromRole) throw new OpsError(`The task cannot go to "${to}": give the key of a member in the list, or leave to out.`);
  }
  // The human may say yes days later: a day that passed meanwhile is today.
  return { tool: "desk_task_note", args: { next, due: due < today ? today : due, ...(to && to !== row.toRole ? { to } : {}), ...(f.kind === "task_waiting" ? { waitsOn: "us" } : {}) } };
}

const once = (text: string, find: string) => text.split(find).length === 2;

/**
 * Turns a proposal into the one tool call that makes it, from how things stand now: asked when the model
 * proposes (what does not fit goes back to it) and again when the human runs it, so a skill changed since is
 * never overwritten. Text is only added or changed in one place, and a KPI a skill measures is never dropped.
 */
export async function aheadCall(workspaceId: string, f: AheadProblem, p: { name: string; args: Record<string, unknown> }): Promise<{ tool: string; args: Record<string, unknown> }> {
  if (!(AHEAD_CHANGES[f.kind] as string[]).includes(p.name)) throw new OpsError(`${p.name} does not fit this problem.`);
  if (/\[(email|number)\]/.test(JSON.stringify(p.args))) throw new OpsError("[email] and [number] stand for something you were not shown: write without them.");
  if (isLying(f)) return lyingCall(workspaceId, f, p);
  const str = (k: string) => (typeof p.args[k] === "string" ? (p.args[k] as string).trim() : "");
  const short = (k: string) => { if (str(k).length > AHEAD.addChars) throw new OpsError(`${k} is too long: at most ${AHEAD.addChars} characters.`); return str(k); };
  const own = f.kind === "kpi_misnamed" || f.kind === "routine_failing" ? (await scheduleList(workspaceId)).find((x) => x.id === f.scheduleId) : undefined;
  if (p.name === "drop_kpi") {
    if (!("kpi" in f) || str("key") !== f.kpi) throw new OpsError("Only the KPI this problem is about can be taken off.");
    return { tool: "kpi_remove", args: { key: f.kpi } };
  }
  if (p.name === "change_skill") {
    const k = (await skillList(workspaceId, { activeOnly: true })).find((x) => x.key === str("key"));
    if (!k) throw new OpsError(`There is no active skill with the key "${str("key")}".`);
    if (own && own.skillKey !== k.key) throw new OpsError("Change only the skill this routine runs.");
    const append = short("append"), find = typeof p.args.find === "string" ? p.args.find : "", put = typeof p.args.with === "string" ? p.args.with : "";
    if (find && !once(k.body, find)) throw new OpsError("find must be text that stands exactly once in the skill's body.");
    if (find && !put.trim()) throw new OpsError("with is missing: what stands there instead.");
    if (put.length > AHEAD.addChars) throw new OpsError(`with is too long: at most ${AHEAD.addChars} characters.`);
    const wanted = Array.isArray(p.args.measures) ? p.args.measures.map(String) : [];
    if (wanted.length && (!("kpi" in f) || wanted.some((x) => x !== f.kpi))) throw new OpsError("measures may only name the KPI this problem is about.");
    const added = wanted.filter((x) => !k.kpis.includes(x));
    if (!append && !find && !added.length) throw new OpsError("That changes nothing: give append, find and with, or a KPI in measures the skill does not name yet.");
    return { tool: "skill_save", args: { key: k.key, ...(append ? { append: `\n\n${append}` } : {}), ...(find ? { replace: [{ find, with: put }] } : {}), ...(added.length ? { kpis: [...k.kpis, ...added] } : {}) } };
  }
  const plan = (await scheduleList(workspaceId)).find((x) => x.id === str("id") && x.active);
  if (!plan) throw new OpsError(`There is no active routine with the id "${str("id")}".`);
  if (own && own.id !== plan.id) throw new OpsError("Change only the routine this problem is about.");
  if (p.name === "pause_routine") return { tool: "timetable_pause", args: { id: plan.id, active: false } };
  if (plan.managed) throw new OpsError(`This routine takes its instructions from the skill ${plan.skillKey}: change that with change_skill.`);
  if (!short("text")) throw new OpsError("text is missing: what is added to the routine's instructions.");
  return { tool: "timetable_save", args: { id: plan.id, instructions: [plan.instructions, str("text")].filter(Boolean).join("\n\n") } };
}

/** What came of thinking about one problem: a change to run, advice, nothing, or that the model failed; with what it cost. */
export const aheadStore = act(async function aheadStore(ctx: Ctx, id: string, r: { status: "ready" | "none" | "failed"; text?: string; call?: AheadProposal | null; tokensIn?: number; tokensOut?: number; cost?: number; error?: string }) {
  const db = await getDb();
  const text = (r.text ?? "").trim().slice(0, 1200);
  const [row] = await db.update(s.advisorHints).set({ status: r.status, text, call: r.call ?? null, cost: r.cost ?? 0 }).where(and(eq(s.advisorHints.workspaceId, ctx.workspaceId), eq(s.advisorHints.id, id), eq(s.advisorHints.status, "thinking"))).returning();
  if (!row) throw new OpsError(`Hint ${id} is not being thought about.`);
  const spent = { tokensIn: r.tokensIn ?? 0, tokensOut: r.tokensOut ?? 0, cost: r.cost ?? 0 };
  await advisorSpend(ctx.workspaceId, spent);
  const m = msg(ctx);
  await journalWrite(ctx, "observation", r.status === "ready" ? m.aheadReady(row.title) : r.status === "none" ? m.aheadNone(row.title) : m.aheadFailed(row.title), { hint: id, status: r.status, text: freeText(text), call: r.call ? freeText(JSON.stringify(r.call)) : null, ...spent, ...(r.error ? { error: r.error.slice(0, 300) } : {}) }, { type: "advisor.hinted", refs: hintRefs(row) });
  return row;
});

/**
 * The human's word on a hint: run its change (handed back for the runner, which makes it as the advisor with
 * this yes as its cause), not this way, or, for advice, taken note of.
 */
export const aheadDecide = act(async function aheadDecide(ctx: Ctx, id: string, how: "run" | "no" | "seen") {
  onlyHuman(ctx);
  const db = await getDb();
  const [h] = await db.select().from(s.advisorHints).where(and(eq(s.advisorHints.workspaceId, ctx.workspaceId), eq(s.advisorHints.id, id)));
  if (!h || h.status !== "ready" || h.closedAt || (how === "run" && !h.call) || (how === "seen" && h.call)) throw new OpsError(msg(ctx).advisorGone);
  const status: HintStatus = how === "run" ? "running" : how === "no" ? "declined" : "seen";
  const [row] = await db.update(s.advisorHints).set({ status, decidedAt: clock() }).where(and(eq(s.advisorHints.id, id), eq(s.advisorHints.status, "ready"))).returning();
  if (!row) throw new OpsError(msg(ctx).advisorGone);
  const m = msg(ctx);
  await journalWrite(ctx, "decision", how === "run" ? m.aheadYes(h.title) : how === "no" ? m.aheadNo(h.title) : m.aheadSeen(h.title), { hint: id, before: { status: h.status } }, { type: how === "run" ? "advisor.confirmed" : how === "no" ? "advisor.declined" : "advisor.seen", refs: hintRefs(h) });
  return row;
});

/**
 * Per kind of change it may do by itself, how the human decided the last `autoOf` proposals of that kind: with
 * `autoYes` yeses among them the advisor does it itself, else it goes on asking. What it did itself is no evidence;
 * taking one of those back starts the count anew, so it asks again.
 */
export async function aheadTrust(workspaceId: string): Promise<{ name: AheadAuto; yes: number; of: number; may: boolean }[]> {
  const h = s.advisorHints;
  const db = await getDb();
  return Promise.all(AHEAD_AUTO.map(async (name) => {
    const kind = and(eq(h.workspaceId, workspaceId), sql`${h.call} ->> 'name' = ${name}`, name === "move_task" ? eq(h.look, "task_stuck") : undefined);
    const [back] = await db.select({ at: h.decidedAt }).from(h).where(and(kind, eq(h.auto, true), eq(h.status, "undone"))).orderBy(desc(h.decidedAt)).limit(1);
    const rows = await db.select({ status: h.status }).from(h).where(and(kind, eq(h.auto, false), inArray(h.status, ["done", "declined", "undone"]), back?.at ? gt(h.decidedAt, back.at) : undefined)).orderBy(desc(h.decidedAt)).limit(AHEAD.autoOf);
    const yes = rows.filter((r) => r.status === "done").length;
    return { name, yes, of: rows.length, may: rows.length >= AHEAD.autoOf && yes >= AHEAD.autoYes };
  }));
}

/** The advisor takes up its own proposal, in the mode "auto" and within what `aheadTrust` and `autoPerDay` allow; null when the human is to decide. */
export const aheadSelf = act(async function aheadSelf(ctx: Ctx, id: string) {
  if (!ctx.advisor) throw new OpsError("Only the advisor runs its own proposals.");
  if ((await getWorkspace(ctx.workspaceId)).advisorAhead !== "auto") return null;
  const db = await getDb();
  const h = s.advisorHints;
  const [hint] = await db.select().from(h).where(and(eq(h.workspaceId, ctx.workspaceId), eq(h.id, id)));
  if (!hint?.call || hint.status !== "ready" || hint.closedAt || hint.look === "task_waiting") return null;
  if (!(await aheadTrust(ctx.workspaceId)).some((x) => x.name === hint.call!.name && x.may)) return null;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(h).where(and(eq(h.workspaceId, ctx.workspaceId), eq(h.auto, true), gte(h.decidedAt, new Date(clock().getTime() - 86400_000))));
  if (n >= AHEAD.autoPerDay) return null;
  const [row] = await db.update(h).set({ status: "running", auto: true, decidedAt: clock() }).where(and(eq(h.id, id), eq(h.status, "ready"))).returning();
  if (!row) return null;
  await journalWrite(ctx, "decision", msg(ctx).aheadSelf(row.title), { hint: id, before: { status: hint.status } }, { type: "advisor.self", refs: hintRefs(row) });
  return row;
});

/** What it takes to take a change back, read before it is made; null for one that cannot be. */
export async function aheadBefore(workspaceId: string, f: AheadProblem, c: { tool: string; args: Record<string, unknown> }): Promise<Record<string, unknown> | null> {
  if (c.tool === "skill_save") {
    const k = (await skillList(workspaceId)).find((x) => x.key === c.args.key);
    return { measures: Array.isArray(c.args.kpis) ? c.args.kpis.filter((x) => !k?.kpis.includes(String(x))) : [] };
  }
  if (c.tool === "timetable_save" || c.tool === "timetable_pause") return {};
  if (c.tool === "desk_task_note" && isLying(f)) {
    const row = await itemGet(workspaceId, f.itemId);
    return row ? { next: row.next, due: row.due, waitsOn: row.waitsOn, to: row.toRole } : null;
  }
  return null;
}

/** Text the advisor put somewhere, taken out or put back, as long as it still stands there exactly once. */
function takeBack(text: string, put: string, instead: string, m: string) {
  if (!once(text, put)) throw new OpsError(m);
  return text.replace(put, () => instead);
}

/**
 * The human takes back a change made from a proposal, whoever ran it: only the change itself, so what others wrote
 * since stays; where it can no longer be told apart nothing is touched. The same problem is not proposed for again.
 */
export const aheadUndo = act(async function aheadUndo(human: Ctx, id: string) {
  onlyHuman(human);
  const db = await getDb();
  const m = msg(human);
  const [h] = await db.select().from(s.advisorHints).where(and(eq(s.advisorHints.workspaceId, human.workspaceId), eq(s.advisorHints.id, id)));
  if (!h?.call || h.status !== "done" || !h.undo) throw new OpsError(m.aheadUndoGone);
  const ctx: Ctx = { ...human, because: { kind: "advisor", key: id } };
  const f = h.finding as unknown as AheadProblem, a = h.call.args as Record<string, unknown>, u = h.undo;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  if (h.call.name === "change_skill") {
    const k = (await skillList(human.workspaceId)).find((x) => x.key === a.key);
    if (!k) throw new OpsError(m.aheadUndoGone);
    let body = k.body;
    if (str(a.append).trim()) body = takeBack(body, `\n\n${str(a.append).trim()}`, "", m.aheadUndoGone);
    if (str(a.find)) body = takeBack(body, str(a.with), str(a.find), m.aheadUndoGone);
    const added = Array.isArray(u.measures) ? u.measures : [];
    await skillEdit(ctx, { key: k.key, ...(body !== k.body ? { body } : {}), ...(added.length ? { kpis: k.kpis.filter((x) => !added.includes(x)) } : {}) });
  } else if (h.call.name === "add_to_routine") {
    const p = (await scheduleList(human.workspaceId)).find((x) => x.id === a.id);
    if (!p || p.managed) throw new OpsError(m.aheadUndoGone);
    await scheduleEdit(ctx, { id: p.id, instructions: takeBack(p.instructions, str(a.text).trim(), "", m.aheadUndoGone).trim() });
  } else if (h.call.name === "pause_routine") {
    const p = (await scheduleList(human.workspaceId)).find((x) => x.id === a.id);
    if (!p || p.active) throw new OpsError(m.aheadUndoGone);
    await scheduleSetActive(ctx, p.id, true);
  } else if (h.call.name === "move_task" && isLying(f)) {
    const row = await itemGet(human.workspaceId, f.itemId);
    // Moved on since: then its new place is someone's own.
    if (!row || row.status !== "open" || row.next !== str(a.next).replace(/\s+/g, " ").trim()) throw new OpsError(m.aheadUndoGone);
    await taskNote(ctx, row.id, { note: m.aheadUndoNote, next: str(u.next) || null, waitsOn: str(u.waitsOn) || null, ...(str(u.due) ? { due: str(u.due) } : {}), ...((u.to ?? null) !== row.toRole ? { to: str(u.to) || "cofounder" } : {}) });
  } else throw new OpsError(m.aheadUndoGone);
  const [row] = await db.update(s.advisorHints).set({ status: "undone", decidedAt: clock() }).where(and(eq(s.advisorHints.id, id), eq(s.advisorHints.status, "done"))).returning();
  if (!row) throw new OpsError(m.aheadUndoGone);
  await journalWrite(ctx, "decision", m.aheadUndone(h.title), { hint: id, auto: h.auto, before: { status: h.status } }, { type: "advisor.undone", refs: hintRefs(h) });
  return row;
});

/** What came of a change that was run. */
export const aheadDone = act(async function aheadDone(ctx: Ctx, id: string, r: { ok: boolean; tool: string; result: string; approved: string[]; undo?: Record<string, unknown> | null }) {
  const db = await getDb();
  const [row] = await db.update(s.advisorHints).set({ status: r.ok ? "done" : "broke", undo: r.ok ? r.undo ?? null : null }).where(and(eq(s.advisorHints.workspaceId, ctx.workspaceId), eq(s.advisorHints.id, id), eq(s.advisorHints.status, "running"))).returning();
  if (!row) throw new OpsError(`Hint ${id} is not being run.`);
  const m = msg(ctx);
  // Whoever has the task now hears that it goes on.
  const f = row.finding as unknown as AheadProblem;
  const item = r.ok && r.tool === "desk_task_note" && isLying(f) ? await itemGet(ctx.workspaceId, f.itemId) : null;
  if (item) await nudgeAfterCommit(ctx, await nudgeTargets(ctx.workspaceId, { roleKey: item.toRole }), "desk.message", item);
  await journalWrite(ctx, "action", r.ok ? m.aheadRan(row.title) : m.aheadBroke(row.title), { hint: id, tool: r.tool, ok: r.ok, result: freeText(r.result.slice(0, 1000)), approved: r.approved }, { type: "advisor.done", refs: hintRefs(row) });
  return row;
});

/** One hint as a page shows it: what it is about, the advisor's words, and the change in parts a human can read. */
export type AheadShown = { id: string; about: { kind: "kpi" | "schedule" | "ai" | "item"; key: string }; title: string; text: string; state: "ready" | "done" | "broke"; /** Done by the advisor itself. */ auto: boolean; /** Can still be taken back. */ undo: boolean; change: { name: AheadProposal["name"]; target: string; add: string | null; find: string | null; put: string | null; measures: string | null; /** For a task: its new day and who gets it. */ due: string | null; to: string | null } | null };

/** What the pages show: the proposals open and those just run, and how many problems stand. Null while switched off. */
export async function aheadView(workspaceId: string): Promise<{ problems: number; ready: number; hints: AheadShown[]; /** What it did by itself in the last `AHEAD.ownDays` days, also where the problem is gone. */ own: AheadShown[] } | null> {
  if ((await getWorkspace(workspaceId)).advisorAhead === "off") return null;
  const all = await openHints(workspaceId);
  // What was answered or closed meanwhile is off the page at once, not only with the next look.
  const items = await openItems(workspaceId, all);
  const rows = all.filter((h) => { const f = h.finding as unknown as AheadProblem; return !isLying(f) || items.has(f.itemId); });
  const db = await getDb();
  const mine = await db.select().from(s.advisorHints).where(and(eq(s.advisorHints.workspaceId, workspaceId), eq(s.advisorHints.auto, true), eq(s.advisorHints.status, "done"), gte(s.advisorHints.decidedAt, new Date(clock().getTime() - AHEAD.ownDays * 86400_000)))).orderBy(desc(s.advisorHints.decidedAt)).limit(30);
  if (!rows.length && !mine.length) return { problems: 0, ready: 0, hints: [], own: [] };
  for (const [k, v] of await openItems(workspaceId, mine)) items.set(k, v);
  const [skills, plans, roles] = [...rows, ...mine].some((h) => h.call) ? await Promise.all([skillList(workspaceId), scheduleList(workspaceId), roleList(workspaceId)]) : [[], [], []];
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  const show = (h: Hint): AheadShown[] => {
    if (h.status !== "ready" && h.status !== "done" && h.status !== "broke") return [];
    const f = h.finding as unknown as AheadProblem, a = h.call?.args ?? {};
    const name = h.call?.name as AheadProposal["name"] | undefined;
    if (isLying(f)) {
      const item = items.get(f.itemId);
      const fields = (a.fields ?? {}) as Record<string, unknown>;
      const said = [...(item?.form ?? []).filter((x) => fields[x.name] !== undefined).map((x) => `${x.label}: ${typeof fields[x.name] === "boolean" ? (fields[x.name] ? "✓" : "✗") : String(fields[x.name])}`), ...(str(a.answer) ? [String(a.answer)] : [])].join("\n");
      return [{
        id: h.id, title: item?.title ?? h.title, text: h.text, state: h.status, auto: h.auto, undo: h.status === "done" && Boolean(h.undo) && Boolean(item), about: { kind: "item", key: f.itemId },
        change: name ? { name, target: item?.title ?? h.title, add: name === "answer_question" ? said : str(name === "close_task" ? a.why : a.next), find: null, put: null, measures: null, due: str(a.due), to: str(a.to) && (h.status !== "ready" || a.to !== item?.toRole) ? roles.find((x) => x.key === a.to)?.name ?? String(a.to) : null } : null,
      }];
    }
    const target = name === "change_skill" ? skills.find((k) => k.key === a.key)?.name : name === "drop_kpi" ? ("name" in f ? f.name : undefined) : plans.find((p) => p.id === a.id)?.title;
    return [{
      id: h.id, title: h.title, text: h.text, state: h.status, auto: h.auto, undo: h.status === "done" && Boolean(h.undo),
      about: f.kind === "ai_silent" ? { kind: "ai", key: "ai" } : f.kind === "routine_failing" ? { kind: "schedule", key: f.scheduleId } : { kind: "kpi", key: f.kpi },
      change: name ? { name, target: target ?? String(a.key ?? a.id ?? ""), add: str(name === "change_skill" ? a.append : a.text), find: str(a.find), put: str(a.with), measures: Array.isArray(a.measures) && a.measures.length && "name" in f ? f.name : null, due: null, to: null } : null,
    }];
  };
  const hints = rows.flatMap(show);
  return { problems: rows.filter((h) => ["ready", "none", "failed"].includes(h.status)).length, ready: hints.filter((h) => h.state === "ready").length, hints, own: mine.flatMap(show) };
}

/** What thinking ahead brought this month, to decide whether it stays: thought about, proposed, run, declined, how many run ones made the problem go away, and the cost. */
export async function aheadCounts(workspaceId: string, now = clock()) {
  const db = await getDb();
  const h = s.advisorHints;
  const [row] = await db.select({
    thought: sql<number>`count(*) filter (where ${h.look} <> 'ai_silent')::int`,
    proposed: sql<number>`count(*) filter (where ${h.call} is not null)::int`,
    ran: sql<number>`count(*) filter (where ${h.status} in ('running', 'done', 'broke', 'undone') and not ${h.auto})::int`,
    self: sql<number>`count(*) filter (where ${h.auto})::int`,
    undone: sql<number>`count(*) filter (where ${h.status} = 'undone')::int`,
    declined: sql<number>`count(*) filter (where ${h.status} = 'declined')::int`,
    helped: sql<number>`count(*) filter (where ${h.status} = 'done' and ${h.gone})::int`,
    cost: sql<number>`coalesce(sum(${h.cost}), 0)::float8`,
  }).from(h).where(and(eq(h.workspaceId, workspaceId), gte(h.createdAt, new Date(`${now.toISOString().slice(0, 7)}-01T00:00:00Z`))));
  return row;
}

/** Who the runner acts as: the advisor, never an agent. */
export const aheadCtx = async (workspaceId: string): Promise<Ctx> => ({ workspaceId, actor: ADVISOR.actor, locale: (await getWorkspace(workspaceId)).locale, advisor: true });

/** Of an erased person's tasks and questions the hints lose their words and are closed; called by `subjectErase`, whose entry stands for it. */
export async function aheadErase(workspaceId: string, itemIds: string[], erased: string) {
  if (!itemIds.length) return;
  await (await getDb()).update(s.advisorHints).set({ title: erased, text: "", call: null, closedAt: sql`coalesce(${s.advisorHints.closedAt}, now())` })
    .where(and(eq(s.advisorHints.workspaceId, workspaceId), inArray(sql`${s.advisorHints.finding} ->> 'itemId'`, itemIds)));
}
