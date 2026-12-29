"use client";

import { demoNotice, toast } from "./ActionForm";
import { useActionState } from "react";
import { createRoleAccess } from "@/app/(app)/actions";
import { CopyField } from "./CopyField";

type Texts = { createAccess: string; renewAccess: string; tokenOnce: string; token: string; copy: string };

/** Creates the role's own access and shows its token once. */
export function RoleAccess({ roleKey, has, t }: { roleKey: string; has: boolean; t: Texts }) {
  const [result, action, pending] = useActionState(createRoleAccess, null);
  const token = typeof result === "string" ? result : null;
  if (token) {
    return (
      <div className="mt-3 w-full">
        <CopyField label={t.token} value={token} copy={t.copy} />
        <p className="mt-1 text-xs text-mute">{t.tokenOnce}</p>
      </div>
    );
  }
  return (
    <form action={action} onSubmit={(e) => { const demo = demoNotice(); if (demo) { e.preventDefault(); toast(demo, "error"); } }}>
      <input type="hidden" name="key" value={roleKey} />
      <button className="btn px-2 py-1 text-xs" disabled={pending}>{has ? t.renewAccess : t.createAccess}</button>
      {result && typeof result === "object" && <p role="alert" className="mt-2 max-w-xs text-xs text-danger">{result.error}</p>}
    </form>
  );
}
