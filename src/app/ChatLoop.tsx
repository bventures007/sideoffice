"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import type { HomeTexts } from "@/i18n/home-en";

/** When each title gives way to the next, in seconds of the film; after the last one the first stands again. */
const TURNS = [4.3, 9, 12.85, 17.5, 19.65];
/** Where the headline has the film beside it, it is square; stacked below, it is taller. Same width as in story-site.css. */
const WIDE = "(min-width: 931px)";

/** Whether the frame shown lets the page through: a browser that ignores the alpha channel paints the corner black. */
function clear(video: HTMLVideoElement) {
  const pen = document.createElement("canvas").getContext("2d");
  if (!pen) return false;
  pen.drawImage(video, 0, 0, 2, 2, 0, 0, 2, 2);
  return pen.getImageData(0, 0, 1, 1).data[3] < 16;
}

/**
 * The 21-second loop keeps the chat in front while the day plan gives way to metrics and a suggested next step.
 * The film is transparent (`public/films/chat-<desktop|mobile>.<locale>`: HEVC in `.mov` for Apple,
 * VP9 in `.webm` for the rest). The page renders the titles above the transparent artwork to match light and
 * dark. The still picture stands until a version really plays transparent, and stays if none does. The loop runs while it
 * is in view, and can be stopped; for someone who asked for less motion it waits until they start it.
 */
export function ChatLoop({ t, locale }: { t: HomeTexts["loop"]; locale: string }) {
  const film = useRef<HTMLVideoElement>(null);
  const stopped = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [title, setTitle] = useState(0);

  useEffect(() => {
    const video = film.current;
    if (!video) return;
    const wide = matchMedia(WIDE);
    let queue: string[] = [];
    let seen = false;

    function next() {
      setReady(false);
      const type = queue.shift();
      if (!type) return video!.removeAttribute("src");
      video!.src = `/films/chat-${wide.matches ? "desktop" : "mobile"}.${locale}.${type}`;
      if (seen && !stopped.current) video!.play().catch(() => {});
    }
    function choose() {
      queue = navigator.vendor.startsWith("Apple") ? ["mov", "webm"] : ["webm", "mov"];
      next();
    }
    let checked = "";
    function check() {
      if (!video!.currentTime || checked === video!.src) return;
      checked = video!.src;
      if (clear(video!)) setReady(true);
      else next();
    }

    stopped.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const view = new IntersectionObserver(
      (entries) => {
        seen = entries[entries.length - 1].isIntersecting;
        if (!seen) video.pause();
        else if (!stopped.current) video.play().catch(() => {});
      },
      { threshold: 0.35 },
    );
    video.addEventListener("error", next);
    video.addEventListener("timeupdate", check);
    wide.addEventListener("change", choose);
    choose();
    view.observe(video);
    return () => {
      view.disconnect();
      video.removeEventListener("error", next);
      video.removeEventListener("timeupdate", check);
      wide.removeEventListener("change", choose);
    };
  }, [locale]);

  function toggle() {
    const video = film.current;
    if (!video) return;
    stopped.current = !video.paused;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }

  return (
    <div className="loop" data-playing={playing}>
      <div className="loop-titles" aria-hidden>
        {t.titles.map((text, i) => (
          <p key={text} data-on={title === i}>
            {text}
            <span>.</span>
          </p>
        ))}
      </div>
      <div className="loop-film" data-ready={ready}>
        <picture>
          <source media={WIDE} srcSet={`/films/chat-desktop.${locale}.webp`} />
          <img src={`/films/chat-mobile.${locale}.webp`} alt={t.alt} />
        </picture>
        <video
          ref={film}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => {
            const at = e.currentTarget.currentTime;
            setTitle(TURNS.filter((turn) => at >= turn).length % TURNS.length);
          }}
        />
        <button type="button" onClick={toggle} aria-label={playing ? t.pause : t.play}>
          {playing ? <Pause size={14} fill="currentColor" aria-hidden /> : <Play size={14} fill="currentColor" aria-hidden />}
        </button>
      </div>
    </div>
  );
}
