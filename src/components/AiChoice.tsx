"use client";

import { useState } from "react";
import type { ActionResult } from "@/app/(app)/actions";
import { ActionForm } from "@/components/ActionForm";

export type AiOption = {
  value: string;
  title: string;
  lines: string[];
  /** What is set now. */
  current: boolean;
  /** One of the rarer ways, offered small below the cards. */
  more?: boolean;
  /** What saving this choice does; none when there is nothing to save here (an AI is connected in its own app). */
  action?: (form: FormData) => Promise<ActionResult>;
  /** The settings of this choice, with the hidden fields its action needs. */
  panel: React.ReactNode;
};

/**
 * Which AI works for a member, as one choice: tap a card, its settings open below, and one button saves it.
 * Only the chosen panel is rendered, so the required fields of the others never stand in the way.
 */
export function AiChoice({ options, extra, t }: { options: AiOption[]; extra?: React.ReactNode; t: { current: string; more: string; save: string; saved: string } }) {
  const [chosen, setChosen] = useState(options.find((o) => o.current)?.value ?? options[0]?.value);
  const option = options.find((o) => o.value === chosen);
  const main = options.filter((o) => !o.more);
  const rest = options.filter((o) => o.more);
  const badge = <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] text-bg">{t.current}</span>;
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
        {main.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === chosen} onClick={() => setChosen(o.value)} className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-left text-sm ${o.value === chosen ? "border-ink ring-1 ring-ink" : "border-line hover:border-mute"}`}>
            <span className="flex items-center justify-between gap-2"><span className="font-medium">{o.title}</span>{o.current && badge}</span>
            {o.lines.map((line, n) => <span key={n} className={`text-xs ${n === o.lines.length - 1 ? "" : "text-mute"}`}>{line}</span>)}
          </button>
        ))}
      </div>
      {extra}
      {rest.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-mute">
          {t.more}
          {rest.map((o) => (
            <button key={o.value} type="button" role="radio" aria-checked={o.value === chosen} onClick={() => setChosen(o.value)} className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 ${o.value === chosen ? "border-ink text-ink" : "border-line hover:border-mute hover:text-ink"}`}>
              {o.title}{o.current && badge}
            </button>
          ))}
        </p>
      )}
      {option && (
        option.action ? (
          <ActionForm key={option.value} action={option.action} success={t.saved} className="flex flex-col gap-3 border-t border-line pt-4">
            {option.panel}
            <div className="sticky bottom-0 -mx-5 -mb-5 border-t border-line bg-panel px-5 py-3">
              <button className="btn-primary">{t.save}</button>
            </div>
          </ActionForm>
        ) : (
          <div key={option.value} className="flex flex-col gap-2 border-t border-line pt-4 text-sm">{option.panel}</div>
        )
      )}
    </div>
  );
}
