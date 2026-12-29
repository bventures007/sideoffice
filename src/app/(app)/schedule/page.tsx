import { ActionForm } from "@/components/ActionForm";
import { ChangeLog } from "@/components/ChangeLog";
import { textStart, withoutLivesIn } from "@/core/lives-in";
import Link from "next/link";
import { Swipe } from "@/components/Swipe";
import { cookies } from "next/headers";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Calendar, type CalendarDate } from "@/components/Calendar";
import { CalendarForm, type CalTexts } from "@/components/CalendarForms";
import { clockIn } from "@/components/calendar-layout";
import { Group, Row } from "@/components/List";
import { entryRecurrence, type EntryData } from "@/core/calendar";
import { fieldLabel } from "@/core/field-labels";
import { contractTitle, docHref } from "../books/shared";
import { CAL_NONE, CAL_TINTS, CAL_TONES, calTone } from "@/components/calendar-tones";
import { AheadCard } from "@/components/Ahead";
import { Empty, format, Frame, Page } from "@/components/ui";
import { accountList, aheadView, calendarList, calendarView, changeHistory, contractList, HEARTBEAT, occurrenceStanding, syncStanding, projectList, roleList, runGet, scheduleList, takenOverView, routineCarriers, scheduleOccurrences, skillList } from "@/core/ops";
import { localDate, zonedToUtc, type Recurrence } from "@/core/schedule";
import { getI18n, type Dict } from "@/i18n";
import { calendarNames, describeRecurrence } from "@/lib/describe";
import { missedText } from "@/lib/missed";
import { intlLocale } from "@/i18n/locales";
import { requireWorkspace } from "@/lib/session";
import { removeCalendar, toggleSchedule } from "../actions";

const DAY = 86400000;
/** The view the person last picked on this device; written only by a pick, so a fresh timetable opens in three days. */
const VIEW_COOKIE = "timetable_view_picked";
const tone: Record<string, string> = { done: "text-ink", running: "text-accent", planned: "text-mute", missed: "text-danger", failed: "text-danger", skipped: "text-mute", unfinished: "text-danger" };

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ d?: string; v?: string; run?: string; m?: string; e?: string; /** An entry opened on arrival, ready to change: `<schedule id>|<its time in ms>`, as the desk names it. */ o?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const x = t.schedule;
  const f = format(locale, t);
  const tz = workspace.timezone;
  const il = intlLocale(locale);
  const { d, v, run, m, e, o: wanted } = await searchParams;

  if (run) {
    const detail = await runGet(workspace.id, run).catch(() => null);
    if (detail) return <RunDetail detail={detail} x={x} f={f} kinds={t.journal.kind} />;
  }

  // One entry's history: every version of its wording, times and who does it, read off the journal. A routine that
  // runs in another AI shows here what a comparison brought in from there.
  if (e) {
    const [history, plans, skills, accounts, roles] = await Promise.all([changeHistory(workspace.id, "schedule", e), scheduleList(workspace.id), skillList(workspace.id), accountList(workspace.id), roleList(workspace.id)]);
    const plan = plans.find((p) => p.id === e);
    if (plan || history.changes.length) {
      const c = t.changeLog;
      const show = (field: string, value: unknown) =>
        value == null || value === "" ? c.none
        : field === "recurrence" ? describeRecurrence(value as Recurrence, t, locale)
        : field === "skillKey" ? skills.find((k) => k.key === value)?.name ?? String(value)
        : field === "roleKey" ? roles.find((r) => r.key === value)?.name ?? String(value)
        : field === "accountKeys" ? (Array.isArray(value) && value.length ? value.map((k) => accounts.find((a) => a.key === k)?.name ?? String(k)).join(", ") : c.none)
        : field === "active" ? (value ? c.yes : c.no)
        : String(value);
      return (
        <Frame read>
          <Link href="/schedule" className="text-sm text-mute hover:text-ink">← {x.title}</Link>
          <h1 className="mt-6 text-lg font-medium">{plan?.title ?? history.changes.find((h) => h.changes.some((ch) => ch.field === "title"))?.changes.find((ch) => ch.field === "title")?.after as string ?? e}</h1>
          {plan && <p className="mt-1 text-sm text-mute">{[describeRecurrence(plan.recurrence, t, locale), plan.agent, plan.runsIn ? `${x.detail.runsIn} ${plan.runsIn}` : null].filter(Boolean).join(" · ")}</p>}
          <div className="mt-8">
            <ChangeLog
              history={history}
              t={c}
              labels={{ title: t.skills.cName, instructions: x.detail.instructions, recurrence: x.detail.repeats, agent: x.detail.by, skillKey: x.detail.skill, accountKeys: x.detail.accounts, runsIn: x.detail.runsIn, active: c.active }}
              texts={["instructions"]}
              show={show}
              when={f.when}
              actor={f.actor}
              member={(key) => roles.find((r) => r.key === key)?.name ?? key}
              moreHref={`/journal?ref=${encodeURIComponent(`schedule:${e}`)}`}
            />
          </div>
        </Frame>
      );
    }
  }

  // Days are handled as UTC-midnight stand-ins for local calendar dates; a week runs Monday to Sunday.
  const today = localDate(new Date(), tz);
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(d ?? "") ? new Date(`${d}T00:00:00Z`) : new Date(Date.UTC(today.y, today.m - 1, today.d));
  // Day and three days give the hours of fewer days more room; three days begin at the day shown, not on a Monday.
  // Without a view in the address the one last chosen on this device holds (`Calendar` keeps it in a cookie);
  // until one was ever chosen, three days, with every member shown.
  const chosen = v ?? (await cookies()).get(VIEW_COOKIE)?.value;
  const view = chosen === "month" || chosen === "day" || chosen === "week" ? chosen : "days";
  const span = { day: 1, days: 3, week: 7 } as const;
  const mondayOf = (date: Date) => new Date(date.getTime() - ((date.getUTCDay() || 7) - 1) * DAY);
  const monthStart = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
  const firstDay = view === "month" ? mondayOf(monthStart) : view === "week" ? mondayOf(anchor) : anchor;
  const monthEnd = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0));
  const count = view !== "month" ? span[view] : Math.ceil((monthEnd.getTime() - firstDay.getTime() + DAY) / (7 * DAY)) * 7;
  const days = Array.from({ length: count }, (_, i) => new Date(firstDay.getTime() + i * DAY));
  const startOf = (date: Date) => zonedToUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), 0, 0, tz);
  const [items, plans, skills, roles, projects, ownCalendars, contracts, accounts] = await Promise.all([scheduleOccurrences(workspace.id, startOf(days[0]), startOf(new Date(days.at(-1)!.getTime() + DAY)), { paused: true }), scheduleList(workspace.id), skillList(workspace.id, { activeOnly: true }), roleList(workspace.id), projectList(workspace.id), calendarList(workspace.id), contractList(workspace.id), accountList(workspace.id)]);
  const [taken, carriers] = await Promise.all([takenOverView(workspace.id), routineCarriers(workspace.id)]);
  const [standing, sync] = await Promise.all([occurrenceStanding(workspace.id, items, undefined, carriers), plans.some((p) => p.skillKey) ? syncStanding(workspace.id) : null]);
  // The entries that run the sync also say how it stands now: in step, or what is open, or that nothing was ever compared.
  const syncLine = (() => {
    const b = sync?.now;
    if (!b?.syncedAt) return x.sync.never;
    const at = f.when(b.syncedAt), shownNames = b.names.slice(0, 3);
    const line = b.open ? x.sync.open(b.open, shownNames.length ? t.desk.backup.names(shownNames, Math.max(0, b.open - shownNames.length)) : "", at) : b.kept ? x.sync.inStep(at) : x.sync.late(at);
    return b.onlyThere ? `${line}. ${x.sync.onlyYou(b.onlyThere)}` : line;
  })();
  const silent = new Map(taken.filter((o) => o.silentSince).map((o) => [o.scheduleId, o.silentSince!]));
  // A project's calendar is there while the project runs; the company's own always.
  const calendars = ownCalendars.filter((c) => !c.project || c.project.status === "open");
  const viewed = await calendarView(workspace.id, calendars.map((c) => c.key), days[0].toISOString().slice(0, 10), days.at(-1)!.toISOString().slice(0, 10));
  const skillName = (key: string | null) => skills.find((k) => k.key === key)?.name;
  const accountNames = (keys: string[]) => keys.map((k) => accounts.find((a) => a.key === k)?.name ?? k);
  const now = new Date();
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, "0");
  const dayName = new Intl.DateTimeFormat(il, { weekday: "short", timeZone: "UTC" });
  const dayDate = new Intl.DateTimeFormat(il, { day: "numeric", month: "short", timeZone: "UTC" });
  const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz });
  const { weekdays: weekdayNames, months: monthNames } = calendarNames(locale);
  // Client components can only receive plain data, so the rule formatters stay on the server.
  const { rule: _rule, more: _more, bundle: _bundle, sync: _sync, dueHint: _dueHint, cal, ...formTexts } = x;
  void _rule; void _more; void _bundle; void _sync; void _dueHint;
  const { kinds: calKinds, kindHints: _kindHints, showsLine, forProject, list: calList, none: noCalendars, edit: _edit, filter: calFilter, allDay, repeats, place, note, object, openObject, moveWhich, ...calForm } = cal;
  void _edit; void _kindHints;
  const calTexts: CalTexts = calForm;
  const describe = (r: Recurrence) => describeRecurrence(r, t, locale);
  // The calendars one can hide: a team member that has entries, each with its colour, and the entries nobody is named for.
  const laneOf = (key: string | null) => (key && roles.some((r) => r.key === key) ? key : "");
  const lanes = [
    ...roles.map((r, i) => ({ key: r.key, name: r.name, tone: calTone(i) })).filter((r) => plans.some((p) => p.roleKey === r.key)),
    ...(plans.some((p) => !laneOf(p.roleKey)) ? [{ key: "", name: x.filter.noRole, tone: CAL_NONE }] : []),
  ];
  const toneOf = (key: string | null) => lanes.find((l) => l.key === laneOf(key))?.tone ?? CAL_NONE;
  // A rule in words without a time for a date that lasts all day: the time is put in as a mark and taken out with the word before it.
  const ruleText = (e: EntryData) => {
    const rule = entryRecurrence(e);
    if (!rule) return null;
    // Its first day is the date itself, which the card already says.
    const r = { ...rule, start: undefined };
    return e.time ? describe(r) : describe({ ...r, time: "§" }).replace(/\s+\S+\s+§/, "");
  };
  const dates: CalendarDate[] = viewed.map((i) => ({ calendar: i.calendar, kind: i.kind, key: i.key, kindLabel: contractTitle(i.contract, locale), title: i.title, date: i.date, time: i.time, endDate: i.endDate, endTime: i.endTime, place: i.place, note: i.note, series: i.series, rule: i.kind === "entry" ? ruleText(i.data as EntryData) : null, entry: i.kind === "entry" ? (i.data as EntryData) : null, href: i.kind === "object" ? docHref(i.contract, i.key) : null }));
  const calendarChoices = calendars.map((c) => ({ key: c.key, name: c.name, tone: c.tone }));
  const contractChoices = contracts.filter((c) => c.name !== "calendar_entry").map((c) => ({ name: c.name, title: contractTitle(c.name, locale), fields: Object.keys((c.schema as { properties?: object }).properties ?? {}).map((name) => ({ name, label: fieldLabel(c.name, name, locale) })) }));
  const openProjects = projects.filter((p) => p.status === "open").map((p) => ({ id: p.id, title: p.title }));
  // Projects have days too: the day one should be finished and the days of its steps. A dropped one is not shown.
  const ahead = await aheadView(workspace.id);
  const todayIso = `${today.y}-${pad(today.m)}-${pad(today.d)}`;
  const dated = projects.filter((p) => p.status !== "dropped").flatMap((p) => [
    ...(p.due ? [{ date: p.due, kind: "project" as const, title: p.title, sub: "", done: p.status === "done" }] : []),
    ...p.steps.filter((st) => st.due && st.status !== "skipped").map((st) => ({ date: st.due!, kind: "step" as const, title: st.title, sub: p.title, done: st.status === "done" || p.status === "done" })),
  ]);
  const marks = dated.filter((m) => m.date >= iso(days[0]) && m.date <= iso(days.at(-1)!)).map((m) => ({ ...m, late: !m.done && m.date < todayIso }));
  const entries = items.map((o) => {
    const l = localDate(o.dueAt, tz);
    const st = standing.get(o)!;
    const status = o.paused ? "paused" : o.run?.unfinished ? "unfinished" : (o.run?.status ?? (st.missed?.comparedAt ? "compared" : st.due ? "due" : st.state));
    // What a time without a report says instead: why it was missed and what helps, or that its report is still awaited.
    const ai = carriers.who.get(o.scheduleId)?.ai ?? t.companyPulse.yourAi;
    const why = st.missed ? missedText(t.companyPulse, st.missed, ai, f.when) : null;
    const hint = why?.why ?? (st.due ? x.dueHint(ai, HEARTBEAT.graceMinutes) : st.state === "waiting" ? t.companyPulse.waitingHint : null);
    return { id: o.scheduleId, role: laneOf(o.roleKey), date: `${l.y}-${pad(l.m)}-${pad(l.d)}`, time: clock.format(o.dueAt), when: f.when(o.dueAt), past: o.dueAt < now, summary: o.run?.summary ?? null, title: o.title, sub: [o.agent, skillName(o.skillKey) !== o.title ? skillName(o.skillKey) : null].filter(Boolean).join(" · "), status, statusLabel: o.paused ? x.paused : x.status[status], notable: o.run?.notable ?? null, deviation: o.run?.deviation ?? null, runId: o.run?.id ?? null, hint, fix: why?.fix ?? null, wake: Boolean(why?.fix && st.missed?.fix === "wake") };
  });
  // Its very time where that is shown, else any time of the same entry.
  const openAt = wanted ? [items.findIndex((o) => `${o.scheduleId}|${o.dueAt.getTime()}` === wanted), items.findIndex((o) => o.scheduleId === wanted.split("|")[0])].find((i) => i >= 0) : undefined;
  const step = (n: number) => iso(view !== "month" ? new Date(anchor.getTime() + n * span[view] * DAY) : new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + n, 1)));
  const fullDay = new Intl.DateTimeFormat(il, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const period = view === "month" ? `${monthNames[anchor.getUTCMonth()]} ${anchor.getUTCFullYear()}` : view === "day" ? fullDay.format(days[0]) : `${dayDate.format(days[0])} – ${dayDate.format(days.at(-1)!)} ${days.at(-1)!.getUTCFullYear()}`;
  const entryProps = { t: calTexts, rec: { fFreq: x.fFreq, freq: x.freq, fTime: x.fTime, fWeekdays: x.fWeekdays, fDay: x.fDay, lastDay: x.lastDay, quarterStart: x.quarterStart, quarterEnd: x.quarterEnd, fMonth: x.fMonth, fDate: x.fDate, rec: x.rec }, voice: t.voice, weekdays: weekdayNames, months: monthNames, save: t.common.save, saved: t.common.saved, calendars: calendarChoices };
  const formProps = { t: formTexts, voice: t.voice, weekdays: weekdayNames, months: monthNames, save: t.common.save, saved: t.common.saved, skills: skills.map((k) => ({ key: k.key, name: k.name })), roles: roles.map((r) => ({ key: r.key, name: r.name })), accounts: accounts.map((a) => ({ key: a.key, name: a.name })) };

  return (
    <Page
      title={x.title}
      hint={x.hint}
    >

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <nav className="flex items-center gap-1 text-sm">
            <Link href={`/schedule?v=${view}&d=${step(-1)}`} aria-label={x.prev} title={x.prev} className="btn px-2"><ChevronLeft size={16} /></Link>
            <Link href={`/schedule?v=${view}`} className="btn">{x.now}</Link>
            <Link href={`/schedule?v=${view}&d=${step(1)}`} aria-label={x.next} title={x.next} className="btn px-2"><ChevronRight size={16} /></Link>
          </nav>
          <p className="text-sm font-medium">{period}</p>
        </div>
        <nav className="inline-flex rounded-lg border border-line bg-panel p-1 text-sm">
          {(["day", "days", "week", "month"] as const).map((k) => <Link key={k} href={`/schedule?v=${k}&d=${iso(anchor)}`} aria-current={k === view ? "true" : undefined} className={`rounded-md px-3 py-1 ${k === view ? "bg-bg text-ink" : "text-mute hover:text-ink"}`}>{x.view[k]}</Link>)}
        </nav>
      </div>

      <Swipe prev={`/schedule?v=${view}&d=${step(-1)}`} next={`/schedule?v=${view}&d=${step(1)}`}>
      <Calendar
        open={openAt === undefined ? undefined : entries[openAt]}
        now={clockIn(tz, now)}
        timeZone={tz}
        only={m === "cofounder" ? "" : m}
        view={view === "month" ? "month" : "hours"}
        remember={v ? { cookie: VIEW_COOKIE, view } : undefined}
        days={days.map((date) => ({ iso: iso(date), weekday: dayName.format(date), label: dayDate.format(date), number: date.getUTCDate(), inPeriod: view !== "month" || date.getUTCMonth() === anchor.getUTCMonth(), today: date.getUTCFullYear() === today.y && date.getUTCMonth() + 1 === today.m && date.getUTCDate() === today.d }))}
        entries={entries}
        lanes={lanes}
        marks={marks}
        some={{ projects: dated.length > 0, paused: plans.some((p) => !p.active) }}
        f={x.filter}
        plans={plans.map((p) => ({ id: p.id, title: p.title, instructions: p.instructions, agent: p.agent, roleKey: p.roleKey, skillKey: p.skillKey, skillName: skillName(p.skillKey) ?? null, accountKeys: p.accountKeys, accountNames: accountNames(p.accountKeys), runsIn: p.runsIn, sync: p.skillKey && sync?.skillKeys.includes(p.skillKey) ? syncLine : null, managed: p.managed, active: p.active, rule: describe(p.recurrence), recurrence: p.recurrence }))}
        d={{ sync: x.sync.label, wake: t.companyPulse.missedWake, fromSkill: x.detail.fromSkill, details: x.detail.details, repeats: x.detail.repeats, by: x.detail.by, skill: x.detail.skill, instructions: x.detail.instructions, none: x.detail.none, report: x.run.summary, notable: x.run.notable, deviation: x.run.deviation, openRun: x.detail.openRun, changes: t.changeLog.title, managed: x.detail.managed, toSkill: x.detail.toSkill, accounts: x.detail.accounts, runsIn: x.detail.runsIn, edit: x.detail.edit, pause: x.detail.pause, paused: x.paused }}
        form={formProps}
        t={{ newAt: x.add, close: t.common.close, hint: x.calendarHint, undo: x.undoMove, undone: x.moveUndone, more: x.more("{n}"), bundle: x.bundle("{n}") }}
        calendars={calendars.map((c) => ({ key: c.key, name: c.name, tone: CAL_TONES[(c.tone - 1) % CAL_TONES.length], tint: CAL_TINTS[(c.tone - 1) % CAL_TINTS.length] }))}
        dates={dates}
        entryForm={entryProps}
        dt={{ locale: il, moveWhich, scopes: cal.scopes, calendars: calFilter, allDay, repeats, place, note, object, openObject, kinds: calKinds }}
      />
      </Swipe>

      <div className="mt-12">
        <Group title={calList}>
          {ownCalendars.length === 0 ? (
            <li className="py-3 text-sm text-mute">{noCalendars}</li>
          ) : (
            ownCalendars.map((c) => (
              <Row
                key={c.key}
                title={c.name}
                sub={[c.description, c.project ? forProject(c.project.title) : null, c.shows.length ? showsLine(c.shows.map((src) => contractTitle(src.contract, locale)).join(", ")) : null].filter(Boolean).join(" · ") || null}
                right={<span aria-hidden className={`h-2.5 w-2.5 rounded-full ${CAL_TONES[(c.tone - 1) % CAL_TONES.length]}`} />}
              >
                <CalendarForm t={calTexts} save={t.common.save} saved={t.common.saved} projects={[...openProjects, ...(c.project && c.project.status !== "open" ? [{ id: c.project.id, title: c.project.title }] : [])]} contracts={contractChoices} initial={{ key: c.key, name: c.name, description: c.description, tone: c.tone, projectId: c.projectId, shows: c.shows }} />
                <ActionForm action={removeCalendar} success={t.common.saved} className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-4 text-sm text-mute">
                  <input type="hidden" name="key" value={c.key} />
                  <button className="cursor-pointer underline underline-offset-4 hover:text-danger">{calTexts.remove}</button>
                  <span>{calTexts.removeHint}</span>
                </ActionForm>
              </Row>
            ))
          )}
        </Group>
      </div>

      <h2 className="mb-3 mt-12 text-xs uppercase tracking-wider text-mute">{x.plans}</h2>
      {plans.length === 0 ? (
        <Empty>{x.noPlans}</Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line text-sm">
          {plans.map((p) => (
            <li key={p.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 py-3 ${p.active ? "" : "opacity-60"}`}>
              <div className="min-w-0 flex-1">
                <p className="font-medium"><span aria-hidden className={`mr-2 inline-block h-2 w-2 rounded-full align-middle ${toneOf(p.roleKey)}`} />{p.title}{!p.active && <span className="ml-2 text-xs font-normal text-mute">{x.paused}</span>}</p>
                <p className="text-mute">{describe(p.recurrence)}{p.agent && ` · ${p.agent}`} · {f.actor(p.createdBy)}</p>
                {skillName(p.skillKey) && skillName(p.skillKey) !== p.title && <p className="mt-0.5 text-xs text-mute">{x.bySkill}: <Link href={`/skills?s=${p.skillKey}`} className="underline underline-offset-4 hover:text-ink">{skillName(p.skillKey)}</Link></p>}
                {p.accountKeys.length > 0 && <p className="mt-0.5 text-xs text-mute">{x.detail.accounts}: <Link href="/accounts" className="underline underline-offset-4 hover:text-ink">{accountNames(p.accountKeys).join(", ")}</Link></p>}
                {p.runsIn && <p className="mt-1 text-xs"><span className="mr-1.5 inline-block rounded-full border border-warn px-2 py-0.5 text-warn">{x.detail.runsIn} {p.runsIn}</span>{" "}<span className="text-mute">{x.runsInHint}</span></p>}
                {p.active && carriers.byEntry.get(p.id) === "nobody" && <p className="mt-1 text-xs"><span className="mr-1.5 inline-block rounded-full border border-dashed border-line px-2 py-0.5 text-mute">{t.companyPulse.state.waiting}</span><Link href="/connect" className="text-mute underline-offset-4 hover:text-ink hover:underline">{carriers.unstaffed.cofounderCame ? t.companyPulse.unstaffedMember : t.companyPulse.unstaffedNoAi}</Link></p>}
                {silent.has(p.id) && <p className="mt-1 text-xs text-danger">{x.silent} {f.when(silent.get(p.id)!)} · <span className="text-mute">{x.silentHint}</span></p>}
                {p.active && (() => { const hint = ahead?.hints.find((h) => h.about.kind === "schedule" && h.about.key === p.id); return hint ? <div className="mt-2 max-w-xl"><AheadCard hint={hint} t={t} locale={locale} titled /></div> : null; })()}
                {p.instructions && (() => {
                  // A routine's prompt can be pages long: its beginning first, the whole behind a click.
                  const text = withoutLivesIn(p.instructions);
                  const { start, cut } = textStart(text, 220);
                  return cut ? (
                    <details className="mt-1 text-mute">
                      <summary className="cursor-pointer whitespace-pre-wrap hover:text-ink">{start}</summary>
                      <p className="mt-1 whitespace-pre-wrap break-words">{text}</p>
                    </details>
                  ) : text ? <p className="mt-1 whitespace-pre-wrap break-words text-mute">{text}</p> : null;
                })()}
              </div>
              <Link href={`/schedule?e=${p.id}`} className="text-xs text-mute underline underline-offset-4 hover:text-ink">{t.changeLog.title}</Link>
              {p.managed ? (
                <Link href={`/skills?s=${p.skillKey}`} className="text-xs text-mute underline underline-offset-4 hover:text-ink">{x.fromSkill}</Link>
              ) : (
              <ActionForm action={toggleSchedule} success={t.common.saved}>
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="active" value={p.active ? "0" : "1"} />
                <button className="btn px-2 py-1 text-xs">{p.active ? x.pause : x.resume}</button>
              </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="mt-4 max-w-2xl text-sm text-mute">{x.wake}</p>
    </Page>
  );
}

function RunDetail({ detail, x, f, kinds }: { detail: Awaited<ReturnType<typeof runGet>>; x: Dict["schedule"]; f: ReturnType<typeof format>; kinds: Record<string, string> }) {
  const { run, schedule, entries } = detail;
  return (
    <Page title={schedule.title} read>
      <Link href="/schedule" className="text-sm text-mute hover:text-ink">← {x.run.back}</Link>
      <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-4">
        {[[x.run.due, f.when(run.dueAt)], [x.run.by, f.actor(run.actor)], [x.run.started, f.when(run.startedAt)], [x.run.finished, run.finishedAt ? f.when(run.finishedAt) : x.status.running]].map(([k, v]) => (
          <div key={k}><dt className="text-xs text-mute">{k}</dt><dd className="mt-0.5">{v}</dd></div>
        ))}
      </dl>

      <section className="card mt-6">
        <h2 className="text-xs uppercase tracking-wider text-mute">{x.run.summary} · <span className={tone[run.status]}>{x.status[run.status]}</span></h2>
        <p className="mt-2 whitespace-pre-wrap">{run.summary ?? "–"}</p>
        <h2 className="mt-5 text-xs uppercase tracking-wider text-mute">{x.run.notable}</h2>
        <p className={`mt-2 whitespace-pre-wrap ${run.notable ? "text-accent" : "text-mute"}`}>{run.status === "running" ? "–" : (run.notable ?? x.run.nothingNotable)}</p>
        {run.figures && Object.keys(run.figures).length > 0 && (
          <>
            <h2 className="mt-5 text-xs uppercase tracking-wider text-mute">{x.run.figures}</h2>
            <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
              {Object.entries(run.figures).map(([k, v]) => (
                <div key={k}><dt className="text-xs text-mute">{k.replaceAll("_", " ")}</dt><dd className="tabular-nums">{v}</dd></div>
              ))}
            </dl>
          </>
        )}
        {run.deviation && (
          <>
            <h2 className="mt-5 text-xs uppercase tracking-wider text-mute">{x.run.deviation}</h2>
            <p className="mt-2 whitespace-pre-wrap">{run.deviation}</p>
          </>
        )}
        {detail.unfinished && <p className="mt-5 text-sm text-danger">{x.run.unfinished}</p>}
      </section>

      {schedule.skillKey && (
        <p className="mt-6 text-sm text-mute">{x.bySkill}: <Link href={`/skills?s=${schedule.skillKey}`} className="underline underline-offset-4 hover:text-ink">{schedule.skillKey}</Link></p>
      )}
      {schedule.instructions && (
        <section className="mt-8">
          <h2 className="text-xs uppercase tracking-wider text-mute">{x.run.instructions}</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-mute">{schedule.instructions}</p>
        </section>
      )}

      <h2 className="mb-3 mt-8 text-xs uppercase tracking-wider text-mute">{x.run.journal}</h2>
      {entries.length === 0 ? (
        <Empty>{x.run.noEntries}</Empty>
      ) : (
        <ol className="divide-y divide-line border-y border-line text-sm">
          {entries.map((e) => (
            <li key={e.id} className="flex items-baseline gap-3 py-2.5">
              <span className="w-24 shrink-0 font-mono text-xs text-mute">{f.when(e.at)}</span>
              <div className="min-w-0 flex-1">
                <p className="break-words">{e.summary}</p>
                <p className="mt-0.5 text-xs text-mute">{kinds[e.kind] ?? e.kind} · <Link href={`/journal?q=${encodeURIComponent(e.summary.slice(0, 60))}`} className="hover:text-ink">#{e.id}</Link></p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Page>
  );
}
