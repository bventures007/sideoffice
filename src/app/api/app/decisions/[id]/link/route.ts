import { handoverLinkCreate, handoverPath } from "@/core/ops";
import { appRoute, preflight } from "@/lib/app-api";

/** A new link for a handover the human carries, made when they pass it on and the one before has run out. */
export const POST = appRoute<{ id: string }>(async ({ ctx }, _req, { id }) => ({ link: handoverPath((await handoverLinkCreate(ctx, id)).token) }), { write: true });
export const OPTIONS = preflight;
