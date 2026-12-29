import { appTasks } from "@/core/ops";
import { appRoute, preflight } from "@/lib/app-api";

/** The open tasks, to look over: where each stands, with whom, what comes next. */
export const GET = appRoute(async ({ ctx }) => appTasks(ctx.workspaceId));
export const OPTIONS = preflight;
