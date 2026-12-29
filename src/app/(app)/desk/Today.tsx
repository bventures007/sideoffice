import type { ReactNode } from "react";
import Link from "next/link";
import { Check, ShieldCheck } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { BEAT, beatPath } from "@/components/beat";
import { calTone } from "@/components/calendar-tones";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Mark } from "@/components/Mark";
import { Markdown } from "@/components/Markdown";
import { NewDialog } from "@/components/NewDialog";
import { VoiceField } from "@/components/Voice";
import { format, Frame } from "@/components/ui";
import type { DeskAsk, DeskToday } from "@/core/ops";
import type { Dict } from "@/i18n";
import { intlLocale, type Locale } from "@/i18n/locales";
import { describeRecurrence } from "@/lib/describe";
import { missedText } from "@/lib/missed";
import { answerFounderTask, resolveItem } from "../actions";

/** What the view shows before the rest is a line or a link: asks as large ones and as rows, those that can wait, times of the day before and after now, journal entries, and from how many characters a reason says there is more to read. */
export const TODAY = { large: 3, rows: 9, wait: 3, before: 4, after: 5, journal: 6, reason: 90, refreshSeconds: 30 } as const;

type Lane = DeskToday["main"];
type Entry = DeskToday["entries"][number];
type Words = Dict["desk"]["overview"];
/** A line of the journal beside the day: when, what, and who did it. */
export type TodayLine = { id: number; at: Date; text: string; who: string; href?: string };

const button = { large: "h-11 px-4 text-sm", small: "h-9 px-3 text-[13px]" } as const;
const primary = "inline-flex cursor-pointer items-center justify-center whitespace-nowrap rounded-[10px] bg-accent font-medium text-on-accent hover:opacity-85";
const second = "inline-flex cursor-pointer items-center justify-center whitespace-nowrap rounded-[10px] bg-bg font-medium text-ink hover:bg-line";
const quiet = "text-mute underline-offset-4 hover:text-ink hover:underline";

/** The first line of a text without its markdown, for the one line of reason under an ask. */
export function firstLine(text: string | null) {
  const line = (text ?? "").split("\n").map((l) => l.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^[\s#>*-]+|[*`_]{1,3}(?=\S)|(?<=\S)[*`]{1,3}/g, "").trim()).find((l) => l.length > 2);
  return line ?? null;
}

type Handed = Pick<DeskAsk, "advice" | "handTo">;
/** Whom a task can be handed to, by name; the main AI by what it is where no member of the team is it. */
const handName = (h: { name: string | null } | undefined, t: Dict) => h?.name ?? t.desk.contactName;

/** What the founder is recommended to do with a task that waits on them; without one, the way out when they do not know. */
export function Advice({ a, t }: { a: Handed; t: Dict }) {
  const x = t.desk.overview;
  if (!a.advice) return <p className="text-[13px]/[18px] text-mute">{x.adviceNone}</p>;
  const { do: what, to, text } = a.advice;
  return (
    <div className="rounded-[10px] bg-bg px-3 py-2.5 text-[13px]/[18px]">
      <p><span className="font-semibold">{x.advice}:</span> {what === "self" ? x.adviceSelf : x.adviceHand(handName(a.handTo?.find((h) => h.key === to), t))}</p>
      <p className="mt-0.5 break-words text-mute">{text}</p>
    </div>
  );
}

/** One button for each one the task can be handed to, inside a form that answers it (`answerFounderTask`, `to`). */
export function HandTo({ a, t }: { a: Handed; t: Dict }) {
  const x = t.desk.overview;
  return (
    <div className="flex flex-wrap gap-2">
      {a.handTo?.map((h, n) => {
        const recommended = a.advice?.do === "hand" && a.advice.to === h.key;
        const notes = [n === 0 && h.name && a.handTo!.length > 1 ? x.handMain : "", h.has ? x.handHas : "", recommended ? x.handRecommended : ""].filter(Boolean);
        return (
          <button key={h.key} name="to" value={h.key} className={`flex max-w-full cursor-pointer flex-col items-start rounded-[10px] px-3.5 py-2 text-left text-sm ${recommended ? "bg-accent text-on-accent hover:opacity-85" : "bg-bg text-ink hover:bg-line"}`}>
            <span className="max-w-full truncate font-medium">{handName(h, t)}</span>
            {notes.length > 0 && <span className={`text-[12.5px]/[17px] ${recommended ? "" : "text-mute"}`}>{notes.join(" · ")}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** The two ways on with a task that waits on the founder, on the desk and on the board of tasks: their part is done, or someone else takes it. The recommended way is the loud button. */
export function TaskButtons({ a, t, small = false }: { a: Handed & { id: string; title: string }; t: Dict; small?: boolean }) {
  const x = t.desk.overview;
  const size = ` ${button[small ? "small" : "large"]}`;
  const hand = a.advice?.do === "hand";
  return (
    <div className="flex flex-wrap gap-2">
      <ActionForm action={answerFounderTask} success={x.answered}>
        <input type="hidden" name="id" value={a.id} />
        <button name="how" value="done" className={(hand ? second : primary) + size}>{x.done}</button>
      </ActionForm>
      <NewDialog label={`${x.back}: ${a.title}`} title={x.handTitle} close={t.common.close} trigger={{ className: (hand ? primary : second) + size, content: x.back }}>
        <ActionForm action={answerFounderTask} success={x.handed} className="flex flex-col gap-4">
          <input type="hidden" name="id" value={a.id} />
          <p className="font-medium">{a.title}</p>
          <VoiceField t={t.voice} multiline rows={2} name="words" placeholder={x.words} aria-label={x.words} />
          <HandTo a={a} t={t} />
          <p className="text-[13px]/[18px] text-mute">{x.handHint}</p>
        </ActionForm>
      </NewDialog>
    </div>
  );
}

/**
 * The first thing the desk shows: what hangs on the founder on a tray, each answered right there; how each agent's
 * heart beats, as the chart of the team; the day's timetable under them, a column per agent; and what the journal
 * wrote last. It holds nothing else: conversation, tasks, figures and ideas have their own place, a click away.
 * An ask opens in full (`full`) from its title; one tap is offered only where nothing has to be read first (`oneTap`).
 */
export function Today({ d, t, locale, timeZone, banners, figures, status, contact, full, oneTap, more, wait, lines, composer, offers, talkHref, needHref, runHref }: {
  d: DeskToday; t: Dict; locale: Locale; timeZone: string;
  /** Notices that hold for the whole office (an AI in its limit, a trial ending, a mailbox being moved, first steps). */
  banners: ReactNode;
  /** The figures the founder marked, as tiles, with the way to choose. */
  figures: ReactNode;
  /** First steps that are only an offer, below everything. */
  offers: ReactNode;
  /** What the main AI is at, in words. */
  status: string;
  /** The main AI, as the button that opens its status. */
  contact: (trigger: { className: string; content: ReactNode }) => ReactNode;
  full: (ask: DeskAsk) => ReactNode; oneTap: (ask: DeskAsk) => boolean;
  /** What can wait besides the asks, as lines with a link. */
  more: { text: string; href: string }[];
  /** Said when the founder's word waits and nothing calls the AI for it. */
  wait: ReactNode;
  lines: TodayLine[]; composer: ReactNode; talkHref: string; needHref: string; runHref: (id: string) => string;
}) {
  const x = t.desk.overview;
  const time = new Intl.DateTimeFormat(intlLocale(locale), { hour: "2-digit", minute: "2-digit", timeZone });
  const date = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "long", day: "numeric", month: "long", timeZone });
  const press = d.asks.filter((a) => !a.canWait), calm = d.asks.filter((a) => a.canWait);
  const agents = [d.main, ...d.columns];
  const standing = x.agents({ still: agents.filter((a) => a.still).length, live: d.atWork, today: agents.filter((a) => a.steps > 0).length, total: agents.length });
  const nameOf = (key: string) => d.names[key]?.name ?? t.desk.contactName;
  const toneOf = (key: string) => (d.names[key] ? calTone(d.names[key].tone) : "bg-ink");
  const since = (at: Date) => x.span(Math.max(0, Math.floor((d.now.getTime() - at.getTime()) / 60_000)));
  const dialog = (a: DeskAsk, trigger: { className: string; content: ReactNode }, verb?: string) => (
    <NewDialog label={verb ? `${verb}: ${a.title}` : a.title} title={a.title} close={t.common.close} trigger={trigger} wide>{full(a)}</NewDialog>
  );
  const buttons = (a: DeskAsk, small = false) => {
    const size = ` ${button[small ? "small" : "large"]}`;
    if (a.kind === "task") return <TaskButtons a={a} t={t} small={small} />;
    if (a.kind === "question" && oneTap(a)) return (
      <ActionForm action={resolveItem} success={t.common.sent} className="flex flex-wrap gap-2">
        <input type="hidden" name="id" value={a.id} />
        <button name="status" value="done" className={primary + size}>{t.desk.approve}</button>
        <button name="status" value="declined" className={second + size}>{t.desk.decline}</button>
      </ActionForm>
    );
    return <div className="flex">{dialog(a, { className: primary + size, content: a.kind === "handover" ? x.carry : x.answer }, a.kind === "handover" ? x.carry : x.answer)}</div>;
  };
  const by = (a: DeskAsk) => (
    <p className="flex items-center gap-2 text-[13px]/[18px] text-mute">
      <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${toneOf(a.by)}`} />
      <span className="min-w-0 flex-1 truncate">{nameOf(a.by)}</span>
      <span className="shrink-0 font-medium text-danger">{x.standsSince(since(a.since))}</span>
    </p>
  );
  const large = press.slice(0, TODAY.large), rows = press.slice(TODAY.large, TODAY.large + TODAY.rows);
  const beyond = press.length - large.length - rows.length;
  const waiting = [...calm.slice(0, TODAY.wait).map((a) => ({ key: a.id, node: dialog(a, { className: `cursor-pointer truncate text-left ${quiet}`, content: a.title }) })), ...more.map((m) => ({ key: m.text, node: <Link href={m.href} className={quiet}>{m.text}</Link> }))];

  return (
    <Frame className="py-6 text-sm">
      <LiveRefresh seconds={TODAY.refreshSeconds} />
      <div className="flex flex-col gap-3 empty:hidden [&:not(:empty)]:mb-6">{banners}</div>
      <header className="pr-8">
        <p className="text-[12.5px]/[17px] text-mute">{date.format(d.now)}</p>
        <h1 className="mt-1.5 text-balance text-2xl font-semibold tracking-[-0.025em] sm:text-[30px]/9">{x.hangs(press.length)} <span className="text-mute">{standing}</span></h1>
      </header>

      {(press.length > 0 || waiting.length > 0) && (
        <section aria-label={x.hangs(press.length)} className="desk-tray mt-6 rounded-2xl bg-panel">
          {large.length > 0 && (
            <div className={`grid ${["", "", "md:grid-cols-2", "md:grid-cols-[1.2fr_1fr_1fr]"][large.length]}`}>
              {large.map((a, n) => (
                <article key={a.id} id={`ask-${a.id}`} className={`flex min-w-0 scroll-mt-6 flex-col p-5 ${n > 0 ? "border-line max-md:border-t md:border-l" : ""}`}>
                  {by(a)}
                  <h2 className="mt-3">{dialog(a, { className: "line-clamp-3 cursor-pointer text-left text-[17px]/[23px] font-semibold tracking-[-0.01em] underline-offset-4 hover:underline", content: a.title })}</h2>
                  {firstLine(a.why) && <p className="mt-1.5 line-clamp-2 text-mute">{firstLine(a.why)}</p>}
                  {/* What does not fit is one tap away, said where a yes is offered beside it. */}
                  {a.why && a.why.length > TODAY.reason && <div className="mt-1 text-[13px]">{dialog(a, { className: `cursor-pointer ${quiet} underline`, content: x.readOn }, x.readOn)}</div>}
                  {a.kind === "task" && <div className="mt-3"><Advice a={a} t={t} /></div>}
                  <div className="mt-auto pt-4">{buttons(a)}</div>
                </article>
              ))}
            </div>
          )}
          {rows.length > 0 && (
            <ul className="border-t border-line px-5">
              {rows.map((a, n) => (
                <li key={a.id} id={`ask-${a.id}`} className={`flex scroll-mt-6 flex-wrap items-center gap-x-4 gap-y-2 py-1.5 ${n > 0 ? "border-t border-line" : ""}`}>
                  <span className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-64">
                    <span aria-hidden title={nameOf(a.by)} className={`h-2 w-2 shrink-0 rounded-full ${toneOf(a.by)}`} />
                    {dialog(a, { className: "min-w-0 cursor-pointer text-left font-medium max-sm:line-clamp-2 sm:truncate underline-offset-4 hover:underline", content: a.title })}
                    <span className="shrink-0 text-[13px] text-mute max-xl:hidden">{nameOf(a.by)}</span>
                  </span>
                  <span className="shrink-0 text-[13px] text-danger max-sm:flex-1">{x.standsSince(since(a.since))}</span>
                  <span className="shrink-0">{buttons(a, true)}</span>
                </li>
              ))}
            </ul>
          )}
          {beyond > 0 && <p className="border-t border-line px-5 py-3"><Link href={needHref} className={quiet}>{x.beyond(beyond)}</Link></p>}
          {waiting.length > 0 && (
            <div className={`flex min-h-11 flex-wrap items-center gap-x-5 gap-y-1 px-5 py-2.5 text-[13px]/[18px] ${press.length ? "border-t border-line" : ""}`}>
              <span className="font-medium">{x.canWait}</span>
              {waiting.map((w) => <span key={w.key} className="flex min-w-0 max-w-72">{w.node}</span>)}
              {calm.length > TODAY.wait && <Link href={needHref} className={quiet}>{x.beyond(calm.length - TODAY.wait)}</Link>}
            </div>
          )}
        </section>
      )}
      {wait && <div className="mt-3 max-w-2xl px-1">{wait}</div>}
      {figures && <div className="mt-6">{figures}</div>}

      <div className="mt-6 grid gap-x-8 gap-y-6 xl:grid-cols-[minmax(0,1fr)_232px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Day d={d} t={t} x={x} time={time} dayKey={new Intl.DateTimeFormat("en-CA", { timeZone })} status={status} contact={contact}
            open={(e, trigger) => <NewDialog key={e.id} label={e.title} title={e.title} close={t.common.close} trigger={trigger}><EntryView e={e} t={t} locale={locale} time={time} who={nameOf(e.by ?? "")} tone={toneOf(e.by ?? "")} runHref={runHref} /></NewDialog>}
            ask={(a, trigger) => dialog(a, trigger)} />
          <div className="[&>div]:p-0 [&_form]:rounded-2xl [&_form]:border-line [&_form]:bg-panel [&_form]:shadow-none">
            {composer}
            <p className="mt-2 px-1 text-[13px]"><Link href={talkHref} className={quiet}>{x.talk}</Link></p>
          </div>
        </div>
        <aside aria-label={t.nav.journal} className="min-w-0">
          <h2 className="flex items-baseline justify-between gap-3 text-[15px] font-semibold">{t.nav.journal}<Link href="/journal" className={`text-[13px] font-normal ${quiet}`}>{x.readAll}</Link></h2>
          <p className="mt-1 text-[12.5px]/[17px]"><Link href="/journal?verify=1" title={x.sealedHint} className={`inline-flex items-center gap-1.5 ${quiet}`}><ShieldCheck size={13} aria-hidden />{x.sealed}</Link></p>
          <ol className="mt-4 grid gap-4 max-xl:sm:grid-cols-2">
            {lines.length === 0 && <li className="text-mute">{x.noJournal}</li>}
            {lines.map((l) => {
              const text = <><span className="line-clamp-3 text-[13px]/[18px]">{l.text}</span><span className="block text-[12.5px]/[17px] text-mute">{l.who}</span></>;
              return (
                <li key={l.id} className="flex gap-2">
                  <span className="w-10 shrink-0 text-[12.5px]/[18px] tabular-nums text-mute">{time.format(l.at)}</span>
                  {l.href ? <Link href={l.href} className="min-w-0 underline-offset-4 hover:underline">{text}</Link> : <span className="min-w-0">{text}</span>}
                </li>
              );
            })}
          </ol>
        </aside>
      </div>
      <div className="mt-6 empty:hidden">{offers}</div>
    </Frame>
  );
}

/** The sheet: the main AI on top, the agents under it as the heads of the day's columns, and the day under them. */
function Day({ d, t, x, time, dayKey, status, contact, open, ask }: { d: DeskToday; t: Dict; x: Words; time: Intl.DateTimeFormat; dayKey: Intl.DateTimeFormat; status: string; contact: (trigger: { className: string; content: ReactNode }) => ReactNode; /** An entry, and a question that stands in the day, as the button that opens it in full. */ open: (e: Entry, trigger: { className: string; content: ReactNode }) => ReactNode; ask: (a: DeskAsk, trigger: { className: string; content: ReactNode }) => ReactNode }) {
  const team = d.columns.length;
  // The main AI's own runs stand in a last column of their own; without a team it is the only one.
  const own = team === 0 || d.entries.some((e) => e.column === d.main.key);
  const columns = [...d.columns, ...(own ? [d.main] : [])];
  const at = (e: { at: Date }) => time.format(e.at);
  // What was asked today and still stops an agent stands at its time in the agent's column.
  const today = dayKey.format(d.now);
  const columnKeys = new Set(columns.map((c) => c.key));
  const under = new Map(d.entries.map((e) => [e.id, e]));
  const asked = d.asks.filter((a) => !a.canWait && dayKey.format(a.since) === today).map((a) => ({ ask: a, at: a.since, column: d.columnOf[a.by] ?? d.main.key })).filter((a) => columnKeys.has(a.column));
  const times = [...new Set([...d.entries, ...asked].sort((a, b) => a.at.getTime() - b.at.getTime()).map(at))];
  const isPast = (hm: string) => hm <= time.format(d.now);
  const past = times.filter(isPast), coming = times.filter((hm) => !isPast(hm));
  const shownPast = past.slice(-TODAY.before), shownNext = coming.slice(0, TODAY.after);
  const earlier = past.length - shownPast.length, later = coming.length - shownNext.length;
  const row = (hm: string) => (
    <div key={hm} className="contents">
      <span className="py-1.5 text-[12.5px]/[18px] tabular-nums text-mute">{hm}</span>
      {columns.map((c, n) => (
        <div key={c.key} className={`flex min-w-0 flex-col gap-1.5 px-1 py-1 ${n > 0 ? "border-l border-line" : ""}`}>
          {[...under.values()].filter((e) => e.column === c.key && at(e) === hm).map((e) => <Slot key={e.id} e={e} x={x} open={open} />)}
          {asked.filter((a) => a.column === c.key && at(a) === hm).map(({ ask: a }) => (
            <div key={a.id} className="grid">{ask(a, { className: "cursor-pointer hyphens-auto rounded-lg bg-bg px-2 py-1.5 text-left hover:bg-line", content: <>
              <span className="flex items-start gap-1.5 text-[13.5px]/[18px] font-medium"><span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-danger" /><span className="line-clamp-2 min-w-0 break-words">{a.title}</span></span>
              <span className="mt-0.5 block text-[12.5px]/[17px] text-mute">{x.hangsOnYou}</span>
            </> })}</div>
          ))}
        </div>
      ))}
    </div>
  );
  const top = contact({
    className: "group flex cursor-pointer items-center gap-3 rounded-xl px-2 py-1 text-left hover:bg-bg",
    content: <>
      <Mark size={36} />
      <span className="min-w-0"><span className="block font-semibold">{t.desk.contactName}</span><span className={`block text-[12.5px]/[17px] ${d.main.still ? "font-medium" : "text-mute"}`}>{d.main.still ? x.waitsOnYou : status}</span></span>
    </>,
  });
  const wide = { gridColumn: `2 / span ${Math.max(1, team)}` };
  return (
    <section className="rounded-2xl border border-line bg-panel px-4 pb-5 pt-4 sm:px-5">
      <h2 className="text-[15px] font-semibold">{x.heartbeat}</h2>
      <div className="overflow-x-auto pb-1">
        <div className="grid" style={{ gridTemplateColumns: `44px repeat(${columns.length}, minmax(${columns.length > 1 ? 116 : 0}px, 1fr))` }}>
          {/* On a phone the team is wider than the screen and scrolls: the main AI stands at its start, without the wires. */}
          <div style={wide} className="flex justify-start pt-1 md:justify-center">
            {top}
          </div>
          {own && team > 0 && <span />}
          {team > 0 && <>
            <span style={{ gridColumn: 1 }} />
            <span aria-hidden style={wide} className="desk-wire mx-auto h-3.5 border-l max-md:opacity-0" />
            {own && <span />}
            <span />
            {columns.map((c, n) => (
              <span key={c.key} aria-hidden className="relative h-3.5">
                {n < team && (team === 1 ? <span className="desk-wire absolute max-md:hidden inset-y-0 left-1/2 border-l" />
                  : n === 0 ? <span className="desk-wire absolute max-md:hidden inset-y-0 left-1/2 right-0 rounded-tl-lg border-l border-t" />
                  : n === team - 1 ? <span className="desk-wire absolute max-md:hidden inset-y-0 left-0 right-1/2 -mr-px rounded-tr-lg border-r border-t" />
                  : <><span className="desk-wire absolute max-md:hidden inset-x-0 top-0 border-t" /><span className="desk-wire absolute max-md:hidden inset-y-0 left-1/2 border-l" /></>)}
              </span>
            ))}
          </>}
          <span />
          {columns.map((c) => <Head key={c.key} c={c} x={x} name={c.name ?? (team > 0 ? x.itself : null)} time={time} />)}

          <h2 className="col-span-full mb-2 mt-6 flex items-baseline justify-between text-[15px] font-semibold">
            <span>{x.calendar}</span><Link href="/schedule" className={`sticky right-0 text-[13px] font-normal ${quiet}`}>{x.threeDays}</Link>
          </h2>
          {earlier > 0 && <Link href="/schedule?v=day" className={`col-span-full pb-1.5 pl-11 text-[12.5px] ${quiet}`}>{x.earlier(earlier)}</Link>}
          {shownPast.map(row)}
          <div className="col-span-full flex items-center py-1" aria-label={x.now(time.format(d.now))}>
            <span className="rounded-full bg-ink px-1.5 text-[11.5px]/[18px] font-medium tabular-nums text-bg">{time.format(d.now)}</span>
            <span className="h-px flex-1 bg-ink" />
          </div>
          {shownNext.map(row)}
          {later > 0 && <Link href="/schedule?v=day" className={`col-span-full pl-11 pt-1.5 text-[12.5px] ${quiet}`}>{x.later(later)}</Link>}
          {times.length === 0 && <p className="col-span-full pl-11 pt-1 text-mute">{x.nothingPlanned}</p>}
          {times.length > 0 && coming.length === 0 && <p className="col-span-full pl-11 pt-1 text-[13px] text-mute">{x.nothingMore}</p>}
        </div>
      </div>
    </section>
  );
}

/** An agent as the head of its column: its name, its pulse and one line on how it stands. */
function Head({ c, x, name, time }: { c: Lane; x: Words; name: string | null; time: Intl.DateTimeFormat }) {
  const text = c.waits > 0 ? x.waitsOnYou : c.running ? c.running : c.atWork ? x.atWork : c.lastAt ? x.lastAt(time.format(c.lastAt)) : x.quietToday;
  return (
    <div className="flex min-w-0 flex-col items-center px-1.5 pt-1.5 text-center">
      {name && <p className="flex max-w-full items-center gap-1.5 font-medium"><span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${c.tone === null ? "bg-ink" : calTone(c.tone)}`} /><span className="truncate" title={name}>{name}</span></p>}
      <Pulse c={c} />
      <p title={text} className={`line-clamp-2 max-w-full break-words text-[12.5px]/[17px] ${c.waits > 0 ? "font-medium text-ink" : "text-mute"}`}>{text}</p>
    </div>
  );
}

/** The last hours of one agent as a heart monitor: its beats where they were, a dot that breathes while it is at work, a flat line in red while it stands still. */
function Pulse({ c }: { c: Lane }) {
  const slots = 4, w = slots * BEAT.w + 8;
  const n = Array.from({ length: slots }, (_, i) => c.beats.filter((b) => Math.min(slots - 1, Math.floor(b.x * slots)) === i).reduce((sum, b) => sum + b.n, 0));
  const flat = c.still || n.every((v) => v === 0);
  return (
    <svg key={flat ? "flat" : "beat"} aria-hidden viewBox={`0 0 ${w} ${BEAT.h}`} className="my-0.5 h-[34px] w-full max-w-[120px]">
      {flat ? <path d={`M4 ${BEAT.base}H${w - 4}`} fill="none" strokeWidth={1.75} strokeLinecap="round" className={c.still ? "stroke-danger" : "stroke-line"} />
        : n.map((v, i) => (
          <path key={i} transform={`translate(${4 + i * BEAT.w} 0)`} d={v > 0 ? beatPath(v) : `M0 ${BEAT.base}H${BEAT.w}`} pathLength={1} fill="none" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" className="desk-pulse" style={{ animationDelay: `${i * 0.25}s` }} />
        ))}
      {!c.still && c.live && <circle cx={w - 4} cy={BEAT.base} r={3} className="desk-tip" />}
    </svg>
  );
}

/** One entry of the day: what is done is filled and says what came of it, what runs has an edge, what comes is only its name. */
function Slot({ e, x, open }: { e: Entry; x: Words; open: (e: Entry, trigger: { className: string; content: ReactNode }) => ReactNode }) {
  const done = e.state === "done", running = e.state === "running";
  const note = done ? firstLine(e.summary) : running ? x.running : e.state === "skipped" ? firstLine(e.summary) ?? x.state.skipped : e.state === "failed" ? firstLine(e.summary) ?? x.state.failed : e.state === "missed" ? x.state.missed : e.state === "waiting" ? x.state.waiting : e.due ? x.state.due : null;
  const box = `block w-full cursor-pointer text-left hyphens-auto rounded-lg px-2 py-1.5 ${done ? "bg-bg" : running ? "desk-wire border bg-panel" : ""}`;
  const body = <>
    <span className={`flex items-start gap-1.5 text-[13.5px]/[18px] ${done || running ? "font-medium" : "text-mute"}`}>
      {done && <Check size={14} strokeWidth={2.5} aria-label={x.state.done} className="mt-0.5 shrink-0 text-ok" />}
      <span className="line-clamp-2 min-w-0 break-words">{e.title}</span>
    </span>
    {note && <span className={`mt-0.5 line-clamp-3 break-words text-[12.5px]/[17px] ${done ? "" : "text-mute"}`}>{note}</span>}
    {e.who && <span className="mt-0.5 block truncate text-[12px]/[16px] text-mute">{e.who}</span>}
  </>;
  return open(e, { className: `${box} hover:bg-line`, content: body });
}

/**
 * An entry of the day opened, to read only: who, when and how it stands, then what came of it in full (or why nothing
 * did, or that it is still to come), what stood out, and what it is for. Its steps and changing it are a click further.
 */
function EntryView({ e, t, locale, time, who, tone, runHref }: { e: Entry; t: Dict; locale: Locale; time: Intl.DateTimeFormat; who: string; tone: string; runHref: (id: string) => string }) {
  const x = t.desk.overview, p = t.companyPulse;
  const ai = e.ai ?? p.yourAi;
  const missed = e.missed ? missedText(p, e.missed, ai, format(locale, t).when) : null;
  const says = e.state === "running" ? x.running : e.state === "planned" ? (e.due ? x.state.due : x.entry.planned) : x.state[e.state];
  const bad = e.state === "failed" || e.state === "missed";
  const hint = missed ? [missed.why, missed.fix].filter(Boolean).join(" ") : e.state === "waiting" ? p.waitingHint : e.due ? p.dueHint(ai) : e.state === "planned" ? x.entry.startsAt(time.format(e.at)) : e.state === "running" ? x.entry.noReport : null;
  const about = e.instructions && <Markdown text={e.instructions} className="text-sm text-mute" />;
  const figures = Object.entries(e.figures ?? {});
  const label = "text-[13px] font-medium text-mute";
  return (
    <div className="flex flex-col gap-5 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[13px] font-medium ${bad ? "border-danger/40 text-danger" : e.state === "done" ? "border-ok/40 text-ok" : "border-line"}`}>{e.state === "done" && <Check size={13} strokeWidth={2.5} aria-hidden />}{says}</span>
        <span className="tabular-nums">{time.format(e.at)}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-mute"><span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${tone}`} />{who}</span>
      </div>
      {e.summary ? <Markdown text={e.summary} className="text-base" /> : hint && <p className="text-base leading-relaxed">{hint}</p>}
      {e.notable && <div className="rounded-lg bg-bg p-3"><p className={label}>{p.notable}</p><Markdown text={e.notable} className="mt-1" /></div>}
      {e.deviation && <div className="rounded-lg bg-bg p-3"><p className={label}>{p.deviation}</p><Markdown text={e.deviation} className="mt-1" /></div>}
      {figures.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {figures.map(([k, v]) => <div key={k} className="contents"><dt className="text-mute">{k}</dt><dd className="font-medium tabular-nums">{String(v)}</dd></div>)}
        </dl>
      )}
      {/* `data-live`: left open in a closed dialog it must not hold back the page's refresh. */}
      {about && (e.summary
        ? <details data-live><summary className={`cursor-pointer ${label} hover:text-ink`}>{x.entry.about}</summary><div className="mt-2">{about}</div></details>
        : <div><p className={label}>{x.entry.about}</p><div className="mt-1.5">{about}</div></div>)}
      {e.recurrence && <p className="text-[13px] text-mute">{describeRecurrence(e.recurrence, t, locale)}</p>}
      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        {e.runId && <Link href={runHref(e.runId)} className="btn">{x.entry.steps}</Link>}
        {missed?.fix && e.missed?.fix === "wake" && <Link href="/connect" className="btn">{p.missedWake}</Link>}
        <Link href={`/schedule?o=${encodeURIComponent(e.id)}`} className="btn">{x.entry.edit}</Link>
      </div>
    </div>
  );
}
