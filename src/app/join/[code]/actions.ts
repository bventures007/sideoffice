"use server";

import { redirect } from "next/navigation";
import { coachJoin, OpsError } from "@/core/ops";
import { endSession, enterCoach, enterPlayground, enterSupport, getUser } from "@/lib/session";

/** The person a company was prepared for takes it over (rule 41): the link's code and their own sign-in decide it. */
export async function joinTake(form: FormData) {
  const code = String(form.get("code") ?? "");
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/join/${code}`)}`);
  try {
    await coachJoin(user, code);
  } catch (e) {
    if (e instanceof OpsError) redirect(`/join/${code}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  await enterPlayground(false);
  await enterSupport(null);
  await enterCoach(null);
  redirect("/desk");
}

/** Signed in with another address: sign out and come back to the link. */
export async function joinSwitch(form: FormData) {
  const code = String(form.get("code") ?? "");
  await endSession();
  redirect(`/login?next=${encodeURIComponent(`/join/${code}`)}`);
}
