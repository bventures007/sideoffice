import { supportKeyResolve } from "@/core/ops";
import { serveSupportMcp } from "@/core/support-mcp";
import { cors, oauthUrls } from "@/lib/oauth";
import { adminEmails } from "@/lib/session";

/**
 * The support connector (rule 27): a person the operator lets do support adds this address to their AI and approves it
 * on the consent page with their own sign-in. Its token is that person's support key; nothing else passes.
 */
export async function POST(req: Request) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
  const person = m ? await supportKeyResolve(m[1].trim(), adminEmails()) : null;
  if (!person) {
    const u = await oauthUrls();
    return Response.json({ error: "Invalid or missing support key" }, { status: 401, headers: { ...cors, "access-control-expose-headers": "www-authenticate", "WWW-Authenticate": `Bearer resource_metadata="${u.supportMetadata}", scope="read"` } });
  }
  return serveSupportMcp(req, person, person.admin ? adminEmails() : []);
}

const notAllowed = () => Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null }, { status: 405 });
export { notAllowed as GET, notAllowed as DELETE };
