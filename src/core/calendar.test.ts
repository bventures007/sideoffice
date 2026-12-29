import { expect, test } from "vitest";
import { entryDays, entryEndBefore, entryRecurrence, entrySkip, slug, type EntryData } from "./calendar";

const base: EntryData = { calendar: "team", title: "Planning", date: "2026-12-07", time: "09:00" }; // a Monday

test("an entry without repeat happens once, and a long one is seen on the days it lasts", () => {
  expect(entryRecurrence(base)).toBeNull();
  expect(entryDays(base, "2026-12-01", "2026-12-31")).toEqual(["2026-12-07"]);
  expect(entryDays(base, "2026-12-08", "2026-12-31")).toEqual([]);
  const fair = { ...base, date: "2027-03-12", endDate: "2027-03-14", time: undefined };
  expect(entryDays(fair, "2027-03-13", "2027-03-20")).toEqual(["2027-03-12"]);
});

test("what is left out of a repeat comes from the date", () => {
  expect(entryRecurrence({ ...base, repeat: "weekly" })).toMatchObject({ freq: "weekly", weekdays: [1], start: "2026-12-07" });
  expect(entryRecurrence({ ...base, repeat: "monthly" })).toMatchObject({ freq: "monthly", day: 7 });
  expect(entryRecurrence({ ...base, repeat: "monthly", nth: 1 })).toMatchObject({ freq: "monthly", nth: 1, weekdays: [1] });
  expect(entryRecurrence({ ...base, repeat: "yearly" })).toMatchObject({ freq: "yearly", month: 12, day: 7 });
  expect(entryRecurrence({ ...base, time: undefined, repeat: "daily" })).toMatchObject({ time: "00:00" });
  // The first Monday of every month, three times.
  expect(entryDays({ ...base, repeat: "monthly", nth: 1, count: 3 }, "2026-12-01", "2027-12-31")).toEqual(["2026-12-07", "2027-01-04", "2027-02-01"]);
  // Every other week.
  expect(entryDays({ ...base, repeat: "weekly", interval: 2 }, "2026-12-01", "2027-01-10")).toEqual(["2026-12-07", "2026-12-21", "2027-01-04"]);
});

test("one occurrence is left out, or the series ends before a day", () => {
  const weekly: EntryData = { ...base, repeat: "weekly" };
  expect(entryDays(entrySkip(weekly, "2026-12-14"), "2026-12-01", "2026-12-31")).toEqual(["2026-12-07", "2026-12-21", "2026-12-28"]);
  expect(entryDays(entryEndBefore(weekly, "2026-12-21")!, "2026-12-01", "2027-02-01")).toEqual(["2026-12-07", "2026-12-14"]);
  expect(entryEndBefore(weekly, "2026-12-07")).toBeNull();
  // A count gives way to the end, and a series that ends earlier anyway is left as it is.
  expect(entryEndBefore({ ...weekly, count: 10 }, "2026-12-21")).toMatchObject({ until: "2026-12-20" });
  expect(entryEndBefore({ ...weekly, count: 10 }, "2026-12-21")).not.toHaveProperty("count");
  expect(entryEndBefore({ ...weekly, count: 2 }, "2027-01-04")).toEqual({ ...weekly, count: 2 });
});

test("a short word for keys", () => {
  expect(slug("Messe in München 2027!")).toBe("messe-in-munchen-2027");
  expect(slug("Straße")).toBe("strasse");
  expect(slug("!!!")).toBe("x");
});

test("moving one day of a series: only this one, this and the following, or all", async () => {
  const { entryMove, countFrom } = await import("./calendar");
  const weekly: EntryData = { ...base, repeat: "weekly" }; // Mondays from 7 December, 09:00
  const days = (e: EntryData | null) => (e ? entryDays(e, "2026-12-01", "2027-01-31") : []);

  // Only this one: the Monday is left out of the series, a single date stands on Wednesday at 11:00.
  const one = entryMove(weekly, "2026-12-14", "2026-12-16", "11:00", "one");
  expect(one.keep?.except).toEqual(["2026-12-14"]);
  expect(one.add).toEqual({ calendar: "team", title: "Planning", date: "2026-12-16", time: "11:00" });

  // All: the series now runs on Wednesdays, from the Wednesday after its first Monday.
  const all = entryMove(weekly, "2026-12-14", "2026-12-16", null, "all");
  expect(all.add).toBeNull();
  expect(days(all.keep).slice(0, 3)).toEqual(["2026-12-09", "2026-12-16", "2026-12-23"]);
  expect(all.keep).toMatchObject({ time: "09:00", weekdays: [3] });

  // This and the following: Mondays until the 20th, Wednesdays from the 23rd.
  const following = entryMove(weekly, "2026-12-21", "2026-12-23", "09:00", "following");
  expect(days(following.keep)).toEqual(["2026-12-07", "2026-12-14"]);
  expect(days(following.add).slice(0, 2)).toEqual(["2026-12-23", "2026-12-30"]);

  // A count is shared: of six, two happened, four follow.
  expect(countFrom({ ...weekly, count: 6 }, "2026-12-21")).toBe(2 + 2);
  expect(entryMove({ ...weekly, count: 6 }, "2026-12-21", "2026-12-22", null, "following").add?.count).toBe(4);

  // A single date simply moves, and all day stays all day unless a time is given; a long one keeps its length.
  const fair: EntryData = { calendar: "f", title: "Fair", date: "2027-03-12", endDate: "2027-03-14" };
  expect(entryMove(fair, "2027-03-12", "2027-03-19", null, "all").keep).toEqual({ ...fair, date: "2027-03-19", endDate: "2027-03-21" });
  expect(entryMove({ ...base }, "2026-12-07", "2026-12-08", "", "all").keep).not.toHaveProperty("time");
});
