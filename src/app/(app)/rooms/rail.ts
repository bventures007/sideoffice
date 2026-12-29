import { calTone } from "@/components/calendar-tones";
import { roleList, roomMembers, roomOverview, type Ctx } from "@/core/ops";
import type { Dict } from "@/i18n";
import type { RailGroup } from "./RoomRail";

type Overview = Awaited<ReturnType<typeof roomOverview>>[number];
type Member = Awaited<ReturnType<typeof roomMembers>>[number];

/** Whether a member's AI is reached, as a dot's colour: grey for one that works by hand or never came. */
export const reachDot = (m: Pick<Member, "way" | "reach">) =>
  m.way !== "connected" || !m.reach ? "bg-line" : m.reach.state === "reachable" || m.reach.state === "schedule" ? "bg-ok" : m.reach.state === "failed" || m.reach.state === "unanswered" ? "bg-danger" : "bg-warn";

/**
 * What the Office's rail (`RoomRail`) needs beside a room's desk: the rooms grouped in the order of the tiles, the rooms of two.
 * Also hands back what the Rooms page builds its tiles from, so nothing is read twice.
 */
export async function officeRail(ctx: Ctx, t: Dict) {
  const x = t.rooms;
  const [rooms, everyone, roles] = await Promise.all([roomOverview(ctx), roomMembers(ctx.workspaceId), roleList(ctx.workspaceId)]);
  const nameOf = (key: string) => (key === "cofounder" ? t.desk.cofounder : everyone.find((m) => m.key === key)?.name ?? key);
  // A room of two is named by its two members ("Outreach & Product").
  const pairKeys = (key: string | null) => (key ?? "").split("+").filter(Boolean);
  const pairName = (key: string | null) => { const [a, b] = pairKeys(key); return x.live.pairName(nameOf(a ?? ""), nameOf(b ?? "")); };
  // A member's colour is its place in the team, as in the timetable and the task list.
  const toneOf = (key: string) => calTone(roles.findIndex((o) => o.key === key));
  const teamRoom = rooms.find((o) => o.on === "team");
  type TeamTile = Pick<Overview, "id" | "on" | "title" | "unread" | "mentionsYou"> & { key?: string | null };
  const groups = <T extends TeamTile>(teamTile: T) => [
    { title: x.groupTeam, rooms: [teamTile] as (T | Overview)[] },
    { title: x.groupOwn, rooms: rooms.filter((o) => o.on === "free") },
    { title: x.groupProjects, rooms: rooms.filter((o) => o.on === "project") },
    { title: x.groupContacts, rooms: rooms.filter((o) => o.on === "contact") },
    { title: x.live.between, rooms: rooms.filter((o) => o.on === "pair").map((o) => ({ ...o, title: pairName(o.key) })) },
  ];
  // Every room in the order of the tiles, the rooms of two last.
  const all = groups({ id: "team", on: "team", title: x.teamRoom, unread: teamRoom?.unread ?? 0, mentionsYou: teamRoom?.mentionsYou ?? 0 });
  const railOf = (g: (typeof all)[number]): RailGroup => ({
    title: g.title,
    rooms: g.rooms.map((o) => ({
      id: o.on === "team" ? "team" : o.id,
      href: o.on === "team" ? "/rooms?r=team" : `/rooms?r=${o.id}`,
      name: o.on === "team" ? x.teamRoom : o.title ?? x.teamRoom,
      unread: o.unread, mentionsYou: o.mentionsYou,
      ...(o.on === "pair" ? { pair: pairKeys(o.key ?? null) } : {}),
    })),
  });
  const rail = {
    groups: all.slice(0, 4).map(railOf),
    between: railOf(all[4]),
    toneOf,
  };
  return { rooms, everyone, roles, teamRoom, nameOf, pairKeys, pairName, toneOf, groups, rail };
}
