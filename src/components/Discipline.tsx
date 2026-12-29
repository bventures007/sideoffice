import type { Dict } from "@/i18n";
import type { DisciplineState } from "@/core/ops";

export type DisciplineRow = { key: string; member: string | null; name: string; models: string[]; expected: number; received: number; share: number | null; lastReportAt: Date | null; state: DisciplineState };

const DOT: Record<DisciplineState, string> = { ramp: "bg-mute", no_rhythm: "bg-mute", keeps: "bg-ok", gaps: "bg-warn", silent: "bg-danger" };

/**
 * How well each AI keeps to the workbench (`workDiscipline`): a dot, the state in words, the runs reported against
 * those owed, the last report and the model it thinks with. Shown under AI & access and in the Office; holds no data.
 */
export function Discipline({ rows, t, when }: { rows: DisciplineRow[]; t: Dict["discipline"]; when: (d: Date) => string }) {
  if (!rows.length) return null;
  return (
    <div className="card flex flex-col gap-2 text-sm">
      <p className="font-medium">{t.title}</p>
      <p className="text-xs text-mute">{t.hint}</p>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.key} className="flex flex-col gap-0.5">
            <span className="flex items-center gap-2">
              <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${DOT[r.state]}`} />
              <span className="font-medium">{r.member ? r.name : t.cofounder}</span>
              {r.models.length > 0 && <span className="text-xs text-mute">({r.models.join(", ")})</span>}
              <span className="text-mute">· {t.state[r.state]}</span>
            </span>
            <span className="pl-4 text-xs text-mute">{[t.line(r.received, r.expected, r.share === null ? null : Math.round(r.share * 100)), r.lastReportAt ? t.last(when(r.lastReportAt)) : t.never].join(" · ")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
