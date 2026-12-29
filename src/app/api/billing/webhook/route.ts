import { subscriptionSync } from "@/core/ops";
import { stripeOn, stripeSigned } from "@/lib/stripe";

/**
 * The payment provider tells that something about a subscription changed (rule 26). What it says is not taken over: the
 * subscription is asked for afresh. Anything but a 2xx makes the provider call again, for days, so a failure is one.
 */
export async function POST(req: Request) {
  if (!stripeOn()) return new Response("Not found", { status: 404 });
  const raw = await req.text();
  if (!stripeSigned(raw, req.headers.get("stripe-signature"))) return new Response("Forbidden", { status: 403 });
  const event = JSON.parse(raw) as { type: string; data: { object: { id: string; subscription?: string | null } } };
  const id = event.type.startsWith("customer.subscription.") ? event.data.object.id : event.type.startsWith("checkout.session.") ? event.data.object.subscription : null;
  if (typeof id !== "string") return new Response("ok");
  try {
    await subscriptionSync(id);
  } catch (e) {
    console.error("billing webhook", event.type, id, e);
    return new Response("Try again", { status: 500 });
  }
  return new Response("ok");
}
