import { expect, test } from "vitest";
import { occurrences, zonedToUtc, type Recurrence } from "./schedule";

const tz = "Europe/Berlin";
const iso = (r: Recurrence, from: string, to: string) => occurrences(r, new Date(from), new Date(to), tz).map((d) => d.toISOString());

test("local time is converted across daylight saving", () => {
  expect(zonedToUtc(2026, 1, 15, 7, 0, tz).toISOString()).toBe("2026-01-15T06:00:00.000Z");
  expect(zonedToUtc(2026, 7, 15, 7, 0, tz).toISOString()).toBe("2026-07-15T05:00:00.000Z");
  expect(iso({ freq: "daily", time: "07:00" }, "2026-03-28T00:00:00Z", "2026-03-30T00:00:00Z")).toEqual(["2026-03-28T06:00:00.000Z", "2026-03-29T05:00:00.000Z"]);
});

test("weekly only hits the chosen weekdays", () => {
  // 2026-11-23 is a Monday
  expect(iso({ freq: "weekly", time: "09:00", weekdays: [1, 5] }, "2026-11-23T00:00:00Z", "2026-11-30T00:00:00Z")).toEqual(["2026-11-23T08:00:00.000Z", "2026-11-27T08:00:00.000Z"]);
});

test("monthly last day and clamped day", () => {
  expect(iso({ freq: "monthly", time: "18:00", day: "last" }, "2026-02-01T00:00:00Z", "2026-04-01T00:00:00Z")).toEqual(["2026-02-28T17:00:00.000Z", "2026-03-31T16:00:00.000Z"]);
  expect(iso({ freq: "monthly", time: "08:00", day: 31 }, "2026-04-01T00:00:00Z", "2026-05-01T00:00:00Z")).toEqual(["2026-04-30T06:00:00.000Z"]);
});

test("quarter start and end, yearly, once", () => {
  expect(iso({ freq: "quarterly", time: "08:00", day: 1 }, "2026-01-01T00:00:00Z", "2026-12-31T00:00:00Z")).toHaveLength(4);
  expect(iso({ freq: "quarterly", time: "08:00", day: "last" }, "2026-01-01T00:00:00Z", "2026-07-01T00:00:00Z")).toEqual(["2026-03-31T06:00:00.000Z", "2026-06-30T06:00:00.000Z"]);
  expect(iso({ freq: "yearly", time: "10:00", month: 12, day: "last" }, "2026-01-01T00:00:00Z", "2028-01-01T00:00:00Z")).toEqual(["2026-12-31T09:00:00.000Z", "2027-12-31T09:00:00.000Z"]);
  expect(iso({ freq: "once", time: "12:00", date: "2026-11-25" }, "2026-11-01T00:00:00Z", "2026-12-01T00:00:00Z")).toEqual(["2026-11-25T11:00:00.000Z"]);
});

test("moving an occurrence moves the series behind it", async () => {
  const { moved } = await import("./schedule");
  // 2026-11-23 is a Monday, 2026-11-25 a Wednesday, 2026-11-30 the last day of the month.
  expect(moved({ freq: "weekly", time: "07:30", weekdays: [1, 4] }, "2026-11-23", "2026-11-25", "09:00")).toEqual({ freq: "weekly", time: "09:00", weekdays: [3, 4] });
  expect(moved({ freq: "weekly", time: "07:30", weekdays: [1, 3] }, "2026-11-23", "2026-11-25", "07:30")).toEqual({ freq: "weekly", time: "07:30", weekdays: [3] });
  expect(moved({ freq: "daily", time: "08:00" }, "2026-11-23", "2026-11-25", "10:30")).toEqual({ freq: "daily", time: "10:30" });
  expect(moved({ freq: "once", time: "08:00", date: "2026-11-23" }, "2026-11-23", "2026-12-01", "14:00")).toEqual({ freq: "once", time: "14:00", date: "2026-12-01" });
  expect(moved({ freq: "monthly", time: "18:00", day: "last" }, "2026-11-30", "2026-11-25", "18:00")).toEqual({ freq: "monthly", time: "18:00", day: 25 });
  expect(moved({ freq: "monthly", time: "18:00", day: "last" }, "2026-10-31", "2026-11-30", "17:00")).toEqual({ freq: "monthly", time: "17:00", day: "last" });
  expect(moved({ freq: "quarterly", time: "08:00", day: 1 }, "2026-10-01", "2026-10-05", "09:00")).toEqual({ freq: "quarterly", time: "09:00", day: 1 });
});

test("every other week, counted from the start", () => {
  // 2026-11-23 is a Monday. Every second Monday from 2026-11-30.
  const r: Recurrence = { freq: "weekly", time: "09:00", weekdays: [1], interval: 2, start: "2026-11-30" };
  expect(iso(r, "2026-11-20T00:00:00Z", "2027-01-01T00:00:00Z")).toEqual(["2026-11-30T08:00:00.000Z", "2026-12-14T08:00:00.000Z", "2026-12-28T08:00:00.000Z"]);
  expect(iso({ freq: "daily", time: "08:00", interval: 3, start: "2026-12-01" }, "2026-12-01T00:00:00Z", "2026-12-08T00:00:00Z")).toEqual(["2026-12-01T07:00:00.000Z", "2026-12-04T07:00:00.000Z", "2026-12-07T07:00:00.000Z"]);
  expect(iso({ freq: "monthly", time: "08:00", day: 15, interval: 3, start: "2026-01-01" }, "2026-01-01T00:00:00Z", "2026-12-31T00:00:00Z")).toHaveLength(4);
});

test("the first, second or last weekday of a month", () => {
  // December 2026: Tuesday the 1st; the first Monday is the 7th, the last Friday the 25th.
  expect(iso({ freq: "monthly", time: "09:00", weekdays: [1], nth: 1 }, "2026-12-01T00:00:00Z", "2027-01-01T00:00:00Z")).toEqual(["2026-12-07T08:00:00.000Z"]);
  expect(iso({ freq: "monthly", time: "09:00", weekdays: [5], nth: "last" }, "2026-12-01T00:00:00Z", "2027-01-01T00:00:00Z")).toEqual(["2026-12-25T08:00:00.000Z"]);
  expect(iso({ freq: "monthly", time: "09:00", weekdays: [3], nth: 2 }, "2026-12-01T00:00:00Z", "2027-01-01T00:00:00Z")).toEqual(["2026-12-09T08:00:00.000Z"]);
  // The last Sunday of March, every year.
  expect(iso({ freq: "yearly", time: "03:00", month: 3, weekdays: [7], nth: "last" }, "2026-01-01T00:00:00Z", "2028-01-01T00:00:00Z")).toEqual(["2026-03-29T01:00:00.000Z", "2027-03-28T01:00:00.000Z"]);
});

test("a series has a beginning, an end, a count and days left out", () => {
  const weekly: Recurrence = { freq: "weekly", time: "09:00", weekdays: [1], start: "2026-12-07", until: "2026-12-21" };
  expect(iso(weekly, "2026-11-01T00:00:00Z", "2027-02-01T00:00:00Z")).toEqual(["2026-12-07T08:00:00.000Z", "2026-12-14T08:00:00.000Z", "2026-12-21T08:00:00.000Z"]);
  expect(iso({ ...weekly, until: undefined, count: 2 }, "2026-11-01T00:00:00Z", "2027-02-01T00:00:00Z")).toEqual(["2026-12-07T08:00:00.000Z", "2026-12-14T08:00:00.000Z"]);
  expect(iso({ ...weekly, except: ["2026-12-14"] }, "2026-11-01T00:00:00Z", "2027-02-01T00:00:00Z")).toEqual(["2026-12-07T08:00:00.000Z", "2026-12-21T08:00:00.000Z"]);
  // A day left out still counts: three meetings, the second skipped, leaves two, not three.
  expect(iso({ ...weekly, until: undefined, count: 3, except: ["2026-12-14"] }, "2026-11-01T00:00:00Z", "2027-02-01T00:00:00Z")).toEqual(["2026-12-07T08:00:00.000Z", "2026-12-21T08:00:00.000Z"]);
});

test("what a rule needs is said", async () => {
  const { recurrenceProblem } = await import("./schedule");
  expect(recurrenceProblem({ freq: "weekly", time: "09:00", weekdays: [1], interval: 2 })).toBe("interval needs start");
  expect(recurrenceProblem({ freq: "daily", time: "09:00", count: 3 })).toBe("count needs start");
  expect(recurrenceProblem({ freq: "weekly", time: "09:00", weekdays: [1], nth: 1 })).toBe("nth is for monthly or yearly");
  expect(recurrenceProblem({ freq: "monthly", time: "09:00", weekdays: [1, 2], nth: 1 })).toBe("nth needs exactly one weekday");
  expect(recurrenceProblem({ freq: "daily", time: "09:00", start: "2026-12-02", until: "2026-12-01" })).toBe("until lies before start");
  expect(recurrenceProblem({ freq: "monthly", time: "09:00", weekdays: [1], nth: "last" })).toBeNull();
});

test("moving keeps the kind of series", async () => {
  const { moved } = await import("./schedule");
  // The first Monday (2026-12-07) dragged to Wednesday 2026-12-09 becomes the second Wednesday.
  expect(moved({ freq: "monthly", time: "09:00", weekdays: [1], nth: 1 }, "2026-12-07", "2026-12-09", "09:00")).toEqual({ freq: "monthly", time: "09:00", weekdays: [3], nth: 2 });
  // Every third day keeps its rhythm from the new day.
  expect(moved({ freq: "daily", time: "08:00", interval: 3, start: "2026-12-01" }, "2026-12-04", "2026-12-05", "08:00")).toEqual({ freq: "daily", time: "08:00", interval: 3, start: "2026-12-02" });
  expect(moved({ freq: "weekly", time: "08:00", weekdays: [1], start: "2026-12-07" }, "2026-12-07", "2026-12-04", "08:00")).toEqual({ freq: "weekly", time: "08:00", weekdays: [5], start: "2026-12-04" });
});

test("again during the day: every few hours between two times, on the days the rule falls on", async () => {
  const { recurrenceProblem, moved } = await import("./schedule");
  // Weekdays every two hours from 08:00 until 18:00; 2026-12-04 is a Friday, so the weekend has none.
  const r: Recurrence = { freq: "weekly", time: "08:00", weekdays: [1, 2, 3, 4, 5], everyHours: 2, untilTime: "18:00" };
  const fri = iso(r, "2026-12-04T00:00:00Z", "2026-12-07T00:00:00Z");
  expect(fri).toEqual(["07:00", "09:00", "11:00", "13:00", "15:00", "17:00"].map((t) => `2026-12-04T${t}:00.000Z`));
  // The last time need not be hit exactly: every three hours from 08:00 until 18:00 ends at 17:00.
  expect(iso({ freq: "daily", time: "08:00", everyHours: 3, untilTime: "18:00" }, "2026-12-07T00:00:00Z", "2026-12-08T00:00:00Z")).toHaveLength(4);
  // Within a window: from 11:30 on Friday (Berlin) only what comes after, 12:00 to 18:00.
  expect(iso(r, "2026-12-04T10:30:00Z", "2026-12-05T00:00:00Z")).toEqual(["11:00", "13:00", "15:00", "17:00"].map((t) => `2026-12-04T${t}:00.000Z`));
  expect(recurrenceProblem({ freq: "monthly", time: "08:00", everyHours: 2, untilTime: "18:00" })).toBe("everyHours is for daily or weekly");
  expect(recurrenceProblem({ freq: "daily", time: "08:00", everyHours: 2 })).toBe("everyHours and untilTime go together");
  expect(recurrenceProblem({ freq: "daily", time: "18:00", everyHours: 2, untilTime: "08:00" })).toBe("untilTime lies before time");
  expect(recurrenceProblem(r)).toBeNull();
  // Moved an hour later, the window keeps its length.
  expect(moved({ freq: "daily", time: "08:00", everyHours: 2, untilTime: "18:00" }, "2026-12-07", "2026-12-07", "09:00")).toEqual({ freq: "daily", time: "09:00", everyHours: 2, untilTime: "19:00" });
});

test("times of day that are not evenly spaced: 10, 14 and 19 o'clock", async () => {
  const { recurrenceProblem } = await import("./schedule");
  expect(iso({ freq: "daily", time: "10:00", alsoAt: ["19:00", "14:00"] }, "2026-12-14T00:00:00Z", "2026-12-15T00:00:00Z")).toEqual(["2026-12-14T09:00:00.000Z", "2026-12-14T13:00:00.000Z", "2026-12-14T18:00:00.000Z"]);
  expect(recurrenceProblem({ freq: "monthly", time: "10:00", alsoAt: ["14:00"] })).toBe("alsoAt is for daily or weekly");
  expect(recurrenceProblem({ freq: "daily", time: "10:00", alsoAt: ["14:00"], everyHours: 2, untilTime: "18:00" })).toBe("alsoAt and everyHours do not go together");
  expect(recurrenceProblem({ freq: "daily", time: "10:00", alsoAt: ["10:00"] })).toBe("alsoAt repeats a time");
});
