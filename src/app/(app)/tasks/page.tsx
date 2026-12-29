import { Check, ChevronDown, ChevronRight } from "lucide-react";
import Link from "next/link";
import { cookies } from "next/headers";
import { calTone } from "@/components/calendar-tones";
import { Dropdown } from "@/components/Dropdown";
import { Row, Status, Tag } from "@/components/List";
import { Empty, format, Page, Toolbar } from "@/components/ui";
import { aheadView, founderTasks, roleList, taskBoard, taskGroups, taskHistory, TASK_GROUP, type TaskBoardRow, type TaskGroup, type TaskGroupBy, type TaskWhen, type TaskWith } from "@/core/ops";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { ViewSwitch } from "@/components/ViewSwitch";
import { Board } from "./Board";
import { TaskDetail } from "./TaskDetail";
import { TaskPanel } from "./TaskPanel";
import { TASKS_VIEW, tasksViewOf } from "./tasks-view";

type Params = { v?: string; w?: string; g?: string; m?: string; p?: string; c?: string; t?: string };
const SHOWN = 100;
/** Grouped by what the tasks hang on, each group shows its next few; the rest is one click away, filtered to that group. */
const PREVIEW = 3;
/** The views above the list. "With the team" is the ordinary case of "all" and has no tab of its own. */
const VIEWS = ["open", "you", "outside", "done"] as const;
/** Grouped by day, these start closed: what comes later is not today's question. */
const CLOSED_WHEN = new Set(["later", "done"]);
/** The choices of grouping, the default first. */
const GROUP_ORDER = ["when", ...TASK_GROUP.filter((g) => g !== "when")] as const;

/**
 * Every task on one page (rule 31): as a board by whose move it is (`Board`), or, where this device chose it (or the
 * address says so: `v=list`, or a view or grouping only the list has), as a list. The list is sorted by when it needs attention unless asked otherwise: what waits on the
 * human, what is overdue, today, this week, later. One switch says which tasks (all, waiting on you, waiting on
 * others, done); the rest (group by project, member or contact; one member only) sits behind "Show". One task opens
 * in place with what to do first, its form behind "Update" and its history (`?t=`), read only for that one.
 * Routines stay in the timetable.
 */
export default async function TasksPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.tasks;
  const q = await searchParams;
  const by: TaskGroupBy = (TASK_GROUP as readonly string[]).includes(q.g ?? "") ? (q.g as TaskGroupBy) : "when";
  const want = ((VIEWS as readonly string[]).includes(q.w ?? "") || q.w === "team" ? q.w : "open") as TaskWith | "open";
  const chosen = tasksViewOf((await cookies()).get(TASKS_VIEW)?.value) ?? "board";
  const view = tasksViewOf(q.v) ?? (q.w || q.g ? "list" : chosen);
  const [roles, board, ahead, asks] = await Promise.all([roleList(workspace.id), taskBoard(workspace.id, { project: q.p, contact: q.c, with: view === "board" ? "all" : want }), aheadView(workspace.id), view === "board" ? founderTasks(workspace.id) : []]);
  const hints = ahead?.hints.filter((h) => h.about.kind === "item") ?? [];
  const memberName = (key: string | null) => (key ? roles.find((r) => r.key === key)?.name ?? key : x.cofounder);
  // The member's colour is its place in the team, as in the timetable; the co-founder itself is ink.
  const memberTone = (key: string | null) => (key ? calTone(roles.findIndex((r) => r.key === key)) : "bg-ink");
  // Members are counted over the other filters, so each one says how many it would show.
  const byMember = Map.groupBy(board.tasks, (task) => task.to ?? "cofounder");
  const tasks = q.m ? byMember.get(q.m) ?? [] : board.tasks;
  const opened = q.t && tasks.some((task) => task.id === q.t) ? await taskHistory(workspace.id, q.t).catch(() => null) : null;
  const here = (p: Partial<Params>) => {
    const all = { v: view === chosen ? undefined : view, w: want === "open" ? undefined : want, g: by === "when" ? undefined : by, m: q.m, p: q.p, c: q.c, ...p };
    const s = new URLSearchParams(Object.entries(all).filter((e): e is [string, string] => Boolean(e[1])));
    return s.size ? `/tasks?${s}` : "/tasks";
  };
  const filterProject = q.p ? board.tasks.find((task) => task.project === q.p)?.projectTitle ?? x.project : null;
  const filterContact = q.c ? board.tasks.find((task) => task.contact === q.c)?.contactName ?? x.contact : null;
  const filterMember = q.m ? (q.m === "cofounder" ? x.cofounder : memberName(q.m)) : null;
  const intl = locale === "de" ? "de-DE" : "en-GB";
  const day = (d: string) => new Intl.DateTimeFormat(intl, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  const weekday = (d: string) => new Intl.DateTimeFormat(intl, { weekday: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  const tomorrow = new Date(Date.parse(`${board.today}T12:00:00Z`) + 86400_000).toISOString().slice(0, 10);
  /** A task's day as a person says it: since when it is overdue, today, tomorrow, the weekday within the week, else the date. */
  const dayWord = (task: TaskBoardRow) => {
    if (!task.due) return x.noDay;
    if (task.when === "overdue") return x.overdueSince(day(task.due));
    const d = task.due === board.today ? x.today : task.due === tomorrow ? x.tomorrow : task.when === "week" ? weekday(task.due) : day(task.due);
    return task.waitingFor === "them" ? x.followUpOn(d) : d;
  };
  const groups = taskGroups(tasks, by);
  const groupTitle = (g: TaskGroup) =>
    by === "project" ? g.label ?? (g.key ? x.project : x.noProject)
      : by === "contact" ? g.label ?? (g.key ? x.contact : x.noContact)
        : by === "member" ? memberName(g.key === "cofounder" ? null : g.key)
          : g.key === "done" ? x.with.done : x.when[g.key as TaskWhen];
  // Where a group leads to when only its first few are shown: the list filtered to it.
  const groupHref = (g: TaskGroup) =>
    !g.key ? null : by === "project" ? here({ p: g.key, t: undefined }) : by === "contact" ? here({ c: g.key, t: undefined }) : by === "member" ? here({ m: g.key, t: undefined }) : null;
  const filtered = Boolean(q.p || q.c || q.m);
  const overdueAll = Object.values(board.overdue).reduce((n, k) => n + k, 0);
  // One overdue task opens where it stands; several are shown by day, where the overdue come first.
  const overdueTasks = tasks.filter((task) => task.when === "overdue" && task.with !== "you");
  const overdueLink = overdueAll === 0 ? null
    : overdueTasks.length === 1 ? `${here({ t: overdueTasks[0].id })}#${overdueTasks[0].id}`
      : here({ w: undefined, g: undefined, m: undefined, p: undefined, c: undefined, t: undefined });
  const counts: Record<(typeof VIEWS)[number], number> = { open: board.openTotal, you: board.counts.you, outside: board.counts.outside, done: board.counts.done };

  // Members often share the company's name in front ("vanmigo Growth", "vanmigo Ops"): the last word tells them apart.
  const initial = (name: string) => (name.trim().split(/\s+/).at(-1) ?? name).slice(0, 1).toUpperCase();
  const row = (task: TaskBoardRow) => {
    const isOpen = task.id === q.t;
    const where = by === "project" ? task.contactName : task.projectTitle ?? task.contactName;
    return (
      <Row
        key={task.id}
        title={task.title}
        sub={task.waitingFor === "them" ? [x.waitsOnWho(task.contactName ?? null), task.next].filter(Boolean).join(" · ") : task.next ?? where}
        open={isOpen}
        right={<>
          {task.with === "done"
            ? <Tag hideOnPhone>{task.closedAt ? f.when(task.closedAt) : x.with.done}</Tag>
            : <Tag tone={task.when === "overdue" ? "danger" : task.with === "you" ? "strong" : "quiet"} title={task.due ? `${task.waitingFor === "them" ? x.followUpOn(day(task.due)) : x.dueOn(day(task.due))}${task.postponed ? ` · ${x.postponed(task.postponed)}` : ""}` : undefined}>{dayWord(task)}</Tag>}
          <span title={x.liesWith(memberName(task.to))} aria-label={x.liesWith(memberName(task.to))} className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-bg ${memberTone(task.to)}`}>{initial(memberName(task.to))}</span>
        </>}
      >
        <div className="max-w-3xl"><TaskDetail task={task} t={t} locale={locale} memberName={memberName} history={isOpen ? opened : null} hint={hints.find((h) => h.about.key === task.id)}
          historyHref={`${here({ t: task.id })}#${task.id}`} projectHref={(p) => here({ p, t: undefined })} contactHref={(c) => here({ c, t: undefined })} /></div>
      </Row>
    );
  };

  const switcher = <ViewSwitch cookie={TASKS_VIEW} current={view} label={x.view} options={[
    { key: "board", label: x.views.board, href: here({ v: undefined, w: undefined, g: undefined, t: undefined }) },
    { key: "list", label: x.views.list, href: here({ v: undefined, t: undefined }) },
  ]} />;
  if (view === "board") {
    const task = tasks.find((one) => one.id === q.t);
    const remove = (href: string, name: string) => <Link href={href} title={x.clear} className="shrink-0 whitespace-nowrap rounded-full border border-ink px-3 py-1 text-[13px] text-ink">{name} ×</Link>;
    return (
      <Page title={x.title} hint={x.hint}>
        <Board switcher={switcher} tasks={tasks} all={board.tasks} asks={asks} t={t} now={new Date()} memberName={memberName} memberTone={memberTone} dayWord={dayWord}
          member={q.m} hrefMember={(m) => here({ m, t: undefined })} openHref={(id) => here({ t: id })}
          listHref={(c) => here({ v: "list", w: c === "working" || c === "next" ? "team" : c, t: undefined })}
          filters={filterProject || filterContact ? <>{filterProject && remove(here({ p: undefined, t: undefined }), filterProject)}{filterContact && remove(here({ c: undefined, t: undefined }), filterContact)}</> : null} />
        {task && (
          <TaskPanel key={task.id} title={task.title} close={t.common.close} back={here({ t: undefined })}>
            <TaskDetail task={task} t={t} locale={locale} memberName={memberName} history={opened} hint={hints.find((h) => h.about.key === task.id)}
              historyHref={here({ t: task.id })} projectHref={(p) => here({ p, t: undefined })} contactHref={(c) => here({ c, t: undefined })} />
          </TaskPanel>
        )}
      </Page>
    );
  }

  const option = (on: boolean) => `flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-bg ${on ? "text-ink" : "text-mute"}`;

  return (
    <Page title={x.title} hint={x.hint}>
      <div className="flex flex-col gap-5">
        <Toolbar right={switcher}>
          <nav aria-label={x.viewLabel} className="flex flex-wrap gap-0.5 rounded-lg bg-mine p-0.5 text-sm">
            {VIEWS.map((w) => {
              const on = w === want || (w === "open" && want === "team");
              return (
                <Link key={w} href={here({ w: w === "open" ? undefined : w, t: undefined })} aria-current={on ? "page" : undefined}
                  className={`rounded-md px-3 py-1.5 ${on ? "bg-panel font-medium text-ink shadow-sm" : counts[w] ? "text-ink hover:bg-panel/60" : "text-mute hover:text-ink"}`}>
                  {x.with[w]}<span className="ml-1.5 tabular-nums text-mute">{counts[w]}</span>
                </Link>
              );
            })}
          </nav>
          <div className="flex flex-wrap items-center gap-1.5 text-sm">
            {filterMember && <Link href={here({ m: undefined, t: undefined })} title={x.clear} className="rounded-full border border-ink px-2.5 py-1 text-ink">{filterMember} ×</Link>}
            {filterProject && <Link href={here({ p: undefined, t: undefined })} title={x.clear} className="rounded-full border border-ink px-2.5 py-1 text-ink">{filterProject} ×</Link>}
            {filterContact && <Link href={here({ c: undefined, t: undefined })} title={x.clear} className="rounded-full border border-ink px-2.5 py-1 text-ink">{filterContact} ×</Link>}
            <Dropdown summary={<summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md border border-line bg-panel px-3 py-1.5 text-ink hover:border-ink [&::-webkit-details-marker]:hidden">{x.show}: {x.group[by]}<ChevronDown size={14} aria-hidden /></summary>}>
              <div className="absolute left-0 top-full z-20 mt-1 flex w-64 flex-col gap-0.5 rounded-xl border border-line bg-panel p-1.5 shadow-xl">
                <p className="px-2 pb-1 pt-1.5 text-xs text-mute">{x.groupBy}</p>
                {GROUP_ORDER.map((g) => (
                  <Link key={g} href={here({ g: g === "when" ? undefined : g, t: undefined })} className={option(g === by)}>
                    <Check size={14} className={`shrink-0 ${g === by ? "" : "invisible"}`} aria-hidden />{x.group[g]}
                  </Link>
                ))}
                {byMember.size > 1 && <>
                  <p className="mt-1 border-t border-line px-2 pb-1 pt-2.5 text-xs text-mute">{x.onlyOf}</p>
                  <Link href={here({ m: undefined, t: undefined })} className={option(!q.m)}>
                    <Check size={14} className={`shrink-0 ${!q.m ? "" : "invisible"}`} aria-hidden /><span className="flex-1">{x.everyone}</span><span className="tabular-nums text-mute">{board.tasks.length}</span>
                  </Link>
                  {[...byMember.entries()].map(([key, list]) => (
                    <Link key={key} href={here({ m: key, t: undefined })} className={option(q.m === key)}>
                      <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${memberTone(key === "cofounder" ? null : key)}`} />
                      <span className="flex-1 truncate">{key === "cofounder" ? x.cofounder : memberName(key)}</span><span className="tabular-nums text-mute">{list.length}</span>
                    </Link>
                  ))}
                </>}
              </div>
            </Dropdown>
          </div>
        </Toolbar>
        <Status alert={board.counts.you > 0 || overdueAll > 0}>
          {board.openTotal === 0 ? x.nothingOpen : <>
            {/* What is overdue may stand anywhere in the list (a task without a project comes last): the sentence leads to it. */}
            {overdueLink ? <Link href={overdueLink} className="underline underline-offset-4 hover:text-accent">{x.statusOverdue(overdueAll)}</Link> : x.statusOverdue(overdueAll)}
            {" "}{board.counts.you > 0 && want !== "you" ? <Link href={here({ w: "you", t: undefined })} className="underline underline-offset-4 hover:text-accent">{x.statusYou(board.counts.you)}</Link> : x.statusYou(board.counts.you)}
          </>}
        </Status>
        {board.tidy.length > 0 && <p className="text-sm text-danger">{x.tidy(board.tidy.map((k) => (k === "cofounder" ? x.cofounder : memberName(k))).join(", "), board.overdueMax)}</p>}

        {tasks.length === 0 ? <Empty>{want === "open" || want === "team" ? x.empty : x.emptyView[want]}</Empty> : groups.map((g) => {
          const title = groupTitle(g);
          const preview = by !== "when" && !filtered && g.key !== null;
          // The opened task is always shown, even past the first few.
          const shown = preview ? g.tasks.filter((task, i) => i < PREVIEW || task.id === q.t) : g.tasks.slice(0, SHOWN);
          const rest = g.tasks.length - shown.length;
          const facts = want === "done"
            ? [x.groupDone(g.tasks.length)]
            : [by === "when" ? String(g.open) : x.groupOpen(g.open), g.overdue && by !== "when" ? x.groupOverdue(g.overdue) : null, g.next && by !== "when" ? x.groupNext(day(g.next)) : null].filter(Boolean);
          const open = !(by === "when" && CLOSED_WHEN.has(g.key ?? "")) || g.tasks.some((task) => task.id === q.t) || groups.length === 1;
          const href = preview ? groupHref(g) : null;
          return (
            <details key={g.key ?? "none"} open={open} className="group/tasks mt-2">
              <summary className="flex cursor-pointer list-none items-baseline gap-2 pb-1 [&::-webkit-details-marker]:hidden">
                <ChevronRight size={12} className="shrink-0 translate-y-px text-mute transition-transform group-open/tasks:rotate-90" aria-hidden />
                <h2 className={`text-base font-semibold ${by === "when" && g.key === "overdue" ? "text-danger" : "text-ink"}`}>{title}</h2>
                <span className="text-sm text-mute">{facts.map((fact, i) => <span key={i} className={by !== "when" && i === 1 && g.overdue ? "text-danger" : undefined}>{i ? " · " : ""}{fact}</span>)}</span>
              </summary>
              <ul className="mt-1 divide-y divide-line border-y border-line">
                {shown.map(row)}
              </ul>
              {rest > 0 && (href
                ? <p className="pt-2 text-right text-xs"><Link href={href} className="text-mute underline underline-offset-4 hover:text-ink">{x.showAll(rest)}</Link></p>
                : <p className="pt-2 text-right text-xs text-mute">{x.more(rest)}</p>)}
            </details>
          );
        })}
      </div>
    </Page>
  );
}
