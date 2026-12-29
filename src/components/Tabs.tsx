"use client";

import { useState } from "react";

/**
 * One choice, then what belongs to it. For pages that begin with what the person has in their head ("which
 * do you use?", "how do you want it?") instead of showing every way at once. `small` for a choice inside a step.
 */
export function Tabs({ tabs, panels, small = false }: { tabs: { label: string; hint?: string }[]; panels: React.ReactNode[]; small?: boolean }) {
  const [at, setAt] = useState(0);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2" role="tablist">
        {tabs.map((tab, i) => (
          <button key={tab.label} type="button" role="tab" aria-selected={i === at} onClick={() => setAt(i)} className={`cursor-pointer rounded-full border ${small ? "px-3 py-1 text-xs" : "px-4 py-1.5"} ${i === at ? "border-ink bg-ink text-bg" : "border-line text-mute hover:text-ink"}`}>
            {tab.label}
          </button>
        ))}
      </div>
      {tabs[at].hint && <p className="text-mute">{tabs[at].hint}</p>}
      <div role="tabpanel">{panels[at]}</div>
    </div>
  );
}
