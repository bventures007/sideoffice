// Paging for the agent's list tools. An AI's app may cut a long tool result, so a list comes a page at a time
// (limit, cursor; nextCursor while more is there) and long texts in it are cut unless asked for whole (full).
import { z } from "zod";

export const PAGING = { limit: 50, max: 200, textChars: 300 } as const;

export const pageArgs = {
  limit: z.number().int().min(1).max(PAGING.max).optional().describe(`how many at most (default ${PAGING.limit})`),
  cursor: z.string().max(40).optional().describe("nextCursor of the page before, for the next page"),
  full: z.boolean().optional().describe(`long texts whole instead of cut at ${PAGING.textChars} characters`),
};

export type PageArgs = { limit?: number; cursor?: string; full?: boolean };

/** The offset a cursor stands for (an opaque string to the AI; a number to us). */
export const cursorOffset = (cursor?: string) => {
  const n = cursor && /^o[0-9a-z]+$/.test(cursor) ? parseInt(cursor.slice(1), 36) : 0;
  return Number.isFinite(n) && n > 0 ? n : 0;
};
export const cursorAt = (offset: number) => `o${offset.toString(36)}`;

/** A text cut short, marked so the AI knows to ask with full. */
export const cutText = (text: unknown, full?: boolean, chars: number = PAGING.textChars) =>
  !full && typeof text === "string" && text.length > chars ? `${text.slice(0, chars).trimEnd()}… (cut; full: true for the whole text)` : text;

/** One page of a list that is already in memory, with the named text fields cut. */
export function pageOf<T extends object>(list: T[], a: PageArgs, texts: (keyof T)[] = []) {
  const offset = cursorOffset(a.cursor);
  const limit = a.limit ?? PAGING.limit;
  const items = list.slice(offset, offset + limit).map((x) => (texts.length && !a.full ? { ...x, ...Object.fromEntries(texts.map((f) => [f, cutText(x[f], false)])) } : x));
  return { items, total: list.length, ...(offset + limit < list.length ? { nextCursor: cursorAt(offset + limit) } : {}) };
}

/**
 * The most any tool answer may hold, in bytes of its text. An AI's app cuts a long result somewhere (20 KB was seen,
 * and some cut lower) and then loses what came last, so the server keeps every answer under this itself: what is
 * cut is cut here, said in `_cut`, and the AI can ask for less.
 */
export const ANSWER = { maxBytes: 14_000 } as const;

const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v, null, 1) ?? "", "utf8");

/** Keys whose text is an instruction to the AI (what to do about it): never cut, or the AI sees a gap and not what to do. */
const UNCUT_KEYS = new Set(["do"]);

const cutStrings = (v: unknown, chars: number): unknown =>
  typeof v === "string" ? (v.length > chars ? `${v.slice(0, chars).trimEnd()}… (cut at ${chars} of ${v.length} characters)` : v)
  : Array.isArray(v) ? v.map((x) => cutStrings(x, chars))
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, UNCUT_KEYS.has(k) && typeof x === "string" ? x : cutStrings(x, chars)]))
  : v;

// The longest list in an answer (by its size), with where it is, to be cut first.
function largestList(v: unknown, path = ""): { path: string; list: unknown[]; size: number; set: (l: unknown[]) => void } | null {
  let best: ReturnType<typeof largestList> = null;
  const visit = (x: unknown, p: string, set: (l: unknown[]) => void) => {
    if (Array.isArray(x)) {
      if (x.length > 1) {
        const size = bytes(x);
        if (!best || size > best.size) best = { path: p || "(answer)", list: x, size, set };
      }
      x.forEach((y, i) => y && typeof y === "object" && visit(y, `${p}[${i}]`, (l) => { x[i] = l; }));
    } else if (x && typeof x === "object") {
      for (const [k, y] of Object.entries(x)) if (y && typeof y === "object") visit(y, p ? `${p}.${k}` : k, (l) => { (x as Record<string, unknown>)[k] = l; });
    }
  };
  visit(v, path, () => {});
  return best;
}

/**
 * One page of a list made as large as fits in one answer: the page is made smaller until the answer built from it
 * (`wrap`) fits `ANSWER.maxBytes`, so no item is dropped by `fitAnswer` and `nextCursor` goes on from the last item
 * sent. Long texts are cut as in `pageOf`; a single item too long on its own is still left to `fitAnswer`.
 */
export function pageFit<T extends object, R>(list: T[], a: PageArgs, texts: (keyof T)[], wrap: (page: ReturnType<typeof pageOf<T>>) => R): R {
  let limit = a.limit ?? PAGING.limit;
  for (;;) {
    const out = wrap(pageOf(list, { ...a, limit }, texts));
    if (limit <= 1 || bytes(out) <= ANSWER.maxBytes - 600) return out;
    limit = Math.max(1, Math.floor(limit * 0.7));
  }
}

/** What a tool's answer may keep whole and what it says to ask for instead (`fitAnswer`). */
export type FitOptions = {
  /** Top-level keys never cut (the briefing's instructions); the rest is fitted around them. */
  keep?: readonly string[];
  /** How to ask for less with this tool, said where something was cut. */
  askLess?: string;
  /** Where a top-level key can be fetched whole: such keys are left out whole, largest first, before any text is cut. */
  elsewhere?: (key: string, answer: Record<string, unknown>) => string | undefined;
};

const ASK_LESS = "Ask for less: a narrower query, limit and cursor, or one item by its id.";

/**
 * An answer made to fit `ANSWER.maxBytes`: first long texts are cut, from long to short, then the longest lists are
 * shortened from the end. What was cut is said in `_cut`, first in the answer, so nothing cut passes as whole.
 * What `keep` names stays whole, unless it alone would leave no room for the rest.
 */
export function fitAnswer(value: unknown, max: number = ANSWER.maxBytes, opts: FitOptions = {}): unknown {
  if (bytes(value) <= max) return value;
  // As it will be sent: dates as text, so cutting never turns one into an empty object.
  const plain = JSON.parse(JSON.stringify(value)) as unknown;
  const keep = opts.keep ?? [];
  if (keep.length && plain && typeof plain === "object" && !Array.isArray(plain)) {
    const v = plain as Record<string, unknown>;
    const kept = Object.fromEntries(Object.entries(v).filter(([k]) => keep.includes(k)));
    if (Object.keys(kept).length && bytes(kept) <= max - 2000) {
      const rest = Object.fromEntries(Object.entries(v).filter(([k]) => !keep.includes(k)));
      const room = max - bytes(kept);
      // What can be fetched whole elsewhere is left out whole, largest first, so no text of it arrives cut.
      const left: string[] = [];
      while (opts.elsewhere && bytes(rest) > room - 600) {
        const big = Object.keys(rest).filter((k) => opts.elsewhere!(k, v)).sort((a, b) => bytes(rest[b]) - bytes(rest[a]))[0];
        if (!big) break;
        left.push(`${big} (${opts.elsewhere(big, v)})`);
        delete rest[big];
      }
      const leftNote = left.length ? `Left out whole to stay under ${Math.round(max / 1000)} KB, nothing in it cut: ${left.join(", ")}; fetch them there.` : null;
      const fitted = fitShape(rest, room, max, opts.askLess) as Record<string, unknown>;
      if (leftNote) fitted._cut = fitted._cut ? `${leftNote} ${fitted._cut}` : leftNote;
      const { _cut, ...others } = fitted;
      return { ...(_cut ? { _cut } : {}), ...Object.fromEntries(Object.keys(v).filter((k) => k in kept || k in others).map((k) => [k, k in kept ? kept[k] : others[k]])), ...("preview" in others && !("preview" in v) ? { preview: others.preview } : {}) };
    }
  }
  return fitShape(plain, max, max, opts.askLess);
}

// Fits a plain value into `room` bytes; `said` is the ceiling the note names (the whole answer's, not the room left).
function fitShape(value: unknown, room: number, said: number, askLess = ASK_LESS): unknown {
  const max = room;
  if (bytes(value) <= max) return value;
  const notes: string[] = [];
  let v: unknown = value;
  for (const chars of [4000, 2000, 1000, 500, 250]) {
    v = cutStrings(value, chars);
    if (bytes(v) <= max - 600) { notes.push(`long texts cut at ${chars} characters`); break; }
  }
  if (bytes(v) > max - 600) {
    if (!notes.length) notes.push("long texts cut at 250 characters");
    // Held in a box so a list that is the whole answer can be shortened too.
    const box = { answer: structuredClone(v) };
    for (let round = 0; round < 40 && bytes(box) > max - 600; round++) {
      const l = largestList(box);
      if (!l) break;
      // The most items of that list that still fit, found by halving.
      let lo = 1, hi = l.list.length - 1;
      const all = l.list;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        l.set(all.slice(0, mid));
        if (bytes(box) <= max - 600) lo = mid; else hi = mid - 1;
      }
      l.set(all.slice(0, lo));
      notes.push(`${l.path.replace(/^answer\.?/, "") || "the list"}: the first ${lo} of ${all.length}`);
    }
    v = box.answer;
  }
  const cut = `This answer was cut to stay under ${Math.round(said / 1000)} KB (apps cut long results and lose the end): ${notes.join("; ")}. ${askLess}`;
  if (bytes(v) > max - 600) {
    // Nothing left to shorten by its shape: the start of it as text, as much as fits.
    let n = max - 1200;
    const text = JSON.stringify(v);
    while (n > 0 && bytes({ _cut: cut, preview: text.slice(0, n) }) > max) n -= 500;
    return { _cut: cut, preview: text.slice(0, n) };
  }
  return Array.isArray(v) ? { _cut: cut, items: v } : v && typeof v === "object" ? { _cut: cut, ...v } : { _cut: cut, value: v };
}

/**
 * An answer made of lists (a briefing part) a page at a time instead of cut: each list, up to two levels deep, keeps
 * whole items from where the cursor says, as many as fit in `max` together, and `nextCursor` says where every list
 * goes on. No text is cut here; an item too long on its own is left to `fitAnswer`.
 */
export function pageWhole(value: Record<string, unknown>, max: number = ANSWER.maxBytes, cursor?: string): Record<string, unknown> {
  let from: Record<string, number> = {};
  if (cursor) {
    try { from = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as Record<string, number>; } catch { from = {}; }
  }
  const out = JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
  type Slot = { path: string; all: unknown[]; set: (v: unknown[]) => void };
  const slots: Slot[] = [];
  const walk = (o: Record<string, unknown>, prefix: string, depth: number) => {
    for (const [k, v] of Object.entries(o)) {
      const path = prefix ? `${prefix}.${k}` : k;
      if (Array.isArray(v)) slots.push({ path, all: v.slice(from[path] ?? 0), set: (x) => { o[k] = x; } });
      else if (v && typeof v === "object" && depth < 1) walk(v as Record<string, unknown>, path, depth + 1);
    }
  };
  walk(out, "", 0);
  for (const sl of slots) sl.set(sl.all);
  const room = max - 800;
  const kept = new Map(slots.map((sl) => [sl.path, sl.all.length]));
  // The longest list gives up items from its end first, until the whole fits; each keeps at least one.
  for (let round = 0; round < 200 && bytes(out) > room; round++) {
    const largest = slots.filter((sl) => kept.get(sl.path)! > 1).reduce<Slot | null>((m, sl) => (!m || bytes(sl.all.slice(0, kept.get(sl.path))) > bytes(m.all.slice(0, kept.get(m.path))) ? sl : m), null);
    if (!largest) break;
    const n = kept.get(largest.path)!;
    const next = Math.max(1, Math.floor(n * 0.75));
    kept.set(largest.path, next);
    largest.set(largest.all.slice(0, next));
  }
  const rest = slots.filter((sl) => kept.get(sl.path)! < sl.all.length);
  if (!rest.length) return out;
  const nextFrom = { ...from };
  for (const sl of rest) nextFrom[sl.path] = (from[sl.path] ?? 0) + kept.get(sl.path)!;
  // Lists already through stay through on the next page.
  for (const sl of slots) if (!rest.includes(sl)) nextFrom[sl.path] = (from[sl.path] ?? 0) + sl.all.length;
  return {
    _page: `A page of this part, nothing in it cut: ${rest.map((sl) => `${sl.path} ${(from[sl.path] ?? 0) + 1}–${(from[sl.path] ?? 0) + kept.get(sl.path)!} of ${(from[sl.path] ?? 0) + sl.all.length}`).join(", ")}. The same call with cursor: nextCursor gives the next page.`,
    ...out,
    nextCursor: Buffer.from(JSON.stringify(nextFrom), "utf8").toString("base64url"),
  };
}
