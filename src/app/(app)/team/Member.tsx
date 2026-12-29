import Link from "next/link";
import { Group, Row, Tag } from "@/components/List";
import { Composer } from "@/components/Voice";
import { ChatStream } from "@/components/ChatThreads";
import { DeskBox, DeskChips, DeskFeed, DeskFilters, DeskFrame, FigureTiles, type DeskLine } from "@/components/WorkDesk";
import { MEMBER_VIEW, FEED_FILTERS, type kpiSources, taskGroups, type ChatThread, type FeedFilter, type FeedRow, type MailPost, type MemberView, type TaskBoardRow, type taskHistory, type TaskWhen } from "@/core/ops";
import type { Dict, Locale } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { giveTask } from "../actions";
import { TaskDetail } from "../tasks/TaskDetail";
import { figureTile } from "./Figure";
import { MemberAvatar } from "./Office";

export const MEMBER_DESK_VIEWS = ["feed", "chats", "need", "tasks", "gave", "post"] as const;
export type MemberDeskView = (typeof MEMBER_DESK_VIEWS)[number];

/**
 * One member of the team at its desk, laid out like every desk (`WorkDesk`): who it is and whether it is there, one
 * sentence, its figures; in the middle what it said and did lately, to whom and why (`memberFeed`), with chips for
 * what it needs from the founder, its tasks and what it handed on, and the field to give it a task; beside it its
 * appointments, its projects with what it waits on, and what it has, closed. Each part links to its own page.
 */
export function Member({ view, sources, feed, post = [], chats = [], unfiled = [], t, locale, timeZone, tone, who, nameOf, now, short, v, f, opened = null }: {
  view: MemberView; /** The routine that brings each figure its values. */ sources: Awaited<ReturnType<typeof kpiSources>>; feed: FeedRow[]; /** Mail given to it (mail distribution), unread first. */ post?: MailPost[];
  /** The founder's conversations with it in its AI's own app (work_chat, `chatThreads`), and for the co-founder the AIs with work and no chat near it (`chatsUnfiled`). */ chats?: ChatThread[]; unfiled?: { access: string; unfiled: number }[]; t: Dict; locale: Locale; timeZone: string; tone: string;
  who: { label: string; tone: string; note: string }; nameOf: (key: string | null) => string; now: Date;
  /** Letters for the square instead of the name's initials (the co-founder's). */ short?: string;
  v: MemberDeskView; f: FeedFilter;
  /** The one task whose history was asked for. */ opened?: { id: string; history: Awaited<ReturnType<typeof taskHistory>> } | null;
}) {
  const x = t.team.member;
  const key = view.role.key;
  const member = encodeURIComponent(key);
  const intl = intlLocale(locale);
  const time = new Intl.DateTimeFormat(intl, { hour: "2-digit", minute: "2-digit", timeZone });
  const dayFmt = new Intl.DateTimeFormat(intl, { weekday: "short", day: "numeric", month: "short", timeZone });
  const dueFmt = new Intl.DateTimeFormat(intl, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const dayKey = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone });
  const today = dayKey.format(now);
  const yesterday = dayKey.format(new Date(now.getTime() - 86400_000));
  const num = new Intl.NumberFormat(intl, { maximumFractionDigits: 1 });
  const href = (o: { v?: MemberDeskView; f?: FeedFilter }) => {
    const p = new URLSearchParams({ m: key });
    const vv = o.v ?? v, ff = o.f ?? f;
    if (vv !== "feed") p.set("v", vv);
    if (vv === "feed" && ff !== "all") p.set("f", ff);
    return `/workplace?${p}`;
  };

  // ① The head and its one sentence.
  const doing = view.running ? x.doingRun(view.running.title) : view.working ? x.doingNow(view.working.title) : null;
  const dueToday = view.tasks.filter((task) => task.when === "today" || task.when === "overdue").length;
  const below = view.figures.filter((k) => k.standing === "below_base" || k.standing === "below_worst");

  // ② Figures: at most four tiles, those it steers by first; a click opens how one developed and its target.
  const figures = view.figures.slice(0, MEMBER_VIEW.tiles).map((k) => figureTile(k, { t, locale, timeZone, source: sources[k.key] }));

  // ③ The conversation.
  const nameFor = (k: string) => (k === "founder" ? x.you : nameOf(k === "cofounder" ? null : k));
  const lines: DeskLine[] = feed
    .filter((r) => { const kinds = FEED_FILTERS[f]; return !kinds || (kinds as readonly string[]).includes(r.kind); })
    .map((r) => ({
      id: r.id, at: r.at, kind: r.kind, mine: r.mine, text: r.text,
      // A bot of the AI outside the team speaks under its own name on the co-founder's desk.
      who: !r.mine && r.by !== key ? nameFor(r.by) : r.bot ?? null,
      with: r.with.filter((w) => w.member !== r.by).map((w) => ({ label: w.member ? nameFor(w.member) : w.room === "team" && !w.label ? x.desk.teamRoom : w.label, href: w.href })),
      why: r.why ? { label: `${x.because[r.why.kind]} ${r.why.label}`, href: r.why.href } : null,
      ask: r.ask ? "/desk?v=need" : null,
    }));
  const kindTone: Record<string, string> = { run: "bg-bg text-ink", team: "bg-cal-2/15 text-ink", room: "bg-cal-3/15 text-ink", out: "bg-accent/15 text-ink", you: "bg-accent text-on-accent", note: "bg-bg text-mute", work: "bg-bg text-mute" };

  // The tasks as the task list shows them.
  const dayWord = (task: TaskBoardRow) => {
    if (!task.due) return t.tasks.noDay;
    if (task.when === "overdue") return t.tasks.overdueSince(dueFmt.format(new Date(`${task.due}T12:00:00Z`)));
    return task.due === view.today ? t.tasks.today : dueFmt.format(new Date(`${task.due}T12:00:00Z`));
  };
  const taskHref = (id: string) => `/tasks?m=${member}&t=${id}#${id}`;
  // A task opens where it stands, with what the task list shows of it; its history is read once asked for (`?t=`).
  const taskDetail = (task: TaskBoardRow) => (
    <TaskDetail task={task} t={t} locale={locale} memberName={nameOf} history={opened?.id === task.id ? opened.history : null}
      historyHref={`${href({})}&t=${task.id}`} projectHref={(p) => `/tasks?p=${p}`} contactHref={(c) => `/tasks?c=${encodeURIComponent(c)}`} scroll={false} />
  );
  const taskRow = (task: TaskBoardRow) => (
    <Row key={task.id} open={opened?.id === task.id} title={task.title}
      sub={task.next ?? (task.waitingFor === "them" ? t.tasks.waitsThem : task.projectTitle)}
      right={task.working ? <Tag tone="attention">{x.now}</Tag> : <Tag tone={task.when === "overdue" ? "danger" : task.with === "you" ? "strong" : task.with === "outside" ? "soft" : "quiet"}>{task.with === "outside" ? t.tasks.with.outside : dayWord(task)}</Tag>}>
      {taskDetail(task)}
    </Row>
  );

  const chips = [
    { key: "feed", label: x.desk.feed, href: href({ v: "feed" }), on: v === "feed" },
    // Only once a chat was filed for it: an empty chip is not shown.
    ...(chats.length || unfiled.length ? [{ key: "chats", label: t.desk.views.chats, href: href({ v: "chats" }), on: v === "chats", count: chats.length }] : []),
    { key: "need", label: x.needsYou, href: href({ v: "need" }), on: v === "need", count: view.needsYou.length, alert: true },
    { key: "tasks", label: x.tasks, href: href({ v: "tasks" }), on: v === "tasks", count: view.tasks.length },
    { key: "gave", label: x.desk.gave, href: href({ v: "gave" }), on: v === "gave", count: view.gave.length },
    // Only once mail was given to it: an empty chip is not shown.
    ...(post.length ? [{ key: "post", label: x.post.chip, href: href({ v: "post" }), on: v === "post", count: post.filter((p) => !p.read).length }] : []),
  ];
  const filters = (Object.keys(FEED_FILTERS) as FeedFilter[]).map((k) => ({ key: k, label: x.filter[k], href: href({ v: "feed", f: k }), on: f === k }));

  const main = (
    <>
      <div className="flex flex-col gap-2 border-b border-line px-4 pt-3 pb-2.5">
        <DeskChips chips={chips} label={x.desk.views} />
        {v === "feed" && <DeskFilters filters={filters} label={x.desk.filters} />}
      </div>
      {v === "feed" && (
        <DeskFeed fill lines={lines} kindLabel={(k) => x.kind[k as keyof typeof x.kind] ?? k} kindTone={(k) => kindTone[k] ?? "bg-bg text-mute"}
          day={(at) => { const k = dayKey.format(at); return { key: k, label: k === today ? x.desk.today : k === yesterday ? x.desk.yesterday : dayFmt.format(at) }; }}
          time={(at) => time.format(at)} t={{ you: x.you, why: x.desk.why, answer: x.answer }}
          empty={<>{x.desk.noFeed} <Link href="/journal" className="underline underline-offset-4 hover:text-ink">{x.desk.journal}</Link></>} />
      )}
      {v !== "feed" && <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
      {v === "need" && (
        <div className="flex flex-col gap-2 p-4">
          {view.needsYou.length === 0 ? <p className="text-sm text-mute">{x.desk.noNeeds}</p> : view.needsYou.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/50 bg-bg px-4 py-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{i.title}</span>
                {i.body && <span className="line-clamp-2 block text-mute">{i.body}</span>}
              </span>
              <Link href="/desk?v=need" className="btn btn-primary shrink-0">{x.answer}</Link>
            </div>
          ))}
        </div>
      )}
      {v === "tasks" && (
        <div className="flex flex-col gap-4 p-4">
          {view.tasks.length === 0 ? <p className="text-sm text-mute">{x.noTasks}</p> : taskGroups(view.tasks, "when").map((g) => (
            <div key={g.key ?? "none"}>
              <h3 className="mb-1 text-sm font-medium">{t.tasks.when[g.key as TaskWhen] ?? g.key}<span className="ml-1.5 text-xs font-normal text-mute">{g.tasks.length}</span></h3>
              <Group>{g.tasks.map(taskRow)}</Group>
            </div>
          ))}
          {view.done.length > 0 && (
            <div>
              <h3 className="mb-1 text-sm font-medium">{x.done}</h3>
              <Group>{view.done.map((task) => <Row key={task.id} open={opened?.id === task.id} title={task.title} right={<Tag>{task.closedAt ? dayFmt.format(task.closedAt) : t.tasks.with.done}</Tag>}>{taskDetail(task)}</Row>)}</Group>
            </div>
          )}
          <Link href={`/tasks?m=${member}`} className="text-xs text-mute hover:text-ink">{x.allTasks} →</Link>
        </div>
      )}
      {v === "gave" && (
        <div className="p-4">
          {view.gave.length === 0 ? <p className="text-sm text-mute">{x.desk.noGave}</p> : (
            <Group>{view.gave.map((task) => <Row key={task.id} open={opened?.id === task.id} title={task.title} sub={x.gaveTo(nameOf(task.to))} right={<Tag tone="soft">{dayWord(task)}</Tag>}>{taskDetail(task)}</Row>)}</Group>
          )}
        </div>
      )}
      {v === "chats" && (
        <>
          {unfiled.length > 0 && <div className="flex flex-col gap-1 px-4 pt-3">{unfiled.map((g) => <p key={g.access} className="text-xs text-mute">{t.desk.chats.unfiled(g.access, g.unfiled)}</p>)}</div>}
          <ChatStream fill threads={chats} t={t.desk.chats}
            day={(at) => { const k = dayKey.format(at); return { key: k, label: k === today ? x.desk.today : k === yesterday ? x.desk.yesterday : dayFmt.format(at) }; }}
            time={(at) => time.format(at)} />
        </>
      )}
      {v === "post" && (
        <div className="p-4">
          {post.length === 0 ? <p className="text-sm text-mute">{x.post.none}</p> : (
            <Group>{post.map((p) => (
              <Row key={p.id} title={p.subject || x.post.noSubject}
                sub={[p.from, p.by === "route" && p.route ? x.post.byRoute(p.route.from || p.route.to || p.route.subject || "") : x.post.by[p.by], p.assignedAt ? dayFmt.format(p.assignedAt) : null].filter(Boolean).join(" · ")}
                right={<Tag tone={p.late ? "danger" : p.read ? "quiet" : "strong"}>{p.late ? x.post.late : p.read ? x.post.read : x.post.unread}</Tag>} />
            ))}</Group>
          )}
          <p className="mt-3 text-xs text-mute">{x.post.hint}</p>
        </div>
      )}
      </div>}
      <div id="give" className="mt-auto border-t border-line p-3">
        <Composer compact action={giveTask} hidden={{ to: key }} t={{ ...t.voice, placeholder: x.desk.placeholder(view.role.name), hint: x.desk.hint, send: x.desk.send, sent: t.common.sent }} />
      </div>
    </>
  );

  // ④ Appointments: today with its state, then what comes next, each entry once.
  const stateOf = (o: MemberView["day"][number]) => (o.run?.unfinished ? "unfinished" : o.run ? o.run.status : o.dueAt <= now ? "missed" : "planned");
  const stateTone: Record<string, string> = { done: "text-ok", running: "text-accent", missed: "text-warn", unfinished: "text-warn", failed: "text-danger", skipped: "text-mute", planned: "text-mute" };
  const upcoming = [...new Map(view.upcoming.map((o) => [o.scheduleId, o])).values()];
  // ⑤ What it waits on: tasks it gave another member, and its own tasks waiting on people outside.
  const waits = [
    ...view.gave.map((task) => ({ id: task.id, who: nameOf(task.to), title: task.title, href: `/tasks?m=${encodeURIComponent(task.to ?? "cofounder")}&t=${task.id}#${task.id}`, when: dayWord(task) })),
    ...view.tasks.filter((task) => task.with === "outside").map((task) => ({ id: task.id, who: task.contactName ?? t.tasks.with.outside, title: task.title, href: taskHref(task.id), when: dayWord(task) })),
  ].slice(0, 5);
  const has = [
    { n: view.skills.length, label: x.has.skills, href: "/skills" },
    { n: view.knowledge.length + view.knowledgeMore, label: x.has.knowledge, href: `/brain?m=${member}` },
    { n: view.rules.length + view.rulesMore, label: x.has.rules, href: "/rules" },
    { n: view.accounts.length, label: x.has.accounts, href: "/accounts" },
    { n: view.files.length + view.documents.length, label: x.has.files, href: "/files" },
    { n: view.stages.length + view.stagesMore, label: x.has.stages, href: "/journey" },
  ];

  const side = (
    <>
      <DeskBox title={x.desk.appointments} href={`/schedule?m=${member}`} label={x.timetable}>
        <div className="mt-1 text-[11px] font-medium uppercase tracking-wider text-mute">{x.desk.todayOn(dayFmt.format(now))}</div>
        {view.day.length === 0 ? <p className="py-1.5 text-mute">{x.nothingToday}</p> : (
          <ul className="py-1">
            {view.day.map((o) => {
              const state = stateOf(o);
              return (
                <li key={`${o.scheduleId}|${o.dueAt.getTime()}`} className="grid grid-cols-[3rem_3px_minmax(0,1fr)_auto] items-center gap-2 py-1">
                  <span className="text-xs tabular-nums text-mute">{time.format(o.dueAt)}</span>
                  <span aria-hidden className={`h-5 rounded-sm ${tone}`} />
                  <span className="truncate">{o.title}</span>
                  <span className={`text-xs ${o.run?.notable && o.run.notable !== "none" ? "text-accent" : stateTone[state]}`}>{t.schedule.status[state] ?? state}</span>
                </li>
              );
            })}
          </ul>
        )}
        {upcoming.length > 0 && (
          <>
            <div className="mt-2 text-[11px] font-medium uppercase tracking-wider text-mute">{x.upcoming}</div>
            <ul className="py-1">
              {upcoming.map((o) => (
                <li key={`${o.scheduleId}|${o.dueAt.getTime()}`} className="flex justify-between gap-2 py-0.5">
                  <span className="truncate">{o.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-mute">{dayFmt.format(o.dueAt)} {time.format(o.dueAt)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </DeskBox>

      <DeskBox title={x.projects} href="/projects">
        {view.projects.length === 0 ? <p className="py-1 text-mute">{x.desk.noProjects}</p> : (
          <ul className="divide-y divide-line">
            {view.projects.map((p) => (
              <li key={p.id} className="py-2">
                <Link href="/projects" className="block hover:text-ink">
                  <span className="flex justify-between gap-2">
                    <span className="truncate font-medium">{p.title}</span>
                    <span className={`shrink-0 text-xs ${p.late ? "text-warn" : "text-mute"}`}>{x.projectSteps(p.done, p.steps)}{p.late ? ` · ${x.desk.late(p.late)}` : p.due ? ` · ${dueFmt.format(new Date(`${p.due}T12:00:00Z`))}` : ""}</span>
                  </span>
                  <span aria-hidden className="mt-1.5 block h-1 rounded-full bg-bg"><span className={`block h-1 rounded-full ${tone}`} style={{ width: `${p.steps ? Math.round((p.done / p.steps) * 100) : 0}%` }} /></span>
                  {p.next && <span className="mt-1 block truncate text-xs text-mute">{x.desk.next(p.next)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {waits.length > 0 && (
          <>
            <h3 className="mt-2 mb-1 text-sm font-semibold">{x.desk.waitsOn}</h3>
            <ul>
              {waits.map((w) => (
                <li key={w.id}><Link href={w.href} className="flex justify-between gap-2 py-0.5 hover:text-ink"><span className="truncate">{w.who} · {w.title}</span><span className="shrink-0 text-xs text-mute">{w.when}</span></Link></li>
              ))}
            </ul>
          </>
        )}
      </DeskBox>

      <section className="rounded-xl border border-line bg-panel px-4 py-3 text-sm">
        <details>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
            <span className="text-base font-semibold">{x.desk.has(view.role.name)}</span>
            <span className="text-xs text-mute">{x.desk.open}</span>
          </summary>
          <div className="mt-3 flex flex-col gap-3">
            {view.skills.length > 0 && <HasList title={x.skills} items={view.skills.map((k) => ({ key: k.key, label: k.name, href: `/skills?s=${k.key}` }))} />}
            {view.knowledge.length > 0 && <HasList title={x.knowledge} items={view.knowledge.map((d) => ({ key: d.id, label: d.title, href: `/brain?doc=${d.id}`, note: d.unfilled ? x.missing : undefined }))} />}
            {view.rules.length > 0 && <HasList title={x.rules} items={view.rules.map((r) => ({ key: r.id, label: r.title, href: "/rules" }))} />}
            {view.accounts.length > 0 && <HasList title={x.accounts} items={view.accounts.map((a) => ({ key: a.key, label: a.handle ? `${a.name} · ${a.handle}` : a.name, href: "/accounts" }))} />}
            {view.stages.length > 0 && <HasList title={x.stages} items={view.stages.map((st) => ({ key: st.key, label: st.name, href: `/journey?j=${encodeURIComponent(st.journeyKey)}&v=scenes&s=${encodeURIComponent(st.key)}` }))} />}
            {view.files.length + view.documents.length > 0 && <HasList title={x.files} items={[
              ...view.documents.map((d) => ({ key: d.id, label: d.title, href: `/documents?d=${d.id}` })),
              ...view.files.map((file) => ({ key: file.id, label: file.name, href: `/api/files/${file.id}` })),
            ]} />}
          </div>
        </details>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {has.map((h) => <Link key={h.label} href={h.href} className="rounded-md border border-line bg-bg px-2 py-0.5 text-xs text-mute hover:text-ink">{h.n} {h.label}</Link>)}
        </div>
      </section>
    </>
  );

  return (
    // Nothing of the others beside it: the head is one line, with the way back to the Office, where one picks another
    // desk or room, and the conversation takes the rest of the screen.
    <DeskFrame
      fill
      head={
        <div className="flex items-center gap-3 pr-10">
          <Link href="/workplace" className="shrink-0 text-sm text-mute hover:text-ink">← {x.back}</Link>
          <MemberAvatar name={view.role.name} tone={tone} dot={who.tone} short={short} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-medium leading-tight">{view.role.name}</h1>
            <p className="truncate text-sm text-mute" title={[view.role.description, who.label, who.note].filter(Boolean).join(" · ")}>{[view.role.description, who.label, who.note].filter(Boolean).join(" · ")}</p>
            <p className="flex items-baseline gap-1.5 truncate text-sm">
              {view.needsYou.length > 0 && <span aria-hidden className="h-1.5 w-1.5 shrink-0 -translate-y-px rounded-full bg-accent" />}
              <span className="truncate">
                {x.status(doing, view.tasks.length, dueToday)}
                {view.needsYou.length > 0 && <> <Link href={href({ v: "need" })} className="text-accent hover:underline">{x.desk.needs(view.needsYou.length)}</Link></>}
                {below.length > 0 && <> {x.desk.below(below.map((k) => k.name).join(", "))}</>}
              </span>
            </p>
          </div>
          <a href="#give" className="btn btn-primary hidden shrink-0 sm:inline-flex">{x.desk.give(view.role.name)}</a>
        </div>
      }
      figures={<FigureTiles figures={figures} />}
      main={main}
      side={side}
    />
  );
}

function HasList({ title, items }: { title: string; items: { key: string; label: string; href: string; note?: string }[] }) {
  return (
    <div>
      <h3 className="mb-0.5 text-xs font-medium uppercase tracking-wider text-mute">{title}</h3>
      <ul>
        {items.map((i) => (
          <li key={i.key}><Link href={i.href} className="flex justify-between gap-2 py-0.5 hover:text-ink"><span className="truncate">{i.label}</span>{i.note && <span className="shrink-0 text-xs text-warn">{i.note}</span>}</Link></li>
        ))}
      </ul>
    </div>
  );
}
