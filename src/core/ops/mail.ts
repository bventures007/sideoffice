import { startLink, removeChannel } from "../channels";
import { messages } from "../messages";
import { getDb, schema as s } from "@/db";
import { eq, and, inArray, gte, lt, isNull, or, sql, asc, count, lte, desc, ne, isNotNull } from "drizzle-orm";
import * as mail from "../mail";
import { type Ref } from "../refs";
import { randomBytes } from "node:crypto";
import { type AccessScope, scopeMailboxes, scopePeriod } from "../access-scope";
import { storageAvailable, getObject } from "@/lib/storage";
import { CREDITS } from "../plans";
import { type Ctx, OpsError, act, msg } from "./base";
import { getWorkspace } from "./workspace";
import { nudgeAfterCommit, nudgeTargets } from "./nudge";
import { accessLabels } from "./mirror";
import { clock, noWayOut } from "./operator";
import { creditSpend, planGate, planNotice, planUsage } from "./plans";
import { freeText, journalQuery, journalWrite, personal } from "./journal";
import { rawComplete, rawIngest } from "./sources";
import { itemCreate } from "./desk";
import { COFOUNDER_KEY } from "./tasks";
import { stageCheck } from "./buildouts";
import { actorMembers, membersCarried } from "./timetable";
import { allowedRefs, countGate, ruleControlSample, tellAboutCounts } from "./rules";
import { archivedAttachment, archivedMessage, mailArchiveSearch, mailFromArchive } from "./mail-archive";
import { UUID, fileGet, fileStore } from "./files";
import { roleList, skillList } from "./skills";
import { CONTACT_RELATIONS, SHARED_MAIL_DOMAINS, contactKeysFor, contactVisible, mailTo } from "./contacts";
import { skillsForSource } from "./journey";

// ---------- Channels ----------

export async function channelStartLink(ctx: Ctx, userId: string) {
  await noWayOut(ctx, "linking a phone");
  return startLink(ctx.workspaceId, userId);
}

export const channelLinked = act(async function channelLinked(ctx: Ctx, left: string[] = []) {
  await journalWrite(ctx, "action", msg(ctx).waLinkedJournal(ctx.actor.replace(/^human:/, "")), { channel: "whatsapp" }, { type: "channel.linked" });
  // A number belongs to one workspace: where it was linked before, it is gone now, and that workspace's journal says so.
  for (const workspaceId of left) {
    const locale = (await getWorkspace(workspaceId))?.locale;
    await journalWrite({ workspaceId, actor: "system", locale }, "action", messages(locale).waRemovedJournal, { channel: "whatsapp", linkedElsewhere: true }, { type: "channel.removed" });
  }
});

export const channelDisconnect = act(async function channelDisconnect(ctx: Ctx, id: string) {
  if (await removeChannel(ctx.workspaceId, id)) await journalWrite(ctx, "action", msg(ctx).waRemovedJournal, { channel: "whatsapp", id }, { type: "channel.removed" });
});

/** The human behind a channel, as an acting context. */
export async function ctxForUser(workspaceId: string, userId: string): Promise<Ctx> {
  const db = await getDb();
  const [[user], ws] = await Promise.all([db.select().from(s.users).where(eq(s.users.id, userId)), getWorkspace(workspaceId)]);
  return { workspaceId, actor: `human:${user?.name ?? user?.email ?? userId}`, locale: ws.locale };
}

export async function itemGet(workspaceId: string, id: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.items).where(and(eq(s.items.id, id), eq(s.items.workspaceId, workspaceId)));
  return row ?? null;
}

// ---------- Mail ----------

/** Turns provider failures into messages the agent or human can act on. */
async function mailCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof mail.MailError) throw new OpsError(e.message);
    throw e;
  }
}

export type IncomingFile = { name: string; mime: string; bytes: Uint8Array };

/**
 * A forwarded email arrives at the workspace's address and lands unchanged in raw data. Its attachments are
 * stored as files and linked to the raw item, so the agent can read them and the trail stays complete.
 */
export async function emailInbound(to: string, payload: Record<string, unknown>, attachments: IncomingFile[] = [], original?: Uint8Array) {
  const ws = await mail.workspaceForAddress(to);
  if (!ws) return null;
  const ctx: Ctx = { workspaceId: ws.id, actor: "source:email", locale: ws.locale };
  // Reserve the raw item first so every attachment can point at it, then complete its payload.
  const raw = await rawIngest(ctx, "email", payload, { refs: await mailAnswering(ws.id, to) });
  const stored = [];
  for (const a of attachments) {
    const info = { filename: a.name, mimeType: a.mime, size: a.bytes.byteLength };
    try {
      const f = await fileStore(ctx, { ...a, origin: "email", refs: [{ kind: "raw", key: raw.id }] });
      stored.push({ ...info, fileId: f.id });
    } catch (e) {
      if (!(e instanceof OpsError)) console.error("attachment not stored", e);
      stored.push({ ...info, notStored: e instanceof OpsError ? e.message : "storage failed" });
    }
  }
  // The message exactly as it arrived, kept as a file: the parsed fields above are only a reading of it.
  let originalFileId: string | null = null;
  if (original?.byteLength) {
    originalFileId = await fileStore(ctx, { name: "original.eml", mime: "message/rfc822", bytes: original, origin: "email", refs: [{ kind: "raw", key: raw.id }] }).then((f) => f.id, () => null);
  }
  if (stored.length || originalFileId) {
    const completed = { ...payload, ...(stored.length ? { attachments: stored } : {}), ...(originalFileId ? { originalFileId } : {}) };
    await rawComplete(ctx, raw.id, "email", completed, [...(stored.length ? ["attachments"] : []), ...(originalFileId ? ["originalFileId"] : [])]);
  }
  return raw;
}

/** Keys a reference carries over from the mail it answers: what that mail was about, not how it travelled. */
const NOT_INHERITED = new Set(["email", "file", "mail", "thread", "source", "raw"]);

/**
 * The conversation a mail to the address belongs to. One to `slug+<mail id>@domain` answers the mail sent from the
 * address with that id (`mailSend`): it joins that mail's conversation and takes what it was about (a case, a
 * contact), so the answer shows in that object's history too. Any other begins a conversation of its own.
 */
async function mailAnswering(workspaceId: string, to: string): Promise<Ref[]> {
  const tag = mail.addressTag(to);
  const [sent] = tag ? await journalQuery(workspaceId, { type: "email.sent", refs: [{ kind: "mail", key: tag }], limit: 1 }) : [];
  if (!sent) return [{ kind: "thread", key: `t_${randomBytes(6).toString("hex")}` }];
  return [{ kind: "mail", key: tag! }, ...sent.refs.filter((r) => r.kind === "thread" || !NOT_INHERITED.has(r.kind))];
}

/** The conversation of a mail that arrived at the address, read off its entry: its thread, and the mail it answers. */
export async function rawConversation(workspaceId: string, rawId: string) {
  const [entry] = await journalQuery(workspaceId, { type: "source.received", refs: [{ kind: "raw", key: rawId }], limit: 1 });
  const threadId = entry?.refs.find((r) => r.kind === "thread")?.key;
  if (!entry || !threadId) return null;
  const mailKey = entry.refs.find((r) => r.kind === "mail")?.key;
  const [sent] = mailKey ? await journalQuery(workspaceId, { type: "email.sent", refs: [{ kind: "mail", key: mailKey }], limit: 1 }) : [];
  const d = (sent?.details ?? {}) as { subject?: string };
  return { threadId, ...(sent ? { answers: { mail: mailKey!, subject: d.subject ?? null, sentAt: sent.at } } : {}), about: entry.refs.filter((r) => !NOT_INHERITED.has(r.kind)) };
}

/**
 * Connects a mailbox, in one of two roles: `own`, the co-founder's own mailbox under Connections, the one it reads
 * and writes from (a mailbox before it in that role becomes an archive); or `archive`, a source under Sources it
 * only reads and searches, never sends from (`mail.ts` refuses). Connecting the same mailbox again changes its role.
 */
export async function mailboxConnect(ctx: Ctx, code: string, redirectUri: string, as: "own" | "archive" = "own") {
  await noWayOut(ctx, "connecting a mailbox");
  await planGate(ctx, "mailboxes");
  const before = (await mail.mailboxesOf(ctx.workspaceId)).find((b) => b.sends)?.email ?? null;
  const box = await mailCall(() => mail.connectGoogle(ctx.workspaceId, ctx.actor, code, redirectUri, as === "own"));
  const replaced = as === "own" && before && before !== box.email ? before : null;
  await mailboxConnected(ctx, box.email, as, replaced);
  return box;
}

/**
 * What follows a mailbox stored at the provider: its entry, and the look whether it brings the next stage.
 */
export const mailboxConnected = act(async function mailboxConnected(ctx: Ctx, email: string, as: "own" | "archive", replaced: string | null) {
  await journalWrite(ctx, "action", msg(ctx).mailConnected(email), { email, as, ...(replaced ? { ownBefore: replaced } : {}) }, { type: "mailbox.connected", refs: [{ kind: "mailbox", key: email }, ...(replaced ? [{ kind: "mailbox", key: replaced }] : [])] });
  await stageCheck(ctx);
});

/**
 * Renews the sign-in of a mailbox that is connected, in its role, without disconnecting it: the same mailbox (its id,
 * its archive, whom its mail was given to, the routes), only the token is new. An import that waited for the sign-in
 * goes on where it stood. Signing in with another account is refused and changes nothing.
 */
export async function mailboxReconnect(ctx: Ctx, id: string, code: string, redirectUri: string) {
  await noWayOut(ctx, "connecting a mailbox");
  const box = (await mail.mailboxesOf(ctx.workspaceId)).find((b) => b.id === id);
  if (!box) throw new OpsError("This mailbox is not connected any more. Connect it anew.");
  const row = await mailCall(() => mail.connectGoogle(ctx.workspaceId, ctx.actor, code, redirectUri, box.sends, box.email));
  return mailboxReconnected(ctx, row.id, row.email);
}

/** What follows a renewed sign-in: an import that waited for it runs again, and one entry says so with the state before. */
export const mailboxReconnected = act(async function mailboxReconnected(ctx: Ctx, id: string, email: string) {
  const db = await getDb();
  const [imp] = await db.select({ id: s.mailImports.id, state: s.mailImports.state }).from(s.mailImports).where(and(eq(s.mailImports.workspaceId, ctx.workspaceId), eq(s.mailImports.mailboxId, id))).limit(1);
  const resumed = imp?.state === "reconnect";
  if (resumed) await db.update(s.mailImports).set({ state: "running", reason: null, resumeAt: null, strikes: 0, updatedAt: clock() }).where(eq(s.mailImports.id, imp.id));
  await journalWrite(ctx, "action", msg(ctx).mailReconnected(email), { email, mailboxId: id, importBefore: imp?.state ?? null, ...(resumed ? { importNow: "running" } : {}) }, { type: "mailbox.reconnected", refs: [{ kind: "mailbox", key: email }] });
  return { id, email, importBefore: imp?.state ?? null, resumed };
});

export async function mailboxDisconnect(ctx: Ctx, id: string) {
  const box = await mail.removeMailbox(ctx.workspaceId, id);
  if (!box) return;
  // Taking over stops with the mailbox; the archive stays the company's memory.
  const db = await getDb();
  await db.delete(s.mailImportQueue).where(and(eq(s.mailImportQueue.workspaceId, ctx.workspaceId), eq(s.mailImportQueue.mailboxId, id)));
  await db.delete(s.mailImports).where(and(eq(s.mailImports.workspaceId, ctx.workspaceId), eq(s.mailImports.mailboxId, id)));
  await journalWrite(ctx, "action", msg(ctx).mailRemoved(box.email), { email: box.email }, { type: "mailbox.removed", refs: [{ kind: "mailbox", key: box.email }] });
}

export const mailboxList = async (workspaceId: string, scope?: AccessScope) => {
  const boxes = scopeMailboxes(scope);
  return (await mail.mailboxesOf(workspaceId)).filter((b) => boxes === null || boxes.includes(b.email.toLowerCase()));
};
/**
 * Searches mail: in the archive once a mailbox has one (`mailArchiveSearch`), else, or with `live`, at the
 * provider in its own search syntax (Gmail's), which copies nothing.
 */
export async function mailSearch(workspaceId: string, opts: Parameters<typeof mailArchiveSearch>[1] & { live?: boolean }, scope?: AccessScope) {
  // An access narrowed to some mailboxes or a period searches the archive only, where both can be held.
  if (scope) return mailArchiveSearch(workspaceId, opts, scope);
  const db = await getDb();
  const [archive] = await db.select({ id: s.mailImports.id }).from(s.mailImports).where(eq(s.mailImports.workspaceId, workspaceId)).limit(1);
  // Whom mail was given to and whether it was read only the archive knows.
  if (archive && (!opts.live || opts.assigned || opts.unread)) return mailArchiveSearch(workspaceId, opts);
  return mailCall(() => mail.mailSearch(workspaceId, { query: opts.query, limit: Math.min(opts.limit ?? 10, 25), account: opts.account }));
}
/**
 * Reads one email from the connected mailbox. The first time a message is read it becomes a source like every
 * other arrival: its content in raw data, the message as the mailbox holds it as a file, one journal entry.
 */
export async function mailRead(ctx: Ctx, id: string, account?: string) {
  // An access narrowed to some mailboxes or a period reads only archived mail within them; the rest is not found.
  if (ctx.scope) {
    const boxes = scopeMailboxes(ctx.scope);
    const { after, before } = scopePeriod(ctx.scope);
    const m = s.mailMessages;
    const db = await getDb();
    const [row] = boxes?.length === 0 ? [] : await db.select({ account: m.account }).from(m).where(and(eq(m.workspaceId, ctx.workspaceId), eq(m.providerId, id), account ? eq(m.account, account.toLowerCase()) : undefined, boxes ? inArray(m.account, boxes) : undefined, after ? gte(m.date, after) : undefined, before ? lt(m.date, before) : undefined)).limit(1);
    if (!row) throw new OpsError(`Email ${id} not found`);
    account = row.account;
  }
  // From the archive when it holds the message: nothing is fetched again, and the original is the one sealed.
  const archived = await archivedMessage(ctx.workspaceId, id, account);
  const fromArchive = archived ? await mailFromArchive(archived).catch(() => null) : null;
  const m = fromArchive?.mail ?? (await mailCall(() => mail.mailRead(ctx.workspaceId, id, account)));
  // Read in full by the AI whose it is, it is no longer new mail in the briefing: what nobody was given, or what was given
  // to a member this access reads for (`mailReadsFor`). A narrowed access reads for someone else.
  if (archived && !archived.readAt && !ctx.scope && (!archived.assignedRole || (await mailReadsFor(ctx.workspaceId, ctx.roleKey)).includes(archived.assignedRole))) await mailMarkRead(ctx.workspaceId, archived.id);
  const known = await journalQuery(ctx.workspaceId, { type: "source.received", refs: [{ kind: "mail", key: m.id }], limit: 1 });
  if (known.length) return { ...m, rawItemId: known[0].refs.find((r) => r.kind === "raw")?.key ?? null, assignedTo: archived?.assignedRole ?? (archived ? COFOUNDER_KEY : null) };
  const intake: Ctx = { workspaceId: ctx.workspaceId, actor: "source:mailbox", locale: ctx.locale };
  const sender = /<([^>]+)>/.exec(m.from)?.[1] ?? m.from;
  const raw = await rawIngest(intake, "mailbox", { ...m, from: sender, sender: m.from }, { note: m.account, refs: [{ kind: "mail", key: m.id }, { kind: "thread", key: m.threadId }] });
  // Best effort: the original is worth having, but reading the mail must not fail because storing it did.
  const original = !storageAvailable() ? null : (fromArchive?.bytes ?? (await mail.mailOriginal(ctx.workspaceId, id, m.account).catch(() => null)));
  if (original) {
    const file = await fileStore(intake, { name: "original.eml", mime: "message/rfc822", bytes: original, origin: "mailbox", refs: [{ kind: "raw", key: raw.id }, { kind: "mail", key: m.id }] }).catch(() => null);
    if (file) await rawComplete(intake, raw.id, "mailbox", { ...m, from: sender, sender: m.from, originalFileId: file.id }, ["originalFileId"]);
  }
  // The source's id, so an object made from this mail names it (raw_item_id) and its trace begins with the delivery.
  return { ...m, rawItemId: raw.id, assignedTo: archived?.assignedRole ?? (archived ? COFOUNDER_KEY : null) };
}

/** Notes that the co-founder has read a message; the reading itself is journalled as the source it makes (rawIngest). */
async function mailMarkRead(workspaceId: string, id: string) {
  const db = await getDb();
  await db.update(s.mailMessages).set({ readAt: new Date() }).where(and(eq(s.mailMessages.workspaceId, workspaceId), eq(s.mailMessages.id, id), isNull(s.mailMessages.readAt)));
}

/**
 * New mail for the co-founder: received in the mailbox it sends from since that mailbox was connected (not the
 * past taken over, not mailboxes connected as sources), no newsletter, not read in full yet, oldest first.
 * The briefing names it with the skills that handle mailbox mail; reading it (`mailRead`) makes it a source.
 */
export const MAIL_NEW = { brief: 20 } as const;

export async function mailNew(workspaceId: string, limit: number = MAIL_NEW.brief, who?: { roles: string[]; unassigned: boolean }) {
  const box = (await mail.mailboxesOf(workspaceId)).find((b) => b.sends);
  if (!box) return { count: 0, messages: [] };
  const m = s.mailMessages;
  const db = await getDb();
  // Whose: a member its own (and what nobody was given, where it handles mailbox mail), the co-founder what nobody was
  // given and what was given to the members it carries (`mailWho`).
  const parts = !who ? [] : [who.roles.length ? inArray(m.assignedRole, who.roles) : undefined, who.unassigned ? isNull(m.assignedRole) : undefined].filter((c) => c !== undefined);
  const whose = !who ? undefined : parts.length ? or(...parts) : sql`false`;
  const where = and(eq(m.workspaceId, workspaceId), eq(m.account, box.email.toLowerCase()), isNull(m.readAt), eq(m.direction, "in"), eq(m.bulk, false), gte(m.date, box.createdAt), whose);
  const [rows, [{ n }]] = await Promise.all([
    db.select({ id: m.providerId, from: m.from, subject: m.subject, threadId: m.threadId, date: m.date, attachments: m.attachments }).from(m).where(where).orderBy(asc(m.date)).limit(Math.min(limit, 100)),
    db.select({ n: count() }).from(m).where(where),
  ]);
  return { count: n, messages: rows.map((r) => ({ id: r.id, from: r.from, subject: r.subject, threadId: r.threadId, date: r.date, attachments: r.attachments.length })) };
}

/**
 * Every mail that leaves the mailbox the co-founder sends from is in the journal, whoever wrote it and however it was
 * sent (rule 12). Sent through `mail_send` it has its `email.sent` entry already; sent past the platform (by hand in
 * the mailbox, or by an AI through a connector of its own) the mail tick writes one `email.left` entry per mail once
 * it is archived: recipients, subject, the time it went out and its text, sealed like `email.sent`. Nobody has to file
 * anything. `graceMinutes` lets a `mail_send` that just went out write its own entry first; mail sent before the
 * mailbox was connected as the co-founder's stays in the archive only (`sentFiledAt` set on arrival).
 */
export const MAIL_SENT = { graceMinutes: 2, batch: 25, desk: 200 } as const;

/** For the tick alone: which mailboxes hold sent mail not yet in the journal. Across workspaces, as `mailDatesDue`. */
export async function mailSentDue(limit = 20) {
  const db = await getDb();
  return db.selectDistinct({ workspaceId: s.mailMessages.workspaceId, account: s.mailMessages.account }).from(s.mailMessages).where(isNull(s.mailMessages.sentFiledAt)).limit(limit);
}

/** The next sent mails of one mailbox to put in the journal, oldest first, with where their originals are (the tick reads the program they were written with). */
export async function mailSentPending(workspaceId: string, account: string, limit: number = MAIL_SENT.batch) {
  const db = await getDb();
  const m = s.mailMessages;
  return db.select({ id: m.id, storageKey: m.storageKey, erasedAt: m.erasedAt }).from(m)
    .where(and(eq(m.workspaceId, workspaceId), eq(m.account, account), isNull(m.sentFiledAt), lte(m.archivedAt, new Date(clock().getTime() - MAIL_SENT.graceMinutes * 60_000))))
    .orderBy(m.date).limit(limit);
}

/**
 * Puts sent mail of the co-founder's mailbox into the journal: one `email.left` entry per mail that has no `email.sent`
 * (refs: each recipient's email, the contact the first one finds, thread, mail, mailbox; `mailer` as a key of its own
 * when the original names the program it was written with), all of one call under one `batch`, which is how the desk
 * groups them. A mail whose mailbox no longer sends, or that was erased, is only marked. Written by the mail tick.
 */
export const mailSentFile = act(async function mailSentFile(ctx: Ctx, account: string, items: { messageId: string; mailer?: string | null }[]) {
  const db = await getDb();
  const m = s.mailMessages;
  const ids = items.map((i) => i.messageId).filter((i) => UUID.test(i));
  if (!ids.length) return { filed: 0, known: 0 };
  const rows = await db.select().from(m).where(and(eq(m.workspaceId, ctx.workspaceId), eq(m.account, account), inArray(m.id, ids), isNull(m.sentFiledAt)));
  if (!rows.length) return { filed: 0, known: 0 };
  const own = account.toLowerCase();
  const [box] = await db.select({ sends: s.mailboxes.sends }).from(s.mailboxes).where(and(eq(s.mailboxes.workspaceId, ctx.workspaceId), sql`lower(${s.mailboxes.email}) = ${own}`)).limit(1);
  // Sent through mail_send: its entry is there already, under the key mail.
  const known = new Set((await db.select({ key: s.journalRefs.key }).from(s.journalRefs).innerJoin(s.journal, eq(s.journal.id, s.journalRefs.journalId))
    .where(and(eq(s.journalRefs.workspaceId, ctx.workspaceId), eq(s.journalRefs.kind, "mail"), inArray(s.journalRefs.key, rows.map((r) => r.providerId)), eq(s.journal.workspaceId, ctx.workspaceId), inArray(s.journal.type, ["email.sent", "email.left"])))).map((r) => r.key));
  const batch = randomBytes(4).toString("hex");
  let filed = 0;
  for (const r of rows.sort((a, b) => a.date.getTime() - b.date.getTime())) {
    if (box?.sends && !r.erasedAt && !known.has(r.providerId)) {
      const addresses = [...new Set([...addressesIn(r.to), ...addressesIn(r.cc)].filter((a) => a !== own))];
      const [contact] = addresses.length ? await contactKeysFor(ctx.workspaceId, [{ kind: "email", value: addresses[0] }]) : [];
      const mailer = mailerName(items.find((i) => i.messageId === r.id)?.mailer);
      await journalWrite(
        ctx,
        "fact",
        msg(ctx).mailLeft(),
        { account, batch, messageId: r.id, mail: r.providerId, threadId: r.threadId, sentAt: r.date.toISOString(), to: personal(contact ?? null, r.to), ...(r.cc ? { cc: personal(null, r.cc) } : {}), subject: freeText(r.subject), body: freeText(r.text), sha256: r.sha256, ...(r.attachments.length ? { attachments: r.attachments.length } : {}) },
        { type: "email.left", refs: [...addresses.map((key) => ({ kind: "email", key })), ...(contact ? [{ kind: "contact", key: contact }] : []), ...(r.threadId ? [{ kind: "thread", key: r.threadId }] : []), { kind: "mail", key: r.providerId }, { kind: "mailbox", key: account }, ...(mailer ? [{ kind: "mailer", key: mailer }] : [])] },
      );
      filed += 1;
    }
    await db.update(m).set({ sentFiledAt: clock() }).where(and(eq(m.workspaceId, ctx.workspaceId), eq(m.id, r.id)));
  }
  return { filed, known: rows.length - filed };
});

/** The program a mail says it was written with (X-Mailer, User-Agent), without its version: a hint, never who wrote it. */
export function mailerName(raw: string | null | undefined) {
  const v = (raw ?? "").replace(/\(.*?\)/g, " ").replace(/\s+v?\d[\w.-]*.*$/i, "").replace(/\s+/g, " ").trim().slice(0, 60);
  return v || null;
}

/** Who sent a mail, read off the journal, never stored: you (the founder said so), an AI (its `email.sent` or an entry of its own naming the mail), else nobody known, with the program where the mail names one. */
export type MailSender = { by: "you" } | { by: "ai"; name: string } | { by: "unknown"; mailer: string | null };

export async function mailSentBy(workspaceId: string, providerIds: string[]) {
  const out = new Map<string, MailSender>();
  const ids = [...new Set(providerIds.filter(Boolean))].slice(0, 500);
  if (!ids.length) return out;
  const db = await getDb();
  const r = s.journalRefs;
  const rows = await db.select({ key: r.key, id: s.journal.id, type: s.journal.type, actor: s.journal.actor }).from(r).innerJoin(s.journal, eq(s.journal.id, r.journalId))
    .where(and(eq(r.workspaceId, workspaceId), eq(r.kind, "mail"), inArray(r.key, ids), eq(s.journal.workspaceId, workspaceId))).orderBy(s.journal.id).limit(5000);
  const left = rows.filter((x) => x.type === "email.left").map((x) => x.id);
  const mailers = left.length ? await db.select({ id: r.journalId, key: r.key }).from(r).where(and(eq(r.workspaceId, workspaceId), eq(r.kind, "mailer"), inArray(r.journalId, left))) : [];
  const agents = rows.some((x) => x.actor.startsWith("agent:")) ? await Promise.all([actorMembers(workspaceId), accessLabels(workspaceId)]) : null;
  const nameOf = (actor: string) => agents?.[0].get(actor) ?? agents?.[1].get(actor.slice("agent:".length)) ?? actor.slice("agent:".length);
  for (const key of ids) {
    const mine = rows.filter((x) => x.key === key);
    const founder = mine.find((x) => x.type === "mail.sent_by_founder");
    const ai = mine.find((x) => x.type === "email.sent" && x.actor.startsWith("agent:")) ?? mine.find((x) => x.actor.startsWith("agent:"));
    const seen = mine.find((x) => x.type === "email.left");
    out.set(key, founder ? { by: "you" } : ai ? { by: "ai", name: nameOf(ai.actor) } : { by: "unknown", mailer: seen ? mailers.find((x) => x.id === seen.id)?.key ?? null : null });
  }
  return out;
}

/**
 * What the recipients are to the company, only where the address book has them: the contact an email finds (never a
 * domain's guess) with its relations and its organisation's. A recipient not in the book has none.
 */
async function recipientRelations(workspaceId: string, addresses: string[]) {
  const out = new Map<string, string>();
  const want = [...new Set(addresses.filter(Boolean))];
  if (!want.length) return out;
  const db = await getDb();
  const ids = await db.select({ value: s.contactIds.value, key: s.contactIds.contactKey }).from(s.contactIds).where(and(eq(s.contactIds.workspaceId, workspaceId), eq(s.contactIds.kind, "email"), inArray(s.contactIds.value, want)));
  if (!ids.length) return out;
  const found = await db.select({ key: s.contacts.key, orgKey: s.contacts.orgKey, relations: s.contacts.relations }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, [...new Set(ids.map((i) => i.key))]), contactVisible()));
  const orgKeys = [...new Set(found.map((c) => c.orgKey).filter((k): k is string => Boolean(k)))];
  const orgs = orgKeys.length ? await db.select({ key: s.contacts.key, relations: s.contacts.relations }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, orgKeys), contactVisible())) : [];
  for (const i of ids) {
    const c = found.find((x) => x.key === i.key);
    const rel = c ? [...c.relations, ...(orgs.find((o) => o.key === c.orgKey)?.relations ?? [])].find((x) => x !== "other") : undefined;
    if (rel) out.set(i.value, rel);
  }
  return out;
}

/**
 * The mail that went out lately, for the desk's conversation: each sent mail of the co-founder's mailbox since `since`
 * (by the time it went out), with whom it went to (as the archive shows it), its subject, what the first recipient is
 * to the company where the address book says so, who sent it, and the `batch` of the mail tick that found it. Mail sent
 * through `mail_send` is the co-founder's work and stands there already. Reads, never writes.
 */
export async function mailsOut(workspaceId: string, since: Date) {
  const entries = await journalQuery(workspaceId, { type: "email.left", from: since, limit: MAIL_SENT.desk });
  type Left = { batch?: string; messageId?: string; mail?: string; sentAt?: string; to?: unknown; subject?: unknown };
  const list = entries.map((e) => ({ at: e.at, d: (e.details ?? {}) as Left })).filter((x) => x.d.mail && x.d.sentAt && new Date(x.d.sentAt) >= since);
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const first = (to: string) => addressesIn(to)[0] ?? "";
  const [senders, relations] = await Promise.all([mailSentBy(workspaceId, list.map((x) => x.d.mail!)), recipientRelations(workspaceId, list.map((x) => first(text(x.d.to))))]);
  return list.map((x) => ({
    id: x.d.messageId ?? "",
    mail: x.d.mail!,
    batch: x.d.batch ?? x.at.toISOString(),
    sentAt: new Date(x.d.sentAt!),
    to: text(x.d.to).replace(/\s*<[^>]*>/g, "").replace(/"/g, "").trim() || first(text(x.d.to)),
    subject: text(x.d.subject),
    relation: relations.get(first(text(x.d.to))) ?? null,
    sender: senders.get(x.d.mail!) ?? ({ by: "unknown", mailer: null } as MailSender),
  }));
}

/** How many mails left the co-founder's mailbox today, however they were sent: its `email.sent` and `email.left` entries by the time they went out. */
async function mailsOutCount(workspaceId: string, from: Date) {
  const [sent, left] = await Promise.all([
    journalQuery(workspaceId, { type: "email.sent", from, limit: 1000 }),
    journalQuery(workspaceId, { type: "email.left", from, limit: 1000 }),
  ]);
  return sent.length + left.filter((e) => new Date(String((e.details as { sentAt?: string } | null)?.sentAt ?? e.at.toISOString())) >= from).length;
}

/**
 * The founder says they wrote these sent mails themselves (in the archive, on a mail nobody is known to have sent):
 * one entry naming each by its `mail` key, so it shows them as its sender. Human only; only sent mail of this company.
 */
export const mailSentByFounder = act(async function mailSentByFounder(ctx: Ctx, ids: string[]) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder says which mails they wrote; file yours with journal_reason about mail:<id>.");
  const want = [...new Set(ids.map((i) => i.trim()).filter(Boolean))];
  if (!want.length) throw new OpsError(msg(ctx).mailSentByFounderNone);
  const db = await getDb();
  const sent = new Set((await db.select({ id: s.mailMessages.providerId }).from(s.mailMessages).where(and(eq(s.mailMessages.workspaceId, ctx.workspaceId), eq(s.mailMessages.direction, "out"), inArray(s.mailMessages.providerId, want)))).map((r) => r.id));
  if (want.some((i) => !sent.has(i))) throw new OpsError("Only mail sent from your mailboxes is marked this way.");
  const by = await mailSentBy(ctx.workspaceId, want);
  const open = want.filter((i) => by.get(i)?.by === "unknown");
  if (!open.length) throw new OpsError(msg(ctx).mailSentByFounderKnown);
  await journalWrite(ctx, "decision", msg(ctx).mailSentByFounder(open.length), { count: open.length }, { type: "mail.sent_by_founder", refs: open.map((key) => ({ kind: "mail", key })) });
  return { marked: open.length };
});

// ---------- Mail distribution: new mail in the co-founder's own mailbox goes to the member whose work it is ----------

/**
 * Ceilings and times of mail distribution (rule 12). A route is read by the platform without thinking; what needs
 * reading the mail stays with the co-founder, which hands it on with `mail_assign`. A member that has not read its
 * mail after `remindHours` is knocked once more; after `returnHours` the mail goes back to the co-founder.
 */
export const MAIL_ROUTE = { max: 50, subjectChars: 100, trialDays: 30, trialRows: 2000, examples: 5, remindHours: 4, returnHours: 24, post: 30, postDays: 7, followUp: 200 } as const;
export type MailRouteInput = { id?: string; from?: string; to?: string; subject?: string; attachment?: boolean | null; relation?: string; roleKey: string; active?: boolean };
type MailRouteRow = typeof s.mailRoutes.$inferSelect;
type MailRouteView = { id: string; position: number; from: string; to: string; subject: string; attachment: boolean | null; relation: string; roleKey: string; active: boolean };
const routeView = (r: MailRouteRow): MailRouteView => ({ id: r.id, position: r.position, from: r.fromMatch, to: r.toMatch, subject: r.subjectMatch, attachment: r.hasAttachment, relation: r.relationMatch, roleKey: r.roleKey, active: r.active });

/** Every address in a header line, lower-case. */
const addressesIn = (text: string) => [...text.toLowerCase().matchAll(/[^\s<>,;:"'()[\]]+@[^\s<>,;:"'()[\]]+/g)].map((m) => m[0].replace(/\.+$/, ""));

/**
 * Whether a route holds for a mail: every condition it gives, and it gives at least one. `relations` are what the
 * sender is to the company by the address book (`mailSenderRelations`); a route on a relation never holds without them.
 */
export function mailRouteMatches(r: { from: string; to: string; subject: string; attachment: boolean | null; relation?: string }, m: { from: string; to: string; cc: string; subject: string; attachments: number; relations?: readonly string[] }) {
  if (!r.from && !r.to && !r.subject && r.attachment == null && !r.relation) return false;
  if (r.relation && !m.relations?.includes(r.relation)) return false;
  if (r.from) {
    const from = addressesIn(m.from)[0] ?? "";
    const domain = from.split("@")[1] ?? "";
    if (r.from.includes("@") ? from !== r.from : domain !== r.from && !domain.endsWith(`.${r.from}`)) return false;
  }
  if (r.to && !addressesIn(`${m.to} ${m.cc}`).includes(r.to)) return false;
  if (r.subject && !m.subject.toLowerCase().includes(r.subject.toLowerCase())) return false;
  if (r.attachment != null && m.attachments > 0 !== r.attachment) return false;
  return true;
}

/**
 * What the senders of some mails are to the company, by the address book, keyed by the sender's address as it is
 * matched (lower-case): the relations of the contact the address finds, else of the organisation its domain finds
 * (never a shared mail service's domain), with a person's organisation's relations added. Erased and restricted
 * contacts count for nothing. Reads the book without thinking, like every other condition of a route.
 */
export async function mailSenderRelations(workspaceId: string, froms: string[]) {
  const out = new Map<string, string[]>();
  const senders = [...new Set(froms.map((f) => addressesIn(f)[0]).filter((a): a is string => Boolean(a)))];
  if (!senders.length) return out;
  const domains = [...new Set(senders.map((a) => a.split("@")[1] ?? "").filter((d) => d && !SHARED_MAIL_DOMAINS.has(d)))];
  const db = await getDb();
  const ids = await db.select({ kind: s.contactIds.kind, value: s.contactIds.value, key: s.contactIds.contactKey }).from(s.contactIds)
    .where(and(eq(s.contactIds.workspaceId, workspaceId), or(and(eq(s.contactIds.kind, "email"), inArray(s.contactIds.value, senders)), ...(domains.length ? [and(eq(s.contactIds.kind, "domain"), inArray(s.contactIds.value, domains))] : []))));
  if (!ids.length) return out;
  const found = await db.select({ key: s.contacts.key, orgKey: s.contacts.orgKey, relations: s.contacts.relations }).from(s.contacts)
    .where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, [...new Set(ids.map((i) => i.key))]), contactVisible()));
  const orgKeys = [...new Set(found.map((c) => c.orgKey).filter((k): k is string => Boolean(k)))].filter((k) => !found.some((c) => c.key === k));
  const orgs = orgKeys.length ? await db.select({ key: s.contacts.key, relations: s.contacts.relations }).from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, orgKeys), contactVisible())) : [];
  const byKey = new Map<string, { orgKey: string | null; relations: string[] }>([...found.map((c) => [c.key, c] as const), ...orgs.map((o) => [o.key, { orgKey: null, relations: o.relations }] as const)]);
  const relationsOf = (key: string) => { const c = byKey.get(key); if (!c) return []; return [...c.relations, ...(c.orgKey ? (byKey.get(c.orgKey)?.relations ?? []) : [])]; };
  for (const a of senders) {
    const byEmail = ids.find((i) => i.kind === "email" && i.value === a);
    const byDomain = ids.find((i) => i.kind === "domain" && i.value === a.split("@")[1]);
    const key = byEmail && byKey.has(byEmail.key) ? byEmail.key : byDomain?.key;
    const rel = key ? [...new Set(relationsOf(key))] : [];
    if (rel.length) out.set(a, rel);
  }
  return out;
}

/** Mails with what their senders are to the company, read once for a batch and only where a route asks for it. */
async function withSenderRelations<T extends { from: string; attachments: unknown[] }>(workspaceId: string, rows: T[], routes: { relation?: string }[]) {
  const rel = routes.some((r) => r.relation) ? await mailSenderRelations(workspaceId, rows.map((r) => r.from)) : new Map<string, string[]>();
  return rows.map((r) => ({ ...r, attachments: r.attachments.length, relations: rel.get(addressesIn(r.from)[0] ?? "") ?? [] }));
}

/** A route as given, made plain and checked: addresses lower-case, the member known, at least one condition. */
async function mailRouteClean(workspaceId: string, input: MailRouteInput) {
  const from = (input.from ?? "").trim().toLowerCase().replace(/^@/, "");
  const to = (input.to ?? "").trim().toLowerCase();
  const subject = (input.subject ?? "").trim().slice(0, MAIL_ROUTE.subjectChars);
  const attachment = input.attachment ?? null;
  const relation = (input.relation ?? "").trim().toLowerCase();
  if (relation && !(CONTACT_RELATIONS as readonly string[]).includes(relation)) throw new OpsError(`The sender's relation is one of ${CONTACT_RELATIONS.join(", ")}.`);
  if (from && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from) && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(from)) throw new OpsError("The sender is an address (billing@supplier.com) or a domain (supplier.com).");
  if (to && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new OpsError("The address it was sent to is one address, such as invoices@yourshop.com.");
  if (!from && !to && !subject && attachment == null && !relation) throw new OpsError("Give at least one condition: the sender, the address it was sent to, a word in the subject, attachments, or what the sender is to the company.");
  const roles = await roleList(workspaceId);
  const role = roles.find((r) => r.key === input.roleKey);
  if (!role) throw new OpsError(`There is no team member "${input.roleKey}". team_list names them; mail nobody's routes reach stays with the co-founder.`);
  return { route: { from, to, subject, attachment, relation, roleKey: role.key, active: input.active ?? true }, memberName: role.name };
}

/** The routes in the order they are asked. */
export async function mailRouteList(workspaceId: string) {
  const db = await getDb();
  return (await db.select().from(s.mailRoutes).where(eq(s.mailRoutes.workspaceId, workspaceId)).orderBy(asc(s.mailRoutes.position), asc(s.mailRoutes.createdAt)).limit(MAIL_ROUTE.max)).map(routeView);
}

const routeRefs = (id: string, roleKey: string): Ref[] => [{ kind: "mail_route", key: id }, { kind: "role", key: roleKey }];

/** Sets a route, new or changed. Only the founder (or their yes to the co-founder's proposal). */
export const mailRouteSave = act(async function mailRouteSave(ctx: Ctx, input: MailRouteInput) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder sets where mail goes. Propose a route with mail_route_propose.");
  const { route, memberName } = await mailRouteClean(ctx.workspaceId, input);
  const db = await getDb();
  const all = await db.select().from(s.mailRoutes).where(eq(s.mailRoutes.workspaceId, ctx.workspaceId)).limit(MAIL_ROUTE.max + 1);
  const before = input.id ? all.find((r) => r.id === input.id) : undefined;
  if (input.id && !before) throw new OpsError("No such route.");
  if (!before && all.length >= MAIL_ROUTE.max) throw new OpsError(`At most ${MAIL_ROUTE.max} routes.`);
  const values = { fromMatch: route.from, toMatch: route.to, subjectMatch: route.subject, hasAttachment: route.attachment, relationMatch: route.relation, roleKey: route.roleKey, active: route.active };
  const [row] = before
    ? await db.update(s.mailRoutes).set(values).where(and(eq(s.mailRoutes.workspaceId, ctx.workspaceId), eq(s.mailRoutes.id, before.id))).returning()
    : await db.insert(s.mailRoutes).values({ ...values, workspaceId: ctx.workspaceId, position: Math.max(0, ...all.map((r) => r.position + 1)), createdBy: ctx.actor }).returning();
  await journalWrite(ctx, "action", msg(ctx).mailRouteSaved(memberName), { route: routeView(row), before: before ? routeView(before) : null }, { type: "mail_route.saved", refs: [...routeRefs(row.id, row.roleKey), ...(before && before.roleKey !== row.roleKey ? [{ kind: "role", key: before.roleKey }] : [])] });
  return routeView(row);
});

export const mailRouteRemove = act(async function mailRouteRemove(ctx: Ctx, id: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder takes a route away.");
  const db = await getDb();
  const [before] = await db.delete(s.mailRoutes).where(and(eq(s.mailRoutes.workspaceId, ctx.workspaceId), eq(s.mailRoutes.id, id))).returning();
  if (!before) throw new OpsError("No such route.");
  await journalWrite(ctx, "action", msg(ctx).mailRouteRemoved, { before: routeView(before) }, { type: "mail_route.removed", refs: routeRefs(before.id, before.roleKey) });
});

/** Moves a route one place up (-1) or down (1): the first route that holds wins. */
export const mailRouteMove = act(async function mailRouteMove(ctx: Ctx, id: string, by: -1 | 1) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder orders the routes.");
  const list = await mailRouteList(ctx.workspaceId);
  const at = list.findIndex((r) => r.id === id);
  if (at < 0) throw new OpsError("No such route.");
  const to = at + by;
  if (to < 0 || to >= list.length) return list;
  const order = list.map((r) => r.id);
  [order[at], order[to]] = [order[to], order[at]];
  const db = await getDb();
  for (const [i, rid] of order.entries()) await db.update(s.mailRoutes).set({ position: i }).where(and(eq(s.mailRoutes.workspaceId, ctx.workspaceId), eq(s.mailRoutes.id, rid)));
  await journalWrite(ctx, "action", msg(ctx).mailRouteMoved, { order, before: list.map((r) => r.id) }, { type: "mail_route.moved", refs: routeRefs(id, list[at].roleKey) });
  return mailRouteList(ctx.workspaceId);
});

/** The mail received in the co-founder's own mailbox in the last days, newest first, as routes read it. */
async function mailReceivedLately(workspaceId: string, days: number, limit: number) {
  const box = (await mail.mailboxesOf(workspaceId)).find((b) => b.sends);
  if (!box) return [];
  const m = s.mailMessages;
  const db = await getDb();
  return db
    .select({ id: m.providerId, from: m.from, to: m.to, cc: m.cc, subject: m.subject, date: m.date, attachments: m.attachments, assignedRole: m.assignedRole })
    .from(m)
    .where(and(eq(m.workspaceId, workspaceId), eq(m.account, box.email.toLowerCase()), eq(m.direction, "in"), eq(m.bulk, false), isNull(m.erasedAt), gte(m.date, new Date(Date.now() - days * 86400_000))))
    .orderBy(desc(m.date))
    .limit(limit);
}

/**
 * What a route would have done in the last `MAIL_ROUTE.trialDays` days: how many mails it holds for and a few of them.
 * Reads only; for the founder's page and the co-founder before it proposes. A narrowed access gets none of it.
 */
export async function mailRouteTrial(ctx: Ctx, input: MailRouteInput) {
  if (ctx.scope) throw new OpsError("Not for an access that sees only part of the company.");
  const { route } = await mailRouteClean(ctx.workspaceId, input);
  const rows = await withSenderRelations(ctx.workspaceId, await mailReceivedLately(ctx.workspaceId, MAIL_ROUTE.trialDays, MAIL_ROUTE.trialRows), [route]);
  const hits = rows.filter((r) => mailRouteMatches(route, r));
  return { days: MAIL_ROUTE.trialDays, checked: rows.length, matched: hits.length, examples: hits.slice(0, MAIL_ROUTE.examples).map((r) => ({ id: r.id, date: r.date, from: r.from, subject: r.subject })) };
}

/** The trial of every route at once, for the page: one read of the mail, each route counted as if it stood alone. */
export async function mailRouteTrials(workspaceId: string) {
  const [routes, mails] = await Promise.all([mailRouteList(workspaceId), mailReceivedLately(workspaceId, MAIL_ROUTE.trialDays, MAIL_ROUTE.trialRows)]);
  const rows = await withSenderRelations(workspaceId, mails, routes);
  return new Map(routes.map((r) => {
    const hits = rows.filter((m) => mailRouteMatches(r, m));
    return [r.id, { matched: hits.length, examples: hits.slice(0, 3).map((m) => ({ id: m.id, date: m.date, from: m.from, subject: m.subject })) }];
  }));
}

/** The co-founder proposes a route; the founder's yes on the desk sets it (`itemResolve`). */
export const mailRoutePropose = act(async function mailRoutePropose(ctx: Ctx, input: MailRouteInput, reason: string) {
  if (ctx.scope) throw new OpsError("Not for an access that sees only part of the company.");
  if (!reason.trim()) throw new OpsError("Say with reason why mail like this should go to that member; the founder reads it before deciding.");
  const { route, memberName } = await mailRouteClean(ctx.workspaceId, { ...input, id: undefined });
  const trial = await mailRouteTrial(ctx, route);
  const words = msg(ctx).mailRouteWords(route, memberName);
  const body = [reason.trim(), words, msg(ctx).mailRouteTrialLine(trial.matched, trial.days)].join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).mailRouteProposal(memberName), body, refs: [{ kind: "role", key: route.roleKey }] });
  const change = { kind: "mail_route.save" as const, route };
  const db = await getDb();
  await db.update(s.items).set({ setupChange: change }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, route, trial: { checked: trial.checked, matched: trial.matched }, reason }, { type: "mail_route.proposed", refs: [{ kind: "item", key: item.id }, { kind: "role", key: route.roleKey }] });
  return { ...item, setupChange: change };
});

/**
 * The members whose mail an access reads as its own: a member's access its own; the co-founder's every member that
 * works through the platform with no AI of its own (way `connected`, not in `membersCarried`), because the
 * co-founder's AI does that member's work, as it runs its routines. Read off the accesses, never stored.
 */
async function mailReadsFor(workspaceId: string, roleKey?: string) {
  if (roleKey) return [roleKey];
  const [roles, carried] = await Promise.all([roleList(workspaceId), membersCarried(workspaceId)]);
  return roles.filter((r) => r.way === "connected" && !carried.has(r.key)).map((r) => r.key);
}

/**
 * Whose new mail an access reads: a member its own, and the mail nobody was given where one of its skills handles
 * mailbox mail; the co-founder the mail nobody was given and that of the members it carries (`mailReadsFor`).
 */
async function mailWho(workspaceId: string, roleKey?: string) {
  if (!roleKey) return { roles: await mailReadsFor(workspaceId), unassigned: true };
  const [skills, roles] = await Promise.all([skillList(workspaceId, { activeOnly: true }), roleList(workspaceId)]);
  const handlers = new Set(skillsForSource(skills, "mailbox").map((k) => k.key));
  return { roles: [roleKey], unassigned: Boolean(roles.find((r) => r.key === roleKey)?.skillKeys.some((k) => handlers.has(k))) };
}

/**
 * Gives new mail its member as it is archived (inside `mailArchiveBatch`): the member that has the thread already,
 * else the first route that holds, else nobody (the co-founder). One entry for the batch; returns who got how many.
 */
async function mailDistribute(ctx: Ctx, account: string, providerIds: string[]) {
  if (!providerIds.length) return new Map<string | null, number>();
  const db = await getDb();
  const m = s.mailMessages;
  const [routes, roles, fetched] = await Promise.all([
    mailRouteList(ctx.workspaceId),
    roleList(ctx.workspaceId),
    db.select({ id: m.id, providerId: m.providerId, threadId: m.threadId, from: m.from, to: m.to, cc: m.cc, subject: m.subject, attachments: m.attachments, date: m.date }).from(m).where(and(eq(m.workspaceId, ctx.workspaceId), eq(m.account, account), inArray(m.providerId, providerIds))),
  ]);
  const known = new Set(roles.map((r) => r.key));
  const live = routes.filter((r) => r.active && known.has(r.roleKey));
  const rows = await withSenderRelations(ctx.workspaceId, fetched, live);
  const given: { mail: string; role: string; by: string }[] = [];
  const counts = new Map<string | null, number>();
  for (const row of rows.sort((a, b) => a.date.getTime() - b.date.getTime())) {
    // An answer goes to whoever has the conversation, before any route.
    const [earlier] = row.threadId
      ? await db.select({ role: m.assignedRole }).from(m).where(and(eq(m.workspaceId, ctx.workspaceId), eq(m.threadId, row.threadId), ne(m.id, row.id), isNotNull(m.assignedRole))).orderBy(desc(m.assignedAt)).limit(1)
      : [];
    const thread = earlier?.role && known.has(earlier.role) ? earlier.role : null;
    const route = thread ? null : live.find((r) => mailRouteMatches(r, row));
    const role = thread ?? route?.roleKey ?? null;
    counts.set(role, (counts.get(role) ?? 0) + 1);
    if (!role) continue;
    const by = thread ? "thread" : `route:${route!.id}`;
    await db.update(m).set({ assignedRole: role, assignedAt: clock(), assignedBy: by, remindedAt: null }).where(and(eq(m.workspaceId, ctx.workspaceId), eq(m.id, row.id)));
    given.push({ mail: row.providerId, role, by });
  }
  if (given.length) {
    await journalWrite(ctx, "fact", msg(ctx).mailRouted(given.length), { account, mails: given }, { type: "mail.routed", refs: [{ kind: "mailbox", key: account }, ...[...new Set(given.map((g) => g.role))].map((key) => ({ kind: "role", key }))] });
  }
  return counts;
}

/**
 * Knocks on the AI of a member about mail given to it: the count only, and only that member's accesses; for a member
 * the co-founder carries (`mailReadsFor`), the co-founder's.
 */
async function mailNudgeMember(ctx: Ctx, roleKey: string, count: number, account: string | null) {
  const own = (await nudgeTargets(ctx.workspaceId, { roleKey })).filter((t) => t.roleKey === roleKey);
  const targets = own.length ? own : (await mailReadsFor(ctx.workspaceId)).includes(roleKey) ? await nudgeTargets(ctx.workspaceId, { roleKey: null }) : [];
  await nudgeAfterCommit(ctx, targets, "mail.new", null, { count, refs: account ? [{ kind: "mailbox", key: account }] : [] });
}

/**
 * Hands one mail of the co-founder's own mailbox to a member, or back to the co-founder (`to` null). The co-founder and
 * the founder hand on any; a member only what was given to it. The mail is new again for whoever gets it, and that AI
 * is knocked.
 */
export const mailAssign = act(async function mailAssign(ctx: Ctx, providerId: string, to: string | null) {
  if (ctx.scope) throw new OpsError("Not for an access that sees only part of the company.");
  const box = (await mail.mailboxesOf(ctx.workspaceId)).find((b) => b.sends);
  if (!box) throw new OpsError("There is no mailbox the co-founder sends from; only its mail is handed on.");
  const db = await getDb();
  const m = s.mailMessages;
  const [row] = await db.select().from(m).where(and(eq(m.workspaceId, ctx.workspaceId), eq(m.account, box.email.toLowerCase()), eq(m.providerId, providerId))).limit(1);
  if (!row || row.direction !== "in") throw new OpsError(`Mail ${providerId} is not in the mailbox the co-founder sends from.`);
  if (ctx.roleKey && row.assignedRole !== ctx.roleKey) throw new OpsError("You hand on only mail that was given to you. Ask the co-founder with desk_task_ask, or name it in the team room.");
  const target = to && to !== COFOUNDER_KEY ? to : null;
  const roles = await roleList(ctx.workspaceId);
  if (target && !roles.some((r) => r.key === target)) throw new OpsError(`There is no team member "${target}". team_list names them.`);
  if (target === row.assignedRole) return { mail: providerId, to: target ?? COFOUNDER_KEY, unchanged: true };
  await db.update(m).set({ assignedRole: target, assignedAt: clock(), assignedBy: ctx.actor, remindedAt: null, readAt: null }).where(and(eq(m.workspaceId, ctx.workspaceId), eq(m.id, row.id)));
  const name = target ? roles.find((r) => r.key === target)!.name : msg(ctx).cofounderWord;
  await journalWrite(ctx, "action", msg(ctx).mailAssigned(name), { mail: providerId, to: target, before: { role: row.assignedRole, by: row.assignedBy } }, {
    type: "mail.assigned",
    refs: [{ kind: "mail", key: providerId }, ...(row.threadId ? [{ kind: "thread", key: row.threadId }] : []), ...(target ? [{ kind: "role", key: target }] : []), ...(row.assignedRole ? [{ kind: "role", key: row.assignedRole }] : [])],
  });
  if (target) await mailNudgeMember(ctx, target, 1, box.email);
  else await nudgeAfterCommit(ctx, await nudgeTargets(ctx.workspaceId, { roleKey: null }), "mail.new", null, { count: 1, refs: [{ kind: "mailbox", key: box.email }] });
  return { mail: providerId, to: target ?? COFOUNDER_KEY };
});

/** Per member, the mail given to it and not read yet: how many, how many past `remindHours`, since when. */
export async function mailWithTeam(workspaceId: string, now = new Date()) {
  // A time inside raw SQL goes as text: postgres-js (production) refuses a Date there, PGlite (tests) does not.
  const db = await getDb();
  const m = s.mailMessages;
  const rows = await db
    .select({ role: m.assignedRole, n: count(), late: sql<number>`count(*) filter (where ${m.assignedAt} < ${new Date(now.getTime() - MAIL_ROUTE.remindHours * 3600_000).toISOString()}::timestamptz)::int`, oldest: sql<Date>`min(${m.assignedAt})` })
    .from(m)
    .where(and(eq(m.workspaceId, workspaceId), isNotNull(m.assignedRole), isNull(m.readAt)))
    .groupBy(m.assignedRole)
    .limit(200);
  return rows.map((r) => ({ member: r.role!, count: r.n, late: r.late, since: r.oldest ? new Date(r.oldest) : null }));
}

/** A member's post for its desk: the mail given to it, unread first, and what it read within `postDays`. */
export async function mailPost(workspaceId: string, roleKey: string, now = new Date()) {
  const db = await getDb();
  const m = s.mailMessages;
  const rows = await db
    .select({ id: m.providerId, from: m.from, subject: m.subject, date: m.date, readAt: m.readAt, assignedAt: m.assignedAt, assignedBy: m.assignedBy })
    .from(m)
    .where(and(eq(m.workspaceId, workspaceId), eq(m.assignedRole, roleKey), or(isNull(m.readAt), gte(m.readAt, new Date(now.getTime() - MAIL_ROUTE.postDays * 86400_000)))))
    .orderBy(sql`${m.readAt} is not null`, desc(m.assignedAt))
    .limit(MAIL_ROUTE.post);
  const routes = new Map((await mailRouteList(workspaceId)).map((r) => [r.id, r]));
  return rows.map((r) => {
    const by = r.assignedBy ?? "";
    const route = by.startsWith("route:") ? routes.get(by.slice(6)) : undefined;
    return { id: r.id, from: r.from, subject: r.subject, date: r.date, read: Boolean(r.readAt), assignedAt: r.assignedAt, by: by.startsWith("route:") ? ("route" as const) : by === "thread" ? ("thread" as const) : by === "returned" ? ("returned" as const) : ("hand" as const), route: route ?? null, late: !r.readAt && Boolean(r.assignedAt && r.assignedAt.getTime() < now.getTime() - MAIL_ROUTE.remindHours * 3600_000) };
  });
}

export type MailPost = Awaited<ReturnType<typeof mailPost>>[number];

/** Workspaces with mail given to a member and left unread past `remindHours`: the one query across workspaces here. */
export async function mailAssignedDue(now = new Date()) {
  const db = await getDb();
  const m = s.mailMessages;
  const rows = await db.selectDistinct({ ws: m.workspaceId }).from(m).where(and(isNotNull(m.assignedRole), isNull(m.readAt), lt(m.assignedAt, new Date(now.getTime() - MAIL_ROUTE.remindHours * 3600_000)), or(isNull(m.remindedAt), lt(m.assignedAt, new Date(now.getTime() - MAIL_ROUTE.returnHours * 3600_000))))).limit(100);
  return rows.map((r) => r.ws);
}

/**
 * Follows up mail given to a member that it did not read: once after `remindHours` a second knock, after
 * `returnHours` back to the co-founder (journalled `mail.returned` per member, counted in `experience`).
 */
export const mailAssignedFollowUp = act(async function mailAssignedFollowUp(workspaceId: string, now: Date = new Date()) {
  const ws = await getWorkspace(workspaceId);
  if (!ws) return { reminded: 0, returned: 0 };
  const ctx: Ctx = { workspaceId, actor: "system", locale: ws.locale };
  const db = await getDb();
  const m = s.mailMessages;
  const rows = await db.select({ id: m.id, providerId: m.providerId, role: m.assignedRole, at: m.assignedAt, remindedAt: m.remindedAt }).from(m).where(and(eq(m.workspaceId, workspaceId), isNotNull(m.assignedRole), isNull(m.readAt), lt(m.assignedAt, new Date(now.getTime() - MAIL_ROUTE.remindHours * 3600_000)))).limit(MAIL_ROUTE.followUp);
  const back = rows.filter((r) => r.at!.getTime() < now.getTime() - MAIL_ROUTE.returnHours * 3600_000);
  const remind = rows.filter((r) => !back.includes(r) && !r.remindedAt);
  if (back.length) {
    await db.update(m).set({ assignedRole: null, assignedAt: now, assignedBy: "returned", remindedAt: null }).where(and(eq(m.workspaceId, workspaceId), inArray(m.id, back.map((r) => r.id))));
    const roles = await roleList(workspaceId);
    for (const [role, list] of Map.groupBy(back, (r) => r.role!)) {
      await journalWrite(ctx, "fact", msg(ctx).mailReturned(roles.find((r) => r.key === role)?.name ?? role, list.length), { member: role, mails: list.map((r) => r.providerId), hours: MAIL_ROUTE.returnHours }, { type: "mail.returned", refs: [{ kind: "role", key: role }, ...list.map((r) => ({ kind: "mail", key: r.providerId }))] });
    }
    await nudgeAfterCommit(ctx, await nudgeTargets(workspaceId, { roleKey: null }), "mail.new", null, { count: back.length });
  }
  if (remind.length) {
    await db.update(m).set({ remindedAt: now }).where(and(eq(m.workspaceId, workspaceId), inArray(m.id, remind.map((r) => r.id))));
    for (const [role, list] of Map.groupBy(remind, (r) => r.role!)) await mailNudgeMember(ctx, role, list.length, null);
  }
  return { reminded: remind.length, returned: back.length };
});

/** Copies an attachment out of the connected mailbox into file storage, so it becomes part of the record. */
export async function mailAttachmentSave(ctx: Ctx, a: { messageId: string; attachmentId: string; name: string; mime?: string; account?: string; refs?: Ref[] }) {
  const fromArchive = a.attachmentId.startsWith("archive:");
  const archived = fromArchive ? await archivedMessage(ctx.workspaceId, a.messageId, a.account) : null;
  if (fromArchive && !archived) throw new OpsError(`Message ${a.messageId} is not in the archive.`);
  const bytes = archived ? archivedAttachment((await mailFromArchive(archived)).parsed, a.attachmentId) : await mailCall(() => mail.mailAttachment(ctx.workspaceId, a.messageId, a.attachmentId, a.account));
  return fileStore(ctx, { name: a.name, mime: a.mime, bytes, origin: "mailbox", refs: [{ kind: "mail", key: a.messageId }, ...(a.refs ?? [])] });
}

/** What may go out with one mail: files from storage, sent as attachments, within what a provider takes in one request. */
export const MAIL_SEND = { files: 10, bytes: 10 * 1048576 } as const;

export async function mailSend(ctx: Ctx, mail_: { to: string; subject: string; body: string; replyTo?: { threadId: string; messageId?: string }; account?: string; refs?: Ref[]; files?: string[]; from?: string }) {
  await noWayOut(ctx, "sending mail");
  const m = await mailTo(ctx.workspaceId, mail_);
  const ids = [...new Set(m.files ?? [])];
  if (ids.length > MAIL_SEND.files) throw new OpsError(`At most ${MAIL_SEND.files} files go with one mail.`);
  // The files first: one that is not this company's (or not within a narrowed access) is not found.
  const files = await Promise.all(ids.map((id) => fileGet(ctx.workspaceId, id, ctx.scope)));
  const size = files.reduce((n, f) => n + f.size, 0);
  if (size > MAIL_SEND.bytes) throw new OpsError(`The files come to ${Math.ceil(size / 1048576)} MB; at most ${MAIL_SEND.bytes / 1048576} MB go with one mail. Send fewer, or a link.`);
  // Asked before the mail leaves: a counting rule on email.sent can still say no here.
  const { notices, allowed } = await countGate(ctx, "email.sent", [{ kind: "email", key: m.to }, ...(m.refs ?? [])]);
  const attachments = await Promise.all(files.map(async (f) => ({ name: f.name, mime: f.mime, bytes: await getObject(f.storageKey) })));
  const fromAddress = await mailFromAddress(ctx.workspaceId, m.account);
  // Sending as an alias of the mailbox (anna@, ben@ beside hello@): only one the mailbox itself offers.
  if (mail_.from && fromAddress) throw new OpsError("from is for a connected mailbox's aliases; the co-founder's own address sends only as itself.");
  const alias = mail_.from ? await mailCall(async () => {
    const { addresses } = await mail.sendAsList(ctx.workspaceId, m.account);
    const hit = addresses.find((a) => a.email === mail_.from!.trim().toLowerCase());
    if (!hit) throw new OpsError(`"${mail_.from}" is not an address this mailbox may send as. It may send as: ${addresses.map((a) => a.email).join(", ")}.`);
    return hit;
  }) : null;
  const lot = fromAddress ? await addressMailGate(ctx, m.replyTo?.threadId) : null;
  const sent = fromAddress
    ? await mailCall(async () => {
        // From the co-founder's own address: the mail's own key comes back in the reply address, so an answer names it.
        const id = `o${randomBytes(6).toString("hex")}`;
        const threadId = m.replyTo?.threadId ?? `t_${id.slice(1)}`;
        const db = await getDb();
        const [ws] = await db.select({ name: s.workspaces.name }).from(s.workspaces).where(eq(s.workspaces.id, ctx.workspaceId));
        const out = await mail.addressSend(ctx.workspaceId, { to: m.to, subject: m.subject, body: m.body, tag: id, name: ws?.name ?? undefined, inReplyTo: m.replyTo?.messageId, attachments });
        return { account: out.account, id, threadId, messageId: out.messageId };
      })
    : await mailCall(() => mail.mailSend(ctx.workspaceId, { ...m, from: alias ?? undefined, attachments }));
  const attached = files.map((f) => ({ id: f.id, name: f.name, size: f.size, sha256: f.sha256 }));
  const toContact = m.refs?.find((r) => r.kind === "contact")?.key ?? null;
  const sentEntry = await journalWrite(ctx, "action", msg(ctx).mailSent(), { ...sent, to: personal(toContact, m.to), ...(alias ? { from: personal(null, alias.email) } : {}), subject: freeText(m.subject), body: freeText(m.body), ...(attached.length ? { files: attached } : {}), ...(allowed.length ? { allowedBy: allowed.map((r) => r.key) } : {}) }, { type: "email.sent", refs: [{ kind: "email", key: m.to }, { kind: "thread", key: sent.threadId }, { kind: "mail", key: sent.id }, ...(lot ? [{ kind: "outbound", key: lot.key }] : []), ...files.map((f) => ({ kind: "file", key: f.id })), ...(m.refs ?? []), ...allowedRefs(allowed)] });
  await ruleControlSample(ctx, allowed, { id: sentEntry.id, summary: sentEntry.summary, type: sentEntry.type }, [{ kind: "mail", key: sent.id }]);
  // A new lot of mails beyond the package is paid with its first mail, once it went out.
  if (lot?.pay) await creditSpend(ctx, "address_mail");
  await tellAboutCounts(ctx, notices);
  return { ...sent, ...(attached.length ? { files: attached.map(({ id, name }) => ({ id, name })) } : {}) };
}

/**
 * Mail from the co-founder's own address goes out over one domain every co-founder shares, so its name with the
 * mail providers is everyone's: at most `perDay` mails in 24 hours per company, answers included.
 */
export const MAIL_ADDRESS = { perDay: 200 } as const;

/** How many mails went out from the company's own address since a moment: `address` counts for the package, `address_answer` does not. */
async function addressMailCount(workspaceId: string, keys: string[], since: Date) {
  const db = await getDb();
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(s.journalRefs)
    .where(and(eq(s.journalRefs.workspaceId, workspaceId), eq(s.journalRefs.kind, "outbound"), inArray(s.journalRefs.key, keys), gte(s.journalRefs.at, since)));
  return n;
}

/**
 * Asked before a mail leaves from the company's own address. An answer to a mail that came in (its thread has a
 * delivery) is free; any other counts against the package's `addressMails`, and beyond them the first mail of every
 * `CREDITS.mailsPerCredit` pays one credit. Refuses above the day's ceiling, or when that credit is not there (the
 * human told once a month); nothing has gone out then.
 */
async function addressMailGate(ctx: Ctx, threadId?: string) {
  const answer = !!threadId && (await journalQuery(ctx.workspaceId, { type: "source.received", refs: [{ kind: "thread", key: threadId }], limit: 1 })).length > 0;
  const day = await addressMailCount(ctx.workspaceId, ["address", "address_answer"], new Date(clock().getTime() - 86_400_000));
  if (day >= MAIL_ADDRESS.perDay) throw new OpsError(`At most ${MAIL_ADDRESS.perDay} mails go out from the company's own address in 24 hours, because every co-founder shares its domain. Send again later, or connect a mailbox of the company's own under Settings › Channels, which has no such ceiling.`);
  if (answer) return { key: "address_answer", pay: false };
  const usage = await planUsage(ctx.workspaceId);
  const over = usage.addressMail.used + 1 - usage.addressMail.limit;
  const pay = over > 0 && (over - 1) % CREDITS.mailsPerCredit === 0;
  if (pay && usage.credits.left < CREDITS.uses.address_mail) {
    await act(() => planNotice(ctx, "credits", usage.month, msg(ctx).creditsEmpty(usage.plan === "start")))();
    throw new OpsError(`This month's ${usage.addressMail.limit} mails from the company's own address are used, and no credit is left for the next ${CREDITS.mailsPerCredit}. Answers to mail that came in still go out. Not sent.`);
  }
  return { key: "address", pay };
}

/**
 * Whether a mail goes out from the co-founder's own address (`mail.addressSend`) rather than a Google mailbox: when it
 * names that address, or names none and there is no mailbox of its own to send from.
 */
async function mailFromAddress(workspaceId: string, account?: string) {
  if (!mail.outboundConfigured()) return false;
  const address = await mail.inboxAddress(workspaceId);
  if (account) return account.trim().toLowerCase() === address;
  return !(await mail.mailboxesOf(workspaceId)).some((b) => b.sends);
}

/** The ways the co-founder has to mail: the connected mailboxes, and its own address where it can send from it. */
export async function mailAccounts(workspaceId: string, scope?: AccessScope) {
  const listed = await mailboxList(workspaceId, scope);
  // The mailbox it sends from says which addresses it may send as (its aliases), read from the provider; unknown when it cannot be asked.
  const boxes = scope ? listed : await Promise.all(listed.map(async (b) => (b.sends && b.provider === "google" ? { ...b, sendsAs: await mail.sendAsList(workspaceId, b.email).then((r) => r.addresses.map((a) => a.email), () => null) } : b)));
  if (scope || !mail.inboundConfigured()) return boxes;
  const address = await mail.inboxAddress(workspaceId);
  const sends = mail.outboundConfigured() && !boxes.some((b) => b.sends);
  return [...boxes, { id: "address", email: address!, provider: "address", sends, createdAt: null }];
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { addressMailCount, addressesIn, mailCall, mailDistribute, mailMarkRead, mailNudgeMember, mailReadsFor, mailWho, mailsOutCount };
