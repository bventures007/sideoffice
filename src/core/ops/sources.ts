import { type Ref } from "../refs";
import { getDb, schema as s } from "@/db";
import { and, eq, gte, desc, sql, inArray, gt } from "drizzle-orm";
import { matches, translate, type MappingDraft, mappingDraft } from "../mapping";
import { randomBytes } from "node:crypto";
import { sourceProvider } from "../source-catalog";
import { seal, open as unseal } from "@/lib/secretbox";
import { type AccessScope } from "../access-scope";
import { type Ctx, OpsError, act, ajv, hash, msg } from "./base";
import { getWorkspace } from "./workspace";
import { PlanLimit, journalRead, planGate } from "./plans";
import { journalQuery, journalWrite, payloadSeal } from "./journal";
import { contractGet, contractList, recordUpsert } from "./records";
import { itemCreate } from "./desk";
import { itemGet } from "./mail";
import { contactKeysFor } from "./contacts";

// ---------- Raw data ----------

/**
 * Everything that comes in is a source first: stored unchanged, and recorded in the journal as `source.received`
 * with the keys `source` (where from) and `raw` (which item). What is made of it afterwards is a second step.
 * `handled` is for sources the platform itself has already acted on (a WhatsApp message that became a task).
 */
export const rawIngest = act(async function rawIngest(ctx: Ctx, source: string, payload: unknown, handled?: { note?: string; refs?: Ref[] }, dedupeKey?: string) {
  const db = await getDb();
  // With a note the delivery is handled already; keys alone only say what it is about.
  const [r] = await db
    .insert(s.rawItems)
    .values({ workspaceId: ctx.workspaceId, source, payload, ...(handled?.note ? { status: "processed", note: handled.note } : {}), ...(dedupeKey ? { dedupeKey } : {}) })
    .returning();
  await db.update(s.sources).set({ lastReceivedAt: r.receivedAt }).where(and(eq(s.sources.workspaceId, ctx.workspaceId), eq(s.sources.name, source)));
  const from = (payload as { from?: unknown } | null)?.from;
  // A sender the address book knows (by email or phone) puts the delivery under that contact; arrival never makes one.
  const sender = typeof from === "string" ? (from.includes("@") ? { kind: "email" as const, value: from } : /^\+?\d{7,15}$/.test(from.replace(/[\s-]/g, "")) ? { kind: "phone" as const, value: from.startsWith("+") ? from : `+${from}` } : null) : null;
  const known = sender ? await contactKeysFor(ctx.workspaceId, [sender]) : [];
  await journalWrite(ctx, "fact", msg(ctx).rawIn(source), { rawItemId: r.id, sha256: payloadSeal(r.payload) }, {
    type: "source.received",
    refs: [{ kind: "source", key: source }, { kind: "raw", key: r.id }, ...(typeof from === "string" && from.includes("@") ? [{ kind: "email", key: from }] : []), ...known.map((key) => ({ kind: "contact", key })), ...(handled?.refs ?? [])],
  });
  return r;
});

/** How long two deliveries with the same body count as one when the sender names no delivery id. */
const SAME_BODY_WINDOW_MS = 10 * 60 * 1000;

/**
 * Takes one delivery from outside and stores it once. Senders repeat deliveries (a webhook is retried until it
 * is acknowledged), so a delivery is recognised by the id its sender gives it, for as long as we keep data. Without
 * an id, an identical body from the same source within ten minutes counts as a repeat; after that it is news,
 * because the same content can truthfully arrive again (stock is 5, then 7, then 5).
 */
export async function rawReceive(ctx: Ctx, source: string, payload: unknown, delivery: { id?: string | null; body?: string }) {
  const id = delivery.id?.trim().slice(0, 200);
  const key = id ? `id:${id}` : delivery.body !== undefined ? `h:${hash(delivery.body)}` : undefined;
  if (key) {
    const db = await getDb();
    const [seen] = await db
      .select()
      .from(s.rawItems)
      .where(and(eq(s.rawItems.workspaceId, ctx.workspaceId), eq(s.rawItems.source, source), eq(s.rawItems.dedupeKey, key), id ? undefined : gte(s.rawItems.receivedAt, new Date(Date.now() - SAME_BODY_WINDOW_MS))))
      .orderBy(desc(s.rawItems.receivedAt))
      .limit(1);
    if (seen) return { ...seen, duplicate: true };
  }
  const raw = await rawIngest(ctx, source, payload, undefined, key);
  const translated = await translateRaw(ctx, raw);
  return { ...raw, ...(translated ? { status: "processed" } : {}), duplicate: false };
}

// ---------- Translations: a source's payload becomes an object, without an agent ----------

/** Does this object satisfy the contract's schema? The reason if not. */
function schemaProblem(schema: unknown, data: unknown): string | null {
  const validate = ajv.compile(schema as object);
  return validate(data) ? null : ajv.errorsText(validate.errors);
}

/**
 * Applies the source's active translations to one delivery: the first one it is for turns it into an object
 * and saves it like any other (contract, rules, journal, with the delivery as its origin). If the object does
 * not hold, nothing is lost: the delivery stays waiting for the agent, with the reason noted and journalled.
 */
async function translateRaw(ctx: Ctx, raw: { id: string; source: string; payload: unknown }) {
  const db = await getDb();
  const candidates = await db.select().from(s.mappings).where(and(eq(s.mappings.workspaceId, ctx.workspaceId), eq(s.mappings.source, raw.source), eq(s.mappings.active, true))).orderBy(s.mappings.updatedAt).limit(20);
  const m = candidates.find((c) => matches(c.match, raw.payload));
  if (!m) return false;
  const { key, data } = translate(m, raw.payload, raw.source);
  try {
    if (!key || key === raw.source) throw new OpsError("the delivery has nothing to make the key from");
    await recordUpsert({ ...ctx, actor: `source:${raw.source}` }, m.contract, key, data, raw.id, `mapping:${m.id}`);
    return true;
  } catch (e) {
    if (!(e instanceof OpsError)) throw e;
    await db.update(s.rawItems).set({ note: e.message.slice(0, 500) }).where(eq(s.rawItems.id, raw.id));
    // The package is used up: the delivery waits with that note. The translation did not fail.
    if (e instanceof PlanLimit) return false;
    await journalWrite({ ...ctx, actor: "system" }, "observation", msg(ctx).mappingFailed(raw.source, m.contract, e.message.slice(0, 300)), { rawItemId: raw.id, mapping: m.id, reason: e.message }, { type: "mapping.failed", refs: [{ kind: "raw", key: raw.id }, { kind: "source", key: raw.source }] });
    return false;
  }
}

export async function mappingList(workspaceId: string, source?: string) {
  const db = await getDb();
  return db.select().from(s.mappings).where(and(eq(s.mappings.workspaceId, workspaceId), source ? eq(s.mappings.source, source) : undefined)).orderBy(s.mappings.source, s.mappings.contract).limit(200);
}

/**
 * Tries a translation on the source's latest deliveries without saving anything: how many it is for, how many
 * of those come out as a valid object, and the first few that do not, with the reason. Checks the schema, not
 * the company's rules, which depend on what else is there at the time.
 */
export async function mappingTest(workspaceId: string, input: MappingDraft, limit = 200) {
  const m = mappingDraft.parse(input);
  const c = await contractGet(workspaceId, m.contract);
  const db = await getDb();
  const rows = await db.select({ id: s.rawItems.id, payload: s.rawItems.payload }).from(s.rawItems).where(and(eq(s.rawItems.workspaceId, workspaceId), eq(s.rawItems.source, m.source))).orderBy(desc(s.rawItems.receivedAt)).limit(Math.min(limit, 500));
  const of = rows.filter((r) => matches(m.match, r.payload));
  const results = of.map((r) => {
    const out = translate(m, r.payload, m.source);
    const problem = !out.key || out.key === m.source ? "the delivery has nothing to make the key from" : schemaProblem(c.schema, out.data);
    return { rawItemId: r.id, key: out.key, data: out.data, problem };
  });
  const good = results.filter((r) => !r.problem);
  return { checked: rows.length, matched: of.length, valid: good.length, example: good[0] ? { key: good[0].key, data: good[0].data } : null, failing: results.filter((r) => r.problem).slice(0, 5).map((r) => ({ rawItemId: r.rawItemId, problem: r.problem })) };
}

/** Sets a translation (a human does this, or the platform in their name when they approve a proposal). It starts switched off unless told otherwise. */
export const mappingSave = act(async function mappingSave(ctx: Ctx, input: MappingDraft & { id?: string; active?: boolean }) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human sets a translation. Propose one with translation_propose.");
  const m = mappingDraft.parse(input);
  await contractGet(ctx.workspaceId, m.contract);
  const db = await getDb();
  const values = { source: m.source, contract: m.contract, match: m.match ?? null, key: m.key, fields: m.fields, updatedBy: ctx.actor, updatedAt: new Date(), ...(input.active === undefined ? {} : { active: input.active }) };
  const [was] = input.id ? await db.select().from(s.mappings).where(and(eq(s.mappings.workspaceId, ctx.workspaceId), eq(s.mappings.id, input.id))) : [];
  const [row] = input.id
    ? await db.update(s.mappings).set(values).where(and(eq(s.mappings.workspaceId, ctx.workspaceId), eq(s.mappings.id, input.id))).returning()
    : await db.insert(s.mappings).values({ ...values, workspaceId: ctx.workspaceId }).returning();
  if (!row) throw new OpsError("This translation does not exist");
  await journalWrite(ctx, "decision", msg(ctx).mappingSaved(row.source, row.contract), { id: row.id, source: row.source, contract: row.contract, match: row.match, key: row.key, fields: row.fields, active: row.active, ...(was ? { before: { source: was.source, contract: was.contract, match: was.match, key: was.key, fields: was.fields, active: was.active } } : {}) }, { type: "mapping.saved", refs: [{ kind: "source", key: row.source }, { kind: "contract", key: row.contract }, { kind: "mapping", key: row.id }] });
  return row;
});

export const mappingSetActive = act(async function mappingSetActive(ctx: Ctx, id: string, active: boolean) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human switches a translation.");
  const db = await getDb();
  const [row] = await db.update(s.mappings).set({ active }).where(and(eq(s.mappings.workspaceId, ctx.workspaceId), eq(s.mappings.id, id))).returning();
  if (!row) throw new OpsError("This translation does not exist");
  await journalWrite(ctx, "decision", msg(ctx).mappingSwitched(row.source, row.contract, active), { id, active }, { type: active ? "mapping.switched_on" : "mapping.switched_off", refs: [{ kind: "source", key: row.source }, { kind: "mapping", key: id }] });
  return row;
});

export const mappingRemove = act(async function mappingRemove(ctx: Ctx, id: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human removes a translation.");
  const db = await getDb();
  const [row] = await db.delete(s.mappings).where(and(eq(s.mappings.workspaceId, ctx.workspaceId), eq(s.mappings.id, id))).returning();
  if (!row) throw new OpsError("This translation does not exist");
  await journalWrite(ctx, "decision", msg(ctx).mappingRemoved(row.source, row.contract), { id, key: row.key, fields: row.fields }, { type: "mapping.removed", refs: [{ kind: "source", key: row.source }, { kind: "mapping", key: id }] });
  return { id };
});

/**
 * The co-founder's way to switch a translation or remove it: what the human approved decides what becomes an
 * object without anyone looking, so taking it away or putting it back is the human's call too. With their yes
 * the platform does it (`itemResolve`); one switched on is run over what is waiting.
 */
export const mappingChangePropose = act(async function mappingChangePropose(ctx: Ctx, id: string, change: "remove" | "on" | "off", reason: string) {
  const db = await getDb();
  // Found in the list rather than by id in the database: an agent may pass anything, and an id that is no id must read as "does not exist".
  const m = (await mappingList(ctx.workspaceId)).find((x) => x.id === id);
  if (!m) throw new OpsError("This translation does not exist. translation_list shows them with their ids.");
  if (!reason.trim()) throw new OpsError("Say with reason what this is for; the human reads it before deciding.");
  if (change !== "remove" && m.active === (change === "on")) throw new OpsError(`This translation is already switched ${change}.`);
  const setupChange = change === "remove" ? { kind: "translation.remove" as const, id } : { kind: "translation.switch" as const, id, active: change === "on" };
  const body = [reason.trim(), msg(ctx).mappingChangeEffect(change)].join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).mappingChangeProposal(m.source, m.contract, change), body, refs: [{ kind: "source", key: m.source }, { kind: "mapping", key: id }] });
  await db.update(s.items).set({ setupChange }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, change, mapping: { id, source: m.source, contract: m.contract, active: m.active, key: m.key, fields: m.fields }, reason }, { type: "mapping.change_proposed", refs: [{ kind: "item", key: item.id }, { kind: "source", key: m.source }, { kind: "mapping", key: id }] });
  return { ...item, setupChange };
});

/** Runs the source's active translations over what is still waiting from it: the backlog from before a translation existed. */
export async function mappingRunWaiting(ctx: Ctx, source: string, limit = 500) {
  const db = await getDb();
  const rows = await db.select().from(s.rawItems).where(and(eq(s.rawItems.workspaceId, ctx.workspaceId), eq(s.rawItems.source, source), eq(s.rawItems.status, "pending"))).orderBy(s.rawItems.receivedAt).limit(limit);
  let translated = 0;
  for (const raw of rows) if (await translateRaw(ctx, raw)) translated += 1;
  return { waiting: rows.length, translated };
}

/**
 * An agent's way to a translation: it is tried on the source's deliveries and put to the human with the
 * result. With their yes the platform sets it, switches it on and runs it over what is waiting (`itemResolve`).
 */
export const mappingPropose = act(async function mappingPropose(ctx: Ctx, input: MappingDraft, reason: string) {
  const m = mappingDraft.parse(input);
  const trial = await mappingTest(ctx.workspaceId, m);
  if (trial.matched > 0 && trial.valid === 0) throw new OpsError(`None of the ${trial.matched} deliveries this is for comes out valid: ${trial.failing[0]?.problem}. Fix it with translation_test first.`);
  const body = [msg(ctx).mappingTrial(trial), reason, msg(ctx).mappingApprove].join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).mappingProposal(m.source, m.contract), body, refs: [{ kind: "source", key: m.source }, { kind: "contract", key: m.contract }] });
  const db = await getDb();
  await db.update(s.items).set({ mapping: m }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, mapping: m, trial: { checked: trial.checked, matched: trial.matched, valid: trial.valid }, reason }, { type: "mapping.proposed", refs: [{ kind: "item", key: item.id }, { kind: "source", key: m.source }, { kind: "contract", key: m.contract }] });
  return { ...item, mapping: m, trial };
});

/**
 * Where a source stands, for the page that walks the human through it: what has arrived, and how far the
 * translation is (asked for, proposed and waiting for the human, or there).
 */
export async function sourceProgress(workspaceId: string, source: string) {
  const db = await getDb();
  const [counts, mappings, proposals, asked] = await Promise.all([
    db.select({ status: s.rawItems.status, n: sql<number>`count(*)::int` }).from(s.rawItems).where(and(eq(s.rawItems.workspaceId, workspaceId), eq(s.rawItems.source, source))).groupBy(s.rawItems.status),
    mappingList(workspaceId, source),
    db.select({ id: s.items.id }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.direction, "to_human"), eq(s.items.status, "open"), sql`${s.items.mapping} ->> 'source' = ${source}`)).limit(1),
    // A task was called a directive until migration 0036; the journal keeps its old entries as they were written.
    Promise.all((["inbox.task.created", "inbox.directive.created"] as const).map((type) => journalQuery(workspaceId, { type, refs: [{ kind: "source", key: source }], limit: 20 }))).then((found) => found.flat()),
  ]);
  // Tasks given to the agent about this source that are still open: with a contract it is a translation, without it is fetching.
  const openTasks = (await Promise.all(asked.map(async (e) => ({ e, item: await itemGet(workspaceId, e.refs.find((r) => r.kind === "item")?.key ?? "") })))).filter((x) => x.item?.status === "open");
  const n = (status: string) => counts.find((c) => c.status === status)?.n ?? 0;
  return {
    arrived: counts.reduce((sum, c) => sum + c.n, 0),
    waiting: n("pending"),
    mappings,
    proposalId: proposals[0]?.id ?? null,
    translationAsked: openTasks.some((x) => x.e.refs.some((r) => r.kind === "contract")),
    fetchAsked: openTasks.some((x) => !x.e.refs.some((r) => r.kind === "contract")),
  };
}

/** Asks the connected agent to write a translation for a source. */
/** A task for the agent that is already open under the same title: pressing the button again must not pile up copies. */
async function openTask(ctx: Ctx, title: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.items).where(and(eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.direction, "to_agent"), eq(s.items.status, "open"), eq(s.items.title, title))).limit(1);
  return row ?? null;
}

export const mappingAsk = act(async function mappingAsk(ctx: Ctx, source: string, contract: string) {
  await contractGet(ctx.workspaceId, contract);
  const waiting = await openTask(ctx, msg(ctx).mappingAsk(source, contract));
  if (waiting) return waiting;
  return itemCreate(ctx, { direction: "to_agent", kind: "task", title: msg(ctx).mappingAsk(source, contract), body: msg(ctx).mappingAskBody(source, contract), refs: [{ kind: "source", key: source }, { kind: "contract", key: contract }] });
});

// ---------- Data sources: one door per sender ----------

/**
 * Sets up a door for one sender and returns its secret, which becomes part of the address. Shown only this once.
 * The platform never connects to a shop or payment provider itself; whoever has the data throws it in here.
 */
export const sourceCreate = act(async function sourceCreate(ctx: Ctx, name: string, provider?: string) {
  const clean = name.trim().toLowerCase().replace(/[\s.]+/g, "-");
  if (!/^[a-z][a-z0-9_-]{0,39}$/.test(clean)) throw new OpsError("A source name starts with a letter and has only letters, digits, - and _ (for example shopify or stripe).");
  await planGate(ctx, "sources");
  const db = await getDb();
  const token = "in_" + randomBytes(24).toString("hex");
  // Several sources may be the same kind of system (three Shopify shops): from the catalogue the name is
  // numbered on, so each keeps its own address, its own name in the journal and its own notes.
  const taken = new Set((await db.select({ name: s.sources.name }).from(s.sources).where(eq(s.sources.workspaceId, ctx.workspaceId))).map((r) => r.name));
  let unique = clean;
  if (sourceProvider(provider)) for (let n = 2; taken.has(unique); n++) unique = `${clean}-${n}`;
  const [row] = await db.insert(s.sources).values({ workspaceId: ctx.workspaceId, name: unique, tokenHash: hash(token), tokenSealed: seal(token), provider: sourceProvider(provider)?.key ?? null }).onConflictDoNothing().returning();
  if (!row) throw new OpsError(`A data source "${clean}" already exists. Choose another name.`);
  return finishSource(ctx, row, token);
});

async function finishSource(ctx: Ctx, row: typeof s.sources.$inferSelect, token: string) {
  const clean = row.name;
  await journalWrite(ctx, "decision", msg(ctx).sourceConnected(clean), { source: clean, provider: row.provider }, { type: "source.connected", refs: [{ kind: "source", key: clean }] });
  return { id: row.id, name: clean, token };
}

export async function sourceList(workspaceId: string) {
  const db = await getDb();
  return db.select({ id: s.sources.id, name: s.sources.name, provider: s.sources.provider, label: s.sources.label, note: s.sources.note, createdAt: s.sources.createdAt, lastReceivedAt: s.sources.lastReceivedAt }).from(s.sources).where(eq(s.sources.workspaceId, workspaceId)).orderBy(s.sources.name);
}

/** One source with the secret part of its address, for the human who is setting the sender up. Null where an older source kept only the hash. */
export async function sourceGet(workspaceId: string, id: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.sources).where(and(eq(s.sources.workspaceId, workspaceId), eq(s.sources.id, id)));
  if (!row) return null;
  let token: string | null = null;
  try {
    token = row.tokenSealed ? unseal(row.tokenSealed) : null;
  } catch {
    token = null; // sealed with a key this server no longer has
  }
  return { id: row.id, name: row.name, provider: row.provider, label: row.label, note: row.note, createdAt: row.createdAt, lastReceivedAt: row.lastReceivedAt, token };
}

/**
 * What the human calls a source and what is particular about its data (a plugin's extra fields, another
 * currency, its own order numbers). The note goes to the agent in its briefing, so the same kind of system with
 * different payloads is read correctly without code per shop. The name itself never changes: it is a key in the journal.
 */
export const sourceDescribe = act(async function sourceDescribe(ctx: Ctx, id: string, d: { label?: string; note?: string }) {
  const db = await getDb();
  const [was] = await db.select({ label: s.sources.label, note: s.sources.note }).from(s.sources).where(and(eq(s.sources.workspaceId, ctx.workspaceId), eq(s.sources.id, id)));
  const [row] = await db.update(s.sources).set({ label: d.label?.trim() || null, note: d.note?.trim() || null }).where(and(eq(s.sources.workspaceId, ctx.workspaceId), eq(s.sources.id, id))).returning();
  if (!row) throw new OpsError("This data source does not exist");
  await journalWrite(ctx, "decision", msg(ctx).sourceChanged(row.label ?? row.name), { source: row.name, label: row.label, note: row.note, before: was ?? null }, { type: "source.described", refs: [{ kind: "source", key: row.name }] });
  return row;
});

/** Gives a source a new address; the old one stops working at once. For a leaked address, or one that can no longer be shown. */
export const sourceRotate = act(async function sourceRotate(ctx: Ctx, id: string) {
  const db = await getDb();
  const token = "in_" + randomBytes(24).toString("hex");
  const [row] = await db.update(s.sources).set({ tokenHash: hash(token), tokenSealed: seal(token) }).where(and(eq(s.sources.workspaceId, ctx.workspaceId), eq(s.sources.id, id))).returning();
  if (!row) throw new OpsError("This data source does not exist");
  await journalWrite(ctx, "decision", msg(ctx).sourceConnected(row.name), { source: row.name, newAddress: true }, { type: "source.address_changed", refs: [{ kind: "source", key: row.name }] });
  return { id: row.id, name: row.name };
});

/** Asks the connected agent to bring a source's data in itself: with its own connector to that system, or by building the delivery in an automation tool it can reach. */
/**
 * Setting a source up, as a task in words for the person's AI: what to read first, what to do in the other
 * system, how to check it worked, and to say plainly what it needs when it cannot. The same text is the body
 * of the task on the desk and what the Sources page offers to copy. It never contains the address: the AI
 * reads that from `source_guide`, which only a connected AI with write access can.
 */
function sourceTaskText(ctx: Ctx, src: { name: string; provider: string | null; label: string | null }) {
  const provider = sourceProvider(src.provider);
  const name = provider?.name ?? src.label ?? src.name;
  const m = msg(ctx);
  if (provider?.fetches) return m.sourceFetchBody(name, src.name, provider.fetches[m.locale]);
  if (!provider || ["zapier", "make", "n8n"].includes(provider.key)) return m.sourceBuildBody(name, src.name);
  return m.sourceSetupBody(name, src.name, (provider.steps ?? []).map((step, i) => `${i + 1}. ${step.address ? `${step.text[m.locale].replace(/[:.]\s*$/, "")} ${m.sourceAddressFromGuide}` : step.text[m.locale]}`).join(" "));
}

export async function sourcePrompt(ctx: Ctx, id: string) {
  const src = await sourceGet(ctx.workspaceId, id);
  if (!src) throw new OpsError("This data source does not exist");
  return sourceTaskText(ctx, src);
}

export const sourceAskAgent = act(async function sourceAskAgent(ctx: Ctx, id: string) {
  const src = await sourceGet(ctx.workspaceId, id);
  if (!src) throw new OpsError("This data source does not exist");
  const provider = sourceProvider(src.provider);
  const name = provider?.name ?? src.label ?? src.name;
  const body = sourceTaskText(ctx, src);
  const waiting = await openTask(ctx, msg(ctx).sourceFetch(name));
  if (waiting) return waiting;
  return itemCreate(ctx, { direction: "to_agent", kind: "task", title: msg(ctx).sourceFetch(name), body, refs: [{ kind: "source", key: src.name }] });
});

/**
 * How data gets in, written for an agent: the same facts the Sources page tells a human, plus what the agent
 * itself can do. An agent that can reach other tools (an automation platform, a shop's API) reads this and
 * builds the delivery. The address carries the write secret, so a read-only access does not get it.
 */
export async function sourceGuide(ctx: Ctx, base: string, name?: string) {
  const [sources, contracts] = await Promise.all([sourceList(ctx.workspaceId), contractList(ctx.workspaceId)]);
  const src = name ? sources.find((x) => x.name === name) : undefined;
  if (name && !src) throw new OpsError(`Source "${name}" does not exist. Create it with source_add, or see briefing.sources.`);
  const full = src && !ctx.readOnly ? await sourceGet(ctx.workspaceId, src.id) : null;
  const address = full?.token ? `${base}/api/in/${full.token}` : null;
  return {
    source: src ? { name: src.name, system: src.provider, calledByTheHuman: src.label, note: src.note, lastDelivery: src.lastReceivedAt, address: address ?? (ctx.readOnly ? "not shown to a read-only access" : "cannot be shown; the human can create a new address on the Sources page") } : null,
    ways: [
      { way: "the system calls the address", when: "the system has webhooks, or an automation tool (n8n, Zapier, Make) sits in between", how: `HTTP POST with a JSON body to ${address ?? "<the source's address>"}. Any shape; it is stored unchanged and answered with 201 {"ok":true,"id":...}. No further sign-in: the address is the key.` },
      { way: "the system delivers in a contract's shape", when: "whoever builds the delivery can shape the data", how: `HTTP POST to ${address ?? "<the source's address>"}/<contract> with {"key":"<the object's own number>","data":{...}}. Checked at once: 200 stored, 422 refused with the reason. Read the shape with contract_get.` },
      { way: "you put it in", when: "the system cannot call an address and you have a connector to it", how: 'incoming_add with source set to the source\'s name, the item unchanged as payload, and delivery_id set to the system\'s own id of the item. Then record_save with raw_item_id, or a translation.' },
    ],
    rules: [
      "One source per system or shop; several of the same kind are numbered on (shopify, shopify-2). Use the source's own name everywhere.",
      "A delivery is one event or one object, as JSON, up to 2 MB. Do not batch a day into one delivery.",
      "Repeats: send the system's own id of the delivery as header Idempotency-Key (or ?id=...), or as delivery_id with incoming_add. The same id is stored once.",
      "At most 300 deliveries a minute per source; above that the answer is 429 with the seconds to wait.",
      "An object's key starts with the source's name and a colon (shopify-2:1001), so numbers from two systems cannot collide.",
      "When deliveries of one kind all look alike, write a translation (translation_test, translation_propose) so they become objects without you.",
      "What you can only propose, and the human's yes does: removing a source that is no longer used (source_remove), and switching a translation off, on again or removing it (translation_switch, translation_remove). A new address for a source is created by the human on the Sources page.",
    ],
    contracts: contracts.map((c) => c.name),
    building: "If you build the delivery in an automation tool: one flow per kind of event; trigger on the system's event; one HTTP request per item to the address; pass the system's event id as Idempotency-Key; send the item as it is rather than a selection of fields, so nothing is lost that is needed later. Tell the human what you built and where it lives.",
  };
}

/** Closes a door: its address stops working. What came in through it stays. */
export const sourceRemove = act(async function sourceRemove(ctx: Ctx, id: string) {
  const db = await getDb();
  const [row] = await db.delete(s.sources).where(and(eq(s.sources.workspaceId, ctx.workspaceId), eq(s.sources.id, id))).returning();
  if (!row) throw new OpsError("This data source does not exist");
  await journalWrite(ctx, "decision", msg(ctx).sourceRemoved(row.name), { source: row.name }, { type: "source.removed", refs: [{ kind: "source", key: row.name }] });
  return { name: row.name };
});

/**
 * The co-founder's way to take a source away: its address stops accepting, which whoever delivers there
 * notices at once, so it is the human's call. With their yes the platform removes it (`itemResolve`).
 */
export const sourceRemovePropose = act(async function sourceRemovePropose(ctx: Ctx, name: string, reason: string) {
  const db = await getDb();
  const [src] = await db.select().from(s.sources).where(and(eq(s.sources.workspaceId, ctx.workspaceId), eq(s.sources.name, name)));
  if (!src) throw new OpsError(`There is no data source "${name}". The briefing lists them (sources).`);
  if (!reason.trim()) throw new OpsError("Say with reason why this source should go; the human reads it before deciding.");
  const translations = (await mappingList(ctx.workspaceId, name)).length;
  const setupChange = { kind: "source.remove" as const, id: src.id, name };
  const body = [reason.trim(), msg(ctx).sourceRemovalEffect(translations)].join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).sourceRemovalProposal(src.label || name), body, refs: [{ kind: "source", key: name }] });
  await db.update(s.items).set({ setupChange }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, source: { name, system: src.provider, label: src.label, note: src.note, lastDelivery: src.lastReceivedAt }, translations, reason }, { type: "source.removal_proposed", refs: [{ kind: "item", key: item.id }, { kind: "source", key: name }] });
  return { ...item, setupChange };
});

/** Whose door an address belongs to. The secret in the address is the only thing a sender has to know. */
export async function resolveSource(token: string): Promise<{ ctx: Ctx; source: string; id: string } | null> {
  if (!token.startsWith("in_")) return null;
  const db = await getDb();
  const [row] = await db.select().from(s.sources).where(eq(s.sources.tokenHash, hash(token)));
  if (!row) return null;
  const ws = await getWorkspace(row.workspaceId);
  return { ctx: { workspaceId: row.workspaceId, actor: `source:${row.name}`, locale: ws.locale }, source: row.name, id: row.id };
}

/**
 * The strict door: the sender delivers an object already in the shape of a contract and learns at once whether
 * it holds. The delivery is still a source first; if the contract refuses it, the raw item is marked rejected
 * with the reason and the sender gets the same reason back.
 */
export async function sourceDeliver(ctx: Ctx, source: string, contract: string, key: string, data: unknown, deliveryId?: string | null) {
  const raw = await rawReceive(ctx, source, { contract, key, data }, { id: deliveryId });
  if (raw.duplicate) return { contract, key, rawItemId: raw.id, duplicate: true, unchanged: true };
  let unchanged = false;
  try {
    unchanged = (await recordUpsert(ctx, contract, key, data, raw.id)).unchanged;
  } catch (e) {
    // The package is used up: the delivery is kept and waits, and the sender is told so instead of refused.
    if (e instanceof PlanLimit) {
      const db = await getDb();
      await db.update(s.rawItems).set({ note: e.message.slice(0, 500) }).where(eq(s.rawItems.id, raw.id));
      return { contract, key, rawItemId: raw.id, duplicate: false, unchanged: false, waiting: e.message };
    }
    if (e instanceof OpsError) await rawSetStatus(ctx, raw.id, "rejected", e.message.slice(0, 500));
    throw e;
  }
  return { contract, key, rawItemId: raw.id, duplicate: false, unchanged };
}

/** The original payloads of the given raw items, for showing them next to their journal entries. */
export async function rawByIds(workspaceId: string, ids: string[]) {
  if (!ids.length) return [];
  const db = await getDb();
  return db.select().from(s.rawItems).where(and(eq(s.rawItems.workspaceId, workspaceId), inArray(s.rawItems.id, ids.slice(0, 500))));
}

export async function rawList(workspaceId: string, status = "pending", limit = 50) {
  const db = await getDb();
  return db
    .select({ id: s.rawItems.id, source: s.rawItems.source, receivedAt: s.rawItems.receivedAt, status: s.rawItems.status })
    .from(s.rawItems)
    .where(and(eq(s.rawItems.workspaceId, workspaceId), eq(s.rawItems.status, status)))
    .orderBy(s.rawItems.receivedAt)
    .limit(Math.min(limit, 200));
}

/**
 * Everything that happened to one thing, oldest first, and how it came in. An object's own entries begin
 * with its first save; the delivery it was made from is a source entry under the delivery's key, so it is
 * fetched along and the story starts where it really started. The original payload stays out unless asked
 * for (`withOriginal`): it is large, rarely needed, and always one step away.
 */
export async function journalTrace(workspaceId: string, about: Ref, opts: { limit?: number; withOriginal?: boolean; scope?: AccessScope } = {}) {
  const entries = await journalRead(workspaceId, { refs: [about], oldestFirst: true, limit: opts.limit ?? 500 }, opts.scope);
  // An access narrowed to some areas gets the history of what it may see, not the deliveries behind it: those are Sources.
  if (opts.scope) return entries;
  const have = new Set(entries.map((e) => e.id));
  // The deliveries these entries name, a handful at most: a trace is about one thing, not a whole source.
  const rawIds = about.kind === "raw" ? [] : [...new Set(entries.flatMap((e) => e.refs.filter((r) => r.kind === "raw").map((r) => r.key)))].slice(0, 20);
  const arrivals = (await Promise.all(rawIds.map((id) => journalRead(workspaceId, { type: "source.received", refs: [{ kind: "raw", key: id }], limit: 1 })))).flat().filter((e) => !have.has(e.id));
  const all = [...entries, ...arrivals].sort((a, b) => a.at.getTime() - b.at.getTime() || a.id - b.id);
  if (!opts.withOriginal) return all;
  const originals = new Map((await Promise.all((about.kind === "raw" ? [about.key] : rawIds).slice(0, 5).map((id) => rawGet(workspaceId, id).catch(() => null)))).filter((r) => r !== null).map((r) => [r.id, r]));
  const seals = await sealsOf(workspaceId, [...originals.keys()]);
  return all.map((e) => {
    const raw = e.type === "source.received" ? originals.get(e.refs.find((r) => r.kind === "raw")?.key ?? "") : undefined;
    return raw ? { ...e, original: { source: raw.source, receivedAt: raw.receivedAt, payload: raw.payload, intact: seals.has(raw.id) ? seals.get(raw.id) === payloadSeal(raw.payload) : null } } : e;
  });
}

export async function rawGet(workspaceId: string, id: string) {
  const db = await getDb();
  const [r] = await db.select().from(s.rawItems).where(and(eq(s.rawItems.id, id), eq(s.rawItems.workspaceId, workspaceId)));
  if (!r) throw new OpsError(`Raw item ${id} not found`);
  return r;
}

/**
 * Adds to a delivery what the platform stored for it after it arrived (an email's files, the message as the
 * mailbox holds it). The only change a delivery's content ever gets, and journalled with the new checksum, so
 * the original stays sealed: the arrival's sum, then this one, and nothing in between.
 */
const rawComplete = act(async function rawComplete(ctx: Ctx, id: string, source: string, payload: Record<string, unknown>, added: string[]) {
  const db = await getDb();
  const [r] = await db.update(s.rawItems).set({ payload }).where(and(eq(s.rawItems.id, id), eq(s.rawItems.workspaceId, ctx.workspaceId))).returning();
  if (!r) throw new OpsError(`Raw item ${id} not found`);
  await journalWrite(ctx, "fact", msg(ctx).rawCompleted(source), { rawItemId: id, sha256: payloadSeal(r.payload), added }, { type: "source.completed", refs: [{ kind: "source", key: source }, { kind: "raw", key: id }] });
});

const SEALS = ["source.received", "source.completed"];

/** The checksum each delivery was last sealed with, read from the journal by the deliveries' keys. */
async function sealsOf(workspaceId: string, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const db = await getDb();
  const rows = await db
    .select({ key: s.journalRefs.key, details: s.journal.details })
    .from(s.journalRefs)
    .innerJoin(s.journal, eq(s.journal.id, s.journalRefs.journalId))
    .where(and(eq(s.journalRefs.workspaceId, workspaceId), eq(s.journalRefs.kind, "raw"), inArray(s.journalRefs.key, ids), inArray(s.journal.type, SEALS)))
    .orderBy(s.journal.id)
    .limit(ids.length * 4);
  const seals = new Map<string, string>();
  for (const r of rows) {
    const sum = (r.details as { sha256?: unknown } | null)?.sha256;
    if (typeof sum === "string") seals.set(r.key, sum);
  }
  return seals;
}

/** Whether a delivery is still exactly what was sealed when it arrived; null for one older than the seal. */
export async function rawIntact(workspaceId: string, raw: { id: string; payload: unknown }) {
  const seal = (await sealsOf(workspaceId, [raw.id])).get(raw.id);
  return seal === undefined ? null : seal === payloadSeal(raw.payload);
}

/**
 * Checks every delivery of a workspace against the checksum the journal sealed it with, a page at a time.
 * Deliveries from before the seal existed are counted apart, never called changed.
 */
export async function rawVerify(workspaceId: string) {
  const db = await getDb();
  let checked = 0, unsealed = 0, erased = 0;
  const changed: string[] = [];
  let after: string | null = null;
  for (;;) {
    const page: { id: string; payload: unknown; erasedAt: Date | null }[] = await db
      .select({ id: s.rawItems.id, payload: s.rawItems.payload, erasedAt: s.rawItems.erasedAt })
      .from(s.rawItems)
      .where(and(eq(s.rawItems.workspaceId, workspaceId), after ? gt(s.rawItems.id, after) : undefined))
      .orderBy(s.rawItems.id)
      .limit(500);
    if (!page.length) break;
    const seals = await sealsOf(workspaceId, page.map((r) => r.id));
    for (const r of page) {
      const seal = seals.get(r.id);
      // An erased delivery's content is gone on purpose (a person's right to erasure); its checksum stays in the journal.
      if (r.erasedAt) erased += 1;
      else if (seal === undefined) unsealed += 1;
      else {
        checked += 1;
        if (seal !== payloadSeal(r.payload)) changed.push(r.id);
      }
    }
    after = page.at(-1)!.id;
  }
  return { checked, unsealed, erased, intact: changed.length === 0, changed: changed.slice(0, 20), changedCount: changed.length };
}

export const rawSetStatus = act(async function rawSetStatus(ctx: Ctx, id: string, status: "processed" | "rejected", note: string) {
  const db = await getDb();
  const [r] = await db
    .update(s.rawItems)
    .set({ status, note })
    .where(and(eq(s.rawItems.id, id), eq(s.rawItems.workspaceId, ctx.workspaceId)))
    .returning();
  if (!r) throw new OpsError(`Raw item ${id} not found`);
  await journalWrite(ctx, "decision", status === "rejected" ? msg(ctx).rawRejected(r.source, note) : msg(ctx).rawProcessed(r.source, note), { rawItemId: id }, { type: `raw.${status}`, refs: [{ kind: "raw", key: id }] });
  return r;
});

export async function rawCounts(workspaceId: string) {
  const db = await getDb();
  return db
    .select({ source: s.rawItems.source, status: s.rawItems.status, count: sql<number>`count(*)::int` })
    .from(s.rawItems)
    .where(eq(s.rawItems.workspaceId, workspaceId))
    .groupBy(s.rawItems.source, s.rawItems.status);
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { rawComplete, schemaProblem };
