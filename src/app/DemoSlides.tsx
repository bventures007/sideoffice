"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode, type TouchEvent } from "react";
import { Activity, BookOpen, CalendarCheck, ChartNoAxesColumn, ChevronLeft, ChevronRight, CircleCheck, Play, Pointer, X } from "lucide-react";
import type { HomeTexts } from "@/i18n/home-en";
import { CALENDAR, DECISION, DemoPhone, FIGURES, JOURNAL, PULSE } from "./DemoPhone";

/** A film that plays over the page, so nobody loses their place. */
export type DemoFilm = { src: string; poster?: string; alt: string };

/** What each view shows on the phone: the decision, the pulse, the calendar, the figures, the journal. */
const views = [
  [CircleCheck, DECISION],
  [Activity, PULSE],
  [CalendarCheck, CALENDAR],
  [ChartNoAxesColumn, FIGURES],
  [BookOpen, JOURNAL],
] as const;

/**
 * The landing page's five views (`t.slides`): decisions, heartbeat, calendar, figures, journal. Headline, text, phone and film change
 * together, by the tabs, the arrows, the arrow keys or a swipe. The phone stays usable: an answer given on it leads on to
 * the journal, where it now stands.
 */
export function DemoSlides({ t, films, watch, stores }: { t: HomeTexts["demo"]; stores: ReactNode; films: (DemoFilm | null)[]; watch: string }) {
  const [at, setAt] = useState(0);
  const [screen, setScreen] = useState(views[0][1] as number);
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [film, setFilm] = useState<DemoFilm | null>(null);
  const cinema = useRef<HTMLDialogElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const touch = useRef<[number, number] | null>(null);

  function go(to: number) {
    const next = (to + views.length) % views.length;
    setAt(next);
    setScreen(views[next][1]);
  }
  /** The phone's own buttons: a screen that has a view brings its view along. */
  function show(next: number) {
    const view = views.findIndex(([, s]) => s === next);
    if (view < 0) setScreen(next);
    else go(view);
  }
  function keys(e: KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    go(at + step);
    tabs.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[(at + step + views.length) % views.length]?.focus();
  }
  function swiped(e: TouchEvent) {
    const from = touch.current;
    touch.current = null;
    if (!from) return;
    const x = e.changedTouches[0].clientX - from[0];
    const y = e.changedTouches[0].clientY - from[1];
    // Only a clear sideways move turns the view; scrolling the page never does.
    if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(y) * 1.6) go(at + (x < 0 ? 1 : -1));
  }
  function play(next: DemoFilm) {
    setFilm(next);
    cinema.current?.showModal();
  }

  return (
    <section className="demo slides" id="demo">
      <div
        className="wrap"
        onTouchStart={(e) => {
          touch.current = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null;
        }}
        onTouchEnd={swiped}
      >
        <div className="slides-head">
          <p className="eyebrow">
            <i />
            {t.slidesTitle}
          </p>
          <div className="switch">
            <button type="button" className="turn" onClick={() => go(at - 1)} aria-label={t.previous}>
              <ChevronLeft size={20} aria-hidden />
            </button>
            <div role="tablist" aria-label={t.slidesTitle} ref={tabs} onKeyDown={keys}>
              {views.map(([Icon], i) => (
                <button key={i} type="button" role="tab" id={`view-${i}`} aria-controls={`view-text-${i}`} aria-selected={at === i} tabIndex={at === i ? 0 : -1} onClick={() => go(i)}>
                  <Icon size={17} aria-hidden />
                  {t.slides[i].tab}
                </button>
              ))}
            </div>
            <button type="button" className="turn" onClick={() => go(at + 1)} aria-label={t.next}>
              <ChevronRight size={20} aria-hidden />
            </button>
          </div>
        </div>
        <div className="split">
          {/* All of them lie on top of each other, so the section keeps its height when the view changes. */}
          <div className="explain">
            {t.slides.map((s, i) => {
              const own = films[i];
              return (
                <div key={s.tab} className="view" role="tabpanel" id={`view-text-${i}`} aria-labelledby={`view-${i}`} data-on={at === i} inert={at !== i}>
                  <p className="ask">{s.ask}</p>
                  <h2>
                    {s.title[0]} <br />
                    {s.title[1]}
                    <span>.</span>
                  </h2>
                  <p className="lead">{s.text}</p>
                  <p className="try">
                    <Pointer size={17} aria-hidden />
                    {s.try}
                  </p>
                  {own && (
                    <button type="button" className="watch" onClick={() => play(own)} aria-label={`${watch}: ${s.title.join(" ")}`}>
                      <span>
                        {/* eslint-disable-next-line @next/next/no-img-element -- the film's own first picture, already small */}
                        {own.poster && <img src={own.poster} alt="" width={96} height={96} loading="lazy" />}
                        <Play size={20} fill="currentColor" aria-hidden />
                      </span>
                      <span>
                        <b>{s.film}</b>
                        {watch}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <DemoPhone
            t={t}
            screen={screen}
            show={show}
            answer={answer}
            decide={(approved) => {
              setAnswer(approved);
              show(JOURNAL);
            }}
            reset={() => setAnswer(null)}
            stores={stores}
          />
        </div>
      </div>
      <dialog ref={cinema} className="film-window" aria-label={film?.alt} onClose={() => setFilm(null)} onClick={(e) => e.target === e.currentTarget && cinema.current?.close()}>
        {film && <video src={film.src} poster={film.poster} autoPlay controls playsInline aria-label={film.alt} />}
        <button type="button" onClick={() => cinema.current?.close()} aria-label={t.close}>
          <X size={20} aria-hidden />
        </button>
      </dialog>
    </section>
  );
}
