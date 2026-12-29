"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { HomeTexts } from "@/i18n/home-en";
import { DECISION, DemoPhone, PULSE, screens } from "./DemoPhone";

/** The feature list and phone share a selection. Decisions stay in this example journal. */
export function StoryDemo({ t, stores }: { t: HomeTexts["demo"]; stores: ReactNode }) {
  const [screen, show] = useState(DECISION);
  const [answer, setAnswer] = useState<boolean | null>(null);
  const phone = useRef<HTMLDivElement>(null);
  function decide(approved: boolean) {
    setAnswer(approved);
    show(PULSE);
  }
  function select(index: number) {
    show(index);
    if (window.matchMedia("(max-width:740px)").matches) phone.current?.scrollIntoView({ block: "center" });
  }
  return (
    <section className="demo" id="demo">
      <div className="wrap split">
        <div className="explain">
          <p className="eyebrow">
            <i />
            {t.eyebrow}
          </p>
          <h2>
            {t.title[0]} <br />
            {t.title[1]}
            <span>.</span>
          </h2>
          <p className="lead">{t.lead}</p>
          <div className="features">
            {screens.map((Icon, i) => (
              <button key={i} aria-pressed={screen === i} onClick={() => select(i)}>
                <Icon size={21} aria-hidden />
                <span>
                  {t.features[i].name}
                  <small>{t.features[i].detail}</small>
                </span>
                <ChevronRight size={18} aria-hidden />
              </button>
            ))}
          </div>
        </div>
        <DemoPhone t={t} screen={screen} show={show} answer={answer} decide={decide} reset={() => setAnswer(null)} ref={phone} stores={stores} />
      </div>
    </section>
  );
}
