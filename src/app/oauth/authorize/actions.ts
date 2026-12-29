"use server";

import { NEW_ACCESS_TOOLS } from "@/core/tool-profile";
import { redirect } from "next/navigation";
import { invitationAccept, OAuthError, oauthApprove, OpsError, PlanLimit, supportApprove, supportPerson } from "@/core/ops";
import { adminEmails, endSession, getUser, requireActive } from "@/lib/session";
import { scopeInput } from "@/components/ScopeFields";
import { answer, checkRequest, freshSignIn, readRequest } from "./request";

/** The human's answer on the consent page. Everything the form carries is checked again; nothing in it is trusted. */
export async function decide(form: FormData) {
  const r = readRequest((name) => form.get(name));
  const checked = await checkRequest(r);
  if ("stop" in checked) redirect("/connect");
  if ("back" in checked) redirect(checked.back);
  const { ctx } = await requireActive();
  // The person switched companies in another tab since this page was shown: the yes was for the company it named, so ask again.
  if (form.get("company") !== ctx.workspaceId) redirect(again(r));
  if (form.get("decision") !== "allow") redirect(answer(r, checked.issuer, { error: "access_denied", error_description: "The human said no" }));
  let code: string;
  const access = form.get("access");
  // "Only some areas": the areas ticked and the day it ends, checked in the business layer like everything else.
  const scope = access === "scoped" ? scopeInput(form) : undefined;
  try {
    code = await oauthApprove(ctx, { client: checked.client, redirectUri: r.redirect_uri, challenge: r.code_challenge, access: access === "read" ? "read" : "write", roleKey: checked.roleKey || undefined, scope, tools: NEW_ACCESS_TOOLS, replace: typeof form.get("replace") === "string" ? (form.get("replace") as string) || undefined : undefined });
  } catch (e) {
    // No area ticked, or an end in the past: the same request again, with the areas open and the reason.
    if (e instanceof OpsError && scope) redirect(`/oauth/authorize?${new URLSearchParams({ ...Object.fromEntries(Object.entries(r).filter(([, v]) => v)), scope_error: "1" }).toString()}`);
    // The package lets no further agent in: the human is shown where to make room, the application gets no answer yet.
    if (e instanceof PlanLimit) redirect("/connect?full=agents");
    // The address named a team member this company does not have: the application is told, at its own address.
    if (e instanceof OAuthError) redirect(answer(r, checked.issuer, { error: e.code, error_description: e.message }));
    throw e;
  }
  redirect(answer(r, checked.issuer, { code }));
}

/** The request again as an address of the consent page, to come back to after signing in or after a refusal. */
const again = (r: ReturnType<typeof readRequest>) => `/oauth/authorize?${new URLSearchParams(Object.entries(r).filter(([, v]) => v)).toString()}`;

/**
 * The invited person's answer. They have no company here: the session only says who they are, and the business
 * layer checks that it is the address the founder invited (`invitationAccept`).
 */
export async function decideInvite(form: FormData) {
  const r = readRequest((name) => form.get(name));
  const checked = await checkRequest(r);
  if ("stop" in checked) redirect("/");
  if ("back" in checked) redirect(checked.back);
  if (!checked.invite) redirect(again(r));
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(again(r))}`);
  if (form.get("decision") !== "allow") redirect(answer(r, checked.issuer, { error: "access_denied", error_description: "The invited person said no" }));
  let code: string;
  try {
    code = await invitationAccept(user, { code: checked.invite, client: checked.client, redirectUri: r.redirect_uri, challenge: r.code_challenge });
  } catch (e) {
    // Taken back, another address, ended: the page says why.
    if (e instanceof OpsError) redirect(again(r));
    if (e instanceof OAuthError) redirect(answer(r, checked.issuer, { error: e.code, error_description: e.message }));
    if (e instanceof PlanLimit) redirect(answer(r, checked.issuer, { error: "temporarily_unavailable", error_description: "The company that invited you has no room for another access" }));
    throw e;
  }
  redirect(answer(r, checked.issuer, { code }));
}

/**
 * The yes to the support connector: only a person the operator lets do support, signed in with a vouched address a
 * moment ago. Their AI then reads what is opened to support, as them.
 */
export async function decideSupport(form: FormData) {
  const r = readRequest((name) => form.get(name));
  const checked = await checkRequest(r);
  if ("stop" in checked) redirect("/");
  if ("back" in checked) redirect(checked.back);
  if (!checked.support) redirect(again(r));
  const user = await getUser();
  const person = user?.verified ? await supportPerson(user.email, adminEmails()) : null;
  if (!person || !freshSignIn(user?.signedInAt)) redirect(again(r));
  if (form.get("decision") !== "allow") redirect(answer(r, checked.issuer, { error: "access_denied", error_description: "The human said no" }));
  let code: string;
  try {
    code = await supportApprove(person, { client: checked.client, redirectUri: r.redirect_uri, challenge: r.code_challenge });
  } catch (e) {
    if (e instanceof OAuthError) redirect(answer(r, checked.issuer, { error: e.code, error_description: e.message }));
    if (e instanceof OpsError) redirect(answer(r, checked.issuer, { error: "temporarily_unavailable", error_description: e.message }));
    throw e;
  }
  redirect(answer(r, checked.issuer, { code }));
}

/** Signed in with the wrong account: out, and back to the same invitation through the sign-in. */
export async function switchAccount(form: FormData) {
  const r = readRequest((name) => form.get(name));
  await endSession();
  redirect(`/login?next=${encodeURIComponent(again(r))}`);
}
