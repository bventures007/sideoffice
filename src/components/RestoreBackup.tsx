"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";

type Texts = { button: string; busy: string; done: string; failed: string; password: string; locked: Record<string, string> };

/** Picks a backup archive and sends it as it is. The server decides whether it may be put back and says why not. */
export function RestoreBackup({ t, next }: { t: Texts; next: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [state, setState] = useState<{ busy?: boolean; message?: string; error?: boolean }>({});
  const router = useRouter();

  async function send(file: File) {
    setState({ busy: true });
    try {
      const res = await fetch("/api/restore", { method: "POST", headers: { "content-type": "application/zip", ...(password ? { "x-backup-password": encodeURIComponent(password) } : {}) }, body: file });
      const body = (await res.json().catch(() => ({}))) as { error?: string; locked?: string };
      if (!res.ok) return setState({ message: t.locked[body.locked ?? ""] ?? body.error ?? t.failed, error: true });
      setState({ message: t.done });
      router.replace(next);
      router.refresh();
    } catch {
      setState({ message: t.failed, error: true });
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <input ref={input} type="file" accept=".zip,application/zip" hidden onChange={(e) => e.target.files?.[0] && send(e.target.files[0])} />
      <label className="flex w-full max-w-xs flex-col gap-1 text-sm">{t.password}<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" className="field" /></label>
      <button type="button" className="btn" disabled={state.busy} onClick={() => input.current?.click()}><Upload size={15} /> {state.busy ? t.busy : t.button}</button>
      {state.message && <p role="status" className={`text-sm ${state.error ? "text-danger" : "text-mute"}`}>{state.message}</p>}
    </div>
  );
}
