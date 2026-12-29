import { mailAttachmentBytes, OpsError } from "@/core/ops";
import { requireWorkspace } from "@/lib/session";

/** Download of one attachment, cut out of the archived original, for the signed-in human of its workspace only. */
export async function GET(req: Request) {
  const { workspace } = await requireWorkspace();
  const url = new URL(req.url);
  try {
    const a = await mailAttachmentBytes(workspace.id, url.searchParams.get("m") ?? "", Number(url.searchParams.get("i")));
    return new Response(a.bytes as BodyInit, {
      headers: {
        "content-type": a.mime,
        "content-length": String(a.bytes.byteLength),
        // Always a download, never rendered in our origin (rule 13).
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.name)}`,
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof OpsError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
