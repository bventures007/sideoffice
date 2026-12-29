import { readFileSync, readdirSync } from "node:fs";
import { and, asc, eq, sql } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import { getDb, schema } from "@/db";
import { GET } from "@/app/api/admin/metrics/funnel/route";
import { attributionOf } from "../attribution";
import { mcpClient } from "../mcp";
import * as ops from "../ops";

const session = vi.hoisted(() => ({ user: null as { id: string; email: string; name: null; verified: boolean } | null }));
vi.mock("@/lib/session", async (load) => ({ ...(await load<typeof import("@/lib/session")>()), getUser: async () => session.user }));

const e = schema.funnelEvents;
const eventsOf = async (workspaceId: string) => (await getDb()).select().from(e).where(eq(e.workspaceId, workspaceId)).orderBy(asc(e.createdAt));
const typesOf = async (workspaceId: string) => (await eventsOf(workspaceId)).map((r) => r.eventType).sort();
const from = (query: string) => { const p = new URLSearchParams(query); return attributionOf((n) => p.get(n)); };

test("A sign-up is counted with where it came from, and later events carry the same", async () => {
  const user = { id: "u-f-way", email: "way@b.c", name: "Way" };
  const came = from("utm_source=newsletter&referrer_host=news.example&landing_path=/heartbeat");
  const w = await ops.termsAccept(user, { locale: "de", story: "heartbeat", attribution: came });
  await ops.termsAccept(user, { attribution: from("utm_source=other") });
  expect(await typesOf(w.id)).toEqual(["signup_completed", "trial_started"]);

  const human: ops.Ctx = { workspaceId: w.id, actor: "human:Way", locale: "de" };
  const agent = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  expect(await typesOf(w.id)).not.toContain("mcp_connected");
  for (let i = 0; i < 2; i++) { const { client, close } = await mcpClient(agent); await client.listTools(); await close(); }
  const rows = await eventsOf(w.id);
  expect(rows.map((r) => r.eventType).sort()).toEqual(["mcp_connected", "signup_completed", "trial_started"]);
  for (const r of rows) expect(r).toMatchObject({ ...came, userId: user.id, locale: "de" });
  // No name, no address of a person.
  expect(JSON.stringify(rows)).not.toMatch(/way@b\.c|"Way"/);
  expect(Object.keys(rows[0]).sort()).toEqual(["createdAt", "eventType", "id", "landingPath", "locale", "referrerHost", "userId", "utmCampaign", "utmMedium", "utmSource", "workspaceId"]);
});

test("Nobody is counted as waiting any more: a new account signs up and its trial starts", async () => {
  const w = await ops.termsAccept({ id: "u-f-wait" }, { attribution: from("utm_source=ads") });
  const rows = await eventsOf(w.id);
  expect(rows.map((r) => r.eventType).sort()).toEqual(["signup_completed", "trial_started"]);
  expect(rows.every((r) => r.utmSource === "ads")).toBe(true);
});

test("Demos do not count, and an action rolled back leaves no event", async () => {
  const db = await getDb();
  const [demo] = await db.insert(schema.workspaces).values({ ownerId: "play-u-f-demo", name: "Sandbox" }).returning();
  await ops.funnelEvent(demo.id, "pro_checkout_started");
  expect(await eventsOf(demo.id)).toEqual([]);
  const w = await ops.ensureWorkspace({ id: "u-f-roll" }, "en");
  const { atomic } = await import("@/db");
  await expect(atomic(async () => { await ops.funnelEvent(w.id, "pro_checkout_started"); throw new Error("crash"); })).rejects.toThrow("crash");
  expect(await typesOf(w.id)).not.toContain("pro_checkout_started");
});

test("A deleted account is counted and stays in the figures without pointing to anyone; a company replaced is no new sign-up", async () => {
  const db = await getDb();
  const user = { id: "u-f-gone", email: "gone@b.c", name: "Gone" };
  const w = await ops.termsAccept(user, { attribution: from("utm_source=goodbye") });
  // The company goes and the person stays: the same person's next company is no second sign-up.
  await ops.deleteWorkspace(w.id);
  const next = await ops.ensureWorkspace(user, "en");
  const mine = await db.select().from(e).where(eq(e.userId, user.id));
  expect(mine.map((r) => [r.eventType, r.workspaceId]).sort()).toEqual([["signup_completed", null], ["trial_started", null]]);

  await ops.accountDelete(user, next.id);
  expect(await db.select().from(e).where(eq(e.userId, user.id))).toEqual([]);
  expect(await eventsOf(next.id)).toEqual([]);
  const left = await db.select().from(e).where(eq(e.utmSource, "goodbye"));
  expect(left.map((r) => r.eventType).sort()).toEqual(["account_deleted", "signup_completed", "trial_started"]);
  expect(left.every((r) => r.userId === null && r.workspaceId === null)).toBe(true);
  // Signing up again later is a new sign-up.
  expect(await typesOf((await ops.ensureWorkspace(user, "en")).id)).toEqual(["signup_completed", "trial_started"]);
});

test("Migration 0129 starts the counts from the steps noted before", async () => {
  const db = await getDb();
  const w = await ops.ensureWorkspace({ id: "u-f-old" }, "en", "decide");
  // As the waiting list of before left it: no trial yet.
  await db.update(schema.workspaces).set({ access: "waiting" }).where(eq(schema.workspaces.id, w.id));
  await db.delete(schema.productEvents).where(and(eq(schema.productEvents.workspaceId, w.id), eq(schema.productEvents.eventName, "pro_trial_started")));
  await ops.productEvent(w.id, "checkout_started", { via: "request" });
  await ops.productEvent(w.id, "pro_paid");
  const [signup] = await db.select().from(schema.productEvents).where(eq(schema.productEvents.workspaceId, w.id)).orderBy(asc(schema.productEvents.createdAt)).limit(1);
  await db.delete(e);
  const file = readdirSync("drizzle").find((f) => f.startsWith("0129_"))!;
  const [backfill] = readFileSync(`drizzle/${file}`, "utf8").split("--> statement-breakpoint").filter((q) => /INSERT INTO/.test(q));
  await db.execute(sql.raw(backfill));
  expect(await typesOf(w.id)).toEqual(["pro_subscribed", "signup_completed", "waitlist_joined"]);
  expect((await eventsOf(w.id)).find((r) => r.eventType === "signup_completed")).toMatchObject({ createdAt: signup.createdAt, landingPath: "/decide", userId: "u-f-old" });
});

test("The figures: spans, sources of the days asked for, and how things stand, for the operator and the token alone", async () => {
  const db = await getDb();
  await db.delete(e);
  const before = (await ops.funnelMetrics()).totals;
  const day = (n: number) => new Date(Date.now() - n * 86400_000);
  await db.insert(e).values([
    ...[0, 3, 20, 90].map((n) => ({ eventType: "signup_completed" as const, createdAt: day(n), referrerHost: "news.example", utmSource: n < 7 ? "x" : "old", landingPath: "/" })),
    { eventType: "signup_completed" as const },
    ...Array.from({ length: 12 }, (_, i) => ({ eventType: "waitlist_joined" as const, utmSource: `s${i}` })),
  ]);
  const w = await ops.ensureWorkspace({ id: "u-f-total" }, "en");
  const human: ops.Ctx = { workspaceId: w.id, actor: "human:T", locale: "en" };
  await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok"));
  await db.insert(schema.subscriptions).values([{ workspaceId: w.id, customerId: "cus_f", status: "active" }]);
  await db.insert(schema.workspaces).values({ ownerId: "play-u-f-total", name: "Sandbox" });
  await db.delete(e).where(eq(e.workspaceId, w.id));

  const secret = "m".repeat(32);
  const get = (query = "", token?: string) => GET(new Request(`https://x/api/admin/metrics/funnel${query}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }));
  // Without a token configured, or with a wrong one, the address does not exist.
  expect((await get("", secret)).status).toBe(404);
  vi.stubEnv("METRICS_READ_TOKEN", "short");
  expect((await get("", "short")).status).toBe(404);
  vi.stubEnv("METRICS_READ_TOKEN", secret);
  vi.stubEnv("ADMIN_EMAILS", "op@b.c");
  try {
    for (const wrong of [undefined, "x", `${"m".repeat(31)}ü`]) expect((await get("", wrong && encodeURIComponent(wrong))).status).toBe(404);
    session.user = { id: "u", email: "other@b.c", name: null, verified: true };
    expect((await get()).status).toBe(404);
    session.user = { id: "u", email: "op@b.c", name: null, verified: true };
    expect((await get()).status).toBe(200);
    session.user = null;
    for (const bad of ["?days=0", "?days=x", "?days=366", "?days=1.5"]) expect((await get(bad, secret)).status, bad).toBe(400);

    const answer = await get("?days=7", secret);
    expect(answer.headers.get("cache-control")).toBe("no-store");
    const m = await answer.json();
    expect(m.events.signup_completed).toEqual({ last_24h: 2, last_7d: 3, last_30d: 4, all_time: 5 });
    expect(m.events.pro_canceled).toEqual({ last_24h: 0, last_7d: 0, last_30d: 0, all_time: 0 });
    expect(Object.keys(m.events)).toEqual([...ops.FUNNEL_EVENTS]);
    expect(m.sources.signup_completed).toEqual({
      referrer_host: [{ value: "news.example", count: 2 }, { value: null, count: 1 }],
      utm_source: [{ value: "x", count: 2 }, { value: null, count: 1 }],
      landing_path: [{ value: "/", count: 2 }, { value: null, count: 1 }],
    });
    expect(m.sources.waitlist_joined.utm_source).toHaveLength(10);
    expect((await (await get("?days=30", secret)).json()).sources.signup_completed.utm_source).toContainEqual({ value: "old", count: 1 });
    expect(m.totals).toEqual({ workspaces: before.workspaces + 1, waitlist: before.waitlist, active_pro_subscriptions: before.active_pro_subscriptions + 1, workspaces_with_mcp: before.workspaces_with_mcp + 1 });
  } finally {
    vi.unstubAllEnvs();
    session.user = null;
  }
});
