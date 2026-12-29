import { expect, test, vi } from "vitest";
import { mcpClient } from "../mcp";
import * as ops from "../ops";
import "./setup";

test("Coach: the operator lets someone coach, the coach prepares a company for someone, that person takes it over with the link, and the coach keeps the agreed areas", async () => {
  const coachUser = { id: "u-coach", email: "Coach@Spar.de", name: "Kim", verified: true };
  const founder = { id: "u-founder", email: "founder@shop.de", name: "Alex", verified: true };
  // Only someone the operator added, with a vouched address.
  await expect(ops.coachClientCreate(coachUser, { company: "Laden", email: "founder@shop.de", locale: "de" })).rejects.toThrow(/coach/);
  await expect(ops.coachAdd("boss@team.c", "nope", "Kim")).rejects.toThrow(/email/);
  await ops.coachAdd("boss@team.c", "coach@spar.de", "Kim Coach");
  expect(await ops.coachOf({ email: "coach@spar.de", verified: false })).toBeNull();
  expect(await ops.coachOf(coachUser)).toMatchObject({ name: "Kim Coach" });
  expect((await ops.coachList()).map((c) => c.email)).toContain("coach@spar.de");
  await expect(ops.coachClientCreate(coachUser, { company: "Laden", email: "nope", locale: "de" })).rejects.toThrow(/email/);

  // Prepared: a company of nobody's, fully the coach's to work in, and a link.
  const { seat, workspace, code } = await ops.coachClientCreate(coachUser, { company: "Laden Alex", email: "Founder@Shop.de", locale: "de" });
  expect(workspace.ownerId).toBe(`pending-${seat.id}`);
  expect(workspace.name).toBe("Laden Alex");
  const seats = await ops.coachSeats(coachUser.id);
  expect(seats[0]).toMatchObject({ id: seat.id, company: "Laden Alex", status: "preparing", inviteEmail: "founder@shop.de", code, expired: false });
  expect(await ops.coachSeatFor(coachUser, seat.id)).toMatchObject({ workspace: { id: workspace.id } });
  expect(await ops.coachSeatFor({ ...coachUser, id: "u-other" }, seat.id)).toBeNull();
  const prep = { workspaceId: workspace.id, actor: "human:Kim Coach", locale: "de" as const };
  await ops.sparringPlan(prep, { title: "Erstes Sparring", at: "2030-01-05 10:00", focus: "Wo stehst du?" });
  expect((await ops.coachSeats(coachUser.id))[0].nextSparring).toMatchObject({ title: "Erstes Sparring" });
  const [prepared] = await ops.journalQuery(workspace.id, { type: "coach.prepared", limit: 5 });
  expect(JSON.stringify(prepared.details)).not.toContain(code);

  // The link: only the address it was made for, vouched for.
  expect(await ops.coachInvite("short")).toBeNull();
  const inv = (await ops.coachInvite(code))!;
  expect(inv).toMatchObject({ company: "Laden Alex" });
  expect(ops.coachInviteRefusal(inv.seat, { email: "else@shop.de", verified: true })).toBe("other_address");
  expect(ops.coachInviteRefusal(inv.seat, { email: "founder@shop.de", verified: false })).toBe("unverified");
  await expect(ops.coachJoin({ ...founder, email: "else@shop.de" }, code)).rejects.toThrow(/founder@shop.de/);
  // An account that already holds something is never replaced.
  const busy = { id: "u-busy", email: "founder@shop.de", name: "Busy", verified: true };
  const busyWs = await ops.ensureWorkspace(busy, "de");
  await ops.setMandate({ workspaceId: busyWs.id, actor: "human:Busy" }, "Etwas.");
  await expect(ops.coachJoin(busy, code)).rejects.toThrow(/new account/);
  // An empty account made at the first sign-in is replaced by the prepared company.
  const empty = await ops.ensureWorkspace(founder, "de");
  const taken = await ops.coachJoin(founder, code);
  expect(taken).toMatchObject({ id: workspace.id, ownerId: founder.id, access: "active" });
  expect(await ops.getWorkspace(empty.id)).toBeFalsy();
  expect((await ops.ownWorkspace(founder.id))!.id).toBe(workspace.id);
  expect(await ops.coachInvite(code)).toBeNull();
  await expect(ops.coachJoin(founder, code)).rejects.toThrow(/does not hold/);

  // The coach keeps the agreed areas: an invitation narrowed to them that also writes in sparring.
  const [active] = await ops.coachSeatsOf(workspace.id);
  expect(active).toMatchObject({ status: "active", areas: ops.COACH_AREAS });
  const [invitation] = await ops.invitationList(workspace.id);
  expect(invitation).toMatchObject({ email: "coach@spar.de", scope: { areas: expect.arrayContaining(["sparring", "kpis"]), coach: true } });
  const { scopeWrites } = await import("../access-scope");
  await expect(ops.invitationScope({ workspaceId: workspace.id, actor: "human:Alex" }, invitation.id, { areas: ["books"] })).rejects.toThrow(/Your coach/);
  expect(scopeWrites({ areas: ["sparring"], coach: true }, "sparring_note")).toBe(true);
  expect(scopeWrites({ areas: ["sparring"], coach: true }, "record_save")).toBe(false);
  expect(scopeWrites({ areas: ["sparring"] }, "sparring_note")).toBe(false);
  const { coachPageAllowed } = await import("../access-scope");
  expect(coachPageAllowed(ops.COACH_AREAS, "/sparring")).toBe(true);
  expect(coachPageAllowed(ops.COACH_AREAS, "/plan")).toBe(true);
  expect(coachPageAllowed(ops.COACH_AREAS, "/contacts")).toBe(false);
  expect(coachPageAllowed(ops.COACH_AREAS, "/settings")).toBe(false);
  // The coach's sparring entries carry their name as a coach.
  await ops.sparringStart({ workspaceId: workspace.id, actor: "coach:Kim Coach", locale: "de" }, {});
  expect((await ops.journalQuery(workspace.id, { type: "sparring.started", limit: 1 }))[0].actor).toBe("coach:Kim Coach");

  // Only the founder changes or ends what the coach keeps.
  const own = { workspaceId: workspace.id, actor: "human:Alex", locale: "de" as const };
  // The founder is greeted with what the coach prepared, until they say they saw it.
  const welcome = (await ops.coachWelcome(workspace.id))!;
  expect(welcome).toMatchObject({ seatId: active.id, coach: "Kim Coach", plan: false, nextSparring: { title: "Erstes Sparring" } });
  expect(welcome.prepared).toBeGreaterThanOrEqual(2);
  await expect(ops.coachWelcomeSeen({ ...own, actor: "agent:Grok" }, active.id)).rejects.toThrow(/founder/);
  await ops.coachWelcomeSeen(own, active.id);
  expect(await ops.coachWelcome(workspace.id)).toBeNull();
  await expect(ops.coachSeatAreas({ ...own, actor: "agent:Grok" }, active.id, ["sparring"])).rejects.toThrow(/founder/);
  await expect(ops.coachSeatAreas(own, active.id, [])).rejects.toThrow(/at least one/);
  await ops.coachSeatAreas(own, active.id, ["sparring", "nonsense"]);
  expect((await ops.coachSeatsOf(workspace.id))[0].areas).toEqual(["sparring"]);
  expect((await ops.invitationList(workspace.id))[0].scope).toEqual({ areas: ["sparring"], coach: true });
  expect((await ops.journalQuery(workspace.id, { type: "coach.areas_set", limit: 1 }))[0].details).toMatchObject({ areas: ["sparring"], before: ops.COACH_AREAS });
  await ops.coachSeatEnd(own, active.id);
  expect(await ops.coachSeatsOf(workspace.id)).toEqual([]);
  expect(await ops.coachSeatFor(coachUser, active.id)).toBeNull();
  expect((await ops.invitationList(workspace.id)).filter((i) => !i.revokedAt)).toEqual([]);

  // A company nobody took over yet can be removed by its coach; one taken over cannot.
  const second = await ops.coachClientCreate(coachUser, { company: "Zweite", email: "two@shop.de", locale: "en" });
  await ops.coachClientRemove(coachUser, second.seat.id);
  expect(await ops.getWorkspace(second.workspace.id)).toBeFalsy();
  await expect(ops.coachClientRemove(coachUser, active.id)).rejects.toThrow(/No such/);
  // Where a founder without a coach finds one: what the operator set under /admin, else the environment; only an https page or a mail address.
  process.env.COACH_CONTACT_URL = "javascript:alert(1)";
  expect(await ops.coachContact()).toBeNull();
  process.env.COACH_CONTACT_URL = "https://coach.example/sparring";
  expect(await ops.coachContact()).toBe("https://coach.example/sparring");
  await expect(ops.coachContactSet("boss@team.c", "javascript:alert(1)")).rejects.toThrow(/https/);
  await ops.coachContactSet("boss@team.c", "mailto:coaching@spar.de");
  expect(await ops.coachContact()).toBe("mailto:coaching@spar.de");
  await ops.coachContactSet("boss@team.c", "");
  expect(await ops.coachContact()).toBe("https://coach.example/sparring");
  delete process.env.COACH_CONTACT_URL;
  expect(await ops.coachContact()).toBeNull();
  // A founder who already has a company invites a coach they know: only a coach who signed in here, once.
  const existing = await ops.ensureWorkspace({ id: "u-has-company", email: "owner@firma.de" }, "de");
  const ownerCtx: ops.Ctx = { workspaceId: existing.id, actor: "human:Owner", locale: "de" };
  expect(await ops.sparringInNav(existing.id)).toEqual({ coach: false, shown: false }); // no coach, no sparring: not in the sidebar
  await expect(ops.coachSeatInvite(ownerCtx, "nobody@spar.de")).rejects.toThrow(/not a coach/);
  await expect(ops.coachSeatInvite({ ...ownerCtx, actor: "agent:Grok" }, "coach@spar.de")).rejects.toThrow(/founder/);
  await ops.ensureWorkspace({ id: coachUser.id, email: coachUser.email }, "de"); // the coach signed in here once
  // The coach is told by one mail from the office, after commit, in the language of their own company.
  const realFetch = globalThis.fetch;
  const sent: Record<string, unknown>[] = [];
  Object.assign(process.env, { EMAIL_DOMAIN: "mail.test", EMAIL_SEND_URL: "https://send.test/mail", EMAIL_SEND_SECRET: "s".repeat(24) });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => (url.startsWith("https://send.test") ? (sent.push(JSON.parse(String(init?.body))), Response.json({ messageId: "m1" })) : realFetch(url, init)));
  let invited;
  try {
    invited = await ops.coachSeatInvite(ownerCtx, "Coach@Spar.de");
  } finally {
    for (const k of ["EMAIL_DOMAIN", "EMAIL_SEND_URL", "EMAIL_SEND_SECRET"]) delete process.env[k];
    vi.stubGlobal("fetch", realFetch);
  }
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ from: { email: "office@mail.test" }, to: "coach@spar.de" });
  expect(String(sent[0].subject)).toMatch(/Coach/);
  expect(String(sent[0].text)).toContain("/coach");
  expect(invited).toMatchObject({ status: "active", invitedByFounder: true, coachName: "Kim Coach" });
  await expect(ops.coachSeatInvite(ownerCtx, "coach@spar.de")).rejects.toThrow(/already/);
  expect((await ops.coachSeats(coachUser.id)).map((x) => x.workspaceId)).toContain(existing.id);
  expect(await ops.coachSeatFor(coachUser, invited.id)).toMatchObject({ workspace: { id: existing.id } });
  expect((await ops.invitationList(existing.id)).find((i) => i.id === invited.invitationId)?.scope).toMatchObject({ coach: true });
  expect(await ops.coachWelcome(existing.id)).toBeNull(); // nothing was prepared, so no greeting
  expect(await ops.sparringInNav(existing.id)).toEqual({ coach: true, shown: true });
  expect((await ops.journalQuery(existing.id, { type: "coach.invited", limit: 1 }))[0]?.details).toMatchObject({ mailed: true });
  await ops.coachSeatEnd(ownerCtx, invited.id);
  // Taken off the coaches by the operator: their seats open nothing.
  const third = await ops.coachClientCreate(coachUser, { company: "Dritte", email: "three@shop.de", locale: "de" });
  await ops.coachRemove("boss@team.c", "coach@spar.de");
  expect(await ops.coachSeatFor(coachUser, third.seat.id)).toBeNull();
});
test("Sparring: started by a sentence, noted freely, sorted into the fixed parts, closed only when complete, its actions become tasks and the next one carries them", async () => {
  const w = await ops.ensureWorkspace({ id: "u-sparring", email: "sparring@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };
  const { client, close } = await mcpClient(agentCtx);
  const run = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: Boolean(r.isError), text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) };
  };
  expect((await run("sparring_list")).json.sparrings).toEqual([]);
  // A date planned on the page is far away: "today" finds nothing, so the sentence plans one for now.
  await ops.sparringPlan(human, { title: "Later", at: new Date(Date.now() + 30 * 86400_000).toISOString() });
  expect(await ops.sparringNow(w.id)).toBeNull();
  await expect(ops.sparringPlan(human, { title: "No date" })).rejects.toThrow(/when/);
  await expect(ops.sparringPlan(human, { title: "Bad", at: "tomorrow" })).rejects.toThrow(/YYYY-MM-DD/);
  // Said in the founder's own words: a task for the AI to plan it, never a sparring made by the platform.
  await expect(ops.sparringDictate(human, "hm")).rejects.toThrow(/sentence/);
  await expect(ops.sparringDictate(agentCtx, "Thursday at ten with Kim about prices")).rejects.toThrow(/founder/);
  const told = await ops.sparringDictate(human, "Thursday at ten with Kim in the café, about prices for schools");
  expect(told).toMatchObject({ direction: "to_agent", kind: "task" });
  expect(told.body).toContain("sparring_plan");
  expect(told.body).toContain("prices for schools");

  // A goal said in one sentence, with the area tapped: a task for the AI to plan it, never a goal made by the platform.
  await expect(ops.projectDictate(human, { words: "hm" })).rejects.toThrow(/sentence/);
  await expect(ops.projectDictate(agentCtx, { words: "Win 40 new landlords by Easter" })).rejects.toThrow(/founder/);
  await expect(ops.projectDictate(human, { words: "Win 40 new landlords by Easter", area: "nowhere" })).rejects.toThrow(/no area/);
  const goalTold = await ops.projectDictate(human, { words: "Win 40 new landlords by Easter", area: "customers" });
  expect(goalTold).toMatchObject({ direction: "to_agent", kind: "task" });
  expect(goalTold.body).toContain("project_save");
  expect(goalTold.body).toContain("40 new landlords");
  expect(goalTold.body).toContain("customers");

  const started = await run("sparring_start", { title: "Kick-off", people: "Founder and coach", focus: "Prices and the first ten customers" });
  expect(started.json).toMatchObject({ title: "Kick-off", status: "running", carriedOver: [], how: ops.SPARRING_HOW });
  const id = started.json.id;
  // The co-founder's briefing names it; asked again, the same one is found.
  expect(((await ops.briefing(w.id)) as { sparringToday?: { id: string } }).sparringToday?.id).toBe(id);
  expect((await run("sparring_start")).json.id).toBe(id);

  await run("sparring_note", { text: "Price per seat, not per company: 29 a month." });
  expect((await run("sparring_note", { text: "Maybe a podcast later?" })).json).toMatchObject({ sparring: id, notes: 2 });
  // Not closed while parts are missing, and it says which.
  const early = await run("sparring_close", {});
  expect(early.isError).toBe(true);
  expect(early.text).toMatch(/summary/);
  expect(early.text).toMatch(/actions/);
  expect(early.text).toMatch(/next/);
  expect((await run("sparring_capture", { points: [{ kind: "decision", text: "29 per seat" }] })).text).toMatch(/why/);
  expect((await run("sparring_capture", { actions: [{ title: "Call", who: "nobody", done_when: "called" }] })).text).toMatch(/nobody here/);

  const sorted = await run("sparring_capture", {
    summary: "Price per seat. The first ten customers by hand. No app yet.",
    points: [{ kind: "decision", text: "29 per seat a month", why: "it grows with the customer" }, { kind: "insight", text: "Customers buy for the team, not alone" }, { kind: "idea", text: "A podcast" }, { kind: "question", text: "Does a yearly price scare small teams?" }],
    actions: [{ title: "Write to ten former colleagues", who: "founder", due: "2026-12-20", done_when: "ten mails sent" }, { title: "Send a price sheet", who: "coach", done_when: "sheet in the founder's inbox" }, { title: "Draft the price page", who: "cofounder", done_when: "a document to approve" }],
  });
  expect(sorted.json.points).toHaveLength(4);
  expect(sorted.json.missingToClose).toEqual([]);
  expect((await run("sparring_close", { next: { focus: "First answers" } })).text).toMatch(/next/);

  const nextAt = new Date(Date.now() + 7 * 86400_000).toISOString();
  const closed = await run("sparring_close", { next: { at: nextAt, focus: "First answers", ready: "the price page" } });
  expect(closed.json.status).toBe("closed");
  expect(closed.json.actions.every((a: { taskId?: string }) => a.taskId)).toBe(true);
  // Each action is a task now: the founder's waits on the founder, the coach's on them, the co-founder's is its own.
  const tasks = await Promise.all(closed.json.actions.map((a: { taskId: string }) => ops.taskGet(w.id, a.taskId)));
  expect(tasks.map((t) => [t.title, t.waitingFor ?? null])).toEqual([["Write to ten former colleagues", "founder"], ["Send a price sheet", "them"], ["Draft the price page", null]]);
  expect(tasks[0]).toMatchObject({ due: "2026-12-20" });
  expect(tasks[0].body).toMatch(/Kick-off/);
  const entry = (await ops.journalQuery(w.id, { type: "sparring.closed", limit: 1 }))[0];
  expect(entry.details).toMatchObject({ sparringId: id, protocol: { summary: expect.stringMatching(/Price per seat/) } });
  // A closed sparring keeps its record as it is.
  expect((await run("sparring_note", { id, text: "late thought" })).text).toMatch(/closed/);
  await expect(ops.sparringStart(agentCtx, { id })).rejects.toThrow(/closed/);

  // The next one was planned by itself and begins with what the last one left open.
  const nextId = closed.json.next.id;
  expect(closed.json.next).toMatchObject({ focus: "First answers", ready: "the price page" });
  await ops.itemResolve(agentCtx, tasks[2].id, "done", "Price page drafted");
  const second = await run("sparring_start", { id: nextId });
  expect(second.json.before.id).toBe(id);
  expect(second.json.carriedOver.map((c: { title: string; answered: boolean }) => [c.title, c.answered])).toEqual([["Write to ten former colleagues", false], ["Send a price sheet", false], ["Draft the price page", true]]);
  await run("sparring_capture", { summary: "Three answers, one call booked." });
  const unanswered = await run("sparring_close", { no_actions: true, next: { none: true, why: "the coaching ends here" } });
  expect(unanswered.text).toMatch(/review/);
  const [founderAction, coachAction] = second.json.carriedOver;
  expect((await run("sparring_capture", { review: [{ action: "nope", outcome: "done" }] })).isError).toBe(true);
  await run("sparring_capture", { review: [{ action: founderAction.id, outcome: "done" }, { action: coachAction.id, outcome: "dropped", note: "the price changed" }] });
  const done = await run("sparring_close", { no_actions: true, next: { none: true, why: "the coaching ends here" } });
  expect(done.json).toMatchObject({ status: "closed", next: { none: true, why: "the coaching ends here" }, actions: [] });
  expect(done.json.review.map((r: { outcome: string }) => r.outcome).sort()).toEqual(["done", "done", "dropped"]);
  expect((await run("sparring_list", { status: "closed" })).json.sparrings.map((r: { title: string }) => r.title)).toEqual(["Kick-off", "Kick-off"]);
  // Every step is in the journal under the sparring's key.
  const types = (await ops.journalQuery(w.id, { refs: [{ kind: "sparring", key: id }], limit: 50 })).map((e) => e.type);
  expect(types).toEqual(expect.arrayContaining(["sparring.planned", "sparring.started", "sparring.noted", "sparring.captured", "sparring.closed"]));
  await close();
});
test("Projects: work with a beginning and an end, planned, worked through step by step and closed with what came of it", async () => {
  const w = await ops.ensureWorkspace({ id: "u-projects", email: "projects@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.hire(human, { sells: "Coffee", takes: ["shipping"], systems: [] });
  expect((await ops.skillList(w.id, { activeOnly: true })).map((k) => k.key)).toContain("run_project");
  await expect(ops.projectSave(agentCtx, { title: " ", steps: [] })).rejects.toThrow(/title/);
  await expect(ops.projectSave(agentCtx, { title: "Move", due: "next week", steps: [{ title: "Pack" }] })).rejects.toThrow(/YYYY-MM-DD/);

  const { client, close } = await mcpClient(agentCtx);
  const text = (r: unknown) => JSON.parse((r as { content: { text: string }[] }).content[0].text);
  const planned = text(await client.callTool({ name: "project_save", arguments: { title: "Christmas business", goal: "Nothing sells out before the 20th", due: "2026-12-20", steps: [{ title: "Order stock", due: "2020-01-01" }, { title: "Tell the carrier" }, { title: "Check daily" }] } }));
  expect(planned.steps).toHaveLength(3);
  // The co-founder is told about it at the start of every session, with what is late.
  const briefing = (await ops.briefing(w.id)) as { projects: { title: string; done: number; of: number; next: { title: string }; late: { title: string }[] }[] };
  expect(briefing.projects[0]).toMatchObject({ title: "Christmas business", done: 0, of: 3, next: { title: "Order stock" }, late: [{ title: "Order stock" }] });

  await client.callTool({ name: "project_step", arguments: { id: planned.id, step: planned.steps[0].id, status: "done", note: "400 pieces ordered" } });
  // Changing the plan keeps the state of the steps that stay and drops the one left out.
  const changed = await ops.projectSave(human, { id: planned.id, title: "Christmas business", steps: [{ id: planned.steps[0].id, title: "Order stock" }, { id: planned.steps[2].id, title: "Check stock daily" }, { title: "Thank the team" }] });
  expect(changed.steps.map((st) => [st.title, st.status])).toEqual([["Order stock", "done"], ["Check stock daily", "open"], ["Thank the team", "open"]]);
  expect(changed).toMatchObject({ goal: "Nothing sells out before the 20th", due: "2026-12-20" });
  expect(text(await client.callTool({ name: "project_list", arguments: {} }))[0]).toMatchObject({ done: 1, of: 3, next: { title: "Check stock daily" }, late: [] });
  expect(((await client.callTool({ name: "project_step", arguments: { id: planned.id, step: "nope", status: "done" } })) as { isError?: boolean }).isError).toBe(true);

  // One step by itself: added at a place, changed, moved and taken out, without touching the others.
  const added = text(await client.callTool({ name: "project_step_save", arguments: { id: planned.id, title: "Book extra packers", due: "2026-12-01", position: 2 } }));
  expect(added.steps.map((st: { title: string }) => st.title)).toEqual(["Order stock", "Book extra packers", "Check stock daily", "Thank the team"]);
  const extra = added.steps[1].id;
  const edited = await ops.projectStepSave(human, planned.id, { stepId: extra, title: "Book two extra packers", due: "", position: 4 });
  expect(edited.steps.map((st) => [st.title, st.due, st.status])).toEqual([["Order stock", null, "done"], ["Check stock daily", null, "open"], ["Thank the team", null, "open"], ["Book two extra packers", null, "open"]]);
  await expect(ops.projectStepSave(human, planned.id, { title: " " })).rejects.toThrow(/title/);
  await expect(ops.projectStepSave(human, planned.id, { stepId: "nope", title: "x" })).rejects.toThrow(/not part/);
  await expect(ops.projectStepSave(human, planned.id, { title: "x", due: "soon" })).rejects.toThrow(/YYYY-MM-DD/);
  const cut = text(await client.callTool({ name: "project_step_remove", arguments: { id: planned.id, step: extra } }));
  expect(cut.steps).toHaveLength(3);
  await expect(ops.projectStepRemove(human, planned.id, extra)).rejects.toThrow(/not part/);

  await expect(ops.projectClose(agentCtx, planned.id, "done", " ")).rejects.toThrow(/what came of it/);
  await client.callTool({ name: "project_close", arguments: { id: planned.id, status: "done", result: "Sold out on the 23rd, three days later than last year." } });
  await close();
  expect((await ops.projectGet(w.id, planned.id)).status).toBe("done");
  await expect(ops.projectStep(human, planned.id, planned.steps[2].id, "done")).rejects.toThrow(/closed/);
  expect(((await ops.briefing(w.id)) as object)).not.toHaveProperty("projects");
  // The whole life of it is one trace in the journal.
  expect((await ops.journalTrace(w.id, { kind: "project", key: planned.id })).map((e) => e.type)).toEqual(["project.saved", "project.step_done", "project.saved", "project.step_added", "project.step_changed", "project.step_removed", "project.done"]);
  await expect(ops.projectStepSave(human, planned.id, { title: "Too late" })).rejects.toThrow(/closed/);
  await expect(ops.projectStepRemove(human, planned.id, planned.steps[0].id)).rejects.toThrow(/closed/);
  // A project of a company that is not ours does not exist for us.
  await expect(ops.projectGet((await ops.ensureWorkspace({ id: "u-projects-other", email: "o@b.c" }, "en")).id, planned.id)).rejects.toThrow(/not found/);
});
test("Calendars: own dates that repeat, objects by their date, and a removal only the human decides", async () => {
  const w = await ops.ensureWorkspace({ id: "u-calendars", email: "cal@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };

  // A calendar of the whole company; its key comes from its name and never repeats.
  const fairs = await ops.calendarSave(human, { name: "Fairs & holidays" });
  expect(fairs).toMatchObject({ key: "fairs-holidays", tone: 1, projectId: null, shows: [] });
  expect((await ops.calendarSave(human, { name: "Fairs & holidays" })).key).toBe("fairs-holidays-2");
  await ops.calendarRemove(human, "fairs-holidays-2");
  await expect(ops.calendarSave(human, { key: "Bad Key", name: "x" })).rejects.toThrow(/lower case/);
  await expect(ops.calendarSave(human, { name: "x", shows: [{ contract: "nope", date: "day" }] })).rejects.toThrow(/does not exist/);
  await expect(ops.calendarSave(human, { name: "x", shows: [{ contract: "expense", date: "nope" }] })).rejects.toThrow(/no field "nope"/);
  expect((await ops.contractList(w.id)).map((c) => c.name)).toContain("calendar_entry");

  // A date that repeats every Monday, from 7 December; one Monday left out, then ended before a day.
  const weekly = await ops.calendarEntrySave(human, { calendar: "fairs-holidays", title: "Team planning", date: "2026-12-07", time: "09:00", repeat: "weekly", note: "" });
  expect(weekly.key).toBe("fairs-holidays:2026-12-07-team-planning");
  expect(weekly.data).not.toHaveProperty("note");
  await expect(ops.calendarEntrySave(human, { calendar: "nope", title: "x", date: "2026-12-07" })).rejects.toThrow(/does not exist/);
  const days = async () => (await ops.calendarView(w.id, ["fairs-holidays"], "2026-12-01", "2026-12-31")).filter((i) => i.key === weekly.key).map((i) => i.date);
  expect(await days()).toEqual(["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
  await ops.calendarEntrySkip(human, weekly.key, "2026-12-14");
  expect(await days()).toEqual(["2026-12-07", "2026-12-21", "2026-12-28"]);
  expect(await ops.calendarEntryEndBefore(human, weekly.key, "2026-12-28")).toMatchObject({ removed: false, until: "2026-12-27" });
  expect(await days()).toEqual(["2026-12-07", "2026-12-21"]);
  // Every change is the object's own version in the journal.
  expect((await ops.journalQuery(w.id, { type: "calendar_entry.saved", refs: [{ kind: "calendar", key: "fairs-holidays" }] })).length).toBe(3);

  // A fair that lasts three days is seen on the days it lasts, and a single date that ends at its first day goes.
  const fair = await ops.calendarEntrySave(human, { calendar: "fairs-holidays", title: "Trade fair", date: "2026-12-30", endDate: "2027-01-01" });
  expect((await ops.calendarView(w.id, null, "2027-01-01", "2027-01-05")).find((i) => i.key === fair.key)).toMatchObject({ date: "2026-12-30", endDate: "2027-01-01", time: null, series: false });
  await expect(ops.calendarEntrySkip(human, fair.key, "2026-12-31")).rejects.toThrow(/happens once/);
  expect(await ops.calendarEntryEndBefore(human, fair.key, "2026-12-30")).toEqual({ key: fair.key, removed: true });
  expect(await ops.recordGet(w.id, "calendar_entry", fair.key)).toBeNull();
  const holiday = await ops.calendarEntrySave(human, { calendar: "fairs-holidays", title: "Christmas", date: "2026-12-25", repeat: "yearly" });
  await ops.calendarEntryRemove(human, holiday.key);
  await expect(ops.calendarView(w.id, null, "2026-12-01", "2028-12-01")).rejects.toThrow(/at most/);

  // A calendar of one project that shows that project's expenses by their day, without copying them.
  const project = await ops.projectSave(human, { title: "Winter campaign", steps: [] });
  const campaign = await ops.calendarSave(human, { name: "Winter campaign", projectId: project.id, shows: [{ contract: "expense", date: "day", title: "what", where: { project: project.id } }] });
  expect((await ops.calendarList(w.id)).find((c) => c.key === campaign.key)?.project).toMatchObject({ title: "Winter campaign", status: "open" });
  // A new calendar takes a colour no other calendar and no team member has.
  expect(campaign.tone).not.toBe(fairs.tone);
  await ops.recordUpsert(human, "expense", "ads:2026-12-03-winter", { category: "ads", what: "Winter ads", amount: 50, month: "2026-12", day: "2026-12-03", status: "planned", project: project.id });
  await ops.recordUpsert(human, "expense", "tools:2026-12-03-other", { category: "tools", what: "Other", amount: 5, month: "2026-12", day: "2026-12-03", status: "planned" });
  const shown = await ops.calendarView(w.id, [campaign.key], "2026-12-01", "2026-12-31");
  expect(shown.map((i) => [i.kind, i.contract, i.title, i.date])).toEqual([["object", "expense", "Winter ads", "2026-12-03"]]);
  const changed = await ops.calendarSave(human, { key: campaign.key, name: "Winter campaign 2026", tone: 4 });
  expect(changed).toMatchObject({ tone: 4, projectId: project.id, shows: campaign.shows });
  const [saved] = await ops.journalQuery(w.id, { type: "calendar.saved", refs: [{ kind: "calendar", key: campaign.key }] });
  expect(saved.details).toMatchObject({ name: "Winter campaign 2026", before: { name: "Winter campaign", tone: campaign.tone } });

  // The agent makes its own calendar, puts a date in it the ordinary way, reads it, and can only propose a removal.
  const { client, close } = await mcpClient(agentCtx);
  const json = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0].text);
  const editorial = await json("timetable_calendar_save", { name: "Editorial", reason: "So the posts can be seen by their days" });
  expect(editorial.key).toBe("editorial");
  await json("record_save", { contract: "calendar_entry", key: "editorial:2026-12-01-review", data: { calendar: "editorial", title: "Monthly review", date: "2026-12-07", time: "10:00", repeat: "monthly", nth: 1 } });
  const read = await json("timetable_calendar_read", { calendars: ["editorial"], from: "2026-12-01", to: "2027-02-28" });
  expect(read.map((i: { date: string }) => i.date)).toEqual(["2026-12-07", "2027-01-04", "2027-02-01"]);
  expect((await json("timetable_calendar_list", {})).map((c: { key: string }) => c.key)).toContain("editorial");
  const asked = await json("timetable_calendar_remove", { key: "editorial", reason: "Not used" });
  expect(asked).toMatchObject({ removed: false, proposed: true });
  await expect(ops.calendarRemovePropose(agentCtx, "editorial", " ")).rejects.toThrow(/reason/);
  await expect(ops.itemResolve(agentCtx, asked.id, "done", "yes")).rejects.toThrow(/Only the human/);
  expect((await ops.calendarList(w.id)).map((c) => c.key)).toContain("editorial");
  await ops.itemResolve(human, asked.id, "done", "");
  expect((await ops.calendarList(w.id)).map((c) => c.key)).not.toContain("editorial");
  const [gone] = await ops.journalQuery(w.id, { type: "calendar.removed", refs: [{ kind: "calendar", key: "editorial" }] });
  expect(gone).toMatchObject({ actor: "human:Test", details: { entries: 1, before: { name: "Editorial" } } });
  // Its date is still an object, and the timetable no longer shows it.
  expect(await ops.recordGet(w.id, "calendar_entry", "editorial:2026-12-01-review")).not.toBeNull();
  expect(await ops.calendarView(w.id, ["editorial"], "2026-12-01", "2026-12-31")).toEqual([]);
  await expect(ops.calendarRemove(human, "editorial")).rejects.toThrow(/does not exist/);
  await close();
});
test("The briefing names the coming fourteen days of the calendars, and not what lies after or belongs to a closed project", async () => {
  const w = await ops.ensureWorkspace({ id: "u-calendar-briefing", email: "calbrief@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  expect((await ops.briefing(w.id)).comingUp).toBeUndefined();
  await ops.calendarSave(human, { name: "Fairs" });
  await ops.calendarEntrySave(human, { calendar: "fairs", title: "Trade fair", date: day(3), endDate: day(5), place: "Munich" });
  await ops.calendarEntrySave(human, { calendar: "fairs", title: "Far away", date: day(40) });
  const project = await ops.projectSave(human, { title: "Launch", steps: [] });
  await ops.calendarSave(human, { name: "Launch days", projectId: project.id });
  await ops.calendarEntrySave(human, { calendar: "launch-days", title: "Press day", date: day(2), time: "10:00" });
  const soon = (await ops.briefing(w.id)).comingUp!;
  expect(soon.map((d) => d.title)).toEqual(["Press day", "Trade fair"]);
  expect(soon[0]).toMatchObject({ calendar: "Launch days", time: "10:00", project: { id: project.id, title: "Launch" } });
  expect(soon[1]).toMatchObject({ calendar: "Fairs", allDay: true, until: day(5), place: "Munich" });
  await ops.projectClose(human, project.id, "done", "Launched.");
  expect((await ops.briefing(w.id)).comingUp!.map((d) => d.title)).toEqual(["Trade fair"]);
});
test("One day of a series is moved or changed on its own, from there on, or for all", async () => {
  const w = await ops.ensureWorkspace({ id: "u-calendar-change", email: "calchange@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.calendarSave(human, { name: "Team" });
  const days = async () => (await ops.calendarView(w.id, ["team"], "2026-12-01", "2027-01-10")).map((i) => `${i.date} ${i.time ?? "all day"} ${i.title}`);
  const { key } = await ops.calendarEntrySave(human, { calendar: "team", title: "Planning", date: "2026-12-07", time: "09:00", repeat: "weekly" });

  // A move taken back leaves everything as it was, whichever days it meant.
  const untouched = await days();
  for (const scope of ["one", "following", "all"] as const) {
    const { undo } = await ops.calendarEntryMove(human, key, "2026-12-14", "2026-12-16", "11:00", scope);
    expect(await days()).not.toEqual(untouched);
    await ops.calendarEntryMoveUndo(human, undo);
    expect(await days()).toEqual(untouched);
    await expect(ops.calendarEntryMoveUndo(human, undo)).rejects.toThrow("changed since");
  }

  // Dragged: only the 14th goes to Tuesday at 11:00; the series is left out that day.
  const moved = await ops.calendarEntryMove(human, key, "2026-12-14", "2026-12-15", "11:00", "one");
  expect(moved.added).toBeTruthy();
  expect((await days()).slice(0, 4)).toEqual(["2026-12-07 09:00 Planning", "2026-12-15 11:00 Planning", "2026-12-21 09:00 Planning", "2026-12-28 09:00 Planning"]);

  // Changed in the form for this and the following: from the 28th it is called otherwise and starts at 10:00.
  await ops.calendarEntryChange(human, key, "2026-12-28", "following", { calendar: "team", title: "Planning (new)", date: "2026-12-28", time: "10:00", repeat: "weekly" });
  expect((await days()).filter((d) => d >= "2026-12-21")).toEqual(["2026-12-21 09:00 Planning", "2026-12-28 10:00 Planning (new)", "2027-01-04 10:00 Planning (new)"]);

  // For all: the form showed the 21st and says the 22nd, so the series keeps its rhythm one day later.
  await ops.calendarEntryChange(human, key, "2026-12-21", "all", { calendar: "team", title: "Planning", date: "2026-12-22", time: "09:00", repeat: "weekly", weekdays: [2], except: ["2026-12-15"] });
  expect((await days()).filter((d) => d < "2026-12-28")).toEqual(["2026-12-08 09:00 Planning", "2026-12-15 11:00 Planning", "2026-12-22 09:00 Planning"]);

  // A single date moves as it is, and every step is in the journal as the objects' own versions.
  await ops.calendarEntryMove(human, moved.added!, "2026-12-15", "2026-12-16", null, "one");
  expect(await days()).toContain("2026-12-16 11:00 Planning");
  await expect(ops.calendarEntryMove(human, key, "2026-12-08", "nope", null, "all")).rejects.toThrow(/YYYY-MM-DD/);
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "calendar", key: "team" }], limit: 50 })).filter((e) => e.type === "calendar_entry.saved").length).toBeGreaterThanOrEqual(6);
});
test("Accounts: the company's sign-ins elsewhere, linked to members and timetable entries, never a password", async () => {
  const w = await ops.ensureWorkspace({ id: "u-accounts", email: "accounts@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.roleSave(human, { key: "content", name: "Content", skillKeys: [] });
  await ops.roleSave(human, { key: "support", name: "Support", skillKeys: [] });

  // A human adds one; the agent adds another through its tool and changes only what it passes.
  const a = await ops.accountSave(human, { name: "Instagram brand A", service: "Instagram", handle: "@brand_a", purpose: "Young audience, playful", signIn: "agent", roleKeys: ["content"] });
  expect(a).toMatchObject({ key: "instagram_brand_a", service: "instagram", status: "active" });
  const { client, close } = await mcpClient(agentCtx);
  const callAs = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0].text);
  expect(await callAs("account_save", { name: "Instagram brand B", service: "instagram", handle: "@brand_b", signIn: "vault", signInNote: "Marketing vault", usedBy: ["content"] })).toMatchObject({ key: "instagram_brand_b", usedBy: ["content"] });
  await callAs("account_save", { key: "instagram_brand_b", purpose: "Calm, for parents" });
  const b = (await ops.accountList(w.id)).find((x) => x.key === "instagram_brand_b")!;
  expect(b).toMatchObject({ handle: "@brand_b", signIn: "vault", purpose: "Calm, for parents" });
  const [changed] = await ops.journalQuery(w.id, { type: "account.saved", refs: [{ kind: "account", key: "instagram_brand_b" }] });
  expect(changed.details).toMatchObject({ purpose: "Calm, for parents", before: { purpose: "" } });

  // What it refuses: no name, no service, a member that does not exist, anything that looks like a password.
  await expect(ops.accountSave(human, { name: "Shop" })).rejects.toThrow(/which service/);
  await expect(ops.accountSave(human, { name: "X", service: "x", roleKeys: ["nobody"] })).rejects.toThrow(/No team member/);
  await expect(ops.accountSave(human, { name: "TikTok", service: "tiktok", signInNote: "password: hunter2" })).rejects.toThrow(/password/);
  await expect(ops.accountSave(human, { name: "TikTok", service: "tiktok", url: "ftp://x" })).rejects.toThrow(/https/);
  await expect(ops.accountSave(human, { name: "TikTok", service: "tiktok", signIn: "vault", vaultItem: "pwd=abc" })).rejects.toThrow(/password/);
  expect((await ops.accountList(w.id)).map((x) => x.key)).not.toContain("tiktok");

  // The kind an account is grouped under: guessed from the service, set by human or agent, emptied back to the guess.
  expect(ops.accountKind({ kind: "", service: "instagram" })).toBe("channel");
  expect(ops.accountKind({ kind: "", service: "paypal" })).toBe("sales");
  expect(ops.accountKind({ kind: "", service: "lexoffice" })).toBe("tool");
  expect(ops.accountKind({ kind: "", service: "somethingnew" })).toBe("other");
  expect(await callAs("account_save", { key: "instagram_brand_b", kind: "sales" })).toMatchObject({ kind: "sales" });
  expect((await callAs("account_list", {})).find((x: { key: string }) => x.key === "instagram_brand_b")).toMatchObject({ kind: "sales" });
  const [kindSet] = await ops.journalQuery(w.id, { type: "account.saved", refs: [{ kind: "account", key: "instagram_brand_b" }], limit: 1 });
  expect(kindSet.details).toMatchObject({ kind: "sales", before: { kind: "" } });
  await expect(ops.accountSave(human, { key: "instagram_brand_b", kind: "shop" as never })).rejects.toThrow(/kind is one of/);
  expect(ops.accountKind(await ops.accountSave(human, { key: "instagram_brand_b", kind: "" }))).toBe("channel");

  // The password manager is named, never connected: which one and the vault, journalled with what was before.
  expect(await ops.passwordManagerGet(w.id)).toBeNull();
  expect((await ops.briefing(w.id)).passwords).toMatchObject({ manager: null, rule: expect.stringMatching(/Never ask for a password/) });
  await expect(ops.passwordManagerSet(human, { kind: "lastpass" })).rejects.toThrow(/one of/);
  await expect(ops.passwordManagerSet(human, { kind: "other" })).rejects.toThrow(/which password manager/);
  await expect(ops.passwordManagerSet(human, { kind: "1password", vault: "secret: x" })).rejects.toThrow(/password/);
  await ops.passwordManagerSet(human, { kind: "other", name: "KeePass" });
  expect(await ops.passwordManagerSet(human, { kind: "1password", name: "ignored", vault: "Co-founder" })).toEqual({ kind: "1password", name: "", vault: "Co-founder" });
  const [pmSet] = await ops.journalQuery(w.id, { type: "workspace.password_manager_set", limit: 1 });
  expect(pmSet).toMatchObject({ summary: "Sign-ins are kept in 1Password › Co-founder", details: { kind: "1password", vault: "Co-founder", before: { kind: "other", name: "KeePass" } } });
  // An account in it names its entry; the briefing and account_list hand it over, and one without its entry counts as open.
  await callAs("account_save", { key: "instagram_brand_b", vaultItem: "Instagram brand B" });
  expect((await ops.briefing(w.id)).passwords).toMatchObject({ manager: "1Password", vault: "Co-founder" });
  expect(((await ops.briefing(w.id)).accounts ?? []).find((x) => x.key === "instagram_brand_b")).toMatchObject({ signIn: "vault", vaultItem: "Instagram brand B" });
  expect((await callAs("account_list", {})).find((x: { key: string }) => x.key === "instagram_brand_b")).toMatchObject({ vaultItem: "Instagram brand B" });
  expect(ops.accountSignInOpen({ signIn: "vault", vaultItem: "" })).toBe(true);
  expect(ops.accountSignInOpen({ signIn: "vault", vaultItem: "Instagram brand B" })).toBe(false);
  const { vaultReference, vaultPath } = await import("../password-managers");
  expect(vaultPath(await ops.passwordManagerGet(w.id), "Instagram brand B")).toBe("1Password › Co-founder › Instagram brand B");
  expect(vaultReference(await ops.passwordManagerGet(w.id), "Instagram brand B")).toBe("op://Co-founder/Instagram brand B");
  expect(await ops.passwordManagerSet(human, { kind: "none", vault: "x" })).toEqual({ kind: "none", name: "", vault: "" });
  expect((await ops.briefing(w.id)).passwords).toMatchObject({ manager: null });

  // A timetable entry per account; a run counts for its account and hands it over.
  await expect(ops.scheduleSave(human, { title: "Post", recurrence: { freq: "daily", time: "08:00" }, accountKeys: ["nope"] })).rejects.toThrow(/No account/);
  const plan = await ops.scheduleSave(human, { title: "Post of the day A", recurrence: { freq: "daily", time: "08:00" }, roleKey: "content", accountKeys: ["instagram_brand_a"] });
  expect(plan.accountKeys).toEqual(["instagram_brand_a"]);
  const kept = await ops.scheduleSave(human, { id: plan.id, title: "Post of the day A", recurrence: { freq: "daily", time: "08:30" } });
  expect(kept.accountKeys).toEqual(["instagram_brand_a"]);
  const due = (await ops.scheduleDue(w.id, new Date(Date.now() + 86400_000))).dueNow.concat((await ops.scheduleDue(w.id)).upcoming).find((o) => o.scheduleId === plan.id)!;
  expect(due.accounts).toEqual(["instagram_brand_a"]);
  const run = await ops.runStart(agentCtx, plan.id, due.dueAt);
  expect(run.accounts).toEqual([expect.objectContaining({ key: "instagram_brand_a", handle: "@brand_a", purpose: "Young audience, playful", signIn: "agent" })]);
  const trail = await ops.journalQuery(w.id, { refs: [{ kind: "account", key: "instagram_brand_a" }], limit: 20 });
  expect(trail.map((e) => e.type)).toEqual(expect.arrayContaining(["account.saved", "schedule.saved", "schedule.started"]));
  expect((await ops.accountView(w.id)).find((x) => x.key === "instagram_brand_a")!.entries.map((e) => e.title)).toEqual(["Post of the day A"]);
  expect(await callAs("account_list", {})).toEqual(expect.arrayContaining([expect.objectContaining({ key: "instagram_brand_a", timetable: [expect.objectContaining({ id: plan.id })] })]));

  // The briefing hands a member its own accounts and those nobody was given.
  await ops.accountSave(human, { name: "Shop", service: "shopify" });
  await ops.accountSave(human, { name: "Helpdesk", service: "zendesk", roleKeys: ["support"] });
  expect(((await ops.briefing(w.id, "content")).accounts ?? []).map((x) => x.key).sort()).toEqual(["instagram_brand_a", "instagram_brand_b", "shop"]);
  expect(((await ops.briefing(w.id)).accounts ?? []).length).toBe(4);

  // Taking one off the list: the agent proposes, only the human's yes removes, and the entry stops naming it.
  const asked = await callAs("account_remove", { key: "instagram_brand_a", reason: "The brand was sold" });
  expect(asked).toMatchObject({ removed: false, proposed: true });
  await expect(ops.itemResolve(agentCtx, asked.id, "done", "yes")).rejects.toThrow(/Only the human/);
  expect((await ops.accountList(w.id)).map((x) => x.key)).toContain("instagram_brand_a");
  // While the proposal waits, the account says so instead of its own (now outdated) note.
  expect((await ops.accountView(w.id)).find((x) => x.key === "instagram_brand_a")!.removalProposed).toBe(asked.id);
  await ops.itemResolve(human, asked.id, "done", "");
  expect((await ops.accountList(w.id)).map((x) => x.key)).not.toContain("instagram_brand_a");
  expect((await ops.scheduleList(w.id)).find((p) => p.id === plan.id)!.accountKeys).toEqual([]);
  const [gone] = await ops.journalQuery(w.id, { type: "account.removed", refs: [{ kind: "account", key: "instagram_brand_a" }] });
  expect(gone).toMatchObject({ actor: "human:Test", details: { before: { handle: "@brand_a" }, timetableEntries: [plan.id] } });
  await expect(ops.accountRemovePropose(agentCtx, "instagram_brand_b", " ")).rejects.toThrow(/reason/);
  await close();

  // Removing a member takes it off its accounts; a direct removal by the human works at once.
  await ops.roleRemove(human, "support");
  expect((await ops.accountList(w.id)).find((x) => x.key === "helpdesk")!.roleKeys).toEqual([]);
  await ops.accountRemove(human, "helpdesk");
  await expect(ops.accountRemove(human, "helpdesk")).rejects.toThrow(/does not exist/);

  // The document "Accounts and material" no longer lists accounts; one still in its earlier wording is still a gap.
  const { KNOWLEDGE_TEMPLATES } = await import("../knowledge-templates");
  const tpl = KNOWLEDGE_TEMPLATES.find((k) => k.key === "accounts_and_assets")!;
  expect(tpl.body.en).toContain("kept under Accounts");
  const [doc] = await ops.docAddTemplates(human, ["accounts_and_assets"]);
  const unfilled = async () => (await ops.docList(w.id)).find((d) => d.id === doc.id)!.unfilled;
  expect(await unfilled()).toBe(true);
  await ops.docWrite(human, { id: doc.id, title: doc.title, body: tpl.earlier![0].en });
  expect(await unfilled()).toBe(true);
  await ops.docWrite(human, { id: doc.id, title: doc.title, body: "## Material\nLogo in Files, from May." });
  expect(await unfilled()).toBe(false);

  // A backup takes the accounts with it.
  expect((await ops.exportWorkspace(human)).tables.accounts.map((r) => r.key)).toEqual(expect.arrayContaining(["instagram_brand_b", "shop"]));
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
