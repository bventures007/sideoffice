import { expect, test } from "vitest";
import { mcpClient } from "../mcp";
import * as ops from "../ops";
import "./setup";

const company = async (id: string) => {
  const w = await ops.ensureWorkspace({ id: `u-team-${id}`, email: `team-${id}@shop.example` }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  for (const r of await ops.roleList(w.id)) await ops.roleRemove(human, r.key);
  return { w, human };
};
const leads = async (id: string) => Object.fromEntries((await ops.roleList(id)).map((r) => [r.key, r.reportsTo]));

test("Who leads whom: set by name or key, checked, journalled with what it was, and moved up when a lead goes", async () => {
  const { w, human } = await company("lead");
  await ops.roleSave(human, { key: "chief", name: "Chief of Staff", skillKeys: [] });
  await ops.roleSave(human, { key: "marketing", name: "Marketing", skillKeys: [], reportsTo: "chief of staff" });
  await ops.roleSave(human, { key: "texter", name: "Texter", skillKeys: [], reportsTo: "marketing" });
  await ops.roleSave(human, { key: "research", name: "Research", skillKeys: [] });
  expect(await leads(w.id)).toEqual({ chief: null, marketing: "chief", texter: "marketing", research: null });

  // Never itself, never somebody below it, never somebody who is not there.
  await expect(ops.roleEdit(human, { key: "chief", reportsTo: "chief" })).rejects.toThrow(/itself/);
  await expect(ops.roleEdit(human, { key: "chief", reportsTo: "Texter" })).rejects.toThrow(/already works under/);
  await expect(ops.roleEdit(human, { key: "chief", reportsTo: "Nobody" })).rejects.toThrow(/no team member/);

  // One member may be the main AI itself: one card with it, and its team directly below.
  await ops.roleEdit(human, { key: "chief", reportsTo: "founder" });
  await expect(ops.roleEdit(human, { key: "research", reportsTo: "founder" })).rejects.toThrow(/only one member/);
  expect(ops.teamTree(await ops.roleList(w.id))).toEqual({
    known: true, lead: "chief",
    top: [{ key: "marketing", under: [{ key: "texter", under: [] }] }],
    open: [{ key: "research", under: [] }],
  });

  // What is not named stays: another change keeps the lead, an empty one opens it again; the entry says what it was.
  await ops.roleEdit(human, { key: "marketing", description: "Finds customers" });
  expect((await leads(w.id)).marketing).toBe("chief");
  await ops.roleEdit(human, { key: "texter", reportsTo: "" });
  expect((await leads(w.id)).texter).toBeNull();
  const [entry] = await ops.journalQuery(w.id, { type: "role.saved", refs: [{ kind: "role", key: "texter" }], limit: 1 });
  expect(entry.details).toMatchObject({ reportsTo: null, before: { reportsTo: "marketing" } });

  // A lead that goes: its people move up, those of the main AI's own member to directly under the main AI.
  await ops.roleEdit(human, { key: "texter", reportsTo: "marketing" });
  await ops.roleRemove(human, "marketing");
  expect((await leads(w.id)).texter).toBe("chief");
  await ops.roleRemove(human, "chief");
  expect(await leads(w.id)).toEqual({ texter: "cofounder", research: null });
  const [gone] = await ops.journalQuery(w.id, { type: "role.removed", limit: 1 });
  expect(gone.details).toMatchObject({ before: { reportsTo: "founder" }, movedUp: { members: ["texter"], from: "chief", to: "cofounder" } });
});

test("The org chart loses nobody, whatever the rows say, and is unknown while nobody is placed", () => {
  const row = (key: string, reportsTo: string | null) => ({ key, reportsTo });
  expect(ops.teamTree([row("a", null), row("b", null)])).toMatchObject({ known: false, top: [], open: [{ key: "a" }, { key: "b" }] });
  expect(ops.teamTree([row("a", null), row("b", "a")])).toMatchObject({ known: true, open: [{ key: "a", under: [{ key: "b" }] }] });
  const odd = ops.teamTree([row("a", "b"), row("b", "a"), row("c", "gone"), row("d", "cofounder")]);
  expect(odd.top.map((n) => n.key)).toEqual(["d"]);
  expect(odd.open.flatMap((n) => [n.key, ...n.under.map((u) => u.key)]).sort()).toEqual(["a", "b", "c"]);
});

test("The move brings who leads whom in any order, and a correction sends only the name", async () => {
  const { w, human } = await company("move");
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const bots = { livesIn: "Grok", type: "bot" };
  const first = await ops.importBatch(grok, { ...bots, items: [
    { id: "b1", name: "Texter", text: "You write.", reportsTo: "Marketing" },
    { id: "b2", name: "Marketing", text: "You lead marketing.", reportsTo: "Chief of Staff" },
    { id: "b3", name: "Chief of Staff", text: "You lead the others.", reportsTo: "founder" },
    { id: "b4", name: "Offers", text: "You write offers.", reportsTo: "Sales" },
  ] });
  expect(await leads(w.id)).toEqual({ texter: "marketing", marketing: "chief_of_staff", chief_of_staff: "founder", offers: null });
  // The team stands in the order it came in, though the leads were set afterwards.
  expect((await ops.roleList(w.id)).map((r) => r.key)).toEqual(["texter", "marketing", "chief_of_staff", "offers"]);
  // A lead that is not here does not refuse the bot; it is said on the item.
  expect(first.items.find((i) => i.name === "Offers")).toMatchObject({ state: "created", note: expect.stringMatching(/no team member "Sales"/) });

  const again = await ops.importBatch(grok, { ...bots, items: [{ id: "b4", name: "Offers", reportsTo: "Marketing" }] });
  expect((await leads(w.id)).offers).toBe("marketing");
  const was = first.items.find((i) => i.name === "Offers")!;
  // Its instructions stay where they are and stay checked.
  expect(again.items[0]).toMatchObject({ state: "updated", target: was.target });
  expect(was.check).toBe("in_step");
  expect((await ops.mirrorList(w.id)).flatMap((p) => p.pieces).find((p) => p.name === "Offers")).toMatchObject({ state: "in_step" });
});

test("Agents set it with team_save and team_outline, and are asked for it once the team has three members", async () => {
  const { w, human } = await company("tools");
  const { client, close } = await mcpClient({ workspaceId: w.id, actor: "agent:Test", locale: "en" });
  const tool = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0].text);
  await ops.roleSave(human, { name: "Sales", skillKeys: [] });
  await ops.roleSave(human, { name: "Support", skillKeys: [] });
  expect(await ops.briefing(w.id)).not.toHaveProperty("teamOrder");
  await ops.roleSave(human, { name: "Books", skillKeys: [] });
  expect(await ops.briefing(w.id)).toHaveProperty("teamOrder");
  expect(await tool("team_save", { key: "sales", reports_to: "cofounder", reason: "The founder said so" })).toMatchObject({ key: "sales", reportsTo: "cofounder" });
  expect(await ops.briefing(w.id)).not.toHaveProperty("teamOrder");
  await tool("team_outline", { members: [{ name: "Offers", does: "Writes offers", reportsTo: "Closer" }, { name: "Closer", does: "Closes", reportsTo: "Sales" }], reason: "Agreed" });
  expect(await leads(w.id)).toMatchObject({ offers: "closer", closer: "sales", support: null });
  expect((await tool("team_list", {})).find((r: { key: string }) => r.key === "closer")).toMatchObject({ reportsTo: "sales" });
  await close();
});

test("An agent steers by the figures of its skills and projects that have a target, the furthest from it first", async () => {
  const w = await ops.ensureWorkspace({ id: "u-agent-kpis", email: "agent-kpis@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agent = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  for (const key of ["visits", "clicks", "cost", "calls", "followers", "elsewhere"]) await ops.kpiUpsert(human, { key, name: key, direction: key === "cost" ? "down" : "up" });
  await ops.skillSave(human, { key: "reach", name: "Reach", summary: "Reach", body: "Post", kpis: ["visits", "clicks", "cost", "calls", "followers"] });
  await ops.roleSave(human, { name: "Marketing", skillKeys: ["reach"] });
  await ops.roleSave(human, { name: "Books", skillKeys: [] });
  await ops.kpiRecord(human, "visits", 148, new Date(Date.now() - 86400_000));
  await ops.kpiRecord(human, "visits", 144);
  const keys = async (role?: string) => (await ops.agentKpisBrief(w.id, role))?.kpis.map((k) => k.key) ?? null;
  // Linked by its skill, but without a target there is nothing to steer by.
  expect(await keys("marketing")).toBeNull();
  expect(await ops.briefing(w.id, "marketing")).not.toHaveProperty("yourKpis");
  // A target is all it takes.
  await ops.kpiSetTarget(human, "visits", 1000);
  expect((await ops.briefing(w.id, "marketing")).yourKpis).toMatchObject({ kpis: [{ key: "visits", value: 144, target: 1000, onTarget: false, before: 148, trend: "worsening" }] });
  expect(await keys("books")).toBeNull();

  // At most three: furthest from its target first, one without a value before one that holds. Down is better for cost.
  await ops.kpiSetTarget(human, "cost", 10);
  await ops.kpiRecord(human, "cost", 12);
  await ops.kpiSetTarget(human, "calls", 5);
  await ops.kpiSetTarget(human, "clicks", 5);
  await ops.kpiRecord(human, "clicks", 9);
  expect(await keys("marketing")).toEqual(["visits", "cost", "calls"]);
  // The desk shows the same first, then the others, those without a target last; each with its values.
  const { figures } = await ops.memberView(w.id, "marketing");
  expect(figures.map((k) => k.key)).toEqual(["visits", "cost", "calls", "clicks", "followers"]);
  expect(figures[0].points.map((p) => p.value)).toEqual([148, 144]);
  // Whether the founder marked it for the desk goes with it.
  await ops.kpiSetDesk(human, "visits", true);
  expect((await ops.memberView(w.id, "marketing")).figures.map((k) => k.onDesk)).toEqual([true, false, false, false, false]);

  // The main AI steers by the whole company's, and so does the member that is the main AI itself.
  await ops.kpiSetTarget(human, "elsewhere", 100);
  await ops.kpiRecord(human, "elsewhere", 1);
  expect(await keys()).toEqual(["elsewhere", "visits", "cost"]);
  expect((await ops.memberView(w.id, "cofounder")).figures.map((k) => k.key)).toEqual(["elsewhere", "visits", "cost"]);
  await ops.roleSave(human, { name: "Chief", skillKeys: [], reportsTo: "founder" });
  expect(await keys("chief")).toEqual(["elsewhere", "visits", "cost"]);
  expect((await ops.memberView(w.id, "chief")).figures.map((k) => k.key)).toEqual(["elsewhere", "visits", "cost"]);
  const { client, close } = await mcpClient(agent);
  const small = JSON.parse(((await client.callTool({ name: "briefing", arguments: {} })).content as { text: string }[])[0].text);
  expect(small).toMatchObject({ yourKpis: { kpis: [{ key: "elsewhere" }, { key: "visits" }, { key: "cost", better: "lower" }] } });
  await close();

  // A run carries the figures of the member it belongs to, whoever starts it.
  const plan = await ops.scheduleSave(human, { title: "Post daily", recurrence: { freq: "daily", time: "08:00" }, instructions: "Post", roleKey: "marketing" });
  const due = (await ops.scheduleOccurrences(w.id, new Date(Date.now() - 86400_000), new Date(Date.now() + 86400_000))).find((o) => o.scheduleId === plan.id)!;
  expect(await ops.runStart(agent, plan.id, due.dueAt)).toMatchObject({ yourKpis: { kpis: [{ key: "visits" }, { key: "cost" }, { key: "calls" }] } });
  // A project's figure counts too.
  const project = await ops.projectSave(human, { title: "More of it", kpi: "elsewhere", kpiTarget: 100, steps: [{ title: "Begin" }] });
  await ops.taskGive(agent, { to: "books", title: "Look into it", project: project.id });
  expect(await keys("books")).toEqual(["elsewhere"]);
});
