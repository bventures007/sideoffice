"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  type UserCredential,
} from "firebase/auth";
import type { Dict } from "@/i18n/en";
import { firebaseAuth, firebaseConfigured } from "@/lib/firebase";

const providers = [
  { key: "google", make: () => new GoogleAuthProvider() },
  { key: "apple", make: () => new OAuthProvider("apple.com") },
  // Microsoft is hidden while its app registration lacks the return address of the site
  // (https://<site>/__/auth/handler); add the line back once it is there.
  // { key: "microsoft", make: () => new OAuthProvider("microsoft.com") },
] as const;

type Texts = Omit<Dict["login"], "selfHost"> & { signIn: string };

export function LoginForm({ devAuth, next, t }: { devAuth: boolean; next?: string | null; t: Texts }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  // Set Firebase up when the page loads, not on the first click: Safari only opens a popup straight from the
  // click, and the first setup waits for Firebase's helper frame, which made the first Google click fail.
  useEffect(() => {
    if (firebaseConfigured) firebaseAuth();
  }, []);

  async function finish(body: object) {
    const res = await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error("session");
    router.replace(next ?? "/desk");
    router.refresh();
  }

  async function run(signIn: () => Promise<UserCredential>) {
    setBusy(true);
    setError(null);
    try {
      const cred = await signIn();
      await finish({ idToken: await cred.user.getIdToken() });
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        setError(t.errors[code] ?? t.failed);
      }
      setBusy(false);
    }
  }

  function emailSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const email = String(data.get("email"));
    const password = String(data.get("password"));
    const create = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "create";
    run(() => (create ? createUserWithEmailAndPassword : signInWithEmailAndPassword)(firebaseAuth(), email, password));
  }

  const demo = devAuth && (
    <button className="btn" disabled={busy} onClick={() => { setBusy(true); finish({ dev: true }).catch(() => setBusy(false)); }}>
      {t.demo}
    </button>
  );

  if (!firebaseConfigured) {
    return (
      <div className="flex flex-col gap-3 text-center">
        <p className="text-sm text-mute">{t.notConfigured}</p>
        {demo}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {providers.map((p) => (
        <button key={p.key} className="btn" disabled={busy} onClick={() => run(() => signInWithPopup(firebaseAuth(), p.make()))}>
          {t[p.key]}
        </button>
      ))}
      <div className="my-2 flex items-center gap-3 text-xs text-mute">
        <span className="h-px flex-1 bg-line" /> {t.or} <span className="h-px flex-1 bg-line" />
      </div>
      <form onSubmit={emailSubmit} className="flex flex-col gap-3">
        <input className="field" name="email" type="email" placeholder={t.email} aria-label={t.email} autoComplete="email" required />
        <input className="field" name="password" type="password" placeholder={t.password} aria-label={t.password} autoComplete="current-password" minLength={6} required />
        <div className="grid grid-cols-2 gap-3">
          <button className="btn-primary" value="login" disabled={busy}>{t.signIn}</button>
          <button className="btn" value="create" disabled={busy}>{t.create}</button>
        </div>
      </form>
      {demo}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
