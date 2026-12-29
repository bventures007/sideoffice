import { serveMcp } from "@/core/mcp";
import { ctxForInvitation } from "@/core/ops";
import { ctxFromBearer, unauthorized } from "@/lib/bearer";
import { origin } from "@/lib/origin";

/**
 * An invitation's own address: the invited person adds it as a connector in their AI, and the consent page that
 * follows is the invitation (who invited them, what they will see). Only the access that invitation made passes.
 */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const bearer = await ctxFromBearer(req);
  const ctx = bearer ? await ctxForInvitation(bearer, code) : null;
  if (!ctx) return unauthorized(`i/${code}`);
  return serveMcp(req, ctx, await origin());
}

const notAllowed = () => Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null }, { status: 405 });
export { notAllowed as GET, notAllowed as DELETE };
