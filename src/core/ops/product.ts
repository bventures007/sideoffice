import { and, count, desc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { afterCommit, getDb, schema as s } from "@/db";
import { BRAND } from "@/core/brand";
import { operatorMailSend } from "@/lib/operator-mail";
import { type Ctx, OpsError, act, msg } from "./base";
import { type Attribution } from "../attribution";
import { LIVE } from "./billing";
import { PENDING } from "./coaches";
import { freeText, journalWrite } from "./journal";
import { HELD, isDemoOwner } from "./operator";
import { payerOf } from "./plans";

// ---------- How accounts come along, and what people tell us (the operator's, rule 27) ----------

/**
 * The steps from a sign-up to a paying account, in their order. Each is noted once per company, the first time.
 * `checkout_started` is the payment page opened (`checkoutStart`), or the request for Pro (`planRequest`) where nothing
 * can be paid online. `pro_paid` is the payment provider's confirmation (`subscriptionSync`), never the operator
 * switching Pro on by hand.
 */
export const PRODUCT_EVENTS = ["account_created", "pro_trial_started", "mcp_connected", "first_agent_entry", "checkout_started", "pro_paid"] as const;
export type ProductEvent = (typeof PRODUCT_EVENTS)[number];

/** Steps this server knows to be noted already, so an agent's every call does not ask the database again. */
const noted = new Set<string>();

/**
 * Notes a step, once per company; asking again changes nothing. Never for a demo or a sandbox, nor for a company a coach
 * still prepares. It carries no company data, and it never fails or rolls back what it follows from: inside an action it
 * runs once that is committed, and a problem is only logged.
 */
export async function productEvent(workspaceId: string, event: ProductEvent, metadata: Record<string, string | boolean | null> = {}, attribution?: Attribution | null) {
  const key = `${workspaceId}:${event}`;
  if (noted.has(key)) return;
  await afterCommit(async () => {
    try {
      const db = await getDb();
      const [ws] = await db.select({ ownerId: s.workspaces.ownerId, heldBy: s.workspaces.heldBy, takenBy: s.workspaces.takenBy }).from(s.workspaces).where(eq(s.workspaces.id, workspaceId));
      // A company a coach prepares becomes someone's account later, so it is asked again; a demo never does.
      if (!ws || ws.ownerId.startsWith(PENDING)) return;
      if (isDemoOwner(ws.ownerId)) return void noted.add(key);
      // A further company counts for the person whose account it goes by (rule 43).
      const [first] = await db.insert(s.productEvents).values({ workspaceId, userId: payerOf(ws) ?? ws.ownerId, eventName: event, metadata }).onConflictDoNothing().returning({ id: s.productEvents.id });
      noted.add(key);
      const step = FUNNEL_OF[event];
      if (first && step) await funnelEvent(workspaceId, step, attribution);
    } catch (e) {
      console.error("product event", event, workspaceId, e);
    }
  });
}

/** A new account of a person, and its trial where it was let in at once. A further company is no new account. */
export async function productAccount(ws: { id: string; ownerId: string; access: string }, metadata: Record<string, string | boolean | null> = {}, attribution?: Attribution | null) {
  if (ws.ownerId.startsWith(HELD)) return;
  await productEvent(ws.id, "account_created", metadata, attribution);
  if (ws.access === "active") await productEvent(ws.id, "pro_trial_started");
}

/** For the operator: how many people reached each step, in all and in the last days. People, so several companies of one count once. */
export async function productFunnel(days = 7) {
  const db = await getDb();
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const rows = await db
    .select({ event: s.productEvents.eventName, people: sql<number>`count(distinct ${s.productEvents.userId})::int`, recent: sql<number>`(count(distinct ${s.productEvents.userId}) filter (where ${s.productEvents.createdAt} >= ${since}::timestamptz))::int` })
    .from(s.productEvents)
    .groupBy(s.productEvents.eventName);
  return PRODUCT_EVENTS.map((event) => {
    const row = rows.find((r) => r.event === event);
    return { event, people: row?.people ?? 0, recent: row?.recent ?? 0 };
  });
}

/**
 * What the operator's figures count (`funnel_events`, rule 27), each written where it happens on the server. Beside
 * `product_events`, which asks how far each company got and goes with it, this keeps every event, where the person came
 * from, and what comes after the first payment; it outlives the account without pointing to it.
 * `waitlist_joined`: a new account that had to wait, from the time of the waiting list; nothing adds one any more. `mcp_connected`: the first call of an AI that got in, by OAuth or a key.
 */
export const FUNNEL_EVENTS = ["waitlist_joined", "signup_completed", "trial_started", "mcp_connected", "pro_checkout_started", "pro_subscribed", "pro_canceled", "account_deleted"] as const;
export type FunnelEvent = (typeof FUNNEL_EVENTS)[number];
/** The first steps that `productEvent` notes already, by their name here. */
const FUNNEL_OF: Partial<Record<ProductEvent, Exclude<FunnelEvent, "account_deleted">>> = { account_created: "signup_completed", pro_trial_started: "trial_started", mcp_connected: "mcp_connected" };

/** Where a person came from, as their sign-up said, so every later event can be counted by it. */
async function cameFrom(userId: string): Promise<Attribution | null> {
  const e = s.funnelEvents;
  const [row] = await (await getDb()).select({ utmSource: e.utmSource, utmMedium: e.utmMedium, utmCampaign: e.utmCampaign, referrerHost: e.referrerHost, landingPath: e.landingPath }).from(e).where(and(eq(e.userId, userId), eq(e.eventType, "signup_completed"))).limit(1);
  return row ?? null;
}

/** Counts an event of an account. Like `productEvent`: after the commit, never for a demo, never in the way of what it follows from. */
export async function funnelEvent(workspaceId: string, eventType: Exclude<FunnelEvent, "account_deleted">, attribution?: Attribution | null) {
  await afterCommit(async () => {
    try {
      const db = await getDb();
      const [ws] = await db.select({ ownerId: s.workspaces.ownerId, heldBy: s.workspaces.heldBy, takenBy: s.workspaces.takenBy, locale: s.workspaces.locale }).from(s.workspaces).where(eq(s.workspaces.id, workspaceId));
      if (!ws || ws.ownerId.startsWith(PENDING) || isDemoOwner(ws.ownerId)) return;
      const userId = payerOf(ws) ?? ws.ownerId;
      await db.insert(s.funnelEvents).values({ ...(attribution ?? (await cameFrom(userId))), eventType, workspaceId, userId, locale: ws.locale }).onConflictDoNothing();
    } catch (e) {
      console.error("funnel event", eventType, workspaceId, e);
    }
  });
}

/** A person's account goes: its end is counted, and nothing in the funnel names them any more. */
export async function funnelForget(userId: string, hadAccount: boolean) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    const e = s.funnelEvents;
    const [from] = await tx.select({ utmSource: e.utmSource, utmMedium: e.utmMedium, utmCampaign: e.utmCampaign, referrerHost: e.referrerHost, landingPath: e.landingPath, locale: e.locale }).from(e).where(and(eq(e.userId, userId), eq(e.eventType, "signup_completed"))).limit(1);
    await tx.update(e).set({ userId: null }).where(eq(e.userId, userId));
    if (hadAccount) await tx.insert(e).values({ ...from, eventType: "account_deleted" });
  });
}

/**
 * The operator's figures as one answer (`/api/admin/metrics/funnel`): every event over four spans, where sign-ups of the
 * last `days` came from, and how things stand now. Counts only, across accounts; demos and sandboxes never count.
 */
export async function funnelMetrics(days = 7) {
  const db = await getDb();
  const e = s.funnelEvents;
  const now = new Date();
  const ago = (d: number) => new Date(now.getTime() - d * 86400_000);
  const within = (d: number) => sql<number>`(count(*) filter (where ${e.createdAt} >= ${ago(d).toISOString()}::timestamptz))::int`;
  const real = sql`${s.workspaces.ownerId} <> 'demo' and ${s.workspaces.ownerId} not like 'demo-%' and ${s.workspaces.ownerId} not like 'play-%'`;
  const top = async (event: FunnelEvent, column: typeof e.referrerHost | typeof e.utmSource | typeof e.landingPath) =>
    db.select({ value: sql<string | null>`${column}`, count: count() }).from(e).where(and(eq(e.eventType, event), gte(e.createdAt, ago(days)))).groupBy(column).orderBy(desc(count()), column).limit(10);
  const sources = async (event: FunnelEvent) => {
    const [referrer_host, utm_source, landing_path] = await Promise.all([top(event, e.referrerHost), top(event, e.utmSource), top(event, e.landingPath)]);
    return { referrer_host, utm_source, landing_path };
  };
  const [rows, waitlist_joined, signup_completed, [accounts], [pro], [connected]] = await Promise.all([
    db.select({ event: e.eventType, last_24h: within(1), last_7d: within(7), last_30d: within(30), all_time: sql<number>`count(*)::int` }).from(e).groupBy(e.eventType),
    sources("waitlist_joined"),
    sources("signup_completed"),
    db.select({ workspaces: sql<number>`count(*)::int`, waiting: sql<number>`(count(*) filter (where ${s.workspaces.access} = 'waiting'))::int` }).from(s.workspaces).where(real),
    db.select({ n: count() }).from(s.subscriptions).where(inArray(s.subscriptions.status, [...LIVE])),
    db.select({ n: sql<number>`count(distinct ${s.agentTokens.workspaceId})::int` }).from(s.agentTokens).innerJoin(s.workspaces, eq(s.workspaces.id, s.agentTokens.workspaceId)).where(and(isNotNull(s.agentTokens.lastUsedAt), real)),
  ]);
  const events = Object.fromEntries(FUNNEL_EVENTS.map((event) => {
    const { last_24h = 0, last_7d = 0, last_30d = 0, all_time = 0 } = rows.find((r) => r.event === event) ?? {};
    return [event, { last_24h, last_7d, last_30d, all_time }];
  })) as Record<FunnelEvent, { last_24h: number; last_7d: number; last_30d: number; all_time: number }>;
  return {
    generated_at: now.toISOString(),
    days,
    events,
    /** `value` null: nothing was said, such as a visit typed in directly. */
    sources: { waitlist_joined, signup_completed },
    totals: { workspaces: accounts.workspaces, waitlist: accounts.waiting, active_pro_subscriptions: pro.n, workspaces_with_mcp: connected.n },
  };
}

export const FEEDBACK_CATEGORIES = ["bug", "feature", "question"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];
/** `perDay`: what one person may send in 24 hours, since each one is a mail to the operator. */
export const FEEDBACK = { maxLength: 5000, perDay: 20 } as const;

/**
 * What a person tells the people behind the platform. Kept for the operator (`/admin`) and in the company's journal; the
 * operator's note by mail says who and what kind, never the text (rule 27). Only a human's: an agent never sends it.
 */
export const feedbackSend = act(async function feedbackSend(ctx: Ctx, user: { id: string; email?: string | null }, f: { text: string; category?: string | null; url?: string | null }) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only a person sends feedback.");
  const text = f.text.trim().slice(0, FEEDBACK.maxLength);
  if (!text) throw new OpsError("Write what you would like to tell us.");
  const category = FEEDBACK_CATEGORIES.find((c) => c === f.category) ?? null;
  const url = /^https?:\/\//.test(f.url ?? "") ? f.url!.slice(0, 1000) : null;
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(s.productFeedback).where(and(eq(s.productFeedback.userId, user.id), gte(s.productFeedback.createdAt, new Date(Date.now() - 86400_000))));
  if (n >= FEEDBACK.perDay) throw new OpsError("That is a lot of feedback for one day, thank you. Please send the rest tomorrow.");
  const [row] = await db.insert(s.productFeedback).values({ workspaceId: ctx.workspaceId, userId: user.id, email: user.email ?? null, category, text, url }).returning();
  await journalWrite(ctx, "action", msg(ctx).feedbackSent, { feedbackId: row.id, category, text: freeText(text) }, { type: "feedback.sent" });
  await afterCommit(async () => {
    // Not waited for; without a way to mail, the log says that feedback is there to read.
    void operatorMailSend(`${BRAND}: new feedback${category ? ` (${category})` : ""}`, [`Who: ${row.email ?? "-"}`, `Company: ${row.workspaceId}`, "The text is on the operator's page, under Feedback."])
      .then((problem) => problem && console.error(`feedback ${row.id} is stored, but the operator was not told by mail: ${problem}`));
  });
  return row;
});

/** For the operator: the latest feedback, newest first, with who sent it, from which company and page. */
export async function feedbackList(limit = 50) {
  const db = await getDb();
  return db
    .select({ id: s.productFeedback.id, workspaceId: s.productFeedback.workspaceId, company: s.workspaces.name, email: s.productFeedback.email, category: s.productFeedback.category, text: s.productFeedback.text, url: s.productFeedback.url, createdAt: s.productFeedback.createdAt })
    .from(s.productFeedback)
    .innerJoin(s.workspaces, eq(s.workspaces.id, s.productFeedback.workspaceId))
    .orderBy(desc(s.productFeedback.createdAt))
    .limit(limit);
}
