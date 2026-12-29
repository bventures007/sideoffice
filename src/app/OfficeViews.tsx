"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { CalendarCheck, Mail, MousePointerClick, Network, Sparkles, UserRound } from "lucide-react";
import { ArrivalLink } from "@/components/ArrivalLink";
import type { HomeTexts } from "@/i18n/home-en";
import { FRAME_SANDBOX, frameDocument, officeApp, SIZES, type Size, type ViewKey } from "./office-app";

const icons = [Sparkles, CalendarCheck, Mail, Network, UserRound];

/**
 * The web app on the landing page (`home.desktop`): five of its pages in one browser window, each under the worry it answers.
 * The pictures show the example company, never a real one, in the look the page has (light or dark); `scripts/office-record.mjs` takes them anew when the app changes.
 * A click into the window wakes it: the recorded pages behind the pictures (`office-app.ts`) take their place, and that first click
 * already counts. Until then nothing of them is loaded, and the page scrolls past the window as past a picture.
 */
export function OfficeViews({ t, locale, join, action }: { t: HomeTexts["desktop"]; locale: string; join: string; action: string }) {
  const [at, setAt] = useState(0);
  const [size, setSize] = useState<Size | null>(null); // set once the pointer comes near: the frame is there, unseen
  const [state, setState] = useState<"picture" | "waking" | "live">("picture");
  const [note, setNote] = useState(0);
  const [scale, setScale] = useState(1);
  const pages = useRef<HTMLDivElement>(null);
  const app = useRef<ReturnType<typeof officeApp> | null>(null);
  const first = useRef<{ x: number; y: number } | null>(null);
  const current = useRef(0);

  function show(i: number) {
    setAt(i);
    current.current = i;
    void app.current?.view(t.views[i].key as ViewKey).catch(() => {});
  }
  function near() {
    if (!size) setSize(window.matchMedia("(max-width: 740px)").matches ? "small" : "wide");
  }
  function failed() {
    setState("picture");
    setNote((n) => n + 1);
  }
  async function wake() {
    if (!app.current || !first.current) return;
    const { x, y } = first.current;
    try {
      if (!(await app.current.view(t.views[current.current].key as ViewKey))) return failed();
    } catch {
      return failed();
    }
    first.current = null;
    setState("live");
    app.current.clickAt(x, y);
  }
  function enter(e: MouseEvent) {
    near();
    const box = pages.current!.getBoundingClientRect();
    const of = SIZES[size ?? (window.matchMedia("(max-width: 740px)").matches ? "small" : "wide")].width / box.width;
    // From the keyboard there is no place: the window only wakes.
    first.current = e.detail ? { x: (e.clientX - box.left) * of, y: (e.clientY - box.top) * of } : { x: -1, y: -1 };
    setState("waking");
    void wake();
  }
  function loaded(frame: HTMLIFrameElement) {
    if (!size || app.current) return;
    app.current = officeApp(frame, {
      locale,
      size,
      dark: () => { const el = pages.current?.querySelector(".in-dark"); return Boolean(el && getComputedStyle(el).display !== "none"); },
      onPage: (view) => {
        setNote(0);
        const i = t.views.findIndex((v) => v.key === view);
        if (i >= 0) { current.current = i; setAt(i); }
      },
      onNote: () => setNote((n) => n + 1),
    });
    void app.current.view(t.views[current.current].key as ViewKey).catch(() => {});
    void wake();
  }

  useEffect(() => {
    if (!size || !pages.current) return;
    const watch = new ResizeObserver(([e]) => setScale(e.contentRect.width / SIZES[size].width));
    watch.observe(pages.current);
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    const look = () => app.current?.look();
    scheme.addEventListener("change", look);
    return () => { watch.disconnect(); scheme.removeEventListener("change", look); };
  }, [size]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(0), 7000);
    return () => clearTimeout(timer);
  }, [note]);
  const tabs = useRef<HTMLDivElement>(null);

  function keys(e: KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (at + step + t.views.length) % t.views.length;
    show(next);
    tabs.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  }

  return (
    <section className="desktop" id="web">
      <div className="wrap">
        <div className="center">
          <p className="eyebrow">
            <i />
            {t.eyebrow}
          </p>
          <h2>
            {t.title}
            <span>.</span>
          </h2>
          <p className="lead">{t.lead}</p>
        </div>
        <div className="switch">
          <div role="tablist" aria-label={t.title} ref={tabs} onKeyDown={keys}>
            {t.views.map((v, i) => {
              const Icon = icons[i];
              return (
                <button key={v.key} type="button" role="tab" id={`web-${v.key}`} aria-controls={`web-page-${v.key}`} aria-selected={at === i} tabIndex={at === i ? 0 : -1} onClick={() => show(i)}>
                  <Icon size={17} aria-hidden />
                  {v.tab}
                </button>
              );
            })}
          </div>
        </div>
        {/* All of them lie on top of each other, so the section keeps its height when the page changes. */}
        <div className="says">
          {t.views.map((v, i) => (
            <div key={v.key} className="view" data-on={at === i} inert={at !== i}>
              <p className="ask">{v.ask}</p>
              <p>{v.text}</p>
            </div>
          ))}
        </div>
        <div className="browser" data-app={state} onPointerEnter={near} onTouchStart={near} onFocus={near}>
          <div className="browser-bar" aria-hidden>
            <span />
            <span />
            <span />
          </div>
          <div className="browser-pages" ref={pages}>
            {t.views.map((v, i) => (
              <div key={v.key} className="view" role="tabpanel" id={`web-page-${v.key}`} aria-labelledby={`web-${v.key}`} data-on={at === i} inert={at !== i}>
                {/* Light and dark as the page itself; the hidden one is never loaded (lazy). */}
                {(["", "-dark"] as const).map((look) => (
                  <picture key={look} className={look ? "in-dark" : "in-light"}>
                    <source media="(max-width: 740px)" srcSet={`/office/${v.key}-small${look}.${locale}.webp`} width={860} height={1240} />
                    <img src={`/office/${v.key}${look}.${locale}.webp`} alt={v.alt} width={2560} height={1600} loading="lazy" />
                  </picture>
                ))}
              </div>
            ))}
            {size && (
              // No script of the frame's own runs in it; what a click does is answered from this page.
              <iframe
                title={t.window}
                sandbox={FRAME_SANDBOX}
                srcDoc={frameDocument}
                onLoad={(e) => loaded(e.currentTarget)}
                inert={state !== "live"}
                style={{ ...SIZES[size], transform: `scale(${scale})` }}
              />
            )}
            {state !== "live" && (
              <button type="button" className="browser-enter" onClick={enter} aria-label={t.enterLabel} aria-busy={state === "waking"}>
                <span>
                  <MousePointerClick size={17} aria-hidden />
                  {t.enter}
                </span>
              </button>
            )}
          </div>
          <div className="browser-note" role="status" data-on={note > 0}>
            {note > 0 && (
              <p>
                {t.note} <ArrivalLink href={join}>{action}</ArrivalLink>
              </p>
            )}
          </div>
        </div>
        <p className="demo-note">{t.example}</p>
      </div>
    </section>
  );
}
