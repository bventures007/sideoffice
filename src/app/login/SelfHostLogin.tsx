"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

/** The sign-in of a self-hosted server, checked by the server itself. `secure`: whether the session's cookie needs https. `set`: a link to set the password with instead. */
export function SelfHostLogin({ next, secure, set, t }: { next?: string | null; secure: boolean; set?: { code: string; email: string; min: number }; t: { email: string; password: string; signIn: string; failed: string; selfHost: { wrong: string; wait: string; needsHttps: string; forgot: string; gone?: string } } }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  // Known in the browser alone: opened without https, the browser would drop the cookie and the sign-in begin anew.
  const plain = useSyncExternalStore(() => () => {}, () => window.location.protocol === "http:", () => false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const res = await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...(set ? { code: set.code } : { email: data.get("email") }), password: data.get("password") }) }).catch(() => null);
    if (res?.ok) {
      router.replace(next ?? "/desk");
      router.refresh();
      return;
    }
    setError(res?.status === 429 ? t.selfHost.wait : res?.status === 401 ? t.selfHost.wrong : res?.status === 410 ? (t.selfHost.gone ?? t.failed) : t.failed);
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      {secure && plain && <p role="alert" className="text-sm text-danger">{t.selfHost.needsHttps}</p>}
      <input className="field" name="email" type="email" placeholder={t.email} aria-label={t.email} autoComplete="email" required {...(set ? { value: set.email, readOnly: true } : {})} />
      <input className="field" name="password" type="password" placeholder={t.password} aria-label={t.password} {...(set ? { autoComplete: "new-password", minLength: set.min } : { autoComplete: "current-password" })} required />
      <button className="btn-primary justify-center" disabled={busy}>{t.signIn}</button>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <p className="text-center text-xs text-mute">{t.selfHost.forgot}</p>
    </form>
  );
}
