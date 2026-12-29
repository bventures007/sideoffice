"use client";

import { useEffect, useState } from "react";
import { Check, Play, RotateCcw } from "lucide-react";

/** A run's steps played back one by one, like a replay; before it is played all steps stand, so nothing is hidden. */
export function Replay({ steps, t }: { steps: { id: number; time: string; summary: string }[]; t: { play: string; again: string } }) {
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (shown === null || shown >= steps.length) return;
    const timer = setTimeout(() => setShown((n) => (n ?? 0) + 1), 700);
    return () => clearTimeout(timer);
  }, [shown, steps.length]);
  const playing = shown !== null && shown < steps.length;
  const visible = shown === null ? steps : steps.slice(0, shown);
  return (
    <div>
      {steps.length > 1 && (
        <div className="mb-3 flex items-center gap-3">
          <button type="button" onClick={() => setShown(0)} disabled={playing} aria-label={shown === null ? t.play : t.again} className="grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-accent text-on-accent disabled:opacity-60">
            {shown === null ? <Play size={14} aria-hidden /> : <RotateCcw size={14} aria-hidden />}
          </button>
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-line">
            <div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${shown === null ? 0 : (Math.min(shown, steps.length) / steps.length) * 100}%` }} />
          </div>
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {visible.map((st, i) => (
          <li key={st.id} className="flex gap-3 text-sm">
            <span className="w-11 shrink-0 text-xs tabular-nums text-mute">{st.time}</span>
            <Check size={14} aria-hidden className={`mt-0.5 shrink-0 ${playing && i === visible.length - 1 ? "text-accent" : "text-mute"}`} />
            <span>{st.summary}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
