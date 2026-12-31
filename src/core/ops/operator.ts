import { type Locale } from "@/i18n/locales";
import { STORY_KEYS, type Story } from "@/core/story";
import { AsyncLocalStorage } from "node:async_hooks";
import { type Plan, planOf, PLANS, TRIAL } from "../plans";
import { getDb, schema as s } from "@/db";
import { eq, sql, desc, and, inArray, gte, isNull, isNotNull } from "drizzle-orm";
import { DEMO_COMPANIES, type DemoExample, isDemoExample, type DemoAtWork, type DemoCompany, type DemoContact, type DemoTalk, type DemoWall } from "../demo-companies";
import { APPS } from "../apps";
import { messages } from "../messages";
import { type Ref } from "../refs";
import { storageAvailable } from "@/lib/storage";
import { demoPictures } from "../demo-pictures";
import { DEMO_STORIES, demoPictureFile, demoStory } from "../demo-stories";
import { mimeOf } from "../files";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import { inPack } from "../packs";
import { ROLE_TEMPLATES } from "../skill-templates";
import { type ExampleStage } from "../journey-examples";
import { type Ctx, OpsError, act, msg } from "./base";
import { createAgentToken, ensureWorkspace, getWorkspace, invitationAccept, invitationCreate, setMandate } from "./workspace";
import { agentAt, resolveAgentToken } from "./nudge";
import { oauthClientRegister, oauthExchange } from "./oauth";
import { monthOf } from "./plans";
import { productEvent } from "./product";
import { isObj, journalQuery, journalWrite } from "./journal";
import { sourceCreate, sourceDeliver } from "./sources";
import { contractAddTemplates, recordUpsert } from "./records";
import { kpiAddTemplates, kpiRecord, kpiSetTarget, kpiUpsert } from "./kpis";
import { kpiSetDesk } from "./pulse";
import { itemCreate, itemResolve } from "./desk";
import { COFOUNDER_KEY, taskGive, taskNote } from "./tasks";
import { docAddTemplates, docWrite } from "./briefing";
import { runFinish, runStart, scheduleList, scheduleOccurrences, scheduleSave } from "./timetable";
import { calendarEntrySave, calendarSave } from "./calendars";
import { budgetSet, journalWriteChecked, ruleAddForSkills, ruleList, ruleSave } from "./rules";
import { appSetEnabled, deleteWorkspace } from "./company";
import { projectClose, projectSave, projectSetBudget, projectStep } from "./projects";
import { itemGet, mailSentByFounder } from "./mail";
import { demoMailArchive, demoMailbox } from "./mail-archive";
import { documentCreate, documentEdit, fileStore } from "./files";
import { roleList, roleSave } from "./skills";
import { accountSave } from "./accounts";
import { contactFind, contactSave } from "./contacts";
import { journeyConfirm, journeyList, journeyReview, journeySave, journeyStageSave, journeyTask, journeysOf, kpiRamp, kpiTargetsSet } from "./journey";
import { hire, setupOperations } from "./setup";
import { ROOM, type RoomOn, roomBoard, roomCreate, roomLineTask, roomPin, roomPost, roomRead, roomSetWake } from "./rooms";

// ---------- Accounts, sandboxes and the operator's view ----------

/** Made-up owners: a sandbox (`PLAY`), and `demo-<locale>`, the shared demo companies of the waiting list of before. */
const isDemoOwner = (id: string) => id === "demo" || id.startsWith("demo-") || id.startsWith(PLAY);
/** A person's own demo company belongs to a made-up owner derived from theirs, so "one company per person" stays true everywhere else. */
const PLAY = "play-";
/** The made-up owner of a further company nobody has signed in to yet (rule 43, `src/core/ops/companies.ts`). */
const HELD = "held-";
const playOwner = (userId: string) => `${PLAY}${userId}`;
/** Only the demo company is built with a clock of its own, so its journal reads like a month of work and not like one second. */
const seedClock = new AsyncLocalStorage<Date>();
/** The moment something happens: now, except while the demo company is being built. */
const clock = () => seedClock.getStore() ?? new Date();

/**
 * Lets in an account left from the waiting list of before: the operator on `/admin`, or `ensureWorkspace` when its person
 * comes back. Its trial starts now, not when it signed up. Asked twice at once (page and layout), it counts once.
 */
export const accountActivate = act(async function accountActivate(workspaceId: string, actor: string) {
  const db = await getDb();
  const ws = await getWorkspace(workspaceId);
  if (!ws) throw new OpsError("No such account");
  if (ws.access === "active") return ws;
  const [row] = await db.update(s.workspaces).set({ access: "active", activatedAt: new Date(), trialUntil: new Date(Date.now() + TRIAL.days * 86400_000) }).where(and(eq(s.workspaces.id, workspaceId), eq(s.workspaces.access, "waiting"))).returning();
  if (!row) return (await getWorkspace(workspaceId))!;
  await journalWrite({ workspaceId, actor, locale: ws.locale }, "decision", msg({ workspaceId, actor, locale: ws.locale }).accountActivated, { trial: TRIAL.plan, trialUntil: row.trialUntil }, { type: "account.activated" });
  await productEvent(workspaceId, "pro_trial_started");
  return row;
});

/**
 * The operator pauses an account or opens it again. While paused, its owner sees a notice instead of the app
 * (`requireOwn`) and its agents are refused (`resolveAgentToken`). Nothing is taken away, and what is
 * delivered to the account's doors is still stored.
 */
export const accountPause = act(async function accountPause(workspaceId: string, actor: string, paused: boolean) {
  const db = await getDb();
  const ws = await getWorkspace(workspaceId);
  if (!ws) throw new OpsError("No such account");
  if (Boolean(ws.pausedAt) === paused) return ws;
  const [row] = await db.update(s.workspaces).set({ pausedAt: paused ? new Date() : null }).where(eq(s.workspaces.id, workspaceId)).returning();
  const ctx = { workspaceId, actor, locale: ws.locale };
  await journalWrite(ctx, "decision", paused ? msg(ctx).accountPaused : msg(ctx).accountResumed, { paused }, { type: paused ? "account.paused" : "account.resumed" });
  return row;
});

/**
 * The operator's view across accounts: who waits, what they said, and what became of those let in. The one
 * place that looks across workspaces, for the people running this server only; it reads accounts and counts,
 * never a journal and never a company's data. `unstaffed` counts an account's active routines while no AI of its own
 * ever came (`routineCarriers` in the whole: nobody there to do any of them), so a company set up without an AI is seen
 * before anyone wonders; a single member's AI missing is the company's own desk's to say.
 */
export async function operatorOverview() {
  const db = await getDb();
  const rows = await db
    .select({ id: s.workspaces.id, name: s.workspaces.name, access: s.workspaces.access, pausedAt: s.workspaces.pausedAt, plan: s.workspaces.plan, proRequestedAt: s.workspaces.proRequestedAt, createdAt: s.workspaces.createdAt, activatedAt: s.workspaces.activatedAt, mandate: sql<boolean>`${s.workspaces.mandate} is not null`, email: s.users.email, person: s.users.name, lastSeenAt: s.users.lastSeenAt, story: s.workspaces.story, wants: s.waitlist.plan, systems: s.waitlist.systems, orders: s.waitlist.orders, note: s.waitlist.note, answeredAt: s.waitlist.answeredAt })
    .from(s.workspaces)
    .innerJoin(s.users, eq(s.users.id, s.workspaces.ownerId))
    .leftJoin(s.waitlist, eq(s.waitlist.workspaceId, s.workspaces.id))
    .where(sql`${s.workspaces.ownerId} <> 'demo' and ${s.workspaces.ownerId} not like 'demo-%' and ${s.workspaces.ownerId} not like 'play-%'`)
    .orderBy(desc(s.workspaces.createdAt))
    .limit(2000);
  const ids = rows.filter((r) => r.access === "active").map((r) => r.id);
  const weekAgo = new Date(Date.now() - 7 * 86400_000);
  const [agents, objects, routines, carrying] = ids.length
    ? await Promise.all([
        db.select({ id: s.agentTokens.workspaceId, n: sql<number>`count(*)::int` }).from(s.agentTokens).where(and(inArray(s.agentTokens.workspaceId, ids), sql`${s.agentTokens.lastUsedAt} is not null`)).groupBy(s.agentTokens.workspaceId),
        db.select({ id: s.records.workspaceId, n: sql<number>`count(*)::int` }).from(s.records).where(and(inArray(s.records.workspaceId, ids), gte(s.records.createdAt, weekAgo))).groupBy(s.records.workspaceId),
        db.select({ id: s.schedules.workspaceId, n: sql<number>`count(*)::int` }).from(s.schedules).where(and(inArray(s.schedules.workspaceId, ids), eq(s.schedules.active, true))).groupBy(s.schedules.workspaceId),
        // An access of the company's own that may write and ever came: someone there to carry routines.
        db.selectDistinct({ id: s.agentTokens.workspaceId }).from(s.agentTokens).where(and(inArray(s.agentTokens.workspaceId, ids), isNull(s.agentTokens.scope), isNull(s.agentTokens.invitationId), eq(s.agentTokens.access, "write"), isNotNull(s.agentTokens.lastUsedAt))),
      ])
    : [[], [], [], []];
  const carried = new Set(carrying.map((c) => c.id));
  const unstaffedOf = new Map(routines.filter((r) => !carried.has(r.id)).map((r) => [r.id, r.n]));
  const withAgent = new Map(agents.map((a) => [a.id, a.n]));
  const perWeek = new Map(objects.map((o) => [o.id, o.n]));
  // What the advisor cost us, per account and in all (sandboxes included, since they cost the same), today and this month.
  const day = new Date().toISOString().slice(0, 10);
  const spend = await db
    .select({ id: s.advisorUsage.workspaceId, month: sql<number>`coalesce(sum(${s.advisorUsage.cost}), 0)::float8`, today: sql<number>`coalesce(sum(case when ${s.advisorUsage.day} = ${day} then ${s.advisorUsage.cost} else 0 end), 0)::float8`, calls: sql<number>`coalesce(sum(${s.advisorUsage.calls}), 0)::int` })
    .from(s.advisorUsage)
    .where(gte(s.advisorUsage.day, `${monthOf()}-01`))
    .groupBy(s.advisorUsage.workspaceId)
    .limit(5000);
  const advisor = new Map(spend.map((a) => [a.id, a]));
  const accounts = rows.map((r) => ({ ...r, agentConnected: withAgent.has(r.id), objectsLastWeek: perWeek.get(r.id) ?? 0, unstaffed: unstaffedOf.get(r.id) ?? 0, advisorToday: advisor.get(r.id)?.today ?? 0, advisorMonth: advisor.get(r.id)?.month ?? 0 }));
  const waiting = accounts.filter((a) => a.access === "waiting");
  const active = accounts.filter((a) => a.access === "active");
  const all = [...waiting, ...active];
  return {
    accounts,
    numbers: {
      signedUp: all.length,
      signedUpLastWeek: all.filter((a) => a.createdAt >= weekAgo).length,
      waiting: waiting.length,
      answered: all.filter((a) => a.answeredAt).length,
      ordersPerMonth: all.reduce((n, a) => n + (a.orders ?? 0), 0),
      wants: Object.fromEntries(PLANS.map((p) => [p.key, all.filter((a) => a.wants && planOf(a.wants).key === p.key).length])) as Record<Plan["key"], number>,
      stories: Object.fromEntries([...STORY_KEYS, "none"].map((k) => [k, all.filter((a) => (a.story ?? "none") === k).length])) as Record<Story | "none", number>,
      active: active.length,
      activeWithAgent: active.filter((a) => a.agentConnected).length,
      activeUnstaffed: active.filter((a) => a.unstaffed > 0).length,
      objectsLastWeek: active.reduce((n, a) => n + a.objectsLastWeek, 0),
      advisorToday: spend.reduce((n, a) => n + a.today, 0),
      advisorMonth: spend.reduce((n, a) => n + a.month, 0),
      advisorCalls: spend.reduce((n, a) => n + a.calls, 0),
    },
  };
}

/** The example a sandbox is built as when none is asked for: the photography channel of the public pages, never a shop. */
const FIRST_EXAMPLE = "photo_channel" satisfies keyof typeof DEMO_COMPANIES;

/**
 * A demo company of one's own, to play with: a month of an example company, this
 * person's alone, so everything in it can be changed and an AI can be connected to it. One per person, beside
 * their own company; it is rebuilt from scratch on request and removed on request. It counts for nothing
 * (no package of the person's, not among the operator's accounts) and nothing leaves it: no mail, no phone.
 */
export async function playgroundGet(userId: string) {
  const db = await getDb();
  const [ws] = await db.select().from(s.workspaces).where(eq(s.workspaces.ownerId, playOwner(userId)));
  return ws ?? null;
}

/** Whether a workspace is someone's demo company of their own. */
export async function isPlayground(workspaceId: string) {
  return (await getWorkspace(workspaceId))?.ownerId.startsWith(PLAY) ?? false;
}

const playgroundBuilds = new Map<string, Promise<Awaited<ReturnType<typeof getWorkspace>>>>();
/** Builds the person's demo company, or returns the one they have. Two clicks at once build one. */
export function playgroundCreate(user: { id: string }, locale: Locale = "en", example: DemoExample = FIRST_EXAMPLE) {
  const running = playgroundBuilds.get(user.id);
  if (running) return running;
  const build = (async () => {
    const existing = await playgroundGet(user.id);
    if (existing?.mandate) return existing;
    if (existing) await deleteWorkspace(existing.id, "system");
    const db = await getDb();
    // Its first entry is a month old: time in a journal never runs backwards.
    const ws = await seedClock.run(new Date(Date.now() - 30 * 86400_000 - 60_000), () => ensureWorkspace({ id: playOwner(user.id), email: null, name: "Demo" }, locale));
    const company = example === "coffee" ? null : DEMO_COMPANIES[example];
    await db.update(s.workspaces).set({ name: company ? company.company[locale] : messages(locale).demo.company, plan: "pro", access: "active", trialUntil: null }).where(eq(s.workspaces.id, ws.id));
    if (company) await demoSeedFrom(ws.id, locale, company);
    else await demoSeed(ws.id, locale);
    await journalWrite({ workspaceId: ws.id, actor: "system", locale }, "fact", messages(locale).playgroundCreated, { for: user.id, example }, { type: "playground.created" });
    return getWorkspace(ws.id);
  })().finally(() => playgroundBuilds.delete(user.id));
  playgroundBuilds.set(user.id, build);
  return build;
}

/** Which example the person's demo company was built as, so building it anew builds the same one. */
export async function playgroundExample(userId: string): Promise<DemoExample | null> {
  const ws = await playgroundGet(userId);
  if (!ws) return null;
  const [made] = await journalQuery(ws.id, { type: "playground.created", limit: 1 });
  const example = (made?.details as { example?: unknown } | null)?.example;
  return isDemoExample(example) ? example : "coffee";
}

/** Takes the person's demo company away, whole. Their own company is not touched. */
export async function playgroundRemove(userId: string) {
  const ws = await playgroundGet(userId);
  if (!ws) return { removed: false };
  await deleteWorkspace(ws.id, "system");
  const db = await getDb();
  await db.delete(s.users).where(eq(s.users.id, playOwner(userId)));
  return { removed: true };
}

/** Throws where something would leave a demo company: it is for playing, and nothing in it reaches the world. */
async function noWayOut(ctx: Ctx, what: string) {
  if (await isPlayground(ctx.workspaceId)) throw new OpsError(`This is a demo company: ${what} is switched off here, so nothing leaves it. Do it in your own company.`);
}

/**
 * A month of a small coffee roastery's operations (it roasts its own beans, sells them in its shop, online and by
 * subscription), ending with last night's shift. Its customer journey is Jonas's story (`demo-stories.ts`, key "coffee"),
 * and its plan, figures, projects and desk work on the same stages.
 */
async function demoSeed(workspaceId: string, locale: Locale) {
  const m = messages(locale).demo;
  const now = Date.now();
  const as = (actor: string): Ctx => ({ workspaceId, actor, locale });
  const owner = as(`human:${m.owner}`);
  // Each member acts as itself, so what it asks and gives names it.
  const [shipping, support, purchasing, books] = m.agents.map((a, i) => ({ ...as(`agent:${a}`), roleKey: ["shipping", "support", "purchasing", "bookkeeping"][i] }));
  const marketing = { ...as(`agent:${m.marketing.name}`), roleKey: "marketing" };
  const shop = as("source:shopify"), paypal = as("source:paypal");
  /** Runs one step at a moment of the past. Steps must come in the order of time. */
  const at = <T,>(msAgo: number, step: () => Promise<T>) => seedClock.run(new Date(now - msAgo), step);
  const DAY = 86400_000, HOUR = 3600_000;
  // Last night, counted back from the most recent 07:00.
  const seven = new Date(now); seven.setHours(7, 0, 0, 0); if (seven.getTime() > now) seven.setDate(seven.getDate() - 1);
  const night = (h: number, min: number) => now - (seven.getTime() - ((7 - h + (h > 12 ? 24 : 0)) * HOUR - min * 60_000));
  /** A file of the company's, hung on what it belongs to. Left out where this server has no file storage. */
  const file = (who: Ctx, name: string, mime: string, body: string | Uint8Array, refs: Ref[], origin: "agent" | "upload" = "agent") =>
    storageAvailable() ? fileStore(who, { name, mime, bytes: typeof body === "string" ? new TextEncoder().encode(body) : body, origin, refs }) : null;
  const text = (who: Ctx, f: { name: string; text: string }, refs: Ref[], origin?: "agent" | "upload") => file(who, f.name, f.name.endsWith(".csv") ? "text/csv" : "text/markdown", f.text, refs, origin);
  /** A document the team wrote while working: a table when it came as CSV, otherwise a text. */
  const doc = (who: Ctx, f: { name: string; title: string; text: string }, refs: Ref[]) => documentCreate(who, { title: f.title, ...(f.name.endsWith(".csv") ? { csv: f.text } : { text: f.text }), about: refs });
  /** The keys of the customer journey's stages, in order, once its co-founder has set them up. */
  let stageKeys: string[] = [];

  await at(30 * DAY, async () => {
    await setMandate(owner, m.mandate);
    await setupOperations(owner);
    await contractAddTemplates(owner, ["order", "stock", "customer", "purchase_order", "payment", "campaign", "experiment"]);
    // A member for the customer journey's work beside the four of daily operations, and the accounts the team works with.
    await roleSave(owner, { key: "marketing", name: m.marketing.name, description: m.marketing.description, skillKeys: ["map_journey", "run_project"] });
    for (const a of m.accounts) await accountSave(owner, a);
    await ruleAddForSkills(owner);
    // What Mara wrote down in the first days: how the roastery talks, ships, takes things back and buys its green coffee.
    await docAddTemplates(owner, Object.keys(m.knowledge));
    for (const [key, body] of Object.entries(m.knowledge)) {
      const [entry] = await (await getDb()).select().from(s.docs).where(and(eq(s.docs.workspaceId, workspaceId), eq(s.docs.templateKey, key)));
      await docWrite(owner, { id: entry.id, title: entry.title, body });
    }
    // Its first days are behind it: the papers its co-founder wrote then, each after Mara's yes.
    for (const [key, body] of Object.entries(m.papers)) {
      // A paper a skill brought along as questions is there already; it is written all the same.
      await docAddTemplates(owner, [key]);
      const [paper] = await (await getDb()).select().from(s.docs).where(and(eq(s.docs.workspaceId, workspaceId), eq(s.docs.templateKey, key)));
      await docWrite(shipping, { id: paper.id, title: paper.title, body });
    }
    await sourceCreate(owner, "shopify", "shopify");
    await sourceCreate(owner, "paypal", "paypal");
    // Every app is on, so someone looking around can open them.
    for (const app of APPS) await appSetEnabled(owner, app.key, true);
    // Roasted coffee in bags, the grinders it sells beside it, and the green coffee (in kg) it is roasted from.
    await recordUpsert(purchasing, "stock", "KB-1", { sku: "KB-1", title: m.articles[0], quantity: 140, reorderPoint: 40 });
    await recordUpsert(purchasing, "stock", "KM-1", { sku: "KM-1", title: m.articles[1], quantity: 38, reorderPoint: 10 });
    await recordUpsert(purchasing, "stock", "RK-BR", { sku: "RK-BR", title: m.articles[2], quantity: 620, reorderPoint: 150 });
    // A product shot of each article it sells, on its stock.
    await file(owner, m.files.beans, "image/png", demoPictures.beans(), [{ kind: "stock", key: "KB-1" }], "upload");
    await file(owner, m.files.grinder, "image/png", demoPictures.grinder(), [{ kind: "stock", key: "KM-1" }], "upload");
    // The figures Mara wants on her desk, two of them with a target.
    await kpiAddTemplates(owner, ["revenue_per_day"]);
    await kpiSetTarget(owner, "open_orders", 12);
    await kpiSetTarget(owner, "ship_within_24h", 95);
    await kpiSetTarget(owner, "support_response_hours", 4);
    for (const key of ["revenue_per_day", "open_orders", "ship_within_24h", "support_response_hours", "return_rate", "unmatched_payments"]) await kpiSetDesk(owner, key, true);
    // Mara set the budgets in the first days, so small things do not each need her yes.
    const rules = await ruleList(workspaceId);
    for (const [key, value] of [["spend_tools_month", 120], ["spend_other_month", 300], ["spend_reorders_month", 2500]] as const) {
      const rule = rules.find((r) => r.key === key);
      if (rule) await ruleSave(owner, { key, kind: "value", title: rule.title, value });
    }
    await budgetSet(owner, { budget: "total", limit: 3500 });
    // The customer's way its co-founder worked out with Mara from Jonas's story, and where revenue should stand
    // month by month: the plan, the worst and the best case, which Mara said yes to.
    const story = DEMO_STORIES.find((e) => e.key === "coffee")!;
    const say = (v: Record<Locale, string>) => v[shipping.locale ?? "en"];
    await journeySave(shipping, { name: msg(shipping).journeyDefaultName, template: "purchase", cast: { who: say(story.cast.who), look: say(story.cast.look), world: say(story.cast.world) } });
    for (const st of story.stages) await journeyStageSave(shipping, { name: say(st.name), scene: Object.fromEntries(Object.entries(st.scene).map(([k, v]) => [k, say(v)])), need: st.need && say(st.need), offer: st.offer && say(st.offer), signal: st.signal && say(st.signal), signalStrength: st.strength, holdsBack: st.holdsBack && say(st.holdsBack), evidence: st.seen ? "seen" : "assumed", ...(st.kpi ? { kpi: st.kpi } : {}) });
    // Each stage has its picture, the one the example story was drawn with.
    for (const [i, st] of (await journeyList(workspaceId)).entries()) {
      const name = demoPictureFile(story.key, i + 1, shipping.locale ?? "en");
      if (name) await file(shipping, `${st.key}.${name.split(".").pop()}`, mimeOf(name) ?? "image/webp", new Uint8Array(await readFile(join(process.cwd(), "public", "demo-stories", name))), [{ kind: "stage", key: st.key }]);
    }
    // Mara looked at every scene, said it fits, and looked over the whole story once it was told.
    for (const st of await journeyList(workspaceId)) await journeyConfirm(owner, st.key);
    await journeyReview(owner, undefined, true);
    const first = new Date(now).toISOString().slice(0, 7);
    // Counted from the first of the month: the 31st of a month without one would fall into the next.
    const last = new Date(new Date(now).setUTCMonth(new Date(now).getUTCMonth() + 11, 1)).toISOString().slice(0, 7);
    for (const [scenario, start, end] of [["worst", 520, 650], ["base", 650, 900], ["best", 720, 1150]] as const) await kpiTargetsSet(owner, kpiRamp({ kpi: "revenue_per_day", scenario, from: first, to: last, start, end }));
    // Every stage measured by the figure of its step into the next, the way its co-founder set them up with Mara,
    // and further figures where a stage needs them.
    for (const [key, f] of Object.entries(m.journey.figures)) await kpiUpsert(shipping, { key, name: f.name, ...(f.unit ? { unit: f.unit } : {}), direction: "up" });
    await kpiAddTemplates(owner, ["orders_per_day", "average_rating"]);
    for (const [key, target] of [["search_impressions", 900], ["bakery_bags", 20], ["guide_visits", 150], ["ai_referrals", 80], ["ai_mentions", 7], ["profile_visits", 40], ["shop_visitors", 45], ["review_rate", 25], ["referral_cards", 10], ["repeat_rate", 30], ["subscriptions", 120], ["return_rate", 3]] as const) await kpiSetTarget(owner, key, target);
    stageKeys = (await journeyList(workspaceId)).map((st) => st.key);
    // One figure per stage, in the order of Jonas's story, with what else is watched there. Where a stage shows no
    // signal of its own (he does not know us yet), the figure is whether we are there when it happens.
    const figures: [string, string[]][] = [
      ["search_impressions", []], // It doesn't taste right: our guides shown when someone searches about bitter coffee
      ["bakery_bags", []], // The usual way: our coffee where he already buys
      ["guide_visits", ["newsletter_subscribers"]], // A new machine?: the guide "Is it the machine?" read instead
      ["ai_referrals", []], // He asks the AI: visits that come from AI chats
      ["ai_mentions", []], // Is there one nearby?: named in AI answers to our customers' typical questions
      ["profile_visits", ["average_rating"]], // He looks at us: the website and the map profile opened
      ["revenue_per_day", ["orders_per_day", "shop_visitors"]], // In the roastery: he buys
      ["review_rate", ["return_rate"]], // The first cup: a message or a review
      ["referral_cards", []], // He tells everyone: friends who come with his card
      ["repeat_rate", ["subscriptions"]], // A regular: orders again online or subscribes
    ];
    for (const [i, [kpi, kpis]] of figures.entries()) await journeyStageSave(shipping, { key: stageKeys[i], kpi, kpis });
    // Each stage's figure on its path to the twelve months' goal (30 % who order again), as Mara said yes to.
    const paths: [string, [number, number], [number, number], [number, number]][] = [
      ["search_impressions", [380, 700], [420, 900], [460, 1200]],
      ["bakery_bags", [8, 25], [12, 40], [15, 60]],
      ["guide_visits", [120, 250], [150, 400], [170, 550]],
      ["ai_referrals", [45, 100], [55, 150], [60, 200]],
      ["ai_mentions", [2, 5], [3, 7], [4, 9]],
      ["profile_visits", [32, 60], [38, 90], [42, 120]],
      ["review_rate", [20, 28], [24, 35], [26, 40]],
      ["referral_cards", [5, 15], [7, 25], [8, 35]],
      ["repeat_rate", [18, 24], [20, 30], [21, 36]],
    ];
    for (const [kpi, worst, base, best] of paths) for (const [scenario, [start, end]] of [["worst", worst], ["base", base], ["best", best]] as const) await kpiTargetsSet(owner, kpiRamp({ kpi, scenario, from: first, to: last, start, end }));
  });
  // Money that went out or is planned, saved on the day it happened, in its category.
  const spend = (who: Ctx, category: string, slug: string, what: string, amount: number, status: string, more: Record<string, unknown> = {}) => {
    const day = clock().toISOString().slice(0, 10);
    return recordUpsert(who, "expense", `${category}:${day}-${slug}`, { category, what, amount, currency: "EUR", month: day.slice(0, 7), day, status, ...more });
  };
  // Work with a beginning and an end: one finished this week, three under way, and what comes next on the stages furthest behind.
  const dayIn = (days: number) => new Date(now + days * DAY).toISOString().slice(0, 10);
  const plan = (p: (typeof m.projects)[number], due: number, stepDays: number[], on: { stage?: string; kpi?: string; kpiTarget?: number } = {}, who = purchasing) => projectSave(who, { title: p.title, goal: p.goal, due: dayIn(due), steps: p.steps.map((title, i) => ({ title, due: dayIn(stepDays[i] ?? due) })), ...on });
  type Planned = Awaited<ReturnType<typeof plan>>;
  let boxes!: Planned, season!: Planned, card!: Planned, blog!: Planned;
  /**
   * What the journey's figures stood at on a day of the month: rising where work began (the guides, the end of
   * every guide), flat where it has not (the map, the cards, ordering again).
   */
  const journeyDay = async (d: number, when: Date) => {
    const r1 = (v: number) => Math.round(v * 10) / 10;
    await kpiRecord(marketing, "guide_visits", Math.round(58 + (29 - d) * 2.6 + ((d * 13) % 15) + (d <= 14 ? 22 : 0)), when);
    await kpiRecord(marketing, "search_impressions", Math.round(310 + (29 - d) * 4 + ((d * 17) % 40)), when);
    await kpiRecord(marketing, "profile_visits", Math.round(26 + (29 - d) * 0.15 + ((d * 11) % 7)), when);
    await kpiRecord(support, "shop_visitors", 38 + ((d * 5) % 9), when);
    await kpiRecord(books, "orders_per_day", Math.round((410 + (29 - d) * 9 + ((d * 37) % 60)) / 21), when);
    // The figures of daily operations that came with the skills: a hanging order now and then, nothing sold out, stock that lasts.
    await kpiRecord(shipping, "backlog_older_48h", d % 6 === 0 ? 1 : 0, when);
    await kpiRecord(purchasing, "out_of_stock_skus", 0, when);
    await kpiRecord(purchasing, "days_of_inventory", Math.round(24 - (29 - d) * 0.4), when);
    if (d % 7 === 1) {
      await kpiRecord(marketing, "newsletter_subscribers", 1180 + (29 - d) * 9, when);
      await kpiRecord(support, "review_rate", r1(19 + (29 - d) * 0.15), when);
      await kpiRecord(support, "average_rating", r1(4.6 + ((d * 3) % 3) * 0.1), when);
      await kpiRecord(marketing, "referral_cards", 4 + ((d * 5) % 3), when);
      // The bakery's shelf since the experiment began, the visits from AI chats, and how often the chats name us.
      await kpiRecord(purchasing, "bakery_bags", d > 12 ? 0 : d > 5 ? 9 : 14, when);
      await kpiRecord(marketing, "ai_referrals", 30 + (29 - d) + (d <= 8 ? 6 : 0), when);
      await kpiRecord(marketing, "ai_mentions", d > 14 ? 2 : 3, when);
      await kpiRecord(books, "repeat_rate", r1(15.5 + ((d * 3) % 4) * 0.3), when);
      await kpiRecord(books, "subscriptions", 68 + Math.round((29 - d) / 2), when);
    }
  };
  for (let d = 29; d >= 1; d--) {
    await at(d * DAY, async () => {
      await journeyDay(d, new Date(now - d * DAY));
      await kpiRecord(shipping, "open_orders", 9 + ((d * 7) % 6), new Date(now - d * DAY));
      await kpiRecord(shipping, "ship_within_24h", 91 + ((d * 5) % 8), new Date(now - d * DAY));
      await kpiRecord(books, "revenue_per_day", 410 + (29 - d) * 9 + ((d * 37) % 60), new Date(now - d * DAY));
      await kpiRecord(support, "support_response_hours", Math.round((5.2 - (29 - d) * 0.07 + ((d * 3) % 5) * 0.1) * 10) / 10, new Date(now - d * DAY));
      await kpiRecord(support, "return_rate", Math.round((4.6 - (29 - d) * 0.04 + ((d * 2) % 3) * 0.1) * 10) / 10, new Date(now - d * DAY));
      await kpiRecord(books, "unmatched_payments", 2 + Math.round(d / 10) + (d % 9 > 5 ? 1 : 0), new Date(now - d * DAY));
      // The projects begin and move on the days it happened.
      // Two finished before, so the desk has more than one to look back on.
      if (d === 29) {
        const heavy = await plan(m.projects[6], -24, [-28, -26, -24]);
        for (const st of heavy.steps) await projectStep(shipping, heavy.id, st.id, "done");
        await projectClose(shipping, heavy.id, "done", m.projects[6].result);
      }
      if (d === 18) {
        const form = await plan(m.projects[7], -16, [-17, -17, -16]);
        for (const st of form.steps) await projectStep(support, form.id, st.id, "done");
        await projectClose(support, form.id, "done", m.projects[7].result);
      }
      if (d === 21) boxes = await plan(m.projects[0], -2, [-19, -14, -8, -2]);
      // The gift sets sell where Jonas bought: in the roastery, and online.
      if (d === 12) season = await plan(m.projects[1], 9, [-10, -7, -4, -1, 2, 5, 9], { stage: stageKeys[6], kpi: "revenue_per_day", kpiTarget: 900 });
      // The brewing card, for the first cup at home that must not taste bitter again.
      if (d === 9) card = await plan(m.projects[2], 20, [-6, -1, 3, 8, 14, 20], { stage: stageKeys[7], kpi: "return_rate", kpiTarget: 3 });
      // The blog, for those who still wonder why their coffee tastes bitter: begun two weeks ago, half written.
      if (d === 16) blog = await plan(m.projects[8], 12, [-14, -9, -3, 5, 12], { stage: stageKeys[2], kpi: "guide_visits", kpiTarget: 150 }, marketing);
      if (d === 14) await projectStep(marketing, blog.id, blog.steps[0].id, "done");
      if (d === 9) await projectStep(marketing, blog.id, blog.steps[1].id, "done");
      if (d === 3) await projectStep(marketing, blog.id, blog.steps[2].id, "done");
      // What works on the stages besides projects: ads for the guides and for the tasting nearby, the gift newsletter, three experiments.
      if (d === 12) await recordUpsert(marketing, "campaign", `ads:${dayIn(0)}-guides`, { kind: "ads", status: "running", subject: m.journey.adsSubject, channel: "instagram", start: dayIn(0), clicks: 0, stage: stageKeys[0] });
      if (d === 2) await recordUpsert(marketing, "campaign", `ads:${dayIn(10)}-guides`, { kind: "ads", status: "running", subject: m.journey.adsSubject, channel: "instagram", start: dayIn(10), clicks: 412, stage: stageKeys[0] });
      if (d === 6) await recordUpsert(marketing, "campaign", `ads:${dayIn(0)}-tasting`, { kind: "ads", status: "running", subject: m.journey.localSubject, channel: "instagram", audience: "5 km", start: dayIn(0), clicks: 96, stage: stageKeys[4] });
      if (d === 5) await recordUpsert(marketing, "campaign", `newsletter:${dayIn(0).slice(0, 7)}-gifts`, { kind: "newsletter", status: "approved", subject: m.journey.newsletterSubject, channel: "newsletter", month: dayIn(0).slice(0, 7), start: dayIn(9), recipients: 1340, project: season.id, stage: stageKeys[6] });
      if (d === 12) await recordUpsert(purchasing, "experiment", `bakery:${dayIn(0)}`, { idea: m.journey.bakery.idea, measure: m.journey.bakery.measure, start: dayIn(0), end: dayIn(42), status: "running", stage: stageKeys[1] });
      if (d === 8) await recordUpsert(marketing, "experiment", `ai-answers:${dayIn(0)}`, { idea: m.journey.aiAnswers.idea, measure: m.journey.aiAnswers.measure, start: dayIn(0), end: dayIn(42), status: "running", stage: stageKeys[3] });
      if (d === 4) await recordUpsert(support, "experiment", `reorder-code:${dayIn(0)}`, { idea: m.journey.reorder.idea, measure: m.journey.reorder.measure, start: dayIn(0), end: dayIn(60), status: "running", stage: stageKeys[9] });
      // Mara's calendar of fixed dates, and the gift season's own days, which its co-founder put in a calendar of the project.
      if (d === 20) {
        const c = m.calendars;
        const cal = await calendarSave(owner, { name: c.company.name, description: c.company.description });
        const monday = dayIn(-((new Date(now).getDay() + 6) % 7) - 14);
        await calendarEntrySave(owner, { calendar: cal.key, title: c.call, date: monday, time: "09:30", endTime: "10:00", repeat: "weekly" });
        await calendarEntrySave(owner, { calendar: cal.key, title: c.tasting, date: dayIn(-((new Date(now).getDay() + 6) % 7) - 9), time: "10:00", endTime: "13:00", repeat: "weekly" });
        await calendarEntrySave(owner, { calendar: cal.key, title: c.stocktaking, date: dayIn(-20), repeat: "monthly", day: "last" });
        await calendarEntrySave(owner, { calendar: cal.key, title: c.fair, date: dayIn(12), endDate: dayIn(14), place: c.fairPlace });
      }
      if (d === 12) {
        const c = m.calendars;
        const cal = await calendarSave(purchasing, { name: c.season.name, projectId: season.id });
        await calendarEntrySave(purchasing, { calendar: cal.key, title: c.banner, date: dayIn(2), project: season.id });
        await calendarEntrySave(purchasing, { calendar: cal.key, title: c.newsletter, date: dayIn(4), time: "10:00", project: season.id });
      }
      if (d === 25) {
        await spend(support, "tools", "newsletter", m.expenses.newsletter, 29, "spent", { vendor: m.expenses.newsletterVendor, recurring: true });
        await text(owner, m.files.invoice, [{ kind: "expense", key: `tools:${clock().toISOString().slice(0, 10)}-newsletter` }], "upload");
      }
      if (d === 11) await projectSetBudget(owner, season.id, 600);
      if (d === 8) await spend(purchasing, "other", "inserts", m.expenses.inserts, 180, "spent", { project: season.id });
      if (d === 6) await spend(support, "refunds", "1031", m.expenses.refundA, 34.9, "spent", { about: "shopify:1031" });
      if (d === 3) await spend(support, "refunds", "1036", m.expenses.refundB, 18.5, "spent", { about: "shopify:1036" });
      if (d === 1) await spend(shipping, "tools", "labels", m.expenses.labels, 49, "planned");
      if (d === 19) await projectStep(purchasing, boxes.id, boxes.steps[0].id, "done");
      if (d === 14) {
        await doc(purchasing, m.files.boxes, [{ kind: "project", key: boxes.id }]);
        await projectStep(purchasing, boxes.id, boxes.steps[1].id, "done");
      }
      if (d === 10) await projectStep(purchasing, season.id, season.steps[0].id, "done");
      if (d === 8) await projectStep(purchasing, boxes.id, boxes.steps[2].id, "done");
      if (d === 7) {
        // The campaign's material: the photographed sets and the banner as files, the newsletter's draft as a document.
        for (const [i, name] of m.files.gifts.entries()) await file(purchasing, name, "image/png", demoPictures.giftSet((i + 1) as 1 | 2 | 3), [{ kind: "project", key: season.id }]);
        await file(purchasing, m.files.banner, "image/png", demoPictures.banner(), [{ kind: "project", key: season.id }]);
        await doc(purchasing, m.files.newsletter, [{ kind: "project", key: season.id }]);
        await projectStep(purchasing, season.id, season.steps[1].id, "done");
      }
      if (d === 6) await projectStep(support, card.id, card.steps[0].id, "done");
      if (d === 4) await projectStep(purchasing, season.id, season.steps[2].id, "done");
      if (d === 2) {
        await projectStep(purchasing, boxes.id, boxes.steps[3].id, "done");
        await projectClose(purchasing, boxes.id, "done", m.projects[0].result);
      }
      if (d === 1) {
        await projectStep(purchasing, season.id, season.steps[3].id, "done");
        await doc(support, m.files.guide, [{ kind: "project", key: card.id }]);
        await projectStep(support, card.id, card.steps[1].id, "done");
        // What comes next: the second importer, and the stages furthest behind their paths (ordering again, the cards
        // friends bring, being named by the AI chats, the website and map), then the labels.
        await plan(m.projects[3], 30, [8, 14, 22, 30]);
        await plan(m.projects[4], 45, [15, 25, 35, 45], { stage: stageKeys[9], kpi: "repeat_rate", kpiTarget: 25 }, marketing);
        await plan(m.projects[10], 40, [7, 14, 21, 40], { stage: stageKeys[8], kpi: "referral_cards", kpiTarget: 15 }, marketing);
        await plan(m.projects[11], 50, [5, 30, 40, 50], { stage: stageKeys[4], kpi: "ai_mentions", kpiTarget: 5 }, marketing);
        await plan(m.projects[9], 35, [10, 20, 35], { stage: stageKeys[5], kpi: "profile_visits", kpiTarget: 60 }, marketing);
        await plan(m.projects[5], 40, [22, 30, 40]);
      }
    });
  }
  // Two or three bags of the house blend, or a grinder; the total is what the lines add up to.
  const line = (n: number) => (n % 3 ? { sku: "KB-1", title: m.articles[0], quantity: 1 + (n % 3), unitPrice: 8.9 } : { sku: "KM-1", title: m.articles[1], quantity: 1, unitPrice: 39 });
  const total = (n: number) => Math.round(line(n).quantity * line(n).unitPrice * 100) / 100;
  const order = (n: number, name: string, status: string, address = "Hauptstr. 1, 86150 Augsburg") => ({ source: "shopify", orderedAt: new Date(now - DAY).toISOString().slice(0, 10), status, customer: { name, email: `${name.split(" ")[0].toLowerCase()}@example.com` }, shippingAddress: address, lines: [line(n)], total: total(n), currency: "EUR" });
  await at(3 * DAY, async () => {
    const task = await itemCreate(owner, { direction: "to_agent", kind: "task", title: m.oldTask });
    await itemResolve(shipping, task.id, "done", m.oldTaskDone);
    // Two things the human already decided, so the list of what needed them is not empty of a past.
    const refund = await itemCreate(support, { direction: "to_human", kind: "approval", title: m.closedApproval.title, body: m.closedApproval.body });
    await file(support, m.files.damage, "image/png", demoPictures.damage(), [{ kind: "item", key: refund.id }]);
    await itemResolve(owner, refund.id, "done", m.closedApproval.answer);
    const carrier = await itemCreate(shipping, { direction: "to_human", kind: "request", title: m.closedRequest.title, body: m.closedRequest.body });
    await itemResolve(owner, carrier.id, "done", m.closedRequest.answer);
  });
  await at(night(22, 14), async () => {
    // Each of last night's buyers is a customer of their own, so an order leads to who placed it and back.
    for (const [i, name] of m.customers.entries()) {
      const email = `${name.split(" ")[0].toLowerCase()}@example.com`;
      await recordUpsert(support, "customer", email, { name, email, shippingAddress: i === 3 ? "Lindenweg, 80331 München" : "Hauptstr. 1, 86150 Augsburg" });
    }
    // The night's orders arrive through the shop's door in the shape of an order; the shipping agent moves on all but the one without a house number.
    for (const [i, name] of m.customers.entries()) await sourceDeliver(shop, "shopify", "order", `shopify:${1041 + i}`, order(i + 1, name, "open", i === 3 ? "Lindenweg, 80331 München" : undefined), `shopify-order-${1041 + i}`);
    for (const [i, name] of m.customers.entries()) if (i !== 3) await recordUpsert(shipping, "order", `shopify:${1041 + i}`, order(i + 1, name, "picking"));
    await journalWriteChecked(shipping, "action", m.night[0], { checked: m.customers.length }, { type: "order.checked", refs: [{ kind: "order", key: "shopify:1044" }] });
  });
  await at(night(23, 2), () => journalWriteChecked(support, "action", m.night[1], {}, { type: "customer.answered", refs: [{ kind: "order", key: "shopify:1038" }] }));
  await at(night(1, 30), async () => {
    // The green coffee the house blend is roasted from runs low before the next roasting days.
    await recordUpsert(purchasing, "stock", "RK-BR", { sku: "RK-BR", title: m.articles[2], quantity: 96, reorderPoint: 150 });
    await recordUpsert(purchasing, "purchase_order", "PO-0027", { supplier: m.supplier, status: "draft", lines: [{ sku: "RK-BR", title: m.articles[2], quantity: 120, unitPrice: 7.4 }], total: 888, currency: "EUR" });
    await spend(purchasing, "reorders", "PO-0027", m.expenses.greenCoffee, 888, "planned", { vendor: m.supplier, about: "PO-0027" });
    const approval = await itemCreate(purchasing, { direction: "to_human", kind: "approval", title: m.approval.title, body: m.approval.body, refs: [{ kind: "purchase_order", key: "PO-0027" }, { kind: "sku", key: "RK-BR" }] });
    // The supplier's offer goes with the question, so the yes is given with it in view.
    await file(purchasing, m.files.offer.name, "text/plain", m.files.offer.text, [{ kind: "purchase_order", key: "PO-0027" }, { kind: "item", key: approval.id }]);
  });
  await at(night(5, 30), async () => {
    // PayPal reports the night's payments: four belong to orders, two to nothing the books know.
    for (const [i, c] of [0, 1, 2, 4].entries()) await sourceDeliver(paypal, "paypal", "payment", `paypal:${7301 + i}`, { direction: "in", amount: total(c + 1), currency: "EUR", receivedAt: new Date(now - DAY / 4).toISOString(), payer: m.customers[c], order: `shopify:${1041 + c}` }, `paypal-${7301 + i}`);
    await sourceDeliver(paypal, "paypal", "payment", "paypal:7305", { direction: "in", amount: 48.8, currency: "EUR", receivedAt: new Date(now - DAY / 4).toISOString(), payer: "A. Demir" }, "paypal-7305");
    await sourceDeliver(paypal, "paypal", "payment", "paypal:7306", { direction: "in", amount: 19.6, currency: "EUR", receivedAt: new Date(now - DAY / 4).toISOString() }, "paypal-7306");
  });
  await at(night(5, 45), async () => {
    await journalWriteChecked(books, "action", m.night[2], { matched: 31, open: 2 }, { type: "payment.matched" });
    await itemCreate(books, { direction: "to_human", kind: "request", title: m.request.title, body: m.request.body });
  });
  await at(night(7, 0), async () => {
    await kpiRecord(shipping, "open_orders", 14, new Date(seven));
    await kpiRecord(shipping, "ship_within_24h", 96, new Date(seven));
    await kpiRecord(books, "revenue_per_day", 742, new Date(seven));
    await kpiRecord(support, "support_response_hours", 3.1, new Date(seven));
    await kpiRecord(support, "return_rate", 3.4, new Date(seven));
    await kpiRecord(books, "unmatched_payments", 2, new Date(seven));
    await journeyDay(1, new Date(seven));
  });
  const asked = Math.max(0, Math.min(night(7, 0) - 60_000, 20 * 60_000));
  // The timetable's runs of the last day, reported, so nothing stands as left undone; the latest one, if it was
  // due within the hour, is still at work. Reported now, after the night, so the steps stay in the order of time.
  await at(asked + 30_000, async () => {
    const plans = (await scheduleList(workspaceId)).filter((p) => p.active && p.skillKey && m.runs[p.skillKey]);
    const by: Record<string, Ctx> = { check_reorder_points: purchasing, reconcile_stock: purchasing, chase_stuck_orders: shipping, match_payments: books, daily_report: books, month_end_close: books };
    // The last day's runs, and the week's own reviews whenever they fell in the last seven days.
    const weekly = new Set(["weekly_review", "challenge_week"]);
    const skillOf = (o: { scheduleId: string }) => plans.find((p) => p.id === o.scheduleId)?.skillKey ?? "";
    const due = (await scheduleOccurrences(workspaceId, new Date(now - 7 * DAY), new Date(now), { now: new Date(now) })).filter((o) => !o.run && plans.some((p) => p.id === o.scheduleId) && (o.dueAt.getTime() > now - DAY || weekly.has(skillOf(o))));
    const last = due.at(-1);
    // A member the story sits at a task this morning is at that task, not in a run, whatever the hour the demo is built.
    const sitting = new Set(m.atWork.filter((w) => w.working).map((w) => w.by));
    // The team page puts a run with the member its plan belongs to, so that is the one checked, beside the one running it.
    const working = last && last.dueAt.getTime() > now - HOUR && !sitting.has(last.roleKey ?? "") && !sitting.has((by[skillOf(last)] ?? shipping).roleKey ?? "") ? last : undefined;
    for (const o of due) {
      const p = plans.find((x) => x.id === o.scheduleId)!;
      const who = by[p.skillKey!] ?? shipping;
      const run = await runStart(who, p.id, o.dueAt);
      if (o === working) continue;
      await runFinish(who, run.runId, "done", m.runs[p.skillKey!].summary, { notable: "none", figures: m.runs[p.skillKey!].figures });
    }
  });
  let asking = "";
  await at(asked, async () => {
    asking = (await itemCreate(owner, { direction: "to_agent", kind: "task", title: m.task })).id;
    // The access Mara made for her co-founder on the first day, and the mornings it came in through it for its briefing.
    const access = await resolveAgentToken(await createAgentToken(owner, m.accessName));
    if (access) for (const d of [5, 4, 3, 2, 1]) await agentAt(access, "briefing", new Date(seven.getTime() - d * DAY));
    if (access) await agentAt(access, "briefing", new Date(seven));
    // What Mara asked for the stage furthest from its target: first buyers who order again.
    await journeyTask(owner, stageKeys[9], m.journey.task);
  });
  const team: Record<string, Ctx> = { shipping, support, purchasing, bookkeeping: books, marketing };
  await at(asked / 2, () => demoAtWork(owner, (key) => team[key] ?? owner, m.atWork, { workspaceId, actor: "agent:Co-Founder", locale }, asking));
}

/**
 * The team at work this morning in a demo company: each task given by the founder or by another member (who then
 * waits on it), and noted as worked on now by whoever has it where the story says so; so the office shows who sits
 * at what and who waits on whom. Played last, through the ordinary functions.
 */
async function demoAtWork(owner: Ctx, member: (key: string) => Ctx, list: DemoAtWork<string>[], cofounder: Ctx, asked: string) {
  for (const w of list) {
    const task = await taskGive(w.from ? member(w.from) : owner, { to: w.by, title: w.title, next: w.next });
    if (w.working) await taskNote(member(w.by), task.id, { note: w.next, working: true });
  }
  // The co-founder sits at what the founder asked of it this morning.
  if (asked) await taskNote(cofounder, asked, { note: (await itemGet(cofounder.workspaceId, asked))!.title, working: true });
}

/**
 * A month of one of the other examples (`demo-companies.ts`), built like the coffee roastery: through the first day's
 * own step (`hire`) and then, day by day in the order of time, through the ordinary functions, so the journal,
 * the state and the figures agree. The company's data says what happened on which day; this only plays it.
 */
/**
 * A guest of a demo company: the founder invites them into the room on a contact, and their AI comes through the
 * invitation's address and is approved as any invited access (`invitationAccept`, `oauthExchange`). The application
 * it comes from is one known client per name, so rebuilding a sandbox registers no new one.
 */
async function demoGuest(owner: Ctx, contact: string, g: { name: string; email: string; app: "Claude" | "ChatGPT" }) {
  const redirectUri = DEMO_GUEST_APPS[g.app];
  const db = await getDb();
  const [known] = await db.select().from(s.oauthClients).where(and(eq(s.oauthClients.name, g.app), sql`${s.oauthClients.redirectUris} = ${JSON.stringify([redirectUri])}::jsonb`)).limit(1);
  const client = known ?? (await oauthClientRegister({ name: g.app, redirectUris: [redirectUri] }));
  const inv = await invitationCreate(owner, { email: g.email, name: g.name, contact });
  const verifier = randomBytes(32).toString("base64url");
  const code = await invitationAccept({ email: g.email, verified: true }, { code: inv.code, client, redirectUri, challenge: createHash("sha256").update(verifier).digest("base64url") });
  const tokens = await oauthExchange({ code, verifier, clientId: client.id, redirectUri });
  return (await resolveAgentToken(tokens.access_token))!;
}
const DEMO_GUEST_APPS = { Claude: "https://claude.ai/api/mcp/auth_callback", ChatGPT: "https://chatgpt.com/connector_platform_oauth_redirect" } as const;

async function demoSeedFrom(workspaceId: string, locale: Locale, c: DemoCompany) {
  const now = Date.now();
  const DAY = 86400_000, HOUR = 3600_000;
  const say = (v: Record<Locale, string>) => v[locale];
  const owner: Ctx = { workspaceId, actor: `human:${c.owner}`, locale };
  const team = inPack(ROLE_TEMPLATES, c.pack);
  // The work the founder handed over: all of it, unless the example says which.
  const roles = team.filter((r) => !r.always && (!c.hire.takes || c.hire.takes.includes(r.key)));
  // A member the company calls by a name of its own acts under that name.
  const member = Object.fromEntries(team.map((r) => [r.key, { workspaceId, actor: `agent:${c.team?.[r.key] ? say(c.team[r.key].name) : r.name[locale]}`, locale, roleKey: r.key } as Ctx]));
  const by = (key: string) => member[key] ?? owner;
  const at = <T,>(msAgo: number, step: () => Promise<T>) => seedClock.run(new Date(now - msAgo), step);
  const seven = new Date(now); seven.setHours(7, 0, 0, 0); if (seven.getTime() > now) seven.setDate(seven.getDate() - 1);
  /** A moment of last night: hours after noon belong to the evening before. */
  const night = (h: number, min: number) => now - (seven.getTime() - ((7 - h + (h > 12 ? 24 : 0)) * HOUR - min * 60_000));
  const dayIn = (days: number) => new Date(now + days * DAY).toISOString().slice(0, 10);
  const story = demoStory(c.key, c.stages)!;
  const docOf = async (key: string) => (await (await getDb()).select().from(s.docs).where(and(eq(s.docs.workspaceId, workspaceId), eq(s.docs.templateKey, key))))[0];
  let stageKeys: string[] = [];
  /** The last stage of each way in, where its figure is counted. */
  const doorKeys: string[] = [];
  /** What the runs of the company's own timetable entries report, by entry. */
  const ownRuns = new Map<string, { by: string; summary: string }>();

  await at(30 * DAY, async () => {
    // The first day, answered as the founder answered it.
    await hire(owner, { pack: c.pack, sells: say(c.hire.sells), choices: c.hire.choices, takes: roles.map((r) => r.key), systems: c.hire.systems, locale });
    await setMandate(owner, say(c.mandate));
    // The members the company calls by names of its own, with the same work.
    for (const role of await roleList(workspaceId)) {
      const own = c.team?.[role.key];
      if (own) await roleSave(owner, { key: role.key, name: say(own.name), description: say(own.description), skillKeys: role.skillKeys });
    }
    if (c.placed) for (const role of await roleList(workspaceId)) await roleSave(owner, { key: role.key, name: role.name, description: role.description, skillKeys: role.skillKeys, reportsTo: COFOUNDER_KEY });
    await contractAddTemplates(owner, c.contracts);
    for (const a of c.accounts) await accountSave(owner, { key: a.key, name: say(a.name), service: a.service, handle: a.handle, purpose: say(a.purpose), signIn: a.signIn, roleKeys: a.roleKeys });
    await ruleAddForSkills(owner);
    // The rules the founder wrote down in the first days, besides the library's.
    for (const r of c.rules ?? []) await ruleSave(owner, { kind: r.kind, title: say(r.title), text: say(r.text), ...(r.value !== undefined ? { value: r.value, unit: r.unit ? say(r.unit) : "" } : {}), skills: r.skills ?? [] });
    const library = await ruleList(workspaceId);
    for (const [key, value] of Object.entries(c.ruleValues ?? {})) {
      const rule = library.find((r) => r.key === key);
      if (rule) await ruleSave(owner, { key, kind: "value", title: rule.title, value });
    }
    for (const [key, body] of Object.entries(c.knowledge)) {
      await docAddTemplates(owner, [key]);
      const entry = await docOf(key);
      if (entry) await docWrite(owner, { id: entry.id, title: entry.title, body: say(body) });
    }
    // Its first days are behind it: the papers its co-founder wrote then, each after the founder's yes.
    const writer = by(roles[0].key);
    for (const [key, body] of Object.entries(c.papers)) {
      await docAddTemplates(owner, [key]);
      const paper = await docOf(key);
      if (paper) await docWrite(writer, { id: paper.id, title: paper.title, body: say(body) });
    }
    for (const src of c.sources) await sourceCreate(owner, src.name, src.provider);
    for (const app of APPS) await appSetEnabled(owner, app.key, true);
    for (const [budget, limit, name] of c.budgets) {
      const rule = await budgetSet(owner, { budget, limit });
      if (name) await ruleSave(owner, { key: rule.key, kind: "value", title: say(name), value: limit });
    }
    // The customer's way, worked out from the story the journey page shows, with each stage's picture; and the
    // second side's, where the business has one.
    const told = (st: ExampleStage, journey: string) => journeyStageSave(writer, { journey, name: say(st.name), scene: Object.fromEntries(Object.entries(st.scene).map(([k, v]) => [k, say(v)])), need: st.need && say(st.need), offer: st.offer && say(st.offer), signal: st.signal && say(st.signal), signalStrength: st.strength, holdsBack: st.holdsBack && say(st.holdsBack), evidence: st.seen ? "seen" : "assumed" });
    // The first day already began the journey with its customer; it is told in full, under its own name.
    const begun = (await journeysOf(workspaceId))[0];
    const main = await journeySave(writer, { ...(begun ? { key: begun.key } : {}), name: c.journeyName ? say(c.journeyName) : msg(writer).journeyDefaultName, template: c.hire.template, cast: { who: say(story.cast.who), look: say(story.cast.look), world: say(story.cast.world) } });
    for (const st of story.stages) await told(st, main.key);
    const keysOf = async (journey: string) => (await journeyList(workspaceId)).filter((st) => st.journeyKey === journey).sort((a, b) => a.position - b.position).map((st) => st.key);
    const mainKeys = await keysOf(main.key);
    for (const [i, key] of mainKeys.entries()) {
      const name = story.picture(i + 1, locale);
      if (name && storageAvailable()) await fileStore(writer, { name: `${key}.${name.split(".").pop()}`, mime: mimeOf(name) ?? "image/webp", bytes: new Uint8Array(await readFile(join(process.cwd(), "public", name))), origin: "agent", refs: [{ kind: "stage", key }] });
    }
    // The ways in the example tells, each leading into its stage of the main journey, with its pictures.
    for (const d of story.doors) {
      const door = await journeySave(writer, { name: say(d.name), template: "entry", cast: { who: say(d.cast.who), look: say(d.cast.look), world: say(d.cast.world) }, leadsInto: mainKeys[d.leadsInto] });
      for (const st of d.stages) await told(st, door.key);
      const keys = await keysOf(door.key);
      doorKeys.push(keys.at(-1)!);
      for (const [i, key] of keys.entries()) {
        const name = d.picture(i + 1, locale);
        if (name && storageAvailable()) await fileStore(writer, { name: `${key}.${name.split(".").pop()}`, mime: mimeOf(name) ?? "image/webp", bytes: new Uint8Array(await readFile(join(process.cwd(), "public", name))), origin: "agent", refs: [{ kind: "stage", key }] });
      }
    }
    const second = c.secondJourney;
    const other = second ? await journeySave(writer, { name: say(second.name), template: second.template, cast: { who: say(second.cast.who), look: say(second.cast.look), world: say(second.cast.world) } }) : null;
    if (second && other) for (const st of second.stages) await told(st, other.key);
    const otherKeys = other ? await keysOf(other.key) : [];
    for (const st of await journeyList(workspaceId)) await journeyConfirm(owner, st.key);
    await journeyReview(owner, main.key, true);
    for (const door of (await journeysOf(workspaceId)).filter((j) => j.leadsInto)) await journeyReview(owner, door.key, true);
    if (other) await journeyReview(owner, other.key, true);
    // Stages counted across both journeys, in order: a project names one by its place in this list.
    stageKeys = [...mainKeys, ...otherKeys];
    // The figures: one per stage, the library's it counts besides, their targets, the desk and the plan's path.
    const figures = [...c.stageFigures, ...(second?.stageFigures ?? [])];
    await kpiAddTemplates(owner, [...c.libraryKpis, ...figures.filter((f): f is string => typeof f === "string")]);
    for (const f of figures) if (typeof f !== "string") await kpiUpsert(writer, { key: f.key, name: say(f.name), ...(f.unit ? { unit: f.unit } : {}), direction: f.direction ?? "up" });
    for (const f of figures) if (typeof f !== "string") await kpiSetTarget(owner, f.key, f.target);
    for (const [key, target] of Object.entries(c.targets)) await kpiSetTarget(owner, key, target);
    for (const key of c.desk) await kpiSetDesk(owner, key, true);
    for (const [i, f] of figures.entries()) if (stageKeys[i]) await journeyStageSave(writer, { key: stageKeys[i], kpi: typeof f === "string" ? f : f.key });
    // Each way in counts how many come through it, where they meet the company.
    for (const [i, f] of (c.doorFigures ?? []).entries()) {
      if (!doorKeys[i]) continue;
      await kpiUpsert(writer, { key: f.key, name: say(f.name), ...(f.unit ? { unit: f.unit } : {}), direction: f.direction ?? "up" });
      await kpiSetTarget(owner, f.key, f.target);
      await journeyStageSave(writer, { key: doorKeys[i], kpi: f.key });
    }
    const first = new Date(now).toISOString().slice(0, 7);
    // Counted from the first of the month: the 31st of a month without one would fall into the next.
    const last = new Date(new Date(now).setUTCMonth(new Date(now).getUTCMonth() + 11, 1)).toISOString().slice(0, 7);
    for (const scenario of ["worst", "base", "best"] as const) await kpiTargetsSet(owner, kpiRamp({ kpi: c.path.kpi, scenario, from: first, to: last, start: c.path[scenario][0], end: c.path[scenario][1] }));
    // What the company put on its timetable itself; its runs are reported with the others below.
    for (const e of c.timetable ?? []) {
      const entry = await scheduleSave(owner, { title: say(e.title), roleKey: e.by, recurrence: { freq: "daily", time: e.time } });
      if (e.summary) ownRuns.set(entry.id, { by: e.by, summary: say(e.summary) });
    }
    const cal = await calendarSave(owner, { name: say(c.calendar.name) });
    const weekday = dayIn(-((new Date(now).getDay() + 6) % 7) - 14);
    const [h, m] = c.calendar.weeklyTime.split(":").map(Number);
    const end = `${String(h + Math.floor((m + 30) / 60)).padStart(2, "0")}:${String((m + 30) % 60).padStart(2, "0")}`;
    await calendarEntrySave(owner, { calendar: cal.key, title: say(c.calendar.weekly), date: weekday, time: c.calendar.weeklyTime, endTime: end, repeat: "weekly" });
    await calendarEntrySave(owner, { calendar: cal.key, title: say(c.calendar.event), date: dayIn(c.calendar.eventIn), place: say(c.calendar.place) });
  });

  /** A figure on a day of the month: from where it stood a month ago towards where it stands now, with some noise. */
  const value = (f: DemoCompany["series"][number], d: number) => {
    const wave = d === 0 ? 0 : (((d * 37) % 7) - 3) / 3;
    const v = f.from + ((f.to - f.from) * (29 - d)) / 29 + (f.noise ?? 0) * wave;
    const k = 10 ** (f.digits ?? 0);
    return Math.max(0, Math.round(v * k) / k);
  };
  const projects: { id: string; steps: { id: string }[] }[] = [];
  /** A person an object names (`{ $contact: … }` in its data) is found in the address book by their email or made there, and the object keeps the key. */
  const contactOf = async (who: Ctx, v: DemoContact) => {
    const found = v.email ? (await contactFind(who.workspaceId, v.email, { limit: 1 }))[0] : undefined;
    return found?.key ?? (await contactSave(who, { name: v.name, ...(v.relation ? { relations: [v.relation] } : {}), ...(v.email ? { add: [{ kind: "email", value: v.email }] } : {}) })).key;
  };
  const save = async (r: DemoCompany["records"][number]) => {
    const who = by(r.by);
    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r.data)) data[k] = isObj(v) && isObj(v.$contact) ? await contactOf(who, v.$contact as DemoContact) : v;
    return recordUpsert(who, r.contract, r.key, data);
  };
  /** Money that went out or is planned, saved on the day it happened, in its category. */
  const spend = (e: DemoCompany["expenses"][number]) => {
    const day = clock().toISOString().slice(0, 10);
    return recordUpsert(by(e.by), "expense", `${e.category}:${day}-${e.slug}`, { category: e.category, what: say(e.what), amount: e.amount, currency: "EUR", month: day.slice(0, 7), day, status: e.status, ...(e.vendor ? { vendor: e.vendor } : {}), ...(e.recurring ? { recurring: true } : {}), ...(e.project !== undefined && projects[e.project] ? { project: projects[e.project].id } : {}) });
  };
  for (let d = 29; d >= 1; d--) {
    await at(d * DAY, async () => {
      for (const f of c.series) if (!f.weekly || d % 7 === 1) await kpiRecord(by(f.by), f.kpi, value(f, d), new Date(now - d * DAY));
      for (const r of c.records) if (r.daysAgo === d) await save(r);
      for (const [i, p] of c.projects.entries()) {
        if (p.begun === d) {
          const steps = p.steps.map((title, n) => ({ title: say(title), due: dayIn(Math.round(-p.begun + ((p.due + p.begun) * (n + 1)) / p.steps.length)) }));
          const made = await projectSave(by(p.by), { title: say(p.title), goal: say(p.goal), due: dayIn(p.due), steps, ...(p.stage !== undefined ? { stage: stageKeys[p.stage] } : {}), ...(p.kpi ? { kpi: p.kpi, kpiTarget: p.kpiTarget } : {}) });
          projects[i] = made;
          if (p.budget) await projectSetBudget(owner, made.id, p.budget);
        }
        const made = projects[i];
        if (!made) continue;
        for (const [n, day] of (p.done ?? []).entries()) if (day === d) await projectStep(by(p.by), made.id, made.steps[n].id, "done");
        if (p.result && Math.min(...(p.done ?? [d])) === d) await projectClose(by(p.by), made.id, "done", say(p.result));
      }
      for (const e of c.expenses) if (e.daysAgo === d) await spend(e);
      if (d === 4 && projects[c.document.project]) {
        const about = [{ kind: "project", key: projects[c.document.project].id }];
        await documentCreate(by(c.projects[c.document.project].by), { title: say(c.document.title), ...(c.document.csv ? { csv: c.document.csv } : { text: say(c.document.text!) }), about });
      }
    });
  }
  await at(3 * DAY, async () => {
    const task = await itemCreate(owner, { direction: "to_agent", kind: "task", title: say(c.oldTask.title) });
    await itemResolve(by(c.oldTask.by), task.id, "done", say(c.oldTask.done));
    // What the founder already decided, so the list of what needed them is not empty of a past.
    for (const it of c.closed) {
      const item = await itemCreate(by(it.by), { direction: "to_human", kind: it.kind, title: say(it.title), body: say(it.body), ...(it.refs ? { refs: it.refs } : {}) });
      await itemResolve(owner, item.id, "done", say(it.answer!));
    }
  });
  // What the team said in its room over the last days, and in the room of a project still open; one line the founder made a task.
  const cofounder: Ctx = { workspaceId, actor: "agent:Co-Founder", locale };
  const talker = (key: string) => (key === "founder" ? owner : key === "cofounder" ? cofounder : by(key));
  type Said = DemoTalk & { on: () => RoomOn; guest?: () => Ctx | undefined };
  const made: { room: string; guest?: Ctx }[] = [];
  const steps: (Said | { hoursAgo: number; make: number } | { hoursAgo: number; wall: () => Promise<void> })[] = [
    ...c.talk.team.map((l) => ({ ...l, on: () => ({ kind: "team" }) as RoomOn })),
    ...(projects[c.talk.project.project] ? c.talk.project.lines.map((l) => ({ ...l, on: () => ({ kind: "project", key: projects[c.talk.project.project].id }) as RoomOn })) : []),
    // The rooms the co-founder made besides: standing working groups for some of the team, and one on a contact with a guest from outside.
    ...c.talk.rooms.flatMap((r, n) => [{ hoursAgo: r.hoursAgo, make: n }, ...r.lines.map((l) => ({ ...l, on: () => ({ kind: "room", key: made[n].room }) as RoomOn, ...(l.by === "guest" ? { guest: () => made[n].guest } : {}) }))]),
    // Rooms of two: the first line of one of the two makes it; the other answers there.
    ...(c.talk.pairs ?? []).flatMap((p) => p.lines.map((l) => ({ ...l, on: () => ({ kind: "pair", key: p.with.find((k) => k !== l.by)! }) as RoomOn }))),
  ];
  // Each room's board and wall: the board kept as its keeper left it, lines, tasks, figures and a stage pinned, and a
  // document written for the room. Pinned by the co-founder, who is in every room.
  // Looked up without moving anyone's place in the room, so the founder still finds what is new.
  const looker: Ctx = { ...owner, readOnly: true };
  const roomOf = (n: number | "team" | "project") => async () => (n === "team" ? (await roomRead(looker, { on: { kind: "team" } })).room!.id : n === "project" ? (await roomRead(looker, { on: { kind: "project", key: projects[c.talk.project.project].id } })).room!.id : made[n].room);
  const walls: [DemoWall, () => Promise<string>][] = [[c.talk.teamWall, roomOf("team")], ...(projects[c.talk.project.project] ? [[c.talk.project.wall, roomOf("project")] as [DemoWall, () => Promise<string>]] : []), ...c.talk.rooms.map((r, n) => [r.wall, roomOf(n)] as [DemoWall, () => Promise<string>])];
  const headings = msg(owner).roomBoardText.split("\n").filter((h) => h.startsWith("## "));
  for (const [w, room] of walls) {
    if (w.document) steps.push({ hoursAgo: w.document.hoursAgo, wall: async () => {
      const id = await room();
      const doc = await documentCreate(talker(w.document!.by), { title: say(w.document!.title), text: say(w.document!.text), about: [{ kind: "room", key: id }] });
      await roomPin(talker(w.document!.by), id, { kind: "document", key: doc.id });
    } });
    steps.push({ hoursAgo: w.board.hoursAgo, wall: async () => {
      const id = await room();
      const keeper = talker(w.board.by);
      const board = await roomBoard(keeper, id);
      const text = headings.map((h, i) => [h, ...[w.board.agreed, w.board.open, w.board.next][i].map((p) => `- ${say(p)}`)].join("\n")).join("\n\n") + "\n";
      await documentEdit(keeper, board.id, { text });
      const { lines } = await roomRead(looker, { room: id }, { last: ROOM.readMax });
      for (const seq of w.lines ?? []) {
        await roomPin(cofounder, id, { kind: "line", key: String(seq) });
        const task = lines.find((l) => l.seq === seq)?.taskId;
        if (task) await roomPin(cofounder, id, { kind: "task", key: task });
      }
      for (const k of w.kpis ?? []) await roomPin(cofounder, id, { kind: "kpi", key: k });
      if (w.stage !== undefined) await roomPin(cofounder, id, { kind: "stage", key: stageKeys[w.stage] });
    } });
  }
  for (const l of steps.sort((a, b) => b.hoursAgo - a.hoursAgo)) {
    await at(l.hoursAgo * HOUR, async () => {
      if ("wall" in l) return l.wall();
      if ("make" in l) {
        const r = c.talk.rooms[l.make];
        const contact = r.contact ? ((await contactFind(workspaceId, r.contact.email, { limit: 1 }))[0] ?? (await contactSave(cofounder, { kind: "organization", name: r.contact.name, relations: [r.contact.relation], add: [{ kind: "email", value: r.contact.email }] }))) : null;
        const room = (await roomCreate(cofounder, { title: r.title ? say(r.title) : "", members: r.members, ...(contact ? { contact: contact.key } : {}) })).room;
        if (r.wakeAll) await roomSetWake(cofounder, { kind: "room", key: room }, "all");
        made[l.make] = { room, ...(r.guest && contact ? { guest: await demoGuest(owner, contact.key, r.guest) } : {}) };
        return;
      }
      const line = await roomPost(l.guest ? l.guest()! : talker(l.by), l.on(), say(l.text), { ...(l.reply ? { replyTo: l.reply } : {}), ...(l.wake ? { wake: l.wake } : {}) });
      if (l.task) await roomLineTask(owner, line.room, line.seq, { to: l.task });
    });
  }
  // Last night, in the order of time.
  for (const n of [...c.night].sort((a, b) => night(b.hour, b.minute) - night(a.hour, a.minute))) {
    await at(night(n.hour, n.minute), async () => {
      for (const r of n.records ?? []) await save(r);
      for (const dl of n.deliveries ?? []) await sourceDeliver({ workspaceId, actor: `source:${dl.source}`, locale }, dl.source, dl.contract, dl.key, dl.data, `${dl.source}-${dl.key}`);
      await journalWriteChecked(by(n.by), "action", say(n.text), {}, { type: n.type, ...(n.refs ? { refs: n.refs } : {}) });
    });
  }
  // The mailbox connected in the first days, with its mail up to this morning, and who sent what.
  if (c.mails) {
    const { account, threads, log } = c.mails;
    await at(night(6, 50), async () => {
      const box = await demoMailbox(owner, account);
      const us = { name: (await getWorkspace(workspaceId)).name, email: account };
      const mails = threads.flatMap((th) => th.mails.map((m, i) => {
        const them = { name: th.name, email: th.email }, [h, min] = m.time.split(":").map(Number);
        const date = new Date(seven.getTime() - m.daysAgo * DAY); date.setHours(h, min, 0, 0);
        return {
          id: `demo-${th.key}-${i + 1}`, thread: `demo-${th.key}`, by: m.by, date, from: m.by === "them" ? them : us, to: m.by === "them" ? us : them, newsletter: th.newsletter,
          subject: `${i ? "Re: " : ""}${say(th.subject)}`, text: say(m.text), ...(m.file ? { file: { name: m.file.name, text: say(m.file.text) } } : {}), read: th.read && i === th.mails.length - 1,
        };
      }));
      await demoMailArchive({ workspaceId, actor: "source:mailbox", locale }, account, box, mails);
      const sentBy = (key: string) => mails.filter((m) => m.by === key).map((m) => m.id);
      for (const [key, text] of Object.entries(log)) await journalWriteChecked(by(key), "action", say(text), {}, { type: "mail.answered", refs: sentBy(key).map((id) => ({ kind: "mail", key: id })) });
      if (sentBy("founder").length) await mailSentByFounder(owner, sentBy("founder"));
    });
  }
  await at(night(6, 55), async () => {
    for (const e of c.expenses) if (e.daysAgo === 0) await spend(e);
    for (const it of c.open) await itemCreate(by(it.by), { direction: "to_human", kind: it.kind, title: say(it.title), body: say(it.body), ...(it.refs ? { refs: it.refs } : {}) });
  });
  await at(night(7, 0), async () => {
    for (const f of c.series) await kpiRecord(by(f.by), f.kpi, value(f, 0), new Date(seven));
  });
  const asked = Math.max(0, Math.min(night(7, 0) - 60_000, 20 * 60_000));
  // The timetable's runs of the last day, reported; the latest one, if due within the hour, is still at work. An entry
  // of the company's own always has its last run reported, also when that is a day old or more: the one before the run
  // still at work, or when the demo is built at the very minute it is due.
  await at(asked + 30_000, async () => {
    const plans = (await scheduleList(workspaceId)).filter((p) => p.active && (ownRuns.has(p.id) || (p.skillKey && c.runs[p.skillKey])));
    // The last day's runs, and the week's own reviews whenever they fell in the last seven days.
    const weekly = new Set(["weekly_review", "challenge_week"]);
    const skillOf = (o: { scheduleId: string }) => plans.find((p) => p.id === o.scheduleId)?.skillKey ?? "";
    const week = (await scheduleOccurrences(workspaceId, new Date(now - 7 * DAY), new Date(now), { now: new Date(now) })).filter((o) => !o.run && plans.some((p) => p.id === o.scheduleId));
    const recent = week.filter((o) => o.dueAt.getTime() > now - DAY || weekly.has(skillOf(o)));
    const last = recent.at(-1);
    // A member the story sits at a task this morning is at that task, not in a run, whatever the hour the sandbox is built.
    const sitting = new Set((c.atWork ?? []).filter((w) => w.working).map((w) => w.by));
    const working = last && last.dueAt.getTime() > now - HOUR && !sitting.has(last.roleKey ?? "") && !sitting.has(ownRuns.get(last.scheduleId)?.by ?? c.runs[skillOf(last)]?.by) ? last : undefined;
    const lastOwn = new Set([...ownRuns.keys()].map((id) => week.findLast((o) => o.scheduleId === id && o !== working)));
    for (const o of week.filter((x) => recent.includes(x) || lastOwn.has(x))) {
      const p = plans.find((x) => x.id === o.scheduleId)!;
      const told = ownRuns.get(p.id);
      const r = told ? { by: told.by, summary: told.summary, figures: {} } : { ...c.runs[p.skillKey!], summary: say(c.runs[p.skillKey!].summary) };
      const run = await runStart(by(r.by), p.id, o.dueAt);
      if (o === working) continue;
      await runFinish(by(r.by), run.runId, "done", r.summary, { notable: "none", figures: r.figures });
    }
  });
  let asking = "";
  await at(asked, async () => {
    asking = (await itemCreate(owner, { direction: "to_agent", kind: "task", title: say(c.task) })).id;
    // The access the founder made for the co-founder on the first day, and the mornings it came in through it.
    const access = await resolveAgentToken(await createAgentToken(owner, c.access));
    if (access) for (const d of [5, 4, 3, 2, 1]) await agentAt(access, "briefing", new Date(seven.getTime() - d * DAY));
    if (access) await agentAt(access, "briefing", new Date(seven));
    if (stageKeys[c.journeyTask.stage]) await journeyTask(owner, stageKeys[c.journeyTask.stage], say(c.journeyTask.text));
  });
  if (c.atWork) await at(asked / 2, () => demoAtWork(owner, by, c.atWork!.map((w) => ({ ...w, title: say(w.title), next: say(w.next) })), { workspaceId, actor: "agent:Co-Founder", locale }, asking));
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { HELD, PLAY, clock, isDemoOwner, noWayOut, playOwner, seedClock };
