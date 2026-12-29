import { importPKCS8, SignJWT } from "jose";

/**
 * Ending "Sign in with Apple" when an account is deleted, as Apple asks (TN3194): the code the phone got from Apple's
 * sheet a moment ago is exchanged for a token, and that token is revoked, so the app leaves the person's list of apps
 * at Apple. Needs the key made for "Sign in with Apple" in the developer account (`APPLE_TEAM_ID`, `APPLE_KEY_ID`,
 * `APPLE_PRIVATE_KEY`). Nothing is stored, and nothing about the person is logged.
 */
const APPLE = "https://appleid.apple.com";
/** The iPhone app's bundle id (`mobile/app.config.ts`): the phone's own sign-in issues its codes to it. */
const CLIENT = "com.bventures.cofounder";

/** Best effort: false when it is not configured or Apple refused, which the log says; never throws. */
export async function appleRevoke(code: string): Promise<boolean> {
  const { APPLE_TEAM_ID: team, APPLE_KEY_ID: kid, APPLE_PRIVATE_KEY: pem } = process.env;
  if (!team || !kid || !pem) {
    console.warn("Sign in with Apple not revoked: APPLE_TEAM_ID, APPLE_KEY_ID or APPLE_PRIVATE_KEY is missing");
    return false;
  }
  try {
    const secret = await new SignJWT({})
      .setProtectedHeader({ alg: "ES256", kid })
      .setIssuer(team)
      .setSubject(CLIENT)
      .setAudience(APPLE)
      .setIssuedAt()
      .setExpirationTime("5m")
      // A key pasted into one line keeps its line breaks as \n.
      .sign(await importPKCS8(pem.replace(/\\n/g, "\n").trim(), "ES256"));
    const post = async (path: string, fields: Record<string, string>) => {
      const res = await fetch(`${APPLE}/auth/${path}`, { method: "POST", body: new URLSearchParams({ client_id: CLIENT, client_secret: secret, ...fields }), signal: AbortSignal.timeout(10_000) });
      if (res.ok) return res;
      const { error } = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(`${path}: HTTP ${res.status} ${error ?? ""}`.trim());
    };
    const { refresh_token: token } = (await (await post("token", { grant_type: "authorization_code", code })).json()) as { refresh_token?: string };
    if (!token) throw new Error("token: no refresh token in the answer");
    await post("revoke", { token, token_type_hint: "refresh_token" });
    return true;
  } catch (e) {
    console.warn("Sign in with Apple not revoked:", e instanceof Error ? e.message : "unknown error");
    return false;
  }
}
