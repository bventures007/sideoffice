"use server";

import { redirect } from "next/navigation";
import { companyDecline, companyTakeOver, OpsError, ownWorkspace } from "@/core/ops";
import { enterCompany, getUser } from "@/lib/session";

/** The person says the company opened for their address is theirs (rule 43), and is in it at once. */
export async function mineTake(form: FormData) {
  const user = await getUser();
  if (!user) redirect("/login");
  const id = String(form.get("company") ?? "");
  let taken = false;
  try {
    await companyTakeOver(user, id);
    taken = true;
  } catch (e) {
    // Taken back or already taken over in the meantime: their own account opens as usual.
    if (!(e instanceof OpsError)) throw e;
  }
  // Beside an account they had it is a further one of theirs; else it is their account itself.
  await enterCompany(taken && (await ownWorkspace(user.id))?.id !== id ? id : null);
  redirect("/desk");
}

/** "Not mine": they go on with an account of their own, and the address opens that company no more. */
export async function mineDecline(form: FormData) {
  const user = await getUser();
  if (!user) redirect("/login");
  await companyDecline(user, String(form.get("company") ?? ""));
  redirect("/desk");
}
