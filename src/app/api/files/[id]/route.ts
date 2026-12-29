import { fileBytes, OpsError } from "@/core/ops";
import { requireWorkspace } from "@/lib/session";

/** Download of one stored file, for the signed-in human of its workspace only. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { workspace } = await requireWorkspace();
  try {
    const { file, bytes } = await fileBytes(workspace.id, (await params).id);
    return new Response(bytes as BodyInit, {
      headers: {
        "content-type": file.mime,
        "content-length": String(bytes.byteLength),
        // Always a download, never rendered in our origin: an uploaded HTML file must not run as our page.
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof OpsError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
