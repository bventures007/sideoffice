import { timingSafeEqual } from "node:crypto";
import { platformTick } from "@/core/clock";

/**
 * The platform's clock, called every few minutes by a scheduler (a Railway cron service) with the server's
 * WORKER_SECRET (a self-hosted server beats by itself, `core/clock.ts`); without one configured this address does not exist. It picks up the workers' runs that are due
 * (one a server restart left behind, one whose question was answered or waited too long), and it nudges by the
 * companies' rules: again where an AI did not answer, and with a check-in where one with open work fell silent
 * (`nudgeTick`), and it erases people whose restriction ended with the last period of keeping (`restrictionsDue`), and it measures every mirrored company's takeover readiness, journalled when it changes (`readinessTick`), and it looks in every company at work for what does not add up (`officeCheckTick`, rule 42), it lets the advisor work out a fix where the founder switched that on (`aheadTick`, rule 34), and it tells an account whose trial ends within days (`trialTick`, rule 26), and it takes over as contacts the people a company writes with both ways (`contactsFromMailTick`, rule 35). Runs and nudges also start by themselves when something happens; this is the safety net and the beat.
 */
export async function POST(req: Request) {
  const secret = process.env.WORKER_SECRET;
  const given = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!secret || secret.length < 24 || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) return new Response("Not found", { status: 404 });
  return Response.json(await platformTick());
}
