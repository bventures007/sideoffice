import type { ReactNode } from "react";
import { SyncHover, type SyncTipRows } from "./SyncHover";

/** The backlog now (`syncBacklog`), as the desk reads it. */
export type SyncNow = { minutes: number | null; kept: boolean; open: number; onlyThere: number; syncedAt: Date | null };
/** The backlog over the last days (`syncHistory`). */
export type SyncPast = { from: Date; to: Date; buckets: { at: Date; share: number | null }[]; share: number | null; peak: number; promise: number };

/**
 * A ring around the co-founder's presence dot: closed while the office holds everything that runs in its AI, opening with
 * every minute of backlog, open in the warning colour once the promise is past. The mark inside stays as it is.
 */
export function SyncRing({ now, promise, size, stroke = 2, label, tip, children }: { now: SyncNow; promise: number; size: number; stroke?: number; label: string; /** Shown on hover and focus: what is left of the promise and what is still open, already in words. */ tip?: SyncTipRows; children: ReactNode }) {
  const ring = size + 4 + stroke * 2, r = ring / 2 - stroke / 2 - 0.25, c = 2 * Math.PI * r;
  const share = now.minutes === null ? 0 : Math.max(0, 1 - now.minutes / promise);
  const body = (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: ring, height: ring }} role="img" aria-label={label}>
      <svg aria-hidden width={ring} height={ring} className="absolute inset-0 -rotate-90">
        <circle cx={ring / 2} cy={ring / 2} r={r} fill="none" strokeWidth={stroke} className={now.kept ? "stroke-line" : "stroke-warn/50"} />
        {share > 0 && (
          <circle cx={ring / 2} cy={ring / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" className="stroke-ok transition-[stroke-dasharray] duration-700"
            strokeDasharray={`${c * share} ${c}`} />
        )}
      </svg>
      {children}
    </span>
  );
  return tip ? <SyncHover tip={tip}>{body}</SyncHover> : body;
}

/**
 * The backlog over the last days as slim bars, one per stretch of a few hours: a full green bar was within the
 * promise all the time, the orange top is the part of it the office lagged behind longer; grey where nothing was
 * measured yet. A glance shows when everything was kept, like a load meter.
 */
export function SyncChart({ past, label, legendKept, legendOver, nowLabel, day }: {
  past: SyncPast; label: string; legendKept: string; legendOver: string; nowLabel: string; day: (d: Date) => string;
}) {
  const t0 = past.buckets[0]?.at.getTime() ?? past.from.getTime(), span = Math.max(1, past.to.getTime() - t0);
  const mid = new Date(t0 + span / 2);
  return (
    <figure className="flex flex-col gap-1">
      <div role="img" aria-label={label} className="flex h-14 items-stretch gap-px">
        {past.buckets.map((b) => (
          <span key={b.at.toISOString()} className="flex min-w-0 flex-1 flex-col-reverse overflow-hidden rounded-[1px]">
            {b.share === null ? <span className="h-full bg-line/60" /> : (
              <>
                {b.share > 0 && <span className="bg-ok" style={{ height: `${Math.round(b.share * 100)}%` }} />}
                {b.share < 1 && <span className="flex-1 bg-warn" />}
              </>
            )}
          </span>
        ))}
      </div>
      <figcaption className="flex items-center justify-between gap-2 text-[11px] text-mute">
        <span>{day(new Date(t0))}</span>
        <span>{day(mid)}</span>
        <span>{nowLabel}</span>
      </figcaption>
      <p className="flex items-center gap-3 text-[11px] text-mute">
        <span className="flex items-center gap-1"><span aria-hidden className="h-2 w-2 rounded-[2px] bg-ok" />{legendKept}</span>
        <span className="flex items-center gap-1"><span aria-hidden className="h-2 w-2 rounded-[2px] bg-warn" />{legendOver}</span>
      </p>
    </figure>
  );
}
