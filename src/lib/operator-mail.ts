/**
 * A note to the operator when something happens that they want to know at once (a new account, a request for Pro, …).
 * Sent through our own small worker (`cloudflare/notify-worker`, `NOTIFY_URL` and `NOTIFY_SECRET`), which can
 * deliver to the operator's one confirmed address and to nobody else; without the two variables nothing is
 * sent. It carries counts, what was chosen and, for a new account, the person's sign-in address so the
 * operator sees who it is (the worker delivers to the operator alone); never free text. The rest stands on
 * `/admin`. Returns what went wrong, or null.
 */
export async function operatorMailSend(subject: string, lines: string[]): Promise<string | null> {
  const url = process.env.NOTIFY_URL;
  const secret = process.env.NOTIFY_SECRET;
  if (!url || !secret) return "NOTIFY_URL and NOTIFY_SECRET are not set";
  const text = [...lines, "", `${process.env.APP_URL ?? ""}/admin`].join("\n");
  try {
    const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: JSON.stringify({ subject, text }), signal: AbortSignal.timeout(8000) });
    return r.ok ? null : `${r.status} ${(await r.text()).slice(0, 200)}`;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** The same, beside an action: it never fails the action it follows from and never makes it wait. */
export function operatorMail(subject: string, lines: string[]) {
  if (!process.env.NOTIFY_URL) return;
  void operatorMailSend(subject, lines).then((problem) => problem && console.error("operator mail:", problem));
}
