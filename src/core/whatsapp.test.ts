import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { channelsOf, linkUrl, startLink, validSignature } from "./channels";
import * as ops from "./ops";
import { handleInbound, inboundMessages } from "./whatsapp";

const PHONE = "4915112345678";
let ws: string;
let sent: { to: string; type: string; text?: { body: string }; interactive?: { body: { text: string }; action: { buttons: { reply: { id: string; title: string } }[] } }; template?: { name: string } }[] = [];
let n = 0;

beforeAll(async () => {
  Object.assign(process.env, { WHATSAPP_NUMBER: "+49 30 1234567", WHATSAPP_PHONE_NUMBER_ID: "111", WHATSAPP_ACCESS_TOKEN: "t", WHATSAPP_APP_SECRET: "secret", WHATSAPP_VERIFY_TOKEN: "v", APP_URL: "https://app.example" });
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ messages: [{ id: `wamid.out${++n}` }] }));
  });
  ws = (await ops.ensureWorkspace({ id: "wa-user", name: "Erika" }, "de")).id;
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  sent = [];
});

const agent = () => ({ workspaceId: ws, actor: "agent:Grok", locale: "de" as const });
const text = (body: string, extra: object = {}) => handleInbound({ from: PHONE, id: `in${++n}`, type: "text", text: { body }, ...extra });

test("webhook signature and payload parsing", () => {
  const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: PHONE, id: "x", type: "text", text: { body: "hi" } }] } }, { value: { statuses: [{}] } }] }] });
  expect(validSignature(body, "sha256=" + createHmac("sha256", "secret").update(body).digest("hex"))).toBe(true);
  expect(validSignature(body, "sha256=" + createHmac("sha256", "wrong").update(body).digest("hex"))).toBe(false);
  expect(validSignature(body, null)).toBe(false);
  expect(inboundMessages(JSON.parse(body))).toHaveLength(1);
});

test("unknown number, then linking by code", async () => {
  expect((await text("Hallo"))[0]).toEqual({ text: expect.stringContaining("https://app.example/connect") });
  const code = await startLink(ws, "wa-user");
  expect(linkUrl(code, "de")).toBe(`https://wa.me/49301234567?text=${encodeURIComponent(`Verbinden ${code}`)}`);
  expect((await text("Verbinden CF-AAAAAA"))[0]).toEqual({ text: expect.stringContaining("not connected") }); // language unknown until linked
  expect((await text(`verbinden ${code.toLowerCase()}`))[0]).toEqual({ text: expect.stringContaining("Verbunden") });
  const [ch] = await channelsOf(ws);
  expect(ch).toMatchObject({ address: PHONE, linkCode: null });
  expect((await ops.journalSearch(ws, { query: "WhatsApp verbunden" }))[0].actor).toBe("human:Erika");
});

test("a plain message becomes a task for the co-founder", async () => {
  expect((await text("Prüfe die offenen Aufträge\nBesonders die von gestern"))[0]).toEqual({ text: expect.stringContaining("Angekommen") });
  const [task] = await ops.itemList(ws, "to_agent", "open");
  expect(task).toMatchObject({ title: "Prüfe die offenen Aufträge", body: "Besonders die von gestern", createdBy: "human:Erika" });
  // The message itself is kept as a source, already handled, so it does not wait in the co-founder's intake.
  const [source] = await ops.journalQuery(ws, { type: "source.received", refs: [{ kind: "source", key: "whatsapp" }] });
  const [original] = await ops.rawByIds(ws, [source.refs.find((r) => r.kind === "raw")!.key]);
  expect(original).toMatchObject({ source: "whatsapp", status: "processed" });
  expect((original.payload as { text: { body: string } }).text.body).toContain("Prüfe die offenen Aufträge");
  expect((await ops.briefing(ws)).waiting).toEqual([]);
  expect((await handleInbound({ from: PHONE, id: "a1", type: "audio" }))[0]).toEqual({ text: expect.stringContaining("Sprachnachrichten") });
});

test("approval arrives with buttons and is granted by pressing one", async () => {
  const item = await ops.itemCreate(agent(), { direction: "to_human", kind: "approval", title: "400 Kaffeefilter bestellen" });
  expect(sent).toHaveLength(1);
  expect(sent[0].to).toBe(PHONE);
  expect(sent[0].interactive!.action.buttons.map((b) => b.reply)).toEqual([{ id: `done:${item.id}`, title: "Freigeben" }, { id: `declined:${item.id}`, title: "Ablehnen" }]);
  expect((await ops.journalSearch(ws, { query: "An WhatsApp gesendet" }))).toHaveLength(1);

  const press = () => handleInbound({ from: PHONE, id: `in${++n}`, type: "interactive", interactive: { button_reply: { id: `done:${item.id}` } } });
  expect((await press())[0]).toEqual({ text: "Erledigt: 400 Kaffeefilter bestellen" });
  expect((await ops.itemGet(ws, item.id))!.status).toBe("done");
  expect((await press())[0]).toEqual({ text: expect.stringContaining("schon beantwortet") });
});

test("a reply to a question answers exactly that question; forms go to the app", async () => {
  const q = await ops.itemCreate(agent(), { direction: "to_human", kind: "request", title: "Welcher Lieferant für Filter?" });
  const outId = `wamid.out${n}`;
  expect(sent[0].text!.body).toContain("Antworte auf diese Nachricht");
  expect((await text("Nord GmbH", { context: { id: outId } }))[0]).toEqual({ text: "Erledigt: Welcher Lieferant für Filter?" });
  expect((await ops.itemGet(ws, q.id))!.response).toBe("Nord GmbH");

  sent = [];
  await ops.itemCreate(agent(), { direction: "to_human", kind: "request", title: "Meldebestand", fields: [{ name: "n", label: "Stück", type: "number", required: true }] });
  expect(sent[0].text!.body).toContain("https://app.example/desk");
});

test("the co-founder's result report comes back to WhatsApp", async () => {
  await text("Zähle den Bestand");
  const [task] = await ops.itemList(ws, "to_agent", "open");
  sent = [];
  await ops.itemResolve(agent(), task.id, "done", "Bestand gezählt: 412 Artikel, 3 ohne Bestand.");
  expect(sent[0].text!.body).toBe("*Erledigt: Zähle den Bestand*\n\nBestand gezählt: 412 Artikel, 3 ohne Bestand.");
  // A human closing something in the app does not message themselves.
  await text("Noch ein Auftrag");
  const [second] = await ops.itemList(ws, "to_agent", "open");
  sent = [];
  await ops.itemResolve({ workspaceId: ws, actor: "human:Erika" }, second.id, "done", "selbst erledigt");
  expect(sent).toHaveLength(0);
});

test("outside the 24-hour window only the template goes out, and nothing without one", async () => {
  const db = await (await import("@/db")).getDb();
  const { schema } = await import("@/db");
  await db.update(schema.channels).set({ lastInboundAt: new Date(Date.now() - 25 * 3600000) });
  await ops.itemCreate(agent(), { direction: "to_human", kind: "info", title: "Ohne Vorlage" });
  expect(sent).toHaveLength(0);
  process.env.WHATSAPP_TEMPLATE = "cofounder_inbox";
  await ops.itemCreate(agent(), { direction: "to_human", kind: "info", title: "Mit Vorlage" });
  expect(sent[0].template!.name).toBe("cofounder_inbox");
});

test("a button for someone else's item does nothing", async () => {
  const other = await ops.ensureWorkspace({ id: "other-wa" });
  const foreign = await ops.itemCreate({ workspaceId: other.id, actor: "agent:X" }, { direction: "to_human", kind: "approval", title: "Fremd" });
  await text("hi"); // reopen the window
  const out = await handleInbound({ from: PHONE, id: `in${++n}`, type: "interactive", interactive: { button_reply: { id: `done:${foreign.id}` } } });
  expect(out[0]).toEqual({ text: expect.stringContaining("schon beantwortet") });
  expect((await ops.itemGet(other.id, foreign.id))!.status).toBe("open");
});

test("an approval with a picture still arrives: the message says a file is attached and where to see it", async () => {
  const picture = await ops.fileStore(agent(), { name: "beitrag.png", mime: "image/png", bytes: new Uint8Array([137, 80, 78, 71]), origin: "agent" });
  sent = [];
  await ops.itemCreate(agent(), { direction: "to_human", kind: "approval", title: "Beitrag für Montag", body: "Text des Beitrags", files: [picture.id] });
  expect(sent).toHaveLength(1);
  expect(sent[0].interactive!.body.text).toContain("Text des Beitrags\n\n1 Datei angehängt, siehe Schreibtisch.");
});

test("what goes out to the phone and a number that moves to another company are in the journal", async () => {
  // The report on a task the human gave goes back to their phone, and the journal says what was sent.
  await text("Zähle das Lager");
  const task = (await ops.itemList(ws, "to_agent", "open")).find((i) => i.title === "Zähle das Lager")!;
  await ops.itemResolve(agent(), task.id, "done", "37 Kartons gezählt.");
  expect(sent.some((m) => m.text?.body.includes("37 Kartons gezählt."))).toBe(true);
  const [report] = await ops.journalQuery(ws, { type: "channel.notified", refs: [{ kind: "item", key: task.id }] });
  expect(report.details).toMatchObject({ text: expect.stringContaining("37 Kartons gezählt.") });
  // The same number linked from another company leaves this one, and this company's journal says so.
  const other = (await ops.ensureWorkspace({ id: "wa-other", name: "Max" }, "en")).id;
  const code = await startLink(other, "wa-other");
  await text(`Connect ${code}`);
  expect((await channelsOf(ws)).filter((c) => c.address === PHONE)).toHaveLength(0);
  const [gone] = await ops.journalQuery(ws, { type: "channel.removed", limit: 1 });
  expect(gone.details).toMatchObject({ linkedElsewhere: true });
  expect((await ops.journalVerify(ws)).intact).toBe(true);
});
