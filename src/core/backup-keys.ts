import { randomBytes } from "node:crypto";
import { digest, open, openWith, passwordKey, seal, sealWith } from "@/lib/secretbox";
import { type Backup } from "./ops/company";
import { OpsError } from "./ops/base";
import { EMAIL_KEY, isObj, journalOpen, refDigest } from "./ops/journal";

/**
 * What of a backup hangs on the server it was made on (rule 25): the keys that open the journal's sealed parts, the
 * digests its index finds an address by, a source's address and a waiting proposal for the blocklist. With a password
 * they travel in one box only that password opens (version 2) and are sealed anew where the backup is put back; the
 * rest of the file is as readable as ever. Without one they stay sealed with the server's secret (version 1).
 */
export const BACKUP_PASSWORD = { min: 12, max: 200 };

/**
 * Why a backup is not put back, where the page has words of its own for it: it wants its password, that was the wrong one,
 * it belongs to another server, or its company is still here.
 */
export class BackupLocked extends OpsError {
  constructor(readonly reason: "password" | "wrong" | "foreign" | "exists", message: string) { super(message); }
}

type Row = Record<string, unknown>;
type Tables = Backup["tables"];
type Box = { subjects: Record<string, string>; entries: Record<string, string>; refs: Record<string, string>; sources: Record<string, string>; items: Record<string, string> };

/** Stands in the file where the box holds the value. Not null, which says erased. */
const BOXED = "boxed";
const rows = (t: Tables, name: string): Row[] => (Array.isArray(t[name]) ? t[name] : []);
const proposal = (r: Row) => (isObj(r.setupChange) && typeof r.setupChange.sealed === "string" ? (r.setupChange as Row & { sealed: string }) : null);
const tryOpen = (sealed: string) => { try { return open(sealed); } catch { return null; } };

/** Whether this server's secret opens every key the journal needs. */
export const keysOpen = (t: Tables) => [...rows(t, "subjectKeys"), ...rows(t, "entryKeys")].every((r) => !r.key || tryOpen(r.key as string) !== null);

/** Says which server's secret a backup without a password hangs on, and nothing about the secret. */
export const sealedBy = () => digest("cofounder-backup");

/** Every text in a value, however deep. */
function* texts(v: unknown): Generator<string> {
  if (typeof v === "string") yield v;
  else if (v && typeof v === "object") for (const x of Object.values(v)) yield* texts(x);
}

/**
 * The identifiers behind the index's digests, by token. A digest cannot be turned round, so each is looked for among
 * what the company holds, the journal's sealed parts included. One that stands nowhere any more is not found, and an
 * erased person's has no row here to find.
 */
async function identifiers(workspaceId: string, t: Tables) {
  const want = new Map(rows(t, "refTokens").map((r) => [`${r.kind} ${r.digest}`, r.token as string]));
  const kinds = [...new Set(rows(t, "refTokens").map((r) => r.kind as string))];
  const found: Record<string, string> = {}, seen = new Set<string>();
  const offer = (value: string, only: string[]) => {
    for (const kind of only) {
      const at = `${kind} ${refDigest(workspaceId, kind, value)}`, token = want.get(at);
      if (token) { found[token] = value; want.delete(at); }
    }
  };
  const look = (v: unknown) => {
    for (const text of texts(v)) {
      if (!want.size) return;
      for (const [mail] of text.matchAll(/[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[^\s@<>"'(),;:.]+/g)) if (!seen.has(mail)) { seen.add(mail); offer(mail, kinds); }
      for (const [number] of text.matchAll(/\+?\d[\d\s\-./()]{4,}\d/g)) if (!seen.has(number)) { seen.add(number); offer(number, kinds.filter((k) => k === "phone")); }
      if (text.length > 200 || seen.has(text)) continue;
      seen.add(text);
      offer(text, EMAIL_KEY.test(text.trim()) ? kinds : kinds.filter((k) => k === "phone" || k === "handle"));
    }
  };
  for (const [name, list] of Object.entries(t)) if (name !== "journal" && name !== "refTokens") look(list);
  const entries = rows(t, "journal") as { details?: unknown }[];
  for (let i = 0; i < entries.length && want.size; i += 500) look((await journalOpen(workspaceId, entries.slice(i, i + 500))).map((e) => e.details));
  return found;
}

/** Takes the keys off this server's secret and puts them under the password. The password itself is kept nowhere. */
export async function keysPack(workspaceId: string, t: Tables, password: string): Promise<{ tables: Tables; keys: NonNullable<Backup["keys"]> }> {
  const box: Box = { subjects: {}, entries: {}, refs: await identifiers(workspaceId, t), sources: {}, items: {} };
  const tables: Tables = {
    ...t,
    subjectKeys: rows(t, "subjectKeys").map((r) => (r.key ? ((box.subjects[r.subject as string] = open(r.key as string)), { ...r, key: BOXED }) : r)),
    entryKeys: rows(t, "entryKeys").map((r) => (r.key ? ((box.entries[r.id as string] = open(r.key as string)), { ...r, key: BOXED }) : r)),
    refTokens: rows(t, "refTokens").filter((r) => (r.token as string) in box.refs).map((r) => ({ ...r, digest: BOXED })),
    // Only shown again in the settings; one this server cannot read is left out, as it is there.
    sources: rows(t, "sources").map((r) => {
      const token = r.tokenSealed ? tryOpen(r.tokenSealed as string) : null;
      if (token) box.sources[r.id as string] = token;
      return { ...r, tokenSealed: token ? BOXED : null };
    }),
    items: rows(t, "items").map((r) => {
      const p = proposal(r), text = p && tryOpen(p.sealed);
      if (text) box.items[r.id as string] = text;
      return p && text ? { ...r, setupChange: { ...p, sealed: BOXED } } : r;
    }),
  };
  const salt = randomBytes(16);
  return { tables, keys: { salt: salt.toString("base64url"), box: sealWith(await passwordKey(password, salt), JSON.stringify(box)) } };
}

/** The tables as this server can use them, or why not (`BackupLocked`). Changes nothing. */
export async function keysUnpack(backup: Backup, password?: string): Promise<Tables> {
  const t = backup.tables;
  if (!backup.keys) {
    // An older backup has no mark; its keys tell.
    if ((backup.sealedBy && backup.sealedBy !== sealedBy()) || !keysOpen(t)) throw new BackupLocked("foreign", "This backup was made without a password and belongs to a server with another key, so its journal could not be read here. Take it out again where it was made, with a password.");
    return t;
  }
  if (!password) throw new BackupLocked("password", "This backup has a password. Enter it and choose the file again.");
  let box: Box;
  try {
    box = JSON.parse(openWith(await passwordKey(password, Buffer.from(String(backup.keys.salt), "base64url")), String(backup.keys.box)));
  } catch {
    throw new BackupLocked("wrong", "The password does not fit this backup.");
  }
  const need = (from: Record<string, string>, id: unknown) => {
    if (!Object.hasOwn(from, id as string)) throw new OpsError("This backup lacks a key its journal needs. The file was changed or is damaged; it is not put back.");
    return from[id as string];
  };
  return {
    ...t,
    subjectKeys: rows(t, "subjectKeys").map((r) => (r.key ? { ...r, key: seal(need(box.subjects, r.subject)) } : r)),
    entryKeys: rows(t, "entryKeys").map((r) => (r.key ? { ...r, key: seal(need(box.entries, r.id)) } : r)),
    refTokens: rows(t, "refTokens").map((r) => ({ ...r, digest: refDigest(backup.workspace.id, r.kind as string, need(box.refs, r.token)) })),
    sources: rows(t, "sources").map((r) => (r.tokenSealed ? { ...r, tokenSealed: seal(need(box.sources, r.id)) } : r)),
    items: rows(t, "items").map((r) => { const p = proposal(r); return p?.sealed === BOXED ? { ...r, setupChange: { ...p, sealed: seal(need(box.items, r.id)) } } : r; }),
  };
}
