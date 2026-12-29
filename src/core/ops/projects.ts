import { type ProjectStep, type ProjectAccount } from "@/db/schema";
import { getDb, schema as s } from "@/db";
import { and, eq, desc, lte } from "drizzle-orm";
import { KPI_CATEGORIES } from "../kpi-templates";
import { randomBytes } from "node:crypto";
import { PROJECT_BUDGET_RULE } from "../rule-templates";
import { type Ctx, OpsError, act, msg } from "./base";
import { clock } from "./operator";
import { journalWrite } from "./journal";
import { kpiKeys } from "./pulse";
import { itemCreate } from "./desk";
import { moneyText, projectMoney, ruleAddTemplates } from "./rules";
import { contactResolve } from "./contacts";
import { journeyList } from "./journey";
import { roomCloseOn } from "./rooms";

// ---------- Projects ----------

const DAY = /^\d{4}-\d{2}-\d{2}$/;
type StepInput = { id?: string; title: string; due?: string | null; status?: ProjectStep["status"]; note?: string };

export async function projectList(workspaceId: string, status?: "open" | "done" | "dropped") {
  const db = await getDb();
  return db.select().from(s.projects).where(and(eq(s.projects.workspaceId, workspaceId), status ? eq(s.projects.status, status) : undefined)).orderBy(desc(s.projects.createdAt)).limit(200);
}

export async function projectGet(workspaceId: string, id: string) {
  const db = await getDb();
  const [row] = /^[0-9a-f-]{36}$/i.test(id) ? await db.select().from(s.projects).where(and(eq(s.projects.workspaceId, workspaceId), eq(s.projects.id, id))) : [];
  if (!row) throw new OpsError(`Project ${id} not found`);
  return row;
}

/**
 * Sets a project up or changes its plan: a title, what it is for, the days it begins and should be done, its
 * steps in order, and the figure it should move. Whoever plans work may do this, human or co-founder. Steps
 * given with their id keep their state; a step left out is gone from the plan, and the journal keeps what the
 * plan was before. What it may cost is the human's to say: a budget given by the co-founder is put to the
 * human as a proposal (`projectBudgetPropose`) and the project is saved without it.
 */
/**
 * The founder says in a sentence what they want to reach, with the area it is about where they tapped one: a task for
 * their AI that plans the goal (rule 39: it gives the AI work). The platform makes no goal of its own from the words.
 */
export const projectDictate = act(async function projectDictate(ctx: Ctx, p: { words: string; area?: string }) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder hands a goal over in their own words; plan it with project_save.");
  const text = p.words.trim();
  if (text.length < 8) throw new OpsError("Say in a sentence what you want to reach.");
  if (text.length > 4000) throw new OpsError("That is too long for one goal. Say the essentials in a few sentences.");
  const area = p.area?.trim() || undefined;
  if (area && !(KPI_CATEGORIES as readonly string[]).includes(area)) throw new OpsError(`There is no area "${area}".`);
  const short = text.length > 90 ? `${text.slice(0, 90)}…` : text;
  return itemCreate(ctx, { direction: "to_agent", kind: "task", title: msg(ctx).projectDictated(short), body: msg(ctx).projectDictateBody(text, area ?? null) });
});

export const projectSave = act(async function projectSave(ctx: Ctx, p: { id?: string; title: string; goal?: string; start?: string | null; due?: string | null; budget?: number | null; budgetReason?: string; kpi?: string | null; kpiTarget?: number | null; stage?: string | null; contact?: string | null; steps: StepInput[] }) {
  const title = p.title.trim().slice(0, 160);
  if (!title) throw new OpsError("A project needs a title.");
  if ((p.due && !DAY.test(p.due)) || (p.start && !DAY.test(p.start))) throw new OpsError("Give the day as YYYY-MM-DD.");
  if (p.steps.length > 60) throw new OpsError("A project has at most 60 steps. Split it into two.");
  if (p.budget != null && (!Number.isFinite(p.budget) || p.budget < 0)) throw new OpsError("A budget is an amount of zero or more.");
  const before = p.id ? await projectGet(ctx.workspaceId, p.id) : null;
  if (before && before.status !== "open") throw new OpsError("This project is closed. Start a new one.");
  const was = new Map((before?.steps ?? []).map((st) => [st.id, st]));
  const steps: ProjectStep[] = p.steps.filter((st) => st.title.trim()).map((st) => {
    if (st.due && !DAY.test(st.due)) throw new OpsError(`Give the day of "${st.title}" as YYYY-MM-DD.`);
    const old = st.id ? was.get(st.id) : undefined;
    return { ...(old ?? {}), id: old?.id ?? randomBytes(6).toString("hex"), title: st.title.trim().slice(0, 200), due: st.due || null, status: st.status ?? old?.status ?? "open", ...(st.note ? { note: st.note.slice(0, 1000) } : {}) };
  });
  const keep = <T,>(given: T | null | undefined, old: T | null | undefined) => (given === undefined ? (old ?? null) : given || given === 0 ? given : null);
  const start = keep(p.start, before?.start);
  const due = keep(p.due, before?.due);
  if (start && due && start > due) throw new OpsError("A project begins before it ends: the start day is after the last day.");
  const kpi = keep(p.kpi, before?.kpi);
  if (kpi && !(await kpiKeys(ctx.workspaceId)).some((k) => k.key === kpi)) throw new OpsError(`There is no figure "${kpi}". Use kpi_overview to see the figures, or kpi_define to add one.`);
  const stage = keep(p.stage, before?.stage);
  if (p.stage && !(await journeyList(ctx.workspaceId)).some((st) => st.key === p.stage)) throw new OpsError(`There is no step "${p.stage}" in the customer journey. Use journey_read to see the steps.`);
  let contact = keep(p.contact, before?.contact);
  if (p.contact) {
    contact = await contactResolve(ctx.workspaceId, p.contact);
    if (!contact) throw new OpsError(`No contact "${p.contact}". Use contact_find to look someone up.`);
  }
  const human = ctx.actor.startsWith("human:");
  const db = await getDb();
  const values = { stage, contact, title, goal: (p.goal ?? before?.goal ?? "").trim().slice(0, 1000), start, due, steps, kpi, kpiTarget: kpi ? keep(p.kpiTarget, before?.kpiTarget) : null, budget: human ? keep(p.budget, before?.budget) : (before?.budget ?? null) };
  const [row] = before
    ? await db.update(s.projects).set(values).where(and(eq(s.projects.id, before.id), eq(s.projects.workspaceId, ctx.workspaceId))).returning()
    : await db.insert(s.projects).values({ ...values, workspaceId: ctx.workspaceId, createdBy: ctx.actor, createdAt: clock() }).returning();
  const plan = (r: typeof row) => ({ title: r.title, goal: r.goal, start: r.start, due: r.due, budget: r.budget, kpi: r.kpi, kpiTarget: r.kpiTarget, stage: r.stage, ...(r.contact || before?.contact ? { contact: r.contact } : {}), steps: r.steps });
  const stages = [...new Set([row.stage, before?.stage].filter((k): k is string => Boolean(k)))];
  const contacts = [...new Set([row.contact, before?.contact].filter((k): k is string => Boolean(k)))];
  await journalWrite(ctx, "decision", msg(ctx).projectSaved(row.title), { projectId: row.id, ...plan(row), ...(before ? { before: plan(before) } : {}) }, { type: "project.saved", refs: [{ kind: "project", key: row.id }, ...stages.map((k) => ({ kind: "stage", key: k })), ...contacts.map((k) => ({ kind: "contact", key: k }))] });
  // A budget is only held to while the rule that does it is there; it comes with the first budget.
  if (row.budget !== null) await ruleAddTemplates(ctx, [PROJECT_BUDGET_RULE]);
  if (!human && p.budget != null && p.budget !== row.budget) {
    const asked = await projectBudgetPropose(ctx, row.id, p.budget, p.budgetReason ?? "");
    return { ...row, budgetProposed: { id: asked.id, budget: p.budget, note: "Put to the human. The project has no new budget until they say yes." } };
  }
  return row;
});

/** Says which stage of the customer journey an open project works on (null: none); the rest of its plan stays. */
export const projectSetStage = act(async function projectSetStage(ctx: Ctx, id: string, stage: string | null) {
  const p = await projectGet(ctx.workspaceId, id);
  if (!p) throw new OpsError(`Project ${id} not found`);
  return projectSave(ctx, { id, title: p.title, steps: p.steps, stage: stage || null });
});

/**
 * The co-founder's way to a budget: it proposes an amount for a project with what it is for, and says what the
 * project has cost so far. Nothing changes until the human says yes; then the platform sets it (`itemResolve`).
 */
export const projectBudgetPropose = act(async function projectBudgetPropose(ctx: Ctx, id: string, budget: number, reason: string) {
  const project = await projectGet(ctx.workspaceId, id);
  if (project.status !== "open") throw new OpsError("This project is closed.");
  if (!Number.isFinite(budget) || budget < 0) throw new OpsError("A budget is an amount of zero or more.");
  const money = await projectMoney(ctx.workspaceId, project);
  const body = [reason.trim(), msg(ctx).budgetSoFar(project.budget === null ? null : await moneyText(ctx, project.budget), await moneyText(ctx, money.spent + money.committed), await moneyText(ctx, money.planned))].filter(Boolean).join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).budgetProposal(project.title, await moneyText(ctx, budget)), body, refs: [{ kind: "project", key: project.id }] });
  const db = await getDb();
  await db.update(s.items).set({ budgetChange: { projectId: project.id, budget } }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, projectId: project.id, budget, before: project.budget, reason }, { type: "project.budget_proposed", refs: [{ kind: "item", key: item.id }, { kind: "project", key: project.id }] });
  return { ...item, budgetChange: { projectId: project.id, budget } };
});

/** Sets what a project may cost, or takes the budget away (null). Only a human does this. */
export const projectSetBudget = act(async function projectSetBudget(ctx: Ctx, id: string, budget: number | null) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human sets a budget. Propose one with project_save and a budget.");
  if (budget !== null && (!Number.isFinite(budget) || budget < 0)) throw new OpsError("A budget is an amount of zero or more.");
  const project = await projectGet(ctx.workspaceId, id);
  if (project.status !== "open") throw new OpsError("This project is closed.");
  const db = await getDb();
  const [row] = await db.update(s.projects).set({ budget }).where(and(eq(s.projects.id, project.id), eq(s.projects.workspaceId, ctx.workspaceId))).returning();
  await journalWrite(ctx, "decision", msg(ctx).budgetSet(project.title, budget === null ? null : await moneyText(ctx, budget)), { projectId: project.id, budget, before: project.budget }, { type: "project.budget_set", refs: [{ kind: "project", key: project.id }] });
  if (budget !== null) await ruleAddTemplates(ctx, [PROJECT_BUDGET_RULE]);
  return row;
});

/** One step is done, skipped, or open again, with a note on what happened. */
export const projectStep = act(async function projectStep(ctx: Ctx, id: string, stepId: string, status: ProjectStep["status"], note?: string) {
  const project = await projectGet(ctx.workspaceId, id);
  if (project.status !== "open") throw new OpsError("This project is closed.");
  const step = project.steps.find((st) => st.id === stepId);
  if (!step) throw stepUnknown(project, stepId);
  const steps = project.steps.map((st) => (st.id === stepId ? { ...st, status, ...(note ? { note: note.slice(0, 1000) } : {}), ...(status === "open" ? { doneAt: undefined } : { doneAt: clock().toISOString() }) } : st));
  const db = await getDb();
  const [row] = await db.update(s.projects).set({ steps }).where(and(eq(s.projects.id, project.id), eq(s.projects.workspaceId, ctx.workspaceId))).returning();
  await journalWrite(ctx, "action", msg(ctx).projectStep(project.title, step.title, status), { projectId: project.id, stepId, step: step.title, status, note, before: step.status }, { type: `project.step_${status}`, refs: [{ kind: "project", key: project.id }] });
  return row;
});

const stepUnknown = (project: { steps: ProjectStep[] }, stepId: string) => new OpsError(`Step ${stepId} is not part of this project. Its steps: ${project.steps.map((st) => `${st.id} (${st.title})`).join(", ")}`);

/**
 * One step of a running project by itself: a new one (no stepId; at the end, or at `position`, counted from
 * 1), or a change to one that is there (its title, its day, its note, its place in the order). The other steps
 * are untouched and the step keeps its state. An empty day or note takes it off.
 */
export const projectStepSave = act(async function projectStepSave(ctx: Ctx, id: string, p: { stepId?: string; title?: string; due?: string | null; note?: string | null; position?: number }) {
  const project = await projectGet(ctx.workspaceId, id);
  if (project.status !== "open") throw new OpsError("This project is closed.");
  if (p.due && !DAY.test(p.due)) throw new OpsError("Give the day as YYYY-MM-DD.");
  const at = p.stepId ? project.steps.findIndex((st) => st.id === p.stepId) : -1;
  if (p.stepId && at < 0) throw stepUnknown(project, p.stepId);
  const was = at < 0 ? null : project.steps[at];
  const title = p.title?.trim().slice(0, 200);
  if (was ? p.title !== undefined && !title : !title) throw new OpsError("A step needs a title.");
  if (!was && project.steps.length >= 60) throw new OpsError("A project has at most 60 steps. Split it into two.");
  const note = p.note?.trim().slice(0, 1000);
  const step: ProjectStep = was
    ? { ...was, ...(title ? { title } : {}), ...(p.due !== undefined ? { due: p.due || null } : {}), ...(p.note !== undefined ? { note: note || undefined } : {}) }
    : { id: randomBytes(6).toString("hex"), title: title!, due: p.due || null, status: "open", ...(note ? { note } : {}) };
  const rest = project.steps.filter((_, i) => i !== at);
  const place = p.position === undefined || !Number.isFinite(p.position) ? (was ? at : rest.length) : Math.max(0, Math.min(rest.length, Math.round(p.position) - 1));
  const steps = [...rest.slice(0, place), step, ...rest.slice(place)];
  const db = await getDb();
  const [row] = await db.update(s.projects).set({ steps }).where(and(eq(s.projects.id, project.id), eq(s.projects.workspaceId, ctx.workspaceId))).returning();
  await journalWrite(ctx, "action", was ? msg(ctx).projectStepChanged(project.title, step.title) : msg(ctx).projectStepAdded(project.title, step.title), { projectId: project.id, stepId: step.id, step, position: place + 1, ...(was ? { before: { ...was, position: at + 1 } } : {}) }, { type: was ? "project.step_changed" : "project.step_added", refs: [{ kind: "project", key: project.id }] });
  return row;
});

/** Takes one step out of a running project's plan. The journal keeps what it was and where it stood. */
export const projectStepRemove = act(async function projectStepRemove(ctx: Ctx, id: string, stepId: string) {
  const project = await projectGet(ctx.workspaceId, id);
  if (project.status !== "open") throw new OpsError("This project is closed.");
  const at = project.steps.findIndex((st) => st.id === stepId);
  if (at < 0) throw stepUnknown(project, stepId);
  const step = project.steps[at];
  const db = await getDb();
  const [row] = await db.update(s.projects).set({ steps: project.steps.filter((st) => st.id !== stepId) }).where(and(eq(s.projects.id, project.id), eq(s.projects.workspaceId, ctx.workspaceId))).returning();
  await journalWrite(ctx, "action", msg(ctx).projectStepRemoved(project.title, step.title), { projectId: project.id, stepId, before: { ...step, position: at + 1 } }, { type: "project.step_removed", refs: [{ kind: "project", key: project.id }] });
  return row;
});

/** The value a figure had at a moment (the last one recorded up to then), or has now. */
async function kpiValueAt(workspaceId: string, key: string, at?: Date) {
  const db = await getDb();
  const [kpi] = await db.select().from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), eq(s.kpis.key, key)));
  if (!kpi) return null;
  const [v] = await db.select({ value: s.kpiValues.value }).from(s.kpiValues).where(and(eq(s.kpiValues.kpiId, kpi.id), at ? lte(s.kpiValues.at, at) : undefined)).orderBy(desc(s.kpiValues.at)).limit(1);
  return { name: kpi.name, unit: kpi.unit, value: v?.value ?? null };
}

/**
 * A project ends: done, with what came of it, or dropped, with why. Open steps stay as they were, for the
 * record. The account is fixed with it: what it cost against its budget, and where its figure stood at the
 * start and stands now. The platform puts the two next to each other and concludes nothing from them.
 */
export const projectClose = act(async function projectClose(ctx: Ctx, id: string, status: "done" | "dropped", result: string) {
  const project = await projectGet(ctx.workspaceId, id);
  if (project.status !== "open") throw new OpsError("This project is already closed.");
  if (!result.trim()) throw new OpsError("Say in a sentence what came of it.");
  const money = await projectMoney(ctx.workspaceId, project);
  // Where the figure stood when the work began: on its start day, or when it was planned if it never got that far.
  const startDay = project.start ? new Date(`${project.start}T23:59:59Z`) : null;
  const began = startDay && startDay <= clock() ? startDay : project.createdAt;
  const [atStart, atEnd] = project.kpi ? await Promise.all([kpiValueAt(ctx.workspaceId, project.kpi, began), kpiValueAt(ctx.workspaceId, project.kpi)]) : [null, null];
  const account: ProjectAccount = { budget: project.budget, spent: money.spent, committed: money.committed, ...(project.kpi && atEnd ? { kpi: { key: project.kpi, name: atEnd.name, unit: atEnd.unit, target: project.kpiTarget, atStart: atStart?.value ?? null, atEnd: atEnd.value } } : {}) };
  const db = await getDb();
  const [row] = await db.update(s.projects).set({ status, result: result.trim().slice(0, 2000), closedAt: clock(), account }).where(and(eq(s.projects.id, project.id), eq(s.projects.workspaceId, ctx.workspaceId))).returning();
  await roomCloseOn(ctx.workspaceId, { kind: "project", key: project.id });
  await journalWrite(ctx, "decision", msg(ctx).projectClosed(project.title, status), { projectId: project.id, status, result: row.result, account, openSteps: project.steps.filter((st) => st.status === "open").map((st) => st.title) }, { type: `project.${status}`, refs: [{ kind: "project", key: project.id }] });
  return row;
});

/** A project as someone working on it needs it: how far it is, what comes next, what is late. */
export function projectView(p: typeof s.projects.$inferSelect, today = new Date().toISOString().slice(0, 10)) {
  const open = p.steps.filter((st) => st.status === "open");
  return { id: p.id, title: p.title, goal: p.goal, ...(p.start ? { start: p.start } : {}), due: p.due, ...(p.stage ? { stage: p.stage } : {}), ...(p.kpi ? { shouldMove: { kpi: p.kpi, target: p.kpiTarget } } : {}), status: p.status, done: p.steps.length - open.length, of: p.steps.length, next: open[0] ? { id: open[0].id, title: open[0].title, due: open[0].due ?? null } : null, late: open.filter((st) => st.due && st.due < today).map((st) => ({ id: st.id, title: st.title, due: st.due })) };
}

/** Open projects as the co-founder is told about them: the plan's state, and the money where there is any. */
export async function projectsWithMoney(workspaceId: string, status?: "open" | "done" | "dropped") {
  const rows = await projectList(workspaceId, status);
  return Promise.all(rows.map(async (p) => {
    if (p.status !== "open") return { ...projectView(p), result: p.result, ...(p.account ? { account: p.account } : {}) };
    const m = await projectMoney(workspaceId, p);
    return { ...projectView(p), ...(m.budget !== null || m.spent + m.committed + m.planned > 0 ? { money: { budget: m.budget, spent: m.spent, committed: m.committed, planned: m.planned, left: m.left } } : {}) };
  }));
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { DAY };
