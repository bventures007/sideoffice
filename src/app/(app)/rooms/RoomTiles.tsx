import Link from "next/link";
import { ChevronRight, Contact, Hash, ListChecks, MessagesSquare, Users, type LucideIcon } from "lucide-react";
import { initials } from "../team/Office";
import type { Dict } from "@/i18n";

/** A room as its tile shows it: what `roomOverview` read, nothing more. */
export type RoomTile = {
  id: string;
  href: string;
  on: string;
  /** What kind of room it is, in words (the group it belongs to), for the icon's title. */
  kind: string;
  title: string;
  members: string[] | null;
  unread: number;
  mentionsYou: number;
  lastAt: Date | null;
  lastLine: { who: string; member: string | null; human: boolean; text: string; guest?: true } | null;
};

const KIND_ICON: Record<string, LucideIcon> = { team: Users, free: Hash, project: ListChecks, contact: Contact, pair: MessagesSquare };

/**
 * The rooms as tiles, the way the Office shows the team: per room its kind, who is in it, the last line with who
 * wrote it, and below the one thing to know (it names you, what is new, else when it last spoke). A click opens the
 * room's desk. It reads what the page counted and adds nothing.
 */
export function RoomTiles({ rooms, t, when, nameOf, toneOf, coShort }: {
  rooms: RoomTile[]; t: Dict["rooms"]; when: (d: Date) => string; /** The co-founder's letters, as on its Office tile. */ coShort: string;
  nameOf: (key: string) => string; toneOf: (key: string) => string;
}) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {rooms.map((o) => {
        const Icon = KIND_ICON[o.on] ?? Hash;
        const shown = o.members?.slice(0, 5) ?? [];
        const by = o.lastLine ? (o.lastLine.human ? t.you : o.lastLine.member ? nameOf(o.lastLine.member) : o.lastLine.who) + (o.lastLine.guest ? ` (${t.guest})` : "") : null;
        const foot =
          o.mentionsYou > 0 ? { text: t.namesYou(o.mentionsYou), tone: "text-accent" }
          : o.unread > 0 ? { text: t.unread(o.unread), tone: "text-accent" }
          : { text: o.lastAt ? t.since(when(o.lastAt)) : t.quiet, tone: "text-mute" };
        return (
          <li key={o.id}>
            <Link href={o.href} className={`flex h-full flex-col gap-3 rounded-xl border bg-panel p-4 hover:border-mute ${o.unread > 0 ? "border-accent/50" : "border-line"}`}>
              <span className="flex items-center gap-3">
                <span title={o.kind} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-bg text-mute">
                  <Icon size={18} aria-hidden /><span className="sr-only">{o.kind}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{o.title}</span>
                  {o.members ? (
                    <span className="mt-1 flex items-center gap-1" title={o.members.map(nameOf).join(", ")}>
                      {shown.map((k) => (
                        <span key={k} aria-hidden className={`flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-semibold text-bg ${k === "cofounder" ? "bg-ink" : toneOf(k)}`}>
                          {k === "cofounder" ? coShort : initials(nameOf(k))}
                        </span>
                      ))}
                      {o.members.length > shown.length && <span className="text-xs text-mute">+{o.members.length - shown.length}</span>}
                      <span className="sr-only">{o.members.map(nameOf).join(", ")}</span>
                    </span>
                  ) : (
                    <span className="block truncate text-xs text-mute">{t.everyone}</span>
                  )}
                </span>
              </span>
              <span className="text-sm">
                {o.lastLine ? (
                  <span className="line-clamp-2 break-words"><span className="text-mute">{t.lastBy(by!)}</span> {o.lastLine.text}</span>
                ) : (
                  <span className="block text-mute">{t.noLines}</span>
                )}
              </span>
              <span className="mt-auto flex items-center gap-2 border-t border-line pt-2.5 text-xs">
                <span className={`min-w-0 flex-1 truncate ${foot.tone}`}>{foot.text}</span>
                <ChevronRight size={13} className="shrink-0 text-mute" aria-hidden />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
