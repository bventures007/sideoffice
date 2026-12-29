import { expect, test } from "vitest";
import * as ops from "../ops";
import "./setup";

const day = 86400_000;

test("A figure is only taken for a KPI's likeness when its words say so", () => {
  expect(ops.figureLikeKpi("accounts", "echte_accounts")).toBe(true);
  expect(ops.figureLikeKpi("account", "echte_accounts")).toBe(true);
  expect(ops.figureLikeKpi("echte_accounts", "echte_accounts")).toBe(false);
  expect(ops.figureLikeKpi("week", "gsc_clicks_week")).toBe(false);
  expect(ops.figureLikeKpi("new_replies", "echte_accounts")).toBe(false);
});

test("The office check: a KPI reported under another name becomes a task, and the office takes it back once it adds up", async () => {
  const w = await ops.ensureWorkspace({ id: "u-check", email: "check@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Founder", locale: "en" as const };
  const sys = { workspaceId: w.id, actor: "system", locale: "en" as const };
  const ai = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const now = new Date();
  await ops.kpiUpsert(ai, { key: "echte_accounts", name: "Real accounts", target: 10 });
  await ops.kpiUpsert(ai, { key: "never_measured", name: "Never measured" });
  await ops.kpiRecord(ai, "echte_accounts", 17, new Date(now.getTime() - 5 * day));
  // Old and measured by no skill; a KPI that never had a value is no finding.
  expect(await ops.officeCheck(w.id)).toEqual([expect.objectContaining({ key: "kpi:echte_accounts", kind: "kpi_unmeasured" })]);

  // A routine reports the number as "accounts": the report asks back at once, records nothing by guess, and the check names the cause.
  const plan = await ops.scheduleSave(ai, { title: "Cockpit", recurrence: { freq: "daily", time: "00:01" } });
  const due = (await ops.scheduleOccurrences(w.id, new Date(now.getTime() - day), now)).filter((o) => o.scheduleId === plan.id).at(-1)!;
  const rep = await ops.workReport(ai, { agent: "Grok", routineId: plan.id, dueAt: due.dueAt.toISOString(), done: "Updated the cockpit with today's numbers.", notable: "none", figures: { accounts: 18, bounces: 0 } });
  expect(rep.notes?.join(" ")).toMatch(/figures\.accounts looks like the KPI echte_accounts/);
  expect((await ops.kpiOverview(w.id, 10, { key: "echte_accounts" }))[0].history.at(-1)?.value).toBe(17);
  expect(await ops.officeCheck(w.id)).toEqual([expect.objectContaining({ kind: "kpi_misnamed", figure: "accounts", value: 18, routine: "Cockpit" })]);

  // One task, not one per look.
  expect(await ops.officeCheckRun(sys)).toEqual({ findings: 1, filed: 1, settled: 0 });
  expect(await ops.officeCheckRun(sys)).toEqual({ findings: 1, filed: 0, settled: 0 });
  const [task] = (await ops.itemList(w.id, "to_agent", "open")).filter((i) => i.title.includes("Real accounts"));
  expect(task.body).toContain("accounts = 18");

  // Closed without putting it right: left alone for some days, then asked again.
  await ops.itemResolve(ai, task.id, "done", "Looked at it.");
  expect((await ops.officeCheckRun(sys)).filed).toBe(0);
  expect((await ops.officeCheckRun(sys, new Date(Date.now() + (ops.OFFICE_CHECK.againDays + 0.1) * day))).filed).toBe(1);

  // Put right: the office takes its task back by itself.
  await ops.kpiRecord(ai, "echte_accounts", 18);
  expect(await ops.officeCheckRun(sys)).toEqual({ findings: 0, filed: 0, settled: 1 });
  expect((await ops.itemList(w.id, "to_agent", "open")).some((i) => i.title.includes("Real accounts"))).toBe(false);
  expect(await ops.journalQuery(w.id, { type: "check.settled", limit: 5 })).toHaveLength(1);
});

test("The office check: a routine that failed every time lately is a finding, found by the tick and shown to the operator", async () => {
  const w = await ops.ensureWorkspace({ id: "u-check-fail", email: "check-fail@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Founder", locale: "de" as const };
  const ai = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const plan = await ops.scheduleSave(ai, { title: "Pinterest", recurrence: { freq: "daily", time: "00:01" } });
  const { getDb, schema } = await import("@/db");
  const run = async (daysAgo: number, status: string) => (await getDb()).insert(schema.scheduleRuns).values({ workspaceId: w.id, scheduleId: plan.id, dueAt: new Date(Date.now() - daysAgo * day), status, actor: ai.actor, journalFrom: 0 });
  await run(4, "done"); await run(3, "failed"); await run(2, "failed");
  expect(await ops.officeCheck(w.id)).toEqual([]);
  await run(1, "failed");
  expect(await ops.officeCheck(w.id)).toEqual([expect.objectContaining({ kind: "routine_failing", routine: "Pinterest", times: 3 })]);
  expect((await ops.officeCheckTick()).filed).toBeGreaterThanOrEqual(1);
  expect((await ops.itemList(w.id, "to_agent", "open")).map((i) => i.title)).toContain('"Pinterest" ist 3-mal in Folge fehlgeschlagen');
  expect(await ops.operatorDebugCheck(["check-fail@b.c"])).toMatch(/routine_failing {2}"Pinterest"/);
});

test("A figure says when it was measured and how often it is fetched, and the human has that changed from it", async () => {
  const w = await ops.ensureWorkspace({ id: "u-kpi-as-of", email: "kpi-as-of@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Founder", locale: "en" as const };
  const ai = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  await ops.kpiUpsert(ai, { key: "accounts", name: "Accounts" });
  const history = async () => (await ops.kpiOverview(w.id, 20, { key: "accounts" }))[0].history;
  expect(await ops.kpiSources(w.id, ["accounts"])).toEqual({ accounts: null });

  // Carried over from days ago: it keeps its day, so the office sees it is old; told again it adds nothing.
  const old = new Date(Date.now() - 6 * day).toISOString().slice(0, 10);
  const plan = await ops.scheduleSave(ai, { title: "Cockpit", recurrence: { freq: "daily", time: "00:01" }, runsIn: "Grok" });
  const report = (kpis: Record<string, unknown>) => ops.workReport(ai, { agent: "Grok", done: "Updated the cockpit once more.", kpis });
  await ops.workReport(ai, { agent: "Grok", routineId: plan.id, dueAt: (await ops.scheduleOccurrences(w.id, new Date(Date.now() - day), new Date()))[0].dueAt.toISOString(), done: "Updated the cockpit.", notable: "none", kpis: { accounts: { value: 18, at: old } } });
  expect((await history()).map((h) => [h.value, h.at.toISOString().slice(0, 10)])).toEqual([[18, old]]);
  expect((await report({ accounts: { value: 18, at: old } })).notes?.join(" ")).toMatch(/known already/);
  expect(await history()).toHaveLength(1);
  expect((await ops.officeCheck(w.id)).map((f) => f.key)).toContain("kpi:accounts");
  // The same number without a day is no new measurement: it keeps its day, and the office still finds it stale.
  expect((await report({ accounts: 18 })).notes?.join(" ")).toMatch(/keeps that day/);
  expect(await ops.kpiRecord(ai, "accounts", 18)).toMatchObject({ keptFrom: old, note: expect.stringMatching(/carried it over/) });
  expect(await history()).toHaveLength(1);
  expect((await ops.officeCheck(w.id)).map((f) => f.key)).toContain("kpi:accounts");
  // A day that makes no sense is left out and said, so it is without one.
  expect((await report({ accounts: { value: 18, at: "soon" } })).notes?.join(" ")).toMatch(/ISO date/);
  expect(await history()).toHaveLength(1);
  // Measured now and unchanged: said with today's day, it is fresh; told again the same day it is left without a word.
  await report({ accounts: { value: 18, at: new Date().toISOString() } });
  expect(await history()).toHaveLength(2);
  expect((await ops.officeCheck(w.id)).map((f) => f.key)).not.toContain("kpi:accounts");
  expect((await report({ accounts: 18 })).notes ?? []).toEqual([]);
  expect(await history()).toHaveLength(2);
  expect((await report({ accounts: 19 })).notes ?? []).toEqual([]);

  // Which routine brings it, and the human's word on it as a task with all the AI needs to put it right.
  expect((await ops.kpiSources(w.id, ["accounts"])).accounts).toMatchObject({ id: plan.id, title: "Cockpit", recurrence: { freq: "daily" } });
  const task = await ops.kpiAsk(human, "accounts", "Fetch it every morning at 8.");
  expect(task).toMatchObject({ direction: "to_agent", kind: "task", title: 'Change how the KPI "Accounts" is fetched' });
  expect(task.body).toContain("Fetch it every morning at 8.");
  expect(task.body).toContain(plan.id);
  expect((await ops.kpiAsk(human, "accounts")).title).toBe('Measure the KPI "Accounts" anew');
  await expect(ops.kpiAsk(human, "nope")).rejects.toThrow(/does not exist/);
  const other = await ops.ensureWorkspace({ id: "u-kpi-as-of-2", email: "kpi-as-of-2@b.c" }, "en");
  await expect(ops.kpiAsk({ ...human, workspaceId: other.id }, "accounts")).rejects.toThrow(/does not exist/);
  expect(await ops.kpiSources(other.id, ["accounts"])).toEqual({ accounts: null });
});
