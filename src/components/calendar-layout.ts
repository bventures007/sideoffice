/** This many entries that start at the same minute are shown as one in the hours, which opens the list of them. */
export const BUNDLE_AT = 3;

/**
 * How the entries of one day share its column in the week view, as calendars do it: entries that overlap,
 * directly or through others in between, form a group; each takes the first column that is free at its start,
 * and every entry of a group is as wide as the group has columns. So an entry is never covered, and entries
 * that only follow one another keep the full width. Times are minutes of the day; `end` is where it stops.
 */
export function layoutDay<T extends { start: number; end: number }>(items: T[]): (T & { col: number; cols: number })[] {
  const sorted = items.map((item, i) => ({ item, i })).sort((a, b) => a.item.start - b.item.start || b.item.end - a.item.end || a.i - b.i);
  const out: (T & { col: number; cols: number })[] = new Array(items.length);
  let group: { at: number; col: number }[] = [];
  let ends: number[] = []; // per column: where its last entry stops
  let groupEnd = -Infinity;
  const close = () => {
    for (const g of group) out[g.at] = { ...items[g.at], col: g.col, cols: ends.length };
    group = [];
    ends = [];
  };
  for (const { item, i } of sorted) {
    if (item.start >= groupEnd) close();
    let col = ends.findIndex((end) => end <= item.start);
    if (col < 0) { col = ends.length; ends.push(item.end); } else ends[col] = item.end;
    group.push({ at: i, col });
    groupEnd = Math.max(groupEnd === -Infinity ? item.end : groupEnd, item.end);
  }
  close();
  return out;
}

const clocks = new Map<string, Intl.DateTimeFormat>();
/** The wall clock in a time zone as "2026-12-24 09:05", to the minute. */
export function clockIn(timeZone: string, at = new Date()): string {
  let clock = clocks.get(timeZone);
  if (!clock) clocks.set(timeZone, clock = new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }));
  const p = Object.fromEntries(clock.formatToParts(at).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}
