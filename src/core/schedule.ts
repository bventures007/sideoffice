/**
 * Recurrence rules and occurrence calculation for the timetable. Pure functions, no database.
 * All rules are evaluated in the workspace time zone.
 */
import { z } from "zod";

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const recurrence = z.object({
  freq: z.enum(["daily", "weekly", "monthly", "quarterly", "yearly", "once"]),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).describe("local time HH:MM"),
  weekdays: z.array(z.number().int().min(1).max(7)).min(1).optional().describe("weekly: ISO weekdays, 1 = Monday … 7 = Sunday; monthly/yearly together with nth: which weekday"),
  day: z.union([z.number().int().min(1).max(31), z.literal("last")]).optional().describe('monthly/yearly: day of month or "last"; quarterly: 1 = first day of the quarter, "last" = last day'),
  month: z.number().int().min(1).max(12).optional().describe("yearly: month 1–12"),
  date: isoDay.optional().describe("once: YYYY-MM-DD"),
  nth: z.union([z.number().int().min(1).max(4), z.literal("last")]).optional().describe('monthly/yearly with weekdays: the first to fourth or the last such weekday of the month (nth 1 + weekdays [1] = the first Monday; nth "last" + weekdays [5] = the last Friday). Leave out to go by day'),
  interval: z.number().int().min(1).max(99).optional().describe("every n days, weeks, months, quarters or years (2 = every other); counted from start, which it needs"),
  start: isoDay.optional().describe("YYYY-MM-DD: the first day it may happen; needed with interval or count"),
  until: isoDay.optional().describe("YYYY-MM-DD: the last day it may happen, inclusive"),
  count: z.number().int().min(1).max(1000).optional().describe("ends after this many times, counted from start, which it needs"),
  except: z.array(isoDay).max(500).optional().describe("YYYY-MM-DD days on which it does not happen, e.g. one occurrence that is skipped"),
  everyHours: z.number().int().min(1).max(12).optional().describe("daily or weekly: again every n hours on the same day, from time until untilTime (2 with time 08:00 and untilTime 18:00 = 08:00, 10:00 … 18:00)"),
  untilTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().describe("local time HH:MM: the last time of day it may happen, with everyHours"),
  alsoAt: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).min(1).max(11).optional().describe("daily or weekly: further local times HH:MM on the same day besides time, for times that are not evenly spaced (time 10:00 with alsoAt [\"14:00\", \"19:00\"]); not together with everyHours"),
});
export type Recurrence = z.infer<typeof recurrence>;

export function recurrenceProblem(r: Recurrence): string | null {
  if (r.freq === "weekly" && !r.weekdays?.length) return "weekly needs weekdays";
  if (r.freq === "yearly" && !r.month) return "yearly needs month";
  if (r.freq === "once" && !r.date) return "once needs date";
  if (r.nth !== undefined && !(r.freq === "monthly" || r.freq === "yearly")) return "nth is for monthly or yearly";
  if (r.nth !== undefined && r.weekdays?.length !== 1) return "nth needs exactly one weekday";
  if (r.freq !== "once" && (r.interval ?? 1) > 1 && !r.start) return "interval needs start";
  if (r.freq !== "once" && r.count && !r.start) return "count needs start";
  if (r.start && r.until && r.until < r.start) return "until lies before start";
  if (r.everyHours !== undefined && !(r.freq === "daily" || r.freq === "weekly")) return "everyHours is for daily or weekly";
  if ((r.everyHours !== undefined) !== (r.untilTime !== undefined)) return "everyHours and untilTime go together";
  if (r.untilTime !== undefined && r.untilTime <= r.time) return "untilTime lies before time";
  if (r.alsoAt !== undefined && !(r.freq === "daily" || r.freq === "weekly")) return "alsoAt is for daily or weekly";
  if (r.alsoAt !== undefined && r.everyHours !== undefined) return "alsoAt and everyHours do not go together";
  if (r.alsoAt?.some((at) => at === r.time) || new Set(r.alsoAt).size !== (r.alsoAt?.length ?? 0)) return "alsoAt repeats a time";
  return null;
}

const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** The times of day a rule happens at on a day it falls on: its time, with everyHours again until untilTime, and its further times (`alsoAt`), in order. */
export function timesOfDay(r: Recurrence): [number, number][] {
  const first = minutesOf(r.time);
  const last = r.everyHours && r.untilTime ? minutesOf(r.untilTime) : first;
  const mins: number[] = [];
  for (let m = first; m <= last; m += (r.everyHours ?? 24) * 60) mins.push(m);
  for (const at of r.alsoAt ?? []) mins.push(minutesOf(at));
  return [...new Set(mins)].sort((a, b) => a - b).map((m) => [Math.floor(m / 60), m % 60]);
}

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** One formatter per time zone, kept: making one costs far more than using it, and a timetable asks thousands of times. */
const wallClocks = new Map<string, Intl.DateTimeFormat>();
function wallClock(timeZone: string) {
  let f = wallClocks.get(timeZone);
  if (!f) wallClocks.set(timeZone, (f = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" })));
  return f;
}

/** Offset of a time zone at a given instant, in milliseconds (local minus UTC). */
function tzOffset(at: number, timeZone: string) {
  const p = Object.fromEntries(
    wallClock(timeZone)
      .formatToParts(new Date(at))
      .map((x) => [x.type, Number(x.value)]),
  );
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000;
}

/** The instant at which the wall clock in `timeZone` shows the given local date and time. */
export function zonedToUtc(y: number, m: number, d: number, hh: number, mm: number, timeZone: string) {
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  const first = wall - tzOffset(wall, timeZone);
  return new Date(wall - tzOffset(first, timeZone));
}

/** Local calendar date (and ISO weekday) of an instant in a time zone. */
export function localDate(at: Date, timeZone: string) {
  const local = new Date(at.getTime() + tzOffset(at.getTime(), timeZone));
  return { y: local.getUTCFullYear(), m: local.getUTCMonth() + 1, d: local.getUTCDate(), weekday: local.getUTCDay() || 7 };
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const dayNumber = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / 86400000;

/** Whether the rule's pattern falls on a day, before start, end and exceptions are applied. */
function pattern(r: Recurrence, y: number, m: number, d: number, weekday: number) {
  const last = daysIn(y, m);
  const dayHit = (day: Recurrence["day"]) => d === (day === "last" ? last : Math.min(day ?? 1, last));
  // The first to fourth or the last of one weekday in the month.
  const nthHit = () => r.weekdays?.[0] === weekday && (r.nth === "last" ? d + 7 > last : Math.ceil(d / 7) === r.nth);
  const on = (r.interval ?? 1) > 1 && r.start ? phase(r, y, m, d) : true;
  switch (r.freq) {
    case "daily":
      return on;
    case "weekly":
      return on && (r.weekdays?.includes(weekday) ?? false);
    case "monthly":
      return on && (r.nth !== undefined ? nthHit() : dayHit(r.day));
    case "quarterly":
      return on && (r.day === "last" ? m % 3 === 0 && d === last : m % 3 === 1 && dayHit(r.day));
    case "yearly":
      return on && m === r.month && (r.nth !== undefined ? nthHit() : dayHit(r.day));
    case "once":
      return r.date === iso(y, m, d);
  }
}

/** For "every n …": whether a day lies in a period that counts, reckoned from the start. */
function phase(r: Recurrence, y: number, m: number, d: number) {
  const n = r.interval ?? 1;
  const s = r.start!;
  const [sy, sm] = [Number(s.slice(0, 4)), Number(s.slice(5, 7))];
  const months = (y - sy) * 12 + (m - sm);
  switch (r.freq) {
    case "daily":
      return (((dayNumber(iso(y, m, d)) - dayNumber(s)) % n) + n) % n === 0;
    case "weekly": {
      // Weeks run Monday to Sunday; 1970-01-01 was a Thursday, so day 4 is the first Monday.
      const week = (day: number) => Math.floor((day - 4) / 7);
      return (((week(dayNumber(iso(y, m, d))) - week(dayNumber(s))) % n) + n) % n === 0;
    }
    case "monthly":
      return ((months % n) + n) % n === 0;
    case "quarterly":
      return (((Math.floor((m - 1) / 3) - Math.floor((sm - 1) / 3) + (y - sy) * 4) % n) + n) % n === 0;
    case "yearly":
      return (((y - sy) % n) + n) % n === 0;
    default:
      return true;
  }
}

/**
 * The day of the last occurrence a count allows. As in a calendar's own rules, days that are left out still
 * count: skipping one meeting of six does not add a seventh.
 */
function lastCounted(r: Recurrence): string | null {
  if (!r.count || !r.start) return null;
  let seen = 0;
  for (let day = dayNumber(r.start) * 86400000, n = 0; n < 366 * 60; day += 86400000, n++) {
    const c = new Date(day);
    const [y, m, d] = [c.getUTCFullYear(), c.getUTCMonth() + 1, c.getUTCDate()];
    if (r.until && iso(y, m, d) > r.until) return r.until;
    if (pattern(r, y, m, d, c.getUTCDay() || 7) && ++seen === r.count) return iso(y, m, d);
  }
  return null;
}

/** A tester for one rule: whether it happens on a local calendar day. Start, end, count and exceptions included. */
export function onDay(r: Recurrence) {
  const counted = lastCounted(r);
  const end = [r.until, counted].filter((x): x is string => !!x).sort()[0];
  const except = new Set(r.except ?? []);
  return (y: number, m: number, d: number, weekday: number) => {
    const day = iso(y, m, d);
    if (r.freq !== "once" && r.start && day < r.start) return false;
    if (end && day > end) return false;
    if (except.has(day)) return false;
    return pattern(r, y, m, d, weekday);
  };
}

/** All due times of a rule within [from, to). */
export function occurrences(r: Recurrence, from: Date, to: Date, timeZone: string): Date[] {
  const times = timesOfDay(r);
  const out: Date[] = [];
  const matches = onDay(r);
  const start = localDate(new Date(from.getTime() - 86400000), timeZone);
  for (let day = Date.UTC(start.y, start.m - 1, start.d); out.length < 1000; day += 86400000) {
    const c = new Date(day);
    const [y, m, d] = [c.getUTCFullYear(), c.getUTCMonth() + 1, c.getUTCDate()];
    if (zonedToUtc(y, m, d, times[0][0], times[0][1], timeZone) >= to) break;
    if (!matches(y, m, d, c.getUTCDay() || 7)) continue;
    for (const [hh, mm] of times) {
      const due = zonedToUtc(y, m, d, hh, mm, timeZone);
      if (due >= from && due < to) out.push(due);
    }
  }
  return out.slice(0, 1000);
}

/**
 * What moving one occurrence in a calendar means for the rule behind it. An entry is a series, so the series
 * moves: a weekly entry dragged from Monday to Wednesday now runs on Wednesdays, a daily one only changes its
 * time, a single date becomes the new date. Dates are local calendar dates as YYYY-MM-DD.
 */
export function moved(r: Recurrence, from: string, to: string, time: string): Recurrence {
  const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay() || 7;
  const [y, m, d] = to.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lastOfMonth = d === last;
  // The series begins where it began, unless the move takes it earlier; "every n days" keeps its rhythm from the new day.
  const shift = (dayNumber(to) - dayNumber(from)) * 86400000;
  const start = !r.start ? {} : r.freq === "daily" && (r.interval ?? 1) > 1 ? { start: new Date(dayNumber(r.start) * 86400000 + shift).toISOString().slice(0, 10) } : to < r.start ? { start: to } : {};
  // "The first Monday" dragged to a Wednesday is the first, second … or last Wednesday it lands on.
  // Repeated during the day: the window moves with its first time and keeps its length, within the day.
  const span = r.untilTime ? { untilTime: (() => { const m = Math.min(minutesOf(r.untilTime) + minutesOf(time) - minutesOf(r.time), 23 * 60 + 59); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; })() } : {};
  const nth = (): Recurrence["nth"] => (r.nth === "last" && d + 7 > last ? "last" : Math.ceil(d / 7) > 4 ? "last" : Math.ceil(d / 7));
  switch (r.freq) {
    case "once":
      return { ...r, date: to, time };
    case "weekly": {
      const days = new Set((r.weekdays ?? []).filter((w) => w !== weekday(from)));
      days.add(weekday(to));
      return { ...r, ...start, ...span, weekdays: [...days].sort((a, b) => a - b), time };
    }
    case "monthly":
      if (r.nth !== undefined) return { ...r, ...start, weekdays: [weekday(to)], nth: nth(), time };
      return { ...r, ...start, day: r.day === "last" && lastOfMonth ? "last" : d, time };
    case "yearly":
      if (r.nth !== undefined) return { ...r, ...start, month: m, weekdays: [weekday(to)], nth: nth(), time };
      return { ...r, ...start, month: m, day: r.day === "last" && lastOfMonth ? "last" : d, time };
    default:
      return { ...r, ...start, ...span, time }; // daily and quarterly keep their days; only the time of day moves
  }
}

/** What a run's report must have, and when a run without one counts as left behind. Read by the docs as facts. */
export const RUN_REPORT = {
  /** A run started and not reported this many hours later is unfinished. */
  unfinishedHours: 12,
  /** The shortest summary a run may end with. */
  summaryMin: 10,
};
