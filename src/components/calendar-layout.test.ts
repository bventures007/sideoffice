import { expect, test } from "vitest";
import { clockIn, layoutDay } from "./calendar-layout";

const at = (hhmm: string, minutes = 45) => {
  const start = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
  return { start, end: start + minutes };
};
const cols = (list: { start: number; end: number }[]) => layoutDay(list).map((x) => `${x.col}/${x.cols}`);

test("entries that only follow one another keep the whole width", () => {
  expect(cols([at("07:00"), at("08:00"), at("09:00")])).toEqual(["0/1", "0/1", "0/1"]);
});

test("a chain of half hours shares two columns, not five", () => {
  // The Monday morning that used to be squeezed: every half hour from 07:00 to 09:00.
  expect(cols([at("07:00"), at("07:30"), at("08:00"), at("08:30"), at("09:00")])).toEqual(["0/2", "1/2", "0/2", "1/2", "0/2"]);
});

test("entries at the same time sit side by side, and a later group starts afresh", () => {
  expect(cols([at("09:00"), at("09:00"), at("09:00"), at("12:00")])).toEqual(["0/3", "1/3", "2/3", "0/1"]);
});

test("a long date holds its column while short ones pass beside it", () => {
  // A meeting from 10:00 to 12:00 and work at 10:00 and 11:00.
  expect(cols([at("10:00", 120), at("10:00"), at("11:00")])).toEqual(["0/2", "1/2", "1/2"]);
});

test("the order of the input is kept in the output", () => {
  const out = layoutDay([at("11:00"), at("09:00")]);
  expect(out.map((x) => x.start)).toEqual([660, 540]);
});

test("the line for now follows the company's clock, over midnight too", () => {
  expect(clockIn("Europe/Berlin", new Date("2026-12-24T08:05:59Z"))).toBe("2026-12-24 09:05");
  expect(clockIn("Europe/Berlin", new Date("2026-12-24T23:00:00Z"))).toBe("2026-12-25 00:00");
  expect(clockIn("America/New_York", new Date("2026-07-01T03:30:00Z"))).toBe("2026-06-30 23:30");
});
