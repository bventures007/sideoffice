import { redirect } from "next/navigation";
import { SignJWT } from "jose";
import { planHasRoom, planUsage } from "@/core/ops";
import { googleAuthUrl, googleConfigured } from "@/core/mail";
import { origin } from "@/lib/origin";
import { requireActive, stateSecret } from "@/lib/session";

/**
 * Starts connecting a Google account: sends the human to Google with a signed, short-lived state. `?as=archive`
 * (from Sources) connects a mailbox as a source the co-founder only reads; otherwise (from Connections) it is the
 * co-founder's own mailbox, the one it writes from. `?again=<mailbox id>` renews the sign-in of a mailbox that is
 * connected, in the role it has (`mailboxReconnect`), and needs no room in the package.
 */
export async function GET(req: Request) {
  const { workspace, user } = await requireActive();
  const q = new URL(req.url).searchParams;
  const as = q.get("as") === "archive" ? "archive" : "own";
  const again = q.get("again");
  if (!googleConfigured()) redirect(as === "archive" ? "/sources" : "/channels");
  // No room for another mailbox: said here, before the human signs in at Google for nothing.
  if (!again && !planHasRoom(await planUsage(workspace.id), "mailboxes")) redirect(`${as === "archive" ? "/sources" : "/channels"}?mail=limit#pro-mailboxes`);
  const state = await new SignJWT({ ws: workspace.id, as, ...(again ? { again } : {}) }).setProtectedHeader({ alg: "HS256" }).setSubject(user.id).setExpirationTime("10m").sign(stateSecret());
  redirect(googleAuthUrl(`${await origin()}/api/google/callback`, state));
}
