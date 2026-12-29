"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import type { ProReason } from "@/core/plans";
import { refused, toast } from "./ActionForm";

export type HangOnGroup = { label: string; options: { value: string; label: string }[] };

/**
 * Uploads one file and hangs it at once on what it belongs to: nothing, a project or an object. The choice
 * is sent as `on` ("kind:key"). Inside a `NewDialog`, which closes on success.
 */
export function FileUpload({ t, groups }: { t: { pick: string; hangOn: string; nothing: string; send: string; uploaded: string; uploadFailed: string }; groups: HangOnGroup[] }) {
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const el = form.current!;
    setBusy(true);
    try {
      const res = await fetch("/api/files", { method: "POST", body: new FormData(el) });
      const json = (await res.json().catch(() => ({}))) as { error?: string; pro?: ProReason };
      if (!res.ok) refused({ error: json.error ?? t.uploadFailed, pro: json.pro });
      else {
        toast(t.uploaded);
        el.reset();
        router.refresh();
        el.dispatchEvent(new CustomEvent("action-success", { bubbles: true }));
      }
    } catch {
      toast(t.uploadFailed, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={form} onSubmit={send} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        {t.pick}
        <input type="file" name="file" required className="field" />
      </label>
      <HangOn label={t.hangOn} nothing={t.nothing} groups={groups} />
      <div className="flex justify-end">
        <button className="btn-primary" disabled={busy}>
          <Upload size={15} aria-hidden /> {t.send}
        </button>
      </div>
    </form>
  );
}

/** The choice of what a file belongs to, as one field `on`; used for an upload and for attaching one that exists. */
export function HangOn({ label, nothing, groups, name = "on", className = "flex flex-col gap-1 text-sm" }: { label: string; nothing?: string; groups: HangOnGroup[]; name?: string; className?: string }) {
  return (
    <label className={className}>
      {label}
      <select name={name} className="field" defaultValue="">
        {nothing !== undefined && <option value="">{nothing}</option>}
        {groups.filter((g) => g.options.length > 0).map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
