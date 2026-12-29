import { redirectAllowed, SUPPORT_KEYS, type OAuthClient } from "@/core/ops";
import { inviteOfResource, oauthClient, oauthUrls, roleOfResource } from "@/lib/oauth";

/** Whether a session began recently enough to approve the support connector (`SUPPORT_KEYS.freshMinutes`). */
export const freshSignIn = (at?: Date) => Boolean(at && Date.now() - at.getTime() < SUPPORT_KEYS.freshMinutes * 60_000);

export const FIELDS = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "scope", "resource"] as const;
export type AuthRequest = Record<(typeof FIELDS)[number], string>;

export const readRequest = (get: (name: string) => unknown): AuthRequest => Object.fromEntries(FIELDS.map((f) => [f, typeof get(f) === "string" ? (get(f) as string).trim() : ""])) as AuthRequest;

/** The address the human is sent back to, with the answer and who gave it (`iss`), keeping the application's `state`. */
export function answer(r: AuthRequest, issuer: string, params: Record<string, string>) {
  const url = new URL(r.redirect_uri);
  for (const [k, v] of Object.entries({ ...params, ...(r.state ? { state: r.state } : {}), iss: issuer })) url.searchParams.set(k, v);
  return url.toString();
}

/**
 * Checks a request the same way when the page is shown and when the form comes back. A request whose
 * application or return address we cannot trust is never answered by sending the human there (`stop`);
 * any other flaw is reported to the application at its own address (`back`).
 */
export async function checkRequest(r: AuthRequest): Promise<{ stop: true } | { back: string } | { client: OAuthClient; issuer: string; /** The team member whose address was asked for, "" for the co-founder as a whole. */ roleKey: string; /** The invitation whose address was asked for, if it was. */ invite?: string; /** The support connector was asked for. */ support?: boolean }> {
  const client = r.client_id ? await oauthClient(r.client_id) : null;
  if (!client || !redirectAllowed(client, r.redirect_uri)) return { stop: true };
  const u = await oauthUrls();
  const back = (error: string, error_description: string) => ({ back: answer(r, u.issuer, { error, error_description }) });
  if (r.response_type !== "code") return back("unsupported_response_type", "Only the authorization code flow");
  if (r.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(r.code_challenge)) return back("invalid_request", "PKCE with S256 is required");
  if (r.resource.replace(/\/$/, "") === u.supportResource) return { client, issuer: u.issuer, roleKey: "", support: true };
  const invite = inviteOfResource(r.resource, u.resource);
  if (invite) return { client, issuer: u.issuer, roleKey: "", invite };
  const roleKey = roleOfResource(r.resource, u.resource);
  if (roleKey === null) return back("invalid_target", "This server only gives access to its own MCP address");
  return { client, issuer: u.issuer, roleKey };
}
