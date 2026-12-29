import { timingSafeEqual } from "node:crypto";
import { mailTick } from "@/core/mail-archive";

/**
 * Takes mailboxes over into the archive and keeps them in step: the live changes, the past month by month, and
 * fetching what is listed (`mailTick`). Called every minute by a scheduler (a Railway cron service) with the
 * server's MAIL_SECRET; without one configured this address does not exist.
 */
export async function POST(req: Request) {
  const secret = process.env.MAIL_SECRET;
  const given = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!secret || secret.length < 24 || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) return new Response("Not found", { status: 404 });
  return Response.json({ worked: await mailTick() });
}
