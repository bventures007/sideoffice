"use client";

import { ArrowUp, BookOpenText, Building2, CalendarClock, Check, ChevronRight, CircleAlert, CircleCheck, Files, GraduationCap, LibraryBig, Scale, Sparkle, X } from "lucide-react";
import { useState } from "react";
import { BEAT, beatPath, beatsAt } from "@/components/beat";
import type { WithOfficeTexts } from "@/i18n/with-office-en";

type O = WithOfficeTexts["office"];
type View = "desk" | "office" | "schedule" | "journal" | "rules" | "brain" | "skills" | "files";
type Entry = O["schedule"]["entries"][number];

const NAV: [View, typeof Building2][][] = [
  [["desk", Sparkle], ["office", Building2], ["schedule", CalendarClock]],
  [["journal", BookOpenText], ["rules", Scale], ["brain", LibraryBig], ["skills", GraduationCap], ["files", Files]],
];
const FIRST = 6; // the first hour the calendar shows
const LAST = 19;
const HOUR = 30; // pixels per hour

/**
 * The drawn morning's heartbeat, the same for every language: per team member (in the order of its tiles) the beats as
 * [hours after 18:00 yesterday, steps]; "now" is 10:45. Community's question stands at 09:20; once answered, Community
 * sends the refund at once, a beat at "now".
 */
const PULSE = {
  span: 16.75,
  ticks: [["18:00", 0], ["00:00", 6], ["06:00", 12]] as [string, number][],
  ask: { lane: 1, at: 15.33 },
  lanes: [
    [[12, 3], [12.17, 2], [14.25, 2], [16.03, 1], [16.2, 2], [16.45, 3], [16.65, 2]],
    [[4.2, 1], [13.5, 3], [13.7, 4], [13.87, 3], [15.33, 1]],
    [[7.5, 1], [15, 2], [15.1, 2]],
    [[0, 2], [0.4, 3], [11.8, 1], [12, 4]],
  ] as [number, number][][],
};
type DeskTab = 0 | 1 | 2 | 3;

/**
 * A drawing of the office under the drawn chat on the "with <AI>" pages, laid out as the app is: its sidebar, the desk
 * with the one decision (answering it writes it into the journal), the office's tiles, the schedule as a calendar whose entries open with what came of them, the journal and the archive's
 * lists. One invented company with one morning, the same the chat and the phone show; nothing leaves the page.
 */
export function OfficeWindow({ t, ai, names, start = "desk" }: { t: O; ai: string; names: Record<View, string>; start?: View }) {
  const [view, setView] = useState<View>(start);
  const [verdict, setVerdict] = useState<boolean | null>(null);
  const [only, setOnly] = useState<string | null>(null);
  const [open, setOpen] = useState<Entry | null>(null);
  const [tab, setTab] = useState<DeskTab>(0);
  const fill = (s: string) => s.replaceAll("{ai}", ai);
  const d = t.table;
  const tones: Record<string, string> = Object.fromEntries(t.desk.tiles.filter((x) => x.tone).map((x) => [x.name, x.tone as string]));
  const team = t.desk.tiles.filter((x) => x.tone);
  const go = (v: View) => { setView(v); setOpen(null); if (v !== "schedule") setOnly(null); };
  const who = (name: string) => (
    <span className={`ow-who ${name === t.you ? "is-you" : ""}`}>
      <i style={tones[name] ? { background: tones[name] } : undefined} aria-hidden />
      {name === t.you || !name ? name : `${ai} (${name})`}
    </span>
  );

  return (
    <figure className="ow">
      <div className="ow-bar"><span className="ow-dots" aria-hidden><i /><i /><i /></span><span>{t.window}</span></div>
      <div className="ow-body">
        <nav className="ow-nav" aria-label={t.window}>
          {NAV.map((group, i) => (
            <div key={i} className="ow-group">
              {group.map(([key, Icon]) => (
                <button key={key} type="button" aria-pressed={view === key} className={view === key ? "is-on" : ""} onClick={() => go(key)}>
                  <Icon size={16} aria-hidden /> <span>{names[key]}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="ow-page">
          <h3 className="ow-h">{view === "journal" ? t.journal.title : view === "desk" ? (verdict === null ? d.headline : d.calm) : names[view]}</h3>
          {view === "desk" && (
            <div className="ow-desk">
              <div className="ow-desk-main">
                <div className="ow-tabs" role="tablist">
                  {d.tabs.map((x, i) => (
                    <button key={x} type="button" role="tab" aria-selected={tab === i} className={tab === i ? "is-on" : ""} onClick={() => setTab(i as DeskTab)}>
                      {x}{i === 0 && verdict === null && <i>1</i>}
                    </button>
                  ))}
                </div>
                {tab === 1 && <DrawnPulse d={d} team={team} answered={verdict !== null} />}
                {tab === 2 && (
                  <ul className="ow-talk">
                    {d.talk.map(([from, text, at]) => (
                      <li key={at + text} className={from === "you" ? "is-you" : ""}><p>{text}</p><small>{from === "you" ? t.you : ai} · {at}</small></li>
                    ))}
                  </ul>
                )}
                {tab === 3 && (
                  <>
                    <p className="ow-decided">{d.tasksMine}</p>
                    <ul className="ow-tasks">
                      {d.tasks.map(([x, name, state, run]) => (
                        <li key={x}>
                          <span className="ow-main"><b>{x}</b><small className={run ? "is-run" : ""}>{state}</small></span>
                          {who(name)}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {tab === 0 && (verdict === null ? (
                  <div className="ow-decision">
                    <div className="ow-decision-head"><b>{d.title}</b><em>{d.tag}</em></div>
                    <small>{fill(d.by)}</small>
                    <p>{d.body}</p>
                    <div className="ow-decision-act">
                      <button type="button" className="is-yes" onClick={() => setVerdict(true)}>{d.yes}</button>
                      <button type="button" onClick={() => setVerdict(false)}>{d.no}</button>
                      <button type="button" disabled>{d.change}</button>
                    </div>
                  </div>
                ) : (
                  <p className="ow-done"><CircleCheck size={16} aria-hidden /> {verdict ? d.doneYes : d.doneNo}</p>
                ))}
                {tab === 0 && (
                  <>
                    <p className="ow-decided">{d.decided}</p>
                    <ul className="ow-decided-list">
                      {[...(verdict === null ? [] : [[verdict ? d.journalYes : d.journalNo, d.now]]), ...d.decidedItems].map(([x, at]) => <li key={x}><span>{x}</span><time>{at}</time></li>)}
                    </ul>
                  </>
                )}
                <div className="ow-composer"><span>{d.composer}</span><i aria-hidden><ArrowUp size={14} /></i></div>
              </div>
              <div className="ow-desk-side">
                <p className="ow-side-label">{d.figuresLabel}</p>
                <ul className="ow-figures">{d.figures.map(([x, v, note]) => <li key={x}><span>{x}</span><b>{v}</b><small>{note}</small></li>)}</ul>
                <p className="ow-side-label">{d.scheduleLabel}</p>
                <ul className="ow-now-list">{d.schedule.map(([at, x, st]) => <li key={at}><time>{at}</time><span>{x}</span><small className={st === d.schedule[0][2] ? "is-run" : ""}>{st}</small></li>)}</ul>
              </div>
            </div>
          )}

          {view === "office" && (
            <>
              <p className="ow-hint">{t.desk.hint}</p>
              <p className="ow-status"><i aria-hidden /> {t.desk.status}</p>
              <div className="ow-tiles">
                {t.desk.tiles.map((x) => (
                  <button key={x.name} type="button" className="ow-tile" onClick={() => { if (x.tone) { setOnly(x.name); setView("schedule"); } else setView("desk"); }}>
                    <span className="ow-tile-head">
                      <span className={`ow-face ${x.tone ? "" : "is-you"}`} style={x.tone ? { background: x.tone } : undefined} aria-hidden>{x.initials}</span>
                      <span><b>{x.name}</b><small>{fill(x.sub)}</small></span>
                    </span>
                    <span className="ow-now">{x.now}</span>
                    <span className="ow-detail">{x.detail}</span>
                    <span className={`ow-foot ${x.asks ? "is-ask" : ""}`}><span>{x.foot}</span><ChevronRight size={14} aria-hidden /></span>
                  </button>
                ))}
              </div>
            </>
          )}

          {view === "schedule" && (
            <>
              <p className="ow-hint">{t.schedule.hint}</p>
              <div className="ow-chips">
                <span className="ow-chips-label">{t.schedule.team}</span>
                {team.map((x) => (
                  <button key={x.name} type="button" aria-pressed={only === x.name} className={only === x.name ? "is-on" : ""} onClick={() => setOnly(only === x.name ? null : x.name)}>
                    <i style={{ background: x.tone as string }} aria-hidden /> {x.name}
                  </button>
                ))}
              </div>
              <div className="ow-cal">
                <div className="ow-cal-head">
                  <span />
                  {t.schedule.days.map((d, i) => <span key={d} className={i === 0 ? "is-today" : ""}>{d}</span>)}
                </div>
                <div className="ow-cal-grid" style={{ height: (LAST - FIRST) * HOUR }}>
                  <div className="ow-hours">
                    {Array.from({ length: LAST - FIRST }, (_, i) => <span key={i} style={{ top: i * HOUR }}>{String(FIRST + i).padStart(2, "0")}:00</span>)}
                  </div>
                  {t.schedule.days.map((d, day) => (
                    <div key={d} className="ow-col">
                      {t.schedule.entries.filter((e) => e.day === day && (!only || e.who === only)).map((e) => {
                        const [h, m] = e.at.split(":").map(Number);
                        return (
                          <button key={e.at + e.title} type="button" className={`ow-entry is-${e.state}`} style={{ top: (h - FIRST + m / 60) * HOUR + 1, borderLeftColor: tones[e.who] }} onClick={() => setOpen(e)}>
                            <span className="ow-entry-top">
                              <time>{e.at}</time>
                              {e.state === "done" && <Check size={12} className="ow-ok" aria-label={t.schedule.states.done} />}
                              {e.state === "notable" && <CircleAlert size={12} className="ow-alert" aria-label={t.schedule.states.notable} />}
                              {e.state === "running" && <em className="ow-run">{t.schedule.states.running}</em>}
                              {e.state === "planned" && <em>{t.schedule.states.planned}</em>}
                            </span>
                            <span className="ow-entry-title">{e.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {view === "journal" && (
            <>
              <p className="ow-hint">{t.journal.hint}</p>
              <ul className="ow-journal">
                {[...(verdict === null ? [] : [[d.now, verdict ? d.journalYes : d.journalNo, t.you]]), ...t.journal.rows].map(([at, text, name]) => <li key={at + text}><time>{at}</time><span>{text}</span>{who(name)}</li>)}
              </ul>
            </>
          )}

          {(view === "rules" || view === "brain" || view === "skills" || view === "files") && (
            <ul className="ow-list">
              {t.lists[view].map(([main, sub, name]) => (
                <li key={main}><span className="ow-main"><b>{main}</b><span>{sub}</span></span>{name && who(name)}</li>
              ))}
            </ul>
          )}
        </div>

        {open && (
          <div className="ow-shade" onClick={() => setOpen(null)}>
            <div className="ow-dialog" role="dialog" aria-label={open.title} onClick={(e) => e.stopPropagation()}>
              <div className="ow-dialog-head"><b>{open.title}</b><button type="button" onClick={() => setOpen(null)} aria-label={t.schedule.labels.close}><X size={16} aria-hidden /></button></div>
              <dl>
                <dt>{t.schedule.days[open.day]}, {open.at}</dt><dd className={`ow-state is-${open.state}`}>{t.schedule.states[open.state]}</dd>
                <dt>{t.schedule.labels.repeats}</dt><dd>{open.repeats}</dd>
                <dt>{t.schedule.labels.by}</dt><dd>{`${ai} (${open.who})`}</dd>
                <dt>{t.schedule.labels.skill}</dt><dd><u>{open.skill}</u></dd>
              </dl>
              {open.summary && <div className="ow-box"><small>{t.schedule.labels.summary}</small><p>{open.summary}</p></div>}
              {open.notable && <div className="ow-box is-notable"><small>{t.schedule.labels.notable}</small><p>{open.notable}</p></div>}
            </div>
          </div>
        )}
      </div>
    </figure>
  );
}

/**
 * The desk's Pulse tab, drawn: every team member's heartbeat since last evening as the desk shows it (heart-monitor
 * beats, hour lines, a green dot while at work, its steps of the last hour on the right), Community's question red
 * until it is answered, grey after.
 */
function DrawnPulse({ d, team, answered }: { d: O["table"]; team: O["desk"]["tiles"]; answered: boolean }) {
  const x = (h: number) => Math.min(0.985, Math.max(0.015, h / PULSE.span));
  const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
  return (
    <div className="ow-pulse">
      <p className="ow-pulse-title">{d.pulseTitle}</p>
      <div className="ow-pulse-axis">
        <span />
        <span className="ow-pulse-ticks">
          {PULSE.ticks.map(([label, h]) => <time key={label} style={{ left: pct(h / PULSE.span) }}>{label}</time>)}
          <time className="is-now">{d.now}</time>
        </span>
        <span className="ow-pulse-rate">{d.rate}</span>
      </div>
      <div className="ow-pulse-lanes">
        <span className="ow-pulse-hours" aria-hidden>{PULSE.ticks.slice(1).map(([label, h]) => <i key={label} style={{ left: pct(h / PULSE.span) }} />)}</span>
        {team.map((m, i) => {
          const beats = [...(PULSE.lanes[i] ?? []), ...(answered && i === PULSE.ask.lane ? [[PULSE.span - 0.05, 2] as [number, number]] : [])];
          const last = Math.max(...beats.map(([h]) => h));
          const hour = beats.filter(([h]) => h > PULSE.span - 1).reduce((n, [, s]) => n + s, 0);
          const steps = beats.reduce((n, [, s]) => n + s, 0);
          return (
            <div key={m.name} className="ow-pulse-lane" style={{ ["--tone" as string]: m.tone ?? undefined }}>
              <span className="ow-pulse-name"><i aria-hidden />{m.name}</span>
              <span className="ow-pulse-line">
                <span className="ow-pulse-base" aria-hidden />
                {beatsAt(beats.map(([h, n]) => ({ x: x(h), n }))).map((b) => (
                  <svg key={b.x} width={BEAT.w} height={BEAT.h} viewBox={`0 0 ${BEAT.w} ${BEAT.h}`} aria-hidden style={{ left: pct(b.x) }}>
                    <path d={beatPath(b.n)} fill="none" stroke="var(--tone)" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
                  </svg>
                ))}
                {i === PULSE.ask.lane && <span className={`ow-pulse-ask ${answered ? "is-answered" : ""}`} style={{ left: pct(x(PULSE.ask.at)) }} aria-hidden />}
                {PULSE.span - last <= 0.25 && <span className="ow-pulse-live" aria-hidden />}
              </span>
              <span className="ow-pulse-rate">
                {hour > 0 ? <b>{hour}</b> : <em>{d.quiet}</em>}
                <small>{d.since.replace("{n}", String(steps))}</small>
              </span>
            </div>
          );
        })}
      </div>
      <p className="ow-pulse-legend">{d.pulseLegend}</p>
    </div>
  );
}
