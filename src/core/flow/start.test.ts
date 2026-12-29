import { expect, test, vi } from "vitest";
import { mcpClient } from "../mcp";
import * as ops from "../ops";
import { messages } from "../messages";
import { APPS } from "../apps";
import { appsShown } from "@/components/nav-shown";
import "./setup";

test("A company set up without the one-sentence start has no setup steps, and what was planned counts from the first run", async () => {
  const w = await ops.ensureWorkspace({ id: "u-settling", email: "settle@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.skillStandardSet(human);
  // No settling-in steps once set up: the desk's build-outs offer the rest.
  expect(await ops.settlingIn(w.id)).toEqual({ steps: [], open: 0 });
  expect(((await ops.briefing(w.id)) as { settlingIn?: unknown }).settlingIn).toBeUndefined();
  // The recurring work is due and nothing counts as missed until regular work begins with the first run.
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  await db.update(schema.schedules).set({ createdAt: new Date(Date.now() - 10 * 86400_000) }).where(eq(schema.schedules.workspaceId, w.id));
  expect(((await ops.briefing(w.id)) as { experience?: { plannedButNotDone: unknown[] } }).experience?.plannedButNotDone ?? []).toEqual([]);
  const [entry] = (await ops.scheduleDue(w.id)).dueNow;
  await ops.runStart({ workspaceId: w.id, actor: "agent:Test", locale: "en" }, entry.scheduleId, new Date(entry.dueAt));
  await db.update(schema.scheduleRuns).set({ startedAt: new Date(Date.now() - 9 * 86400_000) }).where(eq(schema.scheduleRuns.workspaceId, w.id));
  expect(((await ops.briefing(w.id)) as { experience?: { plannedButNotDone: unknown[] } }).experience!.plannedButNotDone.length).toBeGreaterThan(0);
});
test("The one-sentence start: put everything in, report, be woken, then the office with build-outs instead of settling in", async () => {
  const w = await ops.ensureWorkspace({ id: "u-simple", email: "simple@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  await expect(ops.simpleStartBegin(grok)).rejects.toThrow(/Only the founder/);
  const after = await ops.simpleStartBegin(human);
  expect(ops.startState(after)).toBe("alongside");
  expect(after).toMatchObject({ pack: "growth", simpleStart: expect.any(Date), shadowSince: expect.any(Date) });
  expect(after!.mandate).toContain("every finished piece of work reported here");
  await expect(ops.simpleStartBegin(human)).rejects.toThrow(/set up already/);
  expect(await ops.journalQuery(w.id, { type: "start.simple", limit: 1 })).toHaveLength(1);
  // Three steps; the briefing gives the one order.
  const steps = async () => (await ops.settlingIn(w.id)).steps.map((st) => [st.key, st.done]);
  expect(await steps()).toEqual([["taken", false], ["reported", false], ["woken", false]]);
  const brief = await ops.briefing(w.id, undefined, grok.accessId);
  expect(brief.runningAlongside).toMatchObject({ what: ops.SIMPLE });
  expect(brief.buildOuts).toBeUndefined(); // nothing offered while it sets up
  // Put in and checked, reported, woken.
  const routine = "Every morning, read the new bookings.";
  const entry = await ops.scheduleSave(grok, { title: "Morning", instructions: routine, recurrence: { freq: "daily", time: "07:00" }, runsIn: "Grok, routine Morning" });
  await ops.mirrorCheck(grok, { livesIn: "Grok", complete: true, totals: { routine: 1 }, items: [{ kind: "routine", name: "Morning", text: routine, target: { kind: "schedule", key: entry.id } }] });
  expect(await steps()).toEqual([["taken", true], ["reported", false], ["woken", false]]);
  await ops.workReport(grok, { agent: "Grok", done: "Took over the routine Morning", result: "1 routine" });
  await ops.wakeReport(grok, { everyMinutes: 60, where: "Grok, task Wake up" });
  expect(await steps()).toEqual([["taken", true], ["reported", true], ["woken", true]]);
  // Still alongside until the founder opens the office: then no settling-in steps, and the desk's build-outs offer the rest.
  await ops.shadowEnd(human);
  expect(ops.startState(await ops.getWorkspace(w.id))).toBe("set_up");
  expect((await ops.settlingIn(w.id)).steps).toEqual([]);
  // The first stage: the mailbox and the weekly review come at once, the rest is shown greyed with when it comes. Unlocked, they offer the rest.
  const first = await ops.buildOuts(w.id);
  // Its AI reported a rhythm of its own, so being woken is ticked off already.
  expect(first).toMatchObject({ stage: { n: 1, of: 3, done: 1, total: 3 } });
  expect(first.list.map((b) => b.key)).toEqual(["mail", "review"]);
  expect(first.steps.find((st) => st.key === "wake")).toMatchObject({ state: "done" });
  expect(first.steps.filter((st) => st.state === "later").map((st) => st.key)).toEqual(expect.arrayContaining(["team", "plan", "budget", "journey"]));
  expect(first.steps.find((st) => st.key === "team")).toMatchObject({ state: "later", from: 3 });
  // Done is ticked off, never left out without a word.
  await ops.buildOutDo(human, "review");
  expect((await ops.buildOuts(w.id)).steps.find((st) => st.key === "review")).toMatchObject({ state: "done" });
  expect((await ops.buildOuts(w.id)).stage).toMatchObject({ done: 2, total: 3 });
  expect(((await ops.briefing(w.id, undefined, grok.accessId)) as { buildOuts?: { open: { key: string }[] } }).buildOuts?.open.map((b) => b.key)).toEqual(["mail"]);
  await ops.stageUnlock(human, true);
  const offered = (await ops.buildOuts(w.id)).list.map((b) => b.key);
  expect(offered).toEqual(expect.arrayContaining(["team", "journey", "plan"]));
  expect(((await ops.briefing(w.id, undefined, grok.accessId)) as { buildOuts?: { open: unknown[] } }).buildOuts?.open.length).toBeGreaterThan(0);
  expect((await ops.journalQuery(w.id, { type: "shadow.ended", limit: 1 }))[0].summary).toBe(messages("en").simpleEnded);
});
test("Build out: connecting a tool is offered from stage 1 where the server has a tool provider, counted towards no stage", async () => {
  const w = await ops.ensureWorkspace({ id: "u-buildout-tools", email: "buildout-tools@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.simpleStartBegin(human);
  await ops.shadowEnd(human);
  // Without a provider on this server: no card, no greyed line, no tick.
  const none = await ops.buildOuts(w.id);
  expect(none.list.concat(none.steps as never[]).some((b: { key: string }) => b.key === "tools")).toBe(false);
  vi.stubEnv("COMPOSIO_API_KEY", "ck_secret");
  try {
    const open = await ops.buildOuts(w.id);
    expect(open.list.find((b) => b.key === "tools")).toMatchObject({ ways: ["link"], href: "/accounts#tools" });
    expect(open.stage).toMatchObject({ n: 1, total: 3 });
    // One active connection ticks it off; the stage's count is the same as before.
    const { getDb, schema } = await import("@/db");
    await (await getDb()).insert(schema.toolConnections).values({ workspaceId: w.id, toolkit: "notion", externalId: "ca_t", status: "active", connectedBy: "human:Test" });
    const done = await ops.buildOuts(w.id);
    expect(done.list.some((b) => b.key === "tools")).toBe(false);
    expect(done.steps.find((st) => st.key === "tools")).toMatchObject({ state: "done", from: 1 });
    expect(done.stage).toEqual(open.stage);
  } finally {
    vi.unstubAllEnvs();
  }
});
test("Company stages: first the work, routine after reports on three days, steering after the first weekly review; never back, unlockable", async () => {
  const w = await ops.ensureWorkspace({ id: "u-stages", email: "stages@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.simpleStartBegin(human);
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  expect(await ops.companyStage(w.id)).toMatchObject({ stage: 1, shown: 1, staged: true, unlocked: false, setUp: false });
  await expect(ops.stageUnlock(grok, true)).rejects.toThrow(/Only the founder/);
  // What the founder switches on stands in the sidebar whatever the stage. Connecting a mailbox adds no app: the mail archive is a fixed page.
  await ops.mailboxConnected(human, "ops@stages.example", "own", null);
  expect((await ops.getWorkspace(w.id))!.apps).toEqual([]);
  await ops.appSetEnabled(human, "tools", true);
  expect(appsShown(APPS, (await ops.getWorkspace(w.id))!.apps).map((a) => a.key)).toEqual(["tools"]);
  expect((await ops.journalQuery(w.id, { type: "app.enabled", limit: 1 }))[0].details).toMatchObject({ app: "tools" });
  expect((await ops.companyStage(w.id)).shown).toBe(1);
  // The card in the sidebar: whole until folded, whole again when its progress moves, hidden only by the founder.
  const key1 = ops.stageProgressKey(await ops.companyStage(w.id));
  expect(await ops.stageCard(w.id)).toEqual({ seen: null, hidden: false });
  await expect(ops.stageCardSeen(grok, key1)).rejects.toThrow(/Only the founder/);
  await ops.stageCardSeen(human, key1);
  await ops.stageCardSeen(human, key1);
  expect(await ops.stageCard(w.id)).toEqual({ seen: key1, hidden: false });
  expect(await ops.journalQuery(w.id, { type: "stagecard.seen", limit: 5 })).toHaveLength(1);
  expect(ops.stageProgressKey({ ...(await ops.companyStage(w.id)), setUp: true, days: 1 })).not.toBe(key1);
  await expect(ops.stageCardHide(grok, true)).rejects.toThrow(/Only the founder/);
  await ops.stageCardHide(human, true);
  expect((await ops.stageCard(w.id)).hidden).toBe(true);
  await ops.stageCardHide(human, false);
  expect(await ops.stageCard(w.id)).toEqual({ seen: key1, hidden: false });
  expect((await ops.journalQuery(w.id, { type: "stagecard.shown", limit: 1 }))[0].details).toMatchObject({ hidden: false, before: true });
  // Reported on three days, while still alongside: the stage waits until the office is open.
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const start = Date.now();
    for (const d of [1, 2, 3]) {
      vi.setSystemTime(start + d * 86400_000);
      await ops.workReport(grok, { agent: "Grok", done: `Read the bookings, day ${d}`, result: "ok" });
    }
    expect((await ops.companyStage(w.id)).stage).toBe(1);
    vi.setSystemTime(start + 4 * 86400_000);
    await ops.shadowEnd(human);
  } finally {
    vi.useRealTimers();
  }
  // Routine: figures, the mailbox and the weekly review, the stage journalled once with its fixed text.
  expect(await ops.companyStage(w.id)).toMatchObject({ stage: 2, shown: 2, days: 3 });
  const reached = await ops.journalQuery(w.id, { type: "stage.reached", limit: 5 });
  expect(reached.map((e) => e.summary)).toEqual([messages("en").stageReached(2)]);
  const two = await ops.buildOuts(w.id);
  expect(two.list.map((b) => b.key)).toEqual(["mail", "wake", "review"]);
  expect(two.stage).toEqual({ n: 2, of: 3, done: 0, total: 3, unlocked: false });
  // The first weekly review reported: steering, with plan, budget, team, journey and figures. The card says whether it is on and when it runs next.
  expect(await ops.stageReview(w.id)).toEqual({ on: false, next: null });
  await ops.buildOutDo(human, "review");
  const looked = await ops.stageReview(w.id);
  expect(looked.on).toBe(true);
  expect(looked.next!.getTime()).toBeGreaterThan(Date.now());
  expect(looked.next!.getTime()).toBeLessThanOrEqual(Date.now() + 8 * 86400_000);
  expect((await ops.buildOuts(w.id)).stage).toMatchObject({ n: 2, done: 1, total: 3 });
  const review = (await ops.scheduleList(w.id)).find((x) => x.skillKey === "weekly_review")!;
  const { occurrences } = await import("../schedule");
  const due = occurrences(review.recurrence, new Date(Date.now() - 8 * 86400_000), new Date(), "Europe/Berlin").at(-1)!;
  const run = await ops.runStart(grok, review.id, due);
  await ops.runFinish(grok, run.runId, "done", "Looked at the week: three days reported, nothing stuck.", { notable: "none" });
  expect(await ops.companyStage(w.id)).toMatchObject({ stage: 3, shown: 3 });
  expect((await ops.journalQuery(w.id, { type: "stage.reached", limit: 5 })).map((e) => e.summary)).toEqual([messages("en").stageReached(3), messages("en").stageReached(2)]);
  const three = await ops.buildOuts(w.id);
  expect(three.list.map((b) => b.key)).toEqual(expect.arrayContaining(["mail", "budget", "plan", "team", "journey"]));
  expect(three.stage).toMatchObject({ n: 3, total: 8 });
  // Unlocking is the founder's, journalled and reversible; a stage reached is never taken back.
  await ops.stageUnlock(human, true);
  expect(await ops.companyStage(w.id)).toMatchObject({ unlocked: true, shown: 3 });
  await ops.stageUnlock(human, false);
  expect((await ops.journalQuery(w.id, { type: "stage.*", limit: 10 })).map((e) => e.type)).toEqual(["stage.locked", "stage.unlocked", "stage.reached", "stage.reached"]);
  expect((await ops.companyStage(w.id)).stage).toBe(3);
  // A company built from answers, and a sandbox, are whole from the start; a sandbox may be looked at in a stage.
  const built = await ops.ensureWorkspace({ id: "u-stages-built", email: "built@b.c" }, "en");
  expect(await ops.companyStage(built.id)).toMatchObject({ stage: 3, shown: 3, staged: false });
  await expect(ops.stageUnlock({ workspaceId: built.id, actor: "human:Test", locale: "en" }, true)).rejects.toThrow(/every stage already/);
  const sandbox = await ops.playgroundCreate({ id: "u-stages-play" }, "en");
  expect(await ops.companyStage(sandbox!.id)).toMatchObject({ stage: 3, shown: 3 });
  expect(await ops.companyStage(sandbox!.id, { view: 1 })).toMatchObject({ stage: 3, shown: 1 });
  expect((await ops.buildOuts(sandbox!.id, { view: 1 })).list.every((b) => ["mail", "wake", "review"].includes(b.key))).toBe(true);
  expect(await ops.companyStage(w.id, { view: 1 })).toMatchObject({ shown: 3 }); // a real company is never looked at in another stage
});
test("Build out offers being woken while the AI doing the work is not: its nudge address or a rhythm of its own ticks it off", async () => {
  const { nudgeWire } = await import("../nudge");
  const { randomBytes } = await import("node:crypto");
  const w = await ops.ensureWorkspace({ id: "u-buildout-wake", email: "buildout-wake@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.simpleStartBegin(human);
  expect(await ops.aiWoken(w.id)).toBeNull(); // no AI, nothing to wake
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  await ops.shadowEnd(human);
  expect(await ops.aiWoken(w.id)).toBe(false);
  const offered = await ops.buildOuts(w.id);
  expect(offered.list.find((b) => b.key === "wake")).toMatchObject({ ways: ["task", "link"], href: "/connect" });
  // Handed to the AI in fixed words, once; the briefing tells it how.
  await ops.buildOutTask(human, "wake");
  await expect(ops.buildOutTask(human, "wake")).rejects.toThrow();
  expect((await ops.buildOuts(w.id)).list.find((b) => b.key === "wake")?.handed).toBe(true);
  const brief = (await ops.briefing(w.id, undefined, grok.accessId)) as { buildOuts?: { open: { key: string; ifAsked?: string }[] } };
  expect(brief.buildOuts?.open.find((b) => b.key === "wake")?.ifAsked).toMatch(/timetable_wake/);
  // A nudge address that answered its last knock: woken, the card goes and stands ticked off.
  const posts: unknown[] = [];
  const real = nudgeWire.post;
  nudgeWire.post = async () => ((posts.push(1), { status: 202, json: {} }));
  try {
    await ops.agentNudgeSet(human, grok.accessId!, "https://hooks.example.com/grok", "whsec_" + randomBytes(24).toString("base64"));
    await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Look at the bookings" });
    await new Promise((r) => setTimeout(r, 50));
    await ops.agentAt(grok, "briefing"); // it looks in after the knock
  } finally {
    nudgeWire.post = real;
  }
  expect(posts.length).toBeGreaterThan(0);
  expect(await ops.aiWoken(w.id)).toBe(true);
  const after = await ops.buildOuts(w.id);
  expect(after.list.map((b) => b.key)).not.toContain("wake");
  expect(after.steps.find((st) => st.key === "wake")).toMatchObject({ state: "done" });
});
test("Company stages: a build-out of stage 1 done (a mailbox, the weekly review) opens stage 2 at once", async () => {
  const { getDb, schema } = await import("@/db");
  const open = async (id: string) => {
    const w = await ops.ensureWorkspace({ id, email: `${id}@b.c` }, "en");
    const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
    await ops.simpleStartBegin(human);
    await ops.createAgentToken(human, "Grok");
    await ops.shadowEnd(human);
    expect((await ops.companyStage(w.id)).stage).toBe(1);
    return { w, human };
  };
  const a = await open("u-stage-mail");
  await (await getDb()).insert(schema.mailboxes).values({ workspaceId: a.w.id, provider: "google", email: "ops@stage-mail.example", refreshTokenEnc: "x", connectedBy: "human:Test", sends: true });
  await ops.mailboxConnected(a.human, "ops@stage-mail.example", "own", null);
  expect(await ops.companyStage(a.w.id)).toMatchObject({ stage: 2, shown: 2 });
  const [reached] = await ops.journalQuery(a.w.id, { type: "stage.reached", limit: 1 });
  expect(reached.summary).toBe(messages("en").stageReached(2, "mail"));
  expect(reached.details).toMatchObject({ stage: 2, why: "mail" });
  const b = await open("u-stage-review");
  await ops.buildOutDo(b.human, "review");
  expect((await ops.companyStage(b.w.id)).stage).toBe(2);
  expect((await ops.journalQuery(b.w.id, { type: "stage.reached", limit: 1 }))[0].summary).toBe(messages("en").stageReached(2, "review"));
});
test("Running alongside: desk tasks are the founder's asks, a second AI stands by, a member does its tasks", async () => {
  const w = await ops.ensureWorkspace({ id: "u-alongside-two", email: "alongside-two@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.simpleStartBegin(human);
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  // Alone, it runs alongside; the founder's desk task stands in its briefing and the instruction says it is to be done.
  expect(await ops.alongsideLead(w.id)).toBeNull();
  const task = await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Draft the season mail" });
  const alone = await ops.briefing(w.id, undefined, grok.accessId);
  expect(alone.runningAlongside).toMatchObject({ what: ops.SIMPLE });
  expect(ops.SIMPLE).toContain("A task the founder gives you on the desk");
  expect(alone.openTasksFromHuman.map((t) => t.id)).toContain(task.id);
  expect(alone.standBy).toBeUndefined();

  // A second AI connected as the co-founder: the one that came first runs alongside, the second stands by.
  const claude = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Claude")))!;
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  await (await getDb()).update(schema.agentTokens).set({ createdAt: new Date(Date.now() + 1000) }).where(eq(schema.agentTokens.id, claude.accessId!));
  expect(await ops.alongsideLead(w.id)).toMatchObject({ id: grok.accessId, others: [{ id: claude.accessId }] });
  const lead = await ops.briefing(w.id, undefined, grok.accessId);
  expect(lead).toMatchObject({ runningAlongside: { what: ops.SIMPLE }, alongsideLead: { you: "this access runs alongside" } });
  expect(lead.settlingIn).toBeDefined();
  const second = await ops.briefing(w.id, undefined, claude.accessId);
  expect(second.standBy).toBe(ops.ALONGSIDE_SECOND);
  expect(second.alongsideLead).toMatchObject({ name: "Grok", you: "stand-by" });
  expect(second.runningAlongside).toBeUndefined();
  expect(second.settlingIn).toBeUndefined();
  expect(await ops.wakeCheck(claude)).toMatchObject({ anything: false, standBy: true });
  expect((await ops.wakeCheck(grok)).standBy).toBeUndefined();

  // A team member's AI gets its own instruction and its tasks, never the steps of running alongside.
  await ops.roleSave(human, { key: "checker", name: "Checker", skillKeys: [] });
  const given = await ops.taskGive(human, { to: "checker", title: "Check the inventory against the export" });
  const member = await ops.briefing(w.id, "checker");
  expect(member.runningAlongside).toMatchObject({ what: ops.ALONGSIDE_MEMBER });
  expect(member.settlingIn).toBeUndefined();
  expect([...(member.tasksFromYourTeam ?? []), ...member.openTasksFromHuman].map((t) => t.id)).toContain(given.id);

  // The founder's choice wins: chosen, the second does the work and the first stands by as usual.
  await ops.cofounderSwitch(human, claude.accessId!);
  expect(await ops.alongsideLead(w.id)).toBeNull();
  expect((await ops.briefing(w.id, undefined, claude.accessId)).runningAlongside).toMatchObject({ what: ops.SIMPLE });
  expect((await ops.briefing(w.id, undefined, grok.accessId)).standBy).toBe(ops.STAND_BY);
});
test("The one-sentence start is ended by the founder alone", async () => {
  const w = await ops.ensureWorkspace({ id: "u-alongside-end", email: "alongside-end@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.simpleStartBegin(human);
  await expect(ops.shadowEnd({ workspaceId: w.id, actor: "agent:Grok", locale: "en" })).rejects.toThrow(/Only the founder/);
  expect(ops.startState(await ops.shadowEnd(human))).toBe("set_up");
  expect((await ops.journalQuery(w.id, { type: "shadow.ended", limit: 1 })).length).toBe(1);
  expect((await ops.settlingIn(w.id)).steps).toEqual([]);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("Setting up from answers (demos and tests): only the work that was handed over", async () => {
  const w = await ops.ensureWorkspace({ id: "u-hire", email: "hire@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await expect(ops.hire(human, { sells: "  ", takes: ["shipping"], systems: [] })).rejects.toThrow(/what the business sells/);
  await expect(ops.hire(human, { sells: "Coffee", takes: [], systems: [] })).rejects.toThrow(/at least one/);

  // Answered in German, without bookkeeping, with two systems.
  const after = await ops.hire(human, { sells: "Kaffee und Zubehör, im eigenen Shop", to: "mixed", ships: "own", takes: ["shipping", "support", "purchasing", "nonsense"], systems: ["shopify", "amazon", "paypal", "unknown"], locale: "de" });
  // The kind of business shapes the work: firms bring quotes, an own warehouse goods receipt, a marketplace its skills,
  // each only where the team member for it was hired (dunning belongs to bookkeeping, which was not).
  const all = (await ops.skillList(w.id)).map((k) => k.key);
  expect(all).toEqual(expect.arrayContaining(["answer_business_enquiry", "receive_goods", "cycle_count", "sync_channels"]));
  expect(all).not.toContain("chase_receivables");
  expect(after).toMatchObject({ sells: "mixed", ships: "own" });
  expect(after!.mandate).toContain("Wir verkaufen an: Endkunden und Firmenkunden.");
  // It brought how this work is done well, written, and the agreement the two still have to reach as questions; no papers of first days.
  const first = await ops.docList(w.id);
  expect(first.find((d) => d.templateKey === "how_commerce")).toMatchObject({ unfilled: false, kind: "facts", title: "So macht man es richtig: das Tagesgeschäft eines Shops" });
  expect(first.find((d) => d.templateKey === "working_agreement")).toMatchObject({ unfilled: true });
  expect(first.some((d) => ["abilities", "inventory", "understanding", "goal", "concept", "findings"].includes(d.templateKey ?? ""))).toBe(false);
  // Craft comes with the skill that does the work, in full, although nobody in the company wrote it; and it is no gap.
  expect((await ops.docsForSkill(w.id, "chase_stuck_orders")).find((d) => d.title.startsWith("Handwerk"))).toMatchObject({ kind: "guideline", body: expect.stringContaining("## Den Grund benennen") });
  expect((await ops.knowledgeGaps(w.id)).map((g) => g.key)).not.toContain("craft_late_orders");
  expect(after!.locale).toBe("de");
  expect(after!.mandate).toContain("## Was wir sind\nKaffee und Zubehör, im eigenen Shop");
  expect(after!.mandate).toContain("Wir arbeiten mit: Shopify, Amazon, PayPal.");
  expect(after!.mandate).toContain("Die Ware geht pünktlich raus.");
  expect(after!.mandate).not.toContain("Buchhaltung wird");
  expect((await ops.roleList(w.id)).map((r) => r.key)).toEqual(["shipping", "support", "purchasing", "coach"]);
  const active = (await ops.skillList(w.id, { activeOnly: true })).map((k) => k.key);
  expect(active).toContain("check_new_orders");
  expect(active).not.toContain("match_payments");
  expect(await ops.journalQuery(w.id, { type: "cofounder.hired" })).toHaveLength(1);
  // What was not handed over was never set up, so nothing had to be taken away again.
  expect((await ops.skillList(w.id)).map((k) => k.key)).not.toContain("match_payments");
  expect(await ops.journalQuery(w.id, { type: "role.removed" })).toEqual([]);
  expect(await ops.journalQuery(w.id, { type: "skill.deactivated" })).toEqual([]);
  expect((await ops.kpiOverview(w.id, 1)).map((k) => k.key)).not.toContain("unmatched_payments");
  expect((await ops.skillList(w.id)).map((k) => k.key)).toEqual(expect.arrayContaining(["daily_report", "weekly_review"]));
  // The co-founder is told about the systems, so it does not have to ask.
  expect(((await ops.briefing(w.id)) as { mandate: string }).mandate).toContain("Shopify");
});
test("The co-founder starts with experience: what was declined, what a rule stopped, what is off target", async () => {
  const w = await ops.ensureWorkspace({ id: "u-experience", email: "exp@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.hire(human, { sells: "Coffee", to: "d2c", ships: "own", takes: ["shipping", "support", "purchasing", "bookkeeping"], systems: [] });
  expect((await ops.experience(w.id)).empty).toBe(true);
  expect((await ops.briefing(w.id)) as object).not.toHaveProperty("experience");
  // The monthly look ahead came with the set-up, on the first of the month.
  expect((await ops.scheduleList(w.id)).find((p) => p.skillKey === "monthly_outlook")).toMatchObject({ managed: true, recurrence: { freq: "monthly", day: 1 } });

  // The human says no to something, with a reason.
  const asked = await ops.itemCreate(agentCtx, { direction: "to_human", kind: "approval", title: "Goodwill of 120 euro for Ms Lindner?" });
  await ops.itemResolve(human, asked.id, "declined", "Never above 100.");
  // An armed rule stops a save, twice.
  await ops.ruleSave(human, { kind: "value", title: "Large orders need my yes", value: 1000, unit: "€", check: { contract: "order", field: "total", op: "gt", effect: "reject" } });
  const rule = (await ops.ruleList(w.id)).find((r) => r.title === "Large orders need my yes")!;
  await ops.ruleArm(human, rule.key, true);
  const order = { source: "shop", status: "open", customer: { name: "Erika" }, lines: [{ sku: "KF-4", quantity: 1 }], total: 5000 };
  for (const key of ["o1", "o2"]) await expect(ops.recordUpsert(agentCtx, "order", key, order)).rejects.toThrow(/Large orders/);

  const past = await ops.experience(w.id);
  expect(past.saidNo).toEqual([expect.objectContaining({ asked: "Goodwill of 120 euro for Ms Lindner?", answer: "Never above 100." })]);
  expect(past.stoppedByRules).toEqual([{ rule: "Large orders need my yes", key: rule.key, times: 2 }]);
  expect(past.lessonsDocument).toMatchObject({ title: "What we have learned" });
  const briefing = (await ops.briefing(w.id)) as { experience: { saidNoTo: unknown[]; agreedButOpen: unknown[]; stoppedByRules: { times: number }[] }; lessonsDocument: { id: string } };
  expect(briefing.experience.stoppedByRules[0].times).toBe(2);
  expect(briefing.experience.agreedButOpen).toEqual([]);
  expect(briefing.lessonsDocument.id).toBe(past.lessonsDocument!.id);
  expect(await ops.journalQuery(w.id, { type: "rule.stopped", refs: [{ kind: "order", key: "o1" }] })).toHaveLength(1);
});
test("Our plan: it begins with open parts, the desk offers to make it whole, the co-founder proposes the rest, the human's yes sets it", async () => {
  const w = await ops.ensureWorkspace({ id: "u-plan", email: "plan@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const hired = await ops.hire(human, { sells: "Coffee and accessories", to: "d2c", ships: "own", takes: ["shipping", "support"], systems: ["shopify"] });
  for (const heading of ["## What we are", "## What you take over", "## Where we want to be in three years", "## Where we want to be in twelve months", "## What counts this quarter", "## What we deliberately do not do", "## What could become dangerous for us"]) expect(hired!.mandate).toContain(heading);
  const planOffered = async () => (await ops.buildOuts(w.id)).list.some((b) => b.key === "plan");
  expect(await planOffered()).toBe(true);

  await expect(ops.planPropose(agentCtx, { plan: "too short", reason: "x" })).rejects.toThrow(/whole plan/);
  // A plan written before the open parts were reworded still counts as open.
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const earlier = hired!.mandate!.replaceAll("Still open. Your AI proposes this once it has looked around.", "Still open. Your co-founder proposes this once it has looked around.");
  expect(earlier).not.toBe(hired!.mandate);
  await (await getDb()).update(schema.workspaces).set({ mandate: earlier }).where(eq(schema.workspaces.id, w.id));
  expect(await planOffered()).toBe(true);
  await (await getDb()).update(schema.workspaces).set({ mandate: hired!.mandate }).where(eq(schema.workspaces.id, w.id));
  const whole = hired!.mandate!.replaceAll("Still open. Your AI proposes this once it has looked around.", "Agreed in the first week.");
  const proposal = await ops.planPropose(agentCtx, { plan: whole, reason: "From our first week: 400 orders a month, 60% through one channel." });
  expect(proposal).toMatchObject({ kind: "approval", status: "open" });
  // Proposing changes nothing, and the co-founder cannot say yes to it itself.
  expect((await ops.getWorkspace(w.id))!.mandate).toBe(hired!.mandate);
  await expect(ops.itemResolve(agentCtx, proposal.id, "done", "ok")).rejects.toThrow(/Only the human/);
  await ops.itemResolve(human, proposal.id, "done", "Agreed.");
  expect((await ops.getWorkspace(w.id))!.mandate).toBe(whole);
  expect(await planOffered()).toBe(false);
  // Every earlier version of the plan stays readable: the journal has the text before next to the new one.
  const [set] = await ops.journalQuery(w.id, { type: "brief.set", limit: 1 });
  expect(set.details).toMatchObject({ mandate: whole, before: hired!.mandate });
  expect(await ops.journalQuery(w.id, { type: "brief.proposed" })).toHaveLength(1);
});
test("Collections: a growth co-founder gets its own team, skills, KPIs, rules and kinds of objects, and nothing of commerce", async () => {
  const { inPack, PACKS } = await import("../packs");
  const { SKILL_TEMPLATES, ROLE_TEMPLATES } = await import("../skill-templates");
  // Every collection can be hired from, and the two share only what is marked for all.
  for (const pack of PACKS) expect(inPack(ROLE_TEMPLATES, pack).length, pack).toBeGreaterThan(0);
  const both = inPack(SKILL_TEMPLATES, "growth").filter((k) => inPack(SKILL_TEMPLATES, "commerce").includes(k)).map((k) => k.key);
  expect(both.sort()).toEqual(["challenge_week", "map_journey", "monthly_outlook", "move_list", "plan_backwards", "run_project", "sync_check", "weekly_review"]);

  const w = await ops.ensureWorkspace({ id: "u-growth", email: "growth@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const after = await ops.hire(human, { pack: "growth", sells: "Eine App, die Routen für Camper plant", choices: { stage: "running" }, takes: ["content", "community", "numbers", "shipping"], systems: ["instagram", "app_store", "shopify"], locale: "de" });
  expect(after).toMatchObject({ pack: "growth", sells: null, ships: null });
  expect(after!.mandate).toContain("## Was wir sind\nEine App, die Routen für Camper plant\nWo wir stehen: Es läuft und soll wachsen.\nWir arbeiten mit: Instagram, App Store.");
  expect(after!.mandate).toContain("- Wer uns schreibt, wartet nicht lange");
  expect(after!.mandate).not.toContain("Wer nach so etwas wie uns sucht"); // visibility was not handed over
  expect(after!.mandate).not.toContain("Ware");
  expect((await ops.roleList(w.id)).map((r) => r.key)).toEqual(["content", "community", "numbers", "coach"]);
  const skills = (await ops.skillList(w.id, { activeOnly: true })).map((k) => k.key);
  expect(skills).toEqual(expect.arrayContaining(["plan_content_week", "publish_post", "answer_comments", "growth_report", "weekly_review", "monthly_outlook"]));
  expect(skills).not.toContain("check_new_orders");
  expect(skills).not.toContain("check_store_listing");
  expect((await ops.kpiOverview(w.id, 1)).map((k) => k.key)).toEqual(expect.arrayContaining(["installs_per_week", "open_mentions"]));
  expect((await ops.kpiOverview(w.id, 1)).map((k) => k.key)).not.toContain("open_orders");
  // Its kinds of objects replace the starter ones of commerce, and an object of its own can be saved.
  // Its starter kinds of objects, and "experiment" and "outreach", which came with the standard skills that work with them.
  expect((await ops.contractList(w.id)).map((c) => c.name).sort()).toEqual(["calendar_entry", "campaign", "expense", "experiment", "feedback", "mention", "outreach", "post", "review"]);
  // The main number is read every day, not once a week: a team of agents does not need the week as its rhythm.
  expect((await ops.scheduleList(w.id)).find((p) => p.skillKey === "growth_pulse")).toMatchObject({ managed: true, roleKey: "numbers", recurrence: { freq: "daily" } });
  await ops.recordUpsert({ ...human, actor: "agent:Test" }, "post", "instagram:2026-12-01-route", { channel: "instagram", status: "planned", subject: "Die Route durch die Alpen" });
  // The rule that limits posts per channel and day came with the skill, as a counting rule.
  expect((await ops.ruleList(w.id)).find((r) => r.key === "posts_per_channel_day")).toMatchObject({ value: 1, check: { count: true, type: "post.published", per: "channel" } });
  expect(((await ops.briefing(w.id)) as { youAre: { kind: string } }).youAre.kind).toBe("growth");
  expect((await ops.docList(w.id)).find((d) => d.templateKey === "how_growth")).toMatchObject({ unfilled: false });
  // A commerce company is untouched by all of this.
  const c = await ops.ensureWorkspace({ id: "u-commerce-after", email: "c@b.c" }, "en");
  const shop = await ops.hire({ workspaceId: c.id, actor: "human:Test", locale: "en" }, { sells: "Coffee", takes: ["shipping"], systems: [] });
  expect(shop).toMatchObject({ pack: "commerce", sells: "d2c", ships: "own" });
  expect((await ops.contractList(c.id)).map((k) => k.name)).toContain("order");
});
test("The first day's answers shape the set-up: what the collection says they add and take away, nothing in code", async () => {
  const keys = async (id: string, a: Parameters<typeof ops.hire>[1]) => {
    const w = await ops.ensureWorkspace({ id, email: `${id}@b.c` }, "en");
    await ops.hire({ workspaceId: w.id, actor: "human:Test", locale: "en" }, a);
    return (await ops.skillList(w.id, { activeOnly: true })).map((k) => k.key);
  };
  // Growth just starting, with no store and no forum named: a launch plan, and nothing about stores or forums.
  const before = await keys("u-shape-1", { pack: "growth", sells: "A route planner", choices: { stage: "starting" }, takes: ["content", "community", "visibility", "numbers"], systems: ["instagram"] });
  expect(before).toContain("plan_launch");
  expect(before).not.toContain("answer_store_reviews");
  expect(before).not.toContain("check_store_listing");
  expect(before).not.toContain("watch_forums");
  // Already out and in a store: the store work is there, the launch plan is not.
  const out = await keys("u-shape-2", { pack: "growth", sells: "A route planner", choices: { stage: "running" }, takes: ["content", "community", "visibility", "numbers"], systems: ["instagram", "app_store"] });
  expect(out).toContain("answer_store_reviews");
  expect(out).not.toContain("plan_launch");
  // Who tapped no system has not said they have none: nothing is taken away.
  expect(await keys("u-shape-3", { pack: "growth", sells: "A route planner", choices: { stage: "running" }, takes: ["community", "visibility"], systems: [] })).toEqual(expect.arrayContaining(["answer_store_reviews", "watch_forums"]));
  // Commerce: selling to businesses adds the work on account, dropshipping takes the stock work away.
  const b2b = await keys("u-shape-4", { sells: "Screws", to: "b2b", ships: "dropship", takes: ["shipping", "support", "purchasing", "bookkeeping"], systems: [] });
  expect(b2b).toContain("chase_receivables");
  expect(b2b).not.toContain("reconcile_stock");
  const d2c = await keys("u-shape-5", { sells: "Coffee", to: "d2c", ships: "own", takes: ["shipping", "support", "purchasing", "bookkeeping"], systems: [] });
  expect(d2c).not.toContain("chase_receivables");
  expect(d2c).toEqual(expect.arrayContaining(["receive_goods", "reconcile_stock"]));
});
test("The first day's general questions: one tap, several taps or a sentence, and the customer starts the journey", async () => {
  const w = await ops.ensureWorkspace({ id: "u-general", email: "general@b.c" }, "de");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  await ops.hire(founder, { pack: "growth", sells: "Apotheke in Freiburg, stark in Naturkosmetik", choices: { stage: "running", customer: "Eine Mutter Mitte 30, die für ihr Kind etwas Schonendes sucht", side: "none", buys: "again", found: "local,search,social,unknown", goal: "more_per_customer" }, takes: ["content", "enquiries", "customers", "community", "visibility", "numbers"], systems: [], locale: "de" });
  const ws = await ops.getWorkspace(w.id);
  // The sentence, the taps and the goal are in the plan, in the words of the answers; an option not on offer is left out.
  expect(ws.mandate).toContain("Ein typischer Kunde: Eine Mutter Mitte 30");
  expect(ws.mandate).toContain("Neue Kunden finden uns über: Vor Ort, Google oder Website, Social Media.");
  expect(ws.mandate).toContain("In einem Jahr: mehr pro Kunde.");
  // The customer is the main character of the first journey, shaped by how they buy.
  const [journey] = await ops.journeysOf(w.id);
  expect(journey).toMatchObject({ template: "repeat", cast: expect.objectContaining({ who: "Eine Mutter Mitte 30, die für ihr Kind etwas Schonendes sucht" }) });
  // Found in no store and in no forum: no store work and no forum watching; running: new customers are welcomed.
  const skills = (await ops.skillList(w.id, { activeOnly: true })).map((k) => k.key);
  expect(skills).not.toContain("answer_store_reviews");
  expect(skills).not.toContain("watch_forums");
  expect(skills).toContain("welcome_new_users");
  expect(skills).not.toContain("plan_launch");
});
test("How the money is earned decides the team: appointments and billing come where appointments or hours are sold", async () => {
  const w = await ops.ensureWorkspace({ id: "u-earns", email: "earns@b.c" }, "de");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  // The members whose work is appointments and billing are preselected where hours are sold, not where goods are.
  const { ROLE_TEMPLATES } = await import("../skill-templates");
  const suggested = (earns: string) => ROLE_TEMPLATES.filter((r) => r.suggestedWhen?.choice === "earns" && r.suggestedWhen.is.includes(earns)).map((r) => r.key);
  expect(suggested("goods")).not.toEqual(expect.arrayContaining(["appointments", "billing"]));
  expect(suggested("time")).toEqual(expect.arrayContaining(["appointments", "billing"]));
  await ops.hire(founder, { pack: "growth", sells: "Physiotherapie-Praxis", choices: { earns: "time" }, takes: ["appointments", "billing", "enquiries", "customers"], systems: [] });
  expect((await ops.getWorkspace(w.id)).mandate).toContain("Wir verdienen unser Geld mit: Terminen oder Stunden.");
  const skills = (await ops.skillList(w.id, { activeOnly: true })).map((k) => k.key);
  expect(skills).toEqual(expect.arrayContaining(["confirm_appointments", "fill_cancellation", "after_appointment", "send_invoice", "chase_payments"]));
  expect((await ops.contractList(w.id)).map((c) => c.name)).toEqual(expect.arrayContaining(["appointment", "invoice", "customer"]));
  // An appointment is reminded once: the second reminder is refused by the counting rule that came with the skill.
  const member = { workspaceId: w.id, actor: "agent:Termine", locale: "de" as const };
  await ops.recordUpsert(member, "appointment", "2026-12-01-0930-weber", { who: "Frau Weber", status: "confirmed", start: "2026-12-01T09:30" });
  await ops.journalWriteChecked(member, "action", "Erinnert", {}, { type: "appointment.reminded", refs: [{ kind: "appointment", key: "2026-12-01-0930-weber" }] });
  await expect(ops.journalWriteChecked(member, "action", "Noch einmal erinnert", {}, { type: "appointment.reminded", refs: [{ kind: "appointment", key: "2026-12-01-0930-weber" }] })).rejects.toThrow();
});
test("Property care: earning on site brings the member, and a repair above the amount waits for the founder's yes", async () => {
  const w = await ops.ensureWorkspace({ id: "u-property", email: "property@b.c" }, "de");
  const founder = { workspaceId: w.id, actor: "human:Marek", locale: "de" as const };
  await ops.hire(founder, { pack: "growth", sells: "Hausmeisterdienst", choices: { earns: "onsite" }, takes: ["property_care"], systems: [] });
  expect((await ops.skillList(w.id, { activeOnly: true })).map((k) => k.key)).toEqual(expect.arrayContaining(["plan_service_round", "record_work", "order_craftsman", "report_to_owner"]));
  const member = { workspaceId: w.id, actor: "agent:Objekte", locale: "de" as const };
  await ops.recordUpsert(member, "property", "kaiserstr-112", { name: "WEG Kaiserstraße 112", address: "Kaiserstr. 112", owner: "Hausverwaltung Sommer", status: "active" });
  // Below the amount a craftsman is ordered; above it, only with an approval the founder said yes to.
  await ops.recordUpsert(member, "work_order", "kaiserstr-112-tor", { property: "kaiserstr-112", kind: "repair", status: "ordered", cost: 380 });
  await expect(ops.recordUpsert(member, "work_order", "kaiserstr-112-dach", { property: "kaiserstr-112", kind: "repair", status: "ordered", cost: 680 })).rejects.toThrow();
  // Planned with its cost, it is stored and waits.
  await ops.recordUpsert(member, "work_order", "kaiserstr-112-dach", { property: "kaiserstr-112", kind: "repair", status: "planned", cost: 680 });
});
test("The founder's own bots become the team under their names, and no library member is added beside them", async () => {
  const w = await ops.ensureWorkspace({ id: "u-hire-own", email: "hire-own@b.c" }, "de");
  const founder = { workspaceId: w.id, actor: "human:Arvid", locale: "de" as const };
  await ops.hire(founder, { pack: "growth", sells: "Camper-App mit Community", takes: ["content", "visibility", "numbers"], systems: [], own: [{ name: "Growth", does: "Inhalte und Sichtbarkeit", covers: ["content", "visibility"] }, { name: "Product", does: "Zahlen und Messung", covers: ["numbers"] }] });
  const team = await ops.roleList(w.id);
  expect(team.map((r) => r.name)).toEqual(expect.arrayContaining(["Growth", "Product"]));
  expect(team.map((r) => r.key)).not.toEqual(expect.arrayContaining(["content"]));
  expect(team.find((r) => r.name === "Growth")?.skillKeys).toEqual(expect.arrayContaining(["write_post", "check_store_listing"]));
  // Every briefing carries the short contract, not the long mirroring rule; the move is handed over only while it is under way.
  const brief = await ops.briefing(w.id);
  expect(brief.workContract).toBe(ops.WORK_CONTRACT);
  expect(ops.WORK_CONTRACT.split("\n")).toHaveLength(5);
  expect(brief.move).toBeUndefined();
  expect(ops.MIRROR).toMatch(/import_batch/);
  expect(ops.MIRROR).toMatch(/prompt missing/);
  await ops.skillAddTemplates(founder, ["sync_check"]);
  expect((await ops.scheduleList(w.id)).find((p) => p.skillKey === "sync_check")).toMatchObject({ managed: true, recurrence: { freq: "daily" } });
});
test("A yes that nothing followed from is counted, until an entry carries the question's key", async () => {
  const w = await ops.ensureWorkspace({ id: "u-agreed", email: "agreed@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.hire(human, { sells: "Coffee", takes: ["shipping"], systems: [] });
  // A plain approval: the agent has to carry it out. A proposed rule: the platform sets it with the yes.
  const plain = await ops.itemCreate(agentCtx, { direction: "to_human", kind: "approval", title: "Call the carrier about the lost parcels?" });
  const open = await ops.itemCreate(agentCtx, { direction: "to_human", kind: "approval", title: "Still waiting for an answer?" });
  const proposed = await ops.rulePropose(agentCtx, { kind: "behaviour", title: "Parcels above 2 kg go insured", text: "Every parcel above 2 kg is sent insured.", reason: "Three were lost in May." });
  await ops.itemResolve(human, plain.id, "done", "Yes.");
  await ops.itemResolve(human, proposed.id, "done", "");
  const past = await ops.experience(w.id);
  expect(past.agreedButOpen).toEqual([{ id: plain.id, asked: plain.title, saidYesAt: expect.any(Date) }]);
  expect(past.agreedButOpen.map((a) => a.id)).not.toContain(open.id); // not answered is not agreed
  expect(((await ops.briefing(w.id)) as { experience: { agreedButOpen: { id: string }[] } }).experience.agreedButOpen[0].id).toBe(plain.id);
  // The agent does it and names the question: the yes is followed.
  await ops.journalWrite(agentCtx, "action", "Called the carrier: two parcels found.", null, { type: "carrier.called", refs: [{ kind: "item", key: plain.id }] });
  expect((await ops.experience(w.id)).agreedButOpen).toEqual([]);
});
test("The coach comes with every co-founder, is no choice of the first day, and names nothing of one collection", async () => {
  const { SKILL_TEMPLATES, ROLE_TEMPLATES, teamFor } = await import("../skill-templates");
  const { PACKS, inPack } = await import("../packs");
  const { KPI_TEMPLATES } = await import("../kpi-templates");
  const coach = ROLE_TEMPLATES.find((r) => r.key === "coach")!;
  expect(coach).toMatchObject({ pack: "all", always: true, skills: ["challenge_week"] });
  for (const pack of PACKS) {
    expect(teamFor(pack, []).map((r) => r.key), pack).toEqual(["coach"]);
    expect(inPack(SKILL_TEMPLATES, pack).map((k) => k.key), pack).toContain("challenge_week");
  }
  // What every collection gets must hold for every kind of business: it reads no kind of object and names no
  // figure of one collection.
  const figures = KPI_TEMPLATES.filter((k) => k.pack !== "all").map((k) => k.key);
  for (const skill of SKILL_TEMPLATES.filter((k) => ["challenge_week", "weekly_review"].includes(k.key))) {
    expect(skill.pack).toBe("all");
    for (const text of [skill.body.en, skill.body.de]) {
      expect(text).not.toMatch(/record_/);
      expect(figures.filter((key) => text.includes(key)), skill.key).toEqual([]);
    }
  }

  // A company whose founder handed over one kind of work still gets the coach, with its weekly entry.
  const w = await ops.ensureWorkspace({ id: "u-coach", email: "coach@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  await ops.hire(human, { pack: "growth", sells: "Eine App", takes: ["content", "coach"], systems: [], locale: "de" });
  expect((await ops.roleList(w.id)).map((r) => r.key)).toEqual(["content", "coach"]);
  expect((await ops.journalQuery(w.id, { type: "cofounder.hired" }))[0].details).toMatchObject({ takes: ["content"] });
  expect((await ops.scheduleList(w.id)).find((p) => p.skillKey === "challenge_week")).toMatchObject({ managed: true, roleKey: "coach", recurrence: { freq: "weekly", weekdays: [3] } });
  const mine = await ops.ctxForRole(human, "coach");
  expect(((await ops.briefing(w.id, mine!.roleKey)) as { yourRole: { key: string; skills: string[] } }).yourRole).toMatchObject({ key: "coach", skills: ["challenge_week"] });

  // A company that began before the coach existed gets it with the skill, from the library.
  await ops.roleRemove(human, "coach");
  await ops.skillAddTemplates(human, ["challenge_week"]);
  expect((await ops.roleList(w.id)).map((r) => r.key)).toEqual(["content", "coach"]);
  expect((await ops.journalQuery(w.id, { type: "role.saved", refs: [{ kind: "role", key: "coach" }] })).length).toBe(2);
});
test("Build-outs: what would make the co-founder better is offered once it is missing, handed over, done or left for now", async () => {
  const w = await ops.ensureWorkspace({ id: "u-buildout", email: "buildout@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  // Nothing before the company is set up.
  expect(await ops.buildOuts(w.id)).toEqual(ops.NO_BUILD_OUTS);
  await ops.setMandate(founder, `We run a bike repair shop.\n\n## Where we want to be in twelve months\n\n${messages("en").planOpen}`);
  const first = await ops.buildOuts(w.id);
  // Quick wins first: a sign-in, one click, a task the AI takes; the longer conversations after. A team waits for an AI
  // to carry its routines, and is never one click: the library's whole team rarely fits.
  expect(first.list.map((b) => b.key)).toEqual(["mail", "review", "budget", "plan", "journey"]);
  expect(first.steps.find((st) => st.key === "team")).toMatchObject({ state: "later", afterAi: true });
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const ai = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
  await (await getDb()).update(schema.agentTokens).set({ lastUsedAt: new Date() }).where(eq(schema.agentTokens.id, ai.accessId!));
  expect((await ops.buildOuts(w.id)).list.map((b) => b.key)).toEqual(["mail", "wake", "review", "budget", "plan", "team", "journey"]);
  expect((await ops.buildOuts(w.id)).list.find((b) => b.key === "team")?.ways).toEqual(["coach", "task"]);
  expect(first.list.find((b) => b.key === "figures")).toBeUndefined(); // no journey to hang figures on yet
  expect(first.quiet).toBe(false); // a new company is not quiet yet
  // Handed to the co-founder: a task in fixed words, once, and the card says so.
  const task = await ops.buildOutTask(founder, "plan");
  expect(task).toMatchObject({ direction: "to_agent", kind: "task", title: "Make the plan whole" });
  expect(task.body).toContain("plan_propose");
  await expect(ops.buildOutTask(founder, "plan")).rejects.toThrow(/already with your AI/);
  expect((await ops.buildOuts(w.id)).list.find((b) => b.key === "plan")).toMatchObject({ handed: true });
  await expect(ops.buildOutTask(founder, "review")).rejects.toThrow(/not handed over/);
  // One click: the weekly review; it goes once it is there. The team is not done with one click.
  await ops.buildOutDo(founder, "review");
  await expect(ops.buildOutDo(founder, "team")).rejects.toThrow(/one click/);
  await expect(ops.buildOutDo(founder, "plan")).rejects.toThrow(/one click/);
  const after = (await ops.buildOuts(w.id)).list.map((b) => b.key);
  expect(after).not.toContain("review");
  // "Not now" hides one, journalled.
  await ops.buildOutDismiss(founder, "mail");
  expect((await ops.buildOuts(w.id)).list.map((b) => b.key)).not.toContain("mail");
  expect(await ops.journalQuery(w.id, { type: "buildout.dismissed", refs: [{ kind: "buildout", key: "mail" }] })).toHaveLength(1);
  await expect(ops.buildOutDismiss(founder, "nothing")).rejects.toThrow(/no build-out/);
});
test("The cross puts all ideas away until a new one comes or the time is up, the second time only for a new one", async () => {
  const w = await ops.ensureWorkspace({ id: "u-ideas-rest", email: "rest@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.buildOutsRest(founder); // nothing offered before it is set up: nothing to put away
  await ops.setMandate(founder, "We run a bike repair shop.");
  const day = 86400_000;
  const start = Date.now();
  vi.useFakeTimers({ toFake: ["Date"], now: start });
  try {
    const rested = () => ops.journalQuery(w.id, { type: "buildout.rested" });
    expect(await rested()).toHaveLength(0);
    await ops.buildOutDismiss(founder, "mail"); // hidden alone before: known as well, so its return is nothing new
    const before = await ops.buildOuts(w.id);
    expect(before).toMatchObject({ resting: false, fresh: null });
    await ops.buildOutsRest(founder);
    await ops.buildOutsRest(founder); // resting already: once
    expect(await rested()).toHaveLength(1);
    const rest = await ops.buildOuts(w.id);
    expect(rest).toMatchObject({ resting: true, fresh: null });
    expect(rest.list).toEqual(before.list); // still there to look at
    // A new idea brings the card back and stands first: here an AI that nobody wakes.
    const ai = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
    expect(((await ops.briefing(w.id, undefined, ai.accessId)) as { buildOuts?: { how: string } }).buildOuts?.how).toBe(ops.BUILD_OUT_HOW);
    expect(await ops.buildOuts(w.id)).toMatchObject({ resting: false, fresh: "wake" });
    // Gone again (hidden alone), the rest go on resting, until the time is up.
    await ops.buildOutDismiss(founder, "wake");
    expect((await ops.buildOuts(w.id)).fresh).toBe("team"); // came with the AI too
    await ops.buildOutDismiss(founder, "team");
    expect((await ops.buildOuts(w.id)).resting).toBe(true);
    expect(((await ops.briefing(w.id, undefined, ai.accessId)) as { buildOuts?: { how: string } }).buildOuts?.how).toBe(ops.BUILD_OUT_REST_HOW);
    vi.setSystemTime(start + (ops.BUILD_OUT.dismissDays - 1) * day);
    expect((await ops.buildOuts(w.id)).resting).toBe(true);
    vi.setSystemTime(start + (ops.BUILD_OUT.dismissDays + 1) * day);
    expect((await ops.buildOuts(w.id)).resting).toBe(false);
    // Put away a second time: time alone no longer brings them back.
    await ops.buildOutsRest(founder);
    expect(await rested()).toHaveLength(2);
    vi.setSystemTime(start + (3 * ops.BUILD_OUT.dismissDays) * day);
    expect(await ops.buildOuts(w.id)).toMatchObject({ resting: true, fresh: null });
  } finally {
    vi.useRealTimers();
  }
});
test("What waits on the founder is counted once, and an AI withdraws its own question once it settled", async () => {
  const w = await ops.ensureWorkspace({ id: "u-founder-waiting", email: "waiting@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const other = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Claude")))!;
  await ops.itemCreate(grok, { direction: "to_human", kind: "approval", title: "Approve the newsletter", canWait: true });
  const question = await ops.itemCreate(grok, { direction: "to_human", kind: "request", title: "Which supplier for cups?", canWait: true });
  await ops.itemCreate(grok, { direction: "to_human", kind: "info", title: "The shop was down for ten minutes." });
  // A note is no decision; two questions that can wait.
  expect(await ops.founderWaiting(w.id)).toEqual({ count: 2, questions: 2, carry: 0, tasks: 0, canWait: 2 });
  // Only who asked withdraws, only with why, and only an AI; answering stays the founder's.
  await expect(ops.itemWithdraw(human, question.id, "settled")).rejects.toThrow(/AI withdraws/);
  await expect(ops.itemWithdraw(other, question.id, "settled")).rejects.toThrow(/Only whoever asked/);
  await expect(ops.itemWithdraw(grok, question.id, " ")).rejects.toThrow(/why/);
  const { client, close } = await mcpClient(grok);
  const res = (await client.callTool({ name: "desk_withdraw", arguments: { id: question.id, why: "The founder chose a supplier by mail." } })) as { isError?: boolean };
  expect(res.isError).toBeFalsy();
  await close();
  expect((await ops.itemGet(w.id, question.id))?.status).toBe("cancelled");
  expect(await ops.founderWaiting(w.id)).toMatchObject({ count: 1, canWait: 1 });
  const [entry] = await ops.journalQuery(w.id, { type: "inbox.withdrawn", limit: 1 });
  expect(entry.details).toMatchObject({ itemId: question.id, why: "The founder chose a supplier by mail." });
  await expect(ops.itemWithdraw(grok, question.id, "again")).rejects.toThrow(/not found/);
  await expect(ops.itemResolve(human, question.id, "done", "too late")).rejects.toThrow();
});
test("Setting up is open work: a silent co-founder putting everything in is asked how it goes", async () => {
  const { nudgeWire } = await import("../nudge");
  const w = await ops.ensureWorkspace({ id: "u-nudge-setup", email: "nudge-setup@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const real = nudgeWire.post;
  const posts: { event: string }[] = [];
  nudgeWire.post = async (_url, _headers, body) => (posts.push(body as { event: string }), { status: 202, json: {} });
  try {
    await ops.agentNudgeSet(human, grok.accessId!, "https://hooks.example.com/grok", "token-of-the-routine");
    const monday = new Date(Date.now() + 24 * 3600_000);
    while (monday.getUTCDay() !== 1) monday.setUTCDate(monday.getUTCDate() + 1);
    monday.setUTCHours(10, 0, 0, 0);
    // Nothing set up yet: no work of its own, nothing asked.
    expect((await ops.nudgeDue(w.id, monday)).asked).toBe(0);
    // Putting everything in with no task open: the setting up is its work, so silence is asked about.
    await ops.simpleStartBegin(human);
    expect((await ops.nudgeDue(w.id, monday)).asked).toBe(1);
    expect(posts.at(-1)!.event).toBe("checkin");
  } finally {
    nudgeWire.post = real;
  }
});
test("The setup on the desk: a conversation read off the journal, one checksum over the mirror, and one-click asks to the AI", async () => {
  const w = await ops.ensureWorkspace({ id: "u-setup-feed", email: "setup-feed@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const ws = (await ops.simpleStartBegin(human))!;
  expect(await ops.mirrorChecksum(w.id)).toBeNull();

  // What the AI does and what the check finds, as lines; saving single objects is left out.
  const inventory = (await ops.docList(w.id)).find((x) => x.templateKey === "inventory")!;
  await ops.docWrite(grok, { id: inventory.id, title: inventory.title, body: "## What I found\nOne routine, Morning." });
  const text = "Every morning, read the new bookings.";
  const entry = await ops.scheduleSave(grok, { title: "Morning", instructions: text, recurrence: { freq: "daily", time: "07:00" }, runsIn: "Grok, routine Morning" });
  await ops.mirrorCheck(grok, { livesIn: "Grok", complete: true, totals: { routine: 2 }, items: [
    { kind: "routine", name: "Morning", text: "Every morning, read the NEW bookings.", target: { kind: "schedule", key: entry.id } },
    { kind: "routine", name: "Evening", text: "Close the day." },
  ] });
  const feed = await ops.setupFeed(w.id, ws.shadowSince!);
  const checked = feed.filter((l) => l.kind === "checked");
  expect(feed.find((l) => l.kind === "delivered")).toMatchObject({ by: "Grok", livesIn: "Grok", count: 2, complete: true });
  expect(checked[0]).toMatchObject({ count: 2, inStep: 0, off: [{ name: "Morning", state: "differs" }, { name: "Evening", state: "missing_here" }] });
  expect(feed.some((l) => l.kind === "ai" && l.by === "Grok")).toBe(true);
  expect(feed.some((l) => l.kind === "ai" && /schedule|timetable/i.test(l.text))).toBe(false);
  // Files stored one after the other are one line that shows them, never a line of names.
  await ops.fileSave(grok, { name: "logo.txt", text: "a" });
  await ops.fileSave(grok, { name: "notes.txt", text: "b" });
  const withFiles = await ops.setupFeed(w.id, ws.shadowSince!);
  expect(withFiles.filter((l) => l.kind === "files")).toEqual([expect.objectContaining({ by: "Grok", files: [expect.objectContaining({ name: "logo.txt" }), expect.objectContaining({ name: "notes.txt" })] })]);
  expect(withFiles.some((l) => l.kind === "ai" && /logo\.txt/.test(l.text))).toBe(false);
  // What the founder writes on the desk stands in the same conversation.
  await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Propose the plan" });
  expect((await ops.setupFeed(w.id, ws.shadowSince!)).at(-1)).toMatchObject({ kind: "founder", text: expect.stringContaining("Propose the plan") });
  // The check's open points name what is off, for the desk and the AI's briefing alike.
  const off = (await ops.takeoverReadiness(w.id)).gaps.find((g) => g.key === "off");
  expect(off).toMatchObject({ count: 2, pieces: expect.arrayContaining([expect.objectContaining({ name: "Morning" }), expect.objectContaining({ name: "Evening" })]) });

  // One checksum over the whole mirror: the same mirror gives the same value, a change gives another.
  const first = (await ops.mirrorChecksum(w.id))!;
  expect(first).toMatchObject({ sum: expect.stringMatching(/^[0-9a-f]{4}-[0-9a-f]{4}$/), pieces: 2, inStep: 0, off: 2 });
  expect((await ops.mirrorChecksum(w.id))!.sum).toBe(first.sum);
  await ops.mirrorCheck(grok, { livesIn: "Grok", items: [{ kind: "routine", name: "Morning", text, target: { kind: "schedule", key: entry.id } }] });
  const second = (await ops.mirrorChecksum(w.id))!;
  expect(second).toMatchObject({ inStep: 1, off: 1, present: 0, withOthers: 0 });
  expect(second.sum).not.toBe(first.sum);
  expect((await ops.setupFeed(w.id, ws.shadowSince!)).filter((l) => l.kind === "checked").at(-1)).toMatchObject({ inStep: 1, off: [] });

  // One click asks the AI, in fixed words: a task like any other. Only the founder clicks.
  await expect(ops.setupAsk(grok, "sync")).rejects.toThrow(/Only the founder/);
  await expect(ops.setupAsk(human, "nope" as ops.SetupAsk)).rejects.toThrow(/Ask one of/);
  const sync = await ops.setupAsk(human, "sync");
  const wake = await ops.setupAsk(human, "wake");
  const open = await ops.itemList(w.id, "to_agent", "open");
  expect(open.find((i) => i.id === sync.id)).toMatchObject({ kind: "task", title: "Check sync now" });
  expect(open.find((i) => i.id === wake.id)!.body).toContain("desk_wake_check");
  // The sentence by hand waits: a pulse and a few minutes where the AI comes back by itself, a knock's minutes where
  // its address never answered, nothing where nothing brings it back.
  const t0 = new Date("2026-12-13T13:00:00Z");
  const at = (min: number) => new Date(t0.getTime() + min * 60_000);
  expect(ops.handPatience({ waitingSince: t0, knockedAt: t0, reach: { state: "reachable", minutes: 1 } }, at(1))).toMatchObject({ why: "pulse", calmUntil: at(35) });
  expect(ops.handPatience({ waitingSince: t0, knockedAt: null, rhythmMinutes: 60 }, at(1))!.calmUntil).toEqual(at(65));
  expect(ops.handPatience({ waitingSince: t0, knockedAt: null, rhythmMinutes: 30 }, at(36))).toBeNull();
  expect(ops.handPatience({ waitingSince: t0, knockedAt: t0, reach: { state: "verifying" } }, at(1))).toMatchObject({ why: "knock", calmUntil: at(15) });
  expect(ops.handPatience({ waitingSince: t0, knockedAt: null, reach: { state: "conversation" } }, at(1))).toBeNull();
  expect((await ops.briefing(w.id, undefined, grok.accessId)).openTasksFromHuman.map((i: { id: string }) => i.id)).toEqual(expect.arrayContaining([sync.id, wake.id]));
});
