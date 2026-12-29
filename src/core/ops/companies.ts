import { randomUUID } from "node:crypto";
import { and, asc, count, eq, isNull, or } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { effectivePlan } from "../plans";
import { PlanLimit } from "./plans";
import { type Ctx, OpsError, act, msg } from "./base";
import { accountIsNew } from "./coaches";
import { deleteWorkspace, normalEmail } from "./company";
import { productAccount } from "./product";
import { journalWrite, personal } from "./journal";
import { founderWaiting } from "./kpis";
import { HELD } from "./operator";
import { EMAIL, ensureWorkspace, getWorkspace, ownWorkspace } from "./workspace";

// ---------- Several companies of one person (rule 43) ----------

/** How many further companies one person may hold on any package: not a limit of one (`Plan.workspaces`), only the brake on a runaway. */
export const COMPANIES = { max: 100 };
type Person = { id: string; email: string | null; name: string | null; verified?: boolean };
const actorOf = (user: Person) => `human:${user.name ?? user.email ?? user.id}`;
/** Whether nobody has taken it over yet: it belongs to a made-up owner and to no other account, held by its opener alone. */
const unclaimed = (ws: { ownerId: string; takenBy: string | null }) => ws.ownerId.startsWith(HELD) && !ws.takenBy;
/** Whether someone other than this person has taken it over, so its address, its deletion and its accesses are theirs. */
const claimedFrom = (userId: string, ws: { ownerId: string; takenBy: string | null }) => !unclaimed(ws) && ws.takenBy !== userId;
/** The further companies a person works in: opened by them, or taken over beside an account they already had. */
const theirs = (userId: string) => or(eq(s.workspaces.heldBy, userId), eq(s.workspaces.takenBy, userId));

/** The companies that stand or fall with a person's sign-in: their own and the further ones nobody else signs in to. */
export async function companiesOf(userId: string) {
  const db = await getDb();
  const rows = await db.select({ id: s.workspaces.id, ownerId: s.workspaces.ownerId, takenBy: s.workspaces.takenBy }).from(s.workspaces).where(or(eq(s.workspaces.ownerId, userId), theirs(userId))).limit(1000);
  return rows.filter((w) => w.ownerId === userId || !claimedFrom(userId, w)).map((w) => w.id);
}

/** The address for a further company, or null when it is the opener's own: they open it with that one anyway. */
async function addressFor(address: string, openerId: string) {
  const mail = normalEmail(address);
  if (!EMAIL.test(mail)) throw new OpsError("That is not an email address.");
  const db = await getDb();
  const [opener] = await db.select({ email: s.users.email }).from(s.users).where(eq(s.users.id, openerId));
  return opener?.email && normalEmail(opener.email) === mail ? null : mail;
}

/**
 * A person opens a further company beside their own: a whole account of its own (its own data, trial and
 * AI, with the room of its opener's package, `planFor`), held by them (`heldBy`), so they switch to it without signing in again. `email` is the address that may take
 * it over later (`companyTakeOver`), new here or with an account already; it can be left out and set afterwards.
 */
export const companyOpen = act(async function companyOpen(user: Person, p: { name: string; email?: string }) {
  const own = await ownWorkspace(user.id);
  if (!own || own.access !== "active" || own.pausedAt) throw new OpsError("Open a further company once your own account has been let in.");
  const name = p.name.trim().slice(0, 80);
  if (!name) throw new OpsError("Give the company a name.");
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(s.workspaces).where(eq(s.workspaces.heldBy, user.id));
  const { workspaces, name: plan } = effectivePlan(own);
  if (workspaces !== null && n + 1 >= workspaces) throw new PlanLimit("companies", `The ${plan} package is for one company. Further companies come with Pro.`);
  if (n >= COMPANIES.max) throw new OpsError(`You can open at most ${COMPANIES.max} further companies.`);
  const email = p.email?.trim() ? await addressFor(p.email, user.id) : null;
  const created = await ensureWorkspace({ id: `${HELD}${randomUUID()}`, email: null, name: user.name }, own.locale);
  const [ws] = await db.update(s.workspaces).set({ name, heldBy: user.id, signInEmail: email }).where(eq(s.workspaces.id, created.id)).returning();
  const ctx: Ctx = { workspaceId: ws.id, actor: actorOf(user), locale: ws.locale };
  await journalWrite(ctx, "decision", msg(ctx).companyOpened(name), { name, address: email ? personal(null, email) : null }, { type: "company.opened" });
  return ws;
});

/** Whether a person's package lets them open one more company, for the button that says so before they begin. */
export async function companyMayOpen(user: { id: string }) {
  const own = await ownWorkspace(user.id);
  if (!own) return false;
  const { workspaces } = effectivePlan(own);
  if (workspaces === null) return true;
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(s.workspaces).where(eq(s.workspaces.heldBy, user.id));
  return n + 1 < workspaces;
}

/** The further companies a person opened or took over and still works in, oldest first; one the operator paused is left out. */
export async function companiesHeld(userId: string) {
  const db = await getDb();
  const rows = await db.select({ id: s.workspaces.id, name: s.workspaces.name, ownerId: s.workspaces.ownerId, takenBy: s.workspaces.takenBy }).from(s.workspaces).where(and(theirs(userId), isNull(s.workspaces.pausedAt))).orderBy(asc(s.workspaces.createdAt)).limit(2 * COMPANIES.max);
  return rows.map((w) => ({ id: w.id, name: w.name, claimed: claimedFrom(userId, w) }));
}

/**
 * Every company a person works in, their own first, each with how much waits for them there (`founderWaiting`, the
 * desk's count): what the phone app offers to switch between, and what the number on its icon adds up. Never a sandbox.
 */
export async function companiesWaiting(userId: string) {
  const own = await ownWorkspace(userId);
  const all = [...(own ? [{ id: own.id, name: own.name }] : []), ...(await companiesHeld(userId))];
  return Promise.all(all.map(async (w) => ({ id: w.id, name: w.name, waiting: (await founderWaiting(w.id)).count })));
}

/**
 * One of them, for working in it: only while this person holds it and it is not paused. `claimed`: someone else has
 * taken it over; `taken`: this person has, beside the account they already had.
 */
export async function companyHeld(userId: string, workspaceId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) return null;
  const db = await getDb();
  const [ws] = await db.select().from(s.workspaces).where(and(eq(s.workspaces.id, workspaceId), theirs(userId), isNull(s.workspaces.pausedAt)));
  return ws ? { workspace: ws, claimed: claimedFrom(userId, ws), taken: ws.takenBy === userId } : null;
}

/** Who else opens this company from their own account, for its owner to see; null when nobody does. */
export async function companyHolder(workspaceId: string) {
  const db = await getDb();
  const [row] = await db.select({ name: s.users.name, email: s.users.email }).from(s.workspaces).innerJoin(s.users, eq(s.users.id, s.workspaces.heldBy)).where(eq(s.workspaces.id, workspaceId));
  return row ?? null;
}

/** Sets, changes or (empty) takes away the address that may sign in to a further company, until someone did. */
export const companyAddressSet = act(async function companyAddressSet(ctx: Ctx, address: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder decides who signs in to a company.");
  const ws = await getWorkspace(ctx.workspaceId);
  if (!ws?.heldBy || !unclaimed(ws)) throw new OpsError("This company already has its own sign-in.");
  const email = address.trim() ? await addressFor(address, ws.heldBy) : null;
  if (address.trim() && !email) throw new OpsError("You already open this company with that address. Give another one, or leave it empty.");
  if (email === ws.signInEmail) return;
  const db = await getDb();
  await db.update(s.workspaces).set({ signInEmail: email }).where(eq(s.workspaces.id, ws.id));
  await journalWrite(ctx, "decision", msg(ctx).companyAddressSet(Boolean(email)), { address: email ? personal(null, email) : null, before: ws.signInEmail ? personal(null, ws.signInEmail) : null }, { type: "company.address_set" });
});

/**
 * The company waiting for the address a person signed in with, and who opened it: asked on every visit, so one
 * indexed lookup; with several the oldest. Only for an address the sign-in provider vouches for. `adds`: the person
 * works here already, so it comes beside what they have; else it becomes their account. It is never taken over by
 * itself: whoever opened it keeps access, so the person has to say yes.
 */
export async function companyOffer(user: Person) {
  if (!user.verified || !user.email) return null;
  const db = await getDb();
  const [ws] = await db.select().from(s.workspaces).where(and(eq(s.workspaces.signInEmail, normalEmail(user.email)), isNull(s.workspaces.pausedAt), isNull(s.workspaces.takenBy))).orderBy(asc(s.workspaces.createdAt)).limit(1);
  if (!ws || !unclaimed(ws) || ws.heldBy === user.id) return null;
  const own = await ownWorkspace(user.id);
  // An empty account makes way, but never a company someone opened for them: that is one of the several they get.
  const adds = Boolean(own && (own.heldBy || !(await accountIsNew(own))));
  if (adds) {
    if (own!.access !== "active" || own!.pausedAt) return null;
    const [{ n }] = await db.select({ n: count() }).from(s.workspaces).where(eq(s.workspaces.takenBy, user.id));
    if (n >= COMPANIES.max) return null;
  }
  const by = await companyHolder(ws.id);
  return { workspaceId: ws.id, company: ws.name, by: by?.name ?? null, byEmail: by?.email ?? null, adds };
}

/** The offer a yes or no was given to: still open, and the same company the person was shown. */
async function offerOf(user: Person, workspaceId: string) {
  const offer = await companyOffer(user);
  return offer?.workspaceId === workspaceId ? offer : null;
}

/** Someone who works here already takes it beside what they have: their account stays, and they switch between the two. */
const add = act(async function companyAdd(user: Person, workspaceId: string) {
  const db = await getDb();
  const [ws] = await db.update(s.workspaces).set({ takenBy: user.id, signInEmail: null }).where(and(eq(s.workspaces.id, workspaceId), eq(s.workspaces.signInEmail, normalEmail(user.email!)), isNull(s.workspaces.takenBy))).returning();
  if (!ws) throw new OpsError("This company is no longer waiting for you.");
  const ctx: Ctx = { workspaceId: ws.id, actor: actorOf(user), locale: ws.locale };
  await journalWrite(ctx, "decision", msg(ctx).companyTakenOver, { heldBy: ws.heldBy, takenBy: user.id }, { type: "company.taken_over" });
  return ws;
});

const claim = act(async function companyClaim(user: Person, workspaceId: string, ownerId: string) {
  const db = await getDb();
  await db.insert(s.users).values({ id: user.id, email: user.email, name: user.name }).onConflictDoNothing();
  const [ws] = await db.update(s.workspaces).set({ ownerId: user.id, signInEmail: null }).where(and(eq(s.workspaces.id, workspaceId), eq(s.workspaces.ownerId, ownerId), isNull(s.workspaces.takenBy))).returning();
  if (!ws) throw new OpsError("This company is no longer waiting for you.");
  await db.delete(s.users).where(eq(s.users.id, ownerId));
  const ctx: Ctx = { workspaceId: ws.id, actor: actorOf(user), locale: ws.locale };
  await journalWrite(ctx, "decision", msg(ctx).companyTakenOver, { heldBy: ws.heldBy }, { type: "company.taken_over" });
  await productAccount(ws, { from: "company" });
  return ws;
});

/**
 * The person with the company's own address says yes: it is theirs, and who opened it keeps switching to it. It
 * becomes their account, for which an empty one made before makes way, as when a coach's company is taken over
 * (rule 41); an account in use stays, and the company comes beside it.
 */
export async function companyTakeOver(user: Person, workspaceId: string) {
  const offer = await offerOf(user, workspaceId);
  if (!offer) throw new OpsError("No company is waiting for this address.");
  if (offer.adds) return add(user, offer.workspaceId);
  const ws = await getWorkspace(offer.workspaceId);
  const own = await ownWorkspace(user.id);
  if (own) await deleteWorkspace(own.id, actorOf(user));
  return claim(user, ws.id, ws.ownerId);
}

/** "Not mine": the address no longer opens the company, which stays with who opened it. */
export const companyDecline = act(async function companyDecline(user: Person, workspaceId: string) {
  const offer = await offerOf(user, workspaceId);
  if (!offer) return;
  const db = await getDb();
  const [ws] = await db.update(s.workspaces).set({ signInEmail: null }).where(eq(s.workspaces.id, offer.workspaceId)).returning();
  const ctx: Ctx = { workspaceId: ws.id, actor: "system", locale: ws.locale };
  await journalWrite(ctx, "fact", msg(ctx).companyDeclined, { address: null, before: personal(null, normalEmail(user.email!)) }, { type: "company.address_set" });
});

/** Who took the company over ends that who opened it can switch to it. Before that there is no such person. */
export const companyRelease = act(async function companyRelease(ctx: Ctx, userId: string) {
  const ws = await getWorkspace(ctx.workspaceId);
  if (!ctx.actor.startsWith("human:") || (ws?.ownerId !== userId && ws?.takenBy !== userId)) throw new OpsError("Only the company's own account ends this.");
  if (!ws?.heldBy) return;
  const db = await getDb();
  await db.update(s.workspaces).set({ heldBy: null }).where(eq(s.workspaces.id, ws.id));
  await journalWrite(ctx, "decision", msg(ctx).companyReleased, { heldBy: null, before: ws.heldBy }, { type: "company.released" });
});

/** Erases a further company whole, as an account is. Once someone took it over, only they can. */
export async function companyRemove(user: Person, workspaceId: string) {
  const found = await companyHeld(user.id, workspaceId);
  if (!found) throw new OpsError("No such company.");
  if (found.claimed) throw new OpsError("This company has its own sign-in. Sign in with its address to delete it.");
  await deleteWorkspace(workspaceId, actorOf(user));
  const db = await getDb();
  await db.delete(s.users).where(eq(s.users.id, found.workspace.ownerId));
}

/**
 * Before a person's account goes: a further company nobody else can open would be left without anyone, so it has to be
 * deleted first. One they opened that someone took over carries on without them; one they took over goes back to who
 * opened it.
 */
export const companiesLetGo = act(async function companiesLetGo(user: Person) {
  const db = await getDb();
  const rows = await db.select().from(s.workspaces).where(theirs(user.id)).limit(2 * COMPANIES.max);
  const alone = rows.filter((w) => (w.takenBy === user.id ? !w.heldBy : unclaimed(w)));
  if (alone.length) throw new OpsError(`Delete your further companies first: ${alone.map((w) => w.name).join(", ")}.`);
  for (const ws of rows) {
    const ctx: Ctx = { workspaceId: ws.id, actor: actorOf(user), locale: ws.locale };
    const taken = ws.takenBy === user.id;
    await db.update(s.workspaces).set(taken ? { takenBy: null } : { heldBy: null }).where(eq(s.workspaces.id, ws.id));
    if (taken) await journalWrite(ctx, "decision", msg(ctx).companyHandedBack, { takenBy: null, before: user.id }, { type: "company.handed_back" });
    else await journalWrite(ctx, "decision", msg(ctx).companyReleased, { heldBy: null, before: user.id }, { type: "company.released" });
  }
});
