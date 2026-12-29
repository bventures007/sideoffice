"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

export type TickerRow = {
  id: number;
  time: string;
  text: string;
  /** Who acted, and their colour; a count of many entries has neither. */
  who?: string;
  tone?: string;
  reason?: string;
  href?: string;
  /** A count of many entries, shown quieter than an event. */
  count?: boolean;
  /** For a count: its oldest entry, so the ticker asks from there and gets the count back whole, counted on. */
  since?: number;
};

/** How often the ticker asks for what is new, and how many lines it keeps while it stays open. */
export const TICKER = { everyMs: 3_000, keep: 300 } as const;

/**
 * The live ticker, one for the whole web: on the desk's Pulse (`compact`, the newest few lines and a way to all) and in
 * Journal › Live (every line, and the whole screen if wanted). The first lines come rendered from the server; after
 * that it asks `/api/live` every few seconds for only what came after its newest line, and only while its tab is in
 * view, so the page around it is never read again for it. A new line is washed with the accent for a moment; a count
 * of deliveries still coming is asked again from its oldest entry and comes back counted on, in its place.
 */
export function LiveTicker({ rows: first, t, compact }: {
  rows: TickerRow[];
  t: { live: string; fullscreen: string; leave: string; empty: string; reason: string };
  compact?: { shown: number; more: { href: string; label: string } };
}) {
  const box = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(first);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [full, setFull] = useState(false);
  const latest = useRef(rows);
  useEffect(() => { latest.current = rows; }, [rows]);
  const busy = useRef(false);

  const look = useCallback(async () => {
    if (busy.current || document.hidden) return;
    busy.current = true;
    try {
      const top = latest.current[0];
      const after = top ? (top.count && top.since ? top.since - 1 : top.id) : 0;
      const res = await fetch(`/api/live${after ? `?after=${after}` : ""}`, { cache: "no-store" });
      if (!res.ok) return;
      const { rows: came } = (await res.json()) as { rows: TickerRow[] };
      if (came.length === 0) return;
      // A count asked again from its oldest entry comes back whole: it takes the place of the one shown.
      const kept = top?.count && top.since ? latest.current.slice(1) : latest.current;
      // Nothing after the newest line: the count came back as it was.
      const oldTop = top?.id ?? 0;
      if (came[0].id === oldTop) return;
      setRows([...came, ...kept].slice(0, TICKER.keep));
      setFresh(new Set(came.filter((r) => r.id > oldTop).map((r) => r.id)));
    } catch {
      // Offline for a moment: the next look tries again.
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(look, TICKER.everyMs);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [look]);

  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const toggle = () => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())?.catch(() => {});
  const shown = compact ? rows.slice(0, compact.shown) : rows;

  return (
    <div ref={box} className={full ? "overflow-y-auto bg-bg p-6 sm:p-10" : ""}>
      <div className="flex items-center justify-between gap-3 text-xs text-mute">
        <span className="flex items-center gap-2"><span className="live-dot inline-block h-2 w-2 rounded-full bg-ok" aria-hidden />{t.live}</span>
        {compact
          ? <Link href={compact.more.href} className="underline-offset-4 hover:text-ink hover:underline">{compact.more.label} →</Link>
          : <button type="button" onClick={toggle} className="underline underline-offset-4 hover:text-ink">{full ? t.leave : t.fullscreen}</button>}
      </div>
      {shown.length === 0 ? (
        <p className={`${compact ? "mt-3" : "mt-6"} text-sm text-mute`}>{t.empty}</p>
      ) : (
        <ol className={`mt-3 divide-y divide-line border-y border-line ${full ? "text-base" : "text-sm"}`} aria-live="polite">
          {shown.map((r) => (
            <li key={r.id} className={`flex items-baseline gap-3 px-1 ${compact ? "py-1.5" : "py-2.5"} ${fresh.has(r.id) ? "live-in" : ""}`}>
              <span className={`${compact ? "w-16" : "w-24"} shrink-0 font-mono text-xs tabular-nums text-mute`}>{r.time}</span>
              <div className={`min-w-0 flex-1 ${r.count ? "text-mute" : ""}`}>
                <p className={compact ? "truncate" : "break-words"}>{r.href ? <Link href={r.href} className="hover:underline hover:underline-offset-4">{r.text}</Link> : r.text}</p>
                {r.reason && !compact && <p className="mt-0.5 text-xs text-mute">{t.reason}: {r.reason}</p>}
              </div>
              {r.who && (
                <span className="flex max-w-[40%] shrink-0 items-center gap-1.5 truncate text-xs text-mute">
                  <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${r.tone}`} aria-hidden />
                  <span className="truncate">{r.who}</span>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
