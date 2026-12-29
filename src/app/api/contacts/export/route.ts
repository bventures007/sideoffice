import { subjectExport } from "@/core/ops";
import { requireActive } from "@/lib/session";

/**
 * A person's right of access: everything the company keeps about one contact, as one JSON file to hand over
 * (`subjectExport`, journalled). Always an attachment, never rendered in our origin.
 */
export async function GET(req: Request) {
  const { ctx } = await requireActive();
  const key = new URL(req.url).searchParams.get("c") ?? "";
  if (!/^c_[a-z0-9]+$/.test(key)) return new Response("Not found", { status: 404 });
  const data = await subjectExport(ctx, key).catch(() => null);
  if (!data) return new Response("Not found", { status: 404 });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="contact-${key}-${day}.json"`, "cache-control": "no-store" } });
}
