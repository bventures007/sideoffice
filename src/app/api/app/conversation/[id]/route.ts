import { taskCancel } from "@/core/ops";
import { appRoute, preflight } from "@/lib/app-api";

/** The human takes back a task they gave, while it is open (the desk's `closeTask` with cancel). */
export const DELETE = appRoute<{ id: string }>(async ({ ctx }, _req, { id }) => {
  await taskCancel(ctx, id, "");
  return { ok: true };
}, { write: true });
export const OPTIONS = preflight;
