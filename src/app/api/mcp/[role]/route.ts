import { serveMcp } from "@/core/mcp";
import { ctxForRole, ROLE_KEY } from "@/core/ops";
import { ctxFromBearer, unauthorized } from "@/lib/bearer";
import { origin } from "@/lib/origin";

/**
 * One team member's own address. An application connected here asks for an access as that member, so each
 * member can be a connector (and a chat) of its own in the human's AI. Same server, same tools; the context
 * carries the role, and so does everything it writes to the journal.
 */
export async function POST(req: Request, { params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!ROLE_KEY.test(role)) return Response.json({ error: "No such address" }, { status: 404 });
  const bearer = await ctxFromBearer(req);
  const ctx = bearer ? await ctxForRole(bearer, role) : null;
  if (!ctx) return unauthorized(role);
  return serveMcp(req, ctx, await origin());
}

const notAllowed = () => Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null }, { status: 405 });
export { notAllowed as GET, notAllowed as DELETE };
