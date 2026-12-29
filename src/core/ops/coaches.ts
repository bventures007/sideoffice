import { type AccessArea, ACCESS_AREA_KEYS, type AccessScope } from "../access-scope";
import { getDb, schema as s, afterCommit } from "@/db";
import { eq, sql, count, and, ne, desc, inArray, asc, lte, gte } from "drizzle-orm";
import { coachContactValid, coachContactFromEnv } from "../coach-offer";
import { type Locale } from "@/i18n/locales";
import { randomUUID, randomBytes } from "node:crypto";
import { seal, open as unseal } from "@/lib/secretbox";
import { TRIAL } from "../plans";
import { platformMailConfigured, platformSend } from "../mail";
import { messages } from "../messages";
import { appUrl } from "../channels";
import { BRAND } from "@/core/brand";
import { type Ctx, OpsError, act, hash, msg } from "./base";
import { EMAIL, ensureWorkspace, getWorkspace, invitationCreate, invitationRevoke, ownWorkspace } from "./workspace";
import { PLAY, clock } from "./operator";
import { journalQuery, journalWrite, personal } from "./journal";
import { BACKUP_TABLES, deleteWorkspace, normalEmail } from "./company";
import { productAccount } from "./product";

// ---------- Coaches ----------

/** Ceilings of coaching: how long a prepared company's link holds, and how many seats one coach has. */
export const COACH = { inviteDays: 60, seats: 200 } as const;
/** What a coach keeps once the founder took the company over, until the founder says otherwise: sparring to write, the plan, tasks, figures and the journey to read. */
export const COACH_AREAS: AccessArea[] = ["sparring", "rules", "desk", "kpis", "journey"];
/** The owner of a company prepared by a coach and not taken over yet: nobody, held by the seat. */
export const PENDING = "pending-";
type CoachUser = { id: string; email: string | null; name: string | null; verified?: boolean };

/** The coaches the operator added, oldest first. */
export async function coachList() {
  const db = await getDb();
  return db.select().from(s.coaches).orderBy(s.coaches.addedAt).limit(500);
}

/** An operator lets someone coach, by the address they sign in with and the name a company's journal shows. Only an operator calls it; the caller checks that. */
export async function coachAdd(by: string, email: string, name: string) {
  const mail = normalEmail(email);
  if (!EMAIL.test(mail)) throw new OpsError("That is not an email address.");
  if (!name.trim()) throw new OpsError("Give the coach a name; it is what a company's journal shows.");
  const db = await getDb();
  await db.insert(s.coaches).values({ email: mail, name: name.trim().slice(0, 60), addedBy: normalEmail(by) }).onConflictDoUpdate({ target: s.coaches.email, set: { name: name.trim().slice(0, 60) } });
}

/** An operator takes someone off the coaches: their seats stop opening anything at once; the companies stay as they are. */
export async function coachRemove(by: string, email: string) {
  void by;
  const db = await getDb();
  await db.delete(s.coaches).where(eq(s.coaches.email, normalEmail(email)));
}

/**
 * Where a founder without a coach gets one (rule 41): what the operator set under /admin, else `COACH_CONTACT_URL`,
 * else nothing (the Sparring page then offers no button).
 */
export async function coachContact(): Promise<string | null> {
  const db = await getDb();
  const [row] = await db.select().from(s.operatorSettings).where(eq(s.operatorSettings.key, "coach_contact")).limit(1);
  return row ? coachContactValid(row.value) : coachContactFromEnv();
}

/** Only an operator sets where founders get a coach: an https page or a mailto address; empty takes it away again. The caller checks that. */
export async function coachContactSet(by: string, value: string) {
  const v = value.trim();
  const db = await getDb();
  if (!v) {
    await db.delete(s.operatorSettings).where(eq(s.operatorSettings.key, "coach_contact"));
    return null;
  }
  const ok = coachContactValid(v);
  if (!ok) throw new OpsError("Give an https address or a mailto: address, e.g. https://example.com/coaching or mailto:coaching@example.com.");
  await db.insert(s.operatorSettings).values({ key: "coach_contact", value: ok, updatedBy: normalEmail(by) })
    .onConflictDoUpdate({ target: s.operatorSettings.key, set: { value: ok, updatedBy: normalEmail(by), updatedAt: new Date() } });
  return ok;
}

/** Whether a signed-in person may coach: on the list, with an address the sign-in provider vouches for. */
export async function coachOf(user: { email: string | null; verified?: boolean } | null) {
  if (!user?.verified || !user.email) return null;
  const db = await getDb();
  const [row] = await db.select().from(s.coaches).where(eq(s.coaches.email, normalEmail(user.email))).limit(1);
  return row ?? null;
}

async function coachCheck(user: CoachUser) {
  const coach = await coachOf(user);
  if (!coach) throw new OpsError("Only a coach the operator added does this, signed in with that address.");
  return coach;
}

/** Whether a company holds nothing yet beyond what every new account starts with: it may then be replaced. */
async function accountIsNew(ws: { id: string; mandate: string | null }) {
  if (ws.mandate) return false;
  const db = await getDb();
  for (const [name, table] of Object.entries(BACKUP_TABLES)) {
    if (name === "contracts" || name === "journal" || name === "journalRefs") continue; // a new account has its starter contracts and the entry that it was created
    const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(table).where(eq(table.workspaceId, ws.id));
    if (row.n > 0) return false;
  }
  return true;
}

/**
 * A coach prepares a company for someone who has no account yet: a company that belongs to nobody (`pending-<seat>`),
 * which the coach works in fully, and a link that only the person with that address can take it over with. The code
 * is shown to the coach to send; it is never journalled.
 */
export const coachClientCreate = act(async function coachClientCreate(user: CoachUser, p: { company: string; email: string; locale: Locale }) {
  const coach = await coachCheck(user);
  const company = p.company.trim().slice(0, 80);
  if (!company) throw new OpsError("Give the company a name.");
  const inviteEmail = normalEmail(p.email);
  if (!EMAIL.test(inviteEmail)) throw new OpsError("Give the email address of the person the company is for.");
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(s.coachSeats).where(and(eq(s.coachSeats.coachUserId, user.id), ne(s.coachSeats.status, "ended")));
  if (n >= COACH.seats) throw new OpsError(`A coach has at most ${COACH.seats} companies.`);
  const seatId = randomUUID();
  const created = await ensureWorkspace({ id: `${PENDING}${seatId}`, email: null, name: coach.name }, p.locale);
  const [ws] = await db.update(s.workspaces).set({ name: company, access: "active" }).where(eq(s.workspaces.id, created.id)).returning();
  const code = randomBytes(18).toString("base64url");
  const [seat] = await db.insert(s.coachSeats).values({ id: seatId, workspaceId: ws.id, coachUserId: user.id, coachEmail: coach.email, coachName: coach.name, inviteEmail, codeHash: hash(code), codeSealed: seal(code), areas: COACH_AREAS }).returning();
  const ctx: Ctx = { workspaceId: ws.id, actor: `human:${coach.name}`, locale: ws.locale };
  await journalWrite(ctx, "decision", msg(ctx).coachPrepared(coach.name), { seatId, coach: coach.name, company, for: personal(null, inviteEmail) }, { type: "coach.prepared", refs: [{ kind: "coach_seat", key: seatId }] });
  return { seat, workspace: ws, code };
});

/** A coach's companies, the latest first: each with where it stands, the link while it is being prepared, and the next sparring. */
export async function coachSeats(userId: string) {
  const db = await getDb();
  const seats = await db.select({ seat: s.coachSeats, company: s.workspaces.name, locale: s.workspaces.locale }).from(s.coachSeats).innerJoin(s.workspaces, eq(s.workspaces.id, s.coachSeats.workspaceId)).where(and(eq(s.coachSeats.coachUserId, userId), ne(s.coachSeats.status, "ended"))).orderBy(desc(s.coachSeats.createdAt)).limit(COACH.seats);
  const ids = seats.map((r) => r.seat.workspaceId);
  const next = ids.length ? await db.select({ workspaceId: s.sparrings.workspaceId, id: s.sparrings.id, title: s.sparrings.title, at: s.sparrings.at, status: s.sparrings.status }).from(s.sparrings).where(and(inArray(s.sparrings.workspaceId, ids), ne(s.sparrings.status, "closed"))).orderBy(asc(s.sparrings.at)).limit(COACH.seats * 3) : [];
  return seats.map(({ seat, company }) => ({
    id: seat.id, workspaceId: seat.workspaceId, company, status: seat.status, inviteEmail: seat.inviteEmail, areas: seat.areas, createdAt: seat.createdAt, claimedAt: seat.claimedAt,
    ...(seat.status === "preparing" ? { code: unseal(seat.codeSealed), expired: seat.createdAt.getTime() + COACH.inviteDays * 86400_000 < Date.now() } : {}),
    nextSparring: next.find((x) => x.workspaceId === seat.workspaceId) ?? null,
  }));
}

/** A coach's seat with its company, for working in it: only their own, not ended, and only while they are still a coach. */
export async function coachSeatFor(user: CoachUser, seatId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(seatId) || !(await coachOf(user))) return null;
  const db = await getDb();
  const [seat] = await db.select().from(s.coachSeats).where(and(eq(s.coachSeats.id, seatId), eq(s.coachSeats.coachUserId, user.id), ne(s.coachSeats.status, "ended")));
  if (!seat) return null;
  const workspace = await getWorkspace(seat.workspaceId);
  return workspace ? { seat, workspace } : null;
}

/** The invitation behind a link: a company still being prepared, whose link has not run out; null otherwise. */
export async function coachInvite(code: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) return null;
  const db = await getDb();
  const [seat] = await db.select().from(s.coachSeats).where(and(eq(s.coachSeats.codeHash, hash(code)), eq(s.coachSeats.status, "preparing")));
  if (!seat || seat.createdAt.getTime() + COACH.inviteDays * 86400_000 < Date.now()) return null;
  const ws = await getWorkspace(seat.workspaceId);
  return ws ? { seat, company: ws.name, locale: ws.locale } : null;
}

/** Whether a signed-in person may take a prepared company over: the address it was made for, vouched for. Returns the reason, or null. */
export function coachInviteRefusal(seat: { inviteEmail: string }, user: { email: string | null; verified?: boolean }) {
  if (!user.email || normalEmail(user.email) !== seat.inviteEmail) return "other_address" as const;
  if (!user.verified) return "unverified" as const;
  return null;
}

/**
 * The person a company was prepared for takes it over with the link. A company of their own that holds nothing yet
 * (made when they first signed in) is erased first, as any account is (`deleteWorkspace`), so one person still has one
 * company; one that holds something is never replaced. Then `coachTakeOver` makes the prepared company theirs.
 */
export async function coachJoin(user: CoachUser, code: string) {
  const inv = await coachInvite(code);
  if (!inv) throw new OpsError("This link does not hold: it was used, taken back, or ran out. Ask your coach for a new one.");
  const refusal = coachInviteRefusal(inv.seat, user);
  if (refusal) throw new OpsError(`This company was prepared for ${inv.seat.inviteEmail}; sign in with that address, through a provider that confirms it.`);
  const own = await ownWorkspace(user.id);
  if (own) {
    if (!(await accountIsNew(own))) throw new OpsError("Your account already holds a company. A prepared company can only be taken over by a new account.");
    await deleteWorkspace(own.id, `human:${user.name ?? user.email ?? user.id}`);
  }
  const db = await getDb();
  await db.insert(s.users).values({ id: user.id, email: user.email ?? null, name: user.name ?? null }).onConflictDoNothing();
  return coachTakeOver(user, inv.seat.id);
}

/**
 * The company becomes the person's (its trial starts, let in at once), and the coach keeps the agreed areas: the seat
 * turns active, and an invitation narrowed to those areas, which also writes in sparring, lets the coach's own AI connect.
 * The taking over is the founder's yes to that access (rule 24), shown on the page before the click.
 */
export const coachTakeOver = act(async function coachTakeOver(user: CoachUser, seatId: string) {
  const db = await getDb();
  const [seat] = await db.select().from(s.coachSeats).where(and(eq(s.coachSeats.id, seatId), eq(s.coachSeats.status, "preparing")));
  if (!seat) throw new OpsError("This company was taken over already.");
  const [ws] = await db.update(s.workspaces).set({ ownerId: user.id, access: "active", trialUntil: new Date(Date.now() + TRIAL.days * 86400_000) }).where(and(eq(s.workspaces.id, seat.workspaceId), eq(s.workspaces.ownerId, `${PENDING}${seat.id}`))).returning();
  if (!ws) throw new OpsError("This company was taken over already.");
  const ctx: Ctx = { workspaceId: ws.id, actor: `human:${user.name ?? user.email ?? user.id}`, locale: ws.locale, because: { kind: "coach_seat", key: seat.id } };
  const invitation = await invitationCreate(ctx, { email: seat.coachEmail, name: seat.coachName, scope: { areas: seat.areas } });
  const [inv] = await db.select({ scope: s.invitations.scope }).from(s.invitations).where(eq(s.invitations.id, invitation.id));
  await db.update(s.invitations).set({ scope: { ...inv.scope, coach: true } }).where(eq(s.invitations.id, invitation.id));
  await db.update(s.coachSeats).set({ status: "active", claimedAt: clock(), invitationId: invitation.id }).where(eq(s.coachSeats.id, seat.id));
  await journalWrite(ctx, "decision", msg(ctx).coachTakenOver(seat.coachName), { seatId: seat.id, coach: seat.coachName, areas: seat.areas, invitationId: invitation.id }, { type: "coach.taken_over", refs: [{ kind: "coach_seat", key: seat.id }, { kind: "invitation", key: invitation.id }] });
  await productAccount(ws, { from: "coach" });
  return ws;
});

/**
 * A founder who already has a company invites a coach they know into it (rule 41), by the address the coach signs in
 * with: only a coach the operator added, who signed in here before. The seat is active at once, with the areas of a
 * coach (`COACH_AREAS`), and an invitation narrowed to them lets the coach's own AI connect; the founder's yes is this
 * call, and they change or end it as any seat. The coach finds the company under Coaching.
 */
export const coachSeatInvite = act(async function coachSeatInvite(ctx: Ctx, email: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder invites a coach.");
  const mail = normalEmail(email);
  if (!EMAIL.test(mail)) throw new OpsError("Give the address your coach signs in with.");
  const db = await getDb();
  const [coach] = await db.select().from(s.coaches).where(eq(s.coaches.email, mail)).limit(1);
  if (!coach) throw new OpsError("This address is not a coach here. Ask your coach for the address they sign in with as a coach.");
  const [user] = await db.select({ id: s.users.id }).from(s.users).where(sql`lower(${s.users.email}) = ${mail}`).limit(1);
  if (!user) throw new OpsError("Your coach has not signed in here yet. Ask them to sign in once, then invite them again.");
  const [ws] = await db.select({ ownerId: s.workspaces.ownerId }).from(s.workspaces).where(eq(s.workspaces.id, ctx.workspaceId));
  if (ws?.ownerId === user.id) throw new OpsError("You cannot be your own coach.");
  const [already] = await db.select({ id: s.coachSeats.id }).from(s.coachSeats).where(and(eq(s.coachSeats.workspaceId, ctx.workspaceId), eq(s.coachSeats.coachEmail, mail), ne(s.coachSeats.status, "ended"))).limit(1);
  if (already) throw new OpsError("This coach is already with you.");
  const [{ n }] = await db.select({ n: count() }).from(s.coachSeats).where(and(eq(s.coachSeats.coachUserId, user.id), ne(s.coachSeats.status, "ended")));
  if (n >= COACH.seats) throw new OpsError(`This coach already has ${COACH.seats} companies.`);
  const seatId = randomUUID();
  const code = randomBytes(18).toString("base64url"); // a seat always carries a code; this one is never shown, as there is nothing to take over
  const [owner] = ws?.ownerId ? await db.select({ email: s.users.email }).from(s.users).where(eq(s.users.id, ws.ownerId)).limit(1) : [];
  const invitation = await invitationCreate({ ...ctx, because: { kind: "coach_seat", key: seatId } }, { email: coach.email, name: coach.name, scope: { areas: COACH_AREAS } });
  const [inv] = await db.select({ scope: s.invitations.scope }).from(s.invitations).where(eq(s.invitations.id, invitation.id));
  await db.update(s.invitations).set({ scope: { ...inv.scope, coach: true } }).where(eq(s.invitations.id, invitation.id));
  const [seat] = await db.insert(s.coachSeats).values({ id: seatId, workspaceId: ctx.workspaceId, coachUserId: user.id, coachEmail: coach.email, coachName: coach.name, status: "active", inviteEmail: normalEmail(owner?.email ?? ""), codeHash: hash(code), codeSealed: seal(code), areas: COACH_AREAS, invitationId: invitation.id, invitedByFounder: true, claimedAt: clock() }).returning();
  // The coach is told by mail, in the language of their own company, after commit; nothing leaves a sandbox.
  const mailed = platformMailConfigured() && !ws?.ownerId.startsWith(PLAY);
  await journalWrite(ctx, "decision", msg(ctx).coachInvited(coach.name), { seatId, coach: coach.name, areas: COACH_AREAS, invitationId: invitation.id, mailed }, { type: "coach.invited", refs: [{ kind: "coach_seat", key: seatId }, { kind: "invitation", key: invitation.id }] });
  if (mailed) {
    const [[company], [own], [founder]] = await Promise.all([
      db.select({ name: s.workspaces.name }).from(s.workspaces).where(eq(s.workspaces.id, ctx.workspaceId)),
      db.select({ locale: s.workspaces.locale }).from(s.workspaces).where(eq(s.workspaces.ownerId, user.id)).limit(1),
      ws?.ownerId ? db.select({ name: s.users.name, email: s.users.email }).from(s.users).where(eq(s.users.id, ws.ownerId)) : Promise.resolve([undefined]),
    ]);
    const text = messages(own?.locale ?? ctx.locale).coachInviteMail(founder?.name || founder?.email || company?.name || "", company?.name ?? "", `${appUrl()}/coach`);
    await afterCommit(async () => {
      await platformSend({ to: coach.email, subject: text.subject, body: text.body, name: BRAND }).catch((e: unknown) => console.error("coach invite mail:", e instanceof Error ? e.message : e));
    });
  }
  return seat;
});

/** The coaches who have a seat in a company now, for the founder to see and decide on. */
export async function coachSeatsOf(workspaceId: string) {
  const db = await getDb();
  return db.select().from(s.coachSeats).where(and(eq(s.coachSeats.workspaceId, workspaceId), eq(s.coachSeats.status, "active"))).limit(20);
}

async function coachSeatOwn(ctx: Ctx, seatId: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder decides what a coach may see.");
  const db = await getDb();
  const [seat] = /^[0-9a-f-]{36}$/i.test(seatId) ? await db.select().from(s.coachSeats).where(and(eq(s.coachSeats.id, seatId), eq(s.coachSeats.workspaceId, ctx.workspaceId), eq(s.coachSeats.status, "active"))) : [];
  if (!seat) throw new OpsError("No such coach.");
  return seat;
}

/** The founder sets which areas the coach keeps; the coach's invitation and the access made from it see the same from now on. */
export const coachSeatAreas = act(async function coachSeatAreas(ctx: Ctx, seatId: string, areas: string[]) {
  const seat = await coachSeatOwn(ctx, seatId);
  const chosen = [...new Set(areas)].filter((a): a is AccessArea => (ACCESS_AREA_KEYS as string[]).includes(a));
  if (!chosen.length) throw new OpsError("Choose at least one area, or end the coach's access.");
  const db = await getDb();
  await db.update(s.coachSeats).set({ areas: chosen }).where(eq(s.coachSeats.id, seat.id));
  if (seat.invitationId) {
    const [inv] = await db.select().from(s.invitations).where(and(eq(s.invitations.id, seat.invitationId), eq(s.invitations.workspaceId, ctx.workspaceId)));
    if (inv) {
      const scope: AccessScope = { ...inv.scope, areas: chosen, coach: true };
      await db.update(s.invitations).set({ scope }).where(eq(s.invitations.id, inv.id));
      await db.update(s.agentTokens).set({ scope }).where(and(eq(s.agentTokens.workspaceId, ctx.workspaceId), eq(s.agentTokens.invitationId, inv.id)));
    }
  }
  await journalWrite(ctx, "decision", msg(ctx).coachAreasSet(seat.coachName), { seatId: seat.id, areas: chosen, before: seat.areas }, { type: "coach.areas_set", refs: [{ kind: "coach_seat", key: seat.id }] });
});

/** The founder ends the coach's seat: it opens nothing any more, and the access of the coach's AI ends with its invitation. */
export const coachSeatEnd = act(async function coachSeatEnd(ctx: Ctx, seatId: string) {
  const seat = await coachSeatOwn(ctx, seatId);
  const db = await getDb();
  await db.update(s.coachSeats).set({ status: "ended", endedAt: clock() }).where(eq(s.coachSeats.id, seat.id));
  if (seat.invitationId) await invitationRevoke(ctx, seat.invitationId).catch((e) => { if (!(e instanceof OpsError)) throw e; });
  await journalWrite(ctx, "decision", msg(ctx).coachEnded(seat.coachName), { seatId: seat.id, areas: seat.areas }, { type: "coach.ended", refs: [{ kind: "coach_seat", key: seat.id }] });
});

/**
 * The card "Your coach prepared this" on the founder's desk and first day (rule 41): while a coach has a seat and the
 * founder has not said they saw it. Read off the seat, the company and the journal, never stored: what the coach wrote
 * before the taking over, whether the plan is set, and the next sparring.
 */
export async function coachWelcome(workspaceId: string) {
  const [seat] = (await coachSeatsOf(workspaceId)).filter((x) => !x.invitedByFounder);
  if (!seat?.claimedAt) return null;
  const [seen] = await journalQuery(workspaceId, { type: "coach.welcome_seen", refs: [{ kind: "coach_seat", key: seat.id }], limit: 1 });
  if (seen) return null;
  const db = await getDb();
  const [ws] = await db.select({ mandate: s.workspaces.mandate }).from(s.workspaces).where(eq(s.workspaces.id, workspaceId));
  const [{ n }] = await db.select({ n: count() }).from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), eq(s.journal.actor, `human:${seat.coachName}`), lte(s.journal.at, seat.claimedAt)));
  const [next] = await db.select({ id: s.sparrings.id, title: s.sparrings.title, at: s.sparrings.at }).from(s.sparrings).where(and(eq(s.sparrings.workspaceId, workspaceId), eq(s.sparrings.status, "planned"), gte(s.sparrings.at, clock()))).orderBy(asc(s.sparrings.at)).limit(1);
  return { seatId: seat.id, coach: seat.coachName, claimedAt: seat.claimedAt, areas: seat.areas, prepared: n, plan: Boolean(ws?.mandate), nextSparring: next ?? null };
}

/** The founder says they saw what their coach prepared; the card goes for good. */
export const coachWelcomeSeen = act(async function coachWelcomeSeen(ctx: Ctx, seatId: string) {
  const seat = await coachSeatOwn(ctx, seatId);
  await journalWrite(ctx, "action", msg(ctx).coachWelcomeSeen(seat.coachName), { seatId: seat.id }, { type: "coach.welcome_seen", refs: [{ kind: "coach_seat", key: seat.id }] });
});

/** A coach removes a company nobody took over yet: it is erased whole, as an account is, with its record. */
export async function coachClientRemove(user: CoachUser, seatId: string) {
  const found = await coachSeatFor(user, seatId);
  if (!found) throw new OpsError("No such company.");
  if (found.seat.status !== "preparing") throw new OpsError("This company was taken over; it is its founder's now.");
  await deleteWorkspace(found.workspace.id, `coach:${found.seat.coachName}`);
}

export { accountIsNew };
