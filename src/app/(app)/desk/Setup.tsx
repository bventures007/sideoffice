import Link from "next/link";
import { Fragment } from "react";
import { ActionForm } from "@/components/ActionForm";
import { ConnectGuide } from "@/components/ConnectGuide";
import { CopyField } from "@/components/CopyField";
import { FileLinks } from "@/components/FileLinks";
import { Info } from "lucide-react";
import { SentenceCopy } from "@/components/ConnectGuide";
import type { Dict } from "@/i18n";
import type { mirrorChecksum, mirrorInventory, ReadinessGap, SetupLine } from "@/core/ops";
import { askSetup, endShadow } from "../actions";

/** How many of the pieces still open the office names; the rest is counted. */
const SETUP_FEED_NAMES = 8;

type X = Dict["desk"]["setupLive"];

/**
 * The stations of the setup, one bar: putting everything in (the one-sentence start's steps), then the office, which
 * the founder opens; no hire and no settling-in after it.
 */
export function stationsOf(x: X, steps: { key: string; done: boolean }[]) {
  return [{ key: "take", label: x.stations.simple, done: steps.every((s) => s.done) }, { key: "office", label: x.stations.office, done: false }];
}
/**
 * Where the setup stands, as a few stations, and the one number beside them: while running alongside the pieces
 * confirmed word for word (counted by checksums, never claimed), afterwards the steps done. `now` names the step it
 * is at in full.
 */
export function SetupStations({ stations, big, small, now, note, free }: { stations: { key: string; label: string; done: boolean }[]; big: string; small: string; now?: string; /** What the number means where it could be misread. */ note?: string; /** That the founder may look around meanwhile. */ free?: string }) {
  const current = stations.find((s) => !s.done);
  return (
    <div className="flex shrink-0 flex-col gap-1.5 border-b border-line px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ol className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
          {stations.map((s, n) => (
            <li key={s.key} className="flex items-center gap-2" title={s.done || n > stations.indexOf(current!) + 1 ? s.label : undefined}>
              <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium ${s.done ? "bg-ok text-bg" : s === current ? "bg-accent text-on-accent" : "bg-mine text-mute"}`}>{s.done ? "✓" : n + 1}</span>
              {/* Named are the station it is at and the next one; what is behind it is a tick and what comes later a number, each
                  named on hover, so the bar stays one line from the first day to the last. */}
              <span className={`whitespace-nowrap text-[13px] ${s === current ? "font-medium" : s.done || (current && n > stations.indexOf(current) + 1) ? "sr-only" : "text-mute"}`}>{s.label}</span>
              {n < stations.length - 1 && <span aria-hidden className="h-px w-4 bg-line" />}
            </li>
          ))}
        </ol>
        <p className="shrink-0 text-right">
          <span className="text-lg font-medium tabular-nums">{big}</span>
          <span className="block text-xs text-mute">{small}</span>
        </p>
      </div>
      {now && <p className="text-xs text-mute">{now}</p>}
      {note && <p className="text-xs text-mute">{note}</p>}
      {free && <p className="text-xs text-mute">{free}</p>}
    </div>
  );
}

/**
 * The setup on the desk, the one view of a co-founder's first days in both phases (running alongside, then setting
 * itself up): first connecting the founder's AI (the page notices it by itself), then the one sentence that sets it
 * going, then the setup as a conversation: what the AI delivers on the
 * left, what the platform's check answers on the right, and what is still open at the check below. What needs the
 * founder stands above it, only when there is something. The platform writes no sentence of its own here: the
 * checks are counts and names, worded by the page.
 */
export type Turn = { text: string; hint?: string; say?: string; href?: string; go?: { href: string; label: string }; ask?: { what: string; label: string }; /** The founder ends the setup here (the one-sentence start). */ end?: string };

/** A further bot taking itself over through its own member's address, with its own progress. */
export type BotCard = { key: string; name: string; livesIn: string; connector: string; address: string; sentence: string; docked: boolean; done: boolean; routines: number; inStep: number; waiting: number; lastReport: string | null };

export function SetupView({ x, ai, phase, guide, start, feed, open, needs, needHref, wakeAsk, turns = [], botCards = [], startHow, stamp }: {
  x: X;
  ai: string;
  phase: "dock" | "start" | "live";
  guide: React.ComponentProps<typeof ConnectGuide>;
  start: string;
  feed: SetupLine[];
  open: ReadinessGap[];
  needs: number;
  needHref: string;
  wakeAsk: boolean;
  /** Further things that are the founder's now: tell the AI of a yes, call it back, say that answers wait. */
  turns?: Turn[];
  /** Each further bot mirrored as a member, with its own address and progress; replaces the one shared message. */
  botCards?: BotCard[];
  /** Where the sentence goes, for an AI that cannot make its own sync bot: a project of that name, made by the founder. */
  startHow?: string;
  /** When a line was: its time, and the day it falls on ("today", a date), shown once where the day changes. */
  stamp?: { time: (at: Date) => string; day: (at: Date) => string };
}) {
  if (phase !== "live") {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        <div>
          <p className="text-xs text-mute">{x.stepOf(phase === "dock" ? 1 : 2)}</p>
          <h2 className="text-lg font-medium">{phase === "dock" ? x.dockTitle(ai) : x.startTitle}</h2>
          {/* Where a cloud AI cannot reach this address, the guide says what to do first. */}
          {!(phase === "dock" && guide.noCloudAi) && <p className="mt-1 text-mute">{phase === "dock" ? x.dockHint : x.startHint(ai)}</p>}
        </div>
        {phase === "dock" ? <ConnectGuide {...guide} /> : (
          <div className="card flex flex-col gap-3">
            {startHow && <p className="font-medium">{startHow}</p>}
            <SentenceCopy value={start} t={{ copySentence: x.copyTask, showSentence: x.showTask }} />
            <p className="flex items-center gap-2 text-xs text-mute"><span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-warn" />{x.waitingBriefing(ai)}</p>
          </div>
        )}
      </div>
    );
  }
  const offNames = (off: { name: string; state: string }[]) => off.map((o) => `${o.name} (${o.state === "differs" ? x.differs : o.state === "truncated" ? x.truncated : o.state === "maybe_truncated" ? x.maybeTruncated : o.state === "text_missing" ? x.textMissing : o.state === "gone_there" ? x.goneThere : x.missingHere})`).join(", ");
  const gap = (g: ReadinessGap) => {
    switch (g.key) {
      // The first few by name; the AI's briefing and import_status name every one.
      case "off": return x.gaps.off(g.count, offNames(g.pieces.slice(0, SETUP_FEED_NAMES)) + (g.pieces.length > SETUP_FEED_NAMES ? ", …" : ""));
      case "waiting_bots": return x.gaps.waiting_bots(g.bots.map((b) => `${b.name} (${b.waiting})`).join(", "));
      case "stale": return x.gaps.stale(g.count);
      case "routines_unchecked": return x.gaps.routines_unchecked(g.count);
      case "silent": return x.gaps.silent(g.count);
      case "note_missing": return x.gaps.note_missing;
      case "note_old": return x.gaps.note_old(g.days);
      case "unfinished": return x.gaps.unfinished(g.count);
      case "not_woken": return x.gaps.not_woken(ai);
      default: return null;
    }
  };
  // What the last check found is in its card already; what is still open beyond it stands once below, and only what
  // hangs (a routine that went silent or did not report) is marked.
  // Being woken is asked above already, when it is the founder's to answer.
  const rest = open.filter((g) => g.key !== "off" && !(wakeAsk && g.key === "not_woken"));
  const openLines = rest.map(gap).filter((l): l is string => Boolean(l));
  const hangs = rest.some((g) => g.key === "silent" || g.key === "unfinished");
  const ask = needs > 0 || wakeAsk || turns.length > 0;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 py-3">
      <section className={`flex max-h-[45%] shrink-0 flex-col gap-2 overflow-y-auto rounded-xl p-3 ${ask ? "border-2 border-accent" : "border border-line bg-panel"}`}>
        <p className={`text-xs uppercase tracking-wider ${ask ? "text-accent" : "text-mute"}`}>{x.yourTurn}</p>
        {!ask && <p className="text-mute">{x.nothing(ai)}</p>}
        {needs > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="font-medium">{x.needs(needs)}</p>
            <Link href={needHref} scroll={false} className="btn-primary px-3 py-1.5 text-xs">{x.look}</Link>
          </div>
        )}
        {turns.map((tu) => (
          <div key={tu.text} className="flex flex-col gap-1.5">
            <p className="font-medium">{tu.text}</p>
            {tu.hint && <p className="text-mute">{tu.hint}</p>}
            {tu.say && <CopyField small wrap value={tu.say} label="" copy={guide.t.copy} />}
            {tu.go && <Link href={tu.go.href} scroll={false} className="btn-primary self-start px-3 py-1.5 text-xs">{tu.go.label}</Link>}
            {tu.ask && (
              <ActionForm action={askSetup} className="self-start">
                <input type="hidden" name="what" value={tu.ask.what} />
                <button className="btn-primary px-3 py-1.5 text-xs">{tu.ask.label}</button>
              </ActionForm>
            )}
            {tu.end && (
              <ActionForm action={endShadow} className="self-start">
                <button className="btn-primary px-3 py-1.5 text-xs">{tu.end}</button>
              </ActionForm>
            )}
            {tu.href && <a href={tu.href} target="_blank" rel="noreferrer" className="btn self-start px-3 py-1.5 text-xs">{ai} ↗</a>}
          </div>
        ))}
        {wakeAsk && (
          <ActionForm action={askSetup} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="what" value="wake" />
            <p className="min-w-0 flex-1 font-medium">{x.wakeAsk(ai)}</p>
            <button className="btn-primary px-3 py-1.5 text-xs">{x.wakeYes}</button>
          </ActionForm>
        )}
      </section>
      <div className="flex shrink-0 justify-between gap-3 text-xs text-mute">
        <span><b className="text-ink">{ai}</b> {x.feedAi}</span>
        <span><b className="text-ink">{x.check}</b> {x.feedCheck}</span>
      </div>
      {/* Newest at the bottom and the page opens there, as in a messenger: the scrolling part is laid out in reverse. */}
      <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto">
      <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {feed.length === 0 && <li className="text-center text-mute">{x.feedEmpty(ai)}</li>}
        {feed.map((l, i) => {
          // Oldest at the top, newest at the bottom: each line says its time, and a new day says which day it is.
          const at = stamp ? ` · ${stamp.time(l.at)}` : "";
          const day = stamp && (i === 0 || stamp.day(feed[i - 1].at) !== stamp.day(l.at)) ? <li className="pt-1 text-center text-xs text-mute">{stamp.day(l.at)}</li> : null;
          if (l.kind === "knocked") return <Fragment key={i}>{day}<li className="text-center text-xs text-mute">{l.ok ? x.knocked(l.bot ? x.botIn(l.bot, ai) : ai) : x.knockFailed(l.bot ? x.botIn(l.bot, ai) : ai)}{at}</li></Fragment>;
          if (l.kind === "founder") return (
            <Fragment key={i}>{day}
              <li className="flex justify-end">
                <div className="max-w-[80%] rounded-xl border border-ink/30 bg-mine px-3 py-2 text-on-mine">
                  <p className="text-[11px] font-medium opacity-70">{x.you}{at}</p>
                  <p>{l.text}</p>
                </div>
              </li>
            </Fragment>
          );
          return <Fragment key={i}>{day}{l.kind === "checked" ? (
          <li className="flex justify-end">
            <div className="max-w-[80%] rounded-xl border border-mine bg-mine px-3 py-2">
              <p className="text-[11px] font-medium text-mute">{x.check}{at}</p>
              <p>{x.checkedLine(l.count, l.inStep, l.taken, l.withOthers, l.offCount)}</p>
              {l.off.length > 0 && <p>{x.offLine(offNames(l.off))}</p>}
              {l.gone.length > 0 && <p>{x.goneLine(l.gone.join(", "))}</p>}
            </div>
          </li>
        ) : (
          <li className="flex">
            <div className="max-w-[80%] rounded-xl border border-line bg-bg px-3 py-2">
              <p className="text-[11px] font-medium text-mute">{l.by || ai}{at}</p>
              {l.kind === "files" ? (
                <>
                  <p>{x.filesStored(l.files.length)}</p>
                  <FileLinks files={l.files} className="mt-1.5" />
                </>
              ) : <p>{l.kind === "delivered" ? x.delivered(l.count, l.livesIn, l.complete) : l.text}</p>}
            </div>
          </li>
        )}</Fragment>;
        })}
        {openLines.length > 0 && (
          <li className="flex justify-end">
            <div className={`max-w-[80%] rounded-xl border px-3 py-2 ${hangs ? "border-warn bg-warn/10" : "border-mine bg-mine"}`}>
              <p className="text-[11px] font-medium text-mute">{x.check} · {x.openTitle}</p>
              <ul className="flex flex-col gap-0.5">{openLines.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          </li>
        )}
      </ul>
      {botCards.length > 0 && (
        <section className="flex flex-col gap-2">
          <p className="text-xs uppercase tracking-wider text-mute">{x.botCards.title}</p>
          <p className="text-xs text-mute">{x.botCards.hint}</p>
          {botCards.map((b) => (
            <details key={b.key} className="rounded-xl border border-line bg-panel px-3 py-2 text-sm">
              <summary className="flex cursor-pointer items-center gap-2">
                <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${b.done ? "bg-ok" : b.docked ? "bg-warn" : "bg-line"}`} />
                <span className="font-medium">{b.name}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-mute">{x.botCards.state(b)}</span>
              </summary>
              <p className="mt-2 text-xs text-mute">{b.done ? x.botCards.complete(b.name) : x.botCards.waits(b.name, ai)}</p>
              {/* Only a bot that runs in another installation or on another platform connects itself. */}
              <details className="mt-2 text-xs text-mute">
                <summary className="cursor-pointer hover:text-ink">{x.botCards.elsewhere(b.name)}</summary>
                <ol className="mt-2 flex list-decimal flex-col gap-2 pl-5">
                  <li>{x.botCards.connect(b.name, b.connector)} <code className="break-all text-ink">{b.address}</code></li>
                  <li>{x.botCards.say(b.name)}<div className="mt-1"><SentenceCopy value={b.sentence} t={{ copySentence: x.copyTask, showSentence: x.showTask }} /></div></li>
                </ol>
              </details>
            </details>
          ))}
        </section>
      )}
      <details className="text-xs text-mute">
        <summary className="inline-flex cursor-pointer items-center gap-1.5 hover:text-ink"><Info size={13} aria-hidden /> {x.howCounted}</summary>
        <p className="mt-2">{x.explain(ai)}</p>
      </details>
      </div>
      </div>
    </div>
  );
}

/**
 * The command centre once set up: whether everything is in step, one checksum over the whole mirror, what was
 * mirrored by area, the last checks, and one click that asks the AI for a complete check now.
 */
export function CommandCentre({ x, sum, inventory, checks, nav, when }: {
  x: X;
  sum: NonNullable<Awaited<ReturnType<typeof mirrorChecksum>>>;
  inventory: Awaited<ReturnType<typeof mirrorInventory>>;
  checks: { id: number; at: Date; livesIn: string; by?: string; count: number; inStep: number; taken: number; withOthers: number; off: number }[];
  nav: Record<string, string>;
  when: (at: Date) => string;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h2 className={`text-lg font-medium ${sum.off ? "text-warn" : ""}`}>{sum.off ? x.centerOff(sum.off) : x.centerAll}</h2>
          <p className="mt-0.5 text-mute">{x.centerSub(sum.sum, sum.inStep, sum.pieces, when(sum.lastCheckedAt))}</p>
          {(sum.present + sum.cutAtSource + sum.withOthers) > 0 && <p className="text-xs text-mute">{x.centerApart(sum.present, sum.cutAtSource, sum.withOthers)}</p>}
        </div>
        <ActionForm action={askSetup}>
          <input type="hidden" name="what" value="sync" />
          <button className="btn-primary">{x.sync}</button>
        </ActionForm>
      </div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {inventory.areas.filter((a) => a.pieces.length > 0).map((a) => (
          <li key={a.area} className="rounded-xl border border-line bg-panel px-3 py-2">
            <p className="text-xs text-mute">{a.area === "other" ? x.other : nav[a.area] ?? a.area}</p>
            <p className="text-xl font-medium tabular-nums">{a.pieces.length}</p>
            {a.off > 0 && <p className="text-xs text-warn">{x.areaOff(a.off)}</p>}
            {a.inStep > 0 && <p className="text-xs text-ok">{x.areaInStep(a.inStep)}</p>}
            {a.present > 0 && <p className="text-xs text-mute">{x.areaTaken(a.present)}</p>}
            {a.cutAtSource > 0 && <p className="text-xs text-mute">{x.areaCutAtSource(a.cutAtSource)}</p>}
            {a.withOthers > 0 && <p className="text-xs text-mute">{x.areaWithOthers(a.withOthers)}</p>}
          </li>
        ))}
      </ul>
      <section className="flex flex-col">
        <p className="text-xs uppercase tracking-wider text-mute">{x.lastChecks}</p>
        {checks.length === 0 && <p className="py-2 text-mute">{x.noChecks}</p>}
        {checks.map((c) => (
          <p key={c.id} className="flex gap-3 border-b border-line py-2">
            <span className="w-24 shrink-0 text-xs tabular-nums text-mute">{when(c.at)}</span>
            <span className={`min-w-0 flex-1 ${c.off ? "text-warn" : ""}`}>{x.checkLine(c.livesIn, c.count, c.inStep, c.off, c.taken, c.withOthers, c.by)}</span>
          </p>
        ))}
      </section>
      <p className="text-xs text-mute">{x.centerHint}</p>
    </div>
  );
}
