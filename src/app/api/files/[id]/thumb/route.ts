import { fileThumb, OpsError } from "@/core/ops";
import { requireWorkspace } from "@/lib/session";

/**
 * A small preview of one stored picture, for the signed-in human of its workspace only. A file's bytes never
 * change, so the browser may keep the preview for a day and asks again only after that (`etag` on the id).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { workspace } = await requireWorkspace();
  const id = (await params).id;
  const etag = `"thumb-${id}"`;
  const cache = "private, max-age=86400";
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag, "cache-control": cache } });
  try {
    const bytes = await fileThumb(workspace.id, id);
    if (!bytes) return new Response("Not found", { status: 404 });
    return new Response(bytes as BodyInit, {
      headers: {
        "content-type": "image/webp",
        "content-length": String(bytes.byteLength),
        // Made here from a raster picture, so it is only ever an image; still never a page in our origin.
        "content-disposition": `attachment; filename="preview-${id}.webp"`,
        "x-content-type-options": "nosniff",
        "cache-control": cache,
        etag,
      },
    });
  } catch (e) {
    if (e instanceof OpsError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
