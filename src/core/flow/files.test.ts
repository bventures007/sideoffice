import { expect, test } from "vitest";
import { mcpClient, toolCatalog } from "../mcp";
import * as ops from "../ops";
import { PNG_B64 } from "./setup";

test("The co-founder stores a file itself: a text, the bytes, or a public https address, and nothing else is fetched", async () => {
  const w = await ops.ensureWorkspace({ id: "u-filesave", email: "filesave@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const { client, close } = await mcpClient(bot);
  const tool = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: Boolean(r.isError), text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) };
  };
  const project = await ops.projectSave(human, { title: "Launch", steps: [{ title: "Store listing" }] });

  // A text becomes a file whose type follows its name, readable and searchable like any other.
  const note = await tool("file_save", { name: "plan.md", text: "# Launch plan\nThree posts.", reason: "the plan for the launch week" });
  expect(note.json).toMatchObject({ name: "plan.md", mime: "text/markdown", hasText: true, about: [] });
  expect((await tool("file_read", { id: note.json.id })).json.text).toContain("Three posts.");
  expect((await ops.journalQuery(w.id, { type: "file.stored", refs: [{ kind: "file", key: note.json.id }] }))[0]).toMatchObject({ actor: "agent:Test", details: { reason: "the plan for the launch week" } });
  expect((await ops.fileGet(w.id, note.json.id)).origin).toBe("agent");
  // A text never becomes a page: a name that says html is stored as plain text.
  expect((await tool("file_save", { name: "page.html", text: "<script>alert(1)</script>" })).json.mime).toBe("text/plain");

  // Bytes as base64, hung on the project at once.
  const picture = await tool("file_save", { name: "post.png", base64: PNG_B64, about: [{ kind: "project", key: project.id }] });
  expect(picture.json).toMatchObject({ mime: "image/png", size: 70, about: [{ kind: "project", key: project.id }] });
  expect((await tool("file_list", { about: { kind: "project", key: project.id } })).json.map((f: { id: string }) => f.id)).toEqual([picture.json.id]);
  expect((await ops.journalQuery(w.id, { type: "file.stored", refs: [{ kind: "project", key: project.id }] })).length).toBe(1);

  // Exactly one way in; ceilings; and a key that does not exist is refused before anything is stored.
  expect((await tool("file_save", { name: "x.txt", text: "a", base64: "YQ==" })).text).toContain("exactly one");
  expect((await tool("file_save", { name: "x.txt" })).text).toContain("exactly one");
  expect((await tool("file_save", { name: "x.txt", base64: "not base64!" })).text).toContain("not valid base64");
  await expect(ops.fileSave(bot, { name: "big.txt", text: "x".repeat(1_000_001) })).rejects.toThrow(/at most 1,000,000 characters/);
  await expect(ops.fileSave(bot, { name: "big.bin", base64: "A".repeat(7_000_000) })).rejects.toThrow(/at most 5\.0 MB/);
  // A checksum or an id is no name: the founder reads it on the desk.
  await expect(ops.fileSave(bot, { name: "45145c10cd163eafdb92ae9e561fce4cc1e23cf22539f870d2c73ab6b8de8d13.png", text: "x" })).rejects.toThrow(/says nothing to the founder/);
  await expect(ops.fileSave(bot, { name: "3f2b8a1c-9d4e-4f6a-8b7c-1e2d3f4a5b6c.jpg", text: "x" })).rejects.toThrow(/says nothing to the founder/);
  expect((await tool("file_save", { name: "x.txt", text: "a", about: [{ kind: "project", key: "00000000-0000-4000-8000-000000000000" }] })).text).toContain("not found");
  expect((await tool("file_save", { name: "x.txt", text: "a", about: [{ kind: "item", key: "nope" }] })).text).toContain("not found");

  // An address: only https on the public internet. These are refused without the network being asked.
  for (const [url, why] of [["http://example.com/a.png", "only https"], ["https://127.0.0.1/a.png", "not an IP address"], ["https://localhost/a.png", "public internet"], ["https://169.254.169.254/latest", "not an IP address"], ["file:///etc/passwd", "only https"]]) {
    const refused = await tool("file_save", { name: "a.png", url });
    expect(refused.isError, url).toBe(true);
    expect(refused.text, url).toContain(why);
    expect(refused.text).toContain("Only https addresses on the public internet");
  }
  // What the fetch brings is stored through the same door, and where it came from is in the journal, without the query.
  const { PublicFetchError } = await import("@/lib/public-fetch");
  const asked: { url: string; maxBytes: number; timeoutMs?: number }[] = [];
  const fetched = await ops.fileSave(bot, { name: "shot.png", url: "https://cdn.example.com/shots/1.png?token=secret", about: [{ kind: "post", key: "w48-instagram" }] }, async (url, limits) => {
    asked.push({ url, ...limits });
    return { bytes: Uint8Array.from(Buffer.from(PNG_B64, "base64")), contentType: "image/png", url };
  });
  expect(asked).toEqual([{ url: "https://cdn.example.com/shots/1.png?token=secret", maxBytes: 25 * 1024 * 1024, timeoutMs: 20000, maxRedirects: 3 }]);
  expect(fetched).toMatchObject({ mime: "image/png", origin: "agent", refs: [{ kind: "post", key: "w48-instagram" }] });
  const [stored] = await ops.journalQuery(w.id, { type: "file.stored", refs: [{ kind: "post", key: "w48-instagram" }] });
  expect(stored.details).toMatchObject({ from: "https://cdn.example.com/shots/1.png", sha256: fetched.sha256 });
  expect(JSON.stringify(stored.details)).not.toContain("secret");
  await expect(ops.fileSave(bot, { name: "a.png", url: "https://cdn.example.com/a.png" }, async () => { throw new PublicFetchError("the file is larger than 25 MB"); })).rejects.toThrow(/The file was not fetched: the file is larger than 25 MB/);

  // A read-only access stores nothing.
  const reader = await mcpClient({ ...bot, readOnly: true });
  expect(((await reader.client.callTool({ name: "file_save", arguments: { name: "x.txt", text: "a" } })) as { isError?: boolean }).isError).toBe(true);
  await reader.close();
  await close();
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("Files to choose by hand: the objects last changed per contract, and the pictures alone", async () => {
  const w = await ops.ensureWorkspace({ id: "u-filechoice", email: "filechoice@b.c" }, "en");
  const other = await ops.ensureWorkspace({ id: "u-filechoice-other", email: "fc-other@b.c" }, "en");
  const ctx = { workspaceId: w.id, actor: "agent:Test" };
  await ops.contractAddTemplates(ctx, ["order", "customer"]);
  const order = { source: "shop", status: "open", customer: { name: "Erika Muster", email: "erika@muster.de" }, lines: [{ sku: "KF-4", quantity: 2 }] };
  for (const n of [1, 2, 3]) await ops.recordUpsert(ctx, "order", `shop:${n}`, order);
  await ops.recordUpsert({ workspaceId: other.id, actor: "agent:X" }, "order", "theirs:1", order);
  // Newest first within a contract, a few per contract, and never another company's.
  const recent = await ops.recordRecent(w.id, 2);
  expect(recent.filter((r) => r.contract === "order").map((r) => r.key)).toEqual(["shop:3", "shop:2"]);
  expect(recent.some((r) => r.key === "theirs:1")).toBe(false);
  // The picture view asks for raster pictures only; an svg is a file, not a preview.
  const png = Uint8Array.from(Buffer.from(PNG_B64, "base64"));
  const pic = await ops.fileStore(ctx, { name: "hero.png", mime: "image/png", bytes: png, origin: "agent", refs: [{ kind: "order", key: "shop:1" }] });
  await ops.fileStore(ctx, { name: "logo.svg", mime: "image/svg+xml", bytes: new TextEncoder().encode("<svg/>"), origin: "agent" });
  await ops.fileStore(ctx, { name: "brief.txt", mime: "text/plain", bytes: new TextEncoder().encode("Spring"), origin: "agent" });
  expect((await ops.fileList(w.id, { pictures: true })).map((f) => f.id)).toEqual([pic.id]);
  expect(await ops.fileList(w.id)).toHaveLength(3);
  // A tile shows a small preview of a picture, made once and kept beside the original; anything else has none.
  const thumb = (await ops.fileThumb(w.id, pic.id))!;
  expect(Buffer.from(thumb).subarray(8, 12).toString()).toBe("WEBP");
  expect(await ops.fileThumb(w.id, pic.id)).toEqual(thumb);
  const others = await ops.fileList(w.id);
  for (const f of others.filter((f) => f.id !== pic.id)) expect(await ops.fileThumb(w.id, f.id)).toBeNull();
  await expect(ops.fileThumb(other.id, pic.id)).rejects.toThrow();
});
test("Documents: a text and a table written and changed piece by piece, every version in the journal, and shown wherever what they hang on is opened", async () => {
  const w = await ops.ensureWorkspace({ id: "u-documents", email: "documents@b.c" }, "de");
  const other = await ops.ensureWorkspace({ id: "u-documents-other", email: "documents-other@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "de" as const };
  const { client, close } = await mcpClient(bot);
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: Boolean(r.isError), text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) };
  };
  const project = await ops.projectSave(human, { title: "Frühjahrskampagne", steps: [{ title: "Texte" }] });

  // A text, hung on the project and on the campaign object at once.
  const ad = await tool("document_create", { title: "Anzeigentexte", text: "# Anzeigen\n\nVariante A: Frisch gemahlen.", about: [{ kind: "project", key: project.id }, { kind: "campaign", key: "spring-2026" }], reason: "Für die Kampagne" });
  expect(ad.json).toMatchObject({ kind: "text", version: 1, about: [{ kind: "project", key: project.id }, { kind: "campaign", key: "spring-2026" }] });
  const [created] = await ops.journalQuery(w.id, { type: "document.created", refs: [{ kind: "campaign", key: "spring-2026" }] });
  expect(created).toMatchObject({ actor: "agent:Test", summary: "Dokument angelegt: „Anzeigentexte“", details: { documentId: ad.json.id, text: "# Anzeigen\n\nVariante A: Frisch gemahlen.", reason: "Für die Kampagne" } });

  // Changed in place: a place replaced once, text appended; the version before stays in the journal.
  const read = await tool("document_read", { id: ad.json.id });
  expect(read.json).toMatchObject({ version: 1, text: "# Anzeigen\n\nVariante A: Frisch gemahlen." });
  expect((await tool("document_edit", { id: ad.json.id, version: 1, replace: [{ find: "Frisch gemahlen.", with: "Frisch gemahlen, jeden Morgen." }], append: "Variante B: Mühle für zu Hause." })).json).toMatchObject({ version: 2, unchanged: false });
  expect((await ops.documentGet(w.id, ad.json.id)).body).toBe("# Anzeigen\n\nVariante A: Frisch gemahlen, jeden Morgen.\n\nVariante B: Mühle für zu Hause.");
  const [updated] = await ops.journalQuery(w.id, { type: "document.updated", refs: [{ kind: "document", key: ad.json.id }] });
  expect(updated.details).toMatchObject({ version: 2, before: { title: "Anzeigentexte", text: "# Anzeigen\n\nVariante A: Frisch gemahlen." } });
  // Read at version 1 and changed by someone else since: refused, nothing overwritten.
  expect((await tool("document_edit", { id: ad.json.id, version: 1, text: "Alles neu" })).text).toMatch(/changed since you read it \(now version 2\)/);
  expect((await tool("document_edit", { id: ad.json.id, replace: [{ find: "Variante", with: "X" }] })).text).toMatch(/more than once/);
  expect((await tool("document_edit", { id: ad.json.id, replace: [{ find: "gibt es nicht", with: "X" }] })).text).toMatch(/Not found in the document/);
  expect((await tool("document_edit", { id: ad.json.id, append_rows: [["x"]] })).text).toMatch(/is a text/);
  // The same text again writes nothing.
  expect((await tool("document_edit", { id: ad.json.id, title: "Anzeigentexte" })).json).toMatchObject({ version: 2, unchanged: true });

  // A long text is read in pieces, never cut: put together they are the text, character for character.
  const long = Array.from({ length: 400 }, (_, n) => `Zeile ${n}: Wochenplan mit Umlauten äöü und etwas mehr Text.`).join("\n");
  expect(long.length).toBeGreaterThan(15_000);
  const plan = await tool("document_create", { title: "Wochenplan", text: long });
  let got = "", offset: number | undefined = 0, pieces = 0;
  while (offset !== undefined) {
    const piece: { text: string; textPart: { next?: number }; _cut?: unknown } = (await tool("document_read", { id: plan.json.id, offset })).json;
    expect(piece._cut).toBeUndefined();
    expect(piece.textPart).toMatchObject({ from: offset, of: long.length });
    got += piece.text; offset = piece.textPart.next; pieces++;
  }
  expect(got).toBe(long);
  expect(pieces).toBeGreaterThan(1);
  const small = (await tool("document_read", { id: plan.json.id, offset: 100, limit: 50 })).json;
  expect(small.text.length).toBeLessThanOrEqual(50);
  expect(small).toMatchObject({ text: long.slice(100, small.textPart.next), textPart: { from: 100, of: long.length } });
  // A short one comes whole, as before.
  expect((await tool("document_read", { id: ad.json.id })).json.textPart).toBeUndefined();

  // A table, from rows as lists or as objects, changed cell by cell.
  const table = await tool("document_create", { title: "Kandidaten", columns: ["name", "preis", "notiz"], rows: [["Mühle A", 49, "leise"], { name: "Mühle B", preis: 89 }], about: [{ kind: "skill", key: "weekly_review" }] });
  expect(table.json).toMatchObject({ kind: "table", columns: ["name", "preis", "notiz"], rows: 2 });
  await tool("document_edit", { id: table.json.id, set_cells: [{ row: 1, column: "notiz", value: "laut" }], append_rows: [{ name: "Mühle C", preis: 120 }], remove_rows: [0] });
  expect((await tool("document_read", { id: table.json.id, from: 1, count: 1 })).json).toMatchObject({ totalRows: 2, firstRow: 1, rows: [["Mühle C", 120, null]], version: 2 });
  expect((await ops.documentGet(w.id, table.json.id)).table).toEqual({ columns: ["name", "preis", "notiz"], rows: [["Mühle B", 89, "laut"], ["Mühle C", 120, null]] });
  expect((await tool("document_edit", { id: table.json.id, set_cells: [{ row: 5, column: "name", value: "x" }] })).text).toMatch(/Row 5 does not exist/);
  expect((await tool("document_edit", { id: table.json.id, append_rows: [{ farbe: "rot" }] })).text).toMatch(/No such column: farbe/);
  // A new set of columns keeps the cells of the columns that keep their name.
  await tool("document_edit", { id: table.json.id, columns: ["name", "preis"] });
  expect((await ops.documentGet(w.id, table.json.id)).table).toEqual({ columns: ["name", "preis"], rows: [["Mühle B", 89], ["Mühle C", 120]] });
  // A human types CSV, with a semicolon as a spreadsheet in German writes it.
  const csv = await ops.documentCreate(human, { title: "Redaktionsplan", kind: "table", csv: "woche;thema\n48;\"Mühlen; im Test\"\n49;Bohnen\n" });
  expect(csv.table).toEqual({ columns: ["woche", "thema"], rows: [[48, "Mühlen; im Test"], [49, "Bohnen"]] });
  await expect(ops.documentCreate(human, { title: "Falsch", kind: "text", columns: ["a"] })).rejects.toThrow(/not columns/);
  await expect(ops.documentCreate(human, { title: "Doppelt", columns: ["a", "a"] })).rejects.toThrow(/different/);
  await expect(ops.documentCreate(human, { title: "  " })).rejects.toThrow(/needs a title/);

  // Whoever opens what a document hangs on is shown it, by title and id, never its content.
  await ops.contractUpsert(human, "campaign", { type: "object", properties: { name: { type: "string" } } }, "Eine Kampagne.");
  await ops.recordUpsert(bot, "campaign", "spring-2026", { name: "Frühjahr" });
  const campaigns = await tool("record_query", { contract: "campaign" });
  expect(campaigns.json[0]).toMatchObject({ key: "spring-2026", documents: [{ id: ad.json.id, title: "Anzeigentexte", kind: "text" }] });
  expect(campaigns.json[0].documents[0].text).toBeUndefined();
  expect((await tool("project_list")).json.find((p: { id: string }) => p.id === project.id).documents.map((d: { title: string }) => d.title)).toEqual(["Anzeigentexte"]);
  expect((await tool("document_list", { about: { kind: "skill", key: "weekly_review" } })).json.map((d: { title: string }) => d.title)).toEqual(["Kandidaten"]);
  expect((await tool("document_list", { query: "Mühle C" })).json.map((d: { title: string }) => d.title)).toEqual(["Kandidaten"]);
  const brief = await ops.briefing(w.id);
  expect(brief.projects?.find((p) => p.id === project.id)).toMatchObject({ documents: [{ title: "Anzeigentexte" }] });

  // An approval carries the document; the desk and the task's reader see it.
  const asked = await tool("desk_ask", { kind: "approval", title: "Texte freigeben?", documents: [ad.json.id] });
  expect(asked.json).toMatchObject({ documents: [{ id: ad.json.id, title: "Anzeigentexte", kind: "text" }] });
  expect((await ops.documentsAbout(w.id, "item", [asked.json.id])).get(asked.json.id)!.map((d) => d.title)).toEqual(["Anzeigentexte"]);
  expect((await tool("desk_list", { direction: "to_human", status: "open" })).json.items.find((i: { id: string }) => i.id === asked.json.id).documents).toHaveLength(1);
  const [attached] = await ops.journalQuery(w.id, { type: "document.attached", refs: [{ kind: "item", key: asked.json.id }] });
  expect(attached.details).toMatchObject({ documentId: ad.json.id, added: [{ kind: "item", key: asked.json.id }] });
  const task = await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Texte kürzen" });
  await ops.documentAttach(human, ad.json.id, [{ kind: "item", key: task.id }]);
  expect((await tool("desk_task_get", { id: task.id })).json.documents.map((d: { title: string }) => d.title)).toEqual(["Anzeigentexte"]);
  expect((await ops.briefing(w.id)).openTasksFromHuman.find((d) => d.id === task.id)).toMatchObject({ documents: [{ title: "Anzeigentexte" }] });

  // Never another company's, and never on a project that is not there.
  expect((await ops.documentList(other.id)).length).toBe(0);
  await expect(ops.documentGet(other.id, ad.json.id)).rejects.toThrow(/not found/);
  await expect(ops.documentEdit({ workspaceId: other.id, actor: "agent:X" }, ad.json.id, { text: "fremd" })).rejects.toThrow(/not found/);
  await expect(ops.documentAttach(bot, ad.json.id, [{ kind: "project", key: "00000000-0000-4000-8000-000000000000" }])).rejects.toThrow(/not found/);
  // Taken off and removed: the last state stays in the journal, the trace of the campaign tells the whole story.
  await ops.documentDetach(human, ad.json.id, [{ kind: "campaign", key: "spring-2026" }]);
  expect((await ops.documentGet(w.id, ad.json.id)).refs.some((r) => r.kind === "campaign")).toBe(false);
  expect((await tool("document_remove", { id: table.json.id })).json).toMatchObject({ removed: true });
  await expect(ops.documentGet(w.id, table.json.id)).rejects.toThrow(/not found/);
  const [removed] = await ops.journalQuery(w.id, { type: "document.removed", refs: [{ kind: "skill", key: "weekly_review" }] });
  expect(removed.details).toMatchObject({ before: { title: "Kandidaten", table: { columns: ["name", "preis"] } } });
  expect((await ops.journalTrace(w.id, { kind: "campaign", key: "spring-2026" })).map((e) => e.type)).toEqual(expect.arrayContaining(["document.created", "document.detached"]));
  // A read-only access may read documents and not change them.
  expect((await toolCatalog()).filter((t) => t.name.startsWith("document_") && t.readOnly).map((t) => t.name).sort()).toEqual(["document_list", "document_read"]);
  // Taken out with the company.
  expect((await ops.exportWorkspace(human)).tables.documents.map((d) => d.title)).toEqual(expect.arrayContaining(["Anzeigentexte", "Redaktionsplan"]));
  await close();
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("A file hangs on things: a project, an object, a question on the desk, attached and taken off by human or co-founder", async () => {
  const w = await ops.ensureWorkspace({ id: "u-fileattach", email: "fileattach@b.c" }, "de");
  const other = await ops.ensureWorkspace({ id: "u-fileattach-other", email: "fa-other@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "de" as const };
  const png = Uint8Array.from(Buffer.from(PNG_B64, "base64"));
  const project = await ops.projectSave(human, { title: "Start im Play Store", steps: [{ title: "Store-Eintrag" }] });
  const file = await ops.fileStore(human, { name: "logo.png", mime: "image/png", bytes: png, origin: "upload" });
  const foreign = await ops.fileStore({ workspaceId: other.id, actor: "human:X" }, { name: "fremd.png", mime: "image/png", bytes: png, origin: "upload" });

  // Attaching adds to what is there and is journalled with the keys, so the project's trace shows it.
  const on = await ops.fileAttach(bot, file.id, [{ kind: "project", key: project.id }, { kind: "order", key: "shopify:1" }]);
  expect(on).toMatchObject({ unchanged: false, refs: [{ kind: "project", key: project.id }, { kind: "order", key: "shopify:1" }] });
  expect(await ops.fileAttach(bot, file.id, [{ kind: "order", key: "shopify:1" }])).toMatchObject({ unchanged: true });
  const [attached] = await ops.journalQuery(w.id, { type: "file.attached", refs: [{ kind: "project", key: project.id }] });
  expect(attached).toMatchObject({ actor: "agent:Test", summary: "Datei logo.png angehängt an „Start im Play Store“, order shopify:1", details: { fileId: file.id, before: [] } });
  expect((await ops.journalTrace(w.id, { kind: "project", key: project.id })).map((e) => e.type)).toEqual(["project.saved", "file.attached"]);
  expect((await ops.filesAbout(w.id, "project", [project.id])).get(project.id)!.map((f) => f.name)).toEqual(["logo.png"]);
  expect((await ops.fileList(w.id, { about: { kind: "order", key: "shopify:1" } })).map((f) => f.id)).toEqual([file.id]);
  expect((await ops.fileHomes(w.id, [on])).projects.get(project.id)).toBe("Start im Play Store");
  // Not on a project that is not there, not a file of another company, and not without end.
  await expect(ops.fileAttach(bot, file.id, [{ kind: "project", key: "00000000-0000-4000-8000-000000000000" }])).rejects.toThrow(/not found/);
  await expect(ops.fileAttach(bot, foreign.id, [{ kind: "project", key: project.id }])).rejects.toThrow(/not found/);
  await expect(ops.fileAttach({ workspaceId: other.id, actor: "agent:X" }, foreign.id, [{ kind: "project", key: project.id }])).rejects.toThrow(/not found/);
  await expect(ops.fileAttach(bot, file.id, Array.from({ length: 19 }, (_, i) => ({ kind: "sku", key: `S-${i}` })))).rejects.toThrow(/at most 20/);
  // Taking it off again is its own entry; the file stays.
  expect(await ops.fileDetach(human, file.id, [{ kind: "order", key: "shopify:1" }])).toMatchObject({ unchanged: false, refs: [{ kind: "project", key: project.id }] });
  expect(await ops.fileDetach(human, file.id, [{ kind: "order", key: "shopify:1" }])).toMatchObject({ unchanged: true });
  expect((await ops.journalQuery(w.id, { type: "file.detached", refs: [{ kind: "file", key: file.id }] }))[0]).toMatchObject({ actor: "human:Test", details: { removed: [{ kind: "order", key: "shopify:1" }] } });

  // The agent's tool does the same, both ways.
  const shown: { message: string }[] = [];
  const { client, close } = await mcpClient(bot, { answer: (asked) => (shown.push(asked), { action: "cancel" }) }, "https://cofounder.example");
  const tool = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: Boolean(r.isError), text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) };
  };
  expect((await tool("file_attach", { id: file.id, about: [{ kind: "post", key: "w48" }] })).json).toMatchObject({ unchanged: false, about: [{ kind: "project", key: project.id }, { kind: "post", key: "w48" }] });
  expect((await tool("file_attach", { id: file.id, about: [{ kind: "post", key: "w48" }], detach: true })).json.about).toEqual([{ kind: "project", key: project.id }]);
  expect((await tool("file_attach", { id: foreign.id, about: [{ kind: "post", key: "w48" }] })).isError).toBe(true);

  // An approval carries the picture it is about: the file hangs on the item, and the desk finds it there.
  const before = (await ops.itemList(w.id, "to_human")).length;
  expect((await tool("desk_ask", { kind: "info", title: "Fremdes Bild", files: [foreign.id] })).text).toContain("not found");
  expect((await tool("desk_ask", { kind: "info", title: "Kein Bild", files: ["nope"] })).text).toContain("not found");
  expect((await ops.itemList(w.id, "to_human")).length).toBe(before); // refused before anything was created
  const asked = await tool("desk_ask", { kind: "approval", title: "Beitrag für Montag", body: "Der Text.", files: [file.id] });
  const item = (await ops.itemList(w.id, "to_human", "open")).find((i) => i.title === "Beitrag für Montag")!;
  expect(asked.json).toMatchObject({ id: item.id, status: "open" });
  // The chat cannot show a picture: the question says that one is attached.
  expect(shown.at(-1)!.message).toBe("Beitrag für Montag\n\nDer Text.\n\n1 Datei angehängt, siehe Schreibtisch.");
  expect((await ops.filesAbout(w.id, "item", [item.id, "00000000-0000-4000-8000-000000000000"])).get(item.id)!.map((f) => [f.name, f.mime])).toEqual([["logo.png", "image/png"]]);
  expect((await ops.fileHomes(w.id, [await ops.fileGet(w.id, file.id)])).items.get(item.id)).toBe("Beitrag für Montag");
  const [created] = await ops.journalQuery(w.id, { type: "inbox.approval.created", refs: [{ kind: "file", key: file.id }] });
  expect(created.details).toMatchObject({ itemId: item.id, files: [{ id: file.id, name: "logo.png", sha256: file.sha256 }] });
  expect((await ops.filesAbout(other.id, "item", [item.id])).size).toBe(0);
  // Directly through the business layer the item comes back with its files.
  expect(await ops.itemCreate(bot, { direction: "to_human", kind: "info", title: "Zwei Dateien", files: [file.id, file.id] })).toMatchObject({ files: [{ id: file.id, name: "logo.png", mime: "image/png" }] });
  await expect(ops.itemCreate(bot, { direction: "to_human", kind: "info", title: "Zu viele", files: Array.from({ length: 11 }, (_, i) => `00000000-0000-4000-8000-0000000000${String(i).padStart(2, "0")}`) })).rejects.toThrow(/at most 10 files/);
  await close();
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("Files stored before they could hang on something get the keys of their journal entry (migration 0035)", async () => {
  const { readFileSync } = await import("node:fs");
  const { getDb, schema } = await import("@/db");
  const { eq, sql } = await import("drizzle-orm");
  const w = await ops.ensureWorkspace({ id: "u-m35", email: "m35@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const old = await ops.fileStore(human, { name: "invoice.txt", mime: "text/plain", bytes: new TextEncoder().encode("4711"), origin: "email", refs: [{ kind: "raw", key: "r-1" }, { kind: "mail", key: "m-1" }] });
  const loose = await ops.fileStore(human, { name: "loose.txt", mime: "text/plain", bytes: new TextEncoder().encode("x"), origin: "upload" });
  const db = await getDb();
  await db.update(schema.files).set({ refs: [] }).where(eq(schema.files.workspaceId, w.id)); // as it was before the column
  await db.execute(sql.raw(readFileSync(new URL("../../../drizzle/0035_slow_nightshade.sql", import.meta.url), "utf8").split("--> statement-breakpoint")[1]));
  expect((await ops.fileGet(w.id, old.id)).refs).toEqual(expect.arrayContaining([{ kind: "raw", key: "r-1" }, { kind: "mail", key: "m-1" }]));
  expect((await ops.fileGet(w.id, old.id)).refs).toHaveLength(2);
  expect((await ops.fileGet(w.id, loose.id)).refs).toEqual([]);
});
test("A table document keeps contact data with a notice and refuses only secrets", async () => {
  const w = await ops.ensureWorkspace({ id: "u-table-people", email: "table-people@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  // A list of exhibitors with public business addresses is saved; the answer recommends a kind of data instead of refusing.
  const fair = await ops.documentCreate(human, { title: "Aussteller", columns: ["name", "email", "Telefon", "Website"], rows: [["Campingplatz Seeblick", "info@seeblick.de", "+49 30 123456", "seeblick.de"]] });
  expect(fair.table?.rows).toHaveLength(1);
  expect(fair).toMatchObject({ notice: expect.stringMatching(/contact columns.*kind of data/) });
  expect((await ops.documentCreate(human, { title: "Leads", csv: "Firma,Notiz\nAcme,schreib an mia@acme.de" })).notice).toMatch(/contact columns/);
  // Through the agent's tool, the same table comes back saved with the notice.
  const { client, close } = await mcpClient({ workspaceId: w.id, actor: "agent:Test", locale: "de" as const });
  const callAs = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0].text);
  const viaTool = (await callAs("document_create", { title: "Partner", columns: ["name", "email"], rows: [["Acme GmbH", "info@acme.de"]] })) as { id: string; rows: number; notice?: string };
  expect(viaTool).toMatchObject({ rows: 1, notice: expect.stringMatching(/record_save/) });
  await close();
  // A table of things has no notice; an edit gets one only where it adds contact data.
  const doc = await ops.documentCreate(human, { title: "Messe", columns: ["Firma", "Stand"], rows: [["Acme", "B12"]] });
  expect(doc.notice).toBeUndefined();
  expect((await ops.documentEdit(human, doc.id, { appendRows: [["Beta", "C3"]] })).notice).toBeUndefined();
  const added = await ops.documentEdit(human, doc.id, { appendRows: [["Gamma", "ruf bo@gamma.io an"]] });
  expect(added.table?.rows).toHaveLength(3);
  expect(added.notice).toMatch(/contact columns/);
  // Secrets and highly sensitive numbers stay refused, on create and on an edit that adds them.
  await expect(ops.documentCreate(human, { title: "Zugänge", columns: ["Dienst", "Passwort"], rows: [] })).rejects.toThrow(/secrets.*"Passwort"/);
  await expect(ops.documentCreate(human, { title: "Karten", columns: ["Firma", "Notiz"], rows: [["Acme", "4111 1111 1111 1111"]] })).rejects.toThrow(/card number/);
  await expect(ops.documentCreate(human, { title: "Ausweise", columns: ["Name", "Ausweisnummer"], rows: [] })).rejects.toThrow(/"Ausweisnummer"/);
  await expect(ops.documentEdit(human, doc.id, { setCells: [{ row: 0, column: "Stand", value: "api_key=abc123" }] })).rejects.toThrow(/password, key or card number/);
  // An ordinary number is no card number.
  expect((await ops.documentEdit(human, doc.id, { setCells: [{ row: 0, column: "Stand", value: "Halle 4, 1234567890123" }] })).table?.rows[0][1]).toBe("Halle 4, 1234567890123");
});
