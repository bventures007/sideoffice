import { eq } from "drizzle-orm";
import { afterCommit, getDb, schema as s } from "@/db";
import { BRAND } from "@/core/brand";
import { operatorMail } from "@/lib/operator-mail";
import { stripe, type StripeCheckout, StripeError, stripeOn, type StripePrice, stripePrice, type StripeSubscription, stripeTax } from "@/lib/stripe";
import { planOf, type ProReason } from "../plans";
import { TERMS } from "../terms";
import { type Ctx, OpsError, act, msg } from "./base";
import { itemCreate } from "./desk";
import { journalWrite } from "./journal";
import { payerOf, proOffer } from "./plans";
import { funnelEvent, productEvent } from "./product";
import { getWorkspace, ownWorkspace } from "./workspace";

// ---------- Paying for Pro (rule 26) ----------

/** A subscription in one of these has Pro. `past_due`: a payment failed and is tried again; until the provider gives up, Pro stays. */
const LIVE: readonly string[] = ["active", "trialing", "past_due"];
/** The live ones that follow a payment that went through. */
const PAID: readonly string[] = ["active", "past_due"];
/** Not decided yet: the first payment is still on its way. It gives no Pro and takes none. */
const OPEN: readonly string[] = ["incomplete"];

export const subscriptionLive = (status: string | null | undefined) => Boolean(status && LIVE.includes(status));

const rowOf = async (workspaceId: string) => (await (await getDb()).select().from(s.subscriptions).where(eq(s.subscriptions.workspaceId, workspaceId)))[0] ?? null;

/** Notes where the account stands with the provider before the person leaves for its page, so the payment finds its account. */
const checkoutNote = act(async function checkoutNote(ctx: Ctx, customerId: string, sessionId: string, reason: ProReason) {
  const db = await getDb();
  await db.insert(s.subscriptions).values({ workspaceId: ctx.workspaceId, customerId, sessionId }).onConflictDoUpdate({ target: s.subscriptions.workspaceId, set: { customerId, sessionId } });
  await journalWrite(ctx, "action", msg(ctx).checkoutOpened, { plan: "pro", why: reason }, { type: "plan.checkout_opened" });
  await productEvent(ctx.workspaceId, "checkout_started", { via: "checkout", reason });
  await funnelEvent(ctx.workspaceId, "pro_checkout_started");
});

/** Keeps that the person ordered Pro for a business, and under which version of the terms. */
const proConsent = act(async function proConsent(ctx: Ctx) {
  await journalWrite(ctx, "decision", msg(ctx).termsAcceptedPro(TERMS.version), { version: TERMS.version, documents: ["terms", "dpa"], business: true, for: "pro", price: planOf("pro").price }, { type: "terms.accepted" });
});

/**
 * The price at the provider, once it is what our pages promise: Pro's amount a month in euro and in US dollars, tax on
 * top. Set up there by hand, so it is asked every time: nobody is ever charged another amount than the one they read.
 */
async function proPrice() {
  const price = await stripe<StripePrice>(`prices/${stripePrice()}?expand[]=currency_options`);
  const right = (currency: string) => price.currency_options?.[currency]?.unit_amount === planOf("pro").price * 100 && price.currency_options[currency].tax_behavior === "exclusive";
  if (!price.active || price.currency !== "usd" || price.recurring?.interval !== "month" || price.recurring.interval_count !== 1 || !right("usd") || !right("eur")) throw new Error(`stripe: the price ${price.id} is not ${planOf("pro").price} a month in usd (its default) and eur, active and without tax`);
  return price.id;
}

/**
 * Opens the provider's payment page for Pro and returns its address. The human's only. The price is `PLANS`' own at
 * this moment and stays with the subscription, so a later price never reaches who pays already. The provider shows euro
 * in the euro area and US dollars everywhere else. Which ways of paying are
 * shown (cards, Apple Pay, PayPal, …) is set at the provider. Nothing is switched on here: only `subscriptionSync` does.
 */
export async function checkoutStart(ctx: Ctx, user: { id: string; email?: string | null }, reason: ProReason, base: string, agreed: boolean) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder takes Pro.");
  if (!stripeOn()) throw new OpsError("Paying online is not set up on this server.");
  const offer = await proOffer(await getWorkspace(ctx.workspaceId), user.id);
  if (!offer) throw new OpsError("This company has Pro already, or goes by someone else's account.");
  // The order is the person's yes to the terms at this price; without it the payment page never opens.
  if (!agreed) throw new OpsError(msg(ctx).proConsentMissing);
  const id = offer.account.id;
  await proConsent({ ...ctx, workspaceId: id });
  const row = await rowOf(id);
  if (row?.sessionId) {
    const last = await stripe<StripeCheckout>(`checkout/sessions/${row.sessionId}`);
    // A page still open is the same page again: two of them could both be paid.
    if (last.status === "open" && last.url) return last.url;
    // Paid a moment ago, and the provider's word has not come yet: never a second subscription.
    if (last.status === "complete" && last.subscription) {
      const status = await subscriptionSync(last.subscription);
      if (status && (LIVE.includes(status) || OPEN.includes(status))) throw new OpsError(msg(ctx).checkoutPaid);
    }
  }
  const price = await proPrice();
  const minute = Math.floor(Date.now() / 60_000);
  const customer = row?.customerId ?? (await stripe<{ id: string }>("customers", { form: { ...(user.email ? { email: user.email } : {}), "metadata[workspace_id]": id }, once: `customer-${id}-${minute}` })).id;
  const locale = ctx.locale === "de" ? "de" : "en";
  const session = await stripe<StripeCheckout>("checkout/sessions", {
    once: `checkout-${id}-${locale}-${minute}`,
    form: {
      mode: "subscription",
      customer,
      locale,
      "line_items[0][quantity]": "1",
      "line_items[0][price]": price,
      // Only our two prices, never one converted for the day: with that the page could not offer PayPal everywhere.
      "adaptive_pricing[enabled]": "false",
      "subscription_data[metadata][workspace_id]": id,
      // What an invoice between companies needs: the address, the company's name and its tax number.
      billing_address_collection: "required",
      "tax_id_collection[enabled]": "true",
      "customer_update[address]": "auto",
      "customer_update[name]": "auto",
      ...(stripeTax() ? { "automatic_tax[enabled]": "true" } : {}),
      success_url: `${base}/api/billing/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/settings`,
    },
  });
  if (!session.url) throw new Error("stripe: a payment page without an address");
  await checkoutNote({ ...ctx, workspaceId: id }, customer, session.id, reason);
  return session.url;
}

/** The person comes back from the payment page: asks at once how it stands, instead of waiting for the provider's call. True once Pro is on. */
export async function checkoutFinish(userId: string, sessionId: string) {
  const own = await ownWorkspace(userId);
  const row = own && (await rowOf(own.id));
  if (!row || row.sessionId !== sessionId) return false;
  const session = await stripe<StripeCheckout>(`checkout/sessions/${sessionId}`);
  return session.subscription ? subscriptionLive(await subscriptionSync(session.subscription)) : false;
}

/** The address of the provider's portal, where the person changes how they pay, finds invoices and ends the subscription. */
export async function billingPortal(ctx: Ctx, user: { id: string }, base: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder manages the subscription.");
  const row = stripeOn() ? await billingState(await getWorkspace(ctx.workspaceId), user.id) : null;
  if (!row) throw new OpsError("There is no subscription for this account.");
  return (await stripe<{ url: string }>("billing_portal/sessions", { form: { customer: row.customerId, return_url: `${base}/settings`, locale: ctx.locale === "de" ? "de" : "en" } })).url;
}

/** The subscription behind the company this person is in, for them to see and manage; null where there never was one or it is someone else's. */
export async function billingState(ws: typeof s.workspaces.$inferSelect, userId: string) {
  const payer = payerOf(ws);
  const account = payer ? await ownWorkspace(payer) : ws;
  if (!account || account.ownerId !== userId) return null;
  const row = await rowOf(account.id);
  return row?.subscriptionId ? { ...row, live: subscriptionLive(row.status) } : null;
}

/**
 * How a subscription stands, asked of the provider and taken over. Its calls come more than once and in any order, so
 * none of them is believed for what it says: it only tells that something changed. Returns the state, or null when the
 * subscription belongs to no account here.
 */
export async function subscriptionSync(subscriptionId: string) {
  const asked = new Date();
  return subscriptionApply(await stripe<StripeSubscription>(`subscriptions/${encodeURIComponent(subscriptionId)}`), asked);
}

/** Takes over a subscription's state, and with it the package. Pro given by the operator's hand is never taken by it. */
const subscriptionApply = act(async function subscriptionApply(sub: StripeSubscription, asked: Date) {
  const db = await getDb();
  const live = LIVE.includes(sub.status);
  const [row] = await db.select().from(s.subscriptions).where(eq(s.subscriptions.customerId, sub.customer)).for("update");
  // The customer of an erased account, or a subscription of something else sold through the same provider account.
  if (!row) return null;
  if (row.syncedAt && row.syncedAt > asked) return row.status;
  if (row.subscriptionId && row.subscriptionId !== sub.id && LIVE.includes(row.status ?? "")) {
    if (live) await afterCommit(async () => operatorMail(`${BRAND}: an account pays twice`, [`Subscriptions: ${row.subscriptionId}, ${sub.id}`, "End one of them at the payment provider and refund it."]));
    return row.status;
  }
  const paidUntil = sub.items.data[0] ? new Date(sub.items.data[0].current_period_end * 1000) : null;
  const endsAt = sub.cancel_at ? new Date(sub.cancel_at * 1000) : sub.cancel_at_period_end ? paidUntil : null;
  const ws = await getWorkspace(row.workspaceId);
  const ctx: Ctx = { workspaceId: ws.id, actor: "system", locale: ws.locale };
  const isPro = planOf(ws.plan).key === "pro";
  const on = live && !isPro;
  const off = !live && !OPEN.includes(sub.status) && row.gavePro && isPro;
  const same = row.subscriptionId === sub.id && row.status === sub.status && row.paidUntil?.getTime() === paidUntil?.getTime() && row.endsAt?.getTime() === endsAt?.getTime();
  if (same && !on && !off) return sub.status;

  await db.update(s.subscriptions).set({ subscriptionId: sub.id, status: sub.status, paidUntil, endsAt, syncedAt: asked, gavePro: on || (row.gavePro && !off) }).where(eq(s.subscriptions.workspaceId, ws.id));
  await journalWrite(ctx, "fact", msg(ctx).subscriptionChanged(sub.status, Boolean(endsAt)), { status: sub.status, paidUntil, endsAt, before: row.subscriptionId ? { status: row.status, paidUntil: row.paidUntil, endsAt: row.endsAt } : null }, { type: "plan.subscription" });
  if (on || off) {
    const plan = on ? ("pro" as const) : ("start" as const);
    await db.update(s.workspaces).set({ plan, proRequestedAt: null }).where(eq(s.workspaces.id, ws.id));
    await journalWrite(ctx, "decision", msg(ctx).planSet(planOf(plan).name), { plan, before: ws.plan }, { type: "plan.set" });
  }
  const tell = on ? msg(ctx).proOn : off ? msg(ctx).proEnded : sub.status === "past_due" && row.status !== "past_due" ? msg(ctx).paymentFailed : null;
  if (tell) await itemCreate(ctx, { direction: "to_human", kind: "info", ...tell });
  if (sub.status === "active") await productEvent(ws.id, "pro_paid");
  // Each time a subscription begins and ends, not every word of the provider in between (a failed payment, an announced end).
  const paidBefore = row.subscriptionId === sub.id && PAID.includes(row.status ?? "");
  if (sub.status === "active" && !paidBefore) await funnelEvent(ws.id, "pro_subscribed");
  if (paidBefore && !live) await funnelEvent(ws.id, "pro_canceled");
  return sub.status;
});

/**
 * Before an account is erased its subscription ends at the provider, at once, and a payment page still open closes.
 * Never in the way of the erasure: what could not be ended is told to the operator, who ends it there by hand.
 */
export async function subscriptionEnd(workspaceId: string) {
  const row = await rowOf(workspaceId);
  if (!row) return;
  const gone = (e: unknown) => e instanceof StripeError && e.status < 500 && e.status !== 401 && e.status !== 403 && e.status !== 429;
  try {
    if (row.sessionId) {
      const session = await stripe<StripeCheckout>(`checkout/sessions/${row.sessionId}`);
      if (session.status === "open") await stripe(`checkout/sessions/${row.sessionId}/expire`, { method: "POST" });
      // Paid, and the provider's call has not come yet.
      if (session.subscription && session.subscription !== row.subscriptionId) await stripe(`subscriptions/${session.subscription}`, { method: "DELETE" }).catch((e) => { if (!gone(e)) throw e; });
    }
    if (row.subscriptionId && row.status !== "canceled" && row.status !== "incomplete_expired") await stripe(`subscriptions/${row.subscriptionId}`, { method: "DELETE" }).catch((e) => { if (!gone(e)) throw e; });
  } catch (e) {
    console.error("subscription not ended", row.customerId, e);
    operatorMail(`${BRAND}: a subscription could not be ended`, [`Customer: ${row.customerId}`, `Subscription: ${row.subscriptionId ?? "-"}`, "Its account was deleted. End it at the payment provider."]);
  }
}

/** Whether an account pays as of now: what goes with it when it is erased is an end the provider's call can no longer count. */
const subscriptionPaid = async (workspaceId: string) => PAID.includes((await rowOf(workspaceId))?.status ?? "");

// ---------- used by the other areas of the business layer ----------
export { LIVE, subscriptionPaid };
