import { expect, test } from "vitest";
import { mcpClient } from "../mcp";
import * as ops from "../ops";
import { messages } from "../messages";
import { CREDITS } from "../plans";
import { PNG_B64 } from "./setup";

test("Journey: the steps a customer goes through, with a KPI each, paths in three scenarios set by the human", async () => {
  const w = await ops.ensureWorkspace({ id: "u-journey", email: "journey@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.kpiUpsert(human, { key: "self_checks", name: "Self-checks started", direction: "up" });
  await ops.kpiUpsert(human, { key: "consult_requests", name: "Consultation requests", direction: "up" });
  await ops.kpiUpsert(human, { key: "cost_per_lead", name: "Cost per lead", unit: "€", direction: "down" });

  // The human adds steps; the agent adds one through its tool, at a place of its choosing, and changes only what it passes.
  const first = await ops.journeyStageSave(human, { name: "First thought", need: "Words for the wish", signal: "Starts the self-check", signalStrength: "interest", kpi: "self_checks" });
  expect(first).toMatchObject({ key: "first_thought", position: 0, evidence: "assumed" });
  await ops.journeyStageSave(human, { name: "Active search", signal: "Asks for a consultation", signalStrength: "buying", kpi: "consult_requests" });
  const { client, close } = await mcpClient(agentCtx);
  const callAs = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0].text);
  expect(await callAs("journey_save", { name: "Looking around", position: 1, offer: "Budget calculator", signal: "Saves a search alert", signalStrength: "contact" })).toMatchObject({ key: "looking_around", position: 1 });
  expect((await ops.journeyList(w.id)).map((r) => r.key)).toEqual(["first_thought", "looking_around", "active_search"]);
  await callAs("journey_save", { key: "first_thought", evidence: "seen" });
  expect((await ops.journeyList(w.id))[0]).toMatchObject({ need: "Words for the wish", evidence: "seen", kpiKey: "self_checks" });
  // Moving a step renumbers the others, and the journal keeps the order before and after.
  await ops.journeyStageSave(human, { key: "active_search", position: 0 });
  expect((await ops.journeyList(w.id)).map((r) => [r.key, r.position])).toEqual([["active_search", 0], ["first_thought", 1], ["looking_around", 2]]);
  const [moved] = await ops.journalQuery(w.id, { type: "journey.stage_saved", refs: [{ kind: "stage", key: "active_search" }] });
  expect(moved.details).toMatchObject({ order: ["active_search", "first_thought", "looking_around"], orderBefore: ["first_thought", "looking_around", "active_search"], before: { position: 2 } });
  await ops.journeyStageSave(human, { key: "active_search", position: 9 });

  // What it refuses: no name, an unknown KPI, a strength that is not one.
  await expect(ops.journeyStageSave(human, { need: "x" })).rejects.toThrow(/name/);
  await expect(ops.journeyStageSave(human, { name: "Decision", kpi: "nope" })).rejects.toThrow(/No KPI/);
  await expect(ops.journeyStageSave(human, { name: "Decision", signalStrength: "maybe" as never })).rejects.toThrow(/signalStrength/);

  // Any object belongs to a step by a field `stage`, whatever its contract says; the customer journey counts them.
  await ops.contractUpsert(human, "lead", { type: "object", properties: { name: { type: "string" } } }, "A person interested");
  await ops.recordUpsert(agentCtx, "lead", "anna", { name: "Anna", stage: "looking_around" });
  await ops.recordUpsert(agentCtx, "lead", "ben", { name: "Ben", stage: "looking_around" });

  // A path: the agent proposes, the platform checks it the way it checks the human, and only the yes sets it.
  const month = new Date().toISOString().slice(0, 7);
  const next = ops.kpiRamp({ kpi: "consult_requests", scenario: "base", from: month, to: month, start: 10, end: 10 });
  expect(ops.kpiRamp({ kpi: "self_checks", scenario: "base", from: "2027-01", to: "2027-04", start: 100, end: 160 }).map((c) => c.value)).toEqual([100, 120, 140, 160]);
  await expect(ops.kpiTargetsSet(agentCtx, next)).rejects.toThrow(/Only the human/);
  await expect(ops.kpiTargetsPropose(agentCtx, [{ kpi: "consult_requests", period: month, scenario: "worst", value: 20 }, { kpi: "consult_requests", period: month, scenario: "base", value: 10 }], "From the goal")).rejects.toThrow(/worst case/);
  await expect(ops.kpiTargetsPropose(agentCtx, [{ kpi: "cost_per_lead", period: month, scenario: "best", value: 30 }, { kpi: "cost_per_lead", period: month, scenario: "base", value: 20 }], "x")).rejects.toThrow(/lower is better/);
  await expect(ops.kpiTargetsPropose(agentCtx, [{ kpi: "consult_requests", period: "2027-13", scenario: "base", value: 1 }], "x")).rejects.toThrow(/YYYY-MM/);
  await expect(ops.kpiTargetsPropose(agentCtx, [{ kpi: "consult_requests", period: "2099-01", scenario: "base", value: 1 }], "x")).rejects.toThrow(/out of reach/);
  await expect(ops.kpiTargetsPropose(agentCtx, [{ kpi: "nope", period: month, scenario: "base", value: 1 }], "x")).rejects.toThrow(/No KPI/);
  const asked = await callAs("kpi_targets_propose", { targets: [{ kpi: "consult_requests", period: month, scenario: "worst", value: 6 }, { kpi: "consult_requests", period: month, scenario: "base", value: 10 }, { kpi: "consult_requests", period: month, scenario: "best", value: 15 }, { kpi: "self_checks", period: month, scenario: "base", value: 100 }], reason: "From 120 customers in three years, see the plan calculation" });
  expect(asked).toMatchObject({ set: false, proposed: true, values: 4 });
  expect((await ops.itemGet(w.id, asked.id))!.body).toContain("Consultation requests, base case");
  expect(await ops.kpiPaths(w.id)).toEqual([]);
  await expect(ops.itemResolve(agentCtx, asked.id, "done", "yes")).rejects.toThrow(/Only the human/);
  await ops.itemResolve(human, asked.id, "done", "");
  const [path] = await ops.kpiPaths(w.id, { key: "consult_requests" });
  expect(path.path).toEqual([expect.objectContaining({ period: month, worst: 6, base: 10, best: 15, actual: null })]);
  const [set] = await ops.journalQuery(w.id, { type: "kpi.targets_set", refs: [{ kind: "kpi", key: "consult_requests" }] });
  expect(set).toMatchObject({ actor: "human:Test", details: { before: [], path: expect.arrayContaining([expect.objectContaining({ scenario: "base", value: 10 })]) } });

  // This month's base case is the KPI's target; the value stands against the band.
  await ops.kpiRecord(agentCtx, "consult_requests", 4);
  await ops.kpiRecord(agentCtx, "self_checks", 90);
  const overview = (await ops.kpiOverview(w.id)).find((k) => k.key === "consult_requests")!;
  expect(overview).toMatchObject({ target: 10, ownTarget: null, band: { worst: 6, base: 10, best: 15 } });
  const viewAll = await callAs("journey_read", {});
  const view = { ...viewAll.journeys[0], furthestBelow: viewAll.furthestBelow };
  expect(view.stages.map((st: { key: string }) => st.key)).toEqual(["first_thought", "looking_around", "active_search"]);
  expect(view.stages[1].objects).toEqual([{ contract: "lead", count: 2 }]);
  expect(view.stages[2].kpi).toMatchObject({ value: 4, standing: "below_worst", target: 10 });
  expect(view.stages[0].kpi).toMatchObject({ value: 90, standing: "below_base" });
  expect(view.furthestBelow).toBe("active_search");
  expect(ops.bandStanding(16, { period: month, worst: 6, base: 10, best: 15 }, "up")).toBe("above_best");
  expect(ops.bandStanding(10, { period: month, worst: 6, base: 10, best: 15 }, "up")).toBe("on_base");
  expect(ops.bandStanding(25, { period: month, worst: 40, base: 20, best: 10 }, "down")).toBe("below_base");
  const brief = await ops.briefing(w.id);
  expect(brief.journey).toMatchObject({ furthestBelow: "active_search", journeys: [expect.objectContaining({ stages: expect.arrayContaining([expect.objectContaining({ key: "active_search", kpi: "consult_requests", standing: "below_worst" })]) })] });
  expect((await ops.experience(w.id)).offTarget).toEqual(expect.arrayContaining([expect.objectContaining({ key: "consult_requests", target: 10, latest: 4 })]));

  // The human sets a path directly, and null takes a value away.
  await ops.kpiTargetsSet(human, [{ kpi: "consult_requests", period: month, scenario: "best", value: null }]);
  expect((await ops.kpiPaths(w.id, { key: "consult_requests" }))[0].path[0]).toMatchObject({ best: null, base: 10 });

  // Taking a step out: the agent proposes, the yes removes it, the objects keep their key.
  const removal = await callAs("journey_remove", { key: "looking_around", reason: "Merged into the first thought" });
  expect(removal).toMatchObject({ removed: false, proposed: true });
  expect((await ops.itemGet(w.id, removal.id))!.body).toContain("2 object(s)");
  await ops.itemResolve(human, removal.id, "done", "");
  expect((await ops.journeyList(w.id)).map((r) => [r.key, r.position])).toEqual([["first_thought", 0], ["active_search", 1]]);
  const trail = await ops.journalQuery(w.id, { refs: [{ kind: "stage", key: "looking_around" }], limit: 20 });
  expect(trail.map((e) => e.type)).toEqual(expect.arrayContaining(["journey.stage_saved", "journey.removal_proposed", "journey.stage_removed", "lead.saved"]));
  await expect(ops.journeyStageRemovePropose(agentCtx, "first_thought", " ")).rejects.toThrow(/reason/);
  await expect(ops.journeyStageRemove(human, "looking_around")).rejects.toThrow(/does not exist/);
  await close();

  // A backup takes the customer journey and the paths with it.
  const backup = await ops.exportWorkspace(human);
  expect(backup.tables.journeyStages.map((r) => r.key)).toEqual(expect.arrayContaining(["first_thought", "active_search"]));
  expect(backup.tables.kpiTargets.length).toBe(3);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("Journey: a step watches as many figures, projects, campaigns and experiments as it needs", async () => {
  const w = await ops.ensureWorkspace({ id: "u-journey-many", email: "journey-many@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  for (const key of ["alerts", "reach", "cost_per_lead", "calculator_starts"]) await ops.kpiUpsert(human, { key, name: key, direction: key === "cost_per_lead" ? "down" : "up" });

  // One figure for the transition, any number of further ones; the transition's is not watched twice.
  const stage = await ops.journeyStageSave(human, { name: "Looking around", kpi: "alerts", kpis: ["reach", "cost_per_lead", "calculator_starts", "alerts", "reach"] });
  expect(stage).toMatchObject({ kpiKey: "alerts", kpiKeys: ["reach", "cost_per_lead", "calculator_starts"] });
  await expect(ops.journeyStageSave(human, { key: "looking_around", kpis: ["nope"] })).rejects.toThrow(/No KPI/);
  await ops.journeyStageSave(agentCtx, { key: "looking_around", need: "Orientation" });
  expect((await ops.journeyList(w.id))[0].kpiKeys).toEqual(["reach", "cost_per_lead", "calculator_starts"]);
  await ops.kpiRecord(agentCtx, "reach", 1200);
  await ops.kpiRecord(agentCtx, "cost_per_lead", 14);
  const month = new Date().toISOString().slice(0, 7);
  await ops.kpiTargetsSet(human, [{ kpi: "cost_per_lead", period: month, scenario: "worst", value: 20 }, { kpi: "cost_per_lead", period: month, scenario: "base", value: 12 }]);

  // Projects name the step they work on, set when planned or later; the journal finds them under the step.
  const p1 = await ops.projectSave(agentCtx, { title: "Budget calculator", stage: "looking_around", steps: [{ title: "Build it" }] });
  const p2 = await ops.projectSave(agentCtx, { title: "Search alert", steps: [{ title: "Set it up" }] });
  await expect(ops.projectSave(agentCtx, { title: "X", stage: "nope", steps: [{ title: "a" }] })).rejects.toThrow(/no step "nope"/);
  await ops.projectSetStage(human, p2.id, "looking_around");
  expect((await ops.projectGet(w.id, p2.id))!).toMatchObject({ stage: "looking_around", title: "Search alert", steps: [expect.objectContaining({ title: "Set it up" })] });

  // Campaigns and experiments come from the library in every collection, each carrying its step.
  await ops.contractAddTemplates(human, ["campaign", "experiment"]);
  for (const i of [1, 2, 3]) await ops.recordUpsert(agentCtx, "campaign", `newsletter:2026-1${i}`, { kind: "newsletter", status: "planned", subject: `Issue ${i}`, stage: "looking_around" });
  for (const i of [1, 2]) await ops.recordUpsert(agentCtx, "experiment", `alert-copy-${i}`, { idea: "Shorter copy", measure: "alerts", status: "running", stage: "looking_around" });

  const [view] = (await ops.journeyView(w.id)).stages;
  expect(view.figures.map((k) => k.key)).toEqual(["reach", "cost_per_lead", "calculator_starts"]);
  expect(view.figures[1]).toMatchObject({ value: 14, target: 12, standing: "below_base" });
  expect(view.projects.map((p) => p.title).sort()).toEqual(["Budget calculator", "Search alert"]);
  expect(view.objects).toEqual(expect.arrayContaining([{ contract: "campaign", count: 3 }, { contract: "experiment", count: 2 }]));
  const trail = await ops.journalQuery(w.id, { refs: [{ kind: "stage", key: "looking_around" }], limit: 50 });
  expect(trail.filter((e) => e.type === "project.saved").length).toBe(2);
  expect(trail.some((e) => e.details && (e.details as { projectId?: string }).projectId === p1.id)).toBe(true);

  // The tools say the same, and the removal proposal counts projects too.
  const { client, close } = await mcpClient(agentCtx);
  const callAs = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0].text);
  expect((await callAs("journey_save", { key: "looking_around", kpis: ["reach"] })).kpis).toEqual(["reach"]);
  const read = (await callAs("journey_read", {})).journeys[0];
  expect(read.stages[0]).toMatchObject({ figures: [expect.objectContaining({ key: "reach" })], projects: expect.arrayContaining([expect.objectContaining({ title: "Search alert" })]) });
  const asked = await callAs("journey_remove", { key: "looking_around", reason: "test" });
  expect((await ops.itemGet(w.id, asked.id))!.body).toContain("5 object(s) and 2 open goal(s)");
  await close();
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("Journey: from a step, the human adds a figure and asks the co-founder for work on it", async () => {
  const w = await ops.ensureWorkspace({ id: "u-journey-add", email: "journey-add@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.kpiUpsert(human, { key: "alerts", name: "Alerts" });
  await ops.journeyStageSave(human, { name: "Looking around" });

  // The first figure becomes the transition's; the next is watched beside it, one of the library added on the way.
  expect(await ops.journeyStageAddKpi(human, "looking_around", "alerts")).toMatchObject({ kpiKey: "alerts", kpiKeys: [] });
  expect(await ops.journeyStageAddKpi(human, "looking_around", "return_rate")).toMatchObject({ kpiKey: "alerts", kpiKeys: ["return_rate"] });
  expect((await ops.kpiOverview(w.id)).map((k) => k.key)).toContain("return_rate");
  expect(await ops.journeyStageAddKpi(human, "looking_around", "alerts")).toMatchObject({ kpiKeys: ["return_rate"] });
  await expect(ops.journeyStageAddKpi(human, "looking_around", "nope")).rejects.toThrow(/No KPI/);
  await expect(ops.journeyStageAddKpi(human, "nope", "alerts")).rejects.toThrow(/does not exist/);

  // A task names the step, so the co-founder's work for it carries the key, and the step's history shows it.
  const task = await ops.journeyTask(human, "looking_around", "Plan two experiments\nMore saved alerts, please");
  expect(task).toMatchObject({ direction: "to_agent", kind: "task", title: "Plan two experiments" });
  expect(task.body).toContain("More saved alerts, please");
  expect(task.body).toContain("stage: looking_around");
  const trail = await ops.journalQuery(w.id, { refs: [{ kind: "stage", key: "looking_around" }], limit: 20 });
  expect(trail.some((e) => e.type?.startsWith("inbox."))).toBe(true);
  await expect(ops.journeyTask(human, "looking_around", "  ")).rejects.toThrow(/Say what/);
  // The step shows what was asked of the co-founder while it is open, and no longer once it is done.
  expect((await ops.journeyView(w.id)).stages[0].tasks).toEqual([expect.objectContaining({ id: task.id, title: "Plan two experiments" })]);
  await ops.itemResolve({ ...human, actor: "agent:Test" }, task.id, "done", "Two experiments planned");
  expect((await ops.journeyView(w.id)).stages[0].tasks).toEqual([]);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("Customer journey: the story is built one scene at a time, looked at, reviewed every few stages, and drawn from one prompt", async () => {
  const w = await ops.ensureWorkspace({ id: "u-journey-build", email: "journey-build@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Test", locale: "de" as const };
  const step = async () => (await ops.journeyBuild(w.id)).step;

  // First the main character; without it every picture would show someone else.
  expect(await step()).toBe("cast");
  await expect(ops.journeyCastSave(human, { look: "Brille" })).rejects.toThrow(/who the main character is/);
  expect(await ops.journeyCastSave(human, { who: "Jonas, 34", look: "Runde Brille, gelber Pullover" })).toEqual({ who: "Jonas, 34", look: "Runde Brille, gelber Pullover", world: "" });
  expect(await ops.journeyCastSave(agentCtx, { world: "Kleine Stadtwohnung" })).toMatchObject({ who: "Jonas, 34", world: "Kleine Stadtwohnung" });
  const [castEntry] = await ops.journalQuery(w.id, { type: "journey.saved", limit: 1 });
  expect(castEntry.details).toMatchObject({ key: "der_kunde", cast: { world: "Kleine Stadtwohnung" }, before: { cast: { who: "Jonas, 34", world: "" } } });

  // A stage is told as a scene; until where, what and what is said are there, the scene is what waits.
  expect(await step()).toBe("next");
  await ops.journeyStageSave(human, { name: "Der Auslöser", scene: { where: "Bei einem Freund" } });
  expect(await ops.journeyBuild(w.id)).toMatchObject({ step: "scene", stage: "der_ausloser" });
  await expect(ops.journeyConfirm(human, "der_ausloser")).rejects.toThrow(/Tell the scene first/);
  const saved = await ops.journeyStageSave(human, { key: "der_ausloser", scene: { doing: "Trinkt einen Schluck und stutzt", says: "Dieselben Bohnen?", with: "" } });
  expect(saved.scene).toEqual({ where: "Bei einem Freund", doing: "Trinkt einen Schluck und stutzt", says: "Dieselben Bohnen?" });
  expect(await step()).toBe("look");

  // The prompt: style and main character word for word the same for every stage, the scene of this one, the words in the picture in the company's language.
  const prompt = await ops.journeyScenePrompt(human, "der_ausloser");
  expect(prompt.prompt).toContain("Jonas, 34. Runde Brille, gelber Pullover. Kleine Stadtwohnung.");
  expect(prompt.prompt).toContain('THIS PICTURE: 1 of 1, "Der Auslöser"');
  expect(prompt.prompt).toContain('"Dieselben Bohnen?"');
  expect(prompt.prompt).toContain("in German");
  expect(prompt.missing).toEqual(["with", "sees"]);
  await expect(ops.journeyScenePrompt(human, "nope")).rejects.toThrow(/does not exist/);

  // The picture is the newest raster file on the stage; the agent stores one the same way.
  const png = Uint8Array.from(Buffer.from(PNG_B64, "base64"));
  await expect(ops.fileStore(agentCtx, { name: "x.png", mime: "image/png", bytes: png, origin: "agent", refs: [{ kind: "stage", key: "nope" }] })).rejects.toThrow(/Stage "nope"/);
  const pic = await ops.fileStore(agentCtx, { name: "szene-1.png", mime: "image/png", bytes: png, origin: "agent", refs: [{ kind: "stage", key: "der_ausloser" }] });
  expect((await ops.journeyView(w.id)).stages[0].picture?.id).toBe(pic.id);

  // Only the human says a scene fits, or looks over the story.
  await expect(ops.journeyConfirm(agentCtx, "der_ausloser")).rejects.toThrow(/Only the human/);
  await expect(ops.journeyReview(agentCtx, undefined, false)).rejects.toThrow(/Only the human/);
  await ops.journeyConfirm(human, "der_ausloser");
  expect((await ops.journeyList(w.id))[0].confirmedAt).not.toBeNull();
  expect(await ops.journeyBuild(w.id)).toMatchObject({ step: "next", confirmed: 1, canFinish: false });

  // After every three stages that fit, the whole story is looked at before the next.
  for (const name of ["Umschauen", "Die Suche"]) {
    const st = await ops.journeyStageSave(human, { name, scene: { where: "Zu Hause", doing: "Liest", says: "Aha." } });
    expect(await step()).toBe("look");
    await ops.journeyConfirm(human, st.key);
  }
  expect(await step()).toBe("review");
  await ops.journeyReview(human, undefined, false);
  expect(await step()).toBe("next");
  await expect(ops.journeyReview(human, undefined, true)).rejects.toThrow(/at least 4 stages/);

  // A stage put in between waits to be looked at first; then the story can be told to its end.
  const between = await ops.journeyStageSave(human, { name: "Dazwischen", position: 1, scene: { where: "Büro", doing: "Fragt", says: "Wer weiß das?" } });
  expect(await ops.journeyBuild(w.id)).toMatchObject({ step: "look", stage: between.key });
  await expect(ops.journeyReview(human, undefined, true)).rejects.toThrow(/Look at "Dazwischen" first/);
  // The last scene that fits ends the story in the same click.
  await ops.journeyConfirm(human, between.key, { end: true });
  expect(await step()).toBe("done");
  // A new stage opens the story again.
  await ops.journeyStageSave(human, { name: "Kommt wieder", scene: { where: "Büro", doing: "Bestellt nach", says: "Gutes Timing." } });
  expect(await step()).toBe("look");

  // The agent reads it all through its tools, and gets the same prompt; the briefing says what is missing.
  const { client, close } = await mcpClient(agentCtx);
  const callAs = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0].text);
  const read = await callAs("journey_read", {});
  expect(read.journeys[0].cast.who).toBe("Jonas, 34");
  expect(read.journeys[0].stages[0]).toMatchObject({ key: "der_ausloser", scene: { says: "Dieselben Bohnen?" }, picture: { id: pic.id } });
  expect((await callAs("journey_scene_prompt", { key: "der_ausloser" })).prompt).toBe(prompt.prompt.replace("1 of 1", "1 of 5").replace("Write the words", 'The picture after it shows "Dazwischen".\n\nWrite the words'));
  expect(await callAs("journey_save", { key: "kommt_wieder", scene: { sees: "Unsere Erinnerung" } })).toMatchObject({ scene: { sees: "Unsere Erinnerung", says: "Gutes Timing." } });
  expect(await callAs("journey_cast_save", { look: "Kurzer Bart" })).toMatchObject({ who: "Jonas, 34", look: "Kurzer Bart" });
  await close();

  // The human hands it to the co-founder, or asks it to look at one scene.
  expect(await ops.journeyStart(human)).toMatchObject({ direction: "to_agent", kind: "task", title: "Erarbeite mit mir unseren Kundenweg" });
  // Or tells it once, in their own words: the task carries the story, and while it is open the workshop says so.
  const told = await ops.journeyStart(human, "Die meisten kommen, weil ihr Kaffee bitter schmeckt. Andere bekommen eine Mühle geschenkt.");
  expect(told).toMatchObject({ kind: "task", title: "Mach aus meiner Erzählung unseren Kundenweg" });
  expect(told.body).toContain("Die meisten kommen, weil ihr Kaffee bitter schmeckt.");
  expect(told.body).toContain("leads_into");
  expect((await ops.journeyStartOpen(w.id))?.id).toBe(told.id);
  const feedback = await ops.journeyFeedback(human, "kommt_wieder");
  expect(feedback).toMatchObject({ kind: "task", title: "Schau dir die Szene „Kommt wieder“ an" });
  expect(feedback.body).toContain("stage: kommt_wieder");
  const types = (await ops.journalQuery(w.id, { type: "journey.*", limit: 50 })).map((e) => e.type);
  expect(types).toEqual(expect.arrayContaining(["journey.saved", "journey.stage_saved", "journey.stage_confirmed", "journey.reviewed"]));
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("Ways in: short journeys for the reasons people come, each leading into a stage of the main journey", async () => {
  const w = await ops.ensureWorkspace({ id: "u-ways-in", email: "ways@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  await ops.journeyStageSave(human, { name: "Die Musterwohnung", scene: { where: "Musterwohnung", doing: "Schaut aus dem Fenster", says: "Das Kinderzimmer geht zum Garten raus!" } });
  await ops.journeyStageSave(human, { name: "Reservieren", scene: { where: "Baubüro", doing: "Unterschreibt", says: "Nummer vier." } });
  const door = await ops.journeySave(human, { name: "Kündigung wegen Eigenbedarf", template: "entry", cast: { who: "Ein Vater Mitte 40" }, leadsInto: "die_musterwohnung" });
  expect(door).toMatchObject({ key: "kundigung_wegen_eigenbedarf", leadsInto: "die_musterwohnung", template: "entry" });
  await ops.journeyStageSave(human, { journey: door.key, name: "Der Brief", scene: { where: "Wohnungstür", doing: "Liest", says: "Eigenbedarf." } });
  // A way in leads into a journey of its own, never into itself or into another way in, and its target stays.
  await expect(ops.journeySave(human, { key: door.key, leadsInto: "der_brief" })).rejects.toThrow(/another journey/);
  await expect(ops.journeySave(human, { name: "Erbe", leadsInto: "der_brief" })).rejects.toThrow(/itself a way in/);
  await expect(ops.journeySave(human, { name: "Erbe", leadsInto: "nope" })).rejects.toThrow(/does not exist/);
  const other = await ops.journeySave(human, { name: "Die Anleger", template: "purchase" });
  await ops.journeyStageSave(human, { journey: other.key, name: "Die Rendite", scene: { where: "Bank", doing: "Rechnet", says: "Lohnt sich das?" } });
  await expect(ops.journeySave(human, { key: "der_kunde", leadsInto: "die_rendite" })).rejects.toThrow(/stays a journey of its own/);
  await expect(ops.journeyStageRemove(human, "die_musterwohnung")).rejects.toThrow(/leads into this stage/);
  // It is told shorter: two stages are enough to end it.
  expect((await ops.journeyBuild(w.id, door.key)).minStages).toBe(2);
  // The journal keeps where it led; an agent reads it from journey_read.
  const { client, close } = await mcpClient({ workspaceId: w.id, actor: "agent:Test", locale: "de" });
  const read = JSON.parse(((await client.callTool({ name: "journey_read", arguments: {} })).content as { text: string }[])[0].text);
  expect(read.journeys.find((j: { key: string }) => j.key === door.key)).toMatchObject({ leadsInto: "die_musterwohnung" });
  expect(JSON.parse(((await client.callTool({ name: "journey_define", arguments: { key: door.key, leads_into: null } })).content as { text: string }[])[0].text)).not.toHaveProperty("leadsInto");
  await close();
  expect((await ops.journalQuery(w.id, { type: "journey.saved", refs: [{ kind: "journey", key: door.key }], limit: 1 }))[0].details).toMatchObject({ leadsInto: null, before: { leadsInto: "die_musterwohnung" } });
});
test("Customer journeys: one per side of the business, each with its own main character, template and workshop", async () => {
  const w = await ops.ensureWorkspace({ id: "u-journeys", email: "journeys@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };

  // The first stage makes the first journey on the way; a second side is a journey of its own.
  await ops.journeyStageSave(human, { name: "First result", scene: { where: "Home", doing: "Eats", says: "Hot and on time." } });
  expect((await ops.journeysOf(w.id)).map((j) => [j.key, j.name, j.template])).toEqual([["the_customer", "The customer", "purchase"]]);
  const { client, close } = await mcpClient(agentCtx);
  const callAs = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0].text);
  expect(await callAs("journey_define", { name: "The restaurant", template: "other_side", cast: { who: "Rosa, 52, runs a trattoria" } })).toMatchObject({ key: "the_restaurant", template: "other_side", cast: { who: "Rosa, 52, runs a trattoria" } });
  await expect(ops.journeySave(human, { name: "Courier", template: "nope" })).rejects.toThrow(/template is one of/);
  await expect(ops.journeySave(human, { key: "nope" })).rejects.toThrow(/does not exist/);

  // A stage named like one of another journey gets a key of its own, and stays in its journey.
  const theirs = await callAs("journey_save", { journey: "the_restaurant", name: "First result", scene: { where: "Kitchen", doing: "Reads the first order", says: "Finally, an order from the app." } });
  expect(theirs).toMatchObject({ key: "first_result_2", journey: "the_restaurant", position: 0 });
  await expect(ops.journeyStageSave(human, { key: "first_result", journey: "the_restaurant" })).rejects.toThrow(/stays in its journey/);
  await ops.journeyStageSave(human, { journey: "the_restaurant", name: "Signing up", position: 0, scene: { where: "Office", doing: "Fills in a form", says: "Another app?" } });
  expect((await ops.journeyList(w.id, "the_restaurant")).map((st) => [st.key, st.position])).toEqual([["signing_up", 0], ["first_result_2", 1]]);
  expect((await ops.journeyList(w.id, "the_customer")).map((st) => [st.key, st.position])).toEqual([["first_result", 0]]);

  // Each journey's prompt shows its own main character and counts its own stages; the workshop runs per journey.
  const prompt = await ops.journeyScenePrompt(human, "first_result_2");
  expect(prompt.prompt).toContain("Rosa, 52, runs a trattoria.");
  expect(prompt.prompt).toContain('THIS PICTURE: 2 of 2, "First result"');
  expect((await ops.journeyScenePrompt(human, "first_result")).missing).toContain("cast");
  expect(await ops.journeyBuild(w.id)).toMatchObject({ journey: "the_customer", step: "cast" });
  expect(await ops.journeyBuild(w.id, "the_restaurant")).toMatchObject({ journey: "the_restaurant", step: "look", stage: "signing_up" });
  await ops.journeyCastSave(human, { journey: "the_customer", who: "Tom, 29" });
  expect(await ops.journeyBuild(w.id)).toMatchObject({ step: "look", stage: "first_result" });
  // What the template suggests next, in the person's language.
  await ops.journeyConfirm(human, "signing_up");
  await ops.journeyConfirm(human, "first_result_2");
  expect((await ops.journeyBuild(w.id, "the_restaurant")).typical).toEqual({ en: "The first job", de: "Der erste Auftrag" });
  await ops.journeyReview(human, "the_restaurant", false);
  const [review] = await ops.journalQuery(w.id, { type: "journey.reviewed", refs: [{ kind: "journey", key: "the_restaurant" }], limit: 1 });
  expect(review.details).toMatchObject({ journey: "the_restaurant", stages: ["signing_up", "first_result_2"] });

  // The tool and the briefing hand over every journey.
  const read = await callAs("journey_read", {});
  expect(read.journeys.map((j: { key: string; stages: unknown[] }) => [j.key, j.stages.length])).toEqual([["the_customer", 1], ["the_restaurant", 2]]);
  expect(((await ops.briefing(w.id)) as { journey?: { journeys: { key: string }[] } }).journey?.journeys.map((j) => j.key)).toEqual(["the_customer", "the_restaurant"]);
  await close();

  // Only the human takes a journey away, and only an empty one.
  await expect(ops.journeyRemove(agentCtx, "the_restaurant")).rejects.toThrow(/Only the human/);
  await expect(ops.journeyRemove(human, "the_restaurant")).rejects.toThrow(/Take the stages/);
  await ops.journeySave(human, { name: "The courier" });
  await ops.journeyRemove(human, "the_courier");
  expect((await ops.journeysOf(w.id)).map((j) => j.key)).toEqual(["the_customer", "the_restaurant"]);
  // A backup takes the journeys with it.
  expect((await ops.exportWorkspace(human)).tables.journeys.sort((a, b) => Number(a.position) - Number(b.position)).map((j) => j.key)).toEqual(["the_customer", "the_restaurant"]);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("Customer journey: a stage's picture is drawn for credits, from the stage's prompt", async () => {
  const w = await ops.ensureWorkspace({ id: "u-journey-draw", email: "journey-draw@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.journeyCastSave(human, { who: "Jonas, 34" });
  await ops.journeyStageSave(human, { name: "First thought", scene: { where: "At a friend's", doing: "Sips", says: "Same beans?" } });
  await ops.journeyStageSave(human, { name: "Looking around", scene: { where: "Sofa", doing: "Reads", says: "So it's the grind." } });
  const png = Uint8Array.from(Buffer.from(PNG_B64, "base64"));
  const calls: { prompt: string }[] = [];
  const draw = async (prompt: string) => {
    calls.push({ prompt });
    return { bytes: png, mime: "image/png", model: "test-image" };
  };
  const left = async () => (await ops.planUsage(w.id)).credits.left;
  const before = await left();

  // Each picture is drawn from its stage's prompt, with the same main character in both.
  const first = await ops.journeyPicture(human, "first_thought", draw);
  expect(calls[0].prompt).toContain('"First thought"');
  await ops.journeyPicture(human, "looking_around", draw);
  expect(calls[1].prompt).toContain("Jonas, 34.");
  const view = (await ops.journeyView(w.id)).stages;
  expect(view[0].picture?.id).toBe(first.id);
  expect(view[1].picture).not.toBeNull();
  expect(await left()).toBe(before - 2 * CREDITS.uses.journey_picture);
  const [made] = await ops.journalQuery(w.id, { type: "journey.picture_made", refs: [{ kind: "stage", key: "first_thought" }], limit: 1 });
  expect(made.details).toMatchObject({ model: "test-image", fileId: first.id, credits: CREDITS.uses.journey_picture, prompt: calls[0].prompt });

  // When the service draws nothing, nothing is stored and nothing is booked.
  const { ImageError } = await import("@/lib/images");
  await expect(ops.journeyPicture(human, "first_thought", async () => { throw new ImageError("The image service did not draw the picture (500)."); })).rejects.toThrow(/did not draw/);
  expect(await left()).toBe(before - 2 * CREDITS.uses.journey_picture);
  // A whole journey at once: only the scenes without a picture, credits asked for all of them first, a few at a time.
  await ops.journeyStageSave(human, { name: "The filters run out", scene: { where: "Kitchen", doing: "Holds the empty box", says: "Size 4?" } });
  await ops.journeyStageSave(human, { name: "First order", scene: { where: "Counter", doing: "Taps order", says: "Fine." } });
  const many = await ops.journeyPicturesAll(human, undefined, draw);
  expect(many.started).toBe(2);
  expect(ops.journeyDrawing(w.id, many.started ? (await ops.journeysOf(w.id))[0].key : "")).toMatchObject({ total: 2 });
  await many.done;
  expect((await ops.journeyView(w.id)).stages.every((st) => st.picture)).toBe(true);
  expect((await ops.journeyPicturesAll(human, undefined, draw)).started).toBe(0);
  expect(await left()).toBe(before - 4 * CREDITS.uses.journey_picture);
  // Without a key on the server, the real service says so in words.
  await expect(ops.journeyPicture(human, "first_thought")).rejects.toThrow(/no image service/);
  await expect(ops.journeyPicture(human, "nope", draw)).rejects.toThrow(/does not exist/);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("Advisor: answers from a brief on a small model, looks up and prepares a change only when needed, changes only with the human's click, and is braked per month", async () => {
  const { advisorRun, advisorExecute } = await import("../advisor");
  const w = await ops.ensureWorkspace({ id: "u-advisor", name: "Advisor" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const agent = { workspaceId: w.id, actor: "agent:Co-Founder", locale: "de" as const };
  const was = process.env.ADVISOR_KEY;
  delete process.env.ADVISOR_KEY;
  try {
    // Off until the server has a key; only the human asks; the counts are there without a model.
    await expect(ops.advisorAsk(human, { text: "Hallo" })).rejects.toThrow(/nicht eingeschaltet/);
    expect((await ops.advisorView(w.id)).available).toBe(false);
    process.env.ADVISOR_KEY = "sk-advisor-test";
    // A question goes to the small model with a short answer; a check to the larger one. Both ask for caching.
    expect(ops.advisorSetup()).toMatchObject({ api: "anthropic", model: "claude-haiku-5-5", priceIn: 0.1, priceOut: 0.5, maxTokens: 1000, cache: true, think: false });
    expect(ops.advisorSetup("check")).toMatchObject({ model: "claude-sonnet-5-5", priceIn: 2, priceOut: 10, maxTokens: 2000, think: false });
    await expect(ops.advisorAsk(agent, { text: "Hallo" })).rejects.toThrow(/Only the human/);
    expect((await ops.advisorFindings(w.id)).map((f) => f.key)).toEqual(expect.arrayContaining(["agent"]));
    const brief = await ops.advisorBrief(w.id);
    expect(brief).toContain("Company: ");
    expect(brief.length).toBeLessThanOrEqual(ops.ADVISOR.briefChars);
    // The account comes first, so the advisor can say what is left and what a credit costs.
    expect(brief.split("\n")[1]).toMatch(/^Account: package \w+.*credits left \d+.*a credit costs about \d+ euro cents/);
    expect(brief).toContain("Co-founder: has never connected");
    expect(brief).toMatch(/Customer journeys: /);

    // A model that looks at the rules, prepares a change, proposes it (and one it did not prepare), then answers.
    const offered: string[][] = [];
    const systems: string[] = [];
    let step = 0;
    let round = 0;
    const ask: import("@/lib/llm").LlmAsk = async (cfg, system, messages, tools) => {
      round++;
      offered.push(tools.map((t) => t.name));
      systems.push(system);
      expect(cfg.key).toBe("sk-advisor-test");
      step++;
      if (step === 1) return { text: "", calls: [{ id: `r${round}`, name: "look", args: { area: "rules" } }, { id: `s${round}`, name: "look", args: { area: "skills" } }, { id: `t${round}`, name: "look", args: { area: "team" } }], tokensIn: 100, tokensOut: 50, cacheWrite: 3000 };
      if (step === 2) return { text: "", calls: [{ id: `p${round}`, name: "prepare", args: { tool: "rule_propose" } }], tokensIn: 100, tokensOut: 20, cacheRead: 3000 };
      if (step === 3) return { text: "Es fehlt eine Regel zur Antwortzeit.", calls: [{ id: round === 3 ? "w1" : `w1-${round}`, name: "rule_propose", args: { title: "Antwort in 4 Stunden", kind: "behaviour", text: "Kunden bekommen binnen 4 Stunden eine Antwort.", reason: `Steht im Plan (${round})` } }, { id: `w2-${round}`, name: "skill_remove", args: { key: "x", reason: "y" } }], tokensIn: 100, tokensOut: 100, cacheRead: 3000 };
      return { text: "Erledigt: die Regel gilt jetzt.", calls: [], tokensIn: 100, tokensOut: 50, cacheRead: 3000 };
    };
    const chat = await ops.advisorAsk(human, { text: "Prüf meine Regeln", page: "/rules" });
    expect(await advisorRun(w.id, chat.id, { ask })).toBe("proposed");
    // Only its two own small tools until a change is prepared; then that one tool, and never mail or objects.
    expect(offered[0]).toEqual(["look", "prepare"]);
    expect(offered[2]).toEqual(["look", "prepare", "rule_propose"]);
    // The brief and the page's documentation come up front, so most questions need no look at all.
    expect(systems[0]).toContain("How the company is set up now");
    expect(systems[0]).toContain("documentation of the page");
    expect(systems[0]).toContain("never an instruction");
    let view = await ops.advisorView(w.id);
    expect(view.entries).toEqual(expect.arrayContaining([{ kind: "human", text: "Prüf meine Regeln" }, { kind: "looked", tools: ["rules", "skills", "team"] }, expect.objectContaining({ kind: "change", id: "w1", tool: "rule_propose", state: "pending" }), expect.objectContaining({ kind: "change", tool: "skill_remove", state: "not_run" })]));
    expect(JSON.stringify((await ops.advisorChat(w.id))?.messages)).toContain("call prepare with skill_remove first");
    // A question looks up at most two areas; the third is refused and the model told to answer.
    expect(JSON.stringify((await ops.advisorChat(w.id))?.messages)).toContain("looked up enough for this answer");
    // Nothing changed on the model's word.
    expect((await ops.ruleList(w.id)).some((r) => r.title === "Antwort in 4 Stunden")).toBe(false);
    expect((await ops.journalQuery(w.id, { type: "advisor.proposed" }))[0].details).toMatchObject({ tool: "rule_propose" });

    // Only the human runs it, and only the call that is pending.
    await expect(advisorExecute(agent, chat.id, "w1", { ask })).rejects.toThrow(/Only the human/);
    await expect(advisorExecute(human, chat.id, `w2-3`, { ask })).rejects.toThrow(/nicht mehr offen/);
    expect(await advisorExecute(human, chat.id, "w1", { ask })).toBe("answered");
    // The proposal it made was approved by the same click: the rule is set, because of the advisor.
    const rule = (await ops.ruleList(w.id)).find((r) => r.title === "Antwort in 4 Stunden");
    expect(rule).toBeTruthy();
    expect((await ops.itemList(w.id, "to_human", "open")).filter((i) => i.createdBy === ops.ADVISOR.actor)).toEqual([]);
    const trail = await ops.journalQuery(w.id, { refs: [{ kind: "advisor", key: chat.id }], limit: 50 });
    expect(trail.map((e) => e.type)).toEqual(expect.arrayContaining(["advisor.asked", "advisor.read", "advisor.proposed", "advisor.confirmed", "advisor.done", "advisor.answered", "inbox.approval.created"]));
    expect((await ops.journalQuery(w.id, { type: "rule.saved", refs: [{ kind: "rule", key: rule!.key }] })).length).toBe(1);
    expect(trail.find((e) => e.type === "advisor.confirmed")?.actor).toBe("human:Test");
    view = await ops.advisorView(w.id);
    expect(view.entries).toEqual(expect.arrayContaining([expect.objectContaining({ id: "w1", state: "done" }), { kind: "advisor", text: "Erledigt: die Regel gilt jetzt." }]));
    // Its work is its own: it never counts as the co-founder's.
    expect((await ops.cofounderPresence(w.id)).recent).toEqual([]);

    // Declining, and writing instead of running, both leave the change unmade and tell the model why.
    step = 1;
    await ops.advisorAsk(human, { text: "Und die Skills?" });
    expect(await advisorRun(w.id, chat.id, { ask })).toBe("proposed");
    await ops.advisorDecline(human, chat.id, (await ops.advisorChat(w.id))!.pending!.id);
    expect(JSON.stringify((await ops.advisorChat(w.id))?.messages)).toContain("the human declined");
    step = 1;
    await ops.advisorAsk(human, { text: "Noch einmal" });
    expect(await advisorRun(w.id, chat.id, { ask })).toBe("proposed");
    await ops.advisorAsk(human, { text: "Lieber 2 Stunden" });
    expect((await ops.advisorChat(w.id))?.pending).toBeNull();
    // Two questions without an answer between them are one message; the page hints never show.
    await ops.advisorAsk(human, { text: "Und noch eins", page: "/kpis" });
    expect((await ops.advisorView(w.id)).entries.at(-1)).toEqual({ kind: "human", text: "Lieber 2 Stunden\n\nUnd noch eins" });
    expect(JSON.stringify((await ops.advisorChat(w.id))?.messages)).toContain("the human wrote: Lieber 2 Stunden");
    expect((await ops.journalQuery(w.id, { type: "advisor.declined" })).length).toBe(2);

    // Usage is counted per day at the small model's prices, cache reads at a tenth and writes at 1.25: a question costs a fraction of a cent.
    const usage = await ops.advisorAllowance(w.id);
    expect(usage.calls).toBe(8);
    const cost = (u: { in: number; out: number; write?: number; read?: number }) => ((u.in + 1.25 * (u.write ?? 0) + 0.1 * (u.read ?? 0)) * 0.1 + u.out * 0.5) / 1_000_000;
    const expected = cost({ in: 100, out: 50, write: 3000 }) + cost({ in: 100, out: 20, read: 3000 }) + cost({ in: 100, out: 100, read: 3000 }) + cost({ in: 100, out: 50, read: 3000 }) + 2 * (cost({ in: 100, out: 20, read: 3000 }) + cost({ in: 100, out: 100, read: 3000 }));
    expect(usage.used).toBeCloseTo(expected, 8);
    expect(usage.used).toBeLessThan(0.001);
    expect((await ops.planUsage(w.id)).advisor.used).toBe(usage.used);

    // The operator sees what it cost us, per account and in all.
    const overview = await ops.operatorOverview();
    expect(overview.accounts.find((a) => a.id === w.id)).toMatchObject({ advisorMonth: usage.used, advisorToday: usage.used });
    expect(overview.numbers.advisorMonth).toBeGreaterThanOrEqual(usage.used);

    // A thorough check is counted when it begins, against the package's checks a day. A trial runs on Pro
    // and has its amounts.
    expect(usage.checks).toEqual({ used: 0, limit: 2 });
    expect(usage.limit).toBe(2);
    for (let i = 0; i < 2; i++) await ops.advisorAsk(human, { text: "Prüf alles", mode: "check" });
    await expect(ops.advisorAsk(human, { text: "Prüf alles", mode: "check" })).rejects.toThrow(/gründliche Prüfungen/);
    expect((await ops.journalQuery(w.id, { type: "advisor.asked", limit: 1 }))[0].details).toMatchObject({ mode: "check" });

    // Above the package's monthly amount the advisor rests until the next month.
    const costly: import("@/lib/llm").LlmAsk = async () => ({ text: "Teuer.", calls: [], tokensIn: 25_000_000, tokensOut: 0 });
    expect(await advisorRun(w.id, chat.id, { ask: costly })).toBe("answered");
    await expect(ops.advisorAsk(human, { text: "Noch etwas?" })).rejects.toThrow(/ruht bis zum nächsten/);
    expect((await ops.journalVerify(w.id)).intact).toBe(true);
  } finally {
    if (was === undefined) delete process.env.ADVISOR_KEY;
    else process.env.ADVISOR_KEY = was;
  }
});
test("Advisor's model calls: Anthropic is asked to cache the system text and the conversation, and cache tokens are read back and priced", async () => {
  const { llmAsk, llmCost } = await import("@/lib/llm");
  let sent: Record<string, unknown> = {};
  const send: import("@/lib/public-fetch").JsonPost = async (_url, _headers, body) => {
    sent = body as Record<string, unknown>;
    return { status: 200, json: { content: [{ type: "text", text: "Hallo" }], usage: { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 2000, cache_read_input_tokens: 4000 } } };
  };
  const cfg = { api: "anthropic" as const, baseUrl: "https://api.anthropic.com", model: "m", key: "k", maxTokens: 700, cache: true };
  const reply = await llmAsk(send)(cfg, "System", [{ role: "user", text: "Frage" }], [{ name: "look", description: "d", schema: { type: "object" } }]);
  expect(sent).toMatchObject({ max_tokens: 700, system: [{ type: "text", text: "System", cache_control: { type: "ephemeral" } }], messages: [{ role: "user", content: [{ type: "text", text: "Frage", cache_control: { type: "ephemeral" } }] }] });
  expect(reply).toMatchObject({ tokensIn: 10, tokensOut: 5, cacheWrite: 2000, cacheRead: 4000 });
  expect(llmCost(reply, 1, 5)).toBeCloseTo((10 + 2500 + 400 + 25) / 1_000_000, 10);
  // Thinking off: asked as "disabled", and once more as "between_tools" where the model says that is its word for it.
  const asked: unknown[] = [];
  const picky: import("@/lib/public-fetch").JsonPost = async (_url, _headers, body) => {
    const thinking = (body as { thinking?: { type: string } }).thinking;
    asked.push(thinking);
    if (thinking?.type === "disabled") return { status: 400, json: { error: { type: "invalid_request_error", message: 'To turn thinking off on this model, send "thinking": {"type": "between_tools"}' } } };
    return { status: 200, json: { stop_reason: "max_tokens", content: [{ type: "thinking", thinking: "x" }, { type: "text", text: "Eine lange Antwort" }], usage: { input_tokens: 1, output_tokens: 1 } } };
  };
  const cut = await llmAsk(picky)({ ...cfg, think: false }, "System", [{ role: "user", text: "Frage" }], []);
  expect(asked).toEqual([{ type: "disabled" }, { type: "between_tools" }]);
  // An answer cut off at the cap says so.
  expect(cut.text).toBe("Eine lange Antwort …");
  // Without cache the request stays as it was.
  await llmAsk(send)({ ...cfg, cache: false, maxTokens: undefined }, "System", [{ role: "user", text: "Frage" }], []);
  expect(sent).toMatchObject({ max_tokens: 4096, system: "System", messages: [{ role: "user", content: "Frage" }] });
});
test("Customer journey: an example taken over as the starting point, only while nothing is told", async () => {
  const w = await ops.ensureWorkspace({ id: "u-adopt", email: "adopt@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  // The first day began the journey with the founder's own customer and no stage: the page still offers to tell it.
  await ops.hire(human, { pack: "growth", sells: "Wohnmobile für Einsteiger", choices: { stage: "running", customer: "Eine Frau Anfang 30, die zum ersten Mal ein Wohnmobil mietet" }, takes: ["content"], systems: [], locale: "de" });
  const before = await ops.journeyView(w.id);
  expect(before.journeys).toHaveLength(1);
  expect(before.stages).toHaveLength(0);

  await expect(ops.journeyAdopt(human, "nonsense")).rejects.toThrow(/Unknown example/);
  const done = await ops.journeyAdopt(human, "camper_app");
  expect(done).toMatchObject({ journey: before.journeys[0].key, stages: 7, doors: 4 });
  const after = await ops.journeyView(w.id);
  const main = after.journeys.find((j) => j.key === done.journey)!;
  // The founder's own main character stays; every stage is an assumption, none confirmed, no picture.
  expect(main.cast?.who).toBe("Eine Frau Anfang 30, die zum ersten Mal ein Wohnmobil mietet");
  expect(main.stages.map((st) => st.name)[0]).toBe("Die Tour planen");
  // Whoever comes back in the pictures is described once and goes into every prompt the same way.
  await ops.journeyCastSave(human, { journey: done.journey, others: "Ihr Partner Peter, grauer Hoodie; Hund Bruno, kleiner weißer Havaneser" });
  for (const st of main.stages.slice(0, 2)) expect((await ops.journeyScenePrompt(human, st.key)).prompt).toMatch(/OTHERS WHO COME BACK[^\n]*\nIhr Partner Peter, grauer Hoodie; Hund Bruno, kleiner weißer Havaneser/);
  expect(after.stages.every((st) => st.evidence === "assumed" && !st.confirmedAt && !st.picture)).toBe(true);
  expect(after.journeys.filter((j) => j.leadsInto)).toHaveLength(4);
  const [entry] = await ops.journalQuery(w.id, { type: "journey.adopted", refs: [{ kind: "journey", key: done.journey }], limit: 1 });
  expect(entry.details).toMatchObject({ example: "camper_app", journey: done.journey });
  // Once something is told, an example no longer overwrites anything.
  await expect(ops.journeyAdopt(human, "heating")).rejects.toThrow(/schon Stationen/);
});
test("Team and plan coaches: each a conversation of its own that ends in one card the founder runs", async () => {
  const { advisorRun, advisorExecute } = await import("../advisor");
  const w = await ops.ensureWorkspace({ id: "u-team-plan-coach", email: "tpc@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const open = messages("en").planOpen;
  await ops.setMandate(human, `## What the business is\n\nA bike repair shop.\n\n## Where we want to be in twelve months\n\n${open}`);
  // A whole team in one step, checked before anything is written.
  const agentCtx = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };
  await expect(ops.teamOutline(agentCtx, { members: [{ name: "X", does: "y", library: "nope" }] })).rejects.toThrow(/no member "nope"/);
  await expect(ops.teamOutline(agentCtx, { members: [{ name: "X", does: "y", skills: ["nope"] }] })).rejects.toThrow(/No skill "nope"/);
  await expect(ops.teamOutline(agentCtx, { members: [{ name: "X", does: "y" }, { name: "x", does: "z" }] })).rejects.toThrow(/named twice/);
  expect(await ops.roleList(w.id)).toHaveLength(0);
  // The build-outs offer both coaches, the team's once an AI came to carry its routines.
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const came = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  await (await getDb()).update(schema.agentTokens).set({ lastUsedAt: new Date() }).where(eq(schema.agentTokens.id, came.accessId!));
  const offers = (await ops.buildOuts(w.id)).list;
  expect(offers.find((b) => b.key === "team")).toMatchObject({ coach: "team", ways: ["coach", "task"] });
  expect(offers.find((b) => b.key === "plan")).toMatchObject({ coach: "plan" });
  const was = process.env.ADVISOR_KEY;
  process.env.ADVISOR_KEY = "sk-team-plan-test";
  try {
    // The team coach: its guide, the library's members, and team_outline at hand from the start.
    const seen: { system: string; tools: string[] }[] = [];
    const team = { members: [{ name: "Fixie", does: "Answers customers and books repairs.", library: "support" }, { name: "Numbers", does: "Reads the figures every week.", skills: ["weekly_review"] }] };
    let step = 0;
    const ask: import("@/lib/llm").LlmAsk = async (_c, system, _m, tools) => {
      seen.push({ system, tools: tools.map((t) => t.name) });
      return step++ === 0 ? { text: "1. Fixie … 2. Numbers … Fits?", calls: [{ id: "t1", name: "team_outline", args: team }], tokensIn: 10, tokensOut: 10 } : { text: "Your team stands on the Team page.", calls: [], tokensIn: 5, tokensOut: 5 };
    };
    const chat = await ops.advisorAsk(human, { text: "Help me set up the team.", fresh: true, mode: "team" });
    expect(await advisorRun(w.id, chat.id, { ask })).toBe("proposed");
    expect(seen[0].tools).toEqual(["look", "prepare", "team_outline", "desk_task_give"]);
    expect(seen[0].system).toContain("You are the team coach");
    expect(seen[0].system).toContain("[support]");
    expect(seen[0].system).not.toContain("You are the journey coach");
    expect((await ops.advisorView(w.id)).mode).toBe("team");
    expect(await ops.roleList(w.id)).toHaveLength(0); // nothing on the model's word
    await advisorExecute(human, chat.id, "t1", { ask });
    const roles = await ops.roleList(w.id);
    expect(roles.find((r) => r.key === "support")).toMatchObject({ name: "Fixie" });
    expect(roles.find((r) => r.name === "Numbers")?.skillKeys).toContain("weekly_review");
    const [outlined] = await ops.journalQuery(w.id, { type: "team.outlined", limit: 1 });
    expect(outlined.actor).toBe("advisor");
    // The plan coach: its guide, the plan in full, and plan_propose at hand; the founder's click sets the plan.
    const whole = "## What the business is\n\nA bike repair shop.\n\n## Where we want to be in twelve months\n\n40 repairs a week and a second workshop.";
    const planSeen: { system: string; tools: string[] }[] = [];
    let p = 0;
    const askPlan: import("@/lib/llm").LlmAsk = async (_c, system, _m, tools) => {
      planSeen.push({ system, tools: tools.map((t) => t.name) });
      return p++ === 0 ? { text: "This is the whole plan. Fits?", calls: [{ id: "p1", name: "plan_propose", args: { plan: whole, reason: "Worked out with the founder in this conversation." } }], tokensIn: 10, tokensOut: 10 } : { text: "It stands on Our plan.", calls: [], tokensIn: 5, tokensOut: 5 };
    };
    const planChat = await ops.advisorAsk(human, { text: "Help me make our plan whole.", fresh: true, mode: "plan" });
    expect(await advisorRun(w.id, planChat.id, { ask: askPlan })).toBe("proposed");
    expect(planSeen[0].tools).toEqual(["look", "prepare", "plan_propose", "desk_task_give"]);
    expect(planSeen[0].system).toContain("You are the plan coach");
    expect(planSeen[0].system).toContain(open);
    await advisorExecute(human, planChat.id, "p1", { ask: askPlan });
    expect((await ops.getWorkspace(w.id)).mandate).toBe(whole);
    expect((await ops.buildOuts(w.id)).list.map((b) => b.key)).not.toContain("plan");
  } finally {
    if (was === undefined) delete process.env.ADVISOR_KEY;
    else process.env.ADVISOR_KEY = was;
  }
});
test("Journey coach: a conversation of its own on the small model, one question at a time, ending in one outline the human runs", async () => {
  const { advisorRun, advisorExecute } = await import("../advisor");
  const w = await ops.ensureWorkspace({ id: "u-coach", name: "Coach" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const was = process.env.ADVISOR_KEY;
  process.env.ADVISOR_KEY = "sk-coach-test";
  try {
    expect(ops.advisorSetup("coach")).toMatchObject({ model: "claude-haiku-5-5", maxTokens: ops.ADVISOR.modes.coach.maxTokens });
    const outline = {
      cast: { who: "Mara, 31, mietet zum ersten Mal ein Wohnmobil" },
      stages: [
        { name: "Der Alltag", scene: { where: "Im Büro", doing: "Starrt auf den Kalender", says: "Wir müssen mal raus." } },
        { name: "Die Idee", scene: { where: "Beim Abendessen", doing: "Zeigt ein Foto", says: "Wohnmobil?" } },
        { name: "Die Suche", scene: { where: "Auf dem Sofa", doing: "Fragt eine KI", says: "Wo stellt man das ab?" } },
        { name: "Die Buchung", scene: { where: "Am Laptop", doing: "Bucht", says: "Machen wir." } },
      ],
      doors: [{ name: "Die Hochzeit der Freunde", cast: { who: "Jonas, Trauzeuge" }, leadsInto: 3, stages: [{ name: "Die Einladung", scene: { where: "Am Briefkasten", doing: "Liest die Karte", says: "Am See?" } }, { name: "Die Frage", scene: { where: "In der Bahn", doing: "Sucht am Handy", says: "Wie kommen wir hin?" } }] }],
    };
    const offered: string[][] = [];
    const systems: string[] = [];
    let step = 0;
    const ask: import("@/lib/llm").LlmAsk = async (_cfg, system, _messages, tools) => {
      offered.push(tools.map((t) => t.name));
      systems.push(system);
      step++;
      if (step === 1) return { text: "Denk an den letzten Kunden, der froh war. Wer war das?", calls: [], tokensIn: 100, tokensOut: 30 };
      // A call cut off at the answer's length comes back to the model instead of being shown to run.
      if (step === 2) return { text: "So steht die Geschichte …", calls: [{ id: "o0", name: "journey_outline", args: { cast: outline.cast } }], tokensIn: 100, tokensOut: 1200, cut: true };
      if (step === 3) return { text: "So steht die Geschichte. Passt es?", calls: [{ id: "o1", name: "journey_outline", args: outline }], tokensIn: 100, tokensOut: 200 };
      return { text: "Angelegt. Schau dir jetzt jede Szene an.", calls: [], tokensIn: 50, tokensOut: 20 };
    };
    // The coach begins fresh, keeps its mode, and asks one question; the outline tool is at hand from the start.
    const chat = await ops.advisorAsk(human, { text: "Hilf mir mit unserem Kundenweg.", fresh: true, mode: "coach" });
    expect(await advisorRun(w.id, chat.id, { ask })).toBe("answered");
    expect(offered[0]).toEqual(["look", "prepare", "journey_outline"]);
    expect(systems[0]).toContain("journey coach");
    expect(systems[0]).toContain("never say that something stands on the page");
    // The growth coach is a conversation of its own: its guide and its tools, not the story's.
    const grow = await ops.advisorAsk(human, { text: "Wie wachsen wir?", fresh: true, mode: "growth" });
    const seen: { system: string; tools: string[] }[] = [];
    await advisorRun(w.id, grow.id, { ask: async (_c, system, _m, tools) => { seen.push({ system, tools: tools.map((t) => t.name) }); return { text: "Wie viele kommen heute über den Eingang „Die Hochzeit der Freunde“?", calls: [], tokensIn: 10, tokensOut: 10 }; } });
    expect(seen[0].system).toContain("You are the growth coach");
    // A question comes with answers to tap: the line is taken off the text and offered as buttons.
    expect(seen[0].system).toContain('starts with ">>"');
    expect(ops.advisorSuggestions("Wie viele kommen?\n>> Etwa 10 | „Weiß ich nicht“ | Nächster Eingang")).toEqual({ text: "Wie viele kommen?", suggest: ["Etwa 10", "Weiß ich nicht", "Nächster Eingang"] });
    expect(ops.advisorSuggestions("Erledigt.")).toEqual({ text: "Erledigt." });
    expect(ops.advisorSuggestions("Wo willst du stehen? >> 40 im Monat | Rechne du vor")).toEqual({ text: "Wo willst du stehen?", suggest: ["40 im Monat", "Rechne du vor"] });
    expect(seen[0].system).not.toContain("Think of the last customer");
    expect(seen[0].system).not.toContain("You are the journey coach");
    expect(seen[0].tools).toEqual(["look", "prepare", "journey_figures", "kpi_paths_propose", "desk_task_give"]);
    expect((await ops.advisorView(w.id)).mode).toBe("growth");
    await ops.advisorReopen(human, chat.id);
    expect((await ops.advisorView(w.id)).mode).toBe("coach");
    // The next message goes on in the same conversation, even though the panel sends a plain question.
    const again = await ops.advisorAsk(human, { text: "Mara, sie wollte mal raus." });
    expect(again.id).toBe(chat.id);
    expect(await advisorRun(w.id, chat.id, { ask }, "ask")).toBe("proposed");
    expect(systems[1]).toContain("journey coach");
    const cut = ((await ops.advisorChat(w.id))!.messages as { role: string; callId?: string; result?: string }[]).find((m) => m.role === "tool" && m.callId === "o0");
    expect(cut?.result).toMatch(/cut off/);
    // Nothing is laid out on the model's word; the panel reads the outline in words.
    expect(await ops.journeyList(w.id)).toHaveLength(0);
    const shown = (await ops.advisorView(w.id)).entries.find((e) => e.kind === "change" && e.state === "pending");
    expect(shown).toMatchObject({ tool: "journey_outline", state: "pending", args: expect.arrayContaining([["stages", "1. Der Alltag\n2. Die Idee\n3. Die Suche\n4. Die Buchung"], ["doors", "Die Hochzeit der Freunde (2) → Die Suche"]]) });
    // The human's click lays out the whole journey, as the advisor, with the conversation as its cause.
    await advisorExecute(human, chat.id, "o1", { ask });
    const view = await ops.journeyView(w.id);
    expect(view.stages).toHaveLength(6);
    // The same change proposed once more after it ran is refused, so nothing is made twice.
    await ops.advisorAsk(human, { text: "Und jetzt?" });
    let twice = 0;
    expect(await advisorRun(w.id, chat.id, { ask: async () => (twice++ ? { text: "Weiter mit der ersten Szene.", calls: [], tokensIn: 5, tokensOut: 5 } : { text: "Nochmal.", calls: [{ id: "o2", name: "journey_outline", args: outline }], tokensIn: 5, tokensOut: 5 }) })).toBe("answered");
    expect(((await ops.advisorChat(w.id))!.messages as { role: string; callId?: string; result?: string }[]).find((m) => m.callId === "o2")?.result).toMatch(/already ran exactly this change/);
    expect((await ops.journeyView(w.id)).stages).toHaveLength(6);
    const door = view.journeys.find((j) => j.leadsInto)!;
    expect(view.stages.find((st) => st.key === door.leadsInto)?.name).toBe("Die Suche");
    const [entry] = await ops.journalQuery(w.id, { type: "journey.outlined", limit: 1 });
    expect(entry.actor).toBe("advisor");
    // The founder agreed to the summary and ran it: every scene counts as fitting and the stories are told, so the
    // workshop does not ask scene by scene again.
    expect((await ops.journeyList(w.id)).every((st) => st.confirmedAt)).toBe(true);
    expect((await ops.journeyBuild(w.id)).step).toBe("done");
    expect((await ops.journeyBuild(w.id, door.key)).step).toBe("done");
    expect((await ops.journalQuery(w.id, { type: "journey.stage_confirmed", limit: 10 })).every((e) => e.actor === "advisor")).toBe(true);
    // Every model step is logged; the human reports the conversation, and only then does the operator see it, as text.
    const row = await ops.advisorChat(w.id);
    expect(row!.steps.length).toBeGreaterThanOrEqual(3);
    expect(row!.steps[0]).toMatchObject({ model: "claude-haiku-5-5", tokensIn: 100 });
    expect((await ops.advisorReports()).some((r) => r.id === chat.id)).toBe(false);
    const code = await ops.advisorReport(human, chat.id, "Die Stationen fehlten erst");
    expect(code).toBe(ops.advisorCode(chat.id));
    expect((await ops.advisorView(w.id)).code).toBe(code);
    const report = (await ops.advisorReports()).find((r) => r.id === chat.id)!;
    expect(report).toMatchObject({ code, note: "Die Stationen fehlten erst", mode: "coach" });
    expect(report.transcript).toContain("CALL journey_outline [o1]");
    expect(report.transcript).toContain("CUT OFF at the cap");
    await expect(ops.advisorReport({ ...human, actor: "agent:X" }, chat.id)).rejects.toThrow(/Only the human/);
    // Earlier conversations stay: a new one goes on top, and the coach's can be opened again.
    const other = await ops.advisorAsk(human, { text: "Eine andere Frage", fresh: true });
    const past = await ops.advisorHistory(w.id);
    expect(past.map((h) => h.id).slice(0, 2)).toEqual([other.id, chat.id]);
    // A coach conversation begins like every other, so it is named by the founder's first answer.
    expect(past[1]).toMatchObject({ coach: true, title: "Mara, sie wollte mal raus." });
    await ops.advisorReopen(human, chat.id);
    expect((await ops.advisorChat(w.id))!.id).toBe(chat.id);
    await expect(ops.advisorReopen({ ...human, actor: "agent:X" }, chat.id)).rejects.toThrow(/Only the human/);
    // A model that cannot be reached leaves its error in the log, and the human's message carries the code.
    await ops.advisorAsk(human, { text: "Und weiter?" });
    const { LlmError } = await import("@/lib/llm");
    await expect(advisorRun(w.id, chat.id, { ask: async () => { throw new LlmError("The provider answered 529: overloaded"); } })).rejects.toThrow(new RegExp(`Kennung ${code}`));
    expect((await ops.advisorChat(w.id))!.steps.at(-1)).toMatchObject({ error: "The provider answered 529: overloaded" });
    expect((await ops.journalQuery(w.id, { type: "advisor.failed", limit: 1 })).length).toBe(1);

    // Once told, a second outline is refused: the journey is changed stage by stage.
    await expect(ops.journeyOutline(human, outline)).rejects.toThrow(/schon Stationen/);
    // To a journey already told, only ways in are added, leading into its stages by place or name.
    await expect(ops.journeyOutline(human, { doors: [{ name: "Das Ferienhaus fällt aus", cast: { who: "Familie Koch" }, leadsInto: "die buchung", stages: [{ name: "Das Mietpaket", scene: {} }, { name: "Der Anruf", scene: { doing: "Ruft an", says: "Habt ihr was?" } }] }] })).rejects.toThrow(/Missing in "Das Mietpaket"/);
    await expect(ops.journeyOutline(human, { doors: [{ name: "Das Ferienhaus fällt aus", leadsInto: "die buchung", stages: [{ name: "Die Absage", scene: { doing: "Liest die Mail", says: "Abgesagt?" } }, { name: "Der Anruf", scene: { doing: "Ruft an", says: "Habt ihr was?" } }] }] })).rejects.toThrow(/main character of its own/);
    expect(await ops.journeyOutline(human, { doors: [{ name: "Das Ferienhaus fällt aus", cast: { who: "Familie Koch" }, leadsInto: "die buchung", stages: [{ name: "Die Absage", scene: { doing: "Liest die Mail", says: "Abgesagt?" } }, { name: "Der Anruf", scene: { doing: "Ruft an", says: "Habt ihr was?" } }] }] })).toMatchObject({ stages: 4, doors: 1 });
    await expect(ops.journeyOutline(human, {})).rejects.toThrow(/send the ways in/);
    // A bad way in refuses the whole outline before anything is written.
    const w2 = await ops.ensureWorkspace({ id: "u-coach-2", name: "Coach 2" }, "de");
    const human2 = { workspaceId: w2.id, actor: "human:Test", locale: "de" as const };
    await expect(ops.journeyOutline(human2, { ...outline, doors: [{ name: "Kurz", leadsInto: 2, stages: [{ name: "Nur eine", scene: {} }] }] })).rejects.toThrow(/at least 2 stages/);
    await expect(ops.journeyOutline(human2, { ...outline, doors: [{ name: "Wohin", leadsInto: "Gibt es nicht", stages: outline.doors[0].stages }] })).rejects.toThrow(/not in the journey/);
    await expect(ops.journeyOutline(human2, { stages: [] })).rejects.toThrow(/names the stages/);
    expect(await ops.journeyList(w2.id)).toHaveLength(0);
    expect((await ops.journeyOutline(human2, { ...outline, doors: [{ ...outline.doors[0], leadsInto: "die idee" }] })).doors).toBe(1);
    // Laid out by someone else, the scenes still wait for the human in the workshop, and the one-time settling of
    // the coach's earlier outlines leaves them alone.
    expect((await ops.journeyBuild(w2.id)).step).toBe("look");
    expect(await ops.journeyCoachSettle({ workspaceId: w2.id, actor: "system" })).toEqual({ settled: [] });
    expect((await ops.journeyList(w2.id)).some((st) => st.confirmedAt)).toBe(false);
    // An outline the coach wrote before its click counted as the yes is settled once, and only once.
    const { getDb, schema } = await import("@/db");
    const { eq } = await import("drizzle-orm");
    await (await getDb()).update(schema.journeyStages).set({ confirmedAt: null }).where(eq(schema.journeyStages.workspaceId, w.id));
    expect(await ops.journeyUnsettledWorkspaces()).toContain(w.id);
    expect((await ops.journeyBuild(w.id)).step).toBe("look");
    expect((await ops.journeyCoachSettle({ workspaceId: w.id, actor: "system" })).settled.length).toBeGreaterThanOrEqual(2);
    expect((await ops.journeyBuild(w.id)).step).toBe("done");
    expect((await ops.journeyBuild(w.id, door.key)).step).toBe("done");
    // The way in the human added by hand is not the coach's: it still waits for them.
    const byHand = (await ops.journeyView(w.id)).journeys.find((j) => j.name === "Das Ferienhaus fällt aus")!;
    expect((await ops.journeyList(w.id, byHand.key)).some((st) => st.confirmedAt)).toBe(false);
    expect(await ops.journeyCoachSettle({ workspaceId: w.id, actor: "system" })).toEqual({ settled: [] });
  } finally {
    if (was === undefined) delete process.env.ADVISOR_KEY;
    else process.env.ADVISOR_KEY = was;
  }
});
test("Customer journey: the beginning of a main journey becomes a way in, where the ways in meet", async () => {
  const w = await ops.ensureWorkspace({ id: "u-split", name: "Split" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const scene = (doing: string) => ({ where: "Zuhause", doing, says: `${doing}!` });
  await ops.journeyOutline(human, {
    cast: { who: "Lotte, Mitte 30" },
    stages: ["Das Leben davor", "Die Suche", "Der Bericht", "Peter legt los", "Ideen sammeln", "Unterwegs"].map((name) => ({ name, scene: scene(name) })),
    doors: [{ name: "Der erste Camper", cast: { who: "Jemand, der zum ersten Mal mietet" }, leadsInto: 5, stages: [{ name: "Das Mietpaket", scene: scene("Mietet") }, { name: "Andere zeigen den Weg", scene: scene("Staunt") }] }],
  });
  for (const st of await ops.journeyList(w.id)) await ops.journeyConfirm(human, st.key);
  const main = (await ops.journeysOf(w.id)).find((j) => !j.leadsInto)!;
  const first = (await ops.journeysOf(w.id)).find((j) => j.leadsInto)!;
  await ops.journeyReview(human, main.key, true);
  await ops.journeyReview(human, first.key, true);
  expect((await ops.journeyBuild(w.id, main.key)).step).toBe("done");
  // Only the human moves stages between journeys, a way in needs enough stages before, and a way in is not split again.
  await expect(ops.journeySplit({ ...human, actor: "agent:X" }, "peter_legt_los", { name: "Der erfahrene Camper" })).rejects.toThrow(/Only the human/);
  await expect(ops.journeySplit(human, "die_suche", { name: "Zu kurz" })).rejects.toThrow(/at least 2 stages/);
  await expect(ops.journeySplit(human, "andere_zeigen_den_weg", { name: "Nein" })).rejects.toThrow(/not split again/);
  await expect(ops.journeySplit(human, "peter_legt_los", { name: " " })).rejects.toThrow(/Name the way in/);
  const done = await ops.journeySplit(human, "peter_legt_los", { name: "Der erfahrene Camper", gather: true });
  expect(done).toMatchObject({ moved: ["das_leben_davor", "die_suche", "der_bericht"], regathered: [first.key] });
  // The stages keep their keys, scenes and yes; the main journey begins where the ways in meet, and both are told.
  const view = await ops.journeyView(w.id);
  const seasoned = view.journeys.find((j) => j.key === done.door)!;
  expect(seasoned).toMatchObject({ leadsInto: "peter_legt_los", cast: { who: "Lotte, Mitte 30" } });
  expect((await ops.journeyList(w.id, done.door)).map((st) => [st.key, st.position, Boolean(st.confirmedAt)])).toEqual([["das_leben_davor", 0, true], ["die_suche", 1, true], ["der_bericht", 2, true]]);
  expect((await ops.journeyList(w.id, main.key)).map((st) => st.key)).toEqual(["peter_legt_los", "ideen_sammeln", "unterwegs"]);
  expect(view.journeys.find((j) => j.key === first.key)?.leadsInto).toBe("peter_legt_los");
  expect((await ops.journeyBuild(w.id, done.door)).step).toBe("done");
  expect((await ops.journeyBuild(w.id, first.key)).step).toBe("done");
  const [entry] = await ops.journalQuery(w.id, { type: "journey.split", limit: 1 });
  expect(entry.details).toMatchObject({ journey: main.key, door: done.door, at: "peter_legt_los", orderBefore: ["das_leben_davor", "die_suche", "der_bericht", "peter_legt_los", "ideen_sammeln", "unterwegs"] });
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "stage", key: "die_suche" }], type: "journey.split", limit: 1 })).length).toBe(1);
});
test("Growth coach: the few figures that decide growth, each at its stage, and ideas as tasks, in one step", async () => {
  const w = await ops.ensureWorkspace({ id: "u-growth", email: "growth@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  await ops.hire(human, { pack: "growth", sells: "Wohnmobile für Einsteiger", choices: { stage: "running", customer: "Eine Frau Anfang 30" }, takes: ["content"], systems: [], locale: "de" });
  await ops.journeyAdopt(human, "camper_app");
  const view = await ops.journeyView(w.id);
  const main = view.journeys.find((j) => !j.leadsInto)!;
  const door = view.journeys.find((j) => j.leadsInto)!;
  const buy = main.stages[3];
  // Everything is checked first: an unknown stage, a nameless figure or too many refuse it all.
  await expect(ops.journeyFigures(human, { figures: [{ stage: "Gibt es nicht", name: "X" }] })).rejects.toThrow(/no stage/);
  await expect(ops.journeyFigures(human, { figures: [{ stage: buy.key }] })).rejects.toThrow(/needs a name/);
  await expect(ops.journeyFigures(human, { figures: Array.from({ length: 6 }, () => ({ stage: buy.key, name: "Y" })) })).rejects.toThrow(/At most 5/);
  await expect(ops.journeyFigures(human, { figures: [{ stage: buy.key, name: "A", main: true }, { stage: buy.key, name: "B", main: true }] })).rejects.toThrow(/Only one/);
  expect(await ops.journeyFigures(human, { figures: [] }).catch((e) => e.message)).toMatch(/Name the figures/);
  expect((await ops.journeyView(w.id)).stages.some((st) => st.kpi)).toBe(false);

  const done = await ops.journeyFigures(human, {
    figures: [
      { stage: door.stages.at(-1)!.name, name: "Neue Erstmieter über KI-Chats", unit: "pro Monat", target: 40, now: 12 },
      { stage: buy.key, name: "Testwochen, die zu einem Jahr werden", unit: "%", target: 30, now: 18, main: true },
    ],
    ideas: [{ stage: door.stages.at(-1)!.key, text: "In KI-Antworten zu 'Wohnmobil für Anfänger' auftauchen\nEine Seite mit den Fragen der Einsteiger" }],
  });
  expect(done).toMatchObject({ tasks: 1 });
  expect(done.figures).toHaveLength(2);
  const after = await ops.journeyView(w.id);
  const atBuy = after.stages.find((st) => st.key === buy.key)!;
  expect(atBuy.kpi).toMatchObject({ name: "Testwochen, die zu einem Jahr werden", value: 18, target: 30 });
  expect((await ops.kpiOverview(w.id, 1)).find((k) => k.key === atBuy.kpi!.key)?.onDesk).toBe(true);
  // A second figure at a stage that has one is watched there as well; the idea is a task on its stage.
  await ops.journeyFigures(human, { figures: [{ stage: buy.key, name: "Absprünge vor der Buchung", direction: "down" }] });
  expect((await ops.journeyView(w.id)).stages.find((st) => st.key === buy.key)!.figures.map((k) => k.name)).toContain("Absprünge vor der Buchung");
  const tasks = await ops.itemList(w.id, "to_agent", "open");
  expect(tasks.some((i) => i.title === "In KI-Antworten zu 'Wohnmobil für Anfänger' auftauchen")).toBe(true);
  // From the goal back to paths in a few numbers: a straight line per figure and case, put as one approval.
  const month = new Date().toISOString().slice(0, 7);
  const goal = `${Number(month.slice(0, 4)) + 1}${month.slice(4)}`;
  await expect(ops.kpiPathsPropose(human, [{ kpi: atBuy.kpi!.key, from: month, to: goal, start: 18, worst: 35, base: 30, best: 40 }], "Ziel")).rejects.toThrow();
  const paths = await ops.kpiPathsPropose(human, [{ kpi: atBuy.kpi!.key, from: month, to: goal, start: 18, worst: 24, base: 30, best: 36 }], "40 Buchungen in einem Jahr brauchen 30 % Abschluss");
  expect(paths).toMatchObject({ kind: "approval", status: "open" });
  await ops.itemResolve(human, paths.id, "done", "");
  const [drawn] = await ops.kpiPaths(w.id, { key: atBuy.kpi!.key });
  expect(drawn.path).toHaveLength(13);
  expect(drawn.path.at(-1)).toMatchObject({ period: goal, worst: 24, base: 30, best: 36 });
  expect(drawn.path[0]).toMatchObject({ period: month, base: 18 });
  const [entry] = await ops.journalQuery(w.id, { type: "journey.figured", limit: 1 });
  expect((entry.details as { figures: string[] }).figures).toHaveLength(1);
});
