import { accountActivate, companyHeld, loginPhoneUser, OpsError, ownWorkspace, playgroundGet, userSeen, type Ctx } from "@/core/ops";
import { selfHost } from "@/core/self-host";
import { devAuth, userFromFirebaseToken, type SessionUser } from "@/lib/session";

/**
 * What this server's door can do, as a number the app reads: raised when the app needs something new from it. Someone's own
 * server may be older than the app in their hand, which then says so (`SERVER_NEEDS` in `mobile/`).
 */
export const APP_API = 1;

/**
 * The door of the phone app (`/api/app/…`). The app signs in with the same Firebase project as the web and
 * sends the ID token it holds as `Authorization: Bearer <token>`; this server checks it the way `/api/session`
 * does (on a self-hosted server the token `/api/app/session` gave it, rule 44) and works out the person's company the way `requireOwn` and `requireWorkspace` do, without a cookie and
 * without redirects. It never creates a company: one that does not exist yet is made on the web, and until then
 * the app answers 404 `no_company`. A paused account is
 * refused. The app is in the person's own company unless `x-cofounder-company` asks for their sandbox (`sandbox`) or
 * for a further company they hold (its id, rule 43), the same choice the web keeps in a cookie; a native app keeps it
 * on the phone. A company they no longer hold is refused (409 `company_gone`), never answered with another one: what
 * was written for one company must not land in the next.
 *
 * No cookie is read or set, so the answer may be shared with any origin: what opens it is the token alone.
 */
export type AppSession = { user: SessionUser; ctx: Ctx; demo: boolean; sandbox: boolean; hasSandbox: boolean; /** The company their sandbox plays, so the switch can name it. */ sandboxName: string | null; /** The person's own company, whichever one the app looks at: a phone is registered there once and hears about all of theirs. */ own: Ctx };

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type, accept-language, x-cofounder-company",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-max-age": "86400",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store", ...CORS } });

/** The preflight of a browser (the app's web build); a native app sends none. */
export const preflight = () => new Response(null, { status: 204, headers: CORS });

export const tokenOf = (req: Request) => /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? null;

/** The person behind the token, or null. `dev` stands for the demo sign-in where that exists (never in production). */
async function userOf(req: Request): Promise<SessionUser | null> {
  const token = tokenOf(req);
  if (!token) return null;
  if (devAuth && token === "dev") return { id: "dev-user", email: "demo@localhost", name: "Demo", verified: true };
  if (selfHost()) return loginPhoneUser(token);
  return userFromFirebaseToken(token).catch(() => null);
}

export async function appSession(req: Request): Promise<AppSession | Response> {
  const user = await userOf(req);
  if (!user) return json({ error: "Sign in again." }, 401);
  const found = await ownWorkspace(user.id);
  if (!found) return json({ error: "no_company" }, 404);
  await userSeen(user.id);
  // Left from the waiting list of before: let in when its person comes back, as on the web (rule 27).
  const own = found.access === "waiting" ? await accountActivate(found.id, "system") : found;
  if (own.pausedAt) return json({ error: "paused" }, 403);
  const actor = `human:${user.name ?? user.email ?? user.id}`;
  // A sandbox counts once it is built (it has a plan), as on the web; it is theirs alone and fully changeable.
  const play = await playgroundGet(user.id);
  const hasSandbox = Boolean(play?.mandate);
  const sandboxName = play && hasSandbox ? play.name : null;
  if (play && hasSandbox && req.headers.get("x-cofounder-company") === "sandbox")
    return { user, ctx: { workspaceId: play.id, actor, locale: play.locale }, demo: false, sandbox: true, hasSandbox, sandboxName, own: { workspaceId: own.id, actor, locale: own.locale } };
  const mine = { workspaceId: own.id, actor, locale: own.locale };
  const asked = req.headers.get("x-cofounder-company");
  if (asked && asked !== "sandbox" && asked !== own.id) {
    const held = await companyHeld(user.id, asked);
    if (!held) return json({ error: "company_gone" }, 409);
    return { user, ctx: { workspaceId: held.workspace.id, actor, locale: held.workspace.locale }, demo: false, sandbox: false, hasSandbox, sandboxName, own: mine };
  }
  return { user, ctx: mine, demo: false, sandbox: false, hasSandbox, sandboxName, own: mine };
}

/** Who deletes their account: the person alone, with their own company if there is one, whatever its state. */
export type AppLeaver = { user: SessionUser; own: { id: string } | null };
type Handler<P> = (req: Request, context: { params: Promise<P> }) => Promise<Response>;

/**
 * One handler of the app's door: the session, then the work, answered as JSON. `write` marks a handler that
 * changes something: it is refused in a session that may only read (`demo`, which the app still reads and is false today). An `OpsError` is the expected
 * refusal and comes back as 400 with its words; anything else is a fault of ours. `leaving` is for deleting the account
 * alone: it is open to everyone signed in, also while their account is paused and without a company, and hands
 * over only the person and their own company, never another one the app looks at.
 */
export function appRoute<P = Record<string, never>>(run: (s: AppLeaver, req: Request, params: P) => Promise<unknown>, opts: { write: true; leaving: true }): Handler<P>;
export function appRoute<P = Record<string, never>>(run: (s: AppSession, req: Request, params: P) => Promise<unknown>, opts?: { write?: boolean }): Handler<P>;
export function appRoute<P>(run: (s: never, req: Request, params: P) => Promise<unknown>, opts: { write?: boolean; leaving?: boolean } = {}): Handler<P> {
  return async (req, context) => {
    const session = opts.leaving ? await leaverOf(req) : await appSession(req);
    if (session instanceof Response) return session;
    if (opts.write && "demo" in session && session.demo) return json({ error: "demo" }, 403);
    try {
      return json(await run(session as never, req, await context.params));
    } catch (e) {
      if (e instanceof OpsError) return json({ error: e.message }, 400);
      throw e;
    }
  };
}

async function leaverOf(req: Request): Promise<AppLeaver | Response> {
  const user = await userOf(req);
  if (!user) return json({ error: "Sign in again." }, 401);
  const own = await ownWorkspace(user.id);
  return { user, own: own ? { id: own.id } : null };
}

/** The body of a request as an object; anything else counts as empty. */
export async function bodyOf(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

export const text = (v: unknown, max = 4000) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** The reason the human gave, on the acting context, so every journal entry the action writes carries it. */
export const reasoned = (ctx: Ctx, reason: unknown): Ctx => (text(reason, 2000) ? { ...ctx, reason: text(reason, 2000) } : ctx);
