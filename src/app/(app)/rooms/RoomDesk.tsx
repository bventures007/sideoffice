import { ChevronRight, Pin, Settings2 } from "lucide-react";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Group, Row, Tag } from "@/components/List";
import { Room, RoomThread } from "@/components/Room";
import { DeskBox, DeskChips, DeskFrame, FigureTiles, type DeskFigure } from "@/components/WorkDesk";
import type { Ctx, Reach, RoomView, TaskBoardRow, taskHistory } from "@/core/ops";
import type { Dict, Locale } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { editRoomBoard, pinInRoom, setRoomMembers, setRoomWake, unpinInRoom } from "../actions";
import { TaskDetail } from "../tasks/TaskDetail";

export const ROOM_DESK_VIEWS = ["talk", "board", "tasks", "material"] as const;
export type RoomDeskView = (typeof ROOM_DESK_VIEWS)[number];

/** Where on a room's desk a task can be opened. */
type Place = "list" | "line" | "thread" | "wall" | "pin" | "date";

type Person = { key: string; name: string | null; way: string; reach: Reach | null };

const dot = (p: Person) => (p.way !== "connected" ? "bg-line" : !p.reach ? "bg-line" : p.reach.state === "reachable" || p.reach.state === "schedule" ? "bg-ok" : p.reach.state === "failed" || p.reach.state === "unanswered" ? "bg-danger" : "bg-warn");

/**
 * One room as a desk (rule 15): a place, not a person. On top what it is about and who is in it, one sentence (what was
 * last settled, what is unread, open tasks, late steps) and the figures of what it is about; in the middle the
 * conversation, switched by chips to the board (what was agreed, what is open, what comes next, and what is pinned),
 * the tasks that came out of it and its material; beside it what is pinned and its dates. Who is in it stands once, as
 * faces in the head (the team room only says how many), with who is woken and who is in it behind the button beside them. Each part
 * reads `roomView`; nothing here holds data of its own.
 */
export function RoomDesk({ ctx, view, name, people, guests, everyone, kpiChoices, v, t, locale, timeZone, toneOf, thread, opened = null }: {
  ctx: Ctx; view: RoomView & { room: NonNullable<RoomView["room"]> | null }; name: string; people: Person[]; guests: string[];
  /** Every member who could be in the room, for saying who is. */ everyone: Person[];
  /** Figures that can be pinned. */ kpiChoices: { key: string; name: string }[];
  v: RoomDeskView; t: Dict; locale: Locale; timeZone: string; toneOf: (key: string) => string;
  /** The thread open beside the conversation, by its first line's number (`&t=`). */ thread?: number;
  /** The one task whose history was asked for (`&task=`), and in which place it was opened (`&at=`): the same task may stand in several. */ opened?: { id: string; at: string; history: Awaited<ReturnType<typeof taskHistory>> } | null;
}) {
  const x = t.rooms;
  const d = x.desk;
  const m = t.team.member;
  const intl = intlLocale(locale);
  const room = view.room;
  const id = room?.id ?? "team";
  const href = (vv: RoomDeskView) => `/rooms?r=${id}${vv === "talk" ? "" : `&v=${vv}`}`;
  const num = new Intl.NumberFormat(intl, { maximumFractionDigits: 1 });
  const money = new Intl.NumberFormat(intl, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  const value = (n: number, unit: string) => `${num.format(n)}${unit ? ` ${unit}` : ""}`;
  const dayFmt = new Intl.DateTimeFormat(intl, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const whenFmt = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone });
  const day = (iso: string) => dayFmt.format(new Date(`${iso}T12:00:00Z`));
  const nameOf = (key: string | null) => (!key || key === "cofounder" ? t.desk.cofounder : key === "founder" ? x.you : everyone.find((p) => p.key === key)?.name ?? key);
  const writer = !ctx.readOnly && !room?.closed;
  const keeper = writer;
  // The team room is everyone's.
  const team = !room || room.on === "team";

  // ① What the room is about.
  const about = view.about?.kind === "project" ? <>{d.aboutProject} <Link href={view.about.href} className="underline underline-offset-4 hover:text-ink">{view.about.title}</Link></>
    : view.about?.kind === "contact" ? <>{d.aboutContact} <Link href={view.about.href} className="underline underline-offset-4 hover:text-ink">{view.about.title}</Link></>
    : room?.on === "free" ? d.aboutTopic : room?.on === "pair" ? x.live.between : d.aboutTeam;

  // ② Figures: what it is about should move, the budget, what is pinned; at most four.
  const standingTone = { below_worst: "danger", below_base: "warn", on_base: "ok", above_best: "ok" } as const;
  const figures: DeskFigure[] = [
    ...view.figures.map((k) => ({
      key: k.key, name: k.name, href: "/kpis",
      value: k.value === null ? null : value(k.value, k.unit),
      change: k.value !== null && k.before !== null && k.before !== k.value ? `${k.value > k.before ? "↑" : "↓"} ${num.format(Math.abs(k.value - k.before))}` : null,
      up: k.value !== null && k.before !== null && k.before !== k.value ? k.value > k.before : null,
      line: [k.target !== null ? m.target(value(k.target, k.unit)) : null, k.standing ? m.standing[k.standing] : null].filter(Boolean).join(" · ") || null,
      tone: k.standing ? standingTone[k.standing] : null,
    })),
    ...(view.budget ? [{ key: "budget", name: d.budget, href: "/budget", value: money.format(view.budget.spent), change: null, up: null, line: d.budgetOf(money.format(view.budget.spent), money.format(view.budget.budget)), tone: view.budget.spent > view.budget.budget ? ("danger" as const) : null }] : []),
  ].slice(0, 4);

  const chips = [
    { key: "talk", label: d.talk, href: href("talk"), on: v === "talk", count: view.unread, alert: true },
    { key: "board", label: d.board, href: href("board"), on: v === "board" },
    { key: "tasks", label: d.tasks, href: href("tasks"), on: v === "tasks", count: view.tasks.length },
    { key: "material", label: d.material, href: href("material"), on: v === "material", count: view.material.length },
  ];
  const pinnedLines = new Set(view.pins.filter((p) => p.kind === "line").map((p) => Number(p.key)));
  const pinnedKeys = new Set(view.pins.map((p) => `${p.kind}:${p.key}`));
  const PinButton = ({ kind, pinKey }: { kind: string; pinKey: string }) => !room || !writer || pinnedKeys.has(`${kind}:${pinKey}`) ? null : (
    <ActionForm action={pinInRoom} success={d.pinnedOk}>
      <input type="hidden" name="room" value={room.id} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="key" value={pinKey} />
      <button className="flex cursor-pointer items-center gap-1 text-xs text-mute hover:text-ink"><Pin size={12} aria-hidden />{d.pin}</button>
    </ActionForm>
  );
  const sectionTone = ["bg-ok/10", "bg-warn/10", "bg-bg"];

  // A task opens where it stands, as on an agent's desk; its history is read once asked for.
  const isOpened = (task: TaskBoardRow, at: Place) => opened?.id === task.id && opened.at === at;
  const taskDetail = (task: TaskBoardRow, at: Place) => (
    <TaskDetail task={task} t={t} locale={locale} memberName={nameOf} history={isOpened(task, at) ? opened!.history : null}
      historyHref={`${href(v)}${thread ? `&t=${thread}` : ""}&task=${task.id}&at=${at}`} projectHref={(p) => `/tasks?p=${p}`} contactHref={(c) => `/tasks?c=${encodeURIComponent(c)}`} scroll={false} />
  );

  const pinnedTask = (p: { kind: string; key: string }) => (p.kind === "task" ? view.taskRows.find((task) => task.id === p.key) : undefined);
  // The task a line became, opened under the line itself.
  const lineTask = (at: Place) => (taskId: string) => {
    const task = view.taskRows.find((o) => o.id === taskId);
    return task ? { open: isOpened(task, at), detail: taskDetail(task, at) } : null;
  };
  const chevron = <ChevronRight size={13} className="shrink-0 text-mute transition-transform group-open:rotate-90" aria-hidden />;
  const unfold = "cursor-pointer list-none [&::-webkit-details-marker]:hidden";

  const main = (
    <>
      <div className="border-b border-line px-4 pt-3 pb-2.5"><DeskChips chips={chips} label={d.views} /></div>
      {v === "talk" && (
        <div className="flex flex-col p-4 lg:min-h-0 lg:flex-1">
          <Room ctx={ctx} on={room ? { kind: "room", key: room.id } : { kind: "team" }} t={t} locale={locale} timeZone={timeZone} intro={room?.on === "pair" ? x.live.pairAbout : ""} bare pinned={room && room.on !== "pair" ? pinnedLines : undefined} threadHref={room ? (seq) => `/rooms?r=${id}&t=${seq}` : undefined} openThread={thread} taskOf={lineTask("line")} />
        </div>
      )}
      {v !== "talk" && <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
      {v === "board" && (
        <div className="flex flex-col gap-4 p-4 text-sm">
          <p className="text-mute">{d.boardIntro}</p>
          {view.board ? (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-mute">
                <span>{d.boardBy(view.board.updatedBy.startsWith("human:") ? null : view.board.updatedBy.replace(/^agent:/, ""), whenFmt.format(view.board.updatedAt), view.board.version)} · <Link href={`/journal?ref=${encodeURIComponent(`document:${view.board.id}`)}`} className="underline underline-offset-4 hover:text-ink">{t.nav.journal}</Link></span>
                {writer && room && <ActionForm action={editRoomBoard}><input type="hidden" name="room" value={room.id} /><button className="btn">{d.boardEdit}</button></ActionForm>}
              </div>
              {view.board.intro.length > 0 && <p className="whitespace-pre-line">{view.board.intro.join("\n")}</p>}
              <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]">
                {view.board.sections.map((s, i) => (
                  <div key={`${s.title}-${i}`} className={`rounded-xl p-3 ${sectionTone[i] ?? "bg-bg"}`}>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider">{s.title}</h3>
                    {s.items.length === 0 ? <p className="text-xs text-mute">{d.boardEmpty}</p> : (
                      <ul className="flex flex-col gap-1.5">
                        {s.items.map((it, j) => <li key={j} className="rounded-lg border border-line bg-panel px-2.5 py-1.5">{it}</li>)}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-line px-4 py-3">
              <span className="min-w-0 flex-1 text-mute">{d.boardNone}</span>
              {writer && room && <ActionForm action={editRoomBoard}><input type="hidden" name="room" value={room.id} /><button className="btn btn-primary">{d.boardStart}</button></ActionForm>}
            </div>
          )}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider">{d.pinned}</h3>
            {view.pins.length === 0 ? <p className="text-mute">{d.noPins}</p> : (
              <div className="grid gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
                {view.pins.map((p) => {
                  const task = pinnedTask(p);
                  if (task) return (
                    <details key={`${p.kind}:${p.key}`} open={isOpened(task, "wall")} className="group rounded-xl border border-line bg-panel p-3 open:col-span-full">
                      <summary className={`${unfold} flex flex-col gap-1`}>
                        <span className="flex items-center justify-between gap-2"><span className="rounded bg-bg px-1.5 py-px text-[11px] text-mute">{d.pinKind[p.kind]}</span>{chevron}</span>
                        <span className="line-clamp-3 font-medium group-open:line-clamp-none">{p.label}</span>
                        <span className="text-xs text-mute">{[p.note, nameOf(p.by)].filter(Boolean).join(" · ")}</span>
                      </summary>
                      <div className="pt-3">{taskDetail(task, "wall")}</div>
                    </details>
                  );
                  return <div key={`${p.kind}:${p.key}`} className="flex flex-col gap-1 rounded-xl border border-line bg-panel p-3">
                    <span className="self-start rounded bg-bg px-1.5 py-px text-[11px] text-mute">{d.pinKind[p.kind]}</span>
                    {p.href ? <Link href={p.href} className="line-clamp-3 font-medium hover:underline">{p.label}</Link> : <span className="line-clamp-3 font-medium">{p.label}</span>}
                    <span className="text-xs text-mute">{[p.note, nameOf(p.by)].filter(Boolean).join(" · ")}</span>
                  </div>;
                })}
              </div>
            )}
            {writer && room && kpiChoices.length > 0 && (
              <ActionForm action={pinInRoom} success={d.pinnedOk} className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <input type="hidden" name="room" value={room.id} />
                <input type="hidden" name="kind" value="kpi" />
                <select name="key" className="field w-auto max-w-full py-1 text-xs" aria-label={d.pinFigure}>
                  {kpiChoices.filter((k) => !pinnedKeys.has(`kpi:${k.key}`)).map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
                </select>
                <button className="btn px-2 py-1 text-xs">{d.pinFigure}</button>
              </ActionForm>
            )}
          </div>
          <p className="border-t border-dashed border-line pt-3 text-xs text-mute">{d.boardDesk}</p>
        </div>
      )}
      {v === "tasks" && (
        <div className="p-4">
          {view.tasks.length === 0 && view.done.length === 0 ? <p className="text-sm text-mute">{d.noTasks}</p> : (
            <>
              {view.tasks.length > 0 && (
                <Group title={d.tasks}>
                  {view.tasks.map((task) => (
                    <Row key={task.id} open={isOpened(task, "list")} title={task.title} sub={[nameOf(task.to ?? null), task.next].filter(Boolean).join(" · ")}
                      right={<Tag tone={task.when === "overdue" ? "danger" : task.with === "you" ? "strong" : "quiet"}>{task.due ? day(task.due) : t.tasks.noDay}</Tag>}>{taskDetail(task, "list")}</Row>
                  ))}
                </Group>
              )}
              {view.done.length > 0 && (
                <Group title={d.done}>
                  {view.done.map((task) => <Row key={task.id} open={isOpened(task, "list")} title={task.title} sub={nameOf(task.to ?? null)} right={<Tag tone="quiet">{t.tasks.with.done}</Tag>}>{taskDetail(task, "list")}</Row>)}
                </Group>
              )}
            </>
          )}
        </div>
      )}
      {v === "material" && (
        <div className="p-4">
          {view.material.length === 0 ? <p className="text-sm text-mute">{d.noMaterial}</p> : (
            <div className="grid gap-3 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
              {view.material.map((it) => (
                <div key={it.id} className="flex flex-col overflow-hidden rounded-xl border border-line bg-panel text-sm">
                  <a href={it.href} className="flex h-24 items-center justify-center bg-bg text-xs text-mute">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a stored file behind the session, not a static asset */}
                    {it.picture ? <img src={it.href} alt={it.title} loading="lazy" className="h-full w-full object-cover" /> : d.pinKind[it.kind]}
                  </a>
                  <div className="flex flex-col gap-1 px-2.5 py-2">
                    <a href={it.href} className="truncate font-medium hover:underline" title={it.title}>{it.title}</a>
                    <PinButton kind={it.kind} pinKey={it.id} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      </div>}
    </>
  );

  const side = thread && room ? (
    <RoomThread ctx={ctx} roomId={room.id} seq={thread} roomName={name} closeHref={`/rooms?r=${id}`} t={t} locale={locale} timeZone={timeZone} taskOf={lineTask("thread")} />
  ) : (
    <>
      <DeskBox title={d.pinned} href={href("board")} label={d.toBoard}>
        {view.pins.length === 0 ? <p className="text-mute">{d.noPins}</p> : (
          <ul className="flex flex-col gap-1">
            {view.pins.map((p) => {
              const task = pinnedTask(p);
              const right = (
                <span className="flex shrink-0 items-center gap-2">
                  <span className="flex items-center gap-1 text-xs text-mute">{d.pinKind[p.kind]}{task && chevron}</span>
                  {room && keeper && (
                    <ActionForm action={unpinInRoom} success={d.unpinnedOk}>
                      <input type="hidden" name="room" value={room.id} />
                      <input type="hidden" name="kind" value={p.kind} />
                      <input type="hidden" name="key" value={p.key} />
                      <button className="cursor-pointer text-xs text-mute hover:text-ink" aria-label={`${d.unpin}: ${p.label}`}>×</button>
                    </ActionForm>
                  )}
                </span>
              );
              const line = "flex items-center justify-between gap-2";
              return (
                <li key={`${p.kind}:${p.key}`} className={task ? undefined : line}>
                  {task ? (
                    <details data-live open={isOpened(task, "pin")} className="group">
                      <summary className={`${unfold} ${line} group-open:items-start`}><span className="min-w-0 truncate hover:underline group-open:whitespace-normal">{p.label}</span>{right}</summary>
                      <div className="pb-3 pt-2">{taskDetail(task, "pin")}</div>
                    </details>
                  ) : <>
                    {p.href ? <Link href={p.href} className="min-w-0 truncate hover:underline">{p.label}</Link> : <span className="min-w-0 truncate">{p.label}</span>}
                    {right}
                  </>}
                </li>
              );
            })}
          </ul>
        )}
      </DeskBox>

      <DeskBox title={d.dates} href={view.about?.kind === "project" ? "/projects" : "/tasks"} label={view.about?.kind === "project" ? d.toProject : t.nav.tasks}>
        {view.project && (
          <div className="mb-2">
            <div className="h-1 rounded-full bg-line"><div className="h-1 rounded-full bg-ink" style={{ width: `${view.project.of ? Math.round((view.project.done / view.project.of) * 100) : 0}%` }} /></div>
            <p className="mt-1 text-xs text-mute">{[d.steps(view.project.done, view.project.of), view.project.due ? d.ends(day(view.project.due)) : null].filter(Boolean).join(" · ")}</p>
          </div>
        )}
        {view.dates.length === 0 ? <p className="text-mute">{d.noDates}</p> : (
          <ul className="flex flex-col gap-1">
            {view.dates.map((o, i) => {
              const line = "grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-2";
              const when = <span className="text-xs tabular-nums text-mute">{day(o.day)}</span>;
              const right = <span className={`flex items-center gap-1 text-xs ${o.late ? "text-warn" : "text-mute"}`}>{o.late ? d.late : o.kind === "step" ? d.step : d.task}{o.task && chevron}</span>;
              return o.task ? (
                <li key={o.task.id}>
                  <details data-live open={isOpened(o.task, "date")} className="group">
                    <summary className={`${unfold} ${line}`}>{when}<span className="truncate hover:underline group-open:col-span-full group-open:row-start-2 group-open:whitespace-normal">{o.title}</span><span className="col-start-3">{right}</span></summary>
                    <div className="pb-3 pt-2">{taskDetail(o.task, "date")}</div>
                  </details>
                </li>
              ) : (
                <li key={`${o.kind}-${i}`} className={line}>{when}<Link href={o.href} className="truncate hover:underline">{o.title}</Link>{right}</li>
              );
            })}
          </ul>
        )}
      </DeskBox>
    </>
  );

  // Who is woken and who is in it: the founder's and the co-founder's to say, behind one button beside the faces.
  const canWake = Boolean(room && keeper && room.on !== "pair");
  const canMembers = Boolean(room && keeper && room.on !== "team" && room.on !== "pair");
  const settings = room && (canWake || canMembers) ? (
    <details className="relative shrink-0">
      <summary className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-xl border border-line text-mute hover:text-ink [&::-webkit-details-marker]:hidden" title={d.settings} aria-label={d.settings}><Settings2 size={16} aria-hidden /></summary>
      <div className="absolute right-0 z-20 mt-2 flex w-72 flex-col gap-3 rounded-xl border border-line bg-panel p-3 text-sm shadow-lg">
        {canWake && (
          <ActionForm action={setRoomWake} success={x.wakeSet} className="flex flex-wrap items-center gap-2 text-xs text-mute">
            <input type="hidden" name="on" value="room" />
            <input type="hidden" name="room" value={room.id} />
            <label className="flex items-center gap-2">{x.wake}
              <select name="wake" defaultValue={room.wake} className="field py-0.5 text-xs">
                <option value="mentions">{x.wakeMentions}</option>
                <option value="all">{x.wakeAll}</option>
              </select>
            </label>
            <button className="btn px-2 py-0.5 text-xs">{t.common.save}</button>
          </ActionForm>
        )}
        {canMembers && (
          <ActionForm action={setRoomMembers} success={x.membersSaved} className="flex flex-col gap-2 text-xs">
            <p className="text-mute">{x.members}</p>
            <input type="hidden" name="room" value={room.id} />
            {room.on !== "free" && <label className="flex items-center gap-2"><input type="checkbox" name="everyone" defaultChecked={!room.members} />{x.membersEveryone}</label>}
            {everyone.map((p) => (
              <label key={p.key} className="flex items-center gap-2">
                <input type="checkbox" name="member" value={p.key} defaultChecked={!room.members || room.members.includes(p.key)} />
                {p.name ?? t.desk.cofounder} <span className="text-mute">@{p.key}</span>
              </label>
            ))}
            <button className="btn self-start px-2 py-0.5">{x.membersSave}</button>
          </ActionForm>
        )}
      </div>
    </details>
  ) : null;

  const status = [
    view.lastAgreed ? d.agreed(view.lastAgreed.text.length > 140 ? `${view.lastAgreed.text.slice(0, 140)}…` : view.lastAgreed.text) : d.nothingAgreed,
    view.unread ? d.unread(view.unread) : null,
    view.tasks.length ? d.openTasks(view.tasks.length) : null,
    view.project?.late ? d.lateSteps(view.project.late) : null,
  ].filter(Boolean).join(" · ");

  return (
    // The Rooms page's tiles are where one picks a room, so a room's desk holds no row to switch to another: the head is
    // one line with the way back, and the conversation takes the rest of the screen.
    <DeskFrame
      fill
      wideSide={Boolean(thread && room)}
      head={
        <div className="flex items-center gap-3 pr-10">
          <Link href="/workplace" className="shrink-0 text-sm text-mute hover:text-ink lg:hidden">← {t.team.member.back}</Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-medium leading-tight">{name}</h1>
            <p className="truncate text-sm text-mute">{team ? d.allIn(people.length) : about} · {room?.wake === "all" ? d.wakesAll : d.wakesMentions}</p>
            {status && (
              <p className="flex items-baseline gap-1.5 truncate text-sm">
                {view.unread > 0 && <span aria-hidden className="h-1.5 w-1.5 shrink-0 -translate-y-px rounded-full bg-accent" />}
                <span className="truncate">{status}</span>
              </p>
            )}
          </div>
          {/* Who is in it: on a wide screen the rail beside lists them; on a narrower one, where the rail is not shown, a face each here, the team room too. */}
          {(
            <ul aria-label={d.who} className="hidden items-center -space-x-1.5 sm:flex lg:hidden">
              {people.slice(0, 8).map((p) => (
                <li key={p.key} title={`${p.name ?? t.desk.cofounder} · @${p.key}`} className={`relative flex h-9 w-9 items-center justify-center rounded-xl border-2 border-bg text-xs font-semibold text-bg ${p.key === "cofounder" ? "bg-ink" : toneOf(p.key)}`}>
                  <span aria-hidden>{(p.name ?? t.desk.cofounder).slice(0, 2).toUpperCase()}</span>
                  <span className="sr-only">{p.name ?? t.desk.cofounder}</span>
                  <span aria-hidden className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-bg ${dot(p)}`} />
                </li>
              ))}
              {people.length > 8 && <li className="relative flex h-9 w-9 items-center justify-center rounded-xl border-2 border-bg bg-line text-xs text-ink">+{people.length - 8}</li>}
              {guests.map((g) => (
                <li key={`guest:${g}`} title={`${g} · ${x.guest}`} className="relative flex h-9 w-9 items-center justify-center rounded-xl border-2 border-dashed border-line bg-bg text-xs font-semibold text-mute">
                  <span aria-hidden>{g.slice(0, 2).toUpperCase()}</span>
                  <span className="sr-only">{g} · {x.guest}</span>
                </li>
              ))}
            </ul>
          )}
          {settings}
        </div>
      }
      figures={<FigureTiles figures={figures} />}
      main={main}
      side={side}
    />
  );
}
