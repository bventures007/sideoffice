import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { selfHost } from "../self-host";
import { type Ctx, OpsError, act, hash, msg } from "./base";
import { companiesOf } from "./companies";
import { freeText, journalWrite } from "./journal";
import { accountPause } from "./operator";

// ---------- The built-in sign-in of a self-hosted server (rule 44) ----------

/** `free` wrong tries cost nothing; from then on one waits, twice as long each time, at most `maxWaitSeconds`. */
export const LOGIN = { owner: "self-host-owner", minPassword: 12, free: 5, maxWaitSeconds: 60, linkDays: 7, /** A phone not opened for this long signs in again; and how many one person may have. */ phoneDays: 180, phones: 10 };

/** Written into each hash, so a later, stronger setting still reads the old ones. */
const COST = { log2N: 16, r: 8, p: 1 };
const derive = (password: string, salt: Buffer, c: typeof COST) =>
  new Promise<Buffer>((done, fail) => scrypt(password.normalize("NFKC"), salt, 32, { N: 2 ** c.log2N, r: c.r, p: c.p, maxmem: 256 * 2 ** c.log2N * c.r }, (e, key) => (e ? fail(e) : done(key))));

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return ["scrypt", COST.log2N, COST.r, COST.p, salt.toString("base64url"), (await derive(password, salt, COST)).toString("base64url")].join("$");
}

async function passwordFits(password: string, hash: string) {
  const [, log2N, r, p, salt, key] = hash.split("$");
  const want = Buffer.from(key, "base64url");
  return timingSafeEqual(await derive(password, Buffer.from(salt, "base64url"), { log2N: Number(log2N), r: Number(r), p: Number(p) }), want);
}

const address = (email: string) => email.trim().toLowerCase();

/**
 * Brings the owner's account in line with SELF_HOST_ADMIN_EMAIL and SELF_HOST_ADMIN_PASSWORD, when the server starts. The
 * two are what counts: a forgotten password is set anew by changing it there and starting again, which also ends every
 * session begun with the old one. There is no page to set a server up, so nobody can be first to a stranger's.
 */
export async function loginSetup() {
  if (!selfHost()) return null;
  const email = address(process.env.SELF_HOST_ADMIN_EMAIL ?? "");
  const password = process.env.SELF_HOST_ADMIN_PASSWORD ?? "";
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error("SELF_HOST_ADMIN_EMAIL has to be an email address");
  if (password.length < LOGIN.minPassword) throw new Error(`SELF_HOST_ADMIN_PASSWORD needs at least ${LOGIN.minPassword} characters`);
  const db = await getDb();
  const [have] = await db.select().from(s.logins).where(eq(s.logins.userId, LOGIN.owner));
  const [other] = await db.select({ userId: s.logins.userId }).from(s.logins).where(and(eq(s.logins.email, email), ne(s.logins.userId, LOGIN.owner)));
  if (other) throw new Error("SELF_HOST_ADMIN_EMAIL is the address of an invited account on this server; use another one");
  if (have?.passwordHash && (await passwordFits(password, have.passwordHash))) {
    if (have.email === email) return "unchanged" as const;
    await db.update(s.logins).set({ email }).where(eq(s.logins.userId, LOGIN.owner));
  } else {
    const fresh = { email, passwordHash: await hashPassword(password), changedAt: new Date(), failures: 0, lastTryAt: null };
    await db.insert(s.logins).values({ userId: LOGIN.owner, ...fresh }).onConflictDoUpdate({ target: s.logins.userId, set: fresh });
  }
  await db.update(s.users).set({ email }).where(eq(s.users.id, LOGIN.owner));
  return have ? ("changed" as const) : ("created" as const);
}

export type LoginAnswer = { user: { id: string; email: string; name: null; verified: true } } | { refused: "wrong" | "wait" };

let nobody: Promise<string> | null = null;

/**
 * Checks an address and a password. A try is counted before the password is looked at, in one statement, so many at
 * once get no further than one after the other; while one has to wait, not even the right password is looked at.
 */
export async function loginCheck(emailGiven: string, password: string): Promise<LoginAnswer> {
  if (!selfHost()) return { refused: "wrong" };
  const db = await getDb();
  const [known] = await db.select({ userId: s.logins.userId, open: sql<boolean>`${s.logins.passwordHash} is not null` }).from(s.logins).where(eq(s.logins.email, address(emailGiven)));
  if (!known?.open) {
    // As slow as a real check, so the time says nothing about which address is the right one.
    await passwordFits(password, await (nobody ??= hashPassword(randomBytes(16).toString("hex"))));
    return { refused: "wrong" };
  }
  const wait = sql`make_interval(secs => least(${LOGIN.maxWaitSeconds}::float8, power(2, least(${s.logins.failures} - ${LOGIN.free}, 10))::float8))`;
  const [row] = await db
    .update(s.logins)
    .set({ failures: sql`${s.logins.failures} + 1`, lastTryAt: sql`now()` })
    .where(sql`${s.logins.userId} = ${known.userId} and (${s.logins.failures} < ${LOGIN.free} or ${s.logins.lastTryAt} is null or ${s.logins.lastTryAt} < now() - ${wait})`)
    .returning();
  if (!row) return { refused: "wait" };
  if (!row.passwordHash || !(await passwordFits(password, row.passwordHash))) return { refused: "wrong" };
  await db.update(s.logins).set({ failures: 0 }).where(eq(s.logins.userId, row.userId));
  return { user: { id: row.userId, email: row.email, name: null, verified: true } };
}

/** Whether a session begun then still counts: a changed password ends every one from before, and closing the account all of them. */
export async function loginHolds(userId: string, since: Date | undefined) {
  const db = await getDb();
  const [row] = await db.select({ changedAt: s.logins.changedAt }).from(s.logins).where(and(eq(s.logins.userId, userId), sql`${s.logins.passwordHash} is not null`));
  // A session knows the second it began, no finer.
  return Boolean(row && since && since.getTime() >= Math.floor(row.changedAt.getTime() / 1000) * 1000);
}

// ---------- The phone app, signed in to this server ----------

/** Signs a phone in: the same check and the same brake as the page, answered with a token the app keeps. It is stored as a hash. */
export async function loginPhone(email: string, password: string): Promise<{ token: string } | { refused: "wrong" | "wait" }> {
  const answer = await loginCheck(email, password);
  if ("refused" in answer) return answer;
  const userId = answer.user.id;
  const db = await getDb();
  const token = randomBytes(32).toString("base64url");
  await db.insert(s.loginTokens).values({ tokenHash: hash(token), userId, createdAt: new Date() });
  // The phones not seen for longest make room, and what ran out goes.
  const kept = await db.select({ h: s.loginTokens.tokenHash }).from(s.loginTokens).where(eq(s.loginTokens.userId, userId)).orderBy(desc(s.loginTokens.lastSeenAt), desc(s.loginTokens.createdAt)).limit(1000);
  const drop = kept.slice(LOGIN.phones).map((r) => r.h);
  if (drop.length) await db.delete(s.loginTokens).where(inArray(s.loginTokens.tokenHash, drop));
  await db.delete(s.loginTokens).where(lt(s.loginTokens.lastSeenAt, phoneIdle()));
  return { token };
}

const phoneIdle = () => new Date(Date.now() - LOGIN.phoneDays * 86_400_000);

/** Who a phone's token stands for, or null. A changed password and a closed account end it like any session (`loginHolds`). */
export async function loginPhoneUser(token: string) {
  if (!selfHost()) return null;
  const db = await getDb();
  const [row] = await db
    .select({ userId: s.loginTokens.userId, createdAt: s.loginTokens.createdAt, lastSeenAt: s.loginTokens.lastSeenAt, email: s.logins.email })
    .from(s.loginTokens)
    .innerJoin(s.logins, eq(s.logins.userId, s.loginTokens.userId))
    .where(and(eq(s.loginTokens.tokenHash, hash(token)), gt(s.loginTokens.lastSeenAt, phoneIdle())));
  if (!row || !(await loginHolds(row.userId, row.createdAt))) return null;
  // Once an hour is enough to know that the phone is still there.
  if (row.lastSeenAt.getTime() < Date.now() - 3_600_000) await db.update(s.loginTokens).set({ lastSeenAt: new Date() }).where(eq(s.loginTokens.tokenHash, hash(token)));
  return { id: row.userId, email: row.email, name: null, verified: true, signedInAt: row.createdAt };
}

/** The phone signs out: its token is void at once. */
export async function loginPhoneEnd(token: string) {
  if (!selfHost()) return;
  const db = await getDb();
  await db.delete(s.loginTokens).where(eq(s.loginTokens.tokenHash, hash(token)));
}

/**
 * Of these phones, those whose person signed in there since their password was last set, so a lost phone also stops
 * hearing about decisions once the password is changed or the account closed. In the cloud all of them.
 */
async function loginPhonesHeld<T extends { userId: string; lastSeenAt: Date }>(phones: T[]): Promise<T[]> {
  if (!selfHost() || !phones.length) return phones;
  const held = await Promise.all(phones.map((p) => loginHolds(p.userId, p.lastSeenAt)));
  return phones.filter((_, i) => held[i]);
}

// ---------- Further accounts, by a link the owner hands on ----------

function ownerOnly(userId: string) {
  if (!selfHost() || userId !== LOGIN.owner) throw new OpsError("Only whoever runs this server decides who has an account on it.");
}

/** The other accounts of this server, for its owner: open, still waiting for their person, or closed. Never what is in them. */
export async function loginList(userId: string) {
  ownerOnly(userId);
  const db = await getDb();
  const rows = await db.select().from(s.logins).where(ne(s.logins.userId, LOGIN.owner)).orderBy(asc(s.logins.email)).limit(500);
  return rows.map((r) => ({ userId: r.userId, email: r.email, state: r.passwordHash ? ("open" as const) : r.inviteHash ? ("invited" as const) : ("closed" as const), linkUntil: r.inviteHash ? r.inviteUntil : null }));
}

/**
 * A link with which a person sets their password: for a new account, for one whose password is forgotten, or to open a
 * closed one again. There is no mail server to count on, so the owner hands it on; it is shown once and kept as a hash.
 * Each person has a company of their own here, which the owner does not see in the app.
 */
export const loginInvite = act(async function loginInvite(ctx: Ctx, userId: string, emailGiven: string) {
  ownerOnly(userId);
  const email = address(emailGiven);
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+$/.test(email)) throw new OpsError("That is not an email address.");
  const db = await getDb();
  const code = randomBytes(32).toString("base64url"), until = new Date(Date.now() + LOGIN.linkDays * 86_400_000);
  const link = { inviteHash: hash(code), inviteUntil: until };
  const [row] = await db.insert(s.logins).values({ userId: `self-host-${randomUUID()}`, email, ...link }).onConflictDoUpdate({ target: s.logins.email, set: link, setWhere: ne(s.logins.userId, LOGIN.owner) }).returning();
  if (!row) throw new OpsError("That is your own address. Your password is set in the server's settings.");
  await journalWrite(ctx, "decision", msg(ctx).loginInvited, { email: freeText(email), until: until.toISOString() }, { type: "login.invited", refs: [{ kind: "login", key: row.userId }] });
  return { code, until };
});

/** The address a link is for, or null when it was used, ran out or was replaced. */
export async function loginInvited(code: string) {
  if (!selfHost()) return null;
  const db = await getDb();
  const [row] = await db.select({ email: s.logins.email }).from(s.logins).where(and(eq(s.logins.inviteHash, hash(code)), gt(s.logins.inviteUntil, new Date())));
  return row?.email ?? null;
}

/** Sets the password a link is for and signs its person in. Null when the link no longer counts. */
export async function loginAccept(code: string, password: string): Promise<{ id: string; email: string; name: null; verified: true } | null> {
  if (!(await loginInvited(code))) return null;
  if (password.length < LOGIN.minPassword) throw new OpsError(`The password needs at least ${LOGIN.minPassword} characters.`);
  const db = await getDb();
  const passwordHash = await hashPassword(password);
  // The link is taken in the same statement, so of two at once only one sets a password.
  const [row] = await db.update(s.logins).set({ passwordHash, changedAt: new Date(), failures: 0, lastTryAt: null, inviteHash: null, inviteUntil: null }).where(and(eq(s.logins.inviteHash, hash(code)), gt(s.logins.inviteUntil, new Date()))).returning();
  if (!row) return null;
  for (const id of await companiesOf(row.userId)) await accountPause(id, "system", false);
  return { id: row.userId, email: row.email, name: null, verified: true };
}

/**
 * Closes an account: its sessions end, its password and link are void, and its companies are paused, which also stops
 * the AIs connected to them. Nothing is deleted; a new link opens all of it again.
 */
export const loginClose = act(async function loginClose(ctx: Ctx, userId: string, target: string) {
  ownerOnly(userId);
  const db = await getDb();
  const [row] = await db.update(s.logins).set({ passwordHash: null, inviteHash: null, inviteUntil: null }).where(and(eq(s.logins.userId, target), ne(s.logins.userId, LOGIN.owner))).returning();
  if (!row) throw new OpsError("There is no such account.");
  for (const id of await companiesOf(target)) await accountPause(id, "system", true);
  await journalWrite(ctx, "decision", msg(ctx).loginClosed, { email: freeText(row.email) }, { type: "login.closed", refs: [{ kind: "login", key: target }] });
});

// Used by other areas.
export { loginPhonesHeld };
