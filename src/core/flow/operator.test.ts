import { eq } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import { getDb, schema } from "@/db";
import { mcpClient } from "../mcp";
import * as ops from "../ops";
import "./setup";

test("A complete backup puts the whole company back: same keys, same files, the same sealed journal", async () => {
  const { backupArchive, readBackupArchive } = await import("@/lib/backup");
  const { getObject, listKeys, putObject } = await import("@/lib/storage");
  const owner = { id: "u-backup", email: "backup@b.c", name: "Bea" };
  const w = await ops.ensureWorkspace(owner, "de");
  const human = { workspaceId: w.id, actor: "human:Bea", locale: "de" as const };
  await ops.setMandate(human, "Betreibe meinen Shop.");
  await ops.contractAddTemplates(human, ["order"]);
  await ops.ruleAddTemplates(human, ["refund_auto_max"]);
  const src = await ops.sourceCreate(human, "shopify");
  await ops.recordUpsert(human, "order", "shopify:9001", { source: "shopify", orderedAt: "2026-11-20", status: "open", customer: { name: "Erika", email: "erika@x.de" }, shippingAddress: "Hauptstr. 1, 86150 Augsburg", lines: [{ sku: "KF-4", title: "Filter", quantity: 2, unitPrice: 4.9 }], total: 9.8, currency: "EUR" });
  await ops.docWrite(human, { title: "Retouren", body: "14 Tage.", kind: "facts" });
  await ops.kpiAddTemplates(human, ["open_orders"]);
  await ops.kpiRecord(human, "open_orders", 7);
  const file = await ops.fileStore(human, { name: "rechnung.txt", mime: "text/plain", bytes: new TextEncoder().encode("Rechnung 4711"), origin: "upload", refs: [{ kind: "order", key: "shopify:9001" }] });
  await ops.documentCreate(human, { title: "Messe-Liste", columns: ["Firma", "Notiz"], rows: [["Acme", "=HYPERLINK(1)"]] });
  await ops.mirrorCheck(human, { livesIn: "Notion", items: [{ kind: "page", name: "Preise" }] });
  const before = await ops.journalVerify(w.id);

  const backup = await ops.exportWorkspace(human);
  expect(Object.keys(backup.tables)).toEqual(expect.arrayContaining(["rules", "sources", "mappings", "files", "journal", "journalRefs", "records"]));
  expect(backup.journal.entries).toBe(before.entries + 1); // taking it out is itself an entry
  const bytes = new Uint8Array(await new Response(backupArchive(backup)).arrayBuffer());
  // Beside backup.json, readable copies any computer opens, with a note in the company's language.
  const { unzipSync, strFromU8 } = await import("fflate");
  const entries = unzipSync(bytes);
  const names = Object.keys(entries);
  expect(names[0]).toBe("backup.json");
  expect(names).toEqual(expect.arrayContaining(["readable/LIES-MICH.txt", "readable/records/order.csv", expect.stringMatching(/^readable\/documents\/Messe-Liste-[0-9a-f]{8}\.csv$/), expect.stringMatching(/^readable\/knowledge\/Retouren-[0-9a-f]{8}\.md$/)]));
  const orders = strFromU8(entries["readable/records/order.csv"]);
  expect(orders.split("\r\n")[0]).toMatch(/^key,source,orderedAt,status/);
  expect(orders).toContain("shopify:9001");
  expect(strFromU8(entries[names.find((n) => n.includes("Messe-Liste"))!])).toBe("Firma,Notiz\r\nAcme,'=HYPERLINK(1)\r\n");
  expect(strFromU8(entries["readable/LIES-MICH.txt"])).toMatch(/Notion: 1 Stück/);
  expect(await ops.backupElsewhere(w.id)).toEqual([{ place: "Notion", pieces: 1 }]);
  const stream = (b: Uint8Array) => new Response(Buffer.from(b)).body!;
  const check = (who: typeof owner) => async (b: ops.Backup) => ({ files: (await ops.backupCheck(who, b, "de")).files, workspaceId: b.workspace.id });

  // Not into an account that holds data, and not while the company still exists here.
  await expect(readBackupArchive(stream(bytes), check(owner))).rejects.toThrow(/already in use/);
  const other = { id: "u-backup-2", email: "neu@b.c", name: "Neu" };
  await expect(readBackupArchive(stream(bytes), check(other))).rejects.toMatchObject({ reason: "exists", message: expect.stringMatching(/still exists.*delete the company there/) });

  // The account is erased (the worst case), then the backup goes into a fresh one.
  // Whatever lies in the company's folder goes too, also what no row names any more.
  await putObject(`${w.id}/stray/left-behind.bin`, new Uint8Array([1, 2, 3]), "application/octet-stream");
  await ops.deleteWorkspace(w.id, "human:Bea");
  await expect(getObject(file.storageKey)).rejects.toThrow();
  expect(await listKeys(`${w.id}/`)).toEqual([]);
  const read = await readBackupArchive(stream(bytes), check(other));
  expect(new TextDecoder().decode(await getObject(file.storageKey))).toBe("Rechnung 4711");
  const done = await ops.backupRestore(other, read, "de");
  expect(done.workspaceId).toBe(w.id);

  const back = await ops.ensureWorkspace(other);
  expect(back).toMatchObject({ id: w.id, mandate: "Betreibe meinen Shop.", locale: "de" });
  expect((await ops.recordGet(w.id, "order", "shopify:9001"))?.data).toMatchObject({ total: 9.8 });
  expect((await ops.ruleList(w.id)).map((r) => r.key)).toContain("refund_auto_max");
  expect((await ops.sourceList(w.id)).map((x) => x.name)).toContain(src.name);
  expect((await ops.docList(w.id, "")).map((d) => d.title)).toContain("Retouren");
  expect((await ops.kpiOverview(w.id)).find((k) => k.key === "open_orders")?.history.at(-1)?.value).toBe(7);
  expect((await ops.fileGet(w.id, file.id)).text).toContain("Rechnung 4711");
  // What the file hangs on came along with it.
  expect((await ops.fileList(w.id, { about: { kind: "order", key: "shopify:9001" } })).map((x) => x.id)).toEqual([file.id]);
  // The key index came along: the order is found by its customer.
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "order", key: "shopify:9001" }], limit: 10 })).length).toBeGreaterThan(0);

  // The chain is the old one, with the restore as its next entry.
  const after = await ops.journalVerify(w.id);
  expect(after).toMatchObject({ intact: true, unsealed: 0, entries: backup.journal.entries + 1 });
  const [restored] = await ops.journalQuery(w.id, { type: "workspace.restored", limit: 1 });
  expect(restored).toMatchObject({ actor: "human:Neu", details: { head: backup.journal.head, entries: backup.journal.entries } });
  // And the company goes on: a save after the restore works and stays on the chain.
  await ops.kpiRecord({ workspaceId: w.id, actor: "human:Neu" }, "open_orders", 5);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);

  // A backup someone edited is not put back.
  const forged: ops.Backup = JSON.parse(JSON.stringify(backup));
  (forged.tables.journal[1] as { summary: string }).summary = "Alles in Ordnung";
  await expect(ops.backupCheck({ id: "u-backup-3" }, forged)).rejects.toThrow(/not the chain/);
  await expect(ops.backupCheck({ id: "u-backup-3" }, { ...backup, format: "x" })).rejects.toThrow(/not a SideOffice backup/);
});
test("A backup never replaces an account that is in use, however little it holds", async () => {
  const from = await ops.ensureWorkspace({ id: "u-bk-from", email: "from@b.c" }, "en");
  const backup = await ops.exportWorkspace({ workspaceId: from.id, actor: "human:From" });
  await ops.deleteWorkspace(from.id, "human:From");
  // Only the brief was written: that is already an account someone set up.
  const target = { id: "u-bk-target", email: "t@b.c" };
  const t = await ops.ensureWorkspace(target, "en");
  await ops.setMandate({ workspaceId: t.id, actor: "human:T" }, "Run my shop.");
  await expect(ops.backupCheck(target, backup)).rejects.toThrow(/already in use/);
  await expect(ops.backupRestore(target, backup)).rejects.toThrow(/already in use/);
  expect((await ops.ensureWorkspace(target)).id).toBe(t.id);
  // A rule alone, without a brief, as well.
  const other = { id: "u-bk-other", email: "o@b.c" };
  const o = await ops.ensureWorkspace(other, "en");
  await ops.ruleAddTemplates({ workspaceId: o.id, actor: "human:O" }, ["refund_auto_max"]);
  await expect(ops.backupCheck(other, backup)).rejects.toThrow(/already in use/);
  // A new account takes it.
  expect((await ops.backupRestore({ id: "u-bk-new", email: "n@b.c" }, backup)).workspaceId).toBe(from.id);
});
test("A new account is open at once on Free with a trial, whatever WAITLIST says; the operator hears of it once", async () => {
  // The switch of the waiting list of before: a server that still has it set lets everyone in all the same.
  vi.stubEnv("WAITLIST", "1");
  const real = globalThis.fetch;
  const told: string[] = [];
  Object.assign(process.env, { NOTIFY_URL: "https://notify.test/send", NOTIFY_SECRET: "n".repeat(24) });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => (url.startsWith("https://notify.test") ? (told.push(String(init?.body)), new Response("ok")) : real(url, init)));
  const user = { id: "u-self", email: "self@b.c", name: "Selma" };
  let w;
  try {
    w = await ops.ensureWorkspace(user, "en");
    await ops.ensureWorkspace(user, "en");
    await ops.companyOpen(user, { name: "Two" });
    await vi.waitFor(() => expect(told.length).toBeGreaterThan(0));
  } finally {
    vi.unstubAllEnvs();
    delete process.env.NOTIFY_URL;
    delete process.env.NOTIFY_SECRET;
    vi.stubGlobal("fetch", real);
  }
  expect(told).toHaveLength(1);
  expect(told[0]).toContain("Who: self@b.c");
  expect(told[0]).not.toContain("Selma");
  expect(w).toMatchObject({ access: "active", plan: "start", ownerId: user.id });
  expect(w.trialUntil!.getTime()).toBeGreaterThan(Date.now() + 13 * 86400_000);
  // An AI gets in right away, into this company and no other.
  const agent = await ops.resolveAgentToken(await ops.createAgentToken({ workspaceId: w.id, actor: "human:Selma", locale: "en" }, "Claude"));
  expect(agent).toMatchObject({ workspaceId: w.id });
  // Once the trial is over, the limits of Free hold.
  const db = await getDb();
  await db.update(schema.workspaces).set({ trialUntil: new Date(Date.now() - 1000) }).where(eq(schema.workspaces.id, w.id));
  expect(await ops.planUsage(w.id)).toMatchObject({ plan: "start" });
});
test("Two people who signed up by themselves: the AI of one reads nothing of the other, whatever reading tool it calls", async () => {
  const [a, b] = [await ops.termsAccept({ id: "u-iso-a", email: "a@iso.de", name: "A" }), await ops.termsAccept({ id: "u-iso-b", email: "b@iso.de", name: "B" })];
  const mine: ops.Ctx = { workspaceId: a.id, actor: "human:A", locale: "en" };
  const mark = "zebrafish-4711";
  await ops.setMandate(mine, `The plan of ${mark}`);
  await ops.contactSave(mine, { kind: "person", name: `Contact ${mark}` });
  const item = await ops.itemCreate(mine, { direction: "to_agent", kind: "task", title: `Task ${mark}` });
  // Which reading tools of an access show anything of A: asked for everything, then for A's own ids and words.
  const showing = async (workspaceId: string) => {
    const { client, close } = await mcpClient((await ops.resolveAgentToken(await ops.createAgentToken({ workspaceId, actor: "human:X", locale: "en" }, "AI", "write", undefined, { tools: "full" })))!);
    const reading = (await client.listTools()).tools.filter((tool) => tool.annotations?.readOnlyHint);
    expect(reading.length).toBeGreaterThan(30);
    const found = new Set<string>();
    for (const tool of reading) {
      const fields = Object.keys((tool.inputSchema as { properties?: object }).properties ?? {});
      const asked = Object.fromEntries(fields.flatMap((f) => (/^(id|itemId|taskId|key)$/.test(f) ? [[f, item.id]] : /^(query|text|q)$/.test(f) ? [[f, "zebrafish"]] : [])));
      for (const args of [{}, asked]) if (JSON.stringify(await client.callTool({ name: tool.name, arguments: args }).catch((e) => String(e))).includes(mark)) found.add(tool.name);
    }
    await close();
    return [...found];
  };
  // A's own AI finds it in several places, so the question is a real one; B's finds it nowhere.
  expect((await showing(a.id)).length).toBeGreaterThan(3);
  expect(await showing(b.id)).toEqual([]);
}, 90_000);
test("An account left from the waiting list is let in when its person comes back, or by the operator", async () => {
  const db = await getDb();
  const user = { id: "u-wait", email: "wait@b.c", name: "Wanda" };
  const w = await ops.ensureWorkspace(user, "en");
  const wait = () => db.update(schema.workspaces).set({ access: "waiting", activatedAt: null, trialUntil: new Date(0) }).where(eq(schema.workspaces.id, w.id));
  await wait();
  await db.insert(schema.waitlist).values({ workspaceId: w.id, plan: "pro", systems: "Shopify, Amazon", orders: 2500, note: "", answeredAt: new Date() });
  const before = await ops.operatorOverview();
  expect(before.accounts.find((a) => a.id === w.id)).toMatchObject({ access: "waiting", email: "wait@b.c", person: "Wanda", wants: "pro", orders: 2500, agentConnected: false });
  expect(before.numbers.waiting).toBeGreaterThanOrEqual(1);
  expect(before.numbers.ordersPerMonth).toBeGreaterThanOrEqual(2500);
  expect(before.numbers.wants.pro).toBeGreaterThanOrEqual(1);

  // Coming back: page and layout ask at once, and it counts once. The trial starts now.
  const back = await Promise.all([ops.ensureWorkspace(user, "en"), ops.ensureWorkspace(user, "en")]);
  for (const b of back) {
    expect(b).toMatchObject({ id: w.id, access: "active" });
    expect(b.trialUntil!.getTime()).toBeGreaterThan(Date.now() + 13 * 86400_000);
  }
  expect((await ops.journalQuery(w.id, { type: "account.activated", limit: 5 })).length).toBe(1);

  // The operator may let in who has not come back; doing it twice changes nothing.
  await wait();
  const active = await ops.accountActivate(w.id, "operator:admin@b.c");
  expect(active.access).toBe("active");
  expect((await ops.accountActivate(w.id, "operator:admin@b.c")).activatedAt).toEqual(active.activatedAt);
  expect((await ops.journalQuery(w.id, { type: "account.activated", limit: 5 })).length).toBe(2);
  await expect(ops.accountActivate("00000000-0000-0000-0000-000000000000", "x")).rejects.toThrow(/No such account/);

  // Being here is noted, to a few minutes, and the operator sees when.
  expect((await ops.operatorOverview()).accounts.find((a) => a.id === w.id)!.lastSeenAt).toBeNull();
  await ops.userSeen("u-wait");
  const seen = (await ops.operatorOverview()).accounts.find((a) => a.id === w.id)!.lastSeenAt;
  expect(seen).toBeInstanceOf(Date);
  await ops.userSeen("u-wait");
  expect((await ops.operatorOverview()).accounts.find((a) => a.id === w.id)!.lastSeenAt).toEqual(seen);

  // Paused: the operator sees it, the account's agents are refused, and opening it again brings both back.
  const token = await ops.createAgentToken({ workspaceId: w.id, actor: "human:Wanda", locale: "en" }, "Pausable");
  expect(await ops.resolveAgentToken(token)).toMatchObject({ workspaceId: w.id });
  expect((await ops.accountPause(w.id, "operator:admin@b.c", true)).pausedAt).toBeInstanceOf(Date);
  await ops.accountPause(w.id, "operator:admin@b.c", true);
  expect((await ops.journalQuery(w.id, { type: "account.paused", limit: 5 })).length).toBe(1);
  expect(await ops.resolveAgentToken(token)).toBeNull();
  expect((await ops.operatorOverview()).accounts.find((a) => a.id === w.id)!.pausedAt).toBeInstanceOf(Date);
  expect((await ops.accountPause(w.id, "operator:admin@b.c", false)).pausedAt).toBeNull();
  expect((await ops.journalQuery(w.id, { type: "account.resumed", limit: 5 })).length).toBe(1);
  expect(await ops.resolveAgentToken(token)).toMatchObject({ workspaceId: w.id });
  await expect(ops.accountPause("00000000-0000-0000-0000-000000000000", "x", true)).rejects.toThrow(/No such account/);
});
test("The operator can put an account back to the start, only with its address typed", async () => {
  const mine = await ops.ensureWorkspace({ id: "u-op-own", email: "me@operator.example" }, "de");
  const theirs = await ops.ensureWorkspace({ id: "u-op-other", email: "customer@shop.example" }, "de");
  const human = { workspaceId: mine.id, actor: "human:Me", locale: "de" as const };
  await ops.setMandate(human, "Betreibe Operations.");
  await ops.skillStandardSet(human);
  const token = await ops.createAgentToken(human, "Claude");
  await expect(ops.accountReset(theirs.id, "operator:me", "me@operator.example")).rejects.toThrow(/address exactly/);
  await expect(ops.accountReset(theirs.id, "operator:me", "")).rejects.toThrow(/address exactly/);
  expect(await ops.getWorkspace(theirs.id)).toBeTruthy();

  const fresh = await ops.accountReset(mine.id, "operator:me", " Me@Operator.example ");
  expect(fresh.id).not.toBe(mine.id);
  expect(fresh).toMatchObject({ access: "active", mandate: null });
  expect(await ops.getWorkspace(mine.id)).toBeFalsy();
  expect(await ops.skillList(fresh.id)).toEqual([]);
  expect(await ops.resolveAgentToken(token)).toBeNull();
  expect((await ops.journalVerify(fresh.id)).intact).toBe(true);
});
test("Operator debugging: own companies in full, everyone else's only what they reported", async () => {
  const mine = await ops.ensureWorkspace({ id: "u-op", email: "Op@Example.com" }, "de");
  const play = await ops.playgroundCreate({ id: "u-op" }, "de");
  const theirs = await ops.ensureWorkspace({ id: "u-cust", email: "cust@example.com" }, "de");
  const own = ["op@example.com"];
  const listed = await ops.operatorOwnWorkspaces(own);
  expect(listed.map((w) => w.id).sort()).toEqual([mine.id, play.id].sort());
  expect(listed.find((w) => w.id === play.id)?.sandbox).toBe(true);
  // An own company in full, as text; a customer's company never.
  const text = await ops.operatorDebugWorkspace(mine.id, own);
  expect(text).toContain("== Brief ==");
  expect(text).toContain("== Journal (latest 80) ==");
  await expect(ops.operatorDebugWorkspace(theirs.id, own)).rejects.toThrow(/operator's own/);
  // A customer's conversation only once reported; an own one at any time.
  const was = process.env.ADVISOR_KEY;
  process.env.ADVISOR_KEY = "sk-debug-test";
  try {
    const custChat = await ops.advisorAsk({ workspaceId: theirs.id, actor: "human:Cust", locale: "de" }, { text: "Hallo" });
    const ownChat = await ops.advisorAsk({ workspaceId: mine.id, actor: "human:Op", locale: "de" }, { text: "Test" });
    await expect(ops.operatorDebugChat(ops.advisorCode(custChat.id), own)).rejects.toThrow(/No reported conversation/);
    expect(await ops.operatorDebugChat(ops.advisorCode(ownChat.id), own)).toContain("FOUNDER: Test");
    await ops.advisorReport({ workspaceId: theirs.id, actor: "human:Cust", locale: "de" }, custChat.id, "Kaputt");
    expect(await ops.operatorDebugChat(ops.advisorCode(custChat.id), own)).toContain("Reported: Kaputt");
    await expect(ops.operatorDebugChat("ab", own)).rejects.toThrow(/six characters/);
  } finally {
    if (was === undefined) delete process.env.ADVISOR_KEY;
    else process.env.ADVISOR_KEY = was;
  }
  expect(await ops.operatorOwnWorkspaces([])).toEqual([]);
});

test("A new account remembers the story page it signed up from, and the operator counts the stories", async () => {
  const { storyOf } = await import("../story");
  expect(storyOf("heartbeat")).toBe("heartbeat");
  expect(storyOf("anything")).toBeNull();
  expect(storyOf(undefined)).toBeNull();
  const before = (await ops.operatorOverview()).numbers.stories;
  const w = await ops.ensureWorkspace({ id: "u-story", email: "story@b.c", name: "Sam" }, "en", "heartbeat");
  expect(w.story).toBe("heartbeat");
  const [created] = await ops.journalQuery(w.id, { type: "workspace.created", limit: 1 });
  expect(created.details).toMatchObject({ story: "heartbeat" });
  // Asked again (page and layout ask concurrently), the account keeps the story it was made with.
  expect((await ops.ensureWorkspace({ id: "u-story" }, "en", "decide")).story).toBe("heartbeat");
  const plain = await ops.ensureWorkspace({ id: "u-no-story", email: "plain@b.c" }, "en");
  expect(plain.story).toBeNull();
  const after = await ops.operatorOverview();
  expect(after.numbers.stories.heartbeat).toBe(before.heartbeat + 1);
  expect(after.numbers.stories.none).toBe(before.none + 1);
  expect(after.accounts.find((a) => a.id === w.id)).toMatchObject({ story: "heartbeat" });
});
