import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The payment provider (rule 26). Plain requests, no SDK: we ask for a customer, a payment page, the customer portal and
 * how a subscription stands. Card details never reach this server; the person types them on the provider's page.
 */
const env = () => ({ key: process.env.STRIPE_SECRET_KEY, webhook: process.env.STRIPE_WEBHOOK_SECRET, price: process.env.STRIPE_PRICE_PRO });

/** The API version what we read below is written for; the account's own default does not matter. */
const VERSION = "2026-12-16.endive";

/** Whether Pro can be paid here. All three are needed: without the webhook a payment would never switch Pro on. */
export const stripeOn = () => Boolean(env().key && env().webhook && env().price);
export const stripePrice = () => env().price!;
/** VAT and sales tax worked out by the provider. Only once Stripe Tax is set up there, or every payment page fails. */
export const stripeTax = () => process.env.STRIPE_TAX === "1";

export class StripeError extends Error {
  constructor(public status: number, public code: string | null, message: string) {
    super(message);
  }
}

/** One request. `form` makes it a POST; `once` lets a repeated request count as the same one. */
export async function stripe<T>(path: string, a: { form?: Record<string, string>; method?: "GET" | "POST" | "DELETE"; once?: string } = {}): Promise<T> {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: a.method ?? (a.form ? "POST" : "GET"),
    headers: { authorization: `Bearer ${env().key}`, "stripe-version": VERSION, ...(a.once ? { "idempotency-key": a.once } : {}) },
    ...(a.form ? { body: new URLSearchParams(a.form) } : {}),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await r.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  if (!r.ok || !body) throw new StripeError(r.status, body?.error?.code ?? null, `stripe ${path.split("/")[0]}: ${r.status} ${body?.error?.message ?? ""}`);
  return body as T;
}

export type StripeSubscription = {
  id: string;
  customer: string;
  status: "incomplete" | "incomplete_expired" | "trialing" | "active" | "past_due" | "canceled" | "unpaid" | "paused";
  cancel_at: number | null;
  cancel_at_period_end: boolean;
  items: { data: { current_period_end: number }[] };
};
export type StripePrice = {
  id: string;
  active: boolean;
  currency: string;
  recurring: { interval: string; interval_count: number } | null;
  currency_options?: Record<string, { unit_amount: number | null; tax_behavior: string | null }>;
};
export type StripeCheckout = { id: string; url: string | null; status: "open" | "complete" | "expired"; customer: string | null; subscription: string | null };

/** Whether a call really comes from the provider: signed with our secret, and within the last five minutes. */
export function stripeSigned(body: string, header: string | null, now = Date.now()) {
  const secret = env().webhook;
  if (!secret || !header) return false;
  const parts = header.split(",").map((p) => p.trim().split("=") as [string, string]);
  const at = parts.find(([k]) => k === "t")?.[1] ?? "";
  if (!/^\d+$/.test(at) || Math.abs(now / 1000 - Number(at)) > 300) return false;
  const want = Buffer.from(createHmac("sha256", secret).update(`${at}.${body}`).digest("hex"));
  return parts.some(([k, v]) => {
    const got = Buffer.from(v ?? "");
    return k === "v1" && got.length === want.length && timingSafeEqual(got, want);
  });
}
