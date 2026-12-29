import { BRAND } from "@/core/brand";
import { expect, test } from "vitest";
import { mcpClient, toolCatalog } from "../mcp";
import * as ops from "../ops";
import { call } from "./setup";

test("An agent can read the documentation", async () => {
  const list = await call("help_read");
  expect(list.json.pages.map((p: { page: string }) => p.page)).toContain("rules");
  const page = await call("help_read", { page: "rules" });
  expect(page.json.text).toContain("rule_propose");
  expect(page.json.text).not.toMatch(/\{\w+\}/);
  // A long page comes in parts of whole sections, so an AI's app never cuts it in the middle.
  let long = await call("help_read", { page: "connections" });
  const seen = [long.json.text as string];
  expect(long.json.part).toMatch(/^1 of [2-9]/);
  while (long.json.nextCursor) { long = await call("help_read", { page: "connections", cursor: long.json.nextCursor }); seen.push(long.json.text); }
  expect(seen.length).toBeGreaterThan(1);
  expect(seen.every((t) => t.length < 14_000)).toBe(true);
  const docs = await import("@/docs");
  expect(seen.join("\n\n")).toBe(docs.docMarkdown((await docs.docFor("connections", "de"))!));
  const none = await call("help_read", { page: "nope" });
  expect(none.isError).toBe(true);
  expect(none.text).toMatch(/No such page/);
});
test("An agent is let in by a human's yes: consent, tokens that run out and renew, and everything in the journal", async () => {
  const { createHash } = await import("node:crypto");
  const w = await ops.ensureWorkspace({ id: "u-oauth", email: "oauth@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test" };
  const client = await ops.oauthClientRegister({ name: "Claude", redirectUris: ["https://claude.ai/api/mcp/auth_callback", "http://localhost/callback"] });
  expect(client.id.startsWith("https://")).toBe(false);
  expect(await ops.oauthClientGet(client.id)).toEqual(client);
  await expect(ops.oauthClientRegister({ redirectUris: ["http://evil.example/cb"] })).rejects.toThrow(/https/);
  await expect(ops.oauthClientRegister({ redirectUris: [] })).rejects.toThrow(/redirect/);

  // Where a yes may be sent: exactly a known address, or this computer itself on any port.
  expect(ops.redirectAllowed(client, "https://claude.ai/api/mcp/auth_callback")).toBe(true);
  expect(ops.redirectAllowed(client, "https://claude.ai/api/mcp/auth_callback/x")).toBe(false);
  expect(ops.redirectAllowed(client, "https://claude.ai.evil.example/api/mcp/auth_callback")).toBe(false);
  expect(ops.redirectAllowed(client, "http://localhost:53124/callback")).toBe(true);
  expect(ops.redirectAllowed(client, "http://127.0.0.1:53124/callback")).toBe(false);
  expect(ops.redirectProblem("https://x.example/cb#frag")).toMatch(/fragment/);

  const verifier = "v".repeat(50);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const redirectUri = "https://claude.ai/api/mcp/auth_callback";
  const ask = { client, redirectUri, challenge, access: "read" as const };
  await expect(ops.oauthApprove({ workspaceId: w.id, actor: "agent:Grok" }, ask)).rejects.toThrow(/human/);
  await expect(ops.oauthApprove(human, { ...ask, redirectUri: "https://evil.example/cb" })).rejects.toThrow(/redirect/);
  await expect(ops.oauthApprove(human, { ...ask, challenge: "short" })).rejects.toThrow(/PKCE/);

  // A code is good once, for the application that asked, with the proof only it has.
  const stolen = await ops.oauthApprove(human, ask);
  await expect(ops.oauthExchange({ code: stolen, verifier: "x".repeat(50), clientId: client.id, redirectUri })).rejects.toThrow(/code/);
  await expect(ops.oauthExchange({ code: stolen, verifier, clientId: client.id, redirectUri })).rejects.toThrow(/code/);
  const code = await ops.oauthApprove(human, ask);
  const tokens = await ops.oauthExchange({ code, verifier, clientId: client.id, redirectUri });
  expect(tokens.scope).toBe("read");
  await expect(ops.oauthExchange({ code, verifier, clientId: client.id, redirectUri })).rejects.toThrow(/code/);

  const ctx = (await ops.resolveAgentToken(tokens.access_token))!;
  expect(ctx).toMatchObject({ workspaceId: w.id, actor: "agent:Claude", readOnly: true });
  expect(await ops.resolveAgentToken(tokens.refresh_token)).toBeNull();
  const [access] = await ops.listAgentTokens(w.id);
  expect(access).toMatchObject({ name: "Claude", access: "read", clientId: client.id });

  // Renewal hands out a new pair; the old refresh token only survives the short grace, and not for another application.
  await expect(ops.oauthRefresh({ refreshToken: tokens.refresh_token, clientId: "cfc_other" })).rejects.toThrow(/refresh/);
  const renewed = await ops.oauthRefresh({ refreshToken: tokens.refresh_token, clientId: client.id });
  expect(renewed.refresh_token).not.toBe(tokens.refresh_token);
  expect(await ops.resolveAgentToken(renewed.access_token)).toMatchObject({ actor: "agent:Claude" });
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  await db.update(schema.oauthTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.oauthTokens.workspaceId, w.id));
  expect(await ops.resolveAgentToken(renewed.access_token)).toBeNull();
  await expect(ops.oauthRefresh({ refreshToken: renewed.refresh_token, clientId: client.id })).rejects.toThrow(/refresh/);

  // The journal says who let whom in, how far, and that the access followed from that yes.
  const approved = await ops.journalQuery(w.id, { type: "access.approved", limit: 10 });
  expect(approved.length).toBe(2);
  expect(approved[0]).toMatchObject({ actor: "human:Test", details: { client: "Claude", sentTo: "claude.ai", access: "read" } });
  const [created] = await ops.journalQuery(w.id, { type: "access.created", limit: 10 });
  expect(created).toMatchObject({ actor: "human:Test", details: { via: "consent", because: `client:${client.id}` } });

  // The application gives the access back, or the human takes it away under Connections: both end it.
  const again = await ops.oauthExchange({ code: await ops.oauthApprove(human, { ...ask, access: "write" }), verifier, clientId: client.id, redirectUri });
  expect(again.scope).toBe("read write");
  await ops.oauthRevoke(again.refresh_token);
  expect(await ops.resolveAgentToken(again.access_token)).toBeNull();
  await ops.oauthRevoke("cfr_unknown");
  // The first access is still there, so this second one of the same AI was numbered.
  expect((await ops.journalQuery(w.id, { type: "access.revoked", limit: 10 }))[0].actor).toBe("agent:Claude 2");
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("An access with a scope: someone else's AI sees only the areas ticked, reads only, and ends on its day", async () => {
  const { createHash } = await import("node:crypto");
  const w = await ops.ensureWorkspace({ id: "u-scope", email: "scope@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const tax = { areas: ["books", "budget", "files", "documents", "mail", "nonsense"] };
  // Only a human narrows what an access sees, and only to known areas and an end in the future.
  await expect(ops.createAgentToken({ ...human, actor: "agent:Grok" }, "Tax", "write", tax)).rejects.toThrow(/human/);
  await expect(ops.createAgentToken(human, "Tax", "write", { areas: [] })).rejects.toThrow(/area/);
  await expect(ops.createAgentToken(human, "Tax", "write", { areas: ["books"], until: "2020-01-01" })).rejects.toThrow(/future/);
  const token = await ops.createAgentToken(human, "Tax advisor", "write", tax);
  const ctx = (await ops.resolveAgentToken(token))!;
  // Asked for write, given read: a scoped access never changes anything.
  expect(ctx).toMatchObject({ readOnly: true, scope: { areas: ["documents", "files", "budget", "books", "mail"] } });
  expect((await ops.journalQuery(w.id, { type: "access.created", limit: 1 }))[0].details).toMatchObject({ access: "read", scope: { areas: ["documents", "files", "budget", "books", "mail"] } });

  // Every tool belongs to an area of the navigation, or a scoped access could never be given it: a new prefix goes into one.
  // Mirroring is the co-founder's own AI held against this company, across every area, and never for someone else's AI.
  const { ACCESS_AREAS } = await import("../access-scope");
  const prefixes = new Set<string>(Object.values(ACCESS_AREAS).flat());
  const { client: whole, close: closeWhole } = await mcpClient({ workspaceId: w.id, actor: "agent:Test", locale: "en" });
  expect((await whole.listTools()).tools.map((tool) => tool.name.split("_")[0]).filter((p) => !prefixes.has(p) && !["journal", "help", "briefing", "mirror", "import", "work", "tools"].includes(p))).toEqual([]);
  await closeWhole();

  // It is offered the reading tools of its areas, the documentation and its own briefing, and nothing else.
  const { client, close } = await mcpClient(ctx);
  const offered = (await client.listTools()).tools.map((tool) => tool.name);
  expect(offered).toEqual(expect.arrayContaining(["briefing", "help_read", "record_query", "budget_read", "file_list", "file_read", "document_read", "mail_search", "mail_read"]));
  expect(offered).toEqual(expect.arrayContaining(["journal_query", "journal_trace", "journal_search"]));
  for (const hidden of ["journal_write", "journal_reason", "knowledge_read", "timetable_list", "desk_list", "skill_get", "record_save", "mail_send", "document_create", "budget_record"]) expect(offered).not.toContain(hidden);
  const brief = (await client.callTool({ name: "briefing", arguments: {} })) as { content: { text: string }[] };
  const b = JSON.parse(brief.content[0].text);
  expect(b.access).toMatchObject({ areas: ["documents", "files", "budget", "books", "mail"], readOnly: true });
  expect(b.mandate).toBeUndefined();
  expect(b.experience).toBeUndefined();
  expect(await client.callTool({ name: "timetable_list", arguments: {} })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("There is no tool timetable_list") }] });
  await close();
  // Someone else's AI is never the co-founder being there.
  expect((await ops.listAgentTokens(w.id)).some((a) => a.name === "Tax advisor")).toBe(false);
  const listed = (await ops.listAgentTokens(w.id, { all: true })).find((a) => a.name === "Tax advisor")!;
  expect(listed.scope?.areas).toContain("books");
  expect((await ops.cofounderPresence(w.id)).agents.some((a) => a.name === "Tax advisor")).toBe(false);

  // The human changes what it sees; the journal keeps the scope before and after. An agent cannot.
  await expect(ops.agentTokenScope({ ...human, actor: "agent:Tax advisor" }, listed.id, null)).rejects.toThrow(/human/);
  const day = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
  await ops.agentTokenScope(human, listed.id, { areas: ["books"], until: day });
  const scoped = (await ops.journalQuery(w.id, { type: "access.scoped", limit: 1 }))[0];
  expect(scoped).toMatchObject({ actor: "human:Test", details: { scope: { areas: ["books"], until: `${day}T23:59:59.999Z` }, before: { areas: ["documents", "files", "budget", "books", "mail"] } } });
  expect(scoped.summary).toMatch(/one area/);
  const narrowed = (await ops.resolveAgentToken(token))!;
  const { client: c2, close: close2 } = await mcpClient(narrowed);
  expect((await c2.listTools()).tools.map((tool) => tool.name).sort()).toEqual(["briefing", "help_read", "journal_query", "journal_search", "journal_trace", "record_query"]);
  await close2();
  // Saving the same scope again changes nothing and writes nothing.
  await ops.agentTokenScope(human, listed.id, { areas: ["books"], until: day });
  expect((await ops.journalQuery(w.id, { type: "access.scoped", limit: 10 })).length).toBe(1);

  // On its day it ends by itself.
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  await db.update(schema.agentTokens).set({ scope: { areas: ["books"], until: new Date(Date.now() - 1000).toISOString() } }).where(eq(schema.agentTokens.id, listed.id));
  expect(await ops.resolveAgentToken(token)).toBeNull();
  // Lifting the scope gives back what the access was: read only, since a scoped access was stored as read.
  await ops.agentTokenScope(human, listed.id, null);
  const lifted = (await ops.resolveAgentToken(token))!;
  expect(lifted.scope).toBeUndefined();
  expect(lifted.readOnly).toBe(true);

  // On the consent page the human may tick areas: the code carries them to the access, and the yes says so.
  const app = await ops.oauthClientRegister({ name: "Claude", redirectUris: ["https://claude.ai/api/mcp/auth_callback"] });
  const verifier = "v".repeat(50);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const redirectUri = "https://claude.ai/api/mcp/auth_callback";
  await expect(ops.oauthApprove(human, { client: app, redirectUri, challenge, access: "write", scope: { areas: [] } })).rejects.toThrow(/area/);
  const code = await ops.oauthApprove(human, { client: app, redirectUri, challenge, access: "write", scope: { areas: ["books", "budget"] } });
  expect((await ops.journalQuery(w.id, { type: "access.approved", limit: 1 }))[0]).toMatchObject({ summary: expect.stringMatching(/some areas/), details: { access: "read", scope: { areas: ["budget", "books"] } } });
  const tokens = await ops.oauthExchange({ code, verifier, clientId: app.id, redirectUri });
  expect(await ops.resolveAgentToken(tokens.access_token)).toMatchObject({ readOnly: true, scope: { areas: ["budget", "books"] } });
  const viaConsent = (await ops.listAgentTokens(w.id, { all: true })).find((a) => a.clientId === app.id)!;
  expect(viaConsent).toMatchObject({ access: "read", scope: { areas: ["budget", "books"] } });
  // An access that has ended is not renewed either.
  await db.update(schema.agentTokens).set({ scope: { areas: ["books"], until: new Date(Date.now() - 1000).toISOString() } }).where(eq(schema.agentTokens.id, viaConsent.id));
  await expect(ops.oauthRefresh({ refreshToken: tokens.refresh_token, clientId: app.id })).rejects.toThrow(/ended/);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("A scope narrows within its areas: only some mailboxes, some kinds of records, one period", async () => {
  const w = await ops.ensureWorkspace({ id: "u-scope2", email: "scope2@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const { and, eq } = await import("drizzle-orm");
  const db = await getDb();
  const in2025 = new Date("2025-03-10T10:00:00Z");
  await db.insert(schema.mailboxes).values([
    { workspaceId: w.id, provider: "google", email: "Rechnungen@Firma.de", refreshTokenEnc: "x", connectedBy: "human:Test" },
    { workspaceId: w.id, provider: "google", email: "info@firma.de", refreshTokenEnc: "x", connectedBy: "human:Test" },
  ]);
  const message = (account: string, providerId: string, threadId: string, date: string) => ({ workspaceId: w.id, account, providerId, threadId, direction: "in" as const, subject: "Rechnung", text: "Rechnung anbei", date: new Date(date), size: 1, sha256: "s", storageKey: `k-${providerId}`, attachmentsState: "none" as const });
  await db.insert(schema.mailMessages).values([
    message("rechnungen@firma.de", "r1", "t1", "2025-03-10T09:00:00Z"),
    message("rechnungen@firma.de", "r2", "t1", "2026-01-05T09:00:00Z"),
    message("info@firma.de", "i1", "t1", "2025-03-11T09:00:00Z"),
  ]);
  await ops.recordUpsert(human, "stock", "SKU-OLD", { sku: "SKU-OLD", quantity: 3 });
  await ops.recordUpsert(human, "stock", "SKU-NEW", { sku: "SKU-NEW", quantity: 5 });
  await db.update(schema.records).set({ createdAt: in2025 }).where(and(eq(schema.records.workspaceId, w.id), eq(schema.records.key, "SKU-OLD")));
  // An expense counts by its day, not by when it was entered: December's entered in January belongs to the year before.
  const expense = (day: string) => ({ category: "tools", what: "Software", amount: 10, month: day.slice(0, 7), day, status: "planned" });
  await ops.recordUpsert(human, "expense", "tools:2025-12-20", expense("2025-12-20"));
  await ops.recordUpsert(human, "expense", "tools:2026-01-02", expense("2026-01-02"));
  await db.update(schema.records).set({ createdAt: in2025 }).where(and(eq(schema.records.workspaceId, w.id), eq(schema.records.key, "tools:2026-01-02")));
  const fileIn = await ops.fileStore(human, { name: "beleg-2025.txt", mime: "text/plain", bytes: new TextEncoder().encode("Beleg"), origin: "upload" });
  const fileOut = await ops.fileStore(human, { name: "beleg-2026.txt", mime: "text/plain", bytes: new TextEncoder().encode("Beleg"), origin: "upload" });
  const fromInvoices = await ops.fileStore(human, { name: "rechnung.pdf", mime: "text/plain", bytes: new TextEncoder().encode("Rechnung"), origin: "mailbox", refs: [{ kind: "mail", key: "r1" }] });
  const fromInfo = await ops.fileStore(human, { name: "info.eml", mime: "text/plain", bytes: new TextEncoder().encode("Info"), origin: "mailbox", refs: [{ kind: "mail", key: "i1" }] });
  await db.update(schema.files).set({ createdAt: in2025 }).where(and(eq(schema.files.workspaceId, w.id)));
  await db.update(schema.files).set({ createdAt: new Date() }).where(eq(schema.files.id, fileOut.id));
  const docIn = await ops.documentCreate(human, { title: "Abschluss 2025", text: "Notizen" });
  const docOut = await ops.documentCreate(human, { title: "Plan 2026", text: "Notizen" });
  await db.update(schema.documents).set({ createdAt: in2025 }).where(eq(schema.documents.id, docIn.id));

  // Only what the company has, and a period that begins before it ends.
  const base = { areas: ["books", "budget", "files", "documents", "mail"], from: "2025-01-01", to: "2025-12-31" };
  await expect(ops.createAgentToken(human, "Tax", "read", { ...base, mailboxes: ["nobody@firma.de"] })).rejects.toThrow(/mailbox/);
  await expect(ops.createAgentToken(human, "Tax", "read", { ...base, contracts: ["nothing"] })).rejects.toThrow(/contract/);
  await expect(ops.createAgentToken(human, "Tax", "read", { ...base, from: "2025-12-31", to: "2025-01-01" })).rejects.toThrow(/begin/);
  const token = await ops.createAgentToken(human, "Tax", "read", { ...base, mailboxes: ["Rechnungen@firma.de"], contracts: ["stock", "expense"] });
  const ctx = (await ops.resolveAgentToken(token))!;
  expect(ctx.scope).toMatchObject({ mailboxes: ["rechnungen@firma.de"], contracts: ["expense", "stock"], from: "2025-01-01", to: "2025-12-31" });
  const { client, close } = await mcpClient(ctx);
  const json = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: Boolean(r.isError), text: r.content[0]?.text ?? "", json: r.isError ? null : JSON.parse(r.content[0].text) };
  };
  expect((await json("briefing")).json.access).toMatchObject({ mailboxes: ["rechnungen@firma.de"], contracts: ["expense", "stock"], period: { from: "2025-01-01", to: "2025-12-31" } });

  // Mail: one mailbox, one year, from the archive only; the rest is not found.
  expect((await json("mail_accounts")).json.map((b: { email: string }) => b.email)).toEqual(["Rechnungen@Firma.de"]);
  expect((await json("mail_search", { query: "Rechnung", live: true })).json.messages.map((m: { id: string }) => m.id)).toEqual(["r1"]);
  expect((await json("mail_thread", { thread: "t1" })).json.messages.map((m: { id: string }) => m.id)).toEqual(["r1"]);
  for (const id of ["i1", "r2"]) expect(await json("mail_read", { id })).toMatchObject({ isError: true, text: expect.stringMatching(/not found/) });
  // The founder's own view is not narrowed.
  expect((await ops.mailArchiveSearch(w.id, { query: "Rechnung" })).messages.length).toBe(3);

  // Records: one kind, made within the period.
  expect((await json("record_query", { contract: "stock" })).json.map((r: { key: string }) => r.key)).toEqual(["SKU-OLD"]);
  expect((await json("record_query", { contract: "order" })).json).toEqual([]);
  expect((await json("record_query", { contract: "expense" })).json.map((r: { key: string }) => r.key)).toEqual(["tools:2025-12-20"]);

  // Files: made within the period, and of mail only what came from its mailbox.
  const files = (await json("file_list")).json.map((f: { id: string }) => f.id);
  expect(files.sort()).toEqual([fileIn.id, fromInvoices.id].sort());
  for (const id of [fileOut.id, fromInfo.id]) expect(await json("file_read", { id })).toMatchObject({ isError: true, text: expect.stringMatching(/not found/) });
  expect((await json("file_read", { id: fileIn.id })).json.name).toBe("beleg-2025.txt");

  // Documents: made within the period.
  expect((await json("document_list")).json.map((d: { id: string }) => d.id)).toEqual([docIn.id]);
  expect(await json("document_read", { id: docOut.id })).toMatchObject({ isError: true, text: expect.stringMatching(/not found/) });

  // Budget: months within the period, and no history before it.
  expect(await json("budget_read")).toMatchObject({ isError: true, text: expect.stringMatching(/2025-01-01 to 2025-12-31/) });
  expect((await json("budget_read", { month: "2025-06" })).isError).toBe(false);
  const entries = await json("budget_read", { month: "2025-02", budget: "spend_tools_month" });
  expect(entries.json.history.map((h: { month: string }) => h.month)).toEqual(["2025-01"]);
  await close();

  // The journal is the history of what it may see: its objects (whenever changed), files and documents, nothing else.
  await ops.recordUpsert(human, "stock", "SKU-OLD", { sku: "SKU-OLD", quantity: 4 });
  // An object that was removed keeps its history, judged by the day its entries carry.
  await ops.recordUpsert(human, "expense", "tools:2025-11-05", expense("2025-11-05"));
  await ops.recordRemove(human, "expense", "tools:2025-11-05", "entered twice");
  await ops.recordUpsert(human, "expense", "tools:2026-03-01", expense("2026-03-01"));
  await ops.recordRemove(human, "expense", "tools:2026-03-01", "entered twice");
  const { client: c3, close: close3 } = await mcpClient(ctx);
  const read = async (name: string, args: Record<string, unknown> = {}) => JSON.parse(((await c3.callTool({ name, arguments: args })) as { content: { text: string }[] }).content[0].text) as { type: string; refs: { kind: string; key: string }[] }[];
  const seen = ((await read("journal_query", { limit: 200 })) as unknown as { entries: { type: string; refs: { kind: string; key: string }[] }[] }).entries.map((e) => `${e.type} ${e.refs.find((r) => ["stock", "expense", "file", "document"].includes(r.kind))?.key ?? ""}`).sort();
  expect(seen).toEqual([`document.created ${docIn.id}`, "expense.saved tools:2025-12-20", `file.stored ${fileIn.id}`, `file.stored ${fromInvoices.id}`, "stock.saved SKU-OLD", "stock.saved SKU-OLD", "expense.saved tools:2025-11-05", "expense.removed tools:2025-11-05"].sort());
  expect((await read("journal_trace", { kind: "stock", key: "SKU-OLD" })).length).toBe(2);
  expect((await read("journal_trace", { kind: "expense", key: "tools:2025-11-05" })).map((e) => e.type)).toEqual(["expense.saved", "expense.removed"]);
  expect(await read("journal_trace", { kind: "expense", key: "tools:2026-03-01" })).toEqual([]);
  expect(await read("journal_trace", { kind: "stock", key: "SKU-NEW" })).toEqual([]);
  expect(((await read("journal_search", { query: "SKU-NEW" })) as unknown as { entries: unknown[] }).entries).toEqual([]);
  expect(((await read("journal_search", { query: "SKU-OLD" })) as unknown as { entries: unknown[] }).entries.length).toBe(2);
  await close3();
  // Someone else's AI that only reads is given no work, so it is never nudged.
  await expect(ops.agentNudgeSet(human, ctx.accessId!, "https://hooks.example.com/tax")).rejects.toThrow(/not nudged/);
  // The founder's own journal is whole.
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "stock", key: "SKU-NEW" }], limit: 10 })).length).toBe(1);
  // An area with no history to cut out brings no journal.
  const budgetOnly = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Budget only", "read", { areas: ["budget"] })))!;
  const { client: c4, close: close4 } = await mcpClient(budgetOnly);
  expect((await c4.listTools()).tools.map((tool) => tool.name).filter((n) => n.startsWith("journal"))).toEqual([]);
  await close4();

  // Without Mail ticked it sees no mail anywhere, not even a mailbox's file among the files.
  const filesOnly = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Files only", "read", { areas: ["files"] })))!;
  expect((await ops.fileList(w.id, { scope: filesOnly.scope })).map((f) => f.id).sort()).toEqual([fileIn.id, fileOut.id].sort());
});
test("An application's own document is only fetched from the public internet", async () => {
  const { cimdUrlProblem, specialAddress } = await import("@/lib/cimd");
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) expect(specialAddress(ip), ip).toBe(true);
  for (const ip of ["8.8.8.8", "160.79.104.10", "2606:4700::1111"]) expect(specialAddress(ip), ip).toBe(false);
  expect(cimdUrlProblem("https://claude.ai/oauth/claude-code-client-metadata")).toBeNull();
  for (const bad of ["http://claude.ai/x", "https://claude.ai/", "https://claude.ai/a#b", "https://u:p@claude.ai/a", "https://127.0.0.1/a", "https://claude.ai/a/../b", "nope"]) expect(cimdUrlProblem(bad), bad).not.toBeNull();
});
test("An application's document is trusted when it can prove itself by PKCE alone, as ChatGPT's says it can", async () => {
  const { cimdFromDocument } = await import("@/lib/cimd");
  const id = "https://chatgpt.com/oauth/client.json";
  // ChatGPT's document as it was served on 2026-12-07: its own method is private_key_jwt, and it supports none.
  const chatgpt = { client_id: id, client_uri: "https://chatgpt.com/", redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"], token_endpoint_auth_method: "private_key_jwt", token_endpoint_auth_methods_supported: ["none", "private_key_jwt"], grant_types: ["authorization_code", "refresh_token", "urn:ietf:params:oauth:grant-type:jwt-bearer"], response_types: ["code"], client_name: "ChatGPT", token_endpoint_auth_signing_alg: "RS256", jwks_uri: "https://chatgpt.com/oauth/jwks.json" };
  const client = cimdFromDocument(id, chatgpt)!;
  expect(client).toEqual({ id, name: "ChatGPT", redirectUris: ["https://chatgpt.com/connector_platform_oauth_redirect"] });
  expect(ops.redirectAllowed(client, "https://chatgpt.com/connector_platform_oauth_redirect")).toBe(true);
  expect(ops.redirectAllowed(client, "https://chatgpt.com/elsewhere")).toBe(false);
  // Without a method it is a public client; one that can only prove itself by a secret or a key is not trusted.
  expect(cimdFromDocument(id, { client_id: id, client_name: "App", redirect_uris: ["https://a.example/cb"] })).not.toBeNull();
  expect(cimdFromDocument(id, { ...chatgpt, token_endpoint_auth_methods_supported: ["private_key_jwt"] })).toBeNull();
  expect(cimdFromDocument(id, { ...chatgpt, token_endpoint_auth_methods_supported: undefined })).toBeNull();
  expect(cimdFromDocument(id, { ...chatgpt, client_id: "https://chatgpt.com/other.json" })).toBeNull();
  expect(cimdFromDocument(id, null)).toBeNull();
});
test("An invitation: the founder decides what someone else's AI sees, the invited person signs in with that address and only accepts", async () => {
  const w = await ops.ensureWorkspace({ id: "u-invite", email: "invite@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const scope = { areas: ["books", "budget"], from: "2025-01-01", to: "2025-12-31" };
  await expect(ops.invitationCreate({ workspaceId: w.id, actor: "agent:Grok" }, { email: "tax@kanzlei.de", scope })).rejects.toThrow(/founder/);
  await expect(ops.invitationCreate(human, { email: "nope", scope })).rejects.toThrow(/email address/);
  await expect(ops.invitationCreate(human, { email: "tax@kanzlei.de", scope: { areas: [] } })).rejects.toThrow(/area/);
  const inv = await ops.invitationCreate(human, { email: " Tax@Kanzlei.de ", name: "Tax advisor", scope });
  await expect(ops.invitationCreate(human, { email: "tax@kanzlei.de", scope })).rejects.toThrow(/already invited/);
  expect((await ops.invitationList(w.id)).map((i) => [i.email, i.name, i.acceptedAt])).toEqual([["tax@kanzlei.de", "Tax advisor", null]]);
  expect(await ops.invitationByCode(inv.code)).toMatchObject({ company: w.name, email: "tax@kanzlei.de" });
  // Its address is a resource of its own; a team member's address stays what it was.
  const { inviteOfResource, roleOfResource } = await import("@/lib/oauth");
  expect(inviteOfResource(`https://x.example/api/mcp/i/${inv.code}`, "https://x.example/api/mcp")).toBe(inv.code);
  expect(inviteOfResource("https://x.example/api/mcp/i/short", "https://x.example/api/mcp")).toBeNull();
  expect(roleOfResource("https://x.example/api/mcp/ops", "https://x.example/api/mcp")).toBe("ops");

  const client = await ops.oauthClientRegister({ name: "Claude", redirectUris: ["https://claude.ai/api/mcp/auth_callback"] });
  const { createHash } = await import("node:crypto");
  const verifier = "w".repeat(50);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const redirectUri = "https://claude.ai/api/mcp/auth_callback";
  const ask = { code: inv.code, client, redirectUri, challenge };
  // Only the invited address, vouched for by the sign-in provider.
  await expect(ops.invitationAccept({ email: "someone@else.de", verified: true }, ask)).rejects.toThrow(/tax@kanzlei.de/);
  await expect(ops.invitationAccept({ email: "tax@kanzlei.de", verified: false }, ask)).rejects.toThrow(/confirms/);
  const guest = { email: "TAX@kanzlei.de", verified: true };
  const tokens = await ops.oauthExchange({ code: await ops.invitationAccept(guest, ask), verifier, clientId: client.id, redirectUri });
  const ctx = (await ops.resolveAgentToken(tokens.access_token))!;
  expect(ctx).toMatchObject({ workspaceId: w.id, readOnly: true, scope: { areas: ["budget", "books"], from: "2025-01-01", to: "2025-12-31" } });
  const [access] = await ops.listAgentTokens(w.id, { all: true });
  expect(access).toMatchObject({ name: "Tax advisor", access: "read" });
  expect((await ops.invitationList(w.id))[0]).toMatchObject({ accessId: access.id });
  // Its own address lets only that access in.
  expect(await ops.ctxForInvitation(ctx, inv.code)).toBe(ctx);
  const other = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok", "read")))!;
  expect(await ops.ctxForInvitation(other, inv.code)).toBeNull();
  // The founder narrows it later; the invitation keeps step, and never widens to everything.
  await ops.agentTokenScope(human, access.id, { areas: ["books"] });
  expect((await ops.invitationList(w.id))[0].scope).toEqual({ areas: ["books"] });
  await expect(ops.agentTokenScope(human, access.id, null)).rejects.toThrow(/only some areas/);
  // Changed on the invitation: the invitation and the access it made see the same.
  await ops.invitationScope(human, (await ops.invitationList(w.id))[0].id, { areas: ["books", "budget"] });
  expect((await ops.resolveAgentToken(tokens.access_token))!.scope).toEqual({ areas: ["budget", "books"] });
  await ops.invitationScope(human, (await ops.invitationList(w.id))[0].id, { areas: ["books"] });
  // Accepting again (a new connection) replaces the access it made before.
  const again = await ops.oauthExchange({ code: await ops.invitationAccept(guest, ask), verifier, clientId: client.id, redirectUri });
  expect(await ops.resolveAgentToken(tokens.access_token)).toBeNull();
  expect((await ops.resolveAgentToken(again.access_token))!.scope).toEqual({ areas: ["books"] });
  // Taken back: the address stops working and the access ends.
  const id = (await ops.invitationList(w.id))[0].id;
  await expect(ops.invitationRevoke({ workspaceId: w.id, actor: "agent:Grok" }, id)).rejects.toThrow(/founder/);
  await ops.invitationRevoke(human, id);
  expect(await ops.resolveAgentToken(again.access_token)).toBeNull();
  expect(await ops.invitationByCode(inv.code)).toBeNull();
  await expect(ops.invitationAccept(guest, ask)).rejects.toThrow(/taken back/);
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "invitation", key: id }], limit: 20 })).map((e) => e.type).sort()).toEqual(["access.created", "access.created", "invitation.accepted", "invitation.accepted", "invitation.created", "invitation.revoked", "invitation.scoped", "invitation.scoped"].sort());
});
test("A full package is said on the consent page, and the yes takes away the access chosen for the new one", async ({ onTestFinished }) => {
  // No package counts accesses today; what happens where one does still has to hold.
  const { PLANS } = await import("../plans");
  PLANS[0].agents = 1;
  onTestFinished(() => void (PLANS[0].agents = null));
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const { createHash } = await import("node:crypto");
  const db = await getDb();
  const w = await ops.ensureWorkspace({ id: "u-room", email: "room@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:R", locale: "en" as const };
  await db.update(schema.workspaces).set({ trialUntil: new Date(Date.now() - 1000) }).where(eq(schema.workspaces.id, w.id));
  expect(await ops.agentRoom(w.id)).toMatchObject({ plan: "start", used: 0, limit: 1, full: false, accesses: [], neverUsed: [] });

  // A connection that broke off halfway still leaves an access, never used, and it takes the one place.
  await ops.createAgentToken(human, "Codex 2");
  const room = await ops.agentRoom(w.id);
  expect(room).toMatchObject({ used: 1, limit: 1, full: true, neverUsed: ["Codex 2"] });
  const unused = room.accesses[0];
  expect(unused).toMatchObject({ name: "Codex 2", lastUsedAt: null });

  const client = await ops.oauthClientRegister({ name: "ChatGPT", redirectUris: ["https://chatgpt.com/connector_platform_oauth_redirect"] });
  const verifier = "w".repeat(50);
  const ask = { client, redirectUri: client.redirectUris[0], challenge: createHash("sha256").update(verifier).digest("base64url"), access: "write" as const };
  await expect(ops.oauthApprove(human, ask)).rejects.toBeInstanceOf(ops.PlanLimit);
  // A refusal for any other reason takes nothing away, and neither does an access that is not this company's.
  await expect(ops.oauthApprove(human, { ...ask, challenge: "short", replace: unused.id })).rejects.toThrow(/PKCE/);
  await expect(ops.oauthApprove(human, { ...ask, replace: "nope" })).rejects.toThrow(/No such access/);
  expect((await ops.agentRoom(w.id)).neverUsed).toEqual(["Codex 2"]);

  // The yes with the access chosen: it goes, journalled, and the new one comes in through the exchange.
  const code = await ops.oauthApprove(human, { ...ask, replace: unused.id });
  expect((await ops.journalQuery(w.id, { type: "access.revoked", limit: 1 }))[0].details).toMatchObject({ name: "Codex 2", tokenId: unused.id });
  await ops.oauthExchange({ code, verifier, clientId: client.id, redirectUri: ask.redirectUri });
  const after = await ops.agentRoom(w.id);
  expect(after).toMatchObject({ used: 1, full: true });
  expect(after.accesses.map((a) => a.name)).toEqual(["ChatGPT"]);
});
test("A team member has an address of its own: approved as that member, refused for another, and it can be removed", async () => {
  const w = await ops.ensureWorkspace({ id: "u-role-address", email: "role@b.c" }, "en");
  const ws = w.id;
  const human = { workspaceId: ws, actor: "human:Test", locale: "en" as const };
  await ops.skillStandardSet(human);
  const client = await ops.oauthClientRegister({ name: "Some AI", redirectUris: ["https://ai.example/callback"] });
  const verifier = "v".repeat(50);
  const challenge = (await import("node:crypto")).createHash("sha256").update(verifier).digest("base64url");
  const ask = { client, redirectUri: "https://ai.example/callback", challenge, access: "write" as const };

  // A member this company does not have is refused before any code exists.
  await expect(ops.oauthApprove(human, { ...ask, roleKey: "nobody" })).rejects.toThrow(/does not exist/);

  const code = await ops.oauthApprove(human, { ...ask, roleKey: "support" });
  const tokens = await ops.oauthExchange({ code, verifier, clientId: client.id, redirectUri: ask.redirectUri });
  const ctx = (await ops.resolveAgentToken(tokens.access_token))!;
  expect(ctx.roleKey).toBe("support");
  expect(await ops.ctxForRole(ctx, "support")).toMatchObject({ roleKey: "support" });
  expect(await ops.ctxForRole(ctx, "shipping")).toBeNull();
  expect(await ops.journalQuery(ws, { type: "access.approved", refs: [{ kind: "role", key: "support" }] })).toHaveLength(1);

  // An access for the whole co-founder acts as the member whose address it is used at, if there is such a member.
  const whole = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Whole", "write")))!;
  expect(await ops.ctxForRole(whole, "shipping")).toMatchObject({ roleKey: "shipping" });
  expect(await ops.ctxForRole(whole, "nobody")).toBeNull();
  expect(await ops.roleNamed(ws, "Not A Key")).toBeNull();

  // The co-founder sets a member itself, through its own tool, but can only propose to remove one.
  const agentCtx = { workspaceId: ws, actor: "agent:Test", locale: "en" as const };
  const { client: viaTool, close: closeTool } = await mcpClient(agentCtx);
  const [aSkill] = (await ops.skillList(ws)).map((k) => k.key);
  const made = JSON.parse(((await viaTool.callTool({ name: "team_save", arguments: { name: "Night Shift", description: "Looks after returns at night", skills: [aSkill, "no_such_skill"], reason: "Returns pile up overnight" } })).content as { text: string }[])[0].text);
  expect(made).toMatchObject({ key: "night_shift", skills: [aSkill] });
  const listed = JSON.parse(((await viaTool.callTool({ name: "team_list", arguments: {} })).content as { text: string }[])[0].text) as { key: string; name: string; connect: { name: string; address: string } }[];
  expect(listed.map((r) => r.key)).toContain("night_shift");
  // What the founder enters in their AI for a member: a name that begins like the co-founder's own connector, and the member's address.
  const night = listed.find((r) => r.key === "night_shift")!;
  expect(night.connect.name).toMatch(/ · /);
  expect(night.connect).toEqual({ name: ops.memberConnectorName(night.name), address: expect.stringMatching(/\/api\/mcp\/night_shift$/) });
  await expect(ops.roleRemovePropose(agentCtx, "nobody", "x")).rejects.toThrow(/does not exist/);
  const asked = JSON.parse(((await viaTool.callTool({ name: "team_remove", arguments: { key: "night_shift", reason: "Returns are handled in the morning now" } })).content as { text: string }[])[0].text);
  expect(asked).toMatchObject({ removed: false, proposed: true, status: "open" });
  expect((await ops.roleList(ws)).map((r) => r.key)).toContain("night_shift");
  await expect(ops.itemResolve(agentCtx, asked.id, "done", "yes")).rejects.toThrow(/Only the human/);
  const [proposedGone] = await ops.journalQuery(ws, { type: "role.removal_proposed", refs: [{ kind: "role", key: "night_shift" }] });
  expect(proposedGone.details).toMatchObject({ role: { key: "night_shift" }, reason: "Returns are handled in the morning now" });
  await ops.itemResolve(human, asked.id, "done", "");
  expect((await ops.roleList(ws)).map((r) => r.key)).not.toContain("night_shift");
  const [byYes] = await ops.journalQuery(ws, { type: "role.removed", refs: [{ kind: "role", key: "night_shift" }] });
  expect(byYes.actor).toMatch(/^human:/);
  // A no leaves the member where it is.
  const again = await ops.roleRemovePropose(agentCtx, "support", "Not needed");
  await ops.itemResolve(human, again.id, "declined", "It stays");
  expect((await ops.roleList(ws)).map((r) => r.key)).toContain("support");
  await closeTool();

  // Removing the member ends its access, frees its timetable entries and leaves what it was in the journal.
  await ops.roleRemove(human, "support");
  expect((await ops.roleList(ws)).map((r) => r.key)).not.toContain("support");
  expect(await ops.resolveAgentToken(tokens.access_token)).toBeNull();
  expect((await ops.scheduleList(ws)).filter((p) => p.roleKey === "support")).toEqual([]);
  const [gone] = await ops.journalQuery(ws, { type: "role.removed", refs: [{ kind: "role", key: "support" }] });
  expect(gone.details).toMatchObject({ before: { key: "support" } });
  await expect(ops.roleRemove(human, "support")).rejects.toThrow(/does not exist/);
});
test("Skills are also served the way applications load them by themselves, with the company's rules inside", async () => {
  const w = await ops.ensureWorkspace({ id: "u-skill-docs", email: "skills@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.skillStandardSet(human);
  const docs = await ops.skillDocuments(w.id);
  // The work contract comes first, then one document per active skill.
  expect(docs).toHaveLength(ops.SETUP.skills + 1);
  expect(docs[0]).toMatchObject({ key: "work_contract", name: "work-contract" });
  expect(docs[0].markdown).toContain(ops.WORK_CONTRACT);
  const refund = docs.find((d) => d.key === "handle_return")!;
  expect(refund.name).toBe("handle-return");
  expect(refund.markdown.startsWith("---\nname: handle-return\ndescription: ")).toBe(true);
  expect(refund.markdown).toContain("This company's rules for this work");
  // A team member gets its own skills only.
  const support = await ops.skillDocuments(w.id, "support");
  expect(support.length).toBeGreaterThan(1);
  expect(support.length).toBeLessThan(docs.length);
  expect(support[0].key).toBe("work_contract");

  // Through the server: listed, fetched and read as a resource; the tools are still all there.
  const { client, close } = await mcpClient({ workspaceId: w.id, actor: "agent:Test", locale: "en" });
  // The client's own helper checks every entry and file against the specification (frontmatter, size, digest).
  const { SkillsClient } = await import("@modelcontextprotocol/client/ext/skills");
  const skills = new SkillsClient(client);
  expect(skills.supported).toBe(true);
  const listed = await skills.list();
  const entry = listed.skills.find((k) => k.frontmatter.name === "handle-return")!;
  expect(listed.skills).toHaveLength(docs.length);
  const file = await skills.read(entry);
  expect(file.verified).toBe(true);
  expect(refund.markdown.endsWith(file.body ?? "\u0000")).toBe(true);
  expect((await client.listTools()).tools.length).toBeGreaterThan(40);
  await close();
});
test("Questions in the chat: a request as a form, an approval as a link to the app, and nobody answers their own approval", async () => {
  const w = await ops.ensureWorkspace({ id: "u-chat-ask", email: "ask@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const text = (r: unknown) => JSON.parse((r as { content: { text: string }[] }).content[0].text);
  const shown: { mode?: string; message: string; url?: string }[] = [];
  const { client, close } = await mcpClient(agentCtx, { answer: (asked) => (shown.push(asked), asked.mode === "url" ? { action: "accept" } : { action: "accept", content: { supplier: "Mahlwerk", pieces: 40 } }) }, "https://cofounder.example");

  // A request with fields is asked in the chat and comes back answered, recorded as answered there.
  const asked = text(await client.callTool({ name: "desk_ask", arguments: { kind: "request", title: "Which supplier?", fields: [{ name: "supplier", label: "Supplier", type: "text", required: true }, { name: "pieces", label: "Pieces", type: "number" }] } }));
  expect(asked).toMatchObject({ status: "done", answers: { supplier: "Mahlwerk", pieces: 40 } });
  expect(shown[0]).toMatchObject({ message: "Which supplier?" });
  const [entry] = await ops.journalQuery(w.id, { type: "inbox.request.done", refs: [{ kind: "item", key: asked.id }] });
  expect(entry).toMatchObject({ actor: "agent:Test", details: { via: "chat form" } });
  expect(await ops.itemList(w.id, "to_human")).toHaveLength(1); // asked once, although the call ran twice

  // An approval is never decided in the chat: the human gets a link to the app, and it stays open until they decide there.
  const approval = text(await client.callTool({ name: "desk_ask", arguments: { kind: "approval", title: "Refund 89 euro?" } }));
  expect(shown[1]).toMatchObject({ mode: "url", url: "https://cofounder.example/desk" });
  expect(approval).toMatchObject({ kind: "approval", status: "open" });
  // The agent cannot say yes to it itself, by either way.
  const self = (await client.callTool({ name: "desk_resolve", arguments: { id: approval.id, status: "done", response: "yes" } })) as { isError?: boolean };
  expect(self.isError).toBe(true);
  await expect(ops.itemAnswerInChat(agentCtx, approval.id, { answer: "yes" })).rejects.toThrow(/approval is given in the app/);
  expect((await ops.itemGet(w.id, approval.id))!.status).toBe("open");
  await ops.itemResolve(human, approval.id, "done", "ok");

  // A secret is never asked in a chat form, and an application that shows no forms gets the question on the desk as before.
  const secret = text(await client.callTool({ name: "desk_ask", arguments: { kind: "request", title: "API key?", fields: [{ name: "key", label: "Key", type: "secret" }] } }));
  expect(secret.status).toBe("open");
  expect(shown).toHaveLength(2);
  await close();
  const plain = await mcpClient(agentCtx);
  expect(text(await plain.client.callTool({ name: "desk_ask", arguments: { kind: "request", title: "Anything?" } })).status).toBe("open");
  await plain.close();
});
test("Fetching from the public internet only: https, a named host, no private address, checked again on every redirect, with a ceiling", async () => {
  const { fetchPublic, guardedLookup, publicGet, publicUrlProblem, PublicFetchError, specialAddress } = await import("@/lib/public-fetch");
  for (const bad of ["http://example.com/a.png", "ftp://example.com/a", "https://127.0.0.1/a", "https://[::1]/a", "https://10.0.0.8/a", "https://localhost/a", "https://intranet/a", "https://printer.local/a", "https://user:pw@example.com/a", "https://example.com:8443/a", "file:///etc/passwd", "nonsense"]) expect(publicUrlProblem(bad), bad).not.toBeNull();
  expect(publicUrlProblem("https://cdn.example.com/a.png?sig=1")).toBeNull();
  for (const ip of ["::ffff:7f00:1", "::127.0.0.1", "2002:0a00:0001::1"]) expect(specialAddress(ip), ip).toBe(true);

  // The lookup the connection is made with refuses a name as soon as one of its addresses is not public.
  const resolve = (addresses: string[]) => new Promise<{ err: Error | null; address?: unknown }>((done) => guardedLookup(((_h: string, _o: object, cb: (e: Error | null, a: { address: string; family: number }[]) => void) => cb(null, addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })))) as never)("x.example", {}, ((err: Error | null, address: unknown) => done({ err, address })) as never));
  expect((await resolve(["93.184.216.34"])).address).toBe("93.184.216.34");
  for (const answer of [["10.0.0.1"], ["93.184.216.34", "127.0.0.1"], ["169.254.169.254"], ["fd00::1"], []]) expect((await resolve(answer)).err, answer.join()).toBeInstanceOf(PublicFetchError);

  // The real connection uses that lookup: a name that resolves to this machine reaches nothing, although something listens there.
  const { createServer } = await import("node:net");
  let reached = 0;
  const local = createServer((socket) => { reached++; socket.destroy(); });
  await new Promise<void>((ready) => local.listen(0, "127.0.0.1", ready));
  const toLoopback = ((_h: string, o: { all?: boolean }, cb: (e: Error | null, a: unknown, f?: number) => void) => (o.all ? cb(null, [{ address: "127.0.0.1", family: 4 }]) : cb(null, "127.0.0.1", 4))) as never;
  await expect(publicGet(toLoopback)(new URL(`https://files.example.com:${(local.address() as { port: number }).port}/a.png`), AbortSignal.timeout(3000))).rejects.toBeInstanceOf(PublicFetchError);
  expect(reached).toBe(0);
  local.close();

  // The network is never touched here: each test hands in what the other side answers.
  const body = (bytes: Uint8Array[]) => ({ async *[Symbol.asyncIterator]() { yield* bytes; } });
  const seen: string[] = [];
  const net = (answers: Record<string, { status: number; headers?: Record<string, string>; chunks?: Uint8Array[] }>) => async (url: URL) => {
    seen.push(url.href);
    const a = answers[url.href];
    if (!a) throw Object.assign(new Error("no route"), { code: "ENOTFOUND" });
    return { status: a.status, headers: a.headers ?? {}, body: body(a.chunks ?? []) };
  };
  const limits = { maxBytes: 10 };
  const ok = await fetchPublic("https://a.example/x.png", limits, net({ "https://a.example/x.png": { status: 302, headers: { location: "https://cdn.example/y?sig=1" } }, "https://cdn.example/y?sig=1": { status: 200, headers: { "content-type": "Image/PNG; charset=binary" }, chunks: [new Uint8Array([1, 2]), new Uint8Array([3])] } }));
  expect(ok).toMatchObject({ contentType: "image/png", url: "https://cdn.example/y?sig=1" });
  expect([...ok.bytes]).toEqual([1, 2, 3]);

  seen.length = 0;
  await expect(fetchPublic("http://a.example/x", limits, net({}))).rejects.toThrow(/only https/);
  await expect(fetchPublic("https://192.168.1.10/x", limits, net({}))).rejects.toThrow(/not an IP address/);
  expect(seen).toEqual([]); // refused before anything was asked
  // A redirect to plain http or into a private network is not followed.
  await expect(fetchPublic("https://a.example/x", limits, net({ "https://a.example/x": { status: 301, headers: { location: "http://a.example/x" } } }))).rejects.toThrow(/redirects to an address that is refused/);
  await expect(fetchPublic("https://a.example/x", limits, net({ "https://a.example/x": { status: 307, headers: { location: "https://169.254.169.254/latest/meta-data" } } }))).rejects.toThrow(/redirects to an address that is refused/);
  expect(seen).toEqual(["https://a.example/x", "https://a.example/x"]);
  await expect(fetchPublic("https://a.example/1", { maxBytes: 10, maxRedirects: 2 }, net({ "https://a.example/1": { status: 302, headers: { location: "/2" } }, "https://a.example/2": { status: 302, headers: { location: "/3" } }, "https://a.example/3": { status: 302, headers: { location: "/4" } } }))).rejects.toThrow(/too many redirects/);
  // Too large, whether the other side says so or not; and anything but 200 is no file.
  await expect(fetchPublic("https://a.example/big", limits, net({ "https://a.example/big": { status: 200, headers: { "content-length": "11" } } }))).rejects.toThrow(/larger than/);
  await expect(fetchPublic("https://a.example/big", limits, net({ "https://a.example/big": { status: 200, chunks: [new Uint8Array(6), new Uint8Array(6)] } }))).rejects.toThrow(/larger than/);
  await expect(fetchPublic("https://a.example/gone", limits, net({ "https://a.example/gone": { status: 404 } }))).rejects.toThrow(/status 404/);
  await expect(fetchPublic("https://a.example/none", limits, net({}))).rejects.toThrow(/could not be fetched \(ENOTFOUND\)/);
  await expect(fetchPublic("https://a.example/slow", { maxBytes: 10, timeoutMs: 20 }, (_url, signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))))).rejects.toThrow(/did not answer in time/);
});
test("One connector per company: it carries the company's name, and the briefing says whose work it is", async () => {
  // Until the company has a name of its own the connector is the plain brand; then the name goes with it.
  expect(ops.connectorName("Mein Shop")).toBe(BRAND);
  expect(ops.connectorName("My shop")).toBe(BRAND);
  expect(ops.connectorName("  ")).toBe(BRAND);
  expect(ops.connectorName("Camper-App")).toBe(`${BRAND} Camper-App`);
  // The first day offers a name read off the sign-in address, and none for a shared mail service.
  expect(ops.companyNameFromEmail("info@kaffee-huber.de")).toBe("Kaffee Huber");
  expect(ops.companyNameFromEmail("anna@mail.roesterei_nord.com")).toBe("Roesterei Nord");
  expect(ops.companyNameFromEmail("sam@camperapp.co.uk")).toBe("Camperapp");
  expect(ops.companyNameFromEmail("anna.b@gmail.com")).toBeNull();
  expect(ops.companyNameFromEmail("x@GMX.de")).toBeNull();
  expect(ops.companyNameFromEmail(null)).toBeNull();
  expect(ops.companyNameFromEmail("no-at-sign")).toBeNull();
  expect(ops.withConnector("Get your briefing from {connector} and get going.", "SideOffice Camper-App")).toBe("Get your briefing from SideOffice Camper-App and get going.");
  const w = await ops.ensureWorkspace({ id: "u-one-company", email: "one@company.example" }, "en");
  const b = (await ops.briefing(w.id)) as { youWorkFor: { company: string; connector: string; only: string } };
  expect(b.youWorkFor).toMatchObject({ company: "My shop", connector: BRAND, only: expect.stringContaining("This company only") });
  // Every text that names the connector is filled in where it is shown, so no placeholder reaches a page.
  const { en } = await import("@/i18n/en");
  const { de } = await import("@/i18n/de");
  for (const t of [en, de]) {
    for (const text of [t.connect.guide.stepOpen, t.connect.guide.agentPrompt, t.connect.guide.startFirst, t.connect.guide.startRegular, t.connect.guide.regular, ...t.connect.steps, t.desk.start.connect[1], t.desk.nudge]) expect(ops.withConnector(text, "X")).not.toContain("{connector}");
  }
});
test("A second account of the same AI is an access of its own, numbered so the two are told apart", async () => {
  const { createHash } = await import("node:crypto");
  const w = await ops.ensureWorkspace({ id: "u-two-groks", email: "groks@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test" };
  const client = await ops.oauthClientRegister({ name: "Grok", redirectUris: ["https://grok.com/callback"] });
  const verifier = "v".repeat(50);
  const ask = { client, redirectUri: "https://grok.com/callback", challenge: createHash("sha256").update(verifier).digest("base64url"), access: "write" as const };
  const connect = async () => ops.resolveAgentToken((await ops.oauthExchange({ code: await ops.oauthApprove(human, ask), verifier, clientId: client.id, redirectUri: ask.redirectUri })).access_token);
  const [first, second, third] = [await connect(), await connect(), await connect()];
  expect([first?.actor, second?.actor, third?.actor]).toEqual(["agent:Grok", "agent:Grok 2", "agent:Grok 3"]);
  expect((await ops.listAgentTokens(w.id)).map((t) => t.name).sort()).toEqual(["Grok", "Grok 2", "Grok 3"]);
});
test("A new access gets the core tools and opens more within what it may, never beyond; the founder switches it to every tool", async () => {
  const w = await ops.ensureWorkspace({ id: "u-core-tools", email: "core@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(human, "Run it.");
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok", "write", undefined, { tools: "core" })))!;
  expect(grok.tools).toEqual({ profile: "core", open: [] });
  const names = async (ctx: ops.Ctx) => {
    const { client, close } = await mcpClient(ctx);
    const list = (await client.listTools()).tools.map((t) => t.name);
    await close();
    return list;
  };
  const core = await names(grok);
  expect(core).toEqual(expect.arrayContaining(["briefing", "work_report", "skill_get", "desk_ask", "tools_more"]));
  expect(core).not.toContain("mail_send");
  expect(core.length).toBeLessThan(40); // small on purpose: what is rarely needed is opened with tools_more
  expect((await ops.listAgentTokens(w.id)).find((t) => t.id === grok.accessId)?.tools).toEqual({ profile: "core", open: [] });

  // tools_more lists the groups it may open; opening one is journalled and offered from the next request on.
  const { client, close } = await mcpClient(grok);
  const listed = JSON.parse(((await client.callTool({ name: "tools_more", arguments: {} })) as { content: { text: string }[] }).content[0].text);
  expect(listed.groups.map((g: { group: string }) => g.group)).toContain("mail");
  const refused = (await client.callTool({ name: "tools_more", arguments: { groups: ["support"] } })) as { isError?: boolean; content: { text: string }[] };
  expect(refused.isError).toBe(true);
  expect(refused.content[0].text).toContain("No such group");
  await client.callTool({ name: "tools_more", arguments: { groups: ["mail"], reason: "The founder asked for a mail." } });
  await close();
  const widened = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Other")))!;
  expect(widened.tools).toBeUndefined(); // made without a profile: every tool, as before
  const again = { ...grok, tools: (await ops.listAgentTokens(w.id)).find((t) => t.id === grok.accessId)!.tools! };
  expect(again.tools.open).toEqual(["mail"]);
  expect(await names(again)).toContain("mail_send");
  const [opened] = await ops.journalQuery(w.id, { type: "access.tools_opened", limit: 1 });
  expect(opened.details).toMatchObject({ tools: { open: ["mail"] }, before: { open: [] } });

  // A narrowed access has no profile and nothing to open; only the human switches an access.
  const scoped = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Tax", "read", { areas: ["books"] }, { tools: "core" })))!;
  expect(scoped.tools).toBeUndefined();
  expect(await names(scoped)).not.toContain("tools_more");
  await expect(ops.toolsOpen(scoped, ["mail"], ["mail"])).rejects.toThrow(/no tools to open/);
  await expect(ops.agentTokenTools(grok, grok.accessId!, "full")).rejects.toThrow(/Only the human/);
  await ops.agentTokenTools(human, grok.accessId!, "full");
  expect((await ops.listAgentTokens(w.id)).find((t) => t.id === grok.accessId)?.tools).toBeNull();
  const [set] = await ops.journalQuery(w.id, { type: "access.tools_set", limit: 1 });
  expect(set.details).toMatchObject({ tools: null, before: { profile: "core", open: ["mail"] } });
});
test("Tools an application does not list yet are called through tools_more; the move offers the move profile; reconnecting keeps what was opened", async () => {
  const { createHash } = await import("node:crypto");
  const w = await ops.ensureWorkspace({ id: "u-core-call", email: "core-call@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(human, "Run it.");
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok", "write", undefined, { tools: "core" })))!;
  const call = async (ctx: ops.Ctx, args: Record<string, unknown>) => {
    const { client, close } = await mcpClient(ctx);
    const out = (await client.callTool({ name: "tools_more", arguments: args })) as { isError?: boolean; content: { text: string }[] };
    await close();
    return { isError: !!out.isError, text: out.content[0].text };
  };
  // A tool of a group not opened is refused with the way to open it; an unknown one with the way to list.
  const shut = await call(grok, { call: { name: "team_save", arguments: { name: "Growth bot" } } });
  expect(shut.isError).toBe(true);
  expect(shut.text).toContain('groups ["team"]');
  expect((await call(grok, { call: { name: "support_read" } })).text).toContain("No tool support_read");
  expect((await call(grok, { call: { name: "tools_more" } })).isError).toBe(true);
  // Called directly from an older tool list, a tool not offered answers with the way to it.
  {
    const { client, close } = await mcpClient(grok);
    const direct = (await client.callTool({ name: "team_list", arguments: {} })) as { isError?: boolean; content: { text: string }[] };
    expect(direct.isError).toBe(true);
    expect(direct.content[0].text).toContain('tools_more { groups: ["team"] }');
    expect(((await client.callTool({ name: "no_such_tool", arguments: {} })) as { content: { text: string }[] }).content[0].text).toContain("tools_more lists the groups");
    await close();
  }
  // Opened, it runs by name in the next request, its arguments checked like a direct call, its reason journalled.
  const opened = await call(grok, { groups: ["team"], reason: "To mirror the bots." });
  expect(JSON.parse(opened.text).next).toContain("tools_more { call");
  const now = { ...grok, tools: (await ops.listAgentTokens(w.id)).find((t) => t.id === grok.accessId)!.tools! };
  expect((await call(now, { call: { name: "team_save", arguments: { key: 5 } } })).text).toContain("do not fit");
  const saved = await call(now, { call: { name: "team_save", arguments: { name: "Growth bot", skills: [] } }, reason: "Mirrored from Grok." });
  expect(saved).toEqual({ isError: false, text: expect.any(String) });
  expect((await ops.roleList(w.id)).map((r) => r.name)).toContain("Growth bot");
  // A read-only access may ask too; the tool it calls answers for itself.
  const reader = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Reader", "read", undefined, { tools: "core" })))!;
  expect((await call(reader, { call: { name: "briefing", arguments: { part: "team" } } })).isError).toBe(false);
  expect((await call(reader, { call: { name: "work_report", arguments: { agent: "Reader", done: "Read the whole briefing." } } })).text).toContain("read-only");

  // While the start runs alongside, a core access is offered the move profile (the import, not every tool); what it opened stays stored.
  const w2 = await ops.ensureWorkspace({ id: "u-core-move", email: "core-move@b.c" }, "en");
  const founder = { workspaceId: w2.id, actor: "human:Test", locale: "en" as const };
  await ops.simpleStartBegin(founder);
  const mover = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok", "write", undefined, { tools: "core" })))!;
  expect(mover.tools).toEqual({ profile: "core", open: [], move: true });
  const { client, close } = await mcpClient(mover);
  const names = (await client.listTools()).tools.map((t) => t.name);
  await close();
  // The founder's chats during the move are filed too (work_chat), so it is the one tool beyond the move itself.
  expect(names).toEqual(expect.arrayContaining(["briefing", "import_batch", "import_status", "work_report", "work_chat", "timetable_wake", "tools_more"]));
  expect(names).not.toContain("team_save");
  expect(names.length).toBeLessThanOrEqual(19);
  expect((await ops.listAgentTokens(w2.id)).find((t) => t.id === mover.accessId)?.tools).toEqual({ profile: "core", open: [] });

  // The same application removed and added back: the new access keeps the groups the last one opened.
  const client2 = await ops.oauthClientRegister({ name: "Grok", redirectUris: ["https://grok.com/cb"] });
  const verifier = "v".repeat(50);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const connect = async (clientId: string) => {
    const c = (await ops.oauthClientGet(clientId))!;
    const code = await ops.oauthApprove(human, { client: c, redirectUri: "https://grok.com/cb", challenge, access: "write", tools: "core" });
    return (await ops.resolveAgentToken((await ops.oauthExchange({ code, verifier, clientId, redirectUri: "https://grok.com/cb" })).access_token))!;
  };
  const first = await connect(client2.id);
  expect(first.tools).toEqual({ profile: "core", open: [] });
  await ops.toolsOpen(first, ["contact", "kpi"], ["contact", "kpi"]);
  // A fresh registration of the same application (as apps do when added again) is known by its name.
  const client3 = await ops.oauthClientRegister({ name: "Grok", redirectUris: ["https://grok.com/cb"] });
  const second = await connect(client3.id);
  expect(second.accessId).not.toBe(first.accessId);
  expect(second.tools).toEqual({ profile: "core", open: ["contact", "kpi"] });
});
test("The move's briefing is whole: its instructions are never cut, and it names no tool the move profile does not offer", async () => {
  const w = await ops.ensureWorkspace({ id: "u-move-brief", email: "move-brief@b.c" }, "de");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  await ops.simpleStartBegin(founder);
  // Enough open work that the rest of the briefing has to be cut around the instructions.
  for (let i = 0; i < 25; i++) await ops.itemCreate(founder, { direction: "to_agent", kind: "task", title: `Task ${i}`, body: "y".repeat(1500) });
  const grokKey = await ops.createAgentToken(founder, "Grok", "write", undefined, { tools: "core" });
  const grok = (await ops.resolveAgentToken(grokKey))!;
  const { client, close } = await mcpClient(grok);
  const offered = new Set((await client.listTools()).tools.map((t) => t.name));
  const every = new Set((await toolCatalog()).map((t) => t.name));
  const direct = await ops.briefing(w.id, undefined, grok.accessId);
  for (const part of [undefined, "all"]) {
    const text = ((await client.callTool({ name: "briefing", arguments: part ? { part } : {} })) as { content: { text: string }[] }).content[0].text;
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(14_000);
    const b = JSON.parse(text);
    expect(b.move).toBe(ops.MIRROR);
    expect(b.runningAlongside.what).toBe(ops.SIMPLE);
    expect(b.settlingIn).toEqual(JSON.parse(JSON.stringify(direct.settlingIn)));
    expect(b.workContract).toBe(ops.WORK_CONTRACT);
    // Every tool the instructions name is one this access is offered.
    const named = [...new Set([...text.matchAll(/\b[a-z]+_[a-z_]+\b/g)].map((m) => m[0]).filter((n) => every.has(n)))];
    expect(named.filter((n) => !offered.has(n)), part ?? "small").toEqual([]);
  }
  await close();
  expect(offered.has("timetable_wake")).toBe(true);
  expect(offered.has("desk_nudge_propose")).toBe(false);
  expect(JSON.parse(((await (await mcpClient(grok)).client.callTool({ name: "briefing", arguments: {} })) as { content: { text: string }[] }).content[0].text).tools.more).toBeUndefined();
  // Once the office is open, the core access is told by name which further groups it may open.
  await ops.shadowEnd(founder);
  // An access from before the opening is told once that its app holds an out-of-date tool list.
  const brief = async () => JSON.parse(((await (await mcpClient((await ops.resolveAgentToken(grokKey))!)).client.callTool({ name: "briefing", arguments: {} })) as { content: { text: string }[] }).content[0].text).tools;
  expect((await brief()).outdated).toMatch(/tools_more with call/);
  expect((await brief()).outdated).toBeUndefined();
  const open = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok 2", "write", undefined, { tools: "core" })))!;
  const c3 = (await mcpClient(open)).client;
  const more = JSON.parse(((await c3.callTool({ name: "briefing", arguments: {} })) as { content: { text: string }[] }).content[0].text).tools.more;
  expect(more.groups).toEqual(expect.arrayContaining([expect.stringMatching(/^team \(\d+\)$/)]));
  expect(more.how).toMatch(/tools_more/);
});
test("Every answer stays under the size apps cut at, and says what was cut; a time before an entry was made is not due", async () => {
  const { fitAnswer, ANSWER } = await import("../paging");
  const size = (v: unknown) => Buffer.byteLength(JSON.stringify(v, null, 1), "utf8");
  const small = { a: 1, list: [1, 2] };
  expect(fitAnswer(small)).toBe(small);
  const big = { title: "x", entries: Array.from({ length: 400 }, (_, i) => ({ id: i, text: "y".repeat(300) })), note: "z".repeat(9000) };
  const fitted = fitAnswer(big) as { _cut: string; entries: unknown[]; note: string };
  expect(size(fitted)).toBeLessThanOrEqual(ANSWER.maxBytes);
  expect(Object.keys(fitted)[0]).toBe("_cut");
  expect(fitted._cut).toMatch(/entries: the first \d+ of 400/);
  expect(fitted.note).toMatch(/cut at \d+ of 9000 characters/);
  // A list that is the whole answer is shortened too.
  const list = fitAnswer(Array.from({ length: 2000 }, (_, i) => ({ i, t: "w".repeat(50) }))) as { _cut: string; items: unknown[] };
  expect(size(list)).toBeLessThanOrEqual(ANSWER.maxBytes);
  expect(list.items.length).toBeGreaterThan(10);
  // Kept keys stay whole; what a part has whole is left out whole (no text of it cut), and the note names the whole
  // answer's ceiling; dates arrive as text, never as an empty object.
  const plan = "p".repeat(1400);
  const brief = { workContract: "w".repeat(3000), mandate: plan, openTasksFromHuman: Array.from({ length: 10 }, (_, i) => ({ id: String(i), body: "b".repeat(1500), dueAt: new Date("2026-12-01T10:00:00Z") })), upcoming: [{ dueAt: new Date("2026-12-02T10:00:00Z") }] };
  const fitBrief = fitAnswer(brief, ANSWER.maxBytes, { keep: ["workContract"], elsewhere: (k, a) => ("part" in a ? undefined : k === "openTasksFromHuman" ? 'briefing part "tasks"' : k === "mandate" ? 'briefing part "plan"' : undefined) }) as Record<string, unknown> & { _cut: string };
  expect(size(fitBrief)).toBeLessThanOrEqual(ANSWER.maxBytes);
  expect(fitBrief.workContract).toBe(brief.workContract);
  expect(fitBrief.mandate).toBe(plan);
  expect(fitBrief.openTasksFromHuman).toBeUndefined();
  expect(fitBrief._cut).toContain(`under ${Math.round(ANSWER.maxBytes / 1000)} KB`);
  expect(fitBrief._cut).toContain('openTasksFromHuman (briefing part "tasks")');
  expect(fitBrief._cut).not.toContain("limit and cursor");
  expect(fitBrief.upcoming).toEqual([{ dueAt: "2026-12-02T10:00:00.000Z" }]);
  // What the AI is told to do about something is never cut, however long, while the text beside it is.
  const told = fitAnswer({ gaps: Array.from({ length: 30 }, (_, i) => ({ key: `g${i}`, note: "n".repeat(900), do: "d".repeat(600) })) }) as { gaps: { note: string; do: string }[] };
  expect(told.gaps.every((g) => g.do.length === 600)).toBe(true);
  expect(told.gaps[0].note.length).toBeLessThan(900);
  // A part too long for one answer comes a page at a time, every item whole, until every list is through.
  const { pageWhole } = await import("../paging");
  const part = { part: "timetable", about: "x", takenOver: Array.from({ length: 35 }, (_, i) => ({ id: i, title: "t".repeat(400) })), dueFromTimetable: { upcoming: Array.from({ length: 34 }, (_, i) => ({ id: i, instructions: "i".repeat(600) })), dueNow: [] } };
  const seen = { takenOver: 0, upcoming: 0 };
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) {
    const p = pageWhole(part, ANSWER.maxBytes, cursor) as { takenOver: { title: string }[]; dueFromTimetable: { upcoming: { instructions: string }[] }; nextCursor?: string };
    expect(size(p)).toBeLessThanOrEqual(ANSWER.maxBytes);
    expect(p.takenOver.every((x) => x.title.length === 400) && p.dueFromTimetable.upcoming.every((x) => x.instructions.length === 600)).toBe(true);
    seen.takenOver += p.takenOver.length; seen.upcoming += p.dueFromTimetable.upcoming.length;
    if (!p.nextCursor) break;
    cursor = p.nextCursor;
  }
  expect(seen).toEqual({ takenOver: 35, upcoming: 34 });

  const w = await ops.ensureWorkspace({ id: "u-due-born", email: "due-born@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const tz = (await ops.getWorkspace(w.id)).timezone;
  const hhmm = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(Date.now() - 120_000));
  const entry = await ops.scheduleSave(human, { title: "Just made", recurrence: { freq: "daily", time: hhmm } });
  expect((await ops.scheduleDue(w.id)).dueNow.some((d) => d.scheduleId === entry.id)).toBe(false);
});
