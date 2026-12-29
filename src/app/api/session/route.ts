import { loginAccept, loginCheck, OpsError } from "@/core/ops";
import { selfHost } from "@/core/self-host";
import { devAuth, endSession, startSession, userFromFirebaseToken } from "@/lib/session";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { idToken?: string; dev?: boolean; email?: unknown; password?: unknown; code?: unknown };
  try {
    if (selfHost()) {
      // A link from the server's owner: the person sets their password with it and is signed in.
      if (typeof body.code === "string" && typeof body.password === "string" && body.code.length < 100 && body.password.length <= 1000) {
        const user = await loginAccept(body.code, body.password);
        if (!user) return Response.json({ error: "This link no longer counts" }, { status: 410 });
        await startSession(user);
        return Response.json({ ok: true });
      }
      const [email, password] = [body.email, body.password];
      if (typeof email !== "string" || typeof password !== "string" || email.length > 320 || password.length > 1000) return Response.json({ error: "Sign-in failed" }, { status: 401 });
      const answer = await loginCheck(email, password);
      if ("refused" in answer) return Response.json({ error: answer.refused === "wait" ? "Too many tries" : "Sign-in failed" }, { status: answer.refused === "wait" ? 429 : 401 });
      await startSession(answer.user);
    } else if (body.idToken) await startSession(await userFromFirebaseToken(body.idToken));
    else if (body.dev && devAuth) await startSession({ id: "dev-user", email: "demo@localhost", name: "Demo", verified: true });
    else return Response.json({ error: "Sign-in failed" }, { status: 401 });
  } catch (e) {
    if (e instanceof OpsError) return Response.json({ error: e.message }, { status: 422 });
    // A server of one's own has no other place that says what went wrong; a wrong password never comes here.
    if (selfHost()) { console.error("sign-in", e); return Response.json({ error: "Sign-in failed" }, { status: 500 }); }
    return Response.json({ error: "Sign-in failed" }, { status: 401 });
  }
  return Response.json({ ok: true });
}

export async function DELETE() {
  await endSession();
  return Response.json({ ok: true });
}
