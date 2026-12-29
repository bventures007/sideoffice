"use client";

import { useState } from "react";
import type { Recurrence } from "@/core/schedule";
import type { Dict } from "@/i18n/en";

export type RecurrenceTexts = Pick<Dict["schedule"], "fFreq" | "freq" | "fTime" | "fWeekdays" | "fDay" | "lastDay" | "quarterStart" | "quarterEnd" | "fMonth" | "fDate" | "rec">;

/**
 * The inputs for "how often and when". Their names are read by `recurrenceFromForm` on the server. What a
 * calendar offers beyond the usual (every other week, from a day on, until a day, a number of times, days left
 * out) waits behind one click, so the common case stays four fields. Without `time` the series is all day.
 */
export function RecurrenceFields({ t, weekdays, months, initial, noTime, noOnce }: { t: RecurrenceTexts; weekdays: string[]; months: string[]; initial?: Recurrence; /** A calendar entry carries its own day and time. */ noTime?: boolean; /** Where "once" is the absence of a rule. */ noOnce?: boolean }) {
  const [freq, setFreq] = useState<string>(initial?.freq ?? (noOnce ? "weekly" : "daily"));
  const [by, setBy] = useState<"day" | "weekday">(initial?.nth !== undefined ? "weekday" : "day");
  const [ends, setEnds] = useState<"never" | "until" | "count">(initial?.until ? "until" : initial?.count ? "count" : "never");
  const label = "flex flex-col gap-1 text-sm";
  const day = initial?.day === undefined ? "1" : String(initial.day);
  const advanced = !!(initial && ((initial.interval ?? 1) > 1 || initial.start || initial.until || initial.count || initial.except?.length || initial.everyHours || initial.alsoAt?.length));
  const freqs = Object.entries(t.freq).filter(([k]) => !(noOnce && k === "once"));
  return (
    <>
      <label className={label}>
        {t.fFreq}
        <select name="freq" value={freq} onChange={(e) => setFreq(e.target.value)} className="field">
          {freqs.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      {freq === "weekly" && (
        <fieldset className="text-sm">
          <legend className="mb-1">{t.fWeekdays}</legend>
          <div className="flex flex-wrap gap-1">
            {weekdays.map((d, i) => (
              <label key={d} className="cursor-pointer">
                <input type="checkbox" name="weekday" value={i + 1} defaultChecked={initial?.weekdays ? initial.weekdays.includes(i + 1) : i === 0} className="peer sr-only" />
                <span className="block rounded-md border border-line px-2 py-1.5 text-mute peer-checked:border-ink peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-accent">{d}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {freq === "yearly" && (
        <label className={label}>
          {t.fMonth}
          <select name="month" defaultValue={initial?.month ?? 1} className="field">{months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
        </label>
      )}
      {(freq === "monthly" || freq === "yearly") && (
        <label className={label}>
          {t.rec.by}
          <select name="by" value={by} onChange={(e) => setBy(e.target.value as "day" | "weekday")} className="field">
            <option value="day">{t.rec.byDay}</option>
            <option value="weekday">{t.rec.byWeekday}</option>
          </select>
        </label>
      )}
      {(freq === "monthly" || freq === "yearly") && by === "day" && (
        <label className={label}>
          {t.fDay}
          <select name="day" defaultValue={day} className="field">
            {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            <option value="last">{t.lastDay}</option>
          </select>
        </label>
      )}
      {(freq === "monthly" || freq === "yearly") && by === "weekday" && (
        <>
          <label className={label}>
            <span aria-hidden>&nbsp;</span>
            <select name="nth" defaultValue={initial?.nth === undefined ? "1" : String(initial.nth)} aria-label={t.rec.by} className="field">
              {Object.entries(t.rec.nth).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className={label}>
            {t.rec.weekday}
            <select name="nthWeekday" defaultValue={initial?.weekdays?.[0] ?? 1} className="field">{weekdays.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</select>
          </label>
        </>
      )}
      {freq === "quarterly" && (
        <label className={label}>
          {t.fDay}
          <select name="qday" defaultValue={initial?.day === "last" ? "last" : "1"} className="field">
            <option value="1">{t.quarterStart}</option>
            <option value="last">{t.quarterEnd}</option>
          </select>
        </label>
      )}
      {freq === "once" && <label className={label}>{t.fDate}<input type="date" name="date" required defaultValue={initial?.date} className="field" /></label>}
      {!noTime && <label className={label}>{t.fTime}<input type="time" name="time" required defaultValue={initial?.time ?? "07:00"} className="field" /></label>}
      {freq !== "once" && (
        <details open={advanced} className="w-full text-sm">
          <summary className="cursor-pointer text-mute hover:text-ink">{t.rec.more}</summary>
          <div className="mt-3 flex flex-wrap items-end gap-4">
            <label className={label}>
              {t.rec.every}
              <span className="flex items-center gap-2">
                <input type="number" name="interval" min={1} max={99} defaultValue={initial?.interval ?? 1} className="field w-20" />
                <span className="text-mute">{t.rec.unit[freq]}</span>
              </span>
            </label>
            {!noTime && (freq === "daily" || freq === "weekly") && (
              <label className={`${label} w-full`}>
                {t.rec.hours}
                <span className="flex items-center gap-2">
                  <input type="number" name="everyHours" min={0} max={12} defaultValue={initial?.everyHours ?? ""} placeholder="–" className="field w-20" />
                  <span className="text-mute">{t.rec.hoursUnit}</span>
                  <input type="time" name="untilTime" defaultValue={initial?.untilTime ?? "18:00"} className="field" />
                </span>
              </label>
            )}
            {!noTime && (freq === "daily" || freq === "weekly") && (
              <label className={`${label} w-full`}>
                {t.rec.alsoAt}
                <input name="alsoAt" defaultValue={initial?.alsoAt?.join(", ") ?? ""} placeholder="14:00, 19:00" className="field" />
              </label>
            )}
            {!noTime && <label className={label}>{t.rec.start}<input type="date" name="start" defaultValue={initial?.start} className="field" /></label>}
            <label className={label}>
              {t.rec.ends}
              <select name="ends" value={ends} onChange={(e) => setEnds(e.target.value as typeof ends)} className="field">
                {Object.entries(t.rec.endsKind).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            {ends === "until" && <label className={label}>{t.rec.until}<input type="date" name="until" required defaultValue={initial?.until} className="field" /></label>}
            {ends === "count" && <label className={label}>{t.rec.count}<input type="number" name="count" min={1} max={1000} required defaultValue={initial?.count ?? 4} className="field w-24" /></label>}
            <label className={`${label} w-full`}>{t.rec.except}<input name="except" defaultValue={initial?.except?.join(", ")} placeholder="2026-12-24, 2026-12-31" className="field" /></label>
          </div>
        </details>
      )}
    </>
  );
}
