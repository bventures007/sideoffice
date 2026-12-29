"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** A line to copy on the landing page: the text as it is to be pasted, and a button that says when it is copied. */
export function CopyLine({ value, copy, copied, wrap }: { value: string; copy: string; copied: string; /** A sentence rather than an address. */ wrap?: boolean }) {
  const [done, setDone] = useState(false);
  const write = () => navigator.clipboard.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); });
  return (
    <div className={`h-copy ${wrap ? "is-wrap" : ""}`}>
      <code>{value}</code>
      <button type="button" onClick={write} className="h-copy-btn">
        {done ? <Check size={15} strokeWidth={2.4} aria-hidden /> : <Copy size={15} aria-hidden />}
        {done ? copied : copy}
      </button>
    </div>
  );
}
