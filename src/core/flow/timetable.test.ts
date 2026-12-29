import { expect, test, vi } from "vitest";
import * as ops from "../ops";
import { call, ws } from "./setup";

test("A missed run is the AI's to settle: the silent AI that owes it is asked, and nothing of it waits on the founder", async () => {
  const { nudgeWire } = await import("../nudge");
  const { randomBytes } = await import("node:crypto");
  const w = await ops.ensureWorkspace({ id: "u-nudge-missed", email: "nudge-missed@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(human, "We sell tea.");
  const bot = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const posts: { body: { event: string } }[] = [];
  const real = nudgeWire.post;
  nudgeWire.post = async (_url, _headers, body) => ((posts.push({ body: body as never }), { status: 202, json: {} }));
  try {
    await ops.agentNudgeSet(human, bot.accessId!, "https://hooks.example.com/grok", "whsec_" + randomBytes(24).toString("base64"));
    // A daily routine, no task at all: its runs go unreported.
    const plan = await ops.scheduleSave(human, { title: "Morning look", recurrence: { freq: "daily", time: "06:00" } });
    const { getDb, schema } = await import("@/db");
    const { eq } = await import("drizzle-orm");
    await (await getDb()).update(schema.schedules).set({ createdAt: new Date(Date.now() - 10 * 86400_000) }).where(eq(schema.schedules.id, plan.id));
    const monday = new Date(Date.now() + 24 * 3600_000);
    while (monday.getUTCDay() !== 1) monday.setUTCDate(monday.getUTCDate() + 1);
    monday.setUTCHours(10, 0, 0, 0);
    expect((await ops.routinesMissed(w.id, monday)).map((r) => r.scheduleId)).toContain(plan.id);
    expect((await ops.founderWaiting(w.id)).count).toBe(0);
    const r = await ops.nudgeDue(w.id, monday);
    expect(r.asked).toBe(1);
    expect(posts.at(-1)!.body.event).toBe("checkin");
  } finally {
    nudgeWire.post = real;
  }
});
test("A weekly routine that missed two weeks in a row is silent, past the two days the missed runs look back", async () => {
  const w = await ops.ensureWorkspace({ id: "u-silent-weekly", email: "silent-weekly@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(human, "We sell tea.");
  const plan = await ops.scheduleSave(human, { title: "Weekly numbers", recurrence: { freq: "weekly", weekdays: [1], time: "08:00" } });
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  await (await getDb()).update(schema.schedules).set({ createdAt: new Date(Date.now() - 60 * 86400_000) }).where(eq(schema.schedules.id, plan.id));
  // A Thursday after two unreported Mondays: nothing missed within two days, yet silent.
  const thursday = new Date(Date.now() + 24 * 3600_000);
  while (thursday.getUTCDay() !== 4) thursday.setUTCDate(thursday.getUTCDate() + 1);
  thursday.setUTCHours(12, 0, 0, 0);
  expect((await ops.routinesMissed(w.id, thursday)).map((r) => r.scheduleId)).not.toContain(plan.id);
  // An AI came that could have run it, so it is silent rather than waiting for one.
  const came = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  await (await getDb()).update(schema.agentTokens).set({ lastUsedAt: new Date() }).where(eq(schema.agentTokens.id, came.accessId!));
  const silent = await ops.routinesSilent(w.id, thursday);
  expect(silent.titles).toContain("Weekly numbers");
  // A run reported last Monday breaks the streak: one missed is the AI's to catch up on.
  const { occurrences } = await import("../schedule");
  const lastMonday = occurrences({ freq: "weekly", weekdays: [1], time: "08:00" }, new Date(thursday.getTime() - 6 * 86400_000), thursday, w.timezone).at(-1)!;
  const run = await ops.runStart(human, plan.id, lastMonday);
  await ops.runFinish(human, run.runId, "done", "Numbers sent to the founder as every week.", { notable: "none" });
  expect((await ops.routinesSilent(w.id, thursday)).titles).not.toContain("Weekly numbers");
});
test("Keeping to the workbench: runs owed against runs reported, per AI, fair to failed runs, quiet hours and new AIs", async () => {
  const w = await ops.ensureWorkspace({ id: "u-discipline", email: "discipline@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const tokenId = await ops.createAgentToken(founder, "Grok", "write");
  const grok = (await ops.resolveAgentToken(tokenId))!;
  // Just connected: settling in, whatever it owes.
  expect((await ops.workDiscipline(w.id))[0]).toMatchObject({ key: "cofounder", state: "ramp" });
  const plan = await ops.scheduleSave(grok, { title: "Noon round", agent: "Grok", instructions: "Look at the day.", recurrence: { freq: "daily", time: "12:00" } });
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  const ago = new Date(Date.now() - 10 * 86400_000);
  await db.update(schema.schedules).set({ createdAt: ago }).where(eq(schema.schedules.id, plan.id));
  await db.update(schema.agentTokens).set({ createdAt: ago }).where(eq(schema.agentTokens.workspaceId, w.id));
  // One moment for both sides: the runs owed are those due up to the grace before it, whatever the hour the test runs.
  const now = new Date();
  const from = new Date(now.getTime() - 8 * 86400_000), to = new Date(now.getTime() - ops.HEARTBEAT.graceMinutes * 60_000);
  const times = (await ops.scheduleOccurrences(w.id, from, to)).filter((o) => o.scheduleId === plan.id && o.dueAt.getTime() >= ago.getTime() + 2 * 86400_000).map((o) => o.dueAt);
  expect(times.length).toBeGreaterThanOrEqual(6);
  // All but two reported, one of those failed: a failed run was reported, so only one is missing.
  for (const [n, at] of times.entries()) {
    if (n === 0) continue;
    const run = await ops.runStart(grok, plan.id, at);
    await ops.runFinish(grok, run.runId, n === 1 ? "failed" : "done", "Looked at the day and noted what was due. Nothing was out of place.", { notable: "none" });
  }
  const [row] = await ops.workDiscipline(w.id, now);
  expect(row).toMatchObject({ key: "cofounder", models: [], expected: times.length - 1, received: times.length - 2, lastReportAt: expect.any(Date) });
  expect(row.state).toBe(row.received / row.expected >= ops.DISCIPLINE.good ? "keeps" : "gaps");
  // A month later with nothing reported since, it no longer keeps to the workbench.
  const later = new Date(now.getTime() + 20 * 86400_000);
  expect((await ops.workDiscipline(w.id, later))[0].state).toBe("silent");
});
test("Timetable: an early report counts for the coming time, a moved entry keeps its run, twins are refused, named and removed by the founder's yes", async () => {
  const w = await ops.ensureWorkspace({ id: "u-timetable-fix", email: "timetable@fix.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Founder", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  const day = (iso: string) => new Date(iso).getTime();
  const backdate = (id: string) => db.update(schema.schedules).set({ createdAt: new Date(day("2026-12-12T00:00:00Z")) }).where(eq(schema.schedules.id, id));
  const runsOf = async (id: string) => (await db.select().from(schema.scheduleRuns).where(eq(schema.scheduleRuns.scheduleId, id))).map((r) => r.dueAt.toISOString()).sort();
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(day("2026-12-15T05:00:00Z"));
    const daily = await ops.scheduleSave(agentCtx, { title: "Morning post", recurrence: { freq: "daily", time: "09:00" } });
    const hourly = await ops.scheduleSave(agentCtx, { title: "Inbox sweep", recurrence: { freq: "daily", time: "06:00", everyHours: 1, untilTime: "20:00" } });
    const far = await ops.scheduleSave(agentCtx, { title: "Price check", recurrence: { freq: "daily", time: "09:00" }, roleKey: undefined, skillKey: undefined, instructions: "Check prices." });
    const moving = await ops.scheduleSave(agentCtx, { title: "Cockpit", recurrence: { freq: "daily", time: "07:30" } });
    for (const p of [daily, hourly, far, moving]) await backdate(p.id);

    // 08:42 for a routine due at 09:00: today's 09:00, not yesterday's (which stays missed).
    vi.setSystemTime(day("2026-12-15T07:42:00Z"));
    await ops.workReport(agentCtx, { agent: "Grok", routineId: daily.id, done: "Posted the morning post early.", notable: "none" });
    expect(await runsOf(daily.id)).toEqual(["2026-12-15T08:00:00.000Z"]);
    expect((await ops.routinesMissed(w.id, new Date(day("2026-12-15T09:30:00Z")))).find((m) => m.scheduleId === daily.id)?.dueAt.toISOString()).toBe("2026-12-14T08:00:00.000Z");
    // Hourly: at 08:25 the open 08:00 is nearer than 09:00, which is more than half an hour ahead.
    vi.setSystemTime(day("2026-12-15T07:25:00Z"));
    await ops.workReport(agentCtx, { agent: "Grok", routineId: hourly.id, done: "Swept the inbox at twenty past.", notable: "none" });
    expect(await runsOf(hourly.id)).toEqual(["2026-12-15T07:00:00.000Z"]);
    // 07:30 for 09:00 is more than an hour ahead: it goes to the open time before, as it did.
    vi.setSystemTime(day("2026-12-15T06:30:00Z"));
    await ops.workReport(agentCtx, { agent: "Grok", routineId: far.id, done: "Checked the prices very early.", notable: "none" });
    expect(await runsOf(far.id)).toEqual(["2026-12-14T08:00:00.000Z"]);

    // Reported at 07:30, then moved to 06:00 the same day: the run counts for 06:00, which is not missed, and shows once.
    vi.setSystemTime(day("2026-12-15T06:35:00Z"));
    await ops.workReport(agentCtx, { agent: "Grok", routineId: moving.id, done: "Cockpit sent for the morning.", notable: "none" });
    expect(await runsOf(moving.id)).toEqual(["2026-12-15T06:30:00.000Z"]);
    await ops.scheduleSave(human, { id: moving.id, title: "Cockpit", recurrence: { freq: "daily", time: "06:00" } });
    const later = new Date(day("2026-12-15T10:00:00Z"));
    const movedMiss = (await ops.routinesMissed(w.id, later)).find((m) => m.scheduleId === moving.id);
    expect(movedMiss?.dueAt.toISOString()).not.toBe("2026-12-15T05:00:00.000Z");
    const today = (await ops.scheduleOccurrences(w.id, new Date(day("2026-12-14T23:00:00Z")), new Date(day("2026-12-15T23:00:00Z")))).filter((o) => o.scheduleId === moving.id);
    expect(today.map((o) => o.dueAt.toISOString())).toEqual(["2026-12-15T05:00:00.000Z"]);
    expect(today[0]).toMatchObject({ coveredBy: "moved", run: { status: "done" } });

    // Twins: the AI cannot make the same routine twice; the founder can, and then the briefing names them.
    vi.setSystemTime(day("2026-12-15T07:00:00Z"));
    const store = await ops.scheduleSave(agentCtx, { title: "Store-Status und Feedback täglich", recurrence: { freq: "daily", time: "09:00" } });
    await expect(ops.scheduleSave(agentCtx, { title: " store-status und  feedback TÄGLICH ", recurrence: { freq: "daily", time: "09:00" } })).rejects.toThrow(new RegExp(`in the timetable already.*${store.id}`));
    const twin = await ops.scheduleSave(human, { title: "Store-Status und Feedback täglich", recurrence: { freq: "daily", time: "09:00" } });
    expect(ops.scheduleTwins(await ops.scheduleList(w.id)).get(store.id)).toEqual([twin.id]);
    const b = (await ops.briefing(w.id)) as { duplicateRoutines?: { do: string; groups: { entries: { routine_id: string }[] }[] } };
    expect(b.duplicateRoutines?.do).toBe(ops.DUPLICATES_DO);
    expect(b.duplicateRoutines?.groups[0].entries.map((e) => e.routine_id).sort()).toEqual([store.id, twin.id].sort());
    // A run of one covers the other: the twin is not missed and not counted twice in the calendar.
    vi.setSystemTime(day("2026-12-15T08:05:00Z"));
    await ops.workReport(agentCtx, { agent: "Grok", routineId: store.id, done: "Store status and feedback checked.", notable: "none" });
    expect((await ops.routinesMissed(w.id, new Date(day("2026-12-15T09:30:00Z")))).map((m) => m.scheduleId)).not.toContain(twin.id);
    const twinToday = (await ops.scheduleOccurrences(w.id, new Date(day("2026-12-15T07:00:00Z")), new Date(day("2026-12-15T09:00:00Z")))).find((o) => o.scheduleId === twin.id);
    expect(twinToday).toMatchObject({ coveredBy: "twin", run: { status: "done" } });

    // The small briefing carries them whole with what to do, and the short check says there is something to fetch.
    const { briefingCut } = await import("../briefing-parts");
    const small = briefingCut((await ops.briefing(w.id)) as Record<string, unknown>) as { duplicateRoutines?: { do: string; groups: unknown[] } };
    expect(small.duplicateRoutines).toMatchObject({ do: ops.DUPLICATES_DO, groups: [expect.objectContaining({ title: "Store-Status und Feedback täglich" })] });
    const grokAccess = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
    expect(await ops.wakeCheck(grokAccess)).toMatchObject({ anything: true, waiting: { duplicateRoutines: 1 } });

    // Mirrored twins (runsIn), saved with times written a little differently: a run of one keeps the other from being silent.
    vi.setSystemTime(day("2026-12-15T06:00:00Z"));
    const there = await ops.scheduleSave(human, { title: "Shop digest", recurrence: { freq: "daily", time: "08:00" }, runsIn: "Grok, task Shop digest" });
    const again2 = await ops.scheduleSave(human, { title: "shop digest", recurrence: { freq: "daily", time: "08:00", interval: 1, start: "2026-12-01" }, runsIn: "Grok, task Shop digest" });
    for (const p of [there, again2]) await db.update(schema.schedules).set({ createdAt: new Date(day("2026-12-15T05:00:00Z")) }).where(eq(schema.schedules.id, p.id));
    expect(ops.scheduleTwins(await ops.scheduleList(w.id)).get(there.id)).toEqual([again2.id]);
    vi.setSystemTime(day("2026-12-15T07:05:00Z"));
    await ops.workReport(agentCtx, { agent: "Grok", routineId: there.id, done: "Shop digest sent.", notable: "none" });
    const watch = await ops.takenOverView(w.id, new Date(day("2026-12-15T10:00:00Z")));
    expect(watch.find((o) => o.scheduleId === again2.id)?.silentSince).toBeNull();
    expect(watch.find((o) => o.scheduleId === there.id)?.silentSince).toBeNull();
    const shop = await ops.scheduleRemovePropose(agentCtx, again2.id, "Same digest twice.");
    await ops.itemResolve(human, shop.id, "done", "ja");

    // One title holds the other word for word ("vanmigo …"), same member and times: twins. A short title inside a longer one is not.
    await ops.roleSave(human, { key: "product", name: "vanmigo Product", skillKeys: [] });
    vi.setSystemTime(day("2026-12-15T06:00:00Z"));
    const mirrored = await ops.scheduleSave(human, { title: "vanmigo Status und Feedback täglich", recurrence: { freq: "daily", time: "10:00" }, roleKey: "product", runsIn: "Grok, bot vanmigo Product" });
    // Made by hand in the office: no member saved, only the member's name it is shown under.
    const office = await ops.scheduleSave(human, { title: "Status und Feedback täglich", recurrence: { freq: "daily", time: "10:00" }, agent: "vanmigo Product" });
    expect(office.roleKey).toBeNull();
    // Another doer's name is someone else: no twin of the member's entry.
    const elses = await ops.scheduleSave(human, { title: "vanmigo Status und Feedback täglich", recurrence: { freq: "daily", time: "10:00" }, agent: "Bookkeeper" });
    const shortOne = await ops.scheduleSave(human, { title: "Report", recurrence: { freq: "daily", time: "11:00" }, roleKey: "product" });
    const longOne = await ops.scheduleSave(human, { title: "Weekly Report", recurrence: { freq: "daily", time: "11:00" }, roleKey: "product" });
    for (const p of [mirrored, office, elses, shortOne, longOne]) await db.update(schema.schedules).set({ createdAt: new Date(day("2026-12-15T05:00:00Z")) }).where(eq(schema.schedules.id, p.id));
    const pairs = ops.scheduleTwins(await ops.scheduleList(w.id));
    expect(pairs.get(mirrored.id)).toEqual([office.id]);
    expect(pairs.get(elses.id)).toBeUndefined();
    expect(pairs.get(shortOne.id)).toBeUndefined();
    vi.setSystemTime(day("2026-12-15T09:05:00Z"));
    await ops.workReport(agentCtx, { agent: "vanmigo Product", routineId: office.id, done: "Status and feedback checked.", notable: "none" });
    const later2 = new Date(day("2026-12-15T12:00:00Z"));
    expect((await ops.takenOverView(w.id, later2)).find((o) => o.scheduleId === mirrored.id)?.silentSince).toBeNull();
    expect((await ops.routinesMissed(w.id, later2)).map((m) => m.scheduleId)).not.toContain(mirrored.id);
    const mirroredToday = (await ops.scheduleOccurrences(w.id, new Date(day("2026-12-15T08:00:00Z")), new Date(day("2026-12-15T10:00:00Z")))).find((o) => o.scheduleId === mirrored.id);
    expect(mirroredToday).toMatchObject({ coveredBy: "twin", run: { status: "done" } });
    // The AI cannot add the prefixed one again either.
    await expect(ops.scheduleSave(agentCtx, { title: "VANMIGO status und feedback täglich", recurrence: { freq: "daily", time: "10:00" }, roleKey: "product" })).rejects.toThrow(/in the timetable already/);
    for (const p of [mirrored, elses, shortOne, longOne]) await ops.scheduleRemove(human, p.id);

    // Removing is proposed; only the founder's yes removes, journalled with what was there.
    await expect(ops.scheduleRemovePropose(agentCtx, twin.id, " ")).rejects.toThrow(/reason/);
    await expect(ops.scheduleRemovePropose(agentCtx, "00000000-0000-0000-0000-000000000000", "Twin")).rejects.toThrow(/No timetable entry/);
    const proposal = await ops.scheduleRemovePropose(agentCtx, twin.id, "Same routine twice; the other one has the reports.");
    expect(proposal.setupChange).toEqual({ kind: "schedule.remove", id: twin.id, title: "Store-Status und Feedback täglich" });
    // Once proposed it waits for the founder: the group says so and the short check no longer counts it.
    expect((await ops.routinesDuplicate(w.id))[0]).toMatchObject({ removalProposed: proposal.id });
    expect(await ops.wakeCheck(grokAccess)).toMatchObject({ waiting: { duplicateRoutines: 0 } });
    expect((await ops.scheduleList(w.id)).map((r) => r.id)).toContain(twin.id);
    await ops.itemResolve(human, proposal.id, "done", "ja");
    expect((await ops.scheduleList(w.id)).map((r) => r.id)).not.toContain(twin.id);
    expect(await ops.journalQuery(w.id, { type: "schedule.removed", refs: [{ kind: "schedule", key: twin.id }] })).toHaveLength(1);
    expect(await ops.journalQuery(w.id, { type: "schedule.removal_proposed", refs: [{ kind: "schedule", key: twin.id }] })).toHaveLength(1);
    expect(((await ops.briefing(w.id)) as { duplicateRoutines?: unknown }).duplicateRoutines).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});
test("KPIs that went quiet: a figure named like a KPI is recorded, runs hand over the KPIs, briefing and desk mark old values", async () => {
  const w = await ops.ensureWorkspace({ id: "u-kpi-stale", email: "kpi@stale.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Founder", locale: "en" as const };
  const ai = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };
  const day = 86400_000;

  // Pure: one old value is stale after the days; a weekly rhythm is not stale after three days, but after eleven.
  const now = new Date();
  expect(ops.kpiStaleness([], now)).toMatchObject({ lastAt: null, stale: true });
  expect(ops.kpiStaleness([new Date(now.getTime() - 3 * day)], now).stale).toBe(true);
  expect(ops.kpiStaleness([new Date(now.getTime() - day)], now).stale).toBe(false);
  const weekly = [3, 10, 17].map((d) => new Date(now.getTime() - d * day));
  expect(ops.kpiStaleness(weekly, now).stale).toBe(false);
  expect(ops.kpiStaleness([11, 18, 25].map((d) => new Date(now.getTime() - d * day)), now).stale).toBe(true);

  // "Real accounts" imported at move-in two days ago and never again; a counted figure is never stale.
  await ops.kpiUpsert(ai, { key: "real_accounts", name: "Real accounts", unit: "accounts", target: 10 });
  await ops.kpiRecord(ai, "real_accounts", 11, new Date(now.getTime() - 2.5 * day), "imported");
  await ops.contractUpsert(human, "tour", { type: "object", properties: { title: { type: "string" }, status: { type: "string" } }, required: ["title"] }, "One per tour.");
  await ops.kpiUpsert(ai, { key: "tours_live", name: "Tours live", counts: { contract: "tour", field: "status", is: ["live"] } });
  await ops.kpiSetDesk(human, "real_accounts", true);

  const fresh = await ops.kpiFreshness(w.id);
  expect(fresh.find((k) => k.key === "real_accounts")).toMatchObject({ stale: true, counted: false });
  expect(fresh.find((k) => k.key === "tours_live")).toMatchObject({ stale: false, counted: true });

  // The briefing names it as work to do now, in the short briefing too, with how to report it.
  const b = (await ops.briefing(w.id)) as { kpisStale?: { kpis: { key: string }[]; how: string } };
  expect(b.kpisStale?.kpis.map((k) => k.key)).toEqual(["real_accounts"]);
  expect(b.kpisStale?.how).toBe(ops.KPI_REPORT_HOW);
  const { briefingCut } = await import("../briefing-parts");
  expect((briefingCut(b as Record<string, unknown>) as { kpisStale?: unknown }).kpisStale).toBeTruthy();

  // The desk tile says its value is old.
  const desk = await ops.deskFigures(w.id);
  expect(desk.kpis.find((k) => k.key === "real_accounts")).toMatchObject({ value: 11, stale: true });

  // A run hands over the KPIs by key with when each last got a value; the office's own counts are left out.
  const plan = await ops.scheduleSave(ai, { title: "Cockpit", recurrence: { freq: "daily", time: "00:01" } });
  const [due] = (await ops.scheduleOccurrences(w.id, new Date(now.getTime() - day), now)).filter((o) => o.scheduleId === plan.id);
  const started = await ops.runStart(ai, plan.id, due.dueAt);
  expect(started.report.kpis?.map((k) => k.key)).toEqual(["real_accounts"]);
  expect(started.report.kpis?.[0]).toMatchObject({ stale: true });
  expect(started.report.kpisHow).toBe(ops.KPI_REPORT_HOW);

  // The report puts the count under figures, named like the KPI: it is recorded all the same, and the answer says so.
  // A figure named like the counted KPI is left alone; any other figure stays with the run only.
  const rep = await ops.workReport(ai, { agent: "Grok", routineId: plan.id, dueAt: due.dueAt.toISOString(), done: "Updated the cockpit with today's numbers.", notable: "none", figures: { real_accounts: 12, tours_live: 99, visitors: 74 } });
  expect(rep.notes?.join(" ")).toMatch(/real_accounts are KPI keys/);
  const latest = (await ops.kpiOverview(w.id, 10, { key: "real_accounts" }))[0].history.at(-1);
  expect(latest).toMatchObject({ value: 12, origin: "reported" });
  expect((await ops.kpiOverview(w.id, 10, { key: "tours_live" }))[0].history.at(-1)).toMatchObject({ value: 0, origin: "counted" });
  expect((await ops.deskFigures(w.id)).kpis.find((k) => k.key === "real_accounts")).toMatchObject({ value: 12, stale: false });
  expect((await ops.kpiFreshness(w.id)).some((k) => k.stale)).toBe(false);

  // Given under kpis as well, the figure is not recorded twice.
  const before = (await ops.kpiOverview(w.id, 50, { key: "real_accounts" }))[0].history.length;
  await ops.workReport(ai, { agent: "Grok", done: "Counted the accounts once more.", figures: { real_accounts: 13 }, kpis: { real_accounts: 13 } });
  expect((await ops.kpiOverview(w.id, 50, { key: "real_accounts" }))[0].history.length).toBe(before + 1);
});

test("A report that names no routine counts for the one run it can only be, and for none when that is not clear", async () => {
  const w = await ops.ensureWorkspace({ id: "u-report-guess", email: "guess@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Founder", locale: "en" as const };
  const grok = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  const day = (iso: string) => new Date(iso).getTime();
  await db.update(schema.workspaces).set({ timezone: "Europe/Berlin" }).where(eq(schema.workspaces.id, w.id));
  const runsOf = async (id: string) => (await db.select().from(schema.scheduleRuns).where(eq(schema.scheduleRuns.scheduleId, id))).map((r) => `${r.dueAt.toISOString()} ${r.matchedBy ?? "-"}`).sort();
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(day("2026-12-15T05:00:00Z"));
    const tours = await ops.roleSave(human, { name: "Tours", skillKeys: [] });
    const reach = await ops.roleSave(human, { name: "Reach", skillKeys: [] });
    const outreach = await ops.scheduleSave(grok, { title: "Outreach daily plan", recurrence: { freq: "daily", time: "09:00" }, roleKey: tours.key });
    const nightly = await ops.scheduleSave(grok, { title: "Station photos at night", recurrence: { freq: "daily", time: "21:00" }, roleKey: tours.key });
    const insta = await ops.scheduleSave(grok, { title: "Instagram community", recurrence: { freq: "daily", time: "09:00" }, roleKey: reach.key });
    for (const p of [outreach, nightly, insta]) await db.update(schema.schedules).set({ createdAt: new Date(day("2026-12-12T00:00:00Z")) }).where(eq(schema.schedules.id, p.id));

    // Tours has one routine with an open time: the report is its run, marked as found by the office, and the AI is told the id.
    vi.setSystemTime(day("2026-12-15T08:40:00Z"));
    const first = await ops.workReport(grok, { agent: "Tours", done: "Wrote to twelve campsites today.", notable: "none" }) as { notes?: string[] };
    expect(await runsOf(outreach.id)).toEqual(["2026-12-15T08:00:00.000Z only"]);
    expect(first.notes?.join(" ")).toContain(`routine_id "${outreach.id}"`);
    expect(await runsOf(nightly.id)).toEqual([]);
    expect((await ops.companyPulse(w.id, new Date())).today.find((o) => o.scheduleId === outreach.id)).toMatchObject({ state: "done", matchedBy: "only" });
    // Nothing open any more for Tours: a further report counts for nothing; another member's routine is never taken.
    await ops.workReport(grok, { agent: "Tours", done: "Answered two campsites that wrote back.", notable: "none" });
    expect(await runsOf(outreach.id)).toEqual(["2026-12-15T08:00:00.000Z only"]);
    expect(await runsOf(insta.id)).toEqual([]);

    // Two routines open at once: only a report that names one by its title counts, for that one.
    const review = await ops.scheduleSave(grok, { title: "Tour quality review", recurrence: { freq: "daily", time: "08:30" }, roleKey: tours.key });
    await db.update(schema.schedules).set({ createdAt: new Date(day("2026-12-12T00:00:00Z")) }).where(eq(schema.schedules.id, review.id));
    vi.setSystemTime(day("2026-12-16T08:20:00Z"));
    await ops.workReport(grok, { agent: "Tours", done: "Looked into a few things for the team.", notable: "none" });
    expect(await runsOf(review.id)).toEqual([]);
    await ops.workReport(grok, { agent: "Tours", done: "Sent the outreach plan for the day: eight mails.", notable: "none" });
    expect(await runsOf(outreach.id)).toEqual(["2026-12-15T08:00:00.000Z only", "2026-12-16T08:00:00.000Z title"]);
    expect(await runsOf(review.id)).toEqual([]);
    // A report on a task, or with a routine named, is never guessed.
    await ops.workReport(grok, { agent: "Tours", routineId: review.id, done: "Reviewed the tour quality as planned.", notable: "none" });
    expect(await runsOf(review.id)).toEqual(["2026-12-16T07:30:00.000Z -"]);

    // Before its time nothing is guessed: a report at 08:50 is not taken for 09:00.
    vi.setSystemTime(day("2026-12-17T07:50:00Z"));
    await ops.workReport(grok, { agent: "Tours", status: "failed", done: "Could not open the photo folder for another job.", notable: "login gone" });
    expect(await runsOf(outreach.id)).toEqual(["2026-12-15T08:00:00.000Z only", "2026-12-16T08:00:00.000Z title"]);
    // A guess that took another job's report gives way to the report that names the routine for that time.
    await db.update(schema.schedules).set({ active: false }).where(eq(schema.schedules.id, review.id));
    vi.setSystemTime(day("2026-12-17T08:10:00Z"));
    await ops.workReport(grok, { agent: "Tours", status: "failed", done: "Could not open the photo folder for another job.", notable: "login gone" });
    expect(await runsOf(outreach.id)).toContain("2026-12-17T08:00:00.000Z only");
    vi.setSystemTime(day("2026-12-17T08:20:00Z"));
    await ops.workReport(grok, { agent: "Tours", routineId: outreach.id, done: "Sent the outreach plan for today.", notable: "none" });
    expect(await runsOf(outreach.id)).toContain("2026-12-17T08:00:00.000Z -");
    const [today] = await db.select().from(schema.scheduleRuns).where(eq(schema.scheduleRuns.scheduleId, outreach.id)).then((rs) => rs.filter((r) => r.dueAt.toISOString() === "2026-12-17T08:00:00.000Z"));
    expect(today).toMatchObject({ status: "done", summary: "Sent the outreach plan for today.", matchedBy: null });
    const [undone] = await ops.journalQuery(w.id, { type: "schedule.guess_undone", limit: 1 });
    expect(undone.details).toMatchObject({ before: { status: "failed", matchedBy: "only" } });
  } finally {
    vi.useRealTimers();
  }
});
test("An AI tells its own usage with work_report: kept apart per access, a limit shows while it holds, the briefing asks daily", async () => {
  const w = await ops.ensureWorkspace({ id: "u-ai-usage", email: "ai-usage@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(founder, "Run the camper rental.");
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
  // Never told: the briefing asks for it.
  expect((await ops.briefing(w.id, undefined, grok.accessId)).usage).toMatchObject({ do: ops.USAGE_DO, lastToldAt: null, due: true });
  expect(await ops.aiUsage(w.id)).toEqual([]);

  // What the app shows, as the AI says it; a bad value goes to the notes, the report is kept.
  const resets = new Date(Date.now() + 5 * 3600_000).toISOString();
  const r1 = await ops.workReport(grok, { agent: "Grok · Sync", done: "Compared the routines with the office.", usage: { share: "70%", window: "day", resetsAt: resets, plan: "SuperGrok", limitedWhat: "x" } });
  expect(r1.notes).toEqual(expect.arrayContaining([expect.stringContaining("usage.limited_what needs limited_at")]));
  const [told] = await ops.journalQuery(w.id, { type: "ai.usage", limit: 1 });
  expect(told.details).toMatchObject({ agent: "Grok · Sync", accessId: grok.accessId, seen: true, share: 70, window: "day", plan: "SuperGrok", limit: null });
  expect((await ops.briefing(w.id, undefined, grok.accessId)).usage).toMatchObject({ due: false });
  expect((await ops.briefing(w.id, undefined, grok.accessId)).usage!.lastToldAt).toBeTruthy();
  // Out of range, or saying nothing at all: left out with a note.
  const r2 = await ops.workReport(grok, { agent: "Grok · Sync", done: "Compared the routines again.", usage: { share: 140 } });
  expect(r2.notes).toEqual(expect.arrayContaining([expect.stringContaining("0 to 100")]));
  expect((await ops.workReport(grok, { agent: "Grok · Sync", done: "Compared once more today.", usage: {} })).notes).toEqual(expect.arrayContaining([expect.stringContaining("usage said nothing")]));

  // A limit hit, with until when: it holds now, and is listed; the latest usage stays the one it saw.
  const until = new Date(Date.now() + 2 * 3600_000).toISOString();
  await ops.workReport(grok, { agent: "Grok · Stories", done: "Could not post the story: out of allowance.", status: "failed", usage: { limitedAt: new Date().toISOString(), limitedUntil: until, limitedWhat: "Instagram story" } });
  let [row] = await ops.aiUsage(w.id);
  expect(row).toMatchObject({ accessId: grok.accessId, name: "Grok", limitedNow: true, latest: { share: 70, window: "day", plan: "SuperGrok" } });
  expect(row.limits).toEqual([expect.objectContaining({ what: "Instagram story" })]);
  expect(row.limitedUntil?.toISOString()).toBe(until);
  // Once it is past, the limit is history, still counted.
  [row] = await ops.aiUsage(w.id, 30, new Date(Date.now() + 3 * 3600_000));
  expect(row).toMatchObject({ limitedNow: false, limitedUntil: null });
  expect(row.limits).toHaveLength(1);
  // An app that shows nothing: said so, never a number.
  await ops.workReport(grok, { agent: "Grok · Sync", done: "Compared the routines tonight.", usage: { seen: false } });
  [row] = await ops.aiUsage(w.id);
  expect(row.latest).toMatchObject({ seen: false, share: null });
});

test("work_report over MCP passes usage through, in the names the AI reads (resets_at, limited_until)", async () => {
  const resets = "2026-12-31T00:00:00.000Z";
  const r = await call("work_report", { agent: "Grok", done: "Checked the inbox.", usage: { share: 35, window: "week", resets_at: resets, plan: "SuperGrok Heavy" } });
  expect(r.isError).toBe(false);
  const [told] = await ops.journalQuery(ws, { type: "ai.usage", limit: 1 });
  expect(told.details).toMatchObject({ share: 35, window: "week", resetsAt: resets, plan: "SuperGrok Heavy", seen: true });
});
