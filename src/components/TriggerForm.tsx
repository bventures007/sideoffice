"use client";

import { useState } from "react";
import { setSkillTrigger } from "@/app/(app)/actions";
import type { Trigger } from "@/core/triggers";
import { ActionForm } from "./ActionForm";
import { RecurrenceFields, type RecurrenceTexts } from "./RecurrenceFields";

type Texts = { kind: Record<string, string>; sources: string; sourcesHint: string; saveTrigger: string; saved: string; recurrence: RecurrenceTexts };

/** Chooses what makes a skill run: the clock, something arriving, or a request. */
export function TriggerForm({ skillKey, initial, weekdays, months, t }: { skillKey: string; initial: Trigger | null; weekdays: string[]; months: string[]; t: Texts }) {
  const [kind, setKind] = useState<string>(initial?.kind ?? "manual");
  return (
    <ActionForm action={setSkillTrigger} success={t.saved} className="flex flex-col gap-4">
      <input type="hidden" name="key" value={skillKey} />
      <div role="radiogroup" className="inline-flex flex-wrap self-start rounded-lg border border-line bg-panel p-1">
        {["schedule", "event", "manual"].map((k) => (
          <label key={k} className="cursor-pointer">
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="peer sr-only" />
            <span className="block rounded-md px-3 py-1.5 text-sm text-mute peer-checked:bg-bg peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-accent">{t.kind[k]}</span>
          </label>
        ))}
      </div>
      {kind === "schedule" && (
        <div className="flex flex-wrap items-end gap-4">
          <RecurrenceFields t={t.recurrence} weekdays={weekdays} months={months} initial={initial?.kind === "schedule" ? initial.recurrence : undefined} />
        </div>
      )}
      {kind === "event" && (
        <label className="flex max-w-md flex-col gap-1 text-sm">
          {t.sources}
          <input name="sources" defaultValue={initial?.kind === "event" ? (initial.sources ?? []).join(", ") : ""} className="field" />
          <span className="text-xs text-mute">{t.sourcesHint}</span>
        </label>
      )}
      <div><button className="btn">{t.saveTrigger}</button></div>
    </ActionForm>
  );
}
