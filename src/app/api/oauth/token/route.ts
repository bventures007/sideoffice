import { oauthExchange, OAuthError, oauthRefresh, supportExchange } from "@/core/ops";
import { inviteOfResource, json, oauthClient, oauthFailure, oauthUrls, preflight, roleOfResource } from "@/lib/oauth";

const ownAddress = (resource: string, u: { resource: string; supportResource: string }) => resource === u.supportResource || inviteOfResource(resource, u.resource) !== null || roleOfResource(resource, u.resource) !== null;

/** A code or a refresh token becomes tokens. Form-encoded in, JSON out, never cached. */
export async function POST(req: Request) {
  try {
    const form = new URLSearchParams(await req.text());
    const get = (name: string) => form.get(name)?.trim() ?? "";
    const clientId = get("client_id");
    if (!clientId || !(await oauthClient(clientId))) throw new OAuthError("invalid_client", "Unknown application");
    // A token is good for this server's MCP addresses only (the main one, a team member's, an invitation's); an
    // application that names another one is asking the wrong server. Which of them the access works at was decided
    // on the consent page and travels with the code.
    const resource = get("resource").replace(/\/$/, "");
    if (resource && !ownAddress(resource, await oauthUrls())) throw new OAuthError("invalid_target", "This server only issues tokens for its own MCP address");
    if (get("grant_type") === "authorization_code") {
      if (!get("code") || !get("code_verifier") || !get("redirect_uri")) throw new OAuthError("invalid_request", "code, code_verifier and redirect_uri are required");
      // A code of the support connector becomes that person's support key; it has no refresh token and is approved again when it runs out.
      if (get("code").startsWith("cfsc_")) return json(await supportExchange({ code: get("code"), verifier: get("code_verifier"), clientId, redirectUri: get("redirect_uri") }));
      return json(await oauthExchange({ code: get("code"), verifier: get("code_verifier"), clientId, redirectUri: get("redirect_uri") }));
    }
    if (get("grant_type") === "refresh_token") {
      if (!get("refresh_token")) throw new OAuthError("invalid_request", "refresh_token is required");
      return json(await oauthRefresh({ refreshToken: get("refresh_token"), clientId }));
    }
    throw new OAuthError("unsupported_grant_type", "Only authorization_code and refresh_token");
  } catch (e) {
    return oauthFailure(e);
  }
}
export { preflight as OPTIONS };
