/**
 * The tick that fills and keeps the mail archive (rule 12). Called every minute by a
 * scheduler through `/api/mail/tick`; each call works at most `MAIL_ARCHIVE.tickMs` and holds each mailbox it
 * works on (`mailImportLease`), so a second server never works on the same one. Per mailbox, in this order:
 * the live changes since the cursor, then listing the past month by month (newest first), then fetching what is
 * listed, a batch at a time. Everything that waits on the provider or on storage happens here, outside any
 * action; what was found is written by the actions in `ops.ts`. It fetches and stores; it never thinks.
 * After the imports, with what time is left and at least `MAIL_ATTACHMENTS.tickMs`, the attachment pass reads the
 * attachments out of originals already archived, from our own storage, never from the provider.
 */
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { operatorMail } from "@/lib/operator-mail";
import { getObject, putObject, storageAvailable } from "@/lib/storage";
import { extractText } from "./files";
import { mailDate, mailProvider, parseMessage, ProviderError, type MailSession } from "./mail-providers";
import * as ops from "./ops";

const { MAIL_ARCHIVE } = ops;

export type MailTickDeps = { fetcher?: typeof fetch; tickMs?: number };

export async function mailTick(deps: MailTickDeps = {}) {
  const start = Date.now();
  const end = start + (deps.tickMs ?? MAIL_ARCHIVE.tickMs);
  const attachments = storageAvailable() ? await ops.mailAttachmentsDue() : [];
  // The imports go first; when attachments wait, they keep a share of the tick so neither starves the other.
  const deadline = attachments.length ? end - Math.min(ops.MAIL_ATTACHMENTS.tickMs, (end - start) / 2) : end;
  let worked = 0;
  for (const due of await ops.mailImportsDue()) {
    if (Date.now() > deadline) break;
    const imp = await ops.mailImportLease(due.id);
    if (!imp) continue;
    worked += 1;
    try {
      await runImport(imp, deadline, deps);
    } catch (e) {
      console.error("mail tick", e);
    } finally {
      await ops.mailImportMark(imp.id, { release: true });
    }
  }
  for (const due of attachments) {
    if (Date.now() > end) break;
    try {
      worked += await readAttachments(due.workspaceId, due.account, end);
    } catch (e) {
      // Only the message: a failed query carries its parameters, which are the text of a customer's documents.
      console.error("mail attachments", due.workspaceId, e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message.split("\n")[0].slice(0, 200)) : e);
    }
  }
  // Messages filed under a date that cannot be true (a broken header) get theirs read again from the original.
  if (storageAvailable() && Date.now() < end) {
    for (const due of await ops.mailDatesDue()) {
      if (Date.now() > end) break;
      try {
        worked += await correctDates(due.workspaceId, due.account, end);
      } catch (e) {
        console.error("mail dates", due.workspaceId, e instanceof Error ? e.message.split("\n")[0].slice(0, 200) : e);
      }
    }
  }
  // Every mail that left the co-founder's mailbox goes into the journal, however it was sent; the new and, once, the old since it was connected.
  if (Date.now() < end) {
    for (const due of await ops.mailSentDue()) {
      if (Date.now() > end) break;
      try {
        worked += await fileSent(due.workspaceId, due.account, end);
      } catch (e) {
        console.error("mail sent", due.workspaceId, e instanceof Error ? e.message.split("\n")[0].slice(0, 200) : e);
      }
    }
  }
  // Mail distribution: mail given to a member and left unread is knocked about once more, then given back.
  for (const ws of await ops.mailAssignedDue()) {
    if (Date.now() > end) break;
    try {
      const r = await ops.mailAssignedFollowUp(ws);
      worked += r.reminded + r.returned;
    } catch (e) {
      console.error("mail follow-up", ws, e instanceof Error ? e.message.split("\n")[0].slice(0, 200) : e);
    }
  }
  return worked;
}

/** Puts one mailbox's sent mail into the journal a batch at a time, with the program each says it was written with, read from the original where storage has it. */
async function fileSent(workspaceId: string, account: string, end: number) {
  const ws = await ops.getWorkspace(workspaceId);
  const ctx: ops.Ctx = { workspaceId, actor: "source:mailbox", locale: ws.locale };
  let batches = 0;
  while (Date.now() < end) {
    const pending = await ops.mailSentPending(workspaceId, account);
    if (!pending.length) break;
    const items: { messageId: string; mailer: string | null }[] = [];
    for (const m of pending) {
      const p = storageAvailable() && !m.erasedAt ? await getObject(m.storageKey).then(parseMessage).catch(() => null) : null;
      items.push({ messageId: m.id, mailer: p?.mailer ?? null });
    }
    await ops.mailSentFile(ctx, account, items);
    batches += 1;
  }
  return batches ? 1 : 0;
}

/** Reads the dates of one mailbox's misdated messages again from their originals, a batch at a time. */
async function correctDates(workspaceId: string, account: string, end: number) {
  const ws = await ops.getWorkspace(workspaceId);
  const ctx: ops.Ctx = { workspaceId, actor: "source:mailbox", locale: ws.locale };
  let batches = 0;
  while (Date.now() < end) {
    const odd = await ops.mailDatesOdd(workspaceId, account);
    if (!odd.length) break;
    const fixes: { messageId: string; date: Date }[] = [];
    for (const m of odd) {
      // An original that cannot be read is filed under the moment it was archived, so it leaves the list of odd ones.
      const p = await getObject(m.storageKey).then(parseMessage).catch(() => null);
      fixes.push({ messageId: m.id, date: mailDate(m.archivedAt, p?.date, p?.received) });
    }
    const { corrected } = await ops.mailDatesCorrect(ctx, account, fixes);
    batches += 1;
    if (!corrected) break;
  }
  return batches ? 1 : 0;
}

/**
 * Reads the attachments of one mailbox's archived messages out of the originals, a batch at a time, until the
 * time is up. Inline pictures and small pictures (logos, icons) are left out; documents get their text.
 */
async function readAttachments(workspaceId: string, account: string, end: number) {
  const ws = await ops.getWorkspace(workspaceId);
  const ctx: ops.Ctx = { workspaceId, actor: "source:mailbox", locale: ws.locale };
  let batches = 0;
  while (Date.now() < end) {
    const pending = await ops.mailAttachmentsPending(workspaceId, account);
    if (!pending.length) break;
    const results: ops.MailAttachmentRead[] = [];
    for (const m of pending) {
      if (Date.now() > end && results.length) break;
      try {
        const parsed = await parseMessage(await getObject(m.storageKey));
        const attachments: ops.MailAttachmentRead["attachments"] = [];
        for (const [position, a] of parsed.attachments.entries()) {
          const picture = a.mime.startsWith("image/");
          if (picture && (a.inline || a.size < ops.MAIL_ATTACHMENTS.smallImageBytes)) continue;
          const bytes = typeof a.content === "string" ? new TextEncoder().encode(a.content) : new Uint8Array(a.content);
          attachments.push({ position, name: a.name, mime: a.mime, size: a.size, sha256: createHash("sha256").update(bytes).digest("hex"), text: picture ? null : await extractText(bytes, a.mime, a.name) });
        }
        results.push({ messageId: m.id, state: "done", attachments });
      } catch (e) {
        results.push({ messageId: m.id, state: "failed", error: e instanceof Error ? e.message : String(e), attachments: [] });
      }
    }
    await ops.mailAttachmentsRead(ctx, account, results);
    batches += 1;
  }
  return batches ? 1 : 0;
}

type Import = typeof s.mailImports.$inferSelect;
const wait = (strikes: number) => MAIL_ARCHIVE.waitMinutes[Math.min(strikes - 1, MAIL_ARCHIVE.waitMinutes.length - 1)] * 60_000;
const monthStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

async function runImport(imp: Import, deadline: number, deps: MailTickDeps) {
  if (imp.state === "waiting" && imp.resumeAt && imp.resumeAt.getTime() > Date.now()) return;
  const db = await getDb();
  const [box] = await db.select().from(s.mailboxes).where(eq(s.mailboxes.id, imp.mailboxId));
  if (!box || box.workspaceId !== imp.workspaceId) return;
  if (!storageAvailable()) return ops.mailImportMark(imp.id, { state: "waiting", reason: "storage_off", resumeAt: new Date(Date.now() + 60 * 60_000) });
  const usage = await ops.planUsage(imp.workspaceId);
  await ops.planStorageWatch({ workspaceId: imp.workspaceId, actor: "system", locale: (await ops.getWorkspace(imp.workspaceId)).locale }, usage);
  if (usage.storage.used >= usage.storage.limit) return full(imp);
  if (imp.state !== "running") await ops.mailImportMark(imp.id, { state: "running", reason: null, resumeAt: null });
  const ws = await ops.getWorkspace(imp.workspaceId);
  const ctx: ops.Ctx = { workspaceId: imp.workspaceId, actor: "source:mailbox", locale: ws.locale };
  const session = mailProvider(box.provider, deps.fetcher).open(box);
  const progress = { stored: 0 };
  try {
    // Taking over everything: ask once how much the mailbox holds, so the estimate knows the whole before listing ends.
    if (imp.scope === "all" && !imp.enumDone && imp.expected === null && session.size) await ops.mailImportMark(imp.id, { expected: await session.size() });
    await live(imp, box, session);
    await list(imp, session, deadline);
    await fetchQueued(ctx, imp, box, session, deadline, progress);
    if (imp.strikes) await ops.mailImportMark(imp.id, { strikes: 0 });
  } catch (e) {
    if (e instanceof ProviderError && e.kind === "auth") {
      if (imp.state !== "reconnect") await tell(imp, "needs a new sign-in");
      return ops.mailImportMark(imp.id, { state: "reconnect", reason: "auth" });
    }
    const throttled = e instanceof ProviderError && e.kind === "throttled";
    // A run that took messages over before it was slowed down starts the count of refusals again: the wait grows
    // only while nothing moves, so a provider that lets a few hundred through per run is never left for hours.
    const strikes = throttled && progress.stored ? 1 : imp.strikes + 1;
    if (throttled) console.warn("mail import slowed down", imp.id, `after ${progress.stored} stored`, (e as ProviderError).message);
    else console.error("mail import", imp.id, e instanceof Error ? e.message.slice(0, 300) : e);
    // The whole import waits, longer with each refusal in a row, and goes on by itself.
    const ms = (throttled && (e as ProviderError).retryAfterMs) || wait(strikes);
    await ops.mailImportMark(imp.id, { state: "waiting", reason: throttled ? "throttled" : "error", resumeAt: new Date(Date.now() + ms), strikes });
    if (strikes === ops.MAIL_HEALTH.strikesToTell) await tell(imp, throttled ? `slowed down by the provider ${strikes} times in a row` : `failed ${strikes} times in a row: ${e instanceof Error ? e.message.slice(0, 120) : "unknown error"}`);
  }
}

async function full(imp: Import) {
  if (imp.state !== "full") await tell(imp, "paused: the package's storage is full");
  return ops.mailImportMark(imp.id, { state: "full", reason: "storage" });
}

/**
 * The operator hears once per turn for the worse (rule 27: the workspace's id and why, never the mailbox's
 * address or a message), so a stuck import is seen before its owner calls. The full picture is on `/admin`.
 */
async function tell(imp: Import, what: string) {
  operatorMail(`Mail import ${what.split(":")[0]}`, [`A mail import ${what}.`, `Workspace ${imp.workspaceId}, scope ${imp.scope}.`]);
}

/** What arrived or was sent since the cursor. If the provider forgot the cursor, the last week is listed again. */
async function live(imp: Import, box: typeof s.mailboxes.$inferSelect, session: MailSession) {
  if (!box.liveCursor) return ops.mailLiveQueued(imp.workspaceId, box.id, [], await session.cursorNow());
  try {
    const { ids, cursor } = await session.changesSince(box.liveCursor);
    await ops.mailLiveQueued(imp.workspaceId, box.id, ids, cursor);
  } catch (e) {
    if (!(e instanceof ProviderError && e.kind === "expired")) throw e;
    const cursor = await session.cursorNow();
    const ids: string[] = [];
    let page: string | null = null;
    do {
      const r = await session.list(new Date(Date.now() - 7 * 86_400_000), new Date(), page);
      ids.push(...r.ids);
      page = r.next;
    } while (page);
    await ops.mailLiveQueued(imp.workspaceId, box.id, ids, cursor);
  }
}

/** Lists the past month by month backwards, a page at a time, until the scope's floor or the mailbox's beginning. */
async function list(imp: Import, session: MailSession, deadline: number) {
  if (imp.enumDone) return;
  const floor = ops.mailScopeFloor(imp.scope, imp.startedAt);
  let before = imp.enumBefore;
  let page = imp.enumPage;
  for (let i = 0; i < MAIL_ARCHIVE.listPages && Date.now() < deadline; i++) {
    if (floor && before <= floor) return ops.mailImportListed(imp, [], before.toISOString().slice(0, 7), { enumBefore: before, enumPage: null, enumDone: true });
    const start = monthStart(new Date(before.getTime() - 1));
    const from = floor && floor > start ? floor : start;
    const { ids, next } = await session.list(from, before, page);
    const month = from.toISOString().slice(0, 7);
    if (next) {
      await ops.mailImportListed(imp, ids, month, { enumBefore: before, enumPage: next, enumDone: false });
      page = next;
      continue;
    }
    // This month is listed. Everything ends at the floor; without one, where nothing older is left.
    const done = floor ? from <= floor : !(await session.anyBefore(from));
    await ops.mailImportListed(imp, ids, month, { enumBefore: from, enumPage: null, enumDone: done });
    if (done) return;
    before = from;
    page = null;
  }
}

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** Fetches what is listed, newest first, a batch at a time; each batch is written by one action. */
async function fetchQueued(ctx: ops.Ctx, imp: Import, box: typeof s.mailboxes.$inferSelect, session: MailSession, deadline: number, progress: { stored: number }) {
  while (Date.now() < deadline) {
    const usage = await ops.planUsage(imp.workspaceId);
    if (usage.storage.used >= usage.storage.limit) return full(imp);
    const batch = await ops.mailImportNext(imp.workspaceId, box.id);
    if (!batch.length) return;
    const stored: ops.MailStored[] = [];
    const outcomes: ops.MailOutcome[] = [];
    let stop: unknown = null;
    // After the provider slowed us down, one message at a time until a run goes through without a refusal.
    const parallel = imp.strikes ? 1 : MAIL_ARCHIVE.parallel;
    for (let i = 0; i < batch.length && !stop; i += parallel) {
      await Promise.all(
        batch.slice(i, i + parallel).map(async (q) => {
          try {
            const r = await session.fetchRaw(q.providerId);
            if (r.skip) return void outcomes.push({ queueId: q.id, state: "skipped" });
            if (!r.raw.byteLength) throw new Error("the provider returned an empty message");
            const sum = sha256(r.raw);
            await putObject(ops.mailStorageKey(ctx.workspaceId, sum), r.raw, "message/rfc822");
            // A message that cannot be read is still kept: the original is stored, only the index stays thin.
            const p = await parseMessage(r.raw).catch(() => null);
            stored.push({
              queueId: q.id, providerId: q.providerId, threadId: r.threadId, labels: r.labels, direction: r.direction,
              date: mailDate(new Date(), r.date, p?.date, p?.received), sha256: sum, size: r.raw.byteLength,
              messageId: p?.messageId ?? null, from: p?.from ?? "", to: p?.to ?? "", cc: p?.cc ?? "", subject: p?.subject ?? "", text: p?.text ?? "", bulk: p?.bulk ?? false,
              addresses: p?.addresses ?? [], attachments: (p?.attachments ?? []).map(({ name, mime, size }) => ({ name, mime, size })),
            });
          } catch (e) {
            if (e instanceof ProviderError && e.kind === "gone") outcomes.push({ queueId: q.id, state: "gone" });
            else if (e instanceof ProviderError && (e.kind === "throttled" || e.kind === "auth")) stop ??= e;
            else outcomes.push({ queueId: q.id, state: "failed", error: e instanceof Error ? e.message : String(e), attempts: q.attempts + 1 });
          }
        }),
      );
    }
    await ops.mailArchiveBatch(ctx, box.email, box.id, stored, outcomes);
    progress.stored += stored.length;
    if (stop) throw stop;
  }
}
