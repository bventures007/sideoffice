/**
 * Sending to phones through Expo's push service, which hands a message on to Apple or Google. Plumbing only: what
 * is sent and to whom is decided in `ops.ts`, after the action that caused it was committed. The address is fixed
 * and ours to choose, never one a user gave. `EXPO_ACCESS_TOKEN` is needed only if the Expo project demands it.
 */
const URL = "https://exp.host/--/api/v2/push/send";
const CHUNK = 100;

export type PushMessage = { to: string; title: string; body: string; data?: Record<string, string>; /** The number on the app's icon (iPhone); left out, the icon keeps what it shows. */ badge?: number };
/** Per message: delivered to the push service, or the phone no longer exists (the app was removed or signed out). */
export type PushResult = { to: string; ok: boolean; gone: boolean; /** What the push service said when it did not take the message. */ error?: string };

export const isPushToken = (t: string) => /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/.test(t);

export async function sendPush(messages: PushMessage[]): Promise<PushResult[]> {
  const out: PushResult[] = [];
  for (let i = 0; i < messages.length; i += CHUNK) {
    const part = messages.slice(i, i + CHUNK);
    const res = await fetch(URL, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        ...(process.env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
      },
      body: JSON.stringify(part.map((m) => ({ ...m, sound: "default", priority: "high" }))),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    const tickets = ((await res?.clone().json().catch(() => null)) as { data?: { status: string; details?: { error?: string } }[] } | null)?.data;
    part.forEach((m, n) => {
      const t = tickets?.[n];
      const error = t?.status === "ok" ? undefined : (t?.details?.error ?? (res ? (res.ok ? "no answer" : `HTTP ${res.status}`) : "unreachable"));
      out.push({ to: m.to, ok: t?.status === "ok", gone: t?.details?.error === "DeviceNotRegistered", ...(error ? { error } : {}) });
    });
  }
  return out;
}
