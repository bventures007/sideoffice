import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SANDBOX_CHOICES, isDemoExample } from "@/core/demo-companies";
import * as ops from "@/core/ops";
import { STAGE_VIEW, stageViewOf } from "@/components/nav-all";
import { enterPlayground, requireOwn } from "@/lib/session";

/**
 * The demo view for showing the office: `/demo?stage=1|2|3` (and `&example=<key>`) opens the person's own sandbox,
 * built first if there is none, and shows it in that stage, so the first day and the full office can be shown side
 * by side. It concerns only the person's own demo company, never a real one; the stage is honoured only there.
 */
export async function GET(req: Request) {
  const { user, own } = await requireOwn();
  const url = new URL(req.url);
  const stage = stageViewOf(url.searchParams.get("stage") ?? undefined) ?? 3;
  const asked = url.searchParams.get("example");
  const current = await ops.playgroundExample(user.id);
  const example = isDemoExample(asked) ? asked : (current ?? SANDBOX_CHOICES[0]);
  if (current && example !== current) await ops.playgroundRemove(user.id);
  await ops.playgroundCreate(user, own.locale, example);
  await enterPlayground(true);
  (await cookies()).set(STAGE_VIEW, String(stage), { path: "/", maxAge: 30 * 86400, sameSite: "lax" });
  redirect("/desk");
}
