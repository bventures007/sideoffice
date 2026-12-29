import { expect } from "vitest";
import * as ops from "../ops";

/**
 * Each entry of a demo company's own timetable, as it stood when the company was built: its last run is reported with
 * what the story says; the only one that may have come due after that is the one still at work, due within the hour.
 * An entry the story leaves without a report stands there without a run.
 */
export async function timetableReported(id: string, entries: { title: { de: string }; summary?: { de: string } }[], builtAt: number) {
  // Two days back: the run before the one at work is a day older, and a day has 25 hours when the clocks go back.
  const due = await ops.scheduleOccurrences(id, new Date(builtAt - 2 * 86400_000), new Date());
  for (const e of entries) {
    const times = due.filter((o) => o.title === e.title.de);
    expect(times.length, e.title.de).toBeGreaterThan(0);
    const last = times.findLastIndex((o) => o.run?.status === "done");
    expect(times[last]?.run?.summary, e.title.de).toBe(e.summary?.de);
    if (!e.summary) expect(times.filter((o) => o.run), e.title.de).toEqual([]);
    // What came due while the company was being built is not part of its story yet.
    else for (const o of times.slice(last + 1).filter((o) => o.dueAt.getTime() < builtAt)) {
      expect(o.run?.status, e.title.de).toBe("running");
      expect(builtAt - o.dueAt.getTime(), e.title.de).toBeLessThan(3600_000);
    }
  }
  // At most one is at work, and it is the latest that came due.
  const begun = due.filter((o) => o.run);
  const running = begun.filter((o) => o.run?.status === "running");
  expect(running.length).toBeLessThanOrEqual(1);
  for (const o of running) expect(o.dueAt.getTime(), o.title).toBe(Math.max(...begun.map((x) => x.dueAt.getTime())));
  return running.map((o) => o.title);
}
