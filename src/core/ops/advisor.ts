import { type LlmApi, LLM_DEFAULT_URL, type LlmMessage } from "@/lib/llm";
import { getDb, schema as s } from "@/db";
import { and, eq, desc, inArray, sql, isNotNull, gte } from "drizzle-orm";
import { type Ref } from "../refs";
import { type AdvisorStepLog } from "@/db/schema";
import { type Ctx, OpsError, act, msg } from "./base";
import { planAccount } from "./plans";
import { getWorkspace } from "./workspace";
import { journalWrite } from "./journal";

// ---------- Advisor: the platform's own assistant, on the platform's key ----------

/**
 * The advisor knows how the platform is meant to be used, looks at what a company has set up, answers the
 * human's questions and points out what does not fit. It is the one place where the platform thinks with a
 * model of its own (besides a worker, which runs on the human's key): it never does the company's work, and it
 * changes nothing by itself (only what it thinks ahead may, where the human switched that on: `ops/ahead.ts`). Reading is free; every change it wants is held (`pending`) until the human runs it
 * with a click in their own session (`advisorConfirm`). It acts as `advisor`, never as `agent:…`, so nothing
 * it does is counted as the co-founder's work. What it costs is ours and is braked per package and month
 * (`Plan.advisorMonthly`, `advisorAllowance`). The runner is `core/advisor.ts`.
 */
export const ADVISOR = {
  actor: "advisor",
  /**
   * Two ways of asking. A question (`ask`) goes to a small model with a short answer and few rounds; a check of
   * the whole setup (`check`, the button) to a larger one with more room, a few times a day per package
   * (`Plan.advisorChecks`).
   */
  modes: {
    ask: { steps: 4, maxTokens: 1000, looks: 2 },
    check: { steps: 6, maxTokens: 2000, looks: 4 },
    /**
     * The journey coach: a conversation that draws the customer journey out of the founder, one short question at a
     * time, on the small model. Few looks, a short answer, and at the end one outline to run (`journey_outline`).
     */
    // Room for the one outline the conversation ends in: a whole journey with its scenes is a few thousand tokens.
    coach: { steps: 4, maxTokens: 6000, looks: 2 },
    /** The same coach on a told journey: how the business grows, its figures, the goal and the paths back from it. */
    growth: { steps: 4, maxTokens: 6000, looks: 2 },
    /** The team coach: which work the company has and which members with which skills do it, ending in one `team_outline`. */
    team: { steps: 4, maxTokens: 4000, looks: 2 },
    /** The plan coach: the goal, twelve months, three years, this quarter, what not, what could become dangerous, ending in one `plan_propose`. */
    plan: { steps: 4, maxTokens: 4000, looks: 2 },
  },
  textChars: 4000,
  /** What one look at an area may hand the model, and how much of the page's documentation and the brief it gets up front. */
  lookChars: 4000,
  docChars: 5000,
  briefChars: 9000,
  /** The conversation handed to the model: the latest messages, so a long one does not grow without end. */
  keepMessages: 30,
  /**
   * Models and US dollars per million tokens when the environment names none. Anthropic's list prices as of
   * November 2026 (Haiku 5.5 for prompts up to 100K tokens, which the advisor's always are). Prices belong to a
   * model, so they change only when the model does: change both together.
   */
  defaults: {
    anthropic: { ask: { model: "claude-haiku-5-5", in: 0.1, out: 0.5 }, check: { model: "claude-sonnet-5-5", in: 2, out: 10 } },
    openai: { ask: { model: "gpt-5-mini", in: 0.25, out: 2 }, check: { model: "gpt-5", in: 1.25, out: 10 } },
  } as Record<LlmApi, Record<"ask" | "check", { model: string; in: number; out: number }>>,
  /**
   * What it may change, with the human's yes: how the company is set up (the plan, rules, skills, knowledge,
   * team, accounts, figures, customer journeys, contracts, sources, translations, budgets, the timetable) and handing work
   * to the co-founder. Never the daily work itself (mail, objects, incoming data, projects, files, documents,
   * the desk), which is the co-founder's and would leave its journal telling two stories.
   */
  writes: new Set([
    "plan_propose", "rule_propose", "skill_save", "skill_add", "skill_remove", "knowledge_add", "knowledge_write",
    "team_save", "team_outline", "team_remove", "account_save", "account_remove", "kpi_define", "kpi_add", "kpi_remove", "kpi_desk",
    "kpi_targets_propose", "journey_define", "journey_outline", "journey_figures", "kpi_paths_propose", "journey_cast_save", "journey_save", "journey_remove", "contract_save", "contract_add", "source_add", "source_remove",
    "translation_propose", "translation_switch", "translation_remove", "budget_propose", "timetable_save", "timetable_pause",
    "desk_task_give",
  ]),
  /**
   * Reading tools it is not offered: what holds customers' personal data, the human's mail or a source's secret
   * address, which would go to the model's provider on our key. It looks at how things are set up, not at the
   * business's data.
   */
  hidden: new Set(["contact_find", "contact_list", "contact_get", "contact_suggestions", "mail_accounts", "mail_search", "mail_read", "mail_thread", "mail_import_status", "record_query", "incoming_get", "file_read", "document_read", "source_guide", "room_read"]),
} as const;

export type AdvisorMode = keyof typeof ADVISOR.modes;
/** The advisor's coaching conversations: each is begun fresh, kept whatever the panel sends next, and ends in one card to run. */
export const COACH_MODES = ["coach", "growth", "team", "plan"] as const;
export type CoachMode = (typeof COACH_MODES)[number];
export const isCoachMode = (mode: unknown): mode is CoachMode => (COACH_MODES as readonly unknown[]).includes(mode);
export type AdvisorCall = { id: string; name: string; args: Record<string, unknown> };

/** Whether a tool is offered to the advisor; `readOnly` is whether the server marks it as changing nothing. */
/**
 * What the operator's support may call in a company its owner opened to it (`operatorDebugTool`): every tool that
 * reads, except those that show customers' and other people's data (the advisor's `hidden`: contacts, mail, objects,
 * deliveries, file and document content, a source's address).
 */
export const supportOffers = (name: string, readOnly: boolean) => readOnly && !ADVISOR.hidden.has(name);
export const advisorOffers = (name: string, readOnly: boolean) => (readOnly ? !ADVISOR.hidden.has(name) : ADVISOR.writes.has(name));

/**
 * How the advisor reaches its model: from the environment alone. `ADVISOR_KEY`, and optionally `ADVISOR_API`
 * (openai or anthropic), `ADVISOR_URL`, and per mode the model and its prices in US dollars per million tokens:
 * `ADVISOR_MODEL`, `ADVISOR_PRICE_IN`, `ADVISOR_PRICE_OUT` for questions, `ADVISOR_CHECK_MODEL`,
 * `ADVISOR_CHECK_PRICE_IN`, `ADVISOR_CHECK_PRICE_OUT` for checks. There is no key per account: it is the
 * platform's. Null while none is set.
 */
export function advisorSetup(mode: AdvisorMode = "ask") {
  const key = process.env.ADVISOR_KEY?.trim();
  if (!key) return null;
  const api: LlmApi = process.env.ADVISOR_API === "openai" ? "openai" : "anthropic";
  // The coach talks on the model of questions: it is a conversation, not a check.
  const env = (name: string) => process.env[`ADVISOR_${mode === "check" ? "CHECK_" : ""}${name}`]?.trim();
  const price = (v: string | undefined, fallback: number) => (v && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : fallback);
  const d = ADVISOR.defaults[api][mode === "check" ? "check" : "ask"];
  return {
    api,
    baseUrl: (process.env.ADVISOR_URL?.trim() || LLM_DEFAULT_URL[api]).replace(/\/+$/, ""),
    model: env("MODEL") || d.model,
    key,
    priceIn: price(env("PRICE_IN"), d.in),
    priceOut: price(env("PRICE_OUT"), d.out),
    maxTokens: ADVISOR.modes[mode].maxTokens,
    cache: true,
    // The answer is short and the brief is given: thinking first would spend the cap and the money on nothing seen.
    think: false as const,
  };
}

const today = () => new Date().toISOString().slice(0, 10);

/** What the advisor cost the account this month, and its thorough checks of today, against what the package allows; every company that shares it counts. */
export async function advisorAllowance(workspaceId: string) {
  const db = await getDb();
  const { plan, ids } = await planAccount(await getWorkspace(workspaceId));
  const u = s.advisorUsage;
  const [row] = await db
    .select({
      used: sql<number>`coalesce(sum(${u.cost}), 0)::float8`, tokensIn: sql<number>`coalesce(sum(${u.tokensIn}), 0)::int`, tokensOut: sql<number>`coalesce(sum(${u.tokensOut}), 0)::int`,
      calls: sql<number>`coalesce(sum(${u.calls}), 0)::int`, checks: sql<number>`coalesce(sum(${u.checks}) filter (where ${u.day} = ${today()}), 0)::int`,
    })
    .from(u)
    .where(and(inArray(u.workspaceId, ids), gte(u.day, `${today().slice(0, 7)}-01`)));
  const limit = plan.advisorMonthly;
  return { month: today().slice(0, 7), used: row.used, limit, left: Math.max(0, limit - row.used), tokensIn: row.tokensIn, tokensOut: row.tokensOut, calls: row.calls, checks: { used: row.checks, limit: plan.advisorChecks } };
}

/** Refuses when the month's allowance is spent: the advisor rests until the next month, and nothing else stops. */
async function advisorBrake(ctx: Ctx) {
  const usage = await advisorAllowance(ctx.workspaceId);
  if (usage.used >= usage.limit) throw new OpsError(msg(ctx).advisorResting);
}

async function advisorRow(workspaceId: string, chatId: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.advisorChats).where(and(eq(s.advisorChats.workspaceId, workspaceId), eq(s.advisorChats.id, chatId)));
  if (!row) throw new OpsError(`Conversation ${chatId} not found`);
  return row;
}

/** The latest conversation, or null. */
export async function advisorChat(workspaceId: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.advisorChats).where(eq(s.advisorChats.workspaceId, workspaceId)).orderBy(desc(s.advisorChats.updatedAt)).limit(1);
  return row ?? null;
}

const advisorRefs = (chatId: string): Ref[] => [{ kind: "advisor", key: chatId }];

/** The founder's earlier conversations with the advisor, newest first: each by what was asked first, to open again. */
export async function advisorHistory(workspaceId: string, limit = 20) {
  const db = await getDb();
  const rows = await db
    .select({ id: s.advisorChats.id, mode: s.advisorChats.mode, updatedAt: s.advisorChats.updatedAt, first: sql<string | null>`${s.advisorChats.messages}->0->>'text'`, second: sql<string | null>`(select m->>'text' from jsonb_array_elements(${s.advisorChats.messages}) with ordinality as e(m, i) where m->>'role' = 'user' order by i offset 1 limit 1)` })
    .from(s.advisorChats)
    .where(eq(s.advisorChats.workspaceId, workspaceId))
    .orderBy(desc(s.advisorChats.updatedAt))
    .limit(Math.min(limit, 50));
  return rows.map((r) => ({ id: r.id, code: advisorCode(r.id), coach: isCoachMode(r.mode), updatedAt: r.updatedAt, title: ((isCoachMode(r.mode) && r.second ? r.second : r.first) ?? "").replace(/\[The human is on the page [^\]]*\]\n/g, "").replace(/\s+/g, " ").trim().slice(0, 90) }));
}

/** The founder opens an earlier conversation again: it becomes the one the panel shows, and goes on from there. */
export const advisorReopen = act(async function advisorReopen(ctx: Ctx, chatId: string) {
  onlyHuman(ctx);
  const db = await getDb();
  const [row] = await db.update(s.advisorChats).set({ updatedAt: new Date() }).where(and(eq(s.advisorChats.workspaceId, ctx.workspaceId), eq(s.advisorChats.id, chatId))).returning({ id: s.advisorChats.id });
  if (!row) throw new OpsError(`Conversation ${chatId} not found`);
  await journalWrite(ctx, "observation", msg(ctx).advisorReopened(advisorCode(chatId)), {}, { type: "advisor.reopened", refs: advisorRefs(chatId) });
  return row;
});
const onlyHuman = (ctx: Ctx) => {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human talks to the advisor and runs what it proposes.");
};
/** A call the model made that has no result yet gets one, so the conversation stays one the providers accept. */
function advisorClose(messages: LlmMessage[], result: string): LlmMessage[] {
  const answered = new Set(messages.filter((m) => m.role === "tool").map((m) => (m as { callId: string }).callId));
  const last = messages.findLast((m) => m.role === "assistant");
  const open = last?.role === "assistant" ? last.calls.filter((c) => !answered.has(c.id)) : [];
  return [...messages, ...open.map((c) => ({ role: "tool" as const, callId: c.id, name: c.name, result }))];
}

/**
 * The human asks the advisor something, on the page they are on. A change it was waiting to make is closed
 * as not run, because writing instead of clicking is the human's answer to it. A new conversation begins
 * with `fresh` or when there is none.
 */
export const advisorAsk = act(async function advisorAsk(ctx: Ctx, input: { text: string; page?: string; fresh?: boolean; mode?: AdvisorMode }) {
  // A coach conversation is begun fresh and keeps its mode on the chat; everything said after it goes on in it.
  onlyHuman(ctx);
  const text = input.text.trim();
  if (!text) throw new OpsError("Say what you want to know.");
  if (text.length > ADVISOR.textChars) throw new OpsError(`At most ${ADVISOR.textChars} characters.`);
  if (!advisorSetup()) throw new OpsError(msg(ctx).advisorOff);
  await advisorBrake(ctx);
  const db = await getDb();
  const mode: AdvisorMode = input.mode === "check" ? "check" : isCoachMode(input.mode) ? input.mode : "ask";
  if (mode === "check") {
    // A thorough check runs on the larger model: it is counted when it begins, against the package's checks a day.
    const { checks } = await advisorAllowance(ctx.workspaceId);
    if (checks.used >= checks.limit) throw new OpsError(msg(ctx).advisorChecksUsed(checks.limit));
    await db
      .insert(s.advisorUsage)
      .values({ workspaceId: ctx.workspaceId, day: today(), checks: 1 })
      .onConflictDoUpdate({ target: [s.advisorUsage.workspaceId, s.advisorUsage.day], set: { checks: sql`${s.advisorUsage.checks} + 1` } });
  }
  const page = input.page?.startsWith("/") ? input.page.slice(0, 120) : undefined;
  let chat = input.fresh || isCoachMode(mode) ? null : await advisorChat(ctx.workspaceId);
  if (!chat) [chat] = await db.insert(s.advisorChats).values({ workspaceId: ctx.workspaceId, mode: isCoachMode(mode) ? mode : null }).returning();
  let messages = chat.messages as LlmMessage[];
  if (chat.pending) {
    messages = advisorClose(messages, `Not run: instead of running it, the human wrote: ${text}`);
    await journalWrite(ctx, "decision", msg(ctx).advisorDeclined(chat.pending.name), { tool: chat.pending.name, args: chat.pending.args, wrote: text }, { type: "advisor.declined", refs: advisorRefs(chat.id) });
  }
  messages = advisorClose(messages, "Not run.");
  const said = page ? `[The human is on the page ${page}]\n${text}` : text;
  const last = messages.at(-1);
  messages = last?.role === "user" ? [...messages.slice(0, -1), { role: "user", text: `${last.text}\n\n${said}` }] : [...messages, { role: "user", text: said }];
  const [row] = await db.update(s.advisorChats).set({ messages, pending: null, updatedAt: new Date() }).where(eq(s.advisorChats.id, chat.id)).returning();
  await journalWrite(ctx, "observation", msg(ctx).advisorAsked(text), { text, mode, ...(page ? { page } : {}) }, { type: "advisor.asked", refs: advisorRefs(chat.id) });
  return row;
});

/** Adds what a model step cost to the workspace's usage of today, which the brake reads. */
async function advisorSpend(workspaceId: string, st: { tokensIn: number; tokensOut: number; cost: number }) {
  if (!st.tokensIn && !st.tokensOut) return;
  await (await getDb())
    .insert(s.advisorUsage)
    .values({ workspaceId, day: today(), tokensIn: st.tokensIn, tokensOut: st.tokensOut, cost: st.cost, calls: 1 })
    .onConflictDoUpdate({ target: [s.advisorUsage.workspaceId, s.advisorUsage.day], set: { tokensIn: sql`${s.advisorUsage.tokensIn} + ${st.tokensIn}`, tokensOut: sql`${s.advisorUsage.tokensOut} + ${st.tokensOut}`, cost: sql`${s.advisorUsage.cost} + ${st.cost}`, calls: sql`${s.advisorUsage.calls} + 1` } });
}

/**
 * One step of the advisor, stored with what it cost: the conversation as it now stands, the tools it read
 * with, its answer, the change it proposes (held for the human), or the result of a change the human ran.
 * Today's cost is added to the workspace's usage, which the brake reads.
 */
export const advisorStep = act(async function advisorStep(
  ctx: Ctx,
  chatId: string,
  st: { messages: unknown[]; tokensIn: number; tokensOut: number; cost: number; read: string[]; text: string; pending?: AdvisorCall | null; done?: { tool: string; ok: boolean; approved: string[] }; /** How the model step ran, kept to debug a conversation later. */ log?: { model: string; ms: number; cut?: boolean } },
) {
  const db = await getDb();
  const logged: AdvisorStepLog[] = st.log ? [{ at: new Date().toISOString(), ...st.log, tokensIn: st.tokensIn, tokensOut: st.tokensOut, cost: st.cost }] : [];
  const [row] = await db
    .update(s.advisorChats)
    .set({ messages: st.messages, pending: st.pending ?? null, ...(logged.length ? { steps: sql`${s.advisorChats.steps} || ${JSON.stringify(logged)}::jsonb` } : {}), tokensIn: sql`${s.advisorChats.tokensIn} + ${st.tokensIn}`, tokensOut: sql`${s.advisorChats.tokensOut} + ${st.tokensOut}`, cost: sql`${s.advisorChats.cost} + ${st.cost}`, updatedAt: new Date() })
    .where(and(eq(s.advisorChats.workspaceId, ctx.workspaceId), eq(s.advisorChats.id, chatId)))
    .returning();
  if (!row) throw new OpsError(`Conversation ${chatId} not found`);
  await advisorSpend(ctx.workspaceId, st);
  const spent = { tokensIn: st.tokensIn, tokensOut: st.tokensOut, cost: st.cost };
  const m = msg(ctx);
  if (st.done) await journalWrite(ctx, "action", st.done.ok ? m.advisorConfirmed(st.done.tool) : m.advisorDeclined(st.done.tool), { ...st.done, result: st.text.slice(0, 2000) }, { type: "advisor.done", refs: advisorRefs(chatId) });
  else if (st.pending) await journalWrite(ctx, "observation", m.advisorProposed(st.pending.name), { tool: st.pending.name, args: st.pending.args, text: st.text.slice(0, 2000), ...spent }, { type: "advisor.proposed", refs: advisorRefs(chatId) });
  else if (st.read.length) await journalWrite(ctx, "observation", m.advisorRead(st.read), { tools: st.read, text: st.text.slice(0, 1000), ...spent }, { type: "advisor.read", refs: advisorRefs(chatId) });
  else await journalWrite(ctx, "observation", m.advisorAnswered(st.text), { text: st.text, ...spent }, { type: "advisor.answered", refs: advisorRefs(chatId) });
  return row;
});

/** A conversation's short code: what the human sees in an error or a report, and what the operator looks it up by. */
export const advisorCode = (chatId: string) => chatId.replace(/-/g, "").slice(0, 6).toUpperCase();

/** A model step that failed (the provider could not be reached or refused): kept in the conversation's log and journalled. */
export const advisorFail = act(async function advisorFail(ctx: Ctx, chatId: string, f: { model: string; ms: number; error: string }) {
  const db = await getDb();
  const step: AdvisorStepLog = { at: new Date().toISOString(), model: f.model, ms: f.ms, error: f.error.slice(0, 500) };
  await db.update(s.advisorChats).set({ steps: sql`${s.advisorChats.steps} || ${JSON.stringify([step])}::jsonb` }).where(and(eq(s.advisorChats.workspaceId, ctx.workspaceId), eq(s.advisorChats.id, chatId)));
  await journalWrite(ctx, "observation", msg(ctx).advisorFailed(advisorCode(chatId)), { model: f.model, error: step.error }, { type: "advisor.failed", refs: advisorRefs(chatId) });
  return advisorCode(chatId);
});

/**
 * The human reports a problem with a conversation, with a sentence if they like. Only a reported conversation
 * is ever shown to the operator (`advisorReports`), so the human decides what leaves their company.
 */
export const advisorReport = act(async function advisorReport(ctx: Ctx, chatId: string, note?: string) {
  onlyHuman(ctx);
  const db = await getDb();
  const said = note?.trim().slice(0, 1000) || null;
  const [row] = await db.update(s.advisorChats).set({ reportedAt: new Date(), reportNote: said }).where(and(eq(s.advisorChats.workspaceId, ctx.workspaceId), eq(s.advisorChats.id, chatId))).returning({ id: s.advisorChats.id });
  if (!row) throw new OpsError(`Conversation ${chatId} not found`);
  await journalWrite(ctx, "decision", msg(ctx).advisorReported(advisorCode(chatId)), { note: said }, { type: "advisor.reported", refs: advisorRefs(chatId) });
  return advisorCode(chatId);
});

/**
 * For the operator only: the conversations people reported, newest first, each with its whole course as text to
 * hand to whoever debugs it. Besides `operatorOverview` the one look across workspaces, and only at what was reported.
 */
export async function advisorReports(limit = 30) {
  const db = await getDb();
  const rows = await db
    .select({ chat: s.advisorChats, company: s.workspaces.name })
    .from(s.advisorChats)
    .innerJoin(s.workspaces, eq(s.workspaces.id, s.advisorChats.workspaceId))
    .where(isNotNull(s.advisorChats.reportedAt))
    .orderBy(desc(s.advisorChats.reportedAt))
    .limit(Math.min(limit, 100));
  return rows.map(({ chat, company }) => ({ id: chat.id, code: advisorCode(chat.id), company, reportedAt: chat.reportedAt!, note: chat.reportNote, mode: chat.mode ?? "ask", cost: chat.cost, transcript: advisorTranscript(chat, company) }));
}

/** A conversation as plain text for debugging: what was said, each call with its arguments and result, and each model step. */
function advisorTranscript(chat: typeof s.advisorChats.$inferSelect, company: string) {
  const lines = [
    `Advisor conversation ${advisorCode(chat.id)} (${chat.id})`,
    `Company: ${company} (${chat.workspaceId}) · mode: ${chat.mode ?? "ask"} · started ${chat.createdAt.toISOString()} · reported ${chat.reportedAt?.toISOString() ?? "-"}`,
    `Reported: ${chat.reportNote ?? "(no note)"}`,
    `Totals: ${chat.tokensIn} tokens in, ${chat.tokensOut} out, ${chat.cost.toFixed(4)} USD${chat.pending ? ` · waiting to run: ${chat.pending.name}` : ""}`,
    "",
  ];
  for (const m of chat.messages as LlmMessage[]) {
    if (m.role === "user") lines.push(`FOUNDER: ${m.text}`);
    else if (m.role === "assistant") {
      if (m.text.trim()) lines.push(`ADVISOR: ${m.text.trim()}`);
      for (const c of m.calls) lines.push(`CALL ${c.name} [${c.id}]: ${JSON.stringify(c.args)}`);
    } else lines.push(`RESULT ${m.name} [${m.callId}]: ${m.result.slice(0, 3000)}`);
  }
  lines.push("", "Model steps:");
  for (const st of chat.steps) lines.push(`- ${st.at} ${st.model}${st.ms !== undefined ? ` ${st.ms} ms` : ""}${st.tokensIn !== undefined ? ` in ${st.tokensIn} out ${st.tokensOut}` : ""}${st.cut ? " CUT OFF at the cap" : ""}${st.error ? ` ERROR ${st.error}` : ""}`);
  return lines.join("\n");
}

/**
 * The human runs the change the advisor proposed, exactly as it was shown to them. This records the yes and
 * hands back the call; the runner makes it (`core/advisor.ts`), outside this action, as the advisor with this
 * yes as its cause.
 */
export const advisorConfirm = act(async function advisorConfirm(ctx: Ctx, chatId: string, callId: string) {
  onlyHuman(ctx);
  const chat = await advisorRow(ctx.workspaceId, chatId);
  if (!chat.pending || chat.pending.id !== callId) throw new OpsError(msg(ctx).advisorGone);
  const call = chat.pending;
  await (await getDb()).update(s.advisorChats).set({ pending: null, updatedAt: new Date() }).where(eq(s.advisorChats.id, chat.id));
  await journalWrite(ctx, "decision", msg(ctx).advisorYes(call.name), { tool: call.name, args: call.args }, { type: "advisor.confirmed", refs: advisorRefs(chat.id) });
  return call;
});

/** The human does not run the change; the advisor learns it with the next question. */
export const advisorDecline = act(async function advisorDecline(ctx: Ctx, chatId: string, callId: string) {
  onlyHuman(ctx);
  const chat = await advisorRow(ctx.workspaceId, chatId);
  if (!chat.pending || chat.pending.id !== callId) throw new OpsError(msg(ctx).advisorGone);
  const messages = advisorClose(chat.messages as LlmMessage[], "Not run: the human declined it.");
  await (await getDb()).update(s.advisorChats).set({ messages, pending: null, updatedAt: new Date() }).where(eq(s.advisorChats.id, chat.id));
  await journalWrite(ctx, "decision", msg(ctx).advisorDeclined(chat.pending.name), { tool: chat.pending.name, args: chat.pending.args }, { type: "advisor.declined", refs: advisorRefs(chat.id) });
});

/** The approvals a change of the advisor put on the desk since a moment: the human's yes to the change answers them. */
export async function advisorApprovals(workspaceId: string, since: Date) {
  const db = await getDb();
  const rows = await db
    .select({ id: s.items.id })
    .from(s.items)
    .where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.createdBy, ADVISOR.actor), eq(s.items.kind, "approval"), eq(s.items.status, "open"), gte(s.items.createdAt, since)))
    .limit(10);
  return rows.map((r) => r.id);
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { advisorTranscript, advisorSpend };
