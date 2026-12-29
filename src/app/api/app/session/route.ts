import { loginPhone, loginPhoneEnd } from "@/core/ops";
import { selfHost } from "@/core/self-host";
import { APP_API, bodyOf, json, preflight, tokenOf } from "@/lib/app-api";

/**
 * Signing the phone app in to a self-hosted server (rule 44). GET says, to anyone, that a SideOffice is here, whether it is
 * someone's own and what its door can do, so the app can tell a wrong address from a wrong password. POST { email,
 * password } answers with a token, DELETE ends it. The cloud signs in through Firebase and answers only the GET.
 */
export const GET = () => json({ sideoffice: true, own: selfHost(), api: APP_API });

export async function POST(req: Request) {
  if (!selfHost()) return json({ error: "Not found" }, 404);
  const { email, password } = await bodyOf(req);
  if (typeof email !== "string" || typeof password !== "string" || email.length > 320 || password.length > 1000) return json({ error: "Sign-in failed" }, 401);
  const answer = await loginPhone(email, password);
  if ("refused" in answer) return json({ error: answer.refused === "wait" ? "Too many tries" : "Sign-in failed" }, answer.refused === "wait" ? 429 : 401);
  return json({ ...answer, api: APP_API });
}

export async function DELETE(req: Request) {
  const token = tokenOf(req);
  if (token) await loginPhoneEnd(token);
  return json({ ok: true });
}

export const OPTIONS = preflight;
