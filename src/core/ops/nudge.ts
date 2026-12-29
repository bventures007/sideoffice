import { getDb, schema as s, afterCommit } from "@/db";
import { and, eq, count, or, isNull, gt, inArray, sql, ne } from "drizzle-orm";
import { nudgeUrlProblem, type NudgeEvent, eventSecretOk, eventVerify, NUDGE, eventSend, nudgeSend } from "../nudge";
import { seal, open as unseal } from "@/lib/secretbox";
import { RULE_TEMPLATES, type RuleValue } from "../rule-templates";
import { type Ref } from "../refs";
import { type OwnMember } from "@/db/schema";
import { scopeEnded } from "../access-scope";
import { type ToolProfile } from "../tool-profile";
import { type Ctx, OpsError, act, hash, msg } from "./base";
import { alongsideLead, cofounderPrimary, getWorkspace } from "./workspace";
import { oneLine, rehearsalOpen, syncDue } from "./mirror";
import { PLAY, clock, noWayOut } from "./operator";
import { canonical, journalQuery, journalWrite } from "./journal";
import { itemCreate, itemList, itemResolve } from "./desk";
import { isUnfilled, settlingIn } from "./briefing";
import { membersCarried, routinesDuplicate, scheduleDue } from "./timetable";
import { routinesMissed } from "./work-reports";
import { ruleAddTemplates, shown } from "./rules";
import { itemGet, mailNew, mailReadsFor, mailWho } from "./mail";
import { taskBoard } from "./tasks";
import { connectorName } from "./skills";
import { startState } from "./setup";
import { roomList } from "./rooms";

// ---------- Nudging an AI that is always on ----------

/**
 * Where the AI behind an access is nudged (`core/nudge.ts`): a public https address, a routine's webhook, and its
 * secret, set by the human alone. The platform thinks nothing when it nudges; it names the desk item, and the AI
 * reads and answers through MCP. Setting the first address brings the rules that say how often it checks in.
 */
const NUDGE_RULES = ["nudge_checkin_after_hours", "nudge_checkins_per_day", "nudge_quiet_hours", "nudge_retry_minutes", "nudge_retries"];

export const agentNudgeSet = act(async function agentNudgeSet(ctx: Ctx, id: string, url: string, secret?: string, bot?: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder sets where an AI is nudged.");
  const db = await getDb();
  const mine = and(eq(s.agentTokens.id, id), eq(s.agentTokens.workspaceId, ctx.workspaceId));
  const [before] = await db.select({ name: s.agentTokens.name, url: s.agentTokens.nudgeUrl, secret: s.agentTokens.nudgeSecret, scope: s.agentTokens.scope, bot: s.agentTokens.nudgeBot }).from(s.agentTokens).where(mine);
  if (!before) throw new OpsError("No such access.");
  const clean = url.trim();
  // An access with a scope is someone else's AI that only reads: it is given no work, so there is nothing to nudge it about.
  if (clean && before.scope) throw new OpsError("An access that only sees part of the company is not nudged.");
  if (clean) {
    await noWayOut(ctx, "nudging an AI");
    const problem = nudgeUrlProblem(clean);
    if (problem) throw new OpsError(`This address cannot be nudged: ${problem}.`);
  }
  // A new secret replaces the old; none given keeps it for the same address and drops it for another.
  const sealed = !clean ? null : secret?.trim() ? seal(secret.trim()) : before.url === clean ? before.secret : null;
  // The bot it wakes is named where the AI said which; a new address without one keeps it only for the same address.
  const botNow = !clean ? null : bot?.trim() ? oneLine(bot).slice(0, 80) : before.url === clean ? before.bot : null;
  await db.update(s.agentTokens).set({ nudgeUrl: clean || null, nudgeSecret: sealed, nudgeBot: botNow }).where(mine);
  const host = clean ? new URL(clean).host : "";
  const label = nudgeLabel({ name: before.name, bot: botNow ?? before.bot });
  await journalWrite(ctx, "decision", clean ? msg(ctx).nudgeSet(label, host) : msg(ctx).nudgeCleared(label), { tokenId: id, url: clean || null, signed: Boolean(sealed), bot: botNow, before: { url: before.url, signed: Boolean(before.secret), bot: before.bot } }, { type: "access.nudge_set", refs: [{ kind: "access", key: id }] });
  // The platform's defaults for knocking come with the first address, as the platform's, not as the founder's own choice.
  if (clean) await ruleAddTemplates({ ...ctx, actor: "system", reason: "the platform's defaults for knocking, which come with the first wake-up address; change them under Rules" }, NUDGE_RULES);
});

/**
 * The AI proposes its own address: it made a webhook that starts it (a trigger in its own app) and hands over the
 * address and its secret, and the founder's yes on the desk sets it (`itemResolve` → `agentNudgeSet`). Only for the
 * access it works through, so it can never point another AI's nudges anywhere. The secret is kept sealed on the
 * proposal until the answer and then dropped from it; it is never journalled and never shown.
 */
export const agentNudgePropose = act(async function agentNudgePropose(ctx: Ctx, url: string, secret?: string, opts: { noSecret?: boolean; secretFrom?: string; name?: string } = {}) {
  if (!ctx.actor.startsWith("agent:") || !ctx.accessId) throw new OpsError("Only an AI proposes where it is nudged, and only for the access it works through.");
  const clean = url.trim();
  await noWayOut(ctx, "nudging an AI");
  const problem = nudgeUrlProblem(clean);
  if (problem) throw new OpsError(`This address cannot be nudged: ${problem}.`);
  // Almost every webhook turns a knock without its secret away: a proposal without one is refused unless the AI says the address has none.
  // An AI often cannot read the secret its own app made: then it says where the founder finds it (secretFrom), and the
  // founder pastes it with the yes.
  const from = opts.secretFrom ? oneLine(opts.secretFrom).slice(0, 300) : "";
  if (!secret?.trim() && !opts.noSecret && !from) throw new OpsError("Give the webhook's secret or token (secret): a knock without it is turned away. If you cannot read it, say where the founder finds it (secretFrom, e.g. \"Grok › Tasks › <routine> › Trigger › Secret\"): the founder pastes it with the yes. If this address truly has none, propose it again with noSecret: true.");
  const db = await getDb();
  const [tok] = await db.select({ name: s.agentTokens.name }).from(s.agentTokens).where(and(eq(s.agentTokens.id, ctx.accessId), eq(s.agentTokens.workspaceId, ctx.workspaceId)));
  if (!tok) throw new OpsError("No such access.");
  const m = msg(ctx);
  const host = new URL(clean).host;
  const signed = Boolean(secret?.trim());
  // Named as the bot it wakes, where the AI said which; the platform's defaults for knocking are listed before the yes.
  const bot = opts.name ? oneLine(opts.name).slice(0, 80) : "";
  const who = nudgeLabel({ name: tok.name, bot });
  const defaults = RULE_TEMPLATES.filter((t) => NUDGE_RULES.includes(t.key)).map((t) => `${t.title[m.locale]}: ${shown(t.value ?? null, t.unit ?? "")}`);
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: m.nudgeProposal(who), body: m.nudgeProposalBody(signed, from || null, defaults), refs: [{ kind: "access", key: ctx.accessId }] });
  // The technical part (address, service, whether a secret came) is shown on the card under "Details", read off the change.
  const change = { kind: "access.nudge" as const, id: ctx.accessId, url: clean, signed, host, ...(bot ? { bot } : {}) };
  await db.update(s.items).set({ setupChange: change }).where(eq(s.items.id, item.id));
  // The secret waits sealed on the access, where agents never read it; a later proposal replaces it.
  await db.update(s.agentTokens).set({ nudgeOffer: signed ? seal(secret!.trim()) : null }).where(and(eq(s.agentTokens.id, ctx.accessId), eq(s.agentTokens.workspaceId, ctx.workspaceId)));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, tokenId: ctx.accessId, url: clean, signed }, { type: "access.nudge_proposed", refs: [{ kind: "item", key: item.id }, { kind: "access", key: ctx.accessId }] });
  return { id: item.id, title: item.title, url: clean, signed, next: signed ? "The founder confirms it on the desk; until then you are not nudged." : from ? `The founder is asked to paste the secret from ${from} with the yes; tell them once in a sentence where it is. Until the yes you are not nudged.` : "No secret came with it: the founder is asked whether to paste one on the desk. Until the yes you are not nudged." };
});

/** The human tries the address: one nudge at once, and what came back. */
export const agentNudgeTest = act(async function agentNudgeTest(ctx: Ctx, id: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder tries a nudge address.");
  const targets = (await nudgeTargets(ctx.workspaceId, {})).filter((t) => t.id === id);
  if (!targets.length) throw new OpsError("Set a nudge address for this access first.");
  // Filled once the action is committed and the nudge has gone out (`afterCommit` runs before the action returns).
  const out: { ok?: boolean; error?: string } = {};
  await nudgeAfterCommit(ctx, targets, "test", null, { force: true, report: out });
  return out;
});

// ---------- MCP events: an AI's own application asks to be nudged ----------

/**
 * The events an AI's application may subscribe to through MCP (`events/list`): every kind of nudge, and `wake`, which
 * fires on any of them. Each carries what a nudge carries (the item's id and title, a count), never its content.
 */
export const MCP_EVENTS: { name: "wake" | NudgeEvent; description: string }[] = [
  { name: "wake", description: "Something waits for you, whatever it is (any of the events below). Fetch your briefing and do what is due." },
  { name: "desk.message", description: "The founder wrote you a task or a message on the desk." },
  { name: "desk.answer", description: "The founder answered a question you asked." },
  { name: "checkin", description: "The platform asks how the work goes; answer with desk_checkin." },
  { name: "rehearsal", description: "The founder asked you for a rehearsal: read everything, change nothing, answer once." },
  { name: "reminder", description: "Something you were told of is still unanswered." },
  { name: "mail.new", description: "New mail arrived in the co-founder's own mailbox (the count only)." },
  { name: "room.message", description: "Someone named you in a room (the room only, never the line)." },
  { name: "sync.due", description: "The office is about to lag behind your app past its promise: compare now (the minutes since the last comparison as count, the pieces still open as open)." },
  { name: "test", description: "The founder tries whether you are reached." },
];

/** Limits of MCP event subscriptions: how long one holds unless renewed, at most, and how many one access keeps. */
export const EVENTS = { ttlMs: 7 * 86400_000, maxTtlMs: 30 * 86400_000, perAccess: 20, payloadSchema: { type: "object", properties: { event: { type: "string" }, connector: { type: "string" }, item: { type: ["object", "null"], properties: { id: { type: "string" }, title: { type: "string" } } }, count: { type: "number" }, text: { type: "string" } } } } as const;


/** A subscription's id: the same access, event, arguments and address always give the same one, so subscribing again renews it. */
export const eventSubscriptionId = (accessId: string, name: string, args: Record<string, unknown>, url: string) => `sub_${hash(JSON.stringify(canonical({ accessId, name, args, url }))).slice(0, 32)}`;

/** Why a subscription cannot be made, before anything goes out: who asks, which event, which secret, which address. */
export function eventSubscribeProblem(ctx: Ctx, i: { name: string; url: string; secret: string }) {
  if (!ctx.accessId || ctx.actor === "system") return "Only an AI's own application subscribes, through its access.";
  if (ctx.scope) return "An access that only sees part of the company is never nudged, so it subscribes to nothing.";
  if (!MCP_EVENTS.some((e) => e.name === i.name)) return `Unknown event "${i.name}". Call events/list.`;
  if (!eventSecretOk(i.secret)) return "The secret must be whsec_ followed by 24 to 64 bytes in base64.";
  return nudgeUrlProblem(i.url);
}

/**
 * Proves the callback before it is kept: `eventVerify` outside any action, since nothing waits on the outside world
 * inside one. Returns the reason it failed, or null.
 */
export async function eventCallbackCheck(ctx: Ctx, i: { name: string; arguments?: Record<string, unknown>; url: string; secret: string }) {
  const problem = eventSubscribeProblem(ctx, i);
  if (problem) throw new OpsError(problem);
  const res = await eventVerify(i.url, i.secret, eventSubscriptionId(ctx.accessId!, i.name, i.arguments ?? {}, i.url));
  return res.ok ? null : res.reason;
}

/**
 * Keeps (or renews) what an AI's application subscribed to: the address it is told at and the sealed secret it signs
 * with. Journalled with the address's host only, since a callback may carry a secret in its path. Call
 * `eventCallbackCheck` first.
 */
export const eventSubscribe = act(async function eventSubscribe(ctx: Ctx, i: { name: string; arguments?: Record<string, unknown>; url: string; secret: string; ttlMs?: number | null }) {
  const problem = eventSubscribeProblem(ctx, i);
  if (problem) throw new OpsError(problem);
  const args = i.arguments ?? {};
  const id = eventSubscriptionId(ctx.accessId!, i.name, args, i.url);
  const db = await getDb();
  const mine = and(eq(s.eventSubscriptions.workspaceId, ctx.workspaceId), eq(s.eventSubscriptions.accessId, ctx.accessId!));
  const [existing] = await db.select({ id: s.eventSubscriptions.id }).from(s.eventSubscriptions).where(and(mine, eq(s.eventSubscriptions.id, id)));
  if (!existing) {
    const [{ n }] = await db.select({ n: count() }).from(s.eventSubscriptions).where(mine);
    if (n >= EVENTS.perAccess) throw new OpsError(`An access keeps at most ${EVENTS.perAccess} subscriptions. Unsubscribe from one first.`);
  }
  const ttl = Math.min(Math.max(i.ttlMs ?? EVENTS.ttlMs, 60_000), EVENTS.maxTtlMs);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttl);
  const [tok] = await db.select({ name: s.agentTokens.name }).from(s.agentTokens).where(and(eq(s.agentTokens.id, ctx.accessId!), eq(s.agentTokens.workspaceId, ctx.workspaceId)));
  if (!tok) throw new OpsError("No such access.");
  if (existing) await db.update(s.eventSubscriptions).set({ secretSealed: seal(i.secret), expiresAt, refreshedAt: now }).where(eq(s.eventSubscriptions.id, id));
  else await db.insert(s.eventSubscriptions).values({ id, workspaceId: ctx.workspaceId, accessId: ctx.accessId!, name: i.name, arguments: args, url: i.url, secretSealed: seal(i.secret), expiresAt });
  const host = new URL(i.url).host;
  await journalWrite(ctx, "action", msg(ctx).eventSubscribed(tok.name, i.name, host), { subscription: id, event: i.name, arguments: args, host, expiresAt, renewed: Boolean(existing) }, { type: "events.subscribed", refs: [{ kind: "access", key: ctx.accessId! }] });
  return { id, refreshBefore: expiresAt.toISOString(), cursor: null, truncated: false };
});

/** Ends a subscription, named the way it was made (event, arguments, address). Unsubscribing from nothing is fine. */
export const eventUnsubscribe = act(async function eventUnsubscribe(ctx: Ctx, i: { name: string; arguments?: Record<string, unknown>; url: string }) {
  if (!ctx.accessId) throw new OpsError("Only an AI's own application unsubscribes, through its access.");
  const id = eventSubscriptionId(ctx.accessId, i.name, i.arguments ?? {}, i.url);
  const db = await getDb();
  const gone = await db.delete(s.eventSubscriptions).where(and(eq(s.eventSubscriptions.workspaceId, ctx.workspaceId), eq(s.eventSubscriptions.accessId, ctx.accessId), eq(s.eventSubscriptions.id, id))).returning({ id: s.eventSubscriptions.id });
  if (!gone.length) return;
  const [tok] = await db.select({ name: s.agentTokens.name }).from(s.agentTokens).where(eq(s.agentTokens.id, ctx.accessId));
  await journalWrite(ctx, "action", msg(ctx).eventUnsubscribed(tok?.name ?? "", i.name), { subscription: id, event: i.name }, { type: "events.unsubscribed", refs: [{ kind: "access", key: ctx.accessId }] });
});

/** The subscriptions of a company that hold now, by access: read when a nudge is sent and for how an access is reached. */
export async function eventSubscriptionsLive(workspaceId: string, accessIds?: string[], now = new Date()) {
  const db = await getDb();
  const rows = await db.select().from(s.eventSubscriptions).where(and(eq(s.eventSubscriptions.workspaceId, workspaceId), or(isNull(s.eventSubscriptions.expiresAt), gt(s.eventSubscriptions.expiresAt, now)), ...(accessIds ? [inArray(s.eventSubscriptions.accessId, accessIds.length ? accessIds : ["00000000-0000-0000-0000-000000000000"])] : [])));
  return rows;
}

type NudgeTarget = { id: string; name: string; bot: string | null; roleKey: string | null; nudgeUrl: string | null; nudgeSecret: string | null; nudgedAt: Date | null; lastUsedAt: Date | null };

/**
 * How a nudged AI is named for the human: the bot it wakes, as the AI named it (`timetable_wake` with `name`), with the
 * AI it lives in as the place ("Vanmigo" (in Grok)); without a bot, the access's name alone.
 */
export function nudgeLabel(t: { name: string; bot?: string | null }) {
  // Quoted here, so the messages that name it never quote it twice.
  return t.bot && t.bot.toLowerCase() !== t.name.toLowerCase() ? `"${t.bot}" (in ${t.name})` : `"${t.name}"`;
}

/**
 * Whom a nudge reaches: the access that asked (by its actor), else the accesses of the member a task is for,
 * else the co-founder's own (no member). Only accesses with an address.
 */
async function nudgeTargets(workspaceId: string, who: { actor?: string; roleKey?: string | null }): Promise<NudgeTarget[]> {
  const db = await getDb();
  const all = (await db
    .select({ id: s.agentTokens.id, name: s.agentTokens.name, bot: s.agentTokens.nudgeBot, roleKey: s.agentTokens.roleKey, nudgeUrl: s.agentTokens.nudgeUrl, nudgeSecret: s.agentTokens.nudgeSecret, nudgedAt: s.agentTokens.nudgedAt, lastUsedAt: s.agentTokens.lastUsedAt })
    .from(s.agentTokens)
    .where(and(eq(s.agentTokens.workspaceId, workspaceId), sql`(${s.agentTokens.nudgeUrl} is not null or exists (select 1 from ${s.eventSubscriptions} es where es.access_id = ${s.agentTokens.id} and (es.expires_at is null or es.expires_at > now())))`, isNull(s.agentTokens.scope)))) as NudgeTarget[];
  if (who.actor !== undefined) return all.filter((t) => `agent:${t.name}` === who.actor);
  if (who.roleKey === undefined) return all;
  const member = who.roleKey ? all.filter((t) => t.roleKey === who.roleKey) : [];
  if (member.length) return member;
  // The co-founder's own: only the AI it thinks with now, where the human chose one with an address; a stand-by is not woken.
  const own = all.filter((t) => !t.roleKey);
  const primary = (await getWorkspace(workspaceId)).primaryAccessId;
  const chosen = own.filter((t) => t.id === primary);
  if (chosen.length) return chosen;
  // While running alongside with none chosen, only the AI that runs alongside is woken for the co-founder.
  const lead = await alongsideLead(workspaceId);
  const leading = lead ? own.filter((t) => t.id === lead.id) : [];
  return leading.length || lead ? leading : own;
}

/**
 * Sends the nudges once the running action is committed, so no AI hears of something that was not kept, and
 * journals each with what came back. Two messages to one access within `NUDGE.gapMs` are one nudge.
 */
async function nudgeAfterCommit(ctx: Ctx, targets: NudgeTarget[], event: NudgeEvent, item: { id: string; title: string } | null, opts: { force?: boolean; report?: { ok?: boolean; error?: string }; count?: number; /** For a due sync: the pieces still open, by name. */ open?: string[]; refs?: Ref[]; /** What the item's id names: a desk item, else a room. */ about?: "item" | "room" } = {}) {
  if (!targets.length) return;
  const itemRefs: Ref[] = item ? [{ kind: opts.about ?? "item", key: item.id }] : [];
  const now = new Date();
  // Messages written in a row are one nudge: the AI fetches everything open when it comes. The skipped one is still
  // noted against its item, so a missing answer to it is followed up like any other.
  const near = (t: NudgeTarget) => (event === "desk.message" || event === "room.message") && !opts.force && t.nudgedAt && now.getTime() - t.nudgedAt.getTime() < NUDGE.gapMs;
  for (const t of targets.filter(near)) await journalWrite({ ...ctx, actor: "system" }, "action", msg(ctx).nudged(nudgeLabel(t)), { event, tokenId: t.id, bot: t.bot, itemId: item?.id, coalesced: true }, { type: "agent.nudged", refs: [{ kind: "access", key: t.id }, ...itemRefs] });
  const due = targets.filter((t) => !near(t));
  if (!due.length) return;
  await afterCommit(async () => {
    const ws = await getWorkspace(ctx.workspaceId);
    if (!ws || ws.pausedAt || ws.ownerId.startsWith(PLAY)) return;
    const connector = connectorName(ws.name);
    const title = item?.title.slice(0, NUDGE.titleChars) ?? "";
    const db = await getDb();
    // What the accesses' own applications subscribed to: this kind of event, or every one (`wake`).
    const subs = (await eventSubscriptionsLive(ctx.workspaceId, due.map((t) => t.id))).filter((x) => x.name === event || x.name === "wake");
    // Whatever wakes the co-founder's AI also says when a sync is due, so any visit compares too.
    const syncToo = event !== "sync.due" && event !== "test" && due.some((t) => !t.roleKey) && Boolean(await syncDue(ctx.workspaceId).catch(() => null));
    for (const t of due) {
      const text = msg(ctx).nudgeText(event, opts.count ? String(opts.count) : title, connector, item?.id ?? "", opts.open) + (syncToo && !t.roleKey ? ` ${msg(ctx).nudgeSyncToo}` : "");
      const data = { event, connector, item: item ? { id: item.id, title } : null, ...(opts.count ? { count: opts.count } : {}), ...(opts.open?.length ? { open: opts.open } : {}), text };
      const mineSubs = subs.filter((x) => x.accessId === t.id);
      for (const sub of mineSubs) {
        const res = await eventSend(sub.url, unseal(sub.secretSealed), sub.id, sub.name, data);
        await journalWrite({ ...ctx, actor: "system" }, "action", res.ok ? msg(ctx).nudged(nudgeLabel(t)) : msg(ctx).nudgeFailed(nudgeLabel(t), res.error ?? ""), { event, tokenId: t.id, bot: t.bot, itemId: item?.id, ...(opts.count ? { count: opts.count } : {}), via: "mcp event", subscription: sub.id, delivery: res.id, status: res.status ?? null, error: res.error }, { type: res.ok ? "agent.nudged" : "agent.nudge_failed", refs: [{ kind: "access", key: t.id }, ...itemRefs, ...(opts.refs ?? [])] });
        if (opts.report) Object.assign(opts.report, { ok: res.ok, error: res.error });
      }
      if (mineSubs.length) await db.update(s.agentTokens).set({ nudgedAt: new Date() }).where(and(eq(s.agentTokens.id, t.id), eq(s.agentTokens.workspaceId, ctx.workspaceId)));
      if (!t.nudgeUrl) continue;
      const res = await nudgeSend(t.nudgeUrl, t.nudgeSecret ? unseal(t.nudgeSecret) : null, data);
      await db.update(s.agentTokens).set({ nudgedAt: new Date() }).where(and(eq(s.agentTokens.id, t.id), eq(s.agentTokens.workspaceId, ctx.workspaceId)));
      await journalWrite({ ...ctx, actor: "system" }, "action", res.ok ? msg(ctx).nudged(nudgeLabel(t)) : msg(ctx).nudgeFailed(nudgeLabel(t), res.error ?? ""), { event, tokenId: t.id, bot: t.bot, itemId: item?.id, ...(opts.count ? { count: opts.count } : {}), delivery: res.id, status: res.status, error: res.error }, { type: res.ok ? "agent.nudged" : "agent.nudge_failed", refs: [{ kind: "access", key: t.id }, ...itemRefs, ...(opts.refs ?? [])] });
      if (opts.report) Object.assign(opts.report, { ok: res.ok, error: res.error });
    }
  });
}

/** A rule's value as the company set it, else the library's. */
async function ruleValueOf(workspaceId: string, key: string): Promise<RuleValue> {
  const db = await getDb();
  const [r] = await db.select({ value: s.rules.value }).from(s.rules).where(and(eq(s.rules.workspaceId, workspaceId), eq(s.rules.key, key)));
  return r?.value ?? RULE_TEMPLATES.find((t) => t.key === key)!.value!;
}
const ruleNumberOf = async (workspaceId: string, key: string) => {
  const v = await ruleValueOf(workspaceId, key);
  return Array.isArray(v) ? v[0] : v;
};

/** The open check-in of one access, if there is one. */
async function checkinOpen(workspaceId: string, accessId: string) {
  const [asked] = await journalQuery(workspaceId, { type: "checkin.asked", refs: [{ kind: "access", key: accessId }], limit: 1 });
  const itemId = asked?.refs.find((r) => r.kind === "item")?.key;
  const item = itemId ? await itemGet(workspaceId, itemId) : null;
  return item?.status === "open" ? item : null;
}

/**
 * "How is it going?": a task for one AI with a nudge address, answered in a fixed shape (`checkinAnswer`). Asked
 * by the human from the access, or by the platform after silence (`nudgeDue`); an open one is not asked twice.
 */
export const checkinAsk = act(async function checkinAsk(ctx: Ctx, accessId: string) {
  if (ctx.actor.startsWith("agent:")) throw new OpsError("A check-in is asked by the founder or the platform.");
  const [t] = (await nudgeTargets(ctx.workspaceId, {})).filter((x) => x.id === accessId);
  if (!t) throw new OpsError("Set a nudge address for this access first.");
  const open = await checkinOpen(ctx.workspaceId, accessId);
  if (open) return open;
  const item = await itemCreate(ctx, { direction: "to_agent", kind: "task", title: msg(ctx).checkinTitle(t.name), body: msg(ctx).checkinBody, toRole: t.roleKey ?? undefined, nudge: false });
  await journalWrite(ctx, "action", msg(ctx).checkinAsked(t.name), { itemId: item.id, tokenId: accessId }, { type: "checkin.asked", refs: [{ kind: "item", key: item.id }, { kind: "access", key: accessId }, ...(t.roleKey ? [{ kind: "role", key: t.roleKey }] : [])] });
  await nudgeAfterCommit(ctx, [t], "checkin", item, { force: true });
  return item;
});

export const CHECKIN_STATES = ["running", "stuck", "done"] as const;
export type CheckinState = (typeof CHECKIN_STATES)[number];

/**
 * The AI's answer to a check-in, in a fixed shape: the platform keeps it without reading it (journal
 * `checkin.answered`), says it understood with a fixed text, and puts what the AI needs from the human on the desk.
 */
export const checkinAnswer = act(async function checkinAnswer(ctx: Ctx, id: string, a: { state: CheckinState; summary: string; next?: string; needsYou?: string }) {
  if (!ctx.actor.startsWith("agent:")) throw new OpsError("A check-in is answered by the AI it was asked of.");
  const [asked] = await journalQuery(ctx.workspaceId, { type: "checkin.asked", refs: [{ kind: "item", key: id }], limit: 1 });
  if (!asked) throw new OpsError(`Item ${id} is not a check-in. Close a task with desk_resolve.`);
  const accessId = asked.refs.find((r) => r.kind === "access")?.key ?? "";
  const m = msg(ctx);
  const response = [`${m.checkinState[a.state]}: ${a.summary}`, a.next ? `${m.checkinNext}: ${a.next}` : "", a.needsYou ? `${m.checkinNeeds}: ${a.needsYou}` : ""].filter(Boolean).join("\n");
  await itemResolve(ctx, id, "done", response, undefined, { quiet: true });
  const name = ctx.actor.slice("agent:".length);
  await journalWrite(ctx, "fact", m.checkinAnswered(name, m.checkinState[a.state], a.summary), { itemId: id, tokenId: accessId, state: a.state, summary: a.summary, next: a.next, needsYou: a.needsYou }, { type: "checkin.answered", refs: [{ kind: "item", key: id }, ...(accessId ? [{ kind: "access", key: accessId }] : []), ...(ctx.roleKey ? [{ kind: "role", key: ctx.roleKey }] : [])] });
  // What it needs from the human, or that it is stuck, is a question on the desk; the human's answer nudges it back.
  if (a.needsYou || a.state === "stuck") await itemCreate(ctx, { direction: "to_human", kind: "request", title: m.checkinNeedsYou(name, (a.needsYou ?? a.summary).slice(0, 180)), body: response, refs: [{ kind: "item", key: id }] });
  return { ack: m.checkinAck, state: a.state };
});

/** The last check-in answer of each access: what the founder sees beside it. */
export async function checkinLatest(workspaceId: string) {
  const rows = await journalQuery(workspaceId, { type: "checkin.answered", limit: 50 });
  const out = new Map<string, { state: CheckinState; summary: string; next?: string; at: Date }>();
  for (const r of rows) {
    const key = r.refs.find((x) => x.kind === "access")?.key;
    const d = r.details as { state: CheckinState; summary: string; next?: string };
    if (key && !out.has(key)) out.set(key, { state: d.state, summary: d.summary, next: d.next, at: r.at });
  }
  return out;
}

/** Whether `now` lies in the quiet hours (from, until) or at the weekend, in the company's time zone. */
export function nudgeQuiet(now: Date, timeZone: string, quiet: RuleValue) {
  const [from, until] = Array.isArray(quiet) ? quiet : [quiet, quiet];
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23", weekday: "short" }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const day = parts.find((p) => p.type === "weekday")?.value ?? "";
  if (day === "Sat" || day === "Sun") return true;
  return from > until ? hour >= from || hour < until : hour >= from && hour < until;
}

/** The companies with at least one nudge address: the one look across workspaces the tick needs, on accesses only. */
export async function nudgeWorkspaces() {
  const db = await getDb();
  const byAddress = (await db.selectDistinct({ id: s.agentTokens.workspaceId }).from(s.agentTokens).where(sql`${s.agentTokens.nudgeUrl} is not null`).limit(1000)).map((r) => r.id);
  // Accesses whose own application subscribed to MCP events are reached the same way.
  const bySubscription = (await db.selectDistinct({ id: s.eventSubscriptions.workspaceId }).from(s.eventSubscriptions).limit(1000)).map((r) => r.id);
  return [...new Set([...byAddress, ...bySubscription])];
}

/**
 * What the tick does in one company, by fixed rules and without a model: an item nudged and not answered is
 * nudged again after `nudge_retry_minutes`, at most `nudge_retries` times, and then the human hears of it; an AI
 * with open work (a task, or a run of its routines past its time without a report) and no sign of life for `nudge_checkin_after_hours` is asked how it goes, outside the quiet hours
 * and at most `nudge_checkins_per_day` times a day.
 */
/** Whether the co-founder still has setting up of its own to do: putting everything in after the one-sentence start. */
async function cofounderSetupOpen(_workspaceId: string, ws: Awaited<ReturnType<typeof getWorkspace>>) {
  return startState(ws) === "alongside";
}

export async function nudgeDue(workspaceId: string, now = new Date()) {
  const ws = await getWorkspace(workspaceId);
  if (!ws || ws.pausedAt || ws.ownerId.startsWith(PLAY)) return { reminded: 0, told: 0, asked: 0 };
  const sys: Ctx = { workspaceId, actor: "system", locale: ws.locale };
  // The same AI connected anew takes over how the old connection was woken, before anyone is nudged.
  await wakeCarryOver(sys, now);
  const targets = await nudgeTargets(workspaceId, {});
  const byId = new Map(targets.map((t) => [t.id, t]));
  const [retryMin, retries, afterH, perDay, quiet] = await Promise.all([ruleNumberOf(workspaceId, "nudge_retry_minutes"), ruleNumberOf(workspaceId, "nudge_retries"), ruleNumberOf(workspaceId, "nudge_checkin_after_hours"), ruleNumberOf(workspaceId, "nudge_checkins_per_day"), ruleValueOf(workspaceId, "nudge_quiet_hours")]);
  let reminded = 0, told = 0, asked = 0;
  // Nudged and not answered: once more, or tell the human.
  const recent = (await journalQuery(workspaceId, { type: "agent.*", from: new Date(now.getTime() - 6 * 3600_000), limit: 300 })).filter((e) => e.type === "agent.nudged" || e.type === "agent.nudge_failed");
  const perItem = new Map<string, { access: string; at: Date[] }>();
  for (const e of recent) {
    const item = e.refs.find((r) => r.kind === "item")?.key;
    const access = e.refs.find((r) => r.kind === "access")?.key;
    if (!item || !access || (e.details as { event?: string }).event === "test") continue;
    const p = perItem.get(item) ?? { access, at: [] };
    p.at.push(e.at);
    perItem.set(item, p);
  }
  for (const [itemId, p] of perItem) {
    const t = byId.get(p.access);
    const item = await itemGet(workspaceId, itemId);
    if (!t || item?.status !== "open" || item.direction !== "to_agent") continue;
    const last = Math.max(...p.at.map((d) => d.getTime()));
    if (now.getTime() - last < retryMin * 60_000) continue;
    if (p.at.length <= retries) {
      await nudgeAfterCommit(sys, [t], "reminder", item, { force: true });
      reminded++;
    } else if (!(await journalQuery(workspaceId, { type: "agent.unanswered", refs: [{ kind: "item", key: itemId }], limit: 1 })).length) {
      const minutes = Math.round((now.getTime() - Math.min(...p.at.map((d) => d.getTime()))) / 60_000);
      await nudgeUnanswered(sys, t, item, minutes);
      told++;
    }
  }
  // Silence with open work: ask how it goes.
  if (!nudgeQuiet(now, ws.timezone, quiet)) {
    const open = (await itemList(workspaceId, "to_agent", "open", 200)).filter((i) => i.kind === "task");
    // A run past its time without a report is open work too: the AI that owes it is asked, never the founder.
    const missed = await routinesMissed(workspaceId, now);
    // Setting up is the co-founder's open work too: taking over, the first day's proposal, settling in. Waiting for
    // the founder's yes to its proposal is not.
    let setupOpen: boolean | undefined;
    const setupWork = async () => setupOpen ??= await cofounderSetupOpen(workspaceId, ws);
    for (const t of targets) {
      if (t.lastUsedAt && now.getTime() - t.lastUsedAt.getTime() < afterH * 3600_000) continue;
      // A member's own AI owes its routines; the co-founder's chosen AI the rest, those of members without an AI of their own included.
      const owes = t.roleKey ? missed.some((r) => r.roleKey === t.roleKey)
        : (!ws.primaryAccessId || ws.primaryAccessId === t.id) && missed.some((r) => !r.roleKey || !targets.some((x) => x.roleKey === r.roleKey));
      const mine = open.some((i) => (i.toRole ?? null) === (t.roleKey ?? null)) || owes;
      if (!mine && (t.roleKey || (ws.primaryAccessId && ws.primaryAccessId !== t.id) || !(await setupWork()))) continue;
      if (await checkinOpen(workspaceId, t.id)) continue;
      const today = await journalQuery(workspaceId, { type: "checkin.asked", refs: [{ kind: "access", key: t.id }], from: new Date(now.getTime() - 24 * 3600_000), limit: perDay + 1 });
      if (today.length >= perDay) continue;
      await checkinAsk(sys, t.id);
      asked++;
    }
  }
  return { reminded, told, asked };
}

/** No answer after the last try: the human hears of it on the desk, once per item. */
const nudgeUnanswered = act(async function nudgeUnanswered(ctx: Ctx, t: NudgeTarget, item: { id: string; title: string }, minutes: number) {
  const note = await itemCreate(ctx, { direction: "to_human", kind: "info", title: msg(ctx).nudgeUnanswered(t.name, minutes, item.title).slice(0, 200), refs: [{ kind: "item", key: item.id }, { kind: "access", key: t.id }] });
  await journalWrite(ctx, "fact", msg(ctx).nudgeUnanswered(t.name, minutes, item.title), { itemId: item.id, tokenId: t.id, minutes, noteId: note.id }, { type: "agent.unanswered", refs: [{ kind: "item", key: item.id }, { kind: "access", key: t.id }] });
});

/** Every company with a nudge address, one after the other: called by the tick. */
export async function nudgeTick(now = new Date()) {
  let reminded = 0, told = 0, asked = 0;
  for (const id of await nudgeWorkspaces()) {
    const r = await nudgeDue(id, now).catch((e) => (console.error("nudge", id, e), { reminded: 0, told: 0, asked: 0 }));
    reminded += r.reminded;
    told += r.told;
    asked += r.asked;
  }
  return { reminded, told, asked };
}

/**
 * What stands in each area of the navigation, counted: the founder's check that taking over missed nothing
 * (a 0 where there should be something). Knowledge counts only entries written, not questions still open;
 * budgets are the sum rules over spending.
 */
export async function inventoryCounts(workspaceId: string) {
  const db = await getDb();
  const n = async (table: typeof s.schedules | typeof s.projects | typeof s.documents | typeof s.files | typeof s.journeyStages | typeof s.skills | typeof s.roles | typeof s.accounts | typeof s.kpis | typeof s.sources) =>
    (await db.select({ n: count() }).from(table).where(eq(table.workspaceId, workspaceId)))[0]?.n ?? 0;
  const [schedule, projects, documents, files, journey, skills, team, accounts, kpis, sources, ruleRows, docRows] = await Promise.all([
    n(s.schedules), n(s.projects), n(s.documents), n(s.files), n(s.journeyStages), n(s.skills), n(s.roles), n(s.accounts), n(s.kpis), n(s.sources),
    db.select({ key: s.rules.key }).from(s.rules).where(eq(s.rules.workspaceId, workspaceId)),
    db.select({ templateKey: s.docs.templateKey, body: s.docs.body }).from(s.docs).where(eq(s.docs.workspaceId, workspaceId)),
  ]);
  const budget = ruleRows.filter((r) => r.key.startsWith("spend_") || r.key === "ad_budget_month").length;
  return {
    schedule, projects, documents, files,
    rules: ruleRows.length - budget, journey, skills,
    brain: docRows.filter((d) => !isUnfilled(d.templateKey, d.body)).length,
    team, accounts, kpis, budget, sources,
  };
}

/**
 * The AI reports the recurring task that wakes it: the one thing it does outside the platform that the first week
 * depends on and the platform cannot see. Kept on its access and journalled with what was reported before; the
 * desk then stops asking for one and holds the report against the visits it sees (`wakeState`).
 */
export const wakeReport = act(async function wakeReport(ctx: Ctx, w: { everyMinutes: number; where: string; name?: string }) {
  if (!ctx.accessId) throw new OpsError("Only an AI reports its own recurring task, through its access.");
  const every = Math.round(w.everyMinutes);
  if (!Number.isFinite(every) || every < 1 || every > 7 * 24 * 60) throw new OpsError("Give how often it runs, in minutes (1 to 10080).");
  const where = w.where.trim().slice(0, 120);
  if (!where) throw new OpsError("Say where it runs: the AI and, if it has one, the bot or project.");
  const name = w.name?.trim().slice(0, 120) || null;
  const db = await getDb();
  const mine = and(eq(s.agentTokens.id, ctx.accessId), eq(s.agentTokens.workspaceId, ctx.workspaceId));
  const [before] = await db.select({ every: s.agentTokens.wakeEveryMinutes, where: s.agentTokens.wakeWhere, name: s.agentTokens.wakeName }).from(s.agentTokens).where(mine);
  await db.update(s.agentTokens).set({ wakeEveryMinutes: every, wakeWhere: where, wakeName: name, wakeReportedAt: new Date() }).where(mine);
  await journalWrite(ctx, "fact", msg(ctx).wakeReported(every, where), { everyMinutes: every, where, name, before: before?.every ? before : null }, { type: "wake.reported", refs: [{ kind: "access", key: ctx.accessId }] });
  return { everyMinutes: every, where, name };
});

/** How long a new access of the same AI must have been working, with the old one quiet, before it takes over the old one's waking. */
export const WAKE_MOVE = { afterMinutes: 60 } as const;

/**
 * The same AI connected again (its app removed and added the connector, or the office moved to a new address): the
 * new access gets nothing of how the old one was woken, so nudges went to an access nobody uses any more and the
 * rhythm the AI reported counted for nobody. Once the new access has worked for `WAKE_MOVE.afterMinutes` and the old
 * one (same application, same member, not scoped) has not called since the new one came, the new one takes over its
 * wake-up address with its secret and bot, its reported rhythm and, if it was the chosen AI, that choice; the old one
 * keeps none of it. The founder set the address for that AI, not for one connection of it. Two accounts of one AI
 * that both keep working are never touched. One journal entry per move, `access.wake_moved`, with both before.
 */
export const wakeCarryOver = act(async function wakeCarryOver(ctx: Ctx, now: Date = new Date()) {
  const db = await getDb();
  const tokens = await db.select({ id: s.agentTokens.id, name: s.agentTokens.name, clientName: s.agentTokens.clientName, roleKey: s.agentTokens.roleKey, scope: s.agentTokens.scope, createdAt: s.agentTokens.createdAt, lastUsedAt: s.agentTokens.lastUsedAt, nudgeUrl: s.agentTokens.nudgeUrl, nudgeSecret: s.agentTokens.nudgeSecret, nudgeBot: s.agentTokens.nudgeBot, wakeEveryMinutes: s.agentTokens.wakeEveryMinutes, wakeWhere: s.agentTokens.wakeWhere, wakeName: s.agentTokens.wakeName, wakeReportedAt: s.agentTokens.wakeReportedAt })
    .from(s.agentTokens).where(and(eq(s.agentTokens.workspaceId, ctx.workspaceId), isNull(s.agentTokens.scope))).limit(200);
  const woken = (t: (typeof tokens)[number]) => Boolean(t.nudgeUrl || t.wakeEveryMinutes);
  const ws = await getWorkspace(ctx.workspaceId);
  const moved: { from: string; to: string }[] = [];
  for (const old of tokens.filter(woken)) {
    // The newest connection of the same AI for the same member that works and is woken by nothing.
    const heir = tokens
      .filter((t) => t.id !== old.id && !woken(t) && t.clientName && t.clientName === old.clientName && (t.roleKey ?? null) === (old.roleKey ?? null))
      .filter((t) => t.createdAt > old.createdAt && t.lastUsedAt && now.getTime() - t.createdAt.getTime() >= WAKE_MOVE.afterMinutes * 60_000)
      .filter((t) => !old.lastUsedAt || old.lastUsedAt < t.createdAt)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    if (!heir || moved.some((m) => m.to === heir.id)) continue;
    const wake = { nudgeUrl: old.nudgeUrl, nudgeSecret: old.nudgeSecret, nudgeBot: old.nudgeBot, wakeEveryMinutes: old.wakeEveryMinutes, wakeWhere: old.wakeWhere, wakeName: old.wakeName, wakeReportedAt: old.wakeReportedAt };
    await db.update(s.agentTokens).set({ ...wake, nudgedAt: null, nudgeAnsweredAt: null }).where(and(eq(s.agentTokens.workspaceId, ctx.workspaceId), eq(s.agentTokens.id, heir.id)));
    await db.update(s.agentTokens).set({ nudgeUrl: null, nudgeSecret: null, nudgeBot: null, wakeEveryMinutes: null, wakeWhere: null, wakeName: null, wakeReportedAt: null }).where(and(eq(s.agentTokens.workspaceId, ctx.workspaceId), eq(s.agentTokens.id, old.id)));
    const primary = ws.primaryAccessId === old.id;
    if (primary) await db.update(s.workspaces).set({ primaryAccessId: heir.id }).where(eq(s.workspaces.id, ctx.workspaceId));
    const shownWake = (t: typeof old) => ({ address: t.nudgeUrl ? new URL(t.nudgeUrl).host : null, signed: Boolean(t.nudgeSecret), bot: t.nudgeBot, everyMinutes: t.wakeEveryMinutes, where: t.wakeWhere, name: t.wakeName });
    await journalWrite(ctx, "fact", msg(ctx).wakeMoved(old.name, heir.name), { from: old.id, to: heir.id, oldLastUsedAt: old.lastUsedAt, heirCreatedAt: heir.createdAt, primaryMoved: primary, before: { from: shownWake(old), to: shownWake(heir), primaryAccessId: ws.primaryAccessId } }, { type: "access.wake_moved", refs: [{ kind: "access", key: old.id }, { kind: "access", key: heir.id }] });
    moved.push({ from: old.id, to: heir.id });
  }
  return moved;
});

/**
 * What the platform knows about how the co-founder is woken: what its AI reported, and whether the visits it
 * sees bear that out. "confirmed" when a rhythm shows; "silent" when nothing came for the interval and a quarter
 * of an hour more (at least `FIRST_WEEK_QUIET_MS`); otherwise "reported".
 */
export function wakeState(agents: { lastUsedAt: Date | null; wakeEveryMinutes: number | null; wakeWhere: string | null; wakeName: string | null; wakeReportedAt: Date | null }[], rhythm: { everyMinutes: number } | null, now = new Date()) {
  const r = agents.filter((a) => a.wakeEveryMinutes && a.wakeReportedAt).sort((a, b) => b.wakeReportedAt!.getTime() - a.wakeReportedAt!.getTime())[0];
  if (!r) return null;
  const last = Math.max(0, ...agents.map((a) => a.lastUsedAt?.getTime() ?? 0));
  // Silent once a whole interval and a quarter of an hour have passed without it, at least FIRST_WEEK_QUIET_MS.
  const span = Math.max(r.wakeEveryMinutes! * 60_000 + 15 * 60_000, FIRST_WEEK_QUIET_MS);
  const since = Math.max(last, r.wakeReportedAt!.getTime());
  const state = now.getTime() - since > span ? "silent" as const : rhythm ? "confirmed" as const : "reported" as const;
  return { everyMinutes: r.wakeEveryMinutes!, where: r.wakeWhere!, name: r.wakeName, reportedAt: r.wakeReportedAt!, state };
}

/** The founder's own bots as the first day takes them: only those that cover work handed over, at most a dozen. */
function ownMembers(own: OwnMember[] | undefined, takes: string[]) {
  return (own ?? []).map((o) => ({ ...o, covers: o.covers.filter((k) => takes.includes(k)) })).filter((o) => o.name.trim()).slice(0, 12);
}

/** A team member's key as it stands in its address. */
export const ROLE_KEY = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/**
 * The context for a request at one team member's own address (`/api/mcp/<role>`). An access approved for
 * that member passes; one approved for another member does not; one for the whole co-founder acts as that
 * member for this request, so the journal says which role did the work.
 */
export async function ctxForRole(ctx: Ctx, roleKey: string): Promise<Ctx | null> {
  if (ctx.roleKey) return ctx.roleKey === roleKey ? ctx : null;
  return (await roleNamed(ctx.workspaceId, roleKey)) ? { ...ctx, roleKey } : null;
}

/** One team member by its key, or null. */
export async function roleNamed(workspaceId: string, roleKey: string) {
  if (!ROLE_KEY.test(roleKey)) return null;
  const db = await getDb();
  const [role] = await db.select({ key: s.roles.key, name: s.roles.name }).from(s.roles).where(and(eq(s.roles.workspaceId, workspaceId), eq(s.roles.key, roleKey)));
  return role ?? null;
}

export async function resolveAgentToken(token: string): Promise<Ctx | null> {
  const db = await getDb();
  const h = hash(token);
  // A pasted token is the access itself; a token from the consent flow points to its access and runs out.
  const [viaOAuth] = token.startsWith("cfa_") ? await db.select({ accessId: s.oauthTokens.accessId }).from(s.oauthTokens).where(and(eq(s.oauthTokens.tokenHash, h), eq(s.oauthTokens.kind, "access"), gt(s.oauthTokens.expiresAt, new Date()))) : [];
  const [t] = await db
    .update(s.agentTokens)
    .set({ lastUsedAt: new Date() })
    .where(viaOAuth ? eq(s.agentTokens.id, viaOAuth.accessId) : eq(s.agentTokens.tokenHash, h))
    .returning();
  if (!t) return null;
  const ws = await getWorkspace(t.workspaceId);
  // A paused account is closed to its agents as it is to its owner.
  if (ws.pausedAt) return null;
  const [role] = await db.select({ key: s.roles.key }).from(s.roles).where(and(eq(s.roles.workspaceId, t.workspaceId), t.roleKey ? eq(s.roles.key, t.roleKey) : eq(s.roles.tokenId, t.id)));
  // An access approved for one team member is nothing without that member.
  if (t.roleKey && !role) return null;
  // An access narrowed to some areas ends on its day by itself, and only ever reads.
  if (t.scope && scopeEnded(t.scope)) return null;
  return { workspaceId: t.workspaceId, actor: `agent:${t.name}`, locale: ws.locale, accessId: t.id, ...(t.access === "read" || t.scope ? { readOnly: true } : {}), ...(role ? { roleKey: role.key } : {}), ...(t.scope ? { scope: t.scope } : {}), ...(t.tools && !t.scope ? { tools: toolsWhile(t.tools, ws) } : {}) };
}

/**
 * The core profile as it holds now: while the start runs alongside, the move profile (`MOVE_TOOLS`: the import in
 * batches instead of a write call per piece) with the groups it opened; the core applies once the founder opened the
 * office. What it opened stays stored either way.
 */
export const toolsWhile = (tools: ToolProfile, ws: Parameters<typeof startState>[0]): ToolProfile =>
  startState(ws) === "alongside" ? { ...tools, move: true } : tools;

/**
 * Notes which tool an agent is calling, as it calls it, so the desk can say what the co-founder is at while it
 * works. Like `lastUsedAt` a note on the access, not a change anyone made; reads are not journalled.
 */
export async function agentAt(ctx: Ctx, tool: string, at = new Date()) {
  if (!ctx.accessId) return;
  const db = await getDb();
  const mine = and(eq(s.agentTokens.id, ctx.accessId), eq(s.agentTokens.workspaceId, ctx.workspaceId));
  // Fetching the briefing is how a session begins: those moments are the rhythm the co-founder comes in.
  let visits: string[] | undefined;
  if (tool === "briefing") {
    const [row] = await db.select({ visits: s.agentTokens.visits }).from(s.agentTokens).where(mine);
    visits = [...(row?.visits ?? []), at.toISOString()].slice(-WAKE.keep);
  }
  // Fetching the briefing (or reading a room) is a look: it answers the last nudge, if one was open. The short check
  // (desk_wake_check) only reads, so it is no look: it says whether to fetch the briefing, and that fetch is the look.
  // The right-hand sides read the row as it was, so `lookedBefore` keeps the look before this one.
  const look = tool === "briefing" || tool === "room_read"
    ? {
        lookedAt: at,
        lookedBefore: sql`${s.agentTokens.lookedAt}`,
        nudgeAnsweredAt: sql`case when ${s.agentTokens.nudgedAt} is not null and (${s.agentTokens.nudgeAnsweredAt} is null or ${s.agentTokens.nudgeAnsweredAt} < ${s.agentTokens.nudgedAt}) then ${at.toISOString()}::timestamptz else ${s.agentTokens.nudgeAnsweredAt} end`,
      }
    : {};
  await db.update(s.agentTokens).set({ lastTool: tool.slice(0, 64), lastUsedAt: at, ...(visits ? { visits } : {}), ...look }).where(mine);
}

/**
 * Notes that desk items were handed to the one they are for, as an AI fetched them (the briefing, `desk_list`,
 * `desk_task_get`): the desk's "read" tick, the way a messenger's second tick says a message arrived on the other
 * phone. A task or question counts for the access whose member it is for (the co-founder's own for none); an
 * answer the human gave counts once it is handed back after it was given. Only forward, and like `agentAt` a note,
 * not a change anyone made; the items are journalled where they are made and closed.
 */
export async function itemsDelivered(ctx: Ctx, ids: string[], at = new Date()) {
  if (!ctx.accessId || ctx.scope || !ids.length) return;
  const db = await getDb();
  const mine = ctx.roleKey ? eq(s.items.toRole, ctx.roleKey) : isNull(s.items.toRole);
  await db.update(s.items).set({ seenAt: at }).where(and(
    eq(s.items.workspaceId, ctx.workspaceId), inArray(s.items.id, [...new Set(ids)].slice(0, 500)),
    or(
      and(eq(s.items.direction, "to_agent"), mine, isNull(s.items.seenAt)),
      and(eq(s.items.direction, "to_human"), ne(s.items.status, "open"), or(isNull(s.items.seenAt), sql`${s.items.seenAt} < ${s.items.resolvedAt}`)),
    ),
  ));
}

/** How long after a nudge the AI's first look still counts as answering at once (`nudgeReach`). */
export const REACH = { answerMinutes: 15 } as const;

/**
 * How the AI behind one access is reached, read off what the platform sees and never stored: with a nudge address,
 * whether it was tried, whether the last delivery failed, and how soon after the last nudge it came to look
 * (`agentAt`); without one, whether it reported a recurring task of its own (`timetable_wake`), else it is here only
 * when the founder talks to it.
 */
export type Reach =
  | { state: "untested" | "unanswered" | "failed" | "conversation" }
  | { state: "verifying"; answeredBefore?: true }
  | { state: "reachable" | "slow"; minutes: number }
  | { state: "schedule"; everyMinutes: number };
export function nudgeReach(t: { nudgeUrl: string | null; nudgedAt: Date | null; nudgeAnsweredAt: Date | null; wakeEveryMinutes: number | null }, lastFailed: boolean, now = new Date()): Reach {
  if (!t.nudgeUrl) return t.wakeEveryMinutes ? { state: "schedule", everyMinutes: t.wakeEveryMinutes } : { state: "conversation" };
  if (!t.nudgedAt) return { state: "untested" };
  if (lastFailed) return { state: "failed" };
  if (t.nudgeAnsweredAt && t.nudgeAnsweredAt >= t.nudgedAt) {
    const minutes = Math.max(0, Math.round((t.nudgeAnsweredAt.getTime() - t.nudgedAt.getTime()) / 60_000));
    return { state: minutes <= REACH.answerMinutes ? "reachable" : "slow", minutes };
  }
  if (now.getTime() - t.nudgedAt.getTime() >= REACH.answerMinutes * 60_000) return { state: "unanswered" };
  // A knock still on its way to an address that answered an earlier one is no reason to doubt it.
  return t.nudgeAnsweredAt ? { state: "verifying", answeredBefore: true } : { state: "verifying" };
}

/**
 * How long the desk waits before it asks the founder to send the AI a sentence by hand. An AI that showed it comes
 * back by itself (a rhythm of visits, a wake it reported, an address that answered a knock before) gets its pulse,
 * at least `pulseMinutes`, and `graceMinutes` more, counted from when the founder's word began to wait. An address
 * never seen to answer gets the minutes a knock usually takes (`REACH.answerMinutes`), so the first knock shows
 * whether it works. Without either nothing brings it back, and the sentence is offered at once.
 */
export const PATIENCE = { pulseMinutes: 30, graceMinutes: 5 } as const;
export function handPatience(o: { waitingSince: Date | null; knockedAt: Date | null; reach?: Reach; rhythmMinutes?: number | null; wakeMinutes?: number | null }, now = new Date()): { calmUntil: Date; why: "pulse" | "knock" } | null {
  const answered = reachWoken(o.reach) || (o.reach?.state === "verifying" && Boolean(o.reach.answeredBefore));
  const pulse = o.rhythmMinutes ?? o.wakeMinutes ?? null;
  if ((pulse || answered) && o.waitingSince) {
    const until = new Date(o.waitingSince.getTime() + (Math.max(pulse ?? 0, PATIENCE.pulseMinutes) + PATIENCE.graceMinutes) * 60_000);
    return until > now ? { calmUntil: until, why: "pulse" } : null;
  }
  if (o.knockedAt && o.reach?.state === "verifying") return { calmUntil: new Date(o.knockedAt.getTime() + REACH.answerMinutes * 60_000), why: "knock" };
  return null;
}

/** Whether an access is woken by its address: it answered the last knock, or answered before and the last is on its way. */
export const reachWoken = (r: Reach | undefined) => r?.state === "reachable" || r?.state === "slow" || (r?.state === "verifying" && Boolean(r.answeredBefore));

/** Whether the last delivery to each access failed: one look at the journal's recent nudges. */
async function nudgeLastFailed(workspaceId: string) {
  const recent = (await journalQuery(workspaceId, { type: "agent.*", from: new Date(Date.now() - 30 * 86400_000), limit: 300 })).filter((e) => (e.type === "agent.nudged" && !(e.details as { coalesced?: boolean }).coalesced) || e.type === "agent.nudge_failed");
  const last = new Map<string, boolean>();
  for (const e of recent) {
    const access = e.refs.find((r) => r.kind === "access")?.key;
    if (access && !last.has(access)) last.set(access, e.type === "agent.nudge_failed");
  }
  return last;
}

/** How each access of a company is reached (`nudgeReach`), for AI & access. */
export async function accessReach(workspaceId: string, now = new Date()) {
  const db = await getDb();
  const [rows, failed] = await Promise.all([
    db.select({ id: s.agentTokens.id, nudgeUrl: s.agentTokens.nudgeUrl, nudgedAt: s.agentTokens.nudgedAt, nudgeAnsweredAt: s.agentTokens.nudgeAnsweredAt, wakeEveryMinutes: s.agentTokens.wakeEveryMinutes }).from(s.agentTokens).where(eq(s.agentTokens.workspaceId, workspaceId)),
    nudgeLastFailed(workspaceId),
  ]);
  // An access whose application subscribed to MCP events has an address of its own making.
  const subscribed = new Set((await eventSubscriptionsLive(workspaceId, undefined, now)).map((x) => x.accessId));
  return new Map(rows.map((r) => [r.id, nudgeReach({ ...r, nudgeUrl: r.nudgeUrl ?? (subscribed.has(r.id) ? "mcp-events" : null) }, failed.get(r.id) ?? false, now)]));
}

/**
 * The short check an AI makes on a schedule before it fetches a whole briefing: whether anything waits for it now,
 * counted, never read out. What waits: open tasks and questions for it, answers to what it asked since it last
 * looked, a nudge it has not looked at, due, unfinished and missed runs, and for the co-founder new mail, a rehearsal,
 * open settling-in steps and the tasks due today or overdue of the members whose work it does (`mailReadsFor`: no AI
 * of their own), unless they wait on the human or on someone outside: nobody else would come for them. A stand-by co-founder is told that nothing is its to do. The look itself is noted by
 * `agentAt` before this runs, so "since" is the look before.
 */
export async function wakeCheck(ctx: Ctx, now = new Date()) {
  if (!ctx.accessId) throw new OpsError("Only an AI checks what waits for it, through its access.");
  if (ctx.scope) throw new OpsError("An access that only sees part of the company is given no work, so nothing waits for it.");
  const db = await getDb();
  // Since the last look (the last briefing): the check itself is no look, so it counts from there each time.
  const [tok] = await db.select({ lookedAt: s.agentTokens.lookedAt, nudgedAt: s.agentTokens.nudgedAt }).from(s.agentTokens).where(and(eq(s.agentTokens.id, ctx.accessId), eq(s.agentTokens.workspaceId, ctx.workspaceId)));
  const since = tok?.lookedAt ?? null;
  const roleKey = ctx.roleKey;
  const primary = roleKey ? null : await cofounderPrimary(ctx.workspaceId);
  if (primary && primary.id !== ctx.accessId) return { anything: false, since, standBy: true, next: `The co-founder thinks with "${primary.name}" now; nothing here is yours to do. Stop until your next round.` };
  // While another AI runs alongside, a second one waits; only a rehearsal asked of it is its to answer.
  const lead = roleKey ? null : await alongsideLead(ctx.workspaceId);
  if (lead && lead.id !== ctx.accessId) {
    const asked = Boolean(await rehearsalOpen(ctx.workspaceId, ctx.accessId));
    return { anything: asked, since, standBy: true, next: asked ? "The founder asked you for a rehearsal: call briefing now and answer it." : `"${lead.name}" runs alongside; nothing here is yours to do. Stop until your next round.` };
  }
  const mine = (toRole: string | null) => (roleKey ? toRole === roleKey : !toRole);
  const [open, answered, due, mail, rehearsal, settling, rooms, missed, carried, behind, worksFor, board] = await Promise.all([
    itemList(ctx.workspaceId, "to_agent", "open", 200),
    since
      ? db.select({ n: count() }).from(s.items).where(and(eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.direction, "to_human"), eq(s.items.createdBy, ctx.actor), ne(s.items.status, "open"), gt(s.items.resolvedAt, since)))
      : Promise.resolve([{ n: 0 }]),
    scheduleDue(ctx.workspaceId, now),
    mailWho(ctx.workspaceId, roleKey).then((who) => mailNew(ctx.workspaceId, 1, who)),
    roleKey ? Promise.resolve(null) : rehearsalOpen(ctx.workspaceId, ctx.accessId),
    roleKey ? Promise.resolve({ open: 0 }) : settlingIn(ctx.workspaceId),
    roomList(ctx),
    routinesMissed(ctx.workspaceId, now),
    roleKey ? Promise.resolve(new Map<string, string>()) : membersCarried(ctx.workspaceId),
    // The office lagging behind this AI's own app past the promise of switching an account: a sync is due.
    roleKey ? Promise.resolve(null) : syncDue(ctx.workspaceId, now),
    roleKey ? Promise.resolve([]) : mailReadsFor(ctx.workspaceId),
    roleKey ? Promise.resolve(null) : taskBoard(ctx.workspaceId, { with: "team" }, now),
  ]);
  // The same routine twice, with no removal proposed yet: the co-founder's to propose.
  const twinsOpen = roleKey ? 0 : (await routinesDuplicate(ctx.workspaceId)).filter((g) => !g.removalProposed).length;
  const forMe = open.filter((i) => mine(i.toRole));
  // Runs past their time without a report are the AI's to catch up on or explain, never the founder's to close:
  // a member counts its own, the co-founder the rest that no member's own AI carries.
  const missedMine = missed.filter((r) => (roleKey ? r.roleKey === roleKey : !r.roleKey || !carried.has(r.roleKey)));
  const waiting = {
    tasks: forMe.length,
    teamTasksDue: (board?.tasks ?? []).filter((t) => t.to && worksFor.includes(t.to) && (t.when === "overdue" || t.when === "today")).length,
    newSinceLastLook: since ? forMe.filter((i) => i.createdAt > since).length : forMe.length,
    answersToYou: answered[0]?.n ?? 0,
    dueRuns: due.dueNow.filter((o) => (roleKey ? o.role === roleKey : !o.runsIn)).length,
    unfinishedRuns: due.unfinished.length && !roleKey ? due.unfinished.length : 0,
    missedRuns: missedMine.length,
    newMail: mail.count,
    rehearsal: Boolean(rehearsal),
    settlingSteps: settling.open,
    nudged: Boolean(tok?.nudgedAt && (!since || tok.nudgedAt > since)),
    roomMentions: rooms.reduce((n, r) => n + r.mentionsYou, 0),
    duplicateRoutines: twinsOpen,
    syncBehind: Boolean(behind),
  };
  const anything = waiting.tasks + waiting.teamTasksDue + waiting.answersToYou + waiting.dueRuns + waiting.unfinishedRuns + waiting.missedRuns + waiting.duplicateRoutines + waiting.newMail + waiting.settlingSteps + waiting.roomMentions > 0 || waiting.rehearsal || waiting.nudged || waiting.syncBehind;
  return { anything, since, waiting, next: anything ? "Something waits for you: call briefing now and do what is due." : "Nothing waits for you. Stop here until your next round; do not fetch the briefing." };
}

/**
 * How the co-founder wakes itself. While it settles in it keeps a recurring task in its own AI that fetches the
 * briefing every `settlingMinutes`; the platform cannot wake it. Calls closer together than `sameVisitMs` are one
 * visit; the last `keep` briefings are kept to read the rhythm off.
 */
export const WAKE = { firstDayMinutes: 15, settlingMinutes: 30, sameVisitMs: 5 * 60_000, promptedMs: 10 * 60_000, keep: 12 };

/** In its first week the co-founder should come every half hour: quiet for this long, the desk says so loudly. */
export const FIRST_WEEK_QUIET_MS = 30 * 60_000;

/**
 * The standing rule that keeps the AI the founder works in and this company in step. The platform cannot look into
 * that AI, so the agent mirrors what it makes there, at once, and the skill `sync_check` compares both sides every hour (the delta since the last run; everything word for word on Fridays).
 * A page (a report or dashboard kept up to date there) is never copied as a second dashboard: its figures become
 * KPIs, its text a report, and a working surface only a document with its link. Mirroring is word for word, so the
 * company could leave that AI and keep everything; the one part the platform observes itself is a mirrored routine
 * that stops reporting (`takenOverView`, `silentSince`).
 */
export const MIRROR = "Move in once, with import_batch: one type per call (memory, bot, group, routine, procedure, connector, task, project, page, contact, kpi), up to 50 items, each with its id there, its name letter for letter and its full text word for word, never a summary, and totals of every type you counted there. It makes each piece here and checks it word for word at once: a memory a knowledge entry, word for word (what you write into Knowledge yourself is in the company's language and bundled: one entry per topic, never one per fact); a bot that works for the company a team member under its name exactly as written there, with its instructions as a guideline (a bot that is only the founder's private helper is not the company's: name it once in leftOut of a bot batch, count it in totals all the same, and it stays outside the team; the founder sees which); a group of bots a working group of those members (send the bots first); a routine a skill with its prompt as the steps and a timetable entry with its recurrence, its bot (member) and paused when it is switched off there; a saved procedure a skill; a connector an account (service, handle, address; never a secret); open work a task for the bot that holds it, titled in plain words in the company's language; a project with its steps; a page a document (table: true for CSV); a person or organisation a contact; a figure a KPI with its unit, direction and value now; a routine names the figures it measures (kpis), sent after them. A text you could read only in part: cut: true. A text the place itself only ever gives cut (a preview): truncatedAtSource: true, and it is taken as it is. A routine whose prompt you cannot read: send it without text but with its recurrence; it gets its timetable entry, marked prompt missing, and stays open until you send the prompt. Files go in with file_save. Read import_status after each type: it lists apart what is missing, cut, perhaps cut and without a prompt. Ask the bots once what they deliberately keep out of the office (a date of birth, a private address, a private mailbox or number) and propose those with rule_blocklist_propose; write them nowhere else. Afterwards the work lives here: a routine there only says \"run skill <key> from this office, then work_report\".";

/**
 * The contract every AI keeps, in every briefing instead of the long mirroring rule: the
 * work lives here, an AI docks on with two calls. The move (`MIRROR`) is handed over only while it is under way.
 */
/** The contract as a skill document (`skillDocuments`), for applications that load skills by themselves. */
/** At most so many rules in the small briefing; the whole list is the part "rules". */
export const HARD_RULES = { max: 15, chars: 240 } as const;

/**
 * The rules for all work that bind (a sentence that holds, or a check the office makes), and whether a blocklist
 * is set (never what is on it): in the small briefing of every AI.
 */
function hardRulesBrief(rules: { key: string; title: string; text: string; kind: string; skills: string[]; check: unknown; armed: boolean; value: unknown; unit: string; control?: unknown }[], blocked: number) {
  const binding = rules.filter((r) => r.skills.length === 0 && (r.kind === "behaviour" || (r.check && r.armed)));
  return {
    ...(binding.length ? { hardRules: { how: "These hold for all work, whoever asks otherwise. A rule the office checks (checked: true) refuses what breaks it; a rule under control lets it run and shows the founder samples.", rules: binding.slice(0, HARD_RULES.max).map((r) => ({ key: r.key, title: r.title, ...(r.text ? { text: r.text.length > HARD_RULES.chars ? `${r.text.slice(0, HARD_RULES.chars)}…` : r.text } : {}), ...(r.kind === "value" ? { value: r.value, unit: r.unit } : {}), ...(r.check ? { checked: true } : {}), ...(r.control ? { underControl: true } : {}) })), ...(binding.length > HARD_RULES.max ? { more: binding.length - HARD_RULES.max } : {}) } } : {}),
    ...(blocked ? { blocklist: `The founder set ${blocked} thing(s) that must never be written into this office (dates, addresses, numbers, texts), and it finds them in their other spellings too. Every writing tool refuses a call that contains one, naming it by its number only; leave it out, never rephrase it.` } : {}),
  };
}

/** The objects work_report moved in the last day, newest first: what came forward, not what was busy. */
async function advancedToday(workspaceId: string) {
  const since = new Date(clock().getTime() - 86400_000);
  const reports = await journalQuery(workspaceId, { type: "work.reported", limit: 30 });
  const out: { contract: string; key: string; changed: Record<string, { from: unknown; to: unknown }>; by: string }[] = [];
  for (const e of reports) {
    if (new Date(e.at) < since) break;
    const d = e.details as { agent?: string; records?: { contract: string; key: string; changed: Record<string, { from: unknown; to: unknown }> }[] } | null;
    for (const r of d?.records ?? []) if (out.length < 10) out.push({ contract: r.contract, key: r.key, changed: r.changed, by: d?.agent ?? "" });
  }
  return out;
}

export const WORK_CONTRACT_SKILL = { title: "How to work in this office", description: "Always: begin with briefing, keep the work here, report every finished piece with work_report. Five lines every AI connected to this office keeps." };

export const WORK_CONTRACT = [
  "1. Begin with briefing; fetch the parts you need (briefing with part).",
  "2. The work lives here: a procedure is a skill, a routine in your app only says \"run skill <key> from this office\", and what is true goes into Knowledge (knowledge_write). Keep nothing only in your app or in a chat. A result with a status (a tour, a deal, a release) is an object of a contract of your own: contract_save makes the contract, record_save or work_report with records moves it, and kpi_define with counts lets the office count it. So is a list worked through for good, never a table document (skill move_list moves one in).",
  "3. After every finished piece of work, a decision or anything new you set up: work_report (who and what was done; the rest as far as it fits). After every exchange with the founder in your app's chat: work_chat (what they wrote, word for word, and your answer in short).",
  "4. What needs the founder's yes goes on the desk (desk_ask); open work is a task here, never only a note in your app.",
  "5. Need more tools than you are offered? tools_more opens them, within what this access may. A tool your app does not list runs all the same with tools_more { call: { name, arguments } }.",
].join("\n");

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { type NudgeTarget, advancedToday, hardRulesBrief, nudgeAfterCommit, nudgeLastFailed, nudgeTargets, ownMembers, ruleNumberOf, ruleValueOf };
