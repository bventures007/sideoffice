import { rawIngest } from "@/core/ops";
import { ctxFromBearer, unauthorized } from "@/lib/bearer";

/** Universal intake: shop webhooks, forwarded emails, exports. Everything lands unchanged in raw data. */
export async function POST(req: Request, { params }: { params: Promise<{ source: string }> }) {
  const ctx = await ctxFromBearer(req);
  if (!ctx) return unauthorized();
  const { source } = await params;
  const text = await req.text();
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = { text };
  }
  const r = await rawIngest({ ...ctx, actor: `source:${source}` }, source, payload);
  return Response.json({ id: r.id }, { status: 201 });
}
