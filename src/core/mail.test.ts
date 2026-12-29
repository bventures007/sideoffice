import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { open, seal } from "@/lib/secretbox";
import { getDb, schema } from "@/db";
import { eq } from "drizzle-orm";
import { googleAuthUrl, inboxAddress } from "./mail";
import { mcpClient } from "./mcp";
import * as ops from "./ops";
import { CREDITS, PLANS, TRIAL } from "./plans";

let ws: string;
let calls: { url: string; method: string; body: string; auth: string | null }[] = [];
const b64 = (s: string) => Buffer.from(s).toString("base64url");

const gmailMessage = {
  id: "m1",
  threadId: "t1",
  snippet: "Wo bleibt mein Paket",
  labelIds: ["UNREAD", "INBOX"],
  payload: {
    headers: [{ name: "From", value: "Jonas <jonas@example.com>" }, { name: "To", value: "ops@shop.example" }, { name: "Subject", value: "Paket?" }, { name: "Date", value: "Wed, 25 Nov 2026 10:00:00 +0100" }, { name: "Message-ID", value: "<abc@mail>" }],
    mimeType: "multipart/mixed",
    parts: [
      { mimeType: "multipart/alternative", parts: [{ mimeType: "text/plain", body: { data: b64("Hallo, wo bleibt mein Paket? Grüße") } }, { mimeType: "text/html", body: { data: b64("<p>Hallo</p>") } }] },
      { mimeType: "application/pdf", filename: "rechnung.pdf", body: { size: 1234, attachmentId: "att1" } },
    ],
  },
};

let profileEmail = "Ops@Shop.Example";

beforeAll(async () => {
  Object.assign(process.env, { EMAIL_DOMAIN: "in.example.com", EMAIL_INBOUND_SECRET: "s", GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "csecret" });
  vi.stubGlobal("fetch", async (url: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    calls.push({ url, method: init.method ?? "GET", body: String(init.body ?? ""), auth: init.headers?.authorization ?? null });
    const json = (o: unknown) => new Response(JSON.stringify(o));
    if (url.includes("oauth2.googleapis.com/token")) return json(String(init.body).includes("authorization_code") ? { access_token: "at-first", refresh_token: "rt-secret" } : { access_token: "at-refreshed" });
    if (url.endsWith("/profile")) return json({ emailAddress: profileEmail });
    if (url.endsWith("/settings/sendAs")) return json({ sendAs: [{ sendAsEmail: "Ops@Shop.Example", isPrimary: true }, { sendAsEmail: "Arvid@Shop.Example", displayName: "Arvid Müller", verificationStatus: "accepted" }, { sendAsEmail: "pending@shop.example", verificationStatus: "pending" }] });
    if (url.includes("/messages/send")) return json({ id: "sent1", threadId: "t1" });
    if (url.includes("/messages/m1/attachments/att1")) return json({ data: b64("Lieferschein 88: 400 Stück KF-4") });
    if (url.includes("/messages?")) return json({ messages: [{ id: "m1" }] });
    if (url.includes("/messages/m1?format=raw")) return json({ raw: b64("From: Jonas <jonas@example.com>\r\nSubject: Paket?\r\n\r\nHallo") });
    if (url.includes("/messages/m1")) return json(gmailMessage);
    if (url.includes("/revoke")) return json({});
    if (url.startsWith("https://send.test/")) return String(init.body).includes("bounce@") ? new Response(JSON.stringify({ error: "recipient suppressed", code: "E_RECIPIENT_SUPPRESSED" }), { status: 502 }) : json({ messageId: "<cf1@in.example.com>" });
    return new Response("not found", { status: 404 });
  });
  process.env.FILES_DIR = (await import("node:fs")).mkdtempSync((await import("node:path")).join((await import("node:os")).tmpdir(), "cf-mail-"));
  ws = (await ops.ensureWorkspace({ id: "mail-user", name: "Erika" }, "de")).id;
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  calls = [];
});

const human = () => ({ workspaceId: ws, actor: "human:Erika", locale: "de" as const });

test("secrets are encrypted at rest and tampering is detected", () => {
  const sealed = seal("rt-secret");
  expect(sealed).not.toContain("rt-secret");
  expect(open(sealed)).toBe("rt-secret");
  expect(() => open(sealed.slice(0, -2) + "xx")).toThrow();
});

test("opening sealed secrets is cheap: the key is derived once, not per call", () => {
  // Every journal entry with sealed text opens a key of its own; deriving the box key per call cost seconds a page.
  const sealed = seal("x");
  open(sealed);
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) expect(open(sealed)).toBe("x");
  expect(performance.now() - t0).toBeLessThan(500);
});

test("each workspace has a stable address; forwarded mail lands in raw data, unknown addresses do not", async () => {
  const address = (await inboxAddress(ws))!;
  expect(address).toMatch(/^[a-z0-9]{10}@in\.example\.com$/);
  expect(await inboxAddress(ws)).toBe(address);
  const stored = await ops.emailInbound(`<${address.toUpperCase()}>`, { from: "kunde@example.com", subject: "Bestellung", text: "2x KF-4" });
  expect(stored).toMatchObject({ workspaceId: ws, source: "email", status: "pending" });
  expect(await ops.emailInbound("nobody@in.example.com", {})).toBeNull();
  expect(await ops.emailInbound(address.replace("in.example.com", "evil.example"), {})).toBeNull();
});

test("connecting a Google account stores the token encrypted and never exports it", async () => {
  expect(googleAuthUrl("https://app/cb", "st")).toContain("access_type=offline");
  const box = await ops.mailboxConnect(human(), "code123", "https://app/cb");
  expect(box.email).toBe("ops@shop.example");
  expect(box.sends).toBe(true); // connected under Connections: the co-founder's own mailbox, the one it writes from
  const [row] = await (await getDb()).select().from(schema.mailboxes);
  expect(row.refreshTokenEnc).not.toContain("rt-secret");
  expect(open(row.refreshTokenEnc)).toBe("rt-secret");
  expect(JSON.stringify(await ops.mailboxList(ws))).not.toContain("refresh");
  expect(JSON.stringify(await ops.exportWorkspace({ workspaceId: ws, actor: "human:Test" }))).not.toContain(row.refreshTokenEnc);
  expect((await ops.journalSearch(ws, { query: "Mail-Konto" }))[0].summary).toBe("Mail-Konto ops@shop.example verbunden");
});

test("the agent searches, reads and answers mail through MCP; read-only access cannot send", async () => {
  const connect = async (ctx: ops.Ctx) => {
    const c = (await mcpClient(ctx)).client;
    return async (name: string, args: Record<string, unknown> = {}) => {
      const r = (await c.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
      return { isError: Boolean(r.isError), text: r.content[0].text };
    };
  };
  const agent = await connect({ workspaceId: ws, actor: "agent:Grok", locale: "de" });

  const list = JSON.parse((await agent("mail_search", { query: "is:unread" })).text);
  expect(list.messages[0]).toMatchObject({ id: "m1", from: "Jonas <jonas@example.com>", subject: "Paket?", unread: true });
  expect(calls.find((c) => c.url.includes("/messages?"))!.auth).toBe("Bearer at-refreshed");
  expect(decodeURIComponent(calls.find((c) => c.url.includes("/messages?"))!.url)).toContain("q=is:unread");

  const mail = JSON.parse((await agent("mail_read", { id: "m1" })).text);
  expect(mail.text).toBe("Hallo, wo bleibt mein Paket? Grüße");

  // Reading it made it a source in the journal, once, with the original message kept as a file.
  await agent("mail_read", { id: "m1" });
  const sources = await ops.journalQuery(ws, { type: "source.received", refs: [{ kind: "source", key: "mailbox" }] });
  expect(sources).toHaveLength(1);
  expect(sources[0].refs).toEqual(expect.arrayContaining([{ kind: "mail", key: "m1" }, { kind: "thread", key: "t1" }, { kind: "email", key: expect.stringMatching(/^t_/) }]));
  // The sender's address is no readable key in the journal's index, and still finds the entry.
  expect(sources[0].refs.some((r) => r.key.includes("@"))).toBe(false);
  expect((await ops.journalQuery(ws, { refs: [{ kind: "email", key: "Jonas@Example.com" }] })).map((e) => e.id)).toContain(sources[0].id);
  const [stored] = await ops.rawByIds(ws, [sources[0].refs.find((r) => r.kind === "raw")!.key]);
  expect(stored).toMatchObject({ source: "mailbox", status: "processed" });
  const payload = stored.payload as { subject: string; text: string; originalFileId: string };
  expect(payload).toMatchObject({ subject: "Paket?", text: "Hallo, wo bleibt mein Paket? Grüße" });
  expect(Buffer.from((await ops.fileBytes(ws, payload.originalFileId)).bytes).toString()).toContain("Subject: Paket?");
  expect(await ops.journalQuery(ws, { type: "source.received", refs: [{ kind: "source", key: "mailbox" }] })).toHaveLength(1); // not again on the second read
  expect(mail.attachments).toEqual([{ filename: "rechnung.pdf", mimeType: "application/pdf", size: 1234, attachmentId: "att1" }]);
  const saved = JSON.parse((await agent("mail_attachment_save", { message_id: "m1", attachment_id: "att1", filename: "lieferschein.txt", mime: "text/plain", refs: [{ kind: "sku", key: "KF-4" }] })).text);
  expect(saved.text).toBe("Lieferschein 88: 400 Stück KF-4");
  expect((await ops.journalQuery(ws, { refs: [{ kind: "sku", key: "KF-4" }, { kind: "mail", key: "m1" }] }))[0].type).toBe("file.stored");

  calls = [];
  await agent("mail_send", { to: "jonas@example.com", subject: "Re: Paket? Grüße", body: "Hallo Jonas,\ndein Paket ist unterwegs.", reply_to: { threadId: mail.threadId, messageId: mail.messageId } });
  const sent = JSON.parse(calls.find((c) => c.url.includes("/messages/send"))!.body);
  const raw = Buffer.from(sent.raw, "base64url").toString();
  expect(sent.threadId).toBe("t1");
  expect(raw).toContain("To: jonas@example.com");
  expect(raw).toContain("In-Reply-To: <abc@mail>");
  expect(raw).toContain("Subject: =?UTF-8?B?"); // non-ASCII subject is encoded
  expect(Buffer.from(raw.split("\r\n\r\n")[1], "base64").toString()).toBe("Hallo Jonas,\ndein Paket ist unterwegs.");
  const logged = (await ops.journalSearch(ws, { query: "E-Mail gesendet" }))[0];
  // The entry's text names neither address nor subject; both are sealed in it and read back opened.
  expect(logged).toMatchObject({ actor: "agent:Grok", summary: "E-Mail gesendet", details: { to: "jonas@example.com", subject: "Re: Paket? Grüße" } });
  expect((logged.details as { body: string }).body).toContain("dein Paket ist unterwegs");

  // Header injection through the recipient is not possible.
  calls = [];
  await agent("mail_send", { to: "a@example.com\r\nBcc: evil@example.com", subject: "x", body: "y" });
  expect(Buffer.from(JSON.parse(calls.find((c) => c.url.includes("/messages/send"))!.body).raw, "base64url").toString()).not.toMatch(/\r\nBcc:/);

  // Outreach goes out under a person's alias of the mailbox, so it is counted and journalled like any mail.
  expect(JSON.parse((await agent("mail_accounts")).text)[0].sendsAs).toEqual(["ops@shop.example", "arvid@shop.example"]);
  calls = [];
  await agent("mail_send", { to: "partner@example.com", subject: "Hallo", body: "Kurz vorgestellt.", from: "arvid@shop.example" });
  const aliased = Buffer.from(JSON.parse(calls.find((c) => c.url.includes("/messages/send"))!.body).raw, "base64url").toString();
  expect(aliased).toMatch(/^From: =\?UTF-8\?B\?[^ ]+ <arvid@shop\.example>\r\n/);
  expect((await ops.journalQuery(ws, { type: "email.sent", limit: 1 }))[0].details).toMatchObject({ from: "arvid@shop.example", to: "partner@example.com" });
  const notAlias = await agent("mail_send", { to: "partner@example.com", subject: "x", body: "y", from: "pending@shop.example" });
  expect(notAlias).toMatchObject({ isError: true, text: expect.stringContaining("arvid@shop.example") });

  const reader = await connect({ workspaceId: ws, actor: "agent:Auditor", readOnly: true });
  expect((await reader("file_read", { id: saved.id })).isError).toBe(false);
  expect((await reader("mail_attachment_save", { message_id: "m1", attachment_id: "att1", filename: "x" })).isError).toBe(true);
  expect((await reader("mail_search")).isError).toBe(false);
  expect((await reader("mail_send", { to: "a@example.com", subject: "x", body: "y" })).isError).toBe(true);

  // Connected under Sources, a mailbox is an archive: read and searched, never sent from. Connected again under
  // Connections, it is the co-founder's own mailbox once more.
  await ops.mailboxConnect(human(), "code123", "https://app/cb", "archive");
  expect((await ops.mailboxList(ws))[0].sends).toBe(false);
  const notOwn = await agent("mail_send", { to: "a@example.com", subject: "x", body: "y" });
  expect(notOwn).toMatchObject({ isError: true, text: expect.stringContaining("no mailbox of your own") });
  expect(JSON.parse((await agent("mail_search", { query: "is:unread" })).text).messages).toHaveLength(1); // reading still works
  await ops.mailboxConnect(human(), "code123", "https://app/cb", "own");
  expect((await ops.mailboxList(ws))[0].sends).toBe(true);
  expect((await ops.journalQuery(ws, { type: "mailbox.connected", limit: 5 })).map((e) => (e.details as { as: string }).as).slice(0, 2)).toEqual(["own", "archive"]);

  const other = await ops.ensureWorkspace({ id: "mail-other" });
  const stranger = await connect({ workspaceId: other.id, actor: "agent:X" });
  const refused = await stranger("mail_search");
  expect(refused.isError).toBe(true);
  expect(refused.text).toContain("No mail account is connected");
});

test("connecting again renews the sign-in of the same mailbox, keeps its archive and lets a stuck import go on", async () => {
  const [box] = await ops.mailboxList(ws);
  await ops.mailImportStart(human(), box.id, "days30");
  const db = await getDb();
  const [imp] = await db.select().from(schema.mailImports).where(eq(schema.mailImports.mailboxId, box.id));
  await ops.mailImportMark(imp.id, { state: "reconnect", reason: "auth" });
  expect((await ops.mailImportsDue()).some((d) => d.id === imp.id)).toBe(false); // stuck: the tick leaves it alone

  // Another Google account is refused and changes nothing: no second mailbox, the import still waits.
  profileEmail = "someone@else.example";
  await expect(ops.mailboxReconnect(human(), box.id, "code123", "https://app/cb")).rejects.toThrow(/not ops@shop\.example/);
  profileEmail = "Ops@Shop.Example";
  expect(await ops.mailboxList(ws)).toHaveLength(1);
  expect((await db.select().from(schema.mailImports).where(eq(schema.mailImports.id, imp.id)))[0].state).toBe("reconnect");

  const done = await ops.mailboxReconnect(human(), box.id, "code123", "https://app/cb");
  expect(done).toMatchObject({ id: box.id, email: "ops@shop.example", importBefore: "reconnect", resumed: true });
  const after = await ops.mailboxList(ws);
  expect(after).toHaveLength(1);
  expect(after[0]).toMatchObject({ id: box.id, sends: box.sends }); // same mailbox, same role
  const [now] = await db.select().from(schema.mailImports).where(eq(schema.mailImports.id, imp.id));
  expect(now).toMatchObject({ state: "running", reason: null, scope: "days30" }); // the same import, where it stood
  expect((await ops.mailImportsDue()).some((d) => d.id === imp.id)).toBe(true);
  const [entry] = await ops.journalQuery(ws, { type: "mailbox.reconnected", limit: 1 });
  expect(entry.details).toMatchObject({ email: "ops@shop.example", importBefore: "reconnect", importNow: "running" });
  await expect(ops.mailboxReconnect(human(), "no-such-box", "code123", "https://app/cb")).rejects.toThrow(/not connected/);
  await db.delete(schema.mailImports).where(eq(schema.mailImports.id, imp.id));
});

test("disconnecting removes the account and withdraws access at Google", async () => {
  const [box] = await ops.mailboxList(ws);
  await ops.mailboxDisconnect(human(), box.id);
  expect(await ops.mailboxList(ws)).toHaveLength(0);
  expect(calls.some((c) => c.url.includes("/revoke?token=rt-secret"))).toBe(true);
});

test("without a mailbox of its own the co-founder sends from its address, and an answer finds the mail it answers", async () => {
  Object.assign(process.env, { EMAIL_SEND_URL: "https://send.test/", EMAIL_SEND_SECRET: "send-secret" });
  try {
    const c = (await mcpClient({ workspaceId: ws, actor: "agent:Grok", locale: "de" })).client;
    const agent = async (name: string, args: Record<string, unknown> = {}) => {
      const r = (await c.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
      return { isError: Boolean(r.isError), text: r.content[0].text, json: () => JSON.parse(r.content[0].text) };
    };
    const address = (await inboxAddress(ws))!;
    const [slug, domain] = address.split("@");
    expect((await agent("mail_accounts")).json()).toEqual([expect.objectContaining({ email: address, provider: "address", sends: true })]);

    const sent = (await agent("mail_send", { to: "kunde@example.com", subject: "Ihre Anfrage", body: "Wir melden uns morgen.", refs: [{ kind: "service_case", key: "C-1" }] })).json();
    expect(sent).toMatchObject({ account: address, id: expect.stringMatching(/^o[0-9a-f]{12}$/), threadId: expect.stringMatching(/^t_/), messageId: "<cf1@in.example.com>" });
    const call = calls.find((x) => x.url.startsWith("https://send.test/"))!;
    expect(call.auth).toBe("Bearer send-secret");
    const out = JSON.parse(call.body);
    expect(out).toMatchObject({ from: { email: address }, to: "kunde@example.com", subject: "Ihre Anfrage", text: "Wir melden uns morgen.", replyTo: `${slug}+${sent.id}@${domain}`, headers: {} });

    // The customer answers: it arrives at slug+<mail id>, joins the conversation and the case.
    const answer = await ops.emailInbound(`${slug}+${sent.id}@${domain}`, { from: "kunde@example.com", subject: "Re: Ihre Anfrage", text: "Danke!", messageId: "<r1@example.com>" });
    const item = (await agent("incoming_get", { id: answer!.id })).json();
    expect(item.conversation).toMatchObject({ threadId: sent.threadId, answers: { mail: sent.id, subject: "Ihre Anfrage" }, about: expect.arrayContaining([{ kind: "service_case", key: "C-1" }]) });
    expect((await ops.journalQuery(ws, { refs: [{ kind: "service_case", key: "C-1" }] })).map((e) => e.type)).toEqual(["source.received", "email.sent"]);
    expect((await ops.journalQuery(ws, { refs: [{ kind: "thread", key: sent.threadId }] })).map((e) => e.type)).toEqual(["source.received", "email.sent"]);

    // Answering it stays in the conversation and in the recipient's thread.
    calls = [];
    const again = (await agent("mail_send", { to: "kunde@example.com", subject: "Re: Ihre Anfrage", body: "Gern.", reply_to: { threadId: item.conversation.threadId, messageId: "<r1@example.com>" } })).json();
    expect(again.threadId).toBe(sent.threadId);
    expect(JSON.parse(calls.find((x) => x.url.startsWith("https://send.test/"))!.body).headers).toEqual({ "In-Reply-To": "<r1@example.com>", References: "<r1@example.com>" });

    // A new mail, or a tag nobody sent, begins a conversation of its own.
    const fresh = await ops.emailInbound(`${slug}+o000000000000@${domain}`, { from: "neu@example.com", subject: "Frage", text: "?" });
    const freshItem = (await agent("incoming_get", { id: fresh!.id })).json();
    expect(freshItem.conversation.threadId).toMatch(/^t_/);
    expect(freshItem.conversation.answers).toBeUndefined();

    // What the provider refuses is said, and nothing is journalled as sent.
    const before = (await ops.journalQuery(ws, { type: "email.sent" })).length;
    const refused = await agent("mail_send", { to: "bounce@example.com", subject: "x", body: "y" });
    expect(refused).toMatchObject({ isError: true, text: expect.stringContaining("E_RECIPIENT_SUPPRESSED") });
    expect(await ops.journalQuery(ws, { type: "email.sent" })).toHaveLength(before);
  } finally {
    delete process.env.EMAIL_SEND_URL;
    delete process.env.EMAIL_SEND_SECRET;
  }
});

test("mail from the address counts against the package, credits pay beyond it, answers are free, and a day has a ceiling", async () => {
  Object.assign(process.env, { EMAIL_SEND_URL: "https://send.test/", EMAIL_SEND_SECRET: "send-secret" });
  const saved = { mails: PLANS.map((p) => p.addressMails), credits: PLANS.map((p) => p.credits), trial: TRIAL.credits, per: CREDITS.mailsPerCredit, day: ops.MAIL_ADDRESS.perDay };
  const day = ops.MAIL_ADDRESS as { perDay: number };
  try {
    const c = (await mcpClient({ workspaceId: ws, actor: "agent:Grok", locale: "de" })).client;
    const send = async (args: Record<string, unknown>) => {
      const r = (await c.callTool({ name: "mail_send", arguments: { subject: "Hallo", body: "Text", ...args } })) as { isError?: boolean; content: { text: string }[] };
      return { isError: Boolean(r.isError), text: r.content[0].text };
    };
    const usage = () => ops.planUsage(ws);
    const base = (await usage()).addressMail.used;
    for (const p of PLANS) p.addressMails = base + 1;
    CREDITS.mailsPerCredit = 2;
    const left = (await usage()).credits.left;

    // Within the package: counted, no credit.
    expect(await send({ to: "a@example.com" })).toMatchObject({ isError: false });
    expect((await usage()).addressMail).toEqual({ used: base + 1, limit: base + 1 });
    expect((await usage()).credits.left).toBe(left);
    // The first beyond it pays for itself and the next one.
    expect(await send({ to: "b@example.com" })).toMatchObject({ isError: false });
    expect((await usage()).credits.left).toBe(left - 1);
    expect((await ops.journalQuery(ws, { type: "credit.used", refs: [{ kind: "credit", key: "address_mail" }] }))).toHaveLength(1);
    expect(await send({ to: "c@example.com" })).toMatchObject({ isError: false });
    expect((await usage()).credits.left).toBe(left - 1);

    // An answer to mail that came in neither counts nor pays.
    const address = (await inboxAddress(ws))!;
    const came = await ops.emailInbound(address, { from: "d@example.com", subject: "Frage", text: "?" });
    const threadId = (await ops.rawConversation(ws, came!.id))!.threadId;
    expect(await send({ to: "d@example.com", reply_to: { threadId } })).toMatchObject({ isError: false });
    expect((await usage()).addressMail.used).toBe(base + 3);

    // With no credit left the next lot is refused before anything goes out; answers still go.
    for (const p of PLANS) p.credits = 0;
    TRIAL.credits = 0;
    await ops.creditSpend({ workspaceId: ws, actor: "system", locale: "de" }, "address_mail", (await usage()).credits.left).catch(() => undefined);
    calls = [];
    const refused = await send({ to: "e@example.com" });
    expect(refused).toMatchObject({ isError: true, text: expect.stringContaining("no credit is left") });
    expect(calls.some((x) => x.url.startsWith("https://send.test/"))).toBe(false);
    expect(await send({ to: "d@example.com", reply_to: { threadId } })).toMatchObject({ isError: false });

    // The shared domain's ceiling holds for answers too.
    day.perDay = 1;
    expect(await send({ to: "d@example.com", reply_to: { threadId } })).toMatchObject({ isError: true, text: expect.stringContaining("in 24 hours") });
  } finally {
    PLANS.forEach((p, i) => ((p.addressMails = saved.mails[i]), (p.credits = saved.credits[i])));
    TRIAL.credits = saved.trial;
    CREDITS.mailsPerCredit = saved.per;
    day.perDay = saved.day;
    delete process.env.EMAIL_SEND_URL;
    delete process.env.EMAIL_SEND_SECRET;
  }
});
