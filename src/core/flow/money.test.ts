import { expect, test } from "vitest";
import { mcpClient } from "../mcp";
import * as ops from "../ops";
import "./setup";

test("A package counts what it allows; at a limit new things wait and nothing is lost", async () => {
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  const owner = { id: "u-plan", email: "Plan@b.c" };
  const w = await ops.ensureWorkspace(owner, "en");
  const human = { workspaceId: w.id, actor: "human:P", locale: "en" as const };

  // A new account tries the largest package; afterwards its own holds.
  expect(await ops.planUsage(w.id)).toMatchObject({ plan: "pro", ownPlan: "start", objects: { used: 0, limit: 5000 }, credits: { left: 25 } });
  expect((await ops.journalQuery(w.id, { type: "workspace.created", limit: 1 }))[0].details).toMatchObject({ plan: "start", trial: "pro" });
  await db.update(schema.workspaces).set({ trialUntil: new Date(Date.now() - 1000) }).where(eq(schema.workspaces.id, w.id));
  expect(await ops.planUsage(w.id)).toMatchObject({ plan: "start", trialUntil: null, historyDays: 14, objects: { limit: 200 }, sources: { limit: 1 }, agents: { limit: null }, credits: { left: 10 } });

  // One system: the second is refused with what to do, the first stays. As many AIs as the human likes.
  await ops.contractAddTemplates(human, ["order"]);
  const src = await ops.sourceCreate(human, "shopify", "shopify");
  await expect(ops.sourceCreate(human, "stripe", "stripe")).rejects.toThrow(/Free package/);
  await ops.createAgentToken(human, "Grok");
  await ops.createAgentToken(human, "Claude");
  const client = await ops.oauthClientRegister({ name: "Claude", redirectUris: ["https://claude.ai/api/mcp/auth_callback"] });
  await ops.oauthApprove(human, { client, redirectUri: client.redirectUris[0], challenge: "c".repeat(43), access: "read" });

  // The month's volume: fill it up to one below the ceiling without 200 saves.
  const order = (n: number) => ({ source: "shopify", orderedAt: "2026-11-20", status: "open", customer: { name: "Erika" }, shippingAddress: "Hauptstr. 1, 86150 Augsburg", lines: [{ sku: "KF-4", title: "Filter", quantity: 1, unitPrice: 4.9 }], total: n, currency: "EUR" });
  await ops.recordUpsert(human, "order", "o-1", order(1));
  await db.insert(schema.records).values(Array.from({ length: 198 }, (_, i) => ({ workspaceId: w.id, contract: "order", key: `fill-${i}`, data: {} })));
  await ops.recordUpsert(human, "order", "o-200", order(2));
  expect((await ops.planUsage(w.id)).objects).toEqual({ used: 200, limit: 200 });
  await expect(ops.recordUpsert(human, "order", "o-201", order(3))).rejects.toBeInstanceOf(ops.PlanLimit);
  // Changing what exists is not new volume.
  expect((await ops.recordUpsert(human, "order", "o-1", { ...order(1), status: "shipped" })).data).toMatchObject({ status: "shipped" });

  // The strict door keeps the delivery and says it waits; it is neither refused nor lost.
  const door = (await ops.resolveSource(src.token))!;
  const kept = await ops.sourceDeliver(door.ctx, door.source, "order", "o-202", order(4), "d-202");
  expect(kept).toMatchObject({ waiting: expect.stringMatching(/used up/) });
  const [waiting] = await ops.rawList(w.id, "pending");
  expect((await ops.rawGet(w.id, waiting.id)).note).toMatch(/used up/);
  expect(await ops.recordGet(w.id, "order", "o-202")).toBeNull();

  // The human is told once, however often the ceiling is met, and the agent sees it in its briefing.
  await expect(ops.recordUpsert(human, "order", "o-203", order(5))).rejects.toBeInstanceOf(ops.PlanLimit);
  expect((await ops.journalQuery(w.id, { type: "plan.limit_reached", limit: 10 })).length).toBe(1);
  expect((await ops.itemList(w.id, "to_human", "open")).filter((i) => /used up/.test(i.title)).length).toBe(1);
  expect((await ops.briefing(w.id)).package).toMatchObject({ name: "Free", history: expect.stringContaining("14 days"), usedUp: ["objects", "sources"] });

  // A larger package, set by hand: what waited can be saved, and it is in the journal with what was before.
  expect((await ops.workspaceOfEmail("plan@b.c"))?.id).toBe(w.id);
  await ops.planSet({ workspaceId: w.id, actor: "system" }, "pro");
  expect((await ops.journalQuery(w.id, { type: "plan.set", limit: 1 }))[0].details).toMatchObject({ plan: "pro", before: "start" });
  // An account still stored on the old 29 euro package has Pro.
  await db.update(schema.workspaces).set({ plan: "solo" }).where(eq(schema.workspaces.id, w.id));
  expect(await ops.planUsage(w.id)).toMatchObject({ plan: "pro", name: "Pro", ownPlan: "pro", historyDays: null, credits: { left: 75 } });
  await ops.recordUpsert(human, "order", "o-201", order(3));
  await ops.sourceCreate(human, "stripe", "stripe");
  await expect(ops.planSet(human, "enterprise" as never)).rejects.toThrow(/Unknown package/);
});
test("On Free the journal and histories read 14 days back; nothing is deleted, and Pro shows all of it again", async () => {
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const { seedClock } = await import("../ops/operator");
  const db = await getDb();
  const early = new Date(Date.now() - 20 * 86400_000);
  const w = await seedClock.run(early, () => ops.ensureWorkspace({ id: "u-window", email: "window@b.c" }, "en"));
  const human = { workspaceId: w.id, actor: "human:W", locale: "en" as const };
  await seedClock.run(early, () => ops.contractAddTemplates(human, ["customer"]));
  const ref = { kind: "customer", key: "c-1" };
  await seedClock.run(early, () => ops.recordUpsert(human, "customer", "c-1", { name: "Early" }));
  await ops.recordUpsert(human, "customer", "c-1", { name: "Late" });
  const seen = async () => [
    (await ops.recordHistory(w.id, "customer", "c-1")).length,
    (await ops.journalTrace(w.id, ref)).length,
    (await ops.journalRead(w.id, { refs: [ref] })).length,
    (await ops.journalSearch(w.id, { limit: 500 })).filter((e) => e.type === "customer.saved").length,
  ];
  expect(await seen()).toEqual([2, 2, 2, 2]);
  await db.update(schema.workspaces).set({ trialUntil: null }).where(eq(schema.workspaces.id, w.id));
  expect(await seen()).toEqual([1, 1, 1, 1]);
  // How much is hidden is said, never what.
  expect((await ops.historyHidden(w.id))!.count).toBeGreaterThan(0);
  // An earlier start asked for does not open the window.
  expect(await ops.journalRead(w.id, { refs: [ref], from: new Date(0) })).toHaveLength(1);
  // The oldest version shown still says what changed, not that the object was new.
  expect((await ops.recordHistory(w.id, "customer", "c-1"))[0].created).toBe(false);
  // The platform's own reading, the check of the chain and the backup have all of it.
  expect(await ops.journalQuery(w.id, { refs: [ref] })).toHaveLength(2);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
  expect(((await ops.exportWorkspace(human)).tables.journal as { type: string | null }[]).filter((e) => e.type === "customer.saved")).toHaveLength(2);
  await ops.planSet({ workspaceId: w.id, actor: "system" }, "pro");
  expect(await seen()).toEqual([2, 2, 2, 2]);
  expect(await ops.historyHidden(w.id)).toBeNull();
});
test("Credits pay for what costs per piece: the month's first, then bought ones, and never below zero", async () => {
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  const w = await ops.ensureWorkspace({ id: "u-credits", email: "credits@b.c" }, "en");
  await db.update(schema.workspaces).set({ trialUntil: null }).where(eq(schema.workspaces.id, w.id));
  const ctx = { workspaceId: w.id, actor: "human:C", locale: "en" as const };
  expect((await ops.planUsage(w.id)).credits).toEqual({ monthly: { used: 0, limit: 10 }, bought: 0, left: 10 });

  expect(await ops.creditSpend(ctx, "whatsapp")).toBe(true);
  expect((await ops.planUsage(w.id)).credits).toMatchObject({ monthly: { used: 1 }, left: 9 });
  const [used] = await ops.journalQuery(w.id, { type: "credit.used", limit: 1 });
  expect(used).toMatchObject({ actor: "system", details: { what: "whatsapp", credits: 1, fromMonth: 1, fromBought: 0, left: 9 } });

  // The month's allowance is used up; a bought pack carries on, and it does not lapse with the month.
  await db.insert(schema.creditEntries).values({ workspaceId: w.id, amount: -9, pool: "monthly", month: new Date().toISOString().slice(0, 7), what: "whatsapp" });
  expect(await ops.creditSpend(ctx, "whatsapp")).toBe(false);
  expect((await ops.itemList(w.id, "to_human", "open")).filter((i) => /credits are used up/.test(i.title)).length).toBe(1);
  expect(await ops.creditSpend(ctx, "whatsapp")).toBe(false);
  expect((await ops.itemList(w.id, "to_human", "open")).filter((i) => /credits are used up/.test(i.title)).length).toBe(1);
  expect(await ops.creditGrant({ workspaceId: w.id, actor: "system" }, 2, "pack")).toMatchObject({ bought: 2, left: 2 });
  expect(await ops.creditSpend(ctx, "whatsapp")).toBe(true);
  expect((await ops.journalQuery(w.id, { type: "credit.used", limit: 1 }))[0].details).toMatchObject({ fromMonth: 0, fromBought: 1, left: 1 });
  expect(await ops.creditSpend(ctx, "whatsapp")).toBe(true);
  expect(await ops.creditSpend(ctx, "whatsapp")).toBe(false);
  expect((await ops.planUsage(w.id)).credits.left).toBe(0);
  // Last month's uses do not count against this month.
  await db.update(schema.creditEntries).set({ month: "2000-01" }).where(eq(schema.creditEntries.pool, "monthly"));
  expect((await ops.planUsage(w.id)).credits.left).toBe(10);
  await expect(ops.creditGrant(ctx, 0)).rejects.toThrow(/whole number/);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("Growth library: money for ads needs the human's yes and a person is written to once, held by rules that are data", async () => {
  const w = await ops.ensureWorkspace({ id: "u-growth-rules", email: "growth-rules@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.hire(human, { pack: "growth", sells: "A route planner", choices: { stage: "running" }, takes: ["content", "community", "visibility", "numbers", "customers"], systems: [] });
  const active = (await ops.skillList(w.id, { activeOnly: true })).map((k) => k.key);
  // The foundation comes on the first day; the retention work, with the member who keeps customers, because there are customers already.
  expect(active).toEqual(expect.arrayContaining(["set_up_measurement", "sharpen_positioning", "welcome_new_users", "win_back_inactive"]));
  expect(active).not.toContain("run_ads_test");
  expect((await ops.knowledgeGaps(w.id)).map((g) => g.key)).toEqual(expect.arrayContaining(["positioning", "measurement", "user_messages"]));

  await ops.skillAddTemplates(human, ["run_ads_test"]);
  await ops.contractAddTemplates(human, ["campaign"]);
  expect((await ops.roleList(w.id)).find((r) => r.key === "numbers")!.skillKeys).toContain("run_ads_test");
  const test = { kind: "ads", status: "planned", subject: "Two ads for camper owners", channel: "instagram", month: "2026-12", budget: 50 };
  // A plan is free. With the ceiling at zero, nothing is approved or started without the human's yes.
  await ops.recordUpsert(bot, "campaign", "ads:2026-12-01-routes", test);
  await expect(ops.recordUpsert(bot, "campaign", "ads:2026-12-01-routes", { ...test, status: "approved" })).rejects.toThrow("needs the human's approval");
  const ask = await ops.itemCreate(bot, { direction: "to_human", kind: "approval", title: "50 € for two ads on Instagram, five days?" });
  await ops.itemResolve(human, ask.id, "done", "ok");
  await ops.recordUpsert(bot, "campaign", "ads:2026-12-01-routes", { ...test, status: "approved", approval: ask.id });
  // With a ceiling the human set, the month adds up: inside it nothing is asked by the rule, above it the yes is needed again.
  await ops.ruleSave(human, { key: "ad_budget_month", kind: "value", title: "Money for advertising per month, at most", value: 80 });
  await ops.recordUpsert(bot, "campaign", "ads:2026-12-10-maps", { ...test, status: "running", budget: 30 });
  await expect(ops.recordUpsert(bot, "campaign", "ads:2026-12-20-more", { ...test, status: "running", budget: 10 })).rejects.toThrow(/add up to 80.*above the limit of 80/);
  await ops.recordUpsert(bot, "campaign", "ads:2027-01-05-new", { ...test, status: "running", month: "2027-01", budget: 10 });
  // A newsletter issue is a campaign too and costs nothing: the rule does not concern it.
  await ops.recordUpsert(bot, "campaign", "newsletter:2026-12", { kind: "newsletter", status: "done", subject: "What is new in December", month: "2026-12", recipients: 400 });
  // A campaign on a social channel is in the same list with its link word, visits and cost, and the advertising budget does not count it.
  await ops.recordUpsert(bot, "campaign", "social:2026-12-winter", { kind: "social", status: "running", subject: "Winter routes", channel: "instagram", month: "2026-12", utmCampaign: "winter-2026-12", visits: 420, signups: 31, spent: 120 });
  // Its two ads are an A/B test: the variants with their numbers, the minimum said beforehand, a winner, and found by the campaign's key.
  await ops.recordUpsert(bot, "experiment", "winter-ads:2026-12-01", { idea: "A route picture brings more sign-ups than the app screen", measure: "sign-ups per person who saw it", status: "kept", campaign: "ads:2026-12-01-routes", minPerVariant: 1000, winner: "B", variants: [{ name: "A", differs: "app screen", seen: 1200, converted: 24 }, { name: "B", differs: "route picture", seen: 1180, converted: 47 }] });
  expect((await ops.journalTrace(w.id, { kind: "campaign", key: "ads:2026-12-01-routes" })).map((e) => e.type)).toContain("experiment.saved");

  // One win-back message per person, counted by their email address: the entry is written before the message, and the second is refused.
  const person = [{ kind: "email", key: "user-17@example.com" }];
  await ops.journalWriteChecked(bot, "action", "Wrote to user-17: the offline maps they missed are there", {}, { type: "winback.sent", refs: person });
  await expect(ops.journalWriteChecked(bot, "action", "Wrote to user-17 again", {}, { type: "winback.sent", refs: person })).rejects.toThrow(/at most 1 × winback.sent per email/);
  await ops.journalWriteChecked(bot, "action", "Wrote to user-18", {}, { type: "winback.sent", refs: [{ kind: "email", key: "user-18@example.com" }] });
  expect((await ops.journalQuery(w.id, { type: "rule.stopped", refs: [{ kind: "rule", key: "winback_per_user" }], limit: 5 })).length).toBe(1);
});
test("Money: a category caps the month, the brake caps the day, a plan is free, and the human's yes opens the way", async () => {
  const w = await ops.ensureWorkspace({ id: "u-money", email: "money@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  // Every company can record an expense from the first day, and the pots come with the work that spends from them.
  expect((await ops.contractList(w.id)).map((c) => c.name)).toContain("expense");
  await ops.skillAddTemplates(human, ["refund_customer", "prepare_reorder"]);
  const rules = await ops.ruleList(w.id);
  expect(rules.filter((r) => r.key.startsWith("spend_")).map((r) => [r.key, r.value]).sort()).toEqual([["spend_day", 200], ["spend_other_month", 0], ["spend_project", null], ["spend_refunds_month", 500], ["spend_reorders_month", 0], ["spend_tools_month", 0]]);
  // Its own usage is a rule too, told in every briefing; nothing can enforce it.
  expect(rules.find((r) => r.key === "own_usage_share")).toMatchObject({ value: 50, unit: "%", check: null });

  const tool = { category: "tools", what: "Newsletter tool, monthly", amount: 20, month: "2026-12", day: "2026-12-01", status: "planned" };
  await ops.recordUpsert(bot, "expense", "tools:2026-12-01-newsletter", tool); // a plan is free
  // The category starts at zero: nothing is spent without asking.
  await expect(ops.recordUpsert(bot, "expense", "tools:2026-12-01-newsletter", { ...tool, status: "approved" })).rejects.toThrow("needs the human's approval");
  expect((await ops.journalQuery(w.id, { type: "rule.stopped", refs: [{ kind: "rule", key: "spend_tools_month" }], limit: 5 })).length).toBe(1);
  const ask = await ops.itemCreate(bot, { direction: "to_human", kind: "approval", title: "Newsletter tool for 20 € a month?" });
  await ops.itemResolve(human, ask.id, "done", "Yes");
  await ops.recordUpsert(bot, "expense", "tools:2026-12-01-newsletter", { ...tool, status: "approved", approval: ask.id });
  // The human gives the category room: within it the co-founder spends alone, above it the month is closed, the next one open.
  await ops.ruleSave(human, { key: "spend_tools_month", kind: "value", title: "Tools and subscriptions per month, at most", value: 100 });
  await ops.recordUpsert(bot, "expense", "tools:2026-12-05-domain", { ...tool, what: "Domain", amount: 30, day: "2026-12-05", status: "spent" });
  await expect(ops.recordUpsert(bot, "expense", "tools:2026-12-09-analytics", { ...tool, what: "Analytics", amount: 60, day: "2026-12-09", status: "approved" })).rejects.toThrow(/add up to 50.*above the limit of 100/);
  await ops.recordUpsert(bot, "expense", "tools:2027-01-09-analytics", { ...tool, what: "Analytics", amount: 60, month: "2027-01", day: "2027-01-09", status: "approved" });
  // Pots are separate: what was spent on tools does not use up the refunds.
  const refund = { category: "refunds", what: "Refund order 1001", amount: 150, month: "2026-12", day: "2026-12-12", status: "approved", about: "order 1001" };
  await ops.recordUpsert(bot, "expense", "refunds:2026-12-12-1001", refund);
  // The brake: the month has room, the day does not. A team of agents can decide many small things in one night.
  await expect(ops.recordUpsert(bot, "expense", "refunds:2026-12-12-1002", { ...refund, what: "Refund order 1002", amount: 80 })).rejects.toThrow(/Spending on one day.*day "2026-12-12" add up to 150.*above the limit of 200/);
  await ops.recordUpsert(bot, "expense", "refunds:2026-12-13-1002", { ...refund, what: "Refund order 1002", amount: 80, day: "2026-12-13" });
  // A cancelled expense counts for nothing.
  await ops.recordUpsert(bot, "expense", "refunds:2026-12-13-1003", { ...refund, what: "Refund order 1003", amount: 400, day: "2026-12-13", status: "cancelled" });
  // A reorder never goes out alone while its category is at zero.
  await expect(ops.recordUpsert(bot, "expense", "reorders:2026-12-14-PO7", { category: "reorders", what: "Filters, 400 pieces", amount: 840, month: "2026-12", day: "2026-12-14", status: "approved" })).rejects.toThrow("needs the human's approval");

  // A growth company has a category for creators and partners instead of refunds and reorders.
  const g = await ops.ensureWorkspace({ id: "u-money-growth", email: "money-g@b.c" }, "en");
  const founder = { workspaceId: g.id, actor: "human:Test", locale: "en" as const };
  await ops.hire(founder, { pack: "growth", sells: "An app that plans routes", takes: ["content", "community", "visibility", "numbers"], systems: [] });
  const pots = (await ops.ruleList(g.id)).filter((r) => r.key.startsWith("spend_") || r.key === "ad_budget_month").map((r) => r.key).sort();
  expect(pots).toEqual(expect.arrayContaining(["ad_budget_month", "spend_day", "spend_other_month", "spend_tools_month"]));
  expect(pots).not.toContain("spend_refunds_month");
  await ops.skillAddTemplates(founder, ["reach_out_creators"]);
  expect((await ops.ruleList(g.id)).map((r) => r.key)).toContain("spend_creators_month");
  await expect(ops.recordUpsert({ ...founder, actor: "agent:Test" }, "expense", "creators:2026-12-02-vanlife", { category: "creators", what: "Fee for one video", amount: 150, month: "2026-12", day: "2026-12-02", status: "approved" })).rejects.toThrow("needs the human's approval");
});
test("The budget: per category what may go out, what is out, promised and planned, what is left and what the month comes to", async () => {
  const w = await ops.ensureWorkspace({ id: "u-budget", email: "budget@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.hire(human, { sells: "Coffee", takes: ["shipping", "support"], systems: [] });
  const { thisMonth: month, today } = await ops.budgetView(w.id);
  const before = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 2, 1)).toISOString().slice(0, 7);
  expect(await ops.moneyUnit(w.id)).toBe("€");
  await ops.ruleSave(human, { key: "spend_tools_month", kind: "value", title: "Tools and subscriptions per month, at most", value: 100 });
  await ops.ruleSave(human, { key: "spend_day", kind: "value", title: "Spending on one day without asking, at most", value: 1000 });

  const tool = { category: "tools", what: "Domain", amount: 30, month, day: today, status: "spent" };
  await ops.recordUpsert(bot, "expense", "tools:domain", tool);
  await ops.recordUpsert(bot, "expense", "tools:analytics", { ...tool, what: "Analytics", amount: 20, status: "approved" });
  await ops.recordUpsert(bot, "expense", "tools:crm", { ...tool, what: "CRM", amount: 60, status: "planned" });
  await ops.recordUpsert(bot, "expense", "tools:old", { ...tool, what: "Dropped idea", amount: 500, status: "cancelled" });
  // A cost marked recurring last month that this month has not seen yet is still to come.
  await ops.recordUpsert(bot, "expense", "tools:mailer-before", { ...tool, what: "Newsletter tool", vendor: "Mailer", amount: 15, month: before, day: `${before}-03`, status: "spent", recurring: true });

  const view = await ops.budgetView(w.id);
  const category = view.budgets.find((p) => p.key === "spend_tools_month")!;
  expect(category).toMatchObject({ limit: 100, spent: 30, committed: 20, planned: 60, expected: 15, left: 50, forecast: 125, over: false, willBeOver: true, armed: true });
  expect(view.total).toMatchObject({ spent: 30, committed: 20, planned: 60, forecast: 125 });
  // The brake for today counts what the rule counts: spent and promised, across all pots.
  expect(view.day).toMatchObject({ key: "spend_day", limit: 1000, counted: 50 });
  // Once this month's entry for the same vendor is there, nothing more is expected.
  await ops.recordUpsert(bot, "expense", "tools:mailer", { ...tool, what: "Newsletter tool", vendor: "Mailer", amount: 15, status: "spent", recurring: true });
  expect((await ops.budgetView(w.id)).budgets.find((p) => p.key === "spend_tools_month")).toMatchObject({ spent: 45, expected: 0, left: 35, forecast: 125 });

  // A month that is over is shown against the limit it had then, read from the journal: there was none yet.
  const last = await ops.budgetView(w.id, { month: before });
  expect(last.budgets.find((p) => p.key === "spend_tools_month")).toMatchObject({ limit: null, spent: 15, forecast: null, left: null });
  expect(last.day).toBeNull();
  await expect(ops.budgetView(w.id, { month: "December" })).rejects.toThrow(/YYYY-MM/);

  // One category opened: its entries, newest first, without what was cancelled, and the six months before.
  const opened = await ops.budgetEntries(w.id, "spend_tools_month");
  expect(opened.items.map((i) => [i.what, i.state, i.spent + i.committed + i.planned]).sort()).toEqual([["Analytics", "committed", 20], ["CRM", "planned", 60], ["Domain", "spent", 30], ["Newsletter tool", "spent", 15]]);
  expect(opened.items.find((i) => i.what === "Newsletter tool")).toMatchObject({ vendor: "Mailer", recurring: true });
  expect(opened.history).toHaveLength(6);
  expect(opened.history.at(-1)).toMatchObject({ month: before, spent: 15, limit: null });
  await expect(ops.budgetEntries(w.id, "refund_auto_max")).rejects.toThrow(/not a budget/);

  // The co-founder gets the same numbers with its briefing, and can read them with a read-only access.
  const briefing = (await ops.briefing(w.id)) as { budget: { month: string; budgets: { budget: string; left: number; forecast: number }[]; safeguardToday: { counted: number } } };
  expect(briefing.budget.month).toBe(month);
  expect(briefing.budget.budgets.find((p) => p.budget === "spend_tools_month")).toMatchObject({ limit: 100, spent: 45, committed: 20, planned: 60, left: 35, forecast: 125 });
  const { client, close } = await mcpClient({ ...bot, readOnly: true });
  const text = (r: unknown) => JSON.parse((r as { content: { text: string }[] }).content[0].text);
  expect(text(await client.callTool({ name: "budget_read", arguments: {} })).budgets.find((p: { key: string }) => p.key === "spend_tools_month").left).toBe(35);
  expect(text(await client.callTool({ name: "budget_read", arguments: { budget: "spend_tools_month", month } })).items).toHaveLength(4);
  await close();

  // Advertising is read off campaigns: what is out is the campaign's own "spent", the rest of its budget is promised.
  const g = await ops.ensureWorkspace({ id: "u-budget-growth", email: "budget-g@b.c" }, "en");
  const founder = { workspaceId: g.id, actor: "human:Test", locale: "en" as const };
  await ops.hire(founder, { pack: "growth", sells: "An app that plans routes", takes: ["content", "numbers"], systems: [] });
  await ops.skillAddTemplates(founder, ["run_ads_test"]);
  await ops.ruleSave(founder, { key: "ad_budget_month", kind: "value", title: "Money for advertising per month, at most", value: 300 });
  await ops.recordUpsert(founder, "campaign", "ads:routes", { kind: "ads", status: "running", subject: "Routes", month, budget: 200, spent: 80 });
  await ops.recordUpsert(founder, "campaign", "ads:next", { kind: "ads", status: "planned", subject: "Next test", month, budget: 150 });
  await ops.recordUpsert(founder, "campaign", "newsletter:1", { kind: "newsletter", status: "done", subject: "Issue 1", month });
  expect((await ops.budgetView(g.id)).budgets.find((p) => p.key === "ad_budget_month")).toMatchObject({ limit: 300, spent: 80, committed: 120, planned: 150, left: 100, forecast: 350, willBeOver: true });
});
test("A project has a budget only the human sets: its expenses add up against it, and closing fixes the account", async () => {
  const w = await ops.ensureWorkspace({ id: "u-project-budget", email: "pb@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.hire(human, { sells: "Coffee", takes: ["shipping"], systems: [] });
  // The pots are given room, so that only the project's own budget is in the way here.
  await ops.ruleSave(human, { key: "spend_other_month", kind: "value", title: "Other spending per month, at most", value: 5000 });
  await ops.ruleSave(human, { key: "spend_day", kind: "value", title: "Spending on one day without asking, at most", value: 5000 });
  await ops.kpiUpsert(human, { key: "fair_leads", name: "Leads from the fair", unit: "", direction: "up" });
  await ops.kpiRecord(bot, "fair_leads", 10);
  const { thisMonth: month, today } = await ops.budgetView(w.id);

  await expect(ops.projectSave(human, { title: "Fair", start: "2027-03-10", due: "2027-03-01", steps: [{ title: "Book" }] })).rejects.toThrow(/begins before it ends/);
  await expect(ops.projectSave(human, { title: "Fair", kpi: "nope", steps: [{ title: "Book" }] })).rejects.toThrow(/no figure/);
  await expect(ops.projectSave(human, { title: "Fair", budget: -5, steps: [{ title: "Book" }] })).rejects.toThrow(/zero or more/);

  // The co-founder plans it and proposes what it may cost; the plan is saved, the budget waits for the human.
  const { client, close } = await mcpClient(bot);
  const text = (r: unknown) => JSON.parse((r as { content: { text: string }[] }).content[0].text);
  const planned = text(await client.callTool({ name: "project_save", arguments: { title: "Trade fair in spring", goal: "Thirty new wholesale contacts", start: "2027-03-01", due: "2027-03-20", budget: 200, budget_reason: "Stand rental and samples; thirty contacts are worth it.", kpi: "fair_leads", kpi_target: 30, steps: [{ title: "Book the stand" }, { title: "Send samples" }] } }));
  expect(planned).toMatchObject({ start: "2027-03-01", budget: null, kpi: "fair_leads", kpiTarget: 30, budgetProposed: { budget: 200 } });
  const asked = (await ops.itemList(w.id, "to_human", "open")).find((i) => i.id === planned.budgetProposed.id)!;
  expect(asked).toMatchObject({ kind: "approval", title: 'Proposed budget for "Trade fair in spring": 200 €', budgetChange: { projectId: planned.id, budget: 200 } });
  expect(asked.body).toContain("No budget so far.");
  await expect(ops.projectSetBudget(bot, planned.id, 999)).rejects.toThrow(/Only the human/);
  // Without a budget the project has no limit of its own.
  const cost = { category: "other", what: "Stand rental", amount: 150, month, day: today, status: "approved", project: planned.id };
  await ops.recordUpsert(bot, "expense", "other:stand", cost);
  await ops.itemResolve(human, asked.id, "done", "Fine, but not a cent more.");
  expect((await ops.projectGet(w.id, planned.id)).budget).toBe(200);
  // The rule that holds a project to its budget came with the first budget.
  expect((await ops.ruleList(w.id)).find((r) => r.key === "spend_project")).toMatchObject({ armed: true, value: null });

  // Now the expenses of the project add up: what takes them above the budget needs the human's yes.
  await ops.recordUpsert(bot, "expense", "other:samples-plan", { ...cost, what: "Samples", amount: 100, status: "planned" });
  await expect(ops.recordUpsert(bot, "expense", "other:samples", { ...cost, what: "Samples", amount: 100 })).rejects.toThrow(/A goal stays within its budget.*add up to 150.*above the limit of 200/);
  expect(await ops.projectMoney(w.id, await ops.projectGet(w.id, planned.id))).toMatchObject({ budget: 200, spent: 0, committed: 150, planned: 100, left: 50, over: false });
  // An expense for something else is not held to it.
  await ops.recordUpsert(bot, "expense", "other:unrelated", { ...cost, what: "Unrelated", amount: 900, project: undefined });
  // The co-founder sees the money with the project, on the list and in the briefing; the human sees it on the Budget page.
  expect(text(await client.callTool({ name: "project_list", arguments: {} }))[0]).toMatchObject({ start: "2027-03-01", shouldMove: { kpi: "fair_leads", target: 30 }, money: { budget: 200, committed: 150, planned: 100, left: 50 } });
  expect(((await ops.briefing(w.id)) as { projects: { money: { left: number } }[] }).projects[0].money.left).toBe(50);
  expect((await ops.projectsWithMoney(w.id, "open"))[0].title).toBe("Trade fair in spring");
  expect((await ops.budgetView(w.id)).projects).toEqual([expect.objectContaining({ id: planned.id, budget: 200, committed: 150, planned: 100, left: 50 })]);

  // With the human's yes the expense goes through, and the project is over its budget.
  const more = await ops.itemCreate(bot, { direction: "to_human", kind: "approval", title: "Samples for 100 €, 50 above the fair's budget?" });
  await ops.itemResolve(human, more.id, "done", "Yes");
  await ops.recordUpsert(bot, "expense", "other:samples", { ...cost, what: "Samples", amount: 100, status: "spent", approval: more.id });
  await ops.recordUpsert(bot, "expense", "other:samples-plan", { ...cost, what: "Samples", amount: 100, status: "cancelled" });
  // The human can change the budget at any time, or take it away; the plan keeps it when it is changed without one.
  await ops.projectSetBudget(human, planned.id, 220);
  expect((await ops.projectSave(human, { id: planned.id, title: "Trade fair in spring", steps: planned.steps })).budget).toBe(220);

  // Closing fixes the account: what it cost against its budget, and the figure at the start and at the end.
  await ops.kpiRecord(bot, "fair_leads", 24);
  await client.callTool({ name: "project_close", arguments: { id: planned.id, status: "done", result: "24 contacts, 6 short of the aim." } });
  const closed = await ops.projectGet(w.id, planned.id);
  expect(closed.account).toEqual({ budget: 220, spent: 100, committed: 150, kpi: { key: "fair_leads", name: "Leads from the fair", unit: "", target: 30, atStart: 10, atEnd: 24 } });
  expect(text(await client.callTool({ name: "project_list", arguments: { status: "done" } }))[0].account.spent).toBe(100);
  await close();
  // What a project cost more than it was given is part of what the co-founder knows of the past.
  expect((await ops.experience(w.id)).overBudget).toEqual([{ project: "Trade fair in spring", budget: 220, cost: 250 }]);
  expect(((await ops.briefing(w.id)) as { experience: { projectsOverBudget: unknown[] } }).experience.projectsOverBudget).toHaveLength(1);
  // All of it is one trace: plan, proposal, the yes, the budget, the expenses, the end.
  const types = (await ops.journalTrace(w.id, { kind: "project", key: planned.id }, { limit: 100 })).map((e) => e.type);
  expect(types).toEqual(expect.arrayContaining(["project.saved", "project.budget_proposed", "project.budget_set", "expense.saved", "project.done"]));
  expect(types.filter((t) => t === "project.budget_set")).toHaveLength(2);
});
test("Adding on the Budget page: a ceiling on the whole month, a category from the library, an expense the human enters", async () => {
  const w = await ops.ensureWorkspace({ id: "u-budget-new", email: "budget-new@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.hire(human, { sells: "Coffee", takes: ["shipping"], systems: [] });
  // The total budget never comes by itself, and neither does a budget whose work is not there yet: those are suggested.
  expect((await ops.ruleList(w.id)).map((r) => r.key)).not.toContain("spend_month");
  const offer = await ops.budgetChoices(w.id);
  expect(offer.hasTotal).toBe(false);
  expect(offer.suggestions.map((c) => c.name)).toEqual(expect.arrayContaining(["Refunds and goodwill", "Orders with suppliers"]));
  expect(offer.suggestions.map((c) => c.key)).not.toContain("spend_tools_month"); // already there
  expect(offer.suggestions.map((c) => c.key)).not.toContain("spend_month"); // has its own place on the page
  expect(offer.suggestions.map((c) => c.key)).not.toContain("ad_budget_month"); // another collection's
  // An expense can be entered into the categories that have a budget and into the library's, each by its plain name.
  expect(offer.categories).toEqual(expect.arrayContaining([{ value: "tools", name: "Tools and subscriptions" }, { value: "refunds", name: "Refunds and goodwill" }, { value: "other", name: "Other" }]));

  await expect(ops.budgetSet(bot, { budget: "total", limit: 500 })).rejects.toThrow(/Only the human/);
  await expect(ops.budgetSet(human, { budget: "total", limit: -1 })).rejects.toThrow(/zero or more/);
  await expect(ops.budgetSet(human, { budget: "123", limit: 5 })).rejects.toThrow(/begins with a letter/);
  expect(await ops.budgetSet(human, { budget: "total", limit: 150 })).toMatchObject({ key: "spend_month", value: 150, armed: true });
  // A budget of the library is said by its name, in either language, or by its category's word.
  expect(await ops.budgetSet(human, { budget: "Erstattungen und Kulanz", limit: 80 })).toMatchObject({ key: "spend_refunds_month", value: 80, armed: true });
  expect((await ops.budgetChoices(w.id)).hasTotal).toBe(true);
  // Setting one that is there changes its amount.
  expect(await ops.budgetSet(human, { budget: "tools", limit: 100 })).toMatchObject({ key: "spend_tools_month", value: 100 });
  // A budget of the company's own: a name and an amount. It is a rule like the others and holds at once.
  const own = await ops.budgetSet(human, { budget: "Freelancers", limit: 60 });
  expect(own).toMatchObject({ key: "spend_freelancers_month", title: "Freelancers", value: 60, unit: "€", armed: true, area: "steering", check: { sum: true, per: "month", when: { category: ["freelancers"] } } });
  expect((await ops.budgetChoices(w.id)).categories).toContainEqual({ value: "freelancers", name: "Freelancers" });
  await ops.expenseRecord(human, { category: "Freelancers", what: "Logo", amount: 40, status: "planned" });
  await expect(ops.expenseRecord(human, { category: "freelancers", what: "Photos", amount: 70 })).rejects.toThrow(/takes "Freelancers" to 70, above its budget of 60 €/);
  await ops.expenseRecord(human, { key: (await ops.budgetEntries(w.id, "spend_freelancers_month")).items[0].key, status: "cancelled" });

  // The human enters what they paid: an expense like any other, in the journal under their name.
  const paid = await ops.expenseRecord(human, { category: "tools", what: "Domain for the shop", amount: 30, vendor: "Hoster" });
  expect(paid.data).toMatchObject({ category: "tools", what: "Domain for the shop", amount: 30, status: "spent", vendor: "Hoster" });
  expect(paid.key).toMatch(/^tools:\d{4}-\d{2}-\d{2}-domain_for_the_shop-[0-9a-f]{4}$/);
  await expect(ops.expenseRecord(human, { category: "tools", what: " ", amount: 5 })).rejects.toThrow(/what the money was for/);
  await expect(ops.expenseRecord(human, { category: "tools", what: "Free", amount: 0 })).rejects.toThrow(/above zero/);
  await expect(ops.expenseRecord(human, { category: "total", what: "X", amount: 5 })).rejects.toThrow(/not the total budget/);
  // Above a category it is refused in plain words before anything is saved, and no stop is recorded: nothing was tried.
  await expect(ops.expenseRecord(human, { category: "tools", what: "Big tool", amount: 90 })).rejects.toThrow(/takes "Tools and subscriptions" to 120, above its budget of 100 €\. Raise the budget first/);
  expect(await ops.journalQuery(w.id, { type: "rule.stopped", limit: 5 })).toHaveLength(0);
  await ops.expenseRecord(human, { category: "tools", what: "Big tool", amount: 90, status: "planned", recurring: true });

  // The ceiling holds across pots: each category has room, the month as a whole does not.
  await ops.expenseRecord(human, { category: "refunds", what: "Refund order 7", amount: 70 });
  await expect(ops.expenseRecord(human, { category: "tools", what: "Analytics", amount: 60 })).rejects.toThrow(/takes "Total budget" to 160, above its budget of 150/);
  // For the co-founder the same rule asks for the human's yes, as every category does.
  const { thisMonth: month, today } = await ops.budgetView(w.id);
  await expect(ops.recordUpsert(bot, "expense", "tools:analytics", { category: "tools", what: "Analytics", amount: 60, month, day: today, status: "approved" })).rejects.toThrow(/All spending per month.*needs the human's approval/);

  // The page shows the ceiling above the pots and never adds it to them.
  const view = await ops.budgetView(w.id);
  expect(view.cap).toMatchObject({ key: "spend_month", limit: 150, spent: 100, planned: 90, left: 50, forecast: 190, willBeOver: true });
  expect(view.budgets.map((p) => p.key)).not.toContain("spend_month");
  expect(view.total.spent).toBe(100);
  expect((await ops.budgetEntries(w.id, "spend_month")).items).toHaveLength(3);
  // An expense in a category that has no budget is not lost from view: it is listed apart and held by the total only.
  await ops.expenseRecord(human, { category: "Packaging", what: "Boxes", amount: 20 });
  const loose = await ops.budgetView(w.id);
  expect(loose.unbudgeted).toEqual([expect.objectContaining({ key: "spend_packaging_month", category: "packaging", name: "packaging", spent: 20 })]);
  expect(loose.cap).toMatchObject({ spent: 120, left: 30 });
  expect(loose.total.spent).toBe(120);
  expect((await ops.budgetEntries(w.id, "spend_packaging_month")).items.map((i) => i.what)).toEqual(["Boxes"]);
  expect(((await ops.briefing(w.id)) as { budget: { withoutBudget: unknown[] } }).budget.withoutBudget).toEqual([{ category: "packaging", spent: 20, committed: 0, planned: 0 }]);
  // Giving it a budget moves it among the budgets.
  await ops.budgetSet(human, { budget: "packaging", limit: 50 });
  const tidy = await ops.budgetView(w.id);
  expect(tidy.unbudgeted).toEqual([]);
  expect(tidy.budgets.find((p) => p.category === "packaging")).toMatchObject({ name: "packaging", limit: 50, spent: 20, left: 30 });
  expect(((await ops.briefing(w.id)) as { budget: { total: { left: number } } }).budget.total.left).toBe(30);
  // An expense entered for a project counts against that project.
  const project = await ops.projectSave(human, { title: "Fair", budget: 40, steps: [{ title: "Book" }] });
  await expect(ops.expenseRecord(human, { category: "other", what: "Stand", amount: 45, project: project.id })).rejects.toThrow(/A goal stays within its budget/);
  await expect(ops.expenseRecord(human, { category: "other", what: "Stand", amount: 5, project: "nope" })).rejects.toThrow(/not found/);
});
test("The co-founder proposes a category the company does not have yet: with the human's yes it is the library's category, enforced", async () => {
  const w = await ops.ensureWorkspace({ id: "u-budget-propose", email: "budget-propose@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.hire(human, { sells: "Coffee", takes: ["shipping"], systems: [] });
  const asked = await ops.rulePropose(bot, { key: "spend_month", kind: "value", title: "All spending per month, at most", value: 300, unit: "€", reason: "The pots together allow 900 €; you said 300 € is the ceiling for now." });
  await ops.itemResolve(human, asked.id, "done", "Yes");
  const rule = (await ops.ruleList(w.id)).find((r) => r.key === "spend_month")!;
  expect(rule).toMatchObject({ value: 300, unit: "€", armed: true, area: "steering", check: { sum: true, per: "month", contract: "expense" } });
  expect(rule.text).toContain("across all budgets");
  expect((await ops.budgetView(w.id)).cap).toMatchObject({ key: "spend_month", limit: 300 });
  // A key the library does not know stays what it was: a rule with a number and nothing enforced.
  const own = await ops.rulePropose(bot, { key: "max_parcels", kind: "value", title: "Parcels per day, at most", value: 40, reason: "The packing table holds forty." });
  await ops.itemResolve(human, own.id, "done", "Yes");
  expect((await ops.ruleList(w.id)).find((r) => r.key === "max_parcels")).toMatchObject({ value: 40, check: null, area: "custom" });
});
test("The co-founder's own tools for money: record an expense and move it on, propose a category's limit", async () => {
  const w = await ops.ensureWorkspace({ id: "u-budget-tools", email: "budget-tools@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.hire(human, { sells: "Coffee", takes: ["shipping"], systems: [] });
  const { client, close } = await mcpClient(bot);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: Boolean(r.isError), text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) };
  };
  // A plan is free and needs three things said; the platform builds the object and its key.
  expect((await call("budget_record", { what: "Newsletter tool" })).text).toMatch(/amount/);
  const planned = (await call("budget_record", { category: "tools", what: "Newsletter tool", amount: 20, vendor: "Mailer", recurring: true })).json;
  expect(planned.key).toMatch(/^tools:\d{4}-\d{2}-\d{2}-newsletter_tool-[0-9a-f]{4}$/);
  expect(planned.data).toMatchObject({ category: "tools", amount: 20, status: "planned", vendor: "Mailer", recurring: true });
  expect((await ops.recordGet(w.id, "expense", planned.key))!.data).toMatchObject({ what: "Newsletter tool" });
  // Moving it on asks the rules: the category is at zero, so it is refused and the stop is a fact in the journal.
  const refused = await call("budget_record", { key: planned.key, status: "approved" });
  expect(refused.isError).toBe(true);
  expect(refused.text).toMatch(/Tools and subscriptions per month.*needs the human's approval/);
  expect(await ops.journalQuery(w.id, { type: "rule.stopped", limit: 5 })).toHaveLength(1);
  // It proposes more room for the category, by the category's name; the human's yes sets it.
  expect((await call("budget_propose", { budget: "42", limit: 50, reason: "x" })).text).toMatch(/begins with a letter/);
  const asked = (await call("budget_propose", { budget: "tools", limit: 50, reason: "Nothing may be spent on tools today; the newsletter tool costs 20 € a month." })).json;
  expect(asked).toMatchObject({ kind: "approval", title: "Proposed budget: Tools and subscriptions, 50 € a month", proposal: { key: "spend_tools_month", value: 50 } });
  expect(asked.body).toBe("Nothing may be spent on tools today; the newsletter tool costs 20 € a month.");
  expect((await ops.ruleList(w.id)).find((r) => r.key === "spend_tools_month")!.value).toBe(0);
  await ops.itemResolve(human, asked.id, "done", "Fine");
  expect((await ops.ruleList(w.id)).find((r) => r.key === "spend_tools_month")).toMatchObject({ value: 50, armed: true });
  // Now it goes through, and the same key carries the expense to its end, keeping what was said before.
  expect((await call("budget_record", { key: planned.key, status: "approved" })).json.data).toMatchObject({ status: "approved", amount: 20, vendor: "Mailer", recurring: true });
  expect((await call("budget_record", { key: planned.key, status: "spent", amount: 19 })).json.data).toMatchObject({ status: "spent", amount: 19 });
  expect((await call("budget_record", { key: "tools:nope", status: "spent" })).text).toMatch(/no expense/);
  expect((await ops.budgetView(w.id)).budgets.find((p) => p.key === "spend_tools_month")).toMatchObject({ limit: 50, spent: 19, left: 31 });
  // A category the company does not have yet can be proposed the same way, and arrives enforced.
  const cap = (await call("budget_propose", { budget: "total", limit: 400, reason: "A ceiling across the budgets." })).json;
  expect(cap.title).toBe("Proposed budget: Total budget, 400 € a month");
  await ops.itemResolve(human, cap.id, "done", "Yes");
  expect((await ops.budgetView(w.id)).cap).toMatchObject({ limit: 400, spent: 19 });
  // A category of this company's own is proposed by a name; with the yes it is a budget that holds at once, and
  // an expense said by that name lands in it.
  const fresh = (await call("budget_propose", { budget: "Freelancers", limit: 300, reason: "The shop needs product photos every month; a photographer costs about 250 €." })).json;
  expect(fresh).toMatchObject({ title: "Proposed budget: Freelancers, 300 € a month", proposal: { key: "spend_freelancers_month", armed: true } });
  expect(fresh.body).toContain("category \"freelancers\"");
  expect((await ops.budgetView(w.id)).budgets.map((b) => b.key)).not.toContain("spend_freelancers_month");
  await ops.itemResolve(human, fresh.id, "done", "Yes");
  expect((await ops.budgetView(w.id)).budgets.find((b) => b.key === "spend_freelancers_month")).toMatchObject({ name: "Freelancers", category: "freelancers", limit: 300, armed: true });
  expect((await call("budget_record", { category: "Freelancers", what: "Product photos", amount: 150, status: "approved" })).json.data).toMatchObject({ category: "freelancers", status: "approved" });
  expect((await call("budget_record", { category: "freelancers", what: "More photos", amount: 170, status: "approved" })).text).toMatch(/needs the human's approval/);
  // The safeguard per day is proposed in its own words.
  expect((await call("budget_propose", { budget: "day", limit: 500, reason: "Reorders come in one go." })).json.title).toBe("Proposal: at most 500 € on one day without asking");
  await close();
  // A read-only access records nothing and proposes nothing.
  const ro = await mcpClient({ ...bot, readOnly: true });
  expect(((await ro.client.callTool({ name: "budget_record", arguments: { category: "tools", what: "X", amount: 1 } })) as { isError?: boolean }).isError).toBe(true);
  expect(((await ro.client.callTool({ name: "budget_propose", arguments: { budget: "spend_tools_month", limit: 9, reason: "x" } })) as { isError?: boolean }).isError).toBe(true);
  await ro.close();
});
test("A company from before expenses existed can still enter one: the pots are offered and the kind of object comes with it", async () => {
  const { getDb, schema } = await import("@/db");
  const { and, eq } = await import("drizzle-orm");
  const w = await ops.ensureWorkspace({ id: "u-budget-old", email: "budget-old@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.hire(human, { sells: "Coffee", takes: ["shipping"], systems: [] });
  await (await getDb()).delete(schema.contracts).where(and(eq(schema.contracts.workspaceId, w.id), eq(schema.contracts.name, "expense")));
  expect((await ops.budgetChoices(w.id)).categories.map((p) => p.value)).toEqual(expect.arrayContaining(["tools", "refunds", "reorders", "other"]));
  await ops.ruleSave(human, { key: "spend_tools_month", kind: "value", title: "Tools and subscriptions per month, at most", value: 100 });
  expect((await ops.expenseRecord(human, { category: "tools", what: "Domain", amount: 12 })).data).toMatchObject({ category: "tools", amount: 12 });
  expect((await ops.contractList(w.id)).map((c) => c.name)).toContain("expense");
});

test("The way to Pro: a warning before the limit, the limit itself, the request, and Pro switched on", async () => {
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  const me = { id: "u-pro", email: "pro@b.c" };
  const w = await ops.ensureWorkspace(me, "en");
  const human = { workspaceId: w.id, actor: "human:P", locale: "en" as const };
  const agent = { ...human, actor: "agent:X" };
  const now = async () => (await ops.getWorkspace(w.id))!;
  // On trial Pro can be kept; a trial far from its end says nothing.
  expect(await ops.proOffer(await now(), me.id)).toMatchObject({ requestedAt: null, ending: false });
  expect((await ops.proOffer(await now(), me.id))!.trialUntil).toBeInstanceOf(Date);
  expect(await ops.proOffer(await now(), "someone")).toBeNull();
  await db.update(schema.workspaces).set({ trialUntil: null }).where(eq(schema.workspaces.id, w.id));
  expect((await ops.proOffer(await now(), me.id))!.trialUntil).toBeNull();

  // 80 per cent of the month's objects: one note, and the work goes on.
  await ops.contractAddTemplates(human, ["customer"]);
  const free = (await import("../plans")).PLANS[0];
  const limit = free.objects;
  free.objects = 5;
  try {
    const infos = async () => (await ops.itemList(w.id, "to_human", "open")).filter((i) => i.kind === "info").map((i) => i.title);
    for (const n of [1, 2, 3]) await ops.recordUpsert(human, "customer", `c-${n}`, { name: `N${n}` });
    expect(await infos()).toEqual([]);
    for (const n of [4, 5]) await ops.recordUpsert(human, "customer", `c-${n}`, { name: `N${n}` });
    expect(await infos()).toEqual(["80% of this month's new objects are used"]);
    await expect(ops.recordUpsert(human, "customer", "c-6", { name: "N6" })).rejects.toThrow(/go Pro/);
    expect((await infos()).sort()).toEqual(["80% of this month's new objects are used", "This month's 5 new objects are used up"]);
  } finally {
    free.objects = limit;
  }
  // A system an agent could not connect is told to the human once; the notes carry what Pro is offered for.
  await ops.sourceCreate(agent, "one");
  for (const name of ["two", "three"]) await expect(ops.sourceCreate(agent, name)).rejects.toBeInstanceOf(ops.PlanLimit);
  expect([...(await ops.planNotices(w.id)).values()].sort()).toEqual(["objects", "objects", "sources"]);
  expect(ops.planHasRoom(await ops.planUsage(w.id), "sources")).toBe(false);
  expect(ops.planHasRoom(await ops.planUsage(w.id), "mailboxes")).toBe(true);
  // The storage the mail archive fills says so too.
  const usage = await ops.planUsage(w.id);
  await ops.planStorageWatch(human, { ...usage, storage: { ...usage.storage, used: usage.storage.limit } });
  expect([...(await ops.planNotices(w.id)).values()]).toContain("storage");

  // Only the human asks, and only for a company of their own; asking twice is one request.
  await expect(ops.planRequest(agent, me, "sources")).rejects.toThrow(/founder/);
  await expect(ops.planRequest(human, { id: "someone" }, "sources")).rejects.toThrow(/someone else/);
  const at = await ops.planRequest(human, me, "sources");
  expect(await ops.planRequest(human, me, "history")).toEqual(at);
  const asked = await ops.journalQuery(w.id, { type: "plan.requested" });
  expect(asked).toHaveLength(1);
  expect(asked[0].details).toMatchObject({ plan: "pro", why: "sources" });
  expect((await ops.operatorOverview()).accounts.find((a) => a.id === w.id)!.proRequestedAt).toEqual(at);
  await ops.planSet({ workspaceId: w.id, actor: "operator:x", locale: "en" }, "pro");
  expect((await now()).proRequestedAt).toBeNull();
  expect(await ops.proOffer(await now(), me.id)).toBeNull();
  expect((await ops.itemList(w.id, "to_human", "open")).map((i) => i.title)).toContain("Pro is on");
});

test("The end of a trial is told some days before and on the last day, with what changes; not to who keeps Pro", async () => {
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  const me = { id: "u-trial-end", email: "te@b.c" };
  const w = await ops.ensureWorkspace(me, "de");
  const further = await ops.companyOpen({ ...me, name: "T" }, { name: "Zwei" });
  const until = new Date(Date.now() + 10 * 86400_000);
  for (const id of [w.id, further.id]) await db.update(schema.workspaces).set({ trialUntil: until }).where(eq(schema.workspaces.id, id));
  const notes = async (id: string) => (await ops.itemList(id, "to_human", "open")).filter((i) => i.title.startsWith("Dein Pro-Test"));
  const before = (days: number) => new Date(until.getTime() - days * 86400_000);
  await ops.trialTick(before(5));
  expect(await notes(w.id)).toHaveLength(0);
  await ops.trialTick(before(2));
  await ops.trialTick(before(2));
  expect(await notes(w.id)).toHaveLength(1);
  expect((await notes(w.id))[0].body).toMatch(/2 Firmen bleiben/);
  await ops.trialTick(before(0.5));
  expect(await notes(w.id)).toHaveLength(2);
  expect([...(await ops.planNotices(w.id)).values()]).toEqual(["trial", "trial"]);
  await ops.trialTick(new Date(until.getTime() + 1000));
  expect(await notes(w.id)).toHaveLength(2);
  // With the opener on Pro, neither company loses anything at its end.
  const other = { id: "u-trial-pro", email: "tp@b.c" };
  const own = await ops.ensureWorkspace(other, "de");
  const second = await ops.companyOpen({ ...other, name: "O" }, { name: "Drei" });
  await ops.planSet({ workspaceId: own.id, actor: "system" }, "pro");
  for (const id of [own.id, second.id]) await db.update(schema.workspaces).set({ trialUntil: until }).where(eq(schema.workspaces.id, id));
  await ops.trialTick(before(1.5));
  expect(await notes(own.id)).toHaveLength(0);
  expect(await notes(second.id)).toHaveLength(0);
});
