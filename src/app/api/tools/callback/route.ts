import { redirect } from "next/navigation";
import { OpsError, toolConnectFinish } from "@/core/ops";
import { requireActive } from "@/lib/session";

/** Where the provider sends the founder back after signing in: reads where the connection stands and notes it. */
export async function GET(req: Request) {
  const { ctx } = await requireActive();
  const id = new URL(req.url).searchParams.get("c") ?? "";
  let ok = false;
  try {
    // The connection must be one this company started; toolConnectFinish finds it only there.
    if (/^[0-9a-f-]{36}$/.test(id)) ok = (await toolConnectFinish(ctx, id)).status !== "failed";
  } catch (e) {
    if (!(e instanceof OpsError)) console.error("tool connect callback failed", e);
  }
  redirect(ok ? "/accounts#tools" : "/accounts?tools=failed#tools");
}
