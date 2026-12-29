import Link from "next/link";
import { CircleAlert, Star } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { KpiChart } from "@/components/KpiChart";
import type { DeskFigure } from "@/components/WorkDesk";
import { VoiceField } from "@/components/Voice";
import { KPI_STALE, kpiOnTarget, kpiStaleness, type KpiFigure, type KpiSource } from "@/core/ops";
import { describeRecurrence } from "@/lib/describe";
import type { Dict, Locale } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { askKpi, deskKpi, setKpiTarget } from "../actions";

const LAST = 8;

const STANDING = { below_worst: "danger", below_base: "warn", on_base: "ok", above_best: "ok" } as const;

/** A figure as a tile, the same on the founder's desk and on an agent's: value, last move, small line, target; a click opens `Figure`. */
export function figureTile(k: KpiFigure, { t, locale, timeZone, source }: { t: Dict; locale: Locale; timeZone: string; /** The routine that brings its values (`kpiSources`). */ source?: KpiSource | null }): DeskFigure {
  const x = t.team.member;
  const num = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 1 });
  const move = k.value === null || k.before === null ? null : Math.sign(k.value - k.before);
  const change = move === null ? null : move === 0 ? "→" : `${move > 0 ? "↑" : "↓"} ${num.format(Math.abs(k.value! - k.before!))}`;
  const onTarget = kpiOnTarget(k);
  const old = !k.counted && k.at !== null && kpiStaleness(k.points.slice(-KPI_STALE.history).reverse().map((p) => p.at), new Date()).stale;
  const rhythm = source ? describeRecurrence(source.recurrence, t, locale) : null;
  return {
    key: k.key, name: k.name, href: "/kpis", unit: k.unit,
    value: k.value === null ? null : num.format(k.value),
    change, up: move ? move > 0 : null, good: move ? (move > 0) === (k.direction !== "down") : null,
    values: k.points.slice(-20).map((p) => p.value),
    line: k.target !== null ? [x.target(`${num.format(k.target)}${k.unit ? ` ${k.unit}` : ""}`), k.standing ? x.standing[k.standing] : null].filter(Boolean).join(" · ") : null,
    asOf: k.at ? { text: [x.figure.asOf(dayWord(k.at, t, locale, timeZone)), k.counted ? null : rhythm].filter(Boolean).join(" · "), old } : null,
    alert: k.target === null ? x.figure.noTarget : null,
    tone: k.standing ? STANDING[k.standing] : onTarget === null ? null : onTarget ? "ok" : "warn",
    detail: { close: t.common.close, content: <Figure k={k} change={move === null ? null : move === 0 ? `→ ${x.figure.flat}` : change} t={t} locale={locale} timeZone={timeZone} source={source ?? null} rhythm={rhythm} old={old} /> },
  };
}

/** The day a value was measured, as one says it: today, yesterday, else its date. */
function dayWord(at: Date, t: Dict, locale: Locale, timeZone: string) {
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
  if (day(at) === day(new Date())) return t.team.member.figure.today;
  if (day(at) === day(new Date(Date.now() - 86400_000))) return t.team.member.figure.yesterday;
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", timeZone }).format(at);
}

/** A figure opened from its tile: how it developed, its last values, and its target to set there and then. */
function Figure({ k, change, t, locale, timeZone, source, rhythm, old }: { k: KpiFigure; change: string | null; t: Dict; locale: Locale; timeZone: string; source: KpiSource | null; rhythm: string | null; old: boolean }) {
  const x = t.team.member.figure;
  const intl = intlLocale(locale);
  const num = new Intl.NumberFormat(intl, { maximumFractionDigits: 2 });
  const when = new Intl.DateTimeFormat(intl, { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone });
  const value = (v: number) => `${num.format(v)}${k.unit ? ` ${k.unit}` : ""}`;
  return (
    <div className="flex flex-col gap-4 text-sm">
      {k.target === null && <p className="flex gap-2 rounded-lg border border-warn/50 px-3 py-2"><CircleAlert size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden />{x.ask}</p>}
      {k.value !== null && k.at && (
        <p><span className="text-xl font-medium tabular-nums">{value(k.value)}</span> <span className="text-mute">{[`${t.kpis.asOf} ${when.format(k.at)}`, change ? x.change(change) : null].filter(Boolean).join(" · ")}</span></p>
      )}
      <section className={`flex flex-col gap-2 rounded-lg border px-3 py-2 ${old ? "border-warn/50" : "border-line"}`}>
        <p>
          {old && <span className="text-warn">{x.old} </span>}
          {k.counted ? x.counted : source && rhythm ? <>{x.fetched(rhythm)} <Link href={`/schedule?o=${source.id}`} className="underline underline-offset-4 hover:text-ink">{source.title}</Link></> : x.nobody}
        </p>
        {!k.counted && (
          <ActionForm action={askKpi} success={x.asked} className="flex flex-col gap-2">
            <input type="hidden" name="key" value={k.key} />
            <label className="flex flex-col gap-1 text-mute">{x.other}<VoiceField t={t.voice} name="text" maxLength={1000} placeholder={x.otherHint} /></label>
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary">{x.tell}</button>
              <button name="how" value="measure" className="btn">{x.measure}</button>
            </div>
          </ActionForm>
        )}
      </section>
      {k.points.length > 1 ? (
        <KpiChart label={t.kpis.chartLabel(k.name, k.points.length)} locale={intl} unit={k.unit} target={k.target} points={k.points.map((p) => ({ at: p.at.toISOString(), value: p.value }))} />
      ) : <p className="text-mute">{k.points.length ? t.kpis.chartEmpty : x.noValues}</p>}
      {k.onPath ? (
        <p className="text-mute">{x.path} <Link href="/journey?v=paths" className="underline underline-offset-4 hover:text-ink">{x.toPath}</Link></p>
      ) : (
        <ActionForm key={k.target ?? ""} action={setKpiTarget} success={t.common.saved} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="key" value={k.key} />
          <label className="flex flex-col gap-1">{t.kpis.target} ({k.direction === "down" ? t.kpis.atMost : t.kpis.atLeast}{k.unit ? `, ${k.unit}` : ""})
            <input name="target" inputMode="decimal" defaultValue={k.target ?? ""} className="field w-40" />
          </label>
          <button className="btn-primary">{t.common.save}</button>
          {k.target !== null && <p className="w-full text-xs text-mute">{x.steers}</p>}
        </ActionForm>
      )}
      {k.points.length > 0 && (
        <div>
          <h3 className="mb-1 text-xs text-mute">{x.last}</h3>
          <table className="w-full tabular-nums"><tbody>
            {k.points.slice(-LAST).reverse().map((p) => <tr key={p.at.getTime()} className="border-t border-line"><td className="py-1 text-mute">{when.format(p.at)}</td><td className="py-1 text-right">{value(p.value)}</td></tr>)}
          </tbody></table>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ActionForm action={deskKpi} success={t.common.saved} stay>
          <input type="hidden" name="key" value={k.key} />
          <input type="hidden" name="on" value={k.onDesk ? "0" : "1"} />
          <button className="btn px-2 py-1 text-xs"><Star size={13} aria-hidden className={k.onDesk ? "fill-current text-accent" : ""} /> {k.onDesk ? t.kpis.offDesk : t.kpis.onDesk}</button>
        </ActionForm>
        <Link href="/kpis" className="text-xs text-mute underline underline-offset-4 hover:text-ink">{x.all}</Link>
      </div>
    </div>
  );
}
