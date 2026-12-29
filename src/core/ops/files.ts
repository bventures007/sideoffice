import { type Ref, normalise } from "../refs";
import { storageAvailable, putObject, getObject } from "@/lib/storage";
import { MAX_FILE_BYTES, safeName, extractText, meaninglessName, FILE_SAVE, mimeOf, RASTER_MIMES, isRaster, THUMB } from "../files";
import { createHash, randomBytes } from "node:crypto";
import { getDb, schema as s } from "@/db";
import { fetchPublic, PublicFetchError } from "@/lib/public-fetch";
import { and, eq, inArray, sql, ne, gte, lt, or, ilike, desc } from "drizzle-orm";
import { type AccessScope, scopePeriod, scopeMailboxes } from "../access-scope";
import { thumbKey, thumbOnce, makeThumb } from "@/lib/thumbs";
import { type DocumentKind, type TableEdit, DocumentError, DOCUMENT, type Table, checkText, parseCsv, checkTable, applyTextEdits, applyTableEdit } from "../documents";
import { secretsInTable, personalInTable } from "../personal-fields";
import { type Ctx, OpsError, act, msg } from "./base";
import { clock } from "./operator";
import { planGate } from "./plans";
import { freeText, journalWrite } from "./journal";
import { projectGet } from "./projects";
import { itemGet } from "./mail";
import { SKILL_BODY, textPage } from "./skills";
import { contactResolve } from "./contacts";
import { journeyList } from "./journey";
import { roomById } from "./rooms";

// ---------- Files ----------

const human = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} kB`);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FILE_REFS = 20;

/**
 * The keys a file may carry, cleaned. Any business key is taken as given; a project or a desk item is
 * named by its id and must be one of this workspace's, so a file never hangs on something that is not there.
 */
async function fileRefs(ctx: Ctx, refs: Ref[] | undefined, what: "file" | "document" = "file") {
  const clean = normalise(refs ?? []).filter((r) => r.kind !== what);
  for (const r of clean) {
    if (r.kind !== "contact") continue;
    const key = await contactResolve(ctx.workspaceId, r.key);
    if (!key) throw new OpsError(`No contact "${r.key}". Use contact_find to look someone up.`);
    r.key = key;
  }
  if (clean.length > MAX_FILE_REFS) throw new OpsError(`A ${what} hangs on at most ${MAX_FILE_REFS} things.`);
  for (const r of clean) {
    if (!/^[a-z][a-z0-9_]*$/.test(r.kind)) throw new OpsError(`"${r.kind}" is not a kind of key. Use lower-case words such as project, item, order, customer.`);
    if (r.kind === "project") await projectGet(ctx.workspaceId, r.key);
    if (r.kind === "item" && !(UUID.test(r.key) && (await itemGet(ctx.workspaceId, r.key)))) throw new OpsError(`Desk item ${r.key} not found`);
    if (r.kind === "stage" && !(await journeyList(ctx.workspaceId)).some((st) => st.key === r.key)) throw new OpsError(`Stage "${r.key}" does not exist. Use journey_read to see the customer journey.`);
    if (r.kind === "room") await roomById(ctx.workspaceId, r.key);
  }
  return clean;
}

/**
 * Stores a file: bytes to object storage, description and extracted text to the database, a fact to the journal.
 * `refs` say what it belongs to (a project, a desk item, an object, the delivery it came with) and stay on
 * the file; `from` is where the bytes were fetched from, kept in the journal.
 */
export async function fileStore(ctx: Ctx, f: { name: string; mime?: string; bytes: Uint8Array; origin: "email" | "upload" | "agent" | "mailbox"; refs?: Ref[]; from?: string }) {
  if (!storageAvailable()) throw new OpsError("File storage is not set up on this server.");
  if (f.bytes.byteLength === 0) throw new OpsError("The file is empty.");
  if (f.bytes.byteLength > MAX_FILE_BYTES) throw new OpsError(`The file is larger than ${human(MAX_FILE_BYTES)}.`);
  const refs = await fileRefs(ctx, f.refs);
  await planGate(ctx, "storage", f.bytes.byteLength);
  const name = safeName(f.name);
  const mime = f.mime || "application/octet-stream";
  const sha256 = createHash("sha256").update(f.bytes).digest("hex");
  const storageKey = `${ctx.workspaceId}/${randomBytes(16).toString("hex")}`;
  // The bytes first and outside the transaction: if what follows fails, they are only an object nothing points at.
  await putObject(storageKey, f.bytes, mime);
  const text = await extractText(f.bytes, mime, name);
  return act(async () => {
    const db = await getDb();
    const [row] = await db
      .insert(s.files)
      .values({ workspaceId: ctx.workspaceId, name, mime, size: f.bytes.byteLength, sha256, storageKey, text, origin: f.origin, refs, createdBy: ctx.actor, createdAt: clock() })
      .returning();
    await journalWrite(ctx, "fact", msg(ctx).fileStored(name, human(row.size)), { fileId: row.id, name, mime, size: row.size, sha256, hasText: Boolean(row.text), ...(f.from ? { from: f.from } : {}) }, { type: "file.stored", refs: [{ kind: "file", key: row.id }, ...refs] });
    return row;
  })();
}

export type FileSaveInput = { name: string; url?: string; text?: string; base64?: string; mime?: string; about?: Ref[] };

/**
 * An agent's way to store a file it made or fetched: exactly one of an https address (fetched by this
 * server from the public internet only), a text, or the bytes as base64. It ends in `fileStore`, so the
 * package's limit, the text extraction and the journal hold as for any file. Where it came from is journalled;
 * an address without its query, because that is where signed addresses keep their secret.
 */
export async function fileSave(ctx: Ctx, f: FileSaveInput, fetcher: typeof fetchPublic = fetchPublic) {
  const given = [f.url, f.text, f.base64].filter((v) => v !== undefined && v !== "");
  if (given.length !== 1) throw new OpsError("Give exactly one of url, text or base64.");
  const name = safeName(f.name);
  const origin = ctx.actor.startsWith("human:") ? ("upload" as const) : ("agent" as const);
  // The founder reads the name on the desk and in Files: a checksum there looks like something went wrong.
  if (origin === "agent" && meaninglessName(name)) throw new OpsError(`"${name}" says nothing to the founder. Name the file by what it is, in the company's language, e.g. logo-dark.png or instagram-post-monday.jpg, not by the checksum or id it was served under.`);
  // Asked before anything is fetched: a key that does not exist should not cost a download.
  const refs = await fileRefs(ctx, f.about);
  if (f.text !== undefined && f.text !== "") {
    if (f.text.length > FILE_SAVE.textChars) throw new OpsError(`A text is at most ${FILE_SAVE.textChars.toLocaleString("en")} characters. Store a larger file by its https address.`);
    const mime = mimeOf(name);
    return fileStore(ctx, { name, mime: mime && /^(text\/|application\/(json|xml|yaml))/.test(mime) && mime !== "text/html" ? mime : "text/plain", bytes: new TextEncoder().encode(f.text), origin, refs });
  }
  if (f.base64 !== undefined && f.base64 !== "") {
    const clean = f.base64.replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(clean)) throw new OpsError("base64 is not valid base64.");
    if (clean.length * 0.75 > FILE_SAVE.base64Bytes + 3) throw new OpsError(`As base64 a file is at most ${human(FILE_SAVE.base64Bytes)}. Store a larger file by its https address.`);
    return fileStore(ctx, { name, mime: f.mime || mimeOf(name) || undefined, bytes: new Uint8Array(Buffer.from(clean, clean.includes("-") || clean.includes("_") ? "base64url" : "base64")), origin, refs });
  }
  let got: Awaited<ReturnType<typeof fetchPublic>>;
  try {
    got = await fetcher(f.url!, { maxBytes: FILE_SAVE.urlBytes, timeoutMs: FILE_SAVE.urlTimeoutMs, maxRedirects: FILE_SAVE.urlRedirects });
  } catch (e) {
    if (e instanceof PublicFetchError) throw new OpsError(`The file was not fetched: ${e.message}. Only https addresses on the public internet are fetched, up to ${human(FILE_SAVE.urlBytes)}.`);
    throw e;
  }
  const u = new URL(f.url!);
  return fileStore(ctx, { name, mime: got.contentType && got.contentType !== "application/octet-stream" ? got.contentType : mimeOf(name) || undefined, bytes: got.bytes, origin, refs, from: `${u.origin}${u.pathname}` });
}

const sameRef = (a: Ref, b: Ref) => a.kind === b.kind && a.key === b.key;

/**
 * What a file or document is hung on, in words for the journal: a desk item and a project by their title, anything
 * else by kind and key. A sentence the human reads on the desk never shows an item's id.
 */
async function refsInWords(ctx: Ctx, refs: Ref[]) {
  const db = await getDb();
  const ids = (kind: string) => refs.filter((r) => r.kind === kind && UUID.test(r.key)).map((r) => r.key);
  const [items, projects] = await Promise.all([
    ids("item").length ? db.select({ id: s.items.id, title: s.items.title }).from(s.items).where(and(eq(s.items.workspaceId, ctx.workspaceId), inArray(s.items.id, ids("item")))) : [],
    ids("project").length ? db.select({ id: s.projects.id, title: s.projects.title }).from(s.projects).where(and(eq(s.projects.workspaceId, ctx.workspaceId), inArray(s.projects.id, ids("project")))) : [],
  ]);
  const title = new Map([...items, ...projects].map((r) => [r.id, r.title]));
  return refs.map((r) => (title.has(r.key) ? msg(ctx).named(title.get(r.key)!) : `${r.kind} ${r.key}`)).join(", ");
}

/** Hangs a file on something: a project, a desk item, an object or any other key. What it already hangs on stays. */
export const fileAttach = act(async function fileAttach(ctx: Ctx, fileId: string, refs: Ref[]) {
  const file = await fileGet(ctx.workspaceId, fileId);
  const added = (await fileRefs(ctx, refs)).filter((r) => !file.refs.some((h) => sameRef(h, r)));
  if (added.length === 0) return { ...file, unchanged: true as const };
  if (file.refs.length + added.length > MAX_FILE_REFS) throw new OpsError(`A file hangs on at most ${MAX_FILE_REFS} things.`);
  const db = await getDb();
  const [row] = await db.update(s.files).set({ refs: [...file.refs, ...added] }).where(and(eq(s.files.id, file.id), eq(s.files.workspaceId, ctx.workspaceId))).returning();
  await journalWrite(ctx, "action", msg(ctx).fileAttached(file.name, await refsInWords(ctx, added)), { fileId: file.id, name: file.name, added, refs: row.refs, before: file.refs }, { type: "file.attached", refs: [{ kind: "file", key: file.id }, ...added] });
  return { ...row, unchanged: false as const };
});

/** Takes a file off something it hangs on. The file itself stays. */
export const fileDetach = act(async function fileDetach(ctx: Ctx, fileId: string, refs: Ref[]) {
  const file = await fileGet(ctx.workspaceId, fileId);
  const gone = normalise(refs).filter((r) => file.refs.some((h) => sameRef(h, r)));
  if (gone.length === 0) return { ...file, unchanged: true as const };
  const db = await getDb();
  const [row] = await db.update(s.files).set({ refs: file.refs.filter((h) => !gone.some((r) => sameRef(h, r))) }).where(and(eq(s.files.id, file.id), eq(s.files.workspaceId, ctx.workspaceId))).returning();
  await journalWrite(ctx, "action", msg(ctx).fileDetached(file.name, await refsInWords(ctx, gone)), { fileId: file.id, name: file.name, removed: gone, refs: row.refs, before: file.refs }, { type: "file.detached", refs: [{ kind: "file", key: file.id }, ...gone] });
  return { ...row, unchanged: false as const };
});

const fileColumns = { id: s.files.id, name: s.files.name, mime: s.files.mime, size: s.files.size, origin: s.files.origin, refs: s.files.refs, createdBy: s.files.createdBy, createdAt: s.files.createdAt, hasText: sql<boolean>`${s.files.text} is not null` };
export type FileInfo = Awaited<ReturnType<typeof fileList>>[number];

/** Stored files, newest first. `about` narrows to those that hang on one key, `pictures` to the raster pictures a page can preview. */
/**
 * What of the files an access narrowed by `scope` may see: those made within its period, and of the files that
 * are mail (an original or an attachment taken from a mailbox) only those of its mailboxes.
 */
function fileScopeWhere(workspaceId: string, scope: AccessScope | undefined) {
  if (!scope) return undefined;
  const f = s.files;
  const { after, before } = scopePeriod(scope);
  const boxes = scopeMailboxes(scope);
  const mailOk =
    boxes === null ? undefined
    : boxes.length === 0 ? ne(f.origin, "mailbox")
    : sql`(${f.origin} <> 'mailbox' or exists (select 1 from ${s.mailMessages} mm where mm.workspace_id = ${workspaceId} and mm.account in (${sql.join(boxes.map((b) => sql`${b}`), sql`, `)}) and mm.provider_id in (select r->>'key' from jsonb_array_elements(${f.refs}) r where r->>'kind' = 'mail')))`;
  return and(after ? gte(f.createdAt, after) : undefined, before ? lt(f.createdAt, before) : undefined, mailOk);
}

export async function fileList(workspaceId: string, opts: { query?: string; limit?: number; about?: Ref; pictures?: boolean; scope?: AccessScope } = {}) {
  const db = await getDb();
  const q = opts.query?.trim();
  const about = opts.about ? normalise([opts.about])[0] : undefined;
  return db
    .select(fileColumns)
    .from(s.files)
    .where(and(eq(s.files.workspaceId, workspaceId), q ? or(ilike(s.files.name, `%${q}%`), ilike(s.files.text, `%${q}%`)) : undefined, about ? sql`${s.files.refs} @> ${JSON.stringify([about])}::jsonb` : undefined, opts.pictures ? inArray(s.files.mime, RASTER_MIMES) : undefined, fileScopeWhere(workspaceId, opts.scope)))
    .orderBy(desc(s.files.createdAt))
    .limit(Math.min(opts.limit ?? 100, 500));
}

/**
 * The files that hang on several things of one kind at once (the desk items on a page, the open projects),
 * by key, in one query bound to the workspace.
 */
export async function filesAbout(workspaceId: string, kind: string, keys: string[]) {
  const found = new Map<string, FileInfo[]>();
  if (!keys.length) return found;
  const db = await getDb();
  const wanted = new Set(keys);
  const rows = await db
    .select(fileColumns)
    .from(s.files)
    .where(and(eq(s.files.workspaceId, workspaceId), sql`exists (select 1 from jsonb_array_elements(${s.files.refs}) r where r->>'kind' = ${kind} and r->>'key' in (${sql.join(keys.map((k) => sql`${k}`), sql`, `)}))`))
    .orderBy(s.files.createdAt)
    .limit(500);
  for (const row of rows) for (const r of row.refs) if (r.kind === kind && wanted.has(r.key)) found.set(r.key, [...(found.get(r.key) ?? []), row]);
  return found;
}

/**
 * What the given files hang on, in words a human knows: a project by its title, a desk item by its title,
 * anything else by kind and key. For the Files page, which groups by this.
 */
export async function fileHomes(workspaceId: string, files: { refs: Ref[] }[]) {
  const db = await getDb();
  const ids = (kind: string) => [...new Set(files.flatMap((f) => f.refs.filter((r) => r.kind === kind && UUID.test(r.key)).map((r) => r.key)))].slice(0, 500);
  const [projects, items] = await Promise.all([
    ids("project").length ? db.select({ id: s.projects.id, title: s.projects.title }).from(s.projects).where(and(eq(s.projects.workspaceId, workspaceId), inArray(s.projects.id, ids("project")))).limit(500) : [],
    ids("item").length ? db.select({ id: s.items.id, title: s.items.title }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), inArray(s.items.id, ids("item")))).limit(500) : [],
  ]);
  return { projects: new Map(projects.map((p) => [p.id, p.title])), items: new Map(items.map((i) => [i.id, i.title])) };
}

/** A file's description and the text found in it. */
export async function fileGet(workspaceId: string, id: string, scope?: AccessScope) {
  const db = await getDb();
  const [row] = UUID.test(id) ? await db.select().from(s.files).where(and(eq(s.files.id, id), eq(s.files.workspaceId, workspaceId), fileScopeWhere(workspaceId, scope))) : [];
  if (!row) throw new OpsError(`File ${id} not found`);
  return row;
}

export async function fileBytes(workspaceId: string, id: string, scope?: AccessScope) {
  const file = await fileGet(workspaceId, id, scope);
  const db = await getDb();
  const [row] = await db.select({ erasedAt: s.files.erasedAt }).from(s.files).where(and(eq(s.files.workspaceId, workspaceId), eq(s.files.id, file.id)));
  if (row?.erasedAt) throw new OpsError("This file was erased with the person it was about; only its checksum is kept.");
  return { file, bytes: await getObject(file.storageKey) };
}

/**
 * A small preview of a stored picture, for tiles and attachments: read from storage where it was made before,
 * otherwise made from the original once and kept beside it (`thumbKey`), so a page of pictures costs kilobytes.
 * Only raster pictures; null for anything else, for what is too large and for what cannot be read as a picture.
 * Not an action: it writes no row and no fact, only a copy that can be made again from the original.
 */
export async function fileThumb(workspaceId: string, id: string, scope?: AccessScope): Promise<Uint8Array | null> {
  const file = await fileGet(workspaceId, id, scope);
  if (!isRaster(file.mime) || file.size > THUMB.maxBytes) return null;
  const db = await getDb();
  const [row] = await db.select({ erasedAt: s.files.erasedAt }).from(s.files).where(and(eq(s.files.workspaceId, workspaceId), eq(s.files.id, file.id)));
  if (row?.erasedAt) throw new OpsError("This file was erased with the person it was about; only its checksum is kept.");
  const key = thumbKey(file.storageKey);
  const kept = await getObject(key).catch(() => null);
  if (kept) return new Uint8Array(kept);
  return thumbOnce(key, async () => {
    const made = await makeThumb(await getObject(file.storageKey));
    if (made) await putObject(key, made, "image/webp").catch(() => null);
    return made;
  });
}

// ---------- Documents: what is written while working, and used again ----------

export type DocumentInput = { title: string; kind?: DocumentKind; text?: string; columns?: string[]; rows?: unknown[]; csv?: string; about?: Ref[] };
export type DocumentEdit = { title?: string; text?: string; replace?: { find: string; with: string }[]; append?: string; csv?: string; about?: Ref[]; detach?: Ref[]; version?: number } & TableEdit;
export type DocumentRow = typeof s.documents.$inferSelect;

/** A document error from the pure helpers, as the error every caller already turns into words. */
function inDocument<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof DocumentError) throw new OpsError(e.message);
    throw e;
  }
}

function documentTitle(title: string) {
  const t = title.trim();
  if (!t) throw new OpsError("A document needs a title.");
  if (t.length > DOCUMENT.titleChars) throw new OpsError(`A title is at most ${DOCUMENT.titleChars} characters.`);
  return t;
}

/**
 * What a table holds that is not a document's (rule 13). Secrets and highly sensitive numbers (a password, a key, a card
 * or identity document's number) are refused, on create and on an edit that adds them. Contact data (names, emails,
 * phones, such as a list of exhibitors' public addresses) is kept, with a notice: a document cannot be erased per
 * person, and a list worked through with a status that changes is better a kind of data (skill move_list). An edit gets
 * the notice only where it adds such columns or addresses to what was there.
 */
function tableCheck(table: Table | null, before?: Table | null): string | undefined {
  if (!table) return;
  const secret = secretsInTable(table);
  const secretWas = before ? secretsInTable(before) : { columns: [], cells: 0 };
  const secretColumns = secret.columns.filter((c) => !secretWas.columns.includes(c));
  const secretCells = secret.cells > secretWas.cells ? secret.cells : 0;
  if (secretColumns.length || secretCells) {
    const what = [secretColumns.length ? `columns ${secretColumns.map((c) => `"${c}"`).join(", ")}` : "", secretCells ? `${secretCells} cell${secretCells === 1 ? "" : "s"} with a password, key or card number` : ""].filter(Boolean).join(" and ");
    throw new OpsError(`This table holds secrets or highly sensitive numbers (${what}). Passwords, keys, card and identity document numbers are never kept in the office: leave them out (a sign-in is kept in the password manager, account_save names where). Nothing was saved.`);
  }
  const now = personalInTable(table);
  const was = before ? personalInTable(before) : { columns: [], emails: 0 };
  const columns = now.columns.filter((c) => !was.columns.includes(c));
  const emails = now.emails > was.emails ? now.emails : 0;
  if (!columns.length && !emails) return;
  return "Note: this table holds contact columns. For an outreach or CRM list kept up to date with status changes, a kind of data (record_save, skill move_list) fits better, and a person's data there can be erased per person.";
}

/** A document's whole state as the journal keeps it: enough to show any earlier version. */
/** A document as its entries hold it: the content is free text, sealed with the entry's key. */
const documentState = (d: Pick<DocumentRow, "title" | "kind" | "body" | "table" | "refs">) => ({ title: d.title, kind: d.kind, ...(d.kind === "text" ? { text: freeText(d.body) } : { table: freeText(d.table) }), refs: d.refs });

/**
 * Creates a document: a text (markdown) or a table (columns and rows, or CSV whose first line names the
 * columns). `about` says what it belongs to, like a file's keys. The whole content goes to the journal.
 */
export const documentCreate = act(async function documentCreate(ctx: Ctx, d: DocumentInput) {
  const title = documentTitle(d.title);
  const tabular = d.columns !== undefined || d.rows !== undefined || (d.csv ?? "") !== "";
  const kind: DocumentKind = d.kind ?? (tabular ? "table" : "text");
  if (kind === "text" && tabular) throw new OpsError("A text document takes text, not columns, rows or csv.");
  if (kind === "table" && (d.text ?? "") !== "") throw new OpsError("A table takes columns and rows, or csv, not text.");
  const body = kind === "text" ? inDocument(() => checkText(d.text ?? "")) : "";
  const table = kind === "table" ? inDocument(() => ((d.csv ?? "").trim() ? parseCsv(d.csv!) : checkTable({ columns: d.columns ?? [], rows: d.rows ?? [] }))) : null;
  const notice = tableCheck(table);
  const refs = await fileRefs(ctx, d.about, "document");
  const db = await getDb();
  const at = clock();
  const [row] = await db.insert(s.documents).values({ workspaceId: ctx.workspaceId, title, kind, body, table, refs, createdBy: ctx.actor, createdAt: at, updatedBy: ctx.actor, updatedAt: at }).returning();
  await journalWrite(ctx, "action", msg(ctx).documentCreated(title), { documentId: row.id, version: row.version, ...documentState(row) }, { type: "document.created", refs: [{ kind: "document", key: row.id }, ...refs] });
  return { ...row, notice };
});

export async function documentGet(workspaceId: string, id: string, scope?: AccessScope) {
  const db = await getDb();
  const { after, before } = scopePeriod(scope);
  const [row] = UUID.test(id) ? await db.select().from(s.documents).where(and(eq(s.documents.id, id), eq(s.documents.workspaceId, workspaceId), after ? gte(s.documents.createdAt, after) : undefined, before ? lt(s.documents.createdAt, before) : undefined)) : [];
  if (!row) throw new OpsError(`Document ${id} not found`);
  return row;
}

/**
 * Reads a document. A text comes whole; a table comes with its columns and a range of rows (from `from`,
 * at most `count`, counted from 0), so a long one is read in parts. `version` is what an edit names to be
 * sure nobody changed it in between.
 */
export async function documentRead(workspaceId: string, id: string, range: { from?: number; count?: number; offset?: number; limit?: number } = {}, scope?: AccessScope) {
  const d = await documentGet(workspaceId, id, scope);
  const base = { id: d.id, title: d.title, kind: d.kind, version: d.version, about: d.refs, updatedBy: d.updatedBy, updatedAt: d.updatedAt };
  // A long text comes in pieces that fit an answer (`textPage`), never cut: textPart.next is where to read on.
  if (d.kind === "text") { const p = textPage(d.body, range.offset, Math.min(Math.max(1, range.limit ?? SKILL_BODY.pageChars), SKILL_BODY.pageChars)); return { ...base, text: p.text, ...(p.part ? { textPart: p.part } : {}) }; }
  const rows = d.table?.rows ?? [];
  const from = Math.max(0, Math.floor(range.from ?? 0));
  const count = Math.min(Math.max(1, Math.floor(range.count ?? DOCUMENT.readRows)), DOCUMENT.readRows);
  const part = rows.slice(from, from + count);
  return { ...base, columns: d.table?.columns ?? [], totalRows: rows.length, firstRow: from, rows: part, ...(from + part.length < rows.length ? { more: `rows ${from + part.length} to ${rows.length - 1} not shown: read on with from=${from + part.length}` } : {}) };
}

/**
 * Changes a document. For a text: the whole text, places replaced (each found exactly once), or text
 * appended. For a table: new columns and/or rows, cells set, rows removed or appended, or CSV for the whole.
 * `about` and `detach` hang it on things or take it off. With `version`, a document someone else changed since
 * is refused instead of overwritten. A change that changes nothing writes nothing.
 */
export const documentEdit = act(async function documentEdit(ctx: Ctx, id: string, e: DocumentEdit) {
  const doc = await documentGet(ctx.workspaceId, id);
  if (e.version !== undefined && e.version !== doc.version) throw new OpsError(`Document "${doc.title}" was changed since you read it (now version ${doc.version}). Read it again with document_read and make your change on what is there now.`);
  const title = e.title !== undefined ? documentTitle(e.title) : doc.title;
  const tableEdit = e.columns !== undefined || e.rows !== undefined || e.appendRows?.length || e.setCells?.length || e.removeRows?.length || (e.csv ?? "") !== "";
  const textEdit = e.text !== undefined || e.replace?.length || e.append !== undefined;
  if (doc.kind === "text" && tableEdit) throw new OpsError(`"${doc.title}" is a text: change it with text, replace or append.`);
  if (doc.kind === "table" && textEdit) throw new OpsError(`"${doc.title}" is a table: change it with columns, rows, append_rows, set_cells, remove_rows or csv.`);
  const body = doc.kind === "text" && textEdit ? inDocument(() => {
    let t = e.text ?? doc.body;
    if (e.replace?.length) t = applyTextEdits(t, e.replace);
    if (e.append) t = t ? `${t.replace(/\s+$/, "")}\n\n${e.append}` : e.append;
    return checkText(t);
  }) : doc.body;
  const table = doc.kind === "table" && tableEdit ? inDocument(() => ((e.csv ?? "").trim() ? parseCsv(e.csv!) : applyTableEdit(doc.table ?? { columns: [], rows: [] }, e))) : doc.table;
  const notice = table !== doc.table ? tableCheck(table, doc.table) : undefined;
  const changed = title !== doc.title || body !== doc.body || JSON.stringify(table) !== JSON.stringify(doc.table);
  let row = doc;
  if (changed) {
    const db = await getDb();
    // Saved only over the version it was read at: two writers at once cannot silently undo each other.
    const [saved] = await db.update(s.documents).set({ title, body, table, version: doc.version + 1, updatedBy: ctx.actor, updatedAt: clock() }).where(and(eq(s.documents.id, doc.id), eq(s.documents.workspaceId, ctx.workspaceId), eq(s.documents.version, doc.version))).returning();
    if (!saved) throw new OpsError(`Document "${doc.title}" was changed at the same moment by someone else. Read it again and repeat your change.`);
    await journalWrite(ctx, "action", msg(ctx).documentUpdated(title), { documentId: doc.id, version: saved.version, ...documentState(saved), before: documentState(doc) }, { type: "document.updated", refs: [{ kind: "document", key: doc.id }, ...doc.refs] });
    row = saved;
  }
  if (e.detach?.length) row = await documentDetach(ctx, doc.id, e.detach);
  if (e.about?.length) row = await documentAttach(ctx, doc.id, e.about);
  return { ...row, unchanged: !changed && row.refs === doc.refs, notice };
});

/** Hangs a document on something: a project, a desk item, an object, a skill. What it already hangs on stays. */
export const documentAttach = act(async function documentAttach(ctx: Ctx, id: string, refs: Ref[]) {
  const doc = await documentGet(ctx.workspaceId, id);
  const added = (await fileRefs(ctx, refs, "document")).filter((r) => !doc.refs.some((h) => sameRef(h, r)));
  if (added.length === 0) return doc;
  if (doc.refs.length + added.length > DOCUMENT.refs) throw new OpsError(`A document hangs on at most ${DOCUMENT.refs} things.`);
  const db = await getDb();
  const [row] = await db.update(s.documents).set({ refs: [...doc.refs, ...added] }).where(and(eq(s.documents.id, doc.id), eq(s.documents.workspaceId, ctx.workspaceId))).returning();
  await journalWrite(ctx, "action", msg(ctx).documentAttached(doc.title, await refsInWords(ctx, added)), { documentId: doc.id, title: doc.title, added, refs: row.refs, before: doc.refs }, { type: "document.attached", refs: [{ kind: "document", key: doc.id }, ...added] });
  return row;
});

/** Takes a document off something it hangs on. The document stays. */
export const documentDetach = act(async function documentDetach(ctx: Ctx, id: string, refs: Ref[]) {
  const doc = await documentGet(ctx.workspaceId, id);
  const gone = normalise(refs).filter((r) => doc.refs.some((h) => sameRef(h, r)));
  if (gone.length === 0) return doc;
  const db = await getDb();
  const [row] = await db.update(s.documents).set({ refs: doc.refs.filter((h) => !gone.some((r) => sameRef(h, r))) }).where(and(eq(s.documents.id, doc.id), eq(s.documents.workspaceId, ctx.workspaceId))).returning();
  await journalWrite(ctx, "action", msg(ctx).documentDetached(doc.title, await refsInWords(ctx, gone)), { documentId: doc.id, title: doc.title, removed: gone, refs: row.refs, before: doc.refs }, { type: "document.detached", refs: [{ kind: "document", key: doc.id }, ...gone] });
  return row;
});

/** Removes a document. Its whole last state stays in the journal, so nothing written is lost. */
export const documentRemove = act(async function documentRemove(ctx: Ctx, id: string) {
  const doc = await documentGet(ctx.workspaceId, id);
  const db = await getDb();
  await db.delete(s.documents).where(and(eq(s.documents.id, doc.id), eq(s.documents.workspaceId, ctx.workspaceId)));
  await journalWrite(ctx, "action", msg(ctx).documentRemoved(doc.title), { documentId: doc.id, version: doc.version, before: documentState(doc) }, { type: "document.removed", refs: [{ kind: "document", key: doc.id }, ...doc.refs] });
  return { id: doc.id, title: doc.title, removed: true as const };
});

const documentColumns = {
  id: s.documents.id, title: s.documents.title, kind: s.documents.kind, refs: s.documents.refs, version: s.documents.version, updatedBy: s.documents.updatedBy, updatedAt: s.documents.updatedAt,
  excerpt: sql<string>`left(${s.documents.body}, 200)`,
  columns: sql<string[] | null>`${s.documents.table} -> 'columns'`,
  rowCount: sql<number | null>`jsonb_array_length(${s.documents.table} -> 'rows')`,
};
export type DocumentInfo = Awaited<ReturnType<typeof documentList>>[number];

/** Documents, last changed first, without their content. `query` matches the title and the content, `about` narrows to one key. */
export async function documentList(workspaceId: string, opts: { query?: string; about?: Ref; kind?: DocumentKind; limit?: number; scope?: AccessScope } = {}) {
  const db = await getDb();
  const { after, before } = scopePeriod(opts.scope);
  const q = opts.query?.trim();
  const about = opts.about ? normalise([opts.about])[0] : undefined;
  return db
    .select(documentColumns)
    .from(s.documents)
    .where(and(eq(s.documents.workspaceId, workspaceId), opts.kind ? eq(s.documents.kind, opts.kind) : undefined, q ? or(ilike(s.documents.title, `%${q}%`), ilike(s.documents.body, `%${q}%`), sql`${s.documents.table}::text ilike ${`%${q}%`}`) : undefined, about ? sql`${s.documents.refs} @> ${JSON.stringify([about])}::jsonb` : undefined, after ? gte(s.documents.createdAt, after) : undefined, before ? lt(s.documents.createdAt, before) : undefined))
    .orderBy(desc(s.documents.updatedAt))
    .limit(Math.min(opts.limit ?? 100, 500));
}

/** The documents that hang on several things of one kind at once, by key, in one query bound to the workspace. */
export async function documentsAbout(workspaceId: string, kind: string, keys: string[]) {
  const found = new Map<string, DocumentInfo[]>();
  if (!keys.length) return found;
  const db = await getDb();
  const wanted = new Set(keys);
  const rows = await db
    .select(documentColumns)
    .from(s.documents)
    .where(and(eq(s.documents.workspaceId, workspaceId), sql`exists (select 1 from jsonb_array_elements(${s.documents.refs}) r where r->>'kind' = ${kind} and r->>'key' in (${sql.join(keys.map((k) => sql`${k}`), sql`, `)}))`))
    .orderBy(desc(s.documents.updatedAt))
    .limit(500);
  for (const row of rows) for (const r of row.refs) if (r.kind === kind && wanted.has(r.key)) found.set(r.key, [...(found.get(r.key) ?? []), row]);
  return found;
}

/**
 * What hangs on each of several things of one kind (projects, desk items, a contract's objects, skills): its
 * documents and files by title and id, never their content. This is how an agent that opens a campaign or a
 * task learns which documents to read, without searching for them.
 */
export async function attachedTo(workspaceId: string, kind: string, keys: string[]) {
  const [docs, files] = await Promise.all([documentsAbout(workspaceId, kind, keys), filesAbout(workspaceId, kind, keys)]);
  const out = new Map<string, { documents?: { id: string; title: string; kind: string }[]; files?: { id: string; name: string; mime: string }[] }>();
  for (const key of keys) {
    const d = docs.get(key), f = files.get(key);
    if (d?.length || f?.length) out.set(key, { ...(d?.length ? { documents: d.map((x) => ({ id: x.id, title: x.title, kind: x.kind })) } : {}), ...(f?.length ? { files: f.map((x) => ({ id: x.id, name: x.name, mime: x.mime })) } : {}) });
  }
  return out;
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { UUID, documentColumns, fileColumns, fileScopeWhere };
