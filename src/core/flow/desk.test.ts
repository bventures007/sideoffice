import { eq } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import { getDb, schema as s } from "@/db";
import { mcpClient } from "../mcp";
import * as ops from "../ops";
import { ws } from "./setup";

test("The desk: the figures the human chose with how they moved, the projects by how far they are, and the co-founder's work by day", async () => {
  const w = await ops.ensureWorkspace({ id: "u-desk-board", email: "board@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.hire(human, { sells: "Coffee", takes: ["shipping"], systems: [] });
  const now = new Date();
  const ago = (days: number) => new Date(now.getTime() - days * 86400_000);

  // Until the human chooses, the desk shows the first figures that have a value.
  expect((await ops.deskBoard(w.id)).kpis).toEqual([]);
  await ops.kpiRecord(bot, "open_orders", 10, ago(10));
  await ops.kpiRecord(bot, "open_orders", 8, ago(3));
  await ops.kpiRecord(bot, "open_orders", 14, ago(1));
  await ops.kpiSetTarget(human, "open_orders", 12);
  let board = await ops.deskBoard(w.id);
  expect(board.chosen).toBe(false);
  expect(board.kpis.map((k) => k.key)).toEqual(["open_orders"]);

  // A choice is the human's, is journalled with what was chosen before, and has a ceiling.
  await expect(ops.kpiSetDesk(human, "nope", true)).rejects.toThrow(/does not exist/);
  await ops.kpiSetDesk(human, "open_orders", true);
  await ops.kpiSetDesk(human, "ship_within_24h", true);
  const [chose] = await ops.journalQuery(w.id, { type: "kpi.desk_on", refs: [{ kind: "kpi", key: "ship_within_24h" }], limit: 1 });
  expect(chose.details).toMatchObject({ onDesk: true, before: ["open_orders"] });
  const more = (await ops.kpiKeys(w.id)).filter((k) => k.active && !["open_orders", "ship_within_24h"].includes(k.key)).map((k) => k.key);
  await ops.kpiAddTemplates(human, ["revenue_per_day", "gross_margin", "stock_value", "open_tickets", "orders_per_day"]);
  for (const key of ["revenue_per_day", "gross_margin", "stock_value", "open_tickets"]) await ops.kpiSetDesk(human, key, true);
  await expect(ops.kpiSetDesk(human, "orders_per_day", true)).rejects.toThrow(/at most 6/);
  await ops.kpiSetDesk(human, "open_tickets", false);
  // The co-founder sets the desk too, directly and with its reason, through the tool; the ceiling holds for it as well.
  const deskTool = (await mcpClient({ ...human, actor: "agent:Test" })).client;
  const off = await deskTool.callTool({ name: "kpi_desk", arguments: { key: "stock_value", on: false, reason: "The plan's goal this quarter is speed, not stock." } });
  expect(JSON.parse((off.content as { text: string }[])[0].text)).toMatchObject({ key: "stock_value", onDesk: false });
  const [took] = await ops.journalQuery(w.id, { type: "kpi.desk_off", refs: [{ kind: "kpi", key: "stock_value" }], limit: 1 });
  expect(took).toMatchObject({ actor: "agent:Test", details: expect.objectContaining({ reason: "The plan's goal this quarter is speed, not stock." }) });
  await deskTool.callTool({ name: "kpi_desk", arguments: { key: "stock_value" } });
  expect((await ops.kpiOverview(w.id, 1, { key: "stock_value" }))[0].onDesk).toBe(true);
  expect(more.length).toBeGreaterThan(0);

  board = await ops.deskBoard(w.id, { period: "week" });
  expect(board.chosen).toBe(true);
  expect(board.kpis).toHaveLength(5); // chosen ones are shown even without a value
  const open = board.kpis.find((k) => k.key === "open_orders")!;
  // Against the period before: the last value before the week began was 10, now it is 14, above the target of 12.
  expect(open).toMatchObject({ value: 14, change: 4, changePercent: 40, onTarget: false });
  expect(open.points.map((p) => p.value)).toEqual([8, 14]);
  expect(board.kpis.find((k) => k.key === "gross_margin")).toMatchObject({ value: null, change: null, onTarget: null });
  // Over a month all three values are in the period, and it moved from the first of them.
  expect((await ops.deskBoard(w.id, { period: "month" })).kpis.find((k) => k.key === "open_orders")).toMatchObject({ change: 4 });

  // Projects: begun is one with a step behind it, what comes next has none, and what was closed this week is named with its result.
  const running = await ops.projectSave(bot, { title: "Christmas", goal: "Sell the sets", steps: [{ title: "Sets", due: "2020-01-01" }, { title: "Newsletter", due: "2020-01-02" }] });
  await ops.projectStep(bot, running.id, running.steps[0].id, "done");
  await ops.projectSave(bot, { title: "Second supplier", goal: "Never short again", steps: [{ title: "Ask three", due: "2031-01-01" }] });
  const boxes = await ops.projectSave(bot, { title: "Boxes", steps: [{ title: "Order" }] });
  await ops.projectStep(bot, boxes.id, boxes.steps[0].id, "done");
  await ops.projectClose(bot, boxes.id, "done", "9 % cheaper.");
  board = await ops.deskBoard(w.id);
  expect(board.projects.running).toMatchObject([{ title: "Christmas", done: 1, of: 2, next: { title: "Newsletter" }, late: [{ title: "Newsletter" }] }]);
  expect(board.projects.next).toMatchObject([{ title: "Second supplier", starts: "2031-01-01", goal: "Never short again" }]);
  expect(board.projects.finished).toMatchObject([{ title: "Boxes", result: "9 % cheaper." }]);
  expect(board.projects.stepsDone).toBe(2);
  // What was finished stays on the desk after its week, the last ones first, up to a ceiling; its steps count only that week.
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  await (await getDb()).update(schema.projects).set({ closedAt: ago(20) }).where(eq(schema.projects.id, boxes.id));
  for (let n = 1; n <= ops.DESK_PROJECTS.finished; n++) {
    const p = await ops.projectSave(bot, { title: `Done ${n}`, steps: [{ title: "Do" }] });
    await ops.projectClose(bot, p.id, "done", "Fine.");
  }
  board = await ops.deskBoard(w.id);
  expect(board.projects.finished).toHaveLength(ops.DESK_PROJECTS.finished);
  expect(board.projects.finished[0].title).toBe(`Done ${ops.DESK_PROJECTS.finished}`);
  expect(board.projects.finished.map((p) => p.title)).not.toContain("Boxes");
  expect(board.projects.stepsDone).toBe(1);

  // The co-founder's work is its own journal entries, without the recorded figures and without the questions it asked.
  await ops.itemCreate(bot, { direction: "to_human", kind: "request", title: "Which address?" });
  expect(board.work.every((e) => e.actor === "agent:Test")).toBe(true);
  expect(board.work.map((e) => e.type)).toEqual(expect.arrayContaining(["project.done", "project.step_done"]));
  const types = (await ops.deskBoard(w.id)).work.map((e) => e.type);
  expect(types).not.toContain("kpi.recorded");
  expect(types.some((ty) => ty?.startsWith("inbox."))).toBe(false);
  // Another company's desk shows nothing of this one.
  const other = await ops.ensureWorkspace({ id: "u-desk-board-2", email: "board2@b.c" }, "en");
  expect(await ops.deskBoard(other.id)).toMatchObject({ kpis: [], work: [], projects: { running: [], next: [], finished: [] } });
});
test("The desk's timetable: what was just done, what is due now and what comes, with the calendar's dates", async () => {
  const w = await ops.ensureWorkspace({ id: "u-desk-timetable", email: "timetable@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  expect((await ops.deskBoard(w.id)).timetable).toEqual({ past: [], now: [], next: [] });
  const plan = await ops.scheduleSave(bot, { title: "Check orders", agent: "Ops", instructions: "Look at the new orders.", recurrence: { freq: "daily", time: "06:00" } });
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  await (await getDb()).update(schema.schedules).set({ createdAt: new Date(Date.now() - 3 * 86400_000) }).where(eq(schema.schedules.id, plan.id));
  let board = await ops.deskBoard(w.id);
  // A series stands once among what comes, with its next time, and once among what is due.
  expect(board.timetable.next.filter((n) => n.title === "Check orders")).toHaveLength(1);
  expect(board.timetable.next[0].at.getTime()).toBeGreaterThan(Date.now());
  expect(board.timetable.now).toMatchObject([{ title: "Check orders", state: "due" }]);

  // Reported, a run is what was just done, with its summary.
  const due = (await ops.scheduleDue(w.id)).dueNow.filter((d) => d.scheduleId === plan.id).at(-1)!;
  const run = await ops.runStart(bot, plan.id, due.dueAt);
  expect((await ops.deskBoard(w.id)).timetable.now[0]).toMatchObject({ title: "Check orders", state: "running" });
  await ops.runFinish(bot, run.runId, "done", "Checked 6 orders, all fine.", { notable: "none" });
  board = await ops.deskBoard(w.id);
  expect(board.timetable.past[0]).toMatchObject({ title: "Check orders", status: "done", summary: "Checked 6 orders, all fine." });

  // A date of the company's calendar today, for the whole day, is among what comes while the day lasts.
  await ops.calendarSave(human, { name: "Fairs" });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: w.timezone }).format(new Date());
  await ops.calendarEntrySave(human, { calendar: "fairs", title: "Trade fair", date: today });
  board = await ops.deskBoard(w.id);
  expect(board.timetable.next[0]).toMatchObject({ kind: "date", title: "Trade fair", allDay: true, calendar: "Fairs" });
});
test("The quick choice of figures on the desk: one click puts a figure there, also one the company does not have yet", async () => {
  const w = await ops.ensureWorkspace({ id: "u-desk-choice", email: "choice@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.hire(human, { sells: "Coffee", takes: ["shipping"], systems: [] });
  let choices = await ops.deskKpiChoices(w.id);
  expect(choices).toMatchObject({ max: ops.DESK_KPIS, chosen: [] });
  expect(choices.mine.map((k) => k.key)).toContain("open_orders");
  // The library offers what the company does not have, of its own collection only, in its language.
  expect(choices.library.find((k) => k.key === "revenue_per_day")).toMatchObject({ name: "Revenue per day", category: "finance" });
  expect(choices.library.some((k) => choices.mine.some((m) => m.key === k.key))).toBe(false);
  const { KPI_TEMPLATES } = await import("../kpi-templates");
  const foreign = KPI_TEMPLATES.find((k) => k.pack === "growth")!;
  expect(choices.library.some((k) => k.key === foreign.key)).toBe(false);
  await expect(ops.kpiSetDesk(human, foreign.key, true)).rejects.toThrow(/does not exist/);

  // A figure from the library is added and put on the desk in one step; both are in the journal.
  await ops.kpiSetDesk(human, "revenue_per_day", true);
  await ops.kpiSetDesk(human, "open_orders", true);
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "kpi", key: "revenue_per_day" }], limit: 5 })).map((e) => e.type).sort()).toEqual(["kpi.added", "kpi.desk_on"]);
  choices = await ops.deskKpiChoices(w.id);
  expect(choices.chosen.map((k) => k.key).sort()).toEqual(["open_orders", "revenue_per_day"]);
  expect(choices.library.some((k) => k.key === "revenue_per_day")).toBe(false);
  // It lies on the desk at once, without a value until the co-founder records one.
  expect((await ops.deskBoard(w.id)).kpis.map((k) => [k.key, k.value]).sort()).toEqual([["open_orders", null], ["revenue_per_day", null]]);
  await ops.kpiSetDesk(human, "revenue_per_day", false);
  expect((await ops.deskKpiChoices(w.id)).mine.map((k) => k.key)).toContain("revenue_per_day");
});
test("The app speaks the language of the person's own account, whatever a device says", async () => {
  expect(await ops.ownerLocale("u-nobody-here")).toBeNull();
  const w = await ops.ensureWorkspace({ id: "u-own-locale", email: "locale@b.c" }, "de");
  expect(await ops.ownerLocale("u-own-locale")).toBe("de");
  // Signing in again from a device set to English changes nothing; only the person's own choice does.
  await ops.ensureWorkspace({ id: "u-own-locale", email: "locale@b.c" }, "en");
  expect(await ops.ownerLocale("u-own-locale")).toBe("de");
  await ops.setWorkspaceLocale({ workspaceId: w.id, actor: "human:Test", locale: "de" }, "en");
  expect(await ops.ownerLocale("u-own-locale")).toBe("en");
});
test("Whether the co-founder is there is read off its accesses: never, right now, within a day, or longer ago", async () => {
  const w = await ops.ensureWorkspace({ id: "u-presence", email: "presence@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  expect(await ops.cofounderPresence(w.id)).toMatchObject({ state: "never", lastSeen: null, agents: [], recent: [] });
  const token = await ops.createAgentToken(human, "Claude", "write");
  // An access nobody has used yet is not a co-founder who was here.
  expect(await ops.cofounderPresence(w.id)).toMatchObject({ state: "never", agents: [{ name: "Claude", lastUsedAt: null }] });
  const ctx = await ops.resolveAgentToken(token);
  expect(ctx).not.toBeNull();
  const here = await ops.cofounderPresence(w.id);
  expect(here.state).toBe("now");
  // Read against a later clock: the same call was "recent" some hours on and "away" after days.
  expect((await ops.cofounderPresence(w.id, new Date(here.lastSeen!.getTime() + 3 * 3600_000))).state).toBe("recent");
  expect((await ops.cofounderPresence(w.id, new Date(here.lastSeen!.getTime() + 3 * 86400_000))).state).toBe("away");
  // The card names the last things it did, its own entries only and without recorded figures.
  await ops.kpiAddTemplates(human, ["open_orders"]);
  await ops.kpiRecord(ctx!, "open_orders", 4);
  await ops.journalWriteChecked(ctx!, "action", "Checked six orders", {}, { type: "order.checked" });
  expect((await ops.cofounderPresence(w.id)).recent.map((e) => e.summary)).toEqual(["Checked six orders"]);
  // While it works the desk says what it is at: the tool it called last, at work for two minutes, then quiet.
  const { client } = await mcpClient(ctx!);
  await client.callTool({ name: "briefing", arguments: {} });
  const at = await ops.cofounderPresence(w.id);
  expect(at).toMatchObject({ activity: "working", lastTool: "briefing" });
  expect((await ops.cofounderPresence(w.id, new Date(at.lastSeen!.getTime() + ops.PRESENCE.workingMs + 1000))).activity).toBe("quiet");
  expect((await ops.cofounderPresence(w.id, new Date(at.lastSeen!.getTime() + ops.PRESENCE.quietMs + 1000))).activity).toBe("none");
  // The rhythm it wakes itself in, read off its briefings: calls within minutes are one visit, three visits
  // about the same apart are a rhythm, with when it is due and whether it is overdue.
  expect(at.rhythm).toBeNull();
  const t0 = Date.now() + 86400_000; // after the briefing above, which was its first visit
  for (const m of [0, 2, 30, 61, 90]) await ops.agentAt(ctx!, "briefing", new Date(t0 + m * 60_000));
  const rhythm = (await ops.cofounderPresence(w.id, new Date(t0 + 100 * 60_000))).rhythm;
  expect(rhythm).toMatchObject({ everyMinutes: 30, late: false });
  expect(rhythm!.next.getTime()).toBe(t0 + 120 * 60_000);
  expect((await ops.cofounderPresence(w.id, new Date(t0 + 160 * 60_000))).rhythm!.late).toBe(true);
  expect(ops.visitRhythm([0, 150, 180].map((m) => new Date(t0 + m * 60_000)))).toBeNull();
  // Visits that answered a knock or the founder are not its pulse: a half-hourly beat with knocks in between stays
  // half-hourly, and the knock-answered visit does not move when the next beat is due.
  const at0 = (m: number) => new Date(t0 + m * 60_000);
  const beat = ops.visitRhythm([0, 30, 34, 50, 60].map(at0), at0(65), [32, 48].map(at0));
  expect(beat).toMatchObject({ everyMinutes: 30, late: false });
  expect(beat!.next.getTime()).toBe(at0(90).getTime());
  expect(ops.visitRhythm([0, 10, 20].map(at0), at0(25), [9, 19].map(at0))).toBeNull();
    // A note on its own access only, never another workspace's.
  await ops.agentAt({ ...ctx!, workspaceId: ws }, "record_save");
  expect((await ops.cofounderPresence(w.id)).lastTool).toBe("briefing");
});
test("The phone app looks back on what was decided, a page at a time without gaps or doubles", async () => {
  const w = await ops.ensureWorkspace({ id: "app-decided-pages", name: "Rückblick" });
  const agent = { workspaceId: w.id, actor: "agent:Grok", locale: "de" as const };
  const human = { workspaceId: w.id, actor: "human:Demo", locale: "de" as const };
  const n = ops.APP.decided * 2 + 3;
  for (let i = 0; i < n; i++) {
    const it = await ops.itemCreate(agent, { direction: "to_human", kind: "approval", title: `Freigabe ${i}` });
    await ops.itemResolve(human, it.id, i % 2 ? "done" : "declined", "");
  }
  // Still open is not decided.
  await ops.itemCreate(agent, { direction: "to_human", kind: "approval", title: "Noch offen" });
  const seen: string[] = [];
  let after: string | undefined;
  for (let page = 0; page < 5; page++) {
    const p = await ops.decidedList(w.id, { after });
    seen.push(...p.decided.map((d) => d.id));
    for (let k = 1; k < p.decided.length; k++) expect(new Date(p.decided[k - 1].decidedAt).getTime()).toBeGreaterThanOrEqual(new Date(p.decided[k].decidedAt).getTime());
    if (!p.nextCursor) break;
    after = p.nextCursor;
  }
  expect(seen).toHaveLength(n);
  expect(new Set(seen).size).toBe(n);
  // A bookmark that is no bookmark starts from the top.
  expect((await ops.decidedList(w.id, { after: "nonsense" })).decided).toHaveLength(ops.APP.decided);
});
test("The phone app reads and answers the desk through its own door, signed in by token", async () => {
  const me = await import("@/app/api/app/me/route");
  const decisions = await import("@/app/api/app/decisions/route");
  const decide = await import("@/app/api/app/decisions/[id]/route");
  const conversation = await import("@/app/api/app/conversation/route");
  const takeBack = await import("@/app/api/app/conversation/[id]/route");
  const feed = await import("@/app/api/app/feed/route");
  const contacts = await import("@/app/api/app/contacts/route");
  const contact = await import("@/app/api/app/contacts/[key]/route");
  const req = (path: string, init: RequestInit & { token?: string | null } = {}) =>
    new Request(`https://cofounder.example/api/app/${path}`, { ...init, headers: { "accept-language": "de", ...(init.token === null ? {} : { authorization: `Bearer ${init.token ?? "dev"}` }), ...(init.body ? { "content-type": "application/json" } : {}) } });
  const none = { params: Promise.resolve({}) } as { params: Promise<Record<string, never>> };

  // Without a token, or with one that does not hold, nothing opens.
  expect((await me.GET(req("me", { token: null }), none)).status).toBe(401);
  expect((await me.GET(req("me", { token: "falsch" }), none)).status).toBe(401);
  // The preflight of the app's web build answers without a session; no cookie is ever involved.
  expect(me.OPTIONS().headers.get("access-control-allow-headers")).toContain("authorization");

  // The app never makes a company: a person without one is sent to the web, and nothing is created.
  if (!(await ops.ownWorkspace("dev-user"))) {
    const lost = await me.GET(req("me"), none);
    expect(lost.status).toBe(404);
    expect(await lost.json()).toEqual({ error: "no_company" });
    expect(await ops.ownWorkspace("dev-user")).toBeNull();
  }
  // The company is made on the web (`requireOwn`), and from then on the app opens it.
  const own = await ops.ensureWorkspace({ id: "dev-user", name: "Demo" });
  expect((await ops.ownWorkspace("dev-user"))?.id).toBe(own.id);

  // Asking for a sandbox one does not have opens the own company.
  const head = await me.GET(new Request(req("me"), { headers: { authorization: "Bearer dev", "x-cofounder-company": "sandbox" } }), none);
  expect(head.status).toBe(200);
  expect(head.headers.get("set-cookie")).toBeNull();
  const home = await head.json();
  expect(home).toMatchObject({ demo: false, sandbox: false, hasSandbox: false, sandboxName: null, decisionsOpen: 0, cofounder: { state: "never" }, you: { name: "Demo" } });
  const agentCtx = { workspaceId: own.id, actor: "agent:Grok", locale: "de" as const };
  const human = { workspaceId: own.id, actor: "human:Demo", locale: "de" as const };

  // What waits: the oldest first, with the files that hang on it.
  const older = await ops.itemCreate(agentCtx, { direction: "to_human", kind: "approval", title: "Rabatt 15 % für Stammkunden?" });
  const file = await ops.fileStore(agentCtx, { name: "entwurf.txt", mime: "text/plain", bytes: new TextEncoder().encode("Newsletter"), origin: "agent" });
  const newer = await ops.itemCreate(agentCtx, { direction: "to_human", kind: "request", title: "Wann passt ein Anruf?", files: [file.id] });
  expect(ops.appDecisions).toBeTypeOf("function");
  const open = (await (await decisions.GET(req("decisions"), none)).json()).decisions;
  expect(open.map((d: { id: string }) => d.id)).toEqual([older.id, newer.id]);
  expect(open[0]).toMatchObject({ kind: "approval", from: "cofounder", files: [] });
  expect(open[1].files).toEqual([{ id: file.id, name: "entwurf.txt", mime: "text/plain" }]);
  expect((await ops.appHome(own.id)).decisionsOpen).toBe(2);
  // A note is listed to be marked read but counted nowhere; the phone counts what the desk and the sidebar count.
  const note = await ops.itemCreate(agentCtx, { direction: "to_human", kind: "info", title: "Der Shop war kurz offline." });
  const later = await ops.itemCreate(agentCtx, { direction: "to_human", kind: "request", title: "Logo heller?", canWait: true });
  expect(await ops.appHome(own.id)).toMatchObject({ decisionsOpen: 3, canWait: 1, carry: 0 });
  expect((await ops.appHome(own.id)).decisionsOpen).toBe((await ops.founderWaiting(own.id)).count);
  expect((await ops.appHome(own.id)).decisionsOpen).toBe((await ops.founderWaiting(own.id)).count);
  expect((await ops.appDecisions(own.id)).find((d) => d.id === later.id)).toMatchObject({ canWait: true });
  await ops.itemResolve(human, note.id, "done", "");
  await ops.itemWithdraw(agentCtx, later.id, "Selbst entschieden.");

  // A no with its reason, and an answer in words: the same itemResolve as the desk, journalled as the human.
  const id = (v: string) => ({ params: Promise.resolve({ id: v }) });
  const no = await decide.POST(req(`decisions/${older.id}`, { method: "POST", body: JSON.stringify({ status: "declined", reason: "Zu teuer" }) }), id(older.id));
  expect(await no.json()).toEqual({ ok: true });
  expect((await ops.itemGet(own.id, older.id))?.status).toBe("declined");
  await decide.POST(req(`decisions/${newer.id}`, { method: "POST", body: JSON.stringify({ response: "Dienstag ab 14 Uhr" }) }), id(newer.id));
  expect(await ops.itemGet(own.id, newer.id)).toMatchObject({ status: "done", response: "Dienstag ab 14 Uhr" });
  // Answering twice is the expected refusal, in words.
  const again = await decide.POST(req(`decisions/${newer.id}`, { method: "POST", body: "{}" }), id(newer.id));
  expect(again.status).toBe(400);
  expect((await again.json()).error).toContain("not found");
  expect(await ops.appDecisions(own.id)).toEqual([]);

  // Looking back: what was decided, newest first, a note left out; one decision whole with its reason and what came of it.
  const decidedRoute = await import("@/app/api/app/decisions/decided/route");
  const back = await (await decidedRoute.GET(req("decisions/decided"), none)).json();
  expect(back.decided.map((d: { id: string }) => d.id).sort()).toEqual([older.id, newer.id, later.id].sort());
  expect(back.decided.find((d: { id: string }) => d.id === older.id)).toMatchObject({ outcome: "no", kind: "approval", from: "cofounder" });
  expect(back.decided.find((d: { id: string }) => d.id === newer.id)).toMatchObject({ outcome: "answered", response: "Dienstag ab 14 Uhr" });
  expect(back.decided.find((d: { id: string }) => d.id === later.id)).toMatchObject({ outcome: "withdrawn", response: null });
  expect(back.nextCursor).toBeNull();
  const whole = await (await decide.GET(req(`decisions/${older.id}`), id(older.id))).json();
  expect(whole).toMatchObject({ outcome: "no", decidedBy: "you", reason: "Zu teuer", followUps: [] });
  expect((await ops.decisionWhole(own.id, newer.id)).files).toMatchObject([{ id: file.id, name: "entwurf.txt", mime: "text/plain" }]);
  expect((await decide.GET(req(`decisions/${note.id}`), id(note.id))).status).toBe(400);
  const rule = await ops.rulePropose(agentCtx, { key: "app_decided_test", title: "Rabatt höchstens", kind: "value", value: 10, unit: "%", reason: "Damit es klar ist." });
  await ops.itemResolve(human, rule.id, "done", "");
  const yes = await ops.decisionWhole(own.id, rule.id);
  expect(yes).toMatchObject({ outcome: "yes", decidedBy: "you" });
  expect(yes.followUps.length).toBeGreaterThan(0);
  expect(yes.followUps.every((e) => !e.type?.startsWith("inbox."))).toBe(true);
  // Another company's decision is not found here.
  const stranger = await ops.ensureWorkspace({ id: "app-decided-other", name: "Andere" });
  await expect(ops.decisionWhole(stranger.id, older.id)).rejects.toThrow("not found");
  expect((await ops.decidedList(stranger.id)).decided).toEqual([]);

  // The conversation: a task written on the phone, its state, taken back.
  const empty = await conversation.POST(req("conversation", { method: "POST", body: JSON.stringify({ text: "  " }) }), none);
  expect(empty.status).toBe(400);
  const sent = await (await conversation.POST(req("conversation", { method: "POST", body: JSON.stringify({ text: "Angebot für Café Lindner\nBis Freitag, 30 kg im Monat" }) }), none)).json();
  const talk = await (await conversation.GET(req("conversation"), none)).json();
  expect(talk.tasks.at(-1)).toMatchObject({ id: sent.id, title: "Angebot für Café Lindner", body: "Bis Freitag, 30 kg im Monat", state: "working", result: null });
  await ops.itemCreate(agentCtx, { direction: "to_agent", kind: "task", title: "Von einem Mitglied", toRole: "x" }).catch(() => null);
  expect((await ops.appConversation(own.id)).tasks.every((t) => t.title !== "Von einem Mitglied")).toBe(true);
  expect((await takeBack.DELETE(req(`conversation/${sent.id}`, { method: "DELETE" }), id(sent.id))).status).toBe(200);
  expect((await ops.appConversation(own.id)).tasks.at(-1)?.state).toBe("cancelled");

  // What happened: the journal as the web shows it, without the saving of single objects.
  await ops.journalWrite(agentCtx, "action", "14 Pakete übergeben", {}, { type: "shipping.handed_over" });
  await ops.journalWrite(agentCtx, "action", "Bestellung gespeichert", {}, { type: "order.saved" });
  const happened = await (await feed.GET(req("feed"), none)).json();
  const said = happened.entries.map((e: { summary: string }) => e.summary);
  expect(said).toContain("14 Pakete übergeben");
  expect(said).not.toContain("Bestellung gespeichert");
  expect(happened.entries.filter((e: { by: string }) => e.by === "you").length).toBeGreaterThanOrEqual(2);
  expect(happened.entries.some((e: { by: string }) => e.by === "platform")).toBe(true);
  expect(ops.deskPlumbing("order.saved")).toBe(true);
  expect(ops.deskPlumbing("project.saved")).toBe(false);
  const page = await ops.appFeed(own.id, { before: happened.entries[0].id });
  expect(page.entries.every((e) => e.id < happened.entries[0].id)).toBe(true);

  // A search looks through every entry, also the saving of single objects the list leaves out.
  const sought = await (await feed.GET(req("feed?q=Bestellung"), none)).json();
  expect(sought.entries.map((e: { summary: string }) => e.summary)).toContain("Bestellung gespeichert");
  expect(sought.entries.every((e: { summary: string }) => e.summary.includes("Bestellung"))).toBe(true);

  // The live ticker: every entry as it comes, deliveries folded into one counting line, and only what is new since.
  const live = await import("@/app/api/app/live/route");
  const first = await (await live.GET(req("live"), none)).json();
  expect(first.rows[0]).toMatchObject({ kind: "event", summary: "Bestellung gespeichert" });
  expect(first.last).toBe(first.rows[0].id);
  const nothing = await (await live.GET(req(`live?after=${first.last}`), none)).json();
  expect(nothing).toEqual({ rows: [], last: first.last });
  await ops.rawIngest({ workspaceId: own.id, actor: "source:shopify" }, "shopify", { order_number: 1 });
  await ops.rawIngest({ workspaceId: own.id, actor: "source:shopify" }, "shopify", { order_number: 2 });
  await ops.journalWrite(agentCtx, "action", "Einsatz gestartet: TikTok", {}, { type: "schedule.started" });
  const since = await ops.appLive(own.id, { after: first.last });
  expect(since.rows[0]).toMatchObject({ kind: "event", by: "cofounder", summary: "Einsatz gestartet: TikTok" });
  expect(since.rows[1]).toMatchObject({ kind: "burst", type: "source.received", source: "shopify", count: 2 });
  expect(since.rows.every((r) => r.id > first.last)).toBe(true);
  expect(since.last).toBe(since.rows[0].id);
  expect((await ops.appLive(stranger.id)).rows.every((r) => r.kind !== "event" || r.summary !== "Einsatz gestartet: TikTok")).toBe(true);

  // A phone hears about new decisions: registered once (journalled, the token never), told after commit, and
  // forgotten when it signs out or Apple and Google say it is gone.
  const devices = await import("@/app/api/app/devices/route");
  const phone = "ExponentPushToken[abcdefghijklmnop]";
  expect((await devices.POST(req("devices", { method: "POST", body: JSON.stringify({ token: "falsch", platform: "ios" }) }), none)).status).toBe(400);
  expect(await (await devices.POST(req("devices", { method: "POST", body: JSON.stringify({ token: phone, platform: "ios" }) }), none)).json()).toMatchObject({ added: true });
  expect(await (await devices.POST(req("devices", { method: "POST", body: JSON.stringify({ token: phone, platform: "ios" }) }), none)).json()).toMatchObject({ added: false });
  const added = await ops.journalQuery(own.id, { type: "app.device_added" });
  expect(added).toHaveLength(1);
  expect(JSON.stringify(added[0])).not.toContain("abcdefghijklmnop");
  const pushes: { to: string; title: string; body: string; badge?: number }[][] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (!String(url).startsWith("https://exp.host/")) return realFetch(url, init);
    const batch = JSON.parse(String(init.body)) as { to: string; title: string; body: string }[];
    pushes.push(batch);
    return new Response(JSON.stringify({ data: batch.map(() => ({ status: "ok" })) }));
  }) as typeof fetch;
  try {
    await ops.itemCreate(agentCtx, { direction: "to_human", kind: "approval", title: "Neuer Lieferant für Kaffeebohnen?", body: "Geheim: der Preis" });
    expect(pushes).toHaveLength(1);
    expect(pushes[0][0]).toMatchObject({ to: phone, title: "Freigabe-Anfrage", body: "Neuer Lieferant für Kaffeebohnen?" });
    expect(JSON.stringify(pushes)).not.toContain("Geheim");
    expect(await ops.journalQuery(own.id, { type: "app.pushed" })).toHaveLength(1);
    // The icon carries what waits, as the desk counts it; a note is told but counts nowhere.
    const waiting = (await ops.founderWaiting(own.id)).count;
    expect(waiting).toBeGreaterThan(0);
    expect(pushes[0][0].badge).toBe(waiting);
    await ops.itemCreate(agentCtx, { direction: "to_human", kind: "request", title: "Welche Röstung?" });
    expect(pushes[1][0].badge).toBe(waiting + 1);
    await ops.itemCreate(agentCtx, { direction: "to_human", kind: "info", title: "Röster hat geantwortet" });
    expect(pushes[2][0].badge).toBe(waiting + 1);
    // A task to the co-founder is no decision: no phone hears of it.
    await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Bitte die Preise prüfen" });
    expect(pushes).toHaveLength(3);
    // Until it comes to wait on the founder: then the phone hears of it once, and the number counts it.
    const signIn = await ops.taskGive(agentCtx, { title: "Google-Konto freischalten" });
    await ops.taskNote(agentCtx, signIn.id, { note: "Geheim: nur du hast den Code.", waitsOn: "founder" });
    expect(pushes).toHaveLength(4);
    expect(pushes[3][0]).toMatchObject({ title: "Wartet auf dich", body: "Google-Konto freischalten", badge: waiting + 2 });
    expect(JSON.stringify(pushes)).not.toContain("Geheim");
    await ops.taskNote(agentCtx, signIn.id, { note: "Der Code gilt bis heute Abend.", waitsOn: "founder" });
    expect(pushes).toHaveLength(4);
    // It stands among the decisions with its reason, and home counts it.
    expect((await ops.appHome(own.id)).decisionsOpen).toBe((await ops.founderWaiting(own.id)).count);
    expect((await ops.appDecisions(own.id)).find((d) => d.id === signIn.id)).toMatchObject({ kind: "task", canWait: false, fields: [], body: "Der Code gilt bis heute Abend.", member: null });
    // Given back on the phone it is the AI's again, still open; an older app sends only words, which means done.
    await decide.POST(req(`decisions/${signIn.id}`, { method: "POST", body: JSON.stringify({ status: "declined", response: "Nimm das andere Konto." }) }), id(signIn.id));
    expect(await ops.taskGet(own.id, signIn.id)).toMatchObject({ state: "working", waitingFor: "us" });
    expect((await decide.POST(req(`decisions/${signIn.id}`, { method: "POST", body: "{}" }), id(signIn.id))).status).toBe(400);
    await ops.taskNote(agentCtx, signIn.id, { note: "Es braucht doch deinen Code.", waitsOn: "founder" });
    expect(pushes).toHaveLength(5);
    await decide.POST(req(`decisions/${signIn.id}`, { method: "POST", body: JSON.stringify({ status: "done", response: "4711" }) }), id(signIn.id));
    expect(await ops.taskGet(own.id, signIn.id)).toMatchObject({ state: "working", waitingFor: "us" });
    expect((await ops.appDecisions(own.id)).some((d) => d.id === signIn.id)).toBe(false);
    // Kept as waiting on the founder from the start, it is told as well; one the founder put there is not.
    await ops.taskGive(agentCtx, { title: "Impressum bestätigen", waitsOn: "founder" });
    expect(pushes).toHaveLength(6);
    await ops.taskGive(human, { title: "Steuerberater anrufen", waitsOn: "founder" });
    expect(pushes).toHaveLength(6);
    // A handover only they carry: told once by its title, listed with its text, its AI and its link, answered or taken back.
    await ops.roleSave(human, { key: "texter", name: "Texter", skillKeys: [], way: "by_hand", thinker: "ChatGPT" });
    const text = "## Ziel\nPrüfen.\n## Eingaben\nSiehe Material.\n## Schritte\nLesen.\n## Ausgabe\nListe.\n## Fertig wenn\nGeprüft.\n## Nicht tun\nNichts erfinden.";
    const counted = (await ops.founderWaiting(own.id)).count;
    const page = await ops.taskGive(agentCtx, { to: "texter", title: "Startseite prüfen", body: text });
    expect(pushes).toHaveLength(7);
    expect(pushes[6][0]).toMatchObject({ title: "Übergabe für dich", body: "Startseite prüfen", badge: counted + 1 });
    const listed = (await (await decisions.GET(req("decisions"), none)).json()).decisions.find((d: { id: string }) => d.id === page.id);
    expect(listed).toMatchObject({ kind: "handover", body: text, member: "Texter", canWait: false, handover: { thinker: "ChatGPT", link: expect.stringMatching(/^\/api\/h\/hl_/) } });
    // Who only looks gets no link; one that ran out is made anew on the way.
    expect((await ops.appDecisions(own.id, { links: false })).find((d) => d.id === page.id)).toMatchObject({ handover: { link: null } });
    const linkRoute = await import("@/app/api/app/decisions/[id]/link/route");
    const fresh = (await (await linkRoute.POST(req(`decisions/${page.id}/link`, { method: "POST" }), id(page.id))).json()).link;
    expect(fresh).toMatch(/^\/api\/h\/hl_/);
    expect(fresh).not.toBe(listed.handover.link);
    expect((await decide.POST(req(`decisions/${page.id}`, { method: "POST", body: "{}" }), id(page.id))).status).toBe(400);
    await decide.POST(req(`decisions/${page.id}`, { method: "POST", body: JSON.stringify({ status: "done", response: "Zwei Sätze gekürzt." }) }), id(page.id));
    expect((await ops.taskGet(own.id, page.id)).handover).toMatchObject({ answered: true, answer: "Zwei Sätze gekürzt." });
    const dropped = await ops.taskGive(agentCtx, { to: "texter", title: "Impressum prüfen", body: text });
    await decide.POST(req(`decisions/${dropped.id}`, { method: "POST", body: JSON.stringify({ status: "declined" }) }), id(dropped.id));
    expect((await ops.taskGet(own.id, dropped.id)).state).toBe("cancelled");
    expect((await ops.appDecisions(own.id)).some((d) => d.kind === "handover")).toBe(false);
    expect((await ops.founderWaiting(own.id)).count).toBe(counted);
    // Gone from Apple or Google: the phone is forgotten.
    globalThis.fetch = (async (url: string, init: RequestInit) =>
      String(url).startsWith("https://exp.host/") ? new Response(JSON.stringify({ data: [{ status: "error", details: { error: "DeviceNotRegistered" } }] })) : realFetch(url, init)) as typeof fetch;
    await ops.itemCreate(agentCtx, { direction: "to_human", kind: "info", title: "Lieferung ist angekommen" });
    expect(await ops.journalQuery(own.id, { type: "app.device_removed" })).toHaveLength(1);
    // What the push service said is kept, so a phone that stayed quiet can be explained.
    const quiet = (await ops.journalQuery(own.id, { type: "app.pushed" }))[0];
    expect(quiet.details).toMatchObject({ phones: 0, errors: ["DeviceNotRegistered"] });
  } finally {
    globalThis.fetch = realFetch;
  }
  expect(await (await devices.POST(req("devices", { method: "POST", body: JSON.stringify({ token: phone, platform: "android" }) }), none)).json()).toMatchObject({ added: true });
  expect(await (await devices.DELETE(req("devices", { method: "DELETE", body: JSON.stringify({ token: phone }) }), none)).json()).toEqual({ removed: true });

  // The figures as on the desk: the chosen ones, with their points and how they moved.
  const figuresRoute = await import("@/app/api/app/figures/route");
  // A figure of the library is added on the way when it is put on the desk.
  await ops.kpiSetDesk(human, "open_orders", true);
  await ops.kpiRecord(agentCtx, "open_orders", 10, new Date(Date.now() - 3 * 86400_000));
  await ops.kpiRecord(agentCtx, "open_orders", 12);
  const figs = await (await figuresRoute.GET(req("figures?period=month"), none)).json();
  expect(figs).toMatchObject({ chosen: true, period: "month" });
  expect(figs.figures.find((f: { key: string }) => f.key === "open_orders")).toMatchObject({ value: 12, change: 2 });
  expect((await ops.appFigures(own.id)).figures[0].points.length).toBeLessThanOrEqual(ops.APP.points);
  expect((await ops.deskFigures(own.id)).kpis.map((k) => k.key)).toEqual((await ops.deskBoard(own.id)).kpis.map((k) => k.key));

  // The address book: a list, a search and one contact with what hangs on it.
  const anna = await ops.contactSave(human, { name: "Anna Berger", organization: "Café Lindner", relations: ["customer"], add: [{ kind: "email", value: "anna@cafe-lindner.de" }] });
  const book = await (await contacts.GET(req("contacts"), none)).json();
  expect(book.contacts.map((c: { name: string }) => c.name)).toContain("Anna Berger");
  const found = await (await contacts.GET(req("contacts?q=anna@cafe-lindner.de"), none)).json();
  expect(found.contacts[0].key).toBe(anna.key);
  const one = await (await contact.GET(req(`contacts/${anna.key}`), { params: Promise.resolve({ key: anna.key }) })).json();
  expect(one.contact.name).toBe("Anna Berger");
  expect(one.connected).toBeTruthy();
  expect((await contact.GET(req("contacts/c_nobody"), { params: Promise.resolve({ key: "c_nobody" }) })).status).toBe(400);
});
test("Read ticks: a desk item is read once the AI it is for was handed it, and a room line by how far each member read", async () => {
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  const w = await ops.ensureWorkspace({ id: "u-ticks", email: "ticks@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.roleSave(human, { key: "ads", name: "Ads", skillKeys: [] });
  const co = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const adsTok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok Ads")))!;
  await db.update(schema.agentTokens).set({ roleKey: "ads" }).where(eq(schema.agentTokens.id, adsTok.accessId!));
  const ads = { ...adsTok, roleKey: "ads" };
  const seen = async (id: string) => (await db.select({ at: schema.items.seenAt }).from(schema.items).where(eq(schema.items.id, id)))[0].at;

  const task = await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Check the new bookings", nudge: false });
  expect(await seen(task.id)).toBeNull();
  // A member that reads the whole desk has not read the co-founder's task; the co-founder's briefing hands it over.
  await ops.itemsDelivered(ads, [task.id]);
  expect(await seen(task.id)).toBeNull();
  // Nobody without an access, and no narrowed access, marks anything.
  await ops.itemsDelivered(human, [task.id]);
  expect(await seen(task.id)).toBeNull();
  const { client } = await mcpClient(co);
  await client.callTool({ name: "briefing", arguments: {} });
  const first = await seen(task.id);
  expect(first).toBeInstanceOf(Date);
  // Only forward: a second read keeps the first time.
  await client.callTool({ name: "desk_list", arguments: { direction: "to_agent" } });
  expect((await seen(task.id))!.getTime()).toBe(first!.getTime());
  // A task for a member is read by that member.
  const forAds = await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Pause the summer ads", toRole: "ads", nudge: false });
  await ops.itemsDelivered(co, [forAds.id]);
  expect(await seen(forAds.id)).toBeNull();
  await ops.itemsDelivered(ads, [forAds.id]);
  expect(await seen(forAds.id)).toBeInstanceOf(Date);
  // An answer counts once it was handed back after it was given.
  const question = await ops.itemCreate(co, { direction: "to_human", kind: "request", title: "Which week?" });
  await ops.itemsDelivered(co, [question.id]);
  expect(await seen(question.id)).toBeNull();
  await ops.itemResolve(human, question.id, "done", "Next week.");
  await client.callTool({ name: "desk_list", arguments: { direction: "to_human", status: "done" } });
  expect(await seen(question.id)).toBeInstanceOf(Date);

  // A room line: how far each member read, by its key.
  const line = await ops.roomPost(human, { kind: "team" }, "Summer plan is set.");
  const room = (await ops.roomList(co))[0];
  expect((await ops.roomReadBy(w.id, room.id)).get("cofounder")).toBeUndefined();
  await ops.roomRead(co, { on: { kind: "team" } });
  const by = await ops.roomReadBy(w.id, room.id);
  expect(by.get("cofounder")).toBeGreaterThanOrEqual(line.seq);
  expect(by.get("ads")).toBeUndefined();
  await ops.roomRead(ads, { on: { kind: "team" } });
  expect((await ops.roomReadBy(w.id, room.id)).get("ads")).toBeGreaterThanOrEqual(line.seq);
  await client.close();
});

test("The pulse as lanes: a lane per member (per agent without a team), every entry a beat, the questions on the lane that asked, the human's answers across", async () => {
  const w = await ops.ensureWorkspace({ id: "u-desk-lanes", email: "lanes@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const support = { workspaceId: w.id, actor: "agent:Support", locale: "en" as const };
  const buying = { workspaceId: w.id, actor: "agent:Buying", locale: "en" as const };
  await ops.hire(human, { sells: "Coffee", takes: ["shipping"], systems: [] });
  const ask = await ops.itemCreate(support, { direction: "to_human", kind: "approval", title: "Refund 34 € for #2291?" });
  await ops.kpiRecord(support, "open_orders", 9);
  await ops.kpiRecord(buying, "open_orders", 10);
  await ops.kpiRecord(buying, "open_orders", 11);

  // Per agent (a company without a team): a lane each, busiest first; the question stands on the lane of the agent that asked it.
  let p = await ops.pulseLanes(w.id, { range: "night", by: "agent" });
  expect(p.by).toBe("agent");
  expect(p.lanes.map((l) => [l.key, l.steps])).toEqual([["agent:Buying", 2], ["agent:Support", 2]]);
  expect(p.lanes.find((l) => l.key === "agent:Support")?.asks).toEqual([expect.objectContaining({ itemId: ask.id, title: "Refund 34 € for #2291?", open: true })]);
  expect(p.lanes.every((l) => l.beats.reduce((n, b) => n + b.n, 0) === l.steps)).toBe(true);
  expect(p.totals).toMatchObject({ steps: 4, agents: 2, asks: 1, answers: 0, cut: false });
  // Written just now: every step counts in the last hour, and each lane is at work; a quarter of an hour later it is quiet.
  expect(p.lanes.map((l) => [l.hour, l.live])).toEqual([[2, true], [2, true]]);
  expect(p.lanes.every((l) => l.lastAt instanceof Date)).toBe(true);
  const later = await ops.pulseLanes(w.id, { range: "night", by: "agent", now: new Date(Date.now() + 20 * 60_000) });
  expect(later.lanes.map((l) => l.live)).toEqual([false, false]);
  const nextHour = await ops.pulseLanes(w.id, { range: "night", by: "agent", now: new Date(Date.now() + 61 * 60_000) });
  expect(nextHour.lanes.map((l) => l.hour)).toEqual([0, 0]);

  // The human's answer is a line across all lanes; the question stays on its lane, answered.
  await ops.itemResolve(human, ask.id, "done", "");
  p = await ops.pulseLanes(w.id, { range: "today", by: "agent" });
  expect(p.answers).toEqual([expect.objectContaining({ actor: "human:Test", declined: false })]);
  expect(p.lanes.find((l) => l.key === "agent:Support")?.asks[0]).toMatchObject({ itemId: ask.id, open: false });

  // With a team, a lane per member, named and in its place's colour; the rest is the co-founder's.
  const member = await ops.roleSave(human, { name: "Support", skillKeys: [] });
  const team = await ops.pulseLanes(w.id, { range: "night" });
  expect(team.by).toBe("member");
  expect(team.totals.members).toBe(2);
  const roles = await ops.roleList(w.id);
  expect(team.lanes.map((l) => [l.key, l.name, l.tone, l.steps])).toEqual([
    [ops.COFOUNDER_KEY, null, null, 2],
    [member.key, "Support", roles.findIndex((r) => r.key === member.key), 2],
  ]);
  expect(team.lanes.find((l) => l.key === member.key)?.asks[0]).toMatchObject({ itemId: ask.id });
  expect((await ops.pulseLanes(w.id, { range: "night", by: "agent" })).lanes.map((l) => l.key)).toEqual(["agent:Buying", "agent:Support"]);
});

test("The phone app deletes the account: the own company, its phones and the person go, whichever company the app looks at", async () => {
  const account = await import("@/app/api/app/account/route");
  const me = await import("@/app/api/app/me/route");
  const none = { params: Promise.resolve({}) } as { params: Promise<Record<string, never>> };
  const req = (path: string, method: string, headers: Record<string, string> = { authorization: "Bearer dev" }) => new Request(`https://cofounder.example/api/app/${path}`, { method, headers });
  const db = await getDb();
  const dev = { id: "dev-user", email: "demo@localhost", name: "Demo" };
  const own = await ops.ensureWorkspace(dev, "en");
  const ctx = { workspaceId: own.id, actor: "human:Demo", locale: "en" as const };
  await ops.appDeviceRegister(ctx, dev.id, { token: "ExponentPushToken[deletedaccount01]", platform: "ios" });
  const left = async () => ({
    workspaces: (await db.select().from(s.workspaces).where(eq(s.workspaces.id, own.id))).length,
    devices: (await db.select().from(s.appDevices).where(eq(s.appDevices.workspaceId, own.id))).length,
    users: (await db.select().from(s.users).where(eq(s.users.id, dev.id))).length,
    erasures: (await db.select().from(s.erasures).where(eq(s.erasures.workspaceId, own.id))).length,
  });
  const whole = { workspaces: 1, devices: 1, users: 1, erasures: 0 };
  expect(await left()).toEqual(whole);

  // Without a sign-in nothing happens.
  expect((await account.DELETE(req("account", "DELETE", {}), none)).status).toBe(401);
  expect(await left()).toEqual(whole);

  // A further company nobody else can open has to go first: refused in words, with nothing erased.
  const further = await ops.companyOpen(dev, { name: "Second" });
  const inFurther = { authorization: "Bearer dev", "x-cofounder-company": further.id };
  const refused = await account.DELETE(req("account", "DELETE", inFurther), none);
  expect(refused.status).toBe(400);
  expect((await refused.json()).error).toMatch(/further companies first: Second/);
  expect(await left()).toEqual(whole);

  // Once someone took it over it carries on, also when the app looks at it while the account is deleted.
  await db.update(s.workspaces).set({ ownerId: "u-took-second" }).where(eq(s.workspaces.id, further.id));
  const done = await account.DELETE(req("account", "DELETE", inFurther), none);
  expect(done.status).toBe(200);
  expect(await done.json()).toEqual({ deleted: true });
  expect(await left()).toEqual({ workspaces: 0, devices: 0, users: 0, erasures: 1 });
  expect(await ops.getWorkspace(further.id)).toMatchObject({ heldBy: null });

  // The record that stays names nobody.
  expect(await db.select().from(s.erasures).where(eq(s.erasures.workspaceId, own.id))).toMatchObject([{ actor: "system" }]);

  // The sign-in still holds for a while, but it opens nothing and brings nothing back; deleting again is no error.
  expect((await me.GET(req("me", "GET"), none)).status).toBe(404);
  expect((await account.DELETE(req("account", "DELETE"), none)).status).toBe(200);
  expect((await left()).users).toBe(0);
});

test("The phone app deletes the account in every state: waiting, paused and without a company", async () => {
  const account = await import("@/app/api/app/account/route");
  const me = await import("@/app/api/app/me/route");
  const none = { params: Promise.resolve({}) } as { params: Promise<Record<string, never>> };
  const req = (path: string, method: string) => new Request(`https://cofounder.example/api/app/${path}`, { method, headers: { authorization: "Bearer dev" } });
  const db = await getDb();
  const dev = { id: "dev-user", email: "demo@localhost", name: "Demo" };
  const person = async () => (await db.select().from(s.users).where(eq(s.users.id, dev.id))).length;

  // Left from the waiting list of before: opening the app lets the person into their own company, and it can be deleted.
  const waiting = await ops.ensureWorkspace(dev, "en");
  const wait = () => db.update(s.workspaces).set({ access: "waiting" }).where(eq(s.workspaces.id, waiting.id));
  await wait();
  expect((await (await me.GET(req("me", "GET"), none)).json()).demo).toBe(false);
  expect((await ops.getWorkspace(waiting.id))!.access).toBe("active");
  await wait();
  expect((await account.DELETE(req("account", "DELETE"), none)).status).toBe(200);
  expect(await ops.getWorkspace(waiting.id)).toBeFalsy();
  expect(await person()).toBe(0);

  // Paused: everything else stays closed.
  const paused = await ops.ensureWorkspace(dev, "en");
  await ops.accountPause(paused.id, "human:Op", true);
  expect((await me.GET(req("me", "GET"), none)).status).toBe(403);
  expect((await account.DELETE(req("account", "DELETE"), none)).status).toBe(200);
  expect(await ops.getWorkspace(paused.id)).toBeFalsy();
  expect(await person()).toBe(0);

  // Without a company only the person is left to delete.
  await db.insert(s.users).values(dev);
  expect((await me.GET(req("me", "GET"), none)).status).toBe(404);
  expect(await (await account.DELETE(req("account", "DELETE"), none)).json()).toEqual({ deleted: true });
  expect(await person()).toBe(0);
});

test("Deleting the account ends Sign in with Apple, after the account is gone, and never fails over it", async () => {
  const { decodeProtectedHeader, exportPKCS8, generateKeyPair, jwtVerify } = await import("jose");
  const account = await import("@/app/api/app/account/route");
  const none = { params: Promise.resolve({}) } as { params: Promise<Record<string, never>> };
  const leave = () => account.DELETE(new Request("https://cofounder.example/api/app/account", { method: "DELETE", headers: { authorization: "Bearer dev", "content-type": "application/json" }, body: JSON.stringify({ appleCode: "code-1" }) }), none);
  const dev = { id: "dev-user", email: "demo@localhost", name: "Demo" };
  const keys = await generateKeyPair("ES256", { extractable: true });
  const asked: { path: string; fields: Record<string, string>; accountThere: boolean }[] = [];
  let refuse = false;
  const realFetch = globalThis.fetch;
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (!String(url).startsWith("https://appleid.apple.com/")) return realFetch(url, init);
    asked.push({ path: new URL(String(url)).pathname, fields: Object.fromEntries(init.body as URLSearchParams), accountThere: Boolean(await ops.ownWorkspace(dev.id)) });
    if (refuse) return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
    return String(url).endsWith("/token") ? new Response(JSON.stringify({ refresh_token: "refresh-1" })) : new Response(null, { status: 200 });
  }) as typeof fetch;
  try {
    // Without the key the account goes all the same, and Apple is not asked.
    await ops.ensureWorkspace(dev, "en");
    expect((await leave()).status).toBe(200);
    expect(asked).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);

    vi.stubEnv("APPLE_TEAM_ID", "TEAM123456");
    vi.stubEnv("APPLE_KEY_ID", "KEY1234567");
    // As it is pasted into a settings field: one line.
    vi.stubEnv("APPLE_PRIVATE_KEY", (await exportPKCS8(keys.privateKey)).replace(/\n/g, "\\n"));
    await ops.ensureWorkspace(dev, "en");
    expect((await leave()).status).toBe(200);
    expect(asked).toMatchObject([
      { path: "/auth/token", accountThere: false, fields: { client_id: "com.bventures.cofounder", grant_type: "authorization_code", code: "code-1" } },
      { path: "/auth/revoke", fields: { client_id: "com.bventures.cofounder", token: "refresh-1", token_type_hint: "refresh_token" } },
    ]);
    const secret = asked[0].fields.client_secret;
    expect(decodeProtectedHeader(secret)).toMatchObject({ alg: "ES256", kid: "KEY1234567" });
    expect((await jwtVerify(secret, keys.publicKey, { issuer: "TEAM123456", audience: "https://appleid.apple.com" })).payload.sub).toBe("com.bventures.cofounder");

    // Apple refuses: the account is gone, and the app hears that.
    refuse = true;
    await ops.ensureWorkspace(dev, "en");
    expect(await (await leave()).json()).toEqual({ deleted: true });
    expect(await ops.ownWorkspace(dev.id)).toBeNull();
    expect(JSON.stringify(warn.mock.calls)).not.toContain("code-1");
  } finally {
    globalThis.fetch = realFetch;
    vi.unstubAllEnvs();
    warn.mockRestore();
  }
});
