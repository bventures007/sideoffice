import { decidedList } from "@/core/ops";
import { appRoute, preflight } from "@/lib/app-api";

/** What the human decided, newest first, to look back on; `after` (the last page's `nextCursor`) fetches the page before. */
export const GET = appRoute(async ({ ctx }, req) => decidedList(ctx.workspaceId, { after: new URL(req.url).searchParams.get("after") ?? undefined }));
export const OPTIONS = preflight;
