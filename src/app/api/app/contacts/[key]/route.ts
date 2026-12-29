import { contactConnected, contactGet, OpsError } from "@/core/ops";
import { appRoute, preflight } from "@/lib/app-api";

/** One contact: who it is and how to reach it, then what hangs on it (open items and projects, roles, mail). */
export const GET = appRoute<{ key: string }>(async ({ ctx }, _req, { key }) => {
  const contact = await contactGet(ctx.workspaceId, key);
  // Erased and restricted people stay out of the app as they stay out of every list (`contactVisible`).
  if (!contact || contact.erasedAt || contact.restrictedUntil) throw new OpsError("Not found");
  return { contact, connected: await contactConnected(ctx.workspaceId, contact.key) };
});
export const OPTIONS = preflight;
