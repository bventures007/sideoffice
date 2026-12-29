import { Check, CheckCheck, ChevronRight, CircleCheck, Eye, ListPlus, MessageSquare, Pin, X } from "lucide-react";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Composer } from "@/components/Voice";
import { type Ctx, type Reach, type RoomLine, type RoomOn, roomLineKey, roomMembers, roomRead, roomReadBy, roomThread, roomThreadStats, roomWorking } from "@/core/ops";
import type { Dict } from "@/i18n";
import { ackRoomLine, closeRoomThread, pinInRoom, postRoomLine, roomLineToTask, setRoomWake } from "@/app/(app)/actions";

/** How many of the last lines a room shows; the rest is in the journal. */
const SHOWN = 40;

const dot = (r: Reach | null) => (!r ? "bg-line" : r.state === "reachable" || r.state === "schedule" ? "bg-ok" : r.state === "failed" || r.state === "unanswered" ? "bg-danger" : "bg-warn");

type Member = Awaited<ReturnType<typeof roomMembers>>[number];
type Working = Awaited<ReturnType<typeof roomWorking>>;

/** The few things every part of a room needs to show a line: names, times, how a mention looks. */
function roomKit(t: Dict, locale: string, timeZone: string, everyone: Member[]) {
  const x = t.rooms;
  const nameOf = (key: string) => (key === "cofounder" ? t.desk.cofounder : key === "founder" ? x.you : everyone.find((m) => m.key === key)?.name ?? key);
  // Who wrote a line: the member, and its AI's name only where it says more than the member's own.
  const writer = (l: { member: string | null; who: string }) => (l.member && nameOf(l.member) !== l.who ? `${nameOf(l.member)} · ${l.who}` : l.member ? nameOf(l.member) : l.who);
  const time = new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone });
  const clock = new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", { hour: "2-digit", minute: "2-digit", timeZone });
  const mention = (text: string) => text.split(/(@[a-z0-9][a-z0-9_-]*)/gi).map((part, i) => (i % 2 ? <span key={i} className="font-medium text-accent">{part}</span> : part));
  return { nameOf, writer, time, clock, mention };
}
type Kit = ReturnType<typeof roomKit>;
/** What a line's task shows when it opens under the line, and whether it starts open; null where only the task list can show it. */
export type TaskOf = (taskId: string) => { open: boolean; detail: React.ReactNode } | null;

/**
 * Whom a line woke and how far each got: woken, has read, answered. Read off the room (`roomWorking`), never stored;
 * the dots pulse while one is still at it.
 */
function WorkingLine({ entry, kit, t }: { entry: Working["lines"][number]; kit: Kit; t: Dict }) {
  const w = t.rooms.live;
  const busy = entry.who.filter((o) => o.state !== "answered");
  return (
    <div className="flex flex-col gap-0.5 text-xs text-mute">
      <p className="flex items-center gap-1.5">
        <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${busy.length ? "animate-pulse bg-ok motion-reduce:animate-none" : "bg-line"}`} />
        {w.woken(entry.who.map((o) => kit.nameOf(o.key)).join(", "), kit.clock.format(entry.at))}
      </p>
      {busy.map((o) => <p key={o.key} className="pl-3">{w.working(kit.nameOf(o.key), w.state[o.state])}</p>)}
    </div>
  );
}

/** One line as a bubble: who and when, the text, the ticks it got, and what can be done with it. */
function Line({ l, mine, kit, t, ctx, roomId, writable, readers, readBy, pinned, ack, highlight, taskOf, children }: {
  l: RoomLine; mine: boolean; kit: Kit; t: Dict; ctx: Ctx; roomId: string | null; writable: boolean;
  readers: Member[]; readBy: Map<string, number>; pinned?: Set<number>; ack: boolean; highlight?: boolean; taskOf?: TaskOf; children?: React.ReactNode;
}) {
  const x = t.rooms;
  const w = x.live;
  const task = l.taskId ? taskOf?.(l.taskId) : null;
  return (
    <div id={`line-${l.seq}`} className={`flex max-w-[88%] flex-col gap-1 rounded-2xl has-[details[open]]:w-full px-3 py-2 text-sm ${mine ? "self-end rounded-tr-sm bg-mine text-on-mine" : "self-start rounded-tl-sm border border-line bg-bg"} ${highlight ? "ring-2 ring-accent ring-offset-2 ring-offset-panel" : ""}`}>
      <p className="text-xs text-mute">{mine ? x.you : l.guest ? `${l.who} · ${x.guest}` : kit.writer(l)} · {kit.time.format(l.at)}</p>
      <p className="whitespace-pre-wrap">{kit.mention(l.text)}</p>
      {mine && ctx.actor.startsWith("human:") && readers.length > 0 && (() => {
        const read = readers.filter((m) => (readBy.get(m.key) ?? 0) >= l.seq);
        const all = read.length === readers.length;
        return (
          <p title={read.length ? x.readNames(read.map((m) => m.name ?? t.desk.cofounder).join(", ")) : undefined} className="flex items-center justify-end gap-1 text-xs opacity-70">
            {read.length ? x.readBy(read.length, readers.length) : x.readNone}
            {read.length ? <CheckCheck size={14} aria-hidden className={all ? "text-accent" : ""} /> : <Check size={14} aria-hidden />}
          </p>
        );
      })()}
      {l.acks.length > 0 && (
        <p className="flex items-center gap-1 self-start rounded-full border border-line px-2 py-px text-xs text-mute" title={w.acks(l.acks.map(kit.nameOf).join(", "))}>
          <Check size={12} aria-hidden className="text-ok" />{l.acks.map(kit.nameOf).join(", ")}
        </p>
      )}
      {pinned?.has(l.seq) && <p className="flex items-center gap-1 self-start rounded bg-warn/15 px-1.5 py-px text-xs"><Pin size={11} aria-hidden />{x.desk.pinnedOk}</p>}
      <div className="flex flex-wrap gap-3">
        {children}
        {task ? (
          // Being open holds the live conversation back only while its form is open (`data-live`, `LiveRefresh`).
          <details data-live open={task.open} className="group order-last self-start open:w-full">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-xs text-mute hover:text-ink [&::-webkit-details-marker]:hidden">
              <ChevronRight size={12} className="shrink-0 transition-transform group-open:rotate-90" aria-hidden />{x.task}
            </summary>
            <div className="mt-2 border-t border-line pt-3">{task.detail}</div>
          </details>
        ) : l.taskId ? (
          <Link href={`/tasks?t=${l.taskId}`} className="self-start text-xs text-mute underline underline-offset-4 hover:text-ink">{x.task}</Link>
        ) : roomId && writable ? (
          <ActionForm action={roomLineToTask} success={x.tasked} className="self-start">
            <input type="hidden" name="room" value={roomId} />
            <input type="hidden" name="seq" value={l.seq} />
            <button className="flex cursor-pointer items-center gap-1 text-xs text-mute hover:text-ink"><ListPlus size={12} aria-hidden />{x.makeTask}</button>
          </ActionForm>
        ) : null}
        {roomId && ack && !mine && !l.acks.includes("founder") && (
          <ActionForm action={ackRoomLine} success={w.acked} className="self-start">
            <input type="hidden" name="room" value={roomId} />
            <input type="hidden" name="seq" value={l.seq} />
            <button className="flex cursor-pointer items-center gap-1 text-xs text-mute hover:text-ink"><Check size={12} aria-hidden />{w.ack}</button>
          </ActionForm>
        )}
        {pinned && roomId && writable && !pinned.has(l.seq) && (
          <ActionForm action={pinInRoom} success={x.desk.pinnedOk} className="self-start">
            <input type="hidden" name="room" value={roomId} />
            <input type="hidden" name="kind" value="line" />
            <input type="hidden" name="key" value={l.seq} />
            <button className="flex cursor-pointer items-center gap-1 text-xs text-mute hover:text-ink"><Pin size={12} aria-hidden />{x.desk.pin}</button>
          </ActionForm>
        )}
      </div>
    </div>
  );
}

/** Whom the founder's line wakes, chosen with the line. */
function WakeChoice({ t, options, initial }: { t: Dict; options: ("mentions" | "thread" | "all")[]; initial: string }) {
  const w = t.rooms.live;
  const label = { mentions: w.wakeMentions, thread: w.wakeThread, all: w.wakeAll };
  return (
    <label className="flex items-center gap-1 text-xs text-mute">
      <span className="hidden sm:inline">{w.wakeLabel}</span>
      <select name="wake" defaultValue={initial} className="max-w-40 rounded-full border border-line bg-panel px-2 py-0.5 text-xs text-ink">
        {options.map((o) => <option key={o} value={o}>{label[o]}</option>)}
      </select>
    </label>
  );
}

/** Below a room of two: the founder reads along and writes elsewhere. */
function ReadAlong({ t }: { t: Dict }) {
  const w = t.rooms.live;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-bg px-3 py-2.5 text-sm text-mute">
      <Eye size={15} aria-hidden />
      <span className="min-w-0 flex-1">{w.readAlong}</span>
      <Link href="/rooms?r=team" className="btn px-2 py-1 text-xs">{w.writeTeam}</Link>
      <Link href="/desk?v=mine" className="btn px-2 py-1 text-xs">{w.giveTask}</Link>
    </div>
  );
}

/**
 * A room as the founder sees it: who is in it with how each is reached, the last lines in the shape of the desk's
 * conversation (who wrote, newest at the bottom), a line that asked for work turned into a task, and the field to
 * write with the microphone. The same for every room: the team's, a project's, a contact's and one made on the Rooms page.
 * On a room's own desk (`bare`) who is in it and whom it wakes stand beside it, each line can be pinned, and with
 * `threadHref` the room shows each thread once by its first line, with how many answered and who is still at it.
 */
export async function Room({ ctx, on, t, locale, timeZone, intro, guests = [], bare = false, pinned, threadHref, openThread, taskOf }: {
  ctx: Ctx; on: RoomOn; t: Dict; locale: string; timeZone: string; intro: string;
  /** The names of the guests let into a room with a contact. */ guests?: string[];
  /** Without who is in it and whom it wakes: the room's desk shows them beside it. */ bare?: boolean;
  /** The numbers of the lines pinned on the room's wall; with it, every other line can be pinned. */ pinned?: Set<number>;
  /** Where a thread opens; with it, answers stand in their thread and the room shows only where threads begin. */ threadHref?: (seq: number) => string;
  /** The thread open beside the room, marked in it. */ openThread?: number;
  /** Opens the task a line became under the line; without it the line links to the task list. */ taskOf?: TaskOf;
}) {
  const x = t.rooms;
  const w = x.live;
  const r = t.connect.nudge.reachState;
  const [{ room, lines }, everyone] = await Promise.all([roomRead(ctx, { on }, { last: SHOWN, ...(threadHref ? { roots: true as const } : {}) }), roomMembers(ctx.workspaceId)]);
  // Only who is in the room; a room that names nobody is everyone's.
  const members = room?.members ? everyone.filter((m) => room.members!.includes(m.key)) : everyone;
  // Read receipts on the founder's own lines: who of those whose AI reads rooms got this far (by hand and workers never do).
  const readers = members.filter((m) => m.way === "connected");
  const [readBy, stats, working] = room ? await Promise.all([
    readers.length ? roomReadBy(ctx.workspaceId, room.id) : new Map<string, number>(),
    threadHref ? roomThreadStats(ctx.workspaceId, room.id, lines.map((l) => l.seq)) : null,
    roomWorking(ctx, room.id),
  ]) : [new Map<string, number>(), null, null];
  const kit = roomKit(t, locale, timeZone, everyone);
  const reachWords = (m: Member) => (m.way === "by_hand" ? x.byHand : m.way === "worker" ? x.worker : !m.reach ? r.conversation : m.reach.state === "reachable" || m.reach.state === "slow" ? r[m.reach.state](m.reach.minutes) : m.reach.state === "schedule" ? r.schedule(m.reach.everyMinutes) : r[m.reach.state]);
  const pair = room?.on === "pair";
  const writable = Boolean(room) && !room?.closed && !ctx.readOnly && !pair;
  const hidden = { on: on.kind, project: on.kind === "project" ? on.key : "", contact: on.kind === "contact" ? on.key : "", room: on.kind === "room" ? on.key : "" };
  // What a line's thread is at: the latest line in it that woke someone.
  const workingOf = (seq: number) => working?.lines.filter((o) => o.thread === seq).at(-1) ?? null;
  return (
    <section className={bare ? "flex flex-col gap-3 lg:min-h-0 lg:flex-1" : "flex flex-col gap-3"}>
      {working?.active && <LiveRefresh seconds={4} />}
      {!working?.active && threadHref && <LiveRefresh seconds={30} />}
      {intro && <p className="text-sm text-mute">{intro}</p>}
      {!bare && <div>
        <h3 className="text-xs text-mute">{x.names}</h3>
        <ul className="mt-1 flex flex-wrap gap-2 text-xs">
          {members.map((m) => (
            <li key={m.key} title={`${reachWords(m)} · ${x.nameHint(m.key)}`} className="flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5">
              <span aria-hidden className={`inline-block size-2 rounded-full ${m.way === "connected" ? dot(m.reach) : "bg-line"}`} />
              <span>{m.name ?? t.desk.cofounder}</span>
              <span className="text-mute">@{m.key}</span>
            </li>
          ))}
          {guests.map((g) => (
            <li key={`guest:${g}`} className="flex items-center gap-1.5 rounded-full border border-dashed border-line px-2 py-0.5">
              <span>{g}</span>
              <span className="text-mute">{x.guest}</span>
            </li>
          ))}
        </ul>
      </div>}
      {/* On the room's desk the lines scroll by themselves and open at the newest, next to the field to write. */}
      <div className={bare ? "flex max-h-[38rem] min-h-[20rem] flex-col-reverse overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1" : "contents"}>
      <div className="flex flex-col gap-2">
        {room && room.lines > lines.length && !threadHref && <p className="text-xs text-mute"><Link href={`/journal?ref=${encodeURIComponent(`room:${room.id}`)}`} className="underline underline-offset-4 hover:text-ink">{x.earlier(room.lines - lines.length)}</Link></p>}
        {lines.length === 0 && <p className="text-sm text-mute">{x.empty}</p>}
        {lines.map((l) => {
          const mine = l.actor === ctx.actor;
          const st = stats?.get(l.seq);
          const busy = workingOf(l.seq);
          return (
            <div key={l.seq} className={`flex flex-col gap-1 ${mine ? "items-end" : "items-start"}`}>
              <Line l={l} mine={mine} kit={kit} t={t} ctx={ctx} roomId={room?.id ?? null} writable={writable} readers={readers} readBy={readBy} pinned={pinned} ack={writable && ctx.actor.startsWith("human:")} highlight={openThread === l.seq} taskOf={taskOf}>
                {!threadHref && l.replyTo ? <a href={`#line-${l.replyTo}`} className="self-start text-xs text-mute underline underline-offset-2">{x.reply(l.replyTo)}</a> : null}
              </Line>
              {threadHref && st && st.replies > 0 && (
                <Link href={threadHref(l.seq)} className="flex items-center gap-2 rounded-full border border-line bg-panel py-0.5 pr-2.5 pl-1 text-xs hover:border-ink">
                  <span className="flex -space-x-1.5" aria-hidden>
                    {st.writers.slice(0, 4).map((k) => <span key={k} className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-panel bg-ink text-[9px] font-semibold text-bg">{kit.nameOf(k).slice(0, 2).toUpperCase()}</span>)}
                  </span>
                  <span className="font-medium text-accent">{w.replies(st.replies)}</span>
                  <span className="text-mute">{w.lastReply(kit.clock.format(st.lastAt))}</span>
                  {st.closed && <CircleCheck size={13} aria-label={w.closed} className="text-ok" />}
                </Link>
              )}
              {threadHref && (!st || st.replies === 0) && writable && (
                <Link href={threadHref(l.seq)} className="flex items-center gap-1 text-xs text-mute hover:text-ink"><MessageSquare size={12} aria-hidden />{w.openThread}</Link>
              )}
              {busy && <WorkingLine entry={busy} kit={kit} t={t} />}
            </div>
          );
        })}
      </div>
      </div>
      {room?.closed ? (
        <p className="text-sm text-mute">{x.closed}</p>
      ) : pair ? (
        <ReadAlong t={t} />
      ) : (
        <>
          <Composer compact action={postRoomLine} hidden={hidden} extra={<WakeChoice t={t} options={["mentions", "all"]} initial={room?.wake ?? "mentions"} />} t={{ ...t.voice, placeholder: x.placeholder, hint: x.hint, send: x.send, sent: t.common.sent }} />
          {!bare && <ActionForm action={setRoomWake} success={x.wakeSet} className="flex flex-wrap items-center gap-2 text-xs text-mute">
            <input type="hidden" name="on" value={hidden.on} />
            <input type="hidden" name="project" value={hidden.project} />
            <input type="hidden" name="contact" value={hidden.contact} />
            <input type="hidden" name="room" value={hidden.room} />
            <label className="flex items-center gap-2">{x.wake}
              <select name="wake" defaultValue={room?.wake ?? "mentions"} className="field py-0.5 text-xs">
                <option value="mentions">{x.wakeMentions}</option>
                <option value="all">{x.wakeAll}</option>
              </select>
            </label>
            <button className="btn px-2 py-0.5 text-xs">{t.common.save}</button>
          </ActionForm>}
        </>
      )}
    </section>
  );
}

/**
 * One thread beside its room: the line that began it, every answer, who is still at it, and the field to answer that
 * wakes who wrote there. The founder closes it as done.
 */
export async function RoomThread({ ctx, roomId, seq, roomName, closeHref, t, locale, timeZone, taskOf }: { ctx: Ctx; roomId: string; seq: number; roomName: string; closeHref: string; t: Dict; locale: string; timeZone: string; taskOf?: TaskOf }) {
  const x = t.rooms;
  const w = x.live;
  const [thread, everyone, { room }] = await Promise.all([roomThread(ctx, roomId, seq), roomMembers(ctx.workspaceId), roomRead(ctx, { room: roomId }, { last: 1 })]);
  const members = room?.members ? everyone.filter((m) => room.members!.includes(m.key)) : everyone;
  const readers = members.filter((m) => m.way === "connected");
  const [readBy, working] = await Promise.all([readers.length ? roomReadBy(ctx.workspaceId, roomId) : new Map<string, number>(), roomWorking(ctx, roomId)]);
  const kit = roomKit(t, locale, timeZone, everyone);
  const pair = room?.on === "pair";
  const writable = Boolean(room) && !room?.closed && !ctx.readOnly && !pair;
  const open = writable && !thread.closedAt;
  const busy = working.lines.filter((o) => o.thread === thread.seq).at(-1) ?? null;
  const [first, ...answers] = thread.lines;
  const began = first ? roomLineKey(first) : null;
  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-line bg-panel lg:min-h-0 lg:flex-1" aria-label={w.thread}>
      <header className="flex items-center gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{w.thread}</h2>
          <p className="truncate text-xs text-mute">{w.threadIn(roomName)}</p>
        </div>
        {thread.closedAt ? <span className="flex items-center gap-1 text-xs text-ok"><CircleCheck size={13} aria-hidden />{w.closed}</span> : writable && (ctx.actor.startsWith("human:") || began === ctx.roleKey) && (
          <ActionForm action={closeRoomThread} success={w.closedOk}>
            <input type="hidden" name="room" value={roomId} />
            <input type="hidden" name="seq" value={thread.seq} />
            <button className="btn flex items-center gap-1 px-2 py-1 text-xs"><CircleCheck size={13} aria-hidden className="text-ok" />{w.closeThread}</button>
          </ActionForm>
        )}
        <Link href={closeHref} aria-label={w.closeView} title={w.closeView} className="rounded p-1 text-mute hover:text-ink"><X size={16} /></Link>
      </header>
      <div className="flex flex-col gap-2 p-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        {first && <Line l={first} mine={first.actor === ctx.actor} kit={kit} t={t} ctx={ctx} roomId={roomId} writable={writable} readers={readers} readBy={readBy} ack={open && ctx.actor.startsWith("human:")} taskOf={taskOf} />}
        {answers.length > 0 && <p className="flex items-center gap-2 text-xs text-mute">{w.replies(answers.length)}<span className="h-px flex-1 bg-line" /></p>}
        {answers.map((l) => (
          <Line key={l.seq} l={l} mine={l.actor === ctx.actor} kit={kit} t={t} ctx={ctx} roomId={roomId} writable={writable} readers={readers} readBy={readBy} ack={open && ctx.actor.startsWith("human:")} taskOf={taskOf} />
        ))}
        {busy && <WorkingLine entry={busy} kit={kit} t={t} />}
      </div>
      {open ? (
        <div className="border-t border-line p-3">
          <Composer compact action={postRoomLine} hidden={{ on: "room", room: roomId, project: "", contact: "", reply: String(thread.seq) }} extra={<WakeChoice t={t} options={["thread", "mentions", "all"]} initial="thread" />} t={{ ...t.voice, placeholder: w.replyPlaceholder, hint: "", send: x.send, sent: t.common.sent }} />
        </div>
      ) : pair ? <div className="border-t border-line p-3"><ReadAlong t={t} /></div> : null}
    </section>
  );
}
