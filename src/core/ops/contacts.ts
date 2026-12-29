import { schema as s, getDb, afterCommit } from "@/db";
import { randomBytes } from "node:crypto";
import { and, eq, inArray, desc, or, isNull, count, isNotNull, sql, ilike, max, gte, type SQL, ne, lt } from "drizzle-orm";
import { type Ref, type ContractIdentity, objectRefs } from "../refs";
import { digest } from "@/lib/secretbox";
import { isRetentionKind, keepUntil, RETENTION_COUNTRY } from "../retention";
import { thumbKey } from "@/lib/thumbs";
import { deleteObject } from "@/lib/storage";
import { type Locale } from "@/i18n/locales";
import { type Ctx, OpsError, act, msg } from "./base";
import { aheadErase } from "./ahead";
import { getWorkspace } from "./workspace";
import { clock } from "./operator";
import { EMAIL_KEY, ERASED, freeText, isObj, journalOpen, journalQuery, journalWrite, personal, refDigest, refForget, refValue, withRefs } from "./journal";
import { contractGet, indexRecord, recordRemove, recordUpsert, same } from "./records";
import { itemCreate } from "./desk";
import { TASKS, taskNote } from "./tasks";
import { DAY, projectSave } from "./projects";
import { UUID, attachedTo, documentAttach, documentDetach, documentRemove, documentsAbout, fileAttach, fileDetach, filesAbout } from "./files";
import { roleList } from "./skills";
import { looksLikeSecret } from "./accounts";

// ---------- Contacts: every person and organisation the company deals with, once ----------

export const CONTACT_KINDS = ["person", "organization"] as const;
export const CONTACT_RELATIONS = ["customer", "supplier", "partner", "service", "advisor", "investor", "press", "authority", "team", "other"] as const;
export const CONTACT_CHANNELS = ["email", "phone", "whatsapp", "letter"] as const;
/** What a human or an agent may add to find a contact by; `alias` is the platform's own, made by a merge. */
export const CONTACT_ID_KINDS = ["email", "phone", "domain", "handle"] as const;
export const CONTACTS = {
  /** Contacts made by hand or by contact_save. Customers in bulk belong to their contract, not here. */
  maxManual: 10_000,
  nameChars: 200,
  noteChars: 4000,
  addressChars: 500,
  idsPerContact: 30,
  /** Rows a list or a search returns at most. */
  page: 100,
} as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];
export type ContactRelation = (typeof CONTACT_RELATIONS)[number];
export type ContactIdKind = (typeof CONTACT_ID_KINDS)[number];
export type ContactInput = {
  key?: string; kind?: ContactKind; name?: string;
  /** The key of the organisation (a contact of kind organization), or "" to take a person out of one. */
  orgKey?: string;
  /** The organisation by name: found by its exact name or made. Ignored when orgKey is given. */
  organization?: string;
  position?: string; relations?: string[]; address?: string; website?: string; locale?: string; channel?: string; note?: string; roleKeys?: string[];
  /** Identifiers to add; the first email and the first phone of a contact become its primary ones. */
  add?: { kind: string; value: string; primary?: boolean }[];
  /** Identifiers to take off. */
  remove?: { kind: string; value: string }[];
};
type ContactRow = typeof s.contacts.$inferSelect;
type ContactIdRow = typeof s.contactIds.$inferSelect;

/**
 * An identifier as it is stored and looked up: an email lower-case, a phone in international form (+ and digits),
 * a domain without scheme, "www." or path, a handle as "service:@name". Returns an error in words for what cannot
 * be one, so the caller decides how to refuse.
 */
export function contactIdNormal(kind: string, raw: string): { value: string } | { error: string } {
  const v = raw.trim();
  if (!v) return { error: `The ${kind} is empty.` };
  if (kind === "email") {
    const e = v.toLowerCase().replace(/^mailto:/, "");
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? { value: e } : { error: `"${v}" is not an email address.` };
  }
  if (kind === "phone") {
    // "+49 (0)171 …" writes the national 0 for those who dial at home; it is not part of the number.
    const d = v.replace(/\(0\)/g, "").replace(/[\s\-./()]/g, "").replace(/^00/, "+");
    if (!/^\+\d{6,15}$/.test(d)) return { error: `"${v}" is not a phone number with its country code (e.g. +49 171 2345678).` };
    return { value: d };
  }
  if (kind === "domain") {
    const d = v.toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? { value: d } : { error: `"${v}" is not a domain (e.g. example.com).` };
  }
  if (kind === "handle") {
    const m = v.toLowerCase().match(/^([a-z0-9_]+)\s*:\s*@?([^\s@]+)$/);
    return m ? { value: `${m[1]}:@${m[2]}` } : { error: `A handle says its service: "instagram:@name".` };
  }
  return { error: `An identifier is one of ${CONTACT_ID_KINDS.join(", ")}.` };
}

const contactKeyNew = () => `c_${randomBytes(8).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").padEnd(10, "0").slice(0, 10)}`;

/**
 * What a contact looks like in the journal: everything it says, nothing the database adds. What is about the person
 * (name, position, address, website, note, identifiers) stands apart under `personal`, so it can be sealed per
 * person without changing the shape of an entry.
 */
const contactState = (c: ContactRow, ids: ContactIdRow[]) => ({
  key: c.key, kind: c.kind, orgKey: c.orgKey, relations: c.relations, locale: c.locale, channel: c.channel, roleKeys: c.roleKeys, pinned: c.pinned,
  personal: ((p) => (c.kind === "person" ? personal(c.key, p) : p))({ name: c.name, position: c.position, address: c.address, website: c.website, note: c.note, ids: ids.filter((i) => i.kind !== "alias").map((i) => ({ kind: i.kind, value: i.value, primary: i.primary })) }),
});

/** The keys an entry about a contact carries: the contact, its organisation, and what finds it. */
const contactRefs = (key: string, orgKey: string | null, ids: { kind: string; value: string }[]) => [
  { kind: "contact", key },
  ...(orgKey ? [{ kind: "contact", key: orgKey }] : []),
  ...ids.filter((i) => i.kind !== "alias").map((i) => ({ kind: i.kind, key: i.value })),
];

async function contactIdsOf(workspaceId: string, keys: string[]) {
  if (!keys.length) return [];
  const db = await getDb();
  return db.select().from(s.contactIds).where(and(eq(s.contactIds.workspaceId, workspaceId), inArray(s.contactIds.contactKey, keys))).orderBy(s.contactIds.kind, desc(s.contactIds.primary), s.contactIds.value);
}

/**
 * The contacts that given identifiers belong to (an email, a phone, a domain, a handle), normalised first; an
 * identifier that is invalid or belongs to nobody is left out. Arrival never makes a contact.
 */
export async function contactKeysFor(workspaceId: string, ids: { kind: ContactIdKind; value: string }[]): Promise<string[]> {
  const norm = ids.flatMap((i) => { const n = contactIdNormal(i.kind, i.value); return "value" in n ? [{ kind: i.kind, value: n.value }] : []; });
  if (!norm.length) return [];
  const db = await getDb();
  const rows = await db.select({ key: s.contactIds.contactKey }).from(s.contactIds)
    .where(and(eq(s.contactIds.workspaceId, workspaceId), or(...norm.map((i) => and(eq(s.contactIds.kind, i.kind), eq(s.contactIds.value, i.value))))));
  return [...new Set(rows.map((r) => r.key))];
}

/**
 * A mail may be addressed to a contact by its key: it goes to the contact's primary email (else its first), and
 * the contact's key joins the mail's keys. An address goes as it is and names its contact when the book knows it.
 */
async function mailTo<T extends { to: string; refs?: Ref[] }>(workspaceId: string, m: T): Promise<T> {
  const to = m.to.trim();
  if (to.startsWith("c_")) {
    const key = await contactResolve(workspaceId, to);
    if (!key) throw new OpsError(`No contact "${to}". Use contact_find to look someone up.`);
    const email = (await contactIdsOf(workspaceId, [key])).find((i) => i.kind === "email")?.value;
    if (!email) throw new OpsError(`Contact ${key} has no email address. Add one with contact_save.`);
    return { ...m, to: email, refs: [...(m.refs ?? []), { kind: "contact", key }] };
  }
  const known = await contactKeysFor(workspaceId, [{ kind: "email", value: to }]);
  return known.length ? { ...m, refs: [...(m.refs ?? []), ...known.map((key) => ({ kind: "contact", key }))] } : m;
}

/** The key a contact goes by now: itself, or the contact it was merged into. Null when there is none. */
export async function contactResolve(workspaceId: string, key: string): Promise<string | null> {
  const db = await getDb();
  let k = key.trim();
  for (let hop = 0; hop < 5; hop++) {
    const [row] = await db.select({ key: s.contacts.key }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), eq(s.contacts.key, k)));
    if (row) return row.key;
    const [alias] = await db.select({ to: s.contactIds.contactKey }).from(s.contactIds).where(and(eq(s.contactIds.workspaceId, workspaceId), eq(s.contactIds.kind, "alias"), eq(s.contactIds.value, k)));
    if (!alias) return null;
    k = alias.to;
  }
  return null;
}

/** A contact as a list, a search or an agent is handed it: name, what it is, the first address and number. */
const contactBrief = (c: ContactRow, ids: ContactIdRow[], orgName?: string) => {
  const mine = ids.filter((i) => i.contactKey === c.key);
  const first = (kind: string) => (mine.find((i) => i.kind === kind && i.primary) ?? mine.find((i) => i.kind === kind))?.value;
  return {
    key: c.key, kind: c.kind as ContactKind, name: c.name, relations: c.relations,
    ...(c.orgKey ? { orgKey: c.orgKey, ...(orgName ? { organization: orgName } : {}) } : {}),
    ...(c.position ? { position: c.position } : {}),
    ...(first("email") ? { email: first("email") } : {}),
    ...(first("phone") ? { phone: first("phone") } : {}),
    ...(c.roleKeys.length ? { lookedAfterBy: c.roleKeys } : {}),
  };
};
export type ContactBrief = ReturnType<typeof contactBrief>;

async function contactBriefs(workspaceId: string, rows: ContactRow[]) {
  const db = await getDb();
  const ids = await contactIdsOf(workspaceId, rows.map((r) => r.key));
  const orgKeys = [...new Set(rows.map((r) => r.orgKey).filter((k): k is string => Boolean(k)))];
  const orgs = orgKeys.length ? await db.select({ key: s.contacts.key, name: s.contacts.name }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, orgKeys))) : [];
  const orgName = new Map(orgs.map((o) => [o.key, o.name]));
  return rows.map((r) => contactBrief(r, ids, r.orgKey ? orgName.get(r.orgKey) : undefined));
}

/** What a contact's key looks like wherever an object carries one (rule 35). */
export const CONTACT_KEY = /^c_[a-z0-9]+$/;

/**
 * Who the contacts' keys among some values are, so a page shows a name where an object only points to someone (a
 * flat's owner and tenant). A merged key is read as the contact it went to; an erased or restricted person comes
 * back as `hidden` without a name. Reads only, one query for the keys found directly.
 */
export async function contactNames(workspaceId: string, values: unknown[]): Promise<Map<string, { key: string; name: string | null; hidden: "erased" | "restricted" | null }>> {
  const keys = new Set<string>();
  const add = (v: unknown, depth = 0) => {
    if (typeof v === "string" && CONTACT_KEY.test(v)) keys.add(v);
    else if (Array.isArray(v) && depth < 2) v.forEach((e) => add(e, depth + 1));
    else if (isObj(v) && depth < 2) Object.values(v).forEach((e) => add(e, depth + 1));
  };
  values.forEach((v) => add(v));
  const out = new Map<string, { key: string; name: string | null; hidden: "erased" | "restricted" | null }>();
  if (!keys.size) return out;
  const db = await getDb();
  const list = [...keys].slice(0, 500);
  const found = await db.select({ key: s.contacts.key, name: s.contacts.name, erasedAt: s.contacts.erasedAt, restrictedUntil: s.contacts.restrictedUntil }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, list)));
  const byKey = new Map(found.map((c) => [c.key, c]));
  for (const k of list) {
    let c = byKey.get(k);
    if (!c) {
      // Merged away: the key lives on as an alias of the contact that was kept.
      const to = await contactResolve(workspaceId, k);
      if (!to) continue;
      [c] = await db.select({ key: s.contacts.key, name: s.contacts.name, erasedAt: s.contacts.erasedAt, restrictedUntil: s.contacts.restrictedUntil }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), eq(s.contacts.key, to)));
      if (!c) continue;
    }
    const hidden = c.erasedAt ? "erased" : c.restrictedUntil ? "restricted" : null;
    out.set(k, { key: c.key, name: hidden ? null : c.name, hidden });
  }
  return out;
}

/** A contact that is neither erased nor restricted: what lists, searches and the briefing show. */
const contactVisible = () => and(isNull(s.contacts.erasedAt), isNull(s.contacts.restrictedUntil));

/** How many contacts there are, in all and per relation (one contact counts once per relation it has); erased and restricted people apart. */
export async function contactCounts(workspaceId: string) {
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), contactVisible()));
  const [{ restricted }] = await db.select({ restricted: count() }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), isNotNull(s.contacts.restrictedUntil), isNull(s.contacts.erasedAt)));
  const per = await Promise.all(CONTACT_RELATIONS.map(async (r) => [r, (await db.select({ n: count() }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), contactVisible(), sql`${s.contacts.relations} ? ${r}::text`)))[0].n] as const));
  const byRelation = Object.fromEntries(per.filter(([, n]) => n > 0)) as Partial<Record<ContactRelation, number>>;
  const [{ organizations }] = await db.select({ organizations: count() }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), contactVisible(), eq(s.contacts.kind, "organization")));
  return { total: n, organizations, byRelation, restricted };
}

/**
 * Contacts by relation, by a team member that looks after them, or all, by name and paged. Never the whole book at
 * once: a company may keep thousands.
 */
export async function contactList(workspaceId: string, opts: { relation?: string; roleKey?: string; kind?: ContactKind; limit?: number; offset?: number } = {}) {
  const db = await getDb();
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), CONTACTS.page);
  const rows = await db
    .select()
    .from(s.contacts)
    .where(and(
      eq(s.contacts.workspaceId, workspaceId),
      contactVisible(),
      opts.relation ? sql`${s.contacts.relations} ? ${opts.relation}::text` : undefined,
      opts.roleKey ? sql`${s.contacts.roleKeys} ? ${opts.roleKey}::text` : undefined,
      opts.kind ? eq(s.contacts.kind, opts.kind) : undefined,
    ))
    .orderBy(sql`lower(${s.contacts.name})`, s.contacts.key)
    .limit(limit + 1)
    .offset(Math.max(opts.offset ?? 0, 0));
  return { contacts: await contactBriefs(workspaceId, rows.slice(0, limit)), more: rows.length > limit };
}

/**
 * Finds contacts by what someone has at hand: an email address, a phone number, a domain or a handle is looked up
 * exactly among the identifiers (an email also by its domain); anything else is part of a name. Merged keys resolve.
 */
export async function contactFind(workspaceId: string, query: string, opts: { limit?: number } = {}) {
  const db = await getDb();
  const q = query.trim();
  if (!q) return [];
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), CONTACTS.page);
  const tries: { kind: string; value: string }[] = [];
  if (/^c_[a-z0-9]+$/.test(q)) {
    const key = await contactResolve(workspaceId, q);
    if (key) tries.push({ kind: "key", value: key });
  }
  for (const kind of CONTACT_ID_KINDS) {
    const n = contactIdNormal(kind, q);
    if ("value" in n) tries.push({ kind, value: n.value });
  }
  if (q.includes("@") && !q.startsWith("@")) {
    const domain = q.split("@").pop()!.toLowerCase();
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) tries.push({ kind: "domain", value: domain });
  }
  const keys = new Set<string>(tries.filter((t) => t.kind === "key").map((t) => t.value));
  const idTries = tries.filter((t) => t.kind !== "key");
  if (idTries.length) {
    const hits = await db.select({ key: s.contactIds.contactKey }).from(s.contactIds).where(and(eq(s.contactIds.workspaceId, workspaceId), or(...idTries.map((t) => and(eq(s.contactIds.kind, t.kind), eq(s.contactIds.value, t.value))))));
    for (const h of hits) keys.add(h.key);
  }
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = await db
    .select()
    .from(s.contacts)
    .where(and(eq(s.contacts.workspaceId, workspaceId), contactVisible(), or(ilike(s.contacts.name, like), ...(keys.size ? [inArray(s.contacts.key, [...keys])] : []))))
    .orderBy(sql`(${s.contacts.key} in (${sql.join([...keys, ""].map((k) => sql`${k}`), sql`, `)})) desc`, sql`lower(${s.contacts.name})`)
    .limit(limit);
  return contactBriefs(workspaceId, rows);
}

/** One contact in full: what it says, every identifier, its organisation, and an organisation's people. */
export async function contactGet(workspaceId: string, key: string) {
  const db = await getDb();
  const resolved = await contactResolve(workspaceId, key);
  if (!resolved) return null;
  const [row] = await db.select().from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), eq(s.contacts.key, resolved)));
  if (!row) return null;
  const ids = await contactIdsOf(workspaceId, [row.key]);
  const [org] = row.orgKey ? await db.select().from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), eq(s.contacts.key, row.orgKey))) : [];
  const people = row.kind === "organization" ? await db.select().from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), eq(s.contacts.orgKey, row.key), contactVisible())).orderBy(sql`lower(${s.contacts.name})`).limit(CONTACTS.page) : [];
  return {
    ...row,
    ...(resolved !== key.trim() ? { mergedFrom: key.trim() } : {}),
    ids: ids.filter((i) => i.kind !== "alias").map((i) => ({ kind: i.kind as ContactIdKind, value: i.value, primary: i.primary })),
    organization: org ? { key: org.key, name: org.name } : null,
    people: await contactBriefs(workspaceId, people),
  };
}
export type ContactFull = NonNullable<Awaited<ReturnType<typeof contactGet>>>;

/** How much of what hangs on one contact `contactConnected` hands over per kind. */
export const CONTACT_CONNECTED = { roles: 50, mail: 20, items: 30, projects: 30 } as const;

/**
 * Everything about one contact, read from what exists: its roles (objects that carry its key, through the key
 * index of the current state), mail with its addresses (subjects and dates from the archive, never bodies), the
 * files and documents that hang on it (by title), the open desk items about it and its open projects. An
 * organisation also gathers what hangs on its people. Each list is capped (`CONTACT_CONNECTED`).
 */
export async function contactConnected(workspaceId: string, key: string) {
  const c = await contactGet(workspaceId, key);
  if (!c) throw new OpsError(`No contact "${key}". Use contact_find to look someone up.`);
  const db = await getDb();
  const keys = [c.key, ...c.people.map((p) => p.key)];
  const emails = (await contactIdsOf(workspaceId, keys)).filter((i) => i.kind === "email").map((i) => i.value);
  const r = s.recordRefs, m = s.mailMessages, mr = s.mailRefs, jr = s.journalRefs;
  const [roles, mail, about, projects, itemIds] = await Promise.all([
    db.select({ contract: r.contract, key: r.recordKey }).from(r)
      .where(and(eq(r.workspaceId, workspaceId), eq(r.kind, "contact"), inArray(r.key, keys))).orderBy(r.contract, r.recordKey).limit(CONTACT_CONNECTED.roles),
    emails.length
      ? db.selectDistinct({ id: m.id, subject: m.subject, date: m.date, direction: m.direction, from: m.from, account: m.account }).from(mr)
          .innerJoin(m, and(eq(m.workspaceId, mr.workspaceId), eq(m.id, mr.messageId)))
          .where(and(eq(mr.workspaceId, workspaceId), eq(mr.kind, "email"), inArray(mr.key, emails), eq(m.bulk, false))).orderBy(desc(m.date)).limit(CONTACT_CONNECTED.mail)
      : Promise.resolve([]),
    attachedTo(workspaceId, "contact", keys),
    db.select({ id: s.projects.id, title: s.projects.title, due: s.projects.due, status: s.projects.status }).from(s.projects)
      .where(and(eq(s.projects.workspaceId, workspaceId), inArray(s.projects.contact, keys), eq(s.projects.status, "open"))).orderBy(desc(s.projects.createdAt)).limit(CONTACT_CONNECTED.projects),
    // Desk items do not carry keys of their own; the entry that made one names what it is about.
    db.selectDistinct({ id: sql<string>`it.key` }).from(jr)
      .innerJoin(sql`journal_refs it`, sql`it.workspace_id = ${jr.workspaceId} and it.journal_id = ${jr.journalId} and it.kind = 'item'`)
      .where(and(eq(jr.workspaceId, workspaceId), eq(jr.kind, "contact"), inArray(jr.key, keys))).limit(500),
  ]);
  const ids = itemIds.map((i) => i.id).filter((id) => UUID.test(id));
  const items = ids.length
    ? await db.select({ id: s.items.id, kind: s.items.kind, title: s.items.title, direction: s.items.direction, createdAt: s.items.createdAt }).from(s.items)
        .where(and(eq(s.items.workspaceId, workspaceId), inArray(s.items.id, ids), eq(s.items.status, "open"))).orderBy(desc(s.items.createdAt)).limit(CONTACT_CONNECTED.items)
    : [];
  const merged = { documents: keys.flatMap((k) => about.get(k)?.documents ?? []), files: keys.flatMap((k) => about.get(k)?.files ?? []) };
  return { contact: c, roles, mail, files: merged.files, documents: merged.documents, items, projects };
}

/**
 * Makes or changes a contact. A new one needs a name; an existing one (by key, merged keys resolve) takes only the
 * fields given, and every field given is pinned, so data a source delivers later never overwrites it. Identifiers
 * are added and taken off one by one; one that belongs to another contact is refused with that contact's name.
 * Human and agent both set contacts; removing one is the human's (`contactRemove`).
 */
export const contactSave = act(async function contactSave(ctx: Ctx, input: ContactInput): Promise<ContactRow> {
  return (await contactWrite(ctx, input)).row;
});

/**
 * The one way a contact is written. By hand (`contactSave`) every field given is pinned and anything wrong is
 * refused. From a role (`fromRole`, an object of a contract that declares `identity`), pinned fields are left as
 * they are, relations are only added, nothing is pinned, and an identifier that is not valid or belongs to someone
 * else is skipped and handed back, so the delivery is still stored and keeps that field.
 */
async function contactWrite(ctx: Ctx, input: ContactInput, opts: { fromRole?: boolean } = {}): Promise<{ row: ContactRow; skipped: { kind: string; value: string }[] }> {
  const fromRole = Boolean(opts.fromRole);
  const skipped: { kind: string; value: string }[] = [];
  const db = await getDb();
  const given = input.key?.trim() ? await contactResolve(ctx.workspaceId, input.key) : null;
  if (input.key?.trim() && !given) throw new OpsError(`No contact "${input.key}". Use contact_find to look one up.`);
  let [was]: (ContactRow | undefined)[] = given ? await db.select().from(s.contacts).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.key, given))) : [];
  // An erased person is never written again under their old key; a delivery that still names it makes a new contact.
  if (was?.erasedAt) { if (!fromRole) throw new OpsError("This person was erased at their request; their contact is not changed any more."); was = undefined; }
  if (was?.restrictedUntil && !fromRole) throw new OpsError(`This person asked to be erased and is restricted until ${was.restrictedUntil}: only what the law requires is kept, nothing is changed.`);
  const wasIds = was ? await contactIdsOf(ctx.workspaceId, [was.key]) : [];
  if (fromRole) {
    // What a human or the agent set by hand stays; a delivery adds relations and never takes one away.
    input = { ...input };
    for (const f of was?.pinned ?? []) {
      if (f === "orgKey") { delete input.orgKey; delete input.organization; } else if (f !== "relations") delete (input as Record<string, unknown>)[f];
    }
    if (input.relations) input.relations = [...new Set([...(was?.relations ?? []), ...input.relations])];
  }
  if (!was && !fromRole) {
    // Only contacts made by hand count: those made from objects are counted with the objects.
    const [{ n }] = await db.select({ n: count() }).from(s.contacts).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), sql`${s.contacts.pinned} <> '[]'::jsonb`));
    if (n >= CONTACTS.maxManual) throw new OpsError(`The address book holds ${CONTACTS.maxManual} contacts made by hand at most. Customers in bulk belong to their contract (record_save on "customer"), not here.`);
  }
  const key = was?.key ?? contactKeyNew();
  const pick = <T>(v: T | undefined, old: T | undefined, dflt: T) => (v !== undefined ? v : old !== undefined ? old : dflt);
  const pinned = new Set(was?.pinned ?? []);
  const set = <T>(field: string, v: T | undefined) => { if (v !== undefined && !fromRole) pinned.add(field); return v; };

  const kind = pick(set("kind", input.kind), was?.kind as ContactKind | undefined, "person");
  if (!CONTACT_KINDS.includes(kind)) throw new OpsError(`kind is one of ${CONTACT_KINDS.join(", ")}`);
  const name = pick(set("name", input.name?.trim().replace(/\s+/g, " ")), was?.name, "").slice(0, CONTACTS.nameChars);
  if (!name) throw new OpsError("A contact needs a name: a person's full name, or the name of an organisation.");
  const relations = pick(set("relations", input.relations), was?.relations, []);
  const unknownRel = relations.filter((r) => !(CONTACT_RELATIONS as readonly string[]).includes(r));
  if (unknownRel.length) throw new OpsError(`No relation "${unknownRel.join(", ")}". A relation is one of ${CONTACT_RELATIONS.join(", ")}.`);
  const channel = pick(set("channel", input.channel?.trim().toLowerCase()), was?.channel, "");
  if (channel && !(CONTACT_CHANNELS as readonly string[]).includes(channel)) throw new OpsError(`channel is one of ${CONTACT_CHANNELS.join(", ")}, or empty.`);
  const locale = pick(set("locale", input.locale?.trim().toLowerCase()), was?.locale, "");
  if (locale && !/^[a-z]{2}(-[a-z]{2})?$/.test(locale)) throw new OpsError("locale is a language code such as de or en.");
  const website = pick(set("website", input.website?.trim()), was?.website, "").slice(0, 300);
  if (website && !/^https?:\/\/\S+$/i.test(website)) throw new OpsError("The website must start with https://");

  let orgKey = was?.orgKey ?? null;
  if (fromRole && kind === "organization") { delete input.orgKey; delete input.organization; }
  if (input.orgKey !== undefined || input.organization !== undefined) {
    if (!fromRole) pinned.add("orgKey");
    if (kind === "organization" && (input.orgKey || input.organization?.trim())) throw new OpsError("An organisation does not belong to another one; only a person has an organisation.");
    if (input.orgKey !== undefined) {
      orgKey = input.orgKey.trim() ? await contactResolve(ctx.workspaceId, input.orgKey) : null;
      if (input.orgKey.trim() && !orgKey) throw new OpsError(`No contact "${input.orgKey}" to be the organisation. Use contact_find, or give organization by name.`);
    } else {
      const orgName = input.organization!.trim().replace(/\s+/g, " ");
      if (!orgName) orgKey = null;
      else {
        const [found] = await db.select({ key: s.contacts.key }).from(s.contacts).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.kind, "organization"), sql`lower(${s.contacts.name}) = lower(${orgName})`)).limit(1);
        orgKey = found?.key ?? (await contactWrite(ctx, { kind: "organization", name: orgName }, opts)).row.key;
      }
    }
    if (orgKey) {
      const [org] = await db.select({ kind: s.contacts.kind }).from(s.contacts).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.key, orgKey)));
      if (org?.kind !== "organization") throw new OpsError("The organisation must be a contact of kind organization.");
      if (orgKey === key) throw new OpsError("A contact cannot be its own organisation.");
    }
  }
  if (kind === "organization" && orgKey) orgKey = null;

  const values = {
    kind, name, orgKey, relations: [...new Set(relations)], channel, locale, website,
    position: kind === "organization" ? "" : pick(set("position", input.position?.trim()), was?.position, "").slice(0, 120),
    address: pick(set("address", input.address?.trim()), was?.address, "").slice(0, CONTACTS.addressChars),
    note: pick(set("note", input.note?.trim()), was?.note, "").slice(0, CONTACTS.noteChars),
    roleKeys: was?.roleKeys ?? [],
  };
  if (input.roleKeys !== undefined) {
    if (!fromRole) pinned.add("roleKeys");
    const known = new Set((await roleList(ctx.workspaceId)).map((r) => r.key));
    const unknown = input.roleKeys.filter((k) => !known.has(k));
    if (unknown.length) throw new OpsError(`No team member "${unknown.join(", ")}". Use team_list to see the members.`);
    values.roleKeys = [...new Set(input.roleKeys)];
  }
  if ([values.note, values.address, values.position].some(looksLikeSecret)) throw new OpsError("This looks like a password or key. A contact never holds one.");

  // Identifiers: take off first, then add, each normalised; one that belongs to someone else is refused by name.
  const removing: { kind: string; value: string }[] = [];
  for (const r of input.remove ?? []) {
    const n = contactIdNormal(r.kind, r.value);
    if ("error" in n) throw new OpsError(n.error);
    if (!wasIds.some((i) => i.kind === r.kind && i.value === n.value)) throw new OpsError(`This contact has no ${r.kind} "${r.value}".`);
    removing.push({ kind: r.kind, value: n.value });
  }
  const adding: { kind: string; value: string; primary: boolean }[] = [];
  for (const a of input.add ?? []) {
    const n = contactIdNormal(a.kind, a.value);
    if ("error" in n) {
      if (fromRole) { skipped.push({ kind: a.kind, value: a.value }); continue; }
      throw new OpsError(n.error);
    }
    if (wasIds.some((i) => i.kind === a.kind && i.value === n.value) && !a.primary) continue;
    const [other] = await db.select({ key: s.contactIds.contactKey }).from(s.contactIds).where(and(eq(s.contactIds.workspaceId, ctx.workspaceId), eq(s.contactIds.kind, a.kind), eq(s.contactIds.value, n.value)));
    if (other && other.key !== key && fromRole) { skipped.push({ kind: a.kind, value: a.value }); continue; }
    if (other && other.key !== key) {
      const [o] = await db.select({ name: s.contacts.name }).from(s.contacts).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.key, other.key)));
      throw new OpsError(`The ${a.kind} "${n.value}" belongs to the contact "${o?.name ?? other.key}" (${other.key}). If both are one, merge them instead of saving it twice.`);
    }
    if (!adding.some((x) => x.kind === a.kind && x.value === n.value)) adding.push({ kind: a.kind, value: n.value, primary: Boolean(a.primary) });
  }
  const remaining = wasIds.filter((i) => i.kind !== "alias" && !removing.some((r) => r.kind === i.kind && r.value === i.value));
  if (remaining.length + adding.filter((a) => !remaining.some((i) => i.kind === a.kind && i.value === a.value)).length > CONTACTS.idsPerContact) throw new OpsError(`A contact has ${CONTACTS.idsPerContact} addresses, numbers, domains and handles at most.`);

  const [row] = await db
    .insert(s.contacts)
    .values({ ...values, pinned: [...pinned].sort(), workspaceId: ctx.workspaceId, key })
    .onConflictDoUpdate({ target: [s.contacts.workspaceId, s.contacts.key], set: { ...values, pinned: [...pinned].sort(), updatedAt: clock() } })
    .returning();
  for (const r of removing) await db.delete(s.contactIds).where(and(eq(s.contactIds.workspaceId, ctx.workspaceId), eq(s.contactIds.kind, r.kind), eq(s.contactIds.value, r.value)));
  for (const a of adding) {
    if (a.primary) await db.update(s.contactIds).set({ primary: false }).where(and(eq(s.contactIds.workspaceId, ctx.workspaceId), eq(s.contactIds.contactKey, key), eq(s.contactIds.kind, a.kind)));
    await db.insert(s.contactIds).values({ workspaceId: ctx.workspaceId, kind: a.kind, value: a.value, contactKey: key, primary: a.primary }).onConflictDoUpdate({ target: [s.contactIds.workspaceId, s.contactIds.kind, s.contactIds.value], set: { primary: a.primary } });
  }
  // Each kind that has identifiers has one primary: the one asked for, else the one there was, else the first.
  let ids = await contactIdsOf(ctx.workspaceId, [key]);
  for (const kindOf of new Set(ids.filter((i) => i.kind !== "alias").map((i) => i.kind))) {
    const of = ids.filter((i) => i.kind === kindOf);
    if (!of.some((i) => i.primary)) await db.update(s.contactIds).set({ primary: true }).where(and(eq(s.contactIds.workspaceId, ctx.workspaceId), eq(s.contactIds.kind, kindOf), eq(s.contactIds.value, of[0].value)));
  }
  ids = await contactIdsOf(ctx.workspaceId, [key]);

  const after = contactState(row, ids);
  const before = was ? contactState(was, wasIds) : null;
  if (before && JSON.stringify(before) === JSON.stringify(after)) return { row, skipped };
  const touched = [...ids, ...removing.map((r) => ({ ...r, contactKey: key, primary: false, workspaceId: ctx.workspaceId }))];
  await journalWrite(ctx, "decision", msg(ctx).contactSaved(row.kind === "organization" ? row.name : null), { ...after, before }, { type: "contact.saved", refs: [...contactRefs(key, row.orgKey, touched), ...(was?.orgKey && was.orgKey !== row.orgKey ? [{ kind: "contact", key: was.orgKey }] : []), ...row.roleKeys.map((r) => ({ kind: "role", key: r }))] });
  return { row, skipped };
}

/**
 * Hands what an object says about who someone is to their contact: the contact
 * named in `contact`, else the one its email, phone or handle finds, else a new one. The object comes back without
 * the fields handed over and with the contact's key in `contact`; a field that could not be handed over (a phone
 * without its country code, an address that belongs to someone else) stays on it. Nothing to say who it is: the
 * object is left as it is.
 */
async function contactFromRole(ctx: Ctx, identity: ContractIdentity, data: Record<string, unknown>): Promise<{ data: Record<string, unknown>; contactKey: string | null }> {
  const fields = identity.fields;
  const val = (f: keyof ContractIdentity["fields"]) => {
    const p = fields[f];
    const v = p ? data[p] : undefined;
    return typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : undefined;
  };
  let kind: ContactKind = identity.kind ?? "person";
  let name = val("name");
  let organization = val("organization");
  // A customer given only as a company is that company.
  if (kind === "person" && !name && organization) { kind = "organization"; name = organization; organization = undefined; }
  const ids = (["email", "phone", "handle"] as const).map((k) => ({ kind: k, value: val(k) })).filter((i): i is { kind: "email" | "phone" | "handle"; value: string } => Boolean(i.value));
  const named = typeof data.contact === "string" ? data.contact.trim() : "";
  let key = named ? await contactResolve(ctx.workspaceId, named) : null;
  if (named && !key) throw new OpsError(`No contact "${named}". Use contact_find, or leave contact out and give who it is.`);
  if (!key) {
    const db = await getDb();
    for (const i of ids) {
      const n = contactIdNormal(i.kind, i.value);
      if (!("value" in n)) continue;
      const [hit] = await db.select({ key: s.contactIds.contactKey }).from(s.contactIds).where(and(eq(s.contactIds.workspaceId, ctx.workspaceId), eq(s.contactIds.kind, i.kind), eq(s.contactIds.value, n.value)));
      if (hit) { key = hit.key; break; }
    }
  }
  if (!key && !name && !ids.length) return { data, contactKey: null };
  const rawSite = val("website");
  const website = rawSite ? (/^https?:\/\//i.test(rawSite) ? rawSite : `https://${rawSite}`) : undefined;
  const siteOk = !website || /^https?:\/\/\S+$/i.test(website);
  const { row, skipped } = await contactWrite(ctx, {
    key: key ?? undefined, kind: key ? undefined : kind,
    name: name ?? (key ? undefined : ids[0].value),
    address: val("address"), website: siteOk ? website : undefined,
    position: kind === "organization" ? undefined : val("position"),
    organization: kind === "organization" ? undefined : organization,
    relations: identity.relation ? [identity.relation] : undefined,
    add: ids.map((i) => ({ kind: i.kind, value: i.value })),
  }, { fromRole: true });
  const kept = new Set(skipped.map((x) => x.kind));
  const out: Record<string, unknown> = { ...data };
  for (const [f, p] of Object.entries(fields) as [keyof ContractIdentity["fields"], string][]) {
    if (out[p] === undefined || kept.has(f) || (f === "website" && !siteOk)) continue;
    delete out[p];
  }
  out.contact = row.key;
  return { data: out, contactKey: row.key };
}

/**
 * Takes a contact out of the address book: the human's alone. Its identifiers go with it; an organisation's people
 * stay and belong to no organisation any more. What the journal holds under its key stays.
 */
export const contactRemove = act(async function contactRemove(ctx: Ctx, key: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human takes a contact out of the address book.");
  const db = await getDb();
  const resolved = await contactResolve(ctx.workspaceId, key);
  const [row] = resolved ? await db.select().from(s.contacts).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.key, resolved))) : [];
  if (!row) throw new OpsError(`No contact "${key}".`);
  const roles = await contactRoles(ctx.workspaceId, row.key);
  if (roles.length) throw new OpsError(`This contact is still ${roles.slice(0, 3).map((r) => `${r.contract} ${r.key}`).join(", ")}${roles.length > 3 ? " and more" : ""}. Take those objects away or point them at another contact first, or merge the two contacts.`);
  const ids = await contactIdsOf(ctx.workspaceId, [row.key]);
  const people = await db.update(s.contacts).set({ orgKey: null, updatedAt: clock() }).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.orgKey, row.key))).returning({ key: s.contacts.key });
  await db.delete(s.contactIds).where(and(eq(s.contactIds.workspaceId, ctx.workspaceId), eq(s.contactIds.contactKey, row.key)));
  await db.delete(s.contacts).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.key, row.key)));
  // Tasks about it stay, about nobody.
  const tasks = await db.update(s.items).set({ contactKey: null }).where(and(eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.contactKey, row.key))).returning({ id: s.items.id });
  await journalWrite(ctx, "decision", msg(ctx).contactRemoved(row.kind === "organization" ? row.name : null), { before: contactState(row, ids), people: people.map((p) => p.key), ...(tasks.length ? { tasks: tasks.map((t) => t.id) } : {}) }, { type: "contact.removed", refs: [...contactRefs(row.key, row.orgKey, ids), ...people.map((p) => ({ kind: "contact", key: p.key }))] });
});

/** The objects that carry a contact's key in their field contact (its roles), through the key index of the current state. */
async function contactRoles(workspaceId: string, key: string, limit = 500) {
  const db = await getDb();
  const r = s.recordRefs;
  return db.select({ contract: r.contract, key: r.recordKey }).from(r).where(and(eq(r.workspaceId, workspaceId), eq(r.kind, "contact"), eq(r.key, key))).orderBy(r.contract, r.recordKey).limit(limit);
}

/**
 * Merges two contacts that are one person or organisation: `drop` goes into `keep`. Its identifiers, relations,
 * team members and people move over; a field keep has empty takes drop's; the objects, files, documents and open
 * projects that name drop name keep from then on (each through its own function, so each is journalled); drop's
 * key becomes an alias of keep, so every entry and link that names it still finds the contact. Only the human
 * merges; the agent proposes (`contactMergePropose`).
 */
export const contactMerge = act(async function contactMerge(ctx: Ctx, keepKey: string, dropKey: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human merges contacts. Propose it with contact_merge.");
  const db = await getDb();
  const [k, d] = await Promise.all([contactResolve(ctx.workspaceId, keepKey), contactResolve(ctx.workspaceId, dropKey)]);
  if (!k) throw new OpsError(`No contact "${keepKey}".`);
  if (!d) throw new OpsError(`No contact "${dropKey}".`);
  if (k === d) throw new OpsError("These are already one contact.");
  const rows = await db.select().from(s.contacts).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), inArray(s.contacts.key, [k, d])));
  const keep = rows.find((r) => r.key === k)!, drop = rows.find((r) => r.key === d)!;
  if (keep.kind !== drop.kind) throw new OpsError("A person and an organisation are not one contact. Put the person in the organisation instead (contact_save with orgKey).");
  if (drop.key === keep.orgKey || keep.key === drop.orgKey) throw new OpsError("A person and their own organisation are not one contact.");
  const [keepIds, dropIds] = await Promise.all([contactIdsOf(ctx.workspaceId, [k]), contactIdsOf(ctx.workspaceId, [d])]);
  const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];
  const pick = <T,>(a: T, b: T) => (a === "" || a == null ? b : a);
  const at = clock();
  const [merged] = await db.update(s.contacts).set({
    name: keep.name, orgKey: pick(keep.orgKey, drop.orgKey), position: pick(keep.position, drop.position), address: pick(keep.address, drop.address), website: pick(keep.website, drop.website),
    locale: pick(keep.locale, drop.locale), channel: pick(keep.channel, drop.channel), note: [keep.note, drop.note].filter(Boolean).join("\n\n").slice(0, CONTACTS.noteChars),
    relations: union(keep.relations, drop.relations), roleKeys: union(keep.roleKeys, drop.roleKeys), pinned: union(keep.pinned, drop.pinned), updatedAt: at,
  }).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.key, k))).returning();
  // Identifiers move over; where keep already has a primary of a kind, drop's of that kind are no longer primary.
  const hasPrimary = new Set(keepIds.filter((i) => i.primary).map((i) => i.kind));
  for (const i of dropIds) await db.update(s.contactIds).set({ contactKey: k, primary: i.kind === "alias" ? false : i.primary && !hasPrimary.has(i.kind) }).where(and(eq(s.contactIds.workspaceId, ctx.workspaceId), eq(s.contactIds.kind, i.kind), eq(s.contactIds.value, i.value)));
  await db.insert(s.contactIds).values({ workspaceId: ctx.workspaceId, kind: "alias", value: d, contactKey: k, primary: false });
  const people = await db.update(s.contacts).set({ orgKey: k, updatedAt: at }).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.orgKey, d))).returning({ key: s.contacts.key });
  await db.delete(s.contacts).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.key, d)));
  const ids = await contactIdsOf(ctx.workspaceId, [k]);
  await journalWrite(ctx, "decision", msg(ctx).contactMerged(keep.kind === "organization" ? keep.name : null), { keep: contactState(merged, ids), before: contactState(keep, keepIds), merged: contactState(drop, dropIds), people: people.map((p) => p.key) }, {
    type: "contact.merged",
    refs: [...contactRefs(k, merged.orgKey, ids), { kind: "contact", key: d }, ...people.map((p) => ({ kind: "contact", key: p.key }))],
  });
  // What named drop names keep: objects, files, documents and open projects, each journalled by its own function.
  const roles = await contactRoles(ctx.workspaceId, d);
  for (const r of roles) {
    const [rec] = await db.select({ data: s.records.data }).from(s.records).where(and(eq(s.records.workspaceId, ctx.workspaceId), eq(s.records.contract, r.contract), eq(s.records.key, r.key)));
    if (rec && rec.data && typeof rec.data === "object") await recordUpsert(ctx, r.contract, r.key, { ...(rec.data as Record<string, unknown>), contact: k });
  }
  const on = await attachedTo(ctx.workspaceId, "contact", [d]);
  for (const f of on.get(d)?.files ?? []) { await fileAttach(ctx, f.id, [{ kind: "contact", key: k }]); await fileDetach(ctx, f.id, [{ kind: "contact", key: d }]); }
  for (const doc of on.get(d)?.documents ?? []) { await documentAttach(ctx, doc.id, [{ kind: "contact", key: k }]); await documentDetach(ctx, doc.id, [{ kind: "contact", key: d }]); }
  const projects = await db.select().from(s.projects).where(and(eq(s.projects.workspaceId, ctx.workspaceId), eq(s.projects.contact, d), eq(s.projects.status, "open")));
  for (const p of projects) await projectSave(ctx, { id: p.id, title: p.title, steps: p.steps, contact: k });
  const tasks = await db.select({ id: s.items.id }).from(s.items).where(and(eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.contactKey, d), eq(s.items.kind, "task"), eq(s.items.status, "open"))).limit(TASKS.open);
  for (const t of tasks) await taskNote(ctx, t.id, { note: msg(ctx).taskContactMerged, contact: k });
  // Its room goes with it where the one kept has none; where both had one, the other stays readable by its id, guests and all.
  const [dropRoom] = await db.select({ id: s.rooms.id }).from(s.rooms).where(and(eq(s.rooms.workspaceId, ctx.workspaceId), eq(s.rooms.onKind, "contact"), eq(s.rooms.onKey, d)));
  const [keepRoom] = dropRoom ? await db.select({ id: s.rooms.id }).from(s.rooms).where(and(eq(s.rooms.workspaceId, ctx.workspaceId), eq(s.rooms.onKind, "contact"), eq(s.rooms.onKey, k))) : [];
  if (dropRoom && !keepRoom) {
    await db.update(s.rooms).set({ onKey: k }).where(and(eq(s.rooms.workspaceId, ctx.workspaceId), eq(s.rooms.id, dropRoom.id)));
    await journalWrite(ctx, "action", msg(ctx).roomMoved, { room: dropRoom.id, from: d, to: k }, { type: "room.moved", refs: [{ kind: "room", key: dropRoom.id }, { kind: "contact", key: k }, { kind: "contact", key: d }] });
  }
  return { key: k, merged: d, moved: roles.length };
});

/** Proposes to merge two contacts; the human's yes merges them (`contactMerge` through `itemResolve`). */
export const contactMergePropose = act(async function contactMergePropose(ctx: Ctx, keepKey: string, dropKey: string, reason: string) {
  const db = await getDb();
  const [k, d] = await Promise.all([contactResolve(ctx.workspaceId, keepKey), contactResolve(ctx.workspaceId, dropKey)]);
  if (!k) throw new OpsError(`No contact "${keepKey}". Use contact_find.`);
  if (!d) throw new OpsError(`No contact "${dropKey}". Use contact_find.`);
  if (k === d) throw new OpsError("These are already one contact.");
  if (!reason.trim()) throw new OpsError("Say with reason why these two are one; the human reads it before deciding.");
  const rows = await db.select().from(s.contacts).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), inArray(s.contacts.key, [k, d])));
  const keep = rows.find((r) => r.key === k)!, drop = rows.find((r) => r.key === d)!;
  if (keep.kind !== drop.kind) throw new OpsError("A person and an organisation are not one contact. Put the person in the organisation instead (contact_save with orgKey).");
  const moved = (await contactRoles(ctx.workspaceId, d)).length;
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).contactMergeProposal, body: [reason.trim(), msg(ctx).contactMergeEffect(drop.name, keep.name, moved)].join("\n\n"), refs: [{ kind: "contact", key: k }, { kind: "contact", key: d }] });
  const change = { kind: "contact.merge" as const, keep: k, drop: d };
  await db.update(s.items).set({ setupChange: change }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, keep: k, drop: d, objects: moved, reason }, { type: "contact.merge_proposed", refs: [{ kind: "item", key: item.id }, { kind: "contact", key: k }, { kind: "contact", key: d }] });
  return { ...item, setupChange: change };
});

/** Proposes to take a contact out of the book; refused while objects still name it. The human's yes removes it. */
export const contactRemovePropose = act(async function contactRemovePropose(ctx: Ctx, key: string, reason: string) {
  const db = await getDb();
  const k = await contactResolve(ctx.workspaceId, key);
  const [row] = k ? await db.select().from(s.contacts).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.key, k))) : [];
  if (!row) throw new OpsError(`No contact "${key}". Use contact_find.`);
  if (!reason.trim()) throw new OpsError("Say with reason why this contact should go; the human reads it before deciding.");
  const roles = await contactRoles(ctx.workspaceId, row.key, 4);
  if (roles.length) throw new OpsError(`This contact is still ${roles.slice(0, 3).map((r) => `${r.contract} ${r.key}`).join(", ")}${roles.length > 3 ? " and more" : ""}. A contact with roles stays; if it is someone else's double, propose a merge (contact_merge).`);
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).contactRemovalProposal, body: [reason.trim(), msg(ctx).contactRemovalEffect(row.name)].join("\n\n"), refs: [{ kind: "contact", key: row.key }] });
  const change = { kind: "contact.remove" as const, key: row.key };
  await db.update(s.items).set({ setupChange: change }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, key: row.key, reason }, { type: "contact.removal_proposed", refs: [{ kind: "item", key: item.id }, { kind: "contact", key: row.key }] });
  return { ...item, setupChange: change };
});

/** How many suggestions `contactSuggestions` hands over per kind, and how far back it looks at mail. */
export const CONTACT_SUGGEST = { unknown: 10, doubles: 10, days: 90 } as const;

/**
 * People from mail become contacts by themselves (`contactsFromMailRun`): the most one run takes over, how often the
 * tick looks at a company, how far back the contacts page shows who came (with the way to undo it).
 */
export const CONTACT_MAIL = { modes: ["auto", "suggest", "off"], perRun: 50, everyMinutes: 60, recentDays: 7 } as const;
export type ContactMailMode = (typeof CONTACT_MAIL.modes)[number];

/** Addresses of machines: nobody reads them, so they are neither taken over nor suggested. */
const MACHINE_ADDRESS = /^(no[-_.]?reply|do[-_.]?not[-_.]?reply|nicht[-_.]?antworten|mailer-daemon|postmaster|bounces?|notifications?|newsletter)([-_.+].*)?@/;
/** Addresses of a function rather than a person: suggested, never taken over as a person by themselves. */
const FUNCTION_ADDRESS = /^(info|kontakt|contact|hello|hallo|hi|office|buero|mail|post|service|kundenservice|support|help|hilfe|sales|vertrieb|verkauf|order|orders|bestellung|bestellungen|shop|einkauf|rechnung|rechnungen|invoice|invoices|billing|buchhaltung|accounting|finance|team|admin|webmaster|jobs|bewerbung|hr|presse|press|marketing|privacy|datenschutz|legal)([-_.+].*)?@/;

/** Mail domains many people share, so the same domain says nothing about being the same person. */
const SHARED_MAIL_DOMAINS = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "icloud.com", "me.com", "gmx.de", "gmx.net", "web.de", "t-online.de", "posteo.de", "proton.me", "protonmail.com", "aol.com", "mail.de", "freenet.de", "outlook.de", "hotmail.de", "live.de", "yahoo.de", "msn.com", "mac.com", "pm.me", "mail.com", "gmx.at", "gmx.ch", "arcor.de", "online.de", "bluewin.ch", "aon.at"]);

/**
 * Senders and addressees of the last `CONTACT_SUGGEST.days` who belong to no contact, most mails first: without the
 * company's own addresses, machines, and whoever the human removed from the book or said no to. `both` keeps only
 * those who wrote to the company and whom it wrote to directly (a copy is no conversation).
 */
async function mailStrangers(workspaceId: string, opts: { both?: boolean; limit: number }) {
  const db = await getDb();
  const since = new Date(clock().getTime() - CONTACT_SUGGEST.days * 86_400_000);
  const mr = s.mailRefs, m = s.mailMessages, ci = s.contactIds;
  // An address in a header as the archive writes it: "Name <address>" or bare, separated by ", ".
  const names = (header: typeof m.from | typeof m.to) => sql`(position('<' || ${mr.key} || '>' in lower(${header})) > 0 or position(', ' || ${mr.key} || ',' in ', ' || lower(${header}) || ',') > 0)`;
  const rows = await db.select({ email: mr.key, mails: sql<number>`count(distinct ${m.id})::int`, last: max(m.date) }).from(mr)
    .innerJoin(m, and(eq(m.workspaceId, mr.workspaceId), eq(m.id, mr.messageId)))
    .where(and(eq(mr.workspaceId, workspaceId), eq(mr.kind, "email"), eq(m.bulk, false), gte(m.date, since),
      sql`not exists (select 1 from ${ci} where ${ci.workspaceId} = ${workspaceId} and ${ci.kind} = 'email' and ${ci.value} = ${mr.key})`,
      sql`not exists (select 1 from ${s.mailboxes} mb where mb.workspace_id = ${workspaceId} and lower(mb.email) = ${mr.key})`,
      sql`not exists (select 1 from ${s.users} u join ${s.workspaces} w on w.owner_id = u.id where w.id = ${workspaceId} and lower(u.email) = ${mr.key})`))
    .groupBy(mr.key)
    .having(opts.both ? sql`bool_or(${m.direction} = 'in' and ${names(m.from)}) and bool_or(${m.direction} = 'out' and ${names(m.to)})` : undefined)
    .orderBy(desc(sql`count(distinct ${m.id})`), mr.key).limit(500);
  const people = rows.filter((r) => { const n = contactIdNormal("email", r.email); return "value" in n && n.value === r.email && !MACHINE_ADDRESS.test(r.email) && !(opts.both && FUNCTION_ADDRESS.test(r.email)); });
  const declined = await mailDeclined(workspaceId, people.map((r) => r.email));
  return people.filter((r) => !declined.has(r.email)).slice(0, opts.limit);
}

/**
 * Which of these addresses the human does not want in the book: removed with their contact, or said no to as a
 * suggestion. The journal is what remembers it, through the token an address has there, so an erasure forgets it too.
 */
async function mailDeclined(workspaceId: string, emails: string[]) {
  if (!emails.length) return new Set<string>();
  const db = await getDb();
  const rt = s.refTokens, jr = s.journalRefs, j = s.journal;
  const byDigest = new Map(emails.map((e) => [refDigest(workspaceId, "email", e), e]));
  const rows = await db.selectDistinct({ digest: rt.digest }).from(rt)
    .innerJoin(jr, and(eq(jr.workspaceId, rt.workspaceId), eq(jr.kind, rt.kind), eq(jr.key, rt.token)))
    .innerJoin(j, eq(j.id, jr.journalId))
    .where(and(eq(rt.workspaceId, workspaceId), eq(rt.kind, "email"), inArray(rt.digest, [...byDigest.keys()]), eq(j.workspaceId, workspaceId), inArray(j.type, ["contact.removed", "contacts.suggestions_dismissed"])))
    .limit(emails.length);
  // "Not now" from before a no was for good held thirty days, kept as digests in the entry itself.
  const before = new Set((await journalQuery(workspaceId, { type: "contacts.suggestions_dismissed", from: new Date(clock().getTime() - 30 * 86_400_000), limit: 50 })).flatMap((e) => (e.details as { digests?: string[] } | null)?.digests ?? []));
  return new Set([...rows.map((r) => byDigest.get(r.digest)!), ...emails.filter((e) => before.has(digest(e)))]);
}

/** The name a header gives an address ("Erika Muster <erika@…>"), a comma in it kept; null when it gives none. */
function nameInHeader(header: string, email: string) {
  const at = header.toLowerCase().indexOf(`<${email}>`);
  if (at < 0) return null;
  const before = header.slice(0, at);
  const name = before.slice(before.lastIndexOf(">") + 1).replace(/^[\s,]+/, "").replace(/^(?:[^\s,<>]+@[^\s,<>]+,\s*)+/, "").trim().replace(/^["']+|["']+$/g, "").trim();
  return name && !name.includes("@") ? name : null;
}

/** The name the mails give each address: what they call themselves first, else what others call them, the newest that says one. */
async function mailNames(workspaceId: string, emails: string[]) {
  const found = new Map<string, string>();
  const db = await getDb();
  const mr = s.mailRefs, m = s.mailMessages;
  for (const header of [m.from, m.to, m.cc]) {
    const open = emails.filter((e) => !found.has(e));
    if (!open.length) break;
    const rows = await db.selectDistinctOn([mr.key], { key: mr.key, header }).from(mr).innerJoin(m, and(eq(m.workspaceId, mr.workspaceId), eq(m.id, mr.messageId)))
      .where(and(eq(mr.workspaceId, workspaceId), eq(mr.kind, "email"), inArray(mr.key, open), sql`position(' <' || ${mr.key} || '>' in lower(${header})) > 0`)).orderBy(mr.key, desc(m.date));
    for (const r of rows) { const name = nameInHeader(r.header, r.key); if (name) found.set(r.key, name); }
  }
  return found;
}

/**
 * What the book could take over, counted and never judged: addresses written with most in the last ninety days
 * that belong to nobody, and pairs of contacts that may be one (the same name written alike, or the same last name
 * at the same company domain). Who the company writes with both ways comes in by itself (`contactsFromMailRun`);
 * with contacts from mail switched off, no senders are named here.
 */
export async function contactSuggestions(workspaceId: string) {
  const db = await getDb();
  const ci = s.contactIds;
  const { contactsMail: mode } = await getWorkspace(workspaceId);
  const unknown = mode === "off" ? [] : await mailStrangers(workspaceId, { limit: CONTACT_SUGGEST.unknown });
  // Doubles: read names and email domains of the book in one pass, a page at a time would miss pairs.
  const all = await db.select({ key: s.contacts.key, kind: s.contacts.kind, name: s.contacts.name }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), contactVisible())).limit(CONTACTS.maxManual);
  const domains = new Map<string, Set<string>>();
  for (const i of await db.select({ key: ci.contactKey, value: ci.value }).from(ci).where(and(eq(ci.workspaceId, workspaceId), eq(ci.kind, "email")))) {
    const dom = i.value.split("@")[1];
    if (dom && !SHARED_MAIL_DOMAINS.has(dom)) domains.set(i.key, (domains.get(i.key) ?? new Set()).add(dom));
  }
  const plain = (n: string) => n.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/\b(dr|prof|mr|mrs|ms|herr|frau)\b\.?/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const byName = new Map<string, typeof all>();
  const byLast = new Map<string, typeof all>();
  for (const c of all) {
    const p = plain(c.name);
    if (!p) continue;
    byName.set(`${c.kind}|${p}`, [...(byName.get(`${c.kind}|${p}`) ?? []), c]);
    const last = p.split(" ").at(-1)!;
    if (c.kind === "person" && p.includes(" ")) for (const dom of domains.get(c.key) ?? []) byLast.set(`${last}|${dom}`, [...(byLast.get(`${last}|${dom}`) ?? []), c]);
  }
  const seen = new Set<string>();
  const doubles: { a: { key: string; name: string }; b: { key: string; name: string }; why: "same_name" | "same_last_name_and_domain" }[] = [];
  const pair = (group: typeof all, why: (typeof doubles)[number]["why"]) => {
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      const [a, b] = [group[i], group[j]].sort((x, y) => x.key.localeCompare(y.key));
      const id = `${a.key}|${b.key}`;
      if (seen.has(id) || doubles.length >= CONTACT_SUGGEST.doubles) continue;
      seen.add(id);
      doubles.push({ a: { key: a.key, name: a.name }, b: { key: b.key, name: b.name }, why });
    }
  };
  for (const g of byName.values()) if (g.length > 1) pair(g, "same_name");
  for (const g of byLast.values()) if (g.length > 1) pair(g, "same_last_name_and_domain");
  const names = await mailNames(workspaceId, unknown.map((u) => u.email));
  return { mode, unknown: unknown.map((u) => ({ email: u.email, mails: u.mails, last: u.last, ...(names.has(u.email) ? { name: names.get(u.email)! } : {}) })), doubles };
}

/**
 * Takes over as contacts the people the company writes with both ways, each with the name their mails give and their
 * address, at most `CONTACT_MAIL.perRun` at once. Only where the human left it on (`contactMailSet`) and, for a
 * company that was there before this existed, from the day it was told. Nothing is pinned, so a delivery may say it
 * better. Each contact is journalled as any (`contact.saved`), the run once (`contacts.taken_from_mail`, no address).
 */
export const contactsFromMailRun = act(async function contactsFromMailRun(ctx: Ctx) {
  const ws = await getWorkspace(ctx.workspaceId);
  if (ws.contactsMail !== "auto" || (ws.contactsMailFrom && ws.contactsMailFrom > clock())) return { made: 0, keys: [] as string[] };
  const people = await mailStrangers(ctx.workspaceId, { both: true, limit: CONTACT_MAIL.perRun });
  if (!people.length) return { made: 0, keys: [] as string[] };
  const names = await mailNames(ctx.workspaceId, people.map((p) => p.email));
  const keys: string[] = [];
  for (const { email } of people) {
    const { row } = await contactWrite(ctx, { kind: "person", name: names.get(email) ?? email, add: [{ kind: "email", value: email, primary: true }] }, { fromRole: true });
    keys.push(row.key);
  }
  await journalWrite(ctx, "action", msg(ctx).contactsFromMail(keys.length), { count: keys.length }, { type: "contacts.taken_from_mail", refs: keys.map((key) => ({ kind: "contact", key })) });
  return { made: keys.length, keys };
});

/** When this server last looked at a company's mail for contacts; after a restart it looks again, which changes nothing by itself. */
const mailLookedAt = new Map<string, number>();

/** The tick's part: every company with a mailbox that lets people from mail in, each at most once per `everyMinutes`. */
export async function contactsFromMailTick(now = clock()) {
  const db = await getDb();
  const w = s.workspaces;
  const due = await db.select({ id: w.id, locale: w.locale }).from(w).where(and(eq(w.contactsMail, "auto"), or(isNull(w.contactsMailFrom), lt(w.contactsMailFrom, now)), isNull(w.pausedAt),
    sql`exists (select 1 from ${s.mailboxes} mb where mb.workspace_id = ${w.id})`)).limit(1000);
  let made = 0;
  for (const { id: workspaceId, locale } of due) {
    if (now.getTime() - (mailLookedAt.get(workspaceId) ?? 0) < CONTACT_MAIL.everyMinutes * 60_000) continue;
    mailLookedAt.set(workspaceId, now.getTime());
    try {
      made += (await contactsFromMailRun({ workspaceId, actor: "system", locale })).made;
    } catch (e) {
      console.error("contacts from mail", workspaceId, e);
    }
  }
  return { made };
}

/** Who came into the book by themselves in the last `CONTACT_MAIL.recentDays` and is still there, newest first: shown on the contacts page with the way to undo it. */
export async function contactsFromMailRecent(workspaceId: string) {
  const runs = await journalQuery(workspaceId, { type: "contacts.taken_from_mail", from: new Date(clock().getTime() - CONTACT_MAIL.recentDays * 86_400_000), limit: 200 });
  const keys = [...new Set(runs.filter((e) => e.actor === "system").flatMap((e) => e.refs.filter((r) => r.kind === "contact").map((r) => r.key)))];
  if (!keys.length) return [];
  const db = await getDb();
  const rows = await db.select().from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, keys), contactVisible()));
  const ids = await contactIdsOf(workspaceId, rows.map((r) => r.key));
  return rows.map((r) => ({ key: r.key, name: r.name, email: ids.find((i) => i.contactKey === r.key && i.kind === "email")?.value ?? null })).sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
}

/**
 * Whether people from mail become contacts by themselves ("auto"), are only suggested on the contacts page
 * ("suggest") or neither ("off"). The human's alone. Answering also ends the notice a company from before gets.
 */
export const contactMailSet = act(async function contactMailSet(ctx: Ctx, mode: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human decides whether people from mail become contacts by themselves.");
  const to = CONTACT_MAIL.modes.find((m) => m === mode);
  if (!to) throw new OpsError(`mode is one of ${CONTACT_MAIL.modes.join(", ")}`);
  const { contactsMail, contactsMailFrom } = await getWorkspace(ctx.workspaceId);
  if (contactsMail === to && !contactsMailFrom) return { mode: to };
  await (await getDb()).update(s.workspaces).set({ contactsMail: to, contactsMailFrom: null }).where(eq(s.workspaces.id, ctx.workspaceId));
  await journalWrite(ctx, "decision", msg(ctx).contactMailSet(to), { mode: to, before: { mode: contactsMail, from: contactsMailFrom?.toISOString() ?? null } }, { type: "contacts.mail_set" });
  mailLookedAt.delete(ctx.workspaceId);
  return { mode: to };
});

/** The one-time notice on the desk of a company that was there before contacts came from mail: from when they do. Null once answered, or without a mailbox. */
export async function contactMailNotice(workspaceId: string) {
  const { contactsMail, contactsMailFrom } = await getWorkspace(workspaceId);
  if (contactsMail !== "auto" || !contactsMailFrom) return null;
  const [box] = await (await getDb()).select({ id: s.mailboxes.id }).from(s.mailboxes).where(eq(s.mailboxes.workspaceId, workspaceId)).limit(1);
  return box ? { from: contactsMailFrom, begun: contactsMailFrom <= clock() } : null;
}

/** "Don't add" on a suggested sender: they are not suggested or taken over again. Human only. */
export const contactSuggestionsDismiss = act(async function contactSuggestionsDismiss(ctx: Ctx, emails: string[]) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder puts the suggestions away.");
  const away = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter((e) => EMAIL_KEY.test(e)))];
  if (!away.length) throw new OpsError("Name at least one address.");
  await journalWrite(ctx, "decision", msg(ctx).contactsSuggestDismissed(away.length), { count: away.length }, { type: "contacts.suggestions_dismissed", refs: [{ kind: "contacts", key: "suggestions" }, ...away.map((key) => ({ kind: "email", key }))] });
});

// ---------- Erasure: a person's right to be forgotten, and to see what is kept ----------

/** How erasure answers: the month the law gives for an answer, how many mentions are listed, how far back the journal is searched for them. */
export const ERASURE = { answerDays: 30, mentions: 50, scanEntries: 5000, journalIds: 50000 } as const;

/** Today as a day (YYYY-MM-DD), by the platform's clock. */
const todayDay = () => clock().toISOString().slice(0, 10);

/**
 * Everything the platform holds about one person, found by their contact's key and their identifiers: the journal
 * entries about them (by the key `contact` and by the tokens of their emails, phones and handles under any kind), the
 * deliveries that came from them, the objects that name them or one of their identifiers, mail with their addresses,
 * the files and documents that hang on them or on what is erased, and the desk items about them.
 */
async function subjectReach(workspaceId: string, key: string) {
  const db = await getDb();
  const resolved = await contactResolve(workspaceId, key);
  const [contact] = resolved ? await db.select().from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), eq(s.contacts.key, resolved))) : [];
  if (!contact) throw new OpsError(`No contact "${key}".`);
  if (contact.kind !== "person") throw new OpsError("An organisation is not a person and has no right to erasure; erase the people in it one by one.");
  const ids = (await contactIdsOf(workspaceId, [contact.key])).filter((i) => i.kind !== "alias");
  const values = ids.map((i) => i.value);
  const tokens = ids.length ? await db.select({ kind: s.refTokens.kind, token: s.refTokens.token }).from(s.refTokens).where(and(eq(s.refTokens.workspaceId, workspaceId), inArray(s.refTokens.digest, ids.map((i) => refDigest(workspaceId, i.kind, i.value))))) : [];
  const jr = s.journalRefs;
  const about = or(and(eq(jr.kind, "contact"), eq(jr.key, contact.key)), ...tokens.map((t) => and(eq(jr.kind, t.kind), eq(jr.key, t.token))));
  const journalIds = [...new Set((await db.selectDistinct({ id: jr.journalId }).from(jr).where(and(eq(jr.workspaceId, workspaceId), about)).limit(ERASURE.journalIds)).map((r) => r.id))];
  // Deliveries: the arrivals among those entries (a delivery that names the person goes whole).
  const raw = journalIds.length
    ? [...new Set((await db.select({ key: jr.key }).from(jr).innerJoin(s.journal, eq(s.journal.id, jr.journalId)).where(and(eq(jr.workspaceId, workspaceId), eq(jr.kind, "raw"), inArray(jr.journalId, journalIds), eq(s.journal.type, "source.received"))).limit(5000)).map((r) => r.key))].filter((id) => UUID.test(id))
    : [];
  const r = s.recordRefs;
  const objects = await db.selectDistinct({ contract: r.contract, key: r.recordKey }).from(r)
    .where(and(eq(r.workspaceId, workspaceId), or(and(eq(r.kind, "contact"), eq(r.key, contact.key)), ...(values.length ? [inArray(r.key, values)] : [])))).limit(5000);
  const emails = ids.filter((i) => i.kind === "email").map((i) => i.value);
  const mail = emails.length
    ? await db.selectDistinct({ id: s.mailMessages.id, providerId: s.mailMessages.providerId, storageKey: s.mailMessages.storageKey }).from(s.mailRefs)
        .innerJoin(s.mailMessages, and(eq(s.mailMessages.workspaceId, s.mailRefs.workspaceId), eq(s.mailMessages.id, s.mailRefs.messageId)))
        .where(and(eq(s.mailRefs.workspaceId, workspaceId), eq(s.mailRefs.kind, "email"), inArray(s.mailRefs.key, emails), isNull(s.mailMessages.erasedAt))).limit(10000)
    : [];
  const [byContact, byRaw, byMail, docs] = await Promise.all([
    filesAbout(workspaceId, "contact", [contact.key]),
    filesAbout(workspaceId, "raw", raw),
    filesAbout(workspaceId, "mail", mail.map((m) => m.providerId)),
    documentsAbout(workspaceId, "contact", [contact.key]),
  ]);
  const files = [...new Map([...byContact.values(), ...byRaw.values(), ...byMail.values()].flat().map((f) => [f.id, f])).values()];
  const itemIds = journalIds.length
    ? [...new Set((await db.selectDistinct({ key: jr.key }).from(jr).where(and(eq(jr.workspaceId, workspaceId), eq(jr.kind, "item"), inArray(jr.journalId, journalIds))).limit(5000)).map((x) => x.key))].filter((id) => UUID.test(id))
    : [];
  // What a period of keeping holds: an object of a contract with a kind of record, kept until the end of its years.
  const contracts = new Map((await db.select({ name: s.contracts.name, retention: s.contracts.retention }).from(s.contracts).where(eq(s.contracts.workspaceId, workspaceId))).map((c) => [c.name, c.retention]));
  const kept: { contract: string; key: string; until: string }[] = [];
  for (const o of objects) {
    const kind = contracts.get(o.contract);
    if (!isRetentionKind(kind)) continue;
    const [dated] = await db.select({ key: r.key }).from(r).where(and(eq(r.workspaceId, workspaceId), eq(r.contract, o.contract), eq(r.recordKey, o.key), inArray(r.kind, ["day", "month"]))).orderBy(r.kind).limit(1);
    const [rec] = dated ? [] : await db.select({ createdAt: s.records.createdAt }).from(s.records).where(and(eq(s.records.workspaceId, workspaceId), eq(s.records.contract, o.contract), eq(s.records.key, o.key)));
    const until = keepUntil(kind, dated?.key ?? rec?.createdAt ?? null, RETENTION_COUNTRY, clock());
    if (until >= todayDay()) kept.push({ ...o, until });
  }
  return { contact, ids, journalIds, raw, objects, mail, files, documents: [...docs.values()].flat(), itemIds, kept };
}

/** What erasing a person would do, as counts: what goes, and what is only restricted because a period of keeping runs. */
export async function subjectPlan(workspaceId: string, key: string) {
  const r = await subjectReach(workspaceId, key);
  const until = r.kept.map((k) => k.until).sort().at(-1) ?? null;
  return {
    key: r.contact.key, erased: Boolean(r.contact.erasedAt), restrictedUntil: r.contact.restrictedUntil,
    entries: r.journalIds.length, deliveries: r.raw.length, objects: r.objects.length, mail: r.mail.length, files: r.files.length, documents: r.documents.length, items: r.itemIds.length, identifiers: r.ids.length,
    kept: r.kept, restrictUntil: until,
  };
}

/**
 * Where the person is named without a link to them: knowledge, documents, and journal texts (opened, so this is slow
 * and rare: the last `ERASURE.scanEntries` entries with sealed text). Searched by their name and identifiers;
 * counted, never judged. Each hit is the human's to shred (`entryShred`), edit or keep.
 */
export async function subjectMentions(workspaceId: string, key: string) {
  const r = await subjectReach(workspaceId, key);
  const words = [r.contact.name, ...r.ids.map((i) => (i.kind === "handle" ? i.value.split(":@")[1] ?? i.value : i.value))].map((w) => w.trim()).filter((w) => w.length >= 4 && w !== ERASED);
  if (!words.length) return [];
  const db = await getDb();
  const linked = new Set(r.journalIds);
  const like = (col: SQL | typeof s.docs.body) => or(...words.map((w) => sql`${col} ilike ${`%${w}%`}`));
  const hits: { kind: "knowledge" | "document" | "journal"; id: string; title: string }[] = [];
  for (const d of await db.select({ id: s.docs.id, title: s.docs.title }).from(s.docs).where(and(eq(s.docs.workspaceId, workspaceId), or(like(sql`${s.docs.body}`), like(sql`${s.docs.title}`)))).limit(ERASURE.mentions)) hits.push({ kind: "knowledge", id: d.id, title: d.title });
  const own = new Set(r.documents.map((d) => d.id));
  for (const d of await db.select({ id: s.documents.id, title: s.documents.title }).from(s.documents).where(and(eq(s.documents.workspaceId, workspaceId), or(like(sql`${s.documents.body}`), like(sql`${s.documents.title}`), like(sql`${s.documents.table}::text`)))).limit(ERASURE.mentions)) if (!own.has(d.id)) hits.push({ kind: "document", id: d.id, title: d.title });
  // Journal texts: the entries that carry sealed free text, newest first, opened and searched in memory.
  const sealed = await db.select({ id: s.entryKeys.journalId }).from(s.entryKeys).where(and(eq(s.entryKeys.workspaceId, workspaceId), isNull(s.entryKeys.shreddedAt), isNotNull(s.entryKeys.journalId))).orderBy(desc(s.entryKeys.journalId)).limit(ERASURE.scanEntries);
  const want = sealed.map((x) => x.id!).filter((id) => !linked.has(id));
  const lower = words.map((w) => w.toLowerCase());
  for (let i = 0; i < want.length && hits.length < ERASURE.mentions; i += 200) {
    const page = await journalOpen(workspaceId, await db.select({ id: s.journal.id, summary: s.journal.summary, details: s.journal.details }).from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), inArray(s.journal.id, want.slice(i, i + 200)))));
    for (const e of page) {
      const text = `${e.summary} ${JSON.stringify(e.details)}`.toLowerCase();
      if (lower.some((w) => text.includes(w))) hits.push({ kind: "journal", id: String(e.id), title: e.summary });
    }
  }
  // The entries' own summaries are not sealed: one that names the person is listed too, to be known (it cannot be shredded).
  for (const e of await db.select({ id: s.journal.id, summary: s.journal.summary }).from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), like(sql`${s.journal.summary}`))).orderBy(desc(s.journal.id)).limit(ERASURE.mentions)) {
    if (!hits.some((h) => h.kind === "journal" && h.id === String(e.id))) hits.push({ kind: "journal", id: String(e.id), title: e.summary });
  }
  return hits.slice(0, ERASURE.mentions);
}

/**
 * The right of access: everything kept about a person, as one document to hand over. The contact, the objects that
 * name them, the journal entries about them (opened), mail with their addresses and the files about them, by name.
 * Restricted people are exported too (an audit reads them this way); an erased one has nothing left to export.
 */
export const subjectExport = act(async function subjectExport(ctx: Ctx, key: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human hands out what is kept about a person.");
  const { workspaceId } = ctx;
  const r = await subjectReach(workspaceId, key);
  const db = await getDb();
  const objects = r.objects.length ? await db.select({ contract: s.records.contract, key: s.records.key, data: s.records.data, updatedAt: s.records.updatedAt }).from(s.records).where(and(eq(s.records.workspaceId, workspaceId), or(...r.objects.map((o) => and(eq(s.records.contract, o.contract), eq(s.records.key, o.key)))))) : [];
  const entries: unknown[] = [];
  for (let i = 0; i < r.journalIds.length; i += 500) {
    const page = await withRefs(workspaceId, await db.select().from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), inArray(s.journal.id, r.journalIds.slice(i, i + 500)))).orderBy(s.journal.id));
    entries.push(...page.map((e) => ({ at: e.at, type: e.type, actor: e.actor, summary: e.summary, details: e.details })));
  }
  const mail = r.mail.length ? await db.select({ date: s.mailMessages.date, direction: s.mailMessages.direction, from: s.mailMessages.from, to: s.mailMessages.to, subject: s.mailMessages.subject, text: s.mailMessages.text }).from(s.mailMessages).where(and(eq(s.mailMessages.workspaceId, workspaceId), inArray(s.mailMessages.id, r.mail.map((m) => m.id)))).orderBy(s.mailMessages.date) : [];
  const { contact } = r;
  const out = {
    exportedAt: clock().toISOString(),
    contact: { key: contact.key, name: contact.name, position: contact.position, address: contact.address, website: contact.website, locale: contact.locale, channel: contact.channel, note: contact.note, relations: contact.relations, identifiers: r.ids.map((i) => ({ kind: i.kind, value: i.value })), createdAt: contact.createdAt, restrictedUntil: contact.restrictedUntil },
    objects, journal: entries, mail, files: r.files.map((f) => ({ id: f.id, name: f.name, mime: f.mime, createdAt: f.createdAt })), documents: r.documents.map((d) => ({ id: d.id, title: d.title })),
    kept: r.kept,
  };
  // That it was handed out is part of the record; what was handed out is not copied into the journal.
  await journalWrite(ctx, "action", msg(ctx).subjectExported, { key: contact.key, objects: objects.length, entries: entries.length, mail: mail.length, files: r.files.length }, { type: "subject.exported", refs: [{ kind: "contact", key: contact.key }] });
  return out;
});

/**
 * Puts a person's request to be erased to the human, as an approval: what would be erased and what only restricted,
 * as counts, the address the request came from and whether it is one of the contact's, and the day the law wants an
 * answer by. Only the human's yes erases (`subjectErase` through `itemResolve`).
 */
export const subjectErasePropose = act(async function subjectErasePropose(ctx: Ctx, key: string, opts: { reason: string; from?: string; receivedAt?: string }) {
  if (!opts.reason.trim()) throw new OpsError("Say with reason what the person asked for and where; the human reads it before deciding.");
  const plan = await subjectPlan(ctx.workspaceId, key);
  if (plan.erased) throw new OpsError("This person is already erased.");
  const r = await subjectReach(ctx.workspaceId, key);
  const from = opts.from?.trim() ? contactIdNormal(opts.from.includes("@") ? "email" : "phone", opts.from) : null;
  const known = from && "value" in from ? r.ids.some((i) => i.value === from.value) : null;
  const received = opts.receivedAt && DAY.test(opts.receivedAt.slice(0, 10)) ? new Date(`${opts.receivedAt.slice(0, 10)}T00:00:00Z`) : clock();
  const answerBy = new Date(received.getTime() + ERASURE.answerDays * 86400_000).toISOString().slice(0, 10);
  const body = [opts.reason.trim(), msg(ctx).erasureEffect(plan, known, answerBy)].join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).erasureProposal, body, refs: [{ kind: "contact", key: plan.key }] });
  const change = { kind: "subject.erase" as const, key: plan.key, answerBy };
  const db = await getDb();
  await db.update(s.items).set({ setupChange: change }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, key: plan.key, fromKnown: known, answerBy, counts: { ...plan, kept: plan.kept.length }, reason: freeText(opts.reason) }, { type: "subject.erase_proposed", refs: [{ kind: "item", key: item.id }, { kind: "contact", key: plan.key }] });
  return { ...item, setupChange: change };
});

/** Writes an object's erased state: the fields its contract marks personal blanked, journalled like a save so the state still follows from the journal. */
async function recordBlank(ctx: Ctx, contract: string, key: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.records).where(and(eq(s.records.workspaceId, ctx.workspaceId), eq(s.records.contract, contract), eq(s.records.key, key)));
  if (!row || !isObj(row.data)) return false;
  const c = await contractGet(ctx.workspaceId, contract).catch(() => null);
  const props = c && isObj(c.schema) && isObj(c.schema.properties) ? c.schema.properties : {};
  const blank = (v: unknown): unknown => (Array.isArray(v) ? v.map(blank) : isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, blank(x)])) : typeof v === "string" ? ERASED : v == null ? v : null);
  const data = Object.fromEntries(Object.entries(row.data).map(([k, v]) => [k, isObj(props[k]) && (props[k] as Record<string, unknown>)["x-personal"] === true && v != null && v !== "" ? blank(v) : v]));
  if (same(data, row.data)) return false;
  await db.update(s.records).set({ data, updatedAt: new Date() }).where(eq(s.records.id, row.id));
  const keys = [{ kind: contract, key }, ...objectRefs(contract, c?.refs, data)];
  await journalWrite(ctx, "action", msg(ctx).recordSaved(contract, key), { contract, key, data, rawItemId: row.rawItemId, via: "erasure" }, { type: `${contract}.saved`, refs: keys });
  await indexRecord(ctx.workspaceId, contract, key, keys);
  return true;
}

/**
 * Erases a person. If an object that names them must still be kept (a contract with a kind of record whose years have
 * not run out), they are restricted instead: hidden from every list, tool and briefing, readable only through the
 * export, and erased by the tick when the last period ends (`restrictionsDue`). Otherwise: their key is destroyed,
 * the texts of the entries about them are shredded, their objects' personal fields blanked (an object kept under one
 * of their addresses is removed), the deliveries from them, their mail and the files about them lose their content
 * and keep their checksums, the documents about them are removed, their identifiers leave the book and the journal's
 * lookup, and the contact stays as `ERASED` so its key still resolves. Only the human erases; the tick and a restore
 * erase again what the human erased before.
 */
export const subjectErase = act(async function subjectErase(ctx: Ctx, key: string, opts: { force?: boolean; tick?: boolean } = {}) {
  const asked = ctx.actor.startsWith("human:");
  // The platform erases only what the human decided before: again after a restore (force), or when a restriction ends (tick).
  if (!asked && !(ctx.actor === "system" && (opts.force || opts.tick))) throw new OpsError("Only the human erases a person. Propose it with contact_erase.");
  const db = await getDb();
  const r = await subjectReach(ctx.workspaceId, key);
  const k = r.contact.key;
  if (r.contact.erasedAt) throw new OpsError("This person is already erased.");
  const keep = r.kept.map((x) => x.until).sort().at(-1);
  if (keep && !opts.force) {
    await db.update(s.contacts).set({ restrictedUntil: keep, updatedAt: clock() }).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.key, k)));
    await journalWrite(ctx, "decision", msg(ctx).subjectRestricted(keep), { key: k, until: keep, kept: r.kept.length }, { type: "subject.restricted", refs: [{ kind: "contact", key: k }] });
    return { key: k, restrictedUntil: keep, erased: false };
  }
  // 1. Objects first, while their keys still find their entries: blanked, or removed when kept under an address.
  let blanked = 0, removed = 0;
  for (const o of r.objects) {
    if (EMAIL_KEY.test(o.key) && r.ids.some((i) => i.value === refValue("email", o.key))) { await recordRemove(ctx, o.contract, o.key, "erased").catch(() => null); removed += 1; }
    else if (await recordBlank(ctx, o.contract, o.key)) blanked += 1;
  }
  // 2. Documents and desk items about them.
  for (const d of r.documents) await documentRemove(ctx, d.id).catch(() => null);
  const aboutThem = (await db.select({ id: s.items.id }).from(s.items).where(and(eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.contactKey, k)))).map((i) => i.id);
  await aheadErase(ctx.workspaceId, [...new Set([...aboutThem, ...r.itemIds])], ERASED);
  await db.update(s.items).set({ contactKey: null, next: null, advice: null, link: null }).where(and(eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.contactKey, k)));
  if (r.itemIds.length) await db.update(s.items).set({ body: ERASED, response: null, answers: null, next: null, advice: null, link: null }).where(and(eq(s.items.workspaceId, ctx.workspaceId), inArray(s.items.id, r.itemIds)));
  // 3. Keys: theirs destroyed, the texts of the entries about them shredded.
  await db.insert(s.subjectKeys).values({ workspaceId: ctx.workspaceId, subject: k, key: null, erasedAt: clock() }).onConflictDoUpdate({ target: [s.subjectKeys.workspaceId, s.subjectKeys.subject], set: { key: null, erasedAt: clock() } });
  for (let i = 0; i < r.journalIds.length; i += 1000) await db.update(s.entryKeys).set({ key: null, shreddedAt: clock() }).where(and(eq(s.entryKeys.workspaceId, ctx.workspaceId), inArray(s.entryKeys.journalId, r.journalIds.slice(i, i + 1000))));
  // 4. Originals: deliveries, mail and files lose their content; their checksums stay in the journal and the archive.
  if (r.raw.length) await db.update(s.rawItems).set({ payload: { erased: true }, erasedAt: clock(), note: ERASED }).where(and(eq(s.rawItems.workspaceId, ctx.workspaceId), inArray(s.rawItems.id, r.raw)));
  const mailIds = r.mail.map((m) => m.id);
  if (mailIds.length) {
    await db.update(s.mailMessages).set({ from: ERASED, to: ERASED, cc: "", subject: ERASED, text: "", erasedAt: clock() }).where(and(eq(s.mailMessages.workspaceId, ctx.workspaceId), inArray(s.mailMessages.id, mailIds)));
    await db.delete(s.mailRefs).where(and(eq(s.mailRefs.workspaceId, ctx.workspaceId), inArray(s.mailRefs.messageId, mailIds)));
    await db.update(s.mailAttachments).set({ name: ERASED, text: null }).where(and(eq(s.mailAttachments.workspaceId, ctx.workspaceId), inArray(s.mailAttachments.messageId, mailIds)));
  }
  const fileIds = r.files.map((f) => f.id);
  if (fileIds.length) await db.update(s.files).set({ name: ERASED, text: null, erasedAt: clock() }).where(and(eq(s.files.workspaceId, ctx.workspaceId), inArray(s.files.id, fileIds)));
  // An original shared with mail that is not erased stays in storage.
  const fileKeys = fileIds.length ? (await db.select({ k: s.files.storageKey }).from(s.files).where(and(eq(s.files.workspaceId, ctx.workspaceId), inArray(s.files.id, fileIds)))).map((x) => x.k) : [];
  const storageKeys = [...r.mail.map((m) => m.storageKey), ...fileKeys];
  const stillUsed = storageKeys.length ? new Set((await db.select({ k: s.mailMessages.storageKey }).from(s.mailMessages).where(and(eq(s.mailMessages.workspaceId, ctx.workspaceId), inArray(s.mailMessages.storageKey, storageKeys), isNull(s.mailMessages.erasedAt)))).map((x) => x.k)) : new Set<string>();
  const gone = [...new Set(storageKeys)].filter((x) => !stillUsed.has(x));
  // A file's preview goes with it whether or not the original stays for mail: it shows what the person was.
  const goneThumbs = fileKeys.map(thumbKey);
  if (gone.length || goneThumbs.length) await afterCommit(async () => { for (const x of [...gone, ...goneThumbs]) await deleteObject(x).catch(() => null); });
  // 5. The contact: nothing of the person, the key stays; identifiers leave the book and the journal's lookup.
  await db.update(s.contacts).set({ name: ERASED, position: "", address: "", website: "", note: "", locale: "", channel: "", roleKeys: [], pinned: [], orgKey: null, restrictedUntil: null, erasedAt: clock(), updatedAt: clock() }).where(and(eq(s.contacts.workspaceId, ctx.workspaceId), eq(s.contacts.key, k)));
  await db.delete(s.contactIds).where(and(eq(s.contactIds.workspaceId, ctx.workspaceId), eq(s.contactIds.contactKey, k), ne(s.contactIds.kind, "alias")));
  for (const i of r.ids) await refForget(ctx.workspaceId, i.kind, i.value);
  await db.insert(s.subjectErasures).values({ workspaceId: ctx.workspaceId, subject: k }).onConflictDoNothing();
  const counts = { entries: r.journalIds.length, deliveries: r.raw.length, blanked, removed, mail: mailIds.length, files: fileIds.length, documents: r.documents.length, items: r.itemIds.length, identifiers: r.ids.length };
  await journalWrite(ctx, "decision", msg(ctx).subjectErased, { key: k, ...counts }, { type: "subject.erased", refs: [{ kind: "contact", key: k }] });
  return { key: k, erased: true, ...counts };
});

/** Shreds the free text of one journal entry (a mention of an erased person the human chose to remove). The entry and the chain stay. */
export const entryShred = act(async function entryShred(ctx: Ctx, journalId: number) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human shreds a journal text.");
  const db = await getDb();
  const [e] = await db.select({ id: s.journal.id }).from(s.journal).where(and(eq(s.journal.workspaceId, ctx.workspaceId), eq(s.journal.id, journalId)));
  if (!e) throw new OpsError(`Journal entry ${journalId} not found.`);
  const done = await db.update(s.entryKeys).set({ key: null, shreddedAt: clock() }).where(and(eq(s.entryKeys.workspaceId, ctx.workspaceId), eq(s.entryKeys.journalId, journalId), isNull(s.entryKeys.shreddedAt))).returning({ id: s.entryKeys.id });
  if (!done.length) throw new OpsError("This entry has no text of its own left to shred: its summary is written by the platform and names no one, or it was shredded already.");
  await journalWrite(ctx, "decision", msg(ctx).entryShredded, { journalId }, { type: "entry.shredded", refs: [{ kind: "entry", key: String(journalId) }] });
  return { journalId, shredded: true };
});

/**
 * The tick's part: people restricted while a period of keeping ran are erased once the last period has ended. Looks
 * across workspaces at the contacts table alone, never at a journal.
 */
export async function restrictionsDue() {
  const db = await getDb();
  const due = await db.select({ workspaceId: s.contacts.workspaceId, key: s.contacts.key }).from(s.contacts).where(and(isNotNull(s.contacts.restrictedUntil), lt(s.contacts.restrictedUntil, todayDay()), isNull(s.contacts.erasedAt))).limit(100);
  let erased = 0;
  for (const d of due) {
    const ws = await getWorkspace(d.workspaceId).catch(() => null);
    if (!ws) continue;
    // Erased when nothing must be kept any more; restricted on to a later end when something kept since still runs.
    const done = await subjectErase({ workspaceId: d.workspaceId, actor: "system", locale: ws.locale as Locale }, d.key, { tick: true }).catch(() => null);
    if (done?.erased) erased += 1;
  }
  return { erased };
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { SHARED_MAIL_DOMAINS, contactBrief, contactBriefs, contactFromRole, contactVisible, mailTo };
