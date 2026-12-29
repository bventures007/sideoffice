import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import { getDb, schema } from "@/db";
import { mcpClient } from "../mcp";
import * as ops from "../ops";

const steps = async (workspaceId: string) => {
  const db = await getDb();
  return Object.fromEntries((await db.select().from(schema.productEvents).where(eq(schema.productEvents.workspaceId, workspaceId))).map((e) => [e.eventName, e]));
};

test("The steps from a sign-up to Pro are noted once each, when they happen, and Pro switched on by hand is no payment", async () => {
  const before = Object.fromEntries((await ops.productFunnel()).map((f) => [f.event, f.people]));
  const user = { id: "u-funnel", email: "funnel@b.c", name: "Fay" };
  const w = await ops.ensureWorkspace(user, "en");
  await ops.ensureWorkspace(user, "en");
  const human: ops.Ctx = { workspaceId: w.id, actor: "human:Fay", locale: "en" };
  expect(Object.keys(await steps(w.id)).sort()).toEqual(["account_created", "pro_trial_started"]);

  // What the human or the platform writes is no agent's entry; making an access is no connection yet.
  const agent = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  await ops.setMandate(human, "Run it.");
  expect(Object.keys(await steps(w.id))).toHaveLength(2);
  const { client, close } = await mcpClient(agent);
  await client.listTools();
  expect(await steps(w.id)).toMatchObject({ mcp_connected: { userId: "u-funnel" } });
  expect(await steps(w.id)).not.toHaveProperty("first_agent_entry");
  await ops.docWrite(agent, { title: "Returns", body: "14 days.", kind: "facts" });
  const first = (await steps(w.id)).first_agent_entry;
  await ops.docWrite(agent, { title: "Shipping", body: "2 days.", kind: "facts" });
  await close();
  expect((await steps(w.id)).first_agent_entry).toEqual(first);

  await ops.planRequest(human, user, "history");
  expect((await steps(w.id)).checkout_started.metadata).toEqual({ via: "request", reason: "history" });
  await ops.planSet({ ...human, actor: "operator:o@b.c" }, "pro");
  expect(await steps(w.id)).not.toHaveProperty("pro_paid");
  // No company data travels with a step.
  expect(JSON.stringify(await steps(w.id))).not.toMatch(/Returns|funnel@b\.c/);

  const after = Object.fromEntries((await ops.productFunnel()).map((f) => [f.event, f.people - before[f.event]]));
  expect(after).toEqual({ account_created: 1, pro_trial_started: 1, mcp_connected: 1, first_agent_entry: 1, checkout_started: 1, pro_paid: 0 });
  // Gone with the account.
  await ops.deleteWorkspace(w.id);
  expect(await steps(w.id)).toEqual({});
});

test("A waiting account's trial counts once it is let in; a rolled back action leaves no step", async () => {
  // As the waiting list of before left it: an account whose trial has not begun.
  const db = await getDb();
  await db.insert(schema.users).values({ id: "u-funnel-wait" });
  const [w] = await db.insert(schema.workspaces).values({ ownerId: "u-funnel-wait", name: "Waits", access: "waiting" }).returning();
  expect(await steps(w.id)).toEqual({});
  await ops.accountActivate(w.id, "operator:o@b.c");
  expect(Object.keys(await steps(w.id))).toEqual(["pro_trial_started"]);
  const { atomic } = await import("@/db");
  await expect(atomic(async () => { await ops.productEvent(w.id, "mcp_connected"); throw new Error("crash"); })).rejects.toThrow("crash");
  expect(await steps(w.id)).not.toHaveProperty("mcp_connected");
  await ops.productEvent(w.id, "mcp_connected");
  expect(await steps(w.id)).toHaveProperty("mcp_connected");
});

test("Demos do not count, and a further company counts for the person who opened it", async () => {
  const user = { id: "u-funnel-two", email: "two@b.c", name: "Two" };
  const own = await ops.ensureWorkspace(user, "en");
  const db = await getDb();
  const [demo] = await db.insert(schema.workspaces).values({ ownerId: "play-u-funnel-two", name: "Sandbox" }).returning();
  const [held] = await db.insert(schema.workspaces).values({ ownerId: "held-funnel", heldBy: user.id, name: "Second" }).returning();
  for (const w of [demo, held, own]) await ops.productEvent(w.id, "mcp_connected");
  expect(await steps(demo.id)).toEqual({});
  expect((await steps(held.id)).mcp_connected.userId).toBe(user.id);
  expect((await steps(own.id)).mcp_connected.userId).toBe(user.id);
});

test("Migration 0123 gives earlier accounts their steps with the days they happened", async () => {
  const db = await getDb();
  const user = { id: "u-funnel-old", email: "old@b.c" };
  const w = await ops.ensureWorkspace(user, "en");
  const human: ops.Ctx = { workspaceId: w.id, actor: "human:Old", locale: "en" };
  const agent = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  await ops.docWrite(agent, { title: "Old", body: "x", kind: "facts" });
  await ops.planRequest(human, user, "history");
  const [entry] = await ops.journalQuery(w.id, { type: "knowledge.created", limit: 1 });
  await db.delete(schema.productEvents);
  const backfill = readFileSync(new URL("../../../drizzle/0123_redundant_magdalene.sql", import.meta.url), "utf8").split("--> statement-breakpoint").filter((q) => /product_backfill/.test(q));
  expect(backfill).toHaveLength(3);
  for (const q of backfill) await db.execute(sql.raw(q));
  const got = await steps(w.id);
  expect(Object.keys(got).sort()).toEqual(["account_created", "checkout_started", "first_agent_entry", "mcp_connected", "pro_trial_started"]);
  expect(got.account_created).toMatchObject({ createdAt: w.createdAt, userId: user.id, metadata: { backfilled: true } });
  expect(got.first_agent_entry.createdAt).toEqual(entry.at);
});

test("Feedback is kept with who, where and what kind, journalled, and told to the operator without its text", async () => {
  const user = { id: "u-feedback", email: "say@b.c", name: "Sam" };
  const w = await ops.ensureWorkspace(user, "en");
  const human: ops.Ctx = { workspaceId: w.id, actor: "human:Sam", locale: "en" };
  const sent: { subject: string; text: string }[] = [];
  vi.stubEnv("NOTIFY_URL", "https://notify.test/send");
  vi.stubEnv("NOTIFY_SECRET", "n".repeat(24));
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response("sent"); });
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await ops.feedbackSend(human, user, { text: "  The desk is slow.  ", category: "bug", url: "https://office.example/desk" });
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].subject).toContain("(bug)");
    expect(sent[0].text).toContain("say@b.c");
    expect(sent[0].text).not.toContain("slow");
    expect((await ops.feedbackList()).find((f) => f.workspaceId === w.id)).toMatchObject({ text: "The desk is slow.", category: "bug", email: "say@b.c", url: "https://office.example/desk" });
    expect((await ops.journalQuery(w.id, { type: "feedback.sent", limit: 1 }))[0].details).toMatchObject({ category: "bug", text: "The desk is slow." });

    // Without a way to mail it is stored all the same, and the log says so, without the text.
    vi.stubEnv("NOTIFY_URL", "");
    const row = await ops.feedbackSend(human, user, { text: "A second thought", category: "nonsense", url: "javascript:alert(1)" });
    expect(row).toMatchObject({ category: null, url: null });
    await vi.waitFor(() => expect(errors).toHaveBeenCalledWith(expect.stringContaining(row.id)));
    expect(JSON.stringify(errors.mock.calls)).not.toContain("second thought");
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    errors.mockRestore();
  }
  await expect(ops.feedbackSend(human, user, { text: "   " })).rejects.toThrow(/Write what/);
  await expect(ops.feedbackSend({ ...human, actor: "agent:Grok" }, user, { text: "x" })).rejects.toThrow(/Only a person/);
  const db = await getDb();
  await db.insert(schema.productFeedback).values(Array.from({ length: ops.FEEDBACK.perDay }, () => ({ workspaceId: w.id, userId: user.id, text: "x" })));
  await expect(ops.feedbackSend(human, user, { text: "one more" })).rejects.toThrow(/tomorrow/);
  await ops.deleteWorkspace(w.id);
  expect((await ops.feedbackList()).filter((f) => f.workspaceId === w.id)).toEqual([]);
});
