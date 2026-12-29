import { downloadName, toCsv, toXlsx } from "@/core/documents";
import { documentGet, OpsError } from "@/core/ops";
import { requireWorkspace } from "@/lib/session";

/**
 * Download of one document, for the signed-in human of its workspace only: a text as markdown, a table as
 * CSV or as an Excel workbook (`?as=xlsx`). Always a download, never shown as a page in our origin.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { workspace } = await requireWorkspace();
  try {
    const doc = await documentGet(workspace.id, (await params).id);
    const as = new URL(req.url).searchParams.get("as");
    const table = doc.table ?? { columns: [], rows: [] };
    const [bytes, type, ext] =
      doc.kind === "text" ? [new TextEncoder().encode(doc.body), "text/markdown; charset=utf-8", "md"]
      : as === "xlsx" ? [toXlsx(table, doc.title), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"]
      : [new TextEncoder().encode(`﻿${toCsv(table)}`), "text/csv; charset=utf-8", "csv"];
    return new Response(bytes as BodyInit, {
      headers: {
        "content-type": type,
        "content-length": String(bytes.byteLength),
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(downloadName(doc.title, ext))}`,
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof OpsError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
