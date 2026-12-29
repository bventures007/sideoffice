import { appLive } from "@/core/ops";
import { appRoute, preflight } from "@/lib/app-api";

/** The live ticker: the newest entries, or with `after` (an entry's number) only what came since. Only read. */
export const GET = appRoute(async ({ ctx }, req) => {
  const after = Number(new URL(req.url).searchParams.get("after"));
  return appLive(ctx.workspaceId, { after: Number.isInteger(after) && after > 0 ? after : undefined });
});
export const OPTIONS = preflight;
