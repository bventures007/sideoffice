import Link from "next/link";
import type { Dict } from "@/i18n";

export type RailRoom = { id: string; href: string; name: string; unread: number; mentionsYou: number; pair?: string[] };
export type RailGroup = { title: string; rooms: RailRoom[] };

/**
 * Every room beside the one open, so another is one click away and none falls out of sight: the team room, the
 * working groups, the goals' and the contacts' rooms, and what two of them say to each other ("Between you"). What is
 * unread stands in bold with its count. It stands beside a room only, never beside a member's desk, with the way back to
 * the Office on top, and marks the room open. It lists who is in that room (`people`, the team room's everyone, a working
 * group's two or three), read only, not to switch to: that is the one place a room shows its people on a wide screen.
 * Only on a wide screen; on a phone a room's head carries the way back to the Office and its faces.
 */
export function RoomRail({ groups, between, at, people, guests = [], add, t, toneOf }: {
  groups: RailGroup[];
  /** The rooms of two, after the people. */ between: RailGroup;
  /** The room open, by its id (`team` for the team room). */ at?: string;
  /** Who is in the room open, each with whether its AI is there. */ people: { key: string; name: string; dot: string }[];
  /** Beside a contact's room: its guests from outside. */ guests?: string[];
  /** The plus that makes a new room (`NewRoom`), beside the rail's title. */ add?: React.ReactNode;
  t: Dict; toneOf: (key: string) => string;
}) {
  const w = t.rooms.live;
  const badge = (key: string) => (key === "cofounder" ? "bg-ink" : toneOf(key));
  const current = "border border-line bg-panel font-medium";
  return (
    <nav aria-label={w.rail} className="hidden flex-col gap-0.5 text-sm lg:flex lg:min-h-0 lg:overflow-y-auto">
      <Link href="/workplace" className="px-2 pb-2 text-sm text-mute hover:text-ink">← {t.team.member.back}</Link>
      <div className="flex items-center justify-between px-2 pb-1 text-xs uppercase tracking-wider text-mute"><span>{w.rail}</span>{add}</div>
      {[...groups, { title: "people", rooms: [] }, between].filter((g) => g.rooms.length || g.title === "people").map((g) => g.title === "people" ? (
        <div key="people" className="flex flex-col gap-0.5">
          <p className="px-2 pt-3 pb-0.5 text-xs text-mute">{w.inRoom(people.length + guests.length)}</p>
          <ul className="flex flex-col gap-0.5">
            {people.map((d) => (
              <li key={d.key} title={`${d.name} · @${d.key}`} className="flex items-center gap-2 px-2 py-1.5">
                <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold text-bg ${badge(d.key)}`}>{d.name.slice(0, 2).toUpperCase()}</span>
                <span className="min-w-0 flex-1 truncate">{d.name}</span>
                <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${d.dot}`} />
              </li>
            ))}
            {guests.map((g) => (
              <li key={`guest:${g}`} className="flex items-center gap-2 px-2 py-1.5 text-mute">
                <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-dashed border-line text-[9px] font-semibold">{g.slice(0, 2).toUpperCase()}</span>
                <span className="min-w-0 flex-1 truncate">{g} · {t.rooms.guest}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div key={g.title} className="flex flex-col gap-0.5">
          <p className="px-2 pt-3 pb-0.5 text-xs text-mute">{g.title}</p>
          {g.rooms.map((r) => (
            <Link key={r.id} href={r.href} aria-current={r.id === at ? "page" : undefined} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${r.id === at ? current : "hover:bg-panel/60"} ${r.unread ? "font-semibold" : ""}`}>
              {r.pair ? (
                <span className="flex shrink-0 -space-x-1.5" aria-hidden>{r.pair.map((k) => <span key={k} className={`h-3.5 w-3.5 rounded-full border-2 border-bg ${badge(k)}`} />)}</span>
              ) : <span className="text-mute" aria-hidden>#</span>}
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              {r.unread > 0 && <span className={`rounded-full px-1.5 text-[11px] font-medium ${r.mentionsYou ? "bg-accent text-on-accent" : "bg-line text-ink"}`}>{r.unread}</span>}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
