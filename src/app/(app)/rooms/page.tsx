import { notFound } from "next/navigation";
import { Status } from "@/components/List";
import { OfficeTabs } from "@/components/OfficeTabs";
import { Empty, format, Frame, Page } from "@/components/ui";
import { kpiKeys, mirrorChecksum, OpsError, roomGuests, roomRead, roomView, taskHistory } from "@/core/ops";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { ROOM_DESK_VIEWS, RoomDesk, type RoomDeskView } from "./RoomDesk";
import { officeRail, reachDot } from "./rail";
import { NewRoom } from "./NewRoom";
import { RoomRail } from "./RoomRail";
import { RoomTiles, type RoomTile } from "./RoomTiles";

/**
 * Every room the founder is in, which is every room: the team's, the working groups the founder or co-founder made
 * with who is in them, a project's and a contact's. "New working group" makes one; `?r=` opens one (`team` for the team room) as
 * a desk of its own (`RoomDesk`), `&v=` switching its middle to the board, its tasks or its material.
 */
export default async function RoomsPage({ searchParams }: { searchParams: Promise<{ r?: string; v?: string; t?: string; task?: string; at?: string }> }) {
  const { r, v, t: threadParam, task: taskParam, at } = await searchParams;
  const { workspace, ctx } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.rooms;
  const { rooms, everyone, teamRoom, nameOf, pairName, toneOf, groups, rail } = await officeRail(ctx, t);

  if (r) {
    const team = r === "team";
    const known = team ? rooms.find((o) => o.on === "team") : rooms.find((o) => o.id === r) ?? (await roomRead(ctx, { room: r }).then((o) => (o.room ? { id: o.room.id, on: o.room.on, key: o.room.key, title: o.room.name, members: o.room.members, unread: 0 } : null)).catch(() => null));
    if (!team && !known) notFound();
    const nowAt = new Date();
    const view = await roomView(ctx, team ? { team: true } : { room: known!.id }, nowAt).catch((e) => { if (e instanceof OpsError) notFound(); throw e; });
    const name = team ? x.teamRoom : known!.on === "pair" ? pairName(known!.key) : known!.title ?? x.teamRoom;
    const [guests, kpis] = await Promise.all([view.room?.on === "contact" ? roomGuests(workspace.id, view.room.id) : [], kpiKeys(workspace.id)]);
    const people = view.room?.members ? everyone.filter((m) => view.room!.members!.includes(m.key)) : everyone;
    const deskView: RoomDeskView = ROOM_DESK_VIEWS.includes(v as RoomDeskView) ? (v as RoomDeskView) : "talk";
    const thread = deskView === "talk" && Number(threadParam) > 0 && view.room ? Number(threadParam) : undefined;
    const taskId = [...view.tasks, ...view.done, ...view.taskRows].some((task) => task.id === taskParam) ? taskParam! : null;
    const history = taskId ? await taskHistory(workspace.id, taskId).catch(() => null) : null;
    return (
      // Less room above than `Page` gives, so the desk fits the screen; the list of rooms stands beside it on a wide one.
      <Frame className="grid gap-4 py-4 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <RoomRail {...rail} at={team || known!.on === "team" ? "team" : known!.id} t={t} add={<NewRoom everyone={everyone} t={t} small />}
          people={people.map((m) => ({ key: m.key, name: m.name ?? t.desk.cofounder, dot: reachDot(m) }))} guests={guests.map((g) => g.name)} />
        <div className="min-w-0">
          <RoomDesk ctx={ctx} view={view} name={name} people={people} everyone={everyone} guests={guests.map((g) => g.name)}
            kpiChoices={kpis.filter((k) => k.active).map((k) => ({ key: k.key, name: k.name }))} v={deskView}
            t={t} locale={locale} timeZone={workspace.timezone} toneOf={toneOf} thread={thread} opened={taskId && history ? { id: taskId, at: at ?? "list", history } : null} />
        </div>
      </Frame>
    );
  }

  // The team room is there before its first line, so its tile always stands first.
  const teamTile = teamRoom ?? { id: "team", on: "team", title: null, key: null, members: null, unread: 0, mentionsYou: 0, lastAt: null, lastLine: null };
  const tiles = groups(teamTile) as { title: string; rooms: (typeof teamTile)[] }[];
  const unread = rooms.reduce((n, o) => n + o.unread, 0);
  const tileOf = (o: Omit<RoomTile, "href" | "title" | "kind"> & { title: string | null }, kind: string): RoomTile => ({ ...o, kind, title: o.on === "team" ? x.teamRoom : o.title ?? x.teamRoom, href: o.on === "team" ? "/rooms?r=team" : `/rooms?r=${o.id}` });

  return (
    <Page
      title={x.page}
      hint={x.pageHint}
      action={<NewRoom everyone={everyone} t={t} />}
      above={<OfficeTabs at="/rooms" t={t} sync={Boolean(await mirrorChecksum(workspace.id))} />}
    >
      <Status alert={unread > 0}>{x.status(rooms.length + (teamRoom ? 0 : 1), unread)}</Status>
      {/* One grid, as the Office shows the team: the team room first, then working groups, projects and contacts; each tile says its kind by its icon. */}
      <div className="mt-6">
        <RoomTiles rooms={tiles.flatMap((g) => g.rooms.map((o) => tileOf(o, g.title)))} t={x} when={f.when} nameOf={nameOf} toneOf={toneOf} coShort={t.team.office.cofounderShort} />
      </div>
      {!tiles.some((g) => g.title === x.groupOwn && g.rooms.length) && <div className="mt-6"><Empty>{x.noOwn}</Empty></div>}
    </Page>
  );
}

