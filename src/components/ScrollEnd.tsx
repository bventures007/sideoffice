"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * A column that scrolls by itself and opens at its end, as a messenger does: the newest is at the bottom and one
 * scrolls up into the past. A reversed column (`flex-col-reverse`) should do this without script, but Safari opens it
 * at the top when the column comes in on a client navigation, so the column runs in plain order and is put at its
 * end once it is laid out, and again when its content changes (`at`).
 */
export function ScrollEnd({ className, at, children }: { className: string; at?: string | number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [at]);
  return <div ref={ref} className={className}>{children}</div>;
}
