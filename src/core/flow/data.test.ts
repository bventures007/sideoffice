import { expect, test } from "vitest";
import { toolCatalog } from "../mcp";
import * as ops from "../ops";
import { DELIVERIES_PER_MINUTE, overLimit } from "@/lib/intake";
import { ws, agent, call } from "./setup";

test("A document: versions, what changed, what it is connected to; apps are switched on per workspace", async () => {
  const w = await ops.ensureWorkspace({ id: "u-books", email: "books@b.c" }, "en");
  const ctx = { workspaceId: w.id, actor: "agent:Test" };
  await ops.contractAddTemplates(ctx, ["order", "invoice", "customer"]);
  const order = { source: "shop", status: "open", customer: { name: "Erika Muster", email: "Erika@Muster.de" }, lines: [{ sku: "KF-4", quantity: 2 }] };
  await ops.recordUpsert(ctx, "order", "shop:1", order);
  await ops.recordUpsert(ctx, "order", "shop:1", { ...order, status: "shipped", total: 20 });
  await ops.recordUpsert(ctx, "order", "shop:2", order);
  await ops.recordUpsert(ctx, "invoice", "RE-1", { direction: "outgoing", status: "open", total: 20, order: "shop:1" });
  await ops.recordUpsert(ctx, "customer", "erika@muster.de", { name: "Erika Muster", email: "erika@muster.de" });

  expect(Object.fromEntries(await ops.recordSaveCounts(w.id, "order", ["shop:1", "shop:2", "none"]))).toEqual({ "shop:1": 2, "shop:2": 1 });

  const history = await ops.recordHistory(w.id, "order", "shop:1");
  expect(history.map((v) => v.created)).toEqual([false, true]);
  expect(history[0].changes).toEqual([{ field: "status", before: "open", after: "shipped" }, { field: "total", before: undefined, after: 20 }]);

  const linked = await ops.recordLinked(w.id, "order", "shop:1");
  expect(linked.map((l) => `${l.contract}/${l.key}`)).toEqual(["customer/erika@muster.de", "invoice/RE-1"]);

  await ops.recordRemove(ctx, "order", "shop:1", "test");
  expect(await ops.recordGet(w.id, "order", "shop:1")).toBeNull();
  expect((await ops.recordHistory(w.id, "order", "shop:1"))[0]).toMatchObject({ removed: true, reason: "test" });
  await ops.recordUpsert(ctx, "order", "shop:1", order);
  expect((await ops.recordHistory(w.id, "order", "shop:1"))[0]).toMatchObject({ created: true, changes: [] });

  for (let i = 3; i <= 7; i++) await ops.recordUpsert(ctx, "order", `shop:${i}`, { ...order, total: i === 5 ? 100 : i });
  const first = await ops.recordPage(w.id, "order", { sort: { by: "total", dir: "desc" }, size: 3 });
  expect(first.rows.map((r) => r.key)).toEqual(["shop:5", "shop:7", "shop:6"]);
  expect(first.hasMore).toBe(true);
  const last = await ops.recordPage(w.id, "order", { sort: { by: "total", dir: "desc" }, size: 3, page: 2 });
  expect(last.rows.map((r) => r.key)).toEqual(["shop:2"]);
  expect(last.hasMore).toBe(false);
  expect((await ops.recordPage(w.id, "order", { sort: { by: "key" }, size: 2 })).rows.map((r) => r.key)).toEqual(["shop:1", "shop:2"]);
  expect((await ops.recordPage(w.id, "order", { query: "shop:7" })).rows).toHaveLength(1);
  // Paging by cursor walks the same order as skipping does, forwards and back, by every kind of column.
  for (const sort of [{ by: "total", dir: "desc" }, { by: "total", dir: "asc" }, { by: "updated" }, { by: "key", dir: "desc" }] as const) {
    const all = (await ops.recordPage(w.id, "order", { sort, size: 50 })).rows.map((r) => r.key);
    expect(all).toHaveLength(7);
    const pages: string[][] = [];
    let at = await ops.recordPage(w.id, "order", { sort, size: 2 });
    pages.push(at.rows.map((r) => r.key));
    while (at.hasMore) {
      at = await ops.recordPage(w.id, "order", { sort, size: 2, page: pages.length, after: at.after! });
      pages.push(at.rows.map((r) => r.key));
    }
    expect(pages.flat()).toEqual(all);
    expect(at.hasLess).toBe(true);
    const back = await ops.recordPage(w.id, "order", { sort, size: 2, page: pages.length - 2, before: at.before! });
    expect(back.rows.map((r) => r.key)).toEqual(pages[pages.length - 2]);
    expect(back.hasMore).toBe(true);
  }
  // A search finds words anywhere in the content as well as in the key, and a cursor that was tampered with is refused.
  expect((await ops.recordPage(w.id, "invoice", { query: "outgo" })).rows.map((r) => r.key)).toEqual(["RE-1"]);
  await expect(ops.recordPage(w.id, "order", { after: "not-a-cursor" })).rejects.toThrow(/cursor/);

  expect((await ops.appList(w.id)).find((a) => a.key === "tools")?.enabled).toBe(false);
  await ops.appSetEnabled(ctx, "tools", true);
  await ops.appSetEnabled(ctx, "tools", true);
  expect((await ops.appList(w.id)).find((a) => a.key === "tools")?.enabled).toBe(true);
  // The lists of objects and the mail archive are fixed pages, no apps to switch on.
  await expect(ops.appSetEnabled(ctx, "mail", true)).rejects.toThrow("does not exist");
  await expect(ops.appSetEnabled(ctx, "books", true)).rejects.toThrow("does not exist");
  expect(await ops.journalQuery(w.id, { type: "app.enabled" })).toHaveLength(1);
  await expect(ops.appSetEnabled(ctx, "nope", true)).rejects.toThrow("does not exist");
});
test("The tool catalogue is what an agent is offered", async () => {
  const catalogue = await toolCatalog();
  const offered = (await agent.listTools()).tools.map((tool) => tool.name).sort();
  // Beside every tool a full access is offered, the one a core access opens the rest with.
  expect(catalogue.map((tool) => tool.name).sort()).toEqual([...offered, "tools_more"].sort());
  expect(catalogue.find((tool) => tool.name === "journal_query")?.readOnly).toBe(true);
  const save = catalogue.find((tool) => tool.name === "record_save")!;
  expect(save.readOnly).toBe(false);
  expect(save.fields.find((f) => f.name === "contract")?.required).toBe(true);
});
test("Data sources: a door per sender, repeats stored once, the strict door answers at once", async () => {
  const w = await ops.ensureWorkspace({ id: "u-src", email: "src@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test" };
  await ops.contractAddTemplates(human, ["order"]);
  await expect(ops.sourceCreate(human, "Mein Shop!")).rejects.toThrow("starts with a letter");
  const { token } = await ops.sourceCreate(human, "Shopify");
  await expect(ops.sourceCreate(human, "shopify")).rejects.toThrow("already exists");
  expect(await ops.resolveSource("in_wrong")).toBeNull();
  const door = (await ops.resolveSource(token))!;
  expect(door).toMatchObject({ source: "shopify", ctx: { workspaceId: w.id, actor: "source:shopify" } });
  expect((await ops.sourceList(w.id))[0].lastReceivedAt).toBeNull();

  // The open door: any shape; the same delivery id is stored once, the same body only counts as a repeat without one.
  const first = await ops.rawReceive(door.ctx, "shopify", { order_number: 7 }, { id: "evt-1", body: "a" });
  expect((await ops.rawReceive(door.ctx, "shopify", { order_number: 7 }, { id: "evt-1", body: "a" }))).toMatchObject({ id: first.id, duplicate: true });
  expect((await ops.rawReceive(door.ctx, "shopify", { order_number: 7 }, { id: "evt-2", body: "a" })).duplicate).toBe(false);
  const plain = await ops.rawReceive(door.ctx, "shopify", { stock: 5 }, { body: "same" });
  expect((await ops.rawReceive(door.ctx, "shopify", { stock: 5 }, { body: "same" }))).toMatchObject({ id: plain.id, duplicate: true });
  expect(await ops.journalQuery(w.id, { type: "source.received", refs: [{ kind: "source", key: "shopify" }] })).toHaveLength(3);

  expect((await ops.sourceList(w.id))[0].lastReceivedAt).toBeInstanceOf(Date); // set by the first delivery, however it came in
  // The strict door: stored or refused with the reason; the delivery is a source either way.
  const order = { source: "shopify", status: "open", customer: { name: "Erika" }, lines: [{ sku: "KF-4", quantity: 1 }] };
  const ok = await ops.sourceDeliver(door.ctx, "shopify", "order", "S-1", order, "d-1");
  expect((await ops.recordGet(w.id, "order", "S-1"))?.rawItemId).toBe(ok.rawItemId);
  expect((await ops.rawGet(w.id, ok.rawItemId)).status).toBe("processed");
  expect((await ops.sourceDeliver(door.ctx, "shopify", "order", "S-1", order, "d-1")).duplicate).toBe(true);
  await expect(ops.sourceDeliver(door.ctx, "shopify", "order", "S-2", { ...order, lines: [] }, "d-2")).rejects.toThrow("does not satisfy contract");
  await expect(ops.sourceDeliver(door.ctx, "shopify", "nothing", "X", {}, "d-3")).rejects.toThrow("does not exist");
  const rejected = await ops.rawBrowse(w.id, { status: "rejected" });
  expect(rejected).toHaveLength(2);
  expect(rejected.some((r) => r.note?.includes("does not satisfy contract"))).toBe(true);

  // The same object again, as a new delivery: nothing changes, no new version, but the delivery is closed and traced.
  const again = await ops.sourceDeliver(door.ctx, "shopify", "order", "S-1", order, "d-9");
  expect(again).toMatchObject({ duplicate: false, unchanged: true });
  expect(await ops.recordHistory(w.id, "order", "S-1")).toHaveLength(1);
  expect((await ops.rawGet(w.id, again.rawItemId)).status).toBe("processed");
  expect(await ops.journalQuery(w.id, { type: "source.unchanged", refs: [{ kind: "raw", key: again.rawItemId }] })).toHaveLength(1);
  expect((await ops.stateCheck(w.id)).matches).toBe(true);

  await ops.sourceRemove(human, (await ops.sourceList(w.id))[0].id);
  expect(await ops.resolveSource(token)).toBeNull();
  expect(await ops.journalQuery(w.id, { type: "source.removed" })).toHaveLength(1);
});
test("An agent puts in what it fetched itself as a source", async () => {
  const a = await call("incoming_add", { source: "stripe", payload: { id: "pi_1", amount: 4880 }, delivery_id: "pi_1" });
  expect(a.json.duplicate).toBe(false);
  expect((await call("incoming_add", { source: "stripe", payload: { id: "pi_1", amount: 4880 }, delivery_id: "pi_1" })).json).toEqual({ id: a.json.id, duplicate: true });
  expect((await ops.rawGet(ws, a.json.id)).source).toBe("stripe");
});
test("A source is told to slow down above its ceiling, and may deliver again a minute later", () => {
  const t0 = 1_000_000;
  for (let i = 0; i < DELIVERIES_PER_MINUTE; i++) expect(overLimit("s1", t0 + i)).toBeNull();
  expect(overLimit("s1", t0 + 30_000)).toBe(30);
  expect(overLimit("s2", t0 + 30_000)).toBeNull();
  expect(overLimit("s1", t0 + 60_000)).toBeNull();
});
test("The libraries hold together: skills name KPIs and tools that exist, roles name skills that exist", async () => {
  const { SKILL_TEMPLATES, ROLE_TEMPLATES } = await import("../skill-templates");
  const { KPI_TEMPLATES } = await import("../kpi-templates");
  const { CONTRACT_TEMPLATES } = await import("../contract-templates");
  const kpis = new Set(KPI_TEMPLATES.map((k) => k.key));
  const skills = new Set(SKILL_TEMPLATES.map((k) => k.key));
  const tools = new Set((await toolCatalog()).map((tool) => tool.name));
  const contracts = new Set(CONTRACT_TEMPLATES.map((c) => c.name));
  expect(skills.size).toBe(SKILL_TEMPLATES.length);
  for (const skill of SKILL_TEMPLATES) {
    expect(skill.kpis.filter((k) => !kpis.has(k)), skill.key).toEqual([]);
    for (const text of [skill.body.en, skill.body.de]) {
      // Every word that looks like a tool name must be one; every contract in quotes must be in the library.
      const named = text.match(/\b(?:incoming|record|journal|kpi|knowledge|mail|file|timetable|translation|source|skill|contract|desk|rule|project)_[a-z_]+\b/g) ?? [];
      expect(named.filter((n) => !tools.has(n) && !kpis.has(n) && n !== "raw_item_id"), skill.key).toEqual([]);
      const quoted = [...text.matchAll(/record_(?:query|save) (?:on|auf) [“„"]([a-z_]+)[”“"]/g)].map((m) => m[1]);
      expect(quoted.filter((n) => !contracts.has(n)), skill.key).toEqual([]);
    }
    expect(skill.body.en.split("\n").length, skill.key).toBe(skill.body.de.split("\n").length);
  }
  for (const role of ROLE_TEMPLATES) expect(role.skills.filter((k) => !skills.has(k)), role.key).toEqual([]);
  const { KNOWLEDGE_TEMPLATES } = await import("../knowledge-templates");
  expect(new Set(KNOWLEDGE_TEMPLATES.map((k) => k.key)).size).toBe(KNOWLEDGE_TEMPLATES.length);
  for (const k of KNOWLEDGE_TEMPLATES) {
    expect(k.skills.filter((key) => !skills.has(key)), k.key).toEqual([]);
    expect(k.body.en.split("##").length, k.key).toBe(k.body.de.split("##").length);
  }
  const { RULE_TEMPLATES } = await import("../rule-templates");
  const rules = new Set(RULE_TEMPLATES.map((r) => r.key));
  expect(rules.size).toBe(RULE_TEMPLATES.length);
  for (const rule of RULE_TEMPLATES) {
    expect(rule.skills.filter((k) => !skills.has(k)), rule.key).toEqual([]);
    expect(rule.kind === "value" ? rule.value !== undefined : rule.value === undefined, rule.key).toBe(true);
    if (rule.check && "contract" in rule.check) expect(contracts.has(rule.check.contract), rule.key).toBe(true);
  }
  // A rule a skill names must exist and must come along with that skill.
  for (const skill of SKILL_TEMPLATES) {
    for (const text of [skill.body.en, skill.body.de]) {
      for (const [, key] of text.matchAll(/(?:rule|Regel) ([a-z]+_[a-z_]+)/g)) expect(RULE_TEMPLATES.find((r) => r.key === key)?.skills, `${skill.key}: ${key}`).toContain(skill.key);
    }
  }
});
test("Sources from the catalogue: the address can be shown again and replaced; what cannot deliver is fetched by the agent", async () => {
  const { SOURCE_PROVIDERS, SOURCE_GROUPS } = await import("../source-catalog");
  expect(new Set(SOURCE_PROVIDERS.map((p) => p.key)).size).toBe(SOURCE_PROVIDERS.length);
  for (const p of SOURCE_PROVIDERS) {
    expect(SOURCE_GROUPS, p.key).toContain(p.group);
    expect(/^[a-z][a-z0-9_-]*$/.test(p.key), p.key).toBe(true);
    // A system that delivers by itself says where its address goes; one that cannot says what is fetched.
    if (p.way === "webhook") expect(p.steps?.filter((s) => s.address), p.key).toHaveLength(1);
    else expect(p.fetches?.de && p.fetches.en && !p.steps, p.key).toBeTruthy();
  }

  const w = await ops.ensureWorkspace({ id: "u-cat", email: "cat@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const shop = await ops.sourceCreate(human, "shopify", "shopify");
  expect(await ops.sourceGet(w.id, shop.id)).toMatchObject({ name: "shopify", provider: "shopify", token: shop.token, lastReceivedAt: null });
  expect((await ops.resolveSource(shop.token))?.source).toBe("shopify");
  await ops.sourceRotate(human, shop.id);
  expect(await ops.resolveSource(shop.token)).toBeNull();
  const again = (await ops.sourceGet(w.id, shop.id))!;
  expect(again.token).not.toBe(shop.token);
  expect((await ops.resolveSource(again.token!))?.source).toBe("shopify");
  // A system that delivers by itself can be handed to the agent as well: it sets the delivery up over there.
  expect((await ops.sourceAskAgent(human, shop.id)).body).toContain("source_guide");

  // Three shops of the same system: each its own name, address and notes; the agent is told them apart.
  const second = await ops.sourceCreate(human, "shopify", "shopify");
  const third = await ops.sourceCreate(human, "shopify", "shopify");
  expect([second.name, third.name]).toEqual(["shopify-2", "shopify-3"]);
  expect((await ops.resolveSource(second.token))?.source).toBe("shopify-2");
  await expect(ops.sourceCreate(human, "shopify-2")).rejects.toThrow("already exists"); // an own name is not numbered on
  await ops.sourceDescribe(human, second.id, { label: "Shop Österreich", note: "Wunschtermin steht in note_attributes. Preise in CHF." });
  expect((await ops.briefing(w.id)).sources).toEqual([
    { name: "shopify", system: "shopify" },
    { name: "shopify-2", system: "shopify", calledByTheHuman: "Shop Österreich", note: "Wunschtermin steht in note_attributes. Preise in CHF." },
    { name: "shopify-3", system: "shopify" },
  ]);
  expect(await ops.journalQuery(w.id, { type: "source.described", refs: [{ kind: "source", key: "shopify-2" }] })).toHaveLength(1);
  // A skill that runs when "shopify" data arrives handles all three.
  const { handles } = await import("../triggers");
  expect(["shopify", "shopify-2", "shopify-3", "shopware"].map((name) => handles({ kind: "event", sources: ["shopify"] }, name))).toEqual([true, true, true, false]);

  // What an agent is told about delivering: the address for one that may write, never for a read-only access.
  const guide = await ops.sourceGuide(human, "https://app.example", "shopify-2");
  expect(guide.source).toMatchObject({ name: "shopify-2", system: "shopify", calledByTheHuman: "Shop Österreich", address: expect.stringMatching(/^https:\/\/app\.example\/api\/in\/in_[0-9a-f]+$/) });
  expect(guide.ways.map((x) => x.way)).toHaveLength(3);
  expect(guide.ways[1].how).toContain("/<contract> with");
  expect((await ops.sourceGuide({ ...human, readOnly: true }, "https://app.example", "shopify-2")).source?.address).toBe("not shown to a read-only access");
  expect((await ops.sourceGuide(human, "https://app.example")).source).toBeNull();
  await expect(ops.sourceGuide(human, "x", "gibt-es-nicht")).rejects.toThrow("does not exist");
  // A system of one's own: the agent can be asked to build the delivery.
  const lager = await ops.sourceCreate(human, "lager");
  expect((await ops.sourceAskAgent(human, lager.id)).body).toContain("source_guide");

  // Amazon cannot deliver: the agent is asked to fetch, and what it puts in counts as that source's delivery.
  const amazon = await ops.sourceCreate(human, "amazon", "amazon");
  const task = await ops.sourceAskAgent(human, amazon.id);
  expect(task).toMatchObject({ direction: "to_agent", kind: "task", title: "Amazon als Quelle einrichten" });
  expect(task.body).toContain('incoming_add ab (source: "amazon"');
  await ops.rawReceive({ workspaceId: w.id, actor: "agent:Test" }, "amazon", { orderId: "1" }, { id: "1" });
  expect((await ops.sourceGet(w.id, amazon.id))!.lastReceivedAt).toBeInstanceOf(Date);
  expect(await ops.sourceGet(w.id, "00000000-0000-0000-0000-000000000000")).toBeNull();
});
test("A translation turns a source's deliveries into objects by itself; what does not fit stays for the agent", async () => {
  const w = await ops.ensureWorkspace({ id: "u-map", email: "map@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "de" as const };
  await ops.contractAddTemplates(human, ["order"]);
  const { token } = await ops.sourceCreate(human, "shopify", "shopify");
  const door = (await ops.resolveSource(token))!;
  const payload = (n: number, extra: object = {}) => ({ order_number: n, financial_status: "paid", total_price: "48.80", currency: "EUR", customer: { first_name: "Erika", last_name: "Muster", email: "erika@muster.de" }, line_items: [{ sku: "KF-4", quantity: 2, price: "4.90" }], ...extra });
  // Three deliveries arrive before any translation exists: they wait, as before.
  for (const n of [1001, 1002]) await ops.rawReceive(door.ctx, "shopify", payload(n), { id: `o${n}` });
  await ops.rawReceive(door.ctx, "shopify", { refund_line_items: [], order_id: 5 }, { id: "r1" });
  expect(await ops.rawList(w.id)).toHaveLength(3);

  const draft = {
    source: "shopify", contract: "order", match: { has: ["order_number", "line_items"] },
    key: { concat: [{ source: true as const }, { text: "order_number" }], sep: ":" },
    fields: { source: { source: true as const }, status: { map: "financial_status", values: { paid: "open" }, else: "open" }, "customer.name": { concat: ["customer.first_name", "customer.last_name"], sep: " " }, "customer.email": "customer.email", lines: { each: "line_items", as: { sku: "sku", quantity: "quantity", unitPrice: { number: "price" } } }, total: { number: "total_price" }, currency: "currency" },
  };
  // The agent tries it, then proposes; a translation that makes nothing valid is refused before it reaches the human.
  expect(await ops.mappingTest(w.id, draft)).toMatchObject({ checked: 3, matched: 2, valid: 2, failing: [], example: { key: "shopify:1002", data: { total: 48.8, customer: { name: "Erika Muster" } } } }); // newest first
  await expect(ops.mappingPropose(bot, { ...draft, fields: { status: { const: "open" } } }, "x")).rejects.toThrow("None of the 2 deliveries");
  await expect(ops.mappingSave(bot, draft)).rejects.toThrow("Only the human");
  const proposal = await ops.mappingPropose(bot, draft, "Deckt Bestellungen ab; Erstattungen bleiben bei mir.");
  expect(proposal.body).toContain("2 sind von dieser Art, 2 davon ergeben einen gültigen Eintrag");
  expect(await ops.mappingList(w.id)).toEqual([]);

  // The human's yes sets it, switches it on and translates what was waiting. The refund is not of this kind and stays.
  await ops.itemResolve(human, proposal.id, "done", "ja");
  const [mapping] = await ops.mappingList(w.id, "shopify");
  expect(mapping).toMatchObject({ active: true, contract: "order", updatedBy: "human:Test" });
  expect((await ops.recordQuery(w.id, "order")).map((r) => r.key).sort()).toEqual(["shopify:1001", "shopify:1002"]);
  expect((await ops.rawList(w.id)).map((r) => r.source)).toEqual(["shopify"]);

  // From now on a delivery is an order the moment it arrives, traceable to its original and to the translation.
  const next = await ops.rawReceive(door.ctx, "shopify", payload(1003), { id: "o1003" });
  expect(next.status).toBe("processed");
  const order = (await ops.recordGet(w.id, "order", "shopify:1003"))!;
  expect(order.rawItemId).toBe(next.id);
  const [saved] = await ops.journalQuery(w.id, { type: "order.saved", refs: [{ kind: "order", key: "shopify:1003" }] });
  expect(saved).toMatchObject({ actor: "source:shopify", details: { via: `mapping:${mapping.id}`, rawItemId: next.id } });
  expect((await ops.recordLinked(w.id, "order", "shopify:1003"))).toEqual([]);

  // A delivery that does not make a valid order is not lost: it waits for the agent with the reason on it.
  const broken = await ops.rawReceive(door.ctx, "shopify", payload(1004, { line_items: [] }), { id: "o1004" });
  expect(await ops.rawGet(w.id, broken.id)).toMatchObject({ status: "pending", note: expect.stringContaining("does not satisfy contract") });
  expect(await ops.journalQuery(w.id, { type: "mapping.failed", refs: [{ kind: "raw", key: broken.id }] })).toHaveLength(1);
  expect(await ops.recordGet(w.id, "order", "shopify:1004")).toBeNull();
  // The company's hard rules hold for translated deliveries too.
  const big = await ops.ruleSave(human, { kind: "value", title: "Große Aufträge", value: 1000, check: { contract: "order", field: "total", op: "gt", effect: "approval" } });
  await ops.ruleArm(human, big.key, true);
  const held = await ops.rawReceive(door.ctx, "shopify", payload(1005, { total_price: "5000.00" }), { id: "o1005" });
  expect((await ops.rawGet(w.id, held.id)).note).toContain("needs the human's approval");

  // A changed proposal for the same kind of delivery replaces the translation instead of standing beside it.
  const better = await ops.mappingPropose(bot, { ...draft, fields: { ...draft.fields, note: "note" } }, "Nimmt jetzt auch die Notiz mit.");
  await ops.itemResolve(human, better.id, "done", "ja");
  const after = await ops.mappingList(w.id, "shopify");
  expect(after).toHaveLength(1);
  expect(after[0]).toMatchObject({ id: mapping.id, active: true, fields: { note: "note" } });
  // One for another kind of delivery from the same source stands beside it.
  const other = await ops.mappingPropose(bot, { ...draft, match: { has: ["order_number", "cancelled_at"] } }, "Stornierungen.");
  await ops.itemResolve(human, other.id, "done", "ja");
  expect(await ops.mappingList(w.id, "shopify")).toHaveLength(2);
  await ops.mappingRemove(human, (await ops.mappingList(w.id, "shopify")).find((m) => m.id !== mapping.id)!.id);

  // Switched off, deliveries wait again; switched on and run, the backlog is translated.
  await ops.mappingSetActive(human, mapping.id, false);
  const later = await ops.rawReceive(door.ctx, "shopify", payload(1006), { id: "o1006" });
  expect(later.status).toBe("pending");
  await ops.mappingSetActive(human, mapping.id, true);
  expect(await ops.mappingRunWaiting(human, "shopify")).toEqual({ waiting: 4, translated: 1 });
  expect(await ops.recordGet(w.id, "order", "shopify:1006")).toBeTruthy();
  expect((await ops.mappingAsk(human, "shopify", "order")).body).toContain("translation_propose");

  // The co-founder can only propose to switch or remove a translation, or to remove the source; the yes does it.
  await expect(ops.mappingChangePropose(bot, mapping.id, "on", "x")).rejects.toThrow("already switched on");
  await expect(ops.mappingChangePropose(bot, "nope", "off", "x")).rejects.toThrow("does not exist");
  const off = await ops.mappingChangePropose(bot, mapping.id, "off", "Shopify changed its payload; orders come out wrong.");
  expect((await ops.mappingList(w.id, "shopify"))[0].active).toBe(true);
  await expect(ops.itemResolve(bot, off.id, "done", "ja")).rejects.toThrow("Only the human");
  await ops.itemResolve(human, off.id, "done", "ja");
  expect((await ops.mappingList(w.id, "shopify"))[0].active).toBe(false);
  await ops.rawReceive(door.ctx, "shopify", payload(1007), { id: "o1007" });
  const on = await ops.mappingChangePropose(bot, mapping.id, "on", "Fixed on their side.");
  await ops.itemResolve(human, on.id, "done", "ja");
  expect(await ops.recordGet(w.id, "order", "shopify:1007")).toBeTruthy(); // run over what was waiting
  const declined = await ops.mappingChangePropose(bot, mapping.id, "remove", "Not needed.");
  await ops.itemResolve(human, declined.id, "declined", "bleibt");
  expect(await ops.mappingList(w.id, "shopify")).toHaveLength(1);
  const gone = await ops.mappingChangePropose(bot, mapping.id, "remove", "The shop is closed.");
  await ops.itemResolve(human, gone.id, "done", "ja");
  expect(await ops.mappingList(w.id, "shopify")).toHaveLength(0);
  expect(await ops.journalQuery(w.id, { type: "mapping.change_proposed", refs: [{ kind: "mapping", key: mapping.id }] })).toHaveLength(4);

  await expect(ops.sourceRemovePropose(bot, "nowhere", "x")).rejects.toThrow("no data source");
  const away = await ops.sourceRemovePropose(bot, "shopify", "The shop is closed.");
  expect((await ops.sourceList(w.id)).map((x) => x.name)).toContain("shopify");
  await ops.itemResolve(human, away.id, "done", "ja");
  expect((await ops.sourceList(w.id)).map((x) => x.name)).not.toContain("shopify");
  const [removed] = await ops.journalQuery(w.id, { type: "source.removed", refs: [{ kind: "source", key: "shopify" }] });
  expect(removed.actor).toMatch(/^human:/);
});
test("Setting a source up is a task in words that any connected AI can be handed, without the secret address in it", async () => {
  const w = await ops.ensureWorkspace({ id: "u-srcprompt", email: "sp@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:S", locale: "de" as const };
  const shop = await ops.sourceCreate(human, "shopify", "shopify");
  const text = await ops.sourcePrompt(human, shop.id);
  expect(text).toContain('source_guide (source: "shopify")');
  expect(text).toContain("Webhook");
  expect(text).toContain("translation_propose");
  expect(text).not.toContain(shop.token);
  // The same words become the task on the desk, also for a system that delivers by itself.
  const task = await ops.sourceAskAgent(human, shop.id);
  expect(task.body).toBe(text);
  expect(task.direction).toBe("to_agent");
  // Asking again while it is still open does not pile up copies.
  expect((await ops.sourceAskAgent(human, shop.id)).id).toBe(task.id);
  expect((await ops.itemList(w.id, "to_agent", "open")).length).toBe(1);
  // A system that cannot call an address keeps its own text: fetch it.
  const amazon = await ops.sourceCreate(human, "amazon", "amazon");
  expect(await ops.sourcePrompt(human, amazon.id)).toContain("incoming_add");
  await expect(ops.sourcePrompt(human, "00000000-0000-0000-0000-000000000000")).rejects.toThrow(/does not exist/);
});
test("Every field and fixed value of the library's contracts has a name for a human, in both languages", async () => {
  const { FIELD_LABELS, VALUE_LABELS, fieldLabel, valueLabel } = await import("../field-labels");
  const { CONTRACT_TEMPLATES } = await import("../contract-templates");
  const missing: string[] = [];
  const walk = (contract: string, schema: unknown) => {
    for (const [field, def] of Object.entries(((schema as { properties?: Record<string, { enum?: unknown[]; items?: unknown }> } | null)?.properties ?? {}))) {
      if (!FIELD_LABELS[field]?.en || !FIELD_LABELS[field]?.de) missing.push(`${contract}.${field}`);
      for (const value of def.enum ?? []) if (!VALUE_LABELS[field]?.[String(value)]?.de) missing.push(`${contract}.${field}=${value}`);
      walk(contract, def);
      if (def.items) walk(contract, def.items);
    }
  };
  for (const t of CONTRACT_TEMPLATES) walk(t.name, t.schema);
  expect(missing).toEqual([]);
  // A shared word may mean something else in one contract; what the library does not know is shown as it is.
  expect(fieldLabel("stock", "quantity", "de")).toBe("Bestand");
  expect(fieldLabel("order", "quantity", "de")).toBe("Menge");
  expect(fieldLabel("mine", "wingspan", "de")).toBe("wingspan");
  expect(valueLabel("status", "spent", "de")).toBe("bezahlt");
  expect(valueLabel("recurring", true, "en")).toBe("yes");
  expect(valueLabel("status", "something else", "de")).toBeNull();
  expect(valueLabel("amount", 12, "de")).toBeNull();
});
test("A long list is worked through: compared by a field, sorted, a page at a time and counted", async () => {
  expect((await call("contract_save", { name: "wave_place", schema: { type: "object", required: ["program"], properties: { program: { type: "string" }, nextStepAt: { type: "string" }, touches: { type: "number" } } }, rules: "" })).json.saved).toBe(true);
  const places = [
    { key: "p1", data: { program: "campsite", nextStepAt: "2026-12-10", touches: 1 } },
    { key: "p2", data: { program: "campsite", nextStepAt: "2026-12-12", touches: 2 } },
    { key: "p3", data: { program: "campsite", nextStepAt: "2026-12-18", touches: 1 } },
    { key: "p4", data: { program: "campsite", touches: 0 } },
    { key: "p5", data: { program: "blog", nextStepAt: "2026-12-01", touches: 3 } },
  ];
  for (const p of places) await call("record_save", { contract: "wave_place", key: p.key, data: p.data });
  // Due by today in one program, oldest first, with how many there are.
  const due = (await call("record_query", { contract: "wave_place", filter: { program: "campsite" }, where: [{ field: "nextStepAt", op: "lte", value: "2026-12-12" }], sort: { field: "nextStepAt" }, count: true })).json;
  expect(due.total).toBe(2);
  expect(due.objects.map((o: { key: string }) => o.key)).toEqual(["p1", "p2"]);
  // Numbers compare as numbers, a missing field is found, and a page moves on.
  expect((await ops.recordFind(ws, "wave_place", { where: [{ field: "touches", op: "gte", value: 2 }] })).objects.map((o) => o.key).sort()).toEqual(["p2", "p5"]);
  expect((await ops.recordFind(ws, "wave_place", { where: [{ field: "nextStepAt", op: "missing" }] })).objects.map((o) => o.key)).toEqual(["p4"]);
  const page = await ops.recordFind(ws, "wave_place", { sort: { field: "touches", desc: true }, limit: 2, offset: 2 });
  expect(page.total).toBe(5);
  expect(page.objects.map((o) => o.key).sort()).toEqual(["p1", "p3"]);
  // A cursor pages on where the last page ended, by the sorted field (missing last) or by the newest first, until it is null.
  for (const sort of [{ field: "touches", desc: true }, { field: "nextStepAt" }, undefined]) {
    const whole = (await ops.recordFind(ws, "wave_place", { sort, limit: 50 })).objects.map((o) => o.key);
    const walked: string[] = [];
    let cursor: string | undefined;
    do {
      const step = await ops.recordFind(ws, "wave_place", { sort, limit: 2, cursor });
      walked.push(...step.objects.map((o) => o.key));
      cursor = step.nextCursor ?? undefined;
    } while (cursor);
    expect(walked).toEqual(whole);
  }
  const viaTool = (await call("record_query", { contract: "wave_place", sort: { field: "touches" }, limit: 3, count: true })).json;
  expect(viaTool).toMatchObject({ total: 5, nextCursor: expect.any(String) });
  const rest = (await call("record_query", { contract: "wave_place", sort: { field: "touches" }, limit: 3, cursor: viaTool.nextCursor })).json;
  expect(rest.nextCursor).toBeNull();
  expect([...viaTool.objects, ...rest.objects].map((o: { key: string }) => o.key).sort()).toEqual(["p1", "p2", "p3", "p4", "p5"]);
  // A value of another kind matches nothing, and a field that is no plain field is refused.
  expect((await ops.recordFind(ws, "wave_place", { where: [{ field: "touches", op: "gt", value: "1" }] })).total).toBe(0);
  expect((await call("record_query", { contract: "wave_place", where: [{ field: "a.b", op: "present" }] })).isError).toBe(true);
});
test("A list moves in once: many objects saved in one call, only the fields given changed, and the move mark keeps the old place from coming back", async () => {
  const w = await ops.ensureWorkspace({ id: "u-move-mark", email: "move-mark@b.c" }, "en");
  const founder = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const ai = (await ops.resolveAgentToken(await ops.createAgentToken(founder, "Claude")))!;
  await ops.contractUpsert(ai, "lead_list", { type: "object", required: ["company"], properties: { company: { type: "string" }, stage: { type: "string" }, note: { type: "string" } } }, "One row of the outreach list.");
  // Many at once: each saved by itself, one that does not fit refused alone with why.
  const many = await ops.recordSaveMany(ai, "lead_list", [
    { key: "acme", data: { company: "Acme", stage: "new", note: "met at the fair" } },
    { key: "globex", data: { company: "Globex", stage: "new" } },
    { key: "broken", data: { stage: "new" } },
  ]);
  expect(many).toMatchObject({ created: 2, refused: 1, items: [{ key: "acme", state: "created" }, { key: "globex", state: "created" }, { key: "broken", state: "refused", error: expect.stringMatching(/company/) }] });
  expect(await ops.journalQuery(w.id, { type: "lead_list.saved", limit: 10 })).toHaveLength(2);
  await expect(ops.recordSaveMany(ai, "lead_list", [{ key: "a", data: { company: "A" } }, { key: "a", data: { company: "B" } }])).rejects.toThrow(/twice/);
  // Only the fields given: the rest of the object stays, unset takes one away, the same again changes nothing.
  await ops.recordPatch(ai, "lead_list", "acme", { stage: "contacted" }, { unset: ["note"] });
  expect((await ops.recordGet(w.id, "lead_list", "acme"))!.data).toEqual({ company: "Acme", stage: "contacted" });
  expect(await ops.recordPatch(ai, "lead_list", "acme", { stage: "contacted" })).toMatchObject({ unchanged: true });
  const second = await ops.recordSaveMany(ai, "lead_list", [{ key: "globex", data: { stage: "won" }, merge: true }, { key: "acme", data: { stage: "contacted" }, merge: true }]);
  expect(second).toMatchObject({ updated: 1, unchanged: 1 });
  const [patched] = await ops.journalQuery(w.id, { type: "lead_list.saved", refs: [{ kind: "lead_list", key: "globex" }], limit: 1 });
  expect(patched.details).toMatchObject({ changed: { stage: { from: "new", to: "won" } } });

  // The Notion database became this kind of data: mirrored, then moved.
  await ops.mirrorCheck(ai, { livesIn: "Notion", items: [{ kind: "page", name: "Outreach list", link: "https://notion.so/outreach", target: { kind: "contract", key: "lead_list" } }] });
  await expect(ops.mirrorMove(ai, { livesIn: "Notion", kind: "page", name: "Nothing like it" })).rejects.toThrow(/not.*known here/i);
  const moved = await ops.mirrorMove(ai, { livesIn: "Notion", kind: "page", name: "Outreach list" });
  expect(moved).toMatchObject({ state: "moved", target: { kind: "contract", key: "lead_list" }, notice: expect.stringMatching(/Moved into the office on \d{4}-\d{2}-\d{2}.*contracts\?c=lead_list/) });
  const [entry] = await ops.journalQuery(w.id, { type: "mirror.moved", limit: 1 });
  expect(entry.details).toMatchObject({ name: "Outreach list", before: { state: "present" } });
  // A page mirrored with its text moves too, and from then on import refuses it and a check leaves it as it is.
  await ops.importBatch(ai, { livesIn: "Notion", type: "page", items: [{ id: "n1", name: "Pricing notes", text: "Our prices." }] });
  await ops.mirrorMove(ai, { livesIn: "Notion", kind: "page", name: "Pricing notes" });
  const again = await ops.importBatch(ai, { livesIn: "Notion", type: "page", items: [{ id: "n1", name: "Pricing notes", text: "Changed in Notion." }] });
  expect(again.items).toEqual([expect.objectContaining({ name: "Pricing notes", state: "refused", error: expect.stringMatching(/lives here now/) })]);
  const check = await ops.mirrorCheck(ai, { livesIn: "Notion", items: [{ kind: "page", name: "Pricing notes", text: "Changed in Notion." }], complete: true });
  expect(check.items).toEqual([expect.objectContaining({ name: "Pricing notes", state: "moved" })]);
  expect(check.counts.gone_there).toBe(0);
  expect((await ops.mirrorList(w.id, "Notion"))[0].counts.moved).toBe(2);
  // Every briefing names what moved, so every AI changes it here only.
  const brief = await ops.briefing(w.id, undefined, ai.accessId);
  expect(brief.movedHere).toEqual(expect.arrayContaining([expect.objectContaining({ from: "Notion", name: "Outreach list", target: { kind: "contract", key: "lead_list" } })]));
  // Moved by mistake: back, and it is compared again.
  const back = await ops.mirrorMove(ai, { livesIn: "Notion", kind: "page", name: "Pricing notes", back: true });
  expect(back.state).toBe("present");
  expect((await ops.journalQuery(w.id, { type: "mirror.moved_back", limit: 1 }))).toHaveLength(1);
});
