"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import type { ProReason } from "@/core/plans";
import { refused, toast } from "./ActionForm";

/** Uploads one file. With `about` it is hung on that key at once (a project); `small` is the quiet form inside a row. */
export function UploadButton({ t, about, small = false }: { t: { upload: string; uploaded: string; uploadFailed: string }; about?: { kind: string; key: string }; small?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function send(file: File) {
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      if (about) {
        form.set("kind", about.kind);
        form.set("key", about.key);
      }
      const res = await fetch("/api/files", { method: "POST", body: form });
      const json = (await res.json().catch(() => ({}))) as { error?: string; pro?: ProReason };
      if (!res.ok) refused({ error: json.error ?? t.uploadFailed, pro: json.pro });
      else {
        toast(t.uploaded);
        router.refresh();
      }
    } catch {
      toast(t.uploadFailed, "error");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <>
      <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => e.target.files?.[0] && void send(e.target.files[0])} />
      <button type="button" className={small ? "btn shrink-0 px-2 py-1 text-xs" : "btn-primary shrink-0"} disabled={busy} onClick={() => input.current?.click()}>
        <Upload size={small ? 13 : 15} /> {t.upload}
      </button>
    </>
  );
}
