"use client";

import { useState } from "react";
import { CircleCheck, MessagesSquare } from "lucide-react";
import type { HomeTexts } from "@/i18n/home-en";

// The last peak in each lane aligns with the time on the morning report.
const lanes = [
  [48, 215, 354, 435, 534],
  [35, 146, 317, 394, 575],
  [104, 182, 272, 476, 566],
  [85, 165, 223, 320, 450],
];

function lanePath(peaks: number[]) {
  const segments = peaks.map((x, i) => {
    const height = [14, 21, 12, 19, 26][i];
    return `H${x - 19} q4 -4 8 0 l6 0 2 3 3 -${height} L${x + 4} 41 Q${x + 6} 32 ${x + 9} 32 q5 -3 10 0`;
  });
  return `M0 32 ${segments.join(" ")} H600`;
}

export function NightPulse({ t }: { t: HomeTexts["night"] }) {
  const [selected, setSelected] = useState(0);
  const bot = t.bots[selected];
  return (
    <div className="dashboard">
      <div className="timeline">
        <div className="window-head">
          <b>{t.activity}</b>
          <span>{t.period}</span>
        </div>
        <div className="scale">
          {["18:00", "22:00", "02:00", "06:00", "10:00"].map((hour) => (
            <span key={hour}>{hour}</span>
          ))}
        </div>
        <div className="tracks">
          {t.bots.map(({ name }, i) => (
            <button key={name} data-bot={i} aria-pressed={selected === i} onClick={() => setSelected(i)}>
              <span>
                <i />
                {name}
              </span>
              <svg viewBox="0 0 600 54" preserveAspectRatio="none" aria-hidden>
                <path d={lanePath(lanes[i])} />
                <circle cx={lanes[i][4]} cy="9" r="3.2" />
              </svg>
            </button>
          ))}
        </div>
      </div>
      <div className="report" data-bot={selected} aria-live="polite">
        <div className="report-head">
          <MessagesSquare size={18} aria-hidden />
          <strong>{bot.name}</strong>
          <time>{bot.time}</time>
        </div>
        <h3>{bot.title}</h3>
        <p>{bot.text}</p>
        <div className="result">
          <CircleCheck size={17} aria-hidden />
          <span>{bot.result}</span>
        </div>
      </div>
    </div>
  );
}
