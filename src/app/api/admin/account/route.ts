import { timingSafeEqual } from "node:crypto";
import { creditGrant, OpsError, planSet, planUsage, workspaceOfEmail } from "@/core/ops";

/**
 * Setting an account's package and adding credits by hand, beside what is paid online. Only with the server's
 * ADMIN_SECRET; without one configured this address does not exist. What it does is in the account's journal.
 * POST { "email": "<owner's email>", "plan"?: "start" | "pro", "credits"?: 500 }
 */
export async function POST(req: Request) {
  const secret = process.env.ADMIN_SECRET;
  const given = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!secret || secret.length < 24 || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) return new Response("Not found", { status: 404 });
  const body = (await req.json().catch(() => null)) as { email?: string; plan?: string; credits?: number } | null;
  const ws = body?.email ? await workspaceOfEmail(body.email) : null;
  if (!ws) return Response.json({ error: "No account with this email" }, { status: 404 });
  const ctx = { workspaceId: ws.id, actor: "system", locale: ws.locale };
  try {
    if (body!.plan) await planSet(ctx, body!.plan as "start" | "pro");
    if (body!.credits) await creditGrant(ctx, body!.credits, "grant");
    return Response.json({ ok: true, usage: await planUsage(ws.id) });
  } catch (e) {
    if (e instanceof OpsError) return Response.json({ error: e.message }, { status: 422 });
    throw e;
  }
}
