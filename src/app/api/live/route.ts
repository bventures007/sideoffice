import { journalLive } from "@/core/ops";
import { getI18n } from "@/i18n";
import { liveRows } from "@/lib/live-rows";
import { requireWorkspace } from "@/lib/session";

/** How many entries one look reads at most, the first and every later one. */
const LIVE_READ = { first: 300, since: 300 };

/**
 * The live ticker's new lines for the signed-in person's company (`LiveTicker`): only what came after `after`, rendered
 * as the page renders them. Only read; asked every few seconds while a ticker is open and its tab in view.
 */
export async function GET(req: Request) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const after = Number(new URL(req.url).searchParams.get("after"));
  const since = Number.isInteger(after) && after > 0 ? after : undefined;
  const rows = await journalLive(workspace.id, { after: since, limit: since ? LIVE_READ.since : LIVE_READ.first });
  return Response.json({ rows: liveRows(rows, locale, t, workspace.timezone) }, { headers: { "cache-control": "private, no-store" } });
}
