import type { Dict } from "@/i18n";

export type UsageRow = {
  key: string; name: string; limitedNow: boolean; limitedUntil: Date | null;
  latest: { at: Date; seen: boolean; share: number | null; window: string | null; resetsAt: Date | null; plan: string | null } | null;
  lastToldAt: Date; limits: { at: Date; until: Date | null; what: string | null }[];
};

/**
 * What each AI told of its own allowance (`aiUsage`): the latest share used, when it resets, and the limits it ran
 * into over 30 days, one small mark per limit. Only what the AIs said; the office cannot see their apps. Holds no data.
 */
export function UsageCard({ rows, t, when }: { rows: UsageRow[]; t: Dict["connect"]["usage"]; when: (d: Date) => string }) {
  return (
    <div className="card flex flex-col gap-2 text-sm">
      <p className="font-medium">{t.title}</p>
      <p className="text-xs text-mute">{t.hint}</p>
      {!rows.length ? <p className="text-mute">{t.none}</p> : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.key} className="flex flex-col gap-1">
              <p className="flex flex-wrap items-center gap-x-2">
                <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${r.limitedNow ? "bg-danger" : r.latest?.share != null && r.latest.share >= 80 ? "bg-warn" : "bg-ok"}`} />
                <span className="font-medium">{r.name}</span>
                {r.latest && <span className="text-mute">{[
                  r.latest.plan,
                  !r.latest.seen ? t.unseen : r.latest.share !== null ? t.share(Math.round(r.latest.share), r.latest.window) : null,
                  r.latest.resetsAt ? t.resets(when(r.latest.resetsAt)) : null,
                  t.told(when(r.latest.at)),
                ].filter(Boolean).join(" · ")}</span>}
              </p>
              {/* How much of the allowance is used, where the AI could see it: a plain bar against the whole. */}
              {r.latest?.share != null && (
                <span role="img" aria-label={t.share(Math.round(r.latest.share), r.latest.window)} className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-line">
                  <span className={`block h-full rounded-full ${r.latest.share >= 80 ? "bg-warn" : "bg-ok"}`} style={{ width: `${Math.min(100, Math.max(2, r.latest.share))}%` }} />
                </span>
              )}
              {r.limitedNow && <p className="text-danger">{t.limitedNow(r.name, r.limitedUntil ? when(r.limitedUntil) : null)}</p>}
              <p className="text-xs text-mute">{r.limits.length ? t.limits(r.limits.length) : t.noLimits}</p>
              {r.limits.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-mute">
                  {r.limits.slice(0, 5).map((l) => <li key={l.at.toISOString()}>{t.limit(when(l.at), l.until ? when(l.until) : null, l.what)}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
