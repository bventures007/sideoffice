import { serveMcp } from "@/core/mcp";
import { ctxFromBearer, unauthorized } from "@/lib/bearer";
import { origin } from "@/lib/origin";

// Every request stands by itself; the token determines the workspace.
export async function POST(req: Request) {
  const ctx = await ctxFromBearer(req);
  if (!ctx) return unauthorized();
  return serveMcp(req, ctx, await origin());
}

const notAllowed = () => Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null }, { status: 405 });
export { notAllowed as GET, notAllowed as DELETE };
