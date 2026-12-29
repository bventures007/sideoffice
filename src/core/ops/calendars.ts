import { CALENDAR_LIMITS, type CalendarSource, slug as shortWord, type EntryData, entryDays, entrySpan, addDays, entrySkip, entryEndBefore, entryMove, daysBetween, entryOnce, countFrom } from "../calendar";
import { getDb, schema as s } from "@/db";
import { eq, and, count, sql, inArray } from "drizzle-orm";
import { localDate } from "../schedule";
import { type Ctx, OpsError, act, msg, sameData } from "./base";
import { getWorkspace } from "./workspace";
import { clock } from "./operator";
import { journalWrite } from "./journal";
import { contractAddTemplates, contractGet, recordGet, recordRemove, recordUpsert } from "./records";
import { itemCreate } from "./desk";
import { projectGet, projectList } from "./projects";
import { roleList } from "./skills";

// ---------- Calendars: the company's own, shown in the timetable beside the work ----------

const CALENDAR_KEY = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const CALENDAR_SPAN_DAYS = CALENDAR_LIMITS.spanDays;

export type CalendarInput = { key?: string; name: string; description?: string; tone?: number; projectId?: string | null; shows?: CalendarSource[] };

export async function calendarList(workspaceId: string) {
  const db = await getDb();
  const [rows, projects] = await Promise.all([db.select().from(s.calendars).where(eq(s.calendars.workspaceId, workspaceId)).orderBy(s.calendars.createdAt), projectList(workspaceId)]);
  return rows.map((c) => {
    const p = c.projectId ? projects.find((x) => x.id === c.projectId) : null;
    return { ...c, project: p ? { id: p.id, title: p.title, status: p.status } : null };
  });
}

export async function calendarGet(workspaceId: string, key: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.calendars).where(and(eq(s.calendars.workspaceId, workspaceId), eq(s.calendars.key, key)));
  if (!row) throw new OpsError(`Calendar "${key}" does not exist. Use timetable_calendar_list to see the calendars.`);
  return row;
}

/** What a calendar shows of other objects must name a contract that exists and fields it has. */
async function calendarSourcesCheck(workspaceId: string, shows: CalendarSource[]) {
  if (shows.length > CALENDAR_LIMITS.sources) throw new OpsError(`A calendar shows at most ${CALENDAR_LIMITS.sources} kinds of objects`);
  for (const src of shows) {
    const c = await contractGet(workspaceId, src.contract).catch(() => null);
    if (!c) throw new OpsError(`Contract "${src.contract}" does not exist. Use contract_list.`);
    if (src.contract === "calendar_entry") throw new OpsError("A calendar's own entries need no source; they name the calendar in their field calendar.");
    const fields = Object.keys((c.schema as { properties?: object }).properties ?? {});
    for (const f of [src.date, src.end, src.title].filter((x): x is string => !!x)) {
      if (fields.length && !fields.includes(f)) throw new OpsError(`Contract "${src.contract}" has no field "${f}". Its fields: ${fields.join(", ")}`);
    }
  }
}

/**
 * Creates a calendar or changes one: its name, colour, the project it belongs to and what it shows of other
 * objects. Its key is its identity and never changes; a new one gets it from its name. The kind of object its
 * entries are (`calendar_entry`) comes with the first calendar.
 */
export const calendarSave = act(async function calendarSave(ctx: Ctx, input: CalendarInput) {
  const db = await getDb();
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new OpsError("A calendar needs a name");
  if (input.key && !CALENDAR_KEY.test(input.key)) throw new OpsError("A calendar's key is lower case letters, digits, - and _, at most 40");
  const existing = await db.select().from(s.calendars).where(eq(s.calendars.workspaceId, ctx.workspaceId));
  const was = input.key ? existing.find((c) => c.key === input.key) : undefined;
  if (input.projectId) await projectGet(ctx.workspaceId, input.projectId);
  const shows = input.shows ?? was?.shows ?? [];
  await calendarSourcesCheck(ctx.workspaceId, shows);
  // A new calendar takes a colour no team member and no other calendar has yet, while there is one.
  const taken = new Set([...(await roleList(ctx.workspaceId)).map((_, i) => (i % 6) + 1), ...existing.map((c) => c.tone)]);
  const free = [1, 2, 3, 4, 5, 6].find((n) => !taken.has(n));
  const tone = input.tone !== undefined ? Math.min(6, Math.max(1, Math.round(input.tone))) : (was?.tone ?? free ?? (existing.length % 6) + 1);
  const values = { name, description: (input.description ?? was?.description ?? "").slice(0, 1000), tone, projectId: input.projectId === undefined ? (was?.projectId ?? null) : input.projectId, shows };
  let key = input.key;
  if (!key) {
    const base = shortWord(name, 30);
    key = base;
    for (let n = 2; existing.some((c) => c.key === key); n++) key = `${base}-${n}`;
  }
  const [row] = was
    ? await db.update(s.calendars).set(values).where(eq(s.calendars.id, was.id)).returning()
    : await db.insert(s.calendars).values({ ...values, key, workspaceId: ctx.workspaceId, createdBy: ctx.actor }).returning();
  await contractAddTemplates(ctx, ["calendar_entry"]);
  const before = was ? { name: was.name, description: was.description, tone: was.tone, projectId: was.projectId, shows: was.shows } : null;
  await journalWrite(ctx, "decision", msg(ctx).calendarSaved(row.name), { key: row.key, ...values, before }, { type: "calendar.saved", refs: [{ kind: "calendar", key: row.key }, ...(row.projectId ? [{ kind: "project", key: row.projectId }] : [])] });
  return row;
});

/** How many entries name a calendar now. */
async function calendarEntryCount(workspaceId: string, key: string) {
  const db = await getDb();
  const [r] = await db.select({ n: count() }).from(s.recordRefs).where(and(eq(s.recordRefs.workspaceId, workspaceId), eq(s.recordRefs.kind, "calendar"), eq(s.recordRefs.key, key), eq(s.recordRefs.contract, "calendar_entry")));
  return r?.n ?? 0;
}

/**
 * Takes a calendar away. It held nothing of its own: its entries stay objects (in Books, and back as soon as a
 * calendar with the same key exists), what it was is in the journal.
 */
export const calendarRemove = act(async function calendarRemove(ctx: Ctx, key: string) {
  const db = await getDb();
  const [row] = await db.delete(s.calendars).where(and(eq(s.calendars.workspaceId, ctx.workspaceId), eq(s.calendars.key, key))).returning();
  if (!row) throw new OpsError(`Calendar "${key}" does not exist`);
  const entries = await calendarEntryCount(ctx.workspaceId, key);
  await journalWrite(ctx, "decision", msg(ctx).calendarRemoved(row.name), { key, before: { name: row.name, description: row.description, tone: row.tone, projectId: row.projectId, shows: row.shows }, entries }, { type: "calendar.removed", refs: [{ kind: "calendar", key }] });
  return { key, entries };
});

/** The co-founder's way to take a calendar away: the human may be looking at it, so it is their call. */
export const calendarRemovePropose = act(async function calendarRemovePropose(ctx: Ctx, key: string, reason: string) {
  const db = await getDb();
  const cal = await calendarGet(ctx.workspaceId, key);
  if (!reason.trim()) throw new OpsError("Say with reason why this calendar should go; the human reads it before deciding.");
  const entries = await calendarEntryCount(ctx.workspaceId, key);
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).calendarRemovalProposal(cal.name), body: [reason.trim(), msg(ctx).calendarRemovalEffect(entries)].join("\n\n"), refs: [{ kind: "calendar", key }] });
  const setupChange = { kind: "calendar.remove" as const, key };
  await db.update(s.items).set({ setupChange }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, calendar: { key, name: cal.name }, entries, reason }, { type: "calendar.removal_proposed", refs: [{ kind: "item", key: item.id }, { kind: "calendar", key }] });
  return { ...item, setupChange };
});

/** One thing a calendar shows on a day: one of its own entries, or an object it shows by one of its dates. */
export type CalendarItem = { calendar: string; kind: "entry" | "object"; contract: string; key: string; title: string; date: string; time: string | null; endDate: string | null; endTime: string | null; place: string | null; note: string | null; series: boolean; data: Record<string, unknown> };

const textOf = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);

/**
 * What the given calendars show between two days (both inclusive): their own entries, each occurrence of a
 * series on its own day, and the objects they show by a date. Read from the current state; nothing is stored.
 */
export async function calendarView(workspaceId: string, keys: string[] | null, from: string, to: string) {
  if (!ISO_DAY.test(from) || !ISO_DAY.test(to) || to < from) throw new OpsError("from and to are days as YYYY-MM-DD, from first");
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > CALENDAR_SPAN_DAYS) throw new OpsError(`Look at most ${CALENDAR_SPAN_DAYS} days at a time`);
  const db = await getDb();
  const all = await calendarList(workspaceId);
  const cals = keys ? all.filter((c) => keys.includes(c.key)) : all;
  if (!cals.length) return [];
  const items: CalendarItem[] = [];
  // Own entries: through the key index of the current state, and only those that can touch the days asked for.
  const d = sql`${s.records.data}`;
  const rows = await db
    .select({ key: s.records.key, data: s.records.data })
    .from(s.recordRefs)
    .innerJoin(s.records, and(eq(s.records.workspaceId, s.recordRefs.workspaceId), eq(s.records.contract, s.recordRefs.contract), eq(s.records.key, s.recordRefs.recordKey)))
    .where(and(
      eq(s.recordRefs.workspaceId, workspaceId), eq(s.recordRefs.contract, "calendar_entry"), eq(s.recordRefs.kind, "calendar"), inArray(s.recordRefs.key, cals.map((c) => c.key)),
      sql`(${d}->>'date') <= ${to}`,
      sql`((${d} ? 'repeat' and coalesce(${d}->>'until', '9999') >= ${from}) or coalesce(${d}->>'endDate', ${d}->>'date') >= ${from})`,
    ))
    .limit(2000);
  for (const r of rows) {
    const e = r.data as EntryData;
    for (const day of entryDays(e, from, to)) {
      const span = entrySpan(e);
      items.push({ calendar: e.calendar, kind: "entry", contract: "calendar_entry", key: r.key, title: e.title, date: day, time: e.time ?? null, endDate: span ? addDays(day, span) : null, endTime: e.endTime ?? null, place: e.place ?? null, note: e.note ?? null, series: !!e.repeat, data: e as unknown as Record<string, unknown> });
    }
  }
  // What a calendar shows of other objects: by the day one field names, up to the day another names.
  for (const cal of cals) {
    for (const src of cal.shows) {
      const start = sql`substring(${d}->>${src.date} from 1 for 10)`;
      const end = src.end ? sql`substring(coalesce(${d}->>${src.end}, ${d}->>${src.date}) from 1 for 10)` : start;
      const found = await db
        .select({ key: s.records.key, data: s.records.data })
        .from(s.records)
        .where(and(eq(s.records.workspaceId, workspaceId), eq(s.records.contract, src.contract), src.where ? sql`${d} @> ${JSON.stringify(src.where)}::jsonb` : undefined, sql`${start} <= ${to}`, sql`${end} >= ${from}`))
        .limit(500);
      for (const o of found) {
        const data = (o.data ?? {}) as Record<string, unknown>;
        const at = String(data[src.date] ?? "");
        const until = src.end ? textOf(data[src.end]) : null;
        const hhmm = /^\d{4}-\d{2}-\d{2}[T ](\d{2}:\d{2})/.exec(at)?.[1] ?? null;
        items.push({ calendar: cal.key, kind: "object", contract: src.contract, key: o.key, title: textOf(src.title ? data[src.title] : null) ?? textOf(data.title) ?? textOf(data.subject) ?? textOf(data.name) ?? textOf(data.what) ?? o.key, date: at.slice(0, 10), time: hhmm, endDate: until && until.slice(0, 10) > at.slice(0, 10) ? until.slice(0, 10) : null, endTime: null, place: null, note: null, series: false, data });
      }
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
}

/**
 * What the company's calendars hold for the coming days, for the briefing: the calendars of the whole company
 * and of running projects, from today on in the company's time zone, at most `limit` dates.
 */
export async function calendarComingUp(workspaceId: string, days = 14, limit = 40) {
  const ws = await getWorkspace(workspaceId);
  const today = localDate(clock(), ws.timezone);
  const from = `${today.y}-${String(today.m).padStart(2, "0")}-${String(today.d).padStart(2, "0")}`;
  const cals = (await calendarList(workspaceId)).filter((c) => !c.project || c.project.status === "open");
  if (!cals.length) return [];
  const items = await calendarView(workspaceId, cals.map((c) => c.key), from, addDays(from, days - 1));
  return items.slice(0, limit).map((i) => {
    const cal = cals.find((c) => c.key === i.calendar)!;
    return { calendar: cal.name, date: i.date, ...(i.time ? { time: i.time } : { allDay: true }), ...(i.endDate ? { until: i.endDate } : {}), title: i.title, ...(i.place ? { place: i.place } : {}), ...(i.kind === "object" ? { object: `${i.contract}/${i.key}` } : { entry: i.key }), ...(cal.project ? { project: { id: cal.project.id, title: cal.project.title } } : {}) };
  });
}

export type CalendarEntryInput = Omit<EntryData, "calendar"> & { calendar: string; key?: string };

/**
 * Puts an entry into a calendar or changes one: an object of `calendar_entry`, saved like any other, so the
 * journal, its versions and its files come with it. A new one gets its key from calendar, date and title.
 */
export const calendarEntrySave = act(async function calendarEntrySave(ctx: Ctx, input: CalendarEntryInput) {
  await calendarGet(ctx.workspaceId, input.calendar);
  const { key: given, ...rest } = input;
  // Empty fields are left out, so a form that sends everything stores only what was said.
  const data = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0))) as EntryData;
  let key = given;
  if (!key) {
    const base = `${input.calendar}:${input.date}-${shortWord(input.title, 24)}`;
    key = base;
    for (let n = 2; await recordGet(ctx.workspaceId, "calendar_entry", key); n++) key = `${base}-${n}`;
  }
  const saved = await recordUpsert(ctx, "calendar_entry", key, data);
  return { key, data: saved.data as EntryData };
});

async function calendarEntryGet(workspaceId: string, key: string) {
  const r = await recordGet(workspaceId, "calendar_entry", key);
  if (!r) throw new OpsError(`Calendar entry "${key}" does not exist`);
  return r.data as EntryData;
}

/** Leaves one day of a series out ("only this one"); the series stays. */
export const calendarEntrySkip = act(async function calendarEntrySkip(ctx: Ctx, key: string, day: string) {
  if (!ISO_DAY.test(day)) throw new OpsError("day is YYYY-MM-DD");
  const e = await calendarEntryGet(ctx.workspaceId, key);
  if (!e.repeat) throw new OpsError("This entry happens once; remove it instead of leaving a day out");
  await recordUpsert(ctx, "calendar_entry", key, entrySkip(e, day));
  return { key, skipped: day };
});

/** Ends a series before a day ("this one and all after"). When that is its first day, the entry goes. */
export const calendarEntryEndBefore = act(async function calendarEntryEndBefore(ctx: Ctx, key: string, day: string) {
  if (!ISO_DAY.test(day)) throw new OpsError("day is YYYY-MM-DD");
  const e = await calendarEntryGet(ctx.workspaceId, key);
  const next = entryEndBefore(e, day);
  if (!next) {
    await recordRemove(ctx, "calendar_entry", key, ctx.reason ?? msg(ctx).calendarSeriesEnded(day));
    return { key, removed: true };
  }
  await recordUpsert(ctx, "calendar_entry", key, next);
  return { key, removed: false, until: next.until ?? null };
});

export type ChangeScope = "one" | "following" | "all";
/** Empty fields are left out, so what is stored is only what was said. */
const plainEntry = (e: EntryData) => Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0))) as EntryData;

/** Writes what a change of one day came to: the entry as it stays (or its removal), and a new one beside it. */
async function calendarEntryApply(ctx: Ctx, key: string, keep: EntryData | null, add: EntryData | null, removedBecause: string) {
  if (keep) await recordUpsert(ctx, "calendar_entry", key, plainEntry(keep));
  else await recordRemove(ctx, "calendar_entry", key, ctx.reason ?? removedBecause);
  const added = add ? await calendarEntrySave(ctx, { ...plainEntry(add), key: undefined }) : null;
  return { key, removed: !keep, ...(added ? { added: added.key } : {}) };
}

/**
 * Moves one day of an entry, by dragging it in the calendar: to another day, and with a time to another time
 * ("" for all day, null to keep it). For a series `scope` says what follows: only this day (it is left out and
 * a single date stands on the new day), this and the following (the series ends before it and goes on from the
 * new day), or all of it. A single date simply moves.
 */
export const calendarEntryMove = act(async function calendarEntryMove(ctx: Ctx, key: string, day: string, to: string, time: string | null, scope: ChangeScope) {
  if (!ISO_DAY.test(day) || !ISO_DAY.test(to)) throw new OpsError("day and to are YYYY-MM-DD");
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new OpsError("time is HH:MM");
  const e = await calendarEntryGet(ctx.workspaceId, key);
  const { keep, add } = entryMove(e, day, to, time, scope);
  const done = await calendarEntryApply(ctx, key, keep, add, msg(ctx).calendarSeriesEnded(day));
  const after = ((await recordGet(ctx.workspaceId, "calendar_entry", key))?.data as EntryData | undefined) ?? null;
  return { ...done, undo: { key, before: e, after, added: done.added ?? null } satisfies CalendarMoveUndo };
});

/** `added` is the entry the move put beside the series, for "only this day" and "this and the following". */
export type CalendarMoveUndo = { key: string; before: EntryData; after: EntryData | null; added: string | null };

/** Takes a move back ("Undo" after a drop): the entry is as before it, and what the move put beside it goes. Only while nothing else changed it. */
export const calendarEntryMoveUndo = act(async function calendarEntryMoveUndo(ctx: Ctx, { key, before, after, added }: CalendarMoveUndo) {
  const current = ((await recordGet(ctx.workspaceId, "calendar_entry", key))?.data as EntryData | undefined) ?? null;
  if (!sameData(current, after)) throw new OpsError(msg(ctx).moveUndoLate);
  if (added && (await recordGet(ctx.workspaceId, "calendar_entry", added))) await recordRemove(ctx, "calendar_entry", added, ctx.reason ?? msg(ctx).moveUndone);
  await recordUpsert(ctx, "calendar_entry", key, before);
  return { key };
});

/**
 * Changes one day of an entry from its form, which shows that day (`day`) as it is: only this day, this and the
 * following, or all of the series. For all, the series keeps its rhythm and moves by as many days as the date
 * in the form moved. A single date is changed as it is.
 */
export const calendarEntryChange = act(async function calendarEntryChange(ctx: Ctx, key: string, day: string, scope: ChangeScope, input: EntryData) {
  if (!ISO_DAY.test(day)) throw new OpsError("day is YYYY-MM-DD");
  const e = await calendarEntryGet(ctx.workspaceId, key);
  const next: EntryData = { ...input, calendar: e.calendar, ...(e.project && !input.project ? { project: e.project } : {}) };
  const length = next.endDate && next.endDate > next.date ? daysBetween(next.date, next.endDate) : 0;
  const from = (start: string): EntryData => ({ ...next, date: start, endDate: length ? addDays(start, length) : undefined });
  if (!e.repeat) return calendarEntryApply(ctx, key, next, null, "");
  if (scope === "one") return calendarEntryApply(ctx, key, entrySkip(e, day), entryOnce(next), "");
  if (scope === "all" || day <= e.date) return calendarEntryApply(ctx, key, from(addDays(e.date, daysBetween(day, next.date))), null, "");
  // This and the following: the old series ends before the day, the changed one begins where the form says.
  const rest = countFrom(e, day);
  const tail: EntryData = { ...next, ...(next.count && next.count === e.count && rest !== null ? { count: rest } : {}), ...(next.except ? { except: next.except.filter((x) => x >= next.date) } : {}) };
  return calendarEntryApply(ctx, key, entryEndBefore(e, day), rest === 0 ? null : tail, msg(ctx).calendarSeriesEnded(day));
});

/** Takes an entry out of its calendar, with every day of its series. The journal keeps it. */
export const calendarEntryRemove = act(async function calendarEntryRemove(ctx: Ctx, key: string) {
  await calendarEntryGet(ctx.workspaceId, key);
  return recordRemove(ctx, "calendar_entry", key, ctx.reason ?? msg(ctx).calendarEntryRemoved);
});
