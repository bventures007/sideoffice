import { afterCommit, getDb, schema as s } from "@/db";
import { effectivePlan, type Plan, planOf, PLANS, PRO_NOTICE, type ProReason, proReasonOf, type CreditUse, CREDITS } from "../plans";
import { sql, and, eq, gt, gte, inArray, isNull, lt, lte, or } from "drizzle-orm";
import { BRAND } from "../brand";
import { operatorMail } from "@/lib/operator-mail";
import { type Ctx, OpsError, act, msg } from "./base";
import { HELD } from "./operator";
import { getWorkspace, ownWorkspace } from "./workspace";
import type { AccessScope } from "../access-scope";
import { type JournalQuery, journalQuery, journalWrite } from "./journal";
import { itemCreate } from "./desk";
import { advisorAllowance } from "./advisor";
import { addressMailCount } from "./mail";
import { PENDING } from "./coaches";
import { subscriptionLive } from "./billing";
import { productEvent } from "./product";
import { stripeOn } from "@/lib/stripe";
import { selfHost } from "../self-host";

// ---------- Packages, limits and credits ----------

export type LimitKind = "objects" | "sources" | "agents" | "mailboxes" | "storage";

/** A refusal because the account's package is used up. Nothing is lost by it: what could not be done waits. */
export class PlanLimit extends OpsError {
  constructor(public limit: LimitKind | "companies", message: string) {
    super(message);
  }
}

const monthOf = (d = new Date()) => d.toISOString().slice(0, 7);
const monthStart = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

/** Whose own account a further company goes by; null for an account that goes by itself. */
const payerOf = (ws: { ownerId: string; heldBy: string | null; takenBy: string | null }) => ws.takenBy ?? (ws.ownerId.startsWith(HELD) ? ws.heldBy : null);

type Payable = Pick<typeof s.workspaces.$inferSelect, "id" | "plan" | "trialUntil" | "ownerId" | "heldBy" | "takenBy">;

/** Whether a further company goes by a package of its own: only where that one is larger than its payer's, or lasts longer. */
const goesAlone = (own: Plan & { trialUntil: Date | null }, paid: Plan) => paid.objects < own.objects || (own.key !== "start" && paid.key === own.key && !own.trialUntil);

/**
 * The package a company goes by and the companies that share it (rule 26). A further company of a person (rule 43)
 * belongs to the account of whoever took it, or else opened it: one package, whose amounts all of theirs use together,
 * or one Pro would pay for any number. A company with a larger package of its own stands alone.
 */
async function planAccount(ws: Payable) {
  const own = effectivePlan(ws);
  const payer = payerOf(ws);
  const main = payer ? await ownWorkspace(payer) : ws;
  if (!main) return { plan: own, ids: [ws.id] };
  const paid = effectivePlan(main);
  if (payer && goesAlone(own, paid)) return { plan: own, ids: [ws.id] };
  const db = await getDb();
  const theirs = await db.select().from(s.workspaces).where(or(eq(s.workspaces.heldBy, main.ownerId), eq(s.workspaces.takenBy, main.ownerId)));
  const sharing = theirs.filter((w) => w.id !== main.id && payerOf(w) === main.ownerId && !goesAlone(effectivePlan(w), paid));
  return { plan: paid, ids: [main.id, ...sharing.map((w) => w.id)] };
}

/** The package that holds for a company, the account's it belongs to included (`planAccount`). */
export const planFor = async (ws: Payable) => (await planAccount(ws)).plan;

/**
 * From when on the journal and histories can be read, or null for all of it. Asked by what shows history to a human or
 * an agent (`journalRead`, `journalSearch`, `journalLive`, `journalTrace`, `recordHistory`, `changeHistory`), never by
 * what the platform works with, the check of the chain or a backup: older entries are kept, and there again with Pro.
 */
export async function historyStart(workspaceId: string) {
  const ws = await getWorkspace(workspaceId);
  // A company that was deleted has no history to show, and no package to ask.
  if (!ws) return null;
  const { historyDays } = await planFor(ws);
  return historyDays === null ? null : new Date(Date.now() - historyDays * 86400_000);
}

/** The entries the window hides: from when on one can read, and how many older ones are kept. Null where all is shown or nothing is hidden. */
export async function historyHidden(workspaceId: string) {
  const start = await historyStart(workspaceId);
  if (!start) return null;
  const db = await getDb();
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), lt(s.journal.at, start)));
  return n ? { start, count: n } : null;
}

/** The journal by key, type and time as a human or an agent reads it: as far back as the package goes. */
export async function journalRead(workspaceId: string, q: JournalQuery = {}, scope?: AccessScope) {
  const start = await historyStart(workspaceId);
  return journalQuery(workspaceId, start && !(q.from && q.from > start) ? { ...q, from: start } : q, scope);
}

/**
 * What the account's package allows and how much of it is used. Volume and credits are per calendar month
 * (UTC); everything else is what exists right now. The one place that counts, for the limits, the account
 * page and the agent's briefing.
 */
export async function planUsage(workspaceId: string) {
  const db = await getDb();
  const ws = await getWorkspace(workspaceId);
  // Everything that has a limit is counted over all companies that share the package; only numbers cross over.
  const { plan, ids } = await planAccount(ws);
  const month = monthOf();
  const n = sql<number>`count(*)::int`;
  const [[objects], [sources], [agents], [mailboxes], [storage], [monthly], [bought], addressMails] = await Promise.all([
    db.select({ n }).from(s.records).where(and(inArray(s.records.workspaceId, ids), gte(s.records.createdAt, monthStart()))),
    db.select({ n }).from(s.sources).where(inArray(s.sources.workspaceId, ids)),
    db.select({ n }).from(s.agentTokens).where(eq(s.agentTokens.workspaceId, workspaceId)),
    db.select({ n }).from(s.mailboxes).where(inArray(s.mailboxes.workspaceId, ids)),
    db.select({ n: sql<number>`coalesce(sum(${s.files.size}), 0)::float8` }).from(s.files).where(inArray(s.files.workspaceId, ids)),
    db.select({ n: sql<number>`coalesce(-sum(${s.creditEntries.amount}), 0)::int` }).from(s.creditEntries).where(and(inArray(s.creditEntries.workspaceId, ids), eq(s.creditEntries.pool, "monthly"), eq(s.creditEntries.month, month))),
    db.select({ n: sql<number>`coalesce(sum(${s.creditEntries.amount}), 0)::int` }).from(s.creditEntries).where(and(inArray(s.creditEntries.workspaceId, ids), eq(s.creditEntries.pool, "bought"))),
    Promise.all(ids.map((id) => addressMailCount(id, ["address"], monthStart()))).then((all) => all.reduce((a, b) => a + b, 0)),
  ]);
  // Files and the mail archive share the package's storage. Whose mailbox takes how much is said of this company alone.
  const [[ownFiles], [allMail]] = await Promise.all([
    db.select({ n: sql<number>`coalesce(sum(${s.files.size}), 0)::float8` }).from(s.files).where(eq(s.files.workspaceId, workspaceId)),
    db.select({ n: sql<number>`coalesce(sum(${s.mailMessages.size}), 0)::float8` }).from(s.mailMessages).where(inArray(s.mailMessages.workspaceId, ids)),
  ]);
  const mailParts = await db.select({ account: s.mailMessages.account, bytes: sql<number>`sum(${s.mailMessages.size})::float8` }).from(s.mailMessages).where(eq(s.mailMessages.workspaceId, workspaceId)).groupBy(s.mailMessages.account).orderBy(s.mailMessages.account);
  const files = ownFiles.n;
  storage.n += allMail.n;
  const elsewhere = Math.max(0, storage.n - files - mailParts.reduce((t, m) => t + m.bytes, 0));
  const monthlyLeft = Math.max(0, plan.credits - monthly.n);
  return {
    plan: plan.key, name: plan.name, ownPlan: planOf(ws.plan).key, trialUntil: plan.trialUntil, month,
    historyDays: plan.historyDays,
    /** How many companies share the amounts below. */
    companies: ids.length,
    objects: { used: objects.n, limit: plan.objects },
    sources: { used: sources.n, limit: plan.sources },
    agents: { used: agents.n, limit: plan.agents },
    mailboxes: { used: mailboxes.n, limit: plan.mailboxes },
    /** Mails sent this month from the company's own address that count (answers do not); beyond the limit credits pay. */
    addressMail: { used: addressMails, limit: plan.addressMails },
    /** Files and each mailbox's archive, apart, so the human sees what takes the room. */
    storage: { used: storage.n, limit: plan.storageGb * 1_000_000_000, parts: { files, mail: mailParts, elsewhere } },
    credits: { monthly: { used: monthly.n, limit: plan.credits }, bought: Math.max(0, bought.n), left: monthlyLeft + Math.max(0, bought.n) },
    advisor: await advisorAllowance(workspaceId),
  };
}

/** What to do about a limit: Free has a larger package, which only the human takes; Pro is the largest. */
const wayOut = (free: boolean) => (free ? `or go Pro ($${planOf("pro").price} a month, €${planOf("pro").price} in the euro area; the founder asks for it in the app)` : "or ask the operator for more");
const LIMIT_TEXT: Record<LimitKind, (limit: number, plan: string, free: boolean) => string> = {
  objects: (n, p, free) => `This month's ${n} new objects of the ${p} package are used up. What arrives is still stored and waits; new objects can be saved again next month, ${wayOut(free)}.`,
  sources: (n, p, free) => `The ${p} package has ${n} connected ${n === 1 ? "system" : "systems"}. Remove one ${wayOut(free)}.`,
  agents: (n, p, free) => `The ${p} package lets ${n} ${n === 1 ? "agent" : "agents"} in at a time. Take an access away under Settings › AI & access first ${wayOut(free)}.`,
  mailboxes: (n, p, free) => `The ${p} package has ${n} ${n === 1 ? "mailbox" : "mailboxes"}. Disconnect one ${wayOut(free)}.`,
  storage: (n, p, free) => `The ${n} GB for files and the mail archive of the ${p} package are full. Remove files ${wayOut(free)}.`,
};

type Usage = Awaited<ReturnType<typeof planUsage>>;

/** Whether one more of a kind still fits, for a page that says so before the human begins. */
export const planHasRoom = (usage: Usage, kind: LimitKind) => usage[kind].limit === null || usage[kind].used < usage[kind].limit!;

/**
 * Asked before something is added that the package counts. Refuses with a `PlanLimit` when it would go over. The human
 * is told once a month on the desk, and it is in the journal: when the month's volume runs out, and when an agent met
 * a limit (a human who met it sees the refusal itself). On Free also when little is left (`planNear`).
 * Existing things are never touched: an account over a limit keeps what it has and only cannot add.
 */
const planGate = act(async function planGate(ctx: Ctx, kind: LimitKind, adding: number = 1): Promise<void> {
  const usage = await planUsage(ctx.workspaceId);
  const { used, limit } = usage[kind];
  if (limit === null) return;
  if (used + adding <= limit) return planNear(ctx, usage, kind, adding);
  const free = usage.plan === "start";
  const shown = kind === "storage" ? limit / 1_000_000_000 : limit;
  if (kind === "objects") await planNotice(ctx, kind, usage.month, msg(ctx).limitObjects(limit, free));
  else if (!ctx.actor.startsWith("human:")) await planNotice(ctx, kind, usage.month, msg(ctx).limitMet(kind, shown, free));
  throw new PlanLimit(kind, LIMIT_TEXT[kind](shown, usage.name, free));
});

/** On Free, one note a month when most of the objects or the storage is used, so the limit never comes as a surprise. */
async function planNear(ctx: Ctx, usage: Usage, kind: LimitKind, adding = 0) {
  if (usage.plan !== "start" || (kind !== "objects" && kind !== "storage")) return;
  const { used, limit } = usage[kind];
  if (used + adding < limit * PRO_NOTICE.nearShare) return;
  const share = Math.min(100, Math.floor(((used + adding) / limit) * 100));
  await planNotice(ctx, `${kind}_near`, usage.month, msg(ctx).limitNear(kind, share), "plan.limit_near");
}

/** The mail archive fills the storage without asking `planGate`: it says itself when little or nothing is left. */
export const planStorageWatch = act(async function planStorageWatch(ctx: Ctx, usage: Usage) {
  const { used, limit } = usage.storage;
  if (used >= limit) await planNotice(ctx, "storage", usage.month, msg(ctx).limitMet("storage", limit / 1_000_000_000, usage.plan === "start"));
  else await planNear(ctx, usage, "storage");
});

/**
 * One note per kind and period, however often it comes up: an entry in the journal and an item on the desk. The key it
 * carries (`limit`, `<kind>:<period>`) is what the desk offers Pro by (`planNotices`).
 */
async function planNotice(ctx: Ctx, kind: string, period: string, text: { title: string; body: string }, type = "plan.limit_reached") {
  const key = `${kind}:${period}`;
  if ((await journalQuery(ctx.workspaceId, { type, refs: [{ kind: "limit", key }], limit: 1 })).length) return false;
  const system = { ...ctx, actor: "system" };
  const item = await itemCreate(system, { direction: "to_human", kind: "info", title: text.title, body: text.body, refs: [{ kind: "limit", key }] });
  await journalWrite(system, "observation", text.title, { limit: kind, period }, { type, refs: [{ kind: "limit", key }, { kind: "item", key: item.id }] });
  return true;
}

/** Which notes on the desk are about a limit or the end of the trial, by item, with the reason Pro is offered for there. */
export async function planNotices(workspaceId: string) {
  const entries = (await Promise.all(["plan.limit_reached", "plan.limit_near", "plan.trial_ending"].map((type) => journalQuery(workspaceId, { type, limit: 50 })))).flat();
  return new Map(entries.flatMap((e) => {
    const item = e.refs.find((r) => r.kind === "item")?.key;
    const reason = proReasonOf(e.refs.find((r) => r.kind === "limit")?.key.split(/[:_]/)[0]);
    return item && reason ? [[item, reason] as const] : [];
  }));
}

// ---------- The way to Pro ----------

type Account = typeof s.workspaces.$inferSelect;

/**
 * Whether this person can take Pro for the company they are in, and how it stands: null when it has Pro, or when it goes
 * by someone else's account. A further company goes by its opener's or taker's own account, so that one is meant.
 */
export async function proOffer(ws: Account, userId: string) {
  if (selfHost()) return null;
  const payer = payerOf(ws);
  const account = payer ? await ownWorkspace(payer) : ws;
  if (!account || account.ownerId !== userId || planOf(ws.plan).key === "pro" || planOf(account.plan).key === "pro") return null;
  const { key, trialUntil } = await planFor(ws);
  const until = key === "pro" ? trialUntil : null;
  // Where Pro can be paid, an earlier request no longer stands in the way of paying.
  const pay = stripeOn();
  return { account, pay, requestedAt: pay ? null : account.proRequestedAt, trialUntil: until, ending: Boolean(until && until.getTime() - Date.now() <= PRO_NOTICE.trialDays * 86400_000) };
}

/**
 * The human asks for Pro where it cannot be paid online (`checkoutStart` otherwise): the operator hears of it once, agrees the rest by mail and sets the
 * package (`planSet`). Asking again changes nothing. Never an agent's: what it costs is the human's to decide.
 */
export const planRequest = act(async function planRequest(ctx: Ctx, user: { id: string; email?: string | null }, reason: ProReason) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder asks for Pro.");
  const offer = await proOffer(await getWorkspace(ctx.workspaceId), user.id);
  if (!offer) throw new OpsError("This company has Pro already, or goes by someone else's account.");
  if (offer.requestedAt) return offer.requestedAt;
  const at = new Date();
  const db = await getDb();
  await db.update(s.workspaces).set({ proRequestedAt: at }).where(eq(s.workspaces.id, offer.account.id));
  await journalWrite({ ...ctx, workspaceId: offer.account.id }, "decision", msg(ctx).planRequested, { plan: "pro", why: reason, before: null }, { type: "plan.requested" });
  await productEvent(offer.account.id, "checkout_started", { via: "request", reason });
  await afterCommit(async () => operatorMail(`${BRAND}: an account asks for Pro`, [`Who: ${user.email ?? "-"}`, `Came from: ${reason}`, `Trial: ${offer.trialUntil ? `until ${offer.trialUntil.toISOString().slice(0, 10)}` : "over"}`]));
  return at;
});

/** What this account has more of than Free allows: it stays when the trial ends, only nothing can be added to it. */
export async function overFree(ws: Account) {
  const db = await getDb();
  const free = planOf("start");
  const usage = await planUsage(ws.id);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.workspaces).where(or(eq(s.workspaces.heldBy, ws.ownerId), eq(s.workspaces.takenBy, ws.ownerId)));
  return {
    companies: n + 1 > (free.workspaces ?? Infinity) ? n + 1 : 0,
    mailboxes: usage.mailboxes.used > free.mailboxes ? usage.mailboxes.used : 0,
    sources: usage.sources.used > free.sources ? usage.sources.used : 0,
    objects: usage.objects.used > free.objects ? usage.objects.used : 0,
    storage: usage.storage.used > free.storageGb * 1_000_000_000,
  };
}
export type OverFree = Awaited<ReturnType<typeof overFree>>;

/** Tells one account that its trial ends: some days before, and on the last day. False when it was told already. */
const trialNotice = act(async function trialNotice(ws: Account, now: Date) {
  const until = ws.trialUntil!;
  const last = until.getTime() - now.getTime() <= 86400_000;
  const ctx: Ctx = { workspaceId: ws.id, actor: "system", locale: ws.locale };
  const day = until.toLocaleDateString(ws.locale === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "long", timeZone: ws.timezone });
  return planNotice(ctx, last ? "trial_last" : "trial_soon", until.toISOString().slice(0, 10), msg(ctx).trialEnds(day, last, await overFree(ws)), "plan.trial_ending");
});

/** The tick's part: every account whose trial ends within days and that is on Free afterwards. What fails is logged and tried next time. */
export async function trialTick(now = new Date()) {
  if (selfHost()) return { told: 0 };
  const db = await getDb();
  const ending = await db.select().from(s.workspaces).where(and(eq(s.workspaces.access, "active"), eq(s.workspaces.plan, "start"), isNull(s.workspaces.pausedAt), gt(s.workspaces.trialUntil, now), lte(s.workspaces.trialUntil, new Date(now.getTime() + PRO_NOTICE.trialDays * 86400_000)))).limit(1000);
  let told = 0;
  for (const ws of ending) {
    try {
      // Nobody has taken over what a coach still prepares; a further company whose opener has Pro loses nothing.
      if (ws.ownerId.startsWith(PENDING) || (await planFor({ ...ws, trialUntil: null })).key === "pro") continue;
      if (await trialNotice(ws, now)) told++;
    } catch (e) {
      console.error("trial notice", ws.id, e);
    }
  }
  return { told };
}

/** The account that belongs to an email address, for setting its package by hand. */
export async function workspaceOfEmail(email: string) {
  const db = await getDb();
  const [row] = await db.select({ ws: s.workspaces }).from(s.users).innerJoin(s.workspaces, eq(s.workspaces.ownerId, s.users.id)).where(sql`lower(${s.users.email}) = ${email.trim().toLowerCase()}`).limit(1);
  return row?.ws ?? null;
}

/** Sets an account's package by hand; it is in the journal with what was before. Who pays for Pro is not put on Free: the subscription is ended first, and that does it. */
export const planSet = act(async function planSet(ctx: Ctx, plan: Plan["key"]) {
  if (!PLANS.some((p) => p.key === plan)) throw new OpsError(`Unknown package "${plan}"`);
  const db = await getDb();
  if (plan === "start") {
    const [paid] = await db.select({ status: s.subscriptions.status }).from(s.subscriptions).where(eq(s.subscriptions.workspaceId, ctx.workspaceId));
    if (subscriptionLive(paid?.status)) throw new OpsError("This account pays for Pro. End its subscription at the payment provider; it is on Free then by itself.");
  }
  const { plan: before, proRequestedAt } = await getWorkspace(ctx.workspaceId);
  await db.update(s.workspaces).set({ plan, proRequestedAt: null }).where(eq(s.workspaces.id, ctx.workspaceId));
  await journalWrite(ctx, "decision", msg(ctx).planSet(planOf(plan).name), { plan, before }, { type: "plan.set" });
  // Whoever asked for Pro hears on the desk that it is on.
  if (proRequestedAt && plan === "pro") await itemCreate({ ...ctx, actor: "system" }, { direction: "to_human", kind: "info", ...msg(ctx).proOn });
  return planUsage(ctx.workspaceId);
});

/**
 * Pays for one thing that costs per piece (`CREDITS.uses`), from the month's allowance first and then from
 * bought credits. Says false, and tells the human once a month, when there are not enough: whoever asked
 * then leaves the thing undone, and nothing is lost by that.
 */
export const creditSpend = act(async function creditSpend(ctx: Ctx, what: CreditUse, amount?: number) {
  // A service with a fixed price pays it; one paid by what it used (`CREDITS.byCost`) names the amount.
  const cost = amount ?? (what in CREDITS.uses ? CREDITS.uses[what as keyof typeof CREDITS.uses] : 0);
  if (!Number.isInteger(cost) || cost <= 0) throw new OpsError("Credits are spent in whole numbers above zero");
  // Nobody sells credits to a self-hosted server (rule 44): nothing is paid with them, so nothing is booked.
  if (selfHost()) return true;
  const usage = await planUsage(ctx.workspaceId);
  if (usage.credits.left < cost) {
    await planNotice(ctx, "credits", usage.month, msg(ctx).creditsEmpty(usage.plan === "start"));
    return false;
  }
  const fromMonth = Math.min(cost, Math.max(0, usage.credits.monthly.limit - usage.credits.monthly.used));
  const db = await getDb();
  await db.insert(s.creditEntries).values([
    ...(fromMonth ? [{ workspaceId: ctx.workspaceId, amount: -fromMonth, pool: "monthly" as const, month: usage.month, what }] : []),
    ...(cost - fromMonth ? [{ workspaceId: ctx.workspaceId, amount: -(cost - fromMonth), pool: "bought" as const, month: usage.month, what }] : []),
  ]);
  await journalWrite({ ...ctx, actor: "system" }, "fact", msg(ctx).creditUsed(cost, what), { what, credits: cost, fromMonth, fromBought: cost - fromMonth, left: usage.credits.left - cost }, { type: "credit.used", refs: [{ kind: "credit", key: what }] });
  return true;
});

/** Adds credits that do not lapse: a pack that was bought, or a grant. Done by hand until there is payment. */
export const creditGrant = act(async function creditGrant(ctx: Ctx, amount: number, what: "pack" | "grant" = "grant") {
  if (!Number.isInteger(amount) || amount <= 0 || amount > 100_000) throw new OpsError("Credits are a whole number above zero");
  const db = await getDb();
  await db.insert(s.creditEntries).values({ workspaceId: ctx.workspaceId, amount, pool: "bought", month: monthOf(), what });
  await journalWrite(ctx, "action", msg(ctx).creditGranted(amount), { credits: amount, what }, { type: "credit.granted", refs: [{ kind: "credit", key: what }] });
  return (await planUsage(ctx.workspaceId)).credits;
});

/**
 * How a WhatsApp message that costs money is paid for: asked before sending (and the human told once when
 * nothing is left), booked after it went out.
 */
const whatsappPay = (ctx: Ctx) => ({
  can: async () => {
    const usage = await planUsage(ctx.workspaceId);
    if (usage.credits.left >= CREDITS.uses.whatsapp) return true;
    await planNotice(ctx, "credits", usage.month, msg(ctx).creditsEmpty(usage.plan === "start"));
    return false;
  },
  paid: () => creditSpend(ctx, "whatsapp"),
});

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { monthOf, payerOf, planAccount, planGate, planNotice, whatsappPay };
