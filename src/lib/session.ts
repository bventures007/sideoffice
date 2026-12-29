import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import { coachSeatFor, companyHeld, companyOffer, ensureWorkspace, loginHolds, OpsError, ownerLocale, playgroundGet, supportViewable, termsAccepted, userSeen, type Ctx } from "@/core/ops";
import { coachPageAllowed, coachPages } from "@/core/access-scope";
import { dict, getLocale, requestLocale } from "@/i18n";
import { safeNext } from "@/lib/next";
import { selfHost } from "@/core/self-host";

const COOKIE = "cf_session";
export const firebaseProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
/** Demo sign-in, never in production: without Firebase config or with DEV_AUTH=1. */
export const devAuth = process.env.NODE_ENV !== "production" && (!firebaseProjectId || process.env.DEV_AUTH === "1");

/** Cookies go over https alone in production. Only a self-hosted server whose own address (APP_URL) says http, on one's machine or home network, may do without. */
export const secureCookies = () => process.env.NODE_ENV === "production" && !(selfHost() && /^http:\/\//i.test(process.env.APP_URL ?? ""));

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is missing");
  return new TextEncoder().encode(s ?? "dev-only-secret");
}

/** Signs short-lived OAuth state values. */
export const stateSecret = secret;

const firebaseKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

/** `verified`: the sign-in provider vouches for the email address (Google does; a typed address with a password does not). */
/** `signedInAt`: when this session began, to ask for a fresh sign-in before something weighty (the support connector). */
export type SessionUser = { id: string; email: string | null; name: string | null; verified?: boolean; signedInAt?: Date };

export async function userFromFirebaseToken(idToken: string): Promise<SessionUser> {
  // Never on a self-hosted server: the project in the configuration is the cloud's, and everyone with an account there would get in.
  if (selfHost() || !firebaseProjectId) throw new Error("Firebase is not configured");
  const { payload } = await jwtVerify(idToken, firebaseKeys, {
    issuer: `https://securetoken.google.com/${firebaseProjectId}`,
    audience: firebaseProjectId,
  });
  return { id: payload.sub!, email: (payload.email as string) ?? null, name: (payload.name as string) ?? null, verified: payload.email_verified === true };
}

export async function startSession(user: SessionUser) {
  const jwt = await new SignJWT({ email: user.email, name: user.name, verified: user.verified === true })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("14d")
    .sign(secret());
  (await cookies()).set(COOKIE, jwt, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/",
    maxAge: 14 * 86400,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
  (await cookies()).delete("cf_playground");
  (await cookies()).delete(COACH_COOKIE);
  (await cookies()).delete(COMPANY_COOKIE);
}

/** Asked once per request: on a self-hosted server a changed password ends the sessions from before. */
const holds = cache(async (id: string, iat: number | undefined) => !selfHost() || loginHolds(id, iat ? new Date(iat * 1000) : undefined));

export async function getUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (!(await holds(payload.sub!, payload.iat))) return null;
    return { id: payload.sub!, email: (payload.email as string) ?? null, name: (payload.name as string) ?? null, verified: payload.verified === true, ...(payload.iat ? { signedInAt: new Date(payload.iat * 1000) } : {}) };
  } catch {
    return null;
  }
}

/** The operator's own addresses, as configured. */
export const adminEmails = () => (process.env.ADMIN_EMAILS ?? "").toLowerCase().split(",").map((e) => e.trim()).filter(Boolean);

/** The people who run this server (ADMIN_EMAILS, comma-separated). Only with an address the sign-in provider vouches for. */
export const isAdmin = (user: SessionUser | null) => Boolean(user?.verified && user.email && (process.env.ADMIN_EMAILS ?? "").toLowerCase().split(",").map((e) => e.trim()).filter(Boolean).includes(user.email.toLowerCase()));

/** The language of the signed-in person's own account, or null: nobody signed in, or no account yet. */
export const ownLocale = cache(async () => {
  const user = await getUser();
  return user ? ownerLocale(user.id) : null;
});

/** The signed-in person and their own account, whatever its state. For the few things that concern the person and not the company they look at. */
export const requireOwn = cache(async function requireOwn() {
  const user = await getUser();
  if (!user) redirect("/login");
  // A further company waits for this address (rule 43): the person says yes or no before an account of their own is made.
  // Someone who works here already is asked by the layout, when they open a page, never in the middle of an action.
  const offer = await companyOffer(user);
  if (offer && !offer.adds) redirect("/join/mine");
  // Nobody has an account, or goes on with one, before saying yes to the terms (rule 27); a request on its way is kept.
  if (!(await termsAccepted(user.id))) {
    const h = await headers();
    const next = safeNext(`${h.get("x-path") ?? ""}${h.get("x-search") ?? ""}`);
    redirect(next ? `/accept?next=${encodeURIComponent(next)}` : "/accept");
  }
  // A new account starts in the language of the request that creates it.
  const own = await ensureWorkspace(user, await requestLocale());
  await userSeen(user.id);
  // Paused by the operator: every page, action and route that goes through here ends at the notice.
  if (own.pausedAt) redirect("/paused");
  return { user, own, actor: `human:${user.name ?? user.email ?? user.id}`, offered: Boolean(offer) };
});

/**
 * For pages in the signed-in area: the person's own company, from their first visit on. Someone who chose to be in their own demo company gets that one,
 * fully theirs (`playground`). Whatever changes something must not use this but `requireChange`
 * (server actions) or `requireActive` (route handlers): an operator or a coach may be looking at someone else's company, read-only (`demo: true`).
 */
export const requireWorkspace = cache(async function requireWorkspace() {
  const { user, own, actor } = await requireOwn();
  // Someone with an account of their own may have a demo company beside it and work in that one for a while:
  // a cookie says which of the two they are in. It is theirs alone, so everything in it can be changed.
  // An operator looking at a company opened to support (rule 27): read-only like the demo, and only while it is open.
  // A coach working in a company of theirs (rule 41): fully while they prepare it for someone, and once it was taken
  // over read-only in the areas the founder left them (sparring is written through its own actions), on those pages only.
  const coaching = (await cookies()).get(COACH_COOKIE)?.value;
  if (coaching) {
    const found = await coachSeatFor(user, coaching);
    if (found?.seat.status === "preparing") return { user, workspace: found.workspace, ctx: { workspaceId: found.workspace.id, actor: `human:${found.seat.coachName}`, locale: found.workspace.locale } as Ctx, demo: false as const, playground: false as const, support: false as const, coach: { seatId: found.seat.id, claimed: false, areas: found.seat.areas, pages: null }, held: null, own };
    if (found) {
      const path = (await headers()).get("x-path");
      if (path && !coachPageAllowed(found.seat.areas, path)) redirect(coachPages(found.seat.areas)[2] ?? "/coach");
      return { user, workspace: found.workspace, ctx: { workspaceId: found.workspace.id, actor: `coach:${found.seat.coachName}`, locale: found.workspace.locale, readOnly: true } as Ctx, demo: true as const, playground: false as const, support: false as const, coach: { seatId: found.seat.id, claimed: true, areas: found.seat.areas, pages: coachPages(found.seat.areas) }, held: null, own };
    }
  }
  const viewing = (await cookies()).get(SUPPORT_COOKIE)?.value;
  if (viewing && isAdmin(user)) {
    const company = await supportViewable(viewing);
    if (company) return { user, workspace: company, ctx: { workspaceId: company.id, actor, locale: company.locale, readOnly: true } as Ctx, demo: true as const, playground: false as const, support: true as const, coach: null, held: null, own };
  }
  if ((await cookies()).get(PLAYGROUND_COOKIE)?.value === "1") {
    const playground = await playgroundGet(user.id);
    if (playground?.mandate) return { user, workspace: playground, ctx: { workspaceId: playground.id, actor, locale: playground.locale } as Ctx, demo: false as const, playground: true as const, support: false as const, coach: null, held: null, own };
  }
  // A further company this person opened (rule 43): theirs fully, chosen at the top of the sidebar.
  const further = (await cookies()).get(COMPANY_COOKIE)?.value;
  const held = further ? await companyHeld(user.id, further) : null;
  if (held) return { user, workspace: held.workspace, ctx: { workspaceId: held.workspace.id, actor, locale: held.workspace.locale } as Ctx, demo: false as const, playground: false as const, support: false as const, coach: null, held: { claimed: held.claimed, taken: held.taken }, own };
  return { user, workspace: own, ctx: { workspaceId: own.id, actor, locale: own.locale } as Ctx, demo: false as const, playground: false as const, support: false as const, coach: null, held: null, own };
});

/** Says which of their two companies the signed-in person is in: their own, or their demo company. */
export const PLAYGROUND_COOKIE = "cf_playground";
/** The ways in on the desk that the person closed, on this device: a convenience, never a state of the company. */
export const START_COOKIE = "cf_start_closed";
export async function enterPlayground(on: boolean) {
  const jar = await cookies();
  if (on) jar.set(PLAYGROUND_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: secureCookies(), path: "/", maxAge: 30 * 86400 });
  else jar.delete(PLAYGROUND_COOKIE);
}

/** Says which company opened to support an operator is looking at, read-only (`SUPPORT_COOKIE`, rule 27). */
export const SUPPORT_COOKIE = "cf_support";
export async function enterSupport(workspaceId: string | null) {
  const jar = await cookies();
  if (workspaceId) jar.set(SUPPORT_COOKIE, workspaceId, { httpOnly: true, sameSite: "lax", secure: secureCookies(), path: "/", maxAge: 12 * 3600 });
  else jar.delete(SUPPORT_COOKIE);
}

/** Says which company of a coach's the signed-in coach works in (`COACH_COOKIE`, rule 41), by the seat's id. */
export const COACH_COOKIE = "cf_coach";
export async function enterCoach(seatId: string | null) {
  const jar = await cookies();
  if (seatId) jar.set(COACH_COOKIE, seatId, { httpOnly: true, sameSite: "lax", secure: secureCookies(), path: "/", maxAge: 12 * 3600 });
  else jar.delete(COACH_COOKIE);
}

/** Says which of their further companies the signed-in person works in (rule 43), by its id; without it, their own. */
export const COMPANY_COOKIE = "cf_company";
/** Goes into one company and out of every other look (sandbox, support, coaching); null is the person's own. */
export async function enterCompany(workspaceId: string | null) {
  const jar = await cookies();
  for (const c of [PLAYGROUND_COOKIE, SUPPORT_COOKIE, COACH_COOKIE]) jar.delete(c);
  if (workspaceId) jar.set(COMPANY_COOKIE, workspaceId, { httpOnly: true, sameSite: "lax", secure: secureCookies(), path: "/", maxAge: 30 * 86400 });
  else jar.delete(COMPANY_COOKIE);
}

/** For server actions: the session, or a refusal in words when the person is only looking at a company for support or at one they coach. */
export async function requireChange() {
  const session = await requireWorkspace();
  if (session.demo) throw new OpsError(session.coach ? dict(await getLocale()).coach.readOnly : dict(await getLocale()).admin.view.readOnly);
  return session;
}

/**
 * For the actions of sparring: whoever may change the company, or a coach whose seat keeps the area sparring in a company
 * that was taken over (rule 41), the one thing such a seat writes.
 */
export async function requireSparring() {
  const session = await requireWorkspace();
  if (session.coach?.claimed && session.coach.areas.includes("sparring")) return { ...session, ctx: { ...session.ctx, readOnly: false } };
  return requireChange();
}

/** For route handlers that change or hand out something: whoever only looks at a company (support, coach) is sent back to the desk. */
export async function requireActive() {
  const session = await requireWorkspace();
  if (session.demo) redirect("/desk");
  return session;
}
