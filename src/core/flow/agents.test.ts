import { expect, test, vi } from "vitest";
import { mcpClient, serveMcp } from "../mcp";
import * as ops from "../ops";
import "./setup";

test("An AI proposes its own nudge address: the founder's yes sets it, the secret never shows on the desk or in the journal", async () => {
  const { nudgeWire } = await import("../nudge");
  const w = await ops.ensureWorkspace({ id: "u-nudge-propose", email: "nudge-propose@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok Bot")))!;
  const other = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Claude")))!;
  const real = nudgeWire.post;
  nudgeWire.post = async () => ({ status: 202, json: {} });
  try {
    // Only an AI proposes, for its own access, and only a public https address.
    await expect(ops.agentNudgePropose(human, "https://hooks.example.com/grok")).rejects.toThrow(/Only an AI/);
    await expect(ops.agentNudgePropose(bot, "http://hooks.example.com/grok")).rejects.toThrow(/cannot be nudged/);
    const secret = "whsec_c2VjcmV0LW9mLXRoZS1yb3V0aW5lLTEyMzQ1";
    const { client, close } = await mcpClient(bot);
    const res = (await client.callTool({ name: "timetable_wake", arguments: { url: "https://hooks.example.com/grok", secret, where: "Grok", name: "Vanmigo" } })) as { isError?: boolean; content: { text: string }[] };
    await close();
    expect(res.isError).toBeFalsy();
    const proposed = (JSON.parse(res.content[0].text) as { webhook: { id: string; url: string; signed: boolean } }).webhook;
    expect(proposed).toMatchObject({ url: "https://hooks.example.com/grok", signed: true });
    // Nothing is set before the yes, and the secret is neither on the desk item nor in the journal.
    expect((await ops.listAgentTokens(w.id)).find((t) => t.id === bot.accessId)).toMatchObject({ nudgeUrl: null });
    const desk = await ops.itemList(w.id, "to_human", "open");
    expect(JSON.stringify(desk)).not.toContain("c2VjcmV0");
    const [entry] = await ops.journalQuery(w.id, { type: "access.nudge_proposed", limit: 1 });
    expect(entry.details).toMatchObject({ url: "https://hooks.example.com/grok", signed: true, tokenId: bot.accessId });
    expect(JSON.stringify(entry.details)).not.toContain("c2VjcmV0");
    // The AI cannot say yes to itself; the founder does, and the address and secret are set on that access alone.
    await expect(ops.itemResolve(bot, proposed.id, "done", "")).rejects.toThrow(/Only the human/);
    await ops.itemResolve(human, proposed.id, "done", "");
    const tokens = await ops.listAgentTokens(w.id);
    expect(tokens.find((t) => t.id === bot.accessId)).toMatchObject({ nudgeUrl: "https://hooks.example.com/grok", nudgeSigned: true });
    expect(tokens.find((t) => t.id === other.accessId)).toMatchObject({ nudgeUrl: null });
    const [set] = await ops.journalQuery(w.id, { type: "access.nudge_set", limit: 1 });
    expect(set.details).toMatchObject({ url: "https://hooks.example.com/grok", signed: true });
    // The yes knocks there once at once as a test, so whether the AI is reached shows right away.
    const [knock] = await ops.journalQuery(w.id, { type: "agent.nudged", limit: 1 });
    expect(knock.details).toMatchObject({ event: "test", tokenId: bot.accessId, bot: "Vanmigo" });
    // Named as the bot it wakes, with the AI it lives in as the place, never by the AI alone.
    expect(knock.summary).toMatch(/^"Vanmigo" \(in .+\) nudged$/);
    expect(set.summary).toContain('"Vanmigo" (in ');
    // A declined proposal changes nothing and drops the secret it carried.
    const again = await ops.agentNudgePropose(other, "https://hooks.example.com/claude", "token-of-the-routine");
    await ops.itemResolve(human, again.id, "declined", "not now");
    expect((await ops.listAgentTokens(w.id)).find((t) => t.id === other.accessId)).toMatchObject({ nudgeUrl: null, nudgeSigned: false });
    // The one way to say how it is woken: a webhook through timetable_wake, no interval; neither is refused.
    {
      const { client: c2, close: close2 } = await mcpClient(other);
      const viaWake = JSON.parse(((await c2.callTool({ name: "timetable_wake", arguments: { url: "https://hooks.example.com/claude-wake", secret: "token-2", where: "Claude, routine Office" } })) as { content: { text: string }[] }).content[0].text);
      expect(viaWake.webhook).toMatchObject({ url: "https://hooks.example.com/claude-wake", signed: true });
      await ops.itemResolve(human, viaWake.webhook.id, "declined", "not now");
      // The AI often cannot read its own app's secret: it says where the founder finds it, and the desk names the bot it wakes
      // and the platform's defaults that come with the yes.
      const unread = JSON.parse(((await c2.callTool({ name: "timetable_wake", arguments: { url: "https://hooks.example.com/claude-wake", secretFrom: "Grok › Tasks › Sparingpartner › Trigger", where: "Grok", name: "Sparingpartner" } })) as { content: { text: string }[] }).content[0].text);
      expect(unread.webhook).toMatchObject({ signed: false, title: expect.stringContaining("Sparingpartner"), next: expect.stringContaining("Grok › Tasks › Sparingpartner › Trigger") });
      const card = (await ops.itemList(w.id, "to_human", "open")).find((i) => i.id === unread.webhook.id)!;
      expect(card.body).toContain("Grok › Tasks › Sparingpartner › Trigger");
      expect(card.body).toMatch(/usual settings for knocking/);
      viaWake.webhook = unread.webhook;
      const none = (await c2.callTool({ name: "timetable_wake", arguments: { where: "Claude" } })) as { isError?: boolean; content: { text: string }[] };
      expect(none.isError).toBe(true);
      expect(none.content[0].text).toMatch(/url for a webhook/);
      await close2();
      await ops.itemResolve(human, viaWake.webhook.id, "declined", "not now");
    }
    // Proposed without its secret: the AI is told so, and the founder pastes it with the yes; it is never in the journal.
    await expect(ops.agentNudgePropose(other, "https://hooks.example.com/claude")).rejects.toThrow(/secretFrom/);
    const bare = await ops.agentNudgePropose(other, "https://hooks.example.com/claude", undefined, { noSecret: true });
    expect(bare).toMatchObject({ signed: false, next: expect.stringMatching(/No secret came with it/) });
    await ops.itemResolve(human, bare.id, "done", "", undefined, { nudgeSecret: "pasted-by-the-founder" });
    expect((await ops.listAgentTokens(w.id)).find((t) => t.id === other.accessId)).toMatchObject({ nudgeUrl: "https://hooks.example.com/claude", nudgeSigned: true });
    expect(JSON.stringify(await ops.journalQuery(w.id, { refs: [{ kind: "access", key: other.accessId! }], limit: 20 }))).not.toContain("pasted-by-the-founder");
    // The rules that came with the first address are the platform's, not the founder's own choice.
    const [ruleEntry] = await ops.journalQuery(w.id, { type: "rule.saved", refs: [{ kind: "rule", key: "nudge_retries" }], limit: 1 });
    expect(ruleEntry.actor).toBe("system");
  } finally {
    nudgeWire.post = real;
  }
});
test("Nudging an AI that is always on: an address the founder sets, a nudge when they write or answer, check-ins and reminders", async () => {
  const { nudgeWire } = await import("../nudge");
  const { createHmac, randomBytes } = await import("node:crypto");
  const w = await ops.ensureWorkspace({ id: "u-nudge", email: "nudge@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok Bot")))!;
  const posts: { url: string; headers: Record<string, string>; body: { event: string; item: { id: string } | null; text: string } }[] = [];
  const real = nudgeWire.post;
  nudgeWire.post = async (url, headers, body) => ((posts.push({ url, headers, body: body as never }), { status: 202, json: {} }));
  try {
    // Only the founder sets the address, and only a public https one.
    await expect(ops.agentNudgeSet(bot, bot.accessId!, "https://hooks.example.com/grok")).rejects.toThrow(/founder/);
    await expect(ops.agentNudgeSet(human, bot.accessId!, "http://hooks.example.com/grok")).rejects.toThrow(/cannot be nudged/);
    const secret = "whsec_" + randomBytes(24).toString("base64");
    await ops.agentNudgeSet(human, bot.accessId!, "https://hooks.example.com/grok", secret);
    const [set] = await ops.journalQuery(w.id, { type: "access.nudge_set", limit: 1 });
    expect(set.details).toMatchObject({ url: "https://hooks.example.com/grok", signed: true, before: { url: null } });
    expect(JSON.stringify(set.details)).not.toContain(secret.slice(6));
    expect((await ops.listAgentTokens(w.id)).find((t) => t.id === bot.accessId)).toMatchObject({ nudgeUrl: "https://hooks.example.com/grok", nudgeSigned: true });
    expect((await ops.ruleList(w.id)).map((r) => r.key)).toEqual(expect.arrayContaining(["nudge_retries", "nudge_quiet_hours"]));

    // The founder writes: the AI is nudged with the item, signed the way Standard Webhooks are.
    const task = await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "How are the ads doing?" });
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toMatchObject({ event: "desk.message", item: { id: task.id } });
    expect(posts[0].body.text).toContain("desk_list");
    const { "webhook-id": hookId, "webhook-timestamp": stamp, "webhook-signature": signature } = posts[0].headers;
    expect(signature).toBe("v1," + createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`${hookId}.${stamp}.${JSON.stringify(posts[0].body)}`).digest("base64"));
    // A second message right after is the same nudge, noted against its item.
    const second = await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "And the newsletter?" });
    expect(posts).toHaveLength(1);
    expect((await ops.journalQuery(w.id, { type: "agent.nudged", refs: [{ kind: "item", key: second.id }], limit: 1 }))[0].details).toMatchObject({ coalesced: true });
    await ops.itemResolve(bot, second.id, "done", "Sent on Tuesday.");

    // The founder tries the address; an AI's question answered by the founder nudges the AI that asked.
    expect(await ops.agentNudgeTest(human, bot.accessId!)).toEqual({ ok: true, error: undefined });
    const question = await ops.itemCreate(bot, { direction: "to_human", kind: "request", title: "Which budget for ads?" });
    await ops.itemResolve(human, question.id, "done", "200 a month");
    expect(posts.at(-1)!.body).toMatchObject({ event: "desk.answer", item: { id: question.id } });

    // A check-in: asked once, answered in its fixed shape, kept, and what the AI needs goes to the founder.
    await expect(ops.checkinAsk(bot, bot.accessId!)).rejects.toThrow(/founder/);
    const checkin = await ops.checkinAsk(human, bot.accessId!);
    expect((await ops.checkinAsk(human, bot.accessId!)).id).toBe(checkin.id);
    expect(posts.at(-1)!.body).toMatchObject({ event: "checkin", item: { id: checkin.id } });
    const client = (await mcpClient(bot)).client;
    const answer = async (args: Record<string, unknown>) => (await client.callTool({ name: "desk_checkin", arguments: args })) as { isError?: boolean; content: { text: string }[] };
    expect((await answer({ id: task.id, state: "running", summary: "All fine here." })).isError).toBe(true);
    const ok = await answer({ id: checkin.id, state: "stuck", summary: "Three of five ads live.", next: "The other two tomorrow", needs_you: "Approve the budget for ad four" });
    expect(JSON.parse(ok.content[0].text)).toEqual({ ack: "Understood, noted.", state: "stuck" });
    expect((await ops.itemGet(w.id, checkin.id))?.status).toBe("done");
    expect((await ops.checkinLatest(w.id)).get(bot.accessId!)).toMatchObject({ state: "stuck", summary: "Three of five ads live.", next: "The other two tomorrow" });
    expect((await ops.itemList(w.id, "to_human", "open")).map((i) => i.title)).toContain("Grok Bot needs you: Approve the budget for ad four");
    expect((await answer({ id: checkin.id, state: "done", summary: "Done after all." })).isError).toBe(true);

    // Not answered: nudged again after the rule's minutes, at most its number of times, then the founder hears of it once.
    const sent = posts.length;
    const at = (minutes: number) => new Date(Date.now() + minutes * 60_000);
    expect(await ops.nudgeDue(w.id, at(5))).toMatchObject({ reminded: 0, told: 0 });
    expect(await ops.nudgeDue(w.id, at(16))).toMatchObject({ reminded: 1, told: 0 });
    expect(posts.at(-1)!.body).toMatchObject({ event: "reminder", item: { id: task.id } });
    expect(await ops.nudgeDue(w.id, at(32))).toMatchObject({ reminded: 1, told: 0 });
    expect(await ops.nudgeDue(w.id, at(48))).toMatchObject({ reminded: 0, told: 1 });
    expect(await ops.nudgeDue(w.id, at(64))).toMatchObject({ reminded: 0, told: 0 });
    expect(posts.length).toBe(sent + 2);
    expect((await ops.itemList(w.id, "to_human", "open")).some((i) => i.title.startsWith("Grok Bot has not answered for"))).toBe(true);

    // Silence with open work: a check-in, outside the quiet hours and the weekend.
    expect(ops.nudgeQuiet(new Date("2026-12-07T10:00:00Z"), "Europe/Berlin", [20, 8])).toBe(false);
    expect(ops.nudgeQuiet(new Date("2026-12-07T21:30:00Z"), "Europe/Berlin", [20, 8])).toBe(true);
    expect(ops.nudgeQuiet(new Date("2026-12-05T10:00:00Z"), "Europe/Berlin", [20, 8])).toBe(true);
    // A Monday a day or more ahead: started on a Monday after ten, the same day's ten o'clock would lie in the past.
    const monday = new Date(Date.now() + 24 * 3600_000);
    while (monday.getUTCDay() !== 1) monday.setUTCDate(monday.getUTCDate() + 1);
    monday.setUTCHours(10, 0, 0, 0);
    expect((await ops.nudgeDue(w.id, monday)).asked).toBe(1);
    expect(posts.at(-1)!.body.event).toBe("checkin");
    expect((await ops.nudgeDue(w.id, monday)).asked).toBe(0);
    expect(await ops.nudgeWorkspaces()).toContain(w.id);

    // Taking the address away ends nudging.
    await ops.agentNudgeSet(human, bot.accessId!, "");
    expect((await ops.journalQuery(w.id, { type: "access.nudge_set", limit: 1 }))[0].summary).toBe('Nudge address for "Grok Bot" removed');
    const before = posts.length;
    await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Still there?" });
    expect(posts.length).toBe(before);
  } finally {
    nudgeWire.post = real;
  }
});
test("Switching the AI the co-founder thinks with: one primary, the others stand by, the new one is told what to take over", async () => {
  const w = await ops.ensureWorkspace({ id: "u-switch", name: "Umschalten" }, "de");
  const human = { workspaceId: w.id, actor: "human:Gründer", locale: "de" as const };
  await ops.setupOperations(human);
  // Without a plan nothing is said; once there is one, the note is asked for until it exists.
  expect((await ops.briefing(w.id)).handoverNote).toBeUndefined();
  await ops.setMandate(human, "Wir rösten Kaffee.");
  expect((await ops.briefing(w.id)).handoverNote).toMatchObject({ add: expect.stringContaining("knowledge_add handoff") });
  await ops.docAddTemplates(human, ["handoff"]);
  const grokCtx = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const claudeCtx = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Claude")))!;
  const reader = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Leser", "read")))!;
  // Before anyone chooses, every access is the co-founder and nobody stands by; the handover note comes with every briefing.
  const before = await ops.briefing(w.id, undefined, grokCtx.accessId);
  expect(before.standBy).toBeUndefined();
  expect(before.handoverNote).toMatchObject({ keep: ops.HANDOFF_KEEP });
  // Grok was woken by a routine of its own, and a timetable entry ran there as a routine.
  await ops.wakeReport(grokCtx, { everyMinutes: 30, where: "Grok, Aufgabe Weckruf" });
  const entry = await ops.scheduleSave(grokCtx, { title: "Morgenbericht", instructions: "Berichte.", recurrence: { freq: "daily", time: "06:00" }, runsIn: "Grok, Aufgabe Morgenbericht" });
  // Only the founder switches, and only to an access that may be the co-founder.
  await expect(ops.cofounderSwitch(grokCtx, claudeCtx.accessId!)).rejects.toThrow(/founder/);
  await expect(ops.cofounderSwitch(human, reader.accessId!)).rejects.toThrow(/cannot be the co-founder/);
  await ops.cofounderSwitch(human, grokCtx.accessId!);
  await ops.cofounderSwitch(human, claudeCtx.accessId!);
  await ops.cofounderSwitch(human, claudeCtx.accessId!); // twice is one switch
  const switched = await ops.journalQuery(w.id, { type: "cofounder.switched", limit: 5 });
  expect(switched).toHaveLength(2);
  expect(switched[0].details).toMatchObject({ name: "Claude", before: { name: "Grok" } });
  expect(switched[0].summary).toContain("Claude");
  // Grok stands by; Claude is primary and is told what to take over.
  const grok = await ops.briefing(w.id, undefined, grokCtx.accessId);
  expect(grok.standBy).toBe(ops.STAND_BY);
  expect(grok.cofounderThinksWith).toMatchObject({ name: "Claude", you: "stand-by" });
  const claude = await ops.briefing(w.id, undefined, claudeCtx.accessId);
  expect(claude.standBy).toBeUndefined();
  expect(claude.cofounderThinksWith).toMatchObject({ you: "primary" });
  const steps = claude.takeOver!.steps.map((st) => st.do).join(" ");
  expect(steps).toMatch(/timetable_wake/);
  expect(claude.takeOver!.steps.find((st) => "routines" in st)).toMatchObject({ routines: [{ scheduleId: entry.id, ranIn: "Grok, Aufgabe Morgenbericht" }] });
  // Once Claude reports its own wake-up and runs the routine itself, nothing is left to take over.
  await ops.wakeReport(claudeCtx, { everyMinutes: 30, where: "Claude, Routine Weckruf" });
  await ops.scheduleSave(claudeCtx, { id: entry.id, title: "Morgenbericht", instructions: "Berichte.", recurrence: { freq: "daily", time: "06:00" }, runsIn: "Claude, Routine Morgenbericht" });
  expect((await ops.briefing(w.id, undefined, claudeCtx.accessId)).takeOver).toBeUndefined();
  expect((await ops.cofounderPresence(w.id)).primary).toBe("Claude");
  // When the founder writes to the co-founder, only the chosen AI is woken, never the one standing by.
  const { nudgeWire } = await import("../nudge");
  const real = nudgeWire.post;
  const posted: string[] = [];
  nudgeWire.post = async (url) => ((posted.push(url), { status: 202, json: {} }));
  try {
    await ops.agentNudgeSet(human, grokCtx.accessId!, "https://hooks.example.com/grok");
    await ops.agentNudgeSet(human, claudeCtx.accessId!, "https://hooks.example.com/claude");
    await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Wie läuft die Woche?" });
    expect(posted).toEqual(["https://hooks.example.com/claude"]);
  } finally {
    nudgeWire.post = real;
  }
  // A revoked primary is no primary; the founder can also let every AI work again.
  await ops.cofounderSwitch(human, null);
  expect(await ops.cofounderPrimary(w.id)).toBeNull();
  await ops.cofounderSwitch(human, grokCtx.accessId!);
  await ops.revokeAgentToken(human, grokCtx.accessId!);
  expect(await ops.cofounderPrimary(w.id)).toBeNull();
  expect((await ops.briefing(w.id, undefined, claudeCtx.accessId)).standBy).toBeUndefined();
});
test("One door to report work: work_report spreads a report over timetable, task, contacts and lessons; missed routines and stale tasks show", async () => {
  const w = await ops.ensureWorkspace({ id: "u-work-report", email: "work@report.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Founder", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };
  const { client, close } = await mcpClient(agentCtx);
  const callAs = async (name: string, args: Record<string, unknown>) => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return res.isError ? { error: res.content[0].text } : JSON.parse(res.content[0].text);
  };
  // The duty stands in the server's instructions, not only in a tool's description.
  expect(client.getInstructions()).toContain("THE ONE DUTY");
  expect(client.getInstructions()).toContain("work_report");

  // A routine due every day three hours ago, registered here three days ago: its last runs are missed.
  const berlin = (at: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  const plan = await ops.scheduleSave(agentCtx, { title: "Morning report", recurrence: { freq: "daily", time: berlin(new Date(Date.now() - 3 * 3600_000)) }, runsIn: "Grok, task Morning report" });
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  await (await getDb()).update(schema.schedules).set({ createdAt: new Date(Date.now() - 3 * 86400_000) }).where(eq(schema.schedules.id, plan.id));
  const missed = (await ops.routinesMissed(w.id)).find((m) => m.scheduleId === plan.id)!;
  expect(missed.missed).toBe(2);
  // Two in a row since nothing came: the founder sees one quiet line, never a card to close; and nothing waits on them.
  expect(missed.inARow).toBe(2);
  // Silent only where an AI came that could have run it; with none, it waits for an AI (`routineCarriers`).
  expect((await ops.routinesSilent(w.id)).count).toBe(0);
  const came = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  await (await getDb()).update(schema.agentTokens).set({ lastUsedAt: new Date() }).where(eq(schema.agentTokens.id, came.accessId!));
  expect(await ops.routinesSilent(w.id)).toMatchObject({ count: 1, titles: ["Morning report"] });
  expect(await ops.founderWaiting(w.id)).toMatchObject({ count: 0 });
  // The AI that owes it is told: its short check says there is something to fetch.
  const grokAccess = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok check")))!;
  expect(await ops.wakeCheck(grokAccess)).toMatchObject({ anything: true, waiting: { missedRuns: 1 } });
  expect(Date.now() - missed.dueAt.getTime()).toBeGreaterThan(ops.HEARTBEAT.graceMinutes * 60_000);
  const b0 = (await ops.briefing(w.id)) as { workReport: string; missedRoutines?: { routines: { routine_id: string }[] } };
  expect(b0.workReport).toBe(ops.WORK_REPORT_RULE);
  expect(b0.missedRoutines?.routines.map((r) => r.routine_id)).toContain(plan.id);

  // A task of its own, due tomorrow, nobody noted for two days: stale.
  const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
  const task = await ops.taskGive(agentCtx, { title: "Answer the forum thread", body: "Install question.", due: tomorrow });
  await (await getDb()).update(schema.items).set({ createdAt: new Date(Date.now() - 2 * 86400_000) }).where(eq(schema.items.id, task.id));
  expect((await ops.tasksStale(w.id)).map((t) => t.id)).toContain(task.id);

  // Only who and what are refused; a detail that does not fit never loses the report, it comes back as a note.
  expect((await callAs("work_report", { agent: "Grok", done: "short" })).error).toBeTruthy();
  expect((await callAs("work_report", { agent: " ", done: "Answered the thread." })).error).toMatch(/agent/);
  expect(await ops.journalQuery(w.id, { type: "work.reported" })).toHaveLength(0);
  const lenient = await callAs("work_report", {
    agent: "Grok", task_id: "00000000-0000-0000-0000-000000000000", done: "Answered the thread and noted the sender.",
    contacts: [{ name: "Max Beispiel", phone: "0171 234" }, { email: "nameless@x.example" }], kpis: { no_such_kpi: 3 }, links: ["not a link"], figures: { sent: "4", odd: "many" },
  });
  expect(lenient.error).toBeUndefined();
  expect(lenient.task).toBeUndefined();
  expect(lenient.contacts).toEqual([expect.objectContaining({ name: "Max Beispiel", made: true })]);
  expect(lenient.notes.join(" ")).toMatch(/Task .* not found/);
  expect(lenient.notes.join(" ")).toMatch(/phone is not valid/);
  expect(lenient.notes.join(" ")).toMatch(/no_such_kpi/);
  expect(lenient.notes.join(" ")).toMatch(/link/);
  expect(lenient.notes.join(" ")).toMatch(/odd/);
  // The notes name no person: a contact is named by its place in the list.
  expect(lenient.notes.join(" ")).not.toMatch(/Max|0171/);
  const [kept] = await ops.journalQuery(w.id, { type: "work.reported" });
  expect(kept.details).toMatchObject({ figures: { sent: 4 }, notes: expect.arrayContaining([expect.stringMatching(/not found/)]) });
  // A report without routine_id while runs of the same agent wait for one: the answer names them, so it corrects itself;
  // the journal keeps the report as it came.
  expect(lenient.openRuns.map((r: { routineId: string }) => r.routineId)).toContain(plan.id);
  expect(lenient.openRunsDo).toBe(ops.OPEN_RUNS_DO);
  expect(kept.details).not.toHaveProperty("openRuns");

  // One call: the latest run is reported, the task noted, a contact made, a decision kept, a lesson filed.
  const report = await callAs("work_report", {
    agent: "Grok", routine_id: plan.id, task_id: task.id,
    done: "Sent the morning report and answered the forum thread.", result: "14 orders, 2 late; the thread is answered.",
    figures: { orders: 14, late: 2 }, notable: "Two orders late from the same carrier",
    decisions: [{ what: "Refund the late order 1001", approved_by: "the founder" }],
    contacts: [{ name: "Erika Muster", email: "erika@muster.example", relation: "customer" }],
    links: ["https://forum.example/t/42"], next: "See whether the install works for her", learned: "The carrier is late on Mondays.",
  });
  expect(report.error).toBeUndefined();
  expect(report.routine.run).toMatchObject({ status: "done" });
  expect(report.openRuns).toBeUndefined();
  expect(report.task).toEqual({ id: task.id, noted: true });
  expect(report.contacts).toEqual([expect.objectContaining({ name: "Erika Muster", made: true })]);
  expect(report.lessons.id).toBeTruthy();
  const run = await ops.runGet(w.id, report.routine.run.id);
  expect(run.run).toMatchObject({ status: "done", notable: "Two orders late from the same carrier", figures: { orders: 14, late: 2 } });
  const noted = await ops.taskGet(w.id, task.id);
  expect(noted).toMatchObject({ next: "See whether the install works for her" });
  expect((await ops.tasksStale(w.id)).map((t) => t.id)).not.toContain(task.id);
  expect((await ops.docGet(w.id, report.lessons.id)).body).toContain("The carrier is late on Mondays.");
  const [entry] = await ops.journalQuery(w.id, { type: "work.reported", refs: [{ kind: "schedule", key: plan.id }] });
  expect(entry.details).toMatchObject({ agent: "Grok", done: "Sent the morning report and answered the forum thread.", decisions: [{ what: "Refund the late order 1001", approvedBy: "the founder" }], links: ["https://forum.example/t/42"] });
  expect(entry.refs).toEqual(expect.arrayContaining([{ kind: "schedule", key: plan.id }, { kind: "item", key: task.id }, { kind: "contact", key: report.contacts[0].key }]));
  // The summary names no person.
  expect(entry.summary).not.toContain("Erika");
  // A contact already known by its email is linked, not made twice.
  const again = await callAs("work_report", { agent: "Grok", done: "Wrote to Erika about the refund.", contacts: [{ name: "Erika M.", email: "ERIKA@muster.example" }] });
  expect(again.contacts).toEqual([{ key: report.contacts[0].key, name: "Erika M.", made: false }]);

  // The earlier missed time is still missed; reported with its due_at, the routine is clear.
  const left = (await ops.routinesMissed(w.id)).find((m) => m.scheduleId === plan.id)!;
  expect(left.missed).toBe(1);
  // A run came after it, so it is no longer in a row: the founder's line is gone.
  expect(left.inARow).toBe(0);
  expect((await ops.routinesSilent(w.id)).count).toBe(0);
  // The AI explains the one that did not run; nobody closes it on the desk.
  const skipped = await callAs("work_report", { agent: "Grok", routine_id: plan.id, due_at: left.dueAt, status: "skipped", done: "Did not run: the bot was paused that day.", notable: "none" });
  expect(skipped.error).toBeUndefined();
  expect((await ops.routinesMissed(w.id)).find((m) => m.scheduleId === plan.id)).toBeUndefined();
  // Reporting a run already reported keeps the report in the journal and says so.
  const late = await callAs("work_report", { agent: "Grok", routine_id: plan.id, due_at: left.dueAt, done: "It did run after all, late.", notable: "none" });
  expect(late.notes?.[0]).toMatch(/already reported/);

  // A routine's report without notable keeps its run, marked as not answered, and experience counts it.
  const second = await ops.scheduleSave(agentCtx, { title: "Stock check", recurrence: { freq: "daily", time: berlin(new Date(Date.now() - 2 * 3600_000)) }, runsIn: "Grok, task Stock check" });
  const quiet = await callAs("work_report", { agent: "Grok", routine_id: second.id, done: "Checked the stock of all products." });
  expect(quiet.routine.run).toMatchObject({ status: "done" });
  expect(quiet.notes.join(" ")).toMatch(/notable was not answered/);
  const [unanswered] = await ops.journalQuery(w.id, { type: "schedule.done", refs: [{ kind: "schedule", key: second.id }] });
  expect(unanswered.details).toMatchObject({ notable: null, notableAnswered: false });
  expect((await ops.experience(w.id)).runReports.notableUnanswered).toBe(1);
  await expect(ops.runFinish(agentCtx, "x", "done", "Something long enough.", { notable: null })).rejects.toThrow(/notable is required/);

  // While the co-founder puts everything in, only routines that still run in the founder's AI can be missed.
  await ops.simpleStartBegin(human);
  expect((await ops.settlingIn(w.id)).open).toBeGreaterThan(0);
  const own = await ops.scheduleSave(agentCtx, { title: "Own weekly look", recurrence: { freq: "daily", time: berlin(new Date(Date.now() - 3 * 3600_000)) } });
  await (await getDb()).update(schema.schedules).set({ createdAt: new Date(Date.now() - 3 * 86400_000) }).where(eq(schema.schedules.id, own.id));
  expect((await ops.routinesMissed(w.id)).map((m) => m.scheduleId)).not.toContain(own.id);
  expect(ops.SILENT.graceHours * 60).toBe(ops.HEARTBEAT.graceMinutes);

  // The day per agent: Grok reported six times (the skipped run explained included), its routines ran; its own entry is not missed while settling in.
  const day = await ops.workDay(w.id);
  expect(day.totals.reports).toBe(6);
  expect(day.totals.missed).toBe(0);
  expect(day.agents.find((a) => a.reports > 0)).toMatchObject({ reports: 6 });
  const today = await callAs("work_today", {});
  expect(today.totals.reports).toBe(6);
  await close();
});
test("Bots outside the team: a bot's name is kept on its chats and reports, shown on the co-founder's desk, and it joins the team only by the founder's yes", async () => {
  // The journal never goes back in time, so the company begins on the day before.
  const start = Date.now();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(start - 86400_000);
  const w = await ops.ensureWorkspace({ id: "u-bot-outside", email: "bot@outside.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Founder", locale: "en" as const };
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  try {
    // A bot that is no member keeps its name as who answered; the thread's title is kept, an id is not shown as one.
    const filed = await ops.chatLog(grok, { member: "Trip planner", thread: "Packing list for Lisbon", turns: [{ human: "What do I pack for Lisbon?", reply: "Light clothes and a jacket." }] });
    expect(filed.member).toBeUndefined();
    expect(filed.notes?.join(" ")).toMatch(/filed under that name/);
    const [entry] = await ops.journalQuery(w.id, { type: "chat.logged", limit: 1 });
    expect(entry.details).toMatchObject({ agent: "Trip planner", bot: "Trip planner", member: null, title: "Packing list for Lisbon" });
    expect(entry.refs).toContainEqual({ kind: "agent", key: "trip planner" });
    await ops.chatLog(grok, { thread: "conv_8f3a29", turns: [{ human: "Hi" }] });
    expect((await ops.journalQuery(w.id, { type: "chat.logged", limit: 1 }))[0].details).toMatchObject({ title: null });
    // The AI reporting as itself is no bot; a name with its own name in front is the bot behind it.
    await ops.workReport(grok, { agent: "Grok", done: "Sorted the inbox for the week." });
    await ops.workReport(grok, { agent: "Grok · Sales scout", done: "Found five leads in the trade register." });
    await ops.chatLog(grok, { member: "Diary", turns: [{ human: "Note: dentist on Friday." }] });
    expect((await ops.botsOutsideTeam(w.id)).map((b) => [b.name, b.days, b.due])).toEqual(expect.arrayContaining([["Trip planner", 1, false], ["Sales scout", 1, false], ["Diary", 1, false]]));
    expect((await ops.botsOutsideTeam(w.id)).some((b) => b.name === "Grok")).toBe(false);

    vi.setSystemTime(start);
    await ops.chatLog(grok, { member: "Trip planner", thread: "Packing list for Lisbon", turns: [{ human: "And shoes?", reply: "Comfortable ones." }] });
    // Seen on two days: the co-founder is told to ask the founder once.
    const bots = await ops.botsOutsideTeam(w.id);
    expect(bots.find((b) => b.name === "Trip planner")).toMatchObject({ chats: 2, reports: 0, days: 2, due: true });
    const brief = await ops.briefing(w.id, undefined, grok.accessId);
    expect(brief.botsOutsideTeam).toMatchObject({ do: ops.BOTS_OUTSIDE_DO, bots: [expect.objectContaining({ bot: "Trip planner", chats: 2, days: 2 })] });
    expect((await import("../tool-profile")).CORE_TOOLS.has("team_add_propose")).toBe(true);

    // Shown where it already belongs: under Chats and in the conversation of the co-founder's desk, and in "Today".
    const thread = (await ops.chatThreads(w.id)).threads.find((th) => th.title === "Packing list for Lisbon")!;
    expect(thread).toMatchObject({ member: null, bot: "Trip planner", app: "Grok" });
    expect((await ops.memberFeed(w.id, ops.COFOUNDER_KEY)).find((r) => r.type === "chat.logged" && r.bot === "Trip planner")).toBeTruthy();
    expect((await ops.workDay(w.id)).agents.find((a) => a.name === "Trip planner")).toMatchObject({ chats: 1, member: null });

    // The AI cannot make it a member itself; it asks.
    await expect(ops.roleSave(grok, { name: "Trip planner", skillKeys: [] })).rejects.toThrow(/team_add_propose/);
    await expect(ops.teamAddPropose(grok, { bot: "Nobody here", description: "Does nothing for the company." })).rejects.toThrow(/botsOutsideTeam/);
    const ask = await ops.teamAddPropose(grok, { bot: "Trip planner", description: "Plans the founder's business trips." });
    expect(ask).toMatchObject({ kind: "approval", canWait: true, title: 'Take "Trip planner" into the team?' });
    expect(ask.body).toContain("2 conversation(s)");
    await expect(ops.teamAddPropose(grok, { bot: "Trip planner", description: "Plans the founder's business trips." })).rejects.toThrow(/already asked/);
    expect((await ops.botsOutsideTeam(w.id)).find((b) => b.name === "Trip planner")).toMatchObject({ founder: "asked", due: false });
    expect((await ops.journalQuery(w.id, { type: "team.add_proposed" }))).toHaveLength(1);

    // Later: closed for now, asked again after a while; only this question has that answer, and only the founder gives it.
    await expect(ops.itemResolve(grok, ask.id, "declined", "", undefined, { later: true })).rejects.toThrow(/Only the human/);
    await ops.itemResolve(human, ask.id, "declined", "", undefined, { later: true });
    expect((await ops.botsOutsideTeam(w.id)).find((b) => b.name === "Trip planner")).toMatchObject({ founder: "later", due: false });
    await expect(ops.teamAddPropose(grok, { bot: "Trip planner", description: "Plans the founder's business trips." })).rejects.toThrow(/again after/);
    const other = await ops.itemCreate(grok, { direction: "to_human", kind: "approval", title: "Something else" });
    await expect(ops.itemResolve(human, other.id, "declined", "", undefined, { later: true })).rejects.toThrow(/Later is an answer only/);
    expect((await ops.botsOutsideTeam(w.id)).find((b) => b.name === "Trip planner")?.askAgainAfter?.getTime()).toBeGreaterThan(start + (ops.BOT_ASK.laterDays - 1) * 86400_000);

    // No: it does not belong to the company and is not asked about again; its name stays on what it did.
    const diary = await ops.teamAddPropose(grok, { bot: "Diary", description: "Keeps the founder's private notes." });
    await ops.itemResolve(human, diary.id, "declined", "");
    expect((await ops.botsOutsideTeam(w.id)).some((b) => b.name === "Diary")).toBe(false);
    await expect(ops.teamAddPropose(grok, { bot: "Diary", description: "Keeps the founder's private notes." })).rejects.toThrow(/not asked about again/);

    // Yes: a member under the bot's name, and what it did before is its own on its desk.
    const scout = await ops.teamAddPropose(grok, { bot: "Sales scout", description: "Finds new leads for the sales team." });
    await ops.itemResolve(human, scout.id, "done", "");
    const role = (await ops.roleList(w.id)).find((r) => r.name === "Sales scout")!;
    expect(role).toMatchObject({ description: "Finds new leads for the sales team." });
    expect((await ops.memberFeed(w.id, role.key)).find((r) => r.type === "work.reported")).toBeTruthy();
    expect((await ops.memberFeed(w.id, ops.COFOUNDER_KEY)).some((r) => r.type === "work.reported" && r.bot === "Sales scout")).toBe(false);
    expect((await ops.botsOutsideTeam(w.id)).some((b) => b.name === "Sales scout")).toBe(false);
    // From now on its reports are the member's.
    expect((await ops.workReport(grok, { agent: "Sales scout", done: "Called two of the five leads." })).journalId).toBeTruthy();
    expect((await ops.journalQuery(w.id, { type: "work.reported", limit: 1 }))[0].details).toMatchObject({ member: role.key });
  } finally {
    vi.useRealTimers();
  }

  // The move takes in the bots that work for the company; the founder's private helpers are named once and left out.
  const moved = await ops.importBatch(grok, { livesIn: "Grok", type: "bot", items: [{ name: "Support bot", text: "Answers customers." }], leftOut: ["Holiday helper"], totals: { bot: 2 } });
  expect(moved.leftOut).toEqual(["Holiday helper"]);
  expect((await ops.roleList(w.id)).some((r) => r.name === "Support bot")).toBe(true);
  expect((await ops.roleList(w.id)).some((r) => r.name === "Holiday helper")).toBe(false);
  const [left] = await ops.journalQuery(w.id, { type: "import.bots_left_out" });
  expect(left.summary).toBe("Not taken into the team: Holiday helper (bots in Grok that do not work for the company)");
  const bot = (await ops.importStatus(w.id)).places[0].kinds.find((k) => k.kind === "bot")!;
  expect(bot).toMatchObject({ missing: 0, leftOut: ["Holiday helper"] });
  // Named again, it is not journalled twice; leftOut is for bots only.
  await ops.importBatch(grok, { livesIn: "Grok", type: "bot", items: [], leftOut: ["Holiday helper"] });
  expect(await ops.journalQuery(w.id, { type: "import.bots_left_out" })).toHaveLength(1);
  await expect(ops.importBatch(grok, { livesIn: "Grok", type: "routine", items: [], leftOut: ["Holiday helper"] })).rejects.toThrow(/bots only/);
});
test("Chats elsewhere: work_chat files the founder's conversations in an AI's own app; the desk reads them by AI, bot and thread; work with no chat near it is counted", async () => {
  const w = await ops.ensureWorkspace({ id: "u-chat-log", email: "chat@log.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Founder", locale: "en" as const };
  await ops.roleSave(human, { key: "product", name: "Product bot", skillKeys: [] });
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const gpt = (await ops.resolveAgentToken(await ops.createAgentToken(human, "ChatGPT")))!;
  const { client, close } = await mcpClient(grok);
  const callAs = async (name: string, args: Record<string, unknown>) => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return res.isError ? { error: res.content[0].text } : JSON.parse(res.content[0].text);
  };
  // The rule stands in the server's instructions and in every briefing, beside the one on finished work.
  expect(client.getInstructions()).toContain("work_chat");
  expect((await ops.briefing(w.id, undefined, grok.accessId)).chatLog).toBe(ops.CHAT_LOG_RULE);
  expect((await import("../tool-profile")).CORE_TOOLS.has("work_chat")).toBe(true);
  // Documents are read and changed without opening a group; removing one is not in the core.
  const core = (await import("../tool-profile")).CORE_TOOLS;
  expect(["document_list", "document_read", "document_create", "document_edit"].every((n) => core.has(n))).toBe(true);
  expect(core.has("document_remove")).toBe(false);
  // Only a connected AI files chats, and only with what the founder wrote.
  await expect(ops.chatLog(human, { turns: [{ human: "Hello" }] })).rejects.toThrow(/connected AI/);
  expect((await callAs("work_chat", { turns: [{ human: " " }] })).error).toBeTruthy();
  expect(await ops.journalQuery(w.id, { type: "chat.logged" })).toHaveLength(0);

  // One exchange: the founder's words as they were, the answer in short, and what came of it by id.
  const task = await ops.taskGive(grok, { title: "Draft the launch post", body: "For Friday." });
  const first = await callAs("work_chat", {
    thread: "Launch planning", title: "Launch planning",
    turns: [{ human: "Can you draft the launch post for Friday? Keep it short.", reply: "Yes: drafted an outline and made a task for it." }],
    made: [{ kind: "task", key: task.id }, { kind: "project", key: "00000000-0000-0000-0000-000000000000" }, { kind: "spaceship", key: "x" }],
  });
  expect(first.error).toBeUndefined();
  expect(first.turns).toBe(1);
  expect(first.made).toEqual([{ kind: "item", key: task.id }]);
  expect(first.notes.join(" ")).toMatch(/not found/);
  expect(first.notes.join(" ")).toMatch(/spaceship/);
  // The next exchange of the same conversation joins it; an earlier one filed later keeps its own time.
  const earlier = new Date(Date.now() - 3600_000).toISOString();
  await callAs("work_chat", { thread: "Launch planning", turns: [{ human: "What did we decide about the price?", reply: "29 € a month.", at: earlier }] });
  // The key in the index is a digest: it says nothing of what was said; the texts are sealed in the store.
  const [kept] = await ops.journalQuery(w.id, { type: "chat.logged", refs: [{ kind: "item", key: task.id }] });
  const chatKey = kept.refs.find((r) => r.kind === "chat")!.key;
  expect(chatKey).toMatch(/^ch_[0-9a-f]{16}$/);
  expect(kept.summary).toBe("Chat in Grok filed: 1 message from you");
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const [raw] = await (await getDb()).select({ details: schema.journal.details }).from(schema.journal).where(eq(schema.journal.id, kept.id));
  expect(JSON.stringify(raw.details)).not.toContain("launch post for Friday");

  // A bot's chat through the main access is that member's, and stands in its desk's conversation.
  await callAs("work_chat", { member: "Product bot", thread: "Roadmap", turns: [{ human: "Which feature comes next?", reply: "Offline mode." }] });
  const feed = await ops.memberFeed(w.id, "product");
  expect(feed.find((f) => f.type === "chat.logged")).toMatchObject({ kind: "note", text: expect.stringContaining("Which feature comes next?") });

  // The desk reads them per conversation, newest first, with the AI, the member, the turns in order and what came of it.
  const all = await ops.chatThreads(w.id);
  expect(all.total).toBe(2);
  expect(all.apps).toEqual(["Grok"]);
  expect(all.members).toEqual([{ key: "product", name: "Product bot" }]);
  const launch = all.threads.find((th) => th.key === chatKey)!;
  expect(launch).toMatchObject({ app: "Grok", member: null, title: "Launch planning" });
  expect(launch.turns.map((tn) => tn.human)).toEqual(["What did we decide about the price?", "Can you draft the launch post for Friday? Keep it short."]);
  expect(launch.made).toEqual([{ kind: "item", label: "Draft the launch post", href: `/tasks?t=${task.id}#${task.id}` }]);
  expect((await ops.chatThreads(w.id, { member: "product" })).threads.map((th) => th.memberName)).toEqual(["Product bot"]);
  expect((await ops.chatThreads(w.id, { member: "cofounder" })).threads.map((th) => th.key)).toEqual([chatKey]);
  expect((await ops.chatThreads(w.id, { app: "ChatGPT" })).threads).toEqual([]);

  // Work an AI did that nothing the office sees stands behind, with no chat filed near it, is counted, for it and on the desk.
  expect((await ops.chatsUnfiled(w.id)).map((g) => g.access)).not.toContain("Grok");
  await ops.contactSave(gpt, { kind: "person", name: "Jo Beispiel" });
  const gap = (await ops.chatsUnfiled(w.id)).find((g) => g.access === "ChatGPT");
  expect(gap).toMatchObject({ unfiled: 1, lastChat: null });
  expect((await ops.briefing(w.id, undefined, gpt.accessId)).chatsUnfiled).toMatchObject({ entries: 1, do: ops.CHATS_UNFILED_DO });
  expect((await ops.briefing(w.id, undefined, grok.accessId)).chatsUnfiled).toBeUndefined();
  // Filed, the gap closes.
  await ops.chatLog(gpt, { turns: [{ human: "Please add Jo to the contacts.", reply: "Added." }] });
  expect((await ops.chatsUnfiled(w.id)).find((g) => g.access === "ChatGPT")).toBeUndefined();
  expect((await ops.chatThreads(w.id)).apps.sort()).toEqual(["ChatGPT", "Grok"]);
  await close();
});
test("A member whose own AI comes through its own address carries its routines: the co-founder is told and refused", async () => {
  const w = await ops.ensureWorkspace({ id: "u-carried", name: "Vanmigo" }, "en");
  const human = { workspaceId: w.id, actor: "human:Founder", locale: "en" as const };
  await ops.setMandate(human, "We build camper vans.");
  await ops.roleSave(human, { key: "product", name: "Product bot", skillKeys: [] });
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const entry = await ops.scheduleSave(human, { title: "Product check", instructions: "Look at the backlog.", recurrence: { freq: "daily", time: "06:00" }, roleKey: "product" });
  // Created days ago, so a 06:00 lies in the last two days at any hour the test runs.
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  await (await getDb()).update(schema.schedules).set({ createdAt: new Date(Date.now() - 3 * 86400_000) }).where(eq(schema.schedules.id, entry.id));
  const dueAt = (await ops.scheduleOccurrences(w.id, new Date(Date.now() - 48 * 3600_000), new Date(), {}))[0].dueAt;
  // Before the member has an AI of its own, the co-founder may run it, and nothing is marked.
  expect(await ops.membersCarried(w.id)).toEqual(new Map());
  expect((await ops.briefing(w.id, undefined, grok.accessId)).carriedByMembers).toBeUndefined();
  // Once ChatGPT comes in as the member, the routine is its: the co-founder is told, refused, and its report is kept as a note.
  const product = (await ops.resolveAgentToken(await ops.roleCreateAccess(human, "product")))!;
  expect([...(await ops.membersCarried(w.id)).keys()]).toEqual(["product"]);
  const brief = await ops.briefing(w.id, undefined, grok.accessId);
  expect(brief.carriedByMembers).toMatchObject({ do: ops.CARRIED, members: [{ member: "product" }] });
  expect([...brief.dueFromTimetable.dueNow, ...brief.dueFromTimetable.upcoming].find((o) => o.scheduleId === entry.id)).toMatchObject({ carriedBy: expect.any(String) });
  await expect(ops.runStart(grok, entry.id, dueAt)).rejects.toThrow(/carries it/);
  const report = await ops.workReport(grok, { agent: "Grok", done: "Checked the backlog.", routineId: entry.id, notable: "none" });
  expect((report.notes ?? []).join(" ")).toMatch(/carries it/);
  // The member itself runs it, and its own briefing carries no such mark.
  const run = await ops.runStart(product, entry.id, dueAt);
  await ops.runFinish(product, run.runId, "done", "Looked at the backlog, two items ready for the next build.", { notable: "none" });
  expect((await ops.briefing(w.id, "product", product.accessId)).carriedByMembers).toBeUndefined();
  // The desk names the member that wrote, never the AI: the co-founder's access is not a member.
  const writers = await ops.actorMembers(w.id);
  expect(writers.get(product.actor)).toBe("Product bot");
  expect(writers.has(grok.actor)).toBe(false);
});
test("Waking: how each AI is reached, the one small check of what waits, and its briefing in its own app's terms", async () => {
  const { nudgeWire } = await import("../nudge");
  const { wakeSetupFor } = await import("../wake-setup");
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const w = await ops.ensureWorkspace({ id: "u-wake-check", email: "wake-check@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok Bot")))!;
  const claude = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Claude")))!;
  await (await getDb()).update(schema.agentTokens).set({ clientName: "Claude" }).where(eq(schema.agentTokens.id, claude.accessId!));

  // Reach is read off what the platform sees: tried or not, the address's answer, how soon the AI came to look.
  const t0 = new Date("2026-12-09T10:00:00Z");
  const after = (minutes: number) => new Date(t0.getTime() + minutes * 60_000);
  const base = { nudgeUrl: "https://hooks.example.com/x", nudgedAt: t0, nudgeAnsweredAt: null, wakeEveryMinutes: null };
  expect(ops.nudgeReach({ ...base, nudgedAt: null }, false, t0).state).toBe("untested");
  expect(ops.nudgeReach(base, true, t0).state).toBe("failed");
  expect(ops.nudgeReach(base, false, after(5)).state).toBe("verifying");
  expect(ops.nudgeReach(base, false, after(ops.REACH.answerMinutes + 5)).state).toBe("unanswered");
  // A fresh knock to an address that answered the one before still counts as woken while it is on its way.
  const again = ops.nudgeReach({ ...base, nudgedAt: after(10), nudgeAnsweredAt: after(2) }, false, after(11));
  expect(again).toEqual({ state: "verifying", answeredBefore: true });
  expect(ops.reachWoken(again)).toBe(true);
  expect(ops.reachWoken(ops.nudgeReach(base, false, after(5)))).toBe(false);
  expect(ops.nudgeReach({ ...base, nudgeAnsweredAt: after(2) }, false)).toEqual({ state: "reachable", minutes: 2 });
  expect(ops.nudgeReach({ ...base, nudgeAnsweredAt: after(40) }, false)).toEqual({ state: "slow", minutes: 40 });
  expect(ops.nudgeReach({ ...base, nudgeUrl: null, wakeEveryMinutes: 60 }, false)).toEqual({ state: "schedule", everyMinutes: 60 });
  expect(ops.nudgeReach({ ...base, nudgeUrl: null }, false).state).toBe("conversation");

  // What works is told in each app's own terms, from fixed texts; a schedule always begins with the small check.
  expect(wakeSetupFor("Claude", "Shop")).toMatchObject({ key: "claude", way: "schedule", how: expect.stringContaining("desk_wake_check") });
  expect(wakeSetupFor("claude-code", "Shop")).toMatchObject({ key: "claude_code", way: "webhook" });
  expect(wakeSetupFor("Grok", "Shop")).toMatchObject({ key: "grok", way: "webhook" });
  expect(wakeSetupFor("Codex", "Shop").how).toContain("AGENTS.md");
  expect(wakeSetupFor(null, "Shop")).toMatchObject({ key: "other", way: "none" });
  type Woken = { wakeUp?: { yourApp: string; way: string; reach: string; how: string } };
  expect(((await ops.briefing(w.id, undefined, claude.accessId)) as Woken).wakeUp).toMatchObject({ yourApp: "Claude", way: "schedule", reach: "conversation" });
  expect(((await ops.briefing(w.id, undefined, grok.accessId)) as Woken).wakeUp).toMatchObject({ way: "none", reach: "conversation" });

  const posts: { body: { event: string; text: string } }[] = [];
  const real = nudgeWire.post;
  nudgeWire.post = async (_url, _headers, body) => ((posts.push({ body: body as never }), { status: 202, json: {} }));
  try {
    await ops.agentNudgeSet(human, grok.accessId!, "https://hooks.example.com/grok");
    expect((await ops.accessReach(w.id)).get(grok.accessId!)).toEqual({ state: "untested" });
    await ops.agentNudgeTest(human, grok.accessId!);
    expect(posts.at(-1)!.body).toMatchObject({ event: "test", text: expect.stringContaining("desk_wake_check") });
    expect((await ops.accessReach(w.id)).get(grok.accessId!)).toEqual({ state: "verifying" });

    // The AI comes and asks what waits: counted, with no content, and it changes nothing; fetching the briefing is the look.
    const member = { ...grok, roleKey: "ads" };
    const { client, close } = await mcpClient(member);
    const check = async () => JSON.parse(((await client.callTool({ name: "desk_wake_check", arguments: {} })) as { content: { text: string }[] }).content[0].text) as { anything: boolean; next: string; waiting: Record<string, number | boolean> };
    const look = async () => { await client.callTool({ name: "briefing", arguments: {} }); };
    const first = await check();
    expect(first).toMatchObject({ anything: true, waiting: { nudged: true, tasks: 0 } });
    expect((await check()).waiting.nudged).toBe(true);
    await look();
    expect((await ops.accessReach(w.id)).get(grok.accessId!)).toMatchObject({ state: "reachable" });
    const quiet = await check();
    expect(quiet.anything, JSON.stringify(quiet.waiting)).toBe(false);
    expect(quiet.next).toContain("do not fetch the briefing");
    // A task for it waits until done, and counts as new only once.
    await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Pause the summer ads", toRole: "ads" });
    expect((await check()).waiting).toMatchObject({ tasks: 1, newSinceLastLook: 1 });
    expect((await check()).waiting).toMatchObject({ tasks: 1, newSinceLastLook: 1 });
    await look();
    expect((await check()).waiting).toMatchObject({ tasks: 1, newSinceLastLook: 0 });
    // An answer to what it asked, since it last looked.
    const question = await ops.itemCreate(member, { direction: "to_human", kind: "request", title: "Which budget for the autumn ads?" });
    await ops.itemResolve(human, question.id, "done", "300 a month");
    expect((await check()).waiting).toMatchObject({ answersToYou: 1 });
    await look();
    expect((await check()).waiting).toMatchObject({ answersToYou: 0 });
    await close();

    // An address that refuses the nudge shows as failed.
    nudgeWire.post = async () => ({ status: 500, json: {} });
    await ops.agentNudgeTest(human, grok.accessId!);
    expect((await ops.accessReach(w.id)).get(grok.accessId!)).toEqual({ state: "failed" });

    // A stand-by co-founder is told nothing is its to do; only an AI through its own access asks.
    await ops.cofounderSwitch(human, claude.accessId!);
    expect(await ops.wakeCheck(grok)).toMatchObject({ anything: false, standBy: true });
    await expect(ops.wakeCheck(human)).rejects.toThrow(/Only an AI/);
  } finally {
    nudgeWire.post = real;
  }
});
test("MCP events: an AI's own application subscribes at a callback it proves, is nudged there signed, renews and unsubscribes", async () => {
  const { nudgeWire } = await import("../nudge");
  const { createHmac, randomBytes } = await import("node:crypto");
  const w = await ops.ensureWorkspace({ id: "u-mcp-events", email: "events@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const dots = (await ops.resolveAgentToken(await ops.createAgentToken(human, "ChatGPT Dots")))!;
  const posts: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  let verify: "echo" | "wrong" | "500" = "echo";
  const real = nudgeWire.post;
  nudgeWire.post = async (url, headers, body) => {
    const b = body as Record<string, unknown>;
    posts.push({ url, headers, body: b });
    if (b.type === "verification") return verify === "500" ? { status: 500, json: {} } : { status: 200, json: { challenge: verify === "echo" ? b.challenge : "nope" } };
    return { status: 202, json: {} };
  };
  let n = 0;
  const send = async (ctx: ops.Ctx, method: string, params: Record<string, unknown>) => {
    const body = { jsonrpc: "2.0", id: ++n, method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "chatgpt", version: "0" }, "io.modelcontextprotocol/clientCapabilities": {} } } };
    const res = await serveMcp(new Request("http://local/api/mcp", { method: "POST", headers: { accept: "application/json, text/event-stream", "content-type": "application/json", "mcp-method": method, "mcp-protocol-version": "2026-07-28" }, body: JSON.stringify(body) }), ctx, "http://local");
    return (await res.json()) as { result?: Record<string, unknown>; error?: { code: number; message: string; data?: unknown } };
  };
  try {
    // The server declares events both the way ChatGPT reads them and as the extension.
    const caps = (await send(dots, "server/discover", {})).result!.capabilities as { events?: unknown; extensions: Record<string, unknown> };
    expect(caps.events).toEqual({});
    expect(caps.extensions).toHaveProperty("io.modelcontextprotocol/events");
    const listed = (await send(dots, "events/list", {})).result!.events as { name: string; delivery: string[] }[];
    expect(listed.map((e) => e.name)).toEqual(expect.arrayContaining(["wake", "desk.message", "desk.answer"]));
    expect(listed[0].delivery).toEqual(["webhook"]);

    const secret = "whsec_" + randomBytes(32).toString("base64");
    const url = "https://hooks.chatgpt.example/mcp/events/abc";
    const subscribe = (extra: Record<string, unknown> = {}, ctx: ops.Ctx = dots) => send(ctx, "events/subscribe", { name: "wake", arguments: {}, delivery: { mode: "webhook", url, secret }, ...extra });

    // Refused before anything goes out: an unknown event, a weak secret, a private address, the founder's own session.
    posts.length = 0;
    expect((await subscribe({ name: "nope" })).error).toMatchObject({ code: -32602 });
    expect((await subscribe({ delivery: { mode: "webhook", url, secret: "whsec_c2hvcnQ=" } })).error?.message).toMatch(/24 to 64 bytes/);
    expect((await subscribe({ delivery: { mode: "webhook", url: "http://localhost/x", secret } })).error).toMatchObject({ code: -32602 });
    await expect(ops.eventCallbackCheck(human, { name: "wake", url, secret })).rejects.toThrow(/Only an AI/);
    expect(posts).toHaveLength(0);

    // A callback that does not echo the challenge is never kept.
    verify = "wrong";
    expect((await subscribe()).error).toMatchObject({ code: -32015, data: { reason: "challenge_failed" } });
    verify = "500";
    expect((await subscribe()).error).toMatchObject({ code: -32015, data: { reason: "bad_status" } });
    expect(await ops.eventSubscriptionsLive(w.id)).toHaveLength(0);

    // One that does is kept: the verification is signed with the secret, and the answer is the protocol's shape.
    verify = "echo";
    posts.length = 0;
    const made = (await subscribe()).result!;
    expect(made).toMatchObject({ id: expect.stringMatching(/^sub_/), cursor: null, truncated: false });
    expect(Date.parse(made.refreshBefore as string)).toBeGreaterThan(Date.now() + 6 * 86400_000);
    expect(posts[0].body).toMatchObject({ type: "verification" });
    expect(posts[0].headers["x-mcp-subscription-id"]).toBe(made.id);
    const [entry] = await ops.journalQuery(w.id, { type: "events.subscribed", limit: 1 });
    expect(entry.details).toMatchObject({ subscription: made.id, event: "wake", host: "hooks.chatgpt.example", renewed: false });
    expect(JSON.stringify(entry.details)).not.toContain("/mcp/events/abc");
    expect(JSON.stringify(entry.details)).not.toContain(secret.slice(6));
    // Subscribing again renews the same one.
    expect((await subscribe({ ttlMs: 86400_000 })).result!.id).toBe(made.id);
    expect(await ops.eventSubscriptionsLive(w.id)).toHaveLength(1);
    // The access counts as reached without a nudge address of its own.
    expect((await ops.listAgentTokens(w.id)).find((t) => t.id === dots.accessId)).toMatchObject({ nudgeUrl: null });

    // The founder writes a task: the event goes to the callback, signed, with the item's id and title and nothing more.
    posts.length = 0;
    const task = await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Check the ads", body: "Secret plan inside" });
    expect(posts).toHaveLength(1);
    const [ev] = posts;
    expect(ev.url).toBe(url);
    expect(ev.body).toMatchObject({ name: "wake", cursor: null, data: { event: "desk.message", item: { id: task.id, title: "Check the ads" } } });
    expect(JSON.stringify(ev.body)).not.toContain("Secret plan");
    expect(ev.headers["webhook-id"]).toBe(ev.body.eventId);
    expect(ev.headers["x-mcp-subscription-id"]).toBe(made.id);
    expect(ev.headers["webhook-signature"]).toBe("v1," + createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`${ev.headers["webhook-id"]}.${ev.headers["webhook-timestamp"]}.${JSON.stringify(ev.body)}`).digest("base64"));
    const [nudged] = await ops.journalQuery(w.id, { type: "agent.nudged", limit: 1 });
    expect(nudged.details).toMatchObject({ via: "mcp event", subscription: made.id });

    // Unsubscribing ends it; nothing more goes out, and unsubscribing again is fine.
    expect((await send(dots, "events/unsubscribe", { name: "wake", arguments: {}, delivery: { url } })).result).toMatchObject({ resultType: "complete" });
    expect((await send(dots, "events/unsubscribe", { name: "wake", arguments: {}, delivery: { url } })).result).toMatchObject({ resultType: "complete" });
    expect(await ops.eventSubscriptionsLive(w.id)).toHaveLength(0);
    expect((await ops.journalQuery(w.id, { type: "events.unsubscribed", limit: 5 }))).toHaveLength(1);
    posts.length = 0;
    await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Another one" });
    expect(posts).toHaveLength(0);
  } finally {
    nudgeWire.post = real;
  }
});
test("Tool cupboard: the founder connects a toolkit once, grants reading, and agents use it through the platform", async () => {
  const w = await ops.ensureWorkspace({ id: "u-cupboard", email: "cupboard@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const calls: { method: string; path: string; body: unknown; key: string | null }[] = [];
  const tools = [
    { slug: "NOTION_SEARCH", name: "Search", description: "Searches pages", toolkit: { slug: "notion" }, tags: ["readOnlyHint"], input_parameters: { type: "object", properties: { query: { type: "string" } } } },
    { slug: "NOTION_CREATE_PAGE", name: "Create page", description: "Creates a page", toolkit: { slug: "notion" }, tags: ["createHint"], input_parameters: {} },
  ];
  const catalog = [
    { slug: "notion", name: "Notion", type: "native", composio_managed_auth_schemes: ["OAUTH2"], meta: { description: "Notes and wikis", logo: "https://logos.example/notion.png", categories: [{ id: "docs", name: "Documents" }] } },
    { slug: "hubspot", name: "HubSpot", type: "native", composio_managed_auth_schemes: ["OAUTH2"], meta: { description: "CRM", logo: "javascript:alert(1)", categories: [] } },
    { slug: "acme_erp", name: "Acme ERP", type: "native", composio_managed_auth_schemes: [], meta: { description: "Needs an app of its own", categories: [] } },
  ];
  const real = globalThis.fetch;
  vi.stubEnv("COMPOSIO_API_KEY", "ck_secret");
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (!String(url).startsWith("https://backend.composio.dev")) return real(url, init);
    const u = new URL(url);
    const method = init?.method ?? "GET";
    calls.push({ method, path: u.pathname, body: init?.body ? JSON.parse(String(init.body)) : null, key: new Headers(init?.headers).get("x-api-key") });
    const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });
    if (u.pathname === "/api/v3.1/toolkits") return json({ items: catalog.filter((k) => !u.searchParams.get("search") || k.name.toLowerCase().includes(u.searchParams.get("search")!.toLowerCase())), total_items: 3, total_pages: 1, current_page: 1 });
    const kit = catalog.find((k) => u.pathname === `/api/v3.1/toolkits/${k.slug}`);
    if (kit) return json(kit);
    if (u.pathname === "/api/v3.1/auth_configs") return json({ items: [{ id: "ac_1", status: "ENABLED" }] });
    if (u.pathname === "/api/v3.1/connected_accounts/link") return json({ redirect_url: "https://connect.composio.dev/link/x", connected_account_id: "ca_1", expires_at: "x", link_token: "t" });
    if (u.pathname === "/api/v3.1/connected_accounts/ca_1") return method === "DELETE" ? json({ success: true }) : json({ id: "ca_1", status: "ACTIVE", toolkit: { slug: "notion" } });
    if (u.pathname === "/api/v3.1/tools") return json({ items: tools, total_items: 2, total_pages: 1, current_page: 1 });
    const one = tools.find((t) => u.pathname === `/api/v3.1/tools/${t.slug}`);
    if (one) return json(one);
    if (u.pathname === "/api/v3.1/tools/execute/NOTION_SEARCH") return json({ successful: true, data: { results: [{ title: "Price list 2027" }] }, error: null, log_id: "log_1" });
    return new Response("not found", { status: 404 });
  });
  try {
    // Nothing granted: nothing in the briefing, and the list says where it is set.
    expect((await ops.toolList(bot)).toolkits).toEqual([]);
    expect(((await ops.briefing(w.id)) as { connectedTools?: unknown }).connectedTools).toBeUndefined();
    // The whole catalogue is searched at the provider; what it cannot sign in to itself is marked, and a logo is only an https address.
    const found = await ops.toolCatalog(w.id, "hub");
    expect(found.items).toEqual([{ slug: "hubspot", name: "HubSpot", description: "CRM", logo: null, categories: [], connectable: true, connected: false }]);
    expect(calls.at(-1)!.path).toBe("/api/v3.1/toolkits");
    expect((await ops.toolCatalog(w.id, "")).items.map((k) => [k.slug, k.connectable, k.logo])).toEqual([["notion", true, "https://logos.example/notion.png"], ["hubspot", true, null], ["acme_erp", false, null]]);
    await expect(ops.toolConnectStart(human, "acme_erp", (id) => `https://app/cb?c=${id}`)).rejects.toThrow(/cannot be connected here yet/);
    await expect(ops.toolConnectStart(human, "nosuchkit", (id) => `https://app/cb?c=${id}`)).rejects.toThrow(/has no toolkit "nosuchkit"/);
    expect(await ops.toolConnections(w.id)).toEqual([]);
    // Only the founder connects and grants.
    await expect(ops.toolConnectStart(bot, "notion", (id) => `https://app/cb?c=${id}`)).rejects.toThrow(/Only the founder/);
    const started = await ops.toolConnectStart(human, "notion", (id) => `https://app/cb?c=${id}`);
    expect(started.url).toBe("https://connect.composio.dev/link/x");
    const link = calls.find((c) => c.path.endsWith("/link"))!;
    expect(link.body).toEqual({ auth_config_id: "ac_1", user_id: w.id, callback_url: `https://app/cb?c=${started.id}` });
    expect(link.key).toBe("ck_secret");
    expect((await ops.toolConnections(w.id))[0]).toMatchObject({ toolkit: "notion", status: "pending", grants: [] });
    await expect(ops.toolGrantSet(human, started.id, true)).rejects.toThrow(/not connected yet/);
    expect(await ops.toolConnectFinish(human, started.id)).toEqual({ id: started.id, status: "active" });
    await expect(ops.toolGrantSet(bot, started.id, true)).rejects.toThrow(/Only the founder/);
    await ops.toolGrantSet(human, started.id, true);
    expect(((await ops.briefing(w.id)) as { connectedTools?: { toolkits: unknown[] } }).connectedTools?.toolkits).toEqual([{ toolkit: "notion", name: "Notion", mode: "read" }]);

    // Granted for reading: only the provider's read-only tools are offered and run.
    expect((await ops.toolList(bot)).toolkits[0].tools.map((t) => t.slug)).toEqual(["NOTION_SEARCH"]);
    await expect(ops.toolDescribe(bot, "NOTION_CREATE_PAGE")).rejects.toThrow(/granted for reading/);
    const { client } = await mcpClient(bot);
    const res = (await client.callTool({ name: "account_tool_call", arguments: { slug: "NOTION_SEARCH", arguments: { query: "price" }, reason: "Find the price list for the offer." } })) as { isError?: boolean; content: { text: string }[] };
    expect(res.isError).toBeFalsy();
    const out = JSON.parse(res.content[0].text);
    expect(out).toMatchObject({ successful: true, data: { results: [{ title: "Price list 2027" }] }, rawItemId: expect.any(String) });
    expect(calls.find((c) => c.path.endsWith("/execute/NOTION_SEARCH"))?.body).toEqual({ connected_account_id: "ca_1", user_id: w.id, arguments: { query: "price" } });
    // Journalled with its arguments sealed and opened for readers, the result kept as a source with its checksum.
    const [entry] = await ops.journalQuery(w.id, { type: "tool.called", limit: 1 });
    expect(entry.details).toMatchObject({ tool: "NOTION_SEARCH", toolkit: "notion", arguments: JSON.stringify({ query: "price" }), successful: true, rawItemId: out.rawItemId, sha256: expect.any(String) });
    expect(entry.refs).toEqual(expect.arrayContaining([{ kind: "tool", key: "NOTION_SEARCH" }, { kind: "toolkit", key: "notion" }]));
    expect((await ops.rawGet(w.id, out.rawItemId)).source).toBe("tool");
    // The platform's key never reaches a tool's answer or the journal.
    expect(JSON.stringify(out) + JSON.stringify(entry)).not.toContain("ck_secret");

    // A narrowed access is offered none of it.
    expect(await ops.toolsGranted({ ...bot, scope: { areas: ["accounts"] } as never })).toEqual([]);
    // Counting rules are asked before the call.
    const rule = await ops.ruleSave(human, { kind: "value", title: "One Notion call a day", value: 1, check: { count: true, type: "tool.called", per: "toolkit", days: 1, effect: "reject" } });
    await ops.ruleArm(human, rule.key, true);
    await expect(ops.toolCall(bot, "NOTION_SEARCH", { query: "x" })).rejects.toThrow(/One Notion call a day/);
    expect(calls.filter((c) => c.path.includes("/execute/")).length).toBe(1);

    // Taken out: withdrawn at the provider, its grants gone, nothing offered any more.
    await expect(ops.toolDisconnect(bot, started.id)).rejects.toThrow(/Only the founder/);
    await ops.toolDisconnect(human, started.id);
    expect(calls.some((c) => c.method === "DELETE" && c.path === "/api/v3.1/connected_accounts/ca_1")).toBe(true);
    expect(await ops.toolConnections(w.id)).toEqual([]);
    expect((await ops.toolList(bot)).toolkits).toEqual([]);
    const [gone] = await ops.journalQuery(w.id, { type: "tool.disconnected", limit: 1 });
    expect(gone.details).toMatchObject({ withdrawn: true, grantsBefore: [{ scope: "all", mode: "read" }] });
  } finally {
    vi.stubGlobal("fetch", real);
    vi.unstubAllEnvs();
  }
});
test("Results with a status: core tools, records in work_report, counted figures, rules with control, a keyless limit, the blocklist", async () => {
  const w = await ops.ensureWorkspace({ id: "u-tour", email: "tour@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Founder", locale: "en" as const };
  const ai = { workspaceId: w.id, actor: "agent:Sync", locale: "en" as const };
  const { client } = await mcpClient({ ...ai, tools: { profile: "core", open: [] } });
  const use = async (name: string, args: Record<string, unknown> = {}) => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: Boolean(res.isError), text: res.content[0].text, json: res.isError ? null : JSON.parse(res.content[0].text) };
  };
  // A core access is offered contracts, records, rules, a counted figure and projects; the briefing says how to call any tool.
  const offered = (await client.listTools()).tools.map((t) => t.name);
  for (const name of ["contract_save", "record_save", "rule_propose", "rule_list", "kpi_define", "project_save"]) expect(offered).toContain(name);
  const first = (await use("briefing")).json;
  expect(first.workContract).toContain("tools_more { call: { name, arguments } }");
  expect(first.workContract).toContain("record_save");

  // The tour: a contract of the company's own, made by the AI, with a status.
  expect((await use("contract_save", { name: "tour", schema: { type: "object", properties: { title: { type: "string" }, status: { type: "string", enum: ["idea", "built", "checked", "live", "adopted"] }, photos: { type: "number" } }, required: ["title", "status"] }, rules: "One per tour." })).isError).toBe(false);
  // A figure the office counts itself, from the objects: 0 now, and nobody may report a value into it.
  expect((await use("kpi_define", { key: "tours_adopted", name: "Tours adopted", counts: { contract: "tour", field: "status", is: ["adopted"] } })).isError).toBe(false);
  expect((await use("kpi_define", { key: "x", name: "X", counts: { contract: "tour", field: "nope", is: ["a"] } })).text).toContain("no field");
  const figure = async () => (await ops.kpiOverview(w.id, 10, { key: "tours_adopted" }))[0].history.at(-1);
  expect(await figure()).toMatchObject({ value: 0, origin: "counted", actor: "system" });
  await expect(ops.kpiRecord(ai, "tours_adopted", 5)).rejects.toThrow(/counted by the office/);

  // R2: live only with photos (a field rule), run under control: the first case and then every second come to the desk.
  await ops.ruleSave(human, { kind: "value", title: "Live only with photos", value: 1, check: { contract: "tour", field: "photos", op: "missing", when: { status: ["live"] }, effect: "reject" } });
  const r2 = (await ops.ruleList(w.id)).find((r) => r.title === "Live only with photos")!;
  await ops.ruleArm(human, r2.key, true);
  await expect(ops.ruleControlSet(ai, r2.key, {})).rejects.toThrow(/Only the founder/);
  expect((await ops.ruleControlSet(human, r2.key, { first: 1, every: 2 })).control).toMatchObject({ first: 1, every: 2 });

  // work_report moves results: each saved through recordUpsert, the status's step on the entry, a refusal in notes.
  const rep = (await use("work_report", { agent: "Tour flow", done: "Built and checked two tours, one went live.", records: [
    { contract: "tour", key: "t1", set: { title: "Lake loop", status: "idea" } },
    { contract: "tour", key: "t2", set: { title: "Coast", status: "live" } },
  ] })).json;
  expect(rep.records).toEqual([expect.objectContaining({ contract: "tour", key: "t1", created: true })]);
  expect(rep.notes.join(" ")).toMatch(/tour\/t2: .*Live only with photos/);
  const moved = (await use("work_report", { agent: "Tour flow", done: "Lake loop got its photos and went live.", records: [{ contract: "tour", key: "t1", set: { status: "live", photos: 6 } }] })).json;
  expect(moved.records[0]).toMatchObject({ changed: { status: { from: "idea", to: "live" }, photos: { from: null, to: 6 } }, allowedBy: [r2.key] });
  // The entry names the rule it ran under; under control the first case comes to the desk as a note, never a question.
  const [saved] = await ops.journalQuery(w.id, { type: "tour.saved", refs: [{ kind: "allowed_by", key: r2.key }], limit: 1 });
  expect(saved.details).toMatchObject({ allowedBy: [r2.key], changed: { status: { from: "idea", to: "live" } } });
  const samples = async () => (await ops.itemList(w.id, "to_human", "open")).filter((i) => i.title.includes("Live only with photos"));
  expect(await samples()).toEqual([expect.objectContaining({ kind: "info" })]);
  await ops.recordUpsert(ai, "tour", "t3", { title: "Hills", status: "live", photos: 2 });
  expect(await samples()).toHaveLength(1); // case 2: not sampled
  await ops.recordUpsert(ai, "tour", "t4", { title: "Rivers", status: "live", photos: 3 });
  expect(await samples()).toHaveLength(2); // case 3: sampled
  // A tour adopted: the office counts it itself.
  await use("work_report", { agent: "Tour flow", done: "A camper adopted the Lake loop in the app.", records: [{ contract: "tour", key: "t1", set: { status: "adopted" } }] });
  expect(await figure()).toMatchObject({ value: 1, origin: "counted" });
  // The briefing names what moved today, first of what was done.
  expect((await use("briefing")).json.advancedToday[0]).toMatchObject({ contract: "tour", key: "t1", changed: { status: { from: "live", to: "adopted" } } });
  await ops.recordRemove(human, "tour", "t1", "test");
  expect(await figure()).toMatchObject({ value: 0 });

  // A limit with no key: at most 2 follow-up entries a day over all.
  await ops.ruleSave(human, { kind: "value", title: "Follow-ups a day", value: 2, check: { count: true, type: "followup.sent", per: "*", days: 1, effect: "reject" } });
  await ops.ruleArm(human, (await ops.ruleList(w.id)).find((r) => r.title === "Follow-ups a day")!.key, true);
  for (const n of [1, 2]) await ops.journalWriteChecked(ai, "action", `Follow-up ${n}`, {}, { type: "followup.sent", refs: [{ kind: "contact", key: `c${n}` }] });
  await expect(ops.journalWriteChecked(ai, "action", "Follow-up 3", {}, { type: "followup.sent", refs: [{ kind: "contact", key: "c3" }] })).rejects.toThrow(/over all/);
  const [follow] = await ops.journalQuery(w.id, { type: "followup.sent", limit: 1 });
  expect((follow.details as { allowedBy?: string[] }).allowedBy).toHaveLength(1);

  // A rule proposed with control holds with the yes, armed and under control.
  const prop = await ops.rulePropose(ai, { title: "One follow-up per contact a week", kind: "value", value: 1, check: { count: true, type: "followup.sent", per: "contact", days: 7, effect: "reject" }, reason: "R1 for the test week", control: true });
  await ops.itemResolve(human, prop.id, "done", "");
  const r1 = (await ops.ruleList(w.id)).find((r) => r.title === "One follow-up per contact a week")!;
  expect(r1).toMatchObject({ armed: true, control: { first: 3, every: 5 } });
  // Rules that bind are in the small briefing.
  const small = (await use("briefing")).json;
  expect(small.hardRules.rules.map((r: { title: string }) => r.title)).toEqual(expect.arrayContaining(["Live only with photos", "Follow-ups a day"]));

  // The blocklist: set by the founder alone, never shown in the journal's summary, and every writing tool refuses it.
  await expect(ops.blocklistSet(ai, ["1970-02-03"])).rejects.toThrow(/Only the founder/);
  await expect(ops.blocklistSet(human, ["ab"])).rejects.toThrow(/between/);
  // The same date typed twice in two spellings is kept once; each entry is recognised when it is saved.
  expect(await ops.blocklistSet(human, ["1970-02-03", "private@gmail.com", " 3.2.1970 "])).toEqual({ count: 2, kinds: { date: 1, email: 1 } });
  expect(await ops.blocklistGet(w.id)).toEqual([{ text: "1970-02-03", kind: "date" }, { text: "private@gmail.com", kind: "email" }]);
  const [setEntry] = await ops.journalQuery(w.id, { type: "workspace.blocklist_set", limit: 1 });
  expect(JSON.stringify(setEntry.details)).not.toContain("1970");
  expect(ops.blockHit(["Private@Gmail.com"], { note: "write to private@gmail.com" })).toBe(1);
  expect(ops.blockHit(["Main Street 4"], "lives at main   street 4")).toBe(1);
  expect(ops.blockHit(["x@y.z"], "nothing here")).toBeNull();
  const refused = await use("knowledge_write", { title: "About Arvid", body: "Born 1970-02-03." });
  expect(refused.isError).toBe(true);
  expect(refused.text).toMatch(/entry 1 of the founder's blocklist/);
  expect(refused.text).not.toContain("1970");
  const [stopped] = await ops.journalQuery(w.id, { type: "blocklist.stopped", limit: 1 });
  expect(stopped.summary).not.toContain("1970");
  expect(stopped.details).toMatchObject({ tool: "knowledge_write", entry: 1 });
  expect((await use("briefing")).json.blocklist).toContain("2 thing(s)");
  // Reading is never refused; writing without an entry goes through.
  expect((await use("rule_list")).isError).toBe(false);
  expect((await use("knowledge_write", { title: "About the tours", body: "Tours run in the Alps." })).isError).toBe(false);
  // Found in its other spellings too.
  expect((await use("knowledge_write", { title: "About the founder", body: "Geboren am 3. Februar 1970." })).text).toMatch(/entry 1 of/);
  expect((await use("record_save", { contract: "tour", key: "t9", data: { title: "Pri.vate+office@googlemail.com", status: "draft" } })).text).toMatch(/entry 2 of/);

  // During the move the AI proposes what the bots keep out; only the founder's yes puts it on the list.
  const proposed = await use("rule_blocklist_propose", { entries: ["+49 171 2345678", "Lindenweg 12", "03.02.70"] });
  expect(proposed.isError).toBe(false);
  expect(proposed.json).toMatchObject({ proposed: 2, kinds: { phone: 1, text: 1 }, alreadyOnTheList: [1] });
  expect(proposed.text).not.toContain("Lindenweg");
  const asked = (await ops.itemList(w.id, "to_human", "open")).find((i) => i.id === proposed.json.id)!;
  expect(`${asked.title} ${asked.body} ${JSON.stringify(asked.setupChange)}`).not.toMatch(/Lindenweg|2345678/);
  expect(ops.blocklistProposalOpen(asked.setupChange).map((e) => e.kind)).toEqual(["phone", "text"]);
  const [propEntry] = await ops.journalQuery(w.id, { type: "blocklist.proposed", limit: 1 });
  expect(JSON.stringify(propEntry.details)).not.toMatch(/Lindenweg|2345678/);
  expect((await use("knowledge_write", { title: "Call", body: "Ring 0171 / 234 56 78." })).isError).toBe(false);
  await ops.itemResolve(human, asked.id, "done", "");
  expect((await ops.blocklistGet(w.id)).map((e) => e.kind)).toEqual(["date", "email", "phone", "text"]);
  expect((await use("knowledge_write", { title: "Call", body: "Ring 0171 / 234 56 78." })).text).toMatch(/entry 3 of/);
  expect((await use("knowledge_write", { title: "Call", body: "Ring 0049 171 2345678." })).text).toMatch(/entry 3 of/);
  expect((await use("knowledge_write", { title: "Home", body: "lindenweg  12" })).text).toMatch(/entry 4 of/);
});

test("The same AI connected again takes over how the old connection was woken, once the old one is quiet", async () => {
  const w = await ops.ensureWorkspace({ id: "u-wake-move", email: "wake-move@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const sys = { workspaceId: w.id, actor: "system", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const { seal } = await import("@/lib/secretbox");
  const db = await getDb();
  const now = new Date();
  const ago = (min: number) => new Date(now.getTime() - min * 60_000);
  const old = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const heir = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok 2")))!;
  const other = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Claude")))!;
  const set = (id: string, v: Partial<typeof schema.agentTokens.$inferInsert>) => db.update(schema.agentTokens).set(v).where(eq(schema.agentTokens.id, id));
  await set(old.accessId!, { clientName: "Grok", createdAt: ago(3000), lastUsedAt: ago(200), nudgeUrl: "https://hooks.example.com/grok", nudgeSecret: seal("whsec_x"), nudgeBot: "Vanmigo", wakeEveryMinutes: 60, wakeWhere: "Grok", wakeReportedAt: ago(2000) });
  await set(other.accessId!, { clientName: "Claude", createdAt: ago(100), lastUsedAt: ago(5) });
  await db.update(schema.workspaces).set({ primaryAccessId: old.accessId! }).where(eq(schema.workspaces.id, w.id));
  // The new connection has not worked long enough yet: nothing moves.
  await set(heir.accessId!, { clientName: "Grok", createdAt: ago(30), lastUsedAt: ago(5) });
  expect(await ops.wakeCarryOver(sys, now)).toEqual([]);
  // The old one still called after the new one came (a second account of the same AI): nothing moves either.
  await set(heir.accessId!, { createdAt: ago(150) });
  await set(old.accessId!, { lastUsedAt: ago(100) });
  expect(await ops.wakeCarryOver(sys, now)).toEqual([]);
  // Quiet since the new one came, and the new one works: it takes the address, its secret and bot, the rhythm and the choice.
  await set(old.accessId!, { lastUsedAt: ago(200) });
  expect(await ops.wakeCarryOver(sys, now)).toEqual([{ from: old.accessId, to: heir.accessId }]);
  const tokens = await ops.listAgentTokens(w.id);
  expect(tokens.find((t) => t.id === heir.accessId)).toMatchObject({ nudgeUrl: "https://hooks.example.com/grok", nudgeSigned: true, wakeEveryMinutes: 60, wakeWhere: "Grok" });
  expect(tokens.find((t) => t.id === old.accessId)).toMatchObject({ nudgeUrl: null, nudgeSigned: false, wakeEveryMinutes: null });
  expect(tokens.find((t) => t.id === other.accessId)).toMatchObject({ nudgeUrl: null });
  expect((await ops.getWorkspace(w.id)).primaryAccessId).toBe(heir.accessId);
  const [entry] = await ops.journalQuery(w.id, { type: "access.wake_moved", limit: 1 });
  expect(entry.details).toMatchObject({ from: old.accessId, to: heir.accessId, primaryMoved: true, before: { from: { address: "hooks.example.com", signed: true, everyMinutes: 60 }, to: { address: null }, primaryAccessId: old.accessId } });
  expect(JSON.stringify(entry.details)).not.toContain("whsec_x");
  // Done once: the next tick finds nothing to move.
  expect(await ops.wakeCarryOver(sys, now)).toEqual([]);
});
