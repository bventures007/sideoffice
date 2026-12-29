import { appFigures, DESK_PERIODS, type DeskPeriod } from "@/core/ops";
import { appRoute, preflight } from "@/lib/app-api";

/** The figures as on the desk; `period` is week, month or quarter. */
export const GET = appRoute(async ({ ctx }, req) => {
  const p = new URL(req.url).searchParams.get("period") ?? "week";
  return appFigures(ctx.workspaceId, { period: p in DESK_PERIODS ? (p as DeskPeriod) : "week" });
});
export const OPTIONS = preflight;
