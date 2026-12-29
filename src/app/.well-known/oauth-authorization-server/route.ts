import { json, oauthUrls, preflight, SCOPES } from "@/lib/oauth";

/** How to ask for access (RFC 8414): where to send the human, where to get tokens, and what we insist on. */
export async function GET() {
  const u = await oauthUrls();
  return json(
    {
      issuer: u.issuer,
      authorization_endpoint: u.authorize,
      token_endpoint: u.token,
      registration_endpoint: u.register,
      revocation_endpoint: u.revoke,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      revocation_endpoint_auth_methods_supported: ["none"],
      scopes_supported: [...SCOPES, "offline_access"],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    },
    200,
    { "cache-control": "public, max-age=300" },
  );
}
export { preflight as OPTIONS };
