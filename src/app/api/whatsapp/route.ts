import { sendWhatsApp, validSignature, whatsappConfigured, whatsappVerifyToken } from "@/core/channels";
import { handleInbound, inboundMessages } from "@/core/whatsapp";

const seen = new Set<string>();

/** Meta checks the webhook once with a challenge when it is registered. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  // Only the verify token is needed here, so the webhook can be registered before the access token exists.
  const expected = whatsappVerifyToken();
  const ok = Boolean(expected) && q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === expected;
  return ok ? new Response(q.get("hub.challenge") ?? "") : new Response("Forbidden", { status: 403 });
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-hub-signature-256"))) return new Response("Forbidden", { status: 403 });
  if (!whatsappConfigured()) return new Response("ok"); // signed by Meta, but we cannot answer yet: accept and drop
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  for (const m of inboundMessages(body)) {
    if (seen.has(m.id)) continue; // Meta delivers a message again when an earlier answer was slow
    seen.add(m.id);
    if (seen.size > 2000) seen.delete(seen.values().next().value!);
    try {
      for (const reply of await handleInbound(m)) await sendWhatsApp(m.from, reply);
    } catch (e) {
      console.error("whatsapp inbound failed", e); // still answer 200, otherwise Meta retries the same message for days
    }
  }
  return new Response("ok");
}
