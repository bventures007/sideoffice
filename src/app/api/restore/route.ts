import { backupCheck, BackupLocked, backupRestore, OpsError, termsAccepted } from "@/core/ops";
import { getLocale } from "@/i18n";
import { readBackupArchive } from "@/lib/backup";
import { getUser } from "@/lib/session";

/**
 * Puts a backup archive into the signed-in person's empty account. The archive is the request body itself,
 * the password of one that has one comes in a header (URL-encoded, never in the address).
 * Nothing is stored before the backup has been checked; if putting it back fails, the files are removed.
 */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
  // A form on another site cannot send this: the browser only attaches the session to requests from our own pages.
  if (req.headers.get("sec-fetch-site") && req.headers.get("sec-fetch-site") !== "same-origin") return Response.json({ error: "Not from here" }, { status: 403 });
  if (!req.body) return Response.json({ error: "No file" }, { status: 400 });
  // No account comes to be before the yes to the terms (rule 27).
  if (!(await termsAccepted(user.id))) return Response.json({ error: "Agree to the terms first" }, { status: 403 });
  const locale = await getLocale();
  try {
    const password = decodeURIComponent(req.headers.get("x-backup-password") ?? "") || undefined;
    const backup = await readBackupArchive(req.body, async (b) => ({ files: (await backupCheck(user, b, locale, password)).files, workspaceId: b.workspace.id }));
    const done = await backupRestore(user, backup, locale, password);
    return Response.json({ ok: true, entries: done.entries, files: done.counts.files ?? 0 });
  } catch (e) {
    if (e instanceof BackupLocked) return Response.json({ error: e.message, locked: e.reason }, { status: 422 });
    if (e instanceof OpsError) return Response.json({ error: e.message }, { status: 422 });
    console.error("restore", e);
    return Response.json({ error: "This file could not be read as a backup" }, { status: 400 });
  }
}
