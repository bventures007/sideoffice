import type { Recurrence } from "@/core/schedule";
import type { Trigger } from "@/core/triggers";
import type { Dict } from "@/i18n";
import { intlLocale, type Locale } from "@/i18n/locales";

/** Weekday and month names for a locale, Monday first. */
export function calendarNames(locale: Locale) {
  const il = intlLocale(locale);
  const day = new Intl.DateTimeFormat(il, { weekday: "short", timeZone: "UTC" });
  const long = new Intl.DateTimeFormat(il, { weekday: "long", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(il, { month: "long", timeZone: "UTC" });
  return {
    weekdays: Array.from({ length: 7 }, (_, i) => day.format(new Date(Date.UTC(2024, 0, 1 + i)))), // 2024-01-01 is a Monday
    longWeekdays: Array.from({ length: 7 }, (_, i) => long.format(new Date(Date.UTC(2024, 0, 1 + i)))),
    months: Array.from({ length: 12 }, (_, i) => month.format(new Date(Date.UTC(2024, i, 1)))),
  };
}

/** A recurrence in words: "Every day at 08:00", "Mon, Fri at 09:00 · every 2 weeks · until 31 Mar 2027". */
export function describeRecurrence(r: Recurrence, t: Dict, locale: Locale) {
  const x = t.schedule;
  const { weekdays, longWeekdays, months } = calendarNames(locale);
  const day = (iso: string) => new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const nth = r.nth !== undefined ? x.rec.nth[String(r.nth)] : "";
  const weekday = longWeekdays[(r.weekdays?.[0] ?? 1) - 1];
  const base = (() => {
    switch (r.freq) {
      case "daily": return x.rule.daily(r.time);
      case "weekly": return x.rule.weekly((r.weekdays ?? []).toSorted().map((d) => weekdays[d - 1]).join(", "), r.time);
      case "monthly": return r.nth !== undefined ? x.rule.monthlyNth(nth, weekday, r.time) : r.day === "last" ? x.rule.monthlyLast(r.time) : x.rule.monthly(r.day ?? 1, r.time);
      case "quarterly": return r.day === "last" ? x.rule.quarterEnd(r.time) : x.rule.quarterStart(r.time);
      case "yearly": return r.nth !== undefined ? x.rule.yearlyNth(nth, weekday, months[(r.month ?? 1) - 1], r.time) : x.rule.yearly(`${r.day === "last" ? x.lastDay : r.day ?? 1} ${months[(r.month ?? 1) - 1]}`, r.time);
      case "once": return x.rule.once(r.date ? day(r.date) : "", r.time);
    }
  })();
  if (r.freq === "once") return base;
  const more = [
    r.everyHours && r.untilTime ? x.rule.hours(r.everyHours, r.untilTime) : null,
    r.alsoAt?.length ? x.rule.alsoAt(r.alsoAt.toSorted().join(", ")) : null,
    (r.interval ?? 1) > 1 ? x.rule.every(r.interval!, x.rec.unit[r.freq]) : null,
    r.start ? x.rule.from(day(r.start)) : null,
    r.until ? x.rule.until(day(r.until)) : null,
    r.count ? x.rule.times(r.count) : null,
    r.except?.length ? x.rule.except(r.except.toSorted().map(day).join(", ")) : null,
  ].filter(Boolean);
  return [base, ...more].join(" · ");
}

/** A skill's trigger in words. */
export function describeTrigger(trigger: Trigger | null, t: Dict, locale: Locale) {
  if (trigger?.kind === "schedule") return describeRecurrence(trigger.recurrence, t, locale);
  if (trigger?.kind === "event") return trigger.sources ? t.skills.onArrivalFrom(trigger.sources.join(", ")) : t.skills.onArrivalAny;
  return t.skills.onRequest;
}
