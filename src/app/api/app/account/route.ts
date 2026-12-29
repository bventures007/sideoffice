import { accountDelete } from "@/core/ops";
import { appleRevoke } from "@/lib/apple";
import { appRoute, bodyOf, preflight, text } from "@/lib/app-api";

/**
 * The person deletes their account from the phone ({ appleCode } when they confirmed it with Apple). Always their own,
 * whichever company the app looks at, and in every state of it: waiting, paused or without a company. Refused with the
 * reason while a further company would be left without anyone. Then Apple is told that the sign-in is over; the app
 * deletes the sign-in at Firebase itself.
 */
export const DELETE = appRoute(async ({ user, own }, req) => {
  const appleCode = text((await bodyOf(req)).appleCode, 2000);
  await accountDelete(user, own?.id ?? null);
  // The account is gone by now, so Apple being unreachable never turns the answer into a failure.
  if (appleCode) await appleRevoke(appleCode);
  return { deleted: true };
}, { write: true, leaving: true });

export const OPTIONS = preflight;
