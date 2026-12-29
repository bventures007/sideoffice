"use client";

import { useState } from "react";
import { loginLink } from "@/app/(app)/actions";
import { refused } from "./ActionForm";
import { CopyField } from "./CopyField";

/** Makes a link for someone's account on a self-hosted server and shows it, this once: only its hash is kept. */
export function LoginLink({ t }: { t: { email: string; make: string; link: string; copy: string } }) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="flex flex-col gap-3" onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      setBusy(true);
      setLink("");
      try {
        const made = await loginLink(new FormData(form));
        if ("error" in made) refused(made);
        else { setLink(made.link); form.reset(); }
      } finally {
        setBusy(false);
      }
    }}>
      <label className="flex flex-col gap-1 text-sm">{t.email}<input name="email" type="email" required maxLength={320} autoComplete="off" className="field" /></label>
      <button className="btn self-start" disabled={busy}>{t.make}</button>
      {link && <CopyField label={t.link} value={link} copy={t.copy} small />}
    </form>
  );
}
