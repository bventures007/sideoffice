import type { ReactNode, Ref } from "react";
import {
  Activity,
  ArrowRight,
  BatteryFull,
  Bell,
  ChartNoAxesColumn,
  ChevronRight,
  CircleCheck,
  ContactRound,
  MessagesSquare,
  Signal,
  Wifi,
} from "lucide-react";
import { PublicMark } from "@/components/PublicMark";
import type { HomeTexts } from "@/i18n/home-en";

/** The app's five tabs in the app's own order (`TABS` in `mobile/App.tsx`), which is also the order of `t.features`. */
export const screens = [CircleCheck, Activity, MessagesSquare, ChartNoAxesColumn, ContactRound];
export const DECISION = 0;
export const PULSE = 1;
const TALK = 2;
export const FIGURES = 3;
const CONTACTS = 4;
/** The journal on its own, with the reasons; in the app it belongs to the pulse. */
export const JOURNAL = 5;
/** The calendar with what came of each task; in the app it opens from the pulse. */
export const CALENDAR = 6;

/** The invented company's phone. What is on it and what was answered is held by whoever shows it. */
export function DemoPhone({ t, screen, show, answer, decide, reset, ref, stores }: {
  /** Where to get the real app, under the phone. */
  stores: ReactNode;
  t: HomeTexts["demo"];
  screen: number;
  show: (screen: number) => void;
  /** The visitor's answer to the example refund; null while it waits. */
  answer: boolean | null;
  decide: (approved: boolean) => void;
  reset: () => void;
  ref?: Ref<HTMLDivElement>;
}) {
  const outcome = answer === null ? null : answer ? t.approved : t.declined;
  const entries = outcome ? [["09:41", t.you, outcome], ...t.entries] : t.entries;
  const reasons = outcome ? [t.yourReason, ...t.reasons] : t.reasons;
  const tab = screen >= JOURNAL ? PULSE : screen;
  return (
    <div className="device">
      <div className="waves" aria-hidden />
      <div className="phone" ref={ref}>
        <div className="glass">
          <div className="status" aria-hidden>
            9:41
            <div />
            <span>
              <Signal size={14} />
              <Wifi size={14} />
              <BatteryFull size={17} />
            </span>
          </div>
          <div className="app-name">
            <span>
              <PublicMark />
              {t.company}
            </span>
            <Bell size={17} aria-hidden />
          </div>
          <div className="app" aria-live="polite">
            <div className="app-title">
              {screen === JOURNAL ? t.journal : screen === CALENDAR ? t.calendar : t.features[screen].tab}
              {screen === PULSE && (
                <span className="live">
                  <i />
                  {t.live}
                </span>
              )}
            </div>
            {screen === PULSE && (
              <>
                <div className="pulse">
                  <svg viewBox="0 0 260 65" fill="none" aria-hidden>
                    <path d="M0 42 H24 q6 -5 12 0 H42 L44 45 48 26 52 50 56 42 H62 q5 -2 10 0 H89 q7 -7 13 0 H107 L109 47 114 9 118 57 124 42 H129 q6 -4 12 0 H171 q7 -5 13 0 H190 L192 46 197 18 201 53 207 42 H212 q6 -3 12 0 H260" />
                  </svg>
                </div>
                <div className="summary">
                  <span>
                    <i />
                    {t.active}
                  </span>
                  {!outcome && (
                    <button onClick={() => show(DECISION)}>
                      {t.pending}
                      <ChevronRight size={12} aria-hidden />
                    </button>
                  )}
                </div>
                <div className="logtitle">
                  {t.journal}
                  <span>{t.today}</span>
                </div>
                <div className="entries">
                  {entries.map(([time, who, what]) => (
                    <div className="entry" key={time}>
                      <time>{time}</time>
                      <span>
                        <b>{who}</b>
                        {what}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
            {screen === CALENDAR && (
              <ol className="plan">
                {t.plan.map((p) => (
                  <li key={p.time} data-state={p.state}>
                    <time>{p.time}</time>
                    <span>
                      <b>{p.what}</b>
                      {p.who}
                      <em>{p.report}</em>
                    </span>
                    {p.state === "done" && <CircleCheck size={16} aria-hidden />}
                    {p.state === "running" && <Activity size={16} aria-hidden />}
                  </li>
                ))}
              </ol>
            )}
            {screen === JOURNAL && (
              <div className="entries whole">
                {entries.map(([time, who, what], i) => (
                  <div className="entry" key={time}>
                    <time>{time}</time>
                    <span>
                      <b>{who}</b>
                      {what}
                      <em>{reasons[i]}</em>
                    </span>
                  </div>
                ))}
              </div>
            )}
            {screen === DECISION &&
              (outcome ? (
                <div className="settled">
                  <CircleCheck size={38} aria-hidden />
                  <h3>{outcome}</h3>
                  <button className="again" onClick={reset}>
                    {t.reset}
                  </button>
                </div>
              ) : (
                <div className="decision">
                  <span className="warning">{t.amount}</span>
                  <h3>{t.question}</h3>
                  <p>{t.reason}</p>
                  <button data-answer="yes" onClick={() => decide(true)}>
                    {t.yes}
                  </button>
                  <button onClick={() => decide(false)}>{t.no}</button>
                </div>
              ))}
            {screen === TALK && (
              <div className="chat">
                <p>{t.ask}</p>
                <p>{t.reply}</p>
                <button onClick={() => show(DECISION)}>
                  {t.view}
                  <ArrowRight size={14} aria-hidden />
                </button>
              </div>
            )}
            {screen === FIGURES && (
              <div className="stats">
                {t.stats.map((f) => (
                  <p key={f.name}>
                    {f.name}
                    <span>
                      <b>{f.value}</b>
                      <em data-met={f.met}>{f.target}</em>
                    </span>
                  </p>
                ))}
              </div>
            )}
            {screen === CONTACTS && (
              <>
                <p className="find">{t.search}</p>
                <ul className="people">
                  {t.contacts.map(([name, what]) => (
                    <li key={name}>
                      <i aria-hidden>{name.split(" ").map((w) => w[0]).join("")}</i>
                      <span>
                        <b>{name}</b>
                        {what}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="app-tabs">
            {screens.map((Icon, i) => (
              <button key={i} aria-pressed={tab === i} onClick={() => show(i)}>
                <Icon size={18} aria-hidden />
                {t.features[i].tab}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="demo-note">{t.example}</p>
      <p className="demo-stores">{stores}</p>
    </div>
  );
}
