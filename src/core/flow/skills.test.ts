import { expect, test } from "vitest";
import { mcpClient } from "../mcp";
import * as ops from "../ops";
import "./setup";

test("Knowledge by kind and skill: what a skill brings along, what is still only questions, what is missing", async () => {
  const w = await ops.ensureWorkspace({ id: "u-know", email: "know@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "de" as const };
  await ops.skillAddTemplates(human, ["answer_where_is_my_order", "handle_return"]);

  // The active skills look up tone, answers, returns and shipping terms. The documents came with the skills,
  // as questions; none of it is written yet, so all four are gaps, each with its document.
  const gaps = await ops.knowledgeGaps(w.id);
  expect(gaps.map((g) => g.key).sort()).toEqual(["reply_templates", "returns_policy", "shipping_terms", "tone"]);
  expect(gaps.every((g) => g.docId)).toBe(true);
  // The Archive counts what lies behind it: the gaps, the active skills, the week's journal, nothing stored yet.
  const archive = await ops.archiveCounts(w.id);
  expect(archive).toMatchObject({ knowledgeGaps: 4, skills: 2, documents: 0, files: 0 });
  expect(archive.journalWeek).toBeGreaterThan(0);
  expect(archive.rules).toBe((await ops.ruleList(w.id)).length);
  expect(archive.team).toBe((await ops.roleList(w.id)).length);
  expect(archive.records).toBe((await ops.recordCounts(w.id)).reduce((a, k) => a + k.count, 0));
  expect((await ops.archiveCounts(w.id, new Date(Date.now() + 30 * 86400000))).journalWeek).toBe(0);
  expect((await ops.journalQuery(w.id, { type: "skill.activated", refs: [{ kind: "skill", key: "handle_return" }] }))[0].details).toMatchObject({ documents: expect.arrayContaining([expect.objectContaining({ title: "Retouren: was gilt" })]) });
  expect(await ops.docAddTemplates(human, ["tone"])).toEqual([]); // adding twice changes nothing
  const tone = await ops.docGet(w.id, gaps.find((g) => g.key === "tone")!.docId!);
  expect(tone).toMatchObject({ kind: "guideline", area: "customers", templateKey: "tone" });
  expect(tone.body).toContain("## Anrede");
  // Still only questions: listed as unfilled, still a gap, and not handed to the agent.
  expect((await ops.docList(w.id))[0]).toMatchObject({ unfilled: true });
  expect((await ops.knowledgeGaps(w.id)).find((g) => g.key === "tone")).toMatchObject({ docId: tone.id, wantedBy: expect.arrayContaining(["„Wo ist mein Paket“ beantworten"]) });
  // What reaches the agent is only what is written: here the craft that came with the skill, none of the company's own documents.
  expect((await ops.docsForSkill(w.id, "handle_return")).map((d) => d.title)).toEqual(["Handwerk: Retouren lesen"]);

  // Saving with the skills on offer keeps the links to library skills not added yet.
  const saved = await ops.docWrite(human, { id: tone.id, title: tone.title, body: "## Anrede\nWir duzen. Kurz und freundlich.", skills: ["handle_return"] });
  expect(saved.skills).toEqual(expect.arrayContaining(["handle_return", "triage_requests", "handle_complaint"]));
  expect(saved.skills).not.toContain("answer_where_is_my_order"); // on offer and unticked
  await ops.docWrite(human, { id: tone.id, title: tone.title, body: saved.body, skills: ["handle_return", "answer_where_is_my_order"] });
  expect((await ops.knowledgeGaps(w.id)).map((g) => g.key)).not.toContain("tone");
  const returns = await ops.docWrite(human, { title: "Retouren", body: "30 Tage ab Zustellung.", kind: "facts", area: "customers", skills: ["handle_return", "gibt_es_nicht"] });
  expect(returns.skills).toEqual(["handle_return"]);
  const everyone = await ops.docWrite(human, { title: "Wer entscheidet", body: "Arvid entscheidet über Geld.", kind: "guideline" });
  await ops.docWrite(bot, { title: "Wochenrückblick KW 48", body: "…", kind: "report", skills: ["handle_return"] });

  // With the skill: guidelines in full (its own and the ones for all work), facts by title, reports never.
  const brought = await ops.docsForSkill(w.id, "handle_return");
  expect(brought.map((d) => [d.kind, d.title, "body" in d])).toEqual([["facts", "Retouren", false], ["guideline", "Handwerk: Retouren lesen", true], ["guideline", "Wer entscheidet", true], ["guideline", "Wie wir Kunden schreiben", true]]);
  expect((await ops.docsForSkill(w.id, "answer_where_is_my_order")).map((d) => d.title)).toEqual(["Wer entscheidet", "Wie wir Kunden schreiben"]);
  expect((await ops.docList(w.id, undefined, { kind: "report" })).map((d) => d.title)).toEqual(["Wochenrückblick KW 48"]);
  expect(everyone.skills).toEqual([]);
});
test("A skill's history: who changed what and why, read off the journal, each entry against its own before", async () => {
  const w = await ops.ensureWorkspace({ id: "u-skill-history", email: "skill-history@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Ann", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };

  // Taken from the library, the skill comes into being in full: its first version is in the journal too.
  await ops.skillAddTemplates(human, ["weekly_review"]);
  const first = (await ops.changeHistory(w.id, "skill", "weekly_review")).changes;
  expect(first).toHaveLength(1);
  expect(first[0]).toMatchObject({ type: "skill.activated", created: true, actor: "human:Ann" });
  expect(first[0].changes.map((c) => c.field)).toEqual(expect.arrayContaining(["name", "summary", "body", "kpis", "trigger"]));
  const body = (await ops.skillGet(w.id, "weekly_review")).body;
  // Added again, it is only switched on: no second first version.
  await ops.skillAddTemplates(human, ["weekly_review"]);
  expect((await ops.journalQuery(w.id, { type: "skill.activated", refs: [{ kind: "skill", key: "weekly_review" }], limit: 1 }))[0].details).not.toHaveProperty("before");

  // A piece changed by the agent, with its reason: only that field, before and after.
  await ops.withReason("The founder wants the review on Mondays.", () => ops.skillEdit(bot, { key: "weekly_review", append: "9. Send it on Monday." }));
  await ops.skillSetTrigger(human, "weekly_review", { kind: "manual" });
  await ops.skillSetActive(human, "weekly_review", false);
  const { changes, more } = await ops.changeHistory(w.id, "skill", "weekly_review");
  expect(more).toBe(false);
  expect(changes.map((c) => c.type)).toEqual(["skill.deactivated", "skill.trigger_set", "skill.saved", "skill.activated", "skill.activated"]);
  const [off, trigger, edit] = changes;
  expect(off).toMatchObject({ created: false, changes: [] });
  expect(trigger.changes).toEqual([{ field: "trigger", before: expect.objectContaining({ kind: expect.any(String) }), after: { kind: "manual" } }]);
  expect(edit).toMatchObject({ actor: "agent:Grok", reason: "The founder wants the review on Mondays.", created: false });
  expect(edit.changes).toEqual([{ field: "body", before: body, after: `${body.trimEnd()}\n\n9. Send it on Monday.` }]);

  // A page at a time.
  const page = await ops.changeHistory(w.id, "skill", "weekly_review", { limit: 2 });
  expect(page).toMatchObject({ more: true });
  expect((await ops.changeHistory(w.id, "skill", "weekly_review", { limit: 2, beforeId: page.changes[1].id })).changes.map((c) => c.type)).toEqual(["skill.saved", "skill.activated"]);

  // A skill of its own: made, then renamed; the name's change shows what it was.
  await ops.skillSave(human, { key: "c_x", name: "X", summary: "s", body: "1. a" });
  await ops.skillSave(human, { key: "c_x", name: "Y", summary: "s", body: "1. a" });
  const own = (await ops.changeHistory(w.id, "skill", "c_x")).changes;
  expect(own[0].changes).toEqual([{ field: "name", before: "X", after: "Y" }]);
  expect(own[1]).toMatchObject({ created: true });
});
test("Knowledge stays short however many reports are filed: lists by kind, counts, pages", async () => {
  const w = await ops.ensureWorkspace({ id: "u-archive", email: "archive@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.docWrite(human, { title: "Returns", body: "Thirty days.", kind: "facts" });
  await ops.docAddTemplates(human, ["lessons"]);
  for (let i = 0; i < 7; i++) await ops.docWrite({ ...human, actor: "agent:Test" }, { title: `Week ${i}`, body: "Review.", kind: "report" });
  expect(await ops.docCounts(w.id)).toEqual({ guideline: 1, facts: 1, template: 0, report: 7 });
  const holds = await ops.docList(w.id, undefined, { not: "report" });
  expect(holds.map((d) => d.kind).sort()).toEqual(["facts", "guideline"]);
  // Only a document from the library can still be its questions; one written by hand never is.
  expect(holds.find((d) => d.kind === "guideline")!.unfilled).toBe(true);
  expect(holds.find((d) => d.kind === "facts")!.unfilled).toBe(false);
  const first = await ops.docList(w.id, undefined, { kind: "report", limit: 5 });
  const second = await ops.docList(w.id, undefined, { kind: "report", limit: 5, offset: 5 });
  expect([first.length, second.length]).toEqual([5, 2]);
  expect(new Set([...first, ...second].map((d) => d.id)).size).toBe(7);
  expect((await ops.docList(w.id, "Week 3")).map((d) => d.title)).toEqual(["Week 3"]);
});
test("The skill library: every collection's skills, suggestions that say why, and a skill described in a sentence", async () => {
  const w = await ops.ensureWorkspace({ id: "u-library", email: "library@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  // Hired for growth, earning by the hour, without the appointments member.
  await ops.hire(founder, { pack: "growth", sells: "A physiotherapy practice", choices: { earns: "time" }, takes: ["content", "enquiries", "customers"], systems: [] });
  // The answer preselected appointments and billing: their standard work is suggested, with the answer as the reason.
  const suggested = await ops.skillSuggestions(w.id);
  expect(suggested.length).toBeLessThanOrEqual(ops.SKILL_SUGGESTIONS);
  expect(suggested.find((sg) => sg.key === "confirm_appointments")).toMatchObject({ reason: { kind: "answer", choice: "earns", option: "time" } });
  // A figure off its target makes the skills that feed it a suggestion, saying which figure.
  await ops.kpiAddTemplates(founder, ["overdue_receivables"]);
  await ops.kpiSetTarget(founder, "overdue_receivables", 100);
  await ops.kpiRecord(founder, "overdue_receivables", 900);
  expect((await ops.skillSuggestions(w.id)).map((sg) => sg.reason)).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "kpi", kpi: "overdue_receivables" })]));
  // The library holds every collection's skills, the company's own kind first, and one of another kind can be taken with what it needs.
  const library = await ops.skillLibrary(founder);
  expect(library[0].ownKind).toBe(true);
  expect(library.find((k) => k.key === "chase_stuck_orders")).toMatchObject({ ownKind: false, member: "shipping", memberInTeam: false, added: false });
  expect(await ops.skillAdd(founder, "reconcile_payouts")).toMatchObject({ added: true, key: "reconcile_payouts" });
  expect((await ops.contractList(w.id)).map((c) => c.name)).toEqual(expect.arrayContaining(["payout", "payment"]));
  // Added, a suggestion is no longer suggested.
  await ops.skillAddTemplates(founder, ["confirm_appointments"]);
  expect((await ops.skillSuggestions(w.id)).map((sg) => sg.key)).not.toContain("confirm_appointments");
  // A skill in the human's own words becomes a task for the co-founder, who looks in the library first.
  const task = await ops.skillDictate(founder, "Every Friday, write to everyone who had an appointment this week");
  expect(task).toMatchObject({ direction: "to_agent", kind: "task", title: expect.stringContaining("A skill for this") });
  expect(task.body).toContain("skill_templates");
  await expect(ops.skillDictate(founder, "short")).rejects.toThrow(/full sentence/);
});
test("What a skill needs comes with it, and the co-founder takes from the library what is missing", async () => {
  const w = await ops.ensureWorkspace({ id: "u-comes-along", email: "along@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const names = async () => (await ops.contractList(w.id)).map((c) => c.name);
  expect(await names()).not.toContain("credit_note");

  // The human had written the returns policy and tightened a contract before the skill came: both stay as they are.
  const [policy] = await ops.docAddTemplates(human, ["returns_policy"]);
  await ops.docWrite(human, { id: policy.id, title: policy.title, body: "30 days from delivery." });
  await ops.contractAddTemplates(human, ["credit_note"]);
  const own = await ops.contractUpsert(human, "credit_note", { type: "object", required: ["amount", "reason"], properties: { amount: { type: "number" }, reason: { type: "string" } } }, "Always with a reason.");

  await ops.skillAddTemplates(human, ["refund_customer", "receive_goods"]);
  expect(await names()).toEqual(expect.arrayContaining(["purchase_order", "goods_receipt", "stock_movement", "claim", "credit_note"]));
  expect(await ops.contractGet(w.id, "credit_note")).toMatchObject({ version: own.version, rules: "Always with a reason." });
  expect((await ops.docGet(w.id, policy.id)).body).toBe("30 days from delivery.");
  // The documents the skills look up are there as questions, so the Knowledge page tracks them as missing.
  const gaps = await ops.knowledgeGaps(w.id);
  expect(gaps.length).toBeGreaterThan(0);
  expect(gaps.every((g) => g.docId)).toBe(true);
  expect(gaps.map((g) => g.key)).not.toContain("returns_policy");
  // What came along is in the journal, on the skill's entry and as entries of its own.
  const [activated] = await ops.journalQuery(w.id, { type: "skill.activated", refs: [{ kind: "skill", key: "receive_goods" }] });
  expect((activated.details as { contracts: string[] }).contracts).toEqual(expect.arrayContaining(["goods_receipt", "claim"]));
  expect((await ops.journalQuery(w.id, { type: "contract.saved", refs: [{ kind: "contract", key: "goods_receipt" }] })).length).toBe(1);
  // Adding the skill again brings nothing twice.
  const count = (await ops.docList(w.id)).length;
  await ops.skillAddTemplates(human, ["refund_customer"]);
  expect((await ops.docList(w.id)).length).toBe(count);

  // Every library skill declares the contracts it names beyond the starter ones, so they can come along.
  const { SKILL_TEMPLATES } = await import("../skill-templates");
  const { CONTRACT_TEMPLATES } = await import("../contract-templates");
  const { inPack, PACKS } = await import("../packs");
  for (const skill of SKILL_TEMPLATES) {
    const packs = skill.pack === "all" ? [...PACKS] : [skill.pack ?? "commerce"];
    for (const name of skill.contracts ?? []) for (const pack of packs) expect(inPack(CONTRACT_TEMPLATES, pack).map((c) => c.name), `${skill.key}: ${name}`).toContain(name);
    const named = [...`${skill.body.en}\n${skill.body.de}`.matchAll(/record_(?:query|save) (?:on|auf) [“„"]([a-z_]+)[”“"]/g)].map((m) => m[1]);
    for (const pack of packs) {
      const starter = new Set(inPack(CONTRACT_TEMPLATES, pack).filter((c) => c.starter).map((c) => c.name));
      expect(named.filter((n) => !starter.has(n) && !skill.contracts?.includes(n)), `${skill.key} names contracts that do not come with it`).toEqual([]);
    }
  }

  // The agent reads what the library offers and takes one on purpose; an existing contract is left alone.
  const { client, close } = await mcpClient(bot);
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: Boolean(r.isError), text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) };
  };
  const offered = (await tool("contract_templates")).json as { name: string; title: string; about: string; added: boolean }[];
  expect(offered.find((c) => c.name === "quote")).toMatchObject({ title: "Quote", added: false });
  expect(offered.find((c) => c.name === "credit_note")).toMatchObject({ added: true });
  expect(offered.map((c) => c.name)).not.toContain("post"); // another collection's
  expect((await tool("contract_add", { name: "quote", reason: "a business customer asked for an offer" })).json).toMatchObject({ added: true, name: "quote" });
  expect((await ops.journalQuery(w.id, { type: "contract.saved", refs: [{ kind: "contract", key: "quote" }] }))[0]).toMatchObject({ actor: "agent:Test", details: { reason: "a business customer asked for an offer" } });
  expect((await tool("contract_add", { name: "credit_note" })).json).toMatchObject({ added: false, note: expect.stringContaining("left as it is") });
  expect(await ops.contractGet(w.id, "credit_note")).toMatchObject({ version: own.version, rules: "Always with a reason." });
  expect((await tool("contract_add", { name: "post" })).text).toContain("The library has no contract");
  expect((await tool("contract_templates")).json.find((c: { name: string }) => c.name === "quote").added).toBe(true);

  // The same for knowledge: started from its template it is tracked as missing until something is written.
  const docs = (await tool("knowledge_templates")).json as { key: string; added: boolean; written?: boolean; id?: string }[];
  expect(docs.find((d) => d.key === "returns_policy")).toMatchObject({ added: true, written: true, id: policy.id });
  expect(docs.find((d) => d.key === "tone")).toMatchObject({ added: false });
  expect(docs.map((d) => d.key)).not.toContain("voice");
  const started = (await tool("knowledge_add", { key: "tone" })).json;
  expect(started).toMatchObject({ added: true, body: expect.stringContaining("##") });
  expect((await ops.docList(w.id)).find((d) => d.id === started.id)).toMatchObject({ templateKey: "tone", unfilled: true });
  expect((await tool("knowledge_add", { key: "tone" })).json).toMatchObject({ added: false, id: started.id });
  expect((await tool("knowledge_add", { key: "returns_policy" })).json).toMatchObject({ added: false, id: policy.id });
  expect((await ops.docGet(w.id, policy.id)).body).toBe("30 days from delivery.");
  expect((await tool("knowledge_add", { key: "voice" })).text).toContain("The library has no document");
  // A read-only access may look, not take.
  const reader = await mcpClient({ ...bot, readOnly: true });
  expect(((await reader.client.callTool({ name: "contract_templates", arguments: {} })) as { isError?: boolean }).isError).toBeFalsy();
  expect(((await reader.client.callTool({ name: "contract_add", arguments: { name: "ticket" } })) as { isError?: boolean }).isError).toBe(true);
  expect(((await reader.client.callTool({ name: "knowledge_add", arguments: { key: "tone" } })) as { isError?: boolean }).isError).toBe(true);
  await reader.close();
  await close();
});
test("Who does a member's work is set on its own, and the rest of the member stays as it is", async () => {
  const w = await ops.ensureWorkspace({ id: "u-role-way", name: "Way" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  await ops.roleSave(human, { key: "texter", name: "Texter", description: "Prüft Texte", skillKeys: [] });
  await ops.roleSetWay(human, "texter", "by_hand", "ChatGPT Plus");
  expect((await ops.roleList(w.id))[0]).toMatchObject({ way: "by_hand", thinker: "ChatGPT Plus", name: "Texter", description: "Prüft Texte" });
  await ops.roleSetWay(human, "texter", "connected");
  expect((await ops.roleList(w.id))[0]).toMatchObject({ way: "connected", thinker: "ChatGPT Plus", description: "Prüft Texte" });
  await expect(ops.roleSetWay(human, "niemand", "connected")).rejects.toThrow(/does not exist/);
  const saved = await ops.journalQuery(w.id, { type: "role.saved", refs: [{ kind: "role", key: "texter" }] });
  expect(saved[0].details).toMatchObject({ way: "connected", before: { way: "by_hand" } });
});
test("Editing in parts: a long skill is read whole in pieces and changed piece by piece, switching it off pauses every entry that runs it, entries, members and tasks change only in what is given", async () => {
  const w = await ops.ensureWorkspace({ id: "u-parts", email: "parts@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(founder, "Run operations.");
  const grok = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Grok")))!;
  const { client, close } = await mcpClient(grok);
  const use = async (name: string, args: Record<string, unknown>) => {
    const out = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: Boolean(out.isError), text: out.content[0].text, json: out.isError ? null : JSON.parse(out.content[0].text) };
  };

  // A body longer than one answer comes whole, in pieces, never cut.
  const line = (i: number) => `${i}. Step number ${i}: read the orders of the day and write down what is unusual about them.\n`;
  const long = Array.from({ length: 300 }, (_, i) => line(i + 1)).join("");
  const made = await use("skill_save", { name: "Cockpit", summary: "Every morning.", body: long });
  expect(made.isError).toBe(false);
  const key = made.json.key;
  let got = "";
  let offset: number | undefined;
  for (let n = 0; n < 20; n++) {
    const piece = (await use("skill_get", { key, ...(offset ? { offset } : {}) })).json;
    expect(piece._cut).toBeUndefined();
    got += piece.body;
    offset = piece.bodyPart?.next;
    if (!offset) break;
  }
  expect(got).toBe(long);
  // With a long guideline beside it the first piece is still whole: what is fitted around it is the rest.
  await ops.docWrite(founder, { title: "How we report", body: "Write short. ".repeat(900), kind: "guideline", skills: [key] });
  const first = (await use("skill_get", { key })).json;
  expect(first.body).toBe(long.slice(0, first.bodyPart.to));
  expect(first.body.length).toBeGreaterThan(5000);

  // A long list comes in pages that fit whole: no entry is lost between nextCursor and the next page.
  const many = await Promise.all(Array.from({ length: 30 }, (_, i) => ops.scheduleSave(founder, { title: `Long routine ${i}`, recurrence: { freq: "daily", time: "06:00" }, instructions: `Routine ${i}: ` + "check every listing and write down what changed. ".repeat(40) })));
  const seen: string[] = [];
  let cursor: string | undefined;
  for (let n = 0; n < 50; n++) {
    const page = (await use("timetable_list", { full: true, limit: 50, ...(cursor ? { cursor } : {}) })).json;
    expect(page._cut).toBeUndefined();
    seen.push(...page.entries.map((e: { id: string }) => e.id));
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  expect(many.every((m) => seen.includes(m.id))).toBe(true);
  expect(new Set(seen).size).toBe(seen.length);

  // Changed piece by piece: one place replaced, a step appended, renamed; the rest stays, the journal has the state before.
  expect((await use("skill_save", { key, replace: [{ find: "Step number" , with: "x" }] })).text).toMatch(/more than once/);
  expect((await use("skill_save", { key, replace: [{ find: "nowhere in it", with: "x" }] })).text).toMatch(/Not found/);
  const edited = await use("skill_save", { key, name: "Cockpit 07:30", replace: [{ find: line(2), with: "2. Check what was left lying.\n" }], append: "301. Report with work_report." });
  expect(edited.isError).toBe(false);
  const skill = await ops.skillGet(w.id, key);
  expect(skill).toMatchObject({ key, name: "Cockpit 07:30", summary: "Every morning." });
  expect(skill.body).toBe(long.replace(line(2), "2. Check what was left lying.\n").trimEnd() + "\n\n301. Report with work_report.");
  expect((await ops.journalQuery(w.id, { type: "skill.saved", refs: [{ kind: "skill", key }], limit: 1 }))[0].details).toMatchObject({ name: "Cockpit 07:30", before: { name: "Cockpit", body: long } });
  expect((await use("skill_save", { name: "Half" })).text).toMatch(/needs name, summary and body/);

  // Switched off, every entry that runs it pauses, also one that is not the skill's own; switched on, those come back.
  const entry = await ops.scheduleSave(grok, { title: "Morning cockpit", recurrence: { freq: "daily", time: "07:30" }, skillKey: key, instructions: "Run the cockpit." });
  const handPaused = await ops.scheduleSave(founder, { title: "Cockpit, weekends", recurrence: { freq: "weekly", weekdays: [6], time: "09:00" }, skillKey: key });
  await ops.scheduleSetActive(founder, handPaused.id, false);
  await use("skill_remove", { key });
  const byId = async (id: string) => (await ops.scheduleList(w.id)).find((e) => e.id === id)!;
  expect((await byId(entry.id)).active).toBe(false);
  // An edit leaves a switched-off skill off; active: true brings it back, and with it what it paused.
  await use("skill_save", { key, append: "302. Done." });
  expect((await ops.skillGet(w.id, key)).active).toBe(false);
  await use("skill_save", { key, active: true });
  expect((await ops.skillGet(w.id, key)).active).toBe(true);
  expect((await byId(entry.id)).active).toBe(true);
  expect((await byId(handPaused.id)).active).toBe(false);

  // A timetable entry changes only in what is given: a new time keeps its title, skill and instructions.
  const moved = await use("timetable_save", { id: entry.id, recurrence: { freq: "daily", time: "07:00" } });
  expect(moved.isError).toBe(false);
  expect(await byId(entry.id)).toMatchObject({ title: "Morning cockpit", skillKey: key, instructions: "Run the cockpit.", recurrence: { freq: "daily", time: "07:00" } });
  expect((await use("timetable_save", { title: "No times" })).text).toMatch(/needs title and recurrence/);

  // A member changes only in what is given; a skill given to one member leaves the one that had it.
  const old = await use("team_save", { name: "Old bot", description: "Did the cockpit.", skills: [key] });
  const fresh = await use("team_save", { name: "Tours", description: "Tours and cockpit." });
  expect((await use("team_save", { key: old.json.key, name: "Old bot (dissolved)" })).json).toMatchObject({ description: "Did the cockpit.", skills: [key] });
  expect((await use("team_save", { key: fresh.json.key, add_skills: [key] })).json).toMatchObject({ description: "Tours and cockpit.", skills: [key] });
  const team = await ops.roleList(w.id);
  expect(team.find((r) => r.key === old.json.key)!.skillKeys).toEqual([]);
  expect((await byId(entry.id)).roleKey).toBe(null);
  expect((await ops.journalQuery(w.id, { type: "role.saved", refs: [{ kind: "role", key: old.json.key }], limit: 1 }))[0].details).toMatchObject({ skills: [], movedTo: fresh.json.key, before: { skills: [key] } });
  await use("timetable_save", { id: entry.id, role: fresh.json.key });
  expect(await byId(entry.id)).toMatchObject({ roleKey: fresh.json.key, agent: "Tours", title: "Morning cockpit", skillKey: key });

  // A task is handed on with its number and history, never made anew; done is desk_resolve.
  const task = await ops.taskGive(grok, { to: old.json.key, title: "Write the December PRs" });
  await ops.taskNote(grok, task.id, { note: "Started on the list of outlets.", working: true });
  const handed = await use("desk_task_note", { id: task.id, to: fresh.json.key, note: "Old bot is dissolved; Tours carries this on." });
  expect(handed.isError).toBe(false);
  expect(await ops.taskGet(w.id, task.id)).toMatchObject({ id: task.id, to: fresh.json.key, state: "working" });
  expect((await ops.taskHistory(w.id, task.id, 15)).length).toBeGreaterThanOrEqual(2);
  expect((await ops.journalQuery(w.id, { type: "task.noted", refs: [{ kind: "item", key: task.id }], limit: 1 }))[0].details).toMatchObject({ to: fresh.json.key, toBefore: old.json.key });
  expect((await use("desk_task_note", { id: task.id, to: "nobody", note: "Try someone else." })).text).toMatch(/no team member/);
  const oldAccess = { ...grok, roleKey: old.json.key };
  await expect(ops.taskNote(oldAccess, task.id, { note: "Back to me.", to: old.json.key })).rejects.toThrow(/Only whoever has the task/);
  await use("desk_resolve", { id: task.id, status: "done", response: "Sent 4 PRs." });
  expect((await ops.taskGet(w.id, task.id)).state).toBe("completed");

  // Mail is searched by whom it was given to (an empty archive here, the filter only).
  expect((await ops.mailArchiveSearch(w.id, { assigned: fresh.json.key, unread: true })).messages).toEqual([]);

  // A routine with no prompt there at all, by design, is taken as it is and leaves nothing open.
  const imp = await ops.importBatch(grok, { livesIn: "Grok", type: "routine", items: [{ id: "s1", name: "Sparring partner", recurrence: { freq: "weekly", weekdays: [1], time: "10:00" } }] });
  expect(imp.items[0]).toMatchObject({ state: "open", check: "text_missing" });
  const taken = await ops.importBatch(grok, { livesIn: "Grok", type: "routine", items: [{ id: "s1", name: "Sparring partner", recurrence: { freq: "weekly", weekdays: [1], time: "10:00" }, noPrompt: true }] });
  expect(taken).toMatchObject({ promptMissing: 0, items: [{ check: "present", target: { kind: "schedule", key: imp.items[0].target!.key } }] });
  const kinds = (await ops.importStatus(w.id)).places[0].kinds as { kind: string; promptMissing: string[] }[];
  expect(kinds.find((k) => k.kind === "routine")!.promptMissing).toEqual([]);
  expect((await byId(imp.items[0].target!.key)).instructions).toMatch(/^No prompt/);
  expect((await ops.importBatch(grok, { livesIn: "Grok", type: "routine", items: [{ id: "s2", name: "By hand", noPrompt: true }] })).items[0].state).toBe("refused");
  await close();
});
