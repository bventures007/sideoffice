import { redirect } from "next/navigation";
import { jwtVerify } from "jose";
import { mailboxConnect, mailboxReconnect, OpsError, PlanLimit } from "@/core/ops";
import { origin } from "@/lib/origin";
import { requireActive, stateSecret } from "@/lib/session";

export async function GET(req: Request) {
  const { ctx, workspace, user } = await requireActive();
  const q = new URL(req.url).searchParams;
  let box: string | null = null;
  let as: "own" | "archive" = "own";
  let again: string | null = null;
  let refused = false;
  let limit = false;
  try {
    // The state proves this answer belongs to a connection this very human started for this workspace.
    const { payload } = await jwtVerify(q.get("state") ?? "", stateSecret());
    const code = q.get("code");
    if (code && payload.sub === user.id && payload.ws === workspace.id) {
      as = payload.as === "archive" ? "archive" : "own";
      const cb = `${await origin()}/api/google/callback`;
      if (typeof payload.again === "string") {
        // Renewing a sign-in: the same mailbox, its archive and its import kept; another account is refused.
        again = payload.again;
        box = (await mailboxReconnect(ctx, payload.again, code, cb)).id;
      } else box = (await mailboxConnect(ctx, code, cb, as)).id;
    }
  } catch (e) {
    if (e instanceof PlanLimit) limit = true;
    else if (e instanceof OpsError) refused = Boolean(again);
    else console.error("google connect failed", e);
  }
  if (again) {
    const result = box ? "reconnected" : refused ? "other" : "failed";
    redirect(as === "archive" ? `/sources?m=${again}&mail=${result}` : `/channels?mail=${result}#mail`);
  }
  if (limit) redirect(`${as === "archive" ? "/sources" : "/channels"}?mail=limit#pro-mailboxes`);
  // The co-founder's own mailbox is a connection; any other is a source, opened on its own page. Either way the
  // human chooses there how much of its past to take over.
  if (as === "archive") redirect(box ? `/sources?m=${box}` : "/sources?mail=failed");
  redirect(box ? "/channels#mail" : "/channels?mail=failed#mail");
}
