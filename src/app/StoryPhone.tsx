"use client";

import { useEffect, useState } from "react";
import type { StoryTexts } from "@/i18n/story-en";
import { BEAT, beatPath } from "@/components/beat";

type Tab = "decide" | "pulse" | "talk" | "figures" | "contacts";
const TABS: Tab[] = ["decide", "pulse", "talk", "figures", "contacts"];
type Row = [string, string, string, boolean?];

/**
 * The phone app on the story pages, drawn in HTML and to be tried: the real app's five tabs, with an invented company.
 * New journal lines come in while the pulse is open (not with reduced motion); approving the decision writes it into
 * the journal and clears the badge, as the app does. Nothing leaves the page.
 */
export function StoryPhone({ start, tabs, t }: { start: Tab; tabs: string[]; t: StoryTexts["phone"] }) {
  const [tab, setTab] = useState<Tab>(start);
  const [rows, setRows] = useState<Row[]>(t.rows);
  const [queue, setQueue] = useState<Row[]>(t.more);
  const [verdict, setVerdict] = useState<boolean | null>(null);
  const [fresh, setFresh] = useState(-1);

  useEffect(() => {
    if (tab !== "pulse" || !queue.length || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => {
      setRows((r) => [...r, queue[0]]);
      setFresh(rows.length);
      setQueue((q) => q.slice(1));
    }, 3500);
    return () => clearTimeout(timer);
  }, [tab, queue, rows.length]);

  const now = () => new Date().toTimeString().slice(0, 5);
  const decide = (yes: boolean) => {
    const added: Row[] = [[now(), t.you, yes ? t.approved : t.declined, true], ...(yes ? [[now(), t.by, t.sent] as Row] : [])];
    setRows((r) => [...r, ...added]);
    setFresh(rows.length + added.length - 1);
    setVerdict(yes);
    setTimeout(() => setTab("pulse"), 900);
  };
  const reset = () => {
    setVerdict(null);
    setRows((r) => r.filter((x) => !x[3] && x[2] !== t.sent));
  };

  return (
    <div className="st-phone">
      <div className="st-top"><span>{tabs[TABS.indexOf(tab)]}</span><Pulse /></div>
      <div className="st-screen">
        {tab === "pulse" && (
          <>
            <div className="st-pulse">
              <span className="st-quiet">{t.today}</span>
              <svg viewBox="0 0 230 50" width="100%" height="50" aria-hidden><path d="M0 32 L230 32" />{[[66, 6], [144, 2]].map(([x, n]) => <path key={x} d={beatPath(n)} transform={`translate(${x - BEAT.w / 2} 2)`} />)}</svg>
              <div className="st-chips"><span>{t.working}</span>{verdict === null && <span className="is-you">{t.needsYou}</span>}</div>
            </div>
            <p className="st-label">{t.journal}</p>
            <ul className="st-rows" aria-live="polite">
              {rows.map((r, i) => <li key={`${r[0]}${r[2]}`} className={`${r[3] ? "is-me" : ""} ${i === fresh ? "is-new" : ""}`}><time>{r[0]}</time><span><b>{r[1]}</b> · {r[2]}</span></li>).reverse()}
            </ul>
          </>
        )}
        {tab === "decide" && (verdict === null ? (
          <>
            <div className="st-decide">
              <small>{t.ask}</small>
              <h4>{t.question}</h4>
              <p>{t.why}</p>
              <div><button type="button" className="st-yes" onClick={() => decide(true)}>{t.approve}</button><button type="button" className="st-no-btn" onClick={() => decide(false)}>{t.decline}</button></div>
            </div>
            <p className="st-label">{t.whyYou}</p>
          </>
        ) : (
          <div className="st-empty"><b>{t.nothing}</b>{verdict ? t.doneYes : t.doneNo}<button type="button" onClick={reset}>{t.reset}</button></div>
        ))}
        {tab === "talk" && (
          <div className="st-talk">
            {t.talk.map(([who, text], i) => <p key={i} className={who === "you" ? "is-you" : ""}>{i === 1 ? `${text} ${verdict ? t.gone : t.pending}` : text}</p>)}
          </div>
        )}
        {tab === "figures" && <ul className="st-figures">{t.figures.map(([k, v]) => <li key={k}><span>{k}</span><b>{v}</b></li>)}</ul>}
        {tab === "contacts" && <ul className="st-figures">{t.contacts.map(([name, what]) => <li key={name}><b>{name}</b><span>{what}</span></li>)}</ul>}
      </div>
      <div className="st-tabs" role="tablist">
        {TABS.map((k, i) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setFresh(-1); }}>
            {tabs[i]}{k === "decide" && verdict === null && <span className="st-badge">1</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

const Pulse = () => <svg width="24" height="12" viewBox="0 0 28 14" aria-hidden className="st-mark"><polyline points="0,7 8,7 11,2 15,12 18,7 28,7" /></svg>;
