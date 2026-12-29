import { expect, test } from "vitest";
import * as ops from "../ops";
import "./setup";

test("A hard rule a human builds: tried first, then armed; it refuses, asks for approval or tells the human", async () => {
  const w = await ops.ensureWorkspace({ id: "u-hard", email: "hard@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.contractAddTemplates(human, ["order", "stock"]);
  const order = { source: "shop", status: "open", customer: { name: "Erika" }, lines: [{ sku: "KF-4", quantity: 1 }], total: 100 };
  await ops.recordUpsert(bot, "order", "A-1", order);
  await ops.recordUpsert(bot, "order", "A-2", { ...order, total: 9000 });
  await ops.recordUpsert(bot, "order", "A-3", { ...order, total: 9000, status: "cancelled" });

  await expect(ops.ruleSave(human, { kind: "value", title: "x", value: 5, check: { contract: "nothing", field: "total" } })).rejects.toThrow("does not exist");
  await expect(ops.ruleSave(human, { kind: "behaviour", title: "x", check: { contract: "order", field: "total", op: "gt" } })).rejects.toThrow("one number");
  await expect(ops.ruleSave(human, { kind: "behaviour", title: "x", check: { contract: "order", field: "status", op: "eq" } })).rejects.toThrow("compared with");

  // Built unarmed: it changes nothing, and the trial run says what it would have met.
  const big = await ops.ruleSave(human, { kind: "value", title: "Large orders need my approval", value: 5000, unit: "€", check: { contract: "order", field: "total", op: "gt", effect: "approval", unless: { status: ["cancelled"] } } });
  expect(big.armed).toBe(false);
  await ops.recordUpsert(bot, "order", "A-4", { ...order, total: 7000 });
  expect(await ops.ruleDryRun(w.id, big)).toMatchObject({ checked: 4, met: 2, keys: expect.arrayContaining(["A-2", "A-4"]) });
  expect(await ops.ruleTrial(w.id, big.key)).toMatchObject({ enforced: true, armed: false, checked: 4, met: 2 });
  await expect(ops.ruleTrial(w.id, "no_such_rule")).rejects.toThrow("no rule");
  await expect(ops.ruleArm(bot, big.key, true)).rejects.toThrow("Only the human");
  await ops.ruleArm(human, big.key, true);
  await expect(ops.recordUpsert(bot, "order", "A-5", { ...order, total: 7000 })).rejects.toThrow("needs the human's approval");
  await expect(ops.recordUpsert(human, "order", "A-5", { ...order, total: 7000 })).rejects.toThrow("needs the human's approval"); // whoever saves
  await ops.recordUpsert(bot, "order", "A-5", { ...order, total: 7000, status: "cancelled" });
  // Changing the value moves the limit.
  await ops.ruleSave(human, { key: big.key, kind: "value", title: big.title, value: 8000 });
  await ops.recordUpsert(bot, "order", "A-6", { ...order, total: 7000 });

  // Refuse: negative stock, and a missing field.
  const neg = await ops.ruleSave(human, { kind: "value", title: "Stock is never negative", value: 0, text: "Count again instead.", check: { contract: "stock", field: "quantity", op: "lt", effect: "reject" } });
  await ops.ruleArm(human, neg.key, true);
  await expect(ops.recordUpsert(bot, "stock", "KF-4", { sku: "KF-4", quantity: -2 })).rejects.toThrow("not stored. Count again instead.");
  await ops.recordUpsert(bot, "stock", "KF-4", { sku: "KF-4", quantity: 0 });
  const addr = await ops.ruleSave(human, { kind: "behaviour", title: "No order without an address", check: { contract: "order", field: "shippingAddress", op: "missing", effect: "reject", when: { status: ["open"] } } });
  expect(await ops.ruleDryRun(w.id, addr)).toMatchObject({ met: 4 }); // A-1, A-2, A-4 and A-6 are open and have no address; nothing is blocked yet
  await ops.ruleArm(human, addr.key, true);
  await expect(ops.recordUpsert(bot, "order", "A-7", order)).rejects.toThrow("is missing");
  await ops.recordUpsert(bot, "order", "A-7", { ...order, shippingAddress: "Hauptstr. 1" });

  // Tell the human: stored, with one open note per object however often it is saved.
  const src = await ops.ruleSave(human, { kind: "behaviour", title: "Tell me about marketplace orders", check: { contract: "order", field: "source", op: "eq", equals: "amazon", effect: "notify" } });
  await ops.ruleArm(human, src.key, true);
  await ops.recordUpsert(bot, "order", "A-8", { ...order, source: "amazon", shippingAddress: "x" });
  await ops.recordUpsert(bot, "order", "A-8", { ...order, source: "amazon", shippingAddress: "y" });
  const notes = (await ops.itemList(w.id, "to_human", "open")).filter((i) => i.title.includes("marketplace orders"));
  expect(notes).toHaveLength(1);
  expect(notes[0].kind).toBe("info");

  // Disarmed, a rule lets everything through again.
  await ops.ruleArm(human, addr.key, false);
  await ops.recordUpsert(bot, "order", "A-9", order);
  // The rule's own history, and every time it stopped something: that is experience the co-founder gets back.
  const history = (await ops.journalQuery(w.id, { type: "rule.*", refs: [{ kind: "rule", key: addr.key }] })).map((e) => e.type);
  expect(history.filter((t) => t !== "rule.stopped")).toEqual(["rule.disarmed", "rule.armed", "rule.saved"]);
  expect(history).toContain("rule.stopped");
});
test("Counting rules: at most so many entries per key in a period, asked before something is done", async () => {
  const w = await ops.ensureWorkspace({ id: "u-count", email: "count@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const remind = (customer: string) => ops.journalWriteChecked(bot, "action", `Reminder to ${customer}`, undefined, { type: "invoice.reminded", refs: [{ kind: "customer", key: customer }] });

  await expect(ops.ruleSave(human, { kind: "value", title: "x", value: 1, check: { count: true, type: "Not A Type", per: "customer", days: 7, effect: "reject" } })).rejects.toThrow("kind of journal entry");
  await expect(ops.ruleSave(human, { kind: "value", title: "x", value: 1.5, check: { count: true, type: "invoice.reminded", per: "customer", days: 7, effect: "reject" } })).rejects.toThrow("whole number");

  await remind("anna@x.de");
  await remind("anna@x.de");
  await remind("bert@x.de");
  const rule = await ops.ruleSave(human, { kind: "value", title: "One reminder a week per customer", value: 1, text: "Wait for the answer.", check: { count: true, type: "invoice.reminded", per: "customer", days: 7, effect: "reject" } });
  // Unarmed it changes nothing; the trial run replays the period: Anna's second reminder would have been one too many.
  await remind("bert@x.de");
  // Email addresses are no readable keys in the journal: the trial names them where the current state still knows them.
  expect(await ops.ruleDryRun(w.id, rule)).toMatchObject({ checked: 4, met: 2, keys: [expect.stringMatching(/^t_/), expect.stringMatching(/^t_/)] });
  await ops.contractAddTemplates(human, ["customer"]);
  await ops.recordUpsert(bot, "customer", "anna@x.de", { name: "Anna", email: "anna@x.de" });
  expect((await ops.ruleDryRun(w.id, rule))?.keys).toContain("anna@x.de");
  await ops.ruleArm(human, rule.key, true);
  await expect(remind("anna@x.de")).rejects.toThrow('already has 2. Not done. Wait for the answer.');
  await remind("carl@x.de");
  await expect(remind("carl@x.de")).rejects.toThrow("One reminder a week");
  // Other entries about the same customer do not count, and an entry without that key cannot be counted.
  await ops.journalWriteChecked(bot, "action", "Called Carl", undefined, { type: "customer.called", refs: [{ kind: "customer", key: "carl@x.de" }] });
  await ops.journalWriteChecked(bot, "action", "Reminder, customer unknown", undefined, { type: "invoice.reminded" });
  // Raising the number moves the limit.
  await ops.ruleSave(human, { key: rule.key, kind: "value", title: rule.title, value: 2 });
  await remind("carl@x.de");
  await expect(remind("carl@x.de")).rejects.toThrow("at most 2");

  // A family of types, counted per object saved; report instead of refuse.
  await ops.contractAddTemplates(human, ["credit_note"]);
  const many = await ops.ruleSave(human, { kind: "value", title: "Many credit notes for one customer", value: 1, check: { count: true, type: "credit_note.*", per: "customer", days: 30, effect: "notify" } });
  await ops.ruleArm(human, many.key, true);
  const note = { direction: "outgoing", amount: 10, reason: "return", status: "open", customer: "dora@x.de" };
  await ops.recordUpsert(bot, "credit_note", "G-1", note);
  expect((await ops.itemList(w.id, "to_human", "open")).filter((i) => i.title.includes("Many credit notes"))).toHaveLength(0);
  await ops.recordUpsert(bot, "credit_note", "G-2", note);
  await ops.recordUpsert(bot, "credit_note", "G-2", note); // unchanged: neither counted nor reported again
  await ops.recordUpsert(bot, "credit_note", "G-3", note);
  expect((await ops.itemList(w.id, "to_human", "open")).filter((i) => i.title.includes("Many credit notes"))).toHaveLength(1);
  expect(await ops.recordGet(w.id, "credit_note", "G-3")).toBeTruthy();

  // Mail: asked before anything leaves. The recipient is always a key, so the agent cannot leave it out.
  const mails = await ops.ruleSave(human, { kind: "value", title: "Two mails a day per address", value: 2, check: { count: true, type: "email.sent", per: "email", days: 1, effect: "reject" } });
  await ops.ruleArm(human, mails.key, true);
  for (let i = 0; i < 2; i++) await ops.journalWrite(bot, "action", "Mail sent", undefined, { type: "email.sent", refs: [{ kind: "email", key: "Emil@x.de" }] });
  await expect(ops.mailSend(bot, { to: "emil@x.de", subject: "Again", body: "…" })).rejects.toThrow("Two mails a day per address");
  await expect(ops.mailSend(bot, { to: "frida@x.de", subject: "First", body: "…" })).rejects.not.toThrow("Two mails a day"); // fails later, for want of a mailbox

  // With a key of a second kind, only what carries one counts and is asked: a wave of outreach per programme, not the answers.
  await expect(ops.ruleSave(human, { kind: "value", title: "x", value: 1, check: { count: true, type: "email.sent", per: "program", with: "Not A Kind", days: 1, effect: "reject" } })).rejects.toThrow("with names a kind of key");
  const wave = await ops.ruleSave(human, { kind: "value", title: "Two outreach mails a day per programme", value: 2, check: { count: true, type: "email.sent", per: "program", with: "outreach", days: 1, effect: "reject" } });
  await ops.ruleArm(human, wave.key, true);
  const sentFor = (refs: { kind: string; key: string }[]) => ops.journalWrite(bot, "action", "Mail sent", undefined, { type: "email.sent", refs: [{ kind: "program", key: "libraries" }, ...refs] });
  await sentFor([{ kind: "outreach", key: "o1" }]);
  await sentFor([]); // an answer in the conversation: not counted
  expect(await ops.ruleDryRun(w.id, wave)).toMatchObject({ checked: 1 });
  await sentFor([{ kind: "outreach", key: "o2" }]);
  await expect(ops.mailSend(bot, { to: "lib3@x.de", subject: "Hello", body: "…", refs: [{ kind: "program", key: "libraries" }, { kind: "outreach", key: "o3" }] })).rejects.toThrow("Two outreach mails a day per programme");
  await expect(ops.mailSend(bot, { to: "lib3@x.de", subject: "Re: Hello", body: "…", refs: [{ kind: "program", key: "libraries" }] })).rejects.not.toThrow("Two outreach mails");

  // Through MCP the agent's own entries are counted too, and it sees the rule.
  const rules = await ops.ruleList(w.id);
  expect(rules.find((r) => r.key === rule.key)).toMatchObject({ armed: true, value: 2 });
  expect(await ops.journalTypes(w.id)).toEqual(expect.arrayContaining(["invoice.reminded", "credit_note.saved", "rule.armed"]));
});
test("Sum rules: what adds up per customer, one limit for all and the customer's own where set", async () => {
  const w = await ops.ensureWorkspace({ id: "u-sum", email: "sum@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.contractAddTemplates(human, ["order", "invoice", "customer"]);
  const invoice = (customer: string, total: number, status = "open") => ({ direction: "outgoing", status, total, customer });
  const order = (email: string, total: number) => ({ source: "b2b", status: "open", customer: { name: email, email }, lines: [{ sku: "KF-4", quantity: 1 }], total });
  await ops.recordUpsert(bot, "invoice", "RE-1", invoice("anna@x.de", 3000));
  await ops.recordUpsert(bot, "invoice", "RE-2", invoice("anna@x.de", 1500));
  await ops.recordUpsert(bot, "invoice", "RE-3", invoice("anna@x.de", 9000, "paid")); // paid: does not count
  await ops.recordUpsert(bot, "invoice", "RE-4", invoice("bert@x.de", 4000));
  await ops.recordUpsert(bot, "customer", "bert@x.de", { name: "Bert", email: "bert@x.de", creditLimit: 20000 });
  expect((await ops.recordsByRef(w.id, "invoice", { kind: "customer", key: "Anna@x.de" })).map((r) => r.key).sort()).toEqual(["RE-1", "RE-2", "RE-3"]);

  const check = { sum: true as const, contract: "order", field: "total", over: { contract: "invoice", field: "total", when: { status: ["open", "overdue"], direction: ["outgoing"] } }, per: "customer", limitFrom: { contract: "customer", field: "creditLimit" }, effect: "approval" as const };
  await expect(ops.ruleSave(human, { kind: "value", title: "x", value: 5000, check: { ...check, over: { contract: "nothing", field: "total" } } })).rejects.toThrow("does not exist");
  const limit = await ops.ruleSave(human, { kind: "value", title: "Credit limit", value: 5000, unit: "€", check });
  await ops.recordUpsert(bot, "order", "A-1", order("anna@x.de", 1000)); // unarmed: nothing is held back
  expect(await ops.ruleDryRun(w.id, limit)).toMatchObject({ checked: 1, met: 1, keys: ["A-1"] });
  await ops.ruleArm(human, limit.key, true);

  // Anna owes 4,500 in open invoices: 400 more is fine, 600 more is over the 5,000 that hold for everyone.
  await ops.recordUpsert(bot, "order", "A-2", order("anna@x.de", 400));
  await expect(ops.recordUpsert(bot, "order", "A-3", order("anna@x.de", 600))).rejects.toThrow("add up to 4500, with this order (600) that is 5100, above the limit of 5000 €");
  // Bert has his own limit of 20,000 on his customer record; a customer without invoices starts at nothing.
  await ops.recordUpsert(bot, "order", "B-1", order("bert@x.de", 10000));
  await expect(ops.recordUpsert(bot, "order", "B-2", order("bert@x.de", 17000))).rejects.toThrow("above the limit of 20000");
  await expect(ops.recordUpsert(bot, "order", "C-1", order("carl@x.de", 5001))).rejects.toThrow("above the limit of 5000");
  await ops.recordUpsert(bot, "order", "C-1", order("carl@x.de", 5000));
  // Paying an invoice frees the limit; the index follows the current state.
  await ops.recordUpsert(bot, "invoice", "RE-1", invoice("anna@x.de", 3000, "paid"));
  await ops.recordUpsert(bot, "order", "A-3", order("anna@x.de", 600));
  // With the human's approval it goes through; a removed invoice no longer counts.
  const ask = await ops.itemCreate(bot, { direction: "to_human", kind: "approval", title: "Deliver 9,000 € to Anna?" });
  await ops.itemResolve(human, ask.id, "done", "ok");
  await ops.recordUpsert(bot, "order", "A-4", { ...order("anna@x.de", 9000), approval: ask.id });
  await ops.recordRemove(human, "invoice", "RE-4", "test");
  expect(await ops.recordsByRef(w.id, "invoice", { kind: "customer", key: "bert@x.de" })).toEqual([]);
  // Rebuilding the state from the journal rebuilds the index with it.
  await ops.stateRebuild(human);
  expect((await ops.recordsByRef(w.id, "invoice", { kind: "customer", key: "anna@x.de" })).map((r) => r.key).sort()).toEqual(["RE-1", "RE-2", "RE-3"]);
});
test("Dictating a rule: the agent proposes it with a check, the human's yes creates it as a trial", async () => {
  const w = await ops.ensureWorkspace({ id: "u-dict", email: "dict@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "de" as const };
  await ops.contractAddTemplates(human, ["order"]);
  await expect(ops.ruleDictate(human, "kurz")).rejects.toThrow("full sentence");
  const task = await ops.ruleDictate(human, "Aufträge über 5.000 € will ich vorher sehen.");
  expect(task).toMatchObject({ direction: "to_agent", kind: "task" });
  expect((await ops.briefing(w.id)).openTasksFromHuman[0].body).toContain("rule_propose");

  // A proposal that cannot work is refused when it is made, not when the human says yes.
  await expect(ops.rulePropose(bot, { title: "x", kind: "value", value: 1, reason: "r", check: { contract: "gibt_es_nicht", field: "total", op: "gt", effect: "approval" } })).rejects.toThrow("does not exist");
  const proposal = await ops.rulePropose(bot, { title: "Große Aufträge vorher sehen", kind: "value", value: 5000, unit: "€", reason: "Vom Menschen diktiert.", check: { contract: "order", field: "total", op: "gt", effect: "approval" } });
  expect(proposal.body).toContain("Von der Plattform geprüft: wenn order.total größer ist als 5000 €: nur mit deiner Freigabe.");
  expect(proposal.body).toContain("als Probelauf");
  expect(await ops.ruleList(w.id)).toEqual([]);
  await ops.itemResolve(human, proposal.id, "done", "ja");
  const [rule] = await ops.ruleList(w.id);
  expect(rule).toMatchObject({ title: "Große Aufträge vorher sehen", value: 5000, armed: false, check: { contract: "order", field: "total" } });
  expect(rule.updatedBy).toBe("human:Test");

  // A declined proposal changes nothing; a proposed change to an existing rule changes its value.
  const no = await ops.rulePropose(bot, { title: "Nie liefern", kind: "behaviour", text: "Nichts wird geliefert.", reason: "Test" });
  await ops.itemResolve(human, no.id, "declined", "nein");
  expect(await ops.ruleList(w.id)).toHaveLength(1);
  const change = await ops.rulePropose(bot, { key: rule.key, title: rule.title, kind: "value", value: 8000, unit: "€", reason: "9 von 10 lagen darunter." });
  await ops.itemResolve(human, change.id, "done", "ok");
  expect((await ops.ruleList(w.id))[0]).toMatchObject({ value: 8000, check: { contract: "order" } });
});
test("The blocklist recognises dates, addresses and numbers in their usual spellings", () => {
  expect(["20.01.1983", "1983-01-20", "20. Januar 1983", "January 20, 1983", "20.1.83", "max@example.com", "+49 171 2345678", "0171 2345678", "Lindenweg 12"].map(ops.blockKind)).toEqual(["date", "date", "date", "date", "date", "email", "phone", "phone", "text"]);
  const born = ["20.01.1983"];
  for (const t of ["20.01.1983", "20.1.1983", "20.1.83", "1983-01-20", "20/01/1983", "am 20. Januar 1983", "20 Jan 1983", "January 20th, 1983", "{\"born\":\"1983-1-20\"}"]) expect(ops.blockHit(born, t), t).toBe(1);
  for (const t of ["21.01.1983", "20.01.1984", "120.01.19830", "Version 20.1.8"]) expect(ops.blockHit(born, t), t).toBeNull();
  expect(ops.blockHit(["Max.Muster+bots@gmail.com"], "write to maxmuster@googlemail.com")).toBe(1);
  expect(ops.blockHit(["max@example.com"], "MAX@Example.com")).toBe(1);
  expect(ops.blockHit(["max@example.com"], "max+x@example.com")).toBeNull();
  for (const t of ["+49 171 2345678", "0049-171-2345678", "0171/2345678", "(0171) 234 56 78", "+49 (0)171 2345678", "1712345678"]) expect(ops.blockHit(["0171 2345678"], t), t).toBe(1);
  expect(ops.blockHit(["+1 415 555 0101"], "call 415-555-0101")).toBe(1);
  expect(ops.blockHit(["0171 2345678"], "0172 2345678")).toBeNull();
});
