import { type Ref, normalise } from "../refs";
import { AsyncLocalStorage } from "node:async_hooks";
import { getDb, schema as s, atomic, serial } from "@/db";
import { and, eq, sql, desc, inArray, gt, type SQL, gte, lt, or, ilike } from "drizzle-orm";
import { digest, open as unseal, seal, dataKey, sealWith, openWith } from "@/lib/secretbox";
import { randomBytes } from "node:crypto";
import { type AccessScope, scopePeriod, scopeMailboxes } from "../access-scope";
import { type Ctx, hash } from "./base";
import { seedClock } from "./operator";
import { recordInPeriod } from "./records";
import { fileScopeWhere } from "./files";
import { contactIdNormal } from "./contacts";
import { historyStart } from "./plans";
import { productEvent } from "./product";

// ---------- Journal ----------

export const JOURNAL_KINDS = ["fact", "decision", "action", "observation"] as const;
export type JournalKind = (typeof JOURNAL_KINDS)[number];

/** Every entry says what happened (`type`, a dotted name) so it can be found; `refs` are the business keys it is about. */
export type Stamp = { type: string; refs?: Ref[] };

const why = new AsyncLocalStorage<string | undefined>();
/** Runs something with a reason attached: every journal entry written inside carries it. Used where the reason arrives beside the call (an agent's tool call). */
export const withReason = <T>(reason: string | undefined, fn: () => Promise<T>) => why.run(reason?.trim() || undefined, fn);

/** JSON with its keys in order, so the same content always gives the same text whatever order the database returns it in. */
const canonical = (v: unknown): unknown => (Array.isArray(v) ? v.map(canonical) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canonical((v as Record<string, unknown>)[k])])) : v);

/**
 * The checksum of a delivery as it is stored: JSON with its keys in order, so the database's own way of keeping
 * it does not change the sum. Written into the entry that records the delivery, it seals the original too.
 */
const payloadSeal = (payload: unknown) => hash(JSON.stringify(canonical(JSON.parse(JSON.stringify(payload ?? null)))));

/** The hash that seals an entry: its content, its keys and the hash of the entry before it. Changing any of them later shows. */
function entryHash(prev: string | null, e: { workspaceId: string; at: Date; actor: string; kind: string; type: string | null; summary: string; details: unknown }, refs: Ref[]) {
  const keys = refs.map((r) => `${r.kind}\u0000${r.key}`).sort();
  return hash(JSON.stringify([prev, e.workspaceId, e.at.toISOString(), e.actor, e.kind, e.type ?? "", e.summary, canonical(JSON.parse(JSON.stringify(e.details ?? null))), keys]));
}

type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>["transaction"]>[0]>[0];

/** Entries from before the chain existed are sealed once, in order, without changing a word of them. */
async function sealEarlier(tx: Tx | Awaited<ReturnType<typeof getDb>>, workspaceId: string) {
  for (;;) {
    const open = await tx.select().from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), sql`${s.journal.hash} is null`)).orderBy(s.journal.id).limit(500);
    if (!open.length) return;
    const [before] = await tx.select({ hash: s.journal.hash }).from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), sql`${s.journal.hash} is not null`)).orderBy(desc(s.journal.id)).limit(1);
    const refs = await tx.select().from(s.journalRefs).where(and(eq(s.journalRefs.workspaceId, workspaceId), inArray(s.journalRefs.journalId, open.map((e) => e.id))));
    const by = Map.groupBy(refs, (r) => r.journalId);
    let prev = before?.hash ?? null;
    for (const e of open) {
      const sealed = entryHash(prev, e, by.get(e.id) ?? []);
      await tx.update(s.journal).set({ prevHash: prev, hash: sealed }).where(eq(s.journal.id, e.id));
      prev = sealed;
    }
  }
}

/** Kinds of key that are a person's identifier: never stored as such in the journal's index, but as a token. */
export const PERSONAL_REF_KINDS = new Set(["email", "phone", "handle"]);

/** A key that is an email address, whatever its kind (a customer kept under their address): tokenised like an email. */
const EMAIL_KEY = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const tokenised = (r: Ref) => PERSONAL_REF_KINDS.has(r.kind) || EMAIL_KEY.test(r.key.trim());

/** An identifier as it is looked up: an email lower-case, a phone in international form where it can be read as one. */
function refValue(kind: string, key: string) {
  const v = key.trim();
  if (kind === "email" || EMAIL_KEY.test(v)) return v.toLowerCase().replace(/^mailto:/, "");
  if (kind === "phone") { const n = contactIdNormal("phone", v); return "value" in n ? n.value : v; }
  if (kind === "handle") { const n = contactIdNormal("handle", v); return "value" in n ? n.value : v.toLowerCase(); }
  return v;
}

/** The digest an identifier is found by. Its kind is not part of it, so an erasure finds the identifier under every kind it was kept as (an email as `email`, as a customer's key). */
const refDigest = (workspaceId: string, kind: string, key: string) => digest(`${workspaceId}\u0000${refValue(kind, key)}`);

/**
 * The token that stands for an identifier in the journal's index: found by a keyed digest, made on first use when
 * `make`. Null when the identifier has none (never written, or erased).
 */
async function refToken(workspaceId: string, kind: string, key: string, make: boolean): Promise<string | null> {
  const db = await getDb();
  const d = refDigest(workspaceId, kind, key);
  const [row] = await db.select({ token: s.refTokens.token }).from(s.refTokens).where(and(eq(s.refTokens.workspaceId, workspaceId), eq(s.refTokens.kind, kind), eq(s.refTokens.digest, d)));
  if (row || !make) return row?.token ?? null;
  const token = `t_${randomBytes(12).toString("base64url")}`;
  const [made] = await db.insert(s.refTokens).values({ workspaceId, kind, digest: d, token }).onConflictDoNothing().returning({ token: s.refTokens.token });
  return made?.token ?? (await refToken(workspaceId, kind, key, false));
}

/** Refs as the journal's index holds them: identifiers swapped for their tokens. */
async function refsToStore(workspaceId: string, refs: Ref[]) {
  if (!refs.some(tokenised)) return refs;
  const out: Ref[] = [];
  for (const r of refs) out.push(tokenised(r) ? { kind: r.kind, key: (await refToken(workspaceId, r.kind, r.key, true))! } : r);
  return normalise(out);
}

/**
 * The keys under which the index may hold a ref: an identifier's token (and, for entries written before tokens,
 * the identifier as it was written), any other key as it is. An identifier without a token finds nothing new.
 */
async function refsToFind(workspaceId: string, ref: Ref): Promise<string[]> {
  if (!tokenised(ref)) return [ref.key];
  const token = await refToken(workspaceId, ref.kind, ref.key, false);
  return [...new Set([...(token ? [token] : []), ref.key, refValue(ref.kind, ref.key)])];
}

/**
 * Tokens read back as the keys they stand for, where the current state still names that key (the key index of what
 * is there now, which is not sealed): for a person shown to the human, never written anywhere. A token whose key
 * is no longer there, or was erased, stays a token.
 */
async function untoken(workspaceId: string, kind: string, keys: string[]) {
  const tokens = keys.filter((k) => k.startsWith("t_"));
  if (!tokens.length) return keys;
  const db = await getDb();
  const known = [
    ...(await db.selectDistinct({ key: s.recordRefs.key }).from(s.recordRefs).where(and(eq(s.recordRefs.workspaceId, workspaceId), eq(s.recordRefs.kind, kind))).limit(2000)).map((r) => r.key),
    ...(await db.selectDistinct({ key: s.records.key }).from(s.records).where(and(eq(s.records.workspaceId, workspaceId), eq(s.records.contract, kind))).limit(2000)).map((r) => r.key),
    ...(PERSONAL_REF_KINDS.has(kind) ? (await db.select({ value: s.contactIds.value }).from(s.contactIds).where(and(eq(s.contactIds.workspaceId, workspaceId), eq(s.contactIds.kind, kind))).limit(2000)).map((r) => r.value) : []),
  ].filter((k) => tokenised({ kind, key: k }));
  const byDigest = new Map(known.map((k) => [refDigest(workspaceId, kind, k), k]));
  if (!byDigest.size) return keys;
  const rows = await db.select({ token: s.refTokens.token, digest: s.refTokens.digest }).from(s.refTokens).where(and(eq(s.refTokens.workspaceId, workspaceId), eq(s.refTokens.kind, kind), inArray(s.refTokens.digest, [...byDigest.keys()])));
  const back = new Map(rows.map((r) => [r.token, byDigest.get(r.digest)!]));
  return keys.map((k) => back.get(k) ?? k);
}

/** Takes an identifier out of the lookup, so it no longer finds the entries written about it (erasure). */
async function refForget(workspaceId: string, kind: string, key: string) {
  const db = await getDb();
  const d = refDigest(workspaceId, kind, key);
  await db.delete(s.refTokens).where(and(eq(s.refTokens.workspaceId, workspaceId), eq(s.refTokens.kind, kind), eq(s.refTokens.digest, d)));
}

// ---------- Personal data and free text in the journal: sealed so a person can be erased ----------

/** Shown where sealed data of an erased person stood, and where a shredded text stood. */
export const ERASED = "[erased]";
export const REMOVED = "[removed]";

/**
 * Marks a value as a person's data in an entry about to be written: `journalWrite` seals it with that contact's key
 * (`subject_keys`). Without a contact it is sealed as free text of the entry. An organisation is no subject.
 */
export const personal = (subject: string | null | undefined, value: unknown) => (value == null || value === "" ? value : subject ? { $personal: subject, value } : freeText(value));
/** Marks free text (a reason, a message, a document's content): sealed with a key of the entry's own (`entry_keys`). */
export const freeText = (value: unknown) => (value == null || value === "" ? value : { $text: true, value });

const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const hasAny = (v: unknown, keys: string[]): boolean => (Array.isArray(v) ? v.some((x) => hasAny(x, keys)) : isObj(v) ? keys.some((k) => k in v) || Object.values(v).some((x) => hasAny(x, keys)) : false);
async function mapDeep(v: unknown, fn: (o: Record<string, unknown>) => Promise<unknown | undefined>): Promise<unknown> {
  if (Array.isArray(v)) { const out = []; for (const x of v) out.push(await mapDeep(x, fn)); return out; }
  if (!isObj(v)) return v;
  const done = await fn(v);
  if (done !== undefined) return done;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) out[k] = await mapDeep(x, fn);
  return out;
}
/** The value as the caller wrote it, marks taken off. */
const plainOf = (v: unknown): unknown => (Array.isArray(v) ? v.map(plainOf) : isObj(v) ? ("$personal" in v || v.$text === true ? plainOf(v.value) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plainOf(x)]))) : v);

/** A person's data key, made on first use; null once they are erased. */
async function subjectKey(workspaceId: string, subject: string, make: boolean): Promise<Buffer | null> {
  const db = await getDb();
  const [row] = await db.select().from(s.subjectKeys).where(and(eq(s.subjectKeys.workspaceId, workspaceId), eq(s.subjectKeys.subject, subject)));
  if (row) return row.key ? Buffer.from(unseal(row.key), "base64") : null;
  if (!make) return null;
  await db.insert(s.subjectKeys).values({ workspaceId, subject, key: seal(dataKey().toString("base64")) }).onConflictDoNothing();
  return subjectKey(workspaceId, subject, false);
}

/** Seals what is marked in an entry's details; returns the sealed details and the entry key made for them, if any. */
async function sealMarks(workspaceId: string, details: unknown) {
  if (!hasAny(details, ["$personal", "$text"])) return { details, entryKey: null as string | null };
  const db = await getDb();
  let entry: { id: string; key: Buffer } | null = null;
  const sealed = await mapDeep(details, async (o) => {
    if (typeof o.$personal === "string") {
      const key = await subjectKey(workspaceId, o.$personal, true);
      return key ? { $sealed: o.$personal, v: sealWith(key, JSON.stringify(o.value ?? null)) } : { $erased: o.$personal };
    }
    if (o.$text === true) {
      if (!entry) {
        entry = { id: `k_${randomBytes(9).toString("base64url")}`, key: dataKey() };
        await db.insert(s.entryKeys).values({ workspaceId, id: entry.id, key: seal(entry.key.toString("base64")) });
      }
      return { $entry: entry.id, v: sealWith(entry.key, JSON.stringify(o.value ?? null)) };
    }
    return undefined;
  });
  return { details: sealed, entryKey: (entry as { id: string } | null)?.id ?? null };
}

/**
 * Opens what is sealed in entries' details, for reading: a person's data with their key, free text with its entry's
 * key. What can no longer be opened reads as `ERASED` or `REMOVED`. One query per kind of key for all entries.
 */
export async function journalOpen<T extends { details?: unknown }>(workspaceId: string, entries: T[]): Promise<T[]> {
  const shut = entries.filter((e) => hasAny(e.details, ["$sealed", "$entry", "$erased"]));
  if (!shut.length) return entries;
  const subjects = new Set<string>(), keyIds = new Set<string>();
  const collect = (v: unknown): void => { if (Array.isArray(v)) v.forEach(collect); else if (isObj(v)) { if (typeof v.$sealed === "string") subjects.add(v.$sealed); else if (typeof v.$entry === "string") keyIds.add(v.$entry); else Object.values(v).forEach(collect); } };
  shut.forEach((e) => collect(e.details));
  const db = await getDb();
  const [sk, ek] = await Promise.all([
    subjects.size ? db.select().from(s.subjectKeys).where(and(eq(s.subjectKeys.workspaceId, workspaceId), inArray(s.subjectKeys.subject, [...subjects]))) : Promise.resolve([]),
    keyIds.size ? db.select().from(s.entryKeys).where(and(eq(s.entryKeys.workspaceId, workspaceId), inArray(s.entryKeys.id, [...keyIds]))) : Promise.resolve([]),
  ]);
  const keyOf = new Map<string, Buffer | null>([...sk.map((r) => [`s:${r.subject}`, r.key ? Buffer.from(unseal(r.key), "base64") : null] as const), ...ek.map((r) => [`e:${r.id}`, r.key ? Buffer.from(unseal(r.key), "base64") : null] as const)]);
  const read = (key: Buffer | null | undefined, v: unknown, gone: string) => { if (!key || typeof v !== "string") return gone; try { return JSON.parse(openWith(key, v)); } catch { return gone; } };
  const open = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(open);
    if (!isObj(v)) return v;
    if (typeof v.$sealed === "string") return read(keyOf.get(`s:${v.$sealed}`), v.v, ERASED);
    if (typeof v.$entry === "string") return read(keyOf.get(`e:${v.$entry}`), v.v, REMOVED);
    if (typeof v.$erased === "string") return ERASED;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, open(x)]));
  };
  return entries.map((e) => (shut.includes(e) ? { ...e, details: open(e.details) } : e));
}

/** A saved object's data as its entry holds it: the fields its contract marks personal sealed for its contact. */
function personalFields(schema: unknown, data: unknown) {
  const props = isObj(schema) && isObj(schema.properties) ? schema.properties : null;
  if (!props || !isObj(data)) return data;
  const marked = Object.keys(props).filter((k) => isObj(props[k]) && (props[k] as Record<string, unknown>)["x-personal"] === true && data[k] != null && data[k] !== "");
  if (!marked.length) return data;
  const subject = typeof data.contact === "string" ? data.contact : null;
  return { ...data, ...Object.fromEntries(marked.map((k) => [k, personal(subject, data[k])])) };
}

/**
 * Writes one entry to the flight recorder. `stamp.type` names what happened, `stamp.refs` the business keys it is
 * about; the keys go into the index so the entry is found by order, article, customer and time range.
 * The entry is chained to the workspace's previous one by a hash, and carries the reason and origin of the
 * action where there is one. The database refuses to change or delete it afterwards.
 */
export async function journalWrite(ctx: Ctx, kind: JournalKind, summary: string, details: unknown, stamp: Stamp) {
  const reason = ctx.reason?.trim() || why.getStore();
  const extra = { ...(reason ? { reason: freeText(reason) } : {}), ...(ctx.because ? { because: `${ctx.because.kind}:${ctx.because.key}` } : {}) };
  const body = Object.keys(extra).length ? { ...(details && typeof details === "object" && !Array.isArray(details) ? details : details == null ? {} : { value: details }), ...extra } : (details ?? null);
  // Who wrote it: a team member's access stamps its key as `by`, so its desk finds everything it did (`memberFeed`).
  const given = normalise([...(stamp.refs ?? []), ...(ctx.because ? [ctx.because] : []), ...(ctx.roleKey ? [{ kind: "by", key: ctx.roleKey }] : [])]);
  // In the transaction of the action that wrote the change, so both are committed together; one entry at a time.
  return atomic(() => serial(async () => {
    // A person's identifier is never a readable key in the index: it stands there as its token.
    const refs = await refsToStore(ctx.workspaceId, given);
    const tx = await getDb();
    // One writer per workspace at a time, so the chain has exactly one next link.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.workspaceId}))`);
    await sealEarlier(tx, ctx.workspaceId);
    const [last] = await tx.select({ hash: s.journal.hash, at: s.journal.at }).from(s.journal).where(eq(s.journal.workspaceId, ctx.workspaceId)).orderBy(desc(s.journal.id)).limit(1);
    // Time never runs backwards within a workspace: the order of the chain is the order of time.
    const now = seedClock.getStore() ?? new Date();
    const at = last && now.getTime() <= last.at.getTime() ? new Date(last.at.getTime() + 1) : now;
    // What is a person's, and free text, is sealed before the hash: the chain is over what is stored.
    const sealed = await sealMarks(ctx.workspaceId, body);
    const entry = { workspaceId: ctx.workspaceId, at, actor: ctx.actor, kind, type: stamp.type, summary, details: sealed.details };
    const prev = last?.hash ?? null;
    const [e] = await tx.insert(s.journal).values({ ...entry, prevHash: prev, hash: entryHash(prev, entry, refs) }).returning();
    if (refs.length) await tx.insert(s.journalRefs).values(refs.map((r) => ({ ...r, workspaceId: ctx.workspaceId, at: e.at, journalId: e.id }))).onConflictDoNothing();
    if (sealed.entryKey) await tx.update(s.entryKeys).set({ journalId: e.id }).where(and(eq(s.entryKeys.workspaceId, ctx.workspaceId), eq(s.entryKeys.id, sealed.entryKey)));
    // An AI the person connected (never a worker or the platform itself) wrote here: a step of the operator's funnel.
    if (ctx.accessId && ctx.actor.startsWith("agent:")) await productEvent(ctx.workspaceId, "first_agent_entry", { type: stamp.type });
    return { ...e, details: plainOf(body), refs };
  }));
}

/**
 * Walks a workspace's chain from the first entry and checks every link: that each entry still hashes to what
 * was sealed, and that it points at the entry before it. Says where the chain breaks, if it does.
 */
export async function journalVerify(workspaceId: string) {
  const db = await getDb();
  let prev: string | null = null, entries = 0, unsealed = 0, brokenAt: number | null = null;
  // The chain runs in the order the entries were written, which within a workspace is the order of their ids.
  let after = 0;
  for (;;) {
    const page: (typeof s.journal.$inferSelect)[] = await db.select().from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), gt(s.journal.id, after))).orderBy(s.journal.id).limit(1000);
    if (!page.length) break;
    const refs = await db.select().from(s.journalRefs).where(and(eq(s.journalRefs.workspaceId, workspaceId), inArray(s.journalRefs.journalId, page.map((e) => e.id))));
    const by = Map.groupBy(refs, (r) => r.journalId);
    for (const e of page) {
      entries += 1;
      if (!e.hash) { unsealed += 1; continue; }
      if (brokenAt === null && (e.prevHash !== prev || e.hash !== entryHash(prev, e, by.get(e.id) ?? []))) brokenAt = e.id;
      prev = e.hash;
    }
    after = page.at(-1)!.id;
  }
  return { entries, unsealed, intact: brokenAt === null, brokenAt, head: prev };
}

export type JournalQuery = { refs?: Ref[]; type?: string; from?: Date; to?: Date; limit?: number; oldestFirst?: boolean; /** Only entries before this one (a page's cursor). */ beforeId?: number };

/**
 * The fast way into the flight recorder: by business key and time range. With refs it walks the key index
 * (all given keys must match); without, the workspace's time index. `type` may end in ".*" for a whole family.
 */
/** For an entry about an object that is gone: whether the date it carries lies in the period (see `recordInPeriod`). */
function entryInPeriod(workspaceId: string, scope: AccessScope) {
  if (!scope.from && !scope.to) return sql``;
  const j = s.journal;
  const from = scope.from ?? "0000-01-01";
  const to = scope.to ?? "9999-12-31";
  const key = (kind: string, pattern: string, len: number) =>
    sql`(select min(left(jr.key, ${len})) from journal_refs jr where jr.workspace_id = ${workspaceId} and jr.journal_id = ${j.id} and jr.kind = ${kind} and jr.key ~ ${pattern})`;
  const day = key("day", "^\\d{4}-\\d{2}-\\d{2}", 10);
  const month = key("month", "^\\d{4}-\\d{2}", 7);
  return sql` and (case
    when ${day} is not null then ${day} between ${from} and ${to}
    when ${month} is not null then ${month} between ${from.slice(0, 7)} and ${to.slice(0, 7)}
    else to_char(${j.at} at time zone 'UTC', 'YYYY-MM-DD') between ${from} and ${to}
  end)`;
}

/**
 * Which journal entries an access narrowed by `scope` may read: the history of what it may see, and nothing
 * else. The saves and removals of objects it may see (their whole history, whenever written), what happened to
 * its files and documents, and mail sent from its mailboxes within its period. An object that was removed keeps its history
 * by the date its entries carry; a file or document no longer there has none. Every other entry, of whatever area, stays out, because an entry holds a
 * full object and its keys.
 */
function journalScopeWhere(workspaceId: string, scope: AccessScope | undefined) {
  if (!scope) return undefined;
  const j = s.journal;
  const keyOf = (kind: SQL) => sql`(select jr.key from journal_refs jr where jr.workspace_id = ${workspaceId} and jr.journal_id = ${j.id} and jr.kind = ${kind} limit 1)`;
  const parts: SQL[] = [];
  if (scope.areas.includes("books")) {
    const contract = sql`split_part(${j.type}, '.', 1)`;
    const kinds = scope.contracts ? sql` and ${contract} in (${sql.join([...scope.contracts, ""].map((c) => sql`${c}`), sql`, `)})` : sql``;
    const period = recordInPeriod(workspaceId, scope);
    const where = sql`${s.records.workspaceId} = ${workspaceId} and ${s.records.contract} = ${contract} and ${s.records.key} = ${keyOf(contract)}`;
    const there = sql`exists (select 1 from ${s.records} where ${where}${period ? sql` and ${period}` : sql``})`;
    // An object that is gone counts by the date its entry carries (key `day`, else `month`, else when it was written).
    const isContract = sql`exists (select 1 from ${s.contracts} where ${s.contracts.workspaceId} = ${workspaceId} and ${s.contracts.name} = ${contract})`;
    const gone = sql`(${isContract} and ${keyOf(contract)} is not null and not exists (select 1 from ${s.records} where ${where})${entryInPeriod(workspaceId, scope)})`;
    parts.push(sql`(${j.type} ~ '\\.(saved|removed)$'${kinds} and (${there} or ${gone}))`);
  }
  if (scope.areas.includes("files")) {
    const where = fileScopeWhere(workspaceId, scope);
    parts.push(sql`(${j.type} in ('file.stored', 'file.attached', 'file.detached') and exists (select 1 from ${s.files} where ${s.files.workspaceId} = ${workspaceId} and ${s.files.id}::text = ${keyOf(sql`'file'`)}${where ? sql` and ${where}` : sql``}))`);
  }
  if (scope.areas.includes("documents")) {
    const { after, before } = scopePeriod(scope);
    parts.push(sql`(starts_with(${j.type}, 'document.') and exists (select 1 from ${s.documents} where ${s.documents.workspaceId} = ${workspaceId} and ${s.documents.id}::text = ${keyOf(sql`'document'`)}${after ? sql` and ${s.documents.createdAt} >= ${after.toISOString()}::timestamptz` : sql``}${before ? sql` and ${s.documents.createdAt} < ${before.toISOString()}::timestamptz` : sql``}))`);
  }
  const boxes = scopeMailboxes(scope);
  if (boxes === null || boxes.length) {
    const { after, before } = scopePeriod(scope);
    parts.push(sql`(${j.type} = 'email.sent'${boxes ? sql` and lower(${j.details}->>'account') in (${sql.join(boxes.map((b) => sql`${b}`), sql`, `)})` : sql``}${after ? sql` and ${j.at} >= ${after.toISOString()}::timestamptz` : sql``}${before ? sql` and ${j.at} < ${before.toISOString()}::timestamptz` : sql``})`);
  }
  return parts.length ? sql`(${sql.join(parts, sql` or `)})` : sql`false`;
}

export async function journalQuery(workspaceId: string, q: JournalQuery = {}, scope?: AccessScope) {
  const db = await getDb();
  const limit = Math.min(q.limit ?? 100, 1000);
  const refs = await Promise.all(normalise(q.refs ?? []).map(async (r) => ({ kind: r.kind, keys: await refsToFind(workspaceId, r) })));
  const family = q.type?.endsWith(".*") ? q.type.slice(0, -1) : null;
  const typeFilter = !q.type ? undefined : family ? sql`starts_with(${s.journal.type}, ${family})` : eq(s.journal.type, q.type);
  let rows;
  if (refs.length) {
    const [first, ...rest] = refs;
    const r = s.journalRefs;
    rows = await db
      .select({ entry: s.journal })
      .from(r)
      .innerJoin(s.journal, eq(s.journal.id, r.journalId))
      .where(
        and(
          eq(r.workspaceId, workspaceId),
          eq(r.kind, first.kind),
          first.keys.length === 1 ? eq(r.key, first.keys[0]) : inArray(r.key, first.keys),
          q.from ? gte(r.at, q.from) : undefined,
          q.to ? lt(r.at, q.to) : undefined,
          q.beforeId ? lt(r.journalId, q.beforeId) : undefined,
          typeFilter,
          journalScopeWhere(workspaceId, scope),
          ...rest.map((x) => sql`exists (select 1 from journal_refs x where x.workspace_id = ${workspaceId} and x.kind = ${x.kind} and x.key in (${sql.join(x.keys.map((k) => sql`${k}`), sql`, `)}) and x.journal_id = ${r.journalId})`),
        ),
      )
      .orderBy(q.oldestFirst ? r.at : desc(r.at), q.oldestFirst ? r.journalId : desc(r.journalId))
      .limit(limit);
  } else {
    rows = await db
      .select({ entry: s.journal })
      .from(s.journal)
      .where(and(eq(s.journal.workspaceId, workspaceId), q.from ? gte(s.journal.at, q.from) : undefined, q.to ? lt(s.journal.at, q.to) : undefined, q.beforeId ? lt(s.journal.id, q.beforeId) : undefined, typeFilter, journalScopeWhere(workspaceId, scope)))
      .orderBy(q.oldestFirst ? s.journal.at : desc(s.journal.at), q.oldestFirst ? s.journal.id : desc(s.journal.id))
      .limit(limit);
  }
  return withRefs(workspaceId, rows.map((x) => x.entry));
}

/** Attaches each entry's keys, so a reader can follow them to related entries. */
export async function withRefs<T extends { id: number }>(workspaceId: string, entries: T[]) {
  if (!entries.length) return [] as (T & { refs: Ref[] })[];
  const db = await getDb();
  const all = await db
    .select({ journalId: s.journalRefs.journalId, kind: s.journalRefs.kind, key: s.journalRefs.key })
    .from(s.journalRefs)
    .where(and(eq(s.journalRefs.workspaceId, workspaceId), inArray(s.journalRefs.journalId, entries.map((e) => e.id))));
  const by = Map.groupBy(all, (r) => r.journalId);
  const opened = await journalOpen(workspaceId, entries as (T & { details?: unknown })[]);
  return opened.map((e) => ({ ...e, refs: (by.get(e.id) ?? []).map(({ kind, key }) => ({ kind, key })) }));
}

export async function journalSearch(
  workspaceId: string,
  opts: { query?: string; kind?: string; since?: Date; limit?: number; beforeId?: number; scope?: AccessScope } = {},
) {
  const db = await getDb();
  const q = opts.query?.trim();
  const start = await historyStart(workspaceId);
  // Sealed text is not searched (it is ciphertext in the store); what is found is read back opened.
  const found = await db
    .select()
    .from(s.journal)
    .where(
      and(
        eq(s.journal.workspaceId, workspaceId),
        opts.kind ? eq(s.journal.kind, opts.kind) : undefined,
        opts.since ? gte(s.journal.at, opts.since) : undefined,
        start ? gte(s.journal.at, start) : undefined,
        opts.beforeId ? lt(s.journal.id, opts.beforeId) : undefined,
        q
          ? or(ilike(s.journal.summary, `%${q}%`), ilike(s.journal.actor, `%${q}%`), sql`${s.journal.details}::text ilike ${`%${q}%`}`)
          : undefined,
        journalScopeWhere(workspaceId, opts.scope),
      ),
    )
    .orderBy(desc(s.journal.id))
    .limit(Math.min(opts.limit ?? 50, 500));
  return journalOpen(workspaceId, found);
}

/** What happens in volume: deliveries, figures and the saving of single objects. The ticker counts these instead of listing them. */
function journalVolume(e: { type: string | null; details: unknown }) {
  const type = e.type ?? "";
  if (type === "source.received" || type === "source.unchanged" || type === "kpi.recorded" || type === "raw.processed") return true;
  const contract = (e.details as { contract?: unknown } | null)?.contract;
  return typeof contract === "string" && type === `${contract}.saved`;
}

export type LiveRow =
  | { kind: "event"; id: number; at: Date; actor: string; type: string | null; summary: string; reason: string | null; refs: Ref[] }
  | { kind: "burst"; id: number; since: number; from: Date; to: Date; type: string; contract: string | null; source: string | null; count: number };

/**
 * The journal as a ticker, for watching the co-founder work: the newest entries, business events one by one and
 * what comes in volume (deliveries, figures, single objects saved) folded into counts, as long as nothing else
 * happens in between. Reads only; every sentence is the one in the journal, the platform adds nothing but counts.
 * `after` returns only what came after a given entry, so a page can ask for the new ones; a burst names its oldest
 * entry (`since`), so a ticker whose newest line is a burst asks from there and gets it back whole, counted on.
 */
export async function journalLive(workspaceId: string, opts: { after?: number; limit?: number } = {}): Promise<LiveRow[]> {
  const db = await getDb();
  const start = await historyStart(workspaceId);
  const entries = await withRefs(workspaceId, await db.select({ id: s.journal.id, at: s.journal.at, actor: s.journal.actor, type: s.journal.type, summary: s.journal.summary, details: s.journal.details }).from(s.journal)
    .where(and(eq(s.journal.workspaceId, workspaceId), opts.after ? gt(s.journal.id, opts.after) : undefined, start ? gte(s.journal.at, start) : undefined))
    .orderBy(desc(s.journal.id)).limit(Math.min(opts.limit ?? 300, 1000)));
  const rows: LiveRow[] = [];
  for (const e of entries) {
    if (journalVolume(e)) {
      const contract = e.type === "source.unchanged" ? e.refs.find((r) => r.kind !== "raw")?.kind ?? null : ((e.details as { contract?: string } | null)?.contract ?? null);
      const source = e.refs.find((r) => r.kind === "source")?.key ?? null;
      const type = e.type!;
      const last = rows.at(-1);
      if (last?.kind === "burst" && last.type === type && last.contract === contract && last.source === source) {
        last.count += 1;
        last.from = e.at;
        last.since = e.id;
      } else rows.push({ kind: "burst", id: e.id, since: e.id, from: e.at, to: e.at, type, contract, source, count: 1 });
      continue;
    }
    const reason = (e.details as { reason?: unknown } | null)?.reason;
    rows.push({ kind: "event", id: e.id, at: e.at, actor: e.actor, type: e.type, summary: e.summary, reason: typeof reason === "string" ? reason : null, refs: e.refs });
  }
  return rows;
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { EMAIL_KEY, canonical, entryHash, isObj, payloadSeal, personalFields, refDigest, refForget, refValue, refsToFind, untoken };
