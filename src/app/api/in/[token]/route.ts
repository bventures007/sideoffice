import { rawReceive, resolveSource } from "@/core/ops";
import { deliveryId, MAX_BODY_BYTES, overLimit, refuse, slowDown } from "@/lib/intake";

/**
 * The open door: a sender throws in whatever it has, in its own shape. Stored unchanged as a source; the
 * connected agent reads it against the contracts later. Always answers quickly, so a webhook is not retried.
 */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const door = await resolveSource((await params).token);
  if (!door) return refuse(401, "Unknown address. Create a data source under Settings › Sources and use its address.");
  const wait = overLimit(door.id);
  if (wait !== null) return slowDown(wait);
  const body = await req.text();
  if (body.length > MAX_BODY_BYTES) return refuse(413, "The delivery is larger than 2 MB.");
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    payload = { text: body };
  }
  const r = await rawReceive(door.ctx, door.source, payload, { id: deliveryId(req), body });
  return Response.json({ ok: true, id: r.id, duplicate: r.duplicate }, { status: r.duplicate ? 200 : 201 });
}
