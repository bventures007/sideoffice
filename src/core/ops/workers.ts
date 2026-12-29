import { type LlmApi, LLM_DEFAULT_URL, LLM_APIS } from "@/lib/llm";
import { CREDITS } from "../plans";
import { schema as s, getDb } from "@/db";
import { and, eq, desc, sql, or, lt, ne, inArray } from "drizzle-orm";
import { publicUrlProblem } from "@/lib/public-fetch";
import { budgetKey } from "../rule-templates";
import { seal, open as unseal } from "@/lib/secretbox";
import { type Ref } from "../refs";
import { DOCUMENT } from "../documents";
import { type Ctx, OpsError, act, msg } from "./base";
import { roleNamed } from "./nudge";
import { creditSpend, planNotice, planUsage } from "./plans";
import { journalQuery, journalWrite } from "./journal";
import { itemResolve } from "./desk";
import { HANDOVER, handoverStore, taskGet } from "./tasks";
import { expenseRecord, ruleAddTemplates, ruleList } from "./rules";
import { itemGet } from "./mail";
import { attachedTo, documentCreate, documentGet, fileGet } from "./files";

// ---------- Workers ----------

/**
 * A worker is a team member the platform runs itself, on the human's own key at a model provider, for the
 * handovers given to it and nothing else. Only the human sets one up, with a budget; its runs are recorded
 * step by step, cost money as expenses of the category `ai`, and end with an answer its giver checks like one
 * brought back by hand. The run itself, which waits on the provider, is `core/worker.ts`; what it changes goes
 * through the actions here.
 */
export const WORKER = {
  stepsCeiling: 60,
  maxQuestions: 3,
  /** A question unanswered this long ends the run. */
  askDays: 3,
  leaseMs: 3 * 60_000,
  toolResultChars: 12_000,
  webBytes: 2 * 1048576,
  webChars: 20_000,
  webHosts: 20,
  /** The category its costs are booked under, and so the budget that holds them. */
  category: "ai",
  /**
   * The levels a worker on the platform's key can work at, in words a human uses for colleagues. Each is a model
   * of the platform's provider with what a million tokens cost us (US dollars; defaults for Anthropic, the
   * environment names others: `WORKER_<TIER>_MODEL`, `_PRICE_IN`, `_PRICE_OUT`), and what it roughly costs in
   * credits per hour of steady work and per typical handover: an estimate to choose by, never what is billed.
   */
  tiers: {
    intern: { model: "claude-haiku-5-5", in: 0.1, out: 0.5, perHour: 5, perHandover: 1 },
    specialist: { model: "claude-sonnet-5-5", in: 2, out: 10, perHour: 70, perHandover: 4 },
    senior: { model: "claude-opus-5-5", in: 4, out: 20, perHour: 150, perHandover: 8 },
  },
  /** The most credits one run on the platform's key may take, as the human may set it. */
  creditsCeiling: 500,
  /** What the first message may carry of the handover's material, shared among its files and documents. */
  materialChars: 40_000,
  /** The most the model may write in one step. */
  maxTokens: 8000,
  /**
   * What the form puts in for a new worker, for the human to correct: a run's ceiling and steps, and prices
   * per million tokens that are no provider's list but high enough that the budget counts something.
   */
  start: { maxCost: 1, maxSteps: 20, priceIn: 3, priceOut: 15 },
} as const;

/**
 * What a worker is offered: reading what it works on, writing a document or a text file, asking its giver.
 * Not mail, rules, budgets, sources, team, accounts or contracts, and no objects of contracts, which may hold
 * customers' personal data and would go to the model's provider. Reading the web is the runner's own tool.
 */
export const WORKER_TOOLS = new Set(["desk_task_ask", "file_read", "document_read", "document_edit"]);

/**
 * A worker reads and changes only what hangs on its handover (`ctx.task`): its files and documents. Asked by
 * the tools that open one, so a worker cannot reach the rest of the company by guessing an id.
 */
export async function workerScope(ctx: Ctx, kind: "file" | "document", id: string) {
  if (!ctx.worker) return;
  const on = ctx.task ? (await attachedTo(ctx.workspaceId, "item", [ctx.task])).get(ctx.task) : undefined;
  const ids = kind === "file" ? (on?.files ?? []).map((f) => f.id) : (on?.documents ?? []).map((d) => d.id);
  if (!ids.includes(id)) throw new OpsError("A worker reads and changes only the files and documents that hang on its handover.");
}

/**
 * The material of a handover: the text of each file and document hanging on it, each cut at its share of what
 * one message may carry, and what was cut (to be read on with file_read or document_read).
 */
export async function handoverMaterial(workspaceId: string, taskId: string) {
  const on = (await attachedTo(workspaceId, "item", [taskId])).get(taskId) ?? {};
  const parts: { kind: "file" | "document"; id: string; title: string; text: string; version?: number }[] = [];
  for (const f of on.files ?? []) parts.push({ kind: "file", id: f.id, title: f.name, text: (await fileGet(workspaceId, f.id)).text ?? "" });
  for (const d of on.documents ?? []) {
    const doc = await documentGet(workspaceId, d.id);
    const text = doc.kind === "text" ? doc.body : [doc.table?.columns ?? [], ...(doc.table?.rows ?? [])].map((r) => (r as unknown[]).map((c) => String(c ?? "")).join("\t")).join("\n");
    parts.push({ kind: "document", id: doc.id, title: doc.title, text, version: doc.version });
  }
  const share = parts.length ? Math.floor(WORKER.materialChars / parts.length) : 0;
  return parts.map((p) => ({ ...p, cut: p.text.length > share, text: p.text.slice(0, share) }));
}

export type WorkerTier = keyof typeof WORKER.tiers;
export const WORKER_TIERS = Object.keys(WORKER.tiers) as WorkerTier[];
/** A worker on the human's own key, or one on the platform's key at a level, paid in credits. */
export type WorkerInput = { roleKey: string; maxSteps: number; webHosts: string[] } & (
  | { source?: "own"; api: LlmApi; baseUrl?: string; model: string; key?: string; priceIn: number; priceOut: number; maxCost: number }
  | { source: "platform"; tier: WorkerTier; maxCredits: number }
);

/**
 * The platform's own model for a level, from the environment: the key the advisor uses (`ADVISOR_KEY`, with
 * `ADVISOR_API` and `ADVISOR_URL`), and per level the model and its prices, or the defaults in `WORKER.tiers`
 * where the provider is Anthropic. Null while no key is set, or the provider needs a model named.
 */
export function platformWorker(tier: WorkerTier) {
  const key = process.env.ADVISOR_KEY?.trim();
  if (!key || !WORKER_TIERS.includes(tier)) return null;
  const api: LlmApi = process.env.ADVISOR_API === "openai" ? "openai" : "anthropic";
  const env = (name: string) => process.env[`WORKER_${tier.toUpperCase()}_${name}`]?.trim();
  const d = WORKER.tiers[tier];
  const model = env("MODEL") || (api === "anthropic" ? d.model : "");
  if (!model) return null;
  const price = (v: string | undefined, fallback: number) => (v && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : fallback);
  return { api, baseUrl: (process.env.ADVISOR_URL?.trim() || LLM_DEFAULT_URL[api]).replace(/\/+$/, ""), model, key, priceIn: price(env("PRICE_IN"), d.in), priceOut: price(env("PRICE_OUT"), d.out) };
}

/** Credits for what a run cost us: rounded up, and nothing for a run that cost nothing. */
export const workerCredits = (usd: number) => (usd > 0 ? Math.ceil(usd / CREDITS.byCost.worker.usdPerCredit - 1e-9) : 0);
type WorkerRow = typeof s.workers.$inferSelect;
type WorkerRunRow = typeof s.workerRuns.$inferSelect;
/** A worker's settings as they may be shown: everything but the key. */
const workerShown = (w: WorkerRow) => ({ roleKey: w.roleKey, source: w.source, tier: w.tier, maxCredits: w.maxCredits, api: w.api, baseUrl: w.baseUrl, model: w.model, priceIn: w.priceIn, priceOut: w.priceOut, maxSteps: w.maxSteps, maxCost: w.maxCost, webHosts: w.webHosts });

/** Hosts as the human typed them, cleaned: a name per entry, "*" for any public page. */
function workerHosts(given: string[]) {
  const hosts = [...new Set(given.map((h) => h.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter(Boolean))];
  if (hosts.length > WORKER.webHosts) throw new OpsError(`At most ${WORKER.webHosts} hosts.`);
  for (const h of hosts) if (h !== "*" && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h)) throw new OpsError(`"${h}" is not a host name (like example.com).`);
  return hosts.includes("*") ? ["*"] : hosts;
}

/**
 * The human sets up a worker for a member: the provider's wire format and address, the model, the key (only
 * when it is new or replaced), what a million tokens cost, how far one run may go, which hosts it may read.
 * It needs the monthly budget of the category ai, because every run books its cost there. The member's way
 * becomes `worker`. The key is sealed and never shown again; the journal says only that it was replaced.
 */
export const workerSave = act(async function workerSave(ctx: Ctx, input: WorkerInput) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human sets up a worker: it holds their key and spends their money.");
  const role = await roleNamed(ctx.workspaceId, input.roleKey);
  if (!role) throw new OpsError(`There is no team member "${input.roleKey}".`);
  if (!Number.isInteger(input.maxSteps) || input.maxSteps < 1 || input.maxSteps > WORKER.stepsCeiling) throw new OpsError(`Steps per run: a whole number from 1 to ${WORKER.stepsCeiling}.`);
  const webHosts = workerHosts(input.webHosts);
  const db = await getDb();
  const [was] = await db.select().from(s.workers).where(and(eq(s.workers.workspaceId, ctx.workspaceId), eq(s.workers.roleKey, role.key)));
  let values;
  let key: string | undefined;
  if (input.source === "platform") {
    // On the platform's key: a level, paid in credits; no key and no budget of its own, the credits are the limit.
    const p = platformWorker(input.tier);
    if (!p) throw new OpsError("The platform's model is not set up on this server, so a worker cannot run on credits here. Use your own key.");
    if (!Number.isInteger(input.maxCredits) || input.maxCredits < 1 || input.maxCredits > WORKER.creditsCeiling) throw new OpsError(`Credits per run: a whole number from 1 to ${WORKER.creditsCeiling}.`);
    values = { source: "platform" as const, tier: input.tier, maxCredits: input.maxCredits, api: p.api, baseUrl: p.baseUrl, model: p.model, priceIn: p.priceIn, priceOut: p.priceOut, maxCost: input.maxCredits * CREDITS.byCost.worker.usdPerCredit, keySealed: null, maxSteps: input.maxSteps, webHosts };
  } else {
    if (!LLM_APIS.includes(input.api)) throw new OpsError(`The provider's format is one of ${LLM_APIS.join(", ")}.`);
    const baseUrl = (input.baseUrl?.trim() || LLM_DEFAULT_URL[input.api]).replace(/\/+$/, "");
    const problem = publicUrlProblem(baseUrl);
    if (problem) throw new OpsError(`The provider's address is refused: ${problem}.`);
    const model = input.model.trim();
    if (!model || model.length > 120) throw new OpsError("Name the model, as the provider writes it.");
    for (const [name, v] of [["price per million input tokens", input.priceIn], ["price per million output tokens", input.priceOut]] as const) if (!Number.isFinite(v) || v < 0) throw new OpsError(`The ${name} is a number of zero or more.`);
    if (!Number.isFinite(input.maxCost) || input.maxCost <= 0) throw new OpsError("The most one run may cost is an amount above zero.");
    const budget = (await ruleList(ctx.workspaceId)).find((r) => r.key === budgetKey(WORKER.category));
    if (!budget) throw new OpsError(`Set the monthly budget for the category ${WORKER.category} first: every run books what it costs there.`);
    key = input.key?.trim() || undefined;
    if (key !== undefined && key.length < 8) throw new OpsError("This does not look like an API key.");
    if (!key && !was?.keySealed) throw new OpsError("The API key is needed to set up a worker.");
    values = { source: "own" as const, tier: null, maxCredits: null, api: input.api, baseUrl, model, priceIn: input.priceIn, priceOut: input.priceOut, maxSteps: input.maxSteps, maxCost: input.maxCost, webHosts, ...(key ? { keySealed: seal(key) } : {}) };
  }
  const stamp = { updatedBy: ctx.actor, updatedAt: new Date() };
  const [row] = was
    ? await db.update(s.workers).set({ ...values, ...stamp }).where(eq(s.workers.id, was.id)).returning()
    : await db.insert(s.workers).values({ ...values, ...stamp, workspaceId: ctx.workspaceId, roleKey: role.key }).returning();
  const [before] = await db.select({ way: s.roles.way }).from(s.roles).where(and(eq(s.roles.workspaceId, ctx.workspaceId), eq(s.roles.key, role.key)));
  await db.update(s.roles).set({ way: "worker" }).where(and(eq(s.roles.workspaceId, ctx.workspaceId), eq(s.roles.key, role.key)));
  await journalWrite(ctx, "decision", msg(ctx).workerSaved(role.name), { ...workerShown(row), keyReplaced: Boolean(key), way: "worker", before: was ? { ...workerShown(was), way: before?.way } : { way: before?.way } }, { type: "worker.saved", refs: [{ kind: "role", key: role.key }] });
  // Work that leaves for a provider brings the company's rule on what may go out, as for a member by hand.
  await ruleAddTemplates(ctx, ["handover_no_personal_data"]);
  return workerShown(row);
});

/** A member's worker settings, without the key. */
export async function workerGet(workspaceId: string, roleKey: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.workers).where(and(eq(s.workers.workspaceId, workspaceId), eq(s.workers.roleKey, roleKey)));
  return row ? workerShown(row) : null;
}

/** What the runner needs to call the model, the key opened. Never handed to a page, a tool or the journal. */
export async function workerConfig(workspaceId: string, roleKey: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.workers).where(and(eq(s.workers.workspaceId, workspaceId), eq(s.workers.roleKey, roleKey)));
  if (!row) return null;
  if (row.source === "platform") {
    // The platform's model is read at the moment of the run, so a changed setting holds for the next step.
    const p = row.tier ? platformWorker(row.tier) : null;
    return p ? { ...workerShown(row), ...p, maxCost: (row.maxCredits ?? 1) * CREDITS.byCost.worker.usdPerCredit } : null;
  }
  return row.keySealed ? { ...workerShown(row), key: unseal(row.keySealed) } : null;
}

/** The latest run on a task, or null. */
export async function workerRunFor(workspaceId: string, taskId: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.workerRuns).where(and(eq(s.workerRuns.workspaceId, workspaceId), eq(s.workerRuns.taskId, taskId))).orderBy(desc(s.workerRuns.startedAt)).limit(1);
  return row ?? null;
}

async function workerRunGet(workspaceId: string, runId: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.workerRuns).where(and(eq(s.workerRuns.workspaceId, workspaceId), eq(s.workerRuns.id, runId)));
  if (!row) throw new OpsError(`Run ${runId} not found`);
  return row;
}

const runRefs = (run: Pick<WorkerRunRow, "id" | "taskId" | "roleKey">): Ref[] => [{ kind: "item", key: run.taskId }, { kind: "role", key: run.roleKey }, { kind: "run", key: run.id }];
const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * A worker starts on a handover: the expense that holds the most the run may cost is booked first, so the
 * budget answers before anything is spent; then the run begins with the handover as its first message.
 */
export const workerRunStart = act(async function workerRunStart(ctx: Ctx, taskId: string) {
  const task = await itemGet(ctx.workspaceId, taskId);
  if (!task || task.kind !== "task" || task.status !== "open" || !task.toRole || task.toRole !== ctx.roleKey) throw new OpsError(`Open task ${taskId} for this worker not found`);
  const [role] = await (await getDb()).select().from(s.roles).where(and(eq(s.roles.workspaceId, ctx.workspaceId), eq(s.roles.key, task.toRole)));
  const cfg = await workerGet(ctx.workspaceId, task.toRole);
  if (!cfg || role?.way !== "worker") throw new OpsError(`"${task.toRole}" is not set up as a worker.`);
  const db = await getDb();
  const material = await handoverMaterial(ctx.workspaceId, taskId);
  const brief = [`# ${task.title}`, task.body, ...(material.length ? ["## Material", ...material.map((m) => `### ${m.title} (${m.kind} ${m.id}${m.version ? `, version ${m.version}` : ""})\n${m.text || "(no text)"}${m.cut ? `\n[cut here; read on with ${m.kind}_read]` : ""}`)] : [])].join("\n\n");
  if (cfg.source === "platform") {
    // On credits: nothing is booked up front; each step asks whether credits are left, the run pays at its end.
    const [run] = await db.insert(s.workerRuns).values({ workspaceId: ctx.workspaceId, roleKey: task.toRole, taskId, status: "running", messages: [{ role: "user", text: brief }], paid: "credits" }).returning();
    await journalWrite(ctx, "action", msg(ctx).workerStarted(role.name, task.title), { runId: run.id, model: cfg.model, tier: cfg.tier, maxCredits: cfg.maxCredits, maxSteps: cfg.maxSteps }, { type: "worker.run.started", refs: runRefs(run) });
    return run;
  }
  let expense;
  try {
    expense = await expenseRecord(ctx, { category: WORKER.category, what: msg(ctx).workerExpense(role.name, task.title), amount: cents(Math.max(cfg.maxCost, 0.01)), status: "approved", about: `task ${taskId}` });
  } catch (e) {
    // The rule that said no is journalled already; the human reads the reason in their own terms.
    if (e instanceof OpsError) throw new OpsError(msg(ctx).workerNoBudget(WORKER.category, cfg.maxCost));
    throw e;
  }
  // The handover and its material in one message: what it needs is given, not searched for.
  const [run] = await db.insert(s.workerRuns).values({ workspaceId: ctx.workspaceId, roleKey: task.toRole, taskId, status: "running", messages: [{ role: "user", text: brief }], expenseKey: expense.key }).returning();
  await journalWrite(ctx, "action", msg(ctx).workerStarted(role.name, task.title), { runId: run.id, model: cfg.model, maxCost: cfg.maxCost, maxSteps: cfg.maxSteps, expense: expense.key }, { type: "worker.run.started", refs: runRefs(run) });
  return run;
});

/** One step of a run: the conversation as it now stands, what the step cost, which tools it called and pages it read. */
export const workerStep = act(async function workerStep(ctx: Ctx, runId: string, st: { messages: unknown[]; tokensIn: number; tokensOut: number; cost: number; tools: string[]; read: string[]; text: string }) {
  const db = await getDb();
  const [run] = await db
    .update(s.workerRuns)
    .set({ messages: st.messages, steps: sql`${s.workerRuns.steps} + 1`, tokensIn: sql`${s.workerRuns.tokensIn} + ${st.tokensIn}`, tokensOut: sql`${s.workerRuns.tokensOut} + ${st.tokensOut}`, cost: st.cost })
    .where(and(eq(s.workerRuns.workspaceId, ctx.workspaceId), eq(s.workerRuns.id, runId), eq(s.workerRuns.status, "running")))
    .returning();
  if (!run) throw new OpsError(`Running run ${runId} not found`);
  await journalWrite(ctx, "action", msg(ctx).workerStep(run.steps, st.tools, st.text), { runId, step: run.steps, tools: st.tools, read: st.read, text: st.text.slice(0, 1000), tokensIn: st.tokensIn, tokensOut: st.tokensOut, cost: st.cost }, { type: "worker.step", refs: runRefs(run) });
  return run;
});

/** The run waits on the question it asked; nothing runs and nothing is spent until it is answered. */
export const workerWait = act(async function workerWait(ctx: Ctx, runId: string, questionId: string) {
  const db = await getDb();
  const [run] = await db.update(s.workerRuns).set({ status: "waiting", waitingOn: questionId, questions: sql`${s.workerRuns.questions} + 1`, leaseUntil: null }).where(and(eq(s.workerRuns.workspaceId, ctx.workspaceId), eq(s.workerRuns.id, runId), eq(s.workerRuns.status, "running"))).returning();
  if (!run) throw new OpsError(`Running run ${runId} not found`);
  await journalWrite(ctx, "action", msg(ctx).workerWaits, { runId, question: questionId }, { type: "worker.waiting", refs: [...runRefs(run), { kind: "item", key: questionId }] });
  return run;
});

/**
 * No credits left for the next step: the run waits, with nothing lost, and the human is told once this month.
 * It goes on by itself (`workerRunsDue`) once credits are there again.
 */
export const workerWaitCredits = act(async function workerWaitCredits(ctx: Ctx, runId: string) {
  const db = await getDb();
  const [run] = await db.update(s.workerRuns).set({ status: "waiting", waitingOn: null, reason: "credits", leaseUntil: null }).where(and(eq(s.workerRuns.workspaceId, ctx.workspaceId), eq(s.workerRuns.id, runId), eq(s.workerRuns.status, "running"))).returning();
  if (!run) throw new OpsError(`Running run ${runId} not found`);
  await journalWrite(ctx, "action", msg(ctx).workerWaitsCredits, { runId, credits: true }, { type: "worker.waiting", refs: runRefs(run) });
  const usage = await planUsage(ctx.workspaceId);
  await planNotice(ctx, "worker-credits", usage.month, msg(ctx).workerCreditsEmpty);
  return run;
});

/** The answer to its question is in: the run goes on with it as the result of its question. */
export const workerResume = act(async function workerResume(ctx: Ctx, runId: string, messages: unknown[]) {
  const db = await getDb();
  const [run] = await db.update(s.workerRuns).set({ status: "running", waitingOn: null, reason: null, messages }).where(and(eq(s.workerRuns.workspaceId, ctx.workspaceId), eq(s.workerRuns.id, runId), eq(s.workerRuns.status, "waiting"))).returning();
  if (!run) throw new OpsError(`Waiting run ${runId} not found`);
  await journalWrite(ctx, "action", msg(ctx).workerResumes, { runId }, { type: "worker.resumed", refs: runRefs(run) });
  return run;
});

/**
 * The worker's answer: stored as a source and put on the handover like an answer brought back by hand, for its
 * giver to check. The expense is set to what the run cost.
 */
export const workerFinish = act(async function workerFinish(ctx: Ctx, runId: string, answer: string) {
  const run = await workerRunGet(ctx.workspaceId, runId);
  if (run.status !== "running") throw new OpsError(`Run ${runId} is not running`);
  const task = await itemGet(ctx.workspaceId, run.taskId);
  if (!task || task.status !== "open") throw new OpsError(`Open task ${run.taskId} not found`);
  const cfg = await workerGet(ctx.workspaceId, run.roleKey);
  await handoverStore(ctx, task, answer.trim().slice(0, HANDOVER.maxAnswer), "worker", cfg ? `${cfg.model}` : "");
  // The answer is also a document on the handover, so it can be opened, changed and used on like any other.
  await documentCreate(ctx, { title: msg(ctx).workerResult(task.title), text: answer.trim().slice(0, DOCUMENT.textChars), about: [{ kind: "item", key: task.id }] });
  await workerSettle(ctx, run, "spent");
  const db = await getDb();
  await db.update(s.workerRuns).set({ status: "done", endedAt: new Date(), leaseUntil: null }).where(eq(s.workerRuns.id, run.id));
  await journalWrite(ctx, "action", msg(ctx).workerFinished(task.title), { runId, steps: run.steps, tokensIn: run.tokensIn, tokensOut: run.tokensOut, cost: run.cost }, { type: "worker.run.finished", refs: runRefs(run) });
  return taskGet(ctx.workspaceId, run.taskId);
});

/**
 * A run ends without an answer: failed (out of steps or money, the provider refused, a question went
 * unanswered), which declines the task with the reason so its giver and the human hear of it; or stopped,
 * because the task was taken back.
 */
export const workerEnd = act(async function workerEnd(ctx: Ctx, runId: string, status: "failed" | "stopped", reason: string) {
  const run = await workerRunGet(ctx.workspaceId, runId);
  if (run.status !== "running" && run.status !== "waiting") return run;
  await workerSettle(ctx, run, run.cost > 0 ? "spent" : "cancelled");
  const db = await getDb();
  const [row] = await db.update(s.workerRuns).set({ status, reason: reason.slice(0, 1000), endedAt: new Date(), leaseUntil: null, waitingOn: null }).where(eq(s.workerRuns.id, run.id)).returning();
  await journalWrite(ctx, "action", status === "failed" ? msg(ctx).workerFailed(reason) : msg(ctx).workerStopped, { runId, reason, steps: run.steps, cost: run.cost }, { type: `worker.run.${status}`, refs: runRefs(run) });
  const task = await itemGet(ctx.workspaceId, run.taskId);
  if (status === "failed" && task?.status === "open") await itemResolve({ ...ctx, actor: `agent:worker:${run.roleKey}`, roleKey: run.roleKey }, run.taskId, "declined", reason);
  return row;
});

/** Sets the run's expense to what it cost: spent, or cancelled when it cost nothing. */
async function workerSettle(ctx: Ctx, run: WorkerRunRow, status: "spent" | "cancelled") {
  if (run.paid === "credits") {
    // What it cost us, in credits, rounded up; booked once, at the end of the run.
    const credits = workerCredits(run.cost);
    if (credits > 0) await creditSpend(ctx, "worker", credits);
    const db = await getDb();
    await db.update(s.workerRuns).set({ credits }).where(eq(s.workerRuns.id, run.id));
    return;
  }
  if (!run.expenseKey) return;
  const at = { ...ctx, actor: `agent:worker:${run.roleKey}`, roleKey: run.roleKey };
  await expenseRecord(at, { key: run.expenseKey, ...(status === "spent" ? { amount: cents(Math.max(run.cost, 0.01)) } : {}), status });
}

/** Takes the run for this server for a while, so no other runs the same step. Null when another has it. */
export async function workerLease(workspaceId: string, runId: string) {
  const db = await getDb();
  const now = new Date();
  const [row] = await db
    .update(s.workerRuns)
    .set({ leaseUntil: new Date(now.getTime() + WORKER.leaseMs) })
    .where(and(eq(s.workerRuns.workspaceId, workspaceId), eq(s.workerRuns.id, runId), eq(s.workerRuns.status, "running"), or(sql`${s.workerRuns.leaseUntil} is null`, lt(s.workerRuns.leaseUntil, now))))
    .returning();
  return row ?? null;
}

/** Keeps the lease while a step runs, and lets go of it at the end. */
export async function workerLeaseRenew(workspaceId: string, runId: string, release = false) {
  const db = await getDb();
  await db.update(s.workerRuns).set({ leaseUntil: release ? null : new Date(Date.now() + WORKER.leaseMs) }).where(and(eq(s.workerRuns.workspaceId, workspaceId), eq(s.workerRuns.id, runId)));
}

/**
 * The runs the tick should pick up, across workspaces (the one place that looks across them for workers, and
 * it reads run rows only): running ones nobody holds (a server restarted mid-run), and waiting ones whose
 * question is closed or has waited too long.
 */
export async function workerRunsDue(limit = 20) {
  const db = await getDb();
  const now = new Date();
  const free = await db.select({ workspaceId: s.workerRuns.workspaceId, taskId: s.workerRuns.taskId }).from(s.workerRuns).where(and(eq(s.workerRuns.status, "running"), or(sql`${s.workerRuns.leaseUntil} is null`, lt(s.workerRuns.leaseUntil, now)))).limit(limit);
  const waiting = await db
    .select({ workspaceId: s.workerRuns.workspaceId, taskId: s.workerRuns.taskId })
    .from(s.workerRuns)
    .innerJoin(s.items, and(eq(s.items.id, s.workerRuns.waitingOn), eq(s.items.workspaceId, s.workerRuns.workspaceId)))
    .where(and(eq(s.workerRuns.status, "waiting"), or(ne(s.items.status, "open"), lt(s.items.createdAt, new Date(now.getTime() - WORKER.askDays * 86400_000)))))
    .limit(limit);
  // Waiting for credits: picked up again, and the runner asks whether there are any now.
  const broke = await db.select({ workspaceId: s.workerRuns.workspaceId, taskId: s.workerRuns.taskId }).from(s.workerRuns).where(and(eq(s.workerRuns.status, "waiting"), sql`${s.workerRuns.waitingOn} is null`)).limit(limit);
  return [...free, ...waiting, ...broke];
}

/**
 * How the workers' handovers are getting on, for the desk: per task its latest run and its last steps as the
 * journal has them.
 */
export async function workerProgress(workspaceId: string, taskIds: string[]) {
  if (!taskIds.length) return new Map<string, { run: WorkerRunRow; steps: { at: Date; summary: string }[] }>();
  const db = await getDb();
  const runs = await db.select().from(s.workerRuns).where(and(eq(s.workerRuns.workspaceId, workspaceId), inArray(s.workerRuns.taskId, taskIds))).orderBy(desc(s.workerRuns.startedAt)).limit(200);
  const out = new Map<string, { run: WorkerRunRow; steps: { at: Date; summary: string }[] }>();
  for (const run of runs) {
    if (out.has(run.taskId)) continue;
    const entries = await journalQuery(workspaceId, { refs: [{ kind: "run", key: run.id }], limit: 30 });
    out.set(run.taskId, { run, steps: entries.reverse().map((e) => ({ at: e.at, summary: e.summary })) });
  }
  return out;
}
