import { TrendingDown, TrendingUp } from "lucide-react";
import type { journeyView, kpiOverview } from "@/core/ops";
import { standing, tone, type X } from "./parts";

type Stage = Awaited<ReturnType<typeof journeyView>>["stages"][number];
type Kpis = Awaited<ReturnType<typeof kpiOverview>>;
type Figure = NonNullable<Stage["kpi"]>;

/** A figure's last month: the change from its first value to its last. */
function course(kpis: Kpis, key: string) {
  const values = (kpis.find((f) => f.key === key)?.history ?? []).map((h) => h.value);
  return { change: values.length > 1 ? values.at(-1)! - values[0] : null };
}

/**
 * A stage's figure where its scene is shown: the value against this month's target, how it moved over the
 * last 30 days as an arrow; its line is behind a click, on the stage. It counts and compares; the colour says where it stands against its path.
 */
export function Reading({ k, kpis, num, x }: { k: Figure; kpis: Kpis; num: (v: number | null, unit?: string) => string; x: X }) {
  const c = course(kpis, k.key);
  const t = tone(standing(k));
  const better = c.change === null || c.change === 0 ? null : (k.direction === "down" ? c.change < 0 : c.change > 0);
  return (
    <span className="flex flex-col gap-0.5">
      <span className="leading-snug text-mute">{k.name}</span>
      <span className="flex items-baseline gap-1.5 tabular-nums">
        <span className={`text-lg font-semibold ${t}`}>{num(k.value, k.unit ?? undefined)}</span>
        {k.target !== null && <span className="text-mute">/ {num(k.target)}</span>}
        {better !== null && (
          <span className={`ml-auto inline-flex items-center gap-0.5 ${better ? "text-ok" : "text-danger"}`} title={x.board.trend}>
            {(c.change ?? 0) > 0 ? <TrendingUp size={12} aria-hidden /> : <TrendingDown size={12} aria-hidden />}
            {(c.change ?? 0) > 0 ? "+" : ""}{num(c.change)}
          </span>
        )}
      </span>
    </span>
  );
}
