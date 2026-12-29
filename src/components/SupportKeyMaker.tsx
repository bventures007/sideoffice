"use client";

import { useActionState } from "react";
import { supportKeyMake } from "@/app/admin/actions";
import { CopyField } from "./CopyField";

type Texts = { label: string; labelHint: string; make: string; once: string; key: string; copy: string };

/** Makes a support key for the signed-in person and shows it once. */
export function SupportKeyMaker({ t }: { t: Texts }) {
  const [result, action, pending] = useActionState(supportKeyMake, null);
  if (typeof result === "string") {
    return (
      <div className="w-full">
        <CopyField label={t.key} value={result} copy={t.copy} />
        <p className="mt-1 text-xs text-mute">{t.once}</p>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1">
        <span className="text-mute">{t.label}</span>
        <input name="label" required maxLength={60} placeholder={t.labelHint} className="field py-1" />
      </label>
      <button className="btn-primary" disabled={pending}>{t.make}</button>
      {result && typeof result === "object" && <p role="alert" className="w-full text-danger">{result.error}</p>}
    </form>
  );
}
