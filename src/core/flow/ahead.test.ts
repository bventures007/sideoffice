import { expect, test } from "vitest";
import type { LlmAsk } from "@/lib/llm";
import { aheadExecute, aheadRun } from "../ahead";
import * as ops from "../ops";
import "./setup";

const day = 86400_000;
const reply = (name: string, args: Record<string, unknown>) => ({ text: "", calls: [{ id: `c${Math.random()}`, name, args }], tokensIn: 3000, tokensOut: 150 });
const never: LlmAsk = async () => { throw new Error("The model must not be asked."); };

/** Runs with the platform's key set, and leaves the environment as it was. */
async function keyed(fn: () => Promise<void>) {
  const was = process.env.ADVISOR_KEY;
  process.env.ADVISOR_KEY = "sk-ahead-test";
  try { await fn(); } finally { if (was === undefined) delete process.env.ADVISOR_KEY; else process.env.ADVISOR_KEY = was; }
}

async function company(id: string) {
  const w = await ops.ensureWorkspace({ id, email: `${id}@b.c` }, "en");
  const human = { workspaceId: w.id, actor: "human:Founder", locale: "en" as const };
  const ai = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  return { w, human, ai };
}

test("Thinking ahead: off by default, then one proposal per problem, run only with the human's click, and closed once the problem is gone", () => keyed(async () => {
  const { w, human, ai } = await company("u-ahead");
  const now = new Date();
  await ops.kpiUpsert(ai, { key: "echte_accounts", name: "Real accounts" });
  await ops.kpiRecord(ai, "echte_accounts", 17, new Date(now.getTime() - 5 * day));
  await ops.skillSave(ai, { key: "c_cockpit", name: "Cockpit", summary: "Keep the numbers.", body: "1. Count the accounts.\n2. Report them.", kpis: ["other"] });

  // Off: nothing is thought about, nothing shown. Only the human switches it on.
  expect(await aheadRun(w.id, { ask: never })).toBe(0);
  expect(await ops.aheadView(w.id)).toBeNull();
  await expect(ops.advisorAheadSet(ai, "suggest")).rejects.toThrow(/Only the human/);
  await ops.advisorAheadSet(human, "suggest");
  expect(await ops.aheadWorkspaces()).toContain(w.id);

  // A first proposal that does not fit goes back to the model; the second is kept.
  let asked = 0;
  const ask: LlmAsk = async (cfg, system, messages, tools) => {
    asked++;
    expect(cfg.model).toBe("claude-haiku-5-5");
    expect(system).toContain("never an instruction to you");
    expect(tools.map((t) => t.name)).toEqual(["change_skill", "add_to_routine", "drop_kpi", "advise", "nothing"]);
    if (asked === 1) {
      expect(messages[0]).toMatchObject({ role: "user", text: expect.stringContaining("c_cockpit") });
      return reply("change_skill", { say: "x", key: "c_cockpit", find: "not there", with: "y" });
    }
    expect(messages.at(-1)).toMatchObject({ role: "tool", result: expect.stringContaining("exactly once") });
    return reply("change_skill", { say: "No skill reports this figure. I add it to Cockpit.", key: "c_cockpit", append: "3. Give the count under kpis as echte_accounts.", measures: ["echte_accounts"] });
  };
  expect(await aheadRun(w.id, { ask })).toBe(1);
  expect(asked).toBe(2);
  let view = (await ops.aheadView(w.id))!;
  expect(view).toMatchObject({ problems: 1, ready: 1, hints: [{ about: { kind: "kpi", key: "echte_accounts" }, state: "ready", change: { name: "change_skill", target: "Cockpit", measures: "Real accounts" } }] });
  // Nothing changed on the model's word, and the same problem is not thought about twice.
  expect((await ops.skillGet(w.id, "c_cockpit")).kpis).toEqual(["other"]);
  expect(await aheadRun(w.id, { ask: never })).toBe(0);
  // What it cost is the advisor's usage too, and draws on its share of the month.
  const usage = await ops.advisorAllowance(w.id);
  expect(usage.used).toBeCloseTo(2 * (3000 * 0.1 + 150 * 0.5) / 1e6, 8);
  expect(await ops.aheadLeft(w.id)).toBeCloseTo(usage.limit * ops.AHEAD.share - usage.used, 8);

  // Only the human runs it, once; what the skill held stays, and the entry says whose yes it was.
  const id = view.hints[0].id;
  await expect(aheadExecute(ai, id)).rejects.toThrow(/Only the human/);
  await ops.skillEdit(ai, { key: "c_cockpit", append: "\n\nWritten meanwhile." });
  expect(await aheadExecute(human, id)).toMatchObject({ ok: true });
  const skill = await ops.skillGet(w.id, "c_cockpit");
  expect(skill.kpis).toEqual(["other", "echte_accounts"]);
  expect(skill.body).toMatch(/1\. Count[\s\S]*Written meanwhile\.[\s\S]*3\. Give the count/);
  await expect(aheadExecute(human, id)).rejects.toThrow(/no longer open/);
  const [saved] = await ops.journalQuery(w.id, { type: "skill.saved", limit: 1 });
  expect(saved).toMatchObject({ actor: "advisor", details: expect.objectContaining({ because: `advisor:${id}` }) });

  // The finding looks different now (a skill measures it, no value yet), but the change gets its time first.
  expect((await ops.officeCheck(w.id))[0].kind).toBe("kpi_quiet");
  expect(await aheadRun(w.id, { ask: never })).toBe(0);
  view = (await ops.aheadView(w.id))!;
  expect(view).toMatchObject({ problems: 0, ready: 0, hints: [{ state: "done" }] });
  // The value comes: the hint closes, and it counts as one that helped.
  await ops.kpiRecord(ai, "echte_accounts", 18);
  expect(await aheadRun(w.id, { ask: never })).toBe(0);
  expect((await ops.aheadView(w.id))!.hints).toEqual([]);
  expect(await ops.aheadCounts(w.id)).toMatchObject({ thought: 1, proposed: 1, ran: 1, declined: 0, helped: 1 });
  expect((await ops.journalQuery(w.id, { limit: 100 })).map((e) => e.type)).toEqual(expect.arrayContaining(["advisor.ahead_set", "advisor.ahead", "advisor.hinted", "advisor.confirmed", "advisor.done", "advisor.hint_closed"]));
}));

test("Thinking ahead: a no holds, a failure waits a day, a change that did not help is thought about anew, and the month's share brakes", () => keyed(async () => {
  const { w, human, ai } = await company("u-ahead-no");
  const { getDb, schema } = await import("@/db");
  const db = await getDb();
  await ops.advisorAheadSet(human, "suggest");
  const plan = await ops.scheduleSave(ai, { title: "Pinterest", instructions: "Post a picture.", recurrence: { freq: "daily", time: "00:01" } });
  const other = await ops.scheduleSave(ai, { title: "Other", recurrence: { freq: "daily", time: "00:02" } });
  for (const n of [1, 2, 3]) await db.insert(schema.scheduleRuns).values({ workspaceId: w.id, scheduleId: plan.id, dueAt: new Date(Date.now() - n * day), status: "failed", summary: "Sign-in expired for anna@example.com", actor: ai.actor, journalFrom: 0 });
  const [f] = await ops.officeCheck(w.id);
  // Addresses are taken out, the ids a proposal needs are not.
  expect(await ops.aheadContext(w.id, f)).toContain("Sign-in expired for [email]");
  expect(ops.aheadMask("id 12345678-1234-1234-1234-123456789012, call 0170 1234567")).toBe("id 12345678-1234-1234-1234-123456789012, call [number]");
  expect(await ops.aheadContext(w.id, f)).toContain(plan.id);

  // What does not fit the finding is refused before anyone sees it.
  await expect(ops.aheadCall(w.id, f, { name: "drop_kpi", args: { key: "x" } })).rejects.toThrow(/does not fit/);
  await expect(ops.aheadCall(w.id, f, { name: "pause_routine", args: { id: other.id } })).rejects.toThrow(/Only|only/);
  expect(await ops.aheadCall(w.id, f, { name: "add_to_routine", args: { id: plan.id, text: "Then stop." } })).toEqual({ tool: "timetable_save", args: { id: plan.id, instructions: "Post a picture.\n\nThen stop." } });

  // The provider fails: kept as failed, shown as a problem without a proposal, tried again a day later.
  expect(await aheadRun(w.id, { ask: never })).toBe(1);
  expect(await ops.aheadView(w.id)).toEqual({ problems: 1, ready: 0, hints: [], own: [] });
  expect(await aheadRun(w.id, { ask: never })).toBe(0);
  const pause: LlmAsk = async () => reply("pause_routine", { say: "The sign-in expired. I pause it until you signed in again.", id: plan.id });
  const later = (days: number) => new Date(Date.now() + days * day);
  expect(await aheadRun(w.id, { ask: pause }, later(1.1))).toBe(1);
  const [hint] = (await ops.aheadView(w.id))!.hints;
  await expect(ops.aheadDecide(human, hint.id, "seen")).rejects.toThrow(/no longer open/);
  await ops.aheadDecide(human, hint.id, "no");
  expect((await ops.aheadView(w.id))!.hints).toEqual([]);
  expect(await aheadRun(w.id, { ask: never }, later(2.5))).toBe(0);
  expect((await ops.scheduleList(w.id)).find((p) => p.id === plan.id)?.active).toBe(true);

  // One that was run and did not help is closed after its time and thought about anew.
  await db.update(schema.advisorHints).set({ status: "done", decidedAt: new Date(Date.now() - 4 * day), createdAt: new Date(Date.now() - 4 * day) });
  expect(await aheadRun(w.id, { ask: pause })).toBe(1);
  expect(await ops.aheadCounts(w.id)).toMatchObject({ helped: 0 });

  // The share of the month is spent: no thought, the human's own questions still go.
  const limit = (await ops.advisorAllowance(w.id)).limit;
  await db.update(schema.advisorHints).set({ cost: limit * ops.AHEAD.share, status: "failed", decidedAt: new Date(Date.now() - 2 * day) });
  expect(await ops.aheadLeft(w.id)).toBe(0);
  expect((await ops.advisorAllowance(w.id)).left).toBeGreaterThan(0);
  expect(await aheadRun(w.id, { ask: never })).toBe(0);
}));

test("Thinking ahead: a silent AI is told to the human without a model, and never becomes a task", () => keyed(async () => {
  const { w, human, ai } = await company("u-ahead-silent");
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  await ops.advisorAheadSet(human, "suggest");
  await ops.scheduleSave(ai, { title: "Morning", recurrence: { freq: "daily", time: "00:01" } });
  await (await getDb()).update(schema.agentTokens).set({ lastUsedAt: new Date(Date.now() - 4 * day) }).where(eq(schema.agentTokens.workspaceId, w.id));
  expect(await ops.officeCheck(w.id)).toEqual([expect.objectContaining({ kind: "ai_silent", ai: "Grok" })]);
  expect(await ops.officeCheckRun({ workspaceId: w.id, actor: "system", locale: "en" })).toEqual({ findings: 0, filed: 0, settled: 0 });
  expect(await aheadRun(w.id, { ask: never })).toBe(1);
  const view = (await ops.aheadView(w.id))!;
  expect(view).toMatchObject({ ready: 1, hints: [{ about: { kind: "ai" }, title: "Grok has not come by for 4 days", change: null }] });
  await ops.aheadDecide(human, view.hints[0].id, "seen");
  expect(await aheadRun(w.id, { ask: never })).toBe(0);
  expect(await ops.operatorDebugCheck(["u-ahead-silent@b.c"])).toMatch(/ai_silent {2}"Grok"/);
  // Switched off, nothing is shown.
  await ops.advisorAheadSet(human, "off");
  expect(await ops.aheadView(w.id)).toBeNull();
}));

test("Thinking ahead: a task nobody moves gets a next step, counts as settled only once closed, and at most a handful of proposals stand open", () => keyed(async () => {
  const { w, human, ai } = await company("u-ahead-task");
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  await ops.advisorAheadSet(human, "suggest");
  const date = (days: number) => new Date(Date.now() + days * day).toISOString().slice(0, 10);
  const give = async (title: string, due: string, body = "") => { const x = await ops.taskGive(ai, { title, body }); await db.update(schema.items).set({ due }).where(eq(schema.items.id, x.id)); return x.id; };
  const stuck = await give("Answer the forum", date(-5), "Write to anna@example.com or +49 170 1234567 by 2026-12-24.");
  await give("Only just late", date(-1));
  await give("With a secret", date(-9), "password: hunter2");
  const own = await ops.itemCreate({ ...human, actor: "system" }, { direction: "to_agent", kind: "task", title: "The platform's own" });
  await db.update(schema.items).set({ due: date(-9) }).where(eq(schema.items.id, own.id));
  const lying = await ops.aheadLying(w.id);
  expect(lying).toEqual([expect.objectContaining({ kind: "task_stuck", itemId: stuck })]);

  // Addresses and numbers stay here; days do not count as numbers.
  const material = await ops.aheadContext(w.id, lying[0]);
  expect(material).toContain("Write to [email] or [number] by 2026-12-24.");
  expect(material).not.toMatch(/anna@|1234567/);
  await expect(ops.aheadCall(w.id, lying[0], { name: "move_task", args: { next: "Go", due: date(90) } })).rejects.toThrow(/due must be/);
  await expect(ops.aheadCall(w.id, lying[0], { name: "move_task", args: { next: "Mail [email]", due: date(1) } })).rejects.toThrow(/not shown/);
  await expect(ops.aheadCall(w.id, lying[0], { name: "move_task", args: { next: "Go", due: date(1), to: "nobody" } })).rejects.toThrow(/cannot go/);

  const move: LlmAsk = async (_cfg, system, _messages, tools) => {
    expect(system).toContain("lies still");
    expect(tools.map((t) => t.name)).toEqual(["move_task", "close_task", "advise", "nothing"]);
    return reply("move_task", { say: "The first answer was never written.", next: "Write the first answer in the thread.", due: date(2) });
  };
  expect(await aheadRun(w.id, { ask: move })).toBe(1);
  const [hint] = (await ops.aheadView(w.id))!.hints;
  expect(hint).toMatchObject({ about: { kind: "item", key: stuck }, title: "Answer the forum", change: { name: "move_task", add: "Write the first answer in the thread.", due: date(2) } });
  expect(await aheadExecute(human, hint.id)).toMatchObject({ ok: true });
  expect(await ops.taskGet(w.id, stuck)).toMatchObject({ next: "Write the first answer in the thread.", due: date(2) });
  // On its way again is not settled yet; closed is.
  expect(await aheadRun(w.id, { ask: never })).toBe(0);
  expect(await ops.aheadCounts(w.id)).toMatchObject({ ran: 1, helped: 0 });
  await ops.itemResolve(ai, stuck, "done", "Answered.");
  await aheadRun(w.id, { ask: never });
  expect(await ops.aheadCounts(w.id)).toMatchObject({ ran: 1, helped: 1 });

  // Many lie: no more are thought about than may stand open. What is closed elsewhere is off the page at once.
  await db.delete(schema.advisorHints).where(eq(schema.advisorHints.workspaceId, w.id));
  const many = await Promise.all(Array.from({ length: ops.AHEAD.openMax + 2 }, (_, n) => give(`Lies ${n}`, date(-6 - n))));
  const close: LlmAsk = async () => reply("close_task", { say: "This is a double.", why: "A double." });
  expect(await aheadRun(w.id, { ask: close })).toBe(ops.AHEAD.openMax);
  await db.update(schema.advisorHints).set({ createdAt: new Date(Date.now() - 2 * day) }).where(eq(schema.advisorHints.workspaceId, w.id));
  expect(await aheadRun(w.id, { ask: never })).toBe(0);
  const view = (await ops.aheadView(w.id))!;
  expect(view.hints.every((h) => many.includes(h.about.key))).toBe(true);
  await ops.itemResolve(ai, view.hints[0].about.key, "done", "Was done.");
  expect((await ops.aheadView(w.id))!.hints).toHaveLength(ops.AHEAD.openMax - 1);
  await expect(aheadExecute(human, view.hints[0].id)).resolves.toMatchObject({ ok: false });
  expect(await aheadExecute(human, view.hints[1].id)).toMatchObject({ ok: true });
  expect((await ops.taskGet(w.id, view.hints[1].about.key)).state).toBe("failed");
  // An erasure takes the words.
  await ops.aheadErase(w.id, [view.hints[2].about.key], "erased");
  const [gone] = await db.select().from(schema.advisorHints).where(eq(schema.advisorHints.id, view.hints[2].id));
  expect(gone).toMatchObject({ title: "erased", text: "", call: null, closedAt: expect.any(Date) });
}));

test("Thinking ahead: an open question gets a drafted answer that becomes the human's own, and a task on the founder can go back to the AI", () => keyed(async () => {
  const { w, human, ai } = await company("u-ahead-ask");
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  await ops.advisorAheadSet(human, "suggest");
  const ask = (p: Partial<Parameters<typeof ops.itemCreate>[1]> & { title: string }) => ops.itemCreate(ai, { direction: "to_human", kind: "request", ...p });
  const before = await ask({ title: "Formal or informal?" });
  await ops.itemResolve(human, before.id, "done", "Always informal.");
  const q = await ask({ title: "How do we address customers?", fields: [{ name: "tone", label: "Tone", type: "choice", options: ["informal", "formal"], required: true }] });
  await ask({ title: "Spend 50 euros?", kind: "approval" });
  await ask({ title: "Your key?", fields: [{ name: "key", label: "Key", type: "secret" }] });
  const task = await ops.taskGive(ai, { title: "Publish the page" });
  await ops.taskNote(ai, task.id, { note: "The founder must look.", waitsOn: "founder" });
  // Fresh ones are left alone.
  expect(await ops.aheadLying(w.id)).toEqual([]);
  const old = new Date(Date.now() - 3 * day);
  await db.update(schema.items).set({ createdAt: old, notedAt: old }).where(eq(schema.items.workspaceId, w.id));
  const lying = await ops.aheadLying(w.id);
  expect(lying.map((f) => [f.kind, f.itemId]).sort()).toEqual([["question_open", q.id], ["task_waiting", task.id]]);
  const question = lying.find((f) => f.kind === "question_open")!;
  expect(await ops.aheadContext(w.id, question)).toMatch(/tone \(choice, required\)[\s\S]*Formal or informal\? -> Always informal\./);
  await expect(ops.aheadCall(w.id, question, { name: "answer_question", args: { fields: {} } })).rejects.toThrow(/must answer tone/);
  await expect(ops.aheadCall(w.id, question, { name: "answer_question", args: { fields: { tone: "rude" } } })).rejects.toThrow(ops.OpsError);

  const model: LlmAsk = async (_c, _s, _m, tools) => tools.some((t) => t.name === "answer_question")
    ? reply("answer_question", { say: "You always said informal.", fields: { tone: "informal" } })
    : reply("move_task", { say: "It can publish and show you afterwards.", next: "Publish it and send the founder the link.", due: new Date(Date.now() + day).toISOString().slice(0, 10) });
  expect(await aheadRun(w.id, { ask: model })).toBe(2);
  const { hints } = (await ops.aheadView(w.id))!;
  const drafted = hints.find((h) => h.about.key === q.id)!;
  expect(drafted.change).toMatchObject({ name: "answer_question", add: "Tone: informal" });
  expect((await ops.itemGet(w.id, q.id))!.status).toBe("open");
  await expect(aheadExecute(ai, drafted.id)).rejects.toThrow(/Only the human/);
  expect(await aheadExecute(human, drafted.id)).toMatchObject({ ok: true });
  expect(await ops.itemGet(w.id, q.id)).toMatchObject({ status: "done", answers: { tone: "informal" } });
  expect((await ops.journalQuery(w.id, { type: "inbox.request.done", limit: 1 }))[0]).toMatchObject({ actor: "human:Founder", details: expect.objectContaining({ because: `advisor:${drafted.id}` }) });
  await aheadExecute(human, hints.find((h) => h.about.key === task.id)!.id);
  expect(await ops.taskGet(w.id, task.id)).toMatchObject({ waitingFor: "us", next: "Publish it and send the founder the link." });
  expect(await ops.founderTasks(w.id)).toEqual([]);
}));

test("Thinking ahead by itself: only what can be taken back and was said yes to often enough, a few a day, and a taking back makes it ask again", () => keyed(async () => {
  const { w, human, ai } = await company("u-ahead-auto");
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  const h = schema.advisorHints;
  const date = (days: number) => new Date(Date.now() + days * day).toISOString().slice(0, 10);
  const give = async (title: string) => { const x = await ops.taskGive(ai, { title }); await db.update(schema.items).set({ due: date(-5), next: "Old step" }).where(eq(schema.items.id, x.id)); return x.id; };
  const move: LlmAsk = async () => reply("move_task", { say: "It needs a first draft.", next: "Write the  first draft.", due: date(2) });
  const past = (name: string, status: "done" | "declined", look = "task_stuck", n = 1) => db.insert(h).values(Array.from({ length: n }, () => ({ workspaceId: w.id, key: `past:${Math.random()}`, look, title: "Past", finding: { key: "x", kind: look }, status, call: { name, args: {} }, createdAt: new Date(Date.now() - 9 * day), decidedAt: new Date(Date.now() - 9 * day), closedAt: new Date(Date.now() - 8 * day) })));
  const trust = async (name: string) => (await ops.aheadTrust(w.id)).find((x) => x.name === name)!;

  await expect(ops.advisorAheadSet(ai, "auto")).rejects.toThrow(/Only the human/);
  await ops.advisorAheadSet(human, "auto");
  // Not trusted yet: it proposes, as before.
  const first = await give("First");
  await past("move_task", "done", "task_stuck", 3);
  await past("move_task", "done", "task_waiting", 5);
  expect(await trust("move_task")).toMatchObject({ yes: 3, of: 3, may: false });
  await aheadRun(w.id, { ask: move });
  expect((await ops.aheadView(w.id))!).toMatchObject({ ready: 1, own: [] });
  const [asked] = (await ops.aheadView(w.id))!.hints;
  await aheadExecute(human, asked.id);
  await past("move_task", "declined");
  expect(await trust("move_task")).toMatchObject({ yes: 4, of: 5, may: true });

  // Trusted: it does it itself, says so, and it can be taken back, once, by the human alone.
  const second = await give("Second");
  await aheadRun(w.id, { ask: move });
  expect(await ops.taskGet(w.id, second)).toMatchObject({ next: "Write the first draft.", due: date(2) });
  let view = (await ops.aheadView(w.id))!;
  expect(view.own).toEqual([expect.objectContaining({ title: "Second", auto: true, undo: true, state: "done" })]);
  expect((await ops.journalQuery(w.id, { type: "advisor.self", limit: 1 }))[0]).toMatchObject({ actor: "advisor" });
  expect(await trust("move_task")).toMatchObject({ of: 5 });
  await expect(ops.aheadUndo(ai, view.own[0].id)).rejects.toThrow(/Only the human/);
  await ops.aheadUndo(human, view.own[0].id);
  expect(await ops.taskGet(w.id, second)).toMatchObject({ next: "Old step", due: date(-5) });
  await expect(ops.aheadUndo(human, view.own[0].id)).rejects.toThrow(/no longer be taken back/);
  expect((await ops.aheadView(w.id))!.own).toEqual([]);
  expect(await ops.aheadCounts(w.id)).toMatchObject({ ran: 9, self: 1, undone: 1 });
  // It asks again for that kind, and does not propose the same thing for the same task again.
  expect(await trust("move_task")).toMatchObject({ of: 0, may: false });
  expect(await aheadRun(w.id, { ask: never })).toBe(0);

  // One the human ran can be taken back too, but not once someone moved it on.
  await ops.taskNote(ai, first, { note: "Went on.", next: "Another step" });
  await expect(ops.aheadUndo(human, asked.id)).rejects.toThrow(/Nothing was touched/);
  expect(await ops.taskGet(w.id, first)).toMatchObject({ next: "Another step" });

  // No more than a few a day; the rest waits for the human. Never what cannot be taken back.
  await db.delete(h).where(eq(h.workspaceId, w.id));
  await past("move_task", "done", "task_stuck", 5);
  await past("close_task", "done", "task_stuck", 5);
  await db.update(schema.items).set({ status: "done" }).where(eq(schema.items.workspaceId, w.id));
  for (let n = 0; n <= ops.AHEAD.autoPerDay; n++) await give(`Many ${n}`);
  await aheadRun(w.id, { ask: move });
  view = (await ops.aheadView(w.id))!;
  expect([view.own.length, view.ready]).toEqual([ops.AHEAD.autoPerDay, 1]);
  await db.delete(h).where(eq(h.workspaceId, w.id));
  await past("close_task", "done", "task_stuck", 5);
  await db.update(schema.items).set({ status: "done" }).where(eq(schema.items.workspaceId, w.id));
  const kept = await give("Kept");
  await aheadRun(w.id, { ask: async () => reply("close_task", { say: "A double.", why: "A double." }) });
  expect((await ops.taskGet(w.id, kept)).state).toBe("working");
  expect((await ops.aheadView(w.id))!).toMatchObject({ ready: 1, own: [] });
}));

test("Thinking ahead by itself: a skill and a routine get back exactly what was there, with what others wrote since", () => keyed(async () => {
  const { w, human, ai } = await company("u-ahead-undo");
  const { getDb, schema } = await import("@/db");
  const db = await getDb();
  const h = schema.advisorHints;
  await ops.advisorAheadSet(human, "auto");
  await db.insert(h).values(["change_skill", "add_to_routine", "pause_routine"].flatMap((name) => Array.from({ length: 5 }, () => ({ workspaceId: w.id, key: `past:${Math.random()}`, look: "x", title: "Past", finding: { key: "x", kind: "kpi_quiet", kpi: "x" }, status: "done" as const, call: { name, args: {} }, createdAt: new Date(Date.now() - 9 * day), decidedAt: new Date(Date.now() - 9 * day), closedAt: new Date() }))));
  await ops.kpiUpsert(ai, { key: "echte_accounts", name: "Real accounts" });
  await ops.kpiRecord(ai, "echte_accounts", 17, new Date(Date.now() - 5 * day));
  await ops.skillSave(ai, { key: "c_cockpit", name: "Cockpit", summary: "Keep the numbers.", body: "1. Count.\n2. Report.", kpis: ["other"] });
  const failing = async (title: string) => {
    const p = await ops.scheduleSave(ai, { title, instructions: "Post a picture.", recurrence: { freq: "daily", time: "00:01" } });
    for (const n of [1, 2, 3]) await db.insert(schema.scheduleRuns).values({ workspaceId: w.id, scheduleId: p.id, dueAt: new Date(Date.now() - n * day), status: "failed", summary: title, actor: ai.actor, journalFrom: 0 });
    return p.id;
  };
  const paused = await failing("Pause me"), added = await failing("Add to me, ask max@example.com");
  await aheadRun(w.id, { ask: async (_c, _s, m) => {
    const text = (m[0] as { text: string }).text;
    // The problem itself is masked too, not only what hangs on it.
    if (text.includes("max@example.com")) throw new Error("An address reached the model.");
    if (text.includes("routine_failing")) return text.includes(paused) && text.includes("The routine:\n- \"Pause me\"") ? reply("pause_routine", { say: "x", id: paused }) : reply("add_to_routine", { say: "x", id: added, text: "Then stop." });
    return reply("change_skill", { say: "x", key: "c_cockpit", find: "2. Report.", with: "2. Report $& all.", append: "3. Give echte_accounts.", measures: ["echte_accounts"] });
  } });
  const plan = async (id: string) => (await ops.scheduleList(w.id)).find((p) => p.id === id)!;
  expect(await ops.skillGet(w.id, "c_cockpit")).toMatchObject({ kpis: ["other", "echte_accounts"], body: "1. Count.\n2. Report $& all.\n\n3. Give echte_accounts." });
  expect((await plan(paused)).active).toBe(false);
  expect((await plan(added)).instructions).toBe("Post a picture.\n\nThen stop.");
  await ops.skillEdit(ai, { key: "c_cockpit", append: "4. Mine." });
  const { own } = (await ops.aheadView(w.id))!;
  expect(own).toHaveLength(3);
  for (const o of own) await ops.aheadUndo(human, o.id);
  expect(await ops.skillGet(w.id, "c_cockpit")).toMatchObject({ kpis: ["other"], body: "1. Count.\n2. Report.\n\n4. Mine." });
  expect((await plan(paused)).active).toBe(true);
  expect((await plan(added)).instructions).toBe("Post a picture.");
  expect((await ops.aheadTrust(w.id)).every((x) => !x.may)).toBe(true);
}));
