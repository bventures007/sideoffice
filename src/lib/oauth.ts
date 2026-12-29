import { oauthClientGet, OAuthError, ROLE_KEY, type OAuthClient } from "@/core/ops";
import { cimdClient, isCimd } from "./cimd";
import { origin } from "./origin";

/**
 * The addresses of the consent flow. The issuer is the bare origin, and the same string in three places
 * (resource metadata, server metadata, the `iss` on every answer): applications compare it letter by letter.
 */
export async function oauthUrls() {
  const issuer = await origin();
  return {
    issuer,
    resource: `${issuer}/api/mcp`,
    /** The support connector (rule 27): a resource of its own, approved by a person the operator lets do support. */
    supportResource: `${issuer}/api/support/mcp`,
    supportMetadata: `${issuer}/.well-known/oauth-protected-resource/api/support/mcp`,
    resourceMetadata: `${issuer}/.well-known/oauth-protected-resource/api/mcp`,
    authorize: `${issuer}/oauth/authorize`,
    token: `${issuer}/api/oauth/token`,
    register: `${issuer}/api/oauth/register`,
    revoke: `${issuer}/api/oauth/revoke`,
  };
}

export const SCOPES = ["read", "write"];

/**
 * A team member has an address of its own under the MCP address (`/api/mcp/<role>`). Returns the member's
 * key for such an address, "" for the co-founder's own address, and null for anything else.
 */
export function roleOfResource(resource: string, base: string): string | null {
  if (!resource || resource === base) return "";
  if (!resource.startsWith(`${base}/`)) return null;
  const key = resource.slice(base.length + 1).replace(/\/$/, "");
  return ROLE_KEY.test(key) ? key : null;
}

/** An invitation's address (`/api/mcp/i/<code>`): its code, or null for any other address. */
export function inviteOfResource(resource: string, base: string): string | null {
  const m = resource.startsWith(`${base}/i/`) ? /^([A-Za-z0-9_-]{16,64})\/?$/.exec(resource.slice(base.length + 3)) : null;
  return m ? m[1] : null;
}

/** An application by its id: one that registered here, or one named by the address of its own document. */
export const oauthClient = (clientId: string): Promise<OAuthClient | null> => (isCimd(clientId) ? cimdClient(clientId) : oauthClientGet(clientId));

/** These endpoints hold nothing private and are called by applications of any origin, some from a browser. */
export const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type, authorization, mcp-protocol-version", "access-control-max-age": "86400" };
export const preflight = () => new Response(null, { status: 204, headers: cors });
export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { ...cors, "cache-control": "no-store", ...headers } });

/** An OAuth refusal in the protocol's shape; anything else is ours and says nothing. */
export function oauthFailure(e: unknown) {
  if (e instanceof OAuthError) return json({ error: e.code, error_description: e.message }, e.code === "invalid_client" ? 401 : 400);
  console.error("oauth", e);
  return json({ error: "server_error" }, 500);
}

/** How many times one caller may register an application per minute. Kept in memory, like the sources' ceiling. */
const seen = new Map<string, number[]>();
export function registerLimited(req: Request, now = Date.now()) {
  const who = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const recent = (seen.get(who) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  seen.set(who, recent);
  if (seen.size > 5000) seen.clear();
  return recent.length > 20;
}
