import { expect, test, vi } from "vitest";
import { mcpClient, toolsOffered } from "../mcp";
import * as ops from "../ops";
import { ws, agent, call, dueAll } from "./setup";

test("Rohdaten -> Contract-Prüfung -> Datensatz, alles im Journal", async () => {
  const raw = await ops.rawIngest({ workspaceId: ws, actor: "source:email" }, "email", { text: "Bitte 2x SKU-1 an Erika Muster, Hauptstr. 1" });

  const b = await call("briefing");
  expect(b.json.mandate).toBe("Betreibe Operations.");
  // It says how many tools it offers, so an AI with an outdated tool directory notices.
  expect(b.json.tools.offered).toBe((await agent.listTools()).tools.length);
  // And which build answers, the same version the server names when an application connects; a local build says "dev".
  expect(b.json.server).toMatchObject({ version: "dev" });
  expect(agent.getServerVersion()?.version).toBe("dev");
  // AI & access counts the same without calling anything: all for a full access, the reading tools of its areas for a narrowed one.
  expect(toolsOffered({ workspaceId: ws, actor: "system" })).toBe(b.json.tools.offered);
  const narrow = toolsOffered({ workspaceId: ws, actor: "system", readOnly: true, scope: { areas: ["books"] } as never });
  expect(narrow).toBeGreaterThan(0);
  expect(narrow).toBeLessThan(b.json.tools.offered);
  expect(b.json.language).toBe("German");
  // It is small and lists the parts to fetch; what waits is counted here and listed in the part "data".
  expect(b.json.waitingRawItems).toBe(1);
  expect(b.json.parts.data.size).toBeGreaterThan(0);
  expect(b.json.skills).toBeUndefined();
  expect((await call("briefing", { part: "data" })).json).toMatchObject({ part: "data", pendingRawItems: 1 });
  expect((await call("briefing", { part: "all" })).json.pendingRawItems).toBe(1);

  const bad = await call("record_save", { contract: "order", key: "email:1", data: { source: "email", lines: [] }, raw_item_id: raw.id });
  expect(bad.isError).toBe(true);
  expect(bad.text).toContain("does not satisfy contract");
  expect((await ops.rawGet(ws, raw.id)).status).toBe("pending");

  const data = { source: "email", status: "open", customer: { name: "Erika Muster" }, shippingAddress: "Hauptstr. 1", lines: [{ sku: "SKU-1", quantity: 2 }] };
  expect((await call("record_save", { contract: "order", key: "email:1", data, raw_item_id: raw.id })).isError).toBe(false);
  expect((await ops.rawGet(ws, raw.id)).status).toBe("processed");

  expect((await call("record_query", { contract: "order", filter: { status: "open" } })).json).toHaveLength(1);
  expect((await call("record_query", { contract: "order", filter: { status: "shipped" } })).json).toHaveLength(0);

  const journal = await call("journal_search", { query: "email:1" });
  expect(journal.json.entries[0].actor).toBe("agent:Grok");
  expect(journal.json.entries[0].summary).toBe('order "email:1" gespeichert');
  // A page at a time: the next page starts after the last entry of this one, and nothing comes twice.
  const first = (await call("journal_search", { limit: 2 })).json;
  expect(first.entries).toHaveLength(2);
  const next = (await call("journal_search", { limit: 2, cursor: first.nextCursor })).json;
  expect(next.entries[0].id).toBeLessThan(first.entries[1].id);
});
test("KPI-Verlauf, Postfach und Brain", async () => {
  expect((await call("kpi_record", { key: "gibt_es_nicht", value: 1 })).isError).toBe(true);
  await call("kpi_add", { keys: ["open_orders"] });
  await call("kpi_record", { key: "open_orders", value: 5, at: "2026-11-01T08:00:00Z" });
  await call("kpi_record", { key: "open_orders", value: 3 });
  const kpi = (await ops.kpiOverview(ws)).find((k) => k.key === "open_orders")!;
  expect(kpi.history.map((h) => h.value)).toEqual([5, 3]);

  const ask = await call("desk_ask", { kind: "request", title: "Shopify-Zugang einrichten" });
  await ops.itemResolve({ workspaceId: ws, actor: "human:Test" }, ask.json.id, "done", "Webhook ist eingerichtet");
  const answered = await call("desk_list", { direction: "to_human", status: "done" });
  expect(answered.json.items[0].response).toBe("Webhook ist eingerichtet");
  // A question the agent goes on without meanwhile is marked as one that can wait; others are not.
  expect(ask.json.canWait).toBe(false);
  const later = await call("desk_ask", { kind: "approval", title: "Ton der Newsletter", can_wait: true });
  expect(later.json.canWait).toBe(true);
  expect((await ops.journalQuery(ws, { refs: [{ kind: "item", key: later.json.id }], limit: 1 }))[0].details).toMatchObject({ canWait: true });
  await ops.itemResolve({ workspaceId: ws, actor: "human:Test" }, later.json.id, "done", "passt");

  const form = await call("desk_ask", {
    kind: "request",
    title: "Meldebestand festlegen",
    fields: [
      { name: "reorder_point", label: "Meldebestand", type: "number", required: true },
      { name: "supplier", label: "Lieferant", type: "choice", options: ["Nord GmbH", "Süd AG"] },
      { name: "auto", label: "Automatisch nachbestellen", type: "boolean" },
    ],
  });
  const human = { workspaceId: ws, actor: "human:Test" };
  await expect(ops.itemResolve(human, form.json.id, "done", "", { reorder_point: "" })).rejects.toThrow("Meldebestand");
  await ops.itemResolve(human, form.json.id, "done", "", { reorder_point: "12,5", supplier: "Nord GmbH", auto: "on" });
  const filled = (await call("desk_list", { direction: "to_human", status: "done" })).json.items.find((i: { id: string }) => i.id === form.json.id);
  expect(filled.answers).toEqual({ reorder_point: 12.5, supplier: "Nord GmbH", auto: true });

  // The desk is listed whole and short, in the order to work it off, never cut silently; one item comes whole by its id.
  const many: string[] = [];
  for (let n = 0; n < 25; n++) many.push((await call("desk_ask", { kind: "request", title: `Frage ${n}`, body: `Langer Text ${n} `.repeat(200), can_wait: n === 0 })).json.id);
  const desk = (await call("desk_list", { direction: "to_human", status: "open" })).json;
  expect(desk._cut).toBeUndefined();
  expect(desk.total).toBe(25);
  expect(desk.items).toHaveLength(25);
  expect(desk.nextCursor).toBeUndefined();
  expect(desk.items.map((i: { id: string }) => i.id)).toEqual([...many.slice(1), many[0]]); // oldest first, what can wait last
  expect(desk.items[0].body.length).toBeLessThan(400);
  const whole = (await call("desk_list", { direction: "to_human", id: many[3] })).json;
  expect(whole.body).toBe(`Langer Text 3 `.repeat(200));
  expect((await call("desk_list", { direction: "to_agent", id: many[3] })).text).toMatch(/No item/);
  const page = (await call("desk_list", { direction: "to_human", status: "open", limit: 10 })).json;
  expect(page).toMatchObject({ total: 25, nextCursor: expect.any(String) });
  expect((await call("desk_list", { direction: "to_human", status: "open", cursor: page.nextCursor, limit: 20 })).json.items).toHaveLength(15);
  for (const id of many) await ops.itemResolve(human, id, "done", "ok");

  await call("knowledge_write", { title: "Retouren", body: "Retouren binnen 14 Tagen annehmen." });
  expect((await call("knowledge_search", { query: "14 Tagen" })).json).toHaveLength(1);
});
test("KPI library: add, remove keeps history, custom", async () => {
  const human = { workspaceId: ws, actor: "human:Test", locale: "de" as const };
  expect((await call("kpi_templates")).json.length).toBeGreaterThan(15);
  await call("kpi_add", { keys: ["return_rate"] });
  await call("kpi_record", { key: "return_rate", value: 4.2 });
  await ops.kpiSetActive(human, "return_rate", false);
  expect((await ops.kpiOverview(ws)).some((k) => k.key === "return_rate")).toBe(false);
  await ops.kpiAddTemplates(human, ["return_rate"]);
  const back = (await ops.kpiOverview(ws)).find((k) => k.key === "return_rate")!;
  expect(back.name).toBe("Retourenquote");
  expect(back.history.map((h) => h.value)).toEqual([4.2]);
  await call("kpi_define", { key: "c_nps", name: "NPS", direction: "up", target: 50 });
  expect((await call("kpi_overview", { key: "c_nps" })).json[0].target).toBe(50);
  // A count out of a fixed total reads "3 / 15", whichever way the AI wrote it.
  await call("kpi_define", { key: "c_named", name: "Named in answers", unit: "von 15" });
  expect((await call("kpi_overview", { key: "c_named" })).json[0].unit).toBe("/ 15");
  // An old measurement says when it was measured, so the feed does not show it as today's.
  await call("kpi_record", { key: "c_named", value: 3, at: new Date(Date.now() - 10 * 86400_000).toISOString() });
  const [old] = await ops.journalQuery(ws, { type: "kpi.recorded", refs: [{ kind: "kpi", key: "c_named" }], limit: 1 });
  expect(old.summary).toMatch(/^(Figure|Kennzahl) Named in answers: 3 \/ 15 \((measured \d{4}-\d{2}-\d{2}|gemessen am \d{2}\.\d{2}\.\d{4})\)$/);
});
test("Who carries a routine: a time nobody could run waits for an AI, and is said at once instead of missed", async () => {
  const w = await ops.ensureWorkspace({ id: "u-carriers", email: "carriers@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(human, "We sell tea.");
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const { zonedToUtc } = await import("../schedule");
  const db = await getDb();
  const tz = (await ops.getWorkspace(w.id)).timezone;
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).split("-").map(Number);
  const noon = zonedToUtc(y, m, d, 12, 5, tz);
  // A routine set up three days ago, when no AI was ever connected: nobody carries it.
  const morning = await ops.scheduleSave(human, { title: "Morning report", recurrence: { freq: "daily", time: "08:00" } });
  await db.update(schema.schedules).set({ createdAt: new Date(noon.getTime() - 3 * 86400_000) }).where(eq(schema.schedules.id, morning.id));
  let carriers = await ops.routineCarriers(w.id);
  expect(carriers.byEntry.get(morning.id)).toBe("nobody");
  expect(carriers.unstaffed).toMatchObject({ count: 1, titles: ["Morning report"], cofounderCame: false });
  // Its time is not missed but waiting, and the founder's quiet line of silent routines leaves it out: the desk says it apart.
  let pulse = await ops.companyPulse(w.id, noon);
  expect(pulse.today.find((o) => o.title === "Morning report")?.state).toBe("waiting");
  expect(pulse.totals).toMatchObject({ missed: 0, waiting: 1 });
  expect(pulse.unstaffed.count).toBe(1);
  expect((await ops.routinesSilent(w.id, noon)).titles).not.toContain("Morning report");
  // The operator sees the company with routines and no AI, by count only.
  const listed = (await ops.operatorOverview()).accounts.find((a) => a.id === w.id);
  if (listed?.access === "active") expect(listed.unstaffed).toBe(1);
  // A team member with an access of its own that never came: its routine has nobody, even once the co-founder's AI came.
  const writer = await ops.roleSave(human, { name: "Writer", skillKeys: [] });
  const post = await ops.scheduleSave(human, { title: "Write the post", recurrence: { freq: "daily", time: "09:00" }, roleKey: writer.key });
  const writerToken = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Writer AI")))!;
  await db.update(schema.agentTokens).set({ roleKey: writer.key, lastUsedAt: null }).where(eq(schema.agentTokens.id, writerToken.accessId!));
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  await db.update(schema.agentTokens).set({ lastUsedAt: new Date(noon.getTime() - 3600_000) }).where(eq(schema.agentTokens.id, grok.accessId!));
  carriers = await ops.routineCarriers(w.id);
  expect(carriers.byEntry.get(morning.id)).toBe("cofounder");
  expect(carriers.byEntry.get(post.id)).toBe("nobody");
  expect(carriers.unstaffed).toMatchObject({ count: 1, titles: ["Write the post"], cofounderCame: true });
  // Once the co-founder's AI came, a time it left is missed: the AI's to catch up on.
  pulse = await ops.companyPulse(w.id, noon);
  expect(pulse.today.find((o) => o.title === "Morning report")?.state).toBe("missed");
  // Who carried it and why it was missed: Grok called at eleven, after the time, and nothing wakes it, so it was here and left it.
  expect(pulse.today.find((o) => o.title === "Morning report")).toMatchObject({ who: { carrier: "cofounder", member: null, ai: "Grok" }, missed: { why: "here", woken: false, fix: "catch_up", elsewhere: null } });
  // A routine of this office, and Grok not here since its time while nothing wakes it: waking is the remedy.
  const early = await ops.scheduleSave(human, { title: "Night check", recurrence: { freq: "daily", time: "09:30" } });
  await db.update(schema.agentTokens).set({ lastUsedAt: new Date(noon.getTime() - 4 * 3600_000) }).where(eq(schema.agentTokens.id, grok.accessId!));
  await db.update(schema.schedules).set({ createdAt: new Date(noon.getTime() - 3 * 86400_000) }).where(eq(schema.schedules.id, early.id));
  expect((await ops.companyPulse(w.id, noon)).today.find((o) => o.title === "Night check")?.missed).toMatchObject({ why: "away", elsewhere: null, fix: "wake" });
  await db.update(schema.schedules).set({ active: false }).where(eq(schema.schedules.id, early.id));
  await db.update(schema.agentTokens).set({ lastUsedAt: new Date(noon.getTime() - 3600_000) }).where(eq(schema.agentTokens.id, grok.accessId!));
  // The member's own AI comes: it carries its routine. A member worked by hand is carried by the person.
  await db.update(schema.agentTokens).set({ lastUsedAt: new Date(noon.getTime() - 60_000) }).where(eq(schema.agentTokens.id, writerToken.accessId!));
  const clerk = await ops.roleSave(human, { name: "Clerk", skillKeys: [], way: "by_hand", thinker: "ChatGPT" });
  const filing = await ops.scheduleSave(human, { title: "File the receipts", recurrence: { freq: "weekly", weekdays: [1], time: "10:00" }, roleKey: clerk.key });
  carriers = await ops.routineCarriers(w.id);
  expect(carriers.byEntry.get(post.id)).toBe("member");
  expect(carriers.byEntry.get(filing.id)).toBe("by_hand");
  expect(carriers.unstaffed.count).toBe(0);
});
test("Pulse: the company's day to watch, read off the timetable, its runs and the journal", async () => {
  const w = await ops.ensureWorkspace({ id: "u-company-pulse", email: "company-pulse@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agent = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const { zonedToUtc } = await import("../schedule");
  const db = await getDb();
  const tz = (await ops.getWorkspace(w.id)).timezone;
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).split("-").map(Number);
  const at = (hh: number, mm = 0, days = 0) => new Date(zonedToUtc(y, m, d, hh, mm, tz).getTime() + days * 86400_000);
  const noon = at(12, 5);
  // What is written now must lie after the run going on since 11:30: before noon the clock is set to 11:55.
  const set = Date.now() < noon.getTime();
  if (set) vi.useFakeTimers({ toFake: ["Date"], now: noon.getTime() - 10 * 60_000 });
  const tick = () => { if (set) vi.setSystemTime(Date.now() + 1000); };
  try {
    const entry = async (title: string, time: string) => {
      const e = await ops.scheduleSave(agent, { title, instructions: "Do it.", recurrence: { freq: "daily", time } });
      await db.update(schema.schedules).set({ createdAt: new Date(noon.getTime() - 10 * 86400_000) }).where(eq(schema.schedules.id, e.id));
      return e;
    };
    const morning = await entry("Read the forum", "06:00");
    const early = await entry("Watch competitors", "08:00");
    const midday = await entry("Answer reviews", "11:30");
    const evening = await entry("Answer mail", "18:00");

    // Yesterday's run and today's, each with its steps; the saving of a single object is not a step.
    const before = await ops.runStart(agent, morning.id, at(6, 0, -1));
    await ops.runFinish(agent, before.runId, "done", "Two questions answered.", { notable: "none" });
    tick();
    const run = await ops.runStart(agent, morning.id, at(6));
    await ops.journalWrite(agent, "action", "Forum read: 3 new questions", {}, { type: "forum.read" });
    await ops.journalWrite(agent, "action", "Order saved", {}, { type: "order.saved" });
    await ops.runFinish(agent, run.runId, "done", "Three questions answered.", { notable: "A club asks for a discount" });
    tick();
    // One run going on now, and the AI called a minute ago.
    const going = await ops.runStart(agent, midday.id, at(11, 30));
    await ops.journalWrite(agent, "action", "Review answered", {}, { type: "review.answered" });
    await db.update(schema.agentTokens).set({ lastUsedAt: new Date(noon.getTime() - 60_000), lastTool: "desk_list" }).where(eq(schema.agentTokens.workspaceId, w.id));

    const p = await ops.companyPulse(w.id, noon);
    expect(p.activity).toBe("working");
    expect(p.live).toMatchObject({ title: "Answer reviews", runId: going.runId, tool: "desk_list" });
    expect(p.live!.steps.map((s) => s.summary)).toContain("Review answered");
    expect(p.live!.steps.map((s) => s.summary)).not.toContain("Forum read: 3 new questions");
    const state = Object.fromEntries(p.today.map((o) => [o.title, o.state]));
    expect(state).toMatchObject({ "Read the forum": "done", "Watch competitors": "missed", "Answer reviews": "running", "Answer mail": "planned" });
    expect(p.today.find((o) => o.title === "Read the forum")).toMatchObject({ runId: run.runId, summary: "Three questions answered.", notable: "A club asks for a discount" });
    expect(p.next).toMatchObject({ title: "Answer mail" });
    expect(p.next!.at.getTime()).toBe(at(18).getTime());
    expect(p.totals).toMatchObject({ done: 1, coming: 1, missed: 1 });
    expect(p.totals.steps).toBeGreaterThanOrEqual(2);
    expect(p.week).toHaveLength(ops.PULSE.weekDays);
    expect(p.last).toMatchObject({ runId: run.runId, title: "Read the forum" });
    void early; void evening;

    // Quiet again: no steps to show, only when it comes next and what came out last.
    await db.update(schema.agentTokens).set({ lastUsedAt: new Date(noon.getTime() - 3 * 3600_000) }).where(eq(schema.agentTokens.workspaceId, w.id));
    expect((await ops.companyPulse(w.id, noon)).live).toBeNull();

    // Its time came and nothing started yet: still planned and still to come, but due; once started, running.
    const six = new Date(at(18).getTime() + 2 * 60_000);
    const waitingStart = await ops.companyPulse(w.id, six);
    expect(waitingStart.today.find((o) => o.title === "Answer mail")).toMatchObject({ state: "planned", due: true });
    expect(waitingStart.totals).toMatchObject({ due: 1 });
    expect(p.today.find((o) => o.title === "Answer mail")?.due).toBe(false);

    // One run to watch again: its steps, the plumbing counted but not shown, and the run before to compare.
    const again = (await ops.companyPulseRun(w.id, run.runId))!;
    expect(again).toMatchObject({ title: "Read the forum", status: "done", summary: "Three questions answered.", notable: "A club asks for a discount" });
    expect(again.steps.map((s) => s.summary)).toEqual(expect.arrayContaining(["Forum read: 3 new questions"]));
    expect(again.steps.map((s) => s.summary)).not.toContain("Order saved");
    expect(again.entries).toBeGreaterThan(again.steps.length);
    expect(again.before.map((b) => b.summary)).toEqual(["Two questions answered."]);
    // Another company's run, or no run at all, is not found.
    const other = await ops.ensureWorkspace({ id: "u-company-pulse-other", email: "company-pulse-other@shop.example" }, "en");
    expect(await ops.companyPulseRun(other.id, run.runId)).toBeNull();
    expect(await ops.companyPulseRun(w.id, "not-an-id")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
test("A routine in another AI whose wording does not report here: found, handed to the AI with the line to add, and said in the pulse", async () => {
  const w = await ops.ensureWorkspace({ id: "u-report-step", email: "report-step@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(human, "We sell tea.");
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const { zonedToUtc } = await import("../schedule");
  const db = await getDb();
  const tz = (await ops.getWorkspace(w.id)).timezone;
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).split("-").map(Number);
  const noon = zonedToUtc(y, m, d, 12, 5, tz);
  const writer = await ops.roleSave(human, { name: "Writer", skillKeys: [] });
  const made = async (title: string, instructions: string, runsIn: string | undefined) => {
    const e = await ops.scheduleSave(grok, { title, instructions, recurrence: { freq: "daily", time: "09:00" }, roleKey: writer.key, ...(runsIn ? { runsIn } : {}) });
    await db.update(schema.schedules).set({ createdAt: new Date(noon.getTime() - 3 * 86400_000) }).where(eq(schema.schedules.id, e.id));
    return e;
  };
  const silent = await made("Post the short", "Post today's short. Tell Arvid in the chat.", "Grok, routine Post the short");
  const vague = await made("Count followers", "Count the followers and report them in work_report under kpis.", "Grok, routine Count followers");
  const good = await made("Answer comments", "Answer the comments.", "Grok, routine Answer comments");
  await ops.scheduleSave(grok, { id: good.id, title: good.title, instructions: `Answer the comments. Last step: work_report with routine_id "${good.id}".`, recurrence: good.recurrence, roleKey: writer.key, runsIn: "Grok, routine Answer comments" });
  const here = await made("Write the newsletter", "Write it.", undefined);
  expect(ops.routineReportStep("Post it.", silent.id)).toBe("missing");
  expect(ops.routineReportStep("Report with work_report.", silent.id)).toBe("no_id");
  expect(ops.routineReportStep(`work_report routine_id ${silent.id}`, silent.id)).toBe("ok");
  expect(ops.routineReportStep("Prompt missing: could not be read.", silent.id)).toBe("unknown");
  // Only the routines elsewhere that do not report here, each with the line to append there, naming the member and its id.
  const found = await ops.routinesWithoutReport(w.id);
  expect(found.map((r) => [r.title, r.step])).toEqual([["Post the short", "missing"], ["Count followers", "no_id"]]);
  expect(found[0].addLine).toContain(`routine_id "${silent.id}"`);
  expect(found[0].addLine).toContain('agent "Writer"');
  expect(await ops.routinesWithoutReport(w.id, "someone_else")).toEqual([]);
  // The co-founder's briefing hands them over whole, in the small briefing, as work to do now.
  const brief = await ops.briefing(w.id, undefined, grok.accessId) as Record<string, unknown>;
  expect(brief.routinesWithoutReport).toMatchObject({ do: ops.REPORT_STEP_DO, routines: [{ routine_id: silent.id }, { routine_id: vague.id }] });
  const { briefingCut } = await import("../briefing-parts");
  expect(briefingCut(brief).routinesWithoutReport).toBeDefined();
  // However much else the briefing holds, the list and what to do go whole; the rest is cut around them.
  const { fitAnswer } = await import("../paging");
  const crowded = { ...briefingCut(brief), hardRules: { rules: Array.from({ length: 80 }, (_, i) => `Rule ${i} `.repeat(30)) } };
  const { FIT } = await import("../mcp");
  const fitted = fitAnswer(crowded, 14_000, FIT.briefing) as Record<string, unknown>;
  expect(fitted._cut).toBeDefined();
  expect(fitted.routinesWithoutReport).toEqual(JSON.parse(JSON.stringify(brief.routinesWithoutReport)));
  // A check of the mirror says it at once, with the line, while the AI has the routine open there.
  const checked = await ops.mirrorCheck(grok, { livesIn: "Grok", items: [
    { kind: "routine", name: "Post the short", text: "Post today's short. Tell Arvid in the chat.", target: { kind: "schedule", key: silent.id } },
    { kind: "routine", name: "Answer comments", text: `Answer the comments. Last step: work_report with routine_id "${good.id}".`, target: { kind: "schedule", key: good.id } },
    { kind: "routine", name: "Write the newsletter", text: "Write it.", target: { kind: "schedule", key: here.id } },
  ] });
  expect(checked.reportStepMissing).toEqual([{ name: "Post the short", routine_id: silent.id, step: "missing", addLine: found[0].addLine }]);
  expect(checked.next[0]).toMatch(/reportStepMissing/);
  // The pulse says why it was missed: the report step is missing there, and the AI adds it; the founder has nothing to do.
  await db.update(schema.agentTokens).set({ lastUsedAt: new Date(noon.getTime() - 60_000) }).where(eq(schema.agentTokens.id, grok.accessId!));
  const p = await ops.companyPulse(w.id, noon);
  expect(p.today.find((o) => o.title === "Post the short")).toMatchObject({ state: "missed", who: { member: "Writer", ai: "Grok" }, missed: { why: "no_step", elsewhere: "Grok", fix: "add_step" } });
  expect(p.today.find((o) => o.title === "Answer comments")?.missed).toMatchObject({ why: "here", fix: "report" });
  expect(p.today.find((o) => o.title === "Write the newsletter")?.missed).toMatchObject({ why: "here", fix: "catch_up" });
  // Once the wording there carries the line (put in by the sync), the routine leaves the list by itself.
  await ops.scheduleSave(grok, { id: silent.id, title: silent.title, instructions: `Post today's short. ${found[0].addLine}`, recurrence: silent.recurrence, roleKey: writer.key, runsIn: "Grok, routine Post the short" });
  expect((await ops.routinesWithoutReport(w.id)).map((r) => r.title)).toEqual(["Count followers"]);
  // The operator's diagnosis says the same, per access and per entry, for a company it may read only.
  await expect(ops.operatorDebugRoutines(w.id, ["someone@else.c"])).rejects.toThrow(/own companies/);
  const diag = await ops.operatorDebugRoutines(w.id, ["report-step@shop.example"], noon);
  expect(diag).toContain("report step ok 2, without routine_id 1, missing 0");
  expect(diag).toContain("Grok write · last call");
  expect(diag).toContain("Count followers");
  expect(diag).not.toContain("Count the followers");
});

test("Timetable: every run ends with a report, unfinished runs stay, and reports come back to learn from", async () => {
  const w = await ops.ensureWorkspace({ id: "u-run-reports", email: "runs@shop.example" }, "en");
  const agent = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const plan = await ops.scheduleSave(agent, { title: "Check late orders", agent: "Ops", instructions: "Report what is late.", recurrence: { freq: "daily", time: "06:00" } });
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  await db.update(schema.schedules).set({ createdAt: new Date(Date.now() - 10 * 86400_000) }).where(eq(schema.schedules.id, plan.id));
  const due = (await ops.scheduleDue(w.id)).dueNow.filter((d) => d.scheduleId === plan.id).sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  expect(due.length).toBeGreaterThanOrEqual(2);

  // The first run: no report means no end. "none" is an answer, and it is kept as nothing notable.
  const first = await ops.runStart(agent, plan.id, due[0].dueAt);
  expect(first.lastReports).toEqual([]);
  await expect(ops.runFinish(agent, first.runId, "done", "Checked all.", { notable: "" })).rejects.toThrow(/notable is required/);
  await expect(ops.runFinish(agent, first.runId, "done", "ok", { notable: "none" })).rejects.toThrow(/summary is required/);
  await expect(ops.runFinish(agent, first.runId, "done", "Checked 14 orders.", { notable: "none", figures: { checked: Number.NaN } })).rejects.toThrow(/figures/);
  const done = await ops.runFinish(agent, first.runId, "done", "Checked 14 orders, 2 late.", { notable: "Carrier X late twice", figures: { checked: 14, late: 2 }, deviation: "Did not mail the customers: no mailbox." });
  expect(done).toMatchObject({ notable: "Carrier X late twice", figures: { checked: 14, late: 2 }, deviation: "Did not mail the customers: no mailbox." });
  const [finished] = await ops.journalQuery(w.id, { type: "schedule.done", limit: 1 });
  expect(finished.details).toMatchObject({ notable: "Carrier X late twice", figures: { checked: 14, late: 2 } });

  // A run of an entry of its own has no figures from the library: the agent names them itself.
  expect(first.report).toMatchObject({ figures: [], note: expect.stringMatching(/same names/) });

  // The next run of the same entry gets what the one before found.
  const second = await ops.runStart(agent, plan.id, due[1].dueAt);
  expect(second.lastReports[0]).toMatchObject({ status: "done", notable: "Carrier X late twice", deviation: "Did not mail the customers: no mailbox." });

  // Started and left without a report: after a while it is unfinished, stays in front of the agent and is counted.
  await db.update(schema.scheduleRuns).set({ startedAt: new Date(Date.now() - 20 * 86400_000) }).where(eq(schema.scheduleRuns.id, second.runId));
  const now = await ops.scheduleDue(w.id);
  expect(now.unfinished.map((u) => u.runId)).toEqual([second.runId]);
  expect(now.dueNow.some((d) => d.runId === second.runId)).toBe(false);
  const brief = (await ops.briefing(w.id)) as { experience?: { runReports: Awaited<ReturnType<typeof ops.experience>>["runReports"] } };
  expect(brief.experience!.runReports.unfinished.map((u) => u.runId)).toEqual([second.runId]);
  expect(brief.experience!.runReports.notable[0]).toMatchObject({ planned: "Check late orders", notable: "Carrier X late twice" });
  expect(brief.experience!.runReports.deviations).toHaveLength(1);
  expect((await ops.runGet(w.id, second.runId)).unfinished).toBe(true);

  // Reporting it closes it, as failed, and the failure is counted per entry.
  await ops.runFinish(agent, second.runId, "failed", "Stopped halfway: the shop did not answer.", { notable: "none" });
  expect((await ops.runGet(w.id, second.runId)).run.notable).toBeNull();
  expect((await ops.scheduleDue(w.id)).unfinished).toEqual([]);
  expect((await ops.experience(w.id)).runReports.failedOrSkipped).toEqual([{ planned: "Check late orders", failed: 1, skipped: 0 }]);
});
test("Every scheduled skill of the library names the figures its runs report, and a run is handed them", async () => {
  const { SKILL_TEMPLATES } = await import("../skill-templates");
  const scheduled = SKILL_TEMPLATES.filter((t) => t.trigger.kind === "schedule");
  expect(scheduled.filter((t) => !t.report?.length).map((t) => t.key)).toEqual([]);
  for (const t of scheduled) expect(t.report!.every((f) => /^[a-z][a-z0-9_]*$/.test(f))).toBe(true);
  const w = await ops.ensureWorkspace({ id: "u-run-figures", email: "figures@shop.example" }, "en");
  const agent = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.skillAddTemplates(agent, ["chase_stuck_orders"]);
  const plan = await ops.scheduleSave(agent, { title: "Stuck orders", skillKey: "chase_stuck_orders", recurrence: { freq: "daily", time: "00:01" } });
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  await (await getDb()).update(schema.schedules).set({ createdAt: new Date(Date.now() - 86400_000) }).where(eq(schema.schedules.id, plan.id));
  const [due] = (await ops.scheduleDue(w.id)).dueNow.filter((d) => d.scheduleId === plan.id);
  const run = await ops.runStart(agent, plan.id, due.dueAt);
  expect(run.report.figures).toEqual(SKILL_TEMPLATES.find((t) => t.key === "chase_stuck_orders")!.report);
});
test("Timetable: plan, due, start, report with journal trail", async () => {
  const now = new Date();
  const hhmm = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" }).format(new Date(now.getTime() - 60000));
  const plan = await call("timetable_save", { title: "Offene Aufträge prüfen", agent: "Versand-Agent", instructions: "Alles älter als 48 h melden.", recurrence: { freq: "daily", time: hhmm } });
  // Made yesterday: a time is due only after the entry was made.
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  await (await getDb()).update(schema.schedules).set({ createdAt: new Date(now.getTime() - 86400_000) }).where(eq(schema.schedules.id, plan.json.id));
  expect((await call("timetable_save", { title: "x", recurrence: { freq: "weekly", time: "07:00" } })).isError).toBe(true);
  // The list comes a page at a time, with long instructions cut unless asked for whole.
  const long = await call("timetable_save", { title: "Lang", instructions: "x".repeat(900), recurrence: { freq: "daily", time: "23:59" } });
  const listed = (await call("timetable_list", { limit: 50 })).json;
  expect(listed.entries.find((e: { id: string }) => e.id === long.json.id).instructions).toContain("full: true");
  expect((await call("timetable_list", { full: true })).json.entries.find((e: { id: string }) => e.id === long.json.id).instructions).toHaveLength(900);
  expect((await call("timetable_list", { limit: 1 })).json).toMatchObject({ entries: [expect.anything()], nextCursor: expect.any(String) });
  await ops.scheduleSetActive({ workspaceId: ws, actor: "human:Test" }, long.json.id, false);

  const due = await dueAll();
  const item = due.json.dueNow.find((d: { scheduleId: string }) => d.scheduleId === plan.json.id);
  expect(item).toBeTruthy();
  expect((await call("briefing")).json.dueNow.dueNow.length).toBeGreaterThan(0);
  expect((await call("timetable_start", { schedule_id: plan.json.id, due_at: "2020-01-01T00:00:00Z" })).isError).toBe(true);

  const run = await call("timetable_start", { schedule_id: plan.json.id, due_at: item.dueAt });
  expect((await call("timetable_start", { schedule_id: plan.json.id, due_at: item.dueAt })).isError).toBe(true);
  await call("journal_write", { kind: "observation", summary: "2 Aufträge älter als 48 h" });
  // A run ends only with a report: what was out of the ordinary must be answered.
  expect((await call("timetable_finish", { run_id: run.json.runId, status: "done", summary: "14 geprüft." })).isError).toBe(true);
  await call("timetable_finish", { run_id: run.json.runId, status: "done", summary: "14 geprüft.", notable: "2 Aufträge hängen" });
  expect((await call("timetable_finish", { run_id: run.json.runId, status: "done", summary: "nochmal gemeldet", notable: "none" })).isError).toBe(true);
  await call("journal_write", { kind: "observation", summary: "gehört nicht mehr zum Lauf" });

  const detail = await ops.runGet(ws, run.json.runId);
  expect(detail.run.notable).toBe("2 Aufträge hängen");
  expect(detail.entries.map((e) => e.summary)).toEqual(["Begonnen: Offene Aufträge prüfen", "2 Aufträge älter als 48 h", "Erledigt: Offene Aufträge prüfen. 14 geprüft."]);
  expect((await dueAll()).json.dueNow.some((d: { scheduleId: string }) => d.scheduleId === plan.json.id)).toBe(false);

  const week = await ops.scheduleOccurrences(ws, new Date(now.getTime() - 86400000), new Date(now.getTime() + 86400000));
  expect(week.filter((o) => o.run?.status === "done")).toHaveLength(1);
  await ops.scheduleSetActive({ workspaceId: ws, actor: "human:Test" }, plan.json.id, false);
  const paused = await ops.scheduleOccurrences(ws, new Date(now.getTime() - 86400000), new Date(now.getTime() + 86400000));
  expect(paused).toHaveLength(1); // only the reported run remains visible
  // The calendar can ask where a paused entry would run from now on; none of it becomes due.
  const shown = await ops.scheduleOccurrences(ws, new Date(now.getTime() - 86400000), new Date(now.getTime() + 2 * 86400000), { paused: true });
  expect(shown.filter((o) => o.paused).length).toBeGreaterThan(0);
  expect(shown.filter((o) => o.paused).every((o) => o.dueAt > now && !o.run)).toBe(true);
  expect(shown.filter((o) => o.run)).toHaveLength(1);
  expect((await dueAll()).json.upcoming.some((d: { scheduleId: string }) => d.scheduleId === plan.json.id)).toBe(false);
});
test("Flight recorder: keys from the contract, trace of one thing, query by key, type and time", async () => {
  // The order saved from the email in the first test was indexed under its own key, its article, its customer and its source.
  const trace = (await call("journal_trace", { kind: "order", key: "email:1" })).json;
  // The story starts where it really started: with the delivery the order was made from.
  expect(trace.map((e: { type: string }) => e.type)).toEqual(["source.received", "order.saved"]);
  expect(trace[0]).not.toHaveProperty("original");
  const whole = (await call("journal_trace", { kind: "order", key: "email:1", with_original: true })).json;
  expect(whole[0].original).toMatchObject({ source: "email", payload: { text: "Bitte 2x SKU-1 an Erika Muster, Hauptstr. 1" } });
  expect(whole[1]).not.toHaveProperty("original");
  trace.shift();
  expect(trace[0].refs).toEqual(expect.arrayContaining([{ kind: "order", key: "email:1" }, { kind: "sku", key: "SKU-1" }, { kind: "customer", key: "Erika Muster" }]));
  const rawRef = trace[0].refs.find((r: { kind: string }) => r.kind === "raw");
  const origin = (await call("journal_trace", { kind: "raw", key: rawRef.key })).json;
  expect(origin.map((e: { type: string }) => e.type)).toEqual(["source.received", "order.saved"]); // how it came in, then what became of it

  // Every arrival is a source in the journal, findable by where it came from, with its original untouched.
  const bySource = await ops.journalQuery(ws, { type: "source.received", refs: [{ kind: "source", key: "email" }] });
  expect(bySource).toHaveLength(1);
  const [kept] = await ops.rawByIds(ws, [rawRef.key]);
  expect(kept.payload).toEqual({ text: "Bitte 2x SKU-1 an Erika Muster, Hauptstr. 1" });
  expect(await ops.rawByIds((await ops.ensureWorkspace({ id: "u2" })).id, [rawRef.key])).toEqual([]);

  // The agent records a movement and a decision about the same article and order.
  await call("journal_write", { kind: "action", type: "stock.moved", summary: "2x SKU-1 aus Lager A entnommen", details: { quantity: -2 }, refs: [{ kind: "sku", key: " SKU-1 " }, { kind: "order", key: "email:1" }] });
  await call("journal_write", { kind: "decision", type: "order.committed", summary: "Auftrag zugesagt für Freitag", refs: [{ kind: "order", key: "email:1" }] });
  await call("journal_write", { kind: "action", type: "stock.moved", summary: "5x SKU-2 eingelagert", refs: [{ kind: "sku", key: "SKU-2" }] });

  const bySku = (await call("journal_query", { refs: [{ kind: "sku", key: "SKU-1" }] })).json.entries;
  expect(bySku.map((e: { type: string }) => e.type)).toEqual(["stock.moved", "order.saved"]); // newest first, SKU-2 not included
  const both = (await call("journal_query", { refs: [{ kind: "order", key: "email:1" }, { kind: "sku", key: "SKU-1" }], type: "stock.*" })).json.entries;
  expect(both).toHaveLength(1);
  expect((await call("journal_query", { type: "stock.moved" })).json.entries).toHaveLength(2);
  // A page at a time: nextCursor fetches the older ones, none are left out or repeated.
  const first = (await call("journal_query", { limit: 1 })).json;
  expect(first.entries).toHaveLength(1);
  const second = (await call("journal_query", { limit: 1, cursor: first.nextCursor })).json;
  expect(second.entries[0].id).toBeLessThan(first.entries[0].id);
  expect((await call("journal_query", { type: "order.*" })).json.entries.map((e: { type: string }) => e.type)).toEqual(["order.committed", "order.saved"]);
  expect((await call("journal_query", { refs: [{ kind: "sku", key: "SKU-1" }], to: "2020-01-01T00:00:00Z" })).json.entries).toHaveLength(0);
  expect((await call("journal_query", { refs: [{ kind: "sku", key: "SKU-1" }], from: new Date(Date.now() - 3600000).toISOString() })).json.entries).toHaveLength(2);
  expect((await call("journal_trace", { kind: "order", key: "email:1" })).json.map((e: { type: string }) => e.type)).toEqual(["source.received", "order.saved", "stock.moved", "order.committed"]);

  // A new kind of object with keys the platform has never heard of.
  await call("contract_save", { name: "shipment", schema: { type: "object", required: ["carrier"] }, rules: "", refs: { tracking: ["parcels[].tracking"], order: ["order"] } });
  await call("record_save", { contract: "shipment", key: "S-1", data: { carrier: "DHL", order: "email:1", parcels: [{ tracking: "JJD01" }, { tracking: "JJD02" }] } });
  expect((await call("journal_trace", { kind: "tracking", key: "JJD02" })).json[0].type).toBe("shipment.saved");
  expect((await call("journal_trace", { kind: "order", key: "email:1" })).json.at(-1).type).toBe("shipment.saved");
  expect((await call("contract_save", { name: "bad", schema: {}, rules: "", refs: { sku: ["lines[0]; drop"] } })).isError).toBe(true);

  // Changing a contract that exists is the human's call: the agent's save becomes a proposal that says what changes.
  const looser = { type: "object", properties: { carrier: { type: "string" }, service: { type: "string" } } };
  expect((await call("contract_save", { name: "shipment", schema: looser, rules: "Carrier optional." })).text).toContain("needs the human's approval");
  const asked = await call("contract_save", { name: "shipment", schema: { type: "object", required: ["carrier", "service"], properties: { carrier: { type: "string" }, service: { type: "string" } } }, rules: "Service is required.", reason: "The warehouse needs the service level." });
  expect(asked.json).toMatchObject({ saved: false, proposed: true, status: "open" });
  expect((await ops.contractGet(ws, "shipment")).version).toBe(1);
  const pending = (await ops.itemList(ws, "to_human", "open")).find((i) => i.id === asked.json.id)!;
  expect(pending.title).toBe("Vorschlag: Datenart „shipment“ ändern");
  expect(pending.body).toContain("Neue Felder: carrier, service.");
  expect(pending.body).toContain("Jetzt Pflicht: service.");
  expect(pending.body).toContain("1 von 1 bestehenden Einträgen würden ihn nicht mehr erfüllen");
  expect(pending.body).toContain("The warehouse needs the service level.");
  await ops.itemResolve({ workspaceId: ws, actor: "human:Test", locale: "de" }, asked.json.id, "done", "ja");
  expect(await ops.contractGet(ws, "shipment")).toMatchObject({ version: 2, rules: "Service is required." });
  expect((await call("record_save", { contract: "shipment", key: "S-2", data: { carrier: "DHL" } })).isError).toBe(true);
  // Declined, nothing changes; the human changes a contract directly.
  const again = await call("contract_save", { name: "shipment", schema: looser, rules: "", reason: "x" });
  await ops.itemResolve({ workspaceId: ws, actor: "human:Test", locale: "de" }, again.json.id, "declined", "nein");
  expect((await ops.contractGet(ws, "shipment")).version).toBe(2);
  expect((await ops.contractSaveByAgent({ workspaceId: ws, actor: "human:Test" }, "shipment", looser, "", undefined)).saved).toBe(true);
});
test("A person's data in a contract is declared before the first object: sealed, handed to the address book, or said to be no one's", async () => {
  const human = { workspaceId: ws, actor: "human:Test", locale: "de" as const };
  // An agent making a kind of object on the way, with a tenant's email and phone unmarked: refused, saying how.
  const plain = { type: "object", required: ["flat"], properties: { flat: { type: "string" }, tenantEmail: { type: "string" }, mobilePhone: { type: "string" }, lastName: { type: "string" } } };
  const refused = await call("contract_save", { name: "flat", schema: plain, rules: "A flat." });
  expect(refused.isError).toBe(true);
  expect(refused.text).toContain('"tenantEmail", "mobilePhone", "lastName"');
  expect(refused.text).toContain('"x-personal": true');
  await expect(ops.contractGet(ws, "flat")).rejects.toThrow();
  // The same refusal for a human writing the schema, and for a field deep in a list.
  await expect(ops.contractUpsert(human, "visit", { type: "object", properties: { guests: { type: "array", items: { type: "object", properties: { email: { type: "string" } } } } } }, "")).rejects.toThrow(/"guests\[\]\.email"/);
  // Marked, it is set, and what it says about the person is sealed in the journal.
  const marked = { ...plain, properties: { ...plain.properties, tenantEmail: { type: "string", "x-personal": true }, mobilePhone: { type: "string", "x-personal": true }, lastName: { type: "string", "x-personal": true } } };
  expect((await call("contract_save", { name: "flat", schema: marked, rules: "A flat." })).json.saved).toBe(true);
  await call("record_save", { contract: "flat", key: "f-1", data: { flat: "3L", tenantEmail: "mieterin@example.com", lastName: "Yilmaz" } });
  const [entry] = await ops.journalQuery(ws, { refs: [{ kind: "flat", key: "f-1" }], limit: 1 });
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const stored = await (await getDb()).select({ details: schema.journal.details }).from(schema.journal).where(eq(schema.journal.id, entry.id));
  expect(JSON.stringify(stored[0].details)).not.toMatch(/Yilmaz|mieterin/);
  expect(JSON.stringify(entry.details)).toContain("Yilmaz");
  // An object or list marked as a whole covers what is in it; false says a field is no person's.
  expect((await call("contract_save", { name: "office", schema: { type: "object", properties: { email: { type: "string", "x-personal": false }, guest: { type: "object", "x-personal": true, properties: { email: { type: "string" } } } } }, rules: "" })).json.saved).toBe(true);
  // identity hands who someone is to the address book; the object keeps the contact's key.
  const withIdentity = await call("contract_save", { name: "landlord", schema: { type: "object", anyOf: [{ required: ["name"] }, { required: ["contact"] }], properties: { contact: { type: "string" }, name: { type: "string" }, email: { type: "string" }, phone: { type: "string" }, flats: { type: "number" } } }, rules: "", identity: { relation: "customer", kind: "person", fields: { name: "name", email: "email", phone: "phone" } } });
  expect(withIdentity.json.saved).toBe(true);
  await call("record_save", { contract: "landlord", key: "l-1", data: { name: "Monika Brandt", email: "brandt@example.org", flats: 2 } });
  const [landlord] = await ops.recordQuery(ws, "landlord", {});
  expect(landlord.data).toEqual({ flats: 2, contact: expect.stringMatching(/^c_/) });
  // A change that would leave a field unmarked is refused before the human is asked; one that marks it is put to them with identity.
  expect((await call("contract_save", { name: "office", schema: { type: "object", properties: { email: { type: "string" }, phone: { type: "string" } } }, rules: "", reason: "simpler" })).isError).toBe(true);
  const proposal = await call("contract_save", { name: "office", schema: { type: "object", properties: { name: { type: "string" }, email: { type: "string" } } }, rules: "", identity: { kind: "organization", fields: { name: "name", email: "email" } }, reason: "Offices are organisations." });
  expect(proposal.json.proposed).toBe(true);
  expect((await ops.itemList(ws, "to_human", "open")).find((i) => i.id === proposal.json.id)!.body).toContain("Welche Felder ins Adressbuch gehen, ändert sich.");
  await ops.itemResolve(human, proposal.json.id, "done", "ja");
  expect((await ops.contractGet(ws, "office")).identity).toMatchObject({ kind: "organization" });
});
test("Skills and team: standard set, delivery to the agent, roles with their own access, link to the timetable", async () => {
  const human = { workspaceId: ws, actor: "human:Test", locale: "de" as const };
  expect((await call("briefing", { part: "skills" })).json.skills).toEqual([]);
  await ops.skillStandardSet(human);
  await ops.skillStandardSet(human); // loading twice changes nothing
  expect(await ops.skillList(ws)).toHaveLength(ops.SETUP.skills);
  expect((await ops.roleList(ws)).map((r) => r.key)).toEqual(["shipping", "support", "purchasing", "bookkeeping", "coach"]);

  // Scheduled skills brought their timetable entries along, each with the role that has the skill.
  const managed = (await ops.scheduleList(ws)).filter((p) => p.managed);
  expect(managed.map((p) => [p.skillKey, p.roleKey, p.recurrence.freq]).sort()).toEqual([
    ["challenge_week", "coach", "weekly"], ["chase_stuck_orders", "shipping", "daily"], ["check_reorder_points", "purchasing", "daily"], ["daily_report", null, "daily"], ["match_payments", "bookkeeping", "daily"], ["month_end_close", "bookkeeping", "monthly"], ["monthly_outlook", null, "monthly"], ["reconcile_stock", "shipping", "weekly"], ["weekly_review", null, "weekly"],
  ]);
  expect(managed.every((p) => p.active)).toBe(true);
  await expect(ops.scheduleSetActive(human, managed[0].id, false)).rejects.toThrow("belongs to the skill");

  // A skill added from the library later joins its role, and its timetable entry carries that role.
  await ops.roleSave(human, { key: "shipping", name: "Versand-Agent", skillKeys: ["check_new_orders", "chase_stuck_orders", "reconcile_stock"] });
  await ops.skillAddTemplates(human, ["watch_shipments"]);
  expect((await ops.roleList(ws)).find((r) => r.key === "shipping")!.skillKeys).toContain("watch_shipments");
  expect((await ops.scheduleList(ws)).find((p) => p.skillKey === "watch_shipments")).toMatchObject({ managed: true, roleKey: "shipping" });
  // The co-founder takes a skill from the library itself and is told which rules came with it.
  const lib = (await call("skill_templates", { limit: 200 })).json.templates as { key: string; added: boolean }[];
  expect(lib.find((k) => k.key === "check_new_orders")!.added).toBe(true);
  const fresh = lib.find((k) => !k.added && k.key !== "watch_shipments")!;
  expect((await call("skill_add", { key: fresh.key, reason: "The business needs it" })).json).toMatchObject({ added: true, key: fresh.key });
  expect((await call("skill_add", { key: fresh.key })).json).toMatchObject({ added: false });
  expect((await call("skill_add", { key: "no_such_skill" })).text).toContain("no skill");
  expect((await call("skill_list")).json.map((k: { key: string }) => k.key)).toContain(fresh.key);
  expect((await call("skill_remove", { key: fresh.key, reason: "Not needed after all" })).json).toMatchObject({ active: false });
  expect((await call("skill_list")).json.map((k: { key: string }) => k.key)).not.toContain(fresh.key);
  expect((await call("skill_templates", { query: fresh.key })).json.templates.find((k: { key: string }) => k.key === fresh.key).added).toBe(false);
  await ops.skillSetActive(human, "watch_shipments", false);

  // Dragging an entry in the calendar: a skill's entry is moved through the skill, an own entry directly.
  const stuck = (await ops.scheduleList(ws)).find((p) => p.skillKey === "reconcile_stock" && p.managed)!;
  const wasRule = stuck.recurrence;
  const first = await ops.scheduleMove(human, stuck.id, "2026-11-23", "2026-11-26", "09:30");
  // "Undo" puts back the very rule it had, through the skill too; once taken back it cannot be again.
  await ops.scheduleMoveUndo(human, first.undo);
  expect((await ops.scheduleList(ws)).find((p) => p.id === stuck.id)!.recurrence).toEqual(wasRule);
  expect((await ops.skillGet(ws, "reconcile_stock")).trigger).toEqual({ kind: "schedule", recurrence: wasRule });
  await expect(ops.scheduleMoveUndo(human, first.undo)).rejects.toThrow("seitdem geändert");
  await ops.scheduleMove(human, stuck.id, "2026-11-23", "2026-11-26", "09:30");
  expect((await ops.skillGet(ws, "reconcile_stock")).trigger).toEqual({ kind: "schedule", recurrence: { freq: "weekly", time: "09:30", weekdays: [4] } });
  expect((await ops.scheduleList(ws)).find((p) => p.id === stuck.id)!.recurrence).toMatchObject({ time: "09:30", weekdays: [4] });
  // Editing a skill's entry from the calendar changes when the skill runs, and nothing else about it.
  const retimed = await ops.scheduleSave(human, { id: stuck.id, title: "ignored", instructions: "ignored", recurrence: { freq: "weekly", time: "06:15", weekdays: [2] } });
  expect(retimed).toMatchObject({ title: stuck.title, managed: true, recurrence: { freq: "weekly", time: "06:15", weekdays: [2] } });
  expect((await ops.skillGet(ws, "reconcile_stock")).trigger).toEqual({ kind: "schedule", recurrence: { freq: "weekly", time: "06:15", weekdays: [2] } });
  const appointment = await ops.scheduleSave(human, { title: "Termin mit Steuerberater", recurrence: { freq: "once", time: "10:00", date: "2026-12-01" } });
  await ops.scheduleMove(human, appointment.id, "2026-12-01", "2026-12-03", "14:00");
  expect((await ops.scheduleList(ws)).find((p) => p.id === appointment.id)!.recurrence).toEqual({ freq: "once", time: "14:00", date: "2026-12-03" });
  expect(await ops.journalQuery(ws, { type: "schedule.moved", refs: [{ kind: "schedule", key: appointment.id }] })).toHaveLength(1);
  await expect(ops.scheduleMove(human, appointment.id, "x", "2026-12-03", "14:00")).rejects.toThrow("A move needs");
  await ops.scheduleSetActive(human, appointment.id, false);

  // Changing a trigger moves the entry; taking the schedule away or deactivating the skill pauses it.
  const entry = async (key: string) => (await ops.scheduleList(ws)).find((p) => p.managed && p.skillKey === key)!;
  await ops.skillSetTrigger(human, "match_payments", { kind: "schedule", recurrence: { freq: "weekly", time: "10:15", weekdays: [1, 4] } });
  expect((await entry("match_payments")).recurrence).toEqual({ freq: "weekly", time: "10:15", weekdays: [1, 4] });
  await ops.skillSetTrigger(human, "match_payments", { kind: "manual" });
  expect((await entry("match_payments")).active).toBe(false);
  await ops.skillSetTrigger(human, "match_payments", { kind: "schedule", recurrence: { freq: "daily", time: "09:00" } });
  expect((await entry("match_payments")).active).toBe(true);
  expect((await ops.scheduleList(ws)).filter((p) => p.managed && p.skillKey === "match_payments")).toHaveLength(1); // never a second entry
  await ops.skillSetActive(human, "reconcile_stock", false);
  expect((await entry("reconcile_stock")).active).toBe(false);
  await ops.skillAddTemplates(human, ["reconcile_stock"]);
  expect((await entry("reconcile_stock")).active).toBe(true);
  await expect(ops.skillSetTrigger(human, "match_payments", { kind: "schedule", recurrence: { freq: "weekly", time: "09:00" } })).rejects.toThrow("weekdays");

  // What arrives is matched to the skills that handle its source.
  await ops.rawIngest({ workspaceId: ws, actor: "source:email" }, "email", { from: "kunde@example.com", subject: "Wo ist mein Paket?" });
  await ops.rawIngest({ workspaceId: ws, actor: "source:shopify" }, "shopify", { order_number: 7 });
  const waiting = (await call("briefing", { part: "data" })).json.waiting;
  const forEmail = waiting.find((w: { source: string }) => w.source === "email");
  expect(forEmail.count).toBe(1);
  expect([...forEmail.skills].sort()).toEqual(["answer_where_is_my_order", "check_new_orders", "handle_return"]);
  expect(waiting.find((w: { source: string }) => w.source === "shopify").skills).toEqual(["check_new_orders"]);
  await ops.skillSetTrigger(human, "handle_return", { kind: "event", sources: ["returns-portal"] });
  expect((await call("briefing", { part: "data" })).json.waiting.find((w: { source: string }) => w.source === "email").skills).not.toContain("handle_return");

  // The agent sees the skills with one sentence each, loads one in full, and may improve it.
  const b = { ...(await call("briefing", { part: "skills" })).json, ...(await call("briefing", { part: "team" })).json };
  expect(b.skills.find((k: { key: string }) => k.key === "check_new_orders")).toEqual({ key: "check_new_orders", name: "Neue Aufträge prüfen", category: "fulfilment", whenToUse: expect.stringContaining("Aufträge eingegangen"), trigger: "event" });
  expect(b.team).toHaveLength(ops.SETUP.roles);
  expect(b.yourRole).toBeNull();
  expect((await call("skill_get", { key: "prepare_reorder" })).json.body).toContain("desk_ask");
  expect((await call("skill_get", { key: "nope" })).isError).toBe(true);
  await call("skill_save", { key: "prepare_reorder", name: "Nachbestellung vorbereiten", summary: "Wenn ein Artikel knapp wird.", body: "1. Neu geschrieben." });
  const edited = await ops.skillGet(ws, "prepare_reorder");
  expect(edited).toMatchObject({ body: "1. Neu geschrieben.", updatedBy: "agent:Grok", kpis: ["out_of_stock_skus", "open_purchase_orders"] });

  // Deactivating hides it from agents; activating again keeps the edited text.
  await ops.skillSetActive(human, "prepare_reorder", false);
  expect((await call("skill_list")).json.some((k: { key: string }) => k.key === "prepare_reorder")).toBe(false);
  await ops.skillAddTemplates(human, ["prepare_reorder"]);
  expect((await ops.skillGet(ws, "prepare_reorder")).body).toBe("1. Neu geschrieben.");
  const own = await ops.skillSave(human, { name: "Wochenbericht schreiben", summary: "Freitags.", body: "1. Zahlen sammeln." });
  expect(own).toMatchObject({ key: "c_wochenbericht_schreiben", category: "custom" });

  // A role with its own access connects as itself and is told who it is.
  const token = await ops.roleCreateAccess(human, "support");
  const ctx = (await ops.resolveAgentToken(token))!;
  expect(ctx).toMatchObject({ actor: "agent:Support-Agent", roleKey: "support" });
  expect((await ops.briefing(ws, ctx.roleKey)).yourRole).toMatchObject({ name: "Support-Agent", skills: ["answer_where_is_my_order", "handle_return"] });
  const renewed = await ops.roleCreateAccess(human, "support");
  expect(await ops.resolveAgentToken(token)).toBeNull(); // the earlier access stops working
  expect(await ops.resolveAgentToken(renewed)).toBeTruthy();
  await ops.roleSave(human, { key: "support", name: "Support-Agent", skillKeys: ["handle_return", "gibt_es_nicht"] });
  expect((await ops.roleList(ws)).find((r) => r.key === "support")!.skillKeys).toEqual(["handle_return"]);

  // A timetable entry names skill and role; the run carries the procedure and is found under both.
  const hhmm = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" }).format(new Date(Date.now() - 60000));
  const plan = (await call("timetable_save", { title: "Zahlungen zuordnen", skill: "month_end_close", role: "bookkeeping", recurrence: { freq: "daily", time: hhmm } })).json;
  {
    // Made yesterday: a time is due only after the entry was made.
    const { getDb, schema } = await import("@/db");
    const { eq } = await import("drizzle-orm");
    await (await getDb()).update(schema.schedules).set({ createdAt: new Date(Date.now() - 86400_000) }).where(eq(schema.schedules.id, plan.id));
  }
  expect(plan).toMatchObject({ skillKey: "month_end_close", roleKey: "bookkeeping", agent: "Buchhaltungs-Agent", managed: false });
  expect((await call("timetable_save", { title: "x", role: "nobody", recurrence: { freq: "daily", time: "07:00" } })).isError).toBe(true);
  const due = (await dueAll()).json.dueNow.find((d: { scheduleId: string }) => d.scheduleId === plan.id);
  expect(due).toMatchObject({ skill: "month_end_close", role: "bookkeeping" });
  const run = (await call("timetable_start", { schedule_id: plan.id, due_at: due.dueAt })).json;
  expect(run.skill).toMatchObject({ key: "month_end_close", name: "Monatsabschluss vorbereiten" });
  expect(run.skill.body).toContain("knowledge_write");
  await call("timetable_finish", { run_id: run.runId, status: "done", summary: "31 zugeordnet.", notable: "none" });
  expect((await ops.journalQuery(ws, { refs: [{ kind: "skill", key: "month_end_close" }, { kind: "schedule", key: plan.id }], type: "schedule.*", oldestFirst: true })).map((e) => e.type)).toEqual(["schedule.saved", "schedule.started", "schedule.done"]);
  // The skill's own entry, which follows its trigger, is in the journal too.
  const skillEntry = (await ops.scheduleList(ws)).find((p) => p.managed && p.skillKey === "month_end_close")!;
  expect(await ops.journalQuery(ws, { refs: [{ kind: "schedule", key: skillEntry.id }], type: "schedule.saved" })).not.toHaveLength(0);
  expect(await ops.journalQuery(ws, { refs: [{ kind: "role", key: "bookkeeping" }], type: "schedule.done" })).toHaveLength(1);
});
test("Business model and one-step setup", async () => {
  const fresh = await ops.ensureWorkspace({ id: "u-setup", name: "Neu" }, "de");
  const ctx = { workspaceId: fresh.id, actor: "human:Neu", locale: "de" as const };
  expect((await ops.deskStatus(fresh.id)).setup.ops).toBe(false);
  await ops.setBusiness(ctx, { sells: "b2b", ships: "3pl" });
  await ops.setupOperations(ctx);
  await ops.setupOperations(ctx); // twice is harmless
  const b = await ops.briefing(fresh.id);
  expect(b.business).toEqual({ sellsTo: "b2b", shippedBy: "3pl" });
  expect([b.skills.length, b.team.length, b.kpis.length, (await ops.scheduleList(fresh.id)).length]).toEqual([ops.SETUP.skills, ops.SETUP.roles, ops.SETUP.kpis, ops.SETUP.scheduled]);
  expect((await ops.deskStatus(fresh.id)).setup.ops).toBe(true);
});
test("The journal is the one truth: the current state can be rebuilt from it; removal is an event", async () => {
  const human = { workspaceId: ws, actor: "human:Test", locale: "de" as const };
  // Everything saved so far in this workspace is reproduced exactly from the journal alone.
  expect(await ops.stateCheck(ws)).toMatchObject({ matches: true, differing: [], extra: [] });

  // Master data goes the same way as orders: a contract from the library, then a record.
  expect((await ops.contractAddTemplates(human, ["customer", "product", "order"])).map((c) => c.name)).toEqual(["customer", "product"]); // order existed
  await call("record_save", { contract: "customer", key: "erika@example.com", data: { name: "Erika Muster", email: "erika@example.com" } });
  await call("record_save", { contract: "customer", key: "erika@example.com", data: { name: "Erika Muster", email: "erika@example.com", phone: "0821 123" } });
  await call("record_save", { contract: "product", key: "KF-4", data: { sku: "KF-4", title: "Kaffeefilter Größe 4", price: 3.9 } });
  await call("record_save", { contract: "product", key: "DOPPELT", data: { sku: "DOPPELT", title: "versehentlich" } });
  expect((await call("journal_trace", { kind: "customer", key: "erika@example.com" })).json.filter((e: { type: string }) => e.type === "customer.saved")).toHaveLength(2);

  // Removal takes the object out of the state, keeps its history and is itself recorded.
  expect((await call("record_remove", { contract: "product", key: "DOPPELT", reason: "Dublette" })).isError).toBe(false);
  expect((await call("record_remove", { contract: "product", key: "DOPPELT", reason: "nochmal" })).isError).toBe(true);
  expect((await call("record_query", { contract: "product" })).json.map((r: { key: string }) => r.key)).toEqual(["KF-4"]);
  expect((await call("journal_trace", { kind: "product", key: "DOPPELT" })).json.map((e: { type: string }) => e.type)).toEqual(["product.saved", "product.removed"]);

  const before = await ops.stateCheck(ws);
  expect(before.matches).toBe(true);
  const fromJournal = await ops.stateFromJournal(ws);
  // The latest version: who she is went to her contact; a phone without its country code stayed on the object.
  const erika = fromJournal.find((r) => r.contract === "customer")!.data as Record<string, unknown>;
  expect(erika).toEqual({ phone: "0821 123", contact: expect.stringMatching(/^c_/) });
  expect(await ops.contactGet(ws, erika.contact as string)).toMatchObject({ name: "Erika Muster", relations: ["customer"], ids: [{ kind: "email", value: "erika@example.com", primary: true }] });
  expect(fromJournal.some((r) => r.key === "DOPPELT")).toBe(false);

  // Damage the view on purpose: the check notices, the rebuild repairs it from the journal.
  const { getDb, schema } = await import("@/db");
  const { and, eq } = await import("drizzle-orm");
  const db = await getDb();
  await db.update(schema.records).set({ data: { sku: "KF-4", title: "verfälscht" } }).where(and(eq(schema.records.workspaceId, ws), eq(schema.records.key, "KF-4")));
  await db.insert(schema.records).values({ workspaceId: ws, contract: "product", key: "GEIST", data: { sku: "GEIST", title: "nie gespeichert" } });
  expect(await ops.stateCheck(ws)).toMatchObject({ matches: false, differing: ["product/KF-4"], extra: ["product/GEIST"] });
  expect((await ops.stateRebuild(human)).objects).toBe(before.objects);
  expect((await ops.stateCheck(ws)).matches).toBe(true);
  expect((await call("record_query", { contract: "product" })).json[0].data.title).toBe("Kaffeefilter Größe 4");
});
test("Read-only access, search, export", async () => {
  const human = { workspaceId: ws, actor: "human:Test" };
  const ro = await ops.resolveAgentToken(await ops.createAgentToken(human, "Reader", "read"));
  // The AI reports what wakes it; only through its own access, and the desk holds it against its visits.
  const agentCtx = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Waker")))!;
  await expect(ops.wakeReport(human, { everyMinutes: 30, where: "Grok" })).rejects.toThrow(/access/);
  await ops.wakeReport(agentCtx, { everyMinutes: 30, where: "Grok, bot Sparringpartner", name: "Weckruf" });
  expect((await ops.journalQuery(human.workspaceId, { type: "wake.reported", limit: 1 }))[0].details).toMatchObject({ everyMinutes: 30, where: "Grok, bot Sparringpartner" });
  const reported = ops.wakeState((await ops.listAgentTokens(human.workspaceId)).map((a) => ({ ...a })), null);
  expect(reported).toMatchObject({ everyMinutes: 30, state: "reported" });
  expect(ops.wakeState([{ lastUsedAt: null, wakeEveryMinutes: 30, wakeWhere: "Grok", wakeName: null, wakeReportedAt: new Date(Date.now() - 3 * 3600_000) }], null)?.state).toBe("silent");
  // What stands in each area, for the founder's cross-check of what was taken over.
  const counted = await ops.inventoryCounts(human.workspaceId);
  expect(Object.keys(counted)).toEqual(["schedule", "projects", "documents", "files", "rules", "journey", "skills", "brain", "team", "accounts", "kpis", "budget", "sources"]);
  expect(counted.kpis).toBeGreaterThanOrEqual(0);
  // The founder names an access as they know it; an agent may not, and the journal keeps the name before.
  const named = (await ops.listAgentTokens(human.workspaceId)).find((a) => a.name === "Reader")!;
  await ops.agentTokenRename(human, named.id, "Grok Bot");
  expect((await ops.listAgentTokens(human.workspaceId)).find((a) => a.id === named.id)?.name).toBe("Grok Bot");
  expect((await ops.journalQuery(human.workspaceId, { type: "access.renamed", limit: 1 }))[0].details).toMatchObject({ name: "Grok Bot", before: "Reader" });
  await expect(ops.agentTokenRename({ ...human, actor: "agent:Grok" }, named.id, "Mine")).rejects.toThrow(/founder/);
  expect(ro?.readOnly).toBe(true);
  const reader = (await mcpClient(ro!)).client;
  const read = (await reader.callTool({ name: "briefing", arguments: {} })) as { isError?: boolean };
  const write = (await reader.callTool({ name: "journal_write", arguments: { kind: "fact", summary: "x" } })) as { isError?: boolean; content: { text: string }[] };
  expect(read.isError).toBeFalsy();
  expect(write.isError).toBe(true);
  expect(write.content[0].text).toContain("read-only");

  const hits = await ops.searchAll(ws, "Retouren");
  expect(hits.map((h) => h.type)).toContain("brain");
  expect((await ops.searchAll(ws, "email:1")).some((h) => h.type === "record" && h.href.startsWith("/books/doc?c=order"))).toBe(true);
  expect(await ops.searchAll(ws, "x")).toEqual([]);
  expect((await ops.recordBrowse(ws, "order", "Erika")).length).toBe(1);
  expect((await ops.rawBrowse(ws, { source: "email" })).length).toBe(2); // the order from the first test and the customer question
  expect((await ops.rawBrowse(ws, { source: "email", status: "processed" })).length).toBe(1);
  expect((await ops.rawBrowse(ws, { query: "SKU-1" }))[0].status).toBe("processed");
  expect(await ops.rawBrowse(ws, { source: "amazon" })).toEqual([]);

  const status = await ops.deskStatus(ws);
  expect(status.setup).toEqual({ ops: true, agent: true, data: true });
  const dump = await ops.exportWorkspace({ workspaceId: ws, actor: "human:Test" });
  expect(dump.tables.records.length).toBeGreaterThan(0);
  // No way in travels with a backup: neither an agent access nor a mailbox key.
  expect(Object.keys(dump.tables)).not.toContain("agentTokens");
  expect(JSON.stringify(dump)).not.toContain("refreshTokenEnc");
});
test("Workspaces sind getrennt", async () => {
  const other = await ops.ensureWorkspace({ id: "u2" });
  expect(other.locale).toBe("en");
  await ops.renameWorkspace({ workspaceId: other.id, actor: "human:Test" }, "Second shop");
  expect((await ops.getWorkspace(other.id)).name).toBe("Second shop");
  expect((await ops.journalSearch(other.id, { query: "Second shop" }))).toHaveLength(1);
  expect((await ops.getWorkspace(ws)).name).toBe("Mein Shop");
  expect((await ops.journalSearch(other.id)).at(-1)!.summary).toBe("Workspace created");
  expect(await ops.recordQuery(other.id, "order")).toHaveLength(0);
  expect(await ops.scheduleList(other.id)).toHaveLength(0);
  expect(await ops.kpiOverview(other.id)).toHaveLength(0);
  expect(await ops.skillList(other.id)).toHaveLength(0);
  expect(await ops.stateFromJournal(other.id)).toEqual([]);
  expect(await ops.roleList(other.id)).toHaveLength(0);
  expect(await ops.searchAll(other.id, "Retouren")).toEqual([]);
  expect(await ops.journalQuery(other.id, { refs: [{ kind: "sku", key: "SKU-1" }] })).toEqual([]);
  await ops.deleteWorkspace(other.id);
  expect(await ops.getWorkspace(other.id)).toBeUndefined();
  expect((await ops.journalSearch(ws)).length).toBeGreaterThan(0);
  expect(await ops.journalSearch(other.id, { query: "email:1" })).toHaveLength(0);
});
test("Rules: only the human sets them, they come with their skills, and a limit is enforced on save", async () => {
  const w = await ops.ensureWorkspace({ id: "u-rules", email: "rules@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.contractAddTemplates(human, ["credit_note", "purchase_order"]);

  // Rules come with the skills that name them, plus those that hold for all work.
  await ops.skillAddTemplates(human, ["refund_customer"]);
  const keys = (await ops.ruleList(w.id)).map((r) => r.key).sort();
  // Among those for all work are the limits on money: two pots, the brake per day, and the co-founder's own usage.
  expect(keys).toEqual(["never_guess", "no_money_moved", "own_usage_share", "refund_auto_max", "spend_day", "spend_other_month", "spend_project", "spend_refunds_month", "spend_tools_month"]);
  expect((await ops.ruleList(w.id, { skill: "refund_customer" })).map((r) => r.key).sort()).toEqual(keys);
  expect((await ops.briefing(w.id)).rules.map((r) => r.key).sort()).toEqual(["never_guess", "own_usage_share", "spend_day", "spend_other_month", "spend_project", "spend_tools_month"]);

  // The human changes a value; the journal keeps the earlier one. An agent may only propose.
  await ops.ruleSave(human, { key: "refund_auto_max", kind: "value", title: "Refund without approval up to", value: 80 });
  const [entry] = await ops.journalQuery(w.id, { type: "rule.saved", refs: [{ kind: "rule", key: "refund_auto_max" }], limit: 1 });
  expect(entry.details).toMatchObject({ value: 80, before: { value: 50 } });
  await expect(ops.ruleSave(bot, { key: "refund_auto_max", kind: "value", title: "x", value: 5000 })).rejects.toThrow("Only the human");
  await expect(ops.ruleSave(human, { kind: "value", title: "No number" })).rejects.toThrow("needs a number");
  const proposal = await ops.rulePropose(bot, { key: "refund_auto_max", title: "Refund without approval up to", kind: "value", value: 120, unit: "€", reason: "9 of 10 refunds last month were between 80 and 120 €." });
  expect(proposal).toMatchObject({ kind: "approval", direction: "to_human", status: "open" });
  expect((await ops.ruleList(w.id)).find((r) => r.key === "refund_auto_max")!.value).toBe(80);

  // Enforced: above the limit only with an approval the human said yes to. An open credit note may wait.
  const note = { direction: "outgoing", amount: 200, reason: "return", status: "approved" };
  await ops.recordUpsert(bot, "credit_note", "GS-1", { ...note, amount: 80 });
  await ops.recordUpsert(bot, "credit_note", "GS-2", { ...note, status: "open" });
  await expect(ops.recordUpsert(bot, "credit_note", "GS-2", note)).rejects.toThrow("needs the human's approval");
  await expect(ops.recordUpsert(bot, "credit_note", "GS-2", { ...note, approval: proposal.id })).rejects.toThrow("needs the human's approval"); // asked, not answered
  const ask = await ops.itemCreate(bot, { direction: "to_human", kind: "approval", title: "Refund 200 € for GS-2?" });
  await ops.itemResolve(human, ask.id, "declined", "no");
  await expect(ops.recordUpsert(bot, "credit_note", "GS-2", { ...note, approval: ask.id })).rejects.toThrow("needs the human's approval");
  const ask2 = await ops.itemCreate(bot, { direction: "to_human", kind: "approval", title: "Refund 200 € for GS-2?" });
  await ops.itemResolve(human, ask2.id, "done", "ok");
  expect((await ops.recordUpsert(bot, "credit_note", "GS-2", { ...note, approval: ask2.id })).unchanged).toBe(false);
  await ops.recordUpsert(bot, "credit_note", "GS-3", { ...note, direction: "incoming" }); // a supplier's credit note is not ours to limit

  // "Change": not yes and not no, but how. Nothing is approved, and the AI gets a task with the founder's words to ask again.
  const ask3 = await ops.itemCreate(bot, { direction: "to_human", kind: "approval", title: "Refund 300 € for GS-5?" });
  await expect(ops.itemResolve(human, ask3.id, "declined", " ", undefined, { change: true })).rejects.toThrow("what should be different");
  await expect(ops.itemResolve(bot, ask3.id, "declined", "150 €", undefined, { change: true })).rejects.toThrow("Only the human");
  await ops.itemResolve(human, ask3.id, "declined", "Only 150 €, the rest as a voucher", undefined, { change: true });
  await expect(ops.recordUpsert(bot, "credit_note", "GS-5", { ...note, amount: 300, approval: ask3.id })).rejects.toThrow("needs the human's approval");
  const [changed] = await ops.journalQuery(w.id, { type: "inbox.approval.declined", refs: [{ kind: "item", key: ask3.id }], limit: 1 });
  expect(changed.details).toMatchObject({ change: true });
  expect(changed.summary).toContain("Refund 300 € for GS-5?");
  const again = (await ops.itemList(w.id, "to_agent")).find((i) => i.kind === "task" && i.title.includes("GS-5"));
  expect(again).toMatchObject({ status: "open", body: "Only 150 €, the rest as a voucher" });

  // Without the rule nothing is enforced; a removed rule leaves its trace.
  await ops.ruleRemove(human, "refund_auto_max");
  await ops.recordUpsert(bot, "credit_note", "GS-4", note);
  expect(await ops.journalQuery(w.id, { type: "rule.removed" })).toHaveLength(1);

  // Through MCP an agent can set up a source and read how to deliver to it.
  const added = await call("source_add", { name: "n8n", calledByTheHuman: "Lager-Export", note: "Ein Eintrag je Wareneingang." });
  expect(added.json.name).toBe("n8n");
  const told = await call("source_guide", { source: "n8n" });
  expect(told.json.source).toMatchObject({ name: "n8n", calledByTheHuman: "Lager-Export" });
  expect(told.json.rules.join(" ")).toContain("Idempotency-Key");

  // Through MCP an agent sees the rules with the skill.
  const got = await call("skill_get", { key: "chase_stuck_orders" });
  expect(got.json.rules.map((r: { key: string }) => r.key)).toContain("order_stuck_hours");
  expect((await call("rule_list")).json.find((r: { key: string }) => r.key === "refund_auto_max")).toMatchObject({ enforced: true, value: 50, unit: "€" });
});
