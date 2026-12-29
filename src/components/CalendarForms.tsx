"use client";

import { useState } from "react";
import { changeCalendarEntry, saveCalendar, saveCalendarEntry } from "@/app/(app)/actions";
import type { EntryData } from "@/core/calendar";
import type { Recurrence } from "@/core/schedule";
import { ActionForm } from "./ActionForm";
import { CAL_TONES } from "./calendar-tones";
import { RecurrenceFields, type RecurrenceTexts } from "./RecurrenceFields";
import { VoiceField, type VoiceTexts } from "./Voice";

/** The calendar texts a client component may get: plain strings only. */
export type CalTexts = {
  fName: string; fNamePh: string; fDescription: string; fTone: string; fProject: string; wholeCompany: string; fShows: string; fContract: string; nothing: string;
  fDateField: string; fEndField: string; fWhereField: string; fWhereValue: string; keptShows: string; noneForDate: string;
  fCalendar: string; fTitle: string; fTitlePh: string; fDate: string; fAllDay: string; fTime: string; fEndDate: string; fEndTime: string; fPlace: string; fNote: string; fRepeats: string;
  scope: string; scopes: Record<string, string>;
  skip: string; end: string; removeEntry: string; removeSeries: string; remove: string; removeHint: string;
};
export type CalendarChoice = { key: string; name: string; tone: number };
export type ContractChoice = { name: string; title: string; fields: { name: string; label: string }[] };
export type CalendarInitial = { key: string; name: string; description: string; tone: number; projectId: string | null; shows: { contract: string; date: string; end?: string; where?: Record<string, string | number | boolean> }[] };

const label = "flex flex-col gap-1 text-sm";

/** A calendar of one's own: name, colour, for whom, and at most one kind of objects it shows by their date. */
export function CalendarForm({ t, save, saved, projects, contracts, initial }: { t: CalTexts; save: string; saved: string; projects: { id: string; title: string }[]; contracts: ContractChoice[]; initial?: CalendarInitial }) {
  const first = initial?.shows[0];
  const [contract, setContract] = useState(first?.contract ?? "");
  const fields = contracts.find((c) => c.name === contract)?.fields ?? [];
  const where = first?.where ? Object.entries(first.where)[0] : undefined;
  const kept = (initial?.shows.length ?? 0) > 1;
  return (
    <ActionForm action={saveCalendar} success={saved} reset={!initial} className="flex flex-col gap-4">
      {initial && <input type="hidden" name="key" value={initial.key} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>{t.fName}<input name="name" required maxLength={80} defaultValue={initial?.name} placeholder={t.fNamePh} className="field" /></label>
        <label className={label}>
          {t.fProject}
          <select name="project" defaultValue={initial?.projectId ?? ""} className="field"><option value="">{t.wholeCompany}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
        </label>
      </div>
      <label className={label}>{t.fDescription}<input name="description" maxLength={1000} defaultValue={initial?.description} className="field" /></label>
      <fieldset className="text-sm">
        <legend className="mb-1">{t.fTone}</legend>
        <div className="flex gap-2">
          {CAL_TONES.map((tone, i) => (
            <label key={tone} className="cursor-pointer">
              <input type="radio" name="tone" value={i + 1} defaultChecked={(initial?.tone ?? 0) === i + 1} className="peer sr-only" />
              <span aria-label={`${t.fTone} ${i + 1}`} className={`block h-6 w-6 rounded-full ${tone} ring-offset-2 ring-offset-panel peer-checked:ring-2 peer-checked:ring-ink peer-focus-visible:ring-2 peer-focus-visible:ring-accent`} />
            </label>
          ))}
        </div>
      </fieldset>
      {kept ? (
        <p className="text-sm text-mute"><input type="hidden" name="keepShows" value="1" />{t.keptShows}</p>
      ) : (
        <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3 text-sm">
          <legend className="px-1 text-mute">{t.fShows}</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={label}>
              {t.fContract}
              <select name="contract" value={contract} onChange={(e) => setContract(e.target.value)} className="field"><option value="">{t.nothing}</option>{contracts.map((c) => <option key={c.name} value={c.name}>{c.title}</option>)}</select>
            </label>
            {contract && (
              <>
                <label className={label}>{t.fDateField}<select name="dateField" required defaultValue={first?.contract === contract ? first.date : ""} className="field"><option value="" disabled>–</option>{fields.map((f) => <option key={f.name} value={f.name}>{f.label}</option>)}</select></label>
                <label className={label}>{t.fEndField}<select name="endField" defaultValue={first?.contract === contract ? (first.end ?? "") : ""} className="field"><option value="">–</option>{fields.map((f) => <option key={f.name} value={f.name}>{f.label}</option>)}</select></label>
              </>
            )}
          </div>
          {contract && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={label}>{t.fWhereField}<select name="whereField" defaultValue={first?.contract === contract ? (where?.[0] ?? "") : ""} className="field"><option value="">–</option>{fields.map((f) => <option key={f.name} value={f.name}>{f.label}</option>)}</select></label>
              <label className={label}>{t.fWhereValue}<input name="whereValue" maxLength={120} defaultValue={first?.contract === contract && where ? String(where[1]) : ""} placeholder="instagram" className="field" /></label>
            </div>
          )}
        </fieldset>
      )}
      <div><button className="btn-primary">{save}</button></div>
    </ActionForm>
  );
}

/** What a stored entry means as a rule, for the form's repeat fields. */
function ruleOf(e: EntryData): Recurrence | undefined {
  if (!e.repeat) return undefined;
  return { freq: e.repeat, time: e.time ?? "00:00", weekdays: e.weekdays, day: e.day, month: e.month, nth: e.nth, interval: e.interval, until: e.until, count: e.count, except: e.except };
}
/** What a new entry on a day would most likely repeat as: that weekday, that day of the month, that month. */
function guess(date: string): Recurrence {
  const d = new Date(`${date}T00:00:00Z`);
  return { freq: "weekly", time: "00:00", weekdays: [d.getUTCDay() || 7], day: d.getUTCDate(), month: d.getUTCMonth() + 1 };
}

/** A date in a calendar: what, which day (and time, or all day), how long, and whether it repeats. */
export function EntryForm({ t, rec, voice, weekdays, months, save, saved, calendars, at, entry }: { t: CalTexts; rec: RecurrenceTexts; voice: VoiceTexts; weekdays: string[]; months: string[]; save: string; saved: string; calendars: CalendarChoice[]; at?: { date: string; time: string; calendar?: string }; /** One day of an entry that exists, as it was opened in the calendar. */ entry?: { key: string; data: EntryData; day?: string; series?: boolean } }) {
  const e = entry?.data;
  // The form shows the day that was opened; for a series the server works out what that means for its other days.
  const shownDay = entry?.day ?? e?.date;
  const span = e?.endDate && e.endDate > e.date ? Math.round((Date.parse(e.endDate) - Date.parse(e.date)) / 86400000) : 0;
  const shownEnd = e?.endDate && shownDay ? new Date(Date.parse(shownDay) + span * 86400000).toISOString().slice(0, 10) : undefined;
  const [allDay, setAllDay] = useState(e ? !e.time : !at?.time);
  const [repeats, setRepeats] = useState(!!e?.repeat);
  const [date, setDate] = useState(shownDay ?? at?.date ?? new Date().toISOString().slice(0, 10));
  const [scope, setScope] = useState<"one" | "following" | "all">("one");
  if (!calendars.length) return <p className="text-sm text-mute">{t.noneForDate}</p>;
  return (
    <ActionForm action={saveCalendarEntry} success={saved} reset={!entry} className="flex flex-col gap-4">
      {entry && <input type="hidden" name="key" value={entry.key} />}
      {entry?.day && <input type="hidden" name="day" value={entry.day} />}
      {e?.project && <input type="hidden" name="project" value={e.project} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>{t.fTitle}<input name="title" required maxLength={200} defaultValue={e?.title} placeholder={t.fTitlePh} className="field" /></label>
        {entry ? (
          <input type="hidden" name="calendar" value={e!.calendar} />
        ) : (
          <label className={label}>
            {t.fCalendar}
            <select name="calendar" defaultValue={at?.calendar ?? calendars[0].key} className="field">{calendars.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</select>
          </label>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <label className={label}>{t.fDate}<input type="date" name="date" required value={date} onChange={(x) => setDate(x.target.value)} className="field" /></label>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="allDay" checked={allDay} onChange={(x) => setAllDay(x.target.checked)} />{t.fAllDay}</label>
        {!allDay && <label className={label}>{t.fTime}<input type="time" name="time" required defaultValue={e?.time ?? at?.time ?? "09:00"} className="field" /></label>}
        <label className={label}>{t.fEndDate}<input type="date" name="endDate" min={date} defaultValue={shownEnd} className="field" /></label>
        {!allDay && <label className={label}>{t.fEndTime}<input type="time" name="endTime" defaultValue={e?.endTime} className="field" /></label>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>{t.fPlace}<input name="place" maxLength={200} defaultValue={e?.place} className="field" /></label>
        <label className={label}>{t.fNote}<VoiceField t={voice} name="note" defaultValue={e?.note} /></label>
      </div>
      {entry?.series && (
        <fieldset className="text-sm">
          <legend className="mb-1">{t.scope}</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {(["one", "following", "all"] as const).map((k) => (
              <label key={k} className="flex items-center gap-2"><input type="radio" name="scope" value={k} checked={scope === k} onChange={() => setScope(k)} />{t.scopes[k]}</label>
            ))}
          </div>
        </fieldset>
      )}
      {!(entry?.series && scope === "one") && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="repeats" checked={repeats} onChange={(x) => setRepeats(x.target.checked)} />{t.fRepeats}</label>}
      {repeats && !(entry?.series && scope === "one") && (
        <div className="flex flex-wrap items-end gap-4">
          <RecurrenceFields key={date} t={rec} weekdays={weekdays} months={months} initial={e ? ruleOf(e) : guess(date)} noTime noOnce />
        </div>
      )}
      <div><button className="btn-primary">{save}</button></div>
    </ActionForm>
  );
}

/** What can be done to one day of an entry: leave it out, end the series there, or take the entry away. */
export function EntryActions({ t, entryKey, day, series }: { t: CalTexts; entryKey: string; day: string; series: boolean }) {
  const button = (what: "skip" | "end" | "remove", text: string) => (
    <ActionForm action={changeCalendarEntry}>
      <input type="hidden" name="key" value={entryKey} />
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="what" value={what} />
      <button className={`cursor-pointer underline underline-offset-4 ${what === "remove" ? "hover:text-danger" : "hover:text-ink"}`}>{text}</button>
    </ActionForm>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-mute">
      {series && button("skip", t.skip)}
      {series && button("end", t.end)}
      {button("remove", series ? t.removeSeries : t.removeEntry)}
    </div>
  );
}
