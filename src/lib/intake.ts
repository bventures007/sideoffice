/** What the two doors for outside senders share: reading the body and finding the sender's delivery id. */

export const MAX_BODY_BYTES = 2_000_000;

/**
 * Header names under which senders put the id of a delivery. A list of names, not provider code: the id is only
 * used to store a repeated delivery once. `?id=` in the address works for senders that have none of them.
 */
const DELIVERY_ID_HEADERS = ["idempotency-key", "webhook-id", "x-webhook-id", "x-delivery-id", "x-event-id", "x-request-id", "x-shopify-webhook-id", "x-github-delivery"];

export function deliveryId(req: Request) {
  const fromQuery = new URL(req.url).searchParams.get("id");
  if (fromQuery) return fromQuery;
  for (const name of DELIVERY_ID_HEADERS) {
    const value = req.headers.get(name);
    if (value) return value;
  }
  return null;
}

export const refuse = (status: number, error: string) => Response.json({ ok: false, error }, { status });

/** How many deliveries one source may make per minute before it is told to slow down. */
export const DELIVERIES_PER_MINUTE = 300;
const windows = new Map<string, { start: number; count: number }>();

/**
 * A ceiling per source, so a leaked address cannot flood a workspace. Counted in memory, which is enough while
 * one server answers; with several servers each counts for itself and the ceiling is that much higher.
 * Returns the seconds to wait when the ceiling is reached.
 */
export function overLimit(sourceId: string, now = Date.now()): number | null {
  const w = windows.get(sourceId);
  if (!w || now - w.start >= 60_000) {
    windows.set(sourceId, { start: now, count: 1 });
    if (windows.size > 10_000) for (const [k, v] of windows) if (now - v.start >= 60_000) windows.delete(k);
    return null;
  }
  w.count += 1;
  return w.count > DELIVERIES_PER_MINUTE ? Math.ceil((w.start + 60_000 - now) / 1000) : null;
}

export const slowDown = (seconds: number) => Response.json({ ok: false, error: `Too many deliveries. Try again in ${seconds} seconds.` }, { status: 429, headers: { "retry-after": String(seconds) } });
