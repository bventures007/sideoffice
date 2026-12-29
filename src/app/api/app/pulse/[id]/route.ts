import { companyPulseRun, OpsError } from "@/core/ops";
import { appRoute, preflight } from "@/lib/app-api";

/** One run to watch again, step by step, with the last runs of the same entry to compare. Only read. */
export const GET = appRoute<{ id: string }>(async ({ ctx }, _req, { id }) => {
  const run = await companyPulseRun(ctx.workspaceId, id);
  if (!run) throw new OpsError("Run not found");
  return run;
});
export const OPTIONS = preflight;
