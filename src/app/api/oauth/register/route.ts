import { oauthClientRegister, OAuthError } from "@/core/ops";
import { json, oauthFailure, preflight, registerLimited } from "@/lib/oauth";

/** An application introduces itself (RFC 7591). It gets an id and no secret: it proves itself by PKCE alone. */
export async function POST(req: Request) {
  if (registerLimited(req)) return json({ error: "slow_down", error_description: "Too many registrations. Try again in a minute." }, 429, { "retry-after": "60" });
  try {
    const body = (await req.json().catch(() => null)) as { redirect_uris?: unknown; client_name?: unknown } | null;
    if (!body || !Array.isArray(body.redirect_uris) || body.redirect_uris.some((u) => typeof u !== "string")) throw new OAuthError("invalid_client_metadata", "redirect_uris must be a list of addresses");
    const client = await oauthClientRegister({ name: typeof body.client_name === "string" ? body.client_name : undefined, redirectUris: body.redirect_uris as string[] });
    return json({ client_id: client.id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: client.name, redirect_uris: client.redirectUris, token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }, 201);
  } catch (e) {
    return oauthFailure(e);
  }
}
export { preflight as OPTIONS };
