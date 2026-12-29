import { Unzip, UnzipInflate, Zip, ZipDeflate } from "fflate";
import type { Backup } from "@/core/ops";
import { readableCopies } from "@/core/backup-readable";
import { deleteObject, getObject, putObject } from "./storage";

/**
 * A backup is one zip archive: `backup.json` first (every table, the journal with its chain), then readable copies
 * under `readable/` (documents, knowledge, each kind of data as CSV, with a note on what they are; never read back),
 * and then each stored file under `files/<its storage key>`. Written and read as a stream, so a company with many files
 * never has to fit into memory at once; one file at a time does.
 */
const MANIFEST = "backup.json";
const FILES = "files/";

export function backupArchive(backup: Backup): ReadableStream<Uint8Array> {
  const files = (backup.tables.files ?? []) as { storageKey: string }[];
  let next = -1; // -1: the manifest, then one file per pull
  let zip: Zip;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      zip = new Zip((err, chunk, final) => {
        if (err) return controller.error(err);
        controller.enqueue(chunk);
        if (final) controller.close();
      });
    },
    async pull() {
      const add = (name: string, bytes: Uint8Array, level: 0 | 6) => {
        // Always deflate, even at level 0: a deflated entry says itself where it ends, which a reader needs
        // when the archive arrives as a stream.
        const entry = new ZipDeflate(name, { level });
        zip.add(entry);
        entry.push(bytes, true);
      };
      if (next === -1) {
        add(MANIFEST, new TextEncoder().encode(JSON.stringify(backup)), 6);
        for (const copy of readableCopies(backup)) add(copy.name, new TextEncoder().encode(copy.text), 6);
      }
      else if (next < files.length) {
        // A file whose bytes are gone is left out; its entry in the tables says it existed.
        const bytes = await getObject(files[next].storageKey).catch(() => null);
        if (bytes) add(FILES + files[next].storageKey, bytes, 0);
      } else zip.end();
      next += 1;
    },
  });
}

/**
 * Reads an archive as it arrives. `check` is asked as soon as the manifest is read and before anything is
 * stored; it says which files belong to the backup. Only those are stored, under their own keys. If
 * anything fails, what was stored so far is taken away again.
 */
export async function readBackupArchive(body: ReadableStream<Uint8Array>, check: (backup: Backup) => Promise<{ files: Map<string, string>; workspaceId: string }>): Promise<Backup> {
  let backup: Backup | null = null;
  let allowed: { files: Map<string, string>; workspaceId: string } | null = null;
  const stored: string[] = [];
  const ready: { name: string; bytes: Uint8Array }[] = [];
  let failure: Error | null = null;
  const unzip = new Unzip((file) => {
    const chunks: Uint8Array[] = [];
    file.ondata = (err, chunk, final) => {
      if (err) return void (failure ??= err);
      chunks.push(chunk);
      if (!final) return;
      const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
      let at = 0;
      for (const c of chunks) { bytes.set(c, at); at += c.length; }
      ready.push({ name: file.name, bytes });
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  const handle = async () => {
    while (ready.length) {
      const { name, bytes } = ready.shift()!;
      if (name === MANIFEST) {
        backup = JSON.parse(new TextDecoder().decode(bytes)) as Backup;
        allowed = await check(backup);
      } else if (name.startsWith(FILES)) {
        if (!allowed) throw new Error("A backup starts with backup.json");
        const key = name.slice(FILES.length);
        // Only what the backup itself lists, and only inside its own company's space.
        if (!allowed.files.has(key) || !key.startsWith(`${allowed.workspaceId}/`)) continue;
        await putObject(key, bytes, allowed.files.get(key)!);
        stored.push(key);
      }
    }
  };
  try {
    const reader = body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (failure) throw failure;
      if (done) break;
      unzip.push(value);
      await handle();
    }
    unzip.push(new Uint8Array(0), true);
    if (failure) throw failure;
    await handle();
    if (!backup) throw new Error("No backup.json in this archive");
    return backup;
  } catch (e) {
    await Promise.all(stored.map((key) => deleteObject(key).catch(() => {})));
    throw e;
  }
}
