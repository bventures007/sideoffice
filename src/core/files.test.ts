import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { getObject, putObject } from "@/lib/storage";
import { extractText } from "./files";
import { inboxAddress } from "./mail";
import { mcpClient } from "./mcp";
import * as ops from "./ops";

/** A small but valid one-page PDF with the given line of text. */
function pdf(text: string) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    (() => { const s = `BT /F1 18 Tf 20 100 Td (${text}) Tj ET`; return `<< /Length ${s.length} >>\nstream\n${s}\nendstream`; })(),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out);
}
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));

let ws: string;
let call: (name: string, args?: Record<string, unknown>) => Promise<{ isError: boolean; text: string; image?: { data: string; mimeType: string } }>;
const human = () => ({ workspaceId: ws, actor: "human:Erika", locale: "de" as const });

beforeAll(async () => {
  process.env.FILES_DIR = mkdtempSync(path.join(tmpdir(), "cf-files-"));
  process.env.EMAIL_DOMAIN = "in.example.com";
  process.env.EMAIL_INBOUND_SECRET = "s";
  ws = (await ops.ensureWorkspace({ id: "files-user", name: "Erika" }, "de")).id;
  const client = (await mcpClient({ workspaceId: ws, actor: "agent:Grok", locale: "de" })).client;
  call = async (name, args = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: ({ type: string; text?: string; data?: string; mimeType?: string })[] };
    const img = r.content.find((c) => c.type === "image");
    return { isError: Boolean(r.isError), text: r.content[0].text ?? "", image: img ? { data: img.data!, mimeType: img.mimeType! } : undefined };
  };
});
afterAll(() => vi.unstubAllGlobals());

test("text is read out of PDFs and text formats, not out of pictures", async () => {
  expect(await extractText(pdf("Rechnung 4711 Kaffeefilter"), "application/pdf", "rechnung.pdf")).toContain("Rechnung 4711 Kaffeefilter");
  expect(await extractText(new TextEncoder().encode("sku;menge\nKF-4;2"), "text/csv", "bestand.csv")).toBe("sku;menge\nKF-4;2");
  expect(await extractText(PNG, "image/png", "foto.png")).toBeNull();
  expect(await extractText(new TextEncoder().encode("kaputt"), "application/pdf", "defekt.pdf")).toBeNull();
});

test("a forwarded email's attachments are stored, readable by the agent and traceable to the email", async () => {
  const to = (await inboxAddress(ws))!;
  const raw = (await ops.emailInbound(to, { from: "lieferant@example.com", subject: "Rechnung" }, [
    { name: "rechnung.pdf", mime: "application/pdf", bytes: pdf("Rechnung 4711 Betrag 129,00 EUR") },
    { name: "../../etc/passwd", mime: "image/png", bytes: PNG },
    { name: "leer.txt", mime: "text/plain", bytes: new Uint8Array() },
  ], new TextEncoder().encode("From: lieferant@example.com\r\nSubject: Rechnung\r\n\r\nAnbei.")))!;
  const item = await ops.rawGet(ws, raw.id);
  // The message as it arrived is kept as a file next to the parsed fields.
  const originalId = (item.payload as { originalFileId: string }).originalFileId;
  expect(Buffer.from((await ops.fileBytes(ws, originalId)).bytes).toString()).toContain("Subject: Rechnung");
  const atts = (item.payload as { attachments: { filename: string; fileId?: string; notStored?: string }[] }).attachments;
  expect(atts.map((a) => Boolean(a.fileId))).toEqual([true, true, false]);
  expect(atts[2].notStored).toContain("empty");
  // Adding the files to the delivery is journalled with the new checksum, so it is still sealed as it is now.
  const [completed] = await ops.journalQuery(ws, { type: "source.completed", refs: [{ kind: "raw", key: raw.id }] });
  expect(completed.details).toMatchObject({ added: ["attachments", "originalFileId"], sha256: expect.any(String) });
  expect(await ops.rawIntact(ws, item)).toBe(true);

  const read = JSON.parse((await call("file_read", { id: atts[0].fileId })).text);
  expect(read).toMatchObject({ name: "rechnung.pdf", mime: "application/pdf" });
  expect(read.text).toContain("Betrag 129,00 EUR");

  const picture = await call("file_read", { id: atts[1].fileId });
  expect(JSON.parse(picture.text).name).toBe(".._.._etc_passwd"); // no path survives
  expect(picture.image).toEqual({ data: Buffer.from(PNG).toString("base64"), mimeType: "image/png" });

  expect(JSON.parse((await call("file_list", { query: "129,00" })).text).map((f: { name: string }) => f.name)).toEqual(["rechnung.pdf"]);
  expect((await ops.searchAll(ws, "Betrag 129")).some((h) => h.type === "file")).toBe(true);

  // From the email to its files and back, through the flight recorder.
  const trail = await ops.journalQuery(ws, { refs: [{ kind: "raw", key: raw.id }], oldestFirst: true });
  expect(trail.map((e) => e.type)).toEqual(["source.received", "file.stored", "file.stored", "file.stored", "source.completed"]); // two attachments, the original, and the delivery completed with them
  expect((await ops.journalQuery(ws, { refs: [{ kind: "file", key: atts[0].fileId! }] }))[0].summary).toContain("Datei gespeichert: rechnung.pdf");

  const { bytes, file } = await ops.fileBytes(ws, atts[0].fileId!);
  expect(Buffer.from(bytes).toString()).toContain("%PDF-1.4");
  expect(file.storageKey.startsWith(`${ws}/`)).toBe(true);
});

test("a mail forwarded as an attachment to the forwarding address: the photo and words inside the .eml are kept", async () => {
  const { POST } = await import("@/app/api/email/route");
  process.env.EMAIL_INBOUND_SECRET = "s3cret-inbound";
  try {
    const to = (await inboxAddress(ws))!;
    const inner = ["From: Mieterin <mieterin@example.com>", "Subject: Heizung kalt", 'Content-Type: multipart/mixed; boundary="i1"', "", "--i1", "Content-Type: text/plain", "", "Die Heizung bleibt kalt.", "--i1", 'Content-Type: image/png; name="heizung.png"', 'Content-Disposition: attachment; filename="heizung.png"', "Content-Transfer-Encoding: base64", "", Buffer.from(PNG).toString("base64"), "--i1--"].join("\r\n");
    const outer = [`From: nachbar@example.com`, `To: ${to}`, "Subject: Fwd: Heizung kalt", 'Content-Type: multipart/mixed; boundary="o1"', "", "--o1", "Content-Type: text/plain", "", "Weitergeleitet.", "--o1", 'Content-Type: message/rfc822; name="Heizung.eml"', 'Content-Disposition: attachment; filename="Heizung.eml"', "", inner, "--o1--"].join("\r\n");
    const res = await POST(new Request("https://app/api/email", { method: "POST", headers: { authorization: "Bearer s3cret-inbound", "x-envelope-to": to }, body: outer }));
    expect(res.status).toBe(201);
    const item = await ops.rawGet(ws, ((await res.json()) as { id: string }).id);
    const payload = item.payload as { text: string; attachments: { filename: string; fileId?: string }[] };
    expect(payload.text).toContain("Weitergeleitet.");
    expect(payload.text).toContain("Die Heizung bleibt kalt.");
    expect(payload.attachments.map((a) => a.filename)).toEqual(["Heizung.eml", "heizung.png"]);
    expect(Buffer.from((await ops.fileBytes(ws, payload.attachments[1].fileId!)).bytes)).toEqual(Buffer.from(PNG));
  } finally {
    delete process.env.EMAIL_INBOUND_SECRET;
  }
});

test("limits and isolation", async () => {
  await expect(ops.fileStore(human(), { name: "x", bytes: new Uint8Array(), origin: "upload" })).rejects.toThrow("empty");
  process.env.FILE_MAX_MB = "100";
  const { MAX_FILE_BYTES } = await import("./files");
  expect(MAX_FILE_BYTES).toBe(100 * 1024 * 1024);
  const mine = await ops.fileStore(human(), { name: "notiz.txt", mime: "text/plain", bytes: new TextEncoder().encode("geheim"), origin: "upload" });
  const other = await ops.ensureWorkspace({ id: "files-other" });
  await expect(ops.fileGet(other.id, mine.id)).rejects.toThrow("not found");
  expect(await ops.fileList(other.id)).toEqual([]);
  expect(JSON.stringify(await ops.exportWorkspace({ workspaceId: other.id, actor: "human:X" }))).not.toContain("geheim");

  // Deleting the account removes the stored bytes as well.
  const theirs = await ops.fileStore({ workspaceId: other.id, actor: "human:X" }, { name: "a.txt", mime: "text/plain", bytes: new TextEncoder().encode("weg"), origin: "upload" });
  await ops.deleteWorkspace(other.id);
  await expect(getObject(theirs.storageKey)).rejects.toThrow();
  expect(Buffer.from(await getObject(mine.storageKey)).toString()).toBe("geheim");
});

test("with a bucket configured, objects go to the S3 endpoint, signed", async () => {
  const seen: { url: string; method: string; auth: string | null; type: string | null }[] = [];
  vi.stubGlobal("fetch", async (input: Request | string, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    // The upload must carry its bytes directly, never as a stream, so its length is known.
    if (req.method === "PUT") expect(Buffer.isBuffer(init?.body)).toBe(true);
    seen.push({ url: req.url, method: req.method, auth: req.headers.get("authorization"), type: req.headers.get("content-type") });
    return new Response(req.method === "GET" ? "inhalt" : "");
  });
  Object.assign(process.env, { S3_ENDPOINT: "https://acc.r2.cloudflarestorage.com/", S3_BUCKET: "cofounder", S3_ACCESS_KEY_ID: "AK", S3_SECRET_ACCESS_KEY: "SK" });
  try {
    await putObject("ws1/abc def", new TextEncoder().encode("x"), "application/pdf");
    expect(Buffer.from(await getObject("ws1/abc def")).toString()).toBe("inhalt");
    expect(seen.map((s) => [s.method, s.url])).toEqual([["PUT", "https://acc.r2.cloudflarestorage.com/cofounder/ws1/abc%20def"], ["GET", "https://acc.r2.cloudflarestorage.com/cofounder/ws1/abc%20def"]]);
    expect(seen[0].auth).toMatch(/^AWS4-HMAC-SHA256 Credential=AK\/\d{8}\/auto\/s3\/aws4_request/);
    expect(seen[0].type).toBe("application/pdf");
    process.env.S3_URL_STYLE = "virtual-hosted";
    await putObject("ws1/x", new TextEncoder().encode("x"), "text/plain");
    expect(seen.at(-1)!.url).toBe("https://cofounder.acc.r2.cloudflarestorage.com/ws1/x");
  } finally {
    for (const k of ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_URL_STYLE"]) delete process.env[k];
    vi.unstubAllGlobals();
  }
});
