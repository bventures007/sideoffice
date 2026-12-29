import { resolveAgentToken } from "@/core/ops";
import { cors, oauthUrls } from "./oauth";

export async function ctxFromBearer(req: Request) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
  return m ? resolveAgentToken(m[1].trim()) : null;
}

/**
 * A real 401 that says where to ask for access: an application that knows the consent flow reads the
 * address from the header and sends its human there. A missing, wrong or expired token all look the same.
 * At a team member's own address the answer names that address, so the access asked for is that member's; the
 * same for an invitation's address (`i/<code>`).
 */
export async function unauthorized(path?: string) {
  const u = await oauthUrls();
  const metadata = path ? `${u.resourceMetadata}/${path}` : u.resourceMetadata;
  return Response.json(
    { error: "Invalid or missing agent token" },
    { status: 401, headers: { ...cors, "access-control-expose-headers": "www-authenticate", "WWW-Authenticate": `Bearer resource_metadata="${metadata}", scope="read write"` } },
  );
}
