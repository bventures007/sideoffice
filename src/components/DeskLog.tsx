import Link from "next/link";
import { Search } from "lucide-react";

export type LogEntry = { id: number; type: string | null; when: string; summary: string };

/** How many lines the side shows; anything older is one link away, in the journal. */
export const DESK_LOG_LINES = 8;

/**
 * Runs of entries of the same type in a row (three knowledge entries saved, five files stored) become one line:
 * the newest with how many more of the kind followed it. Counted, never reworded.
 */
export function logGroups(entries: LogEntry[], max = DESK_LOG_LINES): (LogEntry & { more: number })[] {
  const out: (LogEntry & { more: number })[] = [];
  for (const e of entries) {
    const last = out[out.length - 1];
    if (last && e.type && last.type === e.type) last.more++;
    else {
      if (out.length === max) break;
      out.push({ ...e, more: 0 });
    }
  }
  return out;
}

/**
 * What the co-founder did last: background, so set small and quiet, one line each, a few lines only, and the
 * whole journal one link away. The conversation in the middle is what to read; this is only there to glance at.
 */
export function DeskLog({ entries, t }: { entries: LogEntry[]; t: { none: string; whole: string; search: string; more: (n: number) => string } }) {
  if (entries.length === 0) return <p className="text-xs text-mute">{t.none}</p>;
  const lines = logGroups(entries);
  return (
    <>
      <ul className="flex flex-col gap-1.5 text-xs text-mute">
        {lines.map((e) => (
          <li key={e.id} className="flex min-w-0 gap-2.5" title={e.summary}>
            <span className="w-10 shrink-0 tabular-nums opacity-70">{e.when}</span>
            <span className="min-w-0 truncate">{e.summary}</span>
            {e.more > 0 && <span className="shrink-0 tabular-nums opacity-70">{t.more(e.more)}</span>}
          </li>
        ))}
      </ul>
      {/* Searching is the journal's: a magnifier opens a small field that asks it there. */}
      <div className="flex items-start justify-between gap-2 text-xs text-mute">
        <Link href="/journal" className="hover:text-ink">{t.whole} →</Link>
        <details className="group flex flex-col items-end">
          <summary className="cursor-pointer list-none rounded p-0.5 hover:text-ink [&::-webkit-details-marker]:hidden" title={t.search} aria-label={t.search}><Search size={13} aria-hidden /></summary>
          <form action="/journal" className="mt-1.5">
            <input type="search" name="q" placeholder={t.search} aria-label={t.search} className="w-44 rounded-md border border-line bg-bg px-2 py-1 outline-none placeholder:text-mute focus:border-ink" />
          </form>
        </details>
      </div>
    </>
  );
}
