import { appDecisions } from "@/core/ops";
import { appRoute, preflight } from "@/lib/app-api";

/** What waits for the human, the oldest first; who only looks at the demo gets no handover's link. */
export const GET = appRoute(async ({ ctx, demo }) => ({ decisions: await appDecisions(ctx.workspaceId, { links: !demo }) }));
export const OPTIONS = preflight;
