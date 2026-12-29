import { expect, test } from "vitest";
import * as ops from "../ops";
import "./setup";

test("The demo company is a real one: built through the same functions, sealed, with a month behind it", async () => {
  // The sandbox offered first is the photography channel of the public pages, never a shop: built once per person.
  const first = await ops.playgroundCreate({ id: "u-first" }, "de");
  expect(first).toMatchObject({ name: "Brennweite", access: "active", plan: "pro", locale: "de" });
  expect((await ops.playgroundCreate({ id: "u-first" }, "de"))!.id).toBe(first!.id);
  expect(await ops.settlingIn(first!.id)).toEqual({ steps: [], open: 0 });
  expect(await ops.journalVerify(first!.id)).toMatchObject({ intact: true, unsealed: 0 });
  expect((await ops.operatorOverview()).accounts.some((a) => a.id === first!.id)).toBe(false);
  // The roastery's month is still told, as a demo company of one's own.
  const demo = await ops.playgroundCreate({ id: "u-roastery" }, "de", "coffee");
  expect(demo).toMatchObject({ name: "Kaffeekontor", access: "active", plan: "pro", locale: "de" });
  // It is set up, with nothing left to put in, and what its co-founder worked out in its first weeks is written down.
  expect(await ops.settlingIn(demo.id)).toEqual({ steps: [], open: 0 });
  const written = (await ops.docList(demo.id)).filter((d) => ["understanding", "goal", "concept", "findings", "working_agreement"].includes(d.templateKey ?? ""));
  expect(written.map((d) => d.unfilled)).toEqual([false, false, false, false, false]);
  // Its customer's way, with the figure of the order step on its path.
  expect((await ops.journeyView(demo.id)).stages.map((st) => st.evidence)).toEqual(["seen", "seen", "seen", "assumed", "assumed", "seen", "seen", "seen", "assumed", "assumed"]);
  // Told as scenes with one main character, from its own story: the roastery's ten stages.
  expect((await ops.journeyView(demo.id)).stages).toHaveLength(10);
  expect((await ops.journeyView(demo.id)).journeys[0].cast?.who).toMatch(/^Jonas/);
  expect((await ops.journeyView(demo.id)).stages.every((st) => ops.sceneReady(st.scene))).toBe(true);
  expect((await ops.journeyBuild(demo.id)).step).toBe("done");
  // Each stage shows the picture its example story was drawn with.
  expect((await ops.journeyView(demo.id)).stages.every((st) => st.picture?.mime === "image/webp")).toBe(true);
  expect((await ops.kpiPaths(demo.id, { key: "revenue_per_day" }))[0].path).toHaveLength(12);
  // Every stage is measured and something works on it: figures with a month of values, projects, campaigns, experiments, a task.
  const journey = (await ops.journeyView(demo.id)).stages;
  expect(journey.every((st) => st.kpi && st.kpi.value !== null)).toBe(true);
  expect(journey.every((st) => st.projects.length + st.objects.length + st.tasks.length > 0)).toBe(true);
  expect(journey.map((st) => st.objects.map((o) => o.contract).join("+"))).toEqual(["campaign", "experiment", "", "experiment", "campaign", "", "campaign", "", "", "experiment"]);
  expect(journey[9].tasks).toHaveLength(1);
  // The stage furthest below its path is the one the open task and a project work on: first buyers who order again.
  expect((await ops.journeyView(demo.id)).furthestBelow).toBe(journey[9].key);
  expect(journey[9].projects).toHaveLength(1);
  // A stage names what works on it, not only how many: the experiment with its idea and state.
  expect(journey[1].items).toEqual([expect.objectContaining({ contract: "experiment", status: "running", title: expect.stringContaining("Bäckerei") })]);
  // On its path: this month's plan is its target, below it the figure shows as off target.
  expect((await ops.kpiOverview(demo.id)).find((k) => k.key === "repeat_rate")).toMatchObject({ target: 20, band: { base: 20 } });
  expect((await ops.kpiPaths(demo.id)).map((p) => p.key).sort()).toEqual(["ai_mentions", "ai_referrals", "bakery_bags", "guide_visits", "profile_visits", "referral_cards", "repeat_rate", "revenue_per_day", "review_rate", "search_impressions"]);
  // A company that runs: a member for the journey's work, its accounts, its knowledge written, every figure with values,
  // what arrived through its doors, and a co-founder that came in this morning.
  expect((await ops.roleList(demo.id)).map((r) => r.key)).toContain("marketing");
  expect((await ops.accountList(demo.id)).map((a) => a.service).sort()).toEqual(["dhl", "google", "mailwerk", "instagram", "paypal", "shopify"].sort());
  expect(await ops.knowledgeGaps(demo.id)).toEqual([]);
  expect((await ops.kpiOverview(demo.id)).filter((k) => k.history.length === 0).map((k) => k.key)).toEqual([]);
  expect((await ops.recordPage(demo.id, "payment", {})).rows.length).toBe(6);
  expect((await ops.cofounderPresence(demo.id)).state).not.toBe("never");
  // Each language has its own, with its own words.
  const english = await ops.playgroundCreate({ id: "u-roastery-en" }, "en", "coffee");
  expect(english).toMatchObject({ name: "Coffee Corner", locale: "en" });
  expect(english.id).not.toBe(demo.id);
  expect((await ops.itemList(english.id, "to_human", "open")).map((i) => i.title)).toContain("Two payments match no invoice");
  expect((await ops.operatorOverview()).accounts.some((a) => a.id === english.id)).toBe(false);
  const chain = await ops.journalVerify(demo.id);
  expect(chain).toMatchObject({ intact: true, unsealed: 0 });
  expect(chain.entries).toBeGreaterThan(80);
  // Its journal reads like time passing: the first entry is about a month old, the last one recent.
  const [newest] = await ops.journalQuery(demo.id, { limit: 1 });
  const [oldest] = await ops.journalQuery(demo.id, { limit: 1, oldestFirst: true });
  expect(Date.now() - oldest.at.getTime()).toBeGreaterThan(29 * 86400_000);
  expect(Date.now() - newest.at.getTime()).toBeLessThan(86400_000);
  expect((await ops.itemList(demo.id, "to_human", "open")).map((i) => i.kind).sort()).toEqual(["approval", "request"]);
  // Mara's two asks, and the team at work this morning: each member at a task, the questions naming who asks.
  expect((await ops.itemList(demo.id, "to_agent", "open")).length).toBe(5);
  expect((await ops.itemList(demo.id, "to_human", "open")).every((i) => i.fromRole)).toBe(true);
  const office = await ops.teamOffice(demo.id);
  // A member the story sits at a task is at that task at any hour: the seed leaves no run open for it.
  expect(office.members.find((m) => m.key === "support")).toMatchObject({ doing: { kind: "working" }, waitsOn: { kind: "member", member: "shipping" } });
  expect(office.members.find((m) => m.key === "shipping")!.doing).toMatchObject({ kind: "working" });
  expect((await ops.recordPage(demo.id, "order", {})).rows.length).toBe(6);
  // Its buyers are customers of their own, and an order leads to the one who placed it.
  expect((await ops.recordPage(demo.id, "customer", {})).rows.length).toBe(6);
  expect((await ops.recordLinked(demo.id, "order", "shopify:1041")).some((l) => JSON.stringify(l).includes("erika@example.com"))).toBe(true);
  expect((await ops.kpiOverview(demo.id)).find((k) => k.key === "ship_within_24h")!.history.length).toBeGreaterThan(20);
  expect((await ops.skillList(demo.id, { activeOnly: true })).length).toBeGreaterThan(5);
  expect(demo.apps.sort()).toEqual(["sources", "tools"]);
  // Its files hang where they belong: product shots on stock, the campaign's pictures on its project, the offer on the open approval, a picture on each stage of the customer journey.
  const files = await ops.fileList(demo.id);
  expect(files.length).toBe(19);
  expect((await ops.fileList(demo.id, { pictures: true })).length).toBe(17);
  expect((await ops.fileList(demo.id, { about: { kind: "stock", key: "KB-1" } })).map((f) => f.mime)).toEqual(["image/png"]);
  expect((await ops.fileList(demo.id, { about: { kind: "purchase_order", key: "PO-0027" } }))[0].refs.some((r) => r.kind === "item")).toBe(true);
  expect(files.every((f) => f.createdAt.getTime() < Date.now() - 60_000)).toBe(true);
  // Its calendars: fixed dates of the shop, and the gift season's days in a calendar of that project; the briefing names what comes.
  expect((await ops.calendarList(demo.id)).map((c) => [c.name, c.project?.status ?? null])).toEqual([["Messen & feste Termine", null], ["Geschenksaison", "open"]]);
  expect((await ops.briefing(demo.id)).comingUp?.map((d) => d.title)).toEqual(expect.arrayContaining(["Kaffeemesse", "Newsletter zu den Geschenksets geht raus", "Telefonat mit dem Rohkaffee-Importeur", "Probieren am Samstag im Laden"]));
  // What the team wrote while working are documents on their projects: the box comparison a table, the drafts texts.
  const documents = await ops.documentList(demo.id);
  expect(documents.map((d) => d.kind).sort()).toEqual(["table", "text", "text"]);
  expect(documents.every((d) => d.refs.some((r) => r.kind === "project") && d.updatedAt.getTime() < Date.now() - 60_000)).toBe(true);
  // It never shows up among the accounts the operator looks at.
  expect((await ops.operatorOverview()).accounts.some((a) => a.id === demo.id)).toBe(false);
}, 90_000);

test("A demo company of one's own: built with a month behind it, fully changeable, apart from the own company, and nothing leaves it", async () => {
  const user = { id: "u-play", email: "play@b.c", name: "Pia" };
  const own = await ops.ensureWorkspace(user, "en");
  expect(await ops.playgroundGet(user.id)).toBeNull();
  // Two clicks at once build one.
  const [play, again] = await Promise.all([ops.playgroundCreate(user, "en", "coffee"), ops.playgroundCreate(user, "en", "coffee")]);
  expect(again.id).toBe(play.id);
  expect(play).toMatchObject({ name: "Coffee Corner", access: "active", plan: "pro", locale: "en" });
  expect(play.id).not.toBe(own.id);
  expect((await ops.playgroundCreate(user, "en", "coffee")).id).toBe(play.id); // the one they have
  expect(await ops.isPlayground(play.id)).toBe(true);
  expect(await ops.isPlayground(own.id)).toBe(false);
  // It is a real company with a month behind it and a sealed journal.
  expect((await ops.recordPage(play.id, "order", {})).rows.length).toBe(6);
  expect((await ops.budgetView(play.id)).cap).toMatchObject({ limit: 3500 });
  expect(await ops.journalVerify(play.id)).toMatchObject({ intact: true, unsealed: 0 });
  const [oldest] = await ops.journalQuery(play.id, { limit: 1, oldestFirst: true });
  expect(Date.now() - oldest.at.getTime()).toBeGreaterThan(29 * 86400_000);
  // Unlike the shared demo it is theirs: they change it, and an AI can be connected to it.
  const me = { workspaceId: play.id, actor: "human:Pia", locale: "en" as const };
  await ops.budgetSet(me, { budget: "Freelancers", limit: 400 });
  expect((await ops.budgetView(play.id)).budgets.map((b) => b.name)).toContain("Freelancers");
  const token = await ops.createAgentToken(me, "My AI");
  expect(await ops.resolveAgentToken(token)).toMatchObject({ workspaceId: play.id });
  // Nothing leaves it: no mail, no mailbox, no phone.
  await expect(ops.mailSend(me, { to: "customer@example.com", subject: "Hi", body: "Hello" })).rejects.toThrow(/demo company: sending mail is switched off/);
  await expect(ops.mailboxConnect(me, "code", "https://x/y")).rejects.toThrow(/demo company/);
  await expect(ops.channelStartLink(me, user.id)).rejects.toThrow(/demo company/);
  // The person's own company knows nothing of it, and the operator does not count it as an account.
  expect((await ops.ensureWorkspace(user, "en")).id).toBe(own.id);
  expect((await ops.budgetView(own.id)).budgets.map((b) => b.name)).not.toContain("Freelancers");
  expect((await ops.operatorOverview()).accounts.map((a) => a.id)).toEqual(expect.not.arrayContaining([play.id]));
  expect((await ops.operatorOverview()).accounts.map((a) => a.id)).toContain(own.id);
  // Another person's is another company.
  const other = await ops.playgroundCreate({ id: "u-play-2" }, "de", "coffee");
  expect(other).toMatchObject({ name: "Kaffeekontor", locale: "de" });
  expect(other.id).not.toBe(play.id);
  // Built anew it is a fresh one; removed it is gone, with its accesses, and the own company stays.
  expect(await ops.playgroundRemove(user.id)).toEqual({ removed: true });
  expect(await ops.playgroundGet(user.id)).toBeNull();
  expect(await ops.resolveAgentToken(token)).toBeNull();
  const fresh = await ops.playgroundCreate(user, "en", "coffee");
  expect(fresh.id).not.toBe(play.id);
  expect((await ops.budgetView(fresh.id)).budgets.map((b) => b.name)).not.toContain("Freelancers");
  await ops.playgroundRemove(user.id);
  expect(await ops.playgroundRemove(user.id)).toEqual({ removed: false });
  expect((await ops.getWorkspace(own.id)).id).toBe(own.id);
}, 90_000);

test("Every stage of every example story and demo story has its picture, and every example names what it sells", async () => {
  const { JOURNEY_EXAMPLES, examplePictureFile } = await import("../journey-examples");
  const { DEMO_STORIES, demoPictureFile } = await import("../demo-stories");
  for (const e of JOURNEY_EXAMPLES) {
    expect(e.product.de && e.product.en, e.key).toBeTruthy();
    e.stages.forEach((_, i) => expect(examplePictureFile(e.key, i + 1, "de"), `${e.key}-${i + 1}`).not.toBeNull());
    // Each way in leads into a stage there is, and has its pictures too.
    (e.doors ?? []).forEach((d, di) => {
      expect(e.stages[d.leadsInto], `${e.key} door ${di + 1}`).toBeDefined();
      d.stages.forEach((_, i) => expect(examplePictureFile(`${e.key}-door${di + 1}`, i + 1, "de"), `${e.key}-door${di + 1}-${i + 1}`).not.toBeNull());
    });
  }
  for (const e of DEMO_STORIES) e.stages.forEach((_, i) => expect(demoPictureFile(e.key, i + 1, "de"), `${e.key}-${i + 1}`).not.toBeNull());
  // One list: every example is a company the sandbox can be built as, and the sandbox offers nothing else but what trades in goods.
  const { SANDBOX_CHOICES, SANDBOX_HELD_BACK } = await import("../demo-companies");
  expect([...SANDBOX_CHOICES]).toEqual(JOURNEY_EXAMPLES.map((e) => e.key).filter((k) => !SANDBOX_HELD_BACK.includes(k)));
  expect(SANDBOX_CHOICES).not.toContain("pharmacy");
});
