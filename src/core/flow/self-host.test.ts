import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getDb, schema as s } from "@/db";
import { every } from "../clock";
import * as ops from "../ops";
import { effectivePlan } from "../plans";

const PASSWORD = "a long first password";
let n = 0;
const company = async () => { n += 1; return ops.ensureWorkspace({ id: `sh-${n}`, email: `sh${n}@b.c`, name: "Sam" }); };
const tries = async (set: Partial<typeof s.logins.$inferInsert>) => (await getDb()).update(s.logins).set(set).where(eq(s.logins.userId, ops.LOGIN.owner));

beforeEach(() => {
  vi.stubEnv("SELF_HOST", "1");
  vi.stubEnv("SELF_HOST_ADMIN_EMAIL", "Owner@Example.com");
  vi.stubEnv("SELF_HOST_ADMIN_PASSWORD", PASSWORD);
});
afterEach(() => vi.unstubAllEnvs());

test("The one account comes from the settings: signed in with, changed there, and never in the cloud", async () => {
  expect(await ops.loginSetup()).toBe("created");
  expect(await ops.loginSetup()).toBe("unchanged");
  expect(await ops.loginCheck(" owner@example.COM ", PASSWORD)).toEqual({ user: { id: ops.LOGIN.owner, email: "owner@example.com", name: null, verified: true } });
  expect(await ops.loginCheck("owner@example.com", "not it at all")).toEqual({ refused: "wrong" });
  expect(await ops.loginCheck("stranger@example.com", PASSWORD)).toEqual({ refused: "wrong" });
  const [row] = await (await getDb()).select().from(s.logins);
  expect(JSON.stringify(row)).not.toContain(PASSWORD);

  // A new password in the settings: the old one is void, and so is a session begun with it.
  const before = new Date(Date.now() - 5000);
  await tries({ changedAt: new Date(Date.now() - 60_000) });
  expect(await ops.loginHolds(ops.LOGIN.owner, before)).toBe(true);
  vi.stubEnv("SELF_HOST_ADMIN_PASSWORD", "a long second password");
  expect(await ops.loginSetup()).toBe("changed");
  expect(await ops.loginHolds(ops.LOGIN.owner, before)).toBe(false);
  expect(await ops.loginHolds(ops.LOGIN.owner, new Date())).toBe(true);
  expect(await ops.loginHolds("someone-else", new Date())).toBe(false);
  expect(await ops.loginCheck("owner@example.com", PASSWORD)).toEqual({ refused: "wrong" });
  expect(await ops.loginCheck("owner@example.com", "a long second password")).toHaveProperty("user");

  vi.stubEnv("SELF_HOST_ADMIN_PASSWORD", "short");
  await expect(ops.loginSetup()).rejects.toThrow(/at least 12/);
  vi.stubEnv("SELF_HOST", "");
  expect(await ops.loginSetup()).toBeNull();
  expect(await ops.loginCheck("owner@example.com", "a long second password")).toEqual({ refused: "wrong" });
});

test("Guessing is slowed down, also many at once, and the right password works again after the wait", async () => {
  await ops.loginSetup();
  await tries({ failures: 0, lastTryAt: null });
  const answers = await Promise.all(Array.from({ length: 9 }, () => ops.loginCheck("owner@example.com", "wrong password")));
  expect(answers.filter((a) => "refused" in a && a.refused === "wrong")).toHaveLength(ops.LOGIN.free);
  expect(answers.filter((a) => "refused" in a && a.refused === "wait")).toHaveLength(9 - ops.LOGIN.free);
  await tries({ failures: 1000, lastTryAt: new Date(Date.now() - (ops.LOGIN.maxWaitSeconds - 10) * 1000) });
  expect(await ops.loginCheck("owner@example.com", PASSWORD)).toEqual({ refused: "wait" });
  await tries({ lastTryAt: new Date(Date.now() - (ops.LOGIN.maxWaitSeconds + 10) * 1000) });
  expect(await ops.loginCheck("owner@example.com", PASSWORD)).toHaveProperty("user");
  expect((await (await getDb()).select().from(s.logins))[0].failures).toBe(0);
});

test("The owner gives others an account by a link; it counts once, and closing one stops the person and their AI", async () => {
  await ops.loginSetup();
  const mine = await ops.ensureWorkspace({ id: ops.LOGIN.owner, email: "owner@example.com" });
  const ctx = { workspaceId: mine.id, actor: "human:Owner" };
  await expect(ops.loginInvite(ctx, "somebody", "mia@example.com")).rejects.toThrow(/whoever runs this server/);
  await expect(ops.loginList("somebody")).rejects.toThrow(/whoever runs this server/);
  await expect(ops.loginInvite(ctx, ops.LOGIN.owner, "Owner@example.com")).rejects.toThrow(/your own address/);
  const first = await ops.loginInvite(ctx, ops.LOGIN.owner, "Mia@Example.com");
  const { code } = await ops.loginInvite(ctx, ops.LOGIN.owner, "mia@example.com");
  expect(await ops.loginInvited(first.code), "a new link replaces the one before").toBeNull();
  expect(await ops.loginInvited(code)).toBe("mia@example.com");
  expect(await ops.loginCheck("mia@example.com", "")).toEqual({ refused: "wrong" });
  await expect(ops.loginAccept(code, "short")).rejects.toThrow(/at least 12/);
  const both = await Promise.all([ops.loginAccept(code, "the password of Mia"), ops.loginAccept(code, "someone else's try")]);
  expect(both.filter(Boolean)).toHaveLength(1);
  const mia = both.find(Boolean)!;
  expect(mia).toMatchObject({ email: "mia@example.com", verified: true });
  expect(mia.id).not.toBe(ops.LOGIN.owner);
  const password = both[0] ? "the password of Mia" : "someone else's try";
  expect(await ops.loginCheck("mia@example.com", password)).toMatchObject({ user: { id: mia.id } });
  expect((await ops.loginList(ops.LOGIN.owner)).map((l) => [l.email, l.state])).toEqual([["mia@example.com", "open"]]);
  // Nothing readable of the link or the address is kept where it does not belong.
  expect(JSON.stringify(await (await getDb()).select().from(s.logins))).not.toContain(code);
  expect(JSON.stringify(await (await getDb()).select().from(s.journal).where(eq(s.journal.workspaceId, mine.id)))).not.toContain("mia@example.com");

  // A forgotten password: the old one holds until the link is used.
  const again = await ops.loginInvite(ctx, ops.LOGIN.owner, "mia@example.com");
  expect(await ops.loginCheck("mia@example.com", password)).toHaveProperty("user");
  expect(await ops.loginAccept(again.code, "the second one of Mia")).toMatchObject({ id: mia.id });
  expect(await ops.loginCheck("mia@example.com", password)).toEqual({ refused: "wrong" });

  const hers = await ops.ensureWorkspace(mia);
  const token = await ops.createAgentToken({ workspaceId: hers.id, actor: "human:Mia" }, "Claude");
  expect(await ops.resolveAgentToken(token)).toBeTruthy();
  await expect(ops.loginClose(ctx, mia.id, ops.LOGIN.owner)).rejects.toThrow(/whoever runs/);
  await expect(ops.loginClose(ctx, ops.LOGIN.owner, ops.LOGIN.owner)).rejects.toThrow(/no such account/);
  await ops.loginClose(ctx, ops.LOGIN.owner, mia.id);
  expect(await ops.loginHolds(mia.id, new Date())).toBe(false);
  expect(await ops.loginCheck("mia@example.com", "the second one of Mia")).toEqual({ refused: "wrong" });
  expect(await ops.resolveAgentToken(token)).toBeNull();
  const back = await ops.loginInvite(ctx, ops.LOGIN.owner, "mia@example.com");
  expect(await ops.loginAccept(back.code, "the third one of Mia")).toMatchObject({ id: mia.id });
  expect(await ops.resolveAgentToken(token)).toBeTruthy();
  expect((await ops.ensureWorkspace(mia)).id).toBe(hers.id);

  // An old link does not count, and the owner cannot be moved onto her address.
  const late = await ops.loginInvite(ctx, ops.LOGIN.owner, "late@example.com");
  await (await getDb()).update(s.logins).set({ inviteUntil: new Date(Date.now() - 1000) }).where(eq(s.logins.email, "late@example.com"));
  expect(await ops.loginInvited(late.code)).toBeNull();
  expect(await ops.loginAccept(late.code, "a long enough one")).toBeNull();
  vi.stubEnv("SELF_HOST_ADMIN_EMAIL", "mia@example.com");
  await expect(ops.loginSetup()).rejects.toThrow(/invited account/);
  await ops.accountDelete({ id: mia.id, email: mia.email, name: null }, hers.id);
  expect((await ops.loginList(ops.LOGIN.owner)).map((l) => l.email)).toEqual(["late@example.com"]);
  vi.stubEnv("SELF_HOST", "");
  await expect(ops.loginInvite(ctx, ops.LOGIN.owner, "x@example.com")).rejects.toThrow(/whoever runs/);
});

test("Someone with an account in the cloud's Firebase project does not get in", async () => {
  const { userFromFirebaseToken } = await import("@/lib/session");
  await expect(userFromFirebaseToken("whatever")).rejects.toThrow("Firebase is not configured");
});

test("No package holds: no limit, no trial, no credits, no Pro; in the cloud all of them as before", async () => {
  const ws = await company();
  expect(ws.trialUntil).toBeNull();
  expect(await ops.termsAccepted("sh-unknown")).toBe(true);
  const usage = await ops.planUsage(ws.id);
  for (const kind of ["objects", "sources", "mailboxes", "storage"] as const) expect(ops.planHasRoom({ ...usage, [kind]: { ...usage[kind], used: 1e12 } }, kind), kind).toBe(true);
  expect(usage.credits.left).toBe(Infinity);
  expect(usage.advisor.left).toBe(Infinity);
  expect(usage.addressMail.limit).toBe(Infinity);
  expect(JSON.parse(JSON.stringify(usage)).objects.limit).toBeNull();
  expect(await ops.historyStart(ws.id)).toBeNull();
  expect(await ops.proOffer(ws, ws.ownerId)).toBeNull();
  const ctx = { workspaceId: ws.id, actor: "human:Sam" };
  expect(await ops.creditSpend(ctx, "whatsapp")).toBe(true);
  expect(await (await getDb()).select().from(s.creditEntries).where(eq(s.creditEntries.workspaceId, ws.id))).toEqual([]);
  // More systems than either package has.
  for (let i = 0; i < 7; i++) await ops.sourceCreate(ctx, `shop-${i}`);

  vi.stubEnv("SELF_HOST", "");
  const cloud = await company();
  expect(cloud.trialUntil).toBeInstanceOf(Date);
  expect(await ops.termsAccepted(cloud.ownerId)).toBe(false);
  expect(effectivePlan({ plan: "start", trialUntil: null })).toMatchObject({ name: "Free", objects: 200 });
  expect(await ops.proOffer(cloud, cloud.ownerId)).not.toBeNull();
});

test("In production files lie on the local disk, and only here", async () => {
  const { getObject, putObject, storageAvailable } = await import("@/lib/storage");
  const dir = mkdtempSync(path.join(tmpdir(), "sideoffice-files-"));
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("FILES_DIR", dir);
  expect(storageAvailable()).toBe(true);
  await putObject("ws/a.txt", new TextEncoder().encode("hello"), "text/plain");
  expect(new TextDecoder().decode(await getObject("ws/a.txt"))).toBe("hello");
  vi.stubEnv("SELF_HOST", "");
  expect(storageAvailable()).toBe(false);
  rmSync(dir, { recursive: true });
});

test("A start that fails ends the process, so Docker starts it again", async () => {
  const { selfHostStart } = await import("../self-host-start");
  const exit = vi.spyOn(process, "exit").mockImplementation((() => {}) as never);
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  await selfHostStart(() => Promise.reject(new Error("CONNECT_TIMEOUT")));
  expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  expect(said).toHaveBeenCalled();
  exit.mockRestore();
  said.mockRestore();
});

test("Cookies need https, but for a self-hosted server whose own address is http", async () => {
  const { secureCookies } = await import("@/lib/session");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_URL", "http://localhost:3000");
  expect(secureCookies()).toBe(false);
  vi.stubEnv("APP_URL", "https://office.example.com");
  expect(secureCookies()).toBe(true);
  vi.stubEnv("SELF_HOST", "");
  vi.stubEnv("APP_URL", "http://localhost:3000");
  expect(secureCookies()).toBe(true);
});

test("The clock beats again and again, never two at once, and goes on after a failure", async () => {
  let running = 0, most = 0, beats = 0;
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  const stop = every("test", 1, async () => {
    most = Math.max(most, ++running);
    beats += 1;
    await new Promise((r) => setTimeout(r, 5));
    running -= 1;
    if (beats === 2) throw new Error("once");
  }, 0);
  await vi.waitFor(() => expect(beats).toBeGreaterThan(3));
  stop();
  expect(most).toBe(1);
  expect(quiet).toHaveBeenCalledOnce();
  quiet.mockRestore();
});

test("The cloud's own pages lead to the desk; help and library stay, without the packages", async () => {
  const { proxy } = await import("@/proxy");
  const { NextRequest } = await import("next/server");
  const { DOC_PAGES, docFor, docIndex, docMarkdown } = await import("@/docs");
  const to = (p: string) => proxy(new NextRequest(`https://office.example.com${p}`)).headers.get("location");
  for (const p of ["/", "/de", "/pricing", "/en/pricing", "/imprint", "/de/terms", "/how-it-works", "/with/claude"]) expect(to(p), p).toBe("https://office.example.com/desk");
  for (const p of ["/desk", "/login", "/docs", "/de/docs/rules", "/library", "/oauth/authorize"]) expect(to(p), p).toBeNull();
  expect(await docFor("packages", "en")).toBeNull();
  for (const l of ["en", "de"] as const) for (const p of DOC_PAGES.filter((p) => p.key !== "packages")) expect(docMarkdown((await docFor(p.key, l))!), p.key).not.toMatch(/Railway|Firebase|imprint|Impressum/);
  expect(docMarkdown((await docFor("faq", "en"))!)).toContain("Everything lies on the server");
  expect(docIndex("de").flatMap((g) => g.pages.map((p) => p.key))).not.toContain("packages");
  for (const page of DOC_PAGES.filter((p) => p.key !== "packages")) for (const l of ["en", "de"] as const) expect(docMarkdown((await docFor(page.key, l))!), page.key).not.toMatch(/\bPro\b/);
  vi.stubEnv("SELF_HOST", "");
  expect(to("/")).toBeNull();
  expect(await docFor("packages", "en")).not.toBeNull();
  expect(docMarkdown((await docFor("faq", "en"))!)).toMatch(/Railway/);
  expect(docMarkdown((await docFor("faq", "en"))!)).not.toContain("Everything lies on the server");
});

test("Nothing in the root of the repository makes Railway build the cloud from the self-hosted image", () => {
  for (const f of ["Dockerfile", "dockerfile", ".dockerignore", "docker-compose.yml", "compose.yml"]) expect(existsSync(f), f).toBe(false);
  // The committed .env holds the cloud's Firebase configuration, and docker/.env the secrets.
  expect(readFileSync("docker/Dockerfile.dockerignore", "utf8")).toMatch(/^\*\*\/\.env\*$/m);
  expect(readFileSync(".gitignore", "utf8")).toMatch(/^\/docker\/\.env$/m);
});

test("The phone app signs in with a token of this server, which signing out, a new password and deleting the account end", async () => {
  await ops.loginSetup();
  await tries({ failures: 0, lastTryAt: null });
  const session = await import("@/app/api/app/session/route");
  const me = await import("@/app/api/app/me/route");
  const account = await import("@/app/api/app/account/route");
  const none = { params: Promise.resolve({}) };
  const call = (path: string, method: string, body?: unknown, token?: string) => new Request(`https://office.example/api/app/${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const signIn = async (password: string, email = "owner@example.com") => session.POST(call("session", "POST", { email, password }));
  const home = async (token: string) => (await me.GET(call("me", "GET", undefined, token), none)).status;

  expect(await (await session.GET()).json()).toMatchObject({ sideoffice: true, own: true, api: expect.any(Number) });
  expect((await signIn("not it at all")).status).toBe(401);
  expect((await session.POST(call("session", "POST", { email: 1 }))).status).toBe(401);
  await tries({ failures: 1000, lastTryAt: new Date() });
  expect((await signIn(PASSWORD)).status).toBe(429);
  await tries({ failures: 0, lastTryAt: null });

  await ops.ensureWorkspace({ id: ops.LOGIN.owner, email: "owner@example.com" });
  const { token } = await (await signIn(PASSWORD)).json();
  const other = (await (await signIn(PASSWORD)).json()).token as string;
  expect(await home(token)).toBe(200);
  expect(await home("made-up")).toBe(401);
  expect(JSON.stringify(await (await getDb()).select().from(s.loginTokens))).not.toContain(token);
  // Signing out ends this phone alone.
  await session.DELETE(call("session", "DELETE", undefined, token));
  expect([await home(token), await home(other)]).toEqual([401, 200]);
  // One not opened for long has to sign in again, and only so many are kept.
  await (await getDb()).update(s.loginTokens).set({ lastSeenAt: new Date(Date.now() - (ops.LOGIN.phoneDays + 1) * 86_400_000) });
  expect(await home(other)).toBe(401);
  for (let i = 0; i < ops.LOGIN.phones + 2; i++) await ops.loginPhone("owner@example.com", PASSWORD);
  expect(await (await getDb()).select().from(s.loginTokens)).toHaveLength(ops.LOGIN.phones);

  // The phone hears about a decision until the password is changed; then it is out, and a lost one hears nothing more.
  const ctx = { workspaceId: (await ops.ownWorkspace(ops.LOGIN.owner))!.id, actor: "agent:Test" };
  const { token: kept } = await (await signIn(PASSWORD)).json();
  await ops.appDeviceRegister({ ...ctx, actor: "human:Owner" }, ops.LOGIN.owner, { token: "ExponentPushToken[selfhostselfhost]", platform: "ios" });
  const pushes: string[] = [];
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => { pushes.push(String(init.body)); return Response.json({ data: [{ status: "ok" }] }); });
  try {
    await ops.itemCreate(ctx, { direction: "to_human", kind: "approval", title: "One" });
    expect(pushes).toHaveLength(1);
    vi.stubEnv("APP_PUSH", "off");
    await ops.itemCreate(ctx, { direction: "to_human", kind: "approval", title: "Two" });
    expect(pushes).toHaveLength(1);
    vi.stubEnv("APP_PUSH", "");
    await tries({ changedAt: new Date(Date.now() + 5000) });
    await ops.itemCreate(ctx, { direction: "to_human", kind: "approval", title: "Three" });
    expect(pushes).toHaveLength(1);
    expect(await home(kept)).toBe(401);
  } finally {
    vi.unstubAllGlobals();
    await tries({ changedAt: new Date(Date.now() - 60_000) });
  }

  // Deleting the account wants a fresh sign-in, and ends every phone's.
  await (await getDb()).update(s.loginTokens).set({ createdAt: new Date(Date.now() - 6 * 60_000), lastSeenAt: new Date() });
  await tries({ changedAt: new Date(Date.now() - 3_600_000) });
  expect((await account.DELETE(call("account", "DELETE", {}, kept), none)).status).toBe(400);
  const { token: fresh } = await (await signIn(PASSWORD)).json();
  expect((await account.DELETE(call("account", "DELETE", {}, fresh), none)).status).toBe(200);
  expect(await ops.ownWorkspace(ops.LOGIN.owner)).toBeNull();
  expect(await (await getDb()).select().from(s.loginTokens)).toHaveLength(0);

  // The cloud has no such door, and takes no such token.
  vi.stubEnv("SELF_HOST", "");
  expect((await signIn(PASSWORD)).status).toBe(404);
  expect(await (await session.GET()).json()).toMatchObject({ own: false });
  expect(await home(fresh)).toBe(401);
});

test("The page about running it oneself, and what leads to it, is there only once the code is", async () => {
  vi.stubEnv("SELF_HOST", "");
  const { PUBLIC } = await import("@/lib/public-paths");
  const { sourceUrl } = await import("../source-code");
  vi.stubEnv("SOURCE_URL", undefined);
  expect(sourceUrl()).toMatch(/^https:\/\/github\.com\//);
  vi.stubEnv("SOURCE_URL", "");
  expect(PUBLIC.test("/open-source")).toBe(true);
  expect(sourceUrl()).toBeNull();
  vi.stubEnv("SOURCE_URL", "https://github.com/example/office");
  expect(sourceUrl()).toBe("https://github.com/example/office");
  const { proxy } = await import("@/proxy");
  const { NextRequest } = await import("next/server");
  vi.stubEnv("SELF_HOST", "1");
  expect(proxy(new NextRequest("https://office.example.com/de/open-source")).headers.get("location")).toBe("https://office.example.com/desk");
});
