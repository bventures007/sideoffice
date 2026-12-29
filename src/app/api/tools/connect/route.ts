import { redirect } from "next/navigation";
import { OpsError, toolConnectStart } from "@/core/ops";
import { origin } from "@/lib/origin";
import { requireActive } from "@/lib/session";

/**
 * Starts connecting a toolkit to the tool cupboard (rule 38): the provider makes a sign-in page, the founder signs
 * in there and comes back to `/api/tools/callback` with the connection's id. `?toolkit=notion`.
 */
export async function GET(req: Request) {
  const { ctx } = await requireActive();
  const toolkit = new URL(req.url).searchParams.get("toolkit") ?? "";
  const base = await origin();
  let url: string | null = null;
  try {
    url = (await toolConnectStart(ctx, toolkit, (id) => `${base}/api/tools/callback?c=${id}`)).url;
  } catch (e) {
    if (!(e instanceof OpsError)) console.error("tool connect failed", e);
  }
  redirect(url ?? "/accounts?tools=failed#tools");
}
