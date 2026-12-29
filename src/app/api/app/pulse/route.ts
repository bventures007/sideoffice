import { companyPulse, pulseLanes, type PulseLanesBy } from "@/core/ops";
import { appRoute, preflight } from "@/lib/app-api";

const BY: PulseLanesBy[] = ["member", "agent"];

/**
 * The company's day to watch: what the AI does now or when it comes next, today's runs, the week, and every agent
 * since last evening as lanes of beats (`lanes`, `pulseLanes`: the heartbeat picture; apps that do not know it skip
 * it). `?by=member|agent` picks the lanes (left out, or an older app's `area`: as `pulseLanes` decides). Only read.
 */
export const GET = appRoute(async ({ ctx }, req) => {
  const asked = new URL(req.url).searchParams.get("by");
  const by = BY.find((b) => b === asked);
  const [pulse, lanes] = await Promise.all([companyPulse(ctx.workspaceId), pulseLanes(ctx.workspaceId, { range: "night", by })]);
  return { ...pulse, lanes };
});
export const OPTIONS = preflight;
