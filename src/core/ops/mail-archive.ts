import { getDb, schema as s } from "@/db";
import { and, eq, inArray, sql, gte, desc, or, isNull, lt, lte, gt } from "drizzle-orm";
import { demoMail } from "../demo-mail";
import { mailProvider, parseMessage } from "../mail-providers";
import { type AccessScope, scopeMailboxes, scopePeriod } from "../access-scope";
import { getObject, putObject, storageAvailable } from "@/lib/storage";
import { seal } from "@/lib/secretbox";
import { createHash } from "node:crypto";
import { type Ref } from "../refs";
import { type Ctx, OpsError, act, hash, msg } from "./base";
import { getWorkspace } from "./workspace";
import { type NudgeTarget, nudgeAfterCommit, nudgeTargets } from "./nudge";
import { PLAY, clock } from "./operator";
import { freeText, journalQuery, journalWrite } from "./journal";
import { recordGet } from "./records";
import { itemCreate } from "./desk";
import { projectGet } from "./projects";
import { addressesIn, itemGet, mailCall, mailDistribute, mailMarkRead, mailNudgeMember, mailboxConnected } from "./mail";
import { UUID } from "./files";
import { skillList } from "./skills";
import { contactKeysFor, contactResolve } from "./contacts";
import { skillsForSource } from "./journey";

// ---------- Mail archive ----------

/**
 * The archive of a connected mailbox: its past, taken over in the background as far
 * back as the human chose, and everything after, kept in step. The original of each message lies unchanged in
 * object storage, named by its checksum; `mail_messages` and `mail_refs` find it. Each batch is one journal entry
 * with a seal over its checksums, so the journal can prove the archive without an entry per message. A message
 * becomes a source in the usual sense (`rawIngest`) when the co-founder reads it in full (`mailRead`).
 */
export const MAIL_ARCHIVE = {
  /** Body text kept for search per message; the original keeps all of it. */
  textChars: 20_000,
  /** What "the last 30 days" means. */
  recentDays: 30,
  /** Messages fetched per batch, and how many of them at once. */
  batch: 25,
  parallel: 5,
  /** Pages of ids listed per tick. */
  listPages: 10,
  /** The estimate of when taking over is done reads the pace of the last hours, waits on the provider included. */
  paceHours: 6,
  /** How long one tick works, and how long it holds a mailbox against a second server. */
  tickMs: 45_000,
  leaseMs: 120_000,
  /** Tries per message, and the minutes before each next one. */
  attempts: 5,
  retryMinutes: [1, 5, 30, 120, 720],
  /** Minutes the whole import waits when the provider slows it down, growing with each refusal in a row. */
  waitMinutes: [1, 5, 15, 60, 240],
  /** Messages a search returns at most, and characters of each message's text in a thread. */
  searchLimit: 50,
  threadChars: 3000,
} as const;

export type MailScope = "none" | "days30" | "all";
export const MAIL_SCOPES: MailScope[] = ["none", "days30", "all"];
const SCOPE_RANK: Record<MailScope, number> = { none: 0, days30: 1, all: 2 };
const monthKey = (d: Date) => d.toISOString().slice(0, 7);
const nextMonthUtc = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
/** The oldest moment a scope reaches back to; null for everything. */
export const mailScopeFloor = (scope: MailScope, startedAt: Date) => (scope === "none" ? startedAt : scope === "days30" ? new Date(startedAt.getTime() - MAIL_ARCHIVE.recentDays * 86_400_000) : null);
/** Where a message lies in object storage: per workspace, named by its content, so it is never stored twice. */
export const mailStorageKey = (workspaceId: string, sha256: string) => `${workspaceId}/mail/${sha256}.eml`;

/** The provider of a demo company's made-up mailbox. The tick leaves it alone and `mail.ts` asks nobody for it. */
const DEMO_MAIL = "demo";

/** A demo company's mailbox, taken over already: a source it only reads, so nothing is ever sent from it. Only the seed calls this. */
const demoMailbox = act(async function demoMailbox(ctx: Ctx, email: string) {
  const db = await getDb();
  const [box] = await db.insert(s.mailboxes).values({ workspaceId: ctx.workspaceId, provider: DEMO_MAIL, email, refreshTokenEnc: seal(DEMO_MAIL), connectedBy: ctx.actor, sends: false, createdAt: clock() }).returning();
  await mailboxConnected(ctx, email, "archive", null);
  const row = await mailImportBegin(ctx, box, "days30", DEMO_MAIL);
  await db.update(s.mailImports).set({ enumDone: true }).where(eq(s.mailImports.id, row.id));
  return box.id;
});

/** Puts a demo company's mails into its archive the way the tick does: the original stored, what finds it read from the original, one sealed batch. */
async function demoMailArchive(ctx: Ctx, account: string, mailboxId: string, mails: (Parameters<typeof demoMail>[0] & { id: string; thread: string; read?: boolean })[]) {
  const stored: MailStored[] = [];
  for (const m of mails) {
    const raw = demoMail(m), p = await parseMessage(raw), sha256 = createHash("sha256").update(raw).digest("hex");
    if (storageAvailable()) await putObject(mailStorageKey(ctx.workspaceId, sha256), raw, "message/rfc822");
    stored.push({
      queueId: 0, providerId: m.id, threadId: m.thread, labels: [], direction: m.from.email === account ? "out" : "in", date: m.date, sha256, size: raw.byteLength, messageId: p.messageId,
      from: p.from, to: p.to, cc: p.cc, subject: p.subject, text: p.text, bulk: p.bulk, addresses: p.addresses, attachments: p.attachments.map(({ name, mime, size }) => ({ name, mime, size })),
    });
  }
  await mailArchiveBatch(ctx, account, mailboxId, stored, []);
  for (const m of mails) if (m.read) await mailMarkRead(ctx.workspaceId, (await archivedMessage(ctx.workspaceId, m.id, account))!.id);
}

async function mailboxRow(workspaceId: string, mailboxId: string) {
  const db = await getDb();
  const [box] = await db.select().from(s.mailboxes).where(and(eq(s.mailboxes.workspaceId, workspaceId), eq(s.mailboxes.id, mailboxId)));
  if (!box) throw new OpsError("No such mailbox. Connect it under Sources.");
  return box;
}

async function mailImportRow(workspaceId: string, mailboxId: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.mailImports).where(and(eq(s.mailImports.workspaceId, workspaceId), eq(s.mailImports.mailboxId, mailboxId)));
  return row ?? null;
}

const scopeOf = (scope: string): MailScope => {
  if (!MAIL_SCOPES.includes(scope as MailScope)) throw new OpsError(`How much to take over is one of ${MAIL_SCOPES.join(", ")}.`);
  return scope as MailScope;
};

/**
 * The human says how much of a mailbox's past to take over: nothing (only from now on), the last 30 days, or
 * everything. The live cursor is taken first, so nothing that arrives or is sent while the past comes in is
 * missed. Asked again with more, the import is widened; it is never narrowed.
 */
export async function mailImportStart(ctx: Ctx, mailboxId: string, scope: string) {
  const wanted = scopeOf(scope);
  const box = await mailboxRow(ctx.workspaceId, mailboxId);
  if (await mailImportRow(ctx.workspaceId, mailboxId)) return mailImportWiden(ctx, mailboxId, wanted);
  const cursor = await mailCall(() => mailProvider(box.provider).open(box).cursorNow());
  return mailImportBegin(ctx, box, wanted, cursor);
}

const mailImportBegin = act(async function mailImportBegin(ctx: Ctx, box: typeof s.mailboxes.$inferSelect, scope: MailScope, cursor: string) {
  const db = await getDb();
  const [row] = await db
    .insert(s.mailImports)
    .values({ workspaceId: ctx.workspaceId, mailboxId: box.id, account: box.email, scope, enumBefore: clock(), enumDone: scope === "none", startedAt: clock(), updatedAt: clock() })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new OpsError("This mailbox is already being taken over.");
  await db.update(s.mailboxes).set({ liveCursor: cursor }).where(and(eq(s.mailboxes.workspaceId, ctx.workspaceId), eq(s.mailboxes.id, box.id)));
  await journalWrite(ctx, "action", msg(ctx).mailImportStarted(box.email, scope), { account: box.email, scope }, { type: "mailbox.import_started", refs: [{ kind: "mailbox", key: box.email }] });
  return row;
});

/** Takes over more of the past than chosen before (from the last 30 days to everything). Never less. */
export const mailImportWiden = act(async function mailImportWiden(ctx: Ctx, mailboxId: string, scope: string) {
  const wanted = scopeOf(scope);
  const row = await mailImportRow(ctx.workspaceId, mailboxId);
  if (!row) throw new OpsError("This mailbox has no archive yet. Choose how much to take over first.");
  if (SCOPE_RANK[wanted] === SCOPE_RANK[row.scope]) return row;
  if (SCOPE_RANK[wanted] < SCOPE_RANK[row.scope]) throw new OpsError("An archive can be widened, never narrowed: what was taken over stays.");
  const db = await getDb();
  const [next] = await db.update(s.mailImports).set({ scope: wanted, enumDone: false, expected: null, updatedAt: clock() }).where(eq(s.mailImports.id, row.id)).returning();
  await journalWrite(ctx, "action", msg(ctx).mailImportStarted(row.account, wanted), { account: row.account, scope: wanted, before: row.scope }, { type: "mailbox.import_widened", refs: [{ kind: "mailbox", key: row.account }] });
  return next;
});

/** The human pauses taking over a mailbox, or lets it go on. Live mail waits with it. */
export const mailImportPause = act(async function mailImportPause(ctx: Ctx, mailboxId: string, paused: boolean) {
  const row = await mailImportRow(ctx.workspaceId, mailboxId);
  if (!row) throw new OpsError("This mailbox has no archive yet.");
  if ((row.state === "paused") === paused) return row;
  const db = await getDb();
  const [next] = await db.update(s.mailImports).set(paused ? { state: "paused", updatedAt: clock() } : { state: "running", reason: null, resumeAt: null, strikes: 0, updatedAt: clock() }).where(eq(s.mailImports.id, row.id)).returning();
  await journalWrite(ctx, "action", paused ? msg(ctx).mailImportPaused(row.account) : msg(ctx).mailImportResumed(row.account), { account: row.account, before: row.state }, { type: paused ? "mailbox.import_paused" : "mailbox.import_resumed", refs: [{ kind: "mailbox", key: row.account }] });
  return next;
});

/** Tries the messages that could not be taken over once more, from the start. */
export const mailImportRetry = act(async function mailImportRetry(ctx: Ctx, mailboxId: string) {
  const row = await mailImportRow(ctx.workspaceId, mailboxId);
  if (!row) throw new OpsError("This mailbox has no archive yet.");
  const db = await getDb();
  const again = await db
    .update(s.mailImportQueue)
    .set({ state: "waiting", attempts: 0, nextTry: null, error: null })
    .where(and(eq(s.mailImportQueue.workspaceId, ctx.workspaceId), eq(s.mailImportQueue.mailboxId, mailboxId), eq(s.mailImportQueue.state, "failed")))
    .returning({ id: s.mailImportQueue.id });
  if (again.length) await journalWrite(ctx, "action", msg(ctx).mailImportRetried(row.account, again.length), { account: row.account, count: again.length }, { type: "mailbox.import_retried", refs: [{ kind: "mailbox", key: row.account }] });
  return { retried: again.length };
});

/**
 * How far each mailbox's archive has come, for the human (the year bar) and the agent: counts by state, by
 * year, the bytes stored, the pace of the last hour, and `searchableFrom`: the archive holds every message
 * dated after this moment (null: everything the mailbox has). Counts and compares; it never guesses.
 */
export async function mailImportStatus(workspaceId: string, scope?: AccessScope) {
  const db = await getDb();
  const boxes = scopeMailboxes(scope);
  const imports = boxes?.length === 0 ? [] : await db.select().from(s.mailImports).where(and(eq(s.mailImports.workspaceId, workspaceId), boxes ? inArray(s.mailImports.account, boxes) : undefined)).orderBy(s.mailImports.account);
  const n = sql<number>`count(*)::int`;
  const hourAgo = new Date(clock().getTime() - 3_600_000);
  const paceFrom = new Date(clock().getTime() - MAIL_ARCHIVE.paceHours * 3_600_000);
  return Promise.all(
    imports.map(async (imp) => {
      const [months, [stored], [pace], [recent], files] = await Promise.all([
        db.select({ month: s.mailImportQueue.month, state: s.mailImportQueue.state, n }).from(s.mailImportQueue).where(and(eq(s.mailImportQueue.workspaceId, workspaceId), eq(s.mailImportQueue.mailboxId, imp.mailboxId))).groupBy(s.mailImportQueue.month, s.mailImportQueue.state),
        db.select({ bytes: sql<number>`coalesce(sum(${s.mailMessages.size}), 0)::float8`, oldest: sql<string | null>`min(${s.mailMessages.date})`, newest: sql<string | null>`max(${s.mailMessages.date})`, messages: n, last: sql<string | null>`max(${s.mailMessages.archivedAt})` }).from(s.mailMessages).where(and(eq(s.mailMessages.workspaceId, workspaceId), eq(s.mailMessages.account, imp.account))),
        db.select({ n }).from(s.mailMessages).where(and(eq(s.mailMessages.workspaceId, workspaceId), eq(s.mailMessages.account, imp.account), gte(s.mailMessages.archivedAt, hourAgo))),
        db.select({ n }).from(s.mailMessages).where(and(eq(s.mailMessages.workspaceId, workspaceId), eq(s.mailMessages.account, imp.account), gte(s.mailMessages.archivedAt, imp.startedAt > paceFrom ? imp.startedAt : paceFrom))),
        db.select({ state: s.mailMessages.attachmentsState, n }).from(s.mailMessages).where(and(eq(s.mailMessages.workspaceId, workspaceId), eq(s.mailMessages.account, imp.account), sql`${s.mailMessages.attachmentsState} <> 'none'`)).groupBy(s.mailMessages.attachmentsState),
      ]);
      const counts = { total: 0, done: 0, gone: 0, skipped: 0, failed: 0, waiting: 0 };
      const years = new Map<string, { year: string; total: number; done: number; failed: number; waiting: number }>();
      const waitingMonths = new Set<string>();
      for (const r of months) {
        counts.total += r.n;
        counts[r.state] += r.n;
        const y = years.get(r.month.slice(0, 4)) ?? { year: r.month.slice(0, 4), total: 0, done: 0, failed: 0, waiting: 0 };
        y.total += r.n;
        if (r.state === "waiting") {
          y.waiting += r.n;
          waitingMonths.add(r.month);
        } else if (r.state === "failed") y.failed += r.n;
        else y.done += r.n;
        years.set(y.year, y);
      }
      const floor = mailScopeFloor(imp.scope, imp.startedAt);
      // Listed down to here; of that, complete down to the month after the newest one still waiting.
      const listedTo: Date | null = imp.enumDone ? floor : imp.enumBefore;
      const newestWaiting = [...waitingMonths].sort().at(-1);
      const fromWaiting = newestWaiting ? nextMonthUtc(new Date(`${newestWaiting}-01T00:00:00Z`)) : null;
      // The estimate: the whole (while listing, the mailbox's own count if it gave one), and the pace of the last
      // hours, so a provider that brakes moves the date out and one that lets go brings it back.
      const settled = counts.done + counts.gone + counts.skipped + counts.failed;
      const whole = imp.enumDone ? counts.total : imp.expected ? Math.max(counts.total, imp.expected) : null;
      const paceSince = imp.startedAt > paceFrom ? imp.startedAt : paceFrom;
      const paceWindow = Math.max(0.25, (clock().getTime() - paceSince.getTime()) / 3_600_000);
      const steady = recent.n / paceWindow;
      const left = whole === null ? null : Math.max(0, whole - settled);
      const doneAt = left && steady > 0 ? new Date(clock().getTime() + (left / steady) * 3_600_000) : null;
      const searchableFrom = fromWaiting && (!listedTo || fromWaiting > listedTo) ? (fromWaiting > clock() ? clock() : fromWaiting) : listedTo;
      return {
        mailboxId: imp.mailboxId,
        account: imp.account,
        scope: imp.scope,
        state: imp.state,
        reason: imp.reason,
        resumeAt: imp.resumeAt,
        /** Refusals in a row: above 0 while running, the provider let it go on only slowly. */
        strikes: imp.strikes,
        /** When the newest message was stored, so the human sees that something happens. */
        lastStoredAt: stored.last ? new Date(stored.last) : null,
        /** When the tick last looked at this mailbox (every tick notes it), so a finished archive shows it is still awake. */
        checkedAt: imp.updatedAt,
        /** The newest message in the archive and how many there are, received and sent. */
        newest: stored.newest ? new Date(stored.newest) : null,
        messages: stored.messages,
        startedAt: imp.startedAt,
        listing: !imp.enumDone,
        listedTo,
        counts,
        bytes: stored.bytes,
        oldest: stored.oldest ? new Date(stored.oldest) : null,
        perHour: pace.n,
        /** An estimate from the pace of the last hours (`MAIL_ARCHIVE.paceHours`, waits included), while something waits. */
        hoursLeft: doneAt ? Math.round(((doneAt.getTime() - clock().getTime()) / 3_600_000) * 10) / 10 : null,
        /** When taking over is about done, at that pace; null while the whole is not known or nothing moved. */
        doneAt,
        /** The whole to take over: what was listed, or while listing the mailbox's own count (null if it gave none). */
        whole,
        /** How much of the whole is taken over: of the mailbox's own count while listing, so it does not jump back. */
        pct: whole ? Math.min(100, Math.floor((settled / whole) * 100)) : counts.total ? Math.floor((settled / counts.total) * 100) : 0,
        searchableFrom,
        /** The attachment pass: messages with attachments, how many were read out, how many could not be. */
        attachments: { messages: files.reduce((t, r) => t + r.n, 0), read: files.find((r) => r.state === "done")?.n ?? 0, failed: files.find((r) => r.state === "failed")?.n ?? 0 },
        complete: imp.enumDone && counts.waiting === 0,
        /**
         * Where taking over stands, read off, never stored: `counting` while the past is listed and no whole is known
         * yet (so the page never says "0 of 0"), `taking` while messages are fetched, `done` once everything chosen is
         * in. The import's own state stays `running` after that, because new mail keeps coming.
         */
        phase: (imp.enumDone && counts.waiting === 0 ? "done" : !imp.enumDone && !whole ? "counting" : "taking") as "counting" | "taking" | "done",
        /** When taking over was finished: the moment its last message was stored. */
        finishedAt: imp.enumDone && counts.waiting === 0 ? (stored.last ? new Date(stored.last) : imp.updatedAt) : null,
        years: [...years.values()].sort((a, b) => b.year.localeCompare(a.year)),
      };
    }),
  );
}

/** When the operator's view calls an import stuck, and the tick silent. */
export const MAIL_HEALTH = { stalledMinutes: 15, tickSilentMinutes: 12, strikesToTell: 3 } as const;

export type MailVerdict = "ok" | "done" | "paused" | "throttled" | "errors" | "failed" | "stalled" | "needs_human";

/**
 * For the operator only (`/admin`, `/api/admin/debug?mail=1`): every mailbox import across workspaces, as states
 * and counts, so a stuck one is seen before its owner calls. Never an address, a subject or a message: the
 * company's name, how far it is and why it waits. With `tickSilent` when no import was worked on lately although
 * some are due, which means the scheduler is not calling `/api/mail/tick`.
 */
export async function mailHealth() {
  const db = await getDb();
  const imports = await db
    .select({ id: s.mailImports.id, workspaceId: s.mailImports.workspaceId, mailboxId: s.mailImports.mailboxId, account: s.mailImports.account, name: s.workspaces.name, scope: s.mailImports.scope, state: s.mailImports.state, reason: s.mailImports.reason, resumeAt: s.mailImports.resumeAt, strikes: s.mailImports.strikes, enumDone: s.mailImports.enumDone, startedAt: s.mailImports.startedAt, updatedAt: s.mailImports.updatedAt })
    .from(s.mailImports)
    .innerJoin(s.workspaces, eq(s.workspaces.id, s.mailImports.workspaceId))
    .where(notDemo)
    .orderBy(desc(s.mailImports.updatedAt))
    .limit(500);
  const now = clock().getTime();
  const ids = [...new Set(imports.map((i) => i.workspaceId))];
  const hourAgo = new Date(now - 3_600_000);
  const [queue, archived] = ids.length
    ? await Promise.all([
        db.select({ workspaceId: s.mailImportQueue.workspaceId, mailboxId: s.mailImportQueue.mailboxId, state: s.mailImportQueue.state, n: sql<number>`count(*)::int` }).from(s.mailImportQueue).where(inArray(s.mailImportQueue.workspaceId, ids)).groupBy(s.mailImportQueue.workspaceId, s.mailImportQueue.mailboxId, s.mailImportQueue.state),
        db.select({ workspaceId: s.mailMessages.workspaceId, account: s.mailMessages.account, last: sql<string | null>`max(${s.mailMessages.archivedAt})`, hour: sql<number>`count(*) filter (where ${gte(s.mailMessages.archivedAt, hourAgo)})::int`, bytes: sql<number>`sum(${s.mailMessages.size})::float8` }).from(s.mailMessages).where(inArray(s.mailMessages.workspaceId, ids)).groupBy(s.mailMessages.workspaceId, s.mailMessages.account),
      ])
    : [[], []];
  const rows = imports.map((i) => {
    const counts = { done: 0, gone: 0, skipped: 0, failed: 0, waiting: 0 };
    for (const q of queue) if (q.workspaceId === i.workspaceId && q.mailboxId === i.mailboxId) counts[q.state] += q.n;
    const a = archived.find((r) => r.workspaceId === i.workspaceId && r.account === i.account);
    const lastArchivedAt = a?.last ? new Date(a.last) : null;
    const quietMs = now - Math.max(lastArchivedAt?.getTime() ?? 0, i.startedAt.getTime());
    const open = counts.waiting > 0 || !i.enumDone;
    const verdict: MailVerdict =
      i.state === "reconnect" || i.state === "full" ? "needs_human"
      : i.state === "paused" ? "paused"
      : i.state === "waiting" && i.reason === "error" ? "errors"
      : i.state === "waiting" ? (i.strikes >= MAIL_HEALTH.strikesToTell ? "errors" : "throttled")
      : open && quietMs > MAIL_HEALTH.stalledMinutes * 60_000 ? "stalled"
      : counts.failed > 0 ? "failed"
      : open ? "ok" : "done";
    return { id: i.id, workspaceId: i.workspaceId, company: i.name, scope: i.scope, state: i.state, reason: i.reason, resumeAt: i.resumeAt, strikes: i.strikes, listing: !i.enumDone, counts, perHour: a?.hour ?? 0, bytes: a?.bytes ?? 0, lastArchivedAt, lastWorkedAt: i.updatedAt, verdict };
  });
  // Due imports exist, but none was touched lately: the tick is not being called.
  const due = imports.filter((i) => i.state === "running" || i.state === "full" || (i.state === "waiting" && (!i.resumeAt || i.resumeAt.getTime() < now)));
  const lastWorked = imports.reduce((t, i) => Math.max(t, i.updatedAt.getTime()), 0);
  const tickSilent = due.length > 0 && now - lastWorked > MAIL_HEALTH.tickSilentMinutes * 60_000;
  const order: MailVerdict[] = ["needs_human", "stalled", "errors", "failed", "throttled", "ok", "paused", "done"];
  return { tickSilent, lastWorkedAt: lastWorked ? new Date(lastWorked) : null, problems: rows.filter((r) => ["needs_human", "stalled", "errors", "failed"].includes(r.verdict)).length + Number(tickSilent), imports: rows.sort((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict)) };
}

// The tick's side (`src/core/mail-archive.ts`). It fetches outside any action; what it found is written here.

/** A demo company's mailbox is made up (`demoMailbox`): nobody is asked for its mail. */
const notDemo = sql`not exists (select 1 from ${s.mailboxes} b where b.id = ${s.mailImports.mailboxId} and b.provider = ${DEMO_MAIL})`;

/** The imports a tick may work on: not paused, not held by another server, not a demo company's. The one mail query across workspaces. */
export async function mailImportsDue(limit = 20) {
  const db = await getDb();
  const at = clock();
  return db
    .select({ id: s.mailImports.id, workspaceId: s.mailImports.workspaceId, mailboxId: s.mailImports.mailboxId })
    .from(s.mailImports)
    .where(and(inArray(s.mailImports.state, ["running", "waiting", "full"]), notDemo, or(isNull(s.mailImports.leaseUntil), lt(s.mailImports.leaseUntil, at))))
    .orderBy(s.mailImports.updatedAt)
    .limit(limit);
}

/** Holds an import for one server while it works on it; null when another holds it. */
export async function mailImportLease(id: string) {
  const db = await getDb();
  const at = clock();
  const [row] = await db
    .update(s.mailImports)
    .set({ leaseUntil: new Date(at.getTime() + MAIL_ARCHIVE.leaseMs) })
    .where(and(eq(s.mailImports.id, id), or(isNull(s.mailImports.leaseUntil), lt(s.mailImports.leaseUntil, at))))
    .returning();
  return row ?? null;
}

/** Notes where an import stands after a tick: the hold let go, running, waiting on the provider, a new sign-in needed, or storage full. */
export async function mailImportMark(id: string, set: { state?: "running" | "waiting" | "reconnect" | "full"; reason?: string | null; resumeAt?: Date | null; strikes?: number; expected?: number | null; release?: boolean }) {
  const db = await getDb();
  const { release, ...rest } = set;
  await db.update(s.mailImports).set({ ...rest, ...(release ? { leaseUntil: null } : {}), updatedAt: clock() }).where(eq(s.mailImports.id, id));
}

/** Puts listed ids into the queue (each once) and notes how far the listing has come. */
export async function mailImportListed(imp: { id: string; workspaceId: string; mailboxId: string }, ids: string[], month: string, next: { enumBefore: Date; enumPage: string | null; enumDone: boolean }) {
  const db = await getDb();
  for (let i = 0; i < ids.length; i += 500)
    await db.insert(s.mailImportQueue).values(ids.slice(i, i + 500).map((providerId) => ({ workspaceId: imp.workspaceId, mailboxId: imp.mailboxId, providerId, month }))).onConflictDoNothing();
  await db.update(s.mailImports).set({ ...next, updatedAt: clock() }).where(eq(s.mailImports.id, imp.id));
}

/** Puts what arrived or was sent since the live cursor into the queue, and moves the cursor on. */
export async function mailLiveQueued(workspaceId: string, mailboxId: string, ids: string[], cursor: string) {
  const db = await getDb();
  if (ids.length) await db.insert(s.mailImportQueue).values(ids.map((providerId) => ({ workspaceId, mailboxId, providerId, month: monthKey(clock()) }))).onConflictDoNothing();
  await db.update(s.mailboxes).set({ liveCursor: cursor }).where(and(eq(s.mailboxes.workspaceId, workspaceId), eq(s.mailboxes.id, mailboxId)));
}

/** The next messages to fetch: newest month first, only those whose next try is due. */
export async function mailImportNext(workspaceId: string, mailboxId: string, limit: number = MAIL_ARCHIVE.batch) {
  const db = await getDb();
  return db
    .select()
    .from(s.mailImportQueue)
    .where(and(eq(s.mailImportQueue.workspaceId, workspaceId), eq(s.mailImportQueue.mailboxId, mailboxId), eq(s.mailImportQueue.state, "waiting"), or(isNull(s.mailImportQueue.nextTry), lte(s.mailImportQueue.nextTry, clock()))))
    .orderBy(desc(s.mailImportQueue.month), s.mailImportQueue.id)
    .limit(limit);
}

/** A message the tick fetched and put into storage, with what was read from it. */
export type MailStored = {
  queueId: number;
  providerId: string;
  threadId: string | null;
  labels: string[];
  direction: "in" | "out";
  date: Date;
  sha256: string;
  size: number;
  messageId: string | null;
  from: string;
  to: string;
  cc: string;
  subject: string;
  text: string;
  bulk: boolean;
  addresses: string[];
  attachments: { name: string; mime: string; size: number }[];
};
/** What became of a message that is not stored: deleted meanwhile, left out on purpose, or failed (to be tried again until `attempts`). */
export type MailOutcome = { queueId: number; state: "gone" | "skipped" } | { queueId: number; state: "failed"; error: string; attempts: number };

/**
 * Writes one batch into the archive: the rows, their keys, the queue's states, and one journal entry with a
 * seal over the checksums of the messages it added. A message already in the archive (the same account and id)
 * is not added twice.
 */
export const mailArchiveBatch = act(async function mailArchiveBatch(ctx: Ctx, account: string, mailboxId: string, stored: MailStored[], outcomes: MailOutcome[]) {
  const db = await getDb();
  const own = account.toLowerCase();
  const added: MailStored[] = [];
  const at = clock();
  const [box] = await db.select({ sends: s.mailboxes.sends, createdAt: s.mailboxes.createdAt }).from(s.mailboxes).where(and(eq(s.mailboxes.workspaceId, ctx.workspaceId), eq(s.mailboxes.id, mailboxId)));
  // A sent mail of the mailbox it sends from, since it was connected, waits for its entry (`mailSentFile`); the rest has none to wait for.
  const toFile = (m: MailStored) => m.direction === "out" && Boolean(box?.sends) && m.date >= box!.createdAt;
  for (const m of stored) {
    const [row] = await db
      .insert(s.mailMessages)
      .values({
        workspaceId: ctx.workspaceId, account, providerId: m.providerId, messageId: m.messageId, threadId: m.threadId, direction: m.direction,
        from: m.from, to: m.to, cc: m.cc, subject: m.subject.slice(0, 1000), date: m.date > at ? at : m.date, labels: m.labels, size: m.size, sha256: m.sha256,
        storageKey: mailStorageKey(ctx.workspaceId, m.sha256), attachments: m.attachments, attachmentsState: m.attachments.length ? "pending" : "none", text: m.text.slice(0, MAIL_ARCHIVE.textChars), bulk: m.bulk, archivedAt: at, sentFiledAt: toFile(m) ? null : at,
      })
      .onConflictDoNothing()
      .returning({ id: s.mailMessages.id });
    if (row) {
      const addresses = [...new Set(m.addresses.filter((a) => a !== own))];
      const keys = [
        ...addresses.map((key) => ({ kind: "email", key })),
        ...[...new Set(addresses.map((a) => a.split("@")[1]))].map((key) => ({ kind: "domain", key })),
        ...(m.threadId ? [{ kind: "thread", key: m.threadId }] : []),
      ];
      if (keys.length) await db.insert(s.mailRefs).values(keys.map((k) => ({ workspaceId: ctx.workspaceId, ...k, messageId: row.id }))).onConflictDoNothing();
      added.push(m);
    }
    await db.update(s.mailImportQueue).set({ state: "done", error: null }).where(and(eq(s.mailImportQueue.workspaceId, ctx.workspaceId), eq(s.mailImportQueue.id, m.queueId)));
  }
  for (const o of outcomes) {
    const set =
      o.state !== "failed" ? { state: o.state, error: null }
      : o.attempts >= MAIL_ARCHIVE.attempts ? { state: "failed" as const, attempts: o.attempts, error: o.error.slice(0, 500) }
      : { state: "waiting" as const, attempts: o.attempts, error: o.error.slice(0, 500), nextTry: new Date(clock().getTime() + MAIL_ARCHIVE.retryMinutes[Math.min(o.attempts - 1, MAIL_ARCHIVE.retryMinutes.length - 1)] * 60_000) };
    await db.update(s.mailImportQueue).set(set).where(and(eq(s.mailImportQueue.workspaceId, ctx.workspaceId), eq(s.mailImportQueue.id, o.queueId)));
  }
  if (!added.length) return { added: 0 };
  const dates = added.map((m) => m.date.getTime());
  await journalWrite(
    ctx,
    "fact",
    msg(ctx).mailArchived(account, added.length),
    { account, count: added.length, bytes: added.reduce((t, m) => t + m.size, 0), from: new Date(Math.min(...dates)).toISOString(), to: new Date(Math.max(...dates)).toISOString(), messages: added.map((m) => m.providerId), seal: mailSeal(added.map((m) => m.sha256)) },
    { type: "mailbox.archived", refs: [{ kind: "mailbox", key: account }] },
  );
  // New mail in the mailbox it sends from (what mailNew counts) knocks on the AI that handles it.
  const fresh = box?.sends ? added.filter((m) => m.direction === "in" && !m.bulk && m.date >= box.createdAt) : [];
  // Mail distribution: each new mail goes to its member (thread, then routes); that member is knocked, the rest as before.
  const given = await mailDistribute(ctx, account, fresh.map((m) => m.providerId));
  for (const [role, n] of given) if (role) await mailNudgeMember(ctx, role, n, account);
  const rest = given.get(null) ?? 0;
  if (rest) await mailNudge(ctx, account, rest);
  return { added: added.length };
});

/**
 * New mail in the co-founder's own mailbox knocks on the AI whose work it is (rule 14): the accesses of the members
 * with a skill triggered by mail from the mailbox, else the co-founder's own (only the AI it thinks with now, where
 * the human chose one). Never from a sandbox or a paused account, and not again while the AI has not come since the
 * last knock about mail, because it reads everything new when it comes. Mail knocks at any hour: it comes from
 * outside like a message on the desk, and whether it waits until morning is the skill's to say, not the platform's;
 * the quiet hours hold for check-ins only. The knock says how many, never who wrote or what.
 */
async function mailNudge(ctx: Ctx, account: string, count: number) {
  const ws = await getWorkspace(ctx.workspaceId);
  if (!ws || ws.pausedAt || ws.ownerId.startsWith(PLAY)) return;
  const all = await nudgeTargets(ctx.workspaceId, {});
  if (!all.length) return;
  const db = await getDb();
  const handlers = new Set(skillsForSource(await skillList(ctx.workspaceId, { activeOnly: true }), "mailbox").map((k) => k.key));
  const roles = (await db.select({ key: s.roles.key, skillKeys: s.roles.skillKeys }).from(s.roles).where(eq(s.roles.workspaceId, ctx.workspaceId))).filter((r) => r.skillKeys.some((k) => handlers.has(k))).map((r) => r.key);
  const members = all.filter((t) => t.roleKey && roles.includes(t.roleKey));
  const targets: NudgeTarget[] = [];
  for (const t of members.length ? members : await nudgeTargets(ctx.workspaceId, { roleKey: null })) {
    const [last] = (await journalQuery(ctx.workspaceId, { type: "agent.nudged", refs: [{ kind: "access", key: t.id }], limit: 20 })).filter((e) => (e.details as { event?: string }).event === "mail.new");
    if (last && (!t.lastUsedAt || t.lastUsedAt < last.at)) continue;
    targets.push(t);
  }
  await nudgeAfterCommit(ctx, targets, "mail.new", null, { count, refs: [{ kind: "mailbox", key: account }] });
}

/** The seal of a batch: one hash over its messages' checksums, in order. */
const mailSeal = (checksums: string[]) => hash(checksums.join("\n"));

/**
 * Checks the archive against the journal: every batch's seal against the checksums of its messages, and the
 * stored originals of up to `sample` messages against their checksums (all of them would mean downloading the
 * whole archive). What does not match is named.
 */
export async function mailVerify(workspaceId: string, opts: { sample?: number } = {}) {
  const db = await getDb();
  const broken: { account: string; providerId?: string; problem: "seal" | "missing" | "changed" }[] = [];
  let batches = 0;
  let after = 0;
  for (;;) {
    const page = await db
      .select({ id: s.journal.id, details: s.journal.details })
      .from(s.journal)
      .where(and(eq(s.journal.workspaceId, workspaceId), eq(s.journal.type, "mailbox.archived"), gt(s.journal.id, after)))
      .orderBy(s.journal.id)
      .limit(200);
    for (const e of page) {
      const d = e.details as { account: string; messages: string[]; seal: string };
      batches += 1;
      const rows = await db.select({ providerId: s.mailMessages.providerId, sha256: s.mailMessages.sha256 }).from(s.mailMessages).where(and(eq(s.mailMessages.workspaceId, workspaceId), eq(s.mailMessages.account, d.account), inArray(s.mailMessages.providerId, d.messages)));
      const sums = new Map(rows.map((r) => [r.providerId, r.sha256]));
      for (const id of d.messages) if (!sums.has(id)) broken.push({ account: d.account, providerId: id, problem: "missing" });
      if (sums.size === d.messages.length && mailSeal(d.messages.map((id) => sums.get(id)!)) !== d.seal) broken.push({ account: d.account, problem: "seal" });
    }
    if (page.length < 200) break;
    after = page[page.length - 1].id;
  }
  const sample = await db.select({ account: s.mailMessages.account, providerId: s.mailMessages.providerId, sha256: s.mailMessages.sha256, storageKey: s.mailMessages.storageKey }).from(s.mailMessages).where(and(eq(s.mailMessages.workspaceId, workspaceId), isNull(s.mailMessages.erasedAt))).orderBy(sql`random()`).limit(opts.sample ?? 50);
  for (const m of sample) {
    const bytes = await getObject(m.storageKey).catch(() => null);
    if (!bytes) broken.push({ account: m.account, providerId: m.providerId, problem: "missing" });
    else if (createHash("sha256").update(bytes).digest("hex") !== m.sha256) broken.push({ account: m.account, providerId: m.providerId, problem: "changed" });
  }
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.mailMessages).where(eq(s.mailMessages.workspaceId, workspaceId));
  return { intact: broken.length === 0, messages: n, batches, originalsChecked: sample.length, broken };
}

/** How far each account's archive reaches, said with every search so absence is never read as "it never existed". */
async function mailCoverage(workspaceId: string, scope?: AccessScope) {
  return (await mailImportStatus(workspaceId, scope)).map((i) => ({ account: i.account, searchableFrom: i.searchableFrom, complete: i.complete, state: i.state }));
}

/**
 * Words in a message: its subject and text, or the name and text of one of its attachments (read by the attachment
 * pass), so an invoice that is only a PDF is found. The attachments' matches are taken once, bounded, then by id.
 */
function mailWords(workspaceId: string, words: string) {
  const m = s.mailMessages;
  return sql`(to_tsvector('simple', ${m.subject} || ' ' || ${m.text}) @@ websearch_to_tsquery('simple', ${words}) or ${m.id} = any(array(select a.message_id from ${s.mailAttachments} a where a.workspace_id = ${workspaceId} and to_tsvector('simple', a.name || ' ' || coalesce(a.text, '')) @@ websearch_to_tsquery('simple', ${words}) limit 5000)))`;
}

/**
 * Searches the archive: words in subject and text, and keys (an address or domain, both directions, a thread),
 * a period, sent or received. Newsletters and automatic mail are left out unless `bulk` is true. Every answer
 * says how far back each account's archive reaches.
 */
export async function mailArchiveSearch(workspaceId: string, opts: { query?: string; address?: string; domain?: string; thread?: string; direction?: "in" | "out"; after?: string; before?: string; bulk?: boolean; account?: string; limit?: number; /** Received mail given to this member (mail distribution), or "cofounder" for mail given to nobody. */ assigned?: string; /** true: only what its assignee has not read yet. */ unread?: boolean }, scope?: AccessScope) {
  const boxes = scopeMailboxes(scope);
  if (boxes?.length === 0) return { messages: [], archive: [] };
  const period = scopePeriod(scope);
  const db = await getDb();
  const m = s.mailMessages;
  const date = (v: string | undefined, what: string) => {
    if (!v) return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) throw new OpsError(`${what} is a date like 2024-03-01.`);
    return d;
  };
  const after = date(opts.after, "after");
  const before = date(opts.before, "before");
  const refIs = (kind: string, key: string) => sql`exists (select 1 from ${s.mailRefs} r where r.workspace_id = ${workspaceId} and r.kind = ${kind} and r.key = ${key} and r.message_id = ${m.id})`;
  const where = and(
    eq(m.workspaceId, workspaceId),
    opts.account ? eq(m.account, opts.account.toLowerCase()) : undefined,
    opts.thread ? eq(m.threadId, opts.thread) : undefined,
    opts.direction ? eq(m.direction, opts.direction) : undefined,
    after ? gte(m.date, after) : undefined,
    before ? lt(m.date, before) : undefined,
    boxes ? inArray(m.account, boxes) : undefined,
    period.after ? gte(m.date, period.after) : undefined,
    period.before ? lt(m.date, period.before) : undefined,
    opts.bulk ? undefined : eq(m.bulk, false),
    opts.address ? refIs("email", opts.address.trim().toLowerCase()) : undefined,
    opts.domain ? refIs("domain", opts.domain.trim().toLowerCase().replace(/^@/, "")) : undefined,
    opts.query?.trim() ? mailWords(workspaceId, opts.query.trim()) : undefined,
    // Whom received mail was given to is not told to a narrowed access, so it cannot search by it either.
    opts.assigned && !scope ? and(eq(m.direction, "in"), opts.assigned === "cofounder" ? isNull(m.assignedRole) : eq(m.assignedRole, opts.assigned)) : undefined,
    opts.unread && !scope ? and(eq(m.direction, "in"), isNull(m.readAt)) : undefined,
  );
  const rows = await db
    .select({ id: m.providerId, account: m.account, threadId: m.threadId, date: m.date, direction: m.direction, from: m.from, to: m.to, subject: m.subject, snippet: sql<string>`left(${m.text}, 200)`, attachments: m.attachments, assignedRole: m.assignedRole })
    .from(m)
    .where(where)
    .orderBy(desc(m.date))
    .limit(Math.min(opts.limit ?? 20, MAIL_ARCHIVE.searchLimit));
  // Whom received mail was given to (mail distribution); a narrowed access is not told.
  return { messages: rows.map(({ assignedRole, ...r }) => ({ ...r, attachments: r.attachments.map((a) => a.name), ...(!scope && r.direction === "in" && assignedRole ? { assignedTo: assignedRole } : {}) })), archive: await mailCoverage(workspaceId, scope) };
}

/** A conversation from the archive in order, both directions, each message's text shortened. */
export async function mailThread(workspaceId: string, threadId: string, scope?: AccessScope) {
  const db = await getDb();
  const m = s.mailMessages;
  const boxes = scopeMailboxes(scope);
  const { after, before } = scopePeriod(scope);
  const rows = boxes?.length === 0 ? [] : await db.select().from(m).where(and(eq(m.workspaceId, workspaceId), eq(m.threadId, threadId), boxes ? inArray(m.account, boxes) : undefined, after ? gte(m.date, after) : undefined, before ? lt(m.date, before) : undefined)).orderBy(m.date).limit(100);
  return {
    threadId,
    messages: rows.map((r) => ({ id: r.providerId, account: r.account, date: r.date, direction: r.direction, from: r.from, to: r.to, cc: r.cc, subject: r.subject, text: r.text.slice(0, MAIL_ARCHIVE.threadChars), attachments: r.attachments.map((a) => a.name) })),
    archive: await mailCoverage(workspaceId, scope),
  };
}

/**
 * The attachment pass: after a message is archived, its attachments are read out of our own copy of the original
 * once, never fetched from the provider again. Inline pictures (logos in signatures) are left out; PDFs and other
 * documents get their text, so search finds what is only in an attachment.
 */
/** Postgres keeps no NUL character in text, and some PDFs hand one out with their text. */
const noNul = (t: string) => t.replace(/\u0000/g, "");

export const MAIL_ATTACHMENTS = { batch: 20, textChars: 200_000, smallImageBytes: 10_000, tickMs: 20_000 } as const;

export type MailAttachmentRead = { messageId: string; state: "done" | "failed"; error?: string; attachments: { position: number; name: string; mime: string; size: number; sha256: string; text: string | null }[] };

/** For the tick alone: which mailboxes have messages whose attachments are still to be read. Across workspaces, as `mailImportsDue`. */
export async function mailAttachmentsDue(limit = 20) {
  const db = await getDb();
  return db.selectDistinct({ workspaceId: s.mailMessages.workspaceId, account: s.mailMessages.account }).from(s.mailMessages).where(eq(s.mailMessages.attachmentsState, "pending")).limit(limit);
}

/** The next messages of one mailbox whose attachments are still to be read, oldest archived first. */
export async function mailAttachmentsPending(workspaceId: string, account: string, limit: number = MAIL_ATTACHMENTS.batch) {
  const db = await getDb();
  const m = s.mailMessages;
  return db.select({ id: m.id, storageKey: m.storageKey }).from(m).where(and(eq(m.workspaceId, workspaceId), eq(m.account, account), eq(m.attachmentsState, "pending"))).orderBy(m.archivedAt).limit(limit);
}

/**
 * Stores what the pass read out of a batch of originals: one row per attachment, the message marked done or
 * failed, and one journal entry for the batch with a seal over the attachments' checksums, never one per file.
 */
export const mailAttachmentsRead = act(async function mailAttachmentsRead(ctx: Ctx, account: string, results: MailAttachmentRead[]) {
  const db = await getDb();
  const rows = results.flatMap((r) => r.attachments.map((a) => ({ workspaceId: ctx.workspaceId, messageId: r.messageId, account, ...a, name: noNul(a.name).slice(0, 500), mime: noNul(a.mime), text: a.text ? noNul(a.text).slice(0, MAIL_ATTACHMENTS.textChars) : null })));
  for (let i = 0; i < rows.length; i += 200) await db.insert(s.mailAttachments).values(rows.slice(i, i + 200)).onConflictDoNothing();
  for (const state of ["done", "failed"] as const) {
    const ids = results.filter((r) => r.state === state).map((r) => r.messageId);
    if (ids.length) await db.update(s.mailMessages).set({ attachmentsState: state }).where(and(eq(s.mailMessages.workspaceId, ctx.workspaceId), inArray(s.mailMessages.id, ids)));
  }
  if (!results.length) return { attachments: 0 };
  const failed = results.filter((r) => r.state === "failed");
  await journalWrite(
    ctx,
    "fact",
    msg(ctx).mailAttachmentsRead(account, rows.length, results.length),
    { account, messages: results.length, attachments: rows.length, withText: rows.filter((r) => r.text).length, bytes: rows.reduce((t, r) => t + r.size, 0), failed: failed.map((f) => ({ messageId: f.messageId, error: f.error?.slice(0, 200) })), seal: mailSeal(rows.map((r) => r.sha256)) },
    { type: "mailbox.attachments_read", refs: [{ kind: "mailbox", key: account }] },
  );
  return { attachments: rows.length };
});

/** A message whose date cannot be true: after it was archived, or before 1980 (`mail_messages_date_odd`). */
const mailDateOdd = sql`(${s.mailMessages.date} > ${s.mailMessages.archivedAt} or ${s.mailMessages.date} < '1980-01-01T00:00:00Z'::timestamptz)`;

/** For the tick alone: which mailboxes hold messages with a date that cannot be true. Across workspaces, as `mailAttachmentsDue`. */
export async function mailDatesDue(limit = 20) {
  const db = await getDb();
  return db.selectDistinct({ workspaceId: s.mailMessages.workspaceId, account: s.mailMessages.account }).from(s.mailMessages).where(mailDateOdd).limit(limit);
}

/** The next messages of one mailbox with a date that cannot be true, with what is needed to read their originals again. */
export async function mailDatesOdd(workspaceId: string, account: string, limit: number = MAIL_ATTACHMENTS.batch) {
  const db = await getDb();
  const m = s.mailMessages;
  return db.select({ id: m.id, storageKey: m.storageKey, date: m.date, archivedAt: m.archivedAt }).from(m).where(and(eq(m.workspaceId, workspaceId), eq(m.account, account), mailDateOdd)).orderBy(m.archivedAt).limit(limit);
}

/**
 * Files messages under the date read again from their originals (`mailDate`), one journal entry for the batch
 * with each date before and after. Only the date of the index changes; the original stays as it was. A new date
 * is never later than the moment the message was archived, so a corrected message is not picked up again.
 */
export const mailDatesCorrect = act(async function mailDatesCorrect(ctx: Ctx, account: string, fixes: { messageId: string; date: Date }[]) {
  const db = await getDb();
  const m = s.mailMessages;
  const ids = fixes.map((f) => f.messageId);
  if (!ids.length) return { corrected: 0 };
  const rows = await db.select({ id: m.id, date: m.date, archivedAt: m.archivedAt }).from(m).where(and(eq(m.workspaceId, ctx.workspaceId), eq(m.account, account), inArray(m.id, ids)));
  const changes: { messageId: string; before: string; after: string }[] = [];
  for (const r of rows) {
    const asked = fixes.find((f) => f.messageId === r.id)!.date;
    const date = asked > r.archivedAt ? r.archivedAt : asked;
    if (date.getTime() === r.date.getTime()) continue;
    await db.update(s.mailMessages).set({ date }).where(and(eq(m.workspaceId, ctx.workspaceId), eq(m.id, r.id)));
    changes.push({ messageId: r.id, before: r.date.toISOString(), after: date.toISOString() });
  }
  if (!changes.length) return { corrected: 0 };
  await journalWrite(ctx, "fact", msg(ctx).mailDatesCorrected(account, changes.length), { account, changes }, { type: "mailbox.dates_corrected", refs: [{ kind: "mailbox", key: account }] });
  return { corrected: changes.length };
});

/** One attachment cut out of the archived original, for a download. Only from this workspace's archive. */
export async function mailAttachmentBytes(workspaceId: string, messageId: string, position: number) {
  const db = await getDb();
  if (!UUID.test(messageId) || !Number.isInteger(position) || position < 0) throw new OpsError("No such attachment.");
  const [row] = await db.select({ storageKey: s.mailMessages.storageKey }).from(s.mailMessages).where(and(eq(s.mailMessages.workspaceId, workspaceId), eq(s.mailMessages.id, messageId))).limit(1);
  if (!row) throw new OpsError("No such attachment.");
  const found = (await parseMessage(await getObject(row.storageKey))).attachments[position];
  if (!found) throw new OpsError("No such attachment.");
  return { name: found.name, mime: found.mime, bytes: typeof found.content === "string" ? new TextEncoder().encode(found.content) : new Uint8Array(found.content) };
}

/** How many messages one page of the mail archive shows. */
export const MAIL_APP = { pageSize: 50, contacts: 30 } as const;

/**
 * The mail archive (`/mail`): one page of the archive, newest first. Reads only. `who` is an address, a domain or a
 * part of a name; `attachments` keeps only messages with a file. Newsletters and automatic mail only with `bulk`.
 * Each message says whether its conversation went on: `answered` (mail in, a later mail out in the same thread),
 * `replied` (mail out, a later mail in); `unanswered` keeps mail in without such an answer. Read off the archive,
 * never stored: an answer sent past the archived mailboxes is not seen.
 */

export async function mailAppList(workspaceId: string, o: { account?: string; q?: string; who?: string; after?: string; before?: string; attachments?: boolean; bulk?: boolean; direction?: "in" | "out"; unanswered?: boolean; page?: number }) {
  const db = await getDb();
  const m = s.mailMessages;
  const day = (v?: string) => (v && /^\d{4}-\d{2}(-\d{2})?$/.test(v) ? new Date(v.length === 7 ? `${v}-01` : v) : null);
  const after = day(o.after);
  const before = day(o.before);
  const who = o.who?.trim().toLowerCase().replace(/^@/, "") ?? "";
  const refIs = (kind: string, key: string) => sql`exists (select 1 from ${s.mailRefs} r where r.workspace_id = ${workspaceId} and r.kind = ${kind} and r.key = ${key} and r.message_id = ${m.id})`;
  const whoIs = !who ? undefined : who.includes("@") ? refIs("email", who) : /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(who) ? refIs("domain", who) : sql`(${m.from} ilike ${`%${who}%`} or ${m.to} ilike ${`%${who}%`})`;
  const page = Math.max(0, Math.floor(o.page ?? 0));
  // Whether a later message of the other direction is in the same conversation: an answer we sent, or one that came back.
  const later = (direction: "in" | "out") =>
    sql<boolean>`("mail_messages"."thread_id" is not null and exists (select 1 from "mail_messages" o where o.workspace_id = "mail_messages"."workspace_id" and o.account = "mail_messages"."account" and o.thread_id = "mail_messages"."thread_id" and o.direction = ${direction} and o.date > "mail_messages"."date"))`;
  const answered = later("out");
  const rows = await db
    .select({ id: m.id, providerId: m.providerId, account: m.account, threadId: m.threadId, date: m.date, direction: m.direction, from: m.from, to: m.to, subject: m.subject, snippet: sql<string>`left(${m.text}, 160)`, attachments: m.attachments, bulk: m.bulk, readAt: m.readAt, answered, replied: later("in") })
    .from(m)
    .where(
      and(
        eq(m.workspaceId, workspaceId),
        o.account ? eq(m.account, o.account.toLowerCase()) : undefined,
        o.direction ? eq(m.direction, o.direction) : undefined,
        o.unanswered ? and(eq(m.direction, "in"), sql`not ${answered}`) : undefined,
        after ? gte(m.date, after) : undefined,
        before ? lt(m.date, o.before!.length === 7 ? nextMonthUtc(before) : new Date(before.getTime() + 86_400_000)) : undefined,
        o.bulk ? undefined : eq(m.bulk, false),
        o.attachments ? sql`jsonb_array_length(${m.attachments}) > 0` : undefined,
        whoIs,
        o.q?.trim() ? mailWords(workspaceId, o.q.trim()) : undefined,
      ),
    )
    .orderBy(desc(m.date))
    .offset(page * MAIL_APP.pageSize)
    .limit(MAIL_APP.pageSize + 1);
  return { messages: rows.slice(0, MAIL_APP.pageSize), more: rows.length > MAIL_APP.pageSize, page, archive: await mailCoverage(workspaceId) };
}

/**
 * The mail archive: one conversation as it is in the archive, both directions in order, with what the journal holds
 * about it (read by the co-founder, answered, attached to something), found by the keys `thread` and `mail`.
 */
export async function mailAppThread(workspaceId: string, messageId: string) {
  const db = await getDb();
  const m = s.mailMessages;
  if (!UUID.test(messageId)) return null;
  const [first] = await db.select().from(m).where(and(eq(m.workspaceId, workspaceId), eq(m.id, messageId))).limit(1);
  if (!first) return null;
  const rows = first.threadId ? await db.select().from(m).where(and(eq(m.workspaceId, workspaceId), eq(m.account, first.account), eq(m.threadId, first.threadId))).orderBy(m.date).limit(100) : [first];
  const keys = [...(first.threadId ? [{ kind: "thread", key: first.threadId }] : []), ...rows.map((r) => ({ kind: "mail", key: r.providerId }))];
  const seen = new Map<number, Awaited<ReturnType<typeof journalQuery>>[number]>();
  for (const k of keys.slice(0, 20)) for (const e of await journalQuery(workspaceId, { refs: [k], limit: 20 })) seen.set(e.id, e);
  // What was made from the mail once it was read: the objects that name its delivery (raw), certain because they were saved from it.
  const raws = [...new Set([...seen.values()].filter((e) => e.type === "source.received").flatMap((e) => e.refs.filter((r) => r.kind === "raw").map((r) => r.key)))];
  for (const key of raws.slice(0, 10)) for (const e of await journalQuery(workspaceId, { refs: [{ kind: "raw", key }], limit: 20 })) seen.set(e.id, e);
  const read = await db.select().from(s.mailAttachments).where(and(eq(s.mailAttachments.workspaceId, workspaceId), inArray(s.mailAttachments.messageId, rows.map((r) => r.id))));
  // Once the pass has read a message, its real attachments (no logos); before, every part the original names.
  const files = (r: (typeof rows)[number]) =>
    r.attachmentsState === "done"
      ? read.filter((a) => a.messageId === r.id).sort((a, b) => a.position - b.position).map((a) => ({ position: a.position, name: a.name, size: a.size, text: a.text !== null }))
      : r.attachments.map((a, position) => ({ position, name: a.name, size: a.size, text: false }));
  return {
    account: first.account,
    subject: first.subject,
    messages: rows.map((r) => ({ id: r.id, providerId: r.providerId, date: r.date, direction: r.direction, from: r.from, to: r.to, cc: r.cc, subject: r.subject, text: r.text, attachments: files(r), bulk: r.bulk })),
    journal: [...seen.values()].sort((a, b) => b.id - a.id).slice(0, 20),
  };
}

/** The mail archive: the people written with most, with how many messages and when last, newest contact first among equals. */
export async function mailAppContacts(workspaceId: string, account?: string) {
  const db = await getDb();
  const r = s.mailRefs;
  const m = s.mailMessages;
  return db
    .select({ address: r.key, messages: sql<number>`count(*)::int`, last: sql<Date>`max(${m.date})`, sent: sql<number>`count(*) filter (where ${m.direction} = 'out')::int` })
    .from(r)
    .innerJoin(m, and(eq(m.workspaceId, r.workspaceId), eq(m.id, r.messageId)))
    .where(and(eq(r.workspaceId, workspaceId), eq(r.kind, "email"), eq(m.bulk, false), account ? eq(m.account, account.toLowerCase()) : undefined))
    .groupBy(r.key)
    .orderBy(desc(sql`count(*)`), desc(sql`max(${m.date})`))
    .limit(MAIL_APP.contacts);
}

/**
 * The mail something was made from, named by the AI (`mail` on desk_ask, desk_task_give, work_report, record_save):
 * the archived message by its id here or the mailbox's own id. Only a message that is there links, never a guess:
 * anything else is refused. Its keys are the mail, its conversation and the contact of whoever wrote it (for mail we
 * sent, of whom it went to), so the trace of each shows the other.
 */
export async function mailSource(workspaceId: string, mail: string) {
  const db = await getDb();
  const m = s.mailMessages;
  const key = mail.trim();
  const [row] = key ? await db.select({ id: m.id, providerId: m.providerId, threadId: m.threadId, account: m.account, subject: m.subject, direction: m.direction, from: m.from, to: m.to }).from(m).where(and(eq(m.workspaceId, workspaceId), UUID.test(key) ? or(eq(m.id, key), eq(m.providerId, key)) : eq(m.providerId, key))).limit(1) : [];
  if (!row) throw new OpsError(`No mail "${mail}" in the archive. Give the id mail_search or mail_read returned.`);
  const who = addressesIn(row.direction === "in" ? row.from : row.to)[0];
  const contacts = who ? await contactKeysFor(workspaceId, [{ kind: "email", value: who }]) : [];
  const refs: Ref[] = [{ kind: "mail", key: row.providerId }, ...(row.threadId ? [{ kind: "thread", key: row.threadId }] : []), ...contacts.map((key) => ({ kind: "contact", key }))];
  return { id: row.id, providerId: row.providerId, threadId: row.threadId, account: row.account, subject: row.subject, refs };
}

/**
 * A link between a mail and what it may belong to that nothing makes certain (no id, no conversation, no reference
 * in it): the AI proposes it with why, never links it silently, and only the founder's yes writes it (`mail.linked`,
 * with the mail, its conversation and the target as keys, so each trace shows the other). The target is a task or
 * question (`item`), a project, a contact, or an object of a contract by its key.
 */
export const MAIL_LINK_TARGETS = ["item", "project", "contact", "record"] as const;
export type MailLinkTarget = { kind: (typeof MAIL_LINK_TARGETS)[number]; key: string; contract?: string };
async function mailLinkTarget(workspaceId: string, t: MailLinkTarget): Promise<{ ref: Ref; label: string }> {
  if (t.kind === "item") {
    const item = await itemGet(workspaceId, t.key);
    if (!item) throw new OpsError(`No task or question ${t.key}.`);
    return { ref: { kind: "item", key: item.id }, label: item.title };
  }
  if (t.kind === "project") {
    const p = await projectGet(workspaceId, t.key);
    return { ref: { kind: "project", key: p.id }, label: p.title };
  }
  if (t.kind === "contact") {
    const key = await contactResolve(workspaceId, t.key);
    if (!key) throw new OpsError(`No contact "${t.key}". Use contact_find to look someone up.`);
    return { ref: { kind: "contact", key }, label: "" };
  }
  if (!t.contract) throw new OpsError("Name the contract of the object (contract) with its key.");
  if (!(await recordGet(workspaceId, t.contract, t.key))) throw new OpsError(`No ${t.contract} "${t.key}".`);
  return { ref: { kind: t.contract, key: t.key }, label: `${t.contract} ${t.key}` };
}

export const mailLinkPropose = act(async function mailLinkPropose(ctx: Ctx, mail: string, target: MailLinkTarget, why: string) {
  if (!ctx.actor.startsWith("agent:")) throw new OpsError("Only an AI proposes a link; the founder confirms it on the desk.");
  if (!why.trim()) throw new OpsError("Say with why what makes you think the mail belongs there; the founder reads it before deciding.");
  const found = await mailSource(ctx.workspaceId, mail);
  const to = await mailLinkTarget(ctx.workspaceId, target);
  const m = msg(ctx);
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: m.mailLinkProposal(to.label), body: why.trim(), refs: [to.ref], mail: found.id, canWait: true });
  const change = { kind: "mail.link" as const, mail: found.id, target: to.ref };
  const db = await getDb();
  await db.update(s.items).set({ setupChange: change }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, mail: found.id, target: to.ref, why: freeText(why.trim()) }, { type: "mail.link_proposed", refs: [{ kind: "item", key: item.id }] });
  return { id: item.id, title: item.title, next: "The founder confirms it on the desk; until then nothing is linked." };
});

/** The founder's yes to a proposed link (`itemResolve`): the mail and the target are linked in the journal. */
async function mailLink(ctx: Ctx, mailId: string, target: Ref) {
  const found = await mailSource(ctx.workspaceId, mailId);
  await journalWrite(ctx, "decision", msg(ctx).mailLinked, { mail: found.id, target }, { type: "mail.linked", refs: [...found.refs.filter((r) => r.kind !== "contact" || (target.kind === "contact" && r.key === target.key)), target] });
}

/** The subjects of the mails items came from (`items.sourceMail`), by the archive's id; an erased one is left out. */
export async function mailSubjects(workspaceId: string, ids: (string | null)[]): Promise<Map<string, string>> {
  const want = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!want.length) return new Map();
  const db = await getDb();
  const rows = await db.select({ id: s.mailMessages.id, subject: s.mailMessages.subject }).from(s.mailMessages).where(and(eq(s.mailMessages.workspaceId, workspaceId), inArray(s.mailMessages.id, want), isNull(s.mailMessages.erasedAt))).limit(want.length);
  return new Map(rows.map((r) => [r.id, r.subject]));
}

/** The source an object made from a mail links to (`record_save` with `mail`): the raw item the mail became when it was read. */
export async function mailRawFor(workspaceId: string, mail: string): Promise<string> {
  const found = await mailSource(workspaceId, mail);
  const raw = await mailRawItem(workspaceId, found.providerId);
  if (!raw) throw new OpsError("This mail was not read in full yet: read it with mail_read first, which makes it a source, then save with its rawItemId or this mail.");
  return raw;
}

/** The raw item a mail became when it was first read in full (`mailRead`), found by the mail's key; null if nobody read it yet. */
async function mailRawItem(workspaceId: string, providerId: string): Promise<string | null> {
  const [e] = await journalQuery(workspaceId, { type: "source.received", refs: [{ kind: "mail", key: providerId }], limit: 1 });
  return e?.refs.find((r) => r.kind === "raw")?.key ?? null;
}

async function archivedMessage(workspaceId: string, providerId: string, account?: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.mailMessages).where(and(eq(s.mailMessages.workspaceId, workspaceId), eq(s.mailMessages.providerId, providerId), account ? eq(s.mailMessages.account, account.toLowerCase()) : undefined)).limit(1);
  return row ?? null;
}

/** One message read from the archive's original, in the shape `mail.mailRead` gives. */
async function mailFromArchive(row: typeof s.mailMessages.$inferSelect) {
  const bytes = await getObject(row.storageKey);
  const p = await parseMessage(bytes);
  return {
    mail: {
      account: row.account, id: row.providerId, threadId: row.threadId ?? "", from: p.from || row.from, to: p.to || row.to, subject: p.subject, date: row.date.toISOString(),
      messageId: p.messageId ?? "", direction: row.direction, text: p.text.slice(0, 50000),
      attachments: p.attachments.map((a, i) => ({ filename: a.name, mimeType: a.mime, size: a.size, attachmentId: `archive:${i}` })),
    },
    bytes,
    parsed: p,
  };
}

function archivedAttachment(p: Awaited<ReturnType<typeof parseMessage>>, attachmentId: string) {
  const found = p.attachments[Number(attachmentId.slice("archive:".length))];
  if (!found) throw new OpsError("No such attachment in this message. Use the attachmentId mail_read gives.");
  return typeof found.content === "string" ? new TextEncoder().encode(found.content) : new Uint8Array(found.content);
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { archivedAttachment, archivedMessage, demoMailbox, demoMailArchive, mailFromArchive, mailLink };
