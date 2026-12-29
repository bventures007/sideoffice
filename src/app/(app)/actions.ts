"use server";

import { NEW_ACCESS_TOOLS } from "@/core/tool-profile";
import { SANDBOX_CHOICES, isDemoExample } from "@/core/demo-companies";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { STANDARD_KPI_KEYS } from "@/core/kpi-templates";
import { RULE_EFFECTS, RULE_OPS } from "@/core/rule-templates";
import { DOC_KINDS } from "@/core/knowledge-templates";
import * as ops from "@/core/ops";
import { refPaths } from "@/core/refs";
import { recurrence } from "@/core/schedule";
import type { Trigger } from "@/core/triggers";
import { getI18n } from "@/i18n";
import { legal } from "@/i18n/legal";
import { format } from "@/components/ui";
import { describeRecurrence } from "@/lib/describe";
import { intlLocale, isLocale } from "@/i18n/locales";
import { isLlmProvider, LLM_PROVIDERS } from "@/lib/llm";
import { COACH_COOKIE, endSession, enterCoach, enterCompany, enterPlayground, enterSupport, START_COOKIE, getUser, isAdmin, requireChange, requireOwn, requireSparring, requireWorkspace } from "@/lib/session";
import { scopeInput } from "@/components/ScopeFields";
import { origin } from "@/lib/origin";
import { STAGE_VIEW } from "@/components/nav-all";
import { proReasonOf, type ProReason } from "@/core/plans";

/** What a form gets back: nothing on success, or a message to show the human; `pro` names the limit of the package it met. */
export type ActionResult = { error: string; pro?: ProReason } | void;

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** The acting human for a form. A field named "reason" says why; it is kept in the journal with whatever the action changes. */
async function ctxOf(form: FormData) {
  return reasoned((await requireChange()).ctx, form);
}

/** The form's "reason" field on the acting context, so every journal entry the action writes carries it. */
function reasoned(ctx: ops.Ctx, form: FormData) {
  const reason = str(form, "reason");
  return reason ? { ...ctx, reason: reason.slice(0, 2000) } : ctx;
}

const invalid = async (): Promise<ActionResult> => ({ error: (await getI18n()).t.common.invalid });

/**
 * The rule from `RecurrenceFields`. `at` is the day a calendar entry begins, which is then its start; a series
 * that needs a start (every n …, a number of times) and has none begins today.
 */
function recurrenceFromForm(form: FormData, at?: { date: string; time: string }) {
  const freq = str(form, "freq");
  const byWeekday = (freq === "monthly" || freq === "yearly") && str(form, "by") === "weekday";
  const day = str(form, freq === "quarterly" ? "qday" : "day");
  const repeats = freq !== "once";
  const interval = Number(str(form, "interval") || 1);
  const ends = str(form, "ends");
  const count = ends === "count" ? Number(str(form, "count")) : 0;
  const start = at?.date || str(form, "start") || (repeats && (interval > 1 || count) ? new Date().toISOString().slice(0, 10) : "");
  const nth = str(form, "nth");
  const except = str(form, "except").split(/[\s,;]+/).filter(Boolean);
  const everyHours = (freq === "daily" || freq === "weekly") && !at ? Number(str(form, "everyHours") || 0) : 0;
  const alsoAt = (freq === "daily" || freq === "weekly") && !at && !everyHours ? [...new Set(str(form, "alsoAt").split(/[\s,;]+/).filter(Boolean))] : [];
  return recurrence.safeParse({
    freq,
    time: at ? at.time || "00:00" : str(form, "time"),
    ...(freq === "weekly" ? { weekdays: form.getAll("weekday").map(Number) } : {}),
    ...(byWeekday ? { weekdays: [Number(str(form, "nthWeekday") || 1)], nth: nth === "last" ? "last" : Number(nth || 1) } : {}),
    ...(["monthly", "quarterly", "yearly"].includes(freq) && !byWeekday ? { day: day === "last" ? "last" : Number(day || 1) } : {}),
    ...(freq === "yearly" ? { month: Number(str(form, "month")) } : {}),
    ...(freq === "once" ? { date: str(form, "date") } : {}),
    ...(repeats && interval > 1 ? { interval } : {}),
    ...(repeats && start ? { start } : {}),
    ...(repeats && ends === "until" && str(form, "until") ? { until: str(form, "until") } : {}),
    ...(repeats && count ? { count } : {}),
    ...(repeats && except.length ? { except } : {}),
    ...(everyHours > 0 ? { everyHours, untilTime: str(form, "untilTime") } : {}),
    ...(alsoAt.length ? { alsoAt } : {}),
  });
}

/** Runs business logic and turns expected failures into a message instead of an error page. */
async function attempt(fn: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof ops.PlanLimit) return { error: e.message, pro: e.limit };
    if (e instanceof ops.OpsError) return { error: e.message };
    throw e;
  }
}

export async function saveMandate(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const mandate = str(form, "mandate");
  if (!mandate) return invalid();
  await ops.setMandate(ctx, mandate);
  const next = str(form, "next");
  if (next) redirect(next);
  revalidatePath("/plan");
}

/** Docking the founder's AI with the one-sentence start: it puts everything in and reports from then on. */
export async function startSimple(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const { locale } = await getI18n();
  const result = await attempt(() => ops.simpleStartBegin(ctx, { locale }));
  if (result) return result;
  revalidatePath("/", "layout");
  // The AI the founder picked opens the setup's connecting step on the desk.
  const ai = String(form.get("ai") ?? "");
  redirect(/^[a-z]{2,20}$/.test(ai) ? `/desk?ai=${ai}` : "/desk");
}

/** One click on the desk while setting up or in the command centre: a task in fixed words for the co-founder's AI. */
export async function askSetup(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const what = String(form.get("what") ?? "") as ops.SetupAsk;
  const result = await attempt(() => ops.setupAsk(ctx, what));
  if (result) return result;
  revalidatePath("/desk");
}

/** Running alongside ended by the founder: the co-founder settles in fully from here. */
export async function endShadow(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.shadowEnd(ctx));
  if (result) return result;
  revalidatePath("/", "layout");
}

export async function createTask(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const text = str(form, "text");
  if (!text) return invalid();
  const [title, ...rest] = text.split("\n");
  await ops.itemCreate(ctx, { direction: "to_agent", kind: "task", title: title.slice(0, 200), body: rest.join("\n").trim() });
  revalidatePath("/desk");
}

/** The founder gives a task from a desk in the Office: to that member, or to the co-founder. */
export async function giveTask(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const text = str(form, "text");
  if (!text) return invalid();
  const [title, ...rest] = text.split("\n");
  const to = str(form, "to");
  const body = rest.join("\n").trim();
  const result = await attempt(() => (to && to !== ops.COFOUNDER_KEY ? ops.taskGive(ctx, { to, title: title.slice(0, 200), body }) : ops.itemCreate(ctx, { direction: "to_agent", kind: "task", title: title.slice(0, 200), body })));
  revalidatePath("/workplace");
  revalidatePath("/desk");
  return result;
}

export async function resolveItem(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  // "later" (whether a bot joins the team) closes the question for now; it is asked again after a while.
  const later = str(form, "status") === "later";
  // "Change": the founder says how instead of yes or no; it needs the words.
  const change = str(form, "status") === "change";
  if (change && !str(form, "response")) return invalid();
  const status = str(form, "status") === "declined" || later || change ? "declined" : "done";
  const answers = Object.fromEntries([...form.entries()].filter(([k]) => k.startsWith("f_")).map(([k, v]) => [k.slice(2), String(v)]));
  // A proposed wake-up address that came without its secret: the founder pastes it here, never into the answer.
  const nudgeSecret = str(form, "nudge_secret") || undefined;
  const result = await attempt(() => ops.itemResolve(ctx, str(form, "id"), status, str(form, "response"), answers, { nudgeSecret, ...(later ? { later } : {}), ...(change ? { change } : {}) }));
  revalidatePath("/desk");
  return result;
}

/** The human answers a task that waits on them: their part is done, or they hand it to someone (`to`, the button of whom). */
export async function answerFounderTask(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const to = str(form, "to");
  const result = await attempt(() => ops.founderTaskAnswer(ctx, str(form, "id"), to || str(form, "how") === "back" ? "back" : "done", str(form, "words"), to || undefined));
  revalidatePath("/desk");
  revalidatePath("/tasks");
  return result;
}

/** The human ends a task they gave: taken back, or closed as done by their own word. */
export async function closeTask(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const id = str(form, "id");
  const result = await attempt(() => (str(form, "do") === "cancel" ? ops.taskCancel(ctx, id, "") : ops.itemResolve(ctx, id, "done", "")));
  revalidatePath("/desk");
  revalidatePath("/tasks");
  revalidatePath("/workplace");
  revalidatePath("/rooms");
  revalidatePath("/projects");
  revalidatePath("/contacts");
  return result;
}

/** The human notes where a task stands: what happened, the next step, and on whom it waits. */
export async function noteTask(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const waits = str(form, "waitsOn");
  const next = str(form, "next");
  const due = str(form, "due");
  const result = await attempt(() => ops.taskNote(ctx, str(form, "id"), { note: str(form, "note"), ...(next ? { next } : {}), ...(due ? { due } : {}), ...(waits === "us" || waits === "them" ? { waitsOn: waits } : {}) }));
  revalidatePath("/tasks");
  revalidatePath("/workplace");
  revalidatePath("/rooms");
  revalidatePath("/projects");
  revalidatePath("/contacts");
  return result;
}

/** The human makes a new link for a handover by hand, or revokes the one that holds. */
export async function handoverLink(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const id = str(form, "id");
  const result = await attempt(async () => { if (str(form, "do") === "revoke") await ops.handoverLinkRevoke(ctx, id); else await ops.handoverLinkCreate(ctx, id); });
  revalidatePath("/desk");
  return result;
}

/** The human brings back what another AI answered to a handover they carried there. */
export async function answerHandover(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.handoverAnswer(ctx, str(form, "id"), str(form, "answer")));
  revalidatePath("/desk");
  return result;
}

export async function setKpiTarget(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const raw = str(form, "target").replace(",", ".");
  const target = raw === "" ? null : Number(raw);
  if (target !== null && !Number.isFinite(target)) return invalid();
  const result = await attempt(() => ops.kpiSetTarget(ctx, str(form, "key"), target));
  revalidatePath("/kpis");
  revalidatePath("/workplace");
  revalidatePath("/desk");
  return result;
}

export async function addKpis(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const keys = form.get("standard") ? STANDARD_KPI_KEYS : form.getAll("key").map(String);
  await ops.kpiAddTemplates(ctx, keys);
  revalidatePath("/kpis");
}

export async function removeKpi(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.kpiSetActive(ctx, str(form, "key"), false));
  revalidatePath("/kpis");
  return result;
}

export async function deskKpi(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.kpiSetDesk(ctx, str(form, "key"), str(form, "on") === "1"));
  revalidatePath("/kpis");
  revalidatePath("/desk");
  revalidatePath("/workplace");
  return result;
}

/** A task for the main AI about how a figure is fetched: in the human's words, or only to measure it now. */
export async function askKpi(form: FormData): Promise<ActionResult> {
  const text = str(form, "text");
  if (!text && str(form, "how") !== "measure") return invalid();
  const result = await attempt(async () => { await ops.kpiAsk(await ctxOf(form), str(form, "key"), str(form, "how") === "measure" ? "" : text); });
  revalidatePath("/desk");
  revalidatePath("/workplace");
  revalidatePath("/tasks");
  return result;
}

/** Saves a contract's rules; in expert mode also its schema and keys as JSON. */
export async function saveContract(form: FormData): Promise<ActionResult> {
  const { ctx: acting, workspace } = await requireChange();
  const ctx = reasoned(acting, form);
  const { t } = await getI18n();
  const current = await ops.contractGet(workspace.id, str(form, "name")).catch(() => null);
  if (!current) return invalid();
  let schema = current.schema as object;
  let refs = current.refs ?? undefined;
  if (form.has("schema")) {
    try {
      schema = JSON.parse(String(form.get("schema")));
      const parsed = refPaths.safeParse(JSON.parse(String(form.get("refs") || "{}")));
      if (!parsed.success || typeof schema !== "object" || schema === null) return { error: t.contracts.badJson };
      refs = parsed.data;
    } catch {
      return { error: t.contracts.badJson };
    }
  }
  const result = await attempt(() => ops.contractUpsert(ctx, current.name, schema, String(form.get("rules") ?? "").trim(), refs));
  revalidatePath("/contracts");
  return result;
}

export async function removeRecord(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const reason = str(form, "reason");
  if (!reason) return invalid();
  const result = await attempt(() => ops.recordRemove(ctx, str(form, "contract"), str(form, "key"), reason));
  revalidatePath("/data");
  revalidatePath("/books", "layout");
  return result;
}

export async function setApp(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.appSetEnabled(ctx, str(form, "key"), form.get("enabled") === "1"));
  revalidatePath("/", "layout");
  return result;
}

export async function rebuildState(): Promise<ActionResult> {
  const { ctx } = await requireChange();
  await ops.stateRebuild(ctx);
  revalidatePath("/data");
}

export async function addSkills(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  if (form.get("standard")) await ops.skillStandardSet(ctx);
  else await ops.skillAddTemplates(ctx, form.getAll("key").map(String));
  revalidatePath("/skills");
  revalidatePath("/team");
}

export async function deactivateSkill(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.skillSetActive(ctx, str(form, "key"), false));
  revalidatePath("/skills");
  return result;
}

export async function saveSkill(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const name = str(form, "name");
  const summary = str(form, "summary");
  const body = String(form.get("body") ?? "").trim();
  if (!name || !summary || !body) return invalid();
  const result = await attempt(() => ops.skillSave(ctx, { key: str(form, "key") || undefined, name, summary, body, category: str(form, "category") || undefined }));
  revalidatePath("/skills");
  return result;
}

export async function setSkillTrigger(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const kind = str(form, "kind");
  let trigger: Trigger;
  if (kind === "schedule") {
    const parsed = recurrenceFromForm(form);
    if (!parsed.success) return invalid();
    trigger = { kind: "schedule", recurrence: parsed.data };
  } else if (kind === "event") {
    const sources = str(form, "sources").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 10);
    trigger = { kind: "event", sources: sources.length ? sources : null };
  } else trigger = { kind: "manual" };
  const result = await attempt(() => ops.skillSetTrigger(ctx, str(form, "key"), trigger));
  revalidatePath("/skills");
  revalidatePath("/schedule");
  return result;
}

/** The mandate page: business model and expectation, optionally followed by setting everything up. */
export async function saveMandatePage(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const mandate = str(form, "mandate");
  if (!mandate) return invalid();
  await ops.setMandate(ctx, mandate);
  if (form.get("setup")) await ops.setupOperations(ctx);
  const next = str(form, "next");
  if (next) redirect(next);
  revalidatePath("/", "layout");
}

/**
 * A worker for a team member: its settings, and on the way the monthly budget of the category ai its runs book
 * their cost under. An experiment: only the operator, and anyone in their own sandbox.
 */
export async function saveWorker(form: FormData): Promise<ActionResult> {
  const session = await requireChange();
  const { t } = await getI18n();
  if (!session.playground && !isAdmin(session.user)) return { error: t.team.worker.notAllowed };
  const ctx = reasoned(session.ctx, form);
  const num = (k: string) => Number(str(form, k).replace(",", "."));
  // The provider by name gives the wire format and its usual address; an address typed under "more settings" wins.
  const chosen = str(form, "provider");
  const provider = LLM_PROVIDERS[isLlmProvider(chosen) ? chosen : "openai"];
  if (str(form, "source") !== "platform" && chosen === "other" && !str(form, "baseUrl")) return { error: t.team.worker.baseUrlNeeded };
  const result = await attempt(async () => {
    const budget = str(form, "budget");
    if (budget && str(form, "source") !== "platform") await ops.budgetSet(ctx, { budget: ops.WORKER.category, limit: num("budget") });
    const hosts = str(form, "hosts").split(/[\s,;]+/).filter(Boolean);
    const tier = str(form, "tier") as ops.WorkerTier;
    if (str(form, "source") === "platform") return ops.workerSave(ctx, { roleKey: str(form, "key"), source: "platform", tier, maxCredits: Math.round(num("maxCredits")), maxSteps: Math.round(num("maxSteps")), webHosts: hosts });
    return ops.workerSave(ctx, {
      roleKey: str(form, "key"), api: provider.api, baseUrl: str(form, "baseUrl") || provider.url || undefined, model: str(form, "model"),
      key: str(form, "apiKey") || undefined, priceIn: num("priceIn"), priceOut: num("priceOut"), maxSteps: Math.round(num("maxSteps")), maxCost: num("maxCost"),
      webHosts: str(form, "hosts").split(/[\s,;]+/).filter(Boolean),
    });
  });
  revalidatePath("/team");
  return result;
}

/** Who does a member's work: the co-founder itself, or the human by hand in another AI. A worker is set up with its own form. */
export async function setRoleWay(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const way = str(form, "way") === "by_hand" ? "by_hand" : "connected";
  const result = await attempt(() => ops.roleSetWay(ctx, str(form, "key"), way, form.has("thinker") ? str(form, "thinker") : undefined));
  revalidatePath("/team");
  return result;
}

/** Whom a member reports to, for the organigram in the Office: another member, the main AI, or nobody yet. */
export async function setRoleLead(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.roleEdit(ctx, { key: str(form, "key"), reportsTo: str(form, "reportsTo") }));
  revalidatePath("/team");
  revalidatePath("/workplace");
  return result;
}

/** A budget the human sets: the total for the month, one from the library, or one of their own by name. */
export async function setBudget(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const limit = Number(str(form, "value").replace(",", "."));
  if (!str(form, "budget") || !str(form, "value") || !Number.isFinite(limit)) return invalid();
  const result = await attempt(() => ops.budgetSet(ctx, { budget: str(form, "budget"), limit }));
  revalidatePath("/budget");
  revalidatePath("/rules");
  return result;
}

/** An expense the human enters themself. */
export async function addExpense(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const amount = Number(str(form, "amount").replace(",", "."));
  if (!Number.isFinite(amount)) return invalid();
  const result = await attempt(() => ops.expenseRecord(ctx, { category: str(form, "category"), what: str(form, "what"), amount, day: str(form, "day") || undefined, status: str(form, "status") === "planned" ? "planned" : "spent", vendor: str(form, "vendor") || undefined, project: str(form, "project") || undefined, recurring: form.get("recurring") === "on" }));
  revalidatePath("/budget");
  revalidatePath("/projects");
  return result;
}

/** What a project may cost; an empty field takes the budget away. */
export async function setProjectBudget(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const raw = str(form, "budget").replace(",", ".");
  if (raw && !Number.isFinite(Number(raw))) return invalid();
  const result = await attempt(() => ops.projectSetBudget(ctx, str(form, "id"), raw ? Number(raw) : null));
  revalidatePath("/projects");
  revalidatePath("/budget");
  return result;
}

export async function stepProject(form: FormData): Promise<ActionResult> {
  const status = str(form, "status");
  const result = await attempt(async () => { await ops.projectStep(await ctxOf(form), str(form, "id"), str(form, "step"), status === "done" || status === "skipped" ? status : "open"); });
  revalidatePath("/projects");
  return result;
}

/** One step of a running project: a new one (no "step"), or its title, day and place changed. */
export async function setProjectStage(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.projectSetStage(await ctxOf(form), str(form, "id"), str(form, "stage") || null); });
  revalidatePath("/projects");
  revalidatePath("/journey");
  return result;
}

export async function saveProjectStep(form: FormData): Promise<ActionResult> {
  const position = Number(str(form, "position"));
  const result = await attempt(async () => { await ops.projectStepSave(await ctxOf(form), str(form, "id"), { stepId: str(form, "step") || undefined, ...(form.has("title") ? { title: str(form, "title") } : {}), ...(form.has("due") ? { due: str(form, "due") } : {}), ...(position >= 1 ? { position } : {}) }); });
  revalidatePath("/projects");
  return result;
}

export async function removeProjectStep(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.projectStepRemove(await ctxOf(form), str(form, "id"), str(form, "step")); });
  revalidatePath("/projects");
  return result;
}

export async function closeProject(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.projectClose(await ctxOf(form), str(form, "id"), str(form, "status") === "dropped" ? "dropped" : "done", str(form, "result")); });
  revalidatePath("/projects");
  return result;
}

/**
 * Plans a sparring: when, where, with whom and what about. Rule 39, reason 1: the date with their sparring partner is
 * the founder's own appointment; the record of it is the AI's work, through sparring_* tools.
 */
export async function planSparring(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.sparringPlan(reasoned((await requireSparring()).ctx, form), { title: str(form, "title"), at: str(form, "at"), place: str(form, "place"), people: str(form, "people"), focus: str(form, "focus") }); });
  revalidatePath("/sparring");
  return result;
}

/** The founder says in a sentence what they want to reach; their AI plans the goal (rule 39: it gives the AI work). */
export async function dictateProject(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.projectDictate(await ctxOf(form), { words: str(form, "words"), area: str(form, "area") }); });
  revalidatePath("/projects");
  revalidatePath("/");
  return result;
}

/** The founder says a sparring in their own words; their AI plans it (rule 39: it gives the AI work). */
export async function dictateSparring(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.sparringDictate(await ctxOf(form), str(form, "words")); });
  revalidatePath("/sparring");
  revalidatePath("/");
  return result;
}

/** The owner of a self-hosted server makes a link for someone's account (rule 44). Rule 39, reason 1: an account is the human's. */
export async function loginLink(form: FormData): Promise<{ error: string } | { link: string }> {
  const { ctx, user } = await requireChange();
  let link = "";
  const result = await attempt(async () => { link = `${await origin()}/login/set/${(await ops.loginInvite(ctx, user.id, str(form, "email"))).code}`; });
  revalidatePath("/settings");
  return result ?? { link };
}

/** The owner closes someone's account on their server; nothing in it is deleted. */
export async function loginShut(form: FormData): Promise<ActionResult> {
  const { ctx, user } = await requireChange();
  const result = await attempt(() => ops.loginClose(ctx, user.id, str(form, "login")));
  revalidatePath("/settings");
  return result;
}

/** The person opens a further company beside their own (rule 43) and is in it at once. Rule 39, reason 1: an account is the human's. */
export async function companyNew(form: FormData): Promise<ActionResult> {
  const { user } = await requireOwn();
  const result = await attempt(async () => { await enterCompany((await ops.companyOpen(user, { name: str(form, "name"), email: str(form, "email") })).id); });
  if (result) return result;
  revalidatePath("/", "layout");
  redirect("/desk");
}

/** The founder asks for Pro. Rule 39, reason 1: what the company pays is only the human's to decide. */
export async function requestPro(form: FormData): Promise<ActionResult> {
  const { ctx, user } = await requireChange();
  const result = await attempt(() => ops.planRequest(ctx, user, proReasonOf(form.get("why")) ?? "settings"));
  if (result) return result;
  revalidatePath("/", "layout");
}

/** Where the founder goes to pay for Pro, or to manage the subscription: the payment provider's page, never a form of ours. */
async function billingPage(open: () => Promise<string>): Promise<{ url: string } | { error: string }> {
  try {
    return { url: await open() };
  } catch (e) {
    if (e instanceof ops.OpsError) return { error: e.message };
    console.error("billing", e);
    return { error: (await getI18n()).t.pro.payFailed };
  }
}

/** The founder pays for Pro. Rule 39, reason 1, as `requestPro`. */
export async function payPro(form: FormData) {
  const { ctx, user } = await requireChange();
  return billingPage(async () => ops.checkoutStart(ctx, user, proReasonOf(form.get("why")) ?? "settings", await origin(), form.get("agreed") === "on"));
}

/** The founder changes how they pay, finds invoices or ends the subscription. */
export async function managePro() {
  const { ctx, user } = await requireChange();
  return billingPage(async () => ops.billingPortal(ctx, user, await origin()));
}

/** What a person tells the operator. Kept with the real company they are in; from the demo, the sandbox or a company they coach, with their own. */
export async function sendFeedback(form: FormData): Promise<ActionResult> {
  const { user, own, actor } = await requireOwn();
  const { workspace, held } = await requireWorkspace();
  const at = held ? workspace : own;
  if (!str(form, "text")) return invalid();
  return attempt(() => ops.feedbackSend({ workspaceId: at.id, actor, locale: at.locale }, user, { text: str(form, "text"), category: str(form, "category"), url: str(form, "url") }));
}

/** The person goes into one of their companies: a further one by its id, or (empty) their own. From the consent page they come back to it. */
export async function companyEnter(form: FormData) {
  const { user } = await requireOwn();
  const id = str(form, "company");
  await enterCompany(id && (await ops.companyHeld(user.id, id)) ? id : null);
  revalidatePath("/", "layout");
  const next = str(form, "next");
  redirect(next.startsWith("/oauth/authorize?") ? next : "/desk");
}

/** Which address may sign in to a further company directly, until someone did. */
export async function companyAddress(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.companyAddressSet(await ctxOf(form), str(form, "email")); });
  revalidatePath("/settings");
  return result;
}

/** The company's own account ends that who opened it can switch to it. */
export async function companyRelease(form: FormData): Promise<ActionResult> {
  const { user, ctx } = await requireChange();
  const result = await attempt(() => ops.companyRelease(reasoned(ctx, form), user.id));
  revalidatePath("/settings");
  return result;
}

/** A coach prepares a company for someone (rule 41): a company of nobody's yet, and the link to take it over with. */
export async function coachClient(form: FormData): Promise<ActionResult> {
  const { user, own } = await requireOwn();
  const result = await attempt(async () => { await ops.coachClientCreate(user, { company: str(form, "company"), email: str(form, "email"), locale: str(form, "locale") === "en" ? "en" : str(form, "locale") === "de" ? "de" : own.locale }); });
  revalidatePath("/coach");
  return result;
}

/** A coach goes into one of their companies, or back to their own (no seat). */
export async function coachEnter(form: FormData) {
  const { user } = await requireOwn();
  const seat = str(form, "seat");
  const found = seat ? await ops.coachSeatFor(user, seat) : null;
  await enterPlayground(false);
  await enterSupport(null);
  await enterCoach(found ? found.seat.id : null);
  revalidatePath("/", "layout");
  redirect(found ? (found.seat.status === "preparing" ? "/desk" : "/sparring") : "/coach");
}

/** A coach removes a company nobody took over yet: erased whole. */
export async function coachClientDrop(form: FormData): Promise<ActionResult> {
  const { user } = await requireOwn();
  const result = await attempt(async () => { await ops.coachClientRemove(user, str(form, "seat")); });
  revalidatePath("/coach");
  return result;
}

/** The founder sets which areas their coach keeps (checkboxes "area"). */
export async function coachAreas(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.coachSeatAreas(await ctxOf(form), str(form, "seat"), form.getAll("area").map(String)); });
  revalidatePath("/connect");
  return result;
}

/** The founder invites a coach they know into their office, by the address the coach signs in with. */
export async function coachInviteSend(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.coachSeatInvite(await ctxOf(form), str(form, "email")); });
  revalidatePath("/connect");
  return result;
}

/** The founder saw what their coach prepared: the card on the desk goes. */
export async function coachWelcomeDone(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.coachWelcomeSeen(await ctxOf(form), str(form, "seat")); });
  revalidatePath("/", "layout");
  return result;
}

/** The founder ends their coach's access. */
export async function coachEnd(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.coachSeatEnd(await ctxOf(form), str(form, "seat")); });
  revalidatePath("/connect");
  return result;
}

/** Hangs a file on something, or takes it off (field "detach"). */
export async function attachFile(form: FormData): Promise<ActionResult> {
  // What it is hung on comes as "kind" and "key", or as one choice "on" ("kind:key"; a key may hold a colon, a kind never).
  const on = str(form, "on");
  const at = on.indexOf(":");
  const [id, kind, key] = [str(form, "id"), at > 0 ? on.slice(0, at) : str(form, "kind"), at > 0 ? on.slice(at + 1) : str(form, "key")];
  if (!id || !kind || !key) return invalid();
  const result = await attempt(async () => {
    const ctx = await ctxOf(form);
    await (str(form, "detach") ? ops.fileDetach(ctx, id, [{ kind, key }]) : ops.fileAttach(ctx, id, [{ kind, key }]));
  });
  revalidatePath("/files");
  revalidatePath("/projects");
  return result;
}

/** An account from the form: the team members come as checkboxes, everything else as plain fields. */
export async function saveAccount(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const name = str(form, "name");
  if (!name) return invalid();
  const signIn = str(form, "signIn") as ops.AccountInput["signIn"];
  const status = str(form, "status") as ops.AccountInput["status"];
  const result = await attempt(() => ops.accountSave(ctx, { key: str(form, "key") || undefined, name, service: str(form, "service"), kind: form.has("kind") ? (str(form, "kind") as ops.AccountKind | "") : undefined, handle: str(form, "handle"), url: str(form, "url"), purpose: str(form, "purpose"), signIn: signIn || undefined, signInNote: str(form, "signInNote"), vaultItem: signIn === "vault" ? str(form, "vaultItem") : undefined, roleKeys: form.getAll("role").map(String), status: status || undefined }));
  revalidatePath("/accounts");
  revalidatePath("/team");
  return result;
}

/** Where the company keeps its sign-ins: which password manager and the vault. */
export async function setPasswordManager(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const kind = str(form, "kind");
  if (!kind) return invalid();
  const result = await attempt(async () => { await ops.passwordManagerSet(ctx, { kind, name: form.has("name") ? str(form, "name") : undefined, vault: form.has("vault") ? str(form, "vault") : undefined }); });
  revalidatePath("/accounts");
  return result;
}

/** A contact from the form: the fields given, the primary email and phone as identifiers to add. */
export async function saveContact(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const key = str(form, "key") || undefined;
  const name = str(form, "name");
  if (!name) return invalid();
  const kind = (str(form, "kind") || undefined) as ops.ContactInput["kind"];
  const add = [["email", str(form, "email")], ["phone", str(form, "phone")]].filter(([, v]) => v).map(([kind, value]) => ({ kind, value, primary: true }));
  const result = await attempt(async () => {
    await ops.contactSave(ctx, {
      key, kind, name, organization: kind === "organization" ? undefined : str(form, "organization"),
      position: str(form, "position"), relations: form.getAll("relation").map(String), address: str(form, "address"), website: str(form, "website"),
      channel: str(form, "channel"), note: str(form, "note"), roleKeys: form.getAll("role").map(String), add,
    });
  });
  revalidatePath("/contacts");
  return result;
}

/** One more address, number, domain or handle for a contact, or one taken off. */
export async function saveContactId(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const id = { kind: str(form, "kind"), value: str(form, "value") };
  if (!id.value) return invalid();
  const result = await attempt(async () => { await ops.contactSave(ctx, { key: str(form, "key"), ...(str(form, "remove") ? { remove: [id] } : { add: [{ ...id, primary: Boolean(str(form, "primary")) }] }) }); });
  revalidatePath("/contacts");
  return result;
}

export async function removeContact(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.contactRemove(await ctxOf(form), str(form, "key")); });
  revalidatePath("/contacts");
  return result;
}

/**
 * Erases a person at their request (or restricts them while records about them must be kept). The human types the
 * word shown as confirmation, because it cannot be undone.
 */
export async function eraseContact(form: FormData): Promise<ActionResult> {
  const key = str(form, "key");
  if (!key || str(form, "confirm").trim().toLowerCase() !== str(form, "word").trim().toLowerCase()) return invalid();
  const result = await attempt(async () => { await ops.subjectErase(await ctxOf(form), key); });
  revalidatePath("/contacts");
  return result;
}

/** Shreds the text of one journal entry that mentions a person. */
export async function shredEntry(form: FormData): Promise<ActionResult> {
  const id = Number(str(form, "id"));
  if (!Number.isInteger(id) || id <= 0) return invalid();
  const result = await attempt(async () => { await ops.entryShred(await ctxOf(form), id); });
  revalidatePath("/contacts");
  return result;
}

/** Merges another contact into this one; the other is named by its key or by one of its emails or numbers. */
export async function mergeContacts(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const keep = str(form, "keep"), other = str(form, "drop");
  if (!keep || !other) return invalid();
  const result = await attempt(async () => {
    const drop = other.startsWith("c_") ? other : (await ops.contactKeysFor(ctx.workspaceId, [{ kind: other.includes("@") ? "email" : "phone", value: other }]))[0];
    if (!drop) throw new ops.OpsError(`No contact with "${other}".`);
    await ops.contactMerge(ctx, keep, drop);
  });
  revalidatePath("/contacts");
  return result;
}

/** A stage of the customer journey from the form; the place is counted from 1 for the human and from 0 underneath. */
export async function saveJourneyStage(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const name = str(form, "name");
  if (!name) return invalid();
  const place = Number(str(form, "position"));
  const kpi = str(form, "kpi");
  const result = await attempt(() => ops.journeyStageSave(ctx, { key: str(form, "key") || undefined, name, position: Number.isInteger(place) && place > 0 ? place - 1 : undefined, need: str(form, "need"), offer: str(form, "offer"), signal: str(form, "signal"), signalStrength: str(form, "signalStrength") as ops.JourneyStageInput["signalStrength"], holdsBack: str(form, "holdsBack"), kpi: kpi || null, scene: sceneOf(form), ...(form.has("kpis_shown") ? { kpis: form.getAll("kpis").map(String) } : {}), evidence: (str(form, "evidence") || undefined) as ops.JourneyStageInput["evidence"] }));
  revalidatePath("/journey");
  return result;
}

/** The questions of a scene from a form; only those the form carries change. */
const sceneOf = (form: FormData) => Object.fromEntries(ops.JOURNEY_SCENE.filter((q) => form.has(`scene_${q}`)).map((q) => [q, str(form, `scene_${q}`)]));

/** The human looked at a scene and says it fits. */
/** The human looked at a scene and says it fits; with "end" the story is told with it, in the same click. */
export async function confirmJourneyStage(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.journeyConfirm(await ctxOf(form), str(form, "key"), { end: str(form, "end") === "1" }); });
  revalidatePath("/journey");
  const next = str(form, "next");
  if (!result && next.startsWith("/journey?")) redirect(next);
  return result;
}

/** The human looked over the whole story; "complete" says it is told to its end. */
export async function reviewJourney(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.journeyReview(await ctxOf(form), str(form, "journey") || undefined, str(form, "complete") === "1"); });
  revalidatePath("/journey");
  return result;
}

/** Hands working out the customer journey to the co-founder, as a task on the desk. */
export async function startJourney(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.journeyStart(await ctxOf(form), str(form, "story") || undefined); });
  revalidatePath("/desk");
  revalidatePath("/journey");
  return result;
}

/** Takes a finished example as the starting point of the customer journey, then shows it. */
export async function adoptJourneyExample(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.journeyAdopt(await ctxOf(form), str(form, "example")); });
  if (result) return result;
  revalidatePath("/journey");
  redirect("/journey?v=scenes");
}

/** Draws a stage's picture with the image service, for credits. */
export async function drawStagePicture(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.journeyPicture(await ctxOf(form), str(form, "key")); });
  revalidatePath("/journey");
  return result;
}

/** Draws every picture a journey still lacks, in the background, for credits. */
export async function drawJourneyPictures(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.journeyPicturesAll(await ctxOf(form), str(form, "journey") || undefined); });
  revalidatePath("/journey");
  return result;
}

/** A note on one thing (an object, a document, a contact) that becomes a task for the co-founder naming it (rule 39). */
export async function noteToAi(form: FormData): Promise<ActionResult> {
  const text = str(form, "text");
  if (!text) return invalid();
  const kind = str(form, "kind");
  const about: ops.NoteAbout | null = kind === "record" ? { kind, contract: str(form, "contract"), key: str(form, "key") } : kind === "document" ? { kind, id: str(form, "id") } : kind === "contact" ? { kind, key: str(form, "key") } : null;
  if (!about) return invalid();
  const result = await attempt(async () => { await ops.noteOn(await ctxOf(form), about, text); });
  revalidatePath("/desk");
  revalidatePath("/tasks");
  return result;
}

/** Asks the co-founder to look at one scene and say what would make it clearer. */
export async function askSceneFeedback(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.journeyFeedback(await ctxOf(form), str(form, "key")); });
  revalidatePath("/desk");
  revalidatePath("/journey");
  return result;
}

export async function askForStage(form: FormData): Promise<ActionResult> {
  const text = str(form, "text");
  if (!text) return invalid();
  const result = await attempt(async () => { await ops.journeyTask(await ctxOf(form), str(form, "key"), text); });
  revalidatePath("/desk");
  revalidatePath("/journey");
  return result;
}

/** Makes what comes before a stage of a main journey a way in of its own, which leads into that stage. */
export async function splitJourney(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.journeySplit(await ctxOf(form), str(form, "key"), { name: str(form, "name"), cast: { who: str(form, "who") }, gather: str(form, "gather") === "1" }); });
  revalidatePath("/journey");
  return result;
}

export async function removeJourneyStage(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.journeyStageRemove(await ctxOf(form), str(form, "key")); });
  revalidatePath("/journey");
  return result;
}

/** A path for one case of one figure, from a first to a last month in a straight line. */
export async function setKpiPath(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const num = (k: string) => Number(str(form, k).replace(",", "."));
  const [start, end] = [num("start"), num("end")];
  if (!str(form, "start") || !str(form, "end") || !Number.isFinite(start) || !Number.isFinite(end)) return invalid();
  const result = await attempt(async () => { await ops.kpiTargetsSet(ctx, ops.kpiRamp({ kpi: str(form, "kpi"), scenario: str(form, "scenario") as ops.KpiScenario, from: str(form, "from"), to: str(form, "to"), start, end })); });
  revalidatePath("/journey");
  revalidatePath("/kpis");
  return result;
}

export async function removeAccount(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.accountRemove(await ctxOf(form), str(form, "key")); });
  revalidatePath("/accounts");
  revalidatePath("/schedule");
  return result;
}

export async function saveDocument(form: FormData): Promise<ActionResult> {
  const id = str(form, "id");
  const title = str(form, "title");
  if (!id || !title) return invalid();
  const content = String(form.get("content") ?? "");
  const version = Number(str(form, "version")) || undefined;
  const result = await attempt(async () => {
    const ctx = await ctxOf(form);
    const doc = await ops.documentGet(ctx.workspaceId, id);
    await ops.documentEdit(ctx, id, { title, version, ...(doc.kind === "table" ? { csv: content } : { text: content }) });
  });
  if (result) return result;
  revalidatePath("/documents");
  redirect(`/documents?d=${id}`);
}

export async function attachDocument(form: FormData): Promise<ActionResult> {
  const on = str(form, "on");
  const at = on.indexOf(":");
  const [id, kind, key] = [str(form, "id"), at > 0 ? on.slice(0, at) : str(form, "kind"), at > 0 ? on.slice(at + 1) : str(form, "key")];
  if (!id || !kind || !key) return invalid();
  const result = await attempt(async () => {
    const ctx = await ctxOf(form);
    await (str(form, "detach") ? ops.documentDetach(ctx, id, [{ kind, key }]) : ops.documentAttach(ctx, id, [{ kind, key }]));
  });
  revalidatePath("/documents");
  revalidatePath("/projects");
  return result;
}

export async function removeDocument(form: FormData): Promise<ActionResult> {
  const id = str(form, "id");
  if (!id) return invalid();
  const result = await attempt(async () => { await ops.documentRemove(await ctxOf(form), id); });
  if (result) return result;
  revalidatePath("/documents");
  redirect("/documents");
}

export async function removeRole(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.roleRemove(await ctxOf(form), str(form, "key")); });
  revalidatePath("/team");
  return result;
}

/** A new access shows its token once; a refusal (the package is full, the demo) comes back as words. */
export type TokenResult = string | { error: string } | null;

export async function createRoleAccess(_prev: TokenResult, form: FormData): Promise<TokenResult> {
  try {
    const token = await ops.roleCreateAccess(await ctxOf(form), str(form, "key"));
    revalidatePath("/team");
    return token;
  } catch (e) {
    if (e instanceof ops.OpsError) return { error: e.message };
    throw e;
  }
}

export async function saveSchedule(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const parsed = recurrenceFromForm(form);
  const title = str(form, "title");
  if (!parsed.success || !title) return invalid();
  const result = await attempt(() =>
    ops.scheduleSave(ctx, { id: str(form, "id") || undefined, title: title.slice(0, 200), instructions: str(form, "instructions"), agent: str(form, "agent").slice(0, 80), recurrence: parsed.data, skillKey: str(form, "skill") || null, roleKey: str(form, "role") || null, ...(form.has("accounts_shown") ? { accountKeys: form.getAll("account").map(String) } : {}) }),
  );
  revalidatePath("/schedule");
  return result;
}

/** A calendar from its form: name, colour, the project it belongs to, and at most one kind of objects it shows. */
export async function saveCalendar(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const name = str(form, "name");
  if (!name) return invalid();
  const contract = str(form, "contract");
  const whereField = str(form, "whereField");
  // A calendar with more than the form can show (set up by the co-founder) keeps what it shows.
  const shows = form.get("keepShows") ? undefined : contract ? [{ contract, date: str(form, "dateField"), ...(str(form, "endField") ? { end: str(form, "endField") } : {}), ...(whereField && str(form, "whereValue") ? { where: { [whereField]: str(form, "whereValue") } } : {}) }] : [];
  if (shows?.some((x) => !x.date)) return invalid();
  const result = await attempt(() => ops.calendarSave(ctx, { key: str(form, "key") || undefined, name, description: str(form, "description"), tone: Number(str(form, "tone") || 0) || undefined, projectId: str(form, "project") || null, shows }));
  revalidatePath("/schedule");
  return result;
}

export async function removeCalendar(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.calendarRemove(await ctxOf(form), str(form, "key")); });
  revalidatePath("/schedule");
  return result;
}

/** A date in a calendar from its form. With "repeats" the rule's fields become the entry's own, flat. */
export async function saveCalendarEntry(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const title = str(form, "title");
  const date = str(form, "date");
  const time = str(form, "allDay") ? "" : str(form, "time");
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return invalid();
  let rule = {};
  if (str(form, "repeats")) {
    const parsed = recurrenceFromForm(form, { date, time });
    if (!parsed.success || parsed.data.freq === "once") return invalid();
    const r = parsed.data;
    rule = { repeat: r.freq, weekdays: r.weekdays, day: r.day, month: r.month, nth: r.nth, interval: r.interval, until: r.until, count: r.count, except: r.except };
  }
  const endDate = str(form, "endDate");
  const data = { calendar: str(form, "calendar"), title: title.slice(0, 200), date, time: time || undefined, endDate: endDate > date ? endDate : undefined, endTime: (!str(form, "allDay") && str(form, "endTime")) || undefined, place: str(form, "place").slice(0, 200), note: str(form, "note").slice(0, 4000), project: str(form, "project") || undefined, ...rule };
  const key = str(form, "key");
  const scope = str(form, "scope");
  // One day of an entry that exists, opened in the calendar: changed for that day, the following, or all.
  const result = await attempt(() =>
    key && str(form, "day") ? ops.calendarEntryChange(ctx, key, str(form, "day"), scope === "one" || scope === "following" ? scope : "all", data) : ops.calendarEntrySave(ctx, { key: key || undefined, ...data }),
  );
  revalidatePath("/schedule");
  return result;
}

/** One day of a series: leave it out ("skip"), end the series there ("end"), or take the whole entry away ("remove"). */
export async function changeCalendarEntry(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const key = str(form, "key");
  const day = str(form, "day");
  const what = str(form, "what");
  const result = await attempt(async () => {
    if (what === "skip") await ops.calendarEntrySkip(ctx, key, day);
    else if (what === "end") await ops.calendarEntryEndBefore(ctx, key, day);
    else await ops.calendarEntryRemove(ctx, key);
  });
  revalidatePath("/schedule");
  return result;
}

/** Called by the calendar when a date is dropped on another day or time; for a series, `scope` says what follows. */
/** What the calendar holds on to after a drop, so its "Undo" can take exactly that move back. */
export type MoveUndo = ({ kind: "schedule" } & ops.ScheduleMoveUndo) | ({ kind: "date" } & ops.CalendarMoveUndo);

/** "Undo" on the toast after a drop. */
export async function undoMove(undo: MoveUndo): Promise<ActionResult> {
  const result = await attempt(async () => {
    const { ctx } = await requireChange();
    if (undo.kind === "schedule") await ops.scheduleMoveUndo(ctx, undo);
    else await ops.calendarEntryMoveUndo(ctx, undo);
  });
  revalidatePath("/schedule");
  return result;
}

export async function moveCalendarEntry(key: string, day: string, to: string, time: string | null, scope: "one" | "following" | "all"): Promise<{ error: string } | { moved: string; undo: MoveUndo }> {
  try {
    const { ctx } = await requireChange();
    const { undo } = await ops.calendarEntryMove(ctx, key, day, to, time, scope);
    revalidatePath("/schedule");
    return { moved: (await getI18n()).t.schedule.moved, undo: { kind: "date", ...undo } };
  } catch (e) {
    if (e instanceof ops.OpsError) return { error: e.message };
    throw e;
  }
}

/** Called by the calendar when an entry is dropped somewhere else. Answers with the new rule in words, for the toast. */
export async function moveSchedule(id: string, from: string, to: string, time: string): Promise<{ error: string } | { moved: string; undo: MoveUndo }> {
  try {
    const { ctx } = await requireChange();
    const { title, recurrence: next, undo } = await ops.scheduleMove(ctx, id, from, to, time);
    const { locale, t } = await getI18n();
    revalidatePath("/schedule");
    return { moved: `${title}: ${describeRecurrence(next, t, locale)}`, undo: { kind: "schedule", ...undo } };
  } catch (e) {
    if (e instanceof ops.OpsError) return { error: e.message };
    throw e;
  }
}

export async function toggleSchedule(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.scheduleSetActive(ctx, str(form, "id"), str(form, "active") === "1"));
  revalidatePath("/schedule");
  return result;
}

export async function saveDoc(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const title = str(form, "title");
  if (!title) return invalid();
  const id = str(form, "id") || undefined;
  let docId = id;
  const result = await attempt(async () => {
    const kind = DOC_KINDS.find((k) => k === str(form, "kind"));
    docId = (await ops.docWrite(ctx, { id, title, body: String(form.get("body") ?? ""), kind, area: str(form, "area") || undefined, skills: form.has("skillsGiven") ? form.getAll("skill").map(String) : undefined })).id;
  });
  if (result) return result;
  revalidatePath("/brain");
  if (!id) redirect(`/brain?doc=${docId}`);
}

export async function createToken(_prev: TokenResult, form: FormData): Promise<TokenResult> {
  try {
    const token = await ops.createAgentToken(await ctxOf(form), str(form, "name") || "Grok", str(form, "access") === "read" ? "read" : "write", undefined, { tools: NEW_ACCESS_TOOLS });
    revalidatePath("/connect");
    return token;
  } catch (e) {
    if (e instanceof ops.OpsError) return { error: e.message };
    throw e;
  }
}

function ruleValue(raw: string): number | number[] | null {
  const parts = raw.split(/[;,\s]+/).map((p) => p.trim().replace(",", ".")).filter(Boolean).map(Number);
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return null;
  return parts.length === 1 ? parts[0] : parts;
}

export async function saveRule(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const title = str(form, "title");
  if (!title) return invalid();
  // A hard rule is built from choices: the comparison decides whether it carries a number.
  const hard = form.get("hard") === "1";
  const op = RULE_OPS.find((o) => o === str(form, "op")) ?? "gt";
  const numeric = op === "gt" || op === "lt";
  const counting = form.get("counting") === "1";
  const summing = form.get("summing") === "1";
  const overCond = str(form, "overCondField");
  const kind = counting || summing ? "value" : hard ? (numeric ? "value" : "behaviour") : str(form, "kind") === "behaviour" || (str(form, "kind") === "auto" && !str(form, "value")) ? "behaviour" : "value";
  const cond = str(form, "condField");
  const check = summing
    ? {
        sum: true as const,
        contract: str(form, "contract"),
        field: str(form, "field"),
        over: { contract: str(form, "overContract"), field: str(form, "overField"), ...(overCond ? { when: { [overCond]: str(form, "overCondValues").split(",").map((v) => v.trim()).filter(Boolean) } } : {}) },
        per: str(form, "per"),
        ...(str(form, "limitContract") && str(form, "limitField") ? { limitFrom: { contract: str(form, "limitContract"), field: str(form, "limitField") } } : {}),
        effect: RULE_EFFECTS.find((e) => e === str(form, "effect")) ?? "approval",
      }
    : counting
    ? { count: true as const, type: str(form, "type"), per: str(form, "per"), days: Number(str(form, "days")), effect: str(form, "effect") === "notify" ? ("notify" as const) : ("reject" as const) }
    : hard
    ? {
        contract: str(form, "contract"),
        field: str(form, "field"),
        op,
        effect: RULE_EFFECTS.find((e) => e === str(form, "effect")) ?? "approval",
        ...(numeric || op === "missing" ? {} : { equals: str(form, "value") }),
        ...(cond ? { [str(form, "condIs") === "isnot" ? "unless" : "when"]: { [cond]: [str(form, "condValue")] } } : {}),
      }
    : undefined;
  const result = await attempt(() =>
    ops.ruleSave(ctx, {
      key: str(form, "key") || undefined,
      kind,
      title,
      text: form.has("text") ? String(form.get("text") ?? "") : undefined,
      value: kind === "value" ? ruleValue(str(form, "value")) : null,
      unit: form.has("unit") ? str(form, "unit") : undefined,
      area: str(form, "area") || undefined,
      skills: form.has("skillsGiven") ? form.getAll("skill").map(String) : undefined,
      check,
    }),
  );
  revalidatePath("/rules");
  revalidatePath("/budget");
  return result;
}

export async function dictateRule(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.ruleDictate(ctx, str(form, "sentence")));
  revalidatePath("/rules");
  return result;
}

export async function armRule(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.ruleArm(ctx, str(form, "key"), form.get("armed") === "1"));
  revalidatePath("/rules");
  return result;
}

export async function controlRule(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const num = (k: string) => (str(form, k).trim() ? Number(str(form, k)) : undefined);
  const result = await attempt(() => ops.ruleControlSet(ctx, str(form, "key"), form.get("on") === "1" ? { first: num("first"), every: num("every") } : null));
  revalidatePath("/rules");
  return result;
}

export async function setBlocklist(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.blocklistSet(ctx, str(form, "entries").split("\n")));
  revalidatePath("/settings");
  return result;
}

export async function removeRule(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.ruleRemove(ctx, str(form, "key")));
  revalidatePath("/rules");
  return result;
}

export async function addRules(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  if (form.get("forSkills")) await ops.ruleAddForSkills(ctx);
  else await ops.ruleAddTemplates(ctx, form.getAll("key").map(String));
  revalidatePath("/rules");
}

export async function describeSource(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.sourceDescribe(ctx, str(form, "id"), { label: str(form, "label"), note: String(form.get("note") ?? "") }));
  revalidatePath("/sources");
  return result;
}

export async function askForMapping(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.mappingAsk(ctx, str(form, "source"), str(form, "contract")));
  revalidatePath("/sources");
  return result;
}

export async function switchMapping(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const on = form.get("active") === "1";
  const result = await attempt(async () => {
    const m = await ops.mappingSetActive(ctx, str(form, "id"), on);
    if (on) await ops.mappingRunWaiting(ctx, m.source);
  });
  revalidatePath("/sources");
  return result;
}

export async function removeMapping(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.mappingRemove(ctx, str(form, "id")));
  revalidatePath("/sources");
  return result;
}

export async function rotateSource(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.sourceRotate(ctx, str(form, "id")));
  revalidatePath("/sources");
  return result;
}

export async function askAgentForSource(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.sourceAskAgent(ctx, str(form, "id")));
  revalidatePath("/sources");
  return result;
}

export async function removeSource(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.sourceRemove(ctx, str(form, "id")));
  revalidatePath("/sources");
  if (!result?.error && form.get("back")) redirect("/sources");
  return result;
}

export async function revokeToken(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  await ops.revokeAgentToken(ctx, str(form, "id"));
  revalidatePath("/connect");
}

/** What an access may see: every area its read or write allows, or only the areas ticked, read only, until a day. */
export async function scopeToken(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const scope = form.get("mode") === "some" ? scopeInput(form) : null;
  const result = await attempt(() => ops.agentTokenScope(ctx, str(form, "id"), scope));
  revalidatePath("/connect");
  return result;
}

/** Which tools an access is offered: the core profile or every tool. */
export async function toolsToken(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.agentTokenTools(ctx, str(form, "id"), form.get("tools") === "core" ? "core" : "full"));
  revalidatePath("/connect");
  return result;
}

export async function createInvitation(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.invitationCreate(ctx, { email: str(form, "email"), name: str(form, "name"), scope: scopeInput(form) }));
  revalidatePath("/connect");
  return result;
}

export async function scopeInvitation(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.invitationScope(ctx, str(form, "id"), scopeInput(form)));
  revalidatePath("/connect");
  return result;
}

export async function revokeInvitation(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.invitationRevoke(ctx, str(form, "id")));
  revalidatePath("/connect");
  revalidatePath("/contacts");
  return result;
}

/** The founder invites a person into the room on a contact: their AI reads and writes there and nowhere else. */
export async function inviteToRoom(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.invitationCreate(ctx, { email: str(form, "email"), name: str(form, "name"), contact: str(form, "contact") }));
  revalidatePath("/contacts");
  revalidatePath("/connect");
  return result;
}

export async function renameToken(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.agentTokenRename(ctx, str(form, "id"), str(form, "name")));
  revalidatePath("/", "layout");
  return result;
}

/** The AI the co-founder thinks with: one access, or (empty) every connected AI again. */
export async function switchCofounder(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.cofounderSwitch(ctx, str(form, "id") || null));
  revalidatePath("/", "layout");
  return result;
}

/** The founder says the company moved to a new account of its AI: the new access carries on, what ran there is set up again. */
export async function changeAiAccount(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(async () => { await ops.aiAccountChange(ctx, { livesIn: str(form, "livesIn"), to: str(form, "to"), from: form.getAll("from").map(String) }); });
  revalidatePath("/", "layout");
  return result;
}

/** The founder keeps a piece of their AI out of the office, or takes it back; measured again at once so the desk shows it. */
export async function ignorePiece(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const input = { kind: str(form, "kind"), name: str(form, "name") };
  const result = await attempt(async () => {
    if (form.get("back")) await ops.mirrorUnignore(ctx, input); else await ops.mirrorIgnore(ctx, input);
    const sys = { ...ctx, actor: "system" };
    await ops.readinessMeasure(sys);
    await ops.syncMeasure(sys);
  });
  revalidatePath("/desk");
  return result;
}

/** The founder asks an AI that is not the one doing the work to rehearse taking over. */
export async function startRehearsal(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.rehearsalStart(ctx, str(form, "id")));
  revalidatePath("/connect");
  return result;
}

/** Where the AI behind an access is nudged: an address and its secret; an empty address takes it away. */
export async function saveNudge(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.agentNudgeSet(ctx, str(form, "id"), str(form, "url"), str(form, "secret")));
  revalidatePath("/connect");
  return result;
}

/** One nudge at once, to see that the address works; a failure is shown as the error. */
export async function testNudge(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(async () => {
    const out = await ops.agentNudgeTest(ctx, str(form, "id"));
    if (!out.ok) throw new ops.OpsError(out.error ? `The address did not take the nudge: ${out.error}` : "The address did not take the nudge.");
  });
  revalidatePath("/connect");
  return result;
}

/** "How is it going?", asked of one AI by the founder. */
export async function askCheckin(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.checkinAsk(ctx, str(form, "id")));
  revalidatePath("/connect");
  revalidatePath("/desk");
  return result;
}

export async function connectWhatsApp(): Promise<ActionResult> {
  const { ctx, user } = await requireChange();
  await ops.channelStartLink(ctx, user.id);
  revalidatePath("/channels");
}

/** From the desk's card: start linking the phone and land right at the QR code, without a second click. */
export async function startWhatsApp() {
  const { ctx, user } = await requireChange();
  await ops.channelStartLink(ctx, user.id);
  revalidatePath("/channels");
  redirect("/channels#whatsapp");
}

export async function disconnectChannel(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  await ops.channelDisconnect(ctx, str(form, "id"));
  revalidatePath("/channels");
}

export async function disconnectMailbox(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  await ops.mailboxDisconnect(ctx, str(form, "id"));
  revalidatePath("/sources");
  revalidatePath("/channels");
  redirect(form.get("back") === "channels" ? "/channels#mail" : "/sources");
}

export async function startMailArchive(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const r = await attempt(() => ops.mailImportStart(ctx, str(form, "id"), str(form, "scope")));
  revalidatePath("/sources");
  revalidatePath("/channels");
  return r;
}

export async function pauseMailArchive(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const r = await attempt(() => ops.mailImportPause(ctx, str(form, "id"), str(form, "paused") === "1"));
  revalidatePath("/sources");
  revalidatePath("/channels");
  return r;
}

export async function retryMailArchive(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const r = await attempt(() => ops.mailImportRetry(ctx, str(form, "id")));
  revalidatePath("/sources");
  revalidatePath("/channels");
  return r;
}

/** Content search for the command palette. */
export async function search(query: string) {
  const { workspace } = await requireWorkspace();
  return ops.searchAll(workspace.id, query.slice(0, 100));
}

/** The trial run of one rule, worked out when its row is opened: what it met or would have met, in words, with the keys to look at. Reads only. */
export async function ruleTrial(key: string): Promise<{ text: string; links: { label: string; href: string }[] } | null> {
  const { workspace } = await requireWorkspace();
  const { t } = await getI18n();
  const rule = (await ops.ruleList(workspace.id)).find((r) => r.key === key);
  const run = rule?.check ? await ops.ruleDryRun(workspace.id, rule) : null;
  if (!rule?.check || !run) return null;
  const c = rule.check;
  const counting = "count" in c;
  const words = counting ? (rule.armed ? t.rules.count.meets : t.rules.count.wouldMeet) : rule.armed ? t.rules.hard.meets : t.rules.hard.wouldMeet;
  const href = (k: string) => (counting ? `/journal?ref=${encodeURIComponent(`${c.per}:${k}`)}` : `/books/doc?c=${encodeURIComponent(c.contract)}&k=${encodeURIComponent(k)}`);
  return { text: words(run.met, run.checked, run.days), links: run.keys.map((k) => ({ label: k, href: href(k) })) };
}

/** A category's entries of one month and the months before, in words and numbers ready to show. Reads only. */
export async function budgetEntries(budget: string, month: string) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const x = t.budget;
  const detail = await ops.budgetEntries(workspace.id, budget, { month }).catch(() => null);
  if (!detail) return null;
  const num = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 2 });
  const cents = new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (n: number) => `${Number.isInteger(n) ? num.format(n) : cents.format(n)}${detail.unit ? ` ${detail.unit}` : ""}`;
  const day = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`)) : null);
  const monthName = (m: string) => new Intl.DateTimeFormat(intlLocale(locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T12:00:00Z`));
  const enc = encodeURIComponent;
  return {
    items: detail.items.map((i) => ({
      what: i.what,
      sub: [day(i.day), i.vendor, i.recurring ? x.recurring : null].filter(Boolean).join(" · "),
      state: x.state[i.state],
      amount: money(i.spent + i.committed + i.planned),
      href: `/books/doc?c=${enc(i.contract)}&k=${enc(i.key)}`,
    })),
    history: detail.history.map((h) => ({ month: h.month, label: monthName(h.month), counted: money(h.spent + h.committed), limit: h.limit === null ? x.noLimit : money(h.limit), over: h.limit !== null && h.spent + h.committed > h.limit, href: `/budget?m=${h.month}` })),
  };
}

/**
 * One page of what the founder decided, for the desk's folded "What you decided": the same list as the phone's look
 * back (`decidedList`), with the day and time written out in the company's time zone. Reads only.
 */
export async function decidedMore(after?: string) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const h = t.desk.decidedHistory;
  const zone = workspace.timezone || "Europe/Berlin";
  const dayKey = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zone });
  const dayName = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "long", day: "numeric", month: "long", timeZone: zone });
  const time = new Intl.DateTimeFormat(intlLocale(locale), { hour: "2-digit", minute: "2-digit", timeZone: zone });
  const today = dayKey.format(new Date());
  const yesterday = dayKey.format(new Date(Date.now() - 86_400_000));
  const page = await ops.decidedList(workspace.id, { after: typeof after === "string" ? after.slice(0, 120) : undefined });
  const kind: Record<string, string> = { approval: t.desk.kindApproval, request: t.desk.kindRequest };
  return {
    rows: page.decided.map((d) => {
      const key = dayKey.format(d.decidedAt);
      return {
        id: d.id, title: d.title, outcome: d.outcome, outcomeLabel: h.outcome[d.outcome], kind: kind[d.kind] ?? "",
        day: key, dayLabel: key === today ? h.today : key === yesterday ? h.yesterday : dayName.format(d.decidedAt), time: time.format(d.decidedAt), response: d.response,
      };
    }),
    nextCursor: page.nextCursor,
  };
}

/** One decision whole when its row is opened: what was asked, the answer and why, and what came of it. Reads only. */
export async function decisionOpen(id: string) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const h = t.desk.decidedHistory;
  const f = format(locale, t);
  const d = await ops.decisionWhole(workspace.id, String(id)).catch(() => null);
  if (!d) return null;
  const value = (v: string | number | boolean) => (typeof v === "boolean" ? (v ? h.outcome.yes : h.outcome.no) : String(v));
  return {
    id: d.id, body: d.body, files: d.files, withdrawn: d.outcome === "withdrawn",
    asked: `${h.asked} ${f.when(d.since)}${d.decidedAt ? ` · ${h.decided} ${f.when(d.decidedAt)}${d.decidedBy && d.outcome !== "withdrawn" ? ` ${h.by[d.decidedBy]}` : ""}` : ""}`,
    response: d.response, reason: d.reason,
    answers: d.answers.map((a) => ({ label: a.label, value: value(a.value) })),
    followUps: d.followUps.map((e) => ({ id: e.id, summary: e.summary, when: f.when(e.at) })),
  };
}

export async function setLanguage(form: FormData) {
  const lang = str(form, "lang");
  if (!isLocale(lang)) return;
  (await cookies()).set("lang", lang, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  // In the app the choice also becomes the language of journal and agent.
  // Their own account, also while it waits: the demo company keeps its language.
  const user = await getUser();
  if (user) {
    const { own, actor } = await requireOwn();
    await ops.setWorkspaceLocale({ workspaceId: own.id, actor, locale: own.locale }, lang);
    // In a further company of theirs the choice is that company's language too.
    const { held, ctx } = await requireWorkspace();
    if (held) await ops.setWorkspaceLocale(ctx, lang);
  }
  revalidatePath("/", "layout");
}

/** "Unlock all stages" in the profile, or back to the stage reached (`ops.stageUnlock`): journalled, reversible. */
export async function stageUnlock(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.stageUnlock(ctx, str(form, "on") === "1"));
  revalidatePath("/", "layout");
  return result;
}

export async function stageCardSeen(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.stageCardSeen(ctx, str(form, "key")));
  revalidatePath("/", "layout");
  return result;
}

export async function stageCardHide(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.stageCardHide(ctx, str(form, "hidden") === "1"));
  revalidatePath("/", "layout");
  return result;
}

export async function setTheme(form: FormData) {
  const theme = str(form, "theme");
  const jar = await cookies();
  if (theme === "light" || theme === "dark") jar.set("theme", theme, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  else jar.delete("theme"); // system
}

export async function renameWorkspace(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const name = str(form, "name");
  if (!name) return invalid();
  await ops.renameWorkspace(ctx, name.slice(0, 80));
  revalidatePath("/", "layout");
}

export async function setTimezone(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.setWorkspaceTimezone(ctx, str(form, "timezone")));
  revalidatePath("/", "layout");
  return result;
}

export async function setSupportAccess(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const days = str(form, "days");
  const result = await attempt(() => ops.supportAccessSet(ctx, days ? Number(days) : null));
  revalidatePath("/settings");
  return result;
}

export async function deleteAccount(form: FormData): Promise<ActionResult> {
  const { own, held, workspace: current, user } = await requireChange();
  // In a further company it is that one, and the person goes back to their own (rule 43). Otherwise always the
  // person's own company, also when they are in their demo company; that one goes with it.
  const workspace = held ? current : own;
  if (str(form, "confirm") !== workspace.name) return { error: (await getI18n()).t.settings.deleteMismatch };
  if (form.get("agreed") !== "on") return { error: legal((await getI18n()).locale).consent.missing };
  if (held) {
    const result = await attempt(() => ops.companyRemove(user, workspace.id));
    if (result) return result;
    await enterCompany(null);
    revalidatePath("/", "layout");
    redirect("/desk");
  }
  const kept = await attempt(() => ops.accountDelete(user, workspace.id));
  if (kept) return kept;
  await endSession();
  redirect("/");
}

/**
 * The person's own demo company: go into it (it is built first if they have none), leave it, build it anew, or
 * remove it. It concerns nobody's company but a demo of their own, so the plain session of the person is enough.
 */
export async function playground(form: FormData) {
  const { user, own } = await requireOwn();
  // "enter:<example>" from the account menu asks for one example by name, like the first day's choice.
  const [what, named] = str(form, "do").split(":");
  if (named) form.set("example", named);
  // Going in or out the ordinary way shows the sandbox whole again; a stage to look at it in is set by `/demo` alone.
  (await cookies()).delete(STAGE_VIEW);
  // "Back to my company" also ends looking at a company for support.
  const fromCoach = Boolean((await cookies()).get(COACH_COOKIE));
  if (what === "leave") { await enterPlayground(false); await enterSupport(null); await enterCoach(null); }
  else if (what === "remove") { await ops.playgroundRemove(user.id); await enterPlayground(false); }
  else {
    // Built as the example asked for; built anew as the one it was, unless another is asked for.
    const asked = str(form, "example");
    const example = isDemoExample(asked) ? asked : ((await ops.playgroundExample(user.id)) ?? SANDBOX_CHOICES[0]);
    if (what === "reset" || (isDemoExample(asked) && asked !== (await ops.playgroundExample(user.id)))) await ops.playgroundRemove(user.id);
    await ops.playgroundCreate(user, own.locale, example);
    await enterCoach(null);
    await enterPlayground(true);
  }
  revalidatePath("/", "layout");
  // A coach going back from a client's company lands among their companies.
  redirect(what === "leave" && fromCoach ? "/coach" : "/desk");
}

/** A build-out on the desk: "not now", handed to the co-founder as a task, or done with one click (`ops.buildOut*`). */
export async function buildOut(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const key = str(form, "key");
  const how = str(form, "how");
  const result = await attempt(() => (how === "dismiss" ? ops.buildOutDismiss(ctx, key) : how === "task" ? ops.buildOutTask(ctx, key) : how === "click" ? ops.buildOutDo(ctx, key) : Promise.reject(new ops.OpsError("Unknown way."))));
  revalidatePath("/", "layout");
  return result;
}

/** The cross on the desk's ideas card: all ideas rest until a new one comes or the time is up. */
export async function buildOutsRest(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.buildOutsRest(ctx));
  revalidatePath("/", "layout");
  return result;
}

/** Whether people from mail become contacts by themselves: the setting, and the answer to the notice on the desk. */
export async function setContactMail(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.contactMailSet(ctx, str(form, "mode")));
  revalidatePath("/", "layout");
  return result;
}

/** A sender suggested on the contacts page who should not go in: not suggested or taken over again. */
export async function dismissSender(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.contactSuggestionsDismiss(ctx, [str(form, "email")]));
  revalidatePath("/contacts");
  return result;
}

/** "That was me": the founder says they wrote a sent mail nobody is known to have sent. */
export async function sentByMe(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.mailSentByFounder(ctx, form.getAll("mail").map(String)));
  revalidatePath("/", "layout");
  return result;
}

/** The ways in shown on the desk until each is done; one the person closes stays closed on this device. */
export async function closeStart(form: FormData) {
  const key = str(form, "key");
  if (!/^[a-z]+$/.test(key)) return;
  const jar = await cookies();
  const closed = new Set((jar.get(START_COOKIE)?.value ?? "").split(",").filter(Boolean));
  closed.add(key);
  jar.set(START_COOKIE, [...closed].join(","), { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  revalidatePath("/desk");
}

export async function logout() {
  await endSession();
  redirect("/");
}

/**
 * The human asks the advisor, on the page they are on; it looks into it before the page shows its answer.
 * `fresh` begins a new conversation; `mode` check is the thorough check on the larger model.
 */
export async function advisorAsk(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const text = str(form, "text");
  if (!text) return invalid();
  const result = await attempt(async () => {
    const mode = str(form, "mode") === "check" ? "check" : "ask";
    const chat = await ops.advisorAsk(ctx, { text, page: str(form, "page") || undefined, fresh: str(form, "fresh") === "1", mode });
    const { advisorRun } = await import("@/core/advisor");
    await advisorRun(ctx.workspaceId, chat.id, undefined, mode);
  });
  revalidatePath("/", "layout");
  return result;
}

/** The human begins a conversation with a coach (journey, growth, team or plan): a fresh one, in which the coach asks its first question. */
export async function advisorCoach(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const text = str(form, "text");
  if (!text) return invalid();
  const result = await attempt(async () => {
    const purpose = str(form, "purpose");
    const mode = purpose === "growth" || purpose === "team" || purpose === "plan" ? purpose : "coach";
    const chat = await ops.advisorAsk(ctx, { text, page: mode === "team" ? "/team" : mode === "plan" ? "/plan" : "/journey", fresh: true, mode });
    const { advisorRun } = await import("@/core/advisor");
    await advisorRun(ctx.workspaceId, chat.id, undefined, mode);
  });
  revalidatePath("/", "layout");
  return result;
}

/** The human reports a problem with the advisor's conversation, so the operator may look at it. */
export async function advisorReportProblem(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const chat = str(form, "chat");
  if (!chat) return invalid();
  return attempt(async () => { await ops.advisorReport(ctx, chat, str(form, "note") || undefined); });
}

/** The human opens an earlier conversation with the advisor again. */
export async function advisorOpenChat(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const chat = str(form, "chat");
  if (!chat) return invalid();
  const result = await attempt(async () => { await ops.advisorReopen(ctx, chat); });
  revalidatePath("/", "layout");
  return result;
}

/** The human runs the change the advisor proposed, or does not. */
export async function advisorDecide(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const chat = str(form, "chat");
  const call = str(form, "call");
  if (!chat || !call) return invalid();
  const result = await attempt(async () => {
    if (str(form, "do") === "run") {
      const { advisorExecute } = await import("@/core/advisor");
      await advisorExecute(ctx, chat, call);
    } else await ops.advisorDecline(ctx, chat, call);
  });
  revalidatePath("/", "layout");
  return result;
}

/** The human's word on what the advisor worked out ahead: run it, not this way, or taken note of. */
export async function aheadAnswer(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const id = str(form, "id");
  const how = str(form, "how");
  if (!id || (how !== "run" && how !== "no" && how !== "seen" && how !== "undo")) return invalid();
  const result = await attempt(async () => {
    if (how === "undo") return void (await ops.aheadUndo(ctx, id));
    if (how !== "run") return void (await ops.aheadDecide(ctx, id, how));
    const { aheadExecute } = await import("@/core/ahead");
    const done = await aheadExecute(ctx, id);
    if (!done.ok) throw new ops.OpsError((await getI18n()).t.ahead.broke);
  });
  revalidatePath("/", "layout");
  return result;
}

/** How far the advisor thinks ahead. On trial: only the operator switches it on, for their own company. */
export async function setAdvisorAhead(form: FormData): Promise<ActionResult> {
  const session = await requireChange();
  if (!isAdmin(session.user)) return invalid();
  const mode = str(form, "mode");
  if (mode !== "off" && mode !== "suggest" && mode !== "auto") return invalid();
  const result = await attempt(() => ops.advisorAheadSet(reasoned(session.ctx, form), mode));
  revalidatePath("/", "layout");
  return result;
}

// ---------- Rooms ----------

const roomOnOf = (form: FormData): ops.RoomOn => (str(form, "on") === "project" ? { kind: "project", key: str(form, "project") } : str(form, "on") === "contact" ? { kind: "contact", key: str(form, "contact") } : str(form, "on") === "room" ? { kind: "room", key: str(form, "room") } : { kind: "team" });

const roomPaths = () => ["/rooms", "/workplace", "/projects", "/contacts"].forEach((p) => revalidatePath(p));

/** Who is in a room: the members ticked, or everyone. */
export async function setRoomMembers(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.roomSetMembers(ctx, str(form, "room"), form.get("everyone") ? null : form.getAll("member").map(String)));
  roomPaths();
  return result;
}

/** The founder makes a working group with a name and who is in it, and opens it. */
export async function createRoom(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const title = str(form, "title");
  if (!title) return invalid();
  let id = "";
  const result = await attempt(async () => { id = (await ops.roomCreate(ctx, { title, members: form.getAll("member").map(String) })).room; });
  if (result) return result;
  roomPaths();
  redirect(`/rooms?r=${id}`);
}

/** The founder writes a line in the team room or a project's room. */
export async function postRoomLine(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const text = str(form, "text");
  if (!text) return invalid();
  // A line answers a thread (reply) and says whom it wakes (who is named, the thread, everyone).
  const reply = Number(str(form, "reply")) || undefined;
  const wake = str(form, "wake");
  const result = await attempt(() => ops.roomPost(ctx, roomOnOf(form), text, { replyTo: reply, ...(wake === "all" || wake === "thread" || wake === "mentions" ? { wake } : {}) }));
  roomPaths();
  return result;
}

/** The founder acknowledges a line with a tick. */
export async function ackRoomLine(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.roomAck(ctx, str(form, "room"), Number(str(form, "seq"))));
  roomPaths();
  return result;
}

/** The founder closes a thread as done. */
export async function closeRoomThread(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.roomThreadClose(ctx, str(form, "room"), Number(str(form, "seq"))));
  roomPaths();
  return result;
}

/** A line becomes a task, for the member it names or the co-founder. */
export async function roomLineToTask(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.roomLineTask(ctx, str(form, "room"), Number(str(form, "seq")), { to: str(form, "to") || undefined }));
  roomPaths();
  return result;
}

/** Pins something on a room's wall: a line by its number, or a document, file, figure, stage, contact, task or project. */
export async function pinInRoom(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const kind = str(form, "kind") as ops.RoomPinKind;
  const result = await attempt(() => ops.roomPin(ctx, str(form, "room"), { kind, key: str(form, "key") }));
  roomPaths();
  return result;
}

/** Takes something off a room's wall. */
export async function unpinInRoom(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const kind = str(form, "kind") as ops.RoomPinKind;
  const result = await attempt(() => ops.roomUnpin(ctx, str(form, "room"), { kind, key: str(form, "key") }));
  roomPaths();
  return result;
}

/** Opens a room's board to be written, making it on first use with its three sections. */
export async function editRoomBoard(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  let id = "";
  const result = await attempt(async () => { id = (await ops.roomBoard(ctx, str(form, "room"))).id; });
  if (result || !id) return result;
  roomPaths();
  redirect(`/documents?d=${id}&edit=1`);
}

/** Whom a room wakes: only who is named, or everyone. */
export async function setRoomWake(form: FormData): Promise<ActionResult> {
  const ctx = await ctxOf(form);
  const result = await attempt(() => ops.roomSetWake(ctx, roomOnOf(form), str(form, "wake") === "all" ? "all" : "mentions"));
  roomPaths();
  return result;
}

/** The tool cupboard: lets every agent read a connected toolkit, or takes that back. */
/** The cupboard's live search in the provider's catalogue, asked as the founder types. Reads only. */
export async function toolSearch(query: string) {
  const { workspace } = await requireWorkspace();
  return ops.toolCatalog(workspace.id, String(query ?? ""));
}

export async function setToolGrant(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.toolGrantSet(await ctxOf(form), str(form, "id"), str(form, "on") === "1"); });
  revalidatePath("/accounts");
  return result;
}

/** The tool cupboard: takes a toolkit out, withdrawing its sign-in at the provider. */
export async function removeToolConnection(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.toolDisconnect(await ctxOf(form), str(form, "id")); });
  revalidatePath("/accounts");
  return result;
}

/** Mail distribution: a route, new or changed. */
export async function saveMailRoute(form: FormData): Promise<ActionResult> {
  const att = str(form, "attachment");
  const roleKey = str(form, "roleKey");
  if (!roleKey) return invalid();
  const result = await attempt(async () => {
    await ops.mailRouteSave(await ctxOf(form), { id: str(form, "id") || undefined, from: str(form, "from"), to: str(form, "to"), subject: str(form, "subject"), attachment: att === "yes" ? true : att === "no" ? false : null, relation: str(form, "relation"), roleKey, active: form.has("active") ? str(form, "active") === "1" : undefined });
  });
  revalidatePath("/channels");
  return result;
}

export async function removeMailRoute(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.mailRouteRemove(await ctxOf(form), str(form, "id")); });
  revalidatePath("/channels");
  return result;
}

export async function moveMailRoute(form: FormData): Promise<ActionResult> {
  const result = await attempt(async () => { await ops.mailRouteMove(await ctxOf(form), str(form, "id"), str(form, "by") === "-1" ? -1 : 1); });
  revalidatePath("/channels");
  return result;
}
