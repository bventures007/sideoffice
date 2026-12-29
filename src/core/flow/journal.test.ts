import { expect, test } from "vitest";
import { mcpClient } from "../mcp";
import * as ops from "../ops";
import "./setup";

test("The journal is sealed: a chain of hashes, a database that refuses changes, and one recorded way to erase an account", async () => {
  const { getDb, schema } = await import("@/db");
  const { eq, sql } = await import("drizzle-orm");
  const db = await getDb();
  const w = await ops.ensureWorkspace({ id: "u-seal", email: "seal@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.setMandate(human, "Run operations.");
  await ops.contractAddTemplates(human, ["order"]);
  await ops.recordUpsert(human, "order", "A-1", { source: "x", status: "open", customer: { name: "E" }, lines: [{ sku: "K", quantity: 1 }], total: 10.5 });
  const sealed = await ops.journalVerify(w.id);
  expect(sealed).toMatchObject({ intact: true, unsealed: 0, brokenAt: null });
  expect(sealed.entries).toBeGreaterThan(2);
  expect(sealed.head).toMatch(/^[0-9a-f]{64}$/);

  // The database itself refuses to change, delete or empty the journal, whoever asks.
  const [victim] = await ops.journalQuery(w.id, { type: "order.saved", limit: 1 });
  await expect(db.update(schema.journal).set({ summary: "nothing happened" }).where(eq(schema.journal.id, victim.id))).rejects.toThrow();
  await expect(db.delete(schema.journal).where(eq(schema.journal.id, victim.id))).rejects.toThrow();
  await expect(db.delete(schema.journalRefs).where(eq(schema.journalRefs.journalId, victim.id))).rejects.toThrow();
  await expect(db.execute(sql`truncate journal`)).rejects.toThrow();
  expect((await ops.journalVerify(w.id)).intact).toBe(true);

  // Someone who gets past the guard is found out: the chain says where it breaks.
  await db.execute(sql`alter table journal disable trigger journal_append_only`);
  await db.update(schema.journal).set({ details: { contract: "order", key: "A-1", data: { total: 99999 } } }).where(eq(schema.journal.id, victim.id));
  await db.execute(sql`alter table journal enable trigger journal_append_only`);
  expect(await ops.journalVerify(w.id)).toMatchObject({ intact: false, brokenAt: victim.id });

  // Entries from before the chain are sealed in order, without changing a word, the next time something is written.
  const old = await ops.ensureWorkspace({ id: "u-old", email: "old@b.c" }, "en");
  await db.execute(sql`alter table journal disable trigger journal_append_only`);
  await db.update(schema.journal).set({ hash: null, prevHash: null }).where(eq(schema.journal.workspaceId, old.id));
  await db.execute(sql`alter table journal enable trigger journal_append_only`);
  // One written the old way, straight into the table with the database's own clock (finer than a millisecond).
  await db.execute(sql`insert into journal (workspace_id, actor, kind, summary, details) values (${old.id}, 'system', 'fact', 'from before the chain', '{"b":2,"a":1}'::jsonb)`);
  expect((await ops.journalVerify(old.id)).unsealed).toBeGreaterThan(1);
  await ops.renameWorkspace({ workspaceId: old.id, actor: "human:Old" }, "Old shop");
  expect(await ops.journalVerify(old.id)).toMatchObject({ intact: true, unsealed: 0 });

  // Erasing an account is the one exception, and it leaves its own record outside the workspace, without the person's name.
  const before = await ops.journalVerify(old.id);
  await ops.deleteWorkspace(old.id, "human:Old");
  expect((await ops.journalVerify(old.id)).entries).toBe(0);
  const [erased] = await db.select().from(schema.erasures).where(eq(schema.erasures.workspaceId, old.id));
  expect(erased).toMatchObject({ actor: "system", entries: before.entries, lastHash: before.head });
});
test("Why: a reason and the approval behind a change are kept with it, and earlier versions with the new one", async () => {
  const w = await ops.ensureWorkspace({ id: "u-why", email: "why@b.c" }, "de");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "de" as const };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "de" as const };
  const last = async (type: string) => (await ops.journalQuery(w.id, { type, limit: 1 }))[0];

  // A human gives a reason with a change; an agent's tool call carries one beside the call.
  await ops.ruleAddTemplates(human, ["refund_auto_max"]);
  await ops.ruleSave({ ...human, reason: "Zu viele Rückfragen bei Kleinbeträgen." }, { key: "refund_auto_max", kind: "value", title: "Erstattung ohne Freigabe bis", value: 80 });
  expect((await last("rule.saved")).details).toMatchObject({ value: 80, before: { value: 50 }, reason: "Zu viele Rückfragen bei Kleinbeträgen." });
  await ops.withReason("Der Mensch hat es im Chat verlangt.", () => ops.docWrite(bot, { title: "Retouren", body: "30 Tage.", kind: "facts" }));
  const doc = await last("knowledge.created");
  expect(doc.details).toMatchObject({ title: "Retouren", body: "30 Tage.", reason: "Der Mensch hat es im Chat verlangt." });

  // Knowledge and skills keep what they were next to what they are.
  const docId = (doc.details as { docId: string }).docId;
  await ops.docWrite(human, { id: docId, title: "Retouren", body: "14 Tage." });
  expect((await last("knowledge.updated")).details).toMatchObject({ body: "14 Tage.", before: { body: "30 Tage." } });
  await ops.skillSave(human, { key: "c_x", name: "X", summary: "s", body: "1. a" });
  await ops.skillSave(human, { key: "c_x", name: "X", summary: "s", body: "1. b" });
  expect((await last("skill.saved")).details).toMatchObject({ body: "1. b", before: { body: "1. a" } });
  await ops.setMandate(human, "Erste Fassung.");
  await ops.setMandate(human, "Zweite Fassung.");
  expect(await last("brief.set")).toMatchObject({ details: { mandate: "Zweite Fassung.", before: "Erste Fassung." } });
  await ops.setWorkspaceLocale(human, "en");
  expect((await last("workspace.language_set")).details).toMatchObject({ locale: "en", before: "de" });

  // A proposal is in the journal in full, also when it is declined; what follows from a yes points back at it.
  const declined = await ops.rulePropose(bot, { title: "Nie liefern", kind: "behaviour", text: "Nichts wird geliefert.", reason: "Test" });
  expect((await last("rule.proposed")).details).toMatchObject({ itemId: declined.id, proposal: { text: "Nichts wird geliefert." }, reason: "Test" });
  await ops.itemResolve(human, declined.id, "declined", "Unsinn.");
  const proposed = await ops.rulePropose(bot, { key: "refund_auto_max", title: "Erstattung ohne Freigabe bis", kind: "value", value: 120, reason: "9 von 10 lagen darunter." });
  await ops.itemResolve(human, proposed.id, "done", "Einverstanden, aber nur bis Jahresende.");
  const applied = await last("rule.saved");
  expect(applied.details).toMatchObject({ value: 120, because: `item:${proposed.id}`, reason: "Einverstanden, aber nur bis Jahresende." });
  expect(applied.refs).toContainEqual({ kind: "item", key: proposed.id });
  // Following the approval's key gives the whole story in order: proposed, asked, answered, set.
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "item", key: proposed.id }], oldestFirst: true })).map((e) => e.type)).toEqual(["inbox.approval.created", "rule.proposed", "inbox.approval.done", "rule.saved"]);

  // The reasoning from a conversation the platform never saw, filed beside what it explains.
  await expect(ops.reasonRecord(bot, [], "x")).rejects.toThrow("what the reason is about");
  await ops.reasonRecord(bot, [{ kind: "rule", key: "refund_auto_max" }], "Der Gründer will Kleinbeträge nicht mehr sehen.", "Arvid: Alles unter 120 kannst du selbst machen.");
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "rule", key: "refund_auto_max" }], type: "reason.recorded" }))[0].details).toMatchObject({ conversation: "Arvid: Alles unter 120 kannst du selbst machen." });
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("No write without a journal entry: every function that changes the database records it, or is listed with the reason why not", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  // The business layer is src/core/ops/<area>.ts; ops.ts only gathers what they export.
  const source = readdirSync("src/core/ops").filter((f) => f.endsWith(".ts")).sort().map((f) => readFileSync(`src/core/ops/${f}`, "utf8")).join("\n");
  // Functions that write without journalling themselves, each with where the entry comes from instead.
  const exempt: Record<string, string> = {
    loginSetup: "makes the one account of a self-hosted server from its settings; belongs to no workspace",
    loginAccept: "a person sets their own password; belongs to no workspace, and opening their paused companies again is in each journal",
    loginPhone: "signs a phone in to a self-hosted server; belongs to no workspace, as a session does",
    loginPhoneUser: "notes when a phone was last there; not a change anyone made",
    loginPhoneEnd: "ends a phone's sign-in; belongs to no workspace, as a session does",
    loginCheck: "counts tries to sign in, for the brake; belongs to no workspace, and not a change anyone made",
    aheadErase: "empties the hints about an erased person inside subjectErase, whose entry stands for it",
    advisorSpend: "adds to the day's usage inside advisorStep and aheadStore, whose entries carry the cost",
    resolveAgentToken: "notes when an access was last used; not a change anyone made",
    agentAt: "notes which tool an access called last; not a change anyone made",
    itemsDelivered: "notes when a desk item was handed to the AI it is for (the read tick); not a change anyone made, and the items are journalled where they are made and closed",
    userSeen: "notes when a person was last here; not a change anyone made",
    productEvent: "notes for the operator that an account reached a step; not a change anyone made, and what led to it is journalled where it happens",
    funnelEvent: "counts for the operator what happened to an account; not a change anyone made, and what led to it is journalled where it happens",
    sealEarlier: "seals journal entries; it is the journal",
    journalWrite: "it is the journal",
    refToken: "keeps the token that stands for an identifier in the journal's index, written by journalWrite as part of the entry",
    subjectKey: "makes a person's data key when journalWrite first seals something of theirs; part of the entry",
    sealMarks: "seals an entry's personal data and free text inside journalWrite; part of the entry",
    refForget: "takes an identifier out of the journal's lookup; called by the erasure, which journals it",
    deleteWorkspace: "erases the journal itself; recorded in erasures",
    playgroundRemove: "erases a demo company through deleteWorkspace, which records it, and the made-up owner it belonged to",
    indexRecord: "a derived index, written by recordUpsert, recordRemove and stateRebuild, which journal",
    recordsByRef: "reads",
    sourceCreate: "journalled by finishSource",
    emailInbound: "journalled by rawIngest and fileStore",
    mailRead: "journalled by rawIngest",
    translateRaw: "journals the failure; the success is journalled by recordUpsert",
    demoMailbox: "a demo company's made-up mailbox, set up by its seed: journalled by mailboxConnected and mailImportBegin in the same action",
    sourceDeliver: "notes on a waiting delivery why it waits; the delivery is journalled by rawReceive and the limit by planGate",
    oauthClientRegister: "an application introducing itself; it belongs to no workspace and may do nothing until a human says yes, which oauthApprove journals",
    issueOAuthTokens: "hands out the tokens of an access; the access is journalled by oauthExchange, and a renewal every hour is not a change anyone made",
    oauthRefresh: "renews the tokens of an access a human approved; not a change anyone made",
    journeyOrder: "numbers the customer journey's steps; journeyStageSave and journeyStageRemove journal the order before and after",
    workerLease: "holds a run for one server while it runs a step; not a change anyone made, and every step is journalled by workerStep",
    workerLeaseRenew: "keeps or lets go of that hold",
    workerSettle: "notes on a run what it cost; called by workerFinish and workerEnd, which journal the run's end, and the credits are journalled by creditSpend",
    mailImportLease: "holds a mailbox's import for one server while a tick works on it; not a change anyone made",
    mailImportMark: "notes where an import stands after a tick (waiting on the provider, a new sign-in needed, storage full); not a change anyone made, and what it took over is journalled by mailArchiveBatch",
    mailImportListed: "lists what the mailbox holds into the queue; a message is journalled when it is archived (mailArchiveBatch)",
    mailLiveQueued: "the same for what arrived since the live cursor",
    supportPersonAdd: "an operator marks someone for support; belongs to no workspace, and the row says who added them",
    supportPersonRemove: "an operator takes someone off support and ends their keys; belongs to no workspace, and the keys say who revoked them",
    coachAdd: "an operator lets someone coach; belongs to no workspace, and the row says who added them",
    coachRemove: "an operator takes someone off the coaches; belongs to no workspace",
    coachContactSet: "an operator sets where founders get a coach; belongs to no workspace, and the row says who set it",
    coachJoin: "erases an empty account first (deleteWorkspace), then coachTakeOver, an action, journals the taking over",
    coachClientRemove: "erases a company nobody took over yet, whole, as deleteWorkspace erases an account",
    accountDelete: "erases a person's account through deleteWorkspace, which records it, and then the person's own row; the companies let go are journalled by companiesLetGo",
    companyRemove: "erases a further company of a person through deleteWorkspace, which records it, and the made-up owner it belonged to",
    supportKeyCreate: "a person makes their own key for the debug address; belongs to no workspace, the row is the record, and every read is journalled in the company read",
    supportKeyRevoke: "ends a key; the row keeps who and when",
    supportKeyResolve: "notes when a key was used last; not a change anyone made",
    supportApprove: "a person's yes to the support connector; belongs to no workspace, the key's row is the record",
    supportExchange: "turns that yes into the key once; the row is the record",
    supportTokenRevoke: "the application gives the key back; the row keeps when",
    roomMarkRead: "notes how far a reader has read a room; not a change anyone made, and the lines are journalled by roomPost",
    roomCloseOn: "closes a project's room inside projectClose, which journals the project's end",
    roomMake: "makes the empty room a first line or an invitation goes into, inside roomPost, roomSetWake and invitationCreate, which journal what is done there",
    mailMarkRead: "notes that the co-founder read a message, so the briefing stops naming it; the reading is journalled as the source it makes (rawIngest in mailRead)",
  };
  // Exported functions that change something and are not one transaction with their entries, each with the reason.
  const notAnAction: Record<string, string> = {
    loginSetup: "belongs to no workspace, so no journal to be one transaction with",
    loginAccept: "belongs to no workspace; the link is taken in one statement",
    loginPhone: "belongs to no workspace, like the try it counts",
    loginPhoneUser: "notes when a phone was last there while it reads",
    loginPhoneEnd: "belongs to no workspace",
    loginCheck: "a try has to be counted at once and for good, before the password is looked at",
    journalWrite: "it is the journal, and takes part in the transaction of the action that calls it",
    userSeen: exempt.userSeen,
    aheadErase: "part of subjectErase, an action, and takes part in its transaction",
    resolveAgentToken: exempt.resolveAgentToken,
    agentAt: exempt.agentAt,
    productEvent: "runs after the action it follows from is committed, so it can never undo it",
    funnelEvent: "runs after the action it follows from is committed, so it can never undo it",
    itemsDelivered: exempt.itemsDelivered,
    oauthClientRegister: exempt.oauthClientRegister,
    oauthRefresh: exempt.oauthRefresh,
    deleteWorkspace: "erases a whole account in a transaction of its own",
    backupRestore: "puts a company back in a transaction of its own",
    restrictionsDue: "the tick across workspaces: each person is erased or restricted on by subjectErase, an action of its own",
    contactsFromMailTick: "the tick across workspaces: each company's people are taken over by contactsFromMailRun, an action of its own",
    backupCheck: "only asks; the account it may create is ensureWorkspace's, an action",
    playgroundCreate: "builds a demo company out of actions, each committed with its entries",
    playgroundRemove: "erases through deleteWorkspace",
    accountReset: "erases through deleteWorkspace and starts anew through ensureWorkspace",
    exportWorkspace: "reads a whole company; holding the workspace's journal for that long would stop its work",
    rawReceive: "what comes in is stored by rawIngest, an action, before it is translated, so a failed translation never takes the delivery with it",
    sourceDeliver: "as rawReceive: the delivery is committed first, the object by recordUpsert, an action",
    translateRaw: "the object is saved by recordUpsert, an action; a failure is noted after it rolled back",
    mappingRunWaiting: "translates one delivery after the other, each by itself",
    emailInbound: "stores files in object storage; the delivery and each file are actions of their own",
    mailRead: "reads from the mail provider; the source it makes is rawIngest, an action",
    mailAttachmentSave: "reads from the mail provider; the file is stored by fileStore",
    mailSend: "the mail leaves through the provider before it can be journalled; the entry follows at once",
    mailboxConnect: "asks the provider first; the entry follows the stored mailbox",
    mailboxDisconnect: "withdraws the access at the provider",
    mailboxReconnect: "asks the provider first; the import resuming and its entry are mailboxReconnected, an action",
    fileStore: "puts the bytes into storage first; the row and its entry are one action",
    fileSave: "downloads first; storing is fileStore",
    journeyPicture: "waits on the image service first; the file is stored by fileStore, and the credits and the entry are one action",
    journeyPicturesAll: "starts drawing in the background; each picture is journeyPicture",
    workerLease: "a hold on a run, taken outside any action so it is seen by every server at once",
    workerLeaseRenew: "the same hold, renewed or let go",
    mailImportLease: "a hold on an import, taken outside any action so it is seen by every server at once",
    mailImportMark: "notes where an import stands, between the provider's answers; the batches are mailArchiveBatch, an action",
    supportPersonAdd: "belongs to no workspace, so no journal to be one transaction with",
    supportPersonRemove: "belongs to no workspace, so no journal to be one transaction with",
    coachAdd: "belongs to no workspace, so no journal to be one transaction with",
    coachRemove: "belongs to no workspace, so no journal to be one transaction with",
    coachContactSet: "belongs to no workspace, so no journal to be one transaction with",
    coachJoin: "erasing the empty account comes first and is its own (deleteWorkspace); the taking over is coachTakeOver, an action",
    coachClientRemove: "erases a whole company, as deleteWorkspace does",
    accountDelete: "lets go of further companies first (companiesLetGo, an action), then erases a whole account, as deleteWorkspace does",
    companyRemove: "erases a whole company, as deleteWorkspace does",
    supportKeyCreate: "belongs to no workspace, so no journal to be one transaction with",
    supportKeyRevoke: "belongs to no workspace, so no journal to be one transaction with",
    supportKeyResolve: "notes when a key was used last; not a change anyone made",
    supportApprove: "belongs to no workspace, so no journal to be one transaction with",
    supportExchange: "belongs to no workspace, so no journal to be one transaction with",
    supportTokenRevoke: "belongs to no workspace, so no journal to be one transaction with",
    mailImportListed: "lists ids page by page between calls to the provider; nothing is journalled until a message is archived",
    mailLiveQueued: "the same for the live changes",
  };
  const missing = [], notWrapped = [];
  for (const part of source.split(/\n(?=(?:export )?(?:async )?function |(?:export )?const \w+ = act\()/)) {
    const plain = /^(export )?(?:async )?function (\w+)/.exec(part);
    const action = /^(?:export )?const (\w+) = act\(/.exec(part);
    const name = plain?.[2] ?? action?.[1];
    if (!name) continue;
    const writes = /\.(insert|update|delete)\(s\./.test(part);
    if (writes && !part.includes("journalWrite(") && !(name in exempt)) missing.push(name);
    if (plain?.[1] && (writes || part.includes("journalWrite(")) && !(name in notAnAction)) notWrapped.push(name);
  }
  expect(missing).toEqual([]);
  // Every exported function that writes runs as an action: its change and its entry are committed together.
  expect(notWrapped).toEqual([]);
  // Every entry says what happened: no call to journalWrite without a type.
  const calls = source.split("journalWrite(").slice(1).map((c) => c.slice(0, c.indexOf(";\n")));
  expect(calls.filter((c) => !c.includes("type") && !c.includes("stamp") && !c.startsWith("ctx: Ctx")).map((c) => c.slice(0, 60))).toEqual([]);
});
test("Every change is in the journal with what was there before, also what follows by itself", async () => {
  const w = await ops.ensureWorkspace({ id: "u-before", email: "before@b.c" }, "en");
  const human: ops.Ctx = { workspaceId: w.id, actor: "human:Ben", locale: "en" };
  const last = async (type: string, kind: string, key: string) => (await ops.journalQuery(w.id, { type, refs: [{ kind, key }], limit: 1 }))[0]?.details as Record<string, unknown> | undefined;
  // The first version of a starter contract is in the journal, and a change says what it was.
  const first = await ops.contractGet(w.id, "order");
  expect((await last("contract.saved", "contract", "order"))?.schema).toEqual(first.schema);
  await ops.contractUpsert({ ...human, reason: "Orders from the fair are paid on the spot" }, "order", first.schema as object, "Paid orders only.");
  expect(await last("contract.saved", "contract", "order")).toMatchObject({ rules: "Paid orders only.", reason: "Orders from the fair are paid on the spot", before: { rules: first.rules, version: first.version } });
  // A member's name and description, and what they were.
  await ops.roleSave(human, { key: "helper", name: "Helper", description: "Packs", skillKeys: [] });
  await ops.roleSave(human, { key: "helper", name: "Helper", description: "Packs and ships", skillKeys: [] });
  expect(await last("role.saved", "role", "helper")).toMatchObject({ description: "Packs and ships", before: { description: "Packs" } });
  // A source's description and the business model.
  const { id } = await ops.sourceCreate(human, "shop");
  await ops.sourceDescribe(human, id, { label: "Shop", note: "first" });
  await ops.sourceDescribe(human, id, { label: "Shop", note: "second" });
  expect(await last("source.described", "source", "shop")).toMatchObject({ note: "second", before: { note: "first" } });
  await ops.setBusiness(human, { sells: "d2c", ships: "own" });
  await ops.setBusiness(human, { sells: "b2b", ships: "own" });
  expect((await ops.journalQuery(w.id, { type: "business.set", limit: 1 }))[0].details).toMatchObject({ sells: "b2b", before: { sells: "d2c" } });
  // A skill's trigger, and the timetable entry that follows it, each with what it was.
  await ops.skillAddTemplates(human, ["match_payments"]);
  const daily = { kind: "schedule" as const, recurrence: { freq: "daily" as const, time: "09:00" } };
  await ops.skillSetTrigger(human, "match_payments", daily);
  await ops.skillSetTrigger(human, "match_payments", { kind: "manual" });
  expect(await last("skill.trigger_set", "skill", "match_payments")).toMatchObject({ trigger: { kind: "manual" }, before: daily });
  expect(await last("schedule.saved", "skill", "match_payments")).toMatchObject({ managed: true, recurrence: daily.recurrence });
  expect(await last("schedule.paused", "skill", "match_payments")).toMatchObject({ managed: true });
  // Saving what is already there writes nothing for the entry that follows.
  const before = (await ops.journalQuery(w.id, { type: "schedule.*", refs: [{ kind: "skill", key: "match_payments" }] })).length;
  await ops.skillSetActive(human, "match_payments", false);
  expect((await ops.journalQuery(w.id, { type: "schedule.*", refs: [{ kind: "skill", key: "match_payments" }] })).length).toBe(before);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("A change and its journal entry are committed together: a crash keeps neither, a refusal keeps its fact", async () => {
  const { atomic } = await import("@/db");
  const w = await ops.ensureWorkspace({ id: "u-atomic", email: "atomic@b.c" }, "en");
  const human: ops.Ctx = { workspaceId: w.id, actor: "human:Ben", locale: "en" };
  const head = async () => (await ops.journalVerify(w.id)).entries;
  const entries = await head();
  // Something fails after the change and its entry were written, inside the same action: both are gone.
  await expect(atomic(async () => {
    await ops.kpiUpsert(human, { key: "crash_test", name: "Crash test" });
    await ops.kpiRecord(human, "crash_test", 7);
    throw new Error("the server went down");
  })).rejects.toThrow("the server went down");
  expect((await ops.kpiOverview(w.id)).some((k) => k.key === "crash_test")).toBe(false);
  expect(await head()).toBe(entries);
  // A WhatsApp notice is only sent for what was committed: an item rolled back never reaches a phone.
  await expect(atomic(async () => {
    await ops.itemCreate(human, { direction: "to_human", kind: "info", title: "Never kept" });
    throw new Error("down again");
  })).rejects.toThrow();
  expect((await ops.itemList(w.id, "to_human")).some((i) => i.title === "Never kept")).toBe(false);
  // A refusal is expected: what was written before it stays, the refusal itself included.
  await ops.kpiUpsert(human, { key: "kept", name: "Kept" });
  await expect(ops.kpiRecord(human, "missing", 1)).rejects.toThrow("does not exist");
  expect((await ops.kpiOverview(w.id)).some((k) => k.key === "kept")).toBe(true);
  expect(await head()).toBe(entries + 1);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("Actions running at the same time in one company keep one unbroken chain", async () => {
  const w = await ops.ensureWorkspace({ id: "u-concurrent", email: "concurrent@b.c" }, "en");
  const human: ops.Ctx = { workspaceId: w.id, actor: "human:Ben", locale: "en" };
  await ops.kpiUpsert(human, { key: "parallel", name: "Parallel" });
  await Promise.all(Array.from({ length: 12 }, (_, i) => (i % 2 ? ops.kpiRecord(human, "parallel", i) : ops.reasonRecord(human, [{ kind: "kpi", key: "parallel" }], `Reason number ${i} for the record`))));
  expect((await ops.journalQuery(w.id, { type: "kpi.recorded", refs: [{ kind: "kpi", key: "parallel" }] })).length).toBe(6);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
test("A delivery is sealed when it arrives: a later change of its content is found", async () => {
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const w = await ops.ensureWorkspace({ id: "u-sealed", email: "sealed@b.c" }, "en");
  const intake: ops.Ctx = { workspaceId: w.id, actor: "source:shop", locale: "en" };
  const raw = await ops.rawIngest(intake, "shop", { order: 1041, total: 129.9, lines: [{ sku: "KF-4", qty: 2 }] });
  const other = await ops.rawIngest(intake, "shop", { order: 1042, total: 12 });
  const [arrival] = await ops.journalQuery(w.id, { type: "source.received", refs: [{ kind: "raw", key: raw.id }] });
  expect(arrival.details).toMatchObject({ rawItemId: raw.id, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
  expect(await ops.rawVerify(w.id)).toMatchObject({ checked: 2, unsealed: 0, intact: true });
  expect(await ops.rawIntact(w.id, await ops.rawGet(w.id, raw.id))).toBe(true);
  // Someone with access to the database changes the original afterwards.
  await (await getDb()).update(schema.rawItems).set({ payload: { order: 1041, total: 12.9, lines: [{ sku: "KF-4", qty: 2 }] } }).where(eq(schema.rawItems.id, raw.id));
  expect(await ops.rawVerify(w.id)).toMatchObject({ checked: 2, intact: false, changed: [raw.id], changedCount: 1 });
  expect(await ops.rawIntact(w.id, await ops.rawGet(w.id, raw.id))).toBe(false);
  expect(await ops.rawIntact(w.id, await ops.rawGet(w.id, other.id))).toBe(true);
  const [traced] = (await ops.journalTrace(w.id, { kind: "raw", key: raw.id }, { withOriginal: true })) as { original?: { intact: boolean | null } }[];
  expect(traced.original?.intact).toBe(false);
  // The agent sees it too.
  const agent = (await mcpClient({ workspaceId: w.id, actor: "agent:Test", locale: "en" })).client;
  const got = (await agent.callTool({ name: "incoming_get", arguments: { id: raw.id } })) as { content: { text: string }[] };
  expect(JSON.parse(got.content[0].text).intact).toBe(false);
});
test("Sealed journal: a person's data and free text are stored sealed, read back opened, and the chain verifies", async () => {
  const w = await ops.ensureWorkspace({ id: "u-sealed", email: "sealed@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const, reason: "Erika asked us to call her back" };
  const bot = { workspaceId: w.id, actor: "agent:Test", locale: "en" as const };
  const { getDb, schema } = await import("@/db");
  const { and, eq } = await import("drizzle-orm");
  const db = await getDb();
  await ops.contractAddTemplates(bot, ["customer", "order"]);
  const erika = await ops.contactSave(human, { name: "Erika Muster", note: "Prefers mornings", add: [{ kind: "email", value: "erika@muster.de" }] });
  const org = await ops.contactSave(bot, { kind: "organization", name: "Muster GmbH" });
  await ops.recordUpsert(bot, "customer", "K-1", { name: "Erika Muster", email: "erika@muster.de", phone: "0821 1", creditLimit: 10 });
  await ops.recordUpsert(bot, "order", "A-1", { source: "shop", status: "open", customer: { name: "Erika Muster", email: "erika@muster.de" }, shippingAddress: "Hauptstr. 1", lines: [{ sku: "X", quantity: 1 }] });
  const doc = await ops.documentCreate(bot, { title: "Call notes", text: "Erika wants a discount" });
  await ops.itemCreate(bot, { direction: "to_human", kind: "request", title: "Discount?", body: "Erika Muster asks for 10 %" });

  // Stored: nothing of hers in the clear, in the details or in the index.
  const stored = await db.select().from(schema.journal).where(eq(schema.journal.workspaceId, w.id));
  const text = JSON.stringify(stored.map((e) => [e.summary, e.details]));
  for (const plain of ["Erika", "erika@muster.de", "Prefers mornings", "Hauptstr. 1", "0821 1", "call her back", "discount"]) expect(text).not.toContain(plain);
  const index = await db.select().from(schema.journalRefs).where(eq(schema.journalRefs.workspaceId, w.id));
  expect(index.some((r) => r.key.includes("@"))).toBe(false);
  // An organisation is no person: its name stays readable.
  expect(text).toContain("Muster GmbH");

  // Read back through the journal, everything is opened; the state rebuilds from it and the chain verifies.
  const saved = (await ops.journalQuery(w.id, { refs: [{ kind: "contact", key: erika.key }], type: "contact.saved", limit: 1, oldestFirst: true }))[0];
  expect(saved.details).toMatchObject({ personal: { name: "Erika Muster", note: "Prefers mornings" }, reason: "Erika asked us to call her back" });
  const order = (await ops.journalQuery(w.id, { refs: [{ kind: "order", key: "A-1" }], limit: 1 }))[0];
  expect(order.details).toMatchObject({ data: { shippingAddress: "Hauptstr. 1", customer: { name: "Erika Muster" } } });
  expect(((await ops.journalQuery(w.id, { refs: [{ kind: "document", key: doc.id }], limit: 1 }))[0].details as { text: string }).text).toBe("Erika wants a discount");
  expect(await ops.stateCheck(w.id)).toMatchObject({ matches: true });
  expect(await ops.journalVerify(w.id)).toMatchObject({ intact: true });
  expect(org.key).toMatch(/^c_/);

  // Without her key her data cannot be read any more, and the chain still verifies over what is stored.
  await db.update(schema.subjectKeys).set({ key: null, erasedAt: new Date() }).where(and(eq(schema.subjectKeys.workspaceId, w.id), eq(schema.subjectKeys.subject, erika.key)));
  const after = (await ops.journalQuery(w.id, { refs: [{ kind: "contact", key: erika.key }], type: "contact.saved", limit: 1 }))[0];
  expect((after.details as { personal: unknown }).personal).toBe(ops.ERASED);
  expect(await ops.journalVerify(w.id)).toMatchObject({ intact: true });
  // A shredded entry key removes that one text.
  const entry = (await ops.journalQuery(w.id, { refs: [{ kind: "document", key: doc.id }], limit: 1 }))[0];
  await db.update(schema.entryKeys).set({ key: null, shreddedAt: new Date() }).where(and(eq(schema.entryKeys.workspaceId, w.id), eq(schema.entryKeys.journalId, entry.id)));
  expect(((await ops.journalQuery(w.id, { refs: [{ kind: "document", key: doc.id }], limit: 1 }))[0].details as { text: string }).text).toBe(ops.REMOVED);
  expect(await ops.journalVerify(w.id)).toMatchObject({ intact: true });
});
test("Journal live: business events one by one, saves in volume counted, only what is new on request", async () => {
  const w = await ops.ensureWorkspace({ id: "u-live", email: "live@b.c" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const bot = { workspaceId: w.id, actor: "agent:Grok", locale: "en" as const };
  const start = (await ops.journalLive(w.id, { limit: 1 }))[0]?.id ?? 0;
  for (const key of ["C-1", "C-2", "C-3"]) await ops.recordUpsert(bot, "calendar_entry", key, { calendar: "fairs", title: key, date: "2026-12-01" });
  await ops.journalWrite(bot, "observation", "Three new dates today", null, { type: "note.written" });
  for (const key of ["C-4", "C-5"]) await ops.recordUpsert(bot, "calendar_entry", key, { calendar: "fairs", title: key, date: "2026-12-01" });

  const rows = await ops.journalLive(w.id, { after: start });
  // Newest first: two saves counted, the observation in its own words, three saves counted.
  expect(rows.map((r) => (r.kind === "burst" ? `${r.count}×${r.contract}` : r.summary))).toEqual(["2×calendar_entry", "Three new dates today", "3×calendar_entry"]);
  expect(rows[1]).toMatchObject({ kind: "event", actor: "agent:Grok", type: "note.written" });
  const last = rows[0].id;
  expect(await ops.journalLive(w.id, { after: last })).toEqual([]);
  // A decision with its reason comes through with the reason.
  await ops.journalWrite({ ...human, reason: "too expensive" }, "decision", "Declined the ad offer", null, { type: "offer.declined" });
  expect(await ops.journalLive(w.id, { after: last })).toMatchObject([{ kind: "event", summary: "Declined the ad offer", reason: "too expensive" }]);

  // A count still going on: asked from its oldest entry, it comes back whole and counted on, in its place.
  const now = await ops.journalLive(w.id, { limit: 1 });
  for (const key of ["C-6", "C-7"]) await ops.recordUpsert(bot, "calendar_entry", key, { calendar: "fairs", title: key, date: "2026-12-01" });
  const counting = (await ops.journalLive(w.id, { after: now[0].id }))[0];
  expect(counting).toMatchObject({ kind: "burst", count: 2 });
  await ops.recordUpsert(bot, "calendar_entry", "C-8", { calendar: "fairs", title: "C-8", date: "2026-12-01" });
  const again = await ops.journalLive(w.id, { after: counting.kind === "burst" ? counting.since - 1 : 0 });
  expect(again).toMatchObject([{ kind: "burst", count: 3, since: counting.kind === "burst" ? counting.since : 0 }]);
  expect(again[0].id).toBeGreaterThan(counting.id);
});
