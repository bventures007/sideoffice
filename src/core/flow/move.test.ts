import { expect, test, vi } from "vitest";
import { mcpClient } from "../mcp";
import * as ops from "../ops";
import "./setup";

test("The move takes a skill already here by its name, never a second one, and a routine naming a library skill only runs it", async () => {
  const w = await ops.ensureWorkspace({ id: "u-adopt-skill", email: "adopt-skill@b.c" }, "en");
  const grok = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };
  const human = { workspaceId: w.id, actor: "human:Ann", locale: "en" as const };
  // Written here before the mirror knew it (by hand or by the agent), under a key of its own.
  await ops.skillSave(grok, { key: "shop-blog", name: "shop-blog", summary: "Blog posts", body: "1. Write the post." });
  const first = await ops.importBatch(grok, { livesIn: "Grok", type: "procedure", items: [{ id: "p1", name: "shop-blog", text: "1. Write the post.\n2. Publish it." }] });
  expect(first.items[0]).toMatchObject({ state: "updated", target: { kind: "skill", key: "shop-blog" } });
  const blogs = (await ops.skillList(w.id)).filter((k) => k.name === "shop-blog");
  expect(blogs.map((k) => k.key)).toEqual(["shop-blog"]);
  expect(blogs[0].body).toBe("1. Write the post.\n2. Publish it.");
  // Taken again later: the same skill, found by the mirror now.
  const again = await ops.importBatch(grok, { livesIn: "Grok", type: "procedure", items: [{ id: "p1", name: "shop-blog", text: "1. Write the post.\n2. Publish it." }] });
  expect(again.items[0]).toMatchObject({ state: "unchanged", target: { kind: "skill", key: "shop-blog" } });

  // A routine there named after a library skill only starts it: the library's steps stay, and no second entry is made.
  await ops.skillAddTemplates(human, ["sync_check"]);
  const steps = (await ops.skillList(w.id)).find((k) => k.key === "sync_check")!.body;
  const entries = (await ops.scheduleList(w.id)).length;
  const routine = await ops.importBatch(grok, { livesIn: "Grok", type: "routine", items: [{ id: "r1", name: "sync_check", text: "Fetch your briefing and run the skill sync_check.", recurrence: { freq: "daily", time: "16:00" } }] });
  expect(routine.items[0]).toMatchObject({ target: { kind: "skill", key: "sync_check" } });
  expect((await ops.skillList(w.id)).find((k) => k.key === "sync_check")!.body).toBe(steps);
  expect((await ops.skillList(w.id)).some((k) => k.key === "c_sync_check")).toBe(false);
  expect((await ops.scheduleList(w.id)).length).toBe(entries);
});
test("Routines elsewhere: the office says when they were not compared lately, and a routine's history shows what changed", async () => {
  const w = await ops.ensureWorkspace({ id: "u-sync-due", email: "sync-due@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Ann", locale: "en" as const };
  const grok = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };
  // Nothing runs elsewhere: nothing to compare.
  expect(await ops.syncState(w.id)).toBeNull();

  // A routine that lives in Grok, never compared and no comparison planned: due, and the briefing says so.
  const routine = "Every morning, read the new bookings.";
  const entry = await ops.scheduleSave(grok, { title: "Morning", instructions: routine, recurrence: { freq: "daily", time: "07:00" }, runsIn: "Grok, routine Morning" });
  expect(await ops.syncState(w.id)).toMatchObject({ routines: 1, places: ["Grok"], lastSync: null, planned: false, due: true });
  expect((await ops.briefing(w.id)).syncDue).toMatchObject({ do: ops.SYNC_DUE_DO, routinesElsewhere: 1, planned: false });
  // A member's briefing leaves it to the co-founder.
  await ops.roleSave(human, { name: "Bookings", description: "d", skillKeys: [] });
  expect((await ops.briefing(w.id, "bookings")).syncDue).toBeUndefined();

  // Compared today, but still on no rhythm: still due.
  await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "routine", name: "Morning", text: routine, target: { kind: "schedule", key: entry.id } }] });
  expect(await ops.syncState(w.id)).toMatchObject({ days: 0, planned: false, due: true });
  // The comparison planned on a rhythm: no longer due, until the last one is older than SYNC.days.
  await ops.skillAddTemplates(human, [ops.SYNC.skill]);
  expect(await ops.syncState(w.id)).toMatchObject({ planned: true, due: false });
  expect((await ops.briefing(w.id)).syncDue).toBeUndefined();
  expect(await ops.syncState(w.id, new Date(Date.now() + (ops.SYNC.days + 1) * 86400_000))).toMatchObject({ planned: true, due: true });

  // The routine's history: made, its wording changed with a reason, paused, moved.
  await ops.withReason("Arvid wants the cancellations first.", () => ops.scheduleSave(grok, { id: entry.id, title: "Morning", instructions: `${routine}\nCancellations first.`, recurrence: { freq: "daily", time: "07:00" }, runsIn: "Grok, routine Morning" }));
  await ops.scheduleSetActive(human, entry.id, false);
  const { changes } = await ops.changeHistory(w.id, "schedule", entry.id);
  expect(changes.map((c) => c.type)).toEqual(["schedule.paused", "schedule.saved", "schedule.saved"]);
  expect(changes[0]).toMatchObject({ created: false, changes: [] });
  expect(changes[1]).toMatchObject({ actor: "agent:Grok", reason: "Arvid wants the cancellations first." });
  expect(changes[1].changes).toEqual([{ field: "instructions", before: routine, after: `${routine}\nCancellations first.` }]);
  expect(changes[2]).toMatchObject({ created: true });
  expect(changes[2].changes.map((c) => c.field)).toEqual(expect.arrayContaining(["title", "instructions", "recurrence", "runsIn"]));
});
test("Moving over: listed by area, then each piece fills in as it is taken over; each bot checks itself", async () => {
  const w = await ops.ensureWorkspace({ id: "u-movebots", email: "movebots@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.simpleStartBegin(human);
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const area = async (key: string) => (await ops.mirrorInventory(w.id)).areas.find((a) => a.area === key)!;
  expect(await ops.mirrorInventory(w.id)).toMatchObject({ listed: 0, listedAt: null, notListed: 0 });
  expect(await ops.mirrorCompleteCheck(w.id)).toBeNull();
  const steps = async () => (await ops.settlingIn(w.id)).steps.map((st) => [st.key, st.done]);
  expect((await steps())[0]).toEqual(["taken", false]);
  expect((await ops.settlingIn(w.id)).steps[0].next).toContain("import_batch, one type per call");
  // The main chat lists everything at once, names and links only, and counts one bot more than it names.
  await ops.mirrorCheck(grok, { livesIn: "Grok", complete: true, totals: { memory: 1, bot: 3, routine: 1 }, items: [
    { kind: "memory", name: "Fleet" }, { kind: "bot", name: "Booking bot", link: "https://grok.com/b/1" }, { kind: "bot", name: "Review bot" }, { kind: "routine", name: "Morning" }, { kind: "project", name: "Summer season" },
  ] });
  expect((await steps())[0]).toEqual(["taken", true]);
  const listed = await ops.mirrorInventory(w.id);
  expect(listed).toMatchObject({ listed: 5, inStep: 0, open: 5, notListed: 1, listedAt: expect.any(Date) });
  const completeCheck = await ops.mirrorCompleteCheck(w.id);
  expect(completeCheck).toMatchObject({ type: "mirror.checked", details: { complete: true, totals: { bot: 3 } } });
  expect(await area("team")).toMatchObject({ counted: 3, notListed: 1, open: 2, pieces: [{ name: "Booking bot", link: "https://grok.com/b/1", state: "missing_here" }, { name: "Review bot" }] });
  expect(await area("projects")).toMatchObject({ counted: 0, pieces: [{ name: "Summer season" }] });
  expect(await area("accounts")).toMatchObject({ counted: 0, pieces: [] });
  // Taken over and checked piece by piece, without complete: the list fills in and nothing else changes.
  const memo = await ops.docWrite(grok, { title: "What Grok remembers", body: "Lives in: Grok · memory\nWe rent out three campers." });
  await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "memory", name: "Fleet", text: "We rent out three campers.", target: { kind: "knowledge", key: memo.id } }] });
  expect(await area("brain")).toMatchObject({ inStep: 1, open: 0 });
  // A bot takes itself over under the name the list has for it; the other pieces stay as they were.
  const guide = await ops.docWrite(grok, { title: "Booking bot", kind: "guideline", body: "Lives in: Grok · bot Booking bot\nYou answer booking questions." });
  await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "bot", name: "Booking bot", text: "You answer booking questions.", target: { kind: "knowledge", key: guide.id } }] });
  expect((await area("team")).pieces.map((b) => [b.name, b.state])).toEqual([["Booking bot", "in_step"], ["Review bot", "missing_here"]]);
  expect(await ops.mirrorInventory(w.id)).toMatchObject({ listed: 5, inStep: 2, open: 3 });
  // Later checks that are not complete leave the latest complete one as it was.
  expect((await ops.mirrorCompleteCheck(w.id))?.id).toBe(completeCheck?.id);
  // The operator times the desk of an own company piece by piece; anyone else's is refused.
  await expect(ops.operatorDebugTiming(w.id, ["someone@else.c"])).rejects.toThrow(/own companies/);
  const timing = await ops.operatorDebugTiming(w.id, ["movebots@b.c"]);
  expect(timing).toContain("desk: settlingIn");
  expect(timing).toContain("desk 2: mirrorInventory");
  expect(timing).not.toContain("failed:");
  // Opened to support by its owner, a customer's company is readable for the days chosen, then by itself no more.
  const support = { workspaceId: w.id, actor: "human:Owner", locale: "en" as const };
  await expect(ops.supportAccessSet(grok, 7)).rejects.toThrow(/Only the owner/);
  await expect(ops.supportAccessSet(support, 3)).rejects.toThrow(/days/);
  expect((await ops.operatorReadable(["someone@else.c"])).map((x) => x.id)).not.toContain(w.id);
  const opened = await ops.supportAccessSet(support, 7);
  expect(opened.until).toBeInstanceOf(Date);
  expect((await ops.operatorReadable(["someone@else.c"])).find((x) => x.id === w.id)).toMatchObject({ until: opened.until });
  expect(await ops.operatorDebugTiming(w.id, ["someone@else.c"])).toContain("desk: settlingIn");
  expect(await ops.operatorDebugWorkspace(w.id, ["someone@else.c"])).toContain("== Journal");
  // Support reads through the tools that read, as the co-founder sees it, never what is a person's, and the reading is journalled.
  const offered = await ops.operatorDebugTool(w.id, ["someone@else.c"]);
  expect(offered).toContain("  briefing");
  expect(offered).toContain("  desk_task_list");
  expect(offered).not.toMatch(/  (contact_list|mail_search|record_query|desk_task_give) /);
  // In the browser an operator looks at it while it is open, and the visit is in its journal under their name.
  expect((await ops.supportViewable(w.id))?.id).toBe(w.id);
  expect(await ops.supportViewable("not-an-id")).toBeNull();
  await ops.supportViewed({ workspaceId: w.id, actor: "support:Arvid", locale: "en" }, "Arvid");
  expect((await ops.journalQuery(w.id, { type: "support.viewed", limit: 1 }))[0]).toMatchObject({ actor: "support:Arvid", summary: "Support (Arvid) looked at the company" });
  // Each person reads with a key of their own: an operator, or someone an operator marked; the journal names them.
  expect(await ops.supportPerson("helper@team.c", ["boss@team.c"])).toBeNull();
  expect(await ops.supportPerson("Boss@Team.c", ["boss@team.c"])).toMatchObject({ email: "boss@team.c", admin: true });
  await expect(ops.supportPersonAdd("boss@team.c", "no-address", "Kim")).rejects.toThrow(/email/);
  await ops.supportPersonAdd("boss@team.c", "Helper@Team.c", "Kim");
  const helper = (await ops.supportPerson("helper@team.c", ["boss@team.c"]))!;
  expect(helper).toMatchObject({ name: "Kim", admin: false });
  const made = await ops.supportKeyCreate(helper, "laptop");
  expect(made.token).toMatch(/^cfs_/);
  expect(await ops.supportKeyResolve("cfs_wrong", ["boss@team.c"])).toBeNull();
  expect(await ops.supportKeyResolve(made.token, ["boss@team.c"])).toMatchObject({ name: "Kim", admin: false, label: "laptop" });
  expect((await ops.supportKeyList("helper@team.c"))[0]).toMatchObject({ label: "laptop", lastUsedAt: expect.any(Date) });
  expect(JSON.stringify(await ops.supportKeyList(null))).not.toContain(made.token);
  await expect(ops.supportKeyRevoke({ email: "other@team.c", admin: false }, made.id)).rejects.toThrow(/No such key/);
  expect(JSON.parse(await ops.operatorDebugTool(w.id, [], "team_list", {}, "Kim"))).toEqual(expect.any(Array));
  expect((await ops.journalQuery(w.id, { type: "support.read", limit: 1 }))[0]).toMatchObject({ actor: "support:Kim", summary: "Support (Kim) read team_list" });
  await ops.supportKeyRevoke(helper, made.id);
  expect(await ops.supportKeyResolve(made.token, ["boss@team.c"])).toBeNull();
  // The support connector: the person's yes gives the application a code, exchanged once with PKCE for a key that reads as them.
  const app = await ops.oauthClientRegister({ name: "Claude", redirectUris: ["https://claude.ai/api/mcp/auth_callback"] });
  const verifier = "v".repeat(50);
  const challenge = (await import("node:crypto")).createHash("sha256").update(verifier).digest("base64url");
  const supportCode = await ops.supportApprove(helper, { client: app, redirectUri: "https://claude.ai/api/mcp/auth_callback", challenge });
  await expect(ops.supportExchange({ code: supportCode, verifier: "w".repeat(50), clientId: app.id, redirectUri: "https://claude.ai/api/mcp/auth_callback" })).rejects.toThrow(/code is unknown/);
  const issued = await ops.supportExchange({ code: supportCode, verifier, clientId: app.id, redirectUri: "https://claude.ai/api/mcp/auth_callback" });
  expect(issued).toMatchObject({ access_token: expect.stringMatching(/^cfs_/), token_type: "Bearer", scope: "read" });
  await expect(ops.supportExchange({ code: supportCode, verifier, clientId: app.id, redirectUri: "https://claude.ai/api/mcp/auth_callback" })).rejects.toThrow(/code is unknown/);
  const viaApp = (await ops.supportKeyResolve(issued.access_token, ["boss@team.c"]))!;
  expect(viaApp).toMatchObject({ name: "Kim", label: "Claude" });
  const { supportMcpClient } = await import("../support-mcp");
  const sc = await supportMcpClient(viaApp, []);
  const call = async (name: string, args: Record<string, unknown> = {}) => (await sc.client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  expect(JSON.parse((await call("support_companies")).content[0].text).map((c: { id: string }) => c.id)).toContain(w.id);
  expect((await call("support_read", { workspace: w.id, tool: "contact_list" })).isError).toBe(true);
  expect(JSON.parse((await call("support_read", { workspace: w.id, tool: "team_list" })).content[0].text)).toEqual(expect.any(Array));
  await sc.close();
  expect(await ops.supportTokenRevoke(issued.access_token)).toBe(true);
  expect(await ops.supportKeyResolve(issued.access_token, ["boss@team.c"])).toBeNull();
  const again = await ops.supportKeyCreate(helper, "second");
  await ops.supportPersonRemove("boss@team.c", "helper@team.c");
  expect(await ops.supportKeyResolve(again.token, ["boss@team.c"])).toBeNull();
  expect(JSON.parse(await ops.operatorDebugTool(w.id, ["someone@else.c"], "team_list"))).toEqual(expect.any(Array));
  await expect(ops.operatorDebugTool(w.id, ["someone@else.c"], "contact_list")).rejects.toThrow();
  await expect(ops.operatorDebugTool(w.id, ["someone@else.c"], "desk_task_give", { title: "x" })).rejects.toThrow();
  expect((await ops.journalQuery(w.id, { type: "support.read", limit: 5 })).map((e) => (e.details as { tool: string }).tool)).toEqual(["team_list", "team_list", "team_list"]);
  expect((await ops.operatorReadable(["someone@else.c"], new Date(Date.now() + 8 * 86400_000))).map((x) => x.id)).not.toContain(w.id);
  await ops.supportAccessSet(support, null);
  expect(await ops.supportViewable(w.id)).toBeNull();
  expect((await ops.operatorReadable(["someone@else.c"])).map((x) => x.id)).not.toContain(w.id);
  expect((await ops.journalQuery(w.id, { type: "support.*", limit: 10 })).map((e) => e.type)).toEqual(["support.closed", "support.read", "support.read", "support.read", "support.viewed", "support.opened"]);
  // Open work a bot holds there becomes a task for its member here, and a set of it a project; both are checked for being there.
  await ops.roleSave(grok, { key: "booking", name: "Booking bot", skillKeys: [] });
  const open = await ops.taskGive(grok, { to: "booking", title: "Answer the Miller family", body: "Lives in: Grok · task\nThey asked about dogs on board; waiting on us since Monday." });
  const season = await ops.projectSave(grok, { title: "Summer season", steps: [{ title: "Prices" }, { title: "Photos" }] });
  const tasks = await ops.mirrorCheck(grok, { livesIn: "Grok", items: [
    { kind: "task", name: "Answer the Miller family", target: { kind: "task", key: open.id } },
    { kind: "project", name: "Summer season", target: { kind: "project", key: season.id } },
    { kind: "task", name: "Lost task", target: { kind: "task", key: season.id } },
  ] });
  expect(tasks.items.map((i) => [i.name, i.state])).toEqual([["Answer the Miller family", "present"], ["Summer season", "present"], ["Lost task", "missing_here"]]);
  expect(await area("desk")).toMatchObject({ pieces: [{ name: "Answer the Miller family", state: "present" }, { name: "Lost task", state: "missing_here" }] });
  expect(ops.MIRROR).toContain("open work a task for the bot that holds it");
  // A bot keeps its name letter for letter, and a group of bots there is a working group here, checked for being there.
  expect(ops.MIRROR).toContain("letter for letter");
  expect(ops.MIRROR).toContain("a group of bots a working group");
  const group = await ops.roomCreate(grok, { title: "Wachstum", members: ["booking"] });
  const groups = await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "group", name: "Wachstum", target: { kind: "room", key: group.room } }] });
  expect(groups.items.map((i) => [i.name, i.state])).toEqual([["Wachstum", "present"]]);
  expect(await area("rooms")).toMatchObject({ pieces: [{ name: "Wachstum", state: "present" }] });
  expect(ops.SIMPLE).toContain("imports only its own pieces with import_batch, without totals");
});
test("Work taken over runs elsewhere until it is moved: mirrored, reported, and proposed for the move after clean runs", async () => {
  const w = await ops.ensureWorkspace({ id: "u-taken-over", email: "takeover@shop.example" }, "en");
  const agent = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  // Mirrored as it is: the entry says where it still runs, and due work carries it so it is not done twice.
  const plan = await ops.scheduleSave(agent, { title: "Morning report", recurrence: { freq: "daily", time: "06:00" }, runsIn: "Grok, task Morning report" });
  expect(plan.runsIn).toBe("Grok, task Morning report");
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  await (await getDb()).update(schema.schedules).set({ createdAt: new Date(Date.now() - 10 * 86400_000) }).where(eq(schema.schedules.id, plan.id));
  const due = (await ops.scheduleDue(w.id)).dueNow.filter((d) => d.scheduleId === plan.id).sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  expect(due[0]).toMatchObject({ runsIn: "Grok, task Morning report" });
  expect(await ops.takenOverView(w.id)).toEqual([expect.objectContaining({ scheduleId: plan.id, title: "Morning report", runsIn: "Grok, task Morning report", runsHere: 0, cleanRuns: 0, readyToMove: false })]);
  // Nothing reported for ten days: the platform sees for itself that the routine there has gone silent.
  const quiet = (await ops.takenOverView(w.id))[0];
  expect(quiet.silentSince).toBeInstanceOf(Date);
  expect(quiet.missedRuns).toBeGreaterThan(5);
  // Runs reported from there count; one with something out of the ordinary is not clean.
  const first = await ops.runStart(agent, plan.id, due[0].dueAt);
  await ops.runFinish(agent, first.runId, "done", "Sent the morning report with orders and stock.", { notable: "The shop API was slow" });
  expect((await ops.takenOverView(w.id))[0]).toMatchObject({ runsHere: 1, cleanRuns: 0, readyToMove: false });
  const second = await ops.runStart(agent, plan.id, due[1].dueAt);
  await ops.runFinish(agent, second.runId, "done", "Sent the morning report with orders and stock.", { notable: "none" });
  expect((await ops.takenOverView(w.id))[0]).toMatchObject({ runsHere: 2, cleanRuns: 1, readyToMove: false });
  // An earlier clean run, as reported a day before: two clean runs make it ready to move.
  await (await getDb()).insert(schema.scheduleRuns).values({ workspaceId: w.id, scheduleId: plan.id, dueAt: new Date(due[0].dueAt.getTime() - 86400_000), status: "done", actor: "agent:Test", summary: "Sent it.", journalFrom: 0 });
  expect((await ops.takenOverView(w.id))[0]).toMatchObject({ runsHere: 3, cleanRuns: 2, readyToMove: true });
  // Once the latest due time is reported, it is no longer silent.
  if (due.length > 2) {
    const latest = await ops.runStart(agent, plan.id, due.at(-1)!.dueAt);
    await ops.runFinish(agent, latest.runId, "done", "Sent the morning report with orders and stock.", { notable: "none" });
  }
  expect((await ops.takenOverView(w.id))[0]).toMatchObject({ silentSince: null, missedRuns: 0 });
  expect(((await ops.briefing(w.id)) as { takenOver?: unknown[] }).takenOver).toHaveLength(1);
  expect(ops.MIRROR).toMatch(/word for word/);
  // The move: clearing where it runs, journalled with what was there before. Leaving it out keeps it.
  await ops.scheduleSave(agent, { id: plan.id, title: "Morning report", recurrence: { freq: "daily", time: "06:00" } });
  expect((await ops.takenOverView(w.id))).toHaveLength(1);
  const moved = await ops.scheduleSave(agent, { id: plan.id, title: "Morning report", recurrence: { freq: "daily", time: "06:00" }, runsIn: null });
  expect(moved.runsIn).toBeNull();
  expect(await ops.takenOverView(w.id)).toEqual([]);
  const [entry] = await ops.journalQuery(w.id, { type: "schedule.saved", refs: [{ kind: "schedule", key: plan.id }] });
  expect(entry.details).toMatchObject({ runsIn: null, before: { runsIn: "Grok, task Morning report" } });
});
test("Mirror check: a text delivered cut is truncated, never in step, and the check says so", async () => {
  const w = await ops.ensureWorkspace({ id: "u-mirror-cut", email: "mirror-cut@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };
  const cut500 = "a".repeat(499) + "b";
  const memory = await ops.docWrite(human, { title: "Guests", kind: "facts", body: cut500 });
  const whole = await ops.docWrite(human, { title: "Season", kind: "facts", body: "Season runs May to October." });
  const ellipsis = await ops.docWrite(human, { title: "Prices", kind: "facts", body: "Prices rise in July and…" });
  const r = await ops.mirrorCheck(agentCtx, { livesIn: "Grok", items: [
    { kind: "memory", name: "Guests", text: cut500, target: { kind: "knowledge", key: memory.id } },
    { kind: "memory", name: "Season", text: "Season runs May to October.", target: { kind: "knowledge", key: whole.id } },
    { kind: "memory", name: "Prices", text: "Prices rise in July and…", target: { kind: "knowledge", key: ellipsis.id } },
  ] });
  expect(r.items.map((i) => [i.name, i.state])).toEqual([["Guests", "maybe_truncated"], ["Season", "in_step"], ["Prices", "truncated"]]);
  expect(r.counts).toMatchObject({ in_step: 1, truncated: 1, maybe_truncated: 1 });
  expect(r.next.join(" ")).toMatch(/1 piece was delivered cut/);
  expect(r.next.join(" ")).toMatch(/exactly a round length/);
  // Said to end there, it counts; said to be cut, it never does.
  const again = await ops.mirrorCheck(agentCtx, { livesIn: "Grok", items: [
    { kind: "memory", name: "Guests", text: cut500, target: { kind: "knowledge", key: memory.id }, cut: false },
    { kind: "memory", name: "Season", text: "Season runs May to October.", target: { kind: "knowledge", key: whole.id }, cut: true },
  ] });
  expect(again.items.map((i) => i.state)).toEqual(["in_step", "truncated"]);
  expect(ops.mirrorLooksCut("x".repeat(1024))).toBe("round");
  expect(ops.mirrorLooksCut("Prices rise…")).toBe("cut");
  expect(ops.mirrorLooksCut("x".repeat(731))).toBeNull();
  expect((await ops.mirrorList(w.id))[0].counts).toMatchObject({ truncated: 2, maybe_truncated: 0 });
});
test("Mirror check: what lives in the founder's AI held against what is kept here, by the platform's own checksums", async () => {
  const w = await ops.ensureWorkspace({ id: "u-mirror", email: "mirror@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };
  const { client, close } = await mcpClient(agentCtx);
  const callAs = async (name: string, args: Record<string, unknown>) => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return res.isError ? { error: res.content[0].text } : JSON.parse(res.content[0].text);
  };

  // What was mirrored: a routine as a timetable entry, a bot's instructions as a guideline, a connector as an account, a sheet as a table.
  const routine = "Every morning, read the new bookings.\nWrite one line per booking into the sheet.\nTell me what is out of the ordinary.";
  const entry = await ops.scheduleSave(human, { title: "Morning bookings", instructions: `Lives in: Grok · routine Morning bookings · https://grok.com/r/1\n\n${routine}`, recurrence: { freq: "daily", time: "07:00" }, runsIn: "Grok, routine Morning bookings" });
  const bot = await ops.docWrite(human, { title: "Camper bot", kind: "guideline", body: "Lives in: Grok · bot Camper bot\nYou answer guests.\nYou never promise a date." });
  await ops.accountSave(human, { name: "Google Drive", service: "google_drive" });
  const sheet = await ops.documentCreate(human, { title: "Bookings", kind: "table", csv: "guest,nights\nAnna,3\n" });

  const first = await callAs("mirror_check", {
    livesIn: "Grok",
    totals: { routine: 2, bot: 1 },
    items: [
      // Line ends and blanks at the end of a line do not count; the "Lives in:" line here does not either.
      { kind: "routine", name: "Morning bookings", link: "https://grok.com/r/1", text: routine.replace(/\n/g, "  \r\n"), target: { kind: "schedule", key: entry.id } },
      // A summary is not the text: it differs, and the answer says where.
      { kind: "bot", name: "Camper bot", text: "You answer guests.\nYou are friendly.", target: { kind: "knowledge", key: bot.id } },
      { kind: "connector", name: "Google Drive", target: { kind: "account", key: "google_drive" } },
      { kind: "page", name: "Bookings sheet", text: "\"guest\",\"nights\"\r\n\"Anna\",\"3\"", target: { kind: "document", key: sheet.id } },
      { kind: "memory", name: "What Grok remembers", text: "The camper sleeps four." },
    ],
  });
  expect(first.counts).toMatchObject({ in_step: 2, differs: 1, present: 1, missing_here: 1, gone_there: 0 });
  expect(first.uncounted).toEqual({ routine: 1 });
  const byName = (r: { items: { name: string }[] }, n: string) => r.items.find((i) => i.name === n) as Record<string, unknown>;
  expect(byName(first, "Camper bot")).toMatchObject({ state: "differs", firstDifference: { line: 2, there: "You are friendly.", here: "You never promise a date." } });
  expect(byName(first, "What Grok remembers").state).toBe("missing_here");
  expect(first.next.length).toBeGreaterThan(1);

  // One entry per check, with the hashes, found by the place and by what is off.
  const [entryJ] = await ops.journalQuery(w.id, { type: "mirror.checked", refs: [{ kind: "mirror", key: "grok" }] });
  expect(entryJ.details).toMatchObject({ livesIn: "Grok", counts: { in_step: 2 }, uncounted: { routine: 1 } });
  const items = (entryJ.details as { items: { name: string; sourceHash: string | null; localHash: string | null }[] }).items;
  const morning = items.find((i) => i.name === "Morning bookings")!;
  expect(morning.sourceHash).toMatch(/^[0-9a-f]{64}$/);
  expect(morning.sourceHash).toBe(morning.localHash);
  expect(await ops.journalQuery(w.id, { type: "mirror.checked", refs: [{ kind: "doc", key: bot.id }] })).toHaveLength(1);
  expect(JSON.stringify(entryJ.details)).not.toContain("You are friendly");

  // Put right here, checked again; a complete list marks what is no longer named there. The place keeps its spelling.
  await ops.docWrite(human, { id: bot.id, title: "Camper bot", kind: "guideline", body: "Lives in: Grok · bot Camper bot\nYou answer guests.\nYou are friendly." });
  const memo = await ops.docWrite(human, { title: "What Grok remembers", body: "The camper sleeps four." });
  const second = await ops.mirrorCheck(agentCtx, {
    livesIn: "grok ", complete: true,
    items: [
      { kind: "bot", name: "camper BOT", text: "You answer guests.\nYou are friendly." },
      { kind: "memory", name: "What Grok remembers", text: "The camper sleeps four.", target: { kind: "knowledge", key: memo.id } },
    ],
  });
  expect(second).toMatchObject({ livesIn: "Grok", counts: { in_step: 2, gone_there: 3 } });
  expect(second.goneThere!.map((g) => g.name).sort()).toEqual(["Bookings sheet", "Google Drive", "Morning bookings"]);
  const listed = await callAs("mirror_list", {});
  expect(listed.places).toMatchObject([{ livesIn: "Grok", counts: { in_step: 2, gone_there: 3 } }]);
  expect(listed.pieces).toHaveLength(5);
  // A page at a time, the rest behind nextCursor.
  const two = await callAs("mirror_list", { limit: 2 });
  expect(two).toMatchObject({ total: 5, nextCursor: expect.any(String) });
  expect((await callAs("mirror_list", { limit: 2, cursor: two.nextCursor })).pieces[0].name).not.toBe(two.pieces[0].name);

  // What it refuses, in words.
  expect((await callAs("mirror_check", { livesIn: "Grok", items: [{ kind: "spaceship", name: "x" }] })).error).toBeTruthy();
  await expect(ops.mirrorCheck(agentCtx, { livesIn: " ", items: [{ kind: "bot", name: "x" }] })).rejects.toThrow(/livesIn/);
  await expect(ops.mirrorCheck(agentCtx, { livesIn: "Grok", items: [] })).rejects.toThrow(/at least one/);
  await expect(ops.mirrorCheck(agentCtx, { livesIn: "Grok", items: [{ kind: "bot", name: "A" }, { kind: "bot", name: "a" }] })).rejects.toThrow(/twice/);
  await expect(ops.mirrorCheck(agentCtx, { livesIn: "Grok", items: [{ kind: "bot", name: "A", target: { kind: "rocket", key: "x" } }] })).rejects.toThrow(/target.kind/);
  // A target that is no id is missing here, never a database error.
  expect((await ops.mirrorCheck(agentCtx, { livesIn: "Grok", items: [{ kind: "routine", name: "Odd", text: "x", target: { kind: "schedule", key: "not-an-id" } }] })).counts.missing_here).toBe(1);
  await close();
});
test("Ready to take over: what stands between the company and another AI taking over, read off what is there", async () => {
  const w = await ops.ensureWorkspace({ id: "u-ready", email: "ready@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(human, "Run the camper rental.");
  const grokToken = await ops.createAgentToken(human, "Grok");
  const grok = (await ops.resolveAgentToken(grokToken))!;
  const keys = (r: { gaps: { key: string }[] }) => r.gaps.map((g) => g.key).sort();

  // One AI, no note, nothing mirrored: two gaps, and nothing to check yet.
  const empty = await ops.takeoverReadiness(w.id);
  expect(empty).toMatchObject({ ready: false, places: [] });
  expect(keys(empty)).toEqual(["no_backup", "note_missing"]);
  // The agent is told only once something lives elsewhere.
  expect((await ops.briefing(w.id, undefined, grok.accessId)).readyToHandOver).toBeUndefined();

  // A routine runs in Grok and was never held against its copy; one piece differs.
  const routine = "Every morning, read the new bookings.";
  const entry = await ops.scheduleSave(human, { title: "Morning", instructions: routine, recurrence: { freq: "daily", time: "07:00" }, runsIn: "Grok, routine Morning" });
  await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "routine", name: "Evening", text: "x" }] });
  await ops.docAddTemplates(human, ["handoff"]);
  const claude = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Claude")))!;
  // Something lives elsewhere now: the mirror stays fresh only if the AI comes by itself.
  expect(keys(await ops.takeoverReadiness(w.id))).toEqual(["not_woken", "off", "rehearsal_none", "routines_unchecked"]);
  expect((await ops.briefing(w.id, undefined, grok.accessId)).readyToHandOver!.gaps.find((g) => g.key === "not_woken")!.do).toContain("timetable_wake");
  // A wake-up address that answered its last knock wakes it too: no routine of its own is asked for then.
  const { nudgeWire } = await import("../nudge");
  const realPost = nudgeWire.post;
  nudgeWire.post = async () => ({ status: 202, json: {} });
  try {
    await ops.agentNudgeSet(human, grok.accessId!, "https://hooks.example.com/grok", "token-of-the-routine");
    await ops.agentNudgeTest(human, grok.accessId!);
    expect(keys(await ops.takeoverReadiness(w.id))).toContain("not_woken");
    await ops.agentAt(grok, "desk_wake_check");
    expect(keys(await ops.takeoverReadiness(w.id))).toContain("not_woken"); // the short check only reads
    await ops.agentAt(grok, "briefing");
    expect(keys(await ops.takeoverReadiness(w.id))).not.toContain("not_woken");
    await ops.agentNudgeSet(human, grok.accessId!, "");
  } finally {
    nudgeWire.post = realPost;
  }
  await ops.wakeReport(grok, { everyMinutes: 1440, where: "Grok, routine Briefing" });
  const gaps = await ops.takeoverReadiness(w.id);
  expect(keys(gaps)).toEqual(["off", "rehearsal_none", "routines_unchecked"]);
  // Mail comes only through the AI until a mailbox is connected: told, never a gap.
  expect(gaps.mailDirect).toBe(false);
  // A wake reported and not borne out is a gap again.
  expect((await ops.takeoverReadiness(w.id, new Date(Date.now() + 3 * 86400_000))).gaps).toContainEqual({ key: "not_woken", silent: true });
  expect(gaps.places).toEqual([expect.objectContaining({ livesIn: "Grok", pieces: 1, inStep: 0, off: 1 })]);
  const told = (await ops.briefing(w.id, undefined, grok.accessId)).readyToHandOver!;
  expect(told.gaps.map((g) => g.key).sort()).toEqual(["off", "rehearsal_none", "routines_unchecked"]);
  expect(told.gaps[0].do).toBeTruthy();

  // Put right: the piece checked word for word against the entry it became. Ready.
  await ops.mirrorCheck(grok, { livesIn: "Grok", complete: true, items: [{ kind: "routine", name: "Morning", text: routine, target: { kind: "schedule", key: entry.id } }] });
  // The piece no longer named there counts, as the founder's to settle, until it is taken out of the mirror.
  expect(keys(await ops.takeoverReadiness(w.id))).toEqual(["gone_there", "rehearsal_none"]);
  await expect(ops.mirrorCheck(grok, { livesIn: "Grok", items: [], drop: [{ kind: "routine", name: "Nope" }] })).rejects.toThrow(/earlier checks/);
  expect((await ops.mirrorCheck(grok, { livesIn: "Grok", items: [], drop: [{ kind: "routine", name: "evening" }] })).dropped).toEqual([{ kind: "routine", name: "Evening" }]);
  const [dropEntry] = await ops.journalQuery(w.id, { type: "mirror.checked", limit: 1 });
  expect(dropEntry.details).toMatchObject({ dropped: [{ name: "Evening", before: { state: "gone_there" } }] });
  expect(keys(await ops.takeoverReadiness(w.id))).toEqual(["rehearsal_none"]);

  // The rehearsal: only the founder starts it, never with the AI the co-founder thinks with, and one at a time.
  await ops.cofounderSwitch(human, grok.accessId!);
  await expect(ops.rehearsalStart(grok, claude.accessId!)).rejects.toThrow(/Only the founder/);
  await expect(ops.rehearsalStart(human, grok.accessId!)).rejects.toThrow(/thinks with now/);
  const asked = await ops.rehearsalStart(human, claude.accessId!);
  expect((await ops.rehearsalStart(human, claude.accessId!)).id).toBe(asked.id);
  // Only the AI asked is told, and only it answers.
  expect((await ops.briefing(w.id, undefined, claude.accessId)).rehearsal).toMatchObject({ what: ops.REHEARSE });
  expect((await ops.briefing(w.id, undefined, grok.accessId)).rehearsal).toBeUndefined();
  await expect(ops.rehearsalAnswer(grok, { tomorrow: ["x"], missing: [], unclear: [] })).rejects.toThrow(/No rehearsal is open/);
  await expect(ops.rehearsalAnswer(claude, { tomorrow: [], missing: [], unclear: [] })).rejects.toThrow(/tomorrow/);
  // It changed something meanwhile: counted, and shown to the founder.
  await ops.docWrite(claude, { title: "Scratch", body: "a note" });
  const first = await ops.rehearsalAnswer(claude, { tomorrow: ["Run Morning at 07:00 and read the new bookings."], missing: ["Where the booking calendar lives and how to sign in to it."], unclear: [] });
  expect(first).toMatchObject({ missing: 1, changed: 1 });
  const [answered] = await ops.rehearsalList(w.id);
  expect(answered).toMatchObject({ name: "Claude", missing: ["Where the booking calendar lives and how to sign in to it."], changed: 1 });
  // What it missed goes to the AI doing the work, and only a new rehearsal closes it.
  expect(keys(await ops.takeoverReadiness(w.id))).toEqual(["rehearsal_missing"]);
  const todo = (await ops.briefing(w.id, undefined, grok.accessId)).readyToHandOver!;
  expect(todo.gaps[0]).toMatchObject({ key: "rehearsal_missing", missing: ["Where the booking calendar lives and how to sign in to it."] });
  await ops.rehearsalStart(human, claude.accessId!);
  await ops.rehearsalAnswer(claude, { tomorrow: ["Run Morning at 07:00."], missing: [], unclear: ["Why Evening was dropped."] });
  expect(await ops.takeoverReadiness(w.id)).toMatchObject({ ready: true, gaps: [] });
  expect((await ops.rehearsalList(w.id))[0]).toMatchObject({ changed: 0, unclear: ["Why Evening was dropped."] });
  expect((await ops.journalQuery(w.id, { type: "rehearsal.answered", limit: 1 }))[0].summary).toContain("nothing missing");
  expect((await ops.briefing(w.id, undefined, grok.accessId)).readyToHandOver).toBeUndefined();
  // A month on, the rehearsal is out of date.
  expect(keys(await ops.takeoverReadiness(w.id, new Date(Date.now() + 31 * 86400_000)))).toEqual(expect.arrayContaining(["rehearsal_old"]));
  // Time passes: unchecked pieces and an old note are gaps again.
  const later = await ops.takeoverReadiness(w.id, new Date(Date.now() + 10 * 86400_000));
  expect(keys(later)).toEqual(expect.arrayContaining(["stale", "note_old"]));
});
test("After a real takeover: reads say they are harmless, pieces without a text count as taken, a proposal is one line, the day owes nothing from before", async () => {
  const w = await ops.ensureWorkspace({ id: "u-quickfix", email: "quickfix@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.simpleStartBegin(human);
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  // A client that is not told a read is harmless must assume it is not (the protocol's defaults), and asks before every read.
  const { client, close } = await mcpClient(grok);
  const tools = (await client.listTools()).tools;
  await close();
  expect(tools.find((t) => t.name === "briefing")?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
  expect(tools.find((t) => t.name === "mirror_list")?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  expect(tools.find((t) => t.name === "work_report")?.annotations).toMatchObject({ readOnlyHint: false });
  // What claims to only read changes nothing: the short wake check and a room's board read; what notes or makes something says so.
  for (const name of ["desk_wake_check", "room_board", "import_status"]) expect(tools.find((t) => t.name === name)?.annotations, name).toMatchObject({ readOnlyHint: true });
  for (const name of ["room_read", "room_board_start", "room_members", "team_outline", "kpi_desk", "import_batch"]) expect(tools.find((t) => t.name === name)?.annotations, name).toMatchObject({ readOnlyHint: false });
  // A bot without a text of its own is there but never word for word: it counts as taken over, and the desk says why.
  const guide = await ops.docWrite(grok, { title: "Growth bot", kind: "guideline", body: "Lives in: Grok · bot Growth bot\nYou grow the business." });
  await ops.mirrorCheck(grok, { livesIn: "Grok", complete: true, totals: { bot: 2, memory: 1 }, items: [
    { kind: "bot", name: "Growth bot", text: "You grow the business.", target: { kind: "knowledge", key: guide.id } },
    { kind: "bot", name: "Ops bot", target: { kind: "knowledge", key: guide.id } },
    { kind: "memory", name: "Fleet" },
  ] });
  expect(await ops.mirrorInventory(w.id)).toMatchObject({ listed: 3, inStep: 1, present: 1, taken: 2 });
  // A proposal and the approval it asks for are one line in the setup.
  await ops.accountSave(grok, { name: "Old mailbox", service: "gmail", handle: "old@example.org" });
  const [account] = await ops.accountList(w.id);
  await ops.accountRemovePropose(grok, account.key, "It belongs to another business.");
  const feed = await ops.setupFeed(w.id, new Date(Date.now() - 3600_000));
  const about = feed.filter((l) => l.kind === "ai" && l.text.includes("Old mailbox"));
  expect(about.filter((l) => l.kind === "ai" && !l.text.includes("saved"))).toHaveLength(1);
  // A routine mirrored at six in the evening owes nothing for seven in the morning: it ran, if at all, where it lived.
  const set = await ops.ensureWorkspace({ id: "u-quickfix-day", email: "quickfix-day@b.c" }, "en");
  const owner = { workspaceId: set.id, actor: "human:Test", locale: "en" as const };
  const earlier = new Intl.DateTimeFormat("en-GB", { timeZone: set.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(Date.now() - 3600_000));
  await ops.scheduleSave(owner, { title: "Early", instructions: "Read the bookings.", recurrence: { freq: "daily", time: earlier } });
  const day = await ops.workDay(set.id);
  expect(day.agents.flatMap((a) => a.missed)).not.toContain("Early");
  // The origin line is for the agent; pages show the text without it, and a list's preview without markdown.
  const { withoutLivesIn, plainStart } = await import("../lives-in");
  expect(withoutLivesIn("Lives in: Grok · bot Growth (Grok-Bot, id 12)")).toBe("");
  expect(withoutLivesIn("Lives in: Grok · bot Growth (Grok-Bot, id 12). Grows the business.")).toBe("Grows the business.");
  expect(withoutLivesIn("Lives in: Grok · routine Morning\n\nRead the bookings.")).toBe("Read the bookings.");
  expect(plainStart("Lives in: Grok · memory\n## The way we chose\n**Fresh** start, see [here](https://a.b).")).toBe("The way we chose Fresh start, see here.");
  // The people who run the company with the founder have a relation of their own.
  const claudia = await ops.contactSave(human, { name: "Claudia Berg", relations: ["team"] });
  expect(claudia.relations).toEqual(["team"]);
  expect((await ops.contactCounts(w.id)).byRelation.team).toBe(1);
});
test("The move comes in batches: import_batch makes each piece here, checks it, finds it again by its id there; import_status says what is missing or cut", async () => {
  const w = await ops.ensureWorkspace({ id: "u-import", email: "import@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.simpleStartBegin(founder);
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok", "write", undefined, { tools: "core" })))!;
  const imp = async (args: Record<string, unknown>) => {
    const { client, close } = await mcpClient(grok);
    const out = (await client.callTool({ name: "import_batch", arguments: { livesIn: "Grok", ...args } })) as { isError?: boolean; content: { text: string }[] };
    await close();
    if (out.isError) throw new Error(out.content[0].text);
    return JSON.parse(out.content[0].text);
  };
  const totals = { memory: 2, bot: 1, routine: 1, group: 1, task: 1, contact: 1 };
  const cutText = "c".repeat(500);
  const mem = await imp({ type: "memory", totals, items: [
    { id: "m1", name: "Our customers", text: "Mostly cafés in Berlin." },
    { id: "m2", name: "Pricing", text: cutText },
  ] });
  expect(mem).toMatchObject({ created: 2, truncated: 0, maybeTruncated: 1 });
  expect(mem.items.find((i: { name: string }) => i.name === "Pricing").check).toBe("maybe_truncated");
  const bot = await imp({ type: "bot", totals, items: [{ id: "b1", name: "Growth Bot", text: "You find new cafés." }] });
  expect(bot.items[0]).toMatchObject({ state: "created", target: { kind: "knowledge" }, check: "in_step" });
  expect((await ops.roleList(w.id)).map((r) => r.name)).toContain("Growth Bot");
  const routine = await imp({ type: "routine", totals, items: [{ id: "r1", name: "Morning check", text: "1. Read the orders.\n2. Report.", recurrence: { freq: "daily", time: "08:00" } }] });
  const skillKey = routine.items[0].target.key;
  // A routine whose prompt could not be read there gets no skill, but its timetable entry (name, rhythm, its bot,
  // paused), and stays open as "prompt missing"; once the prompt comes, the skill is made and the same entry runs it.
  const skillsBefore = (await ops.skillList(w.id)).length;
  const noPrompt = await imp({ type: "routine", items: [{ id: "r2", name: "Night run", recurrence: { freq: "daily", time: "02:00" }, member: "Growth Bot", paused: true }] });
  expect(noPrompt).toMatchObject({ created: 0, promptMissing: 1, items: [{ state: "open", check: "text_missing", target: { kind: "schedule" } }] });
  expect((await ops.skillList(w.id)).length).toBe(skillsBefore);
  const night = (await ops.scheduleList(w.id)).find((p) => p.title === "Night run")!;
  expect(night).toMatchObject({ active: false, skillKey: null, recurrence: { freq: "daily", time: "02:00" }, runsIn: "Grok, routine Night run" });
  expect(night.instructions).toContain("Prompt missing");
  expect(night.roleKey).toBe((await ops.roleList(w.id)).find((r) => r.name === "Growth Bot")!.key);
  // Without a recurrence and without a prompt it is still made: a skill that says the prompt is missing, switched off.
  const sometimes = await imp({ type: "routine", items: [{ id: "r3", name: "Sometimes", trigger: "manual" }] });
  expect(sometimes).toMatchObject({ imported: 1, incomplete: 1, complete: 0, items: [{ state: "open", check: "text_missing", target: { kind: "skill" } }] });
  const sometimesSkill = (await ops.skillList(w.id)).find((k) => k.key === sometimes.items[0].target.key)!;
  expect(sometimesSkill).toMatchObject({ active: false, trigger: { kind: "manual" } });
  expect(sometimesSkill.body).toContain("Prompt missing");
  // A routine without a rhythm there (a mail listener, paused) is a skill with that trigger and no timetable entry.
  const entriesBefore = (await ops.scheduleList(w.id)).length;
  const listener = await imp({ type: "routine", items: [{ id: "r4", name: "Gmail listener", text: "1. Read the new mail.\n2. File invoices.", trigger: "event", sources: ["mailbox"], on: "new Gmail message", paused: true }] });
  expect(listener).toMatchObject({ imported: 1, complete: 1, items: [{ state: "created", target: { kind: "skill" }, check: "in_step" }] });
  const listenerSkill = (await ops.skillList(w.id)).find((k) => k.key === listener.items[0].target.key)!;
  expect(listenerSkill).toMatchObject({ active: false, trigger: { kind: "event", sources: ["mailbox"] } });
  expect(listenerSkill.summary).toContain("new Gmail message");
  expect((await ops.scheduleList(w.id)).length).toBe(entriesBefore);
  // A text over the ceiling of one piece is refused for that piece alone, with what to do; the rest goes on.
  const long = await imp({ type: "memory", items: [{ id: "big", name: "Huge", text: "x".repeat(ops.MIRROR_CHECK.textChars + 1) }, { id: "m3", name: "Small", text: "Fine." }] });
  expect(long).toMatchObject({ created: 1, refused: 1 });
  expect(long.items[0].error).toContain(`at most ${ops.MIRROR_CHECK.textChars}`);
  expect(routine.items[0].check).toBe("in_step");
  const entry = (await ops.scheduleList(w.id)).find((p) => p.skillKey === skillKey)!;
  expect(entry.runsIn).toContain("Grok");
  expect(entry.instructions).toContain(skillKey);
  // Groups name their bots; a bot not put in yet is refused for that item, the rest goes on.
  const groups = await imp({ type: "group", totals, items: [{ id: "g1", name: "Growth team", members: ["Growth Bot"] }, { id: "g2", name: "Ghosts", members: ["Nobody"] }] });
  expect(groups).toMatchObject({ created: 1, refused: 1 });
  expect(groups.items[1].error).toContain("Nobody");
  await imp({ type: "task", totals, items: [{ id: "t1", name: "Answer Café Rot", text: "They asked for a sample.", member: "Growth Bot" }] });
  await imp({ type: "contact", totals, items: [{ id: "c1", name: "Café Rot", contactKind: "organization", email: "hallo@cafe-rot.de" }] });

  // Sent again: found by its id there, changed only where the text changed, even under a new name.
  const again = await imp({ type: "memory", items: [{ id: "m1", name: "Our customers (2026)", text: "Mostly cafés in Berlin and Hamburg." }, { id: "m2", name: "Pricing", text: "Espresso 2.40, cappuccino 3.20." }] });
  expect(again).toMatchObject({ created: 0, updated: 2, truncated: 0, maybeTruncated: 0 });
  expect((await ops.docList(w.id)).filter((d) => d.title.startsWith("Our customers")).length).toBe(1);
  expect((await imp({ type: "memory", items: [{ id: "m2", name: "Pricing", text: "Espresso 2.40, cappuccino 3.20." }] })).unchanged).toBe(1);

  // The prompt comes after all: its skill is made and the entry made before runs it, still paused.
  const nightNow = await imp({ type: "routine", items: [{ id: "r2", name: "Night run", text: "Back up the day's orders.", recurrence: { freq: "daily", time: "02:00" } }] });
  expect(nightNow.items[0]).toMatchObject({ state: "updated", target: { kind: "skill" }, check: "in_step" });
  const nightEntry = (await ops.scheduleList(w.id)).find((p) => p.id === night.id)!;
  expect(nightEntry).toMatchObject({ skillKey: nightNow.items[0].target.key, active: false });
  expect(nightEntry.instructions).toContain(nightNow.items[0].target.key);
  expect((await ops.scheduleList(w.id)).filter((p) => p.title === "Night run")).toHaveLength(1);
  // Figures come in as KPIs with their value now; sent again with the same value nothing new is recorded.
  const figures = await imp({ type: "kpi", items: [{ id: "k1", name: "Aktive Nutzer", unit: "users", value: 1200, target: 2000 }] });
  expect(figures.items[0]).toMatchObject({ state: "created", target: { kind: "kpi", key: "aktive_nutzer" }, check: "present" });
  const active = (await ops.kpiOverview(w.id)).find((k) => k.key === "aktive_nutzer")!;
  expect(active).toMatchObject({ name: "Aktive Nutzer", unit: "users", target: 2000 });
  expect(active.history.map((h) => h.value)).toEqual([1200]);
  expect((await imp({ type: "kpi", items: [{ id: "k1", name: "Aktive Nutzer", unit: "users", value: 1200, target: 2000 }] })).unchanged).toBe(1);
  expect((await imp({ type: "kpi", items: [{ id: "k1", name: "Aktive Nutzer", value: 1300 }] })).updated).toBe(1);
  // Several items of one figure with different times are its measurement series, each value recorded once at its time.
  const series = [{ name: "Umsatz", unit: "EUR", value: 100, at: "2026-09-01T00:00:00Z" }, { name: "Umsatz", value: 140, at: "2026-11-01T00:00:00Z" }, { name: "Umsatz", value: 120, at: "2026-10-01T00:00:00Z" }];
  expect((await imp({ type: "kpi", items: series })).items).toHaveLength(1);
  const revenue = () => ops.kpiOverview(w.id).then((all) => all.find((k) => k.key === "umsatz")!);
  expect((await revenue()).history.map((h) => h.value).sort()).toEqual([100, 120, 140]);
  expect((await imp({ type: "kpi", items: [{ name: "Umsatz", value: 140, at: "2026-11-01T00:00:00Z", history: [{ value: 100, at: "2026-09-01T00:00:00Z" }] }] })).unchanged).toBe(1);
  expect((await revenue()).history).toHaveLength(3);
  // A text its source only ever gives cut is taken as it is, apart from what is cut and still to come.
  const preview = await imp({ type: "page", items: [{ id: "p1", name: "Weekly summary", text: "The week in short…", truncatedAtSource: true }] });
  expect(preview).toMatchObject({ truncated: 0, cutAtSource: 1, items: [{ check: "cut_at_source" }] });

  // Where it stands: the group that failed is open, nothing is cut any more.
  const { client, close } = await mcpClient(grok);
  const status = JSON.parse(((await client.callTool({ name: "import_status", arguments: {} })) as { content: { text: string }[] }).content[0].text);
  await close();
  const kinds = status.places[0].kinds as { kind: string; imported: number; truncated: string[]; promptMissing: string[]; open: { name: string }[]; missing: number | null }[];
  expect(kinds.find((k) => k.kind === "memory")).toMatchObject({ truncated: [], maybeTruncated: [], missing: 0 });
  expect(kinds.find((k) => k.kind === "group")!.open.map((o) => o.name)).toContain("Ghosts");
  expect(kinds.find((k) => k.kind === "routine")).toMatchObject({ promptMissing: ["Sometimes"], open: [], imported: 4, complete: 3, incomplete: 1, line: "4 of 1 imported (1 without prompt)" });
  // Routines imported word for word count as held against their timetable entries.
  expect((await ops.takeoverReadiness(w.id)).gaps.find((g) => g.key === "routines_unchecked")).toBeUndefined();
  expect(kinds.find((k) => k.kind === "page")).toMatchObject({ imported: 1, cutAtSource: ["Weekly summary"], truncated: [] });
  expect(kinds.find((k) => k.kind === "kpi")).toMatchObject({ imported: 2 });
  // The office names each kind of gap apart.
  expect((await ops.takeoverReadiness(w.id)).gaps.find((g) => g.key === "off")).toMatchObject({ byState: { text_missing: 1, missing_here: 2 } });
  // A prompt nobody here can read (it belongs to another bot) is made and open on purpose: it does not hold up the step.
  expect(kinds.find((k) => k.kind === "routine")!.promptMissing).toEqual(["Sometimes"]);
  expect(await ops.importComplete(w.id)).toBe(true);
  expect((await ops.settlingIn(w.id)).steps.find((st) => st.key === "taken")?.done).toBe(true);
  expect((await ops.journalQuery(w.id, { type: "mirror.checked", limit: 20 })).length).toBeGreaterThanOrEqual(7);
});
test("One sync agent per installation: another bot's prompts wait on it, never count as open, and come in through the sync agent or, from elsewhere, its own address", async () => {
  const w = await ops.ensureWorkspace({ id: "u-per-bot", email: "per-bot@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.simpleStartBegin(founder);
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok", "write", undefined, { tools: "core" })))!;
  await ops.importBatch(grok, { livesIn: "Grok", type: "bot", items: [{ id: "b1", name: "Vanmigo" }] });
  await ops.importBatch(grok, { livesIn: "Grok", type: "routine", items: [
    { id: "r1", name: "Vanmigo morning", recurrence: { freq: "daily", time: "08:00" }, member: "Vanmigo" },
    { id: "r2", name: "Vanmigo on call", trigger: "manual", member: "Vanmigo" },
  ] });
  const since = (await ops.getWorkspace(w.id)).shadowSince!;
  let [bot] = await ops.botOnboarding(w.id, since);
  expect(bot).toMatchObject({ name: "Vanmigo", livesIn: "Grok", docked: false, routines: 2, waiting: 2, waitingNames: ["Vanmigo morning", "Vanmigo on call"], done: false, path: expect.stringMatching(/^\/api\/mcp\//) });
  // Waiting on the bot, never "off": the AI that put them in has nothing to send again.
  let ready = await ops.takeoverReadiness(w.id);
  expect(ready.gaps.find((g) => g.key === "off")).toBeUndefined();
  expect(ready.gaps.find((g) => g.key === "waiting_bots")).toMatchObject({ count: 2, bots: [expect.objectContaining({ name: "Vanmigo", waiting: 2, docked: false })] });
  expect((await ops.importStatus(w.id)).waitingOnBots).toEqual([expect.objectContaining({ bot: "Vanmigo", prompts: 2, how: expect.stringContaining("member") })]);
  // The sync agent asks its teammate and puts the answer in itself, for the bot.
  await ops.importBatch(grok, { livesIn: "Grok", type: "routine", items: [{ id: "r1", name: "Vanmigo morning", text: "1. Read the overnight messages.\n2. Report.", recurrence: { freq: "daily", time: "08:00" }, member: "Vanmigo" }] });
  [bot] = await ops.botOnboarding(w.id, since);
  expect(bot).toMatchObject({ waiting: 1, inStep: 1, done: false });
  // A bot that runs elsewhere brings its own through its own member's key.
  const vanmigo = (await ops.resolveAgentToken(await ops.roleCreateAccess(founder, bot.key)))!;
  await ops.importBatch(vanmigo, { livesIn: "Grok", type: "routine", items: [{ id: "r2", name: "Vanmigo on call", text: "Answer when asked.", trigger: "manual", member: "Vanmigo" }] });
  await ops.workReport(vanmigo, { agent: "Vanmigo", done: "Took myself over" });
  [bot] = await ops.botOnboarding(w.id, since);
  expect(bot).toMatchObject({ docked: true, waiting: 0, inStep: 2, done: true, lastReportAt: expect.any(Date) });
  ready = await ops.takeoverReadiness(w.id);
  expect(ready.gaps.find((g) => g.key === "waiting_bots")).toBeUndefined();
});
test("The sync agent reconciles the day's delta: new and changed go in, deleted is proposed for removal, a bot's prompt that came is complete", async () => {
  const w = await ops.ensureWorkspace({ id: "u-reconcile", email: "reconcile@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.simpleStartBegin(founder);
  const sync = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok", "write", undefined, { tools: "core" })))!;
  await ops.importBatch(sync, { livesIn: "Grok", type: "bot", items: [{ id: "b1", name: "Kira" }] });
  await ops.importBatch(sync, { livesIn: "Grok", type: "routine", items: [
    { id: "r1", name: "SideOffice-Desk Anstupser", text: "Fetch the briefing.", recurrence: { freq: "daily", time: "06:00" } },
    { id: "r2", name: "Kira digest", recurrence: { freq: "daily", time: "07:00" }, member: "Kira" },
  ] });
  const entry = (await ops.scheduleList(w.id)).find((p) => p.title === "SideOffice-Desk Anstupser")!;
  expect(entry).toBeTruthy();
  const out = await ops.reconcile(sync, { livesIn: "Grok", changes: [
    { type: "routine", change: "new", id: "r3", name: "Weekly numbers", text: "Count the week.", recurrence: { freq: "weekly", time: "09:00", weekdays: [1] } },
    { type: "routine", change: "changed", id: "r2", name: "Kira digest", text: "1. Read Kira's inbox.\n2. Sum up.", recurrence: { freq: "daily", time: "07:00" }, member: "Kira" },
    { type: "routine", change: "deleted", id: "r1", name: "SideOffice-Desk Anstupser" },
  ] });
  expect(out.new).toEqual([expect.objectContaining({ name: "Weekly numbers", state: "created" })]);
  expect(out.complete).toEqual([{ name: "Kira digest", bot: "Kira" }]);
  const proposal = out.deleted[0].proposal!;
  // Nothing is removed before the yes; it is not paused either.
  expect((await ops.scheduleList(w.id)).find((p) => p.id === entry.id)).toMatchObject({ active: true });
  const [rec] = await ops.journalQuery(w.id, { type: "mirror.reconciled", limit: 1 });
  expect(rec.summary).toMatch(/1 new, 1 changed, 1 gone there, 1 now complete/);
  // A second sync agent for the same place is refused; a bot's own access never reconciles.
  const other = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok 2", "write")))!;
  await expect(ops.reconcile(other, { livesIn: "Grok", changes: [{ type: "routine", change: "new", name: "X", text: "x" }] })).rejects.toThrow(/sync agent already/);
  // The same AI connected again (same application, the old access quiet since) goes on as the sync agent.
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  await db.update(schema.agentTokens).set({ clientName: "Grok", createdAt: new Date(Date.now() - 3 * 3600_000), lastUsedAt: new Date(Date.now() - 2 * 3600_000) }).where(eq(schema.agentTokens.id, sync.accessId!));
  await db.update(schema.agentTokens).set({ clientName: "Grok", createdAt: new Date(Date.now() - 3600_000) }).where(eq(schema.agentTokens.id, other.accessId!));
  expect((await ops.reconcile(other, { livesIn: "Grok", changes: [] })).new).toEqual([]);
  // While the old one still calls, it stays the one.
  for (const a of [sync, other]) await db.update(schema.agentTokens).set({ lastUsedAt: new Date() }).where(eq(schema.agentTokens.id, a.accessId!));
  const third = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok 3", "write")))!;
  await db.update(schema.agentTokens).set({ clientName: "Grok", createdAt: new Date(Date.now() - 1800_000) }).where(eq(schema.agentTokens.id, third.accessId!));
  await expect(ops.reconcile(third, { livesIn: "Grok", changes: [{ type: "routine", change: "new", name: "X", text: "x" }] })).rejects.toThrow(/sync agent already/);
  // The founder's yes removes it here, and it leaves the mirror.
  await ops.itemResolve(founder, proposal, "done", "");
  expect((await ops.scheduleList(w.id)).find((p) => p.id === entry.id)).toBeUndefined();
  expect((await ops.mirrorList(w.id)).flatMap((p) => p.pieces).find((x) => x.name === "SideOffice-Desk Anstupser")).toBeUndefined();
  expect((await ops.journalQuery(w.id, { type: "schedule.removed", limit: 1 }))[0].details).toMatchObject({ scheduleId: entry.id, before: expect.objectContaining({ title: "SideOffice-Desk Anstupser" }) });
});
test("A report through the main access about one member's work is that member's, and says through which access it came", async () => {
  const w = await ops.ensureWorkspace({ id: "u-report-by", email: "report-by@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.roleSave(human, { key: "growth", name: "Growth bot", skillKeys: [] });
  await ops.roleSave(human, { key: "content", name: "Content bot", skillKeys: [] });
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const one = await ops.workReport(grok, { agent: "Grok · Growth bot", done: "Answered three forum threads." });
  const [entry] = await ops.journalQuery(w.id, { type: "work.reported", limit: 1 });
  expect(entry.id).toBe(one.journalId);
  expect(entry.refs).toEqual(expect.arrayContaining([{ kind: "by", key: "growth" }, { kind: "role", key: "growth" }]));
  expect(entry.details).toMatchObject({ member: "growth", reportedThrough: grok.accessId });
  // Two members named, or none: it stays the main access's own.
  await ops.workReport(grok, { agent: "Growth bot / Content bot", done: "Planned the week together." });
  const [both] = await ops.journalQuery(w.id, { type: "work.reported", limit: 1 });
  expect(both.refs.some((r) => r.kind === "by")).toBe(false);
  expect((both.details as { reportedThrough?: string }).reportedThrough).toBeUndefined();
});
test("Figures moved in get a routine that measures them: import_batch ties routines to KPIs, unmeasured KPIs are listed, a report is told what it left out", async () => {
  const w = await ops.ensureWorkspace({ id: "u-kpi-move", email: "kpi@move.example" }, "en");
  const ai = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };

  // The figures first, as the move says; then nothing measures them, and that is listed.
  await ops.importBatch(ai, { livesIn: "Grok", type: "kpi", items: [{ name: "Real accounts", key: "real_accounts", unit: "accounts", value: 11 }, { name: "Instagram followers", key: "ig_followers", value: 300 }] });
  expect((await ops.kpisUnmeasured(w.id)).map((k) => k.key).sort()).toEqual(["ig_followers", "real_accounts"]);
  expect((await ops.importStatus(w.id)).kpisUnmeasured?.kpis.map((k) => k.key).sort()).toEqual(["ig_followers", "real_accounts"]);
  expect(((await ops.briefing(w.id)) as { kpisUnmeasured?: { how: string } }).kpisUnmeasured?.how).toBe(ops.KPI_UNMEASURED_HOW);
  expect((await ops.takeoverReadiness(w.id)).kpisUnmeasured).toHaveLength(2);

  // A routine names what it measures, by key or by name; one that is not a KPI here is said on the item.
  const batch = await ops.importBatch(ai, { livesIn: "Grok", type: "routine", items: [{ id: "r1", name: "Morning dashboard", text: "Count the real accounts and post the dashboard.", recurrence: { freq: "daily", time: "00:01" }, kpis: ["real_accounts", "Newsletter readers"] }] });
  expect(batch.items[0]).toMatchObject({ state: "created", note: expect.stringMatching(/Newsletter readers/) });
  const skillKey = batch.items[0].target!.key;
  expect((await ops.skillGet(w.id, skillKey)).kpis).toEqual(["real_accounts"]);
  expect((await ops.kpisUnmeasured(w.id)).map((k) => k.key)).toEqual(["ig_followers"]);

  // Sent again unchanged with one more figure, by its name: added, never taken away; a switched-off skill stays off.
  await ops.skillSetActive(ai, skillKey, false);
  const again = await ops.importBatch(ai, { livesIn: "Grok", type: "routine", items: [{ id: "r1", name: "Morning dashboard", text: "Count the real accounts and post the dashboard.", recurrence: { freq: "daily", time: "00:01" }, kpis: ["Instagram followers"] }] });
  expect(again.items[0].state).toBe("updated");
  const sk = await ops.skillGet(w.id, skillKey);
  expect(sk.kpis).toEqual(["real_accounts", "ig_followers"]);
  expect(sk.active).toBe(false);
  expect(await ops.skillKpisAdd(ai, skillKey, ["real_accounts"])).toBe(false);
  expect(await ops.journalQuery(w.id, { type: "skill.kpis_set", refs: [{ kind: "skill", key: skillKey }], limit: 5 })).toHaveLength(2);
  await ops.skillSetActive(ai, skillKey, true);
  expect(await ops.kpisUnmeasured(w.id)).toEqual([]);
  expect(await ops.kpiResolve(w.id, ["Real Accounts", "real_accounts", "nope"])).toEqual({ found: ["real_accounts"], unknown: ["nope"] });

  // A run's report that leaves out what its skill measures is told which, with the shape to use.
  const entry = (await ops.scheduleList(w.id)).find((p) => p.skillKey === skillKey)!;
  const rep = await ops.workReport(ai, { agent: "Grok", routineId: entry.id, done: "Posted the morning dashboard to the founder.", notable: "none", kpis: { real_accounts: 12 } });
  expect(rep.notes?.join(" ")).toMatch(/measures ig_followers: report their values under kpis/);
  expect(rep.notes?.join(" ")).not.toMatch(/measures real_accounts/);
});
test("A routine put in from elsewhere takes over the entry made for it before, the one its wording reports to or of its name, never a second", async () => {
  const w = await ops.ensureWorkspace({ id: "u-import-adopt", email: "import-adopt@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok", "write")))!;
  await ops.importBatch(grok, { livesIn: "Grok", type: "bot", items: [{ id: "b1", name: "Kira" }] });
  const kira = (await ops.roleList(w.id)).find((r) => r.name === "Kira")!.key;
  // Made by the AI with timetable_save before it mirrored anything, under other times than run there now.
  const pins = await ops.scheduleSave(grok, { title: "Pinterest plan", recurrence: { freq: "daily", time: "09:00" }, roleKey: kira, runsIn: "Grok, routine Pinterest plan", instructions: "Pin three pictures." });
  const reels = await ops.scheduleSave(grok, { title: "Reels", recurrence: { freq: "daily", time: "18:00" }, roleKey: kira, runsIn: "Grok", instructions: "Post a reel." });
  const before = (await ops.scheduleList(w.id)).length;
  const line = (id: string) => `Last step of every run: work_report in the connector "X" with agent "Kira" and routine_id "${id}".`;
  // Renamed there, but its wording reports to the old entry: that one is taken.
  const out = await ops.importBatch(grok, { livesIn: "Grok", type: "routine", items: [
    { id: "r1", name: "Pinterest plan Mon/Thu", text: `Pin three pictures.\n${line(pins.id)}`, recurrence: { freq: "weekly", time: "09:00", weekdays: [1, 4] }, member: "Kira" },
    { id: "r2", name: "Reels", text: "Post a reel.", recurrence: { freq: "weekly", time: "18:00", weekdays: [5] }, member: "Kira" },
  ] });
  expect(out.items.map((i) => i.target?.kind)).toEqual(["skill", "skill"]);
  const list = await ops.scheduleList(w.id);
  expect(list.length).toBe(before);
  const pinsNow = list.find((p) => p.id === pins.id)!;
  expect(pinsNow).toMatchObject({ title: "Pinterest plan", recurrence: { freq: "weekly", weekdays: [1, 4] }, skillKey: expect.any(String) });
  expect(pinsNow.instructions).toMatch(/^Run the skill /);
  // Of the same name for the same bot: taken as well, with its rhythm from there.
  expect(list.find((p) => p.id === reels.id)).toMatchObject({ recurrence: { freq: "weekly", weekdays: [5] }, skillKey: expect.any(String) });
  // Its wording now lives in its skill: the report line there counts, the entry's own "Run the skill" does not hide it.
  const missing = (await ops.routinesWithoutReport(w.id)).map((r) => r.routine_id);
  expect(missing).not.toContain(pins.id);
  expect(missing).toContain(reels.id);
});
test("A new account of the same AI: the new access carries on, what ran in the old one is set up again piece by piece, nothing is counted gone meanwhile", async () => {
  const w = await ops.ensureWorkspace({ id: "u-new-account", email: "new-account@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(founder, "Run the camper rental.");
  const old = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
  await ops.importBatch(old, { livesIn: "Grok", type: "bot", items: [{ id: "b1", name: "Tours", text: "You plan the tours." }] });
  await ops.importBatch(old, { livesIn: "Grok", type: "routine", items: [{ id: "r1", name: "Morning tours", text: "1. Read the bookings.\n2. Report.", recurrence: { freq: "daily", time: "08:00" }, member: "Tours" }] });
  await ops.importBatch(old, { livesIn: "Grok", type: "connector", items: [{ id: "c1", name: "Gmail office", service: "gmail" }] });
  await ops.importBatch(old, { livesIn: "Grok", type: "memory", items: [{ id: "m1", name: "Prices", text: "A day costs 90 euros." }] });
  // Before any change: what a new account would need, at any time; a memory lives here and needs nothing there.
  const before = await ops.mirrorRebuildList(w.id);
  expect(before.items.map((i) => i.kind).sort()).toEqual(["bot", "connector", "routine"]);
  expect(before.items.find((i) => i.kind === "routine")).toMatchObject({ text: "1. Read the bookings.\n2. Report.", routine: { rhythm: { freq: "daily", time: "08:00" }, member: expect.any(String) } });
  expect(before.items.find((i) => i.kind === "connector")).toMatchObject({ signIn: "founder" });
  expect(await ops.rebuildState(w.id)).toBeNull();
  // A service connected there and never made here would be lost with that account: its own gap, the founder's to name.
  await ops.mirrorCheck(old, { livesIn: "Grok", items: [{ kind: "connector", name: "Stripe" }] });
  expect((await ops.takeoverReadiness(w.id)).gaps.find((g) => g.key === "only_there")).toMatchObject({ count: 1, pieces: [{ kind: "connector", name: "Stripe" }] });
  expect((await ops.takeoverReadiness(w.id)).gaps.find((g) => g.key === "off")).toBeUndefined();
  await ops.mirrorCheck(old, { livesIn: "Grok", items: [], drop: [{ kind: "connector", name: "Stripe" }] });

  // The old account is gone; a new one is connected. Only the founder says so.
  const fresh = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
  await expect(ops.aiAccountChange(fresh, { livesIn: "Grok", to: fresh.accessId!, from: [old.accessId!] })).rejects.toThrow(/Only the founder/);
  await expect(ops.aiAccountChange(founder, { livesIn: "Notion", to: fresh.accessId! })).rejects.toThrow(/Nothing was mirrored/);
  const changed = await ops.aiAccountChange(founder, { livesIn: "grok", to: fresh.accessId!, from: [old.accessId!] });
  expect(changed).toMatchObject({ livesIn: "Grok", toRebuild: 3, itemId: expect.any(String) });
  expect((await ops.listAgentTokens(w.id)).map((t) => t.id)).toEqual([fresh.accessId]);
  expect(await ops.cofounderPrimary(w.id)).toMatchObject({ id: fresh.accessId });
  const [entry] = await ops.journalQuery(w.id, { type: "cofounder.account_changed", limit: 1 });
  expect(entry.details).toMatchObject({ livesIn: "Grok", tokenId: fresh.accessId, revoked: [{ tokenId: old.accessId, name: "Grok" }], connectors: ["Gmail office"], before: { primary: null } });
  // Signing in again is the founder's: one task on the desk names the services.
  const task = (await ops.itemList(w.id, "to_human", "open")).find((i) => i.id === changed.itemId)!;
  expect(task).toMatchObject({ kind: "task" });
  expect(task.body).toContain("Gmail office");

  // Counted, read off: nothing is there again yet, and the company is not ready meanwhile.
  expect(await ops.rebuildState(w.id)).toMatchObject({ livesIn: "Grok", accessId: fresh.accessId, total: 3, rebuilt: 0, done: false });
  expect((await ops.takeoverReadiness(w.id)).gaps.find((g) => g.key === "rebuilding")).toMatchObject({ count: 3, total: 3, livesIn: "Grok" });
  // The new account is told what to set up, and is not told that the routines "run in Grok" already because of its name.
  const brief = await ops.briefing(w.id, undefined, fresh.accessId);
  expect(brief.rebuild).toMatchObject({ what: ops.REBUILD_DO, total: 3, rebuilt: 0 });
  expect(((await ops.cofounderTakeOver(w.id, fresh.accessId!))?.steps ?? []).some((st) => "routines" in st)).toBe(false);

  // An empty new account checked as complete: what is still to be set up stays, it is not gone there.
  const bot = before.items.find((i) => i.kind === "bot")!;
  const memory = (await ops.mirrorList(w.id))[0].pieces.find((p) => p.kind === "memory")!;
  const first = await ops.mirrorCheck(fresh, { livesIn: "Grok", complete: true, items: [
    { kind: "bot", name: "Tours", text: bot.text, target: bot.target as { kind: "knowledge"; key: string } },
    { kind: "memory", name: "Prices", text: "A day costs 90 euros.", target: memory.target as { kind: "knowledge"; key: string } },
  ] });
  expect(first.goneThere).toBeUndefined();
  expect(first.notYetRebuilt?.map((p) => p.name).sort()).toEqual(["Gmail office", "Morning tours"]);
  expect((await ops.rebuildState(w.id))).toMatchObject({ rebuilt: 1, done: false });
  // Nor is it proposed for removal by the day's reconcile.
  const rec = await ops.reconcile(fresh, { livesIn: "Grok", changes: [{ type: "routine", change: "deleted", id: "r1", name: "Morning tours" }] });
  expect(rec.deleted).toEqual([expect.objectContaining({ name: "Morning tours", state: "refused", error: expect.stringContaining("new account") })]);
  expect((await ops.itemList(w.id, "to_human", "open")).some((i) => i.setupChange?.kind === "mirror.remove")).toBe(false);

  // The tool hands it over word for word, a page at a time, and says what is set up again.
  const { client, close } = await mcpClient(fresh);
  const got = JSON.parse(((await client.callTool({ name: "mirror_rebuild", arguments: {} })) as { content: { text: string }[] }).content[0].text);
  await close();
  expect(got).toMatchObject({ livesIn: "Grok", rebuild: { total: 3, rebuilt: 1 }, total: 3 });
  expect(got.pieces.find((p: { name: string }) => p.name === "Morning tours")).toMatchObject({ rebuilt: false, text: "1. Read the bookings.\n2. Report." });

  // Set up again and checked in: done, and ready no longer waits on it.
  const routine = before.items.find((i) => i.kind === "routine")!, connector = before.items.find((i) => i.kind === "connector")!;
  await ops.mirrorCheck(fresh, { livesIn: "Grok", items: [
    { kind: "routine", name: "Morning tours", text: routine.text, target: routine.target as { kind: "skill"; key: string } },
    { kind: "connector", name: "Gmail office", target: connector.target as { kind: "account"; key: string } },
  ] });
  expect(await ops.rebuildState(w.id)).toMatchObject({ rebuilt: 3, done: true, open: [] });
  expect((await ops.takeoverReadiness(w.id)).gaps.find((g) => g.key === "rebuilding")).toBeUndefined();
  expect((await ops.briefing(w.id, undefined, fresh.accessId)).rebuild).toBeUndefined();
});
test("Takeover readiness is measured over time: journalled only when it changes, shown as a history of days", async () => {
  const w = await ops.ensureWorkspace({ id: "u-ready-history", email: "ready-history@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(founder, "Run the camper rental.");
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
  expect(await ops.readinessHistory(w.id)).toBeNull();
  await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "bot", name: "Tours" }] });
  // The tick measures every company with a mirror; a second measurement with the same gaps writes nothing.
  expect(await ops.readinessWorkspaces()).toContain(w.id);
  const sys = { workspaceId: w.id, actor: "system", locale: "en" as const };
  expect(await ops.readinessMeasure(sys)).toEqual({ changed: true, ready: false });
  expect(await ops.readinessMeasure(sys)).toEqual({ changed: false, ready: false });
  await ops.readinessTick();
  expect(await ops.journalQuery(w.id, { type: "readiness.changed", limit: 10 })).toHaveLength(1);
  // Another kind of gap is a change, kept with what it was before.
  await ops.docAddTemplates(founder, ["handoff"]);
  expect((await ops.readinessMeasure(sys)).changed).toBe(true);
  const [last] = await ops.journalQuery(w.id, { type: "readiness.changed", limit: 1 });
  expect(last.details).toMatchObject({ ready: false, before: { ready: false, gaps: expect.arrayContaining([{ key: "note_missing" }]) } });
  // The history: thirty days, nothing measured before the first measurement, the latest state and since when.
  const h = (await ops.readinessHistory(w.id))!;
  expect(h.days).toHaveLength(ops.READINESS_HISTORY.days);
  expect(h.days.slice(0, -1).every((d) => d.share === null)).toBe(true);
  expect(h.days[h.days.length - 1].share).toBe(0);
  expect(h).toMatchObject({ ready: false, share: 0, lastReadyAt: null, changes: 2 });
});
test("The sync backlog: minutes since the office last held everything, journalled at each clean sync, shown as a saw-tooth", async () => {
  const w = await ops.ensureWorkspace({ id: "u-sync-backlog", email: "sync-backlog@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(founder, "Run the camper rental.");
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
  // Nothing mirrored: nothing to say.
  expect(await ops.syncBacklog(w.id)).toBeNull();
  expect(await ops.syncHistory(w.id)).toBeNull();
  const sys = { workspaceId: w.id, actor: "system", locale: "en" as const };
  expect(await ops.syncMeasure(sys)).toEqual({ changed: false });
  // A sync that leaves nothing open: clean as of then, within the promise, and journalled once.
  const memo = await ops.docWrite(grok, { title: "What Grok remembers", body: "Lives in: Grok · memory\nWe rent out three campers." });
  await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "memory", name: "Fleet", text: "We rent out three campers.", target: { kind: "knowledge", key: memo.id } }] });
  const t0 = new Date();
  const now = await ops.syncBacklog(w.id, t0);
  expect(now).toMatchObject({ open: 0, onlyThere: 0, kept: true });
  expect(now!.minutes).toBe(0);
  expect(await ops.syncMeasure(sys, t0)).toEqual({ changed: true });
  expect(await ops.syncMeasure(sys, t0)).toEqual({ changed: false });
  // It grows with the clock while nothing is synced: past the promise after one and a half times it.
  const P = ops.SYNC_PROMISE.minutes;
  const later = new Date(t0.getTime() + 1.5 * P * 60_000);
  expect(await ops.syncBacklog(w.id, later)).toMatchObject({ minutes: 1.5 * P, kept: false });
  const h = (await ops.syncHistory(w.id, 7, later))!;
  expect(h.promise).toBe(ops.SYNC_PROMISE.minutes);
  expect(h.points[0].minutes).toBe(0);
  expect(h.points[h.points.length - 1].minutes).toBe(1.5 * P);
  // Two thirds of that time were within the promise.
  expect(h.share).toBeCloseTo(2 / 3, 1);
  // In bars of a few hours: the stretch with the clean sync holds the time within the promise and the rest after it.
  expect(h.buckets).toHaveLength(Math.ceil((7 * 24) / ops.SYNC_PROMISE.bucketHours));
  const filled = h.buckets.filter((b) => b.share !== null);
  expect(filled.length).toBeGreaterThan(0);
  expect(filled.every((b) => b.share! >= 0 && b.share! <= 1)).toBe(true);
  const [entry] = await ops.journalQuery(w.id, { type: "sync.clean", limit: 1 });
  expect(entry.details).toMatchObject({ before: null });
  // A sync that leaves a piece open does not reset it: the backlog runs on from the last clean one.
  await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "bot", name: "Tours" }] });
  const open = (await ops.syncBacklog(w.id, later))!;
  expect(open).toMatchObject({ open: 1, kept: false });
  expect(open.cleanAt!.getTime()).toBe(now!.cleanAt!.getTime());
  expect(await ops.syncMeasure(sys, later)).toEqual({ changed: false });
  // Nothing runs in Grok: no sync is due, however old.
  expect(await ops.syncDue(w.id, later)).toBeNull();
  // A routine runs there: within the hour after a sync nothing is due; past it the wake check and the briefing ask for one.
  const routine = "Every morning, read the new bookings.";
  const morning = await ops.scheduleSave(grok, { title: "Morning", instructions: routine, recurrence: { freq: "daily", time: "07:00" }, runsIn: "Grok, routine Morning" });
  await ops.mirrorCheck(grok, { livesIn: "Grok", items: [
    { kind: "memory", name: "Fleet", text: "We rent out three campers.", target: { kind: "knowledge", key: memo.id } },
    { kind: "routine", name: "Morning", text: routine, target: { kind: "schedule", key: morning.id } },
  ] });
  expect(await ops.syncDue(w.id)).toBeNull();
  const late = new Date(Date.now() + (P + 60) * 60_000);
  expect(await ops.syncDue(w.id, late)).toMatchObject({ promiseMinutes: ops.SYNC_PROMISE.minutes });
  expect((await ops.wakeCheck(grok, late)).waiting).toMatchObject({ syncBehind: true });
  // An empty reconcile records that it compared: nothing due again for the next hour.
  await ops.reconcile(grok, { livesIn: "Grok", changes: [] });
  expect(await ops.syncDue(w.id)).toBeNull();
  // The desk reads it as the tick measured it last: nothing before the first measurement, then what stayed open.
  expect(await ops.syncBacklog(w.id, undefined, { measured: true })).toBeNull();
  await ops.readinessMeasure(sys);
  expect(await ops.syncBacklog(w.id, undefined, { measured: true })).toMatchObject({ open: 1, kept: true, cleanAt: now!.cleanAt });
  // The places the AI's pieces live in, for the founder's "changed the account" form.
  expect(await ops.mirrorPlaces(w.id)).toEqual(["Grok"]);
});

test("The sync backlog before the office ever held everything: measured from the first comparison, with the names of what is open", async () => {
  const w = await ops.ensureWorkspace({ id: "u-sync-never", email: "sync-never@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(founder, "Run the camper rental.");
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
  const sys = { workspaceId: w.id, actor: "system", locale: "en" as const };
  // A piece that differs from what the office holds: compared, never clean.
  const memo = await ops.docWrite(grok, { title: "What Grok remembers", body: "Lives in: Grok · memory\nWe rent out three campers." });
  await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "memory", name: "Fleet", text: "We rent out four campers now.", target: { kind: "knowledge", key: memo.id } }] });
  const later = new Date(Date.now() + 5 * 3600_000);
  const h = (await ops.syncHistory(w.id, 7, later))!;
  expect(h).not.toBeNull();
  // Everything since the first comparison is past the promise; before it nothing was measured.
  expect(h.share).toBe(0);
  const filled = h.buckets.filter((b) => b.share !== null);
  expect(filled.length).toBeGreaterThanOrEqual(2);
  expect(filled.every((b) => b.share === 0)).toBe(true);
  expect(h.buckets[0].share).toBeNull();
  // The measured gap names what it hangs on.
  await ops.readinessMeasure(sys);
  const b = (await ops.syncBacklog(w.id, later, { measured: true }))!;
  expect(b).toMatchObject({ cleanAt: null, minutes: null, open: 1 });
  expect(b.gaps.find((g) => g.key === "off")).toMatchObject({ count: 1, pieces: [{ kind: "memory", name: "Fleet" }] });
  // Measured again with nothing changed: no new entry.
  expect(await ops.readinessMeasure(sys)).toMatchObject({ changed: false });
});

test("Switched off there is gone there and holds up nothing; the founder keeps a bot out of the office on purpose", async () => {
  const w = await ops.ensureWorkspace({ id: "u-keep-out", email: "keep-out@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(founder, "Run the camper rental.");
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
  const sys = { workspaceId: w.id, actor: "system", locale: "en" as const };
  await ops.importBatch(grok, { livesIn: "Grok", type: "bot", items: [{ id: "b1", name: "Wilma", text: "You keep Arvid's stamp collection in order." }] });
  await ops.importBatch(grok, { livesIn: "Grok", type: "routine", items: [{ id: "r1", name: "Old dashboard", text: "Build the morning dashboard.", recurrence: { freq: "daily", time: "07:00" } }] });
  expect((await ops.roleList(w.id)).some((r) => r.name === "Wilma")).toBe(true);
  // Wilma's prompt there changed: open, and the backlog is never clean.
  await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "bot", name: "Wilma", text: "You keep Arvid's stamp collection in order, now with letters." }] });
  // The old dashboard was switched off there: reported as deleted, it is gone there and waits on the founder, not on a sync.
  const rec = await ops.reconcile(grok, { livesIn: "Grok", changes: [{ type: "routine", change: "deleted", id: "r1", name: "Old dashboard" }] });
  expect(rec.deleted[0]).toMatchObject({ state: "proposed" });
  const r = await ops.takeoverReadiness(w.id);
  expect(r.gaps.find((g) => g.key === "gone_there")).toMatchObject({ count: 1, pieces: [{ kind: "routine", name: "Old dashboard" }] });
  expect(r.gaps.find((g) => g.key === "off")).toMatchObject({ count: 1, pieces: [{ kind: "bot", name: "Wilma" }] });
  expect(r.unsynced).toBe(1);
  // Only the founder keeps something out.
  await expect(ops.mirrorIgnore(grok, { kind: "bot", name: "Wilma" })).rejects.toThrow(/Only the founder/);
  expect(await ops.mirrorIgnore(founder, { kind: "bot", name: "wilma" })).toMatchObject({ ignored: 1 });
  // Its member here goes, nothing of it is open any more, and the sync is clean.
  expect((await ops.roleList(w.id)).some((x) => x.name === "Wilma")).toBe(false);
  const after = await ops.takeoverReadiness(w.id);
  expect(after.gaps.find((g) => g.key === "off")).toBeUndefined();
  expect(after.unsynced).toBe(0);
  expect((await ops.syncBacklog(w.id))!.minutes).toBe(0);
  expect(await ops.mirrorIgnored(w.id)).toEqual([{ kind: "bot", name: "Wilma" }]);
  // Keeping something out compares nothing: the last comparison is still the AI's own.
  const lastCheck = (await ops.journalQuery(w.id, { type: "mirror.reconciled", limit: 1 }))[0].at;
  expect((await ops.syncBacklog(w.id))!.syncedAt!.getTime()).toBe(lastCheck.getTime());
  // Support reads it in one look, only for a company of its own or one opened to it.
  await expect(ops.operatorDebugSync(w.id, ["someone@else.c"])).rejects.toThrow(/own companies/);
  const diag = await ops.operatorDebugSync(w.id, ["keep-out@b.c"]);
  expect(diag).toContain("== Backlog ==");
  expect(diag).toContain('routine "Old dashboard" gone_there');
  expect(diag).toContain('Kept out by the founder (1) ==\n  bot "Wilma"');
  expect(diag).toContain("== sync_check ==");
  expect(diag).toContain("== Briefing of the AI doing the work ==");
  const [ignored] = await ops.journalQuery(w.id, { type: "mirror.ignored", limit: 1 });
  expect(ignored.details).toMatchObject({ name: "Wilma", before: { state: "differs" } });
  // The AI is told and never brings it in again: refused on import, left as it is on a check, named in import_status.
  const again = await ops.importBatch(grok, { livesIn: "Grok", type: "bot", items: [{ id: "b1", name: "Wilma", text: "You keep Arvid's stamp collection in order, now with letters." }] });
  expect(again.items[0]).toMatchObject({ state: "refused" });
  expect((again.items[0] as { error: string }).error).toMatch(/out of the office on purpose/);
  const check = await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "bot", name: "Wilma", text: "Something else" }] });
  expect(check.counts.ignored).toBe(1);
  const status = await ops.importStatus(w.id);
  expect(status.places[0].kinds.find((k) => k.kind === "bot")).toMatchObject({ ignored: ["Wilma"] });
  // Taken back: not here, so the next sync brings it in.
  expect(await ops.mirrorUnignore(founder, { kind: "bot", name: "Wilma" })).toMatchObject({ back: 1 });
  expect(await ops.mirrorIgnored(w.id)).toEqual([]);
  expect((await ops.takeoverReadiness(w.id)).gaps.find((g) => g.key === "off")).toMatchObject({ pieces: [{ kind: "bot", name: "Wilma", state: "missing_here" }] });
  await ops.readinessMeasure(sys);
});

test("The sync's own pieces are never kept out of the office: sync_check, the bot that carries it and its wake-up", async () => {
  const w = await ops.ensureWorkspace({ id: "u-keep-sync", email: "keep-sync@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(founder, "Run the camper rental.");
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
  await ops.importBatch(grok, { livesIn: "Grok", type: "bot", items: [{ id: "b1", name: "SideOffice Sync", text: "You keep the office in step." }, { id: "b2", name: "Helper", text: "You help." }] });
  await ops.importBatch(grok, { livesIn: "Grok", type: "routine", items: [
    { id: "r1", name: "sync_check", text: "Fetch your briefing and run the skill sync_check.", recurrence: { freq: "daily", time: "06:30" }, member: "SideOffice Sync" },
    { id: "r2", name: "Sync wake-up", text: "Wake up and look into the office.", recurrence: { freq: "daily", time: "08:00" }, member: "SideOffice Sync" },
    { id: "r3", name: "Helper digest", text: "Sum up the day.", recurrence: { freq: "daily", time: "18:00" }, member: "Helper" },
  ] });
  const sync = (await ops.mirrorSyncPieces(w.id)).map((p) => `${p.kind}:${p.name}`).sort();
  expect(sync).toEqual(["bot:SideOffice Sync", "routine:Sync wake-up", "routine:sync_check"]);
  await expect(ops.mirrorIgnore(founder, { kind: "routine", name: "sync_check" })).rejects.toThrow(/part of the sync/);
  await expect(ops.mirrorIgnore(founder, { kind: "routine", name: "Sync wake-up" })).rejects.toThrow(/part of the sync/);
  await expect(ops.mirrorIgnore(founder, { kind: "bot", name: "SideOffice Sync" })).rejects.toThrow(/part of the sync/);
  expect(await ops.mirrorIgnore(founder, { kind: "routine", name: "Helper digest" })).toMatchObject({ ignored: 1 });
});

test("The office keeps the sync going by itself: its rhythm, a wake before the promise runs out with what is open, and the founder told once", async () => {
  const { nudgeWire } = await import("../nudge");
  // The journal never goes back in time, so the company begins hours before now and the clock moves on from there.
  const t0 = Date.now() - 8 * 3600_000;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(t0);
  const w = await ops.ensureWorkspace({ id: "u-sync-keep", email: "sync-keep@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(founder, "Run the camper rental.");
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
  const sys = { workspaceId: w.id, actor: "system", locale: "en" as const };
  const posts: { body: { event: string; text: string; count?: number } }[] = [];
  const real = nudgeWire.post;
  nudgeWire.post = async (_url, _headers, body) => ((posts.push({ body: body as never }), { status: 202, json: {} }));
  try {
    await ops.agentNudgeSet(founder, grok.accessId!, "https://hooks.example.com/grok");
    // The sync runs here once a day; something else runs in Grok; one piece differs, so a sync is due.
    await ops.skillSave(founder, { key: "sync_check", name: "sync_check", summary: "Keep your AI and the office in step.", body: "1. Compare." });
    const daily = await ops.scheduleSave(founder, { title: "sync_check", recurrence: { freq: "daily", time: "06:30" }, skillKey: "sync_check" });
    await ops.scheduleSave(grok, { title: "Morning", recurrence: { freq: "daily", time: "07:00" }, runsIn: "Grok, routine Morning" });
    const memo = await ops.docWrite(grok, { title: "What Grok remembers", body: "Lives in: Grok · memory\nWe rent out three campers." });
    await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "memory", name: "Fleet", text: "We rent out four campers.", target: { kind: "knowledge", key: memo.id } }] });
    // Before the wake comes due nothing is sent, but the rhythm is put right at once.
    vi.setSystemTime(t0 + (ops.SYNC_KEEP.wakeAfterMinutes - 10) * 60_000);
    posts.length = 0;
    expect(await ops.syncKeep(sys)).toMatchObject({ rhythm: 1, woken: false });
    expect(posts).toHaveLength(0);
    vi.setSystemTime(t0 + (ops.SYNC_KEEP.wakeAfterMinutes + 10) * 60_000);
    const first = await ops.syncKeep(sys);
    expect(first).toMatchObject({ rhythm: 0, woken: true, told: false });
    // The rhythm is the promise's, journalled with what it was.
    expect((await ops.scheduleList(w.id)).find((p) => p.id === daily.id)!.recurrence).toEqual(ops.SYNC_RHYTHM);
    const [saved] = await ops.journalQuery(w.id, { type: "schedule.saved", refs: [{ kind: "schedule", key: daily.id }], limit: 1 });
    expect(saved.details).toMatchObject({ before: { recurrence: { freq: "daily", time: "06:30" } } });
    // The AI is woken for the sync itself, and not again within the gap.
    expect(posts.map((p) => p.body.event)).toEqual(["sync.due"]);
    expect(posts[0].body.text).toContain("syncBehind");
    // It names what is open and where it differs, as the last mirror_check found it.
    expect(posts[0].body).toMatchObject({ open: ["Fleet"], count: expect.any(Number) });
    expect(posts[0].body.text).toContain("(Fleet: send each again in full");
    expect(await ops.syncOpenPieces(w.id)).toEqual([{ kind: "memory", name: "Fleet", state: "differs", differs: { line: 1, there: "We rent out four campers.", here: expect.stringContaining("three campers") } }]);
    expect(await ops.syncKeep(sys)).toMatchObject({ rhythm: 0, woken: false });
    // Any other wake carries the sync too once it is due.
    vi.setSystemTime(t0 + (ops.SYNC_PROMISE.minutes + 10) * 60_000);
    expect((await ops.briefing(w.id, undefined, grok.accessId!)).syncBehind).toMatchObject({ pieces: [{ name: "Fleet" }] });
    const question = await ops.itemCreate(grok, { direction: "to_human", kind: "request", title: "Which budget for ads?" });
    await ops.itemResolve(founder, question.id, "done", "200 a month");
    expect(posts.at(-1)!.body).toMatchObject({ event: "desk.answer" });
    expect(posts.at(-1)!.body.text).toContain("A sync with the office is due as well");
    // Hours without a comparison all the same: the founder is told once.
    vi.setSystemTime(t0 + (ops.SYNC_KEEP.founderAfterHours + 1) * 3600_000);
    expect(await ops.syncKeep(sys)).toMatchObject({ woken: true, told: true });
    expect(await ops.syncKeep(sys)).toMatchObject({ told: false });
    const notes = (await ops.itemList(w.id, "to_human", "open")).filter((i) => i.title.startsWith("Your AI has not compared"));
    expect(notes).toHaveLength(1);
    // Once it compares and is clean, nothing is due and nobody is woken.
    await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "memory", name: "Fleet", text: "We rent out three campers.", target: { kind: "knowledge", key: memo.id } }] });
    posts.length = 0;
    expect(await ops.syncKeep(sys)).toMatchObject({ woken: false, told: false });
    expect(posts).toHaveLength(0);
    // The hourly rhythm the office itself set before is moved to the new one; a founder's every two hours is kept.
    const sc = (await ops.scheduleList(w.id)).find((p) => p.id === daily.id)!;
    const again = (recurrence: typeof sc.recurrence) => ops.scheduleSave(founder, { id: sc.id, title: sc.title, instructions: sc.instructions, agent: sc.agent, recurrence, skillKey: sc.skillKey, roleKey: sc.roleKey, accountKeys: sc.accountKeys, runsIn: sc.runsIn });
    await again({ freq: "daily", time: "00:00", everyHours: 1, untilTime: "23:00" });
    expect(await ops.syncKeep(sys)).toMatchObject({ rhythm: 1 });
    await again({ freq: "daily", time: "01:00", everyHours: 2, untilTime: "23:00" });
    expect(await ops.syncKeep(sys)).toMatchObject({ rhythm: 0 });
    // A few evening hours are not round the clock.
    await again({ freq: "daily", time: "22:00", everyHours: 1, untilTime: "23:59" });
    expect(await ops.syncKeep(sys)).toMatchObject({ rhythm: 1 });
  } finally {
    nudgeWire.post = real;
    vi.useRealTimers();
  }
});

test("The timetable says how the sync stands and why a run has no report: due within the grace, compared without a report, open pieces by name", async () => {
  const t0 = Date.now() - 10 * 3600_000;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(t0);
  try {
    const w = await ops.ensureWorkspace({ id: "u-sync-says", email: "sync-says@b.c" }, "en");
    const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
    const sys = { workspaceId: w.id, actor: "system", locale: "en" as const };
    await ops.setMandate(founder, "Run the camper rental.");
    const grok = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
    expect((await ops.syncStanding(w.id)).now).toBeNull();
    const tz = (await ops.getWorkspace(w.id)).timezone;
    const due = new Date(Math.ceil((t0 + 60_000) / 60_000) * 60_000);
    const hhmm = (d: Date) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(d);
    await ops.skillSave(founder, { key: "sync_check", name: "sync_check", summary: "Keep both in step.", body: "1. Compare." });
    const entry = await ops.scheduleSave(founder, { title: "sync_check", recurrence: { freq: "daily", time: hhmm(due) }, skillKey: "sync_check", runsIn: "Grok, routine sync_check" });
    const at = async (now: number) => {
      vi.setSystemTime(now);
      const occ = (await ops.scheduleOccurrences(w.id, new Date(due.getTime() - 60_000), new Date(due.getTime() + 60_000))).filter((o) => o.scheduleId === entry.id);
      expect(occ).toHaveLength(1);
      return (await ops.occurrenceStanding(w.id, occ)).get(occ[0])!;
    };
    // Its time came half an hour ago: awaited, not missed.
    expect(await at(due.getTime() + 30 * 60_000)).toMatchObject({ state: "planned", due: true });
    // Past the grace with nothing at all: missed, and why.
    const silent = await at(due.getTime() + 2 * 3600_000);
    expect(silent).toMatchObject({ state: "missed", due: false, missed: { elsewhere: "Grok" } });
    expect(silent.missed!.comparedAt).toBeUndefined();
    // A comparison came in, no report: the office says so. One piece differs, and it is named.
    const memo = await ops.docWrite(grok, { title: "What Grok remembers", body: "Lives in: Grok · memory\nWe rent out three campers." });
    const compare = (text: string) => ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "memory", name: "Fleet", text, target: { kind: "knowledge", key: memo.id } }] });
    await compare("We rent out four campers.");
    await ops.readinessMeasure(sys);
    expect((await at(due.getTime() + 3 * 3600_000)).missed!.comparedAt).toBeInstanceOf(Date);
    const open = await ops.syncStanding(w.id);
    expect(open.skillKeys).toContain("sync_check");
    expect(open.now).toMatchObject({ open: 1, names: ["Fleet"] });
    // Put right: everything in step.
    await compare("We rent out three campers.");
    await ops.readinessMeasure(sys);
    expect((await ops.syncStanding(w.id)).now).toMatchObject({ open: 0, names: [], kept: true });
  } finally {
    vi.useRealTimers();
  }
});
