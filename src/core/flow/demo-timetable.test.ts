import { expect, test, vi } from "vitest";
import * as ops from "../ops";
import { zonedToUtc } from "../schedule";
import { timetableReported } from "./demo-timetable";
import "./setup";

test("A sandbox's own timetable is reported whatever the minute it is built: just before, at and after each entry's time", async () => {
  const { DEMO_COMPANIES } = await import("../demo-companies");
  const { timetable } = DEMO_COMPANIES.photo_channel;
  // A winter's day in Berlin. Each build takes seconds, so two entries stand for the rest: one whose member is free and
  // is at work on it once due (10:30), one whose member already sits at a task (08:00). DEMO_TIMES=all, or some times
  // with commas between, builds around those instead: for a change to the timetable or to how its runs are reported.
  const around = (time: string) => [-60_000, 0, 60_000].map((d) => Date.parse(`2026-12-22T${time}:00+01:00`) + d);
  const asked = process.env.DEMO_TIMES;
  const times = asked === "all" ? timetable!.map((e) => e.time) : (asked?.split(",") ?? ["10:30", "08:00"]);
  const moments = times.flatMap(around);
  // The day the clocks went back: the last run of an entry is up to 25 hours old.
  if (!asked) moments.push(Date.parse("2026-10-25T10:29:00+01:00"));
  const atWork = new Set<string>();
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    for (const [n, moment] of moments.entries()) {
      vi.setSystemTime(moment);
      const user = { id: `u-hour-${n}` };
      const play = await ops.playgroundCreate(user, "de", "photo_channel");
      try {
        for (const title of await timetableReported(play.id, timetable!, moment)) atWork.add(title);
      } catch (e) {
        throw new Error(`Built at ${new Date(moment).toISOString()}: ${(e as Error).message}`, { cause: e });
      }
      await ops.playgroundRemove(user.id);
    }
  } finally {
    vi.useRealTimers();
  }
  // The case that is easy to miss is among them: an entry due within the hour, still at work.
  if (times.includes("10:30")) expect([...atWork]).toContain("Shorts zum nächsten Video schneiden");
}, 240_000);

test("An example's own timetable is told at any hour: the entry that just came due is at work for an hour, then reported", async () => {
  const { DEMO_COMPANIES } = await import("../demo-companies");
  const c = DEMO_COMPANIES.photo_channel!;
  const shorts = c.timetable!.find((e) => e.time === "10:30")!.title.de;
  const yesterday = new Date(Date.now() - 86400_000);
  try {
    for (const [n, [h, min, working]] of ([[10, 35, [shorts]], [11, 35, []]] as [number, number, string[]][]).entries()) {
      const now = zonedToUtc(yesterday.getUTCFullYear(), yesterday.getUTCMonth() + 1, yesterday.getUTCDate(), h, min, "Europe/Berlin");
      vi.useFakeTimers({ toFake: ["Date"], now });
      const play = await ops.playgroundCreate({ id: `u-example-hour-${n}` }, "de", "photo_channel");
      expect(await timetableReported(play.id, c.timetable!, now.getTime()), `${h}:${min}`).toEqual(working);
    }
  } finally {
    vi.useRealTimers();
  }
});
