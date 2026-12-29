"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** Only the button: an icon that copies `value` and turns into a tick once copied; `copy` is its name. */
export function CopyButton({ value, copy, small, className = "" }: { value: string; copy: string; small?: boolean; className?: string }) {
  const [done, setDone] = useState(false);
  const write = () => navigator.clipboard.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); });
  return (
    <button type="button" aria-label={copy} title={copy} className={`btn shrink-0 ${small ? "px-2 py-1" : "px-2.5"} ${className}`} onClick={write}>
      {done ? <Check size={small ? 14 : 16} aria-hidden className="text-ok" /> : <Copy size={small ? 14 : 16} aria-hidden />}
    </button>
  );
}

/**
 * A value to copy, with an icon as its button (the word stays its name for screen readers) that turns into a tick
 * once copied. `small` is the compact form for the cards on the desk, as high as the small buttons beside it.
 */
export function CopyField({ label, value, copy, small, wrap }: { label: string; value: string; copy: string; small?: boolean; /** A sentence rather than a code: shown whole, over several lines. */ wrap?: boolean }) {
  return (
    <div>
      {label && <p className="mb-1 text-xs text-mute">{label}</p>}
      <div className={`flex gap-2 ${wrap ? "items-start" : ""}`}>
        <code className={`field min-w-0 flex-1 text-xs ${wrap ? "whitespace-normal font-sans [overflow-wrap:anywhere]" : "overflow-x-auto whitespace-nowrap font-mono"} ${small ? "py-1" : ""}`}>{value}</code>
        <CopyButton value={value} copy={copy} small={small} />
      </div>
    </div>
  );
}
