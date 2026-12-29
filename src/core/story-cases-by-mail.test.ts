import type { Client } from "@modelcontextprotocol/client";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { mailTick } from "./mail-archive";
import { mcpClient } from "./mcp";
import * as ops from "./ops";
import { localDate, zonedToUtc } from "./schedule";

/**
 * The reference story of cases by mail, played through the platform the way the co-founder plays it:
 * a tenant reports a shower that does not drain, by mail to the co-founder's own mailbox, and the case runs until
 * the craftsman's invoice is filed. Every step goes through the MCP tools an agent is offered, against a Gmail that
 * answers like the real one. What the agent thinks (which unit, which craftsman, whether it is complete) is written
 * here as plain decisions; what the platform does (store, list, enforce, journal) is what is tested.
 *
 * The steps marked [A1]–[A6] were `test.fails` until that item of the plan was built. A step for something not
 * built yet is added as `test.fails` with its item; once built, it fails as "expected to fail but passed": turn it
 * into a plain `test`.
 */

// ---------- A Gmail that answers like the real one ----------

const MAILBOX = "schaden@hv-krueger.example";
const TENANT = "a.yilmaz@example.com";
const PLUMBER = "auftrag@sanitaer-moeller.example";
const PLUMBER_2 = "info@sanitaer-kaya.example";
const OWNER = "brandt@example.com";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";

type Fake = { id: string; threadId: string; labels: string[]; date: Date; raw: string };
const box: Fake[] = [];
const added: { id: string; history: number; labels: string[] }[] = [];
const sent: { raw: string; threadId?: string }[] = [];
let history = 500;

const eml = (o: { from: string; to: string; subject: string; body: string; attach?: { name: string; mime: string; base64: string } }) => {
  const head = [`From: ${o.from}`, `To: ${o.to}`, `Subject: ${o.subject}`, `Date: ${new Date().toUTCString()}`, `Message-ID: <${Math.random().toString(36).slice(2)}@mail>`];
  if (!o.attach) return [...head, "Content-Type: text/plain; charset=utf-8", "", o.body].join("\r\n");
  return [
    ...head,
    'Content-Type: multipart/mixed; boundary="b1"',
    "",
    "--b1",
    "Content-Type: text/plain; charset=utf-8",
    "",
    o.body,
    "--b1",
    `Content-Type: ${o.attach.mime}; name="${o.attach.name}"`,
    `Content-Disposition: attachment; filename="${o.attach.name}"`,
    "Content-Transfer-Encoding: base64",
    "",
    o.attach.base64,
    "--b1--",
  ].join("\r\n");
};

/** A message reaches the mailbox now: Gmail lists it as added after the live cursor. */
const arrives = (id: string, threadId: string, mail: Parameters<typeof eml>[0]) => {
  box.push({ id, threadId, labels: ["INBOX"], date: new Date(), raw: eml(mail) });
  added.push({ id, history: ++history, labels: ["INBOX"] });
};

let ws: string;
let agent: Client;
let token = "";
const human = (): ops.Ctx => ({ workspaceId: ws, actor: "human:Katrin", locale: "de" });

const call = async (name: string, args: Record<string, unknown> = {}) => {
  const res = (await agent.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text?: string }[] };
  const text = res.content.find((c) => c.type === "text")?.text ?? "";
  return { isError: Boolean(res.isError), text, json: res.isError ? null : JSON.parse(text), content: res.content };
};
const ok = async (name: string, args: Record<string, unknown> = {}) => {
  const r = await call(name, args);
  if (r.isError) throw new Error(`${name} refused: ${r.text}`);
  return r.json;
};

beforeAll(async () => {
  Object.assign(process.env, { GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "csecret" });
  process.env.FILES_DIR = (await import("node:fs")).mkdtempSync((await import("node:path")).join((await import("node:os")).tmpdir(), "cf-story-"));
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
  vi.stubGlobal("fetch", async (url: string, init: { body?: unknown } = {}) => {
    if (url.includes("oauth2.googleapis.com/token")) return json(String(init.body).includes("authorization_code") ? { access_token: "at", refresh_token: "rt" } : { access_token: "at2" });
    if (url.endsWith("/profile")) return json({ emailAddress: MAILBOX, historyId: String(history), messagesTotal: box.length });
    if (url.includes("/messages/send")) {
      const body = JSON.parse(String(init.body)) as { raw: string; threadId?: string };
      sent.push({ raw: Buffer.from(body.raw, "base64url").toString(), threadId: body.threadId });
      return json({ id: `sent-${sent.length}`, threadId: body.threadId ?? `t-sent-${sent.length}` });
    }
    const u = new URL(url);
    if (u.pathname.endsWith("/messages")) return json({ messages: [] }); // the past: nothing taken over
    if (u.pathname.endsWith("/history")) {
      const from = Number(u.searchParams.get("startHistoryId"));
      return json({ history: added.filter((a) => a.history > from).map((a) => ({ messagesAdded: [{ message: { id: a.id, labelIds: a.labels } }] })), historyId: String(history) });
    }
    const id = /\/messages\/([^/?]+)$/.exec(u.pathname)?.[1];
    const m = box.find((b) => b.id === id);
    if (!m) return json({ error: "not found" }, 404);
    return json({ id: m.id, threadId: m.threadId, labelIds: m.labels, internalDate: String(m.date.getTime()), raw: Buffer.from(m.raw).toString("base64url") });
  });

  ws = (await ops.ensureWorkspace({ id: "story-hv", name: "Katrin" }, "de")).id;
  // The first day: a property management, its work on the buildings handed over.
  await ops.hire(human(), { pack: "growth", sells: "Hausverwaltung für Eigentümergemeinschaften und Mietshäuser", choices: { stage: "running", earns: "onsite" }, takes: ["property_care"], systems: [], locale: "de" });
  // The co-founder's own mailbox, connected under Settings › Channels, from now on (no past taken over).
  const mailbox = await ops.mailboxConnect(human(), "code", "https://app/cb");
  await ops.mailImportStart(human(), mailbox.id, "none");

  token = await ops.createAgentToken(human(), "Claude");
  agent = (await mcpClient((await ops.resolveAgentToken(token))!)).client;
});
afterAll(() => vi.unstubAllGlobals());

// ---------- Setup: what the library brought, and what the founder fills in ----------

test("setup: the library brings contracts, rules, skills and knowledge with the work handed over", async () => {
  const h = human();
  // Handing over the care of the buildings brought the skills of the whole chain, as data from the library.
  expect((await ops.skillList(ws)).map((k) => k.key)).toEqual(expect.arrayContaining(["take_report", "order_craftsman", "follow_up_cases"]));
  expect((await ops.skillList(ws)).find((k) => k.key === "take_report")?.trigger).toEqual({ kind: "event", sources: ["mailbox", "email"] });
  // Their contracts: the building, the unit, the case, the job and the partner.
  for (const name of ["property", "unit", "service_case", "work_order", "partner"]) expect((await ops.contractGet(ws, name)).name).toBe(name);
  // Their rules, the two checks armed: the limit, the owner's consent, and at most so many mails to one address.
  const rules = await ops.ruleList(ws);
  expect(rules.find((r) => r.key === "repair_needs_yes")).toMatchObject({ value: 500, armed: true, check: { contract: "work_order", field: "cost" } });
  expect(rules.find((r) => r.key === "owner_share_needs_consent")).toMatchObject({ armed: true, check: { contract: "work_order", field: "consent", op: "missing" } });
  expect(rules.find((r) => r.key === "mails_per_address")).toMatchObject({ value: 10, armed: true, check: { count: true, type: "email.sent", per: "email" } });
  expect(rules.find((r) => r.key === "partner_reply_hours")).toMatchObject({ value: 4, unit: "h" });
  expect(rules.find((r) => r.key === "emergency_first")).toBeTruthy();
  // Following up is a timetable entry of its own, kept in step with the skill.
  expect(((await ok("timetable_list")).entries as { skill?: string; skillKey?: string }[]).filter((e) => (e.skill ?? e.skillKey) === "follow_up_cases")).toHaveLength(1);

  // The knowledge comes as questions; until the founder answers them, the platform counts them as missing.
  const gaps = await ops.knowledgeGaps(ws);
  expect(JSON.stringify(gaps)).toContain("complete_report");
  const answer = async (key: string, body: string) => {
    const doc = (await ops.docList(ws)).find((d) => d.templateKey === key)!;
    await ops.docWrite(h, { id: doc.id, title: doc.title, body });
  };
  await answer("complete_report", "## Was wir brauchen\nHaus und Wohnung, was kaputt ist, seit wann, ein Foto, wann jemand zu Hause ist, eine Telefonnummer.\n\n## Notfall\nWasser aus Leitungen, kein Strom, im Winter keine Heizung, ausgesperrt.");
  await answer("costs_and_shares", "## Versicherung\nLeitungswasser über die Gebäudeversicherung, 250 € Selbstbehalt. Verstopfungen sind kein Versicherungsfall.\n\n## Eigentümer\nWas zur Wohnung gehört, trägt der Eigentümer; nur mit seiner Zustimmung per Mail.");
  await answer("report_texts", "## Die Meldung ist angekommen\nDanke, Ihre Meldung ist angekommen.\n\n## Es fehlt noch etwas\nDamit der Handwerker kommen kann: …");
  expect(JSON.stringify(await ops.knowledgeGaps(ws))).not.toContain("complete_report");

  // Incoming invoices are a library contract of every collection.
  await ops.contractAdd(h, "invoice");
  const skill = await ok("skill_get", { key: "take_report" });
  expect(JSON.stringify(skill)).toContain("Haus und Wohnung");

  // Data, put in once by the co-founder: the building, the flat, the craftsmen.
    await ok("record_save", { contract: "property", key: "ahornweg-14", data: { name: "Ahornweg 14", address: "Ahornweg 14, Hildesheim", owner: "WEG Ahornweg 14", status: "active" } });
  // Owner and tenant are people: they go to the address book, and the flat names them only by their contact's key.
  const owner = await ok("contact_save", { name: "Frau Brandt", relations: ["customer"], add: [{ kind: "email", value: OWNER }] });
  const tenant = await ok("contact_save", { name: "Frau Yilmaz", add: [{ kind: "email", value: TENANT }] });
  expect((await call("record_save", { contract: "unit", key: "ahornweg-14-3l", data: { property: "ahornweg-14", number: "3. OG links", owner: "Frau Brandt" } })).isError).toBe(true);
  await ok("record_save", { contract: "unit", key: "ahornweg-14-3l", data: { property: "ahornweg-14", number: "3. OG links", owner: owner.key, tenant: tenant.key } });
  // A craftsman is handed to the address book as an organisation; the partner keeps trade and priority.
  await ok("record_save", { contract: "partner", key: "moeller", data: { name: "Sanitär Möller", trade: "sanitaer", priority: 1, emergency: false, email: PLUMBER } });
  await ok("record_save", { contract: "partner", key: "kaya", data: { name: "Sanitär Kaya", trade: "sanitaer", priority: 2, emergency: true, email: PLUMBER_2 } });
  const [moeller] = await ok("record_query", { contract: "partner", filter: { trade: "sanitaer", priority: 1 } });
  expect(moeller.data.email).toBeUndefined();
  expect(moeller.data.contact).toMatch(/^c_/);
  expect(JSON.stringify(await ok("contact_get", { key: moeller.data.contact }))).toContain(PLUMBER);
  // Nothing of the two people stands readable in the flat's entry.
  const saved = await ops.journalQuery(ws, { refs: [{ kind: "unit", key: "ahornweg-14-3l" }], limit: 5 });
  expect(JSON.stringify(saved.map((e) => e.details))).not.toMatch(/Brandt|Yilmaz|@/);
});

// ---------- Tuesday 09:12: the mail arrives ----------

test("09:12 the tenant's mail reaches the co-founder's mailbox and is archived, nothing thinks yet", async () => {
  arrives("m-shower", "t-shower", { from: `Aylin Yilmaz <${TENANT}>`, to: MAILBOX, subject: "Dusche läuft nicht ab", body: "Hallo, bei uns läuft seit gestern das Wasser in der Dusche nicht mehr ab. Foto anbei. Ahornweg 14.", attach: { name: "dusche.png", mime: "image/png", base64: PNG } });
  await mailTick({ tickMs: 5_000 });
  const found = await ops.mailSearch(ws, { address: TENANT });
  expect(found.messages.map((m) => m.id)).toEqual(["m-shower"]);
  // Archived only: no source yet, so nothing is sealed of it but the batch.
  expect(await ops.journalQuery(ws, { type: "source.received", refs: [{ kind: "mail", key: "m-shower" }], limit: 1 })).toHaveLength(0);
});

// ---------- 09:30: the co-founder wakes ----------

test("[A3] 09:30 the briefing names the new mail and the skill that handles it", async () => {
  const b = await ok("briefing", { part: "mail" });
  expect(b.newMail).toEqual([expect.objectContaining({ id: "m-shower", from: expect.stringContaining(TENANT), threadId: "t-shower", skills: expect.arrayContaining(["take_report"]) })]);
});

test("[A3] reading a new mail hands back its source, so the case can name it, and the mail is no longer new", async () => {
  arrives("m-a3", "t-a3", { from: `Nachbar <nachbar@example.com>`, to: MAILBOX, subject: "Licht im Treppenhaus", body: "Im Treppenhaus Ahornweg 14 ist das Licht aus." });
  await mailTick({ tickMs: 5_000 });
  const read = await ok("mail_read", { id: "m-a3" });
  expect(read.rawItemId).toEqual(expect.any(String));
  expect((await ok("briefing", { part: "mail" })).newMail.map((m: { id: string }) => m.id)).not.toContain("m-a3");
});

let caseKey = "";
let photoId = "";

test("09:30 the co-founder reads the mail, looks at the photo, finds the flat and opens the case", async () => {
  // The id comes from the briefing (newMail, see the A3 step above).
  const read = await ok("mail_read", { id: "m-shower" });
  expect(read.text).toContain("Dusche");
  const attachment = read.attachments.find((a: { filename: string }) => a.filename === "dusche.png");
  expect(attachment.attachmentId).toBe("archive:0");

  // Read in full, the mail is a source, sealed in the journal (handled at once: what waits is the briefing's newMail, not waiting).
  expect(await ops.journalQuery(ws, { type: "source.received", refs: [{ kind: "mail", key: "m-shower" }], limit: 1 })).toHaveLength(1);

  // The skill comes with its rules and its knowledge.
  const skill = await ok("skill_get", { key: "take_report" });
  expect(JSON.stringify(skill)).toContain("Notfälle zuerst");
  expect(JSON.stringify(skill)).toContain("wann jemand zu Hause ist");

  // The photo hangs on the case and the agent can look at it.
  caseKey = "ahornweg-14-3l-dusche";
  photoId = (await ok("mail_attachment_save", { message_id: "m-shower", attachment_id: "archive:0", filename: "dusche.png", mime: "image/png", refs: [{ kind: "service_case", key: caseKey }] })).id;
  const seen = await call("file_read", { id: photoId });
  expect(seen.content.some((c) => c.type === "image")).toBe(true);

  // The flat, found through the sender: the address book knows them, and their contact lists the flat that names them.
  const [sender] = (await ok("contact_find", { query: TENANT })).contacts;
  const roles = (await ok("contact_get", { key: sender.key })).roles as { contract: string; key: string }[];
  expect(roles.filter((r) => r.contract === "unit").map((r) => r.key)).toEqual(["ahornweg-14-3l"]);

  // Complete against the guideline except when someone is home: the case waits for the tenant.
  await ok("record_save", { contract: "service_case", key: caseKey, data: { customer: "WEG Ahornweg 14", reporter: sender.key, affected: sender.key, property: "ahornweg-14", unit: "ahornweg-14-3l", kind: "defect", status: "waiting_for_customer", said: "Dusche läuft seit gestern nicht ab", openedAt: new Date().toISOString(), missing: ["Erreichbarkeit"], urgency: "normal", threads: ["t-shower"] } });

  // The question goes back in the same thread, with the case in the subject so the answer finds it.
  await ok("mail_send", { to: TENANT, subject: `[Fall ${caseKey}] Ihre Meldung`, body: "Danke, Ihre Meldung ist angekommen. Wann sind Sie in den nächsten Tagen zu Hause, und unter welcher Nummer erreicht Sie der Handwerker?", reply_to: { threadId: "t-shower" } });
  expect(sent.at(-1)).toMatchObject({ threadId: "t-shower" });
  expect(sent.at(-1)!.raw).toContain(`To: ${TENANT}`);
});

test("[A2] a mail sent for the case carries the case's key, so the case's own trace shows it", async () => {
  await ok("mail_send", { to: TENANT, subject: `[Fall ${caseKey}] Kurz noch`, body: "Und gibt es einen Schlüssel beim Hausmeister?", reply_to: { threadId: "t-shower" }, refs: [{ kind: "service_case", key: caseKey }] });
  const trace = await ok("journal_trace", { kind: "service_case", key: caseKey });
  expect(trace.map((e: { type: string }) => e.type)).toContain("email.sent");
});

// ---------- 10:30: the answer, and the craftsman is asked ----------

test("10:30 the tenant answers, the case is complete, the favourite plumber is asked", async () => {
  arrives("m-answer", "t-shower", { from: `Aylin Yilmaz <${TENANT}>`, to: MAILBOX, subject: `Re: [Fall ${caseKey}] Ihre Meldung`, body: "Ich bin morgen ab 8 Uhr zu Hause, 0151 2345678." });
  await mailTick({ tickMs: 5_000 });
  await ok("mail_read", { id: "m-answer" });
  const [open] = await ok("record_query", { contract: "service_case", filter: { status: "waiting_for_customer" } });
  expect(open.key).toBe(caseKey);
  await ok("record_save", { contract: "service_case", key: caseKey, data: { ...open.data, status: "open", missing: [], notes: "Ab 8 Uhr zu Hause, 0151 2345678" } });

  // Ordering a craftsman comes with the limit the platform enforces.
  const skill = await ok("skill_get", { key: "order_craftsman" });
  expect(JSON.stringify(skill)).toContain("repair_needs_yes");
  expect(JSON.stringify(skill)).toContain("partner_reply_hours");

  // The plumbers, favourite first.
  const plumbers = (await ok("record_query", { contract: "partner", filter: { trade: "sanitaer" } })).sort((a: { data: { priority: number } }, b: { data: { priority: number } }) => a.data.priority - b.data.priority);
  expect(plumbers.map((p: { key: string }) => p.key)).toEqual(["moeller", "kaya"]);

  const asked = await ok("mail_send", { to: PLUMBER, subject: `[Fall ${caseKey}] Anfrage: Dusche läuft nicht ab, Ahornweg 14`, body: "Guten Tag Herr Möller, in der Wohnung 3. OG links läuft die Dusche nicht ab. Die Mieterin ist ab 8 Uhr zu Hause, 0151 2345678. Bitte Termin und ungefähren Preis bis 14:30." });
  await ok("record_save", { contract: "service_case", key: caseKey, data: { ...open.data, status: "waiting_for_partner", missing: [], partner: "moeller", askedAt: new Date().toISOString(), threads: ["t-shower", asked.threadId] } });
});

test("[A1] the request to the craftsman carries the tenant's photo as an attachment", async () => {
  const out = await ok("mail_send", { to: PLUMBER, subject: `[Fall ${caseKey}] Foto`, body: "Das Foto der Mieterin.", files: [photoId], refs: [{ kind: "service_case", key: caseKey }] });
  const raw = sent.at(-1)!.raw;
  expect(raw).toContain('filename="dusche.png"');
  expect(raw).toContain("Content-Type: image/png");
  // The picture goes out byte for byte as it came in.
  const part = raw.split('filename="dusche.png"')[1].split("\r\n\r\n")[1].split("\r\n--")[0].replace(/\r\n/g, "");
  expect(part).toBe(PNG);
  expect(out.files).toEqual([{ id: photoId, name: "dusche.png" }]);
  // The journal says which file went out, with its checksum, and the file's own trace shows the mail.
  const [entry] = await ops.journalQuery(ws, { type: "email.sent", refs: [{ kind: "file", key: photoId }], limit: 1 });
  expect((entry.details as { files: { id: string; sha256: string }[] }).files).toEqual([expect.objectContaining({ id: photoId, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) })]);
  // A file that is not this company's is not found, and nothing is sent.
  const before = sent.length;
  expect((await call("mail_send", { to: PLUMBER, subject: "x", body: "x", files: ["00000000-0000-4000-8000-000000000000"] })).isError).toBe(true);
  expect(sent.length).toBe(before);
});

test("[A5] a neighbour forwards the tenant's mail as an attachment: its words and its photo are read out of the .eml", async () => {
  const inner = eml({ from: `Aylin Yilmaz <${TENANT}>`, to: "nachbar@example.com", subject: "Dusche", body: "Kannst du das an die Verwaltung schicken? Wasser steht.", attach: { name: "dusche2.png", mime: "image/png", base64: PNG } });
  const outer = [
    `From: Nachbar <nachbar@example.com>`, `To: ${MAILBOX}`, "Subject: Fwd: Dusche", `Date: ${new Date().toUTCString()}`, "Message-ID: <fwd-1@mail>",
    'Content-Type: multipart/mixed; boundary="o1"', "",
    "--o1", "Content-Type: text/plain; charset=utf-8", "", "Siehe unten.",
    "--o1", 'Content-Type: message/rfc822; name="Dusche.eml"', 'Content-Disposition: attachment; filename="Dusche.eml"', "", inner,
    "--o1--",
  ].join("\r\n");
  box.push({ id: "m-fwd", threadId: "t-fwd", labels: ["INBOX"], date: new Date(), raw: outer });
  added.push({ id: "m-fwd", history: ++history, labels: ["INBOX"] });
  await mailTick({ tickMs: 5_000 });
  const read = await ok("mail_read", { id: "m-fwd" });
  expect(read.text).toContain("Siehe unten.");
  expect(read.text).toContain("Wasser steht.");
  expect(read.text).toContain(TENANT);
  // The .eml stays first, as it arrived; the photo inside it comes after.
  expect(read.attachments.map((a: { filename: string }) => a.filename)).toEqual(["Dusche.eml", "dusche2.png"]);
  const saved = await ok("mail_attachment_save", { message_id: "m-fwd", attachment_id: "archive:1", filename: "dusche2.png", mime: "image/png" });
  expect(Buffer.from((await ops.fileBytes(ws, saved.id)).bytes).toString("base64")).toBe(PNG);
});

test("[A6] new mail knocks on the AI with a nudge address: once until it comes, the count and nothing else, at any hour, only the chosen AI", async () => {
  const { nudgeWire } = await import("./nudge");
  const posts: { event: string; count?: number; text: string; item: unknown }[] = [];
  const urls: string[] = [];
  const real = nudgeWire.post;
  nudgeWire.post = async (url, _headers, body) => ((posts.push(body as never), urls.push(url), { status: 202, json: {} }));
  const access = (await ops.resolveAgentToken(token))!;
  // A weekday at 10:00 in Berlin, so the quiet hours and the weekend do not decide the test by the day it runs.
  const monday = new Date(Date.now() + 24 * 3600_000);
  while (monday.getUTCDay() !== 1) monday.setUTCDate(monday.getUTCDate() + 1);
  monday.setUTCHours(9, 0, 0, 0);
  vi.useFakeTimers({ toFake: ["Date"], now: monday });
  try {
    await ops.agentNudgeSet(human(), access.accessId!, "https://hooks.example.com/claude");
    arrives("m-a6-1", "t-a6-1", { from: `Herr Petrov <i.petrov@example.com>`, to: MAILBOX, subject: "Keller nass", body: "Wasser im Keller." });
    await mailTick({ tickMs: 5_000 });
    expect(posts).toEqual([expect.objectContaining({ event: "mail.new", count: 1, item: null })]);
    // The knock says how many, never who wrote or what.
    expect(posts[0].text).toContain("briefing");
    expect(JSON.stringify(posts[0])).not.toMatch(/Petrov|Keller/);
    expect((await ops.journalQuery(ws, { type: "agent.nudged", refs: [{ kind: "mailbox", key: MAILBOX }], limit: 1 }))[0].details).toMatchObject({ event: "mail.new", count: 1 });

    // A second mail before the AI came: no second knock, it reads everything new when it comes.
    vi.setSystemTime(new Date(monday.getTime() + 60_000));
    arrives("m-a6-2", "t-a6-2", { from: `Herr Petrov <i.petrov@example.com>`, to: MAILBOX, subject: "Noch was", body: "Und das Licht." });
    await mailTick({ tickMs: 5_000 });
    expect(posts).toHaveLength(1);

    // Once it came, the next mail knocks again.
    vi.setSystemTime(new Date(monday.getTime() + 120_000));
    await ops.resolveAgentToken(token);
    vi.setSystemTime(new Date(monday.getTime() + 180_000));
    arrives("m-a6-3", "t-a6-3", { from: `Herr Petrov <i.petrov@example.com>`, to: MAILBOX, subject: "Danke", body: "Danke." });
    await mailTick({ tickMs: 5_000 });
    expect(posts).toHaveLength(2);

    // Mail knocks at any hour: at ten at night as well, because whether it waits until morning is the skill's to say.
    vi.setSystemTime(new Date(monday.getTime() + 12 * 3600_000));
    await ops.resolveAgentToken(token);
    vi.setSystemTime(new Date(monday.getTime() + 12 * 3600_000 + 60_000));
    arrives("m-a6-4", "t-a6-4", { from: `Herr Petrov <i.petrov@example.com>`, to: MAILBOX, subject: "Nachts", body: "Rohrbruch!" });
    await mailTick({ tickMs: 5_000 });
    expect(posts).toHaveLength(3);

    // A second AI connected as the co-founder: only the one the founder chose to think with now is knocked on.
    const spare = (await ops.resolveAgentToken(await ops.createAgentToken(human(), "Grok")))!;
    await ops.agentNudgeSet(human(), spare.accessId!, "https://hooks.example.com/grok");
    await ops.cofounderSwitch(human(), access.accessId!);
    vi.setSystemTime(new Date(monday.getTime() + 12 * 3600_000 + 120_000));
    await ops.resolveAgentToken(token);
    vi.setSystemTime(new Date(monday.getTime() + 12 * 3600_000 + 180_000));
    arrives("m-a6-5", "t-a6-5", { from: `Herr Petrov <i.petrov@example.com>`, to: MAILBOX, subject: "Noch nachts", body: "Wasser steigt." });
    await mailTick({ tickMs: 5_000 });
    expect(urls.slice(3)).toEqual(["https://hooks.example.com/claude"]);
    await ops.cofounderSwitch(human(), null);
    await ops.agentNudgeSet(human(), spare.accessId!, "");
    for (const id of ["m-a6-1", "m-a6-2", "m-a6-3", "m-a6-4", "m-a6-5"]) await ok("mail_read", { id });
  } finally {
    vi.useRealTimers();
    nudgeWire.post = real;
    await ops.agentNudgeSet(human(), access.accessId!, "");
  }
});

test("[A4] following up runs every two hours from the timetable, and a late wake catches up once, not for every missed time", async () => {
  const [entry] = ((await ok("timetable_list")).entries as { id: string; skill?: string; skillKey?: string; recurrence: object }[]).filter((e) => (e.skill ?? e.skillKey) === "follow_up_cases");
  expect(entry.recurrence).toEqual({ freq: "daily", time: "08:00", everyHours: 2, untilTime: "18:00" });
  // The agent wakes at 17:30 and has missed 08:00 to 16:00: it is handed the latest one only.
  const tz = (await ops.getWorkspace(ws)).timezone;
  const today = localDate(new Date(), tz);
  const at = (hh: number, mm = 0) => zonedToUtc(today.y, today.m, today.d, hh, mm, tz);
  // The entry was made the day before (a time is due only after the entry was made).
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  await (await getDb()).update(schema.schedules).set({ createdAt: new Date(at(0).getTime() - 86400_000) }).where(eq(schema.schedules.id, entry.id));
  const due = (await ops.scheduleDue(ws, at(17, 30))).dueNow.filter((d) => d.scheduleId === entry.id);
  expect(due.map((d) => d.dueAt)).toEqual([at(16)]);
  // An agent can set such an entry itself, here on weekdays only.
  await ok("timetable_save", { title: "Rückrufe prüfen", skill: "follow_up_cases", recurrence: { freq: "weekly", time: "09:00", weekdays: [1, 2, 3, 4, 5], everyHours: 3, untilTime: "18:00" } });
  expect((await call("timetable_save", { title: "x", recurrence: { freq: "monthly", time: "09:00", day: 1, everyHours: 3, untilTime: "18:00" } })).isError).toBe(true);
});

// ---------- 14:00: the plumber answers ----------

test("14:00 the plumber can come tomorrow for 180 €: planned, ordered below the limit, the tenant told", async () => {
  const [ask] = sent.filter((s) => s.raw.includes(`To: ${PLUMBER}`));
  expect(ask).toBeTruthy();
  arrives("m-plumber", "t-sent-3", { from: `Sanitär Möller <${PLUMBER}>`, to: MAILBOX, subject: `Re: [Fall ${caseKey}] Anfrage: Dusche läuft nicht ab, Ahornweg 14`, body: "Morgen 9 Uhr, Rohrreinigung, ca. 180 Euro." });
  await mailTick({ tickMs: 5_000 });
  await ok("mail_read", { id: "m-plumber" });

  const job = { property: "ahornweg-14", kind: "repair", case: caseKey, assignedTo: "moeller", plannedOn: "2026-12-09T09:00", cost: 180, ownerShare: false };
  await ok("record_save", { contract: "work_order", key: "ahornweg-14-3l-rohrreinigung", data: { ...job, status: "planned" } });
  // Below 500 € and without an owner's share, the platform lets it through as ordered.
  await ok("record_save", { contract: "work_order", key: "ahornweg-14-3l-rohrreinigung", data: { ...job, status: "ordered" } });
  await ok("mail_send", { to: PLUMBER, subject: `[Fall ${caseKey}] Auftrag`, body: "Auftrag bestätigt, morgen 9 Uhr." });
  await ok("mail_send", { to: TENANT, subject: `[Fall ${caseKey}] Termin`, body: "Herr Möller kommt morgen um 9 Uhr.", reply_to: { threadId: "t-shower" } });
});

test("variant: 650 € is refused until the founder said yes on the desk", async () => {
  const job = { property: "ahornweg-14", kind: "repair", case: caseKey, assignedTo: "moeller", cost: 650, ownerShare: false };
  const refused = await call("record_save", { contract: "work_order", key: "ahornweg-14-3l-abfluss-neu", data: { ...job, status: "ordered" } });
  expect(refused.isError).toBe(true);
  expect(refused.text).toMatch(/approv/i);

  const ask = await ok("desk_ask", { kind: "approval", title: "Abfluss neu verlegen, 650 €", body: "Ahornweg 14, 3. OG links. Sanitär Möller." });
  await ops.itemResolve(human(), ask.id, "done", "Ja");
  await ok("record_save", { contract: "work_order", key: "ahornweg-14-3l-abfluss-neu", data: { ...job, status: "ordered", approval: ask.id } });
});

test("variant: an owner's share is refused without the owner's consent, and goes through with it", async () => {
  const job = { property: "ahornweg-14", kind: "repair", case: caseKey, assignedTo: "kaya", cost: 400, ownerShare: true };
  const refused = await call("record_save", { contract: "work_order", key: "ahornweg-14-3l-wasserschaden", data: { ...job, status: "ordered" } });
  expect(refused.isError).toBe(true);
  expect(refused.text).toContain("braucht zuerst seine Zustimmung");

  arrives("m-owner", "t-owner", { from: `Frau Brandt <${OWNER}>`, to: MAILBOX, subject: `Re: [Fall ${caseKey}] Eigenbeteiligung`, body: "Ja, einverstanden." });
  await mailTick({ tickMs: 5_000 });
  await ok("mail_read", { id: "m-owner" });
  await ok("record_save", { contract: "work_order", key: "ahornweg-14-3l-wasserschaden", data: { ...job, status: "ordered", consent: "m-owner" } });
});

// ---------- Wednesday: done ----------

test("Wednesday the plumber reports it done: invoice and photo on the case, case settled, figures written", async () => {
  arrives("m-done", "t-sent-3", { from: `Sanitär Möller <${PLUMBER}>`, to: MAILBOX, subject: `Re: [Fall ${caseKey}] Auftrag`, body: "Erledigt. Rechnung anbei.", attach: { name: "rechnung-2026-118.txt", mime: "text/plain", base64: Buffer.from("Rechnung 2026-118\nRohrreinigung Ahornweg 14\nSumme 176,40 EUR").toString("base64") } });
  await mailTick({ tickMs: 5_000 });
  await ok("mail_read", { id: "m-done" });
  const invoice = await ok("mail_attachment_save", { message_id: "m-done", attachment_id: "archive:0", filename: "rechnung-2026-118.txt", mime: "text/plain", refs: [{ kind: "service_case", key: caseKey }] });
  expect(invoice.text).toContain("176,40");

  await ok("record_save", { contract: "invoice", key: "moeller-2026-118", data: { direction: "incoming", status: "open", supplier: "moeller", total: 176.4, currency: "EUR", fileId: invoice.id } });
  const [job] = await ok("record_query", { contract: "work_order", filter: { assignedTo: "moeller", cost: 180 } });
  await ok("record_save", { contract: "work_order", key: job.key, data: { ...job.data, status: "done", doneAt: new Date().toISOString(), cost: 176.4 } });
  const [c] = await ok("record_query", { contract: "service_case", filter: { status: "waiting_for_partner" } });
  await ok("record_save", { contract: "service_case", key: caseKey, data: { ...c.data, status: "settled", closedAt: new Date().toISOString() } });
  await ok("mail_send", { to: TENANT, subject: `[Fall ${caseKey}] Erledigt`, body: "Erledigt. Melden Sie sich, falls noch etwas ist.", reply_to: { threadId: "t-shower" } });
  await ok("kpi_record", { key: "hours_to_order", value: 4.8 });

  // Photo and invoice hang on the case.
  const files = await ok("file_list", { about: { kind: "service_case", key: caseKey } });
  expect(files.map((f: { name: string }) => f.name).sort()).toEqual(["dusche.png", "rechnung-2026-118.txt"]);
});

test("the trace: by the thread, the case and its mails stand in the journal in order", async () => {
  const trace = (await ok("journal_trace", { kind: "thread", key: "t-shower" })) as { type: string; summary: string }[];
  const types = trace.map((e) => e.type);
  expect(types).toContain("source.received");
  expect(types).toContain("email.sent");
  expect(types.filter((t) => t === "service_case.saved").length).toBeGreaterThanOrEqual(3);
  // The chain of the journal holds after the whole story.
  expect((await ops.journalVerify(ws)).intact).toBe(true);
});
