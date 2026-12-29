import { appFeed } from "@/core/ops";
import { appRoute, preflight } from "@/lib/app-api";

/** What happened, newest first; `before` (an entry's number) pages back, `q` searches. */
export const GET = appRoute(async ({ ctx }, req) => {
  const url = new URL(req.url);
  const before = Number(url.searchParams.get("before"));
  return appFeed(ctx.workspaceId, { before: Number.isInteger(before) && before > 0 ? before : undefined, query: url.searchParams.get("q") ?? undefined });
});
export const OPTIONS = preflight;
