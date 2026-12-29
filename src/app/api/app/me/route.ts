import { appHome, companiesWaiting } from "@/core/ops";
import { APP_API, appRoute, preflight } from "@/lib/app-api";

/**
 * The head of the phone app: the company, the co-founder's presence, how many decisions wait, and the companies the
 * person may switch between with what waits in each (none while they only look at the demo).
 */
export const GET = appRoute(async ({ ctx, demo, user, sandbox, hasSandbox, sandboxName }) => {
  const [home, companies] = await Promise.all([appHome(ctx.workspaceId), demo ? [] : companiesWaiting(user.id)]);
  return { ...home, api: APP_API, demo, sandbox, hasSandbox, sandboxName, companies: companies.map((c) => ({ ...c, current: c.id === ctx.workspaceId })), you: { name: user.name, email: user.email } };
});
export const OPTIONS = preflight;
