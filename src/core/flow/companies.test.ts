import { expect, test } from "vitest";
import * as ops from "../ops";
import "./setup";

const person = (id: string, email: string, verified = true) => ({ id, email, name: id, verified });

test("Several companies: a person opens a further one, works in it, and the holder alone reaches it", async () => {
  const me = person("Bea", "bea@one.de");
  await expect(ops.companyOpen(me, { name: "Zwei" })).rejects.toThrow(/let in/);
  const own = await ops.ensureWorkspace(me, "de");
  await expect(ops.companyOpen(me, { name: " " })).rejects.toThrow(/name/);
  await expect(ops.companyOpen(me, { name: "Zwei", email: "nope" })).rejects.toThrow(/email/);
  const two = await ops.companyOpen(me, { name: "Zwei", email: "Bea@Two.de" });
  expect(two).toMatchObject({ name: "Zwei", heldBy: me.id, signInEmail: "bea@two.de", access: "active", locale: "de" });
  expect((await ops.ownWorkspace(me.id))!.id).toBe(own.id);
  expect(await ops.companiesHeld(me.id)).toEqual([{ id: two.id, name: "Zwei", claimed: false }]);
  expect(await ops.companyHeld(me.id, two.id)).toMatchObject({ claimed: false, workspace: { id: two.id } });
  expect(await ops.companyHeld("someone", two.id)).toBeNull();
  expect(await ops.companyHeld(me.id, own.id)).toBeNull();
  expect(await ops.companyHeld(me.id, "x")).toBeNull();
  const [entry] = await ops.journalQuery(two.id, { type: "company.opened", limit: 1 });
  expect(entry.actor).toBe("human:Bea");
  // Paused by the operator: out of reach like any paused account.
  await ops.accountPause(two.id, "human:Op", true);
  expect(await ops.companyHeld(me.id, two.id)).toBeNull();
  await ops.accountPause(two.id, "human:Op", false);
  // Neither who holds it nor its address leaves with a backup.
  const backup = await ops.exportWorkspace({ workspaceId: two.id, actor: "human:Bea", locale: "de" });
  expect(backup.workspace.heldBy).toBeUndefined();
  expect(backup.workspace.signInEmail).toBeUndefined();
  // Their own address needs no yes: they open it with that one anyway.
  const three = await ops.companyOpen(me, { name: "Drei", email: "BEA@one.de" });
  expect(three.signInEmail).toBeNull();
  await expect(ops.companyAddressSet({ workspaceId: three.id, actor: "human:Bea", locale: "de" }, "bea@ONE.de")).rejects.toThrow(/already open/);
  expect(await ops.companyOffer(me)).toBeNull();
  const { max } = ops.COMPANIES;
  ops.COMPANIES.max = 2;
  try {
    await expect(ops.companyOpen(me, { name: "zu viel" })).rejects.toThrow(/at most/);
  } finally {
    ops.COMPANIES.max = max;
  }
});

test("Several companies: Free is for one; those opened on Pro share its one package", async () => {
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  const over = (id: string) => db.update(schema.workspaces).set({ trialUntil: null }).where(eq(schema.workspaces.id, id));
  const me = person("Pia", "pia@one.de");
  const own = await ops.ensureWorkspace(me, "en");
  await over(own.id);
  await expect(ops.companyOpen(me, { name: "Two" })).rejects.toThrow(/Free package is for one company/);
  await expect(ops.companyOpen(me, { name: "Two" })).rejects.toMatchObject({ limit: "companies" });
  expect(await ops.companyMayOpen(me)).toBe(false);
  await ops.planSet({ workspaceId: own.id, actor: "system" }, "pro");
  expect(await ops.companyMayOpen(me)).toBe(true);
  const two = await ops.companyOpen(me, { name: "Two", email: "ben@two.de" });
  await over(two.id);
  expect(await ops.planUsage(two.id)).toMatchObject({ plan: "pro", ownPlan: "start", historyDays: null, objects: { limit: 5000 }, credits: { left: 75 }, companies: 2 });
  // What one uses, the other no longer has: objects, credits, storage and the advisor are the account's.
  const at = (id: string) => ({ workspaceId: id, actor: "human:Pia", locale: "en" as const });
  const before = (await ops.planUsage(own.id)).objects.used;
  await ops.contractAddTemplates(at(two.id), ["customer"]);
  await ops.recordUpsert(at(two.id), "customer", "c-1", { name: "N" });
  await ops.creditSpend(at(two.id), "whatsapp");
  await db.insert(schema.advisorUsage).values({ workspaceId: two.id, day: new Date().toISOString().slice(0, 10), cost: 1.5, checks: 1 });
  for (const id of [own.id, two.id]) {
    expect(await ops.planUsage(id)).toMatchObject({ objects: { used: before + 1 }, credits: { left: 74 }, advisor: { used: 1.5, limit: 2, checks: { used: 1 } } });
  }
  // A stranger's company is never counted in.
  const other = await ops.ensureWorkspace(person("Zoe", "zoe@else.de"), "en");
  expect(await ops.planUsage(other.id)).toMatchObject({ companies: 1, credits: { monthly: { used: 0 } }, advisor: { used: 0 } });
  // Back on Free nothing goes: the company stays, on Free's room, and only a further one is refused.
  await ops.planSet({ workspaceId: own.id, actor: "system" }, "start");
  expect(await ops.planUsage(two.id)).toMatchObject({ plan: "start", historyDays: 14, companies: 2, credits: { monthly: { limit: 10 } } });
  expect(await ops.companyHeld(me.id, two.id)).not.toBeNull();
  // Pro asked for from the further company is asked for on the opener's own account, which pays for both.
  await ops.planRequest({ workspaceId: two.id, actor: "human:Pia", locale: "en" }, me, "history");
  expect((await ops.getWorkspace(own.id))!.proRequestedAt).toBeInstanceOf(Date);
  expect((await ops.getWorkspace(two.id))!.proRequestedAt).toBeNull();
  // Once someone made it their own account, their package holds, not the opener's.
  await ops.planSet({ workspaceId: own.id, actor: "system" }, "pro");
  await ops.companyTakeOver({ ...person("Ben", "ben@two.de"), verified: true }, two.id);
  expect(await ops.planUsage(two.id)).toMatchObject({ plan: "start" });
});

test("Several companies: a further company is open at once, like its opener", async () => {
  const me = person("Wim", "wim@one.de");
  await ops.ensureWorkspace(me, "en");
  expect((await ops.companyOpen(me, { name: "Two" })).access).toBe("active");
});

test("Several companies: the sign-in address takes it over only with a yes, sees only that company, and can end the opener's access", async () => {
  const me = person("Cleo", "cleo@one.de");
  await ops.ensureWorkspace(me, "de");
  const two = await ops.companyOpen(me, { name: "Zwei" });
  const ctx = { workspaceId: two.id, actor: "human:Cleo", locale: "de" as const };
  await expect(ops.companyAddressSet({ ...ctx, actor: "agent:Grok" }, "cleo@two.de")).rejects.toThrow(/Only the founder/);
  await ops.companyAddressSet(ctx, "cleo@two.de");
  await ops.companyAddressSet(ctx, "cleo@two.de"); // saving it unchanged is no change
  expect(await ops.journalQuery(two.id, { type: "company.address_set", limit: 5 })).toHaveLength(1);

  const other = person("Cleo2", "Cleo@Two.de");
  expect(await ops.companyOffer({ ...other, verified: false })).toBeNull();
  expect(await ops.companyOffer(person("x", "else@two.de"))).toBeNull();
  expect(await ops.companyOffer(other)).toMatchObject({ workspaceId: two.id, company: "Zwei", byEmail: "cleo@one.de" });
  await expect(ops.companyTakeOver({ ...other, verified: false }, two.id)).rejects.toThrow(/No company/);
  // "Not mine" takes the address away and leaves the company with who opened it.
  await ops.companyDecline(other, two.id);
  expect(await ops.companyOffer(other)).toBeNull();
  expect(await ops.companyHeld(me.id, two.id)).toMatchObject({ claimed: false });

  // An account that holds something is never replaced; an empty one makes way.
  await ops.companyAddressSet(ctx, "cleo@two.de");
  const busy = await ops.ensureWorkspace(person("Busy", "cleo@two.de"), "de");
  await ops.setMandate({ workspaceId: busy.id, actor: "human:Busy" }, "Etwas.");
  expect(await ops.companyOffer(person("Busy", "cleo@two.de"))).toMatchObject({ adds: true });
  expect(await ops.companyOffer(other)).toMatchObject({ adds: false });
  const empty = await ops.ensureWorkspace(other, "de");
  await ops.companyTakeOver(other, two.id);
  expect(await ops.getWorkspace(empty.id)).toBeFalsy();
  expect(await ops.ownWorkspace(other.id)).toMatchObject({ id: two.id, heldBy: me.id, signInEmail: null });
  expect(await ops.companiesHeld(other.id)).toEqual([]);
  expect(await ops.companyHeld(me.id, two.id)).toMatchObject({ claimed: true });
  expect((await ops.journalVerify(two.id)).intact).toBe(true);

  // Taken over: the opener neither deletes it nor sets who signs in, and only its owner ends the opener's access.
  await expect(ops.companyRemove(me, two.id)).rejects.toThrow(/own sign-in/);
  await expect(ops.companyAddressSet(ctx, "new@two.de")).rejects.toThrow(/own sign-in/);
  await expect(ops.companyRelease(ctx, me.id)).rejects.toThrow(/own account/);
  expect(await ops.companyHolder(two.id)).toMatchObject({ email: "cleo@one.de" });
  await ops.companyRelease({ ...ctx, actor: "human:Cleo2" }, other.id);
  expect(await ops.companyHeld(me.id, two.id)).toBeNull();
  expect(await ops.companyHolder(two.id)).toBeNull();
});

test("Several companies: deleting one leaves the others, and an account goes only after the companies nobody else can open", async () => {
  const me = person("Dan", "dan@one.de");
  const own = await ops.ensureWorkspace(me, "en");
  const two = await ops.companyOpen(me, { name: "Two" });
  const three = await ops.companyOpen(me, { name: "Three", email: "dan@three.de" });
  await ops.companyTakeOver(person("Dan3", "dan@three.de"), three.id);
  await expect(ops.companyRemove(person("Eve", "eve@x.de"), two.id)).rejects.toThrow(/No such/);
  await expect(ops.companiesLetGo(me)).rejects.toThrow(/Two/);
  await ops.companyRemove(me, two.id);
  expect(await ops.getWorkspace(two.id)).toBeFalsy();
  expect((await ops.ownWorkspace(me.id))!.id).toBe(own.id);
  await ops.companiesLetGo(me);
  expect(await ops.getWorkspace(three.id)).toMatchObject({ heldBy: null });
  expect(await ops.journalQuery(three.id, { type: "company.released", limit: 5 })).toHaveLength(1);
});

test("Several companies: the phone app switches between them, and hears about each by name", async () => {
  const me = await import("@/app/api/app/me/route");
  const conversation = await import("@/app/api/app/conversation/route");
  const devices = await import("@/app/api/app/devices/route");
  const none = { params: Promise.resolve({}) } as { params: Promise<Record<string, never>> };
  const req = (path: string, company?: string, body?: unknown, method = body ? "POST" : "GET") =>
    new Request(`https://cofounder.example/api/app/${path}`, { method, headers: { authorization: "Bearer dev", ...(company ? { "x-cofounder-company": company } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const home = async (company?: string) => (await me.GET(req("me", company), none)).json();

  const dev = person("dev-user", "demo@localhost");
  const own = await ops.ensureWorkspace(dev, "de");
  const phone = "ExponentPushToken[severalcompanies1]";
  await devices.POST(req("devices", undefined, { token: phone, platform: "ios" }), none);
  type Push = { to: string; title: string; badge: number; data: { company: string } };
  let pushes: Push[] = [];
  let gone = false;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (!String(url).startsWith("https://exp.host/")) return realFetch(url, init);
    pushes = JSON.parse(String(init.body));
    return new Response(JSON.stringify({ data: pushes.map(() => (gone ? { status: "error", details: { error: "DeviceNotRegistered" } } : { status: "ok" })) }));
  }) as typeof fetch;
  const ask = (workspaceId: string, title: string) => ops.itemCreate({ workspaceId, actor: "agent:Grok", locale: "de" }, { direction: "to_human", kind: "approval", title });
  try {
    // With one company nothing names it, and there is nothing to switch to.
    await ask(own.id, "Eins?");
    expect(pushes).toMatchObject([{ to: phone, title: "Freigabe-Anfrage", badge: 1, data: { company: own.id } }]);
    expect((await home()).companies).toEqual([{ id: own.id, name: own.name, waiting: 1, current: true }]);

    // A further one is told by name to the same phone, registered once; the icon adds up all of them.
    const two = await ops.companyOpen(dev, { name: "Zwei", email: "dev@two.de" });
    await ask(two.id, "Zwei?");
    expect(pushes).toMatchObject([{ to: phone, title: "Freigabe-Anfrage · Zwei", badge: 2, data: { company: two.id } }]);
    expect(await home(two.id)).toMatchObject({ company: "Zwei", decisionsOpen: 1, sandbox: false, companies: [{ id: own.id, waiting: 1, current: false }, { id: two.id, name: "Zwei", waiting: 1, current: true }] });
    expect(await home(own.id)).toMatchObject({ company: own.name });
    // What is written there lands there.
    await conversation.POST(req("conversation", two.id, { text: "Nur für Zwei" }), none);
    expect((await ops.appConversation(two.id)).tasks.map((t) => t.title)).toContain("Nur für Zwei");
    expect((await ops.appConversation(own.id)).tasks).toEqual([]);

    // Someone else's company, or a made-up one, is refused and never answered with another.
    const stranger = await ops.ensureWorkspace(person("Fay", "fay@one.de"), "de");
    for (const id of [stranger.id, "x"]) {
      const res = await conversation.POST(req("conversation", id, { text: "Falsch" }), none);
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "company_gone" });
    }
    expect((await ops.appConversation(own.id)).tasks).toEqual([]);

    // Paused by the operator: out of reach, and quiet.
    await ops.accountPause(two.id, "human:Op", true);
    pushes = [];
    await ask(two.id, "Pausiert?");
    expect(pushes).toEqual([]);
    expect((await me.GET(req("me", two.id), none)).status).toBe(409);
    await ops.accountPause(two.id, "human:Op", false);

    // Its own account hears only about itself, without the opener's numbers; both are told.
    const other = person("Dev2", "dev@two.de");
    await ops.companyTakeOver(other, two.id);
    const second = "ExponentPushToken[severalcompanies2]";
    await ops.appDeviceRegister({ workspaceId: two.id, actor: "human:Dev2", locale: "de" }, other.id, { token: second, platform: "android" });
    await ask(two.id, "Beide?");
    expect(pushes.find((p) => p.to === second)).toMatchObject({ title: "Freigabe-Anfrage", badge: 3 });
    expect(pushes.find((p) => p.to === phone)).toMatchObject({ title: "Freigabe-Anfrage · Zwei", badge: 4 });

    // Its owner ends the opener's access: the opener's phone hears no more of it.
    await ops.companyRelease({ workspaceId: two.id, actor: "human:Dev2", locale: "de" }, other.id);
    await ask(two.id, "Nur noch Dev2?");
    expect(pushes.map((p) => p.to)).toEqual([second]);
    expect((await me.GET(req("me", two.id), none)).status).toBe(409);

    // A phone that is gone is forgotten where it is kept, also when the news came from a further company.
    const three = await ops.companyOpen(dev, { name: "Drei" });
    gone = true;
    await ask(three.id, "Weg?");
    expect(await ops.journalQuery(own.id, { type: "app.device_removed", limit: 5 })).toHaveLength(1);
    pushes = [];
    await ask(own.id, "Still?");
    expect(pushes).toEqual([]);
    expect((await ops.journalVerify(three.id)).intact).toBe(true);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("Several companies: an address that has an account here already gets the company beside what it has", async () => {
  const me = person("Gil", "gil@one.de");
  await ops.ensureWorkspace(me, "de");
  const b = person("Gil2", "gil@two.de");
  const had = await ops.ensureWorkspace(b, "de");
  await ops.setMandate({ workspaceId: had.id, actor: "human:Gil2" }, "Etwas.");
  // Two may wait for the same address; they are asked about one at a time, and a yes counts for the one shown.
  const two = await ops.companyOpen(me, { name: "Zwei", email: "Gil@Two.de" });
  const three = await ops.companyOpen(me, { name: "Drei", email: "gil@two.de" });
  expect(await ops.companyOffer(b)).toMatchObject({ workspaceId: two.id, adds: true, byEmail: "gil@one.de" });
  expect(await ops.companyHeld(b.id, two.id)).toBeNull();
  await expect(ops.companyTakeOver(b, three.id)).rejects.toThrow(/No company/);
  await ops.companyTakeOver(b, two.id);
  // Their account stays, the company is theirs beside it, and who opened it still switches to it.
  expect((await ops.ownWorkspace(b.id))!.id).toBe(had.id);
  expect(await ops.companiesHeld(b.id)).toEqual([{ id: two.id, name: "Zwei", claimed: false }]);
  expect(await ops.companyHeld(b.id, two.id)).toMatchObject({ claimed: false, taken: true });
  expect(await ops.companyHeld(me.id, two.id)).toMatchObject({ claimed: true, taken: false });
  expect((await ops.companiesWaiting(b.id)).map((w) => w.id)).toEqual([had.id, two.id]);
  expect((await ops.exportWorkspace({ workspaceId: two.id, actor: "human:Gil2", locale: "de" })).workspace.takenBy).toBeUndefined();
  // From then on its address, its deletion and who else opens it are theirs.
  const ctx = { workspaceId: two.id, actor: "human:Gil", locale: "de" as const };
  await expect(ops.companyAddressSet(ctx, "x@two.de")).rejects.toThrow(/own sign-in/);
  await expect(ops.companyRemove(me, two.id)).rejects.toThrow(/own sign-in/);
  await expect(ops.companyRelease(ctx, me.id)).rejects.toThrow(/own account/);
  expect(await ops.companyOffer(b)).toMatchObject({ workspaceId: three.id });
  await ops.companyDecline(b, two.id); // not the one on offer: nothing happens
  await ops.companyTakeOver(b, three.id);
  expect(await ops.companyOffer(b)).toBeNull();

  // Their account goes: what they took over goes back to who opened it; what nobody else opens has to go first.
  await ops.companyRelease({ ...ctx, actor: "human:Gil2" }, b.id);
  expect(await ops.companyHeld(me.id, two.id)).toBeNull();
  await expect(ops.companiesLetGo(b)).rejects.toThrow(/Zwei/);
  await ops.companyRemove(b, two.id);
  expect(await ops.getWorkspace(two.id)).toBeFalsy();
  await ops.companiesLetGo(b);
  expect(await ops.companiesHeld(b.id)).toEqual([]);
  expect(await ops.companyHeld(me.id, three.id)).toMatchObject({ claimed: false });
  expect(await ops.journalQuery(three.id, { type: "company.handed_back", limit: 5 })).toHaveLength(1);
  expect((await ops.journalVerify(three.id)).intact).toBe(true);
});

test("Several companies: a second company for a new address does not replace the first one it took over", async () => {
  const me = person("Hal", "hal@one.de");
  await ops.ensureWorkspace(me, "de");
  const b = person("Hal2", "hal@two.de");
  const two = await ops.companyOpen(me, { name: "Zwei", email: "hal@two.de" });
  const three = await ops.companyOpen(me, { name: "Drei", email: "hal@two.de" });
  await ops.companyTakeOver(b, two.id);
  await ops.companyTakeOver(b, three.id);
  expect((await ops.ownWorkspace(b.id))!.id).toBe(two.id);
  expect((await ops.companiesHeld(b.id)).map((w) => w.id)).toEqual([three.id]);
  // Both people's phones hear about it.
  for (const [who, ws, token] of [[me, (await ops.ownWorkspace(me.id))!.id, "ExponentPushToken[bothhearone1]"], [b, two.id, "ExponentPushToken[bothhearone2]"]] as const)
    await ops.appDeviceRegister({ workspaceId: ws, actor: `human:${who.name}`, locale: "de" }, who.id, { token, platform: "ios" });
  const told: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (!String(url).startsWith("https://exp.host/")) return realFetch(url, init);
    const batch = JSON.parse(String(init.body)) as { to: string }[];
    told.push(...batch.map((m) => m.to));
    return new Response(JSON.stringify({ data: batch.map(() => ({ status: "ok" })) }));
  }) as typeof fetch;
  try {
    await ops.itemCreate({ workspaceId: three.id, actor: "agent:Grok", locale: "de" }, { direction: "to_human", kind: "approval", title: "Beide?" });
  } finally {
    globalThis.fetch = realFetch;
  }
  expect(told.sort()).toEqual(["ExponentPushToken[bothhearone1]", "ExponentPushToken[bothhearone2]"]);
});
