import Link from "next/link";
import { Fragment, type CSSProperties } from "react";
import type { pulseLanes } from "@/core/ops";
import type { Dict } from "@/i18n";
import { intlLocale, type Locale } from "@/i18n/locales";
import { CAL_TONES } from "@/components/calendar-tones";
import { toneIndex } from "@/lib/live-rows";
import { BEAT, beatPath, beatsAt } from "@/components/beat";

export type PulseLanesData = Awaited<ReturnType<typeof pulseLanes>>;

/**
 * A lane's colour: a member keeps the colour of its place on the team (the co-founder ink, as on the team's pages), an
 * agent (a company without a team) the colour the live ticker gives it; "other" is grey.
 */
function toneOf(p: PulseLanesData, l: PulseLanesData["lanes"][number], i: number) {
  if (l.key === "other") return "var(--mute)";
  if (p.by === "member" && l.tone === null) return "var(--ink)";
  const n = p.by === "member" ? (l.tone ?? i) : toneIndex(l.key);
  return `var(--cal-${(n % CAL_TONES.length) + 1})`;
}

/**
 * The pulse as a heartbeat picture (`pulseLanes`) on the desk's Pulse: a lane each with its name (a team member, or
 * an agent where there is no team), its beats in the shape of a heart monitor's, a green dot at "now" while it is at
 * work, and its pulse (steps in the last hour) on the right; the hours as faint lines across, a question labelled where
 * it was put (grey once answered), the last result of a run. Drawn on the server, no script; the colours are tokens.
 */
export function PulseLanes({ p, t, locale, timezone, who, askHref, noteHref }: {
  p: PulseLanesData;
  t: Dict;
  locale: Locale;
  timezone: string;
  /** An actor's name as people read it. */
  who: (actor: string) => string;
  /** Where a question leads: its card on the desk. */
  askHref: (itemId: string) => string;
  /** Where a run's result leads: the run, to watch again. */
  noteHref?: (runId: string) => string;
}) {
  const x = t.pulseLanes;
  const span = Math.max(1, p.to.getTime() - p.from.getTime());
  const pos = (d: Date) => Math.min(1, Math.max(0, (d.getTime() - p.from.getTime()) / span));
  const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
  const name = (l: PulseLanesData["lanes"][number]) => (l.key === "other" ? x.other : p.by === "member" ? (l.name ?? x.cofounder) : who(l.key));
  // Kept inside the lane, so a beat at either end still shows whole.
  const lanes = p.lanes.map((l, i) => ({ ...l, name: name(l), tone: toneOf(p, l, i), shapes: beatsAt(l.beats.map((b) => ({ x: Math.min(0.985, Math.max(0.015, pos(b.at))), n: b.n }))) }));

  const time = new Intl.DateTimeFormat(intlLocale(locale), { hour: "2-digit", minute: "2-digit", timeZone: timezone });
  const hourOf = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: timezone });
  // The hours to write on top: every sixth (every third on a short stretch), never crowding the ends.
  const step = span > 12 * 3600_000 ? 6 : 3;
  const ticks: { at: Date; label: string }[] = [];
  for (let at = Math.ceil(p.from.getTime() / 3600_000) * 3600_000; at < p.to.getTime(); at += 3600_000) {
    const d = new Date(at);
    if (Number(hourOf.format(d)) % step === 0 && pos(d) > 0.04 && pos(d) < 0.9) ticks.push({ at: d, label: time.format(d) });
  }
  const tag = "group absolute max-w-[45%] whitespace-nowrap rounded-full px-2 text-[11px] leading-[18px]";
  // What a mark stands for, shown the moment the pointer is on it (a browser's own title waits about a second).
  const tip = (text: string, v: number, below = false) => (
    <span role="tooltip" className={`pointer-events-none absolute z-20 w-max max-w-[22rem] whitespace-normal rounded-md bg-ink px-2 py-1 text-left text-[11px] font-normal leading-snug text-bg opacity-0 shadow-sm group-hover:opacity-100 group-focus-visible:opacity-100 ${below ? "top-full mt-1.5" : "bottom-full mb-1.5"} ${v > 0.55 ? "right-0" : "left-0"}`}>{text}</span>
  );
  const side = (v: number) => (v > 0.55 ? "-translate-x-[calc(100%-12px)]" : "-translate-x-3");
  const nameCol = "grid-cols-[6.5rem_minmax(0,1fr)_4rem] sm:grid-cols-[9.5rem_minmax(0,1fr)_5.5rem]";
  const laneH = "h-[62px]";

  return (
    <div className="relative">
      <div className={`grid ${nameCol}`}>
        <span />
        <div className="relative h-5 border-b border-line text-[11px] tabular-nums text-mute">
          <span className="absolute left-0">{time.format(p.from)}</span>
          {ticks.map((k) => <span key={k.at.getTime()} className="absolute -translate-x-1/2" style={{ left: pct(pos(k.at)) }}>{k.label}</span>)}
          <span className="absolute right-0 font-medium text-ink">{x.now}</span>
        </div>
        <span className="text-right text-[11px] text-mute">{x.rate}</span>
      </div>
      {/* The hours as faint lines across every lane, behind them. */}
      <div aria-hidden className="pointer-events-none absolute top-5 bottom-0 right-16 left-[6.5rem] sm:right-[5.5rem] sm:left-[9.5rem]">
        {ticks.map((k) => <span key={k.at.getTime()} className="absolute inset-y-0 border-l border-line" style={{ left: pct(pos(k.at)) }} />)}
      </div>
      {lanes.length === 0 && <p className="py-6 text-center text-sm text-mute">{x.empty}</p>}
      {lanes.map((l) => {
        const open = l.asks.filter((a) => a.open);
        const labelled = (open.at(-1) ?? null)?.itemId;
        const note = l.notes.at(-1);
        return (
          <div key={l.key} className={`relative grid items-center ${nameCol} ${laneH}`} style={{ "--tone": l.tone } as CSSProperties}>
            <span className="flex min-w-0 items-center gap-2 font-medium"><i aria-hidden className="h-[9px] w-[9px] shrink-0 rounded-full bg-[var(--tone)]" /><span className="truncate" title={l.name}>{l.name}</span></span>
            <div className={`relative ${laneH}`}>
              {/* The flat line, and each beat drawn over it at its place, the same shape at any width. */}
              <span aria-hidden className="absolute inset-x-0 top-[33px] h-[1.6px] bg-[var(--tone)]" />
              {l.shapes.map((b) => (
                <svg key={b.x} width={BEAT.w} height={BEAT.h} viewBox={`0 0 ${BEAT.w} ${BEAT.h}`} aria-hidden className="absolute top-1 -ml-3.5 overflow-visible" style={{ left: pct(b.x) }}>
                  <path d={beatPath(b.n)} fill="none" stroke="var(--tone)" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
                </svg>
              ))}
              {l.live && (
                <span aria-hidden className="absolute -right-1 top-[30px] h-2 w-2">
                  <span className="absolute inset-0 rounded-full bg-ok opacity-60 motion-safe:animate-ping" />
                  <span className="relative block h-2 w-2 rounded-full bg-ok" />
                </span>
              )}
              {l.asks.map((a) => {
                const v = pos(a.at);
                if (a.itemId === labelled) return (
                  <Fragment key={a.itemId}>
                    <Link href={askHref(a.itemId)} className={`${tag} top-0 bg-danger font-medium text-bg ${side(v)}`} style={{ left: pct(v) }}><span className="block truncate">{x.asks(a.title)}</span>{tip(x.asks(a.title), v, true)}</Link>
                    <span aria-hidden className="absolute top-[28px] -ml-1.5 h-3 w-3 rounded-full border-2 border-panel bg-danger" style={{ left: pct(v) }} />
                  </Fragment>
                );
                return <Link key={a.itemId} href={askHref(a.itemId)} aria-label={a.open ? x.asks(a.title) : x.asked(a.title)} className={`group absolute top-[28px] -ml-1.5 h-3 w-3 rounded-full border-2 border-panel ${a.open ? "bg-danger" : "bg-mute"}`} style={{ left: pct(v) }}>{tip(a.open ? x.asks(a.title) : x.asked(a.title), v)}</Link>;
              })}
              {note && (
                noteHref
                  ? <Link href={noteHref(note.runId)} className={`${tag} bottom-0 bg-panel text-mute ring-1 ring-line ring-inset hover:text-ink ${side(pos(note.at))}`} style={{ left: pct(pos(note.at)) }}><span className="block truncate">{note.text}</span>{tip(note.text, pos(note.at))}</Link>
                  : <span className={`${tag} bottom-0 bg-panel text-mute ring-1 ring-line ring-inset ${side(pos(note.at))}`} style={{ left: pct(pos(note.at)) }}><span className="block truncate">{note.text}</span>{tip(note.text, pos(note.at))}</span>
              )}
            </div>
            {/* The lane's pulse, as a monitor shows the heart rate: its steps in the last hour, or quiet. */}
            <span className="flex flex-col items-end leading-tight">
              {l.hour > 0 ? <span className="text-xl font-semibold tabular-nums text-[var(--tone)]">{l.hour}</span> : <span className="text-[13px] text-mute">{x.quiet}</span>}
              <span className="text-[11px] tabular-nums text-mute">{x.since(l.steps, p.range === "today")}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
