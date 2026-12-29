import { accountDelete, OpsError } from "@/core/ops";
import { selfHost } from "@/core/self-host";
import { appleRevoke } from "@/lib/apple";
import { appRoute, bodyOf, preflight, text } from "@/lib/app-api";

/**
 * The person deletes their account from the phone ({ appleCode } when they confirmed it with Apple). Always their own,
 * whichever company the app looks at, and in every state of it: waiting, paused or without a company. Refused with the
 * reason while a further company would be left without anyone. Then Apple is told that the sign-in is over; the app
 * deletes the sign-in at Firebase itself.
 * On a self-hosted server the sign-in is the server's own and goes with the account, so it asks itself for a fresh one.
 */
export const DELETE = appRoute(async ({ user, own }, req) => {
  if (selfHost() && !(user.signedInAt && Date.now() - user.signedInAt.getTime() < 5 * 60_000)) throw new OpsError("Sign in once more before deleting the account.");
  const appleCode = text((await bodyOf(req)).appleCode, 2000);
  await accountDelete(user, own?.id ?? null);
  // The account is gone by now, so Apple being unreachable never turns the answer into a failure.
  if (appleCode) await appleRevoke(appleCode);
  return { deleted: true };
}, { write: true, leaving: true });

export const OPTIONS = preflight;
