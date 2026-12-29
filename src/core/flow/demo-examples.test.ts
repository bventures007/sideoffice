import { expect, test } from "vitest";
import * as ops from "../ops";
import { timetableReported } from "./demo-timetable";
import "./setup";

test("The sandbox can be any of the examples, each a month of one company whose story, figures and desk agree", async () => {
  const { DEMO_COMPANIES } = await import("../demo-companies");
  const { demoStory } = await import("../demo-stories");
  // DEMO_ONLY=<key> builds one of them, while that one is being written.
  for (const [n, [example, c]] of Object.entries(DEMO_COMPANIES).filter(([k]) => !process.env.DEMO_ONLY || k === process.env.DEMO_ONLY).entries()) {
    const user = { id: `u-example-${n}` };
    const builtAt = Date.now();
    const play = await ops.playgroundCreate(user, "de", example as keyof typeof DEMO_COMPANIES);
    expect(play).toMatchObject({ name: c.company.de, pack: c.pack, locale: "de", access: "active" });
    expect(await ops.playgroundExample(user.id)).toBe(example);
    // Built through the ordinary functions: the journal is sealed and the state is what the journal says.
    expect(await ops.journalVerify(play.id)).toMatchObject({ intact: true, unsealed: 0 });
    expect(await ops.stateCheck(play.id)).toMatchObject({ matches: true });
    // The journey is the example's story, every stage measured, and the plan's path on its figure.
    const story = demoStory(example, c.stages)!;
    const journey = await ops.journeyList(play.id);
    const [main, second] = (await ops.journeysOf(play.id)).filter((j) => !j.leadsInto);
    expect(journey.filter((st) => st.journeyKey === main.key).sort((a, b) => a.position - b.position).map((st) => st.name)).toEqual(story.stages.map((st) => st.name.de));
    // A second side, where the example has one, is a journey of its own with its own main character.
    if (c.secondJourney) expect(second).toMatchObject({ template: c.secondJourney.template, cast: expect.objectContaining({ who: c.secondJourney.cast.who.de }) });
    // Every stage is told and fits; the main journey's are measured. Its ways in lead into one of its stages.
    expect(journey.every((st) => st.confirmedAt)).toBe(true);
    expect(journey.filter((st) => st.journeyKey === main.key).every((st) => st.kpiKey)).toBe(true);
    const doors = (await ops.journeysOf(play.id)).filter((j) => j.leadsInto);
    expect(doors.map((j) => j.name)).toEqual((story.doors ?? []).map((d) => d.name.de));
    expect(doors.every((j) => journey.some((st) => st.key === j.leadsInto && st.journeyKey === main.key))).toBe(true);
    // Each way in counts how many come through it, at its last stage, with a month of values.
    const doorFigs = (await ops.journeyView(play.id)).journeys.filter((j) => j.leadsInto).map((j) => j.stages.at(-1)?.kpi ?? null);
    if (c.doorFigures) expect(doorFigs.map((k) => k?.key)).toEqual(c.doorFigures.map((f) => f.key));
    if (c.doorFigures) expect(doorFigs.every((k) => k && k.value !== null)).toBe(true);
    // Every figure on the desk exists and has a value; the plan's figures are what the KPIs say.
    const kpis = await ops.kpiOverview(play.id);
    for (const key of c.desk) expect(kpis.find((k) => k.key === key)?.history.length, key).toBeGreaterThan(0);
    for (const f of c.series) expect(kpis.find((k) => k.key === f.kpi)?.history.at(-1)?.value, f.kpi).toBe(f.to);
    // Projects: the finished ones closed with what came of them, the others open with their stage.
    const projects = await ops.projectList(play.id);
    expect(projects.filter((p) => p.status === "done").length).toBe(c.projects.filter((p) => p.result).length);
    expect(projects.filter((p) => p.status === "open").length).toBe(c.projects.filter((p) => !p.result).length);
    // What waits for the founder this morning, and what the founder asked.
    const waiting = await ops.itemList(play.id, "to_human", "open");
    for (const it of c.open) expect(waiting.map((i) => i.title)).toContain(it.title.de);
    expect((await ops.itemList(play.id, "to_agent", "open")).map((i) => i.title)).toContain(c.task.de);
    // The team at work this morning: each member the story names sits at its task, and a question names who asks.
    const office = await ops.teamOffice(play.id);
    for (const w of c.atWork ?? []) if (w.working) expect(office.members.find((m) => m.key === w.by)?.doing, w.by).toMatchObject({ kind: "working", title: w.title.de });
    // Where the company keeps a timetable of its own, each entry is on it with its last run reported.
    await timetableReported(play.id, c.timetable ?? [], builtAt);
    // An archived mailbox shows mail in every state, says who sent each, and is asked for by no tick.
    if (c.mails) {
      const { messages: shown } = await ops.mailAppList(play.id, {});
      expect(shown).toHaveLength(c.mails.threads.filter((th) => !th.newsletter).flatMap((th) => th.mails).length);
      const open = (await ops.mailAppList(play.id, { unanswered: true })).messages;
      expect(open.map((m) => m.threadId)).toEqual(["demo-leihlinse", "demo-tragwerk", "demo-arslan"]);
      expect(open.map((m) => Boolean(m.readAt))).toEqual([false, true, true]);
      expect(shown.some((m) => m.direction === "out" && m.replied) && shown.some((m) => m.direction === "out" && !m.replied) && shown.some((m) => m.answered)).toBe(true);
      const senders = await ops.mailSentBy(play.id, shown.filter((m) => m.direction === "out").map((m) => m.providerId));
      expect([...senders.values()].filter((v) => v.by === "unknown")).toEqual([]);
      expect(senders.get("demo-lindenhof-1")).toEqual({ by: "you" });
      const invoice = open[0];
      expect(new TextDecoder().decode((await ops.mailAttachmentBytes(play.id, invoice.id, 0)).bytes.slice(0, 8))).toBe("%PDF-1.4");
      expect((await ops.mailImportsDue(100)).filter((i) => i.workspaceId === play.id)).toEqual([]);
    }
    // A placed team opens as an organigram.
    if (c.placed) expect(ops.teamTree(await ops.roleList(play.id)).known).toBeTruthy();
    expect(waiting.filter((i) => c.open.some((it) => it.title.de === i.title)).every((i) => i.fromRole)).toBe(true);
    // The property management runs its cases by mail: partners and units to match a
    // report to, a case waiting for a craftsman, and a repair above the limit waiting for the founder's yes.
    if (example === "property_management") {
      expect((await ops.recordQuery(play.id, "partner", {})).length).toBe(5);
      // A report is matched through its sender: the tenant is a contact, and the unit names them only by key.
      const [tenant] = await ops.contactFind(play.id, "a.yilmaz@example.org");
      expect((await ops.contactConnected(play.id, tenant.key)).roles.filter((r) => r.contract === "unit").map((r) => r.key)).toEqual(["ahornweg-14-3l"]);
      expect(JSON.stringify((await ops.recordQuery(play.id, "unit", {})).map((r) => r.data))).not.toMatch(/@|Yilmaz/);
      expect((await ops.recordQuery(play.id, "service_case", { status: "waiting_for_partner" })).map((r) => r.key)).toContain("ahornweg-14-3l:dusche");
      const pump = await ops.journalQuery(play.id, { refs: [{ kind: "service_case", key: "bergstrasse-8:hebeanlage" }], limit: 20 });
      expect(pump.map((e) => e.type)).toEqual(expect.arrayContaining(["service_case.saved", "work_order.saved", "inbox.approval.created"]));
    }
    // The team kept each other up to date in its room, and in the room of a project still open; one line became a task.
    const reader = { workspaceId: play.id, actor: "human:reader", locale: "de" as const };
    const teamRoom = await ops.roomRead(reader, { on: { kind: "team" } }, { last: 50 });
    expect(teamRoom.lines.map((l) => l.text)).toEqual([...c.talk.team].sort((a, b) => b.hoursAgo - a.hoursAgo).map((l) => l.text.de));
    expect(teamRoom.lines.some((l) => l.mentions.includes("founder"))).toBe(true);
    expect(teamRoom.lines.filter((l) => l.taskId).length).toBe(c.talk.team.filter((l) => l.task).length);
    // Each line carries the time it was said in the story, not the moment the sandbox was built.
    expect(teamRoom.lines.map((l) => l.at.getTime())).toEqual([...teamRoom.lines.map((l) => l.at.getTime())].sort((x, y) => x - y));
    expect(new Set(teamRoom.lines.map((l) => l.at.getTime())).size).toBe(teamRoom.lines.length);
    const talkedIn = projects.find((p) => p.title === c.projects[c.talk.project.project].title.de)!;
    expect(talkedIn.status).toBe("open");
    expect((await ops.roomRead(reader, { on: { kind: "project", key: talkedIn.id } }, { last: 50 })).lines.length).toBe(c.talk.project.lines.length);
    // Every room shows its desk: a board as its keeper left it, what is pinned (lines, the tasks made of them, figures,
    // a stage) and the document written for it among its material.
    const projectRoom = (await ops.roomRead(reader, { on: { kind: "project", key: talkedIn.id } })).room!.id;
    const wallOf = async (id: string | null, w: (typeof c.talk)["teamWall"]) => {
      const view = await ops.roomView(reader, id ? { room: id } : { team: true });
      expect(view.board?.sections.map((x) => x.items.length)).toEqual([w.board.agreed.length, w.board.open.length, w.board.next.length]);
      expect(view.board?.sections[0].items).toEqual(w.board.agreed.map((p) => p.de));
      expect(view.pins.filter((p) => p.kind === "line").map((p) => Number(p.key))).toEqual(w.lines ?? []);
      expect(view.pins.filter((p) => p.kind === "kpi").map((p) => p.key)).toEqual(w.kpis ?? []);
      expect(view.pins.filter((p) => p.kind === "stage").length).toBe(w.stage === undefined ? 0 : 1);
      if (w.document) expect(view.material.map((m) => m.title)).toContain(w.document.title.de);
      if (w.document) expect(view.pins.filter((p) => p.kind === "document").map((p) => p.label)).toEqual([w.document.title.de]);
      return view;
    };
    const teamView = await wallOf(null, c.talk.teamWall);
    expect(teamView.pins.filter((p) => p.kind === "task").length).toBe(c.talk.teamWall.lines!.filter((n) => [...c.talk.team].sort((a, b) => b.hoursAgo - a.hoursAgo)[n - 1].task).length);
    await wallOf(projectRoom, c.talk.project.wall);
    // Beside them, rooms the co-founder made: standing working groups for some of the team, and a contact's room with a guest from
    // outside, whose AI wrote there; each line in its room, its tasks made, and only who is in it named.
    const overview = await ops.roomOverview(reader);
    expect(c.talk.rooms.some((r) => r.title) && c.talk.rooms.some((r) => r.guest)).toBe(true);
    // Rooms of two, where two members worked something out and the founder reads along; answers in their threads.
    for (const p of c.talk.pairs ?? []) {
      const pair = overview.find((o) => o.on === "pair" && o.key === [...p.with].sort().join("+"));
      expect(pair, p.with.join("+")).toBeDefined();
      const lines = (await ops.roomRead(reader, { room: pair!.id }, { last: 50 })).lines;
      expect(lines.map((l) => l.replyTo)).toEqual([...p.lines].sort((a, b) => b.hoursAgo - a.hoursAgo).map((l) => l.reply ?? null));
    }
    for (const r of c.talk.rooms) {
      const [contact] = r.contact ? await ops.contactFind(play.id, r.contact.email, { limit: 1 }) : [];
      const room = r.title ? overview.find((o) => o.on === "free" && o.title === r.title!.de) : overview.find((o) => o.on === "contact" && o.key === contact?.key);
      expect(room, r.title?.de ?? r.contact?.name).toBeDefined();
      expect([...(room!.members ?? [])].sort()).toEqual([...r.members].sort());
      const read = await ops.roomRead(reader, { room: room!.id }, { last: 50 });
      expect(read.room?.wake).toBe(r.wakeAll ? "all" : "mentions");
      expect(read.lines.map((l) => l.text)).toEqual([...r.lines].sort((a, b) => b.hoursAgo - a.hoursAgo).map((l) => l.text.de));
      expect(read.lines.filter((l) => l.taskId).length).toBe(r.lines.filter((l) => l.task).length);
      expect(read.lines.filter((l) => l.guest).length).toBe(r.lines.filter((l) => l.by === "guest").length);
      // Every name written is someone in the room, so each one wakes.
      for (const l of read.lines) expect(l.mentions.length, l.text).toBe((l.text.match(/@[a-z_]+/g) ?? []).length);
      await wallOf(room!.id, r.wall);
      if (r.guest) expect(await ops.roomGuests(play.id, room!.id)).toEqual([expect.objectContaining({ email: r.guest.email, accessId: expect.any(String) })]);
    }
    // It is set up, whatever day of the week it is built, and no run is left without a report.
    expect((await ops.settlingIn(play.id)).open).toBe(0);
    expect((await ops.scheduleDue(play.id)).unfinished).toEqual([]);
    await ops.playgroundRemove(user.id);
  }
}, 240_000);
