"use client";

import { useState } from "react";
import { saveSchedule } from "@/app/(app)/actions";
import type { Dict } from "@/i18n/en";
import type { Recurrence } from "@/core/schedule";
import { ActionForm } from "./ActionForm";
import { RecurrenceFields } from "./RecurrenceFields";
import { VoiceField, type VoiceTexts } from "./Voice";

type Props = { t: Omit<Dict["schedule"], "rule" | "more" | "bundle" | "sync" | "dueHint" | "cal">; voice: VoiceTexts; weekdays: string[]; months: string[]; save: string; saved: string; skills: { key: string; name: string }[]; roles: { key: string; name: string }[]; /** The company's accounts, to name the ones the work is done with. */ accounts: { key: string; name: string }[]; initial?: Recurrence; entry?: { id: string; title: string; instructions: string; agent: string; roleKey: string | null; skillKey: string | null; accountKeys?: string[] }; /** An entry that belongs to a skill: only when it runs can be changed here. */ locked?: boolean };

export function ScheduleForm({ t, voice, weekdays, months, save, saved, skills, roles, accounts, initial, entry, locked }: Props) {
  const [round, setRound] = useState(0); // a new round resets the recurrence inputs after a successful save
  const label = "flex flex-col gap-1 text-sm";

  return (
    <ActionForm
      action={async (form) => {
        const result = await saveSchedule(form);
        if (!result) setRound((n) => n + 1);
        return result;
      }}
      success={saved}
      reset={!entry}
      className="flex flex-col gap-4"
    >
      {entry && <input type="hidden" name="id" value={entry.id} />}
      {locked && entry && <input type="hidden" name="title" value={entry.title} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>{t.fTitle}<input name="title" required maxLength={200} defaultValue={entry?.title} placeholder={t.fTitlePh} disabled={locked} className="field disabled:opacity-60" /></label>
        {roles.length > 0 ? (
          <label className={label}>
            {t.fRole}
            <select name="role" defaultValue={entry?.roleKey ?? ""} disabled={locked} className="field disabled:opacity-60"><option value="">{t.none}</option>{roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select>
          </label>
        ) : (
          <label className={label}>{t.fAgent}<input name="agent" maxLength={80} defaultValue={entry?.agent} placeholder={t.fAgentPh} disabled={locked} className="field disabled:opacity-60" /></label>
        )}
      </div>
      {skills.length > 0 && (
        <label className={label}>
          {t.fSkill}
          <select name="skill" defaultValue={entry?.skillKey ?? ""} disabled={locked} className="field disabled:opacity-60"><option value="">{t.none}</option>{skills.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}</select>
        </label>
      )}
      {accounts.length > 0 && (
        <fieldset className="text-sm">
          <input type="hidden" name="accounts_shown" value="1" />
          <legend className="mb-1.5">{t.fAccounts}</legend>
          <div className="flex flex-wrap gap-1.5">
            {accounts.map((a) => (
              <label key={a.key} className="cursor-pointer">
                <input type="checkbox" name="account" value={a.key} defaultChecked={entry?.accountKeys?.includes(a.key)} className="peer sr-only" />
                <span className="block rounded-md border border-line px-2 py-1 text-xs text-mute peer-checked:border-ink peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-accent">{a.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {!locked && <label className={label}>{t.fInstructions}<VoiceField t={voice} multiline name="instructions" rows={entry ? 4 : 2} defaultValue={entry?.instructions} /></label>}

      <div className="flex flex-wrap items-end gap-4">
        <RecurrenceFields key={round} t={t} weekdays={weekdays} months={months} initial={initial} />
        <button className="btn-primary ml-auto">{save}</button>
      </div>
    </ActionForm>
  );
}
