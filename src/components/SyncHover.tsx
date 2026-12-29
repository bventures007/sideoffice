"use client";

import { useRef, useState, type ReactNode } from "react";

/** The hover card's words, already formatted on the server: a title, rows of label and value, and a closing hint. */
export type SyncTipRows = { title: string; rows: { k: string; v: string; warn?: boolean }[]; more: string };

/**
 * A small card on hover and focus, like an allowance shown in an app: how much of the promise is left and what
 * stands between the office and everything kept. Fixed to the screen, since the column it sits in scrolls and
 * would cut it off; made of spans, since it sits inside the button that opens the dialog.
 */
export function SyncHover({ tip, children }: { tip: SyncTipRows; children: ReactNode }) {
  const at = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const show = () => {
    const r = at.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 8, left: Math.min(Math.max(r.left + r.width / 2, 136), window.innerWidth - 136) });
  };
  const hide = () => setPos(null);
  return (
    <span ref={at} className="inline-flex" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {children}
      {pos && (
        <span role="tooltip" style={{ top: pos.top, left: pos.left }}
          className="pointer-events-none fixed z-50 flex w-64 -translate-x-1/2 flex-col rounded-xl border border-line bg-panel py-1.5 text-left text-xs font-normal text-ink shadow-xl">
          <span className="px-3 pb-1 pt-0.5 text-mute">{tip.title}</span>
          <span className="border-t border-line" />
          {tip.rows.map((r) => (
            <span key={r.k} className="flex items-baseline justify-between gap-6 px-3 py-1.5">
              <span className="text-mute">{r.k}</span>
              <span className={`tabular-nums ${r.warn ? "text-warn" : ""}`}>{r.v}</span>
            </span>
          ))}
          <span className="mt-1 border-t border-line" />
          <span className="px-3 pt-1.5 text-mute">{tip.more}</span>
        </span>
      )}
    </span>
  );
}
