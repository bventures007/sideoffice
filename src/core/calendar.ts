/**
 * The company's own calendars, as pure functions: what a calendar entry's flat fields mean as a rule, and on
 * which days it falls. No database; dates are local calendar dates (YYYY-MM-DD), times local clock times.
 */
import { moved, onDay, type Recurrence } from "./schedule";

/**
 * What a calendar shows beside its own entries: the objects of one contract on the day one of their fields
 * names (a post on `plannedFor`), up to the day another names (a campaign from `start` to `end`), narrowed to
 * the objects that contain `where` (only `channel: "instagram"`). A view, never a copy.
 */
export type CalendarSource = { contract: string; date: string; end?: string; title?: string; where?: Record<string, string | number | boolean> };

/** A calendar entry's data, as its contract (`calendar_entry`) describes it. */
export type EntryData = {
  calendar: string; title: string; date: string; time?: string; endDate?: string; endTime?: string; place?: string; note?: string;
  repeat?: "daily" | "weekly" | "monthly" | "quarterly" | "yearly"; weekdays?: number[]; day?: number | "last"; month?: number; nth?: number | "last";
  interval?: number; until?: string; count?: number; except?: string[]; project?: string;
};

/** How many kinds of objects one calendar shows, and how many days one look at calendars covers. */
export const CALENDAR_LIMITS = { sources: 10, spanDays: 400 } as const;

const DAY = 86400000;
const toDay = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => toIso(toDay(iso) + n * DAY);
const weekdayOf = (iso: string) => new Date(toDay(iso)).getUTCDay() || 7;

/**
 * The rule behind an entry, or null for one that happens once. What is left out comes from the date: weekly on
 * its weekday, monthly on its day (or, with `nth`, on its weekday), yearly in its month. The date is the start.
 */
export function entryRecurrence(e: EntryData): Recurrence | null {
  if (!e.repeat) return null;
  const d = Number(e.date.slice(8, 10));
  const nth = e.nth !== undefined && (e.repeat === "monthly" || e.repeat === "yearly") ? { nth: e.nth, weekdays: [e.weekdays?.[0] ?? weekdayOf(e.date)] } : null;
  return {
    freq: e.repeat,
    time: e.time ?? "00:00",
    start: e.date,
    ...(e.repeat === "weekly" ? { weekdays: e.weekdays?.length ? e.weekdays : [weekdayOf(e.date)] } : {}),
    ...(nth ?? (e.repeat === "monthly" || e.repeat === "yearly" ? { day: e.day ?? d } : e.repeat === "quarterly" ? { day: e.day === "last" ? "last" : 1 } : {})),
    ...(e.repeat === "yearly" ? { month: e.month ?? Number(e.date.slice(5, 7)) } : {}),
    ...((e.interval ?? 1) > 1 ? { interval: e.interval } : {}),
    ...(e.until ? { until: e.until } : {}),
    ...(e.count ? { count: e.count } : {}),
    ...(e.except?.length ? { except: e.except } : {}),
  };
}

/** How many days an entry lasts beyond its first (0 for one day). */
export const entrySpan = (e: Pick<EntryData, "date" | "endDate">) => (e.endDate && e.endDate > e.date ? Math.round((toDay(e.endDate) - toDay(e.date)) / DAY) : 0);

/**
 * The days on which an entry begins, for every occurrence that touches [from, to] (both inclusive): one that
 * began before `from` and still lasts is included. At most `limit` of them.
 */
export function entryDays(e: EntryData, from: string, to: string, limit = 400): string[] {
  const span = entrySpan(e);
  const rule = entryRecurrence(e);
  const first = addDays(from, -span);
  if (!rule) return e.date <= to && e.date >= first ? [e.date] : [];
  const hit = onDay(rule);
  const out: string[] = [];
  for (let day = toDay(first > e.date ? first : e.date), end = toDay(to); day <= end && out.length < limit; day += DAY) {
    const c = new Date(day);
    if (hit(c.getUTCFullYear(), c.getUTCMonth() + 1, c.getUTCDate(), c.getUTCDay() || 7)) out.push(toIso(day));
  }
  return out;
}

/** Leaves one occurrence out of a series: the day goes into `except`. */
export function entrySkip(e: EntryData, day: string): EntryData {
  return { ...e, except: [...new Set([...(e.except ?? []), day])].sort() };
}

/**
 * Ends a series before a day ("this and the following"): it now lasts until the day before. Returns null when
 * nothing would be left, that is when the day is the first one.
 */
export function entryEndBefore(e: EntryData, day: string): EntryData | null {
  if (day <= e.date) return null;
  // A series that ends before that day anyway stays as it is.
  if (entryDays({ ...e, endDate: undefined }, day, addDays(day, 366 * 60), 1).length === 0) return e;
  // Everything before the day is the same with an end date as with a count, so the count gives way.
  const { count: _count, ...rest } = e;
  void _count;
  const until = addDays(day, -1);
  return { ...rest, until: e.until && e.until < until ? e.until : until };
}

/** A short word for keys: lower case, letters and digits joined by hyphens. */
export function slug(text: string, max = 32) {
  return text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/, "") || "x";
}

/** The fields that make an entry a series. */
const RULE_KEYS = ["repeat", "weekdays", "day", "month", "nth", "interval", "until", "count", "except"] as const;

/** The entry without its repeat: what "only this one" keeps of a series. */
export function entryOnce(e: EntryData): EntryData {
  const out = { ...e } as Record<string, unknown>;
  for (const k of RULE_KEYS) delete out[k];
  return out as EntryData;
}

/** An entry whose repeat is the given rule, written back into its own flat fields. */
export function entryWithRule(e: EntryData, r: Recurrence): EntryData {
  const nthRule = r.nth !== undefined;
  return {
    ...entryOnce(e),
    repeat: r.freq === "once" ? undefined : r.freq,
    ...(r.freq === "weekly" || nthRule ? { weekdays: r.weekdays } : {}),
    ...((r.freq === "monthly" || r.freq === "yearly" || r.freq === "quarterly") && !nthRule && r.day !== undefined ? { day: r.day } : {}),
    ...(r.freq === "yearly" ? { month: r.month } : {}),
    ...(nthRule ? { nth: r.nth } : {}),
    ...((r.interval ?? 1) > 1 ? { interval: r.interval } : {}),
    ...(r.until ? { until: r.until } : {}),
    ...(r.count ? { count: r.count } : {}),
    ...(r.except?.length ? { except: r.except } : {}),
  };
}

export const daysBetween = (a: string, b: string) => Math.round((toDay(b) - toDay(a)) / DAY);

/** The same entry some days later (or earlier), lasting as long as before. */
export function entryShift(e: EntryData, days: number): EntryData {
  return { ...e, date: addDays(e.date, days), ...(e.endDate ? { endDate: addDays(e.endDate, days) } : {}) };
}

/**
 * How many times a series with a count still happens from a day on: its count less the times before that day.
 * Days left out count, as everywhere. Null for a series without a count.
 */
export function countFrom(e: EntryData, day: string): number | null {
  if (!e.count) return null;
  const before = entryDays({ ...e, endDate: undefined, except: undefined }, e.date, addDays(day, -1), e.count).length;
  return Math.max(0, e.count - before);
}

/**
 * Moves one day of an entry to another day, and with a time to another time ("" for all day, null to keep).
 * `scope` says what follows it, as calendars ask: only this one, this and the following, or all. Returns what to
 * save: `keep` replaces the entry (null removes it), `add` is a new entry beside it (or none).
 */
export function entryMove(e: EntryData, day: string, to: string, time: string | null, scope: "one" | "following" | "all"): { keep: EntryData | null; add: EntryData | null } {
  const at = (x: EntryData): EntryData => (time === null ? x : time ? { ...x, time } : (({ time: _t, endTime: _e, ...rest }) => (void _t, void _e, rest))(x));
  const rule = entryRecurrence(e);
  if (!rule) return { keep: at(entryShift(e, daysBetween(e.date, to))), add: null };
  if (scope === "one") return { keep: entrySkip(e, day), add: at(entryShift(entryOnce({ ...e, date: day, endDate: e.endDate ? addDays(day, entrySpan(e)) : undefined }), daysBetween(day, to))) };
  const shifted = (from: EntryData, start: string) => {
    const r = entryRecurrence(from)!;
    const next = moved(r, day, to, time || r.time);
    return at(entryShift(entryWithRule({ ...from }, { ...next, start: undefined }), daysBetween(from.date, start)));
  };
  if (scope === "all" || day <= e.date) return { keep: shifted(e, addDays(e.date, daysBetween(day, to))), add: null };
  // This and the following: the series ends before the day, and a new one with the rest begins on the new day.
  const rest = countFrom(e, day);
  const tail: EntryData = { ...e, date: day, endDate: e.endDate ? addDays(day, entrySpan(e)) : undefined, ...(rest !== null ? { count: rest } : {}), ...(e.except ? { except: e.except.filter((x) => x >= day) } : {}) };
  return { keep: entryEndBefore(e, day), add: rest === 0 ? null : shifted(tail, to) };
}
