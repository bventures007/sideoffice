"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Check, CircleAlert, Flag, ListChecks, Minus, X } from "lucide-react";
import { moveCalendarEntry, moveSchedule, type MoveUndo, toggleSchedule, undoMove } from "@/app/(app)/actions";
import { ActionForm, toast } from "./ActionForm";
import { ScheduleForm } from "./ScheduleForm";
import { EntryActions, EntryForm } from "./CalendarForms";
import { Tabs } from "./Tabs";
import { BUNDLE_AT, clockIn, layoutDay } from "./calendar-layout";
import type { EntryData } from "@/core/calendar";

export type CalendarDay = { iso: string; weekday: string; label: string; number: number; inPeriod: boolean; today: boolean };
export type CalendarEntry = { id: string; /** The team member it runs with, or "" for none. */ role: string; date: string; time: string; when: string; title: string; sub: string; status: string; statusLabel: string; notable: string | null; /** Where the run did not follow its skill, or null. */ deviation: string | null; summary: string | null; runId: string | null; past: boolean; /** For a time without a report: why, or that it is still awaited; what helps; and whether that is waking the AI. */ hint: string | null; fix: string | null; wake: boolean };
/** The series behind an entry: what a click on it shows, and what can be changed. */
export type CalendarPlan = { id: string; title: string; instructions: string; agent: string; roleKey: string | null; skillKey: string | null; skillName: string | null; accountKeys: string[]; accountNames: string[]; /** Where the work still runs when taken over and not yet moved here. */ runsIn: string | null; /** For the entry that runs the sync: how the sync stands now, in one line. */ sync: string | null; managed: boolean; active: boolean; rule: string; recurrence: React.ComponentProps<typeof ScheduleForm>["initial"] };
/** A calendar one can hide: a team member with its colour. */
export type CalendarLane = { key: string; name: string; tone: string };
/** A day that belongs to a project: the day it should be finished, or the day of one step. */
export type CalendarMark = { date: string; kind: "project" | "step"; title: string; sub: string; done: boolean; late: boolean };
/** A calendar of the company's own, with its colour. */
export type CalendarOwn = { key: string; name: string; tone: string; tint: string };
/** A day in one of those calendars: one of its own entries (one day of a series), or an object it shows by a date. */
export type CalendarDate = { calendar: string; kind: "entry" | "object"; key: string; kindLabel: string; title: string; date: string; time: string | null; endDate: string | null; endTime: string | null; place: string | null; note: string | null; series: boolean; rule: string | null; entry: EntryData | null; href: string | null };
type DateTexts = { /** For the days in a date's card. */ locale: string; moveWhich: string; scopes: Record<string, string>; calendars: string; allDay: string; repeats: string; place: string; note: string; object: string; openObject: string; kinds: Record<string, string> };
type EntryFormProps = Omit<React.ComponentProps<typeof EntryForm>, "at" | "entry">;
type FilterTexts = { label: string; team: string; all: string; state: string; open: string; notable: string; done: string; also: string; projects: string; paused: string; projectDue: string; step: string };
type FormProps = Omit<React.ComponentProps<typeof ScheduleForm>, "initial" | "entry">;
type Texts = { newAt: string; close: string; hint: string; /** After a move: the button that takes it back, and that it was. */ undo: string; undone: string; more: (n: number) => string; /** For entries that start at the same minute and are shown as one, with "{n}". */ bundle: string };

const HOUR = 60; // pixels per hour in the week view; an entry is lower than that (with its report's line), so entries an hour apart never touch
/** What it takes to pick an entry up, so none is moved by accident: a finger or pen rests on it first (moving before that scrolls), a mouse travels a few pixels. */
const LIFT = { holdMs: 350, slip: 8, travel: 8 };
const KEEP_TIME = HOUR / 4; // moved less than this up or down, in pixels, an entry keeps its time and only changes the day
const SLOT_MINUTES = 45; // what an entry without an end takes of the column: about as high as it is drawn
/** A run that ended badly: no report, begun and never reported, or failed. */
const troubled = (e: CalendarEntry) => e.status === "missed" || e.status === "failed" || e.status === "unfinished";
/** How a run that is over ended, at a glance: a tick for one reported cleanly, a mark for one out of the ordinary,
 * a warning for one without a report or that failed, a dash for one skipped; what lies ahead has none. */
function everyFewSeconds(tick: () => void) {
  const timer = setInterval(tick, 5000);
  document.addEventListener("visibilitychange", tick); // a tab in the background is slowed down; coming back it is right at once
  return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
}

function markOf(e: CalendarEntry) {
  if (troubled(e)) return <CircleAlert size={12} className="shrink-0 text-danger" aria-hidden />;
  if (e.status === "done") return e.notable || e.deviation ? <CircleAlert size={12} className="shrink-0 text-accent" aria-hidden /> : <Check size={12} className="shrink-0 text-ok" aria-hidden />;
  if (e.status === "skipped") return <Minus size={12} className="shrink-0 text-mute" aria-hidden />;
  return null;
}
const tone: Record<string, string> = { done: "text-ok", running: "text-accent", planned: "text-mute", missed: "text-danger", failed: "text-danger", skipped: "text-mute", paused: "text-mute", unfinished: "text-danger", due: "text-mute", waiting: "text-mute", compared: "text-mute" };

// What the calendar shows is a matter of this device: kept in the browser, never in the account. Stored are
// the team members and states picked (none picked means all of them) and the two switches that differ from
// the start, where projects show and paused entries do not.
const KEY = "timetable.show";
const listeners = new Set<() => void>();
let memory: string | null = null; // holds the choice where the browser refuses storage
const read = () => {
  if (memory !== null) return memory;
  try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; }
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => { listeners.delete(fn); window.removeEventListener("storage", fn); };
};
/** Switches one key, or with none clears the group; `group` names the keys of a group that is picked, which goes back to showing all once every one is picked. */
function flip(key: string | null, group?: string[], only = false) {
  const set = new Set(read().split("\n").filter(Boolean));
  if (only || key === null) for (const k of group ?? []) set.delete(k);
  if (key !== null && only) set.add(key);
  else if (key !== null && !set.delete(key)) set.add(key);
  if (group && group.every((k) => set.has(k))) for (const k of group) set.delete(k);
  const next = [...set].join("\n");
  try { localStorage.setItem(KEY, next); } catch { memory = next; }
  listeners.forEach((fn) => fn());
}
/** Which of the three states an entry counts as: something to look at, finished, or still open. */
const stateOf = (e: CalendarEntry) => (e.notable || e.deviation || e.status === "failed" || e.status === "unfinished" ? "notable" : e.status === "done" || e.status === "skipped" ? "done" : "open");
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * The timetable as a calendar: a week with its hours, or a month. An entry without a report can be dragged to
 * another day or time, which moves the series behind it; a click on free space starts a new entry there.
 */
type DetailTexts = { sync: string; wake: string; fromSkill: string; details: string; repeats: string; by: string; skill: string; instructions: string; none: string; report: string; notable: string; deviation: string; openRun: string; changes: string; managed: string; toSkill: string; accounts: string; runsIn: string; edit: string; pause: string; paused: string };

export function Calendar({ open, now, timeZone, only, view, remember, days, entries, lanes, marks, some, f, plans, form, t, d, calendars, dates, entryForm, dt }: { /** The company's wall clock when the page was made (`clockIn`); from then on the browser keeps it, in the company's time zone. */ now: string; timeZone: string; /** An entry a link names (`?o=`): opened at once, ready to change. */ open?: CalendarEntry; /** A team member's key from a link (`?m=`): the timetable then shows that member alone, as if picked by hand. */ only?: string; /** The hours of the days given (one, three or seven), or a month of days. */ view: "hours" | "month"; /** The view as the page names it, kept on this device so the timetable opens in it next time; only when it was picked. */ remember?: { cookie: string; view: string }; days: CalendarDay[]; entries: CalendarEntry[]; lanes: CalendarLane[]; marks: CalendarMark[]; /** Whether there is anything the two extra ticks would show. */ some: { projects: boolean; paused: boolean }; f: FilterTexts; plans: CalendarPlan[]; form: FormProps; t: Omit<Texts, "more"> & { more: string }; d: DetailTexts; calendars: CalendarOwn[]; dates: CalendarDate[]; entryForm: EntryFormProps; dt: DateTexts }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<{ date: string; time: string } | null>(null);
  const [shown, setShown] = useState<CalendarEntry | null>(open ?? null);
  const [bundled, setBundled] = useState<{ when: string; entries: CalendarEntry[] } | null>(null);
  const [shownDate, setShownDate] = useState<{ date: CalendarDate; day: string } | null>(null);
  // Dragging a date of a calendar: where it is over (a time, "" on the row for all day, null in the month), and,
  // for a day of a series, the move waiting for the answer which days it means.
  type DateOver = { date: string; time: string | null };
  const [dateDrag, setDateDrag] = useState<{ x: CalendarDate; day: string; px: number; py: number; over: DateOver | null } | null>(null);
  const dateStart = useRef<{ px: number; py: number; grab: number; x: CalendarDate; day: string } | null>(null);
  const [pendingMove, setPendingMove] = useState<{ x: CalendarDate; day: string; to: DateOver } | null>(null);
  const [editing, setEditing] = useState(Boolean(open)); // what lies ahead opens ready to change; what is past opens to read
  const dragged = useRef(false); // a drag ends with a click on the same element; that click must not open the entry
  const [drag, setDrag] = useState<{ entry: CalendarEntry; x: number; y: number; over: { date: string; time: string } | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const start = useRef<{ x: number; y: number; grab: number; entry: CalendarEntry } | null>(null);
  // How the pointer that is down holds its entry: a finger has to rest first, then the entry is lifted and follows it.
  const hold = useRef<{ touch: boolean; lifted: boolean; timer?: ReturnType<typeof setTimeout> }>({ touch: false, lifted: false });
  const stored = useSyncExternalStore(subscribe, read, () => "");
  const flipped = useMemo(() => new Set(stored.split("\n").filter(Boolean)), [stored]);
  const on = (key: string) => (key !== "paused") !== flipped.has(key);
  // Team and state are picked, not switched off: with none picked all show, the first click leaves only that
  // one, further clicks add to it, and taking the last one back shows all again. A group with every one picked
  // counts as none picked, so the next click leaves only that one again; a click with Alt (Option) shows only
  // that one whatever was picked, and "show all" undoes the choice. A member that is gone is not counted.
  const groupKeys = (group: string) => group === "role:" ? (lanes.length > 1 ? lanes.map((l) => `role:${l.key}`) : []) : ["state:open", "state:notable", "state:done"];
  const picked = (group: string) => { const all = groupKeys(group); const chosen = all.filter((k) => flipped.has(k)); return chosen.length === all.length ? [] : chosen; };
  const shows = (key: string) => { const chosen = picked(key.slice(0, key.indexOf(":") + 1)); return chosen.length === 0 || chosen.includes(key); };
  const toneOf = (role: string) => lanes.find((l) => l.key === role)?.tone ?? "bg-mute";
  const visible = entries.filter((e) => shows(`role:${e.role}`) && (e.status === "paused" ? on("paused") : shows(`state:${stateOf(e)}`)));
  const dayMarks = (day: string) => (on("projects") ? marks.filter((m) => m.date === day) : []);
  // A calendar's dates: those without a time or lasting several days stand above the hours, the others at their time.
  const shownDates = dates.filter((x) => on(`cal:${x.calendar}`));
  const longOrAllDay = (x: CalendarDate) => !x.time || !!x.endDate;
  const allDayOf = (day: string) => shownDates.filter((x) => longOrAllDay(x) && x.date <= day && (x.endDate ?? x.date) >= day);
  const timedOf = (day: string) => shownDates.filter((x) => !longOrAllDay(x) && x.date === day);
  const calTone = (key: string) => calendars.find((c) => c.key === key)?.tone ?? "bg-mute";
  const calTint = (key: string) => calendars.find((c) => c.key === key)?.tint ?? "bg-panel";

  // Where the day stands now: a line through the hours that moves with the clock, and past midnight to the next day.
  const [nowDay, nowTime] = useSyncExternalStore(everyFewSeconds, () => clockIn(timeZone), () => now).split(" ");
  const showsNow = view === "hours" && days.some((d) => d.iso === nowDay);
  const nowTop = (firstHour: number) => ((minutes(nowTime) - firstHour * 60) / 60) * HOUR;

  // The week shows the hours that are in use, with a margin, the hour it is now, and never fewer than a working day.
  const used = [...entries.map((e) => minutes(e.time)), ...dates.filter((x) => x.time && !x.endDate).flatMap((x) => [minutes(x.time!), ...(x.endTime ? [minutes(x.endTime) - 60] : [])])];
  const first = Math.max(0, Math.min(7, ...(showsNow ? [Math.floor(minutes(nowTime) / 60)] : []), ...used.map((m) => Math.floor(m / 60) - 1)));
  const last = Math.min(24, Math.max(19, ...(showsNow ? [Math.floor(minutes(nowTime) / 60) + 1] : []), ...used.map((m) => Math.floor(m / 60) + 2)));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);

  const keepCookie = remember?.cookie;
  const keepView = remember?.view;
  useEffect(() => {
    if (keepCookie && keepView) document.cookie = `${keepCookie}=${keepView}; path=/; max-age=31536000; samesite=lax`;
  }, [keepCookie, keepView]);

  // A link that names an entry opens it once; the address then loses it, so a reload shows the plain timetable.
  const opens = Boolean(open);
  useEffect(() => {
    if (!opens) return;
    if (!dialog.current?.open) dialog.current?.showModal();
    const url = new URL(window.location.href);
    url.searchParams.delete("o");
    window.history.replaceState(window.history.state, "", url);
  }, [opens]);

  // A link that names a member picks it once, like a click with Alt; the address then loses it, so the choice is
  // the device's again and "show all" undoes it.
  const lanesKey = lanes.map((l) => l.key).join("|");
  useEffect(() => {
    if (only === undefined) return;
    const group = lanesKey.split("|").filter((k, _, all) => all.length > 1).map((k) => `role:${k}`);
    if (group.includes(`role:${only}`)) flip(`role:${only}`, group, true);
    const url = new URL(window.location.href);
    url.searchParams.delete("m");
    window.history.replaceState(window.history.state, "", url);
  }, [only, lanesKey]);

  useEffect(() => {
    const d = dialog.current;
    const done = () => { d?.close(); setDraft(null); setShown(null); setBundled(null); setShownDate(null); setPendingMove(null); router.refresh(); };
    d?.addEventListener("action-success", done);
    return () => d?.removeEventListener("action-success", done);
  }, [router]);

  function letGo() {
    clearTimeout(hold.current.timer);
    hold.current.lifted = false;
    start.current = null;
    dateStart.current = null;
    setDrag(null);
    setDateDrag(null);
  }
  // While an entry is lifted the page must not scroll under the finger. The listener has to be there before the touch
  // begins (Safari ignores one added during it), and first in line, so Swipe sees that the gesture is taken.
  useEffect(() => {
    const onTouchMove = (e: TouchEvent) => { if (hold.current.lifted && e.cancelable) e.preventDefault(); };
    const held = hold.current;
    document.addEventListener("touchmove", onTouchMove, { passive: false, capture: true });
    return () => { document.removeEventListener("touchmove", onTouchMove, { capture: true }); clearTimeout(held.timer); };
  }, []);
  // Escape puts back what is being dragged.
  const dragging = drag !== null || dateDrag !== null;
  useEffect(() => {
    if (!dragging) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") letGo(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dragging]);

  /** The pointer went down on an entry that can move: a mouse may drag at once, a finger or pen lifts it by resting. */
  function press(e: React.PointerEvent, lift: () => void) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    clearTimeout(hold.current.timer);
    const touch = e.pointerType !== "mouse";
    hold.current.touch = touch;
    hold.current.lifted = false;
    if (!touch) return;
    hold.current.timer = setTimeout(() => {
      hold.current.lifted = true;
      dragged.current = true; // letting go where it was changes nothing and opens nothing
      navigator.vibrate?.(10);
      lift();
    }, LIFT.holdMs);
  }
  /** Whether the pointer drags by now. A finger that moves before the entry is lifted is scrolling, and stays so. */
  function drags(dx: number, dy: number, already: boolean) {
    const way = Math.hypot(dx, dy);
    if (hold.current.touch && !hold.current.lifted) {
      if (way > LIFT.slip) letGo();
      return false;
    }
    return already || way >= LIFT.travel;
  }
  function moveToast(result: { error: string } | { moved: string; undo: MoveUndo }) {
    if ("error" in result) return toast(result.error, "error");
    toast(result.moved, "ok", { label: t.undo, run: async () => {
      const back = await undoMove(result.undo);
      if (back?.error) toast(back.error, "error");
      else toast(t.undone);
      router.refresh();
    } });
  }

  /** Which day, and where the hours are shown which half hour, lies under a point on the screen. */
  function target(x: number, y: number, fallbackTime: string, grab = 0, from?: number) {
    const cell = (document.elementsFromPoint(x, y).find((el) => el instanceof HTMLElement && el.dataset.day) as HTMLElement | undefined);
    if (!cell) return null;
    if (view === "month" || (from !== undefined && Math.abs(y - from) < KEEP_TIME)) return { date: cell.dataset.day!, time: fallbackTime };
    const box = cell.getBoundingClientRect();
    const m = Math.round((first * 60 + ((y - grab - box.top) / HOUR) * 60) / 30) * 30;
    return { date: cell.dataset.day!, time: clock(Math.max(0, Math.min(23 * 60 + 30, m))) };
  }

  /** Where a dragged date would land: a day, and in the week a half hour, or "" on the row for all day. */
  function dateTarget(px: number, py: number, { grab, x, py: from }: { grab: number; x: CalendarDate; py: number }): DateOver | null {
    const cell = (document.elementsFromPoint(px, py).find((el) => el instanceof HTMLElement && el.dataset.day) as HTMLElement | undefined);
    if (!cell) return null;
    // A date of several days stands in that row with its time, and keeps it there.
    if (cell.dataset.allday) return { date: cell.dataset.day!, time: longOrAllDay(x) ? null : "" };
    if (view === "month") return { date: cell.dataset.day!, time: null };
    if (!longOrAllDay(x) && Math.abs(py - from) < KEEP_TIME) return { date: cell.dataset.day!, time: x.time };
    const box = cell.getBoundingClientRect();
    const m = Math.round((first * 60 + ((py - grab - box.top) / HOUR) * 60) / 30) * 30;
    return { date: cell.dataset.day!, time: clock(Math.max(0, Math.min(23 * 60 + 30, m))) };
  }
  function dateDown(e: React.PointerEvent, x: CalendarDate, day: string) {
    dragged.current = false;
    if (x.kind !== "entry" || e.button !== 0 || !e.isPrimary) return;
    dateStart.current = { px: e.clientX, py: e.clientY, grab: e.clientY - e.currentTarget.getBoundingClientRect().top, x, day };
    const at = { px: e.clientX, py: e.clientY };
    press(e, () => setDateDrag({ x, day, ...at, over: null }));
  }
  function dateMove(e: React.PointerEvent) {
    const st = dateStart.current;
    if (!st) return;
    if (!drags(e.clientX - st.px, e.clientY - st.py, !!dateDrag?.over)) return;
    dragged.current = true;
    setDateDrag({ x: st.x, day: st.day, px: e.clientX, py: e.clientY, over: dateTarget(e.clientX, e.clientY, st) });
  }
  async function dateUp() {
    const d = dateDrag;
    letGo();
    if (!d?.over) return;
    const sameTime = d.over.time === null || d.over.time === (d.x.time ?? "");
    if (d.over.date === d.day && sameTime) return;
    // A day of a series: which days it means is asked, as calendars do.
    if (d.x.series) {
      setDraft(null);
      setShown(null);
      setShownDate(null);
      setPendingMove({ x: d.x, day: d.day, to: d.over });
      dialog.current?.showModal();
      return;
    }
    await sendMove(d.x, d.day, d.over, "all");
  }
  async function sendMove(x: CalendarDate, day: string, to: DateOver, scope: "one" | "following" | "all") {
    setBusy(x.key);
    const result = await moveCalendarEntry(x.key, day, to.date, to.time, scope);
    setBusy(null);
    moveToast(result);
    if (pendingMove) { setPendingMove(null); dialog.current?.close(); }
    router.refresh();
  }

  function down(e: React.PointerEvent, entry: CalendarEntry) {
    dragged.current = false;
    if (entry.runId || entry.status === "paused" || e.button !== 0 || !e.isPrimary) return;
    // Where on the entry it was grabbed: the entry's top edge says the time, not the fingertip.
    start.current = { x: e.clientX, y: e.clientY, grab: e.clientY - e.currentTarget.getBoundingClientRect().top, entry };
    const at = { x: e.clientX, y: e.clientY };
    press(e, () => setDrag({ entry, ...at, over: null }));
  }
  function move(e: React.PointerEvent) {
    const s = start.current;
    if (!s) return;
    if (!drags(e.clientX - s.x, e.clientY - s.y, !!drag?.over)) return;
    dragged.current = true;
    setDrag({ entry: s.entry, x: e.clientX, y: e.clientY, over: target(e.clientX, e.clientY, s.entry.time, s.grab, s.y) });
  }
  async function up() {
    const d = drag;
    letGo();
    if (!d?.over || (d.over.date === d.entry.date && d.over.time === d.entry.time)) return;
    setBusy(d.entry.id);
    const result = await moveSchedule(d.entry.id, d.entry.date, d.over.date, d.over.time);
    setBusy(null);
    moveToast(result);
    router.refresh();
  }
  function create(e: React.MouseEvent, day: string) {
    if (e.target !== e.currentTarget) return; // a click on an entry is not a click on free space
    const at = view === "hours" ? target(e.clientX, e.clientY, "09:00") : { date: day, time: "09:00" };
    setShown(null);
    setShownDate(null);
    setDraft(at ?? { date: day, time: "09:00" });
    dialog.current?.showModal();
  }

  function show(entry: CalendarEntry) {
    if (dragged.current) { dragged.current = false; return; }
    setDraft(null);
    setShownDate(null);
    setBundled(null);
    setShown(entry);
    setEditing(!entry.past && !entry.runId);
    dialog.current?.showModal();
  }

  function openBundle(entries: CalendarEntry[]) {
    if (dragged.current) { dragged.current = false; return; }
    setDraft(null);
    setShownDate(null);
    setShown(null);
    setBundled({ when: entries[0].when, entries });
    dialog.current?.showModal();
  }

  /** Resting a finger on an entry lifts it; the browser's own menu for that stays away. */
  const noMenu = (e: React.MouseEvent) => { if (hold.current.touch) e.preventDefault(); };
  const chip = (entry: CalendarEntry, compact: boolean) => {
    const lifted = drag?.entry === entry;
    const trouble = troubled(entry);
    const mark = markOf(entry);
    // As in a calendar one knows: what lies ahead stands out white, what is over is grey; one that went wrong keeps its red frame.
    const over = entry.past && entry.status !== "running";
    const inner = (
      <>
        <span aria-hidden className={`absolute inset-y-0 left-0 w-[3px] ${toneOf(entry.role)}`} />
        <span className="flex items-baseline justify-between gap-1.5 text-[11px] leading-tight">
          <span className="font-mono text-mute">{entry.time}</span>
          <span className="flex min-w-0 items-center gap-1">
            {/* Where the entry is narrow its mark says it alone; the word is in the tooltip. */}
            {!compact && <span className={`hidden truncate @[9rem]:inline ${entry.notable ? "text-accent" : tone[entry.status]}`}>{entry.statusLabel}</span>}
            {mark}
          </span>
        </span>
        <span className={`block truncate leading-snug ${compact ? "text-xs" : "text-[13px]"} ${over ? "text-mute" : ""}`}>{entry.title}</span>
        {/* What the run reported, in one line, so the day can be read without opening each entry. */}
        {!compact && (entry.summary ?? entry.hint) && <span className="block truncate text-[11px] leading-tight text-mute">{entry.summary ?? entry.hint}</span>}
      </>
    );
    const still = entry.runId || entry.status === "paused";
    const box = `@container relative block w-full overflow-hidden rounded-md border py-1 pl-2.5 pr-1.5 text-left ${trouble ? "border-danger/60 bg-bg" : over ? "border-line bg-bg" : "border-line bg-panel shadow-sm"} ${still ? "cursor-pointer hover:border-mute" : "cursor-grab touch-manipulation select-none [-webkit-touch-callout:none] hover:border-mute active:cursor-grabbing"} ${lifted || busy === entry.id ? "opacity-40" : entry.status === "paused" ? "opacity-60" : ""}`;
    const label = [[entry.title, entry.statusLabel, entry.sub, entry.notable].filter(Boolean).join(" · "), entry.summary ?? entry.hint].filter(Boolean).join("\n");
    return (
      <div role="button" tabIndex={0} title={label} className={box} onClick={() => show(entry)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && show(entry)} onPointerDown={(e) => down(e, entry)} onPointerMove={move} onPointerUp={up} onPointerCancel={letGo} onContextMenu={noMenu}>{inner}</div>
    );
  };
  /** Entries that start at the same minute, as one: how many, and how those that are over ended. */
  const bundleChip = (entries: CalendarEntry[]) => {
    const n = (test: (e: CalendarEntry) => boolean) => entries.filter(test).length;
    const bad = n(troubled);
    const odd = n((e) => e.status === "done" && Boolean(e.notable || e.deviation));
    const good = n((e) => e.status === "done" && !e.notable && !e.deviation);
    const ahead = n((e) => !e.past || e.status === "running");
    const label = entries.map((e) => `${e.title} · ${e.statusLabel}`).join("\n");
    return (
      <button type="button" title={label} onClick={() => openBundle(entries)} className={`@container relative block w-full cursor-pointer overflow-hidden rounded-md border py-1 pl-2.5 pr-1.5 text-left hover:border-mute ${bad ? "border-danger/60 bg-bg" : ahead ? "border-line bg-panel shadow-sm" : "border-line bg-bg"}`}>
        <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-mute" />
        <span className="flex items-baseline justify-between gap-1.5 text-[11px] leading-tight">
          <span className="font-mono text-mute">{entries[0].time}</span>
          {/* Where it is narrow only what went wrong is counted; the rest is in the tooltip and the list. */}
          <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
            {good > 0 && <span className="hidden items-center gap-0.5 text-ok @[10rem]:inline-flex"><Check size={12} aria-hidden />{good}</span>}
            {odd > 0 && <span className="hidden items-center gap-0.5 text-accent @[10rem]:inline-flex"><CircleAlert size={12} aria-hidden />{odd}</span>}
            {bad > 0 && <span className="inline-flex items-center gap-0.5 text-danger"><CircleAlert size={12} aria-hidden />{bad}</span>}
          </span>
        </span>
        <span className="block truncate text-[13px] leading-snug">{t.bundle.replace("{n}", String(entries.length))}</span>
        <span className="block truncate text-[11px] leading-tight text-mute">{entries.map((e) => e.title).join(" · ")}</span>
      </button>
    );
  };

  function showDate(date: CalendarDate, day: string) {
    if (dragged.current) { dragged.current = false; return; }
    setDraft(null);
    setShown(null);
    setShownDate({ date, day });
    dialog.current?.showModal();
  }
  const grip = (x: CalendarDate, day: string) => ({
    onClick: () => showDate(x, day),
    onPointerDown: (e: React.PointerEvent) => dateDown(e, x, day),
    onPointerMove: dateMove,
    onPointerUp: dateUp,
    onPointerCancel: letGo,
    onContextMenu: noMenu,
  });
  const held = (x: CalendarDate) => `${x.kind === "entry" ? "cursor-grab touch-manipulation select-none [-webkit-touch-callout:none] active:cursor-grabbing" : "cursor-pointer"} ${(dateDrag?.x.key === x.key && dateDrag.x.date === x.date) || busy === x.key ? "opacity-40" : ""}`;
  const dateChip = (x: CalendarDate, day: string, compact: boolean) => (
    <button key={`${x.key}|${x.date}`} type="button" title={[x.title, x.kindLabel, x.place].filter(Boolean).join(" · ")} {...grip(x, day)} className={`relative flex w-full flex-col justify-start self-stretch overflow-hidden rounded-md border border-transparent py-1 pl-2.5 pr-1.5 text-left hover:border-mute ${calTint(x.calendar)} ${held(x)}`}>
      <span aria-hidden className={`absolute inset-y-0 left-0 w-[3px] ${calTone(x.calendar)}`} />
      {x.time && <span className="block font-mono text-[11px] leading-tight text-mute">{x.time}{x.endTime ? `–${x.endTime}` : ""}</span>}
      <span className={`block truncate leading-snug ${compact ? "text-xs" : "text-[13px]"}`}>{x.title}</span>
    </button>
  );
  const allDayChip = (x: CalendarDate, day: string) => (
    <button key={`${x.key}|${x.date}`} type="button" title={[x.title, x.kindLabel, x.place].filter(Boolean).join(" · ")} {...grip(x, day)} className={`flex w-full items-center gap-1 rounded-md border border-transparent px-1.5 py-0.5 text-left text-[11px] leading-tight hover:border-mute ${calTint(x.calendar)} ${held(x)}`}>
      <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${calTone(x.calendar)}`} /><span className="truncate">{x.title}</span>
    </button>
  );
  const tick = (key: string, label: string, tone: string) => {
    const active = on(key);
    return (
      <button key={key} type="button" aria-pressed={active} onClick={() => flip(key)} className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-line px-2.5 py-1 hover:border-mute ${active ? "bg-panel text-ink" : "text-mute line-through"}`}>
        <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${active ? tone : "border border-mute"}`} />{label}
      </button>
    );
  };
  const pick = (key: string, label: string, tone: string) => {
    const group = key.slice(0, key.indexOf(":") + 1);
    const any = picked(group).length > 0;
    const chosen = any && flipped.has(key);
    // From "all", a click leaves only this one; a group stuck with every one picked is cleared first.
    const click = (e: React.MouseEvent) => flip(key, groupKeys(group), e.altKey || !any);
    return (
      <button key={key} type="button" aria-pressed={chosen} onClick={click} className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 hover:border-mute ${chosen ? "border-ink bg-panel text-ink" : any ? "border-line text-mute" : "border-line bg-panel text-ink"}`}>
        <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${any && !chosen ? "border border-mute" : tone}`} />{label}
      </button>
    );
  };
  const set = (label: string, ticks: React.ReactNode, group?: string) => (
    <div className="flex shrink-0 items-center gap-1.5 sm:shrink sm:flex-wrap">
      <span className="mr-1 uppercase tracking-wider text-mute">{label}</span>{ticks}
      {group && picked(group).length > 0 && <button type="button" onClick={() => flip(null, groupKeys(group))} className="shrink-0 cursor-pointer whitespace-nowrap px-1 text-mute underline-offset-2 hover:text-ink hover:underline">{f.all}</button>}
    </div>
  );
  const mark = (m: CalendarMark, i: number) => (
    <Link key={m.kind + m.title + i} href="/projects" title={`${m.kind === "project" ? f.projectDue : f.step}: ${m.title}${m.sub ? ` · ${m.sub}` : ""}`} className={`flex items-center gap-1 rounded-md border border-line bg-panel px-1.5 py-0.5 text-[11px] leading-tight hover:border-mute ${m.done ? "text-mute line-through" : m.late ? "text-danger" : "text-ink"}`}>
      {m.kind === "project" ? <Flag size={10} className="shrink-0" /> : <ListChecks size={10} className="shrink-0" />}<span className="truncate">{m.title}</span>
    </Link>
  );
  const allDay = days.some((day) => dayMarks(day.iso).length > 0 || allDayOf(day.iso).length > 0);
  // With calendars of one's own the row for all day stays, so a date can be dropped there.
  const allDayRow = allDay || calendars.length > 0;
  /** Work and timed dates of a day in one list, by time: they share the column where they are close. */
  type Slot = { time: string; entry?: CalendarEntry; date?: CalendarDate; bundle?: CalendarEntry[] };
  /** In the hours, entries that start at the same minute from `BUNDLE_AT` on stand as one, so the rest keep their width. */
  const bundledSlots = (list: Slot[]): Slot[] => {
    const at = new Map<string, CalendarEntry[]>();
    for (const s of list) if (s.entry) at.set(s.time, [...(at.get(s.time) ?? []), s.entry]);
    const out: Slot[] = [];
    for (const s of list) {
      const same = s.entry ? at.get(s.time)! : null;
      if (!same || same.length < BUNDLE_AT) out.push(s);
      else if (same[0] === s.entry) out.push({ time: s.time, bundle: same });
    }
    return out;
  };
  const slots = (day: string): Slot[] => [...visible.filter((e) => e.date === day).map((e) => ({ time: e.time, entry: e })), ...timedOf(day).map((x) => ({ time: x.time!, date: x }))].sort((a, b) => a.time.localeCompare(b.time));
  // How many entries side by side still show their state: one in a week, more where fewer days share the width.
  const roomy = days.length === 1 ? 4 : days.length <= 3 ? 2 : 1;
  const over = (day: string) => drag?.over?.date === day || dateDrag?.over?.date === day;

  return (
    <>
      <div role="group" aria-label={f.label} className="mb-3 flex items-center gap-x-6 gap-y-2 overflow-x-auto text-xs sm:flex-wrap sm:overflow-visible">
        {lanes.length > 1 && set(f.team, lanes.map((l) => pick(`role:${l.key}`, l.name, l.tone)), "role:")}
        {set(f.state, [pick("state:open", f.open, "bg-mute"), pick("state:notable", f.notable, "bg-accent"), pick("state:done", f.done, "bg-ok")], "state:")}
        {calendars.length > 0 && set(dt.calendars, calendars.map((c) => tick(`cal:${c.key}`, c.name, c.tone)))}
        {(some.projects || some.paused) && set(f.also, [some.projects && tick("projects", f.projects, "bg-ink"), some.paused && tick("paused", f.paused, "bg-mute")])}
      </div>
      {view === "hours" ? (
        <div className="overflow-x-auto rounded-xl border border-line">
          <div style={{ gridTemplateColumns: `3rem repeat(${days.length}, minmax(0, 1fr))` }} className={`grid ${days.length >= 7 ? "min-w-[46rem]" : days.length > 1 ? "min-w-[24rem]" : ""}`}>
            <div className="border-b border-line" />
            {days.map((d) => (
              <div key={d.iso} className={`border-b border-l border-line px-2 py-2 text-xs ${d.iso === nowDay ? "text-ink" : "text-mute"}`}>
                <span className="font-medium uppercase tracking-wider">{d.weekday}</span> <span>{d.label}</span>
                {d.iso === nowDay && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle" />}
              </div>
            ))}
            {allDayRow && <div className="border-b border-line" />}
            {allDayRow && days.map((d) => <div key={d.iso} data-day={d.iso} data-allday="1" className={`flex min-w-0 flex-col gap-1 border-b border-l border-line p-1 ${dateDrag?.over?.date === d.iso && !dateDrag.over.time ? "bg-panel" : ""}`}>{dayMarks(d.iso).map(mark)}{allDayOf(d.iso).map((x) => allDayChip(x, d.iso))}</div>)}
            <div className="relative">{hours.map((h) => <div key={h} style={{ height: HOUR }} className="pr-1.5 text-right font-mono text-[10px] leading-none text-mute"><span className="relative -top-1">{String(h).padStart(2, "0")}:00</span></div>)}
              {showsNow && <time dateTime={nowTime} style={{ top: nowTop(first) }} className="pointer-events-none absolute right-0.5 -translate-y-1/2 rounded bg-accent px-1 py-0.5 font-mono text-[10px] leading-none text-on-accent">{nowTime}</time>}
            </div>
            {days.map((d) => {
              const list = bundledSlots(slots(d.iso));
              return (
                <div key={d.iso} data-day={d.iso} onClick={(e) => create(e, d.iso)} style={{ height: hours.length * HOUR, backgroundSize: `100% ${HOUR}px` }} className={`relative cursor-cell border-l border-line bg-[linear-gradient(to_bottom,var(--color-line)_1px,transparent_1px)] ${over(d.iso) ? "bg-panel" : ""}`}>
                  {layoutDay(list.map((slot) => ({ ...slot, start: minutes(slot.time), end: Math.max(minutes(slot.time) + SLOT_MINUTES, slot.date?.endTime ? minutes(slot.date.endTime) : 0) }))).map((slot, i) => {
                    // Entries that overlap share the column in as few columns as they need; a date with an end is as tall as it lasts.
                    const long = slot.end - slot.start > SLOT_MINUTES;
                    return (
                      <div key={(slot.entry?.id ?? slot.date?.key ?? "bundle") + slot.time + i} style={{ top: ((slot.start - first * 60) / 60) * HOUR + 1, left: `calc(${(slot.col / slot.cols) * 100}% + 2px)`, width: `calc(${100 / slot.cols}% - 4px)`, ...(long ? { height: ((slot.end - slot.start) / 60) * HOUR - 2 } : {}) }} className={`absolute ${long ? "flex" : ""}`}>{slot.bundle ? bundleChip(slot.bundle) : slot.entry ? chip(slot.entry, slot.cols > roomy) : dateChip(slot.date!, d.iso, slot.cols > roomy)}</div>
                    );
                  })}
                  {showsNow && <div aria-hidden style={{ top: nowTop(first) }} className={`pointer-events-none absolute inset-x-0 border-t border-accent ${d.iso === nowDay ? "" : "opacity-25"}`}>{d.iso === nowDay && <span className="absolute -left-1 -top-[4.5px] h-2 w-2 rounded-full bg-accent" />}</div>}
                  {dateDrag?.over?.date === d.iso && dateDrag.over.time && <div style={{ top: ((minutes(dateDrag.over.time) - first * 60) / 60) * HOUR }} className="pointer-events-none absolute inset-x-0 border-t-2 border-accent"><span className="absolute -top-4 right-1 font-mono text-[10px] text-accent">{dateDrag.over.time}</span></div>}
                  {over(d.iso) && drag?.over && <div style={{ top: ((minutes(drag.over.time) - first * 60) / 60) * HOUR }} className="pointer-events-none absolute inset-x-0 border-t-2 border-accent"><span className="absolute -top-4 right-1 font-mono text-[10px] text-accent">{drag.over.time}</span></div>}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line">
          <div className="grid grid-cols-7 border-b border-line text-xs text-mute">{days.slice(0, 7).map((d) => <div key={d.iso} className="px-2 py-2 font-medium uppercase tracking-wider">{d.weekday}</div>)}</div>
          <div className="grid grid-cols-7">
            {days.map((d, i) => {
              const list = slots(d.iso);
              return (
                <div key={d.iso} data-day={d.iso} onClick={(e) => create(e, d.iso)} className={`min-h-28 cursor-cell border-line p-1.5 ${i % 7 ? "border-l" : ""} ${i >= 7 ? "border-t" : ""} ${over(d.iso) ? "bg-panel" : ""} ${d.inPeriod ? "" : "opacity-45"}`}>
                  <p className={`pointer-events-none mb-1 flex items-center gap-1.5 text-xs ${d.today ? "text-ink" : "text-mute"}`}>{d.number}{d.today && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}</p>
                  <div className="flex flex-col gap-1">
                    {dayMarks(d.iso).map(mark)}
                    {allDayOf(d.iso).map((x) => allDayChip(x, d.iso))}
                    {list.slice(0, 4).map((slot, n) => <div key={(slot.entry?.id ?? slot.date!.key) + slot.time + n}>{slot.entry ? chip(slot.entry, true) : dateChip(slot.date!, d.iso, true)}</div>)}
                    {list.length > 4 && <p className="pointer-events-none px-1 text-[11px] text-mute">{t.more.replace("{n}", String(list.length - 4))}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p className="mt-2 text-xs text-mute">{t.hint}</p>

      {dateDrag && (
        <div style={{ left: dateDrag.px + 10, top: dateDrag.py + 10 }} className="pointer-events-none fixed z-50 max-w-48 rounded-md border border-mute bg-panel px-2 py-1 text-xs shadow-xl">
          {dateDrag.over?.time && <span className="font-mono text-mute">{dateDrag.over.time} </span>}{dateDrag.x.title}
        </div>
      )}
      {drag && (
        <div style={{ left: drag.x + 10, top: drag.y + 10 }} className="pointer-events-none fixed z-50 max-w-48 rounded-md border border-mute bg-panel px-2 py-1 text-xs shadow-xl">
          <span className="font-mono text-mute">{drag.over?.time ?? drag.entry.time}</span> {drag.entry.title}
        </div>
      )}

      <dialog ref={dialog} onClose={() => { setDraft(null); setShown(null); setBundled(null); setShownDate(null); setPendingMove(null); }} onClick={(e) => e.target === dialog.current && dialog.current?.close()} className="m-auto max-h-[88vh] w-[calc(100vw-2rem)] max-w-3xl overflow-y-auto rounded-xl border border-line bg-panel p-0 text-ink shadow-2xl backdrop:bg-black/50">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-panel px-5 py-3">
          <h2 className="min-w-0 truncate text-base font-medium">{shown ? shown.title : bundled ? `${bundled.when} · ${t.bundle.replace("{n}", String(bundled.entries.length))}` : shownDate ? shownDate.date.title : pendingMove ? pendingMove.x.title : t.newAt}</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label={t.close} title={t.close} className="cursor-pointer rounded-md p-1 text-mute hover:text-ink"><X size={17} /></button>
        </div>
        <div className="p-5">
          {bundled && (
            <ul className="flex flex-col divide-y divide-line">
              {bundled.entries.map((e) => (
                <li key={e.id + e.time}>
                  <button type="button" onClick={() => show(e)} className="flex w-full cursor-pointer items-start gap-3 py-2.5 text-left hover:text-accent">
                    <span className="mt-0.5 w-3 shrink-0">{markOf(e)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-sm">{e.title}</span>
                        <span className={`shrink-0 text-xs ${e.notable ? "text-accent" : tone[e.status]}`}>{e.statusLabel}</span>
                      </span>
                      {(e.summary || e.hint || e.sub) && <span className="mt-0.5 block truncate text-xs text-mute">{e.summary ?? e.hint ?? e.sub}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {draft && (calendars.length === 0 ? (
            <ScheduleForm key={`${draft.date}T${draft.time}`} {...form} initial={{ freq: "once", date: draft.date, time: draft.time }} />
          ) : (
            <Tabs key={`${draft.date}T${draft.time}`} small tabs={[{ label: dt.kinds.work }, { label: dt.kinds.date }]} panels={[
              <ScheduleForm key="work" {...form} initial={{ freq: "once", date: draft.date, time: draft.time }} />,
              <EntryForm key="date" {...entryForm} at={{ date: draft.date, time: view === "hours" ? draft.time : "" }} />,
            ]} />
          ))}
          {pendingMove && (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-mute">{dt.moveWhich}</p>
              <div className="flex flex-wrap gap-2">
                {(["one", "following", "all"] as const).map((scope) => (
                  <button key={scope} type="button" disabled={busy !== null} onClick={() => sendMove(pendingMove.x, pendingMove.day, pendingMove.to, scope)} className={scope === "one" ? "btn-primary" : "btn"}>{dt.scopes[scope]}</button>
                ))}
              </div>
            </div>
          )}
          {shownDate && (() => {
            const x = shownDate.date;
            const row = "grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2 text-sm";
            const day = (iso: string) => new Intl.DateTimeFormat(dt.locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
            const when = [x.endDate ? `${day(x.date)} – ${day(x.endDate)}` : day(shownDate.day), x.time ? `${x.time}${x.endTime ? `–${x.endTime}` : ""}` : dt.allDay].join(" · ");
            return (
              <div className="flex flex-col gap-5">
                <dl className={row}>
                  <dt className="text-mute">{calendars.find((c) => c.key === x.calendar)?.name ?? x.calendar}</dt><dd>{when}</dd>
                  {x.rule && <><dt className="text-mute">{dt.repeats}</dt><dd>{x.rule}</dd></>}
                  {x.place && <><dt className="text-mute">{dt.place}</dt><dd>{x.place}</dd></>}
                  {x.note && <><dt className="text-mute">{dt.note}</dt><dd className="whitespace-pre-wrap">{x.note}</dd></>}
                  {x.kind === "object" && <><dt className="text-mute">{x.kindLabel}</dt><dd>{dt.object}</dd></>}
                </dl>
                {x.kind === "object" && x.href && <div><Link href={x.href} className="btn">{dt.openObject}</Link></div>}
                {x.entry && (
                  <>
                    <div className="border-t border-line pt-4"><EntryForm key={x.key + shownDate.day} {...entryForm} entry={{ key: x.key, data: x.entry, day: shownDate.day, series: x.series }} /></div>
                    <div className="border-t border-line pt-4"><EntryActions t={entryForm.t} entryKey={x.key} day={shownDate.day} series={x.series} /></div>
                  </>
                )}
              </div>
            );
          })()}
          {shown && (() => {
            const plan = plans.find((p) => p.id === shown.id);
            const row = "grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2 text-sm";
            if (plan && editing) {
              return (
                <div className="flex flex-col gap-4">
                  {plan.managed && <p className="rounded-lg border border-line p-3 text-sm text-mute">{d.fromSkill} <Link href={`/skills?s=${plan.skillKey}`} className="underline underline-offset-4 hover:text-ink">{d.toSkill}</Link></p>}
                  <ScheduleForm key={plan.id} {...form} initial={plan.recurrence} entry={plan} locked={plan.managed} />
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-4 text-sm text-mute">
                    <span>{shown.when} · <span className={tone[shown.status]}>{shown.statusLabel}</span></span>
                    {!plan.managed && (
                      <ActionForm action={toggleSchedule}>
                        <input type="hidden" name="id" value={plan.id} />
                        <input type="hidden" name="active" value={plan.active ? "0" : "1"} />
                        <button className="cursor-pointer underline underline-offset-4 hover:text-ink">{d.pause}</button>
                      </ActionForm>
                    )}
                    <button type="button" onClick={() => setEditing(false)} className="cursor-pointer underline underline-offset-4 hover:text-ink">{d.details}</button>
                  </div>
                </div>
              );
            }
            return (
              <div className="flex flex-col gap-5">
                {/* What came of it comes first: that is what one opens a past run for. */}
                {shown.runId && (
                  <div className={`rounded-lg border p-4 text-sm ${troubled(shown) ? "border-danger/30 bg-danger/10" : shown.status === "done" ? "border-ok/30 bg-ok/10" : "border-line bg-bg"}`}>
                    <p className="text-xs uppercase tracking-wider text-mute">{d.report}</p>
                    <p className="mt-1.5 whitespace-pre-wrap">{shown.summary ?? "–"}</p>
                    {shown.notable && <p className="mt-2 whitespace-pre-wrap text-accent"><span className="text-mute">{d.notable}: </span>{shown.notable}</p>}
                    {shown.deviation && <p className="mt-2 whitespace-pre-wrap"><span className="text-mute">{d.deviation}: </span>{shown.deviation}</p>}
                    <Link href={`/schedule?run=${shown.runId}`} className="mt-3 inline-block text-mute underline underline-offset-4 hover:text-ink">{d.openRun}</Link>
                  </div>
                )}
                <dl className={row}>
                  <dt className="text-mute">{shown.when}</dt><dd>
                    <span className={tone[shown.status]}>{shown.statusLabel}</span>
                    {shown.hint && <span className="mt-0.5 block text-mute">{shown.hint}{shown.fix && ` ${shown.fix}`}{shown.wake && <> <Link href="/connect" className="text-ink underline-offset-4 hover:underline">{d.wake} →</Link></>}</span>}
                  </dd>
                  {plan?.sync && <><dt className="text-mute">{d.sync}</dt><dd>{plan.sync}</dd></>}
                  {plan && <><dt className="text-mute">{d.repeats}</dt><dd>{plan.rule}{!plan.active && <span className="ml-2 text-mute">{d.paused}</span>}</dd></>}
                  {(plan?.agent || shown.sub) && <><dt className="text-mute">{d.by}</dt><dd>{plan?.agent || shown.sub}</dd></>}
                  {plan && plan.accountNames.length > 0 && <><dt className="text-mute">{d.accounts}</dt><dd><Link href="/accounts" className="hover:text-accent">{plan.accountNames.join(", ")}</Link></dd></>}
                  {plan?.runsIn && <><dt className="text-mute">{d.runsIn}</dt><dd className="text-warn">{plan.runsIn}</dd></>}
                  {plan?.skillKey && <><dt className="text-mute">{d.skill}</dt><dd><Link href={`/skills?s=${plan.skillKey}`} className="underline underline-offset-4 hover:text-accent">{plan.skillName ?? plan.skillKey}</Link></dd></>}
                  <dt className="text-mute">{d.instructions}</dt><dd className="whitespace-pre-wrap">{plan?.instructions || <span className="text-mute">{d.none}</span>}</dd>
                </dl>
                {plan && (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                    <button type="button" onClick={() => setEditing(true)} className="btn">{d.edit}</button>
                    <Link href={`/schedule?e=${plan.id}`} className="text-sm text-mute underline underline-offset-4 hover:text-ink">{d.changes}</Link>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </dialog>
    </>
  );
}
