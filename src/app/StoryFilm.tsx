"use client";

import { useRef, useState } from "react";
import { Play } from "lucide-react";
import { ArrivalLink } from "@/components/ArrivalLink";
import type { Story } from "@/core/story";

// Coordinates in the 1080px film. The idle light follows the pulse in frame zero.
function pulsePath(baseline: number, height: number, period: number, phase: number) {
  const bell = (v: number) => Math.exp(-v * v);
  return Array.from({ length: 541 }, (_, i) => {
    const x = 2 * i;
    const u = (x - 540) / period + phase;
    const d = u - Math.round(u);
    const pulse = .11 * bell((d + .286) / .093) - .07 * bell((d + .103) / .036)
      + bell(d / .036) - .45 * bell((d - .077) / .045) + .034 * bell((d - .266) / .1)
      + .009 * Math.sin(x * .021);
    return `${i ? "L" : "M"}${x} ${(baseline - height * pulse).toFixed(1)}`;
  }).join("");
}

const tracks = {
  control: pulsePath(862, 71, 495, 0),
  heartbeat: pulsePath(807, 147, 512, .5),
  decide: "M210 856V795H540V738",
};

function FilmLight({ story }: { story: Story }) {
  return (
    <svg className="st-film-light" aria-hidden="true" viewBox="0 0 1080 1080">
      <g>
        <animateMotion dur={story === "decide" ? "4.5s" : "6s"} path={tracks[story]} repeatCount="indefinite" />
        <animate attributeName="opacity" values="0;1;1;0;0" keyTimes="0;.15;.76;.9;1" dur={story === "decide" ? "4.5s" : "6s"} repeatCount="indefinite" />
        <circle r="20" fill="#6affaf" opacity=".14" />
        <circle r="10" fill="#6affaf" opacity=".34" />
        <circle r="5" fill="#ddffec" />
      </g>
    </svg>
  );
}

/**
 * The poster comes from the decoded first frame. Keep it until playback actually starts.
 */
export function StoryFilm({ story, label, length, src, poster, alt, href, action }: {
  story: Story;
  label: string; length: string; src: string; poster?: string; alt: string; href: string; action: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [endCard, setEndCard] = useState(false);
  const [warm, setWarm] = useState(false);
  const [playing, setPlaying] = useState(false);
  const play = () => {
    setWarm(true);
    video.current?.play().catch(() => {});
  };
  return (
    <div className="st-player" onPointerEnter={() => setWarm(true)}>
      <video ref={video} className="st-video" src={src} poster={poster} controls={playing} playsInline preload={warm ? "auto" : "none"} aria-label={alt}
        onPlaying={() => setPlaying(true)}
        onTimeUpdate={({ currentTarget }) => setEndCard(currentTarget.duration - currentTarget.currentTime <= 2.4)}
        onSeeking={() => setEndCard(false)}
        onEnded={() => setEndCard(true)} />
      {endCard && <ArrivalLink className="st-film-action" href={href} aria-label={action} />}
      {!playing && <FilmLight story={story} />}
      {!playing && <span className="st-film-len" aria-hidden>{length}</span>}
      {!playing && (
        <button type="button" className="st-play" onClick={play} onFocus={() => setWarm(true)} aria-label={`${label}: ${alt}`}>
          <span className="st-play-ring" aria-hidden><Play size={23} fill="currentColor" strokeWidth={1.4} /></span>
        </button>
      )}
    </div>
  );
}
