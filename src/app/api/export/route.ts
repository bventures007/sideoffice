import { BRAND_SLUG } from "@/core/brand";
import { exportWorkspace, OpsError } from "@/core/ops";
import { backupArchive } from "@/lib/backup";
import { requireActive } from "@/lib/session";

/** The whole company as one archive: every table, the journal with its chain, and every stored file. */
async function archive(password?: string) {
  const { ctx } = await requireActive();
  const day = new Date().toISOString().slice(0, 10);
  return new Response(backupArchive(await exportWorkspace(ctx, { password })), { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${BRAND_SLUG}-backup-${day}${password === undefined ? "" : "-with-password"}.zip"`, "cache-control": "no-store" } });
}

export const GET = () => archive();

/** The same under a password, so it can be put back on another server. A form, so the password is in no address. */
export async function POST(req: Request) {
  if (req.headers.get("sec-fetch-site") && req.headers.get("sec-fetch-site") !== "same-origin") return new Response("Not from here", { status: 403 });
  const password = (await req.formData().catch(() => null))?.get("password");
  try {
    return await archive(typeof password === "string" ? password : "");
  } catch (e) {
    if (e instanceof OpsError) return new Response(e.message, { status: 422 });
    throw e;
  }
}
