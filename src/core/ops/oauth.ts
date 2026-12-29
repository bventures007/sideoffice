import { getDb, schema as s } from "@/db";
import { and, lt, sql, eq, isNull, or, isNotNull, desc, gt } from "drizzle-orm";
import { randomBytes, createHash } from "node:crypto";
import { type ScopeInput, scopeEnded } from "../access-scope";
import { profileFor, EVERY_GROUP } from "../tool-profile";
import { type Ctx, OpsError, act, hash, msg } from "./base";
import { agentRoom, getWorkspace, revokeAgentToken, scopeChecked } from "./workspace";
import { roleNamed } from "./nudge";
import { planGate } from "./plans";
import { journalWrite } from "./journal";

// ---------- Connecting an agent by consent (OAuth) instead of a pasted token ----------

/** A refusal in the words of OAuth: `code` is what the protocol expects, the message is for a human reading logs. */
export class OAuthError extends OpsError {
  constructor(public code: "invalid_request" | "invalid_client" | "invalid_grant" | "unsupported_grant_type" | "invalid_client_metadata" | "invalid_redirect_uri" | "invalid_target", message: string) {
    super(message);
  }
}

export type OAuthClient = { id: string; name: string; redirectUris: string[] };
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];
const parsed = (uri: string) => {
  try {
    return new URL(uri);
  } catch {
    return null;
  }
};
const isLoopback = (u: URL) => u.protocol === "http:" && LOOPBACK.includes(u.hostname);

/** Where a consent may be sent back to: https, or this computer itself (an app on the person's machine). */
export function redirectProblem(uri: string): string | null {
  const u = parsed(uri);
  if (!u || u.hash) return "A redirect address must be an absolute address without a fragment";
  if (u.protocol !== "https:" && !isLoopback(u)) return "A redirect address must use https, or be this computer itself (localhost)";
  return null;
}

/** Exactly one of the client's addresses; for this computer itself the port is free, because such apps pick one at random. */
export function redirectAllowed(client: OAuthClient, uri: string): boolean {
  const u = parsed(uri);
  if (!u || redirectProblem(uri)) return false;
  return client.redirectUris.some((known) => {
    if (known === uri) return true;
    const k = parsed(known);
    return Boolean(k && isLoopback(k) && isLoopback(u) && k.hostname === u.hostname && k.pathname === u.pathname && k.search === u.search);
  });
}

const ACCESS_TTL = 3600; // seconds
const REFRESH_TTL = 60 * 86400;
const CODE_TTL = 300;
const REFRESH_GRACE = 120; // a renewal whose answer got lost may be repeated for this long

/**
 * An application introduces itself (dynamic client registration). It belongs to no workspace and may do
 * nothing yet: what it is allowed is decided by a human on the consent page, and journalled there.
 */
export async function oauthClientRegister(input: { name?: string; redirectUris: string[] }): Promise<OAuthClient> {
  const uris = [...new Set(input.redirectUris.map((u) => u.trim()).filter(Boolean))];
  if (!uris.length || uris.length > 10) throw new OAuthError("invalid_redirect_uri", "Give between one and ten redirect addresses");
  for (const u of uris) {
    const problem = redirectProblem(u);
    if (problem) throw new OAuthError("invalid_redirect_uri", `${problem}: ${u.slice(0, 200)}`);
  }
  const name = (input.name ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80) || "Agent";
  const db = await getDb();
  // Registrations nobody ever consented to are dropped after a month, so the table does not grow with every try.
  await db.delete(s.oauthClients).where(and(lt(s.oauthClients.createdAt, new Date(Date.now() - 30 * 86400_000)), sql`not exists (select 1 from ${s.agentTokens} where ${s.agentTokens.clientId} = ${s.oauthClients.id})`));
  const [row] = await db.insert(s.oauthClients).values({ id: "cfc_" + randomBytes(16).toString("hex"), name, redirectUris: uris }).returning();
  return { id: row.id, name: row.name, redirectUris: row.redirectUris };
}

export async function oauthClientGet(id: string): Promise<OAuthClient | null> {
  const db = await getDb();
  const [row] = await db.select().from(s.oauthClients).where(eq(s.oauthClients.id, id));
  return row ? { id: row.id, name: row.name, redirectUris: row.redirectUris } : null;
}

/**
 * The human's yes on the consent page. Returns the code the application exchanges for its tokens within a
 * few minutes. The decision is journalled here, with who, which application, where it is sent and how much
 * it may do; the access itself is journalled when the code is used.
 */
export const oauthApprove = act(async function oauthApprove(ctx: Ctx, input: { client: OAuthClient; redirectUri: string; challenge: string; access: "read" | "write"; roleKey?: string; scope?: ScopeInput; /** The tools it starts with; a new access from the consent page gets the core profile. */ tools?: "core" | "full"; /** An access the human takes away to make room for this one, chosen on the consent page (`agentRoom`). */ replace?: string }) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only a human can let an agent in");
  const scope = input.scope ? await scopeChecked(ctx, input.scope) : null;
  const access = scope ? "read" : input.access;
  if (!redirectAllowed(input.client, input.redirectUri)) throw new OAuthError("invalid_request", "This redirect address does not belong to the application");
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(input.challenge)) throw new OAuthError("invalid_request", "A code challenge (PKCE, S256) is required");
  const role = input.roleKey ? await roleNamed(ctx.workspaceId, input.roleKey) : null;
  if (input.roleKey && !role) throw new OAuthError("invalid_target", "This team member does not exist in this company");
  // Every check that could refuse comes first: a refusal keeps what was written, and the access taken away must
  // only go when the new one is let in. It goes only where there is no room, and then makes exactly that room.
  if (input.replace) {
    const room = await agentRoom(ctx.workspaceId);
    if (!room.accesses.some((a) => a.id === input.replace)) throw new OpsError("No such access.");
    // Over by more than one (a smaller package since): taking one away would not make room, so none goes and planGate refuses.
    if (room.full && room.used - 1 < room.limit!) await revokeAgentToken(ctx, input.replace);
  }
  await planGate(ctx, "agents");
  const db = await getDb();
  const code = "cfo_" + randomBytes(24).toString("hex");
  await db.delete(s.oauthCodes).where(lt(s.oauthCodes.expiresAt, new Date()));
  await db.insert(s.oauthCodes).values({ codeHash: hash(code), workspaceId: ctx.workspaceId, clientId: input.client.id, clientName: input.client.name, redirectUri: input.redirectUri, challenge: input.challenge, access, scope, tools: input.tools ?? "full", roleKey: role?.key ?? null, actor: ctx.actor, expiresAt: new Date(Date.now() + CODE_TTL * 1000) });
  await journalWrite(ctx, "decision", msg(ctx).accessApproved(input.client.name, scope ? "scoped" : access), { client: input.client.name, clientId: input.client.id, sentTo: new URL(input.redirectUri).host, access, ...(scope ? { scope } : {}), ...(role ? { role: role.key } : {}) }, { type: "access.approved", refs: [{ kind: "client", key: input.client.id }, ...(role ? [{ kind: "role", key: role.key }] : [])] });
  return code;
});

async function issueOAuthTokens(db: Awaited<ReturnType<typeof getDb>>, workspaceId: string, accessId: string, access: "read" | "write") {
  const accessToken = "cfa_" + randomBytes(24).toString("hex");
  const refreshToken = "cfr_" + randomBytes(24).toString("hex");
  await db.delete(s.oauthTokens).where(and(eq(s.oauthTokens.workspaceId, workspaceId), eq(s.oauthTokens.accessId, accessId), lt(s.oauthTokens.expiresAt, new Date())));
  await db.insert(s.oauthTokens).values([
    { tokenHash: hash(accessToken), workspaceId, accessId, kind: "access" as const, expiresAt: new Date(Date.now() + ACCESS_TTL * 1000) },
    { tokenHash: hash(refreshToken), workspaceId, accessId, kind: "refresh" as const, expiresAt: new Date(Date.now() + REFRESH_TTL * 1000) },
  ]);
  return { access_token: accessToken, token_type: "Bearer", expires_in: ACCESS_TTL, refresh_token: refreshToken, scope: access === "read" ? "read" : "read write" };
}

/** The application hands in its code and proves it is the one that asked (PKCE). It gets its tokens, once. */
export const oauthExchange = act(async function oauthExchange(input: { code: string; verifier: string; clientId: string; redirectUri: string }) {
  const db = await getDb();
  const [code] = await db.delete(s.oauthCodes).where(eq(s.oauthCodes.codeHash, hash(input.code))).returning();
  const challenge = createHash("sha256").update(input.verifier).digest("base64url");
  if (!code || code.expiresAt < new Date() || code.clientId !== input.clientId || code.redirectUri !== input.redirectUri || code.challenge !== challenge) throw new OAuthError("invalid_grant", "The code is unknown, used, expired, or does not belong to this request");
  const ws = await getWorkspace(code.workspaceId);
  const ctx: Ctx = { workspaceId: code.workspaceId, actor: code.actor, locale: ws.locale, because: { kind: "client", key: code.clientId } };
  await planGate(ctx, "agents");
  // The access is a row like a pasted one, so it shows under Connections and is revoked the same way. Its
  // own token column holds nothing anyone has: the tokens that work are in oauth_tokens.
  const role = code.roleKey ? await roleNamed(code.workspaceId, code.roleKey) : null;
  if (code.roleKey && !role) throw new OAuthError("invalid_grant", "The team member this access was approved for no longer exists");
  // An invitation's yes: the access is named as the founder named the invitation, and replaces the one it made before.
  const [inv] = code.invitationId ? await db.select().from(s.invitations).where(and(eq(s.invitations.id, code.invitationId), eq(s.invitations.workspaceId, code.workspaceId), isNull(s.invitations.revokedAt))) : [];
  if (code.invitationId && !inv) throw new OAuthError("invalid_grant", "The invitation was taken back");
  const asked = inv ? inv.name : role ? `${code.clientName} · ${role.name}` : code.clientName;
  // A second account of the same AI (two Grok subscriptions) is an access of its own and gets a number, so the list
  // and the journal (actor "agent:<name>") tell the two apart; an invitation's access keeps the name it was given.
  const taken = new Set((await db.select({ name: s.agentTokens.name }).from(s.agentTokens).where(eq(s.agentTokens.workspaceId, code.workspaceId))).map((t) => t.name));
  let name = asked;
  for (let n = 2; !inv && taken.has(name); n++) name = `${asked} ${n}`;
  // The same application connecting again (removed and added back in its app) keeps the groups its last access opened.
  let tools = code.scope ? null : profileFor(code.tools ?? "full");
  if (tools && !inv) {
    const [before] = await db.select({ tools: s.agentTokens.tools }).from(s.agentTokens)
      .where(and(eq(s.agentTokens.workspaceId, code.workspaceId), /* an application that registers anew each time keeps its name */ code.clientName ? or(eq(s.agentTokens.clientId, code.clientId), eq(s.agentTokens.clientName, code.clientName)) : eq(s.agentTokens.clientId, code.clientId), role ? eq(s.agentTokens.roleKey, role.key) : isNull(s.agentTokens.roleKey), isNull(s.agentTokens.scope), isNotNull(s.agentTokens.tools)))
      .orderBy(desc(s.agentTokens.createdAt)).limit(1);
    if (before?.tools?.open.length) tools = { profile: "core", open: before.tools.open.filter((g) => g !== EVERY_GROUP) };
  }
  const [row] = await db.insert(s.agentTokens).values({ workspaceId: code.workspaceId, name, roleKey: role?.key ?? null, tokenHash: hash(randomBytes(32).toString("hex")), access: code.scope ? "read" : code.access, scope: code.scope, tools, clientId: code.clientId, clientName: code.clientName, invitationId: inv?.id ?? null }).returning();
  await journalWrite(ctx, "action", msg(ctx).tokenCreated(row.name), { name: row.name, access: row.access, tokenId: row.id, via: inv ? "invitation" : "consent", clientId: code.clientId, ...(row.scope ? { scope: row.scope } : {}), ...(role ? { role: role.key } : {}), ...(inv ? { invitationId: inv.id } : {}) }, { type: "access.created", refs: [{ kind: "access", key: row.id }, { kind: "client", key: code.clientId }, ...(role ? [{ kind: "role", key: role.key }] : []), ...(inv ? [{ kind: "invitation", key: inv.id }] : [])] });
  if (inv) {
    if (inv.accessId) await revokeAgentToken(ctx, inv.accessId);
    await db.update(s.invitations).set({ acceptedAt: new Date(), accessId: row.id }).where(eq(s.invitations.id, inv.id));
  }
  return issueOAuthTokens(db, code.workspaceId, row.id, row.access);
});

/**
 * A new pair of tokens for an old refresh token. The old one stops working (rotation), after a short grace
 * so a renewal whose answer was lost can be repeated.
 */
export async function oauthRefresh(input: { refreshToken: string; clientId: string }) {
  const db = await getDb();
  const [old] = await db.select().from(s.oauthTokens).where(and(eq(s.oauthTokens.tokenHash, hash(input.refreshToken)), eq(s.oauthTokens.kind, "refresh"), gt(s.oauthTokens.expiresAt, new Date())));
  const [access] = old ? await db.select().from(s.agentTokens).where(and(eq(s.agentTokens.workspaceId, old.workspaceId), eq(s.agentTokens.id, old.accessId))) : [];
  if (!old || !access || access.clientId !== input.clientId) throw new OAuthError("invalid_grant", "The refresh token is unknown, expired or revoked");
  if (access.scope && scopeEnded(access.scope)) throw new OAuthError("invalid_grant", "This access has ended");
  const grace = new Date(Date.now() + REFRESH_GRACE * 1000);
  if (old.expiresAt > grace) await db.update(s.oauthTokens).set({ expiresAt: grace }).where(eq(s.oauthTokens.tokenHash, old.tokenHash));
  return issueOAuthTokens(db, old.workspaceId, access.id, access.access);
}

/** The application gives its access back (it was disconnected on its side). Unknown tokens are no error. */
export const oauthRevoke = act(async function oauthRevoke(token: string) {
  const db = await getDb();
  const [t] = await db.select().from(s.oauthTokens).where(eq(s.oauthTokens.tokenHash, hash(token)));
  if (!t) return;
  const [access] = await db.select().from(s.agentTokens).where(and(eq(s.agentTokens.workspaceId, t.workspaceId), eq(s.agentTokens.id, t.accessId)));
  if (!access) return;
  const ws = await getWorkspace(t.workspaceId);
  await revokeAgentToken({ workspaceId: t.workspaceId, actor: `agent:${access.name}`, locale: ws.locale }, access.id);
});

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { CODE_TTL, issueOAuthTokens };
