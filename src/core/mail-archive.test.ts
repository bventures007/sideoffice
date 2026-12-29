import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getObject, putObject } from "@/lib/storage";
import { mailTick } from "./mail-archive";
import { mcpClient } from "./mcp";
import * as ops from "./ops";

/**
 * A mailbox's past taken over into the archive by the tick, against a Gmail that answers like the real one:
 * listing by period, the original per message, live changes by history id, and refusals now and then.
 */
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
type Fake = { id: string; threadId: string; labels: string[]; date: Date; raw: string; status?: number[] };
const box: Fake[] = [];
let history = 100;
const added: { id: string; history: number; labels: string[] }[] = [];
let calls: string[] = [];

const eml = (o: { from: string; to: string; subject: string; date: Date; body: string; headers?: string[] }) =>
  [`From: ${o.from}`, `To: ${o.to}`, `Subject: ${o.subject}`, `Date: ${o.date.toUTCString()}`, `Message-ID: <${o.subject.replace(/\W/g, "")}@mail>`, ...(o.headers ?? []), "Content-Type: text/plain; charset=utf-8", "", o.body].join("\r\n");
const put = (f: Omit<Fake, "raw"> & { mail: Parameters<typeof eml>[0] }, live = false) => {
  box.push({ ...f, raw: eml(f.mail) });
  if (live) added.push({ id: f.id, history: ++history, labels: f.labels });
};

beforeAll(async () => {
  Object.assign(process.env, { GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "csecret" });
  process.env.FILES_DIR = (await import("node:fs")).mkdtempSync((await import("node:path")).join((await import("node:os")).tmpdir(), "cf-archive-"));
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
  vi.stubGlobal("fetch", async (url: string, init: { body?: unknown } = {}) => {
    calls.push(url);
    if (url.includes("oauth2.googleapis.com/token")) return json(String(init.body).includes("authorization_code") ? { access_token: "at", refresh_token: "rt" } : { access_token: "at2" });
    if (url.endsWith("/profile")) return json({ emailAddress: "camper@example.com", historyId: String(history), messagesTotal: 40 });
    const u = new URL(url);
    if (u.pathname.endsWith("/messages")) {
      const q = u.searchParams.get("q") ?? "";
      const after = Number(/after:(\d+)/.exec(q)?.[1] ?? 0) * 1000;
      const before = Number(/before:(\d+)/.exec(q)?.[1] ?? Infinity) * 1000;
      const hits = box.filter((m) => !m.labels.includes("DRAFT") && m.date.getTime() >= after && m.date.getTime() < before).sort((a, b) => b.date.getTime() - a.date.getTime());
      return json({ messages: hits.slice(0, Number(u.searchParams.get("maxResults") ?? 500)).map((m) => ({ id: m.id, threadId: m.threadId })) });
    }
    if (u.pathname.endsWith("/history")) {
      const from = Number(u.searchParams.get("startHistoryId"));
      return json({ history: added.filter((a) => a.history > from).map((a) => ({ messagesAdded: [{ message: { id: a.id, labelIds: a.labels } }] })), historyId: String(history) });
    }
    const id = /\/messages\/([^/?]+)$/.exec(u.pathname)?.[1];
    const m = box.find((b) => b.id === id);
    if (!m) return json({ error: "not found" }, 404);
    const status = m.status?.shift();
    if (status) return json({ error: { message: "rateLimitExceeded" } }, status);
    return json({ id: m.id, threadId: m.threadId, labelIds: m.labels, internalDate: String(m.date.getTime()), raw: Buffer.from(m.raw).toString("base64url") });
  });

  // A conversation this week: a customer asks, we answer.
  put({ id: "a1", threadId: "t-werkstatt", labels: ["INBOX"], date: ago(2), mail: { from: "Werkstatt Huber <info@werkstatt-huber.de>", to: "camper@example.com", subject: "Kostenvoranschlag Getriebe", date: ago(2), body: "Das Getriebe kostet 1.840 Euro." } });
  put({ id: "a2", threadId: "t-werkstatt", labels: ["SENT"], date: ago(1), mail: { from: "camper@example.com", to: "info@werkstatt-huber.de", subject: "Re: Kostenvoranschlag Getriebe", date: ago(1), body: "Einverstanden, bitte machen." } });
  // Older: a quote, a newsletter, one deleted meanwhile, one Google refuses twice, one that is broken, and one from last year.
  put({ id: "b1", threadId: "t-zulassung", labels: ["INBOX"], date: ago(40), mail: { from: "zulassung@landkreis.de", to: "camper@example.com", subject: "Zulassung Wohnmobil", date: ago(40), body: "Die Zulassung ist bereit." } });
  put({ id: "b2", threadId: "t-news", labels: ["INBOX"], date: ago(45), mail: { from: "news@camping-shop.de", to: "camper@example.com", subject: "Angebote der Woche", date: ago(45), body: "Markisen im Angebot.", headers: ["List-Unsubscribe: <mailto:off@camping-shop.de>"] } });
  put({ id: "b3", threadId: "t-x", labels: ["INBOX"], date: ago(50), status: [404], mail: { from: "x@example.com", to: "camper@example.com", subject: "Gone", date: ago(50), body: "-" } });
  put({ id: "b4", threadId: "t-ins", labels: ["INBOX"], date: ago(60), status: [429, 429], mail: { from: "service@versicherung.de", to: "camper@example.com", subject: "Versicherungsschein", date: ago(60), body: "Ihr Versicherungsschein." } });
  put({ id: "b5", threadId: "t-bad", labels: ["INBOX"], date: ago(70), status: [400], mail: { from: "y@example.com", to: "camper@example.com", subject: "Kaputt", date: ago(70), body: "-" } });
  put({ id: "c1", threadId: "t-kauf", labels: ["INBOX"], date: ago(400), mail: { from: "Händler Maier <verkauf@maier-mobile.de>", to: "camper@example.com", subject: "Kaufvertrag Wohnmobil", date: ago(400), body: "Anbei der Kaufvertrag." } });
});
afterAll(() => vi.unstubAllGlobals());

test("a mailbox's past is taken over in the background, sealed in the journal, searchable in both directions, and kept in step", async () => {
  const ws = (await ops.ensureWorkspace({ id: "archive-user", name: "Ben" }, "de")).id;
  const human: ops.Ctx = { workspaceId: ws, actor: "human:Ben", locale: "de" };
  const mailbox = await ops.mailboxConnect(human, "code", "https://app/cb");
  const db = await getDb();
  const status = async () => (await ops.mailImportStatus(ws))[0];

  // The human chooses the last 30 days; the live cursor is taken at once.
  await ops.mailImportStart(human, mailbox.id, "days30");
  expect((await ops.journalQuery(ws, { type: "mailbox.import_started" }))[0]).toMatchObject({ summary: "Archiv von camper@example.com gestartet: die letzten 30 Tage und ab jetzt" });
  expect((await db.select().from(schema.mailboxes))[0].liveCursor).toBe("100");
  await expect(ops.mailImportWiden(human, mailbox.id, "none")).rejects.toThrow("never narrowed");
  // Before the first listing nothing is known yet: it says it is counting, never "0 of 0".
  expect(await status()).toMatchObject({ phase: "counting", finishedAt: null });

  // One tick lists the window and fetches what is in it.
  await mailTick();
  let st = await status();
  expect(st).toMatchObject({ scope: "days30", state: "running", listing: false, complete: true, counts: { total: 2, done: 2, waiting: 0 } });
  expect(st.searchableFrom!.getTime()).toBeLessThanOrEqual(ago(29).getTime());
  const rows = await db.select().from(schema.mailMessages).where(eq(schema.mailMessages.workspaceId, ws));
  expect(rows.map((r) => [r.providerId, r.direction]).sort()).toEqual([["a1", "in"], ["a2", "out"]]);
  // The original is in storage under its checksum, unchanged.
  expect(Buffer.from(await getObject(rows[0].storageKey)).toString()).toContain("Kostenvoranschlag Getriebe");
  // One sealed batch in the journal, not an entry per message.
  const batches = await ops.journalQuery(ws, { type: "mailbox.archived" });
  expect(batches).toHaveLength(1);
  expect(batches[0].details).toMatchObject({ account: "camper@example.com", count: 2, messages: expect.arrayContaining(["a1", "a2"]) });

  // All mail with the workshop, asked and answered, by its address and by its domain.
  const byAddress = await ops.mailArchiveSearch(ws, { address: "info@werkstatt-huber.de" });
  expect(byAddress.messages.map((m) => [m.id, m.direction])).toEqual([["a2", "out"], ["a1", "in"]]);
  expect(byAddress.archive[0]).toMatchObject({ account: "camper@example.com", complete: true });
  expect((await ops.mailSearch(ws, { domain: "werkstatt-huber.de", direction: "out" })).messages.map((m) => m.id)).toEqual(["a2"]);
  expect((await ops.mailSearch(ws, { query: "Getriebe" })).messages).toHaveLength(2);

  // Everything: the rest is listed month by month back to the mailbox's beginning.
  await ops.mailImportStart(human, mailbox.id, "all");
  expect((await ops.journalQuery(ws, { type: "mailbox.import_widened" }))[0].details).toMatchObject({ scope: "all", before: "days30" });
  await mailTick();
  st = await status();
  // Google slowed us down: the whole import waits, with the reason and when it goes on.
  expect(st).toMatchObject({ state: "waiting", reason: "throttled" });
  // While listing, the mailbox's own count is the whole, so the share does not jump back and the date can be estimated.
  expect(st).toMatchObject({ listing: true, whole: 40 });
  expect(st.pct).toBeLessThan(25);
  expect(st.doneAt!.getTime()).toBeGreaterThan(Date.now());
  expect(st.resumeAt!.getTime()).toBeGreaterThan(Date.now());
  await mailTick(); // too early: nothing happens
  expect((await status()).state).toBe("waiting");
  const [imp] = await db.select().from(schema.mailImports);
  const due = async () => {
    await db.update(schema.mailImports).set({ resumeAt: new Date(Date.now() - 1) }).where(eq(schema.mailImports.id, imp.id));
    await db.update(schema.mailImportQueue).set({ nextTry: null }).where(eq(schema.mailImportQueue.workspaceId, ws));
  };
  for (let i = 0; i < 3 && (await status()).counts.waiting + Number((await status()).listing) > 0; i++) {
    await due();
    await mailTick();
  }
  st = await status();
  // The deleted one is counted as gone; the broken one waits for its next try; the rest is in.
  expect(st.listing).toBe(false);
  expect(st.counts).toMatchObject({ total: 8, gone: 1, waiting: 0, failed: 0 });
  expect(st).toMatchObject({ whole: 8, pct: 100, doneAt: null });
  expect(st.years.map((y) => y.year)).toEqual([...new Set([ago(1), ago(400)].map((d) => String(d.getUTCFullYear())))].sort().reverse());
  const broken = (await db.select().from(schema.mailImportQueue).where(and(eq(schema.mailImportQueue.workspaceId, ws), eq(schema.mailImportQueue.providerId, "b5"))))[0];
  expect(broken).toMatchObject({ state: "done" }); // a 400 once, then fetched on the next try
  expect(st.complete).toBe(true);
  // Finished reads as done with the moment it finished, though the import keeps running for new mail.
  expect(st).toMatchObject({ phase: "done", state: "running" });
  expect(st.finishedAt).toBeInstanceOf(Date);
  expect(st.searchableFrom).toBeNull();

  // A newsletter is in the archive but left out of searches unless asked for.
  expect((await ops.mailSearch(ws, { query: "Markisen" })).messages).toHaveLength(0);
  expect((await ops.mailSearch(ws, { query: "Markisen", bulk: true })).messages.map((m) => m.id)).toEqual(["b2"]);
  expect((await ops.mailSearch(ws, { query: "Kaufvertrag" })).messages[0]).toMatchObject({ id: "c1", from: "Händler Maier <verkauf@maier-mobile.de>" });

  // Live: what arrives or is sent later comes in with the next tick; a draft does not.
  put({ id: "d1", threadId: "t-werkstatt", labels: ["INBOX"], date: new Date(), mail: { from: "info@werkstatt-huber.de", to: "camper@example.com", subject: "Re: Kostenvoranschlag Getriebe", date: new Date(), body: "Fertig, Abholung Freitag." } }, true);
  put({ id: "d2", threadId: "t-draft", labels: ["DRAFT"], date: new Date(), mail: { from: "camper@example.com", to: "x@example.com", subject: "Entwurf", date: new Date(), body: "-" } }, true);
  await mailTick();
  const thread = await ops.mailThread(ws, "t-werkstatt");
  expect(thread.messages.map((m) => [m.id, m.direction])).toEqual([["a1", "in"], ["a2", "out"], ["d1", "in"]]);
  expect((await db.select().from(schema.mailMessages).where(eq(schema.mailMessages.providerId, "d2")))).toHaveLength(0);

  // The agent reads from the archive: nothing is fetched again, and the message becomes a source on first read.
  const agent = (await mcpClient({ workspaceId: ws, actor: "agent:Claude", locale: "de" })).client;
  const call = async (name: string, args: Record<string, unknown> = {}) => JSON.parse(((await agent.callTool({ name, arguments: args })) as { content: { text: string }[] }).content[0].text);
  calls = [];
  const read = await call("mail_read", { id: "c1" });
  expect(read).toMatchObject({ subject: "Kaufvertrag Wohnmobil", direction: "in" });
  expect(read.text).toContain("Anbei der Kaufvertrag.");
  expect(calls.filter((c) => c.includes("/messages/c1"))).toEqual([]);
  expect(await ops.journalQuery(ws, { type: "source.received", refs: [{ kind: "mail", key: "c1" }] })).toHaveLength(1);
  expect((await call("mail_thread", { thread: "t-werkstatt" })).messages).toHaveLength(3);
  expect((await call("mail_import_status"))[0]).toMatchObject({ account: "camper@example.com", complete: true });
  expect((await call("mail_search", { address: "verkauf@maier-mobile.de" })).messages[0].id).toBe("c1");


  // The journal can prove the archive; a changed original is found.
  expect(await ops.mailVerify(ws, { sample: 100 })).toMatchObject({ intact: true, messages: 8 });
  const [c1] = await db.select().from(schema.mailMessages).where(eq(schema.mailMessages.providerId, "c1"));
  await putObject(c1.storageKey, new TextEncoder().encode("forged"), "message/rfc822");
  expect((await ops.mailVerify(ws, { sample: 100 })).broken).toEqual([{ account: "camper@example.com", providerId: "c1", problem: "changed" }]);

  // A message that keeps failing is given up after its tries, shown, and tried again on the human's word.
  put({ id: "e1", threadId: "t-e", labels: ["INBOX"], date: new Date(), status: [400, 400, 400, 400, 400], mail: { from: "z@example.com", to: "camper@example.com", subject: "Nie", date: new Date(), body: "-" } }, true);
  for (let i = 0; i < 5; i++) {
    await due();
    await mailTick();
  }
  expect((await status()).counts.failed).toBe(1);
  expect((await ops.mailImportRetry(human, mailbox.id)).retried).toBe(1);
  await due();
  await mailTick();
  expect((await status()).counts).toMatchObject({ failed: 0, waiting: 0 });

  // The operator's look: complete and well, with counts and never an address.
  const well = (await ops.mailHealth()).imports.find((r) => r.workspaceId === ws)!;
  expect(well).toMatchObject({ verdict: "done", counts: { failed: 0, waiting: 0 } });
  expect(JSON.stringify(well)).not.toContain("camper@example.com");

  // Paused, the tick leaves it alone; the archive counts against the package's storage.
  await ops.mailImportPause(human, mailbox.id, true);
  expect((await ops.mailImportsDue()).map((d) => d.workspaceId)).not.toContain(ws);
  // Files and each mailbox's archive count together, and are shown apart.
  const storage = (await ops.planUsage(ws)).storage;
  expect(storage.parts.mail).toEqual([{ account: "camper@example.com", bytes: expect.any(Number) }]);
  expect(storage.used).toBe(storage.parts.files + storage.parts.mail[0].bytes);
  expect(storage.parts.mail[0].bytes).toBeGreaterThan(0);
  await ops.mailImportPause(human, mailbox.id, false);

  // The mail archive reads the archive: by person, words, period, attachments; a conversation with what the journal holds.
  const byWho = await ops.mailAppList(ws, { who: "werkstatt-huber.de" });
  expect(byWho.messages.map((m) => m.direction).sort()).toEqual(["in", "in", "out"]);
  // Each says whether the conversation went on: newest first, the last mail in waits for an answer, the one before was answered.
  expect(byWho.messages.map((m) => [m.direction, m.direction === "in" ? m.answered : m.replied])).toEqual([["in", false], ["out", true], ["in", true]]);
  expect((await ops.mailAppList(ws, { who: "werkstatt-huber.de", unanswered: true })).messages.map((m) => m.id)).toEqual([byWho.messages[0].id]);
  expect((await ops.mailAppList(ws, { who: "Huber" })).messages.length).toBeGreaterThan(0);
  expect((await ops.mailAppList(ws, { q: "Getriebe", after: ago(3).toISOString().slice(0, 10) })).messages.length).toBe(3);
  expect((await ops.mailAppList(ws, { q: "Getriebe", before: ago(30).toISOString().slice(0, 10) })).messages).toEqual([]);
  expect((await ops.mailAppList(ws, { attachments: true })).messages.every((m) => m.attachments.length > 0)).toBe(true);
  const conversation = await ops.mailAppThread(ws, byWho.messages[0].id);
  expect(conversation?.messages.map((m) => m.direction)).toEqual(["in", "out", "in"]);
  expect(conversation?.journal).toEqual([]);
  const sale = (await ops.mailAppList(ws, { who: "verkauf@maier-mobile.de" })).messages[0];
  expect((await ops.mailAppThread(ws, sale.id))?.journal.map((e) => e.type)).toContain("source.received");
  expect(await ops.mailAppThread(ws, "not-a-message")).toBeNull();
  const other = (await ops.ensureWorkspace({ id: "archive-other", name: "Eva" }, "de")).id;
  expect(await ops.mailAppThread(other, byWho.messages[0].id)).toBeNull();
  expect((await ops.mailAppContacts(ws)).find((c) => c.address === "info@werkstatt-huber.de")).toMatchObject({ messages: 3, sent: 1 });

  // The attachment pass reads attachments out of our own originals, never asking Google again: documents with
  // their text for search, a logo in the signature left out, one journal entry per batch, downloads cut from the original.
  const multipart = [
    "From: Buchhaltung Huber <rechnung@werkstatt-huber.de>", "To: camper@example.com", "Subject: Ihre Rechnung", `Date: ${new Date().toUTCString()}`, "Message-ID: <rechnung@mail>",
    'Content-Type: multipart/mixed; boundary="b1"', "", "--b1", "Content-Type: text/plain; charset=utf-8", "", "Anbei die Rechnung.",
    "--b1", 'Content-Type: text/plain; charset=utf-8; name="RE-2026-118.txt"', 'Content-Disposition: attachment; filename="RE-2026-118.txt"', "", "Rechnung RE-2026-118 Getriebeinstandsetzung 1840 EUR Zahlungsziel 14 Tage\u0000",
    "--b1", 'Content-Type: image/png; name="logo.png"', "Content-Disposition: inline", "Content-Transfer-Encoding: base64", "", Buffer.from("not really a png").toString("base64"),
    "--b1--", "",
  ].join("\r\n");
  box.push({ id: "f1", threadId: "t-rechnung", labels: ["INBOX"], date: new Date(), raw: multipart });
  added.push({ id: "f1", history: ++history, labels: ["INBOX"] });
  calls = [];
  await mailTick();
  await mailTick();
  expect(calls.filter((c) => c.includes("/messages/f1")).length).toBe(1);
  const [invoice] = await db.select().from(schema.mailMessages).where(eq(schema.mailMessages.providerId, "f1"));
  expect(invoice.attachmentsState).toBe("done");
  const files = await db.select().from(schema.mailAttachments).where(eq(schema.mailAttachments.messageId, invoice.id));
  expect(files.map((a) => [a.name, a.position])).toEqual([["RE-2026-118.txt", 0]]);
  expect(files[0].text).toContain("Getriebeinstandsetzung");
  expect((await ops.mailAppList(ws, { q: "Getriebeinstandsetzung" })).messages.map((m) => m.id)).toEqual([invoice.id]);
  expect((await ops.mailArchiveSearch(ws, { query: "Getriebeinstandsetzung" })).messages.map((m) => m.id)).toEqual(["f1"]);
  expect((await ops.journalQuery(ws, { type: "mailbox.attachments_read" })).length).toBeGreaterThan(0);
  const download = await ops.mailAttachmentBytes(ws, invoice.id, 0);
  expect(new TextDecoder().decode(download.bytes)).toContain("RE-2026-118");
  await expect(ops.mailAttachmentBytes(other, invoice.id, 0)).rejects.toThrow("No such attachment");
  expect((await ops.mailAppThread(ws, invoice.id))?.messages[0].attachments).toEqual([{ position: 0, name: "RE-2026-118.txt", size: expect.any(Number), text: true }]);
  const progress = (await status()).attachments;
  expect(progress.read + progress.failed).toBe(progress.messages);
  const live = await status();
  expect(live.messages).toBeGreaterThan(8);
  expect(live.newest).toBeInstanceOf(Date);
  expect(live.checkedAt).toBeInstanceOf(Date);
  expect(await ops.mailAttachmentsDue()).not.toContainEqual(expect.objectContaining({ workspaceId: ws }));

  // A broken Date line ("2611"), which Gmail echoes as its own date: the message is filed under the Received line.
  const arrived = ago(3);
  const future = new Date(Date.UTC(2611, 8, 25, 10));
  box.push({ id: "g1", threadId: "t-google", labels: ["INBOX"], date: future, raw: [`Received: by 2002:a05:6000:1 with SMTP id x; ${arrived.toUTCString()}`, ...eml({ from: "Google <no-reply@accounts.google.com>", to: "camper@example.com", subject: "Zugriffsrechte laufen ab", date: future, body: "-" }).split("\r\n")].join("\r\n") });
  added.push({ id: "g1", history: ++history, labels: ["INBOX"] });
  await mailTick();
  const [google] = await db.select().from(schema.mailMessages).where(eq(schema.mailMessages.providerId, "g1"));
  expect(Math.abs(google.date.getTime() - arrived.getTime())).toBeLessThan(1000);
  // One archived before this rule, under the broken date: the tick reads it again from the original and journals before and after.
  await db.update(schema.mailMessages).set({ date: future }).where(eq(schema.mailMessages.id, invoice.id));
  expect(await ops.mailDatesDue()).toContainEqual({ workspaceId: ws, account: "camper@example.com" });
  await mailTick();
  const [fixed] = await db.select().from(schema.mailMessages).where(eq(schema.mailMessages.id, invoice.id));
  expect(fixed.date.getTime()).toBeLessThanOrEqual(fixed.archivedAt.getTime());
  expect(fixed.date.getUTCFullYear()).toBe(new Date().getUTCFullYear());
  const [corrected] = await ops.journalQuery(ws, { type: "mailbox.dates_corrected" });
  expect(corrected.details).toMatchObject({ account: "camper@example.com", changes: [{ messageId: invoice.id, before: future.toISOString() }] });
  expect(await ops.mailDatesDue()).not.toContainEqual(expect.objectContaining({ workspaceId: ws }));

  // New mail is what arrived in its own mailbox since it was connected, not the past taken over (c1 was read above
  // and handed back its source). Read in full, a new mail hands back its source and is no longer new; a second read
  // hands back the same source.
  expect(read.rawItemId).toEqual(expect.any(String));
  const fresh = (await ops.mailNew(ws)).messages.map((m) => m.id);
  expect(fresh).toContain("d1");
  expect(fresh.filter((id) => ["a1", "b1", "b2", "c1"].includes(id))).toEqual([]);
  expect((await call("briefing", { part: "mail" })).newMail).toContainEqual(expect.objectContaining({ id: "d1", threadId: "t-werkstatt", attachments: 0, skills: [] }));
  for (const id of fresh) await call("mail_read", { id });
  expect((await call("mail_read", { id: "d1" })).rawItemId).toBe((await ops.journalQuery(ws, { type: "source.received", refs: [{ kind: "mail", key: "d1" }] }))[0].refs.find((r) => r.kind === "raw")?.key);
  expect(await ops.mailNew(ws)).toEqual({ count: 0, messages: [] });
  expect((await call("briefing", { part: "mail" })).newMail).toBeUndefined();

  // Disconnecting ends taking over; what was taken over stays the company's memory.
  await ops.mailboxDisconnect(human, mailbox.id);
  expect(await ops.mailImportStatus(ws)).toEqual([]);
  expect((await ops.mailArchiveSearch(ws, { query: "Getriebe" })).messages.length).toBeGreaterThan(0);
  expect((await ops.journalVerify(ws)).intact).toBe(true);
});

test("a revoked access asks the human to connect again instead of failing over and over", async () => {
  const ws = (await ops.ensureWorkspace({ id: "archive-revoked", name: "Eva" }, "en")).id;
  const human: ops.Ctx = { workspaceId: ws, actor: "human:Eva", locale: "en" };
  const mailbox = await ops.mailboxConnect(human, "code", "https://app/cb");
  await ops.mailImportStart(human, mailbox.id, "days30");
  const real = globalThis.fetch;
  const told: string[] = [];
  Object.assign(process.env, { NOTIFY_URL: "https://notify.test/send", NOTIFY_SECRET: "n".repeat(24) });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.startsWith("https://notify.test")) return told.push(String(init?.body)), new Response("ok");
    return url.includes("oauth2.googleapis.com/token") ? new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }) : real(url, init);
  });
  try {
    await mailTick();
    await mailTick(); // still waiting for the human: the operator is not told twice
    await vi.waitFor(() => expect(told).toHaveLength(1));
  } finally {
    vi.stubGlobal("fetch", real);
    delete process.env.NOTIFY_URL;
  }
  expect((await ops.mailImportStatus(ws))[0]).toMatchObject({ state: "reconnect", reason: "auth" });
  expect((await ops.mailImportsDue()).map((d) => d.workspaceId)).not.toContain(ws);
  // The operator heard of it, by the workspace's id and never the mailbox's address, and sees it first.
  expect(told[0]).toContain(ws);
  expect(told[0]).not.toContain("@");
  let health = await ops.mailHealth();
  expect(health.imports.find((r) => r.workspaceId === ws)).toMatchObject({ verdict: "needs_human" });

  // An import that should be running but was not worked on for an hour: stuck, and the tick is silent.
  const hourAgo = new Date(Date.now() - 3_600_000);
  const db = await getDb();
  await db.update(schema.mailImports).set({ state: "running", reason: null, startedAt: hourAgo, updatedAt: hourAgo }).where(eq(schema.mailImports.workspaceId, ws));
  health = await ops.mailHealth();
  expect(health.imports.find((r) => r.workspaceId === ws)).toMatchObject({ verdict: "stalled" });
  expect(health.imports[0].workspaceId).toBe(ws);
  expect(health.tickSilent).toBe(true);
});
