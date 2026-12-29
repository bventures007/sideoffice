"use client";

import { useState } from "react";
import { Download } from "lucide-react";

/** Asks twice for the password of a backup and lets the browser download it. A plain form: the archive is streamed, never held in the page. */
export function ExportBackup({ min, max, t }: { min: number; max: number; t: { password: string; repeat: string; differ: string; button: string } }) {
  const [differ, setDiffer] = useState(false);
  return (
    <form method="post" action="/api/export" className="flex w-72 max-w-full flex-col gap-3" onSubmit={(e) => {
      const data = new FormData(e.currentTarget), same = data.get("password") === data.get("repeat");
      setDiffer(!same);
      if (!same) e.preventDefault();
    }}>
      <label className="flex flex-col gap-1 text-sm">{t.password}<input name="password" type="password" minLength={min} maxLength={max} required autoComplete="new-password" className="field" /></label>
      <label className="flex flex-col gap-1 text-sm">{t.repeat}<input name="repeat" type="password" maxLength={max} required autoComplete="new-password" className="field" /></label>
      {differ && <p role="alert" className="text-sm text-danger">{t.differ}</p>}
      <button className="btn self-start"><Download size={15} /> {t.button}</button>
    </form>
  );
}
