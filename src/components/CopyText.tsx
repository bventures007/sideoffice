"use client";

import { useState } from "react";

/** A longer text to hand on as it is, such as a task for the person's AI: shown in full, copied with one click. */
export function CopyText({ value, copy, copied }: { value: string; copy: string; copied: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="rounded-lg border border-line bg-panel">
      <p className="max-h-56 overflow-y-auto whitespace-pre-wrap p-3 leading-relaxed">{value}</p>
      <div className="flex justify-end border-t border-line p-2">
        <button type="button" className="btn" onClick={async () => { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000); }}>{done ? copied : copy}</button>
      </div>
    </div>
  );
}
