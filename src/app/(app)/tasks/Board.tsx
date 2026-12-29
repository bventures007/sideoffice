import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Status } from "@/components/List";
import { LiveRefresh } from "@/components/LiveRefresh";
import { TASK_COLUMN, taskColumns, taskGroups, type founderTasks, type TaskBoardRow, type TaskColumn, type TaskWhen } from "@/core/ops";
import { Toolbar } from "@/components/ui";
import type { Dict } from "@/i18n";
import { firstLine, TaskButtons } from "../desk/Today";
import { BoardColumns } from "./BoardColumns";

/** How many cards a column shows before the rest is a link to the list, and how often the board is read again. */
const BOARD = { shown: 20, done: 6, refreshSeconds: 20 } as const;
const DOT: Record<TaskColumn, string> = { you: "bg-warn", working: "bg-cal-1", next: "bg-ink", outside: "bg-mute", done: "bg-ok" };

/** A member's letter in its colour, small, as it stands on a card and in the bar above the board. */
function Dot({ name, tone }: { name: string; tone: string }) {
  // Members often share the company's name in front: the last word tells them apart.
  const letter = (name.trim().split(/\s+/).at(-1) ?? name).slice(0, 1).toUpperCase();
  return <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-bg ${tone}`}>{letter}</span>;
}

/**
 * The tasks as cards by whose move it is (`taskColumns`): what waits on the founder first, answered on the card; what is
 * worked on now; what comes next, by day; what waits on others; what was closed lately. The bar above says who of the team is at
 * work and narrows the board to one. Cards move because agents say where a task stands, never by hand (rule 39), so
 * nothing is dragged. A card opens beside the board (`openHref`).
 */
export function Board({ tasks, all, asks, t, now, memberName, memberTone, member, hrefMember, openHref, listHref, dayWord, filters, switcher }: {
  /** The tasks shown, after the filter by member. */ tasks: TaskBoardRow[]; /** The same without that filter, for the bar. */ all: TaskBoardRow[];
  asks: Awaited<ReturnType<typeof founderTasks>>; t: Dict; now: Date;
  memberName: (key: string | null) => string; memberTone: (key: string | null) => string;
  /** The member the board is narrowed to. */ member?: string; hrefMember: (key?: string) => string;
  openHref: (id: string) => string; listHref: (column: TaskColumn) => string; dayWord: (task: TaskBoardRow) => string;
  /** The other filters that hold, each with the way to remove it. */ filters: React.ReactNode;
  /** The choice between board and list. */ switcher: React.ReactNode;
}) {
  const x = t.tasks;
  const columns = taskColumns(tasks);
  const span = (at: Date) => t.desk.overview.span(Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000)));
  const overdue = tasks.filter((task) => task.when === "overdue" && task.with !== "you").length;

  const line = (task: TaskBoardRow, column: TaskColumn) => {
    if (column === "you") return task.waitsOn ? `${x.asksYou}: ${task.waitsOn.title}` : task.advice ? `${x.advised}: ${task.advice.text}` : task.next ?? null;
    if (column === "done") return firstLine(task.result ?? null);
    if (column === "outside") return [x.waitsOnWho(task.contactName), task.next].filter(Boolean).join(" · ");
    return task.next ? `${x.next}: ${task.next}` : task.projectTitle ?? task.contactName;
  };
  const time = (task: TaskBoardRow, column: TaskColumn) => {
    if (column === "done") return { text: task.state === "completed" ? x.ago(span(task.lastMoved)) : x.ended[task.state] ?? "", tone: "" };
    if (column === "you") return { text: x.for(span(task.lastMoved)), tone: "" };
    if (column === "working") return { text: x.for(span(task.workingAt ?? task.lastMoved)), tone: "" };
    return { text: dayWord(task), tone: task.when === "overdue" ? "font-medium text-danger" : "" };
  };
  const card = (task: TaskBoardRow, column: TaskColumn) => {
    const ask = column === "you" ? asks.find((a) => a.id === task.id) : undefined;
    const sub = line(task, column);
    const at = time(task, column);
    return (
      <li key={task.id} className={`relative rounded-xl border bg-panel p-3 hover:border-mute ${column === "you" ? "border-ink/60" : "border-line"}`}>
        {/* The whole card opens the task; what can be pressed on it lies above that. */}
        <Link href={openHref(task.id)} scroll={false} className={`line-clamp-3 break-words text-sm font-medium after:absolute after:inset-0 after:rounded-xl ${column === "done" ? "text-mute" : ""}`}>{task.title}</Link>
        {sub && <p className="mt-1 line-clamp-2 break-words text-[13px]/[18px] text-mute">{sub}</p>}
        {column === "you" && (
          <div className="relative z-[1] mt-2.5 w-fit">
            {ask ? <TaskButtons a={ask} t={t} small />
              : task.waitsOn ? <Link href={`/desk?v=need#item-${task.waitsOn.id}`} className="btn btn-primary">{x.answer}</Link>
              : <Link href="/desk?v=need" className="btn btn-primary">{x.carry}</Link>}
          </div>
        )}
        <p className="mt-2.5 flex items-center gap-1.5 text-xs text-mute">
          <Dot name={memberName(task.to)} tone={memberTone(task.to)} />
          <span className="min-w-0 flex-1 truncate">{memberName(task.to)}</span>
          <span className={`shrink-0 ${at.tone}`}>{at.text}</span>
        </p>
      </li>
    );
  };
  const cards = (list: TaskBoardRow[], column: TaskColumn) => <ul className="flex flex-col gap-2.5">{list.map((task) => card(task, column))}</ul>;
  const body = (column: TaskColumn) => {
    const list = columns[column];
    if (list.length === 0) return <p className="px-0.5 text-[13px]/[18px] text-mute">{x.columnEmpty[column]}</p>;
    const shown = list.slice(0, column === "done" ? BOARD.done : BOARD.shown);
    const rest = list.length - shown.length;
    return (
      <div className="flex flex-col gap-3">
        {column !== "next" ? cards(shown, column) : taskGroups(shown, "when").map((g) => {
          const head = `px-0.5 text-xs font-medium ${g.key === "overdue" ? "text-danger" : "text-mute"}`;
          const title = x.when[g.key as TaskWhen];
          // What comes later is not today's question.
          return g.key === "later" ? (
            <details key={g.key} className="group/later">
              <summary className={`flex cursor-pointer list-none items-center gap-1 pb-1.5 [&::-webkit-details-marker]:hidden ${head}`}>
                <ChevronRight size={12} className="transition-transform group-open/later:rotate-90" aria-hidden />{title} · {g.tasks.length}
              </summary>
              {cards(g.tasks, column)}
            </details>
          ) : <div key={g.key}><h3 className={`pb-1.5 ${head}`}>{title}</h3>{cards(g.tasks, column)}</div>;
        })}
        {rest > 0 && <Link href={listHref(column)} className="px-0.5 text-[13px] text-mute underline-offset-4 hover:text-ink hover:underline">{x.showAll(rest)}</Link>}
      </div>
    );
  };

  const team = [...Map.groupBy(all, (task) => task.to ?? "cofounder").entries()]
    .map(([key, list]) => ({ key, open: list.filter((task) => task.with !== "done").length, working: list.some((task) => task.working) }))
    .filter((m) => m.open > 0 || m.key === member)
    .sort((a, b) => Number(b.working) - Number(a.working) || b.open - a.open);
  const chip = (on: boolean) => `flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border bg-panel py-1 text-[13px] ${on ? "border-ink text-ink" : "border-line text-ink hover:border-mute"}`;

  return (
    <div className="flex flex-col gap-5">
      <LiveRefresh seconds={BOARD.refreshSeconds} />
      <Toolbar right={switcher}>
        <div className="flex items-center gap-2 max-md:-mx-6 max-md:overflow-x-auto max-md:px-6 md:flex-wrap">
          {filters}
          {(team.length > 1 || member) && <Link href={hrefMember()} aria-current={!member ? "true" : undefined} className={`${chip(!member)} px-3`}>{x.everyone}</Link>}
          {(team.length > 1 || member) && team.map((m) => {
            const key = m.key === "cofounder" ? null : m.key;
            return (
              <Link key={m.key} href={hrefMember(m.key === member ? undefined : m.key)} aria-current={m.key === member ? "true" : undefined} className={`${chip(m.key === member)} pl-1.5 pr-3`}>
                <Dot name={memberName(key)} tone={memberTone(key)} />{memberName(key)}
                <span className="text-xs text-mute">{m.working ? x.memberWorking : x.groupOpen(m.open)}</span>
              </Link>
            );
          })}
        </div>
      </Toolbar>
      <Status alert={columns.you.length > 0 || overdue > 0}>{x.statusOverdue(overdue)} {x.statusYou(columns.you.length)}</Status>
      <BoardColumns label={x.viewLabel} first={columns.you.length ? "you" : columns.working.length ? "working" : "next"}
        columns={TASK_COLUMN.map((key) => ({ key, title: x.column[key], count: columns[key].length, dot: DOT[key], body: body(key) }))} />
    </div>
  );
}
