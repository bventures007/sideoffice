"use server";

import { BRAND } from "@/core/brand";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { coachAdd, coachContactSet, coachRemove, accountActivate, accountPause, accountReset, getWorkspace, OpsError, planSet, supportKeyCreate, supportKeyRevoke, supportPerson, supportPersonAdd, supportPersonRemove, supportViewable, supportViewed } from "@/core/ops";
import { operatorMailSend } from "@/lib/operator-mail";
import { adminEmails, enterPlayground, enterSupport, getUser, isAdmin } from "@/lib/session";

/** The operator lets one account in. Checked again here: the page not showing the button is no protection. */
export async function activate(form: FormData) {
  const user = await getUser();
  if (!isAdmin(user)) notFound();
  await accountActivate(String(form.get("id") ?? ""), `operator:${user!.email}`);
  revalidatePath("/admin");
}

/** The operator sets an account's package: Pro once the payment is agreed, or back to Free. */
export async function setPackage(form: FormData) {
  const user = await getUser();
  if (!isAdmin(user)) notFound();
  const ws = await getWorkspace(String(form.get("id") ?? ""));
  if (!ws) notFound();
  try {
    await planSet({ workspaceId: ws.id, actor: `operator:${user!.email}`, locale: ws.locale }, form.get("plan") === "pro" ? "pro" : "start");
  } catch (e) {
    if (e instanceof OpsError) redirect(`/admin?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/", "layout");
}

/** The operator pauses an account (its owner then sees the maintenance notice) or opens it again. */
export async function pause(form: FormData) {
  const user = await getUser();
  if (!isAdmin(user)) notFound();
  await accountPause(String(form.get("id") ?? ""), `operator:${user!.email}`, form.get("paused") === "1");
  revalidatePath("/", "layout");
}

/** Sends the operator's note once, so they can see that the way to their inbox works. */
export async function testMail() {
  const user = await getUser();
  if (!isAdmin(user)) notFound();
  const problem = await operatorMailSend(`${BRAND}: test note`, ["This is a test of the note you get when someone signs up."]);
  redirect(`/admin?mail=${problem ? encodeURIComponent(problem.slice(0, 150)) : "sent"}`);
}

/** Puts an account back to the start. The business layer refuses it unless the account's address was typed. */
export async function resetAccount(form: FormData) {
  const user = await getUser();
  if (!isAdmin(user)) notFound();
  try {
    await accountReset(String(form.get("id") ?? ""), `operator:${user!.email}`, String(form.get("confirm") ?? ""));
  } catch (e) {
    if (e instanceof OpsError) redirect(`/admin?show=active&reset=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/", "layout");
  redirect("/admin?show=active&reset=done");
}

/** The signed-in person, if they may do support: an operator, or someone an operator marked. Never by an address the sign-in provider does not vouch for. */
async function supportSelf() {
  const user = await getUser();
  const person = user?.verified ? await supportPerson(user.email, adminEmails()) : null;
  if (!person) notFound();
  return person;
}

/** Makes a support key for the signed-in person and hands it back once, to be shown and never again. */
export async function supportKeyMake(_prev: unknown, form: FormData): Promise<string | { error: string }> {
  const person = await supportSelf();
  try {
    return (await supportKeyCreate(person, String(form.get("label") ?? ""))).token;
  } catch (e) {
    if (e instanceof OpsError) return { error: e.message };
    throw e;
  }
}

/** Revokes a key: one's own, or as an operator anyone's. */
export async function supportKeyDrop(form: FormData) {
  const person = await supportSelf();
  try {
    await supportKeyRevoke(person, String(form.get("id") ?? ""));
  } catch (e) {
    if (!(e instanceof OpsError)) throw e;
  }
  revalidatePath("/admin/keys");
}

/** An operator marks someone for support, by the address they sign in with and the name a company's journal shows. */
export async function supportMark(form: FormData) {
  const user = await getUser();
  if (!isAdmin(user)) notFound();
  try {
    await supportPersonAdd(user!.email!, String(form.get("email") ?? ""), String(form.get("name") ?? ""));
  } catch (e) {
    if (e instanceof OpsError) redirect(`/admin/keys?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/admin/keys");
}

/** An operator takes someone off support; their keys end at once. */
export async function supportUnmark(form: FormData) {
  const user = await getUser();
  if (!isAdmin(user)) notFound();
  await supportPersonRemove(user!.email!, String(form.get("email") ?? ""));
  revalidatePath("/admin/keys");
}

/** An operator looks at a company opened to support, read-only, in the browser; the visit is journalled there under their name. */
export async function supportLook(form: FormData) {
  const user = await getUser();
  if (!isAdmin(user)) notFound();
  const company = await supportViewable(String(form.get("id") ?? ""));
  if (!company) redirect("/admin");
  const person = (await supportPerson(user!.email, adminEmails()))!;
  await supportViewed({ workspaceId: company.id, actor: `support:${person.name}`, locale: company.locale }, person.name);
  await enterPlayground(false);
  await enterSupport(company.id);
  revalidatePath("/", "layout");
  redirect("/desk");
}

/** An operator lets someone coach (rule 41), by the address they sign in with and the name a company's journal shows. */
export async function coachMark(form: FormData) {
  const user = await getUser();
  if (!isAdmin(user)) notFound();
  try {
    await coachAdd(user!.email!, String(form.get("email") ?? ""), String(form.get("name") ?? ""));
  } catch (e) {
    if (e instanceof OpsError) redirect(`/admin?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/admin");
}

/** An operator takes someone off the coaches; their seats open nothing any more. */
export async function coachUnmark(form: FormData) {
  const user = await getUser();
  if (!isAdmin(user)) notFound();
  await coachRemove(user!.email!, String(form.get("email") ?? ""));
  revalidatePath("/admin");
}

/** An operator sets where founders without a coach get one (rule 41): the button on the Sparring page. Empty takes it away. */
export async function coachContactSave(form: FormData) {
  const user = await getUser();
  if (!isAdmin(user)) notFound();
  try {
    await coachContactSet(user!.email!, String(form.get("contact") ?? ""));
  } catch (e) {
    if (e instanceof OpsError) redirect(`/admin?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/admin");
  revalidatePath("/sparring");
}
