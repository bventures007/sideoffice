import { createHmac } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { POST as webhook } from "@/app/api/billing/webhook/route";
import * as ops from "../ops";

type Sub = { id: string; customer: string; status: string; cancel_at: number | null; cancel_at_period_end: boolean; items: { data: { current_period_end: number }[] } };
type Session = { id: string; url: string; status: string; customer: string; subscription: string | null };
/** A made-up payment provider: what it holds, and every request it got. */
let price: { active: boolean; currency_options: Record<string, { unit_amount: number; tax_behavior: string }> };
let subs: Record<string, Sub>, sessions: Record<string, Session>, asked: { method: string; path: string; form: Record<string, string> }[], down: boolean, n = 0;
const END = Math.floor(Date.now() / 1000) + 30 * 86400;

beforeEach(() => {
  [subs, sessions, asked, down] = [{}, {}, [], false];
  price = { active: true, currency_options: { usd: { unit_amount: 900, tax_behavior: "exclusive" }, eur: { unit_amount: 900, tax_behavior: "exclusive" } } };
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_x");
  vi.stubEnv("STRIPE_PRICE_PRO", "price_x");
  const real = fetch;
  vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
    if (!String(url).startsWith("https://api.stripe.com/v1/")) return real(url, init);
    const path = String(url).slice("https://api.stripe.com/v1/".length);
    const form = Object.fromEntries((init?.body as URLSearchParams | undefined) ?? []);
    asked.push({ method: init!.method!, path, form });
    if (down) return Response.json({ error: { message: "down" } }, { status: 500 });
    const [kind, id, id2, verb] = path.split("/");
    if (kind === "prices") return Response.json({ id: id.split("?")[0], currency: "usd", recurring: { interval: "month", interval_count: 1 }, ...price });
    if (path === "customers") return Response.json({ id: `cus_${++n}` });
    if (path === "checkout/sessions") { const s = { id: `cs_${++n}`, url: `https://pay.example/${n}`, status: "open", customer: form.customer, subscription: null }; sessions[s.id] = s; return Response.json(s); }
    if (path === "billing_portal/sessions") return Response.json({ url: `https://portal.example/${form.customer}` });
    if (kind === "checkout") { if (verb === "expire") sessions[id2].status = "expired"; return Response.json(sessions[id2]); }
    if (kind === "subscriptions" && subs[id]) { if (init!.method === "DELETE") subs[id].status = "canceled"; return Response.json(subs[id]); }
    return Response.json({ error: { code: "resource_missing", message: "no such thing" } }, { status: 404 });
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const account = async (id: string) => {
  const user = { id, email: `${id}@b.c`, name: "Pia" };
  const w = await ops.ensureWorkspace(user, "en");
  const db = await getDb();
  await db.update(schema.workspaces).set({ trialUntil: null }).where(eq(schema.workspaces.id, w.id));
  const human: ops.Ctx = { workspaceId: w.id, actor: "human:Pia", locale: "en" };
  return { user, w, human, plan: async () => (await ops.getWorkspace(w.id)).plan, row: async () => (await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, w.id)))[0], titles: async () => (await ops.itemList(w.id, "to_human", "open")).map((i) => i.title) };
};
/** The person pays on the open page. */
const pay = (status = "active") => {
  const session = Object.values(sessions).findLast((s) => s.status === "open")!;
  const id = `sub_${++n}`;
  subs[id] = { id, customer: session.customer, status, cancel_at: null, cancel_at_period_end: false, items: { data: [{ current_period_end: END }] } };
  Object.assign(session, { status: "complete", subscription: id });
  return { id, session };
};
const send = (event: unknown, a: { secret?: string; at?: number } = {}) => {
  const body = JSON.stringify(event), at = a.at ?? Math.floor(Date.now() / 1000);
  return webhook(new Request("https://x/api/billing/webhook", { method: "POST", body, headers: { "stripe-signature": `t=${at},v1=${"0".repeat(64)},v1=${createHmac("sha256", a.secret ?? "whsec_x").update(`${at}.${body}`).digest("hex")}` } }));
};
const changed = (id: string) => send({ type: "customer.subscription.updated", data: { object: { id } } });

test("Pro is paid on the provider's page, and only the provider's word switches it on", async () => {
  const a = await account("u-pay");
  await ops.planRequest(a.human, a.user, "history");
  await expect(ops.checkoutStart({ ...a.human, actor: "agent:grok" }, a.user, "history", "https://x", true)).rejects.toThrow(/founder/);
  await expect(ops.checkoutStart(a.human, a.user, "history", "https://x", false)).rejects.toThrow(/ticking the box|Häkchen/);
  await expect(ops.checkoutStart(a.human, { id: "someone" }, "history", "https://x", true)).rejects.toThrow(/someone else/);
  // An earlier request does not stand in the way of paying.
  expect(await ops.proOffer(await ops.getWorkspace(a.w.id), a.user.id)).toMatchObject({ pay: true, requestedAt: null });

  const url = await ops.checkoutStart(a.human, a.user, "history", "https://x", true);
  const form = asked.find((r) => r.path === "checkout/sessions")!.form;
  expect(form).toMatchObject({ mode: "subscription", "line_items[0][price]": "price_x", "adaptive_pricing[enabled]": "false" });
  expect(form).not.toHaveProperty("automatic_tax[enabled]");
  // The same page while it is open, so two are never paid.
  expect(await ops.checkoutStart(a.human, a.user, "settings", "https://x", true)).toBe(url);
  expect(await a.plan()).toBe("start");

  const { id, session } = pay();
  expect((await send({ type: "customer.subscription.updated", data: { object: { id } } }, { secret: "other" })).status).toBe(403);
  expect((await send({ type: "customer.subscription.updated", data: { object: { id } } }, { at: Math.floor(Date.now() / 1000) - 3600 })).status).toBe(403);
  expect(await a.plan()).toBe("start");
  // Paid, and the provider's call not here yet: no second subscription, and Pro is on by asking.
  await expect(ops.checkoutStart(a.human, a.user, "history", "https://x", true)).rejects.toThrow(/on its way/);
  expect(await a.plan()).toBe("pro");
  expect(await ops.checkoutFinish(a.user.id, session.id)).toBe(true);
  expect(await ops.checkoutFinish("someone", session.id)).toBe(false);
  expect((await changed(id)).status).toBe(200);
  // Told once, however often it is said.
  expect((await a.titles()).filter((t) => t === "Pro is on")).toHaveLength(1);
  expect(await ops.journalQuery(a.w.id, { type: "plan.subscription" })).toHaveLength(1);
  expect((await ops.getWorkspace(a.w.id)).proRequestedAt).toBeNull();
  const db = await getDb();
  expect((await db.select().from(schema.productEvents).where(eq(schema.productEvents.workspaceId, a.w.id))).map((e) => e.eventName)).toContain("pro_paid");
  expect(await ops.billingPortal(a.human, a.user, "https://x")).toMatch(/^https:\/\/portal\.example\/cus_/);
  await expect(ops.billingPortal(a.human, { id: "someone" }, "https://x")).rejects.toThrow(/no subscription/);
  await expect(ops.planSet({ workspaceId: a.w.id, actor: "operator:x" }, "start")).rejects.toThrow(/pays for Pro/);
  expect((await ops.journalVerify(a.w.id)).intact).toBe(true);
});

test("Nobody is charged another amount than the one our pages name, in either currency", async () => {
  const a = await account("u-pay-price");
  const wrong = [() => { price.currency_options.eur.unit_amount = 1900; }, () => { delete price.currency_options.eur; }, () => { price.currency_options.usd.tax_behavior = "inclusive"; }, () => { price.active = false; }];
  for (const change of wrong) {
    const right = structuredClone(price);
    change();
    await expect(ops.checkoutStart(a.human, a.user, "settings", "https://x", true)).rejects.toThrow(/price price_x is not 9/);
    price = right;
  }
  expect(sessions).toEqual({});
  expect(await ops.checkoutStart(a.human, a.user, "settings", "https://x", true)).toMatch(/^https:\/\/pay/);
});

test("Ended, Pro stays to the end of the paid month; a failed payment keeps it while it is tried again", async () => {
  const a = await account("u-pay-end");
  await ops.checkoutStart(a.human, a.user, "settings", "https://x", true);
  const { id } = pay("incomplete");
  await changed(id);
  expect(await a.plan()).toBe("start");
  subs[id].status = "active";
  await changed(id);
  expect(await a.plan()).toBe("pro");
  subs[id].status = "past_due";
  await changed(id);
  await changed(id);
  expect(await a.plan()).toBe("pro");
  expect((await a.titles()).filter((t) => /did not go through/.test(t))).toHaveLength(1);
  Object.assign(subs[id], { status: "active", cancel_at_period_end: true });
  await changed(id);
  expect(await a.plan()).toBe("pro");
  expect((await ops.billingState(await ops.getWorkspace(a.w.id), a.user.id))!.endsAt).toEqual(new Date(END * 1000));
  // The provider cannot be reached: it is asked to call again, and nothing changes.
  subs[id].status = "canceled";
  down = true;
  expect((await changed(id)).status).toBe(500);
  expect(await a.plan()).toBe("pro");
  down = false;
  await changed(id);
  expect(await a.plan()).toBe("start");
  expect(await a.titles()).toContain("Pro has ended");
  // And again: a new subscription for the same customer. What the old one still says changes nothing.
  await ops.checkoutStart(a.human, a.user, "settings", "https://x", true);
  expect(asked.filter((r) => r.path === "customers")).toHaveLength(1);
  const again = pay();
  await changed(again.id);
  await changed(id);
  expect(await a.plan()).toBe("pro");
});

test("Pro given by hand is not taken by a subscription's end, and a stranger's subscription is none of ours", async () => {
  const a = await account("u-pay-hand");
  await ops.checkoutStart(a.human, a.user, "settings", "https://x", true);
  await ops.planSet({ workspaceId: a.w.id, actor: "operator:x" }, "pro");
  const { id } = pay();
  await changed(id);
  subs[id].status = "canceled";
  await changed(id);
  expect(await a.plan()).toBe("pro");
  subs.sub_other = { ...subs[id], id: "sub_other", customer: "cus_other", status: "active" };
  expect((await changed("sub_other")).status).toBe(200);
});

test("Deleting an account ends its subscription and closes an open payment page; a provider that is down never keeps the account", async () => {
  const a = await account("u-pay-gone");
  await ops.checkoutStart(a.human, a.user, "settings", "https://x", true);
  const { id } = pay();
  // The provider's call has not come yet, and still nobody goes on paying.
  await ops.deleteWorkspace(a.w.id);
  expect(subs[id].status).toBe("canceled");
  expect(await a.row()).toBeUndefined();

  const b = await account("u-pay-gone2");
  await ops.checkoutStart(b.human, b.user, "settings", "https://x", true);
  const open = Object.values(sessions).at(-1)!;
  await ops.deleteWorkspace(b.w.id);
  expect(open.status).toBe("expired");

  const c = await account("u-pay-gone3");
  await ops.checkoutStart(c.human, c.user, "settings", "https://x", true);
  down = true;
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  await ops.deleteWorkspace(c.w.id);
  expect(said).toHaveBeenCalled();
  said.mockRestore();
  expect(await ops.getWorkspace(c.w.id)).toBeFalsy();
});

test("A backup put back into a paying account keeps the subscription", async () => {
  const old = await account("u-pay-old");
  const backup = JSON.parse(JSON.stringify(await ops.exportWorkspace(old.human)));
  expect(JSON.stringify(backup)).not.toContain("subscriptions\":[{");
  await ops.deleteWorkspace(old.w.id);
  const a = await account("u-pay-new");
  await ops.checkoutStart(a.human, a.user, "settings", "https://x", true);
  // Paid, then put back before the provider's call came: the payment finds the company put back.
  const { id } = pay();
  const done = await ops.backupRestore(a.user, backup);
  await changed(id);
  expect(subs[id].status).toBe("active");
  expect((await ops.getWorkspace(done.workspaceId)).plan).toBe("pro");
  subs[id].status = "canceled";
  await changed(id);
  expect((await ops.getWorkspace(done.workspaceId)).plan).toBe("start");
});

test("Without the provider's keys nothing can be paid, and Pro is asked for as before", async () => {
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
  const a = await account("u-pay-off");
  await expect(ops.checkoutStart(a.human, a.user, "settings", "https://x", true)).rejects.toThrow(/not set up/);
  expect((await send({ type: "x", data: { object: { id: "y" } } })).status).toBe(404);
  await ops.planRequest(a.human, a.user, "settings");
  expect(await ops.proOffer(await ops.getWorkspace(a.w.id), a.user.id)).toMatchObject({ pay: false, requestedAt: expect.any(Date) });
});

test("The funnel counts each payment page opened, each start and each end of a subscription once", async () => {
  const db = await getDb();
  const counts = async (id: string) => Object.fromEntries(Object.entries(Object.groupBy(await db.select().from(schema.funnelEvents).where(eq(schema.funnelEvents.workspaceId, id)), (e) => e.eventType)).filter(([k]) => k.startsWith("pro_")).map(([k, v]) => [k, v!.length]));
  const a = await account("u-pay-funnel");
  await ops.checkoutStart(a.human, a.user, "settings", "https://x", true);
  await ops.checkoutStart(a.human, a.user, "settings", "https://x", true);
  expect(await counts(a.w.id)).toEqual({ pro_checkout_started: 1 });
  const { id } = pay();
  for (const state of [{}, { status: "past_due" }, { status: "active" }, { cancel_at_period_end: true }]) { Object.assign(subs[id], state); await changed(id); }
  expect(await counts(a.w.id)).toEqual({ pro_checkout_started: 1, pro_subscribed: 1 });
  subs[id].status = "canceled";
  await changed(id);
  await changed(id);
  expect(await counts(a.w.id)).toEqual({ pro_checkout_started: 1, pro_subscribed: 1, pro_canceled: 1 });
  await ops.checkoutStart(a.human, a.user, "settings", "https://x", true);
  await changed(pay().id);
  expect(await counts(a.w.id)).toEqual({ pro_checkout_started: 2, pro_subscribed: 2, pro_canceled: 1 });
  // Deleting a paying account ends its subscription, though the provider's word finds no account any more.
  const canceled = () => db.$count(schema.funnelEvents, eq(schema.funnelEvents.eventType, "pro_canceled"));
  const before = await canceled();
  await ops.accountDelete({ ...a.user }, a.w.id);
  expect(await canceled()).toBe(before + 1);
  // Pro given by hand is no subscription.
  const b = await account("u-pay-funnel-hand");
  await ops.planSet({ workspaceId: b.w.id, actor: "operator:x" }, "pro");
  await ops.planSet({ workspaceId: b.w.id, actor: "operator:x" }, "start");
  expect(await counts(b.w.id)).toEqual({});
});
