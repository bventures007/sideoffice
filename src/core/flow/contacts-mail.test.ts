import { expect, test } from "vitest";
import { mcpClient } from "../mcp";
import * as ops from "../ops";
import { messages } from "../messages";
import "./setup";

test("Contacts: one entry per person or organisation, found by any address, set by human and agent, removed by the human", async () => {
  const w = await ops.ensureWorkspace({ id: "u-contacts", email: "contacts@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const agentCtx = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.roleSave(human, { key: "purchasing", name: "Purchasing", skillKeys: [] });

  // A human adds a person with an organisation by name: the organisation is made on the way, the key says nothing.
  const anna = await ops.contactSave(human, { name: "Anna  Berger", organization: "Rösterei Nord", position: "Sales", relations: ["supplier"], roleKeys: ["purchasing"], add: [{ kind: "email", value: " Anna@Roesterei-Nord.de " }, { kind: "phone", value: "+49 (0)171 234-5678" }] });
  expect(anna.key).toMatch(/^c_[a-z0-9]{10}$/);
  expect(anna).toMatchObject({ name: "Anna Berger", kind: "person", relations: ["supplier"], roleKeys: ["purchasing"] });
  expect([...anna.pinned].sort()).toEqual(["name", "orgKey", "position", "relations", "roleKeys"]);
  const full = (await ops.contactGet(w.id, anna.key))!;
  expect(full.organization).toMatchObject({ name: "Rösterei Nord" });
  expect(full.ids).toEqual([{ kind: "email", value: "anna@roesterei-nord.de", primary: true }, { kind: "phone", value: "+491712345678", primary: true }]);
  const org = (await ops.contactGet(w.id, full.organization!.key))!;
  expect(org).toMatchObject({ kind: "organization", name: "Rösterei Nord" });
  expect(org.people.map((p) => p.key)).toEqual([anna.key]);
  // Giving the same organisation by name again finds it instead of making a second.
  const ben = await ops.contactSave(human, { name: "Ben Kaya", organization: "rösterei nord" });
  expect(ben.orgKey).toBe(org.key);

  // Found by any identifier, by the domain of an email, by part of the name, by key; exact matches first.
  expect((await ops.contactFind(w.id, "ANNA@roesterei-nord.de")).map((c) => c.key)).toEqual([anna.key]);
  expect((await ops.contactFind(w.id, "0049 171 2345678")).map((c) => c.key)).toEqual([anna.key]);
  expect((await ops.contactFind(w.id, "berg"))[0]).toMatchObject({ key: anna.key, organization: "Rösterei Nord", email: "anna@roesterei-nord.de" });
  expect((await ops.contactFind(w.id, anna.key)).map((c) => c.key)).toEqual([anna.key]);
  expect(await ops.contactFind(w.id, "nobody@else.de")).toEqual([]);

  // The agent changes only what it passes; an identifier of someone else is refused by name; journal holds before and after.
  const { client, close } = await mcpClient(agentCtx);
  const callAs = async (name: string, args: Record<string, unknown>) => {
    const r = await client.callTool({ name, arguments: args });
    const text = (r.content as { text: string }[])[0].text;
    return r.isError ? { error: text } : JSON.parse(text);
  };
  expect(await callAs("contact_save", { key: anna.key, add: [{ kind: "email", value: "anna.b@gmail.com" }], note: "Prefers calls before noon", reason: "She wrote from her own address" })).toMatchObject({ key: anna.key, ids: expect.arrayContaining([{ kind: "email", value: "anna.b@gmail.com", primary: false }]) });
  const after = (await ops.contactGet(w.id, anna.key))!;
  expect(after).toMatchObject({ position: "Sales", note: "Prefers calls before noon", relations: ["supplier"] });
  expect((await callAs("contact_save", { key: ben.key, add: [{ kind: "email", value: "anna@roesterei-nord.de" }] })).error).toMatch(/belongs to the contact "Anna Berger"/);
  const [saved] = await ops.journalQuery(w.id, { type: "contact.saved", refs: [{ kind: "contact", key: anna.key }] });
  expect(saved.summary).toBe("Contact saved");
  expect(saved.details).toMatchObject({ reason: "She wrote from her own address", personal: { name: "Anna Berger", note: "Prefers calls before noon" }, before: { personal: { note: "" } } });
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "email", key: "anna.b@gmail.com" }] })).map((e) => e.type)).toContain("contact.saved");
  // Saving the same again writes no new version.
  const entries = (await ops.journalQuery(w.id, { refs: [{ kind: "contact", key: anna.key }], limit: 50 })).length;
  await ops.contactSave(human, { key: anna.key, note: "Prefers calls before noon" });
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "contact", key: anna.key }], limit: 50 })).length).toBe(entries);

  // Primary moves on request; one taken off goes, and the next of its kind becomes primary.
  await ops.contactSave(human, { key: anna.key, add: [{ kind: "email", value: "anna.b@gmail.com", primary: true }] });
  expect((await ops.contactGet(w.id, anna.key))!.ids.filter((i) => i.kind === "email")).toEqual([{ kind: "email", value: "anna.b@gmail.com", primary: true }, { kind: "email", value: "anna@roesterei-nord.de", primary: false }]);
  await ops.contactSave(human, { key: anna.key, remove: [{ kind: "email", value: "anna.b@gmail.com" }] });
  expect((await ops.contactGet(w.id, anna.key))!.ids.filter((i) => i.kind === "email")).toEqual([{ kind: "email", value: "anna@roesterei-nord.de", primary: true }]);

  // What it refuses.
  await expect(ops.contactSave(human, { name: "  " })).rejects.toThrow(/needs a name/);
  await expect(ops.contactSave(human, { name: "X", relations: ["friend"] })).rejects.toThrow(/No relation "friend"/);
  await expect(ops.contactSave(human, { name: "X", add: [{ kind: "phone", value: "0171 2345678" }] })).rejects.toThrow(/country code/);
  await expect(ops.contactSave(human, { name: "X", add: [{ kind: "handle", value: "@nobody" }] })).rejects.toThrow(/instagram:@name/);
  await expect(ops.contactSave(human, { name: "X", roleKeys: ["nobody"] })).rejects.toThrow(/No team member/);
  await expect(ops.contactSave(human, { name: "X", note: "password: hunter2" })).rejects.toThrow(/password/);
  await expect(ops.contactSave(human, { key: "c_doesnotexist" })).rejects.toThrow(/No contact/);
  await expect(ops.contactSave(human, { key: org.key, organization: "Other" })).rejects.toThrow(/only a person/);
  expect((await ops.contactFind(w.id, "X")).filter((c) => c.name === "X")).toEqual([]);

  // Lists by relation and member, counts per relation; the briefing carries counts only.
  await ops.contactSave(agentCtx, { name: "Clara Stein", kind: "person", relations: ["advisor", "partner"], add: [{ kind: "domain", value: "https://www.stein-steuer.de/team" }, { kind: "handle", value: "LinkedIn: @clarastein" }] });
  expect((await ops.contactList(w.id, { relation: "supplier" })).contacts.map((c) => c.name)).toEqual(["Anna Berger"]);
  expect((await ops.contactList(w.id, { roleKey: "purchasing" })).contacts.map((c) => c.name)).toEqual(["Anna Berger"]);
  expect((await ops.contactList(w.id, { limit: 2 }))).toMatchObject({ more: true, contacts: [{ name: "Anna Berger" }, { name: "Ben Kaya" }] });
  expect((await ops.contactFind(w.id, "clara@stein-steuer.de")).map((c) => c.name)).toEqual(["Clara Stein"]);
  expect((await ops.contactFind(w.id, "linkedin:@ClaraStein")).map((c) => c.name)).toEqual(["Clara Stein"]);
  expect(await ops.contactCounts(w.id)).toEqual({ total: 4, organizations: 1, byRelation: { supplier: 1, partner: 1, advisor: 1 }, restricted: 0 });
  expect((await ops.briefing(w.id)).contacts).toEqual({ total: 4, byRelation: { supplier: 1, partner: 1, advisor: 1 } });
  expect(await callAs("contact_list", { relation: "advisor" })).toMatchObject({ contacts: [{ name: "Clara Stein" }], counts: { total: 4 } });
  expect(await callAs("contact_get", { key: org.key })).toMatchObject({ kind: "organization", people: [{ name: "Anna Berger" }, { name: "Ben Kaya" }] });
  expect((await callAs("contact_find", { query: "Kaya" })).contacts.map((c: { key: string }) => c.key)).toEqual([ben.key]);

  // Only the human removes; an organisation's people stay and belong to none; the journal keeps its history.
  await expect(ops.contactRemove(agentCtx, org.key)).rejects.toThrow(/Only the human/);
  await ops.contactRemove(human, org.key);
  expect(await ops.contactGet(w.id, org.key)).toBeNull();
  expect((await ops.contactGet(w.id, anna.key))!.orgKey).toBeNull();
  const [removed] = await ops.journalQuery(w.id, { type: "contact.removed", refs: [{ kind: "contact", key: org.key }] });
  expect(removed.details).toMatchObject({ before: { kind: "organization", personal: { name: "Rösterei Nord" } }, people: expect.arrayContaining([anna.key, ben.key]) });
  expect(removed.summary).toBe('Organisation "Rösterei Nord" removed from contacts');
  await close();
});
test("Contacts and roles: a customer or a supplier hands who it is to its contact and keeps only what the relationship is about", async () => {
  const w = await ops.ensureWorkspace({ id: "u-roles", email: "roles@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  await ops.contractAddTemplates(human, ["customer", "supplier", "stock"]);
  expect((await ops.contractGet(w.id, "customer")).identity).toMatchObject({ relation: "customer", fields: { email: "email" } });

  // A delivery in the old shape: who she is goes to a new contact, the object keeps the rest and the contact's key.
  const saved = await ops.recordUpsert(bot, "customer", "K-1001", { name: "Erika Muster", email: "Erika@Muster.de", phone: "+49 821 123456", company: "Muster GmbH", billingAddress: "Hauptstr. 1, Augsburg", creditLimit: 5000 });
  const data = saved.data as Record<string, unknown>;
  expect(data).toEqual({ creditLimit: 5000, contact: expect.stringMatching(/^c_/) });
  const erika = (await ops.contactGet(w.id, data.contact as string))!;
  expect(erika).toMatchObject({ kind: "person", name: "Erika Muster", address: "Hauptstr. 1, Augsburg", relations: ["customer"], pinned: [], organization: { name: "Muster GmbH" } });
  expect(erika.ids.map((i) => i.value)).toEqual(["erika@muster.de", "+49821123456"]);

  // The same delivery again changes nothing; a second role of the same person finds the same contact.
  const again = await ops.recordUpsert(bot, "customer", "K-1001", { name: "Erika Muster", email: "erika@muster.de", creditLimit: 5000 });
  expect(again.unchanged).toBe(true);
  const asSupplier = await ops.recordUpsert(bot, "supplier", "Muster", { name: "Erika Muster", email: "erika@muster.de", leadTimeDays: 5 });
  expect((asSupplier.data as Record<string, unknown>).contact).toBe(erika.key);
  expect((await ops.contactGet(w.id, erika.key))!.relations).toEqual(["customer", "supplier"]);

  // What a human set by hand is kept against later deliveries; new identifiers are still added.
  await ops.contactSave(human, { key: erika.key, name: "Dr. Erika Muster" });
  await ops.recordUpsert(bot, "customer", "K-1001", { name: "Erika M.", email: "erika@muster.de", phone: "+49 170 9999999", creditLimit: 6000 });
  const kept = (await ops.contactGet(w.id, erika.key))!;
  expect(kept.name).toBe("Dr. Erika Muster");
  expect(kept.ids.map((i) => i.value)).toContain("+491709999999");

  // A phone without its country code, or an address that belongs to someone else, stays on the object.
  const other = await ops.contactSave(human, { name: "Max Other", add: [{ kind: "email", value: "max@other.de" }] });
  const odd = await ops.recordUpsert(bot, "customer", "K-1002", { name: "Jonas Klein", email: "jonas@klein.de", phone: "0821 555" });
  expect(odd.data).toMatchObject({ phone: "0821 555", contact: expect.stringMatching(/^c_/) });
  // An email finds its contact even when the name differs.
  const byMail = await ops.recordUpsert(bot, "customer", "K-1003", { name: "M. Other", email: "MAX@other.de" });
  expect((byMail.data as Record<string, unknown>).contact).toBe(other.key);
  // A customer given only as a company is that company; a supplier is an organisation.
  const firm = await ops.recordUpsert(bot, "customer", "K-1004", { company: "Bäckerei Janssen", email: "info@janssen.de" });
  expect(await ops.contactGet(w.id, (firm.data as Record<string, string>).contact)).toMatchObject({ kind: "organization", name: "Bäckerei Janssen" });
  const roaster = await ops.recordUpsert(bot, "supplier", "Rösterei Nord", { name: "Rösterei Nord", email: "einkauf@roesterei-nord.de", leadTimeDays: 7, minimumOrder: 10 });
  expect(await ops.contactGet(w.id, (roaster.data as Record<string, string>).contact)).toMatchObject({ kind: "organization", relations: ["supplier"] });
  // The contact may be named outright; one that does not exist is refused before anything is stored.
  expect((await ops.recordUpsert(bot, "customer", "K-1005", { contact: other.key, creditLimit: 100 })).data).toEqual({ contact: other.key, creditLimit: 100 });
  await expect(ops.recordUpsert(bot, "customer", "K-1006", { contact: "c_nobodyhere", creditLimit: 1 })).rejects.toThrow(/No contact "c_nobodyhere"/);

  // Reading an object brings who it is beside it, and the contact's key finds its roles; the state rebuilds from the journal.
  const rows = await ops.recordQuery(w.id, "customer");
  expect(rows.find((r) => r.key === "K-1001")!.who).toMatchObject({ key: erika.key, name: "Dr. Erika Muster", email: "erika@muster.de" });
  expect((await ops.recordsByRef(w.id, "supplier", { kind: "contact", key: erika.key })).map((r) => r.key)).toEqual(["Muster"]);
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "contact", key: erika.key }], limit: 50 })).map((e) => e.type)).toEqual(expect.arrayContaining(["contact.saved", "customer.saved", "supplier.saved"]));
  expect(await ops.stateCheck(w.id)).toMatchObject({ matches: true });
  // A contract's identity is kept when the human changes the contract and comes with it in the journal.
  const c = await ops.contractGet(w.id, "supplier");
  await ops.contractUpsert(human, "supplier", c.schema as object, c.rules + " Changed.");
  expect((await ops.contractGet(w.id, "supplier")).identity).toMatchObject({ kind: "organization" });
});
test("Contacts connected: deliveries, mail, files, documents, desk items and projects hang on a contact, and its page reads them", async () => {
  const w = await ops.ensureWorkspace({ id: "u-connected", email: "connected@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const db = await getDb();
  await ops.contractAddTemplates(human, ["supplier"]);
  const roaster = await ops.recordUpsert(bot, "supplier", "Nord", { name: "Rösterei Nord", email: "einkauf@nord.de", phone: "+49 40 123456" });
  const nord = (roaster.data as Record<string, string>).contact;
  const anna = await ops.contactSave(human, { name: "Anna Nord", orgKey: nord, add: [{ kind: "email", value: "anna@nord.de" }] });
  expect(await ops.contactKeysFor(w.id, [{ kind: "email", value: "ANNA@nord.de" }, { kind: "phone", value: "0049 40 123456" }, { kind: "email", value: "nobody@x.de" }, { kind: "phone", value: "123" }])).toEqual(expect.arrayContaining([anna.key, nord]));

  // A delivery from a known address or number lands under that contact; an unknown sender makes none.
  const fromAnna = await ops.rawIngest(bot, "email", { from: "Anna@Nord.de", subject: "Prices" });
  const fromPhone = await ops.rawIngest(bot, "whatsapp", { from: "4940123456", type: "text" });
  const before = (await ops.contactCounts(w.id)).total;
  await ops.rawIngest(bot, "email", { from: "stranger@else.de", subject: "Hi" });
  expect((await ops.contactCounts(w.id)).total).toBe(before);
  const underAnna = await ops.journalQuery(w.id, { refs: [{ kind: "contact", key: anna.key }], limit: 20 });
  expect(underAnna.some((e) => e.type === "source.received" && (e.details as { rawItemId: string }).rawItemId === fromAnna.id)).toBe(true);
  const underNord = await ops.journalQuery(w.id, { refs: [{ kind: "contact", key: nord }], limit: 20 });
  expect(underNord.some((e) => e.type === "source.received" && (e.details as { rawItemId: string }).rawItemId === fromPhone.id)).toBe(true);

  // Files, documents, desk items and projects name a contact; one that does not exist is refused.
  const list = await ops.fileStore(bot, { name: "preisliste.txt", mime: "text/plain", bytes: new TextEncoder().encode("Preise"), origin: "agent", refs: [{ kind: "contact", key: nord }] });
  await expect(ops.fileStore(bot, { name: "x.txt", mime: "text/plain", bytes: new TextEncoder().encode("x"), origin: "agent", refs: [{ kind: "contact", key: "c_nobodyhere" }] })).rejects.toThrow(/No contact/);
  const terms = await ops.documentCreate(bot, { title: "Terms with Nord", kind: "text", text: "Net 30", about: [{ kind: "contact", key: anna.key }] });
  const ask = await ops.itemCreate(bot, { direction: "to_human", kind: "request", title: "May I order from Nord?", refs: [{ kind: "contact", key: nord }] });
  await expect(ops.itemCreate(bot, { direction: "to_human", kind: "info", title: "x", refs: [{ kind: "contact", key: "c_nobodyhere" }] })).rejects.toThrow(/No contact/);
  const onboarding = await ops.projectSave(bot, { title: "Bring Nord on", contact: nord, steps: [{ title: "Test order" }] });
  await expect(ops.projectSave(bot, { title: "x", contact: "c_nobodyhere", steps: [{ title: "a" }] })).rejects.toThrow(/No contact/);
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "contact", key: nord }], limit: 50 })).map((e) => e.type)).toEqual(expect.arrayContaining(["project.saved", "inbox.request.created", "supplier.saved"]));

  // Mail with its addresses, from the archive.
  const message = (providerId: string, from: string, subject: string, date: string, bulk = false) => ({ workspaceId: w.id, account: "me@shop.de", providerId, threadId: providerId, direction: "in" as const, from, subject, text: "…", date: new Date(date), size: 1, sha256: "s", storageKey: `k-${providerId}`, attachmentsState: "none" as const, bulk });
  const rows = await db.insert(schema.mailMessages).values([message("m1", "anna@nord.de", "New prices", "2026-03-02T09:00:00Z"), message("m2", "einkauf@nord.de", "Invoice", "2026-03-05T09:00:00Z"), message("m3", "news@nord.de", "Newsletter", "2026-03-06T09:00:00Z", true)]).returning({ id: schema.mailMessages.id, providerId: schema.mailMessages.providerId });
  await db.insert(schema.mailRefs).values([
    { workspaceId: w.id, kind: "email", key: "anna@nord.de", messageId: rows.find((r) => r.providerId === "m1")!.id },
    { workspaceId: w.id, kind: "email", key: "einkauf@nord.de", messageId: rows.find((r) => r.providerId === "m2")!.id },
    { workspaceId: w.id, kind: "email", key: "einkauf@nord.de", messageId: rows.find((r) => r.providerId === "m3")!.id },
  ]);

  // The organisation's page gathers what hangs on it and on its people.
  const on = await ops.contactConnected(w.id, nord);
  expect(on.roles).toEqual([{ contract: "supplier", key: "Nord" }]);
  expect(on.mail.map((m) => m.subject)).toEqual(["Invoice", "New prices"]);
  expect(on.files.map((f) => f.id)).toEqual([list.id]);
  expect(on.documents.map((d) => d.id)).toEqual([terms.id]);
  expect(on.items.map((i) => i.id)).toEqual([ask.id]);
  expect(on.projects.map((p) => p.id)).toEqual([onboarding.id]);
  // A person's page has only what is hers; a resolved desk item leaves the list.
  const hers = await ops.contactConnected(w.id, anna.key);
  expect([hers.mail.map((m) => m.subject), hers.documents.length, hers.items.length, hers.roles.length]).toEqual([["New prices"], 1, 0, 0]);
  await ops.itemResolve(human, ask.id, "done", "Yes");
  expect((await ops.contactConnected(w.id, nord)).items).toEqual([]);

  // Mail goes to a contact by its key: to its primary email, kept under its key; a contact without one is refused.
  const noMail = await ops.contactSave(human, { name: "Paul Phone", add: [{ kind: "phone", value: "+49 171 1111111" }] });
  await expect(ops.mailSend(bot, { to: noMail.key, subject: "Hi", body: "…" })).rejects.toThrow(/has no email address/);
  await expect(ops.mailSend(bot, { to: "c_nobodyhere", subject: "Hi", body: "…" })).rejects.toThrow(/No contact/);
  await expect(ops.mailSend(bot, { to: anna.key, subject: "Hi", body: "…" })).rejects.not.toThrow(/No contact|no email/);
  await expect(ops.contactConnected(w.id, "c_nobodyhere")).rejects.toThrow(/No contact/);
});
test("Mail as the source: questions, tasks, reports and objects carry the mail, links only when certain or confirmed", async () => {
  const w = await ops.ensureWorkspace({ id: "u-mailsrc", email: "mailsrc@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const db = await getDb();
  const msg = (providerId: string, from: string, days: number) => ({ workspaceId: w.id, account: "me@shop.de", providerId, threadId: `t-${providerId}`, direction: "in" as const, from, subject: `About ${providerId}`, text: "…", date: new Date(Date.now() - days * 86400_000), size: 1, sha256: "s", storageKey: `k-${providerId}`, attachmentsState: "none" as const });
  const rows = await db.insert(schema.mailMessages).values([msg("m1", "Erika Muster <erika@lead.de>", 1), msg("m2", "erika@lead.de", 2), msg("m3", "once@lead.de", 1)]).returning({ id: schema.mailMessages.id, providerId: schema.mailMessages.providerId });
  const id = (p: string) => rows.find((r) => r.providerId === p)!.id;
  await db.insert(schema.mailRefs).values([{ workspaceId: w.id, kind: "email", key: "erika@lead.de", messageId: id("m1") }, { workspaceId: w.id, kind: "email", key: "erika@lead.de", messageId: id("m2") }, { workspaceId: w.id, kind: "email", key: "once@lead.de", messageId: id("m3") }]);

  // Only a mail that is there links: by its id here or the mailbox's own id, never a guess.
  await expect(ops.mailSource(w.id, "nope")).rejects.toThrow(/No mail/);
  expect((await ops.mailSource(w.id, "m1")).refs).toEqual([{ kind: "mail", key: "m1" }, { kind: "thread", key: "t-m1" }]);

  // Someone who only writes is suggested, with the name the mail gives, and never taken over by itself.
  expect((await ops.contactSuggestions(w.id)).unknown[0]).toMatchObject({ email: "erika@lead.de", name: "Erika Muster", mails: 2 });
  expect(await ops.contactsFromMailRun({ ...bot, actor: "system" })).toEqual({ made: 0, keys: [] });
  const erika = (await ops.contactSave(human, { name: "Erika Muster", add: [{ kind: "email", value: "erika@lead.de" }] })).key;

  // A question and a task from the mail carry it, its conversation and the sender; the task takes the sender as its contact.
  const ask = await ops.itemCreate(bot, { direction: "to_human", kind: "request", title: "Offer for Erika?", mail: "m1" });
  expect((await ops.itemGet(w.id, ask.id))!.sourceMail).toBe(id("m1"));
  const created = (await ops.journalQuery(w.id, { refs: [{ kind: "item", key: ask.id }], limit: 5 })).find((e) => e.type === "inbox.request.created")!;
  expect(created.refs).toEqual(expect.arrayContaining([{ kind: "mail", key: "m1" }, { kind: "thread", key: "t-m1" }, { kind: "contact", key: erika }]));
  const task = await ops.taskGive(bot, { title: "Answer Erika", mail: id("m1") });
  const view = (await ops.taskBoard(w.id, {})).tasks.find((x) => x.id === task.id)!;
  expect(view).toMatchObject({ contact: erika, mail: { id: id("m1"), subject: "About m1" } });
  expect((await ops.mailSubjects(w.id, [id("m1"), null])).get(id("m1"))).toBe("About m1");
  // A report names the mail too; one that is not there goes back as a note and the report is kept.
  const rep = await ops.workReport(bot, { agent: "Test", done: "Answered Erika", mail: "m1" });
  expect((await ops.journalQuery(w.id, { type: "work.reported", limit: 1 }))[0].refs).toEqual(expect.arrayContaining([{ kind: "mail", key: "m1" }]));
  expect(rep).toBeTruthy();
  const odd = await ops.workReport(bot, { agent: "Test", done: "Something else", mail: "nope" });
  expect((odd as { notes?: string[] }).notes?.join(" ")).toMatch(/No mail/);

  // An object from the mail: only once the mail was read and became a source.
  await expect(ops.mailRawFor(w.id, "m1")).rejects.toThrow(/not read in full yet/);
  const raw = await ops.rawIngest(bot, "mailbox", { from: "erika@lead.de", subject: "About m1" }, { refs: [{ kind: "mail", key: "m1" }, { kind: "thread", key: "t-m1" }] });
  expect(await ops.mailRawFor(w.id, "m1")).toBe(raw.id);

  // What came of it, on the mail: the question, the task and the report.
  const thread = (await ops.mailAppThread(w.id, id("m1")))!;
  expect(thread.journal.map((e) => e.type)).toEqual(expect.arrayContaining(["inbox.request.created", "inbox.task.created", "work.reported", "source.received"]));

  // Where nothing makes it certain, the AI proposes and only the founder's yes links.
  await expect(ops.mailLinkPropose(human, "m3", { kind: "item", key: task.id }, "same customer")).rejects.toThrow(/Only an AI/);
  await expect(ops.mailLinkPropose(bot, "m3", { kind: "item", key: task.id }, " ")).rejects.toThrow(/why/);
  const proposal = await ops.mailLinkPropose(bot, "m3", { kind: "item", key: task.id }, "Writes about the same offer.");
  expect(proposal.title).toBe(messages("en").mailLinkProposal("Answer Erika"));
  expect(await ops.journalQuery(w.id, { type: "mail.linked", limit: 1 })).toHaveLength(0);
  await ops.itemResolve(human, proposal.id, "done", "yes");
  const linked = (await ops.journalQuery(w.id, { type: "mail.linked", limit: 1 }))[0];
  expect(linked.refs).toEqual(expect.arrayContaining([{ kind: "mail", key: "m3" }, { kind: "item", key: task.id }]));
  expect((await ops.mailAppThread(w.id, id("m3")))!.journal.map((e) => e.type)).toContain("mail.linked");
});
test("Contacts clean: doubles merged with the human's yes, removal proposed, suggestions counted", async () => {
  const w = await ops.ensureWorkspace({ id: "u-clean", email: "clean@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const db = await getDb();
  await ops.contractAddTemplates(human, ["customer"]);
  const a = await ops.contactSave(bot, { name: "Erika Muster", add: [{ kind: "email", value: "erika@muster-gmbh.de" }] });
  const b = await ops.contactSave(bot, { name: "Dr. Erika Muster", position: "CEO", add: [{ kind: "email", value: "e.muster@muster-gmbh.de", primary: true }, { kind: "phone", value: "+49 821 1" }] });
  const c = await ops.contactSave(bot, { name: "Hans Muster", add: [{ kind: "email", value: "hans@muster-gmbh.de" }] });
  const order = await ops.recordUpsert(bot, "customer", "K-7", { contact: b.key, creditLimit: 100 });
  const file = await ops.fileStore(bot, { name: "card.txt", mime: "text/plain", bytes: new TextEncoder().encode("card"), origin: "agent", refs: [{ kind: "contact", key: b.key }] });
  const plan = await ops.projectSave(bot, { title: "Visit Erika", contact: b.key, steps: [{ title: "Call" }] });

  // Suggestions: the same name written alike, the same last name at the same company address; senders nobody has.
  const msg = (providerId: string, from: string, date: string) => ({ workspaceId: w.id, account: "me@shop.de", providerId, threadId: providerId, direction: "in" as const, from, subject: "Hi", text: "…", date: new Date(date), size: 1, sha256: "s", storageKey: `k-${providerId}`, attachmentsState: "none" as const });
  const now = Date.now();
  const rows = await db.insert(schema.mailMessages).values([msg("u1", "new@lead.de", new Date(now - 86400_000).toISOString()), msg("u2", "new@lead.de", new Date(now - 2 * 86400_000).toISOString()), msg("u3", "erika@muster-gmbh.de", new Date(now - 86400_000).toISOString()), msg("u4", "old@lead.de", "2020-01-01T00:00:00Z")]).returning({ id: schema.mailMessages.id, providerId: schema.mailMessages.providerId });
  const id = (p: string) => rows.find((r) => r.providerId === p)!.id;
  await db.insert(schema.mailRefs).values([{ workspaceId: w.id, kind: "email", key: "new@lead.de", messageId: id("u1") }, { workspaceId: w.id, kind: "email", key: "new@lead.de", messageId: id("u2") }, { workspaceId: w.id, kind: "email", key: "erika@muster-gmbh.de", messageId: id("u3") }, { workspaceId: w.id, kind: "email", key: "old@lead.de", messageId: id("u4") }]);
  const sug = await ops.contactSuggestions(w.id);
  expect(sug.unknown).toEqual([{ email: "new@lead.de", mails: 2, last: expect.any(Date) }]);
  const pairs = sug.doubles.map((d) => [[d.a.key, d.b.key].sort().join("|"), d.why]);
  expect(pairs).toContainEqual([[a.key, b.key].sort().join("|"), "same_name"]);
  expect(pairs).toContainEqual([[a.key, c.key].sort().join("|"), "same_last_name_and_domain"]);
  expect(((await ops.briefing(w.id)) as unknown as { contacts: { suggestions: unknown } }).contacts.suggestions).toMatchObject({ unknownSenders: 1, possibleDoubles: 3 });

  // The agent proposes; only the human's yes merges, and only the human merges directly.
  await expect(ops.contactMerge(bot, a.key, b.key)).rejects.toThrow(/Only the human/);
  await expect(ops.contactMergePropose(bot, a.key, a.key, "same")).rejects.toThrow(/already one/);
  const org = await ops.contactSave(bot, { kind: "organization", name: "Muster GmbH" });
  await expect(ops.contactMergePropose(bot, a.key, org.key, "same")).rejects.toThrow(/person and an organisation/);
  const asked = await ops.contactMergePropose(bot, a.key, b.key, "Same person, two addresses.");
  expect(asked.title).toBe("Proposal: merge two contacts");
  expect(asked.body).toContain("1 object(s)");
  expect(await ops.contactGet(w.id, b.key)).toMatchObject({ key: b.key });
  await ops.itemResolve(human, asked.id, "done", "Yes");

  // After the yes: one contact with both addresses, the old key finds it, and what named it names the one kept.
  const merged = (await ops.contactGet(w.id, b.key))!;
  expect(merged).toMatchObject({ key: a.key, mergedFrom: b.key, name: "Erika Muster", position: "CEO" });
  expect(merged.ids.map((i) => [i.value, i.primary])).toEqual(expect.arrayContaining([["erika@muster-gmbh.de", expect.any(Boolean)], ["e.muster@muster-gmbh.de", expect.any(Boolean)], ["+498211", true]]));
  expect(merged.ids.filter((i) => i.kind === "email" && i.primary).length).toBeLessThanOrEqual(1);
  expect((await ops.recordGet(w.id, "customer", "K-7"))!.data).toMatchObject({ contact: a.key });
  expect(order.key).toBe("K-7");
  const on = await ops.contactConnected(w.id, a.key);
  expect([on.roles, on.files.map((f) => f.id), on.projects.map((p) => p.id)]).toEqual([[{ contract: "customer", key: "K-7" }], [file.id], [plan.id]]);
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "contact", key: b.key }], limit: 50 })).map((e) => e.type)).toContain("contact.merged");
  expect(await ops.stateCheck(w.id)).toMatchObject({ matches: true });

  // Removal: proposed by the agent, refused while objects name the contact, done by the human's yes.
  await expect(ops.contactRemovePropose(bot, a.key, "Gone")).rejects.toThrow(/still customer K-7/);
  await expect(ops.contactRemove(human, a.key)).rejects.toThrow(/still customer K-7/);
  await expect(ops.contactRemovePropose(bot, c.key, "")).rejects.toThrow(/Say with reason/);
  const away = await ops.contactRemovePropose(bot, c.key, "Made by mistake.");
  expect(away.title).toBe("Proposal: remove a contact");
  await ops.itemResolve(human, away.id, "done", "Yes");
  expect(await ops.contactGet(w.id, c.key)).toBeNull();
  // A human merges two directly, also by an email, through the page's action path.
  const d = await ops.contactSave(human, { name: "Max Neu", add: [{ kind: "email", value: "max@neu.de" }] });
  const e = await ops.contactSave(human, { name: "Max N.", add: [{ kind: "email", value: "mn@neu.de" }] });
  expect(await ops.contactMerge(human, d.key, e.key)).toMatchObject({ key: d.key, merged: e.key, moved: 0 });
  expect((await ops.contactKeysFor(w.id, [{ kind: "email", value: "mn@neu.de" }]))).toEqual([d.key]);
  // A page that shows objects reads names for the keys they carry, a merged key as the contact it went to; anything else is left alone.
  const names = await ops.contactNames(w.id, [{ owner: e.key, tenant: d.key, number: "3L" }, ["c_unknown000", "plain text"]]);
  expect(names.get(e.key)).toEqual({ key: d.key, name: "Max Neu", hidden: null });
  expect(names.get(d.key)).toEqual({ key: d.key, name: "Max Neu", hidden: null });
  expect([...names.keys()].sort()).toEqual([d.key, e.key].sort());
  expect((await ops.contactNames(w.id, ["3L", 5, null])).size).toBe(0);
});
test("Erasure: a person's request is proposed, the human's yes erases or restricts, access is handed out, mentions are shredded", async () => {
  const w = await ops.ensureWorkspace({ id: "u-erase", email: "erase@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const { and, eq } = await import("drizzle-orm");
  const db = await getDb();
  await ops.contractAddTemplates(bot, ["customer", "order"]);

  // Max: a contact, a customer, a delivery from him, a document and a desk item about him, and a note naming him.
  const max = await ops.contactSave(human, { name: "Max Power", add: [{ kind: "email", value: "max@power.de" }] });
  await ops.recordUpsert(bot, "customer", "K-2", { name: "Max Power", email: "max@power.de", creditLimit: 5 });
  const raw = await ops.rawIngest({ workspaceId: w.id, actor: "source:email" }, "email", { from: "max@power.de", subject: "Please delete me" });
  const about = await ops.documentCreate(bot, { title: "Max call", text: "He called", about: [{ kind: "contact", key: max.key }] });
  const other = await ops.documentCreate(bot, { title: "Week notes", text: "Max Power was unhappy" });
  await ops.itemCreate(bot, { direction: "to_human", kind: "request", title: "Refund?", body: "He wants a refund", refs: [{ kind: "contact", key: max.key }] });
  await ops.reasonRecord(bot, [{ kind: "document", key: other.id }], "Talked with max@power.de about it");

  const plan = await ops.subjectPlan(w.id, max.key);
  expect(plan).toMatchObject({ key: max.key, erased: false, restrictUntil: null, identifiers: 1, documents: 1, deliveries: 1 });
  expect(plan.objects).toBeGreaterThan(0);
  expect(plan.entries).toBeGreaterThan(0);
  const mentions = await ops.subjectMentions(w.id, max.key);
  expect(mentions.some((m) => m.kind === "document" && m.id === other.id)).toBe(true);
  const noted = mentions.find((m) => m.kind === "journal");
  expect(noted).toBeTruthy();

  // The right of access: the human hands out everything kept; it is journalled, never by the agent.
  const out = await ops.subjectExport(human, max.key);
  expect(out.contact).toMatchObject({ name: "Max Power", identifiers: [{ kind: "email", value: "max@power.de" }] });
  expect(out.journal.length).toBeGreaterThan(0);
  expect((await ops.journalQuery(w.id, { type: "subject.exported", limit: 1 }))[0]).toBeTruthy();
  await expect(ops.subjectExport(bot, max.key)).rejects.toThrow(/human/);

  // The agent proposes; the approval says whether the request came from his own address and by when to answer.
  const { client, close } = await mcpClient(bot);
  const callAs = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0].text);
  const proposed = await callAs("contact_erase", { key: max.key, reason: "Max wrote: please delete all my data", from: "MAX@power.de", receivedAt: "2026-03-01" });
  expect(proposed).toMatchObject({ proposed: true, answerBy: "2026-03-31" });
  const [item] = await db.select().from(schema.items).where(and(eq(schema.items.workspaceId, w.id), eq(schema.items.id, proposed.id)));
  expect(item.title).not.toContain("Max");
  expect(item.body).toContain("came from one of this contact's addresses");
  await expect(ops.subjectErase(bot, max.key)).rejects.toThrow(/Only the human/);

  // The human's yes erases him.
  await ops.itemResolve(human, proposed.id, "done", "");
  const gone = await ops.contactGet(w.id, max.key);
  expect(gone).toMatchObject({ name: ops.ERASED, ids: [] });
  expect(gone?.erasedAt).toBeTruthy();
  expect((await ops.contactNames(w.id, [max.key])).get(max.key)).toEqual({ key: max.key, name: null, hidden: "erased" });
  expect(await ops.contactFind(w.id, "max@power.de")).toEqual([]);
  expect((await ops.contactList(w.id)).contacts.some((c) => c.key === max.key)).toBe(false);
  expect(await callAs("contact_get", { key: max.key })).toMatchObject({ erased: true });
  await expect(ops.contactSave(human, { key: max.key, name: "Max" })).rejects.toThrow(/erased/);
  // His texts in the journal cannot be read, his address finds nothing, his delivery and document are gone.
  const saved = (await ops.journalQuery(w.id, { refs: [{ kind: "contact", key: max.key }], type: "contact.saved", limit: 1, oldestFirst: true }))[0];
  expect((saved.details as { personal: unknown }).personal).toBe(ops.ERASED);
  expect(await ops.journalQuery(w.id, { refs: [{ kind: "email", key: "max@power.de" }], limit: 5 })).toEqual([]);
  const [rawRow] = await db.select().from(schema.rawItems).where(eq(schema.rawItems.id, raw.id));
  expect(rawRow.payload).toEqual({ erased: true });
  expect(await ops.rawVerify(w.id)).toMatchObject({ intact: true, erased: 1 });
  expect((await db.select().from(schema.documents).where(eq(schema.documents.id, about.id))).length).toBe(0);
  const customer = (await ops.recordQuery(w.id, "customer")).find((r) => r.key === "K-2") as { data: Record<string, unknown> } | undefined;
  expect(JSON.stringify(customer?.data ?? {})).not.toContain("Max Power");
  expect(await ops.stateCheck(w.id)).toMatchObject({ matches: true });
  expect(await ops.journalVerify(w.id)).toMatchObject({ intact: true });
  expect((await ops.journalQuery(w.id, { type: "subject.erased", limit: 1 }))[0].summary).not.toContain("Max");
  await expect(ops.subjectErase(human, max.key)).rejects.toThrow(/already erased/);

  // A mention elsewhere is the human's to shred, one entry at a time.
  await expect(ops.entryShred(bot, Number(noted!.id))).rejects.toThrow(/human/);
  await ops.entryShred(human, Number(noted!.id));
  await expect(ops.entryShred(human, Number(noted!.id))).rejects.toThrow(/no text/);

  // Ola has an order that must be kept: she is restricted, hidden, not changed, and erased once the period ends.
  const ola = await ops.contactSave(human, { name: "Ola Nordmann", add: [{ kind: "email", value: "ola@nord.no" }] });
  await ops.recordUpsert(bot, "order", "A-9", { source: "shop", status: "open", customer: { name: "Ola Nordmann", email: "ola@nord.no" }, lines: [{ sku: "X", quantity: 1 }] });
  const restricted = await ops.subjectErase(human, ola.key);
  expect(restricted).toMatchObject({ erased: false });
  expect(restricted.restrictedUntil).toMatch(/^\d{4}-12-31$/);
  expect((await ops.contactList(w.id)).contacts.some((c) => c.key === ola.key)).toBe(false);
  expect(await ops.contactCounts(w.id)).toMatchObject({ restricted: 1 });
  expect(await callAs("contact_get", { key: ola.key })).toMatchObject({ restrictedUntil: restricted.restrictedUntil });
  await expect(ops.contactSave(human, { key: ola.key, note: "x" })).rejects.toThrow(/restricted/);
  // The tick extends a restriction whose records are still kept, and erases once none is.
  await db.update(schema.contacts).set({ restrictedUntil: "2000-01-01" }).where(and(eq(schema.contacts.workspaceId, w.id), eq(schema.contacts.key, ola.key)));
  await ops.restrictionsDue();
  expect((await ops.contactGet(w.id, ola.key))?.restrictedUntil).toBe(restricted.restrictedUntil);
  await db.update(schema.contacts).set({ restrictedUntil: "2000-01-01" }).where(and(eq(schema.contacts.workspaceId, w.id), eq(schema.contacts.key, ola.key)));
  await db.update(schema.contracts).set({ retention: null }).where(and(eq(schema.contracts.workspaceId, w.id), eq(schema.contracts.name, "order")));
  expect((await ops.restrictionsDue()).erased).toBeGreaterThanOrEqual(1);
  expect((await ops.contactGet(w.id, ola.key))?.erasedAt).toBeTruthy();

  // An organisation has no right to erasure.
  const org = await ops.contactSave(human, { kind: "organization", name: "Power AG" });
  await expect(ops.subjectPlan(w.id, org.key)).rejects.toThrow(/organisation/);
  expect(await ops.journalVerify(w.id)).toMatchObject({ intact: true });
  await close();
});
test("Sent mail: every mail that leaves the co-founder's mailbox comes into the journal by itself, with who sent it", async () => {
  const w = await ops.ensureWorkspace({ id: "u-sent", email: "sent@b.c" }, "en");
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const tick = { workspaceId: w.id, actor: "source:mailbox", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const db = await getDb();
  const now = Date.now();
  const ago = (ms: number) => new Date(now - ms);
  const hours = 3600_000;
  await db.insert(schema.mailboxes).values({ workspaceId: w.id, provider: "google", email: "hello@shop.de", refreshTokenEnc: "x", connectedBy: "human:Test", sends: true, createdAt: ago(10 * 86400_000) });
  // As the archive stores them: a sent mail of this mailbox since it was connected waits for its entry; the rest does not.
  const msg = (providerId: string, to: string, date: Date, more: { direction?: "in" | "out"; filed?: boolean; archived?: Date } = {}) => ({ workspaceId: w.id, account: "hello@shop.de", providerId, threadId: `t-${providerId}`, direction: more.direction ?? ("out" as const), from: "hello@shop.de", to, subject: `Mail ${providerId}`, text: `The whole text of ${providerId}.`, date, size: 1, sha256: `s-${providerId}`, storageKey: `k-${providerId}`, attachmentsState: "none" as const, archivedAt: more.archived ?? date, sentFiledAt: more.filed ? date : null });
  const rows = await db.insert(schema.mailMessages).values([
    msg("o1", "Anna <anna@press.de>", ago(2 * hours)),
    msg("o2", "ben@blog.de", ago(3 * hours)),
    msg("o3", "cara@club.de", ago(30_000), { archived: ago(30_000) }),
    msg("o5", "dora@old.de", ago(20 * 86400_000), { filed: true }),
    msg("i1", "hello@shop.de", ago(2 * hours), { direction: "in", filed: true }),
  ]).returning({ id: schema.mailMessages.id, providerId: schema.mailMessages.providerId });
  const idOf = (p: string) => rows.find((r) => r.providerId === p)!.id;
  // o2 went out through mail_send: its entry is there already.
  await ops.journalWrite(bot, "action", "Email sent", undefined, { type: "email.sent", refs: [{ kind: "email", key: "ben@blog.de" }, { kind: "mail", key: "o2" }] });

  expect(await ops.mailSentDue()).toContainEqual({ workspaceId: w.id, account: "hello@shop.de" });
  // o3 only just went out: mail_send gets the moment to write its own entry first.
  const pending = await ops.mailSentPending(w.id, "hello@shop.de");
  expect(pending.map((p) => p.id).sort()).toEqual([idOf("o1"), idOf("o2")].sort());
  expect(await ops.mailSentFile(tick, "hello@shop.de", pending.map((p) => ({ messageId: p.id, mailer: p.id === idOf("o1") ? "Apple Mail (2.3445.104)" : null })))).toEqual({ filed: 1, known: 1 });
  expect(await ops.mailSentPending(w.id, "hello@shop.de")).toEqual([]);
  expect(await ops.mailSentFile(tick, "hello@shop.de", [{ messageId: idOf("o1") }])).toEqual({ filed: 0, known: 0 });

  // One entry for o1: to whom, subject, when, the whole text; the summary names nobody.
  const [left] = await ops.journalQuery(w.id, { type: "email.left" });
  expect(left.summary).toBe(messages("en").mailLeft());
  expect(left.details).toMatchObject({ mail: "o1", messageId: idOf("o1"), to: "Anna <anna@press.de>", subject: "Mail o1", body: "The whole text of o1.", sentAt: ago(2 * hours).toISOString() });
  expect(await ops.journalQuery(w.id, { type: "email.left", refs: [{ kind: "email", key: "anna@press.de" }] })).toHaveLength(1);
  expect(ops.mailerName("Apple Mail (2.3445.104)")).toBe("Apple Mail");
  expect(ops.mailerName("Microsoft Outlook 16.0")).toBe("Microsoft Outlook");

  // Who sent it, read off the journal: an AI by its entry, else unknown with the program the mail names.
  const by = await ops.mailSentBy(w.id, ["o1", "o2", "o9"]);
  expect(by.get("o1")).toEqual({ by: "unknown", mailer: "Apple Mail" });
  expect(by.get("o2")).toEqual({ by: "ai", name: "Test" });
  expect(by.get("o9")).toEqual({ by: "unknown", mailer: null });

  // The desk's line: what the recipient is only where the address book says so.
  let out = await ops.mailsOut(w.id, ago(7 * 86400_000));
  expect(out).toEqual([expect.objectContaining({ id: idOf("o1"), mail: "o1", to: "Anna", subject: "Mail o1", relation: null, sender: { by: "unknown", mailer: "Apple Mail" } })]);
  await ops.contactSave(human, { name: "Anna Press", relations: ["partner"], add: [{ kind: "email", value: "anna@press.de" }] });
  out = await ops.mailsOut(w.id, ago(7 * 86400_000));
  expect(out[0].relation).toBe("partner");
  expect((await ops.workDay(w.id)).totals.mailsOut).toBeGreaterThanOrEqual(1);

  // "That was me": the founder alone, only on sent mail nobody is known to have sent.
  await expect(ops.mailSentByFounder(bot, ["o1"])).rejects.toThrow(/Only the founder/);
  await expect(ops.mailSentByFounder(human, [])).rejects.toThrow(messages("en").mailSentByFounderNone);
  await expect(ops.mailSentByFounder(human, ["i1"])).rejects.toThrow(/Only mail sent/);
  await expect(ops.mailSentByFounder(human, ["o2"])).rejects.toThrow(messages("en").mailSentByFounderKnown);
  expect(await ops.mailSentByFounder(human, ["o1"])).toEqual({ marked: 1 });
  expect((await ops.mailSentBy(w.id, ["o1"])).get("o1")).toEqual({ by: "you" });

  // An AI that sent mail through its own connector is shown it when it reports, and names it: then the mail is its.
  await db.insert(schema.mailMessages).values([msg("o6", "eva@camp.de", ago(hours), { archived: ago(hours) })]);
  const sixth = (await ops.mailSentPending(w.id, "hello@shop.de")).map((p) => ({ messageId: p.id }));
  expect(await ops.mailSentFile(tick, "hello@shop.de", sixth)).toMatchObject({ filed: 1 });
  const told = await ops.workReport(bot, { agent: "Test", done: "Wrote to the campsites on the list." });
  expect(told.mailsUnclaimed?.map((m) => m.id)).toEqual(["o6"]);
  expect(told.mailsUnclaimedDo).toBe(ops.MAILS_UNCLAIMED_DO);
  const claimed = await ops.workReport(bot, { agent: "Test", done: "Named the mails I sent to the campsites.", mailsSent: ["o6", "not-in-the-archive"] });
  expect(claimed.mailsSent).toEqual(["o6"]);
  expect(claimed.mailsUnclaimed).toBeUndefined();
  expect(claimed.notes?.join(" ")).toMatch(/not-in-the-archive/);
  expect((await ops.mailSentBy(w.id, ["o6"])).get("o6")).toEqual({ by: "ai", name: "Test" });
  expect((await ops.workReport(bot, { agent: "Test", done: "Something else entirely." })).mailsUnclaimed).toBeUndefined();

  // A rule that guards a recipient counts the mail sent by hand too; a rule on the AIs' pace does not.
  const perAddress = await ops.ruleSave(human, { kind: "value", title: "One mail a week per address", value: 1, check: { count: true, type: "email.sent", per: "email", days: 7, effect: "reject" } });
  await ops.ruleArm(human, perAddress.key, true);
  await expect(ops.mailSend(bot, { to: "anna@press.de", subject: "Again", body: "…" })).rejects.toThrow("One mail a week per address");
  await ops.ruleArm(human, perAddress.key, false);
  const pace = await ops.ruleSave(human, { kind: "value", title: "Two mails a day in all", value: 2, check: { count: true, type: "email.sent", per: "*", days: 1, effect: "reject" } });
  await ops.ruleArm(human, pace.key, true);
  await expect(ops.mailSend(bot, { to: "new@x.de", subject: "Hi", body: "…" })).rejects.not.toThrow("Two mails a day in all"); // one email.sent so far; fails later, for want of a real mailbox

  // Nothing is asked of anyone: no briefing duty and no card.
  expect(((await ops.briefing(w.id)) as unknown as { sentUnreported?: unknown }).sentUnreported).toBeUndefined();
});
test("Mail distribution: a member with no AI of its own has its mail read by the co-founder's AI, which carries its work", async () => {
  const w = await ops.ensureWorkspace({ id: "u-post-along", email: "along@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const intake = { workspaceId: w.id, actor: "source:mailbox", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const { putObject } = await import("@/lib/storage");
  const db = await getDb();
  const { and, eq } = await import("drizzle-orm");
  const [box] = await db.insert(schema.mailboxes).values({ workspaceId: w.id, provider: "google", email: "hello@tours.com", refreshTokenEnc: "x", connectedBy: "human:Test", sends: true, createdAt: new Date(Date.now() - 86400_000) }).returning();
  // "tours" works through the platform with no access of its own: the co-founder's AI does its work. "books" has its own.
  await ops.roleSave(human, { key: "tours", name: "Tours", skillKeys: [] });
  await ops.roleSave(human, { key: "books", name: "Bookkeeping", skillKeys: [] });
  await ops.roleSave(human, { key: "byhand", name: "By hand", skillKeys: [], way: "by_hand" });
  const co = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const books = (await ops.resolveAgentToken(await ops.roleCreateAccess(human, "books")))!;
  const { nudgeWire } = await import("../nudge");
  const posts: { url: string; event: string; count?: number }[] = [];
  const real = nudgeWire.post;
  nudgeWire.post = async (url, _headers, body) => (posts.push({ url, ...(body as { event: string; count?: number }) }), { status: 202, json: {} });
  try {
    await ops.agentNudgeSet(human, co.accessId!, "https://hooks.example.com/co");
    await ops.mailRouteSave(human, { from: "campsite.com", roleKey: "tours" });
    await ops.mailRouteSave(human, { from: "supplier.com", roleKey: "books" });
    await ops.mailRouteSave(human, { from: "manual.com", roleKey: "byhand" });
    const eml = (from: string, subject: string) => new TextEncoder().encode(`From: ${from}\r\nTo: hello@tours.com\r\nSubject: ${subject}\r\nDate: ${new Date().toUTCString()}\r\nContent-Type: text/plain\r\n\r\nHello`);
    const mailOf = async (id: string, from: string, subject: string): Promise<ops.MailStored> => {
      await putObject(ops.mailStorageKey(w.id, `s-${id}`), eml(from, subject), "message/rfc822");
      return { queueId: 0, providerId: id, threadId: `t-${id}`, labels: ["INBOX"], direction: "in", date: new Date(), sha256: `s-${id}`, size: 10, messageId: null, from, to: "hello@tours.com", cc: "", subject, text: "Hello", bulk: false, addresses: [from, "hello@tours.com"], attachments: [] };
    };
    await ops.mailArchiveBatch(intake, "hello@tours.com", box.id, [await mailOf("a1", "desk@campsite.com", "Pitch"), await mailOf("a2", "bill@supplier.com", "Invoice"), await mailOf("a3", "x@manual.com", "Note")], []);
    // The co-founder's AI is knocked about the mail of the member it carries, and finds it as new mail.
    expect(posts.filter((p) => p.url.endsWith("/co") && p.event === "mail.new").length).toBeGreaterThan(0);
    const newMail = async (roleKey?: string) => (((await ops.briefing(w.id, roleKey)) as unknown as { newMail?: { id: string }[] }).newMail ?? []).map((m) => m.id);
    // Not the mail of a member with its own AI, nor of one that works by hand.
    expect(await newMail()).toEqual(["a1"]);
    expect((await ops.wakeCheck(co)).waiting?.newMail).toBe(1);
    // Read by the co-founder's AI, it is read: off its new mail and off the member's post.
    await ops.mailRead(co, "a1");
    const [a1] = await db.select().from(schema.mailMessages).where(and(eq(schema.mailMessages.workspaceId, w.id), eq(schema.mailMessages.providerId, "a1")));
    expect(a1.readAt).toBeInstanceOf(Date);
    expect(await newMail()).toEqual([]);
    expect((await ops.mailPost(w.id, "tours"))[0]).toMatchObject({ id: "a1", read: true });
    // A member with its own AI keeps its mail: the co-founder reading it leaves it new for that AI.
    await ops.mailRead(co, "a2");
    expect(await newMail("books")).toEqual(["a2"]);
    await ops.mailRead(books, "a2");
    expect(await newMail("books")).toEqual([]);
    // Once "tours" gets an AI of its own, its mail is that AI's.
    await ops.roleCreateAccess(human, "tours");
    await ops.mailArchiveBatch(intake, "hello@tours.com", box.id, [await mailOf("a4", "desk@campsite.com", "Pitch 2")], []);
    expect(await newMail()).toEqual([]);
    expect(await newMail("tours")).toEqual(["a4"]);
  } finally {
    nudgeWire.post = real;
  }
});
test("Mail distribution: routes, the thread and the co-founder hand new mail to the member whose work it is; unread, it is knocked about and given back", async () => {
  const w = await ops.ensureWorkspace({ id: "u-post", email: "post@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const intake = { workspaceId: w.id, actor: "source:mailbox", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const db = await getDb();
  const { and, eq, inArray } = await import("drizzle-orm");
  const [box] = await db.insert(schema.mailboxes).values({ workspaceId: w.id, provider: "google", email: "hello@shop.com", refreshTokenEnc: "x", connectedBy: "human:Test", sends: true, createdAt: new Date(Date.now() - 86400_000) }).returning();
  await ops.roleSave(human, { key: "books", name: "Bookkeeping", skillKeys: [] });
  await ops.roleSave(human, { key: "recruit", name: "Recruiting", skillKeys: [] });
  const co = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok")))!;
  const books = (await ops.resolveAgentToken(await ops.roleCreateAccess(human, "books")))!;
  const recruit = (await ops.resolveAgentToken(await ops.roleCreateAccess(human, "recruit")))!;
  const { nudgeWire } = await import("../nudge");
  const posts: { url: string; event: string; count?: number }[] = [];
  const real = nudgeWire.post;
  nudgeWire.post = async (url, _headers, body) => (posts.push({ url, ...(body as { event: string; count?: number }) }), { status: 202, json: {} });
  try {
    await ops.agentNudgeSet(human, books.accessId!, "https://hooks.example.com/books");
    await ops.agentNudgeSet(human, co.accessId!, "https://hooks.example.com/co");

    // Only the founder sets a route, with at least one condition and a member that exists.
    await expect(ops.mailRouteSave(co, { from: "supplier.com", roleKey: "books" })).rejects.toThrow(/Only the founder/);
    await expect(ops.mailRouteSave(human, { roleKey: "books" })).rejects.toThrow(/at least one condition/);
    await expect(ops.mailRouteSave(human, { from: "supplier.com", roleKey: "nobody" })).rejects.toThrow(/no team member/);
    await expect(ops.mailRouteSave(human, { from: "not a domain", roleKey: "books" })).rejects.toThrow(/address .* or a domain/);
    const invoices = await ops.mailRouteSave(human, { from: "@Supplier.com", roleKey: "books" });
    expect(invoices).toMatchObject({ from: "supplier.com", roleKey: "books", active: true });
    expect(ops.mailRouteMatches(invoices, { from: "Billing <billing@eu.supplier.com>", to: "", cc: "", subject: "", attachments: 0 })).toBe(true);
    expect(ops.mailRouteMatches(invoices, { from: "x@notsupplier.com", to: "", cc: "", subject: "", attachments: 0 })).toBe(false);

    const mailOf = (id: string, from: string, subject: string, thread: string, more: Partial<ops.MailStored> = {}): ops.MailStored => ({ queueId: 0, providerId: id, threadId: thread, labels: ["INBOX"], direction: "in", date: new Date(), sha256: `s-${id}`, size: 10, messageId: null, from, to: "hello@shop.com", cc: "", subject, text: "…", bulk: false, addresses: [(/<([^>]+)>/.exec(from)?.[1] ?? from).toLowerCase(), "hello@shop.com"], attachments: [], ...more });
    await ops.mailArchiveBatch(intake, "hello@shop.com", box.id, [
      mailOf("m1", "Billing <billing@supplier.com>", "Invoice 12", "t1"),
      mailOf("m2", "Anna <anna@gmail.com>", "Application", "t2"),
      mailOf("m4", "news@supplier.com", "Our newsletter", "t4", { bulk: true }),
    ], []);
    // The route took the invoice; the application stays with the co-founder; a newsletter is nobody's.
    const [routed] = await ops.journalQuery(w.id, { type: "mail.routed", limit: 1 });
    expect(routed.details).toMatchObject({ mails: [{ mail: "m1", role: "books", by: `route:${invoices.id}` }] });
    expect(posts.filter((p) => p.url.endsWith("/books"))).toEqual([expect.objectContaining({ event: "mail.new", count: 1 })]);
    expect(posts.filter((p) => p.url.endsWith("/co"))).toEqual([expect.objectContaining({ event: "mail.new", count: 1 })]);
    const newMail = async (roleKey?: string) => (((await ops.briefing(w.id, roleKey)) as unknown as { newMail?: { id: string }[] }).newMail ?? []).map((m) => m.id);
    expect(await newMail("books")).toEqual(["m1"]);
    expect(await newMail()).toEqual(["m2"]);
    expect(((await ops.briefing(w.id)) as unknown as { mailWithTeam?: unknown }).mailWithTeam).toEqual([{ member: "books", count: 1, late: 0, since: expect.any(Date) }]);
    expect((await ops.wakeCheck(books)).waiting?.newMail).toBe(1);
    expect((await ops.mailPost(w.id, "books"))[0]).toMatchObject({ id: "m1", read: false, by: "route", route: { id: invoices.id } });
    expect((await ops.teamOffice(w.id)).members.find((m) => m.key === "books")?.mail).toEqual({ count: 1, late: 0 });

    // What no route takes, the co-founder hands on; a member only what was given to it.
    await expect(ops.mailAssign(books, "m2", "books")).rejects.toThrow(/only mail that was given to you/);
    await expect(ops.mailAssign(co, "m2", "nobody")).rejects.toThrow(/no team member/);
    expect(await ops.mailAssign(co, "m2", "recruit")).toEqual({ mail: "m2", to: "recruit" });
    expect(await newMail("recruit")).toEqual(["m2"]);
    expect((await ops.wakeCheck(recruit)).waiting?.newMail).toBe(1);
    expect(await newMail()).toEqual([]);
    const [assigned] = await ops.journalQuery(w.id, { type: "mail.assigned", limit: 1 });
    expect(assigned.details).toMatchObject({ mail: "m2", to: "recruit", before: { role: null } });
    // The archive is searched by whom mail was given to, and by whether its assignee read it.
    expect((await ops.mailArchiveSearch(w.id, { assigned: "recruit" })).messages.map((m) => m.id)).toEqual(["m2"]);
    expect((await ops.mailArchiveSearch(w.id, { assigned: "books", unread: true })).messages.map((m) => m.id)).toEqual(["m1"]);

    // An answer goes to whoever has the conversation, before any route.
    await ops.mailArchiveBatch(intake, "hello@shop.com", box.id, [mailOf("m3", "Anna <anna@gmail.com>", "Re: Application", "t2")], []);
    expect(await newMail("recruit")).toEqual(["m2", "m3"]);
    const [m3] = await db.select().from(schema.mailMessages).where(and(eq(schema.mailMessages.workspaceId, w.id), eq(schema.mailMessages.providerId, "m3")));
    expect(m3).toMatchObject({ assignedRole: "recruit", assignedBy: "thread" });

    // Unread for hours: knocked about once more, then given back to the co-founder and counted.
    await db.update(schema.mailMessages).set({ readAt: new Date() }).where(and(eq(schema.mailMessages.workspaceId, w.id), eq(schema.mailMessages.providerId, "m1")));
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);
    await db.update(schema.mailMessages).set({ assignedAt: hoursAgo(5) }).where(and(eq(schema.mailMessages.workspaceId, w.id), inArray(schema.mailMessages.providerId, ["m2", "m3"])));
    expect(await ops.mailAssignedDue()).toContain(w.id);
    expect(await ops.mailAssignedFollowUp(w.id)).toEqual({ reminded: 2, returned: 0 });
    expect(await ops.mailAssignedFollowUp(w.id)).toEqual({ reminded: 0, returned: 0 });
    await db.update(schema.mailMessages).set({ assignedAt: hoursAgo(25) }).where(and(eq(schema.mailMessages.workspaceId, w.id), eq(schema.mailMessages.providerId, "m3")));
    expect(await ops.mailAssignedFollowUp(w.id)).toEqual({ reminded: 0, returned: 1 });
    expect(await newMail()).toEqual(["m3"]);
    expect((await ops.experience(w.id)).mailReturned).toEqual([{ member: "recruit", mails: 1 }]);

    // The co-founder proposes a route; the founder's yes sets it, at the end of the order, and it can be moved up.
    const trial = await ops.mailRouteTrial(co, { subject: "application", roleKey: "recruit" });
    expect(trial).toMatchObject({ matched: 2, examples: [expect.objectContaining({ subject: "Re: Application" }), expect.objectContaining({ subject: "Application" })] });
    const item = await ops.mailRoutePropose(co, { subject: "Application", roleKey: "recruit" }, "Applications are Recruiting's work.");
    expect(item.body).toContain("2 mails");
    await ops.itemResolve(human, item.id, "done", "");
    const routes = await ops.mailRouteList(w.id);
    expect(routes.map((r) => r.roleKey)).toEqual(["books", "recruit"]);
    expect((await ops.mailRouteMove(human, routes[1].id, -1)).map((r) => r.roleKey)).toEqual(["recruit", "books"]);
    const { client } = await mcpClient(co);
    const listed = (await client.callTool({ name: "mail_route_list", arguments: {} })) as { content: { text: string }[] };
    expect(JSON.parse(listed.content[0].text)).toHaveLength(2);
    // Where mail goes is the company's decision: it is in a backup.
    expect((await ops.exportWorkspace(human)).tables.mailRoutes).toHaveLength(2);
    await ops.mailRouteRemove(human, routes[0].id);
    expect(await ops.mailRouteList(w.id)).toHaveLength(1);

    // A route by what the sender is in the address book: found by the address, else by the organisation's domain
    // (a person's organisation counts too), never by a shared mail service's domain.
    await expect(ops.mailRouteSave(human, { relation: "friend", roleKey: "books" })).rejects.toThrow(/relation is one of/);
    const supplierOrg = await ops.contactSave(human, { kind: "organization", name: "Bean Supply", relations: ["supplier"], add: [{ kind: "domain", value: "beans.example" }] });
    await ops.contactSave(human, { name: "Kim Buyer", relations: ["customer"], add: [{ kind: "email", value: "kim@gmail.com" }] });
    await ops.contactSave(human, { name: "Lee Seller", orgKey: supplierOrg.key, relations: ["partner"], add: [{ kind: "email", value: "lee@beans-mail.example" }] });
    const rel = await ops.mailSenderRelations(w.id, ["Joe <Joe@beans.example>", "kim@gmail.com", "Lee <lee@beans-mail.example>", "x@gmail.com"]);
    expect(Object.fromEntries(rel)).toEqual({ "joe@beans.example": ["supplier"], "kim@gmail.com": ["customer"], "lee@beans-mail.example": ["partner", "supplier"] });
    const suppliers = await ops.mailRouteSave(human, { relation: "supplier", roleKey: "books" });
    expect(suppliers).toMatchObject({ relation: "supplier", from: "", roleKey: "books" });
    expect(ops.mailRouteMatches(suppliers, { from: "joe@beans.example", to: "", cc: "", subject: "", attachments: 0 })).toBe(false);
    expect(ops.mailRouteMatches(suppliers, { from: "joe@beans.example", to: "", cc: "", subject: "", attachments: 0, relations: ["supplier"] })).toBe(true);
    await ops.mailArchiveBatch(intake, "hello@shop.com", box.id, [mailOf("m5", "Joe <joe@beans.example>", "Delivery note", "t5"), mailOf("m6", "Kim <kim@gmail.com>", "Question", "t6")], []);
    const [byRelation] = await ops.journalQuery(w.id, { type: "mail.routed", limit: 1 });
    expect(byRelation.details).toMatchObject({ mails: [{ mail: "m5", role: "books", by: `route:${suppliers.id}` }] });
    expect((await ops.mailRouteTrial(co, { relation: "supplier", roleKey: "books" })).matched).toBe(1);
    expect((await ops.mailRouteTrials(w.id)).get(suppliers.id)?.matched).toBe(1);
  } finally {
    nudgeWire.post = real;
  }
});

test("Contacts from mail: who the company writes with both ways comes in by itself, a no is for good, the human chooses, a company from before is told first", async () => {
  const w = await ops.ensureWorkspace({ id: "u-frommail", email: "boss@shop.de" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const system = { workspaceId: w.id, actor: "system", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  await db.insert(schema.mailboxes).values({ workspaceId: w.id, provider: "google", email: "me@shop.de", refreshTokenEnc: "x", connectedBy: "human:Test" });
  let n = 0;
  const mail = async (direction: "in" | "out", from: string, to: string, more: { cc?: string; bulk?: boolean; days?: number } = {}) => {
    const id = `f${++n}`;
    const [row] = await db.insert(schema.mailMessages).values({ workspaceId: w.id, account: "me@shop.de", providerId: id, threadId: id, direction, from, to, cc: more.cc ?? "", subject: "Hi", text: "…", date: new Date(Date.now() - (more.days ?? 1) * 86400_000), size: 1, sha256: "s", storageKey: `k-${id}`, attachmentsState: "none", bulk: more.bulk ?? false }).returning({ id: schema.mailMessages.id });
    const keys = [...new Set(`${from}, ${to}, ${more.cc ?? ""}`.toLowerCase().match(/[^\s<>,]+@[^\s<>,]+/g) ?? [])].filter((a) => a !== "me@shop.de");
    await db.insert(schema.mailRefs).values(keys.map((key) => ({ workspaceId: w.id, kind: "email", key, messageId: row.id })));
  };
  const both = async (who: string) => { await mail("in", who, "me@shop.de"); await mail("out", "me@shop.de", who); };
  await both("Berger, Anna <anna@nord.de>");
  await mail("out", "me@shop.de", "first@nord.de, bare@nord.de"); await mail("in", "bare@nord.de", "me@shop.de");
  await mail("in", "Cold Caller <cold@pitch.de>", "me@shop.de"); await mail("in", "cold@pitch.de", "me@shop.de");
  await mail("in", "Copy <copy@nord.de>", "me@shop.de"); await mail("out", "me@shop.de", "anna@nord.de", { cc: "Copy <copy@nord.de>" });
  await mail("in", "News <news@list.de>", "me@shop.de", { bulk: true }); await mail("out", "me@shop.de", "news@list.de");
  await mail("in", "Old <old@nord.de>", "me@shop.de", { days: 200 }); await mail("out", "me@shop.de", "old@nord.de");
  await both("Shop <no-reply@shop.com>"); await both("Rechnung <rechnung@nord.de>"); await both("Boss <boss@shop.de>");

  // A company from before is told first: nothing is taken over until the day, or until the human says go.
  await db.update(schema.workspaces).set({ contactsMailFrom: new Date(Date.now() + 86400_000) }).where(eq(schema.workspaces.id, w.id));
  expect(await ops.contactMailNotice(w.id)).toMatchObject({ begun: false });
  expect((await ops.contactsFromMailRun(system)).made).toBe(0);
  await expect(ops.contactMailSet(bot, "auto")).rejects.toThrow(/Only the human/);
  await expect(ops.contactMailSet(human, "always")).rejects.toThrow(/mode is one of/);
  await ops.contactMailSet(human, "auto");
  expect(await ops.contactMailNotice(w.id)).toBeNull();
  expect((await ops.journalQuery(w.id, { type: "contacts.mail_set", limit: 1 }))[0].details).toMatchObject({ mode: "auto", before: { mode: "auto" } });

  // Both ways only: not who only writes, was only in copy, is a newsletter, is long ago, a machine, a function or the founder.
  expect((await ops.contactsFromMailTick()).made).toBe(2);
  const recent = await ops.contactsFromMailRecent(w.id);
  expect(recent.map((r) => [r.name, r.email]).sort()).toEqual([["Berger, Anna", "anna@nord.de"], ["bare@nord.de", "bare@nord.de"]]);
  expect((await ops.journalQuery(w.id, { type: "contacts.taken_from_mail", limit: 5 }))).toMatchObject([{ actor: "system", summary: messages("en").contactsFromMail(2), details: { count: 2 } }]);
  expect((await ops.contactsFromMailRun(system)).made).toBe(0);
  const offered = async () => (await ops.contactSuggestions(w.id)).unknown.map((u) => u.email);
  expect(await offered()).toEqual(expect.arrayContaining(["cold@pitch.de", "copy@nord.de", "rechnung@nord.de"]));
  expect(await offered()).not.toEqual(expect.arrayContaining(["no-reply@shop.com"]));
  expect(await offered()).not.toContain("boss@shop.de");

  // Undone or not wanted: neither taken over nor suggested again, whatever comes later. By hand it still goes in.
  const anna = recent.find((r) => r.email === "anna@nord.de")!;
  await ops.contactRemove(human, anna.key);
  await expect(ops.contactSuggestionsDismiss(bot, ["cold@pitch.de"])).rejects.toThrow(/Only the founder/);
  await ops.contactSuggestionsDismiss(human, ["Cold@pitch.de"]);
  await both("Berger, Anna <anna@nord.de>"); await mail("out", "me@shop.de", "cold@pitch.de");
  expect((await ops.contactsFromMailRun(system)).made).toBe(0);
  expect(await offered()).not.toContain("anna@nord.de");
  expect(await offered()).not.toContain("cold@pitch.de");
  expect((await ops.contactsFromMailRecent(w.id)).map((r) => r.email)).toEqual(["bare@nord.de"]);
  await ops.contactSave(human, { name: "Anna Berger", add: [{ kind: "email", value: "anna@nord.de" }] });

  // Only suggested, or neither.
  await both("Carl <carl@nord.de>");
  await ops.contactMailSet(human, "suggest");
  expect((await ops.contactsFromMailRun(system)).made).toBe(0);
  expect(await offered()).toContain("carl@nord.de");
  await ops.contactMailSet(human, "off");
  expect(await ops.contactSuggestions(w.id)).toMatchObject({ mode: "off", unknown: [] });
  expect(await ops.stateCheck(w.id)).toMatchObject({ matches: true });
});
