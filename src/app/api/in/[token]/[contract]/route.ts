import { OpsError, resolveSource, sourceDeliver } from "@/core/ops";
import { deliveryId, MAX_BODY_BYTES, overLimit, refuse, slowDown } from "@/lib/intake";

/**
 * The strict door: the sender delivers `{ "key": "...", "data": { ... } }` in the shape of the contract named in
 * the address and is told at once whether it holds: 200, or 422 with the reason.
 */
export async function POST(req: Request, { params }: { params: Promise<{ token: string; contract: string }> }) {
  const { token, contract } = await params;
  const door = await resolveSource(token);
  if (!door) return refuse(401, "Unknown address. Create a data source under Settings › Sources and use its address.");
  const wait = overLimit(door.id);
  if (wait !== null) return slowDown(wait);
  const body = await req.text();
  if (body.length > MAX_BODY_BYTES) return refuse(413, "The delivery is larger than 2 MB.");
  let parsed: { key?: unknown; data?: unknown };
  try {
    parsed = JSON.parse(body);
  } catch {
    return refuse(400, "The body is not JSON.");
  }
  const key = typeof parsed?.key === "number" ? String(parsed.key) : parsed?.key;
  if (typeof key !== "string" || !key.trim() || typeof parsed.data !== "object" || parsed.data === null) {
    return refuse(400, 'Send { "key": "<the object\'s own number>", "data": { ...the object as the contract describes it } }.');
  }
  try {
    const r = await sourceDeliver(door.ctx, door.source, contract, key.trim(), parsed.data, deliveryId(req));
    // Kept but not yet turned into an object (the package of the account is used up): accepted, with the reason.
    if ("waiting" in r && r.waiting) return Response.json({ ok: true, contract: r.contract, key: r.key, stored: false, waiting: r.waiting }, { status: 202 });
    return Response.json({ ok: true, contract: r.contract, key: r.key, duplicate: r.duplicate, unchanged: r.unchanged });
  } catch (e) {
    if (e instanceof OpsError) return refuse(422, e.message);
    throw e;
  }
}
