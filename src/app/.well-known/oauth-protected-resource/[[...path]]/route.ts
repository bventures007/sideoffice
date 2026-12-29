import { BRAND } from "@/core/brand";
import { inviteOfResource, json, oauthUrls, preflight, roleOfResource, SCOPES } from "@/lib/oauth";

/**
 * What protects the MCP address and who hands out access to it (RFC 9728). Served with and without the
 * path; with a team member's key behind it, the resource is that member's own address.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const u = await oauthUrls();
  const path = (await params).path ?? [];
  if (path.join("/") === "api/support/mcp") return json({ resource: u.supportResource, authorization_servers: [u.issuer], scopes_supported: ["read"], bearer_methods_supported: ["header"], resource_name: `${BRAND} support` }, 200, { "cache-control": "public, max-age=300" });
  const under = path[0] === "api" && path[1] === "mcp" ? path.slice(2).join("/") : "";
  const asked = under && path.length <= 4 ? `${u.resource}/${under}` : u.resource;
  // An invitation's address is a resource of its own, so the application asks for access there.
  if (inviteOfResource(asked, u.resource)) return json({ resource: asked, authorization_servers: [u.issuer], scopes_supported: SCOPES, bearer_methods_supported: ["header"], resource_name: BRAND }, 200, { "cache-control": "no-store" });
  const role = roleOfResource(asked, u.resource);
  if (role === null) return json({ error: "not_found" }, 404);
  return json({ resource: role ? asked : u.resource, authorization_servers: [u.issuer], scopes_supported: SCOPES, bearer_methods_supported: ["header"], resource_name: role ? `${BRAND} (${role})` : BRAND }, 200, { "cache-control": "public, max-age=300" });
}
export { preflight as OPTIONS };
