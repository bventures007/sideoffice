import { missedText } from "@/lib/missed";
import Link from "next/link";
import { LiveRefresh } from "@/components/LiveRefresh";
import { LiveTicker } from "@/components/LiveTicker";
import { PulseLanes } from "@/components/PulseLanes";
import { format } from "@/components/ui";
import { companyPulse, companyPulseRun, journalLive, pulseLanes } from "@/core/ops";
import { liveRows } from "@/lib/live-rows";
import type { Dict } from "@/i18n";
import { intlLocale, type Locale } from "@/i18n/locales";
import { Replay } from "./Replay";

const TONE: Record<string, string> = {
  running: "bg-accent text-on-accent", done: "bg-ok/15 text-ok", skipped: "bg-line text-mute", failed: "bg-danger/15 text-danger", missed: "bg-warn/15 text-warn", waiting: "border border-dashed border-line text-mute", planned: "border border-line text-mute",
  due: "animate-pulse border border-ok text-ok",
};
/** How soon the pulse reads again: often while the AI works or a start is awaited, else at the next planned time at the latest. */
const PULSE_REFRESH = { live: 8, due: 15, quiet: 60, afterNext: 5 };
/** The live ticker on the pulse: the newest lines only, read from this many entries; all of it is in Journal › Live. */
const PULSE_TICKER = { shown: 8, read: 60 };

/**
 * The pulse, a tab of the desk beside what to decide, the conversation and the tasks, in the order of the phone app:
 * the company's day to look at now and then (`companyPulse`). On top every agent's night (or day) as one heartbeat
 * picture (`pulseLanes`, `PulseLanes`); then what the AI does right now, its steps coming in, or when it comes next and
 * what came out last; then today's runs, newest first. A run opens in the same
 * place to be watched again step by step (`run`, `companyPulseRun`). Read only; it refreshes itself, often while the AI
 * is at work.
 */
export async function PulsePanel({ workspaceId, timezone, runId, base, t, locale, range = "night" }: { workspaceId: string; timezone: string; runId?: string; /** The desk's address of this tab, to which `run` is added. */ base: string; t: Dict; locale: Locale;
  /** The heartbeat picture on top: since last evening or since midnight, a lane per team member. */
  range?: "night" | "today" }) {
  const x = t.companyPulse;
  const tz = timezone;
  const time = new Intl.DateTimeFormat(intlLocale(locale), { hour: "2-digit", minute: "2-digit", timeZone: tz });
  const dayTime = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: tz });
  const now = new Date();
  const [p, run, ticker, lanes] = await Promise.all([companyPulse(workspaceId, now), runId ? companyPulseRun(workspaceId, runId) : null, journalLive(workspaceId, { limit: PULSE_TICKER.read }), runId ? null : pulseLanes(workspaceId, { range, now })]);
  const join = (more: string) => `${base}${base.includes("?") ? "&" : "?"}${more}`;
  const runHref = (id: string) => join(`run=${id}`);
  const lanesHref = (o: { pr: "night" | "today" }) => (o.pr === "night" ? base : join("pr=today"));
  const y = t.pulseLanes;
  const f = format(locale, t);
  const ai = p.ai ?? x.yourAi;
  const card = "rounded-xl border border-line bg-panel px-4 py-3";
  const sameDay = (d: Date) => d.toDateString() === now.toDateString();
  const when = (d: Date) => (sameDay(d) ? time.format(d) : dayTime.format(d));

  if (runId) {
    return (
      <div className="max-w-3xl">
        <Link href={`${base}#run-${runId}`} scroll={false} className="text-sm text-mute hover:text-ink">← {x.back}</Link>
        <h2 className="mt-3 text-lg font-medium">{run?.title ?? x.title}</h2>
        {run && <p className="text-sm text-mute">{`${when(run.startedAt)}${run.finishedAt ? `–${time.format(run.finishedAt)}` : ""} · ${x.runOf(run.minutes, run.steps.length)}`}</p>}
        {!run ? <p className="mt-4 text-mute">{x.noRun}</p> : (
          <div className="mt-4 flex flex-col gap-4">
            <section className={card}>
              {run.steps.length ? <Replay steps={run.steps.map((s) => ({ id: s.id, time: time.format(s.at), summary: s.summary }))} t={{ play: x.play, again: x.again }} /> : <p className="text-sm text-mute">{x.noSteps}</p>}
              {(run.summary || run.notable || run.deviation || run.figures) && (
                <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-line pt-3 text-sm">
                  {run.summary && <><dt className="text-mute">{x.result}</dt><dd>{run.summary}</dd></>}
                  {run.notable && <><dt className="text-mute">{x.notable}</dt><dd>{run.notable}</dd></>}
                  {run.deviation && <><dt className="text-mute">{x.deviation}</dt><dd>{run.deviation}</dd></>}
                  {run.figures && Object.keys(run.figures).length > 0 && <><dt className="text-mute">{x.figures}</dt><dd>{Object.entries(run.figures).map(([k, v]) => `${k} ${v}`).join(" · ")}</dd></>}
                </dl>
              )}
            </section>
            {run.before.length > 0 && (
              <section>
                <h2 className="mb-2 text-xs uppercase tracking-wider text-mute">{x.before}</h2>
                <ul className="flex flex-col gap-2">
                  {run.before.map((b) => (
                    <li key={b.id}>
                      <Link href={runHref(b.id)} scroll={false} className={`${card} block hover:border-mute`}>
                        <span className="text-xs text-mute">{dayTime.format(b.at)}{b.minutes !== null && ` · ${x.runOf(b.minutes, 0).split(" · ")[0]}`}</span>
                        <span className="mt-0.5 block text-sm">{b.summary ?? x.state[b.status as keyof typeof x.state] ?? b.status}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    );
  }

  const nextIn = p.next ? Math.max(0, Math.round((p.next.at.getTime() - now.getTime()) / 60_000)) : 0;
  const area = p.live?.tool?.split("_")[0] ?? "";
  return (
    <div className="flex flex-col gap-4">
      <LiveRefresh seconds={p.live ? PULSE_REFRESH.live : p.totals.due ? PULSE_REFRESH.due : Math.min(PULSE_REFRESH.quiet, Math.max(PULSE_REFRESH.afterNext, p.next ? Math.ceil((p.next.at.getTime() - now.getTime()) / 1000) + PULSE_REFRESH.afterNext : PULSE_REFRESH.quiet))} />
        {/* Every agent's night (or day) as one heartbeat: a lane each, every step a beat, what asked the human in red, the human's answers across. */}
        {lanes && (
          <section className={`${card} flex flex-col gap-3 pt-4`}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-auto font-medium">{range === "night" ? y.night : y.today} · {y.allAgents}</h2>
              <nav aria-label={y.rangeLabel} className="flex rounded-lg bg-mine p-0.5 text-xs">
                {(["night", "today"] as const).map((r) => <Link key={r} href={lanesHref({ pr: r })} scroll={false} aria-current={r === range ? "true" : undefined} className={`rounded-md px-2.5 py-1 ${r === range ? "bg-panel text-ink shadow-sm" : "text-mute hover:text-ink"}`}>{r === "night" ? y.rangeNight : y.rangeToday}</Link>)}
              </nav>
            </div>
            <PulseLanes p={lanes} t={t} locale={locale} timezone={tz} who={f.actor} askHref={(id) => `/desk?v=need#item-${id}`} noteHref={runHref} />
            <p className="text-xs text-mute">{y.legend}{lanes.totals.cut && ` · ${y.cut}`}</p>
          </section>
        )}

        {/* Now: at work with its steps coming in, or quiet with when it comes next and what came out last. */}
        {p.live ? (
          <section className={`${card} border-accent/60`}>
            <p className="flex items-center gap-2 text-xs text-mute"><span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-ok" />{x.working(ai, time.format(p.live.since ?? now))}</p>
            <p className="mt-1.5 font-medium">{p.live.title ?? x.outside}</p>
            <ul className="mt-3 flex flex-col gap-2">
              {p.live.steps.map((st) => (
                <li key={st.id} className="flex gap-3 text-sm"><span className="w-11 shrink-0 text-xs tabular-nums text-mute">{time.format(st.at)}</span><span className="text-mute">✓</span><span>{st.summary}</span></li>
              ))}
              <li className="flex gap-3 text-sm"><span className="w-11 shrink-0 text-xs tabular-nums text-mute">{time.format(now)}</span><span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 animate-pulse rounded-full bg-ok" /><span className="text-mute">{ai} {x.doing[area] ?? x.doingElse} …</span></li>
            </ul>
            {p.live.runId && <Link href={runHref(p.live.runId)} scroll={false} className="mt-3 inline-block text-xs text-mute underline-offset-4 hover:text-ink hover:underline">{x.watch} →</Link>}
          </section>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <section className={card}>
              <p className="flex items-center gap-2 text-xs text-mute"><span aria-hidden className={`h-2 w-2 rounded-full ${p.state === "never" ? "bg-danger" : p.state === "away" ? "bg-warn" : "bg-ok"}`} />{p.lastSeen ? x.quiet(ai, when(p.lastSeen)) : x.never(ai)}</p>
              {p.next ? (
                <div className="mt-2">
                  <p className="text-xs text-mute">{x.nextIn}</p>
                  <p className="text-2xl font-semibold tabular-nums">{x.inMinutes(Math.floor(nextIn / 60), nextIn % 60)}</p>
                  <p className="mt-1 text-sm"><span className="font-medium">{p.next.title}</span> <span className="text-mute">{x.nextAt(when(p.next.at))}</span></p>
                </div>
              ) : <p className="mt-2 text-sm text-mute">{x.noNext}</p>}
            </section>
            {p.last && (
              <section className={card}>
                <p className="text-xs text-mute">{x.lastDone(when(p.last.at))}</p>
                <p className="mt-1.5 font-medium">{p.last.title}</p>
                {p.last.summary && <p className="mt-1 line-clamp-3 text-sm text-mute">{p.last.summary}</p>}
                <Link href={runHref(p.last.runId)} scroll={false} className="mt-2 inline-block text-xs text-mute underline-offset-4 hover:text-ink hover:underline">▶ {x.watch}</Link>
              </section>
            )}
          </div>
        )}

        {/* Routines nobody carries: said once, at once, with the way to an AI; their times count against no one. */}
        {p.unstaffed.count > 0 && (
          <section className={`${card} flex flex-wrap items-center gap-3`}>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{x.unstaffed(p.unstaffed.count)}</p>
              <p className="mt-0.5 text-sm text-mute">{p.unstaffed.cofounderCame ? x.unstaffedMember : x.unstaffedNoAi}</p>
            </div>
            <Link href="/connect" className="btn-primary px-3 py-1.5 text-sm">{x.unstaffedGo}</Link>
          </section>
        )}

        {/* The day in three numbers. */}
        <div className="grid grid-cols-3 gap-3">
          {[[p.totals.steps, x.stepsToday], [p.totals.done, x.runsDone], [p.totals.coming, x.runsComing]].map(([n, label]) => (
            <div key={label as string} className={card}><p className="text-2xl font-semibold tabular-nums">{n}</p><p className="text-xs text-mute">{label}{label === x.runsDone && p.totals.missed > 0 && <span className="text-warn"> · {p.totals.missed} {x.runsMissed}</span>}</p></div>
          ))}
        </div>

        {/* Live: what happens this very moment, every delivery included; it reads only what is new, by itself. */}
        <section className={card}>
          <LiveTicker rows={liveRows(ticker, locale, t, timezone)} compact={{ shown: PULSE_TICKER.shown, more: { href: "/journal", label: x.liveAll } }}
            t={{ live: x.liveTitle, fullscreen: t.journal.fullscreen, leave: t.journal.leaveFullscreen, empty: x.liveEmpty, reason: t.journal.reason }} />
        </section>

        {/* Today, newest first: what comes still stands dashed on top, what ran below with one sentence of its report. */}
        <section>
          <h2 className="mb-2 text-xs uppercase tracking-wider text-mute">{x.today}</h2>
          {p.today.length === 0 ? <p className="text-sm text-mute">{x.nothingToday}</p> : (
            <ol className="relative flex flex-col gap-2 border-l border-line pl-4">
              {[...p.today].reverse().map((o) => {
                const inner = (
                  <>
                    <span className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 font-medium">{o.title}</span>
                      <span className="shrink-0 text-xs tabular-nums text-mute">{time.format(o.at)}</span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${TONE[o.due ? "due" : o.state]}`}>{o.due ? x.due : x.state[o.state]}</span>
                    </span>
                    {o.missed ? (() => {
                      // Why it was missed and what helps, read off who carries it; the founder is sent somewhere only where waking is the remedy.
                      const m = o.missed, name = o.who?.ai ?? ai;
                      const { why, fix } = missedText(x, m, name, when);
                      return (
                        <span className="mt-0.5 block text-sm text-mute">
                          {why}{fix && ` ${fix}`}
                          {fix && m.fix === "wake" && <> <Link href="/connect" className="text-ink underline-offset-4 hover:underline">{x.missedWake} →</Link></>}
                        </span>
                      );
                    })() : (o.summary || o.state === "waiting") && <span className="mt-0.5 block text-sm text-mute">{o.summary ?? x.waitingHint}</span>}
                    {o.due && <span className="mt-0.5 block text-sm text-mute">{x.dueHint(o.who?.ai ?? ai)}</span>}
                    {o.notable && <span className="mt-0.5 block text-xs text-ink">{x.notable}: {o.notable}</span>}
                    {o.matchedBy && <span className="mt-1 block text-xs text-mute">{x.matchedHint}</span>}
                    {o.who && <span className="mt-1 block text-xs text-mute">{o.who.carrier === "by_hand" ? x.carriedByHand(o.who.member, o.who.ai) : x.carriedBy(o.who.member, o.who.ai)}</span>}
                  </>
                );
                return (
                  <li key={`${o.scheduleId}-${o.at.getTime()}`} id={o.runId ? `run-${o.runId}` : undefined} className="relative scroll-mt-24">
                    <span aria-hidden className={`absolute -left-[21px] top-3 h-2.5 w-2.5 rounded-full border-2 border-bg ${o.due ? "animate-pulse bg-ok/50" : o.state === "planned" || o.state === "waiting" ? "bg-line" : o.state === "running" ? "animate-pulse bg-ok" : o.state === "missed" || o.state === "failed" ? "bg-warn" : "bg-ok"}`} />
                    {o.runId ? <Link href={runHref(o.runId)} scroll={false} className={`${card} block hover:border-mute`}>{inner}</Link>
                      : <div className={`${card} ${(o.state === "planned" && !o.due) || o.state === "waiting" ? "border-dashed bg-transparent" : ""}`}>{inner}</div>}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

    </div>
  );
}
