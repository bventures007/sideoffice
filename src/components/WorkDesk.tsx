import Link from "next/link";
import { Fragment } from "react";
import { CircleAlert } from "lucide-react";
import { NewDialog } from "@/components/NewDialog";
import { Spark } from "@/components/Spark";
import { ScrollEnd } from "@/components/ScrollEnd";

/**
 * The parts every desk is built from, so the founder's look at any desk finds the same thing in the same place:
 * a head (who, whether there, one sentence), a row of figures, the conversation in the wide middle with chips that
 * switch the same place to a list, and a narrower side for appointments, projects and what it has. A member's
 * desk in the Office is built from them; a room or a working group can be later, by handing its own lines and
 * figures in. They only lay out what they are given: no data of their own, every text comes in as props.
 */
export function DeskFrame({ bar, head, status, figures, main, side, fill, wideSide }: {
  bar?: React.ReactNode; head: React.ReactNode; status?: React.ReactNode; figures?: React.ReactNode; main: React.ReactNode; side: React.ReactNode;
  /** A side that holds a conversation of its own (a room's thread) gets more room. */
  wideSide?: boolean;
  /**
   * The desk takes the whole height of the screen on a wide one (its page has `py-4`): the conversation grows into
   * what is left and scrolls by itself, and so does the side, so the page itself never scrolls.
   */
  fill?: boolean;
}) {
  return (
    <div className={fill ? "flex flex-col gap-3 lg:h-[calc(100dvh-2rem)]" : "flex flex-col gap-4"}>
      {bar}
      {head}
      {status}
      {figures}
      <div className={`${fill ? "grid gap-3 lg:min-h-0 lg:flex-1" : "grid items-start gap-4"} ${wideSide ? "lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)]" : "lg:grid-cols-[minmax(0,1fr)_20rem]"}`}>
        <section className={`flex min-w-0 flex-col rounded-xl border border-line bg-panel${fill ? " lg:min-h-0 lg:overflow-hidden" : ""}`}>{main}</section>
        <aside className={`flex min-w-0 flex-col gap-3${fill ? " lg:min-h-0 lg:overflow-y-auto" : ""}`}>{side}</aside>
      </div>
    </div>
  );
}

/** One box of a desk's side: a title, a link to its own page, and what it holds. */
export function DeskBox({ title, href, label, children }: { title: string; href?: string; label?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-panel px-4 py-3 text-sm">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {href && <Link href={href} className="text-xs text-mute hover:text-ink">{label ?? title} →</Link>}
      </div>
      {children}
    </section>
  );
}

/** The one sentence on how a desk stands, in a quiet box; the accent dot when something waits for the founder. */
export function DeskStatus({ alert, children }: { alert?: boolean; children: React.ReactNode }) {
  return (
    <p className="flex items-baseline gap-2 rounded-xl border border-line bg-panel px-4 py-2.5 text-sm">
      {alert && <span aria-hidden className="h-1.5 w-1.5 shrink-0 -translate-y-px rounded-full bg-accent" />}
      <span>{children}</span>
    </p>
  );
}

export type DeskFigure = { key: string; name: string; value: string | null; change: string | null; up: boolean | null; line: string | null; tone: "ok" | "warn" | "danger" | null; href: string;
  /** The unit, small beside the value; without it the value says all. */ unit?: string;
  /** Whether its last move was to the better, for the colour of the change; null when it did not move. */ good?: boolean | null;
  /** What is missing, said with a sign (no target yet). */ alert?: string | null;
 /** The day its value was measured and how often it is fetched; `old` when that is longer ago than usual. */ asOf?: { text: string; old: boolean } | null;
  /** Its last values, for a small line. */ values?: number[];
  /** Opens in place instead of the page behind `href`. */ detail?: { close: string; content: React.ReactNode } };

/** The figures of a desk as tiles in one row: the value, its change, and one line against the plan. */
export function FigureTiles({ figures, empty }: { figures: DeskFigure[]; /** What to say when there are none; without it nothing is shown. */ empty?: React.ReactNode }) {
  if (figures.length === 0 && !empty) return null;
  if (figures.length === 0) return <p className="rounded-xl border border-dashed border-line px-4 py-2.5 text-sm text-mute">{empty}</p>;
  const tone = { ok: "text-ok", warn: "text-warn", danger: "text-danger" } as const;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(14rem,100%),1fr))] gap-2.5">
      {figures.map((k) => {
        const box = `block w-full rounded-xl border bg-panel px-4 py-3 text-left hover:border-mute ${k.tone === "danger" ? "border-danger/50" : k.tone === "warn" ? "border-warn/50" : "border-line"}`;
        const moved = k.good !== undefined ? (k.good === null ? "text-mute" : k.good ? "text-ok" : "text-danger") : k.up !== null && k.tone ? tone[k.tone] : "text-mute";
        const content = (
          <>
            <span title={k.name} className="block truncate text-xs text-mute">{k.name}</span>
            <span className="mt-0.5 flex items-baseline gap-2">
              <span className="min-w-0 truncate"><span className="text-xl font-medium tabular-nums">{k.value ?? "–"}</span>{k.unit && k.value !== null && <span className="ml-1 text-xs text-mute">{k.unit}</span>}</span>
              {k.change && <span className={`shrink-0 text-xs tabular-nums ${moved}`}>{k.change}</span>}
              {k.values && k.values.length > 1 && <span className="ml-auto shrink-0 self-center"><Spark values={k.values} className="h-5 w-12" /></span>}
            </span>
            {k.line && <span className={`block truncate text-xs ${k.tone && k.tone !== "ok" ? tone[k.tone] : "text-mute"}`}>{k.line}</span>}
            {k.asOf && <span title={k.asOf.text} className={`block truncate text-xs ${k.asOf.old ? "text-warn" : "text-mute"}`}>{k.asOf.text}</span>}
            {k.alert && <span className="flex items-center gap-1 text-xs text-warn"><CircleAlert size={13} className="shrink-0" aria-hidden />{k.alert}</span>}
          </>
        );
        return k.detail
          ? <NewDialog key={k.key} label={k.name} close={k.detail.close} trigger={{ content, className: `cursor-pointer ${box}` }}>{k.detail.content}</NewDialog>
          : <Link key={k.key} href={k.href} className={box}>{content}</Link>;
      })}
    </div>
  );
}

/** Chips that switch the middle of a desk: each a link, the chosen one filled, a count where something waits. */
export function DeskChips({ chips, label }: { chips: { key: string; label: string; href: string; on: boolean; count?: number; alert?: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <Link key={c.key} href={c.href} aria-current={c.on ? "page" : undefined} scroll={false}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm ${c.on ? "border-ink bg-ink text-bg" : "border-line bg-panel hover:border-mute"}`}>
          {c.label}
          {c.count ? <span className={`rounded-full px-1.5 text-xs tabular-nums ${c.alert ? "bg-accent text-on-accent" : c.on ? "bg-bg/20" : "bg-bg text-mute"}`}>{c.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

/** Filters under the chips: quiet words, the chosen one underlined. */
export function DeskFilters({ filters, label }: { filters: { key: string; label: string; href: string; on: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {filters.map((f) => (
        <Link key={f.key} href={f.href} scroll={false} aria-current={f.on ? "page" : undefined}
          className={f.on ? "border-b-2 border-accent font-medium text-ink" : "text-mute hover:text-ink"}>{f.label}</Link>
      ))}
    </nav>
  );
}

/**
 * One line of a desk's conversation: what kind of thing it was, who said it when it was not the desk's owner,
 * with whom and why (each a link), and the text. The founder's own words stand on the right, like on the desk.
 */
export type DeskLine = {
  id: string | number; at: Date; kind: string; mine: boolean; text: string;
  who?: string | null; with: { label: string; href: string | null }[]; why: { label: string; href: string } | null;
  /** An open question to the founder: where to answer it. */ ask?: string | null;
};

/**
 * The conversation of a desk, by day, newest at the bottom next to the field to write, as in a messenger. The list
 * opens at its end (`ScrollEnd`).
 */
export function DeskFeed({ lines, kindLabel, kindTone, day, time, t, empty, fill }: {
  lines: DeskLine[]; kindLabel: (kind: string) => string; kindTone: (kind: string) => string;
  day: (at: Date) => { key: string; label: string }; time: (at: Date) => string;
  t: { you: string; why: string; answer: string }; empty: React.ReactNode;
  /** Grow into the height its desk leaves (`DeskFrame` with `fill`) instead of a fixed one. */ fill?: boolean;
}) {
  if (lines.length === 0) return <p className="px-4 py-6 text-sm text-mute">{empty}</p>;
  // Oldest first, so the newest stands at the bottom where the column opens.
  const days: { key: string; label: string; lines: DeskLine[] }[] = [];
  for (const l of [...lines].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const d = day(l.at);
    const last = days.at(-1);
    if (last?.key === d.key) last.lines.push(l);
    else days.push({ ...d, lines: [l] });
  }
  return (
    <ScrollEnd at={lines.length} className={`flex max-h-[38rem] min-h-[20rem] flex-col overflow-y-auto px-4 pb-3${fill ? " lg:max-h-none lg:min-h-0 lg:flex-1" : ""}`}>
      {days.map((d) => (
        <div key={d.key}>
          <div className="sticky top-0 z-10 bg-panel py-2 text-center text-[11px] font-medium uppercase tracking-wider text-mute">{d.label}</div>
          {d.lines.map((l) => l.mine ? (
            <div key={l.id} className="flex justify-end py-1.5">
              <div className="max-w-[75%] rounded-2xl rounded-br-md bg-mine px-3 py-2 text-sm text-on-mine">
                <div className="text-xs text-mute">{t.you} · <span className="tabular-nums">{time(l.at)}</span>{l.why && <> · <Link href={l.why.href} className="underline underline-offset-2 hover:text-ink">{l.why.label}</Link></>}</div>
                <div className="whitespace-pre-line break-words">{l.text}</div>
              </div>
            </div>
          ) : (
            <div key={l.id} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-2 border-t border-line/60 py-2 text-sm first:border-t-0">
              <span className="pt-0.5 text-xs tabular-nums text-mute">{time(l.at)}</span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                  <span className={`rounded px-1.5 py-px ${kindTone(l.kind)}`}>{kindLabel(l.kind)}</span>
                  {l.who && <span className="font-medium text-ink">{l.who}</span>}
                  {l.with.map((w, i) => (
                    <Fragment key={`${w.label}-${i}`}>
                      {(i > 0 || l.who) && <span className="text-mute">→</span>}
                      {w.href ? <Link href={w.href} className="font-medium text-ink hover:underline">{w.label}</Link> : <span className="font-medium text-ink">{w.label}</span>}
                    </Fragment>
                  ))}
                  {l.why && <span className="text-mute">· {t.why}: <Link href={l.why.href} className="underline underline-offset-2 hover:text-ink">{l.why.label}</Link></span>}
                </div>
                <div className="mt-0.5 whitespace-pre-line break-words">{l.text}</div>
                {l.ask && <Link href={l.ask} className="btn btn-primary mt-2 inline-flex">{t.answer}</Link>}
              </div>
            </div>
          ))}
        </div>
      ))}
    </ScrollEnd>
  );
}
