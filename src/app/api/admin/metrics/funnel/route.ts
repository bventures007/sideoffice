import { createHash, timingSafeEqual } from "node:crypto";
import { funnelMetrics } from "@/core/ops";
import { getUser, isAdmin } from "@/lib/session";

const digest = (v: string) => createHash("sha256").update(v).digest();

/**
 * The operator's figures as JSON, read-only (rule 27, `funnelMetrics`): counts only, no account and no person. For an
 * operator who is signed in (ADMIN_EMAILS), or a program with the server's METRICS_READ_TOKEN (at least 24 characters),
 * which opens nothing but this. To everyone else the address does not exist.
 *   GET ?days=7   how far back the sources of sign-ups are counted, 1 to 365
 */
export async function GET(req: Request) {
  const token = process.env.METRICS_READ_TOKEN;
  const given = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  const allowed = given ? Boolean(token && token.length >= 24 && timingSafeEqual(digest(given), digest(token))) : isAdmin(await getUser());
  if (!allowed) return new Response("Not found", { status: 404 });
  const asked = Number(new URL(req.url).searchParams.get("days") ?? 7);
  if (!Number.isInteger(asked) || asked < 1 || asked > 365) return Response.json({ error: "days is a whole number from 1 to 365" }, { status: 400 });
  return Response.json(await funnelMetrics(asked), { headers: { "cache-control": "no-store" } });
}
