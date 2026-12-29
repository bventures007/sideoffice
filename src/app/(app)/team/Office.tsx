import Link from "next/link";
import { ChevronRight, Mail } from "lucide-react";
import { type Office as OfficeData, type OfficeMember } from "@/core/ops";
import type { Dict } from "@/i18n";

/** A member's initials: the first letters of its last two words ("Customer care" → CC). */
export const initials = (name: string) => name.trim().split(/\s+/).slice(-2).map((w) => w.slice(0, 1).toUpperCase()).join("");

/** A member's square with its colour from the timetable and the dot that says whether its AI is there. */
export function MemberAvatar({ name, tone, dot, size = "md", short }: { name: string; tone: string; dot?: string; size?: "md" | "lg"; /** Letters to show instead of the name's initials. */ short?: string }) {
  const box = size === "lg" ? "h-12 w-12 rounded-2xl text-base" : "h-10 w-10 rounded-xl text-sm";
  return (
    <span aria-hidden className={`relative flex shrink-0 items-center justify-center font-semibold text-bg ${box} ${tone}`}>
      {short ?? initials(name)}
      {dot && <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-bg ${dot}`} />}
    </span>
  );
}

type Tile = Omit<OfficeMember, "key" | "name" | "description" | "way" | "reportsTo">;

/**
 * The team at work: first the founder's own desk, then the co-founder, then one tile per member: what it does now
 * (a run, a task it said it works on, else what it worked on last, marked as such) and the one thing to know next,
 * in this order: a question to the human, runs without a report, tasks past their day, what it waits on, its next entry.
 * Red is only a day somebody gave and that was missed; a default day or a day to follow up that went by is quiet.
 * A click opens the member's page (the founder's opens the desk). It reads what `teamOffice` counted and adds nothing.
 */
export function Office({ office, t, when, day, toneOf, whoOf, cofounder }: {
  office: OfficeData; t: Dict["team"]; when: (d: Date) => string; /** A day (YYYY-MM-DD) in words. */ day: (d: string) => string;
  toneOf: (key: string) => string; whoOf: (key: string) => { label: string; tone: string };
  /** The co-founder's name and how it is reached, as the desk says it. */
  cofounder: { name: string; label: string; tone: string };
}) {
  const x = t.office;
  const members = office.members;
  const nameOf = (key: string) => members.find((m) => m.key === key)?.name ?? key;
  const you = office.you;

  const tile = (key: string, name: string, who: { label: string; tone: string }, tone: string, m: Tile, short?: string) => {
    const lead = Boolean(short);
    const foot =
      m.needsYou > 0 ? { text: m.needsYou === 1 && m.firstNeed ? x.asks(m.firstNeed) : x.asksMore(m.needsYou), tone: "text-accent" }
      : m.missed > 0 ? { text: x.missed(m.missed), tone: "text-warn" }
      : m.overdue.since ? { text: m.lying.count > 0 ? x.overdueAndLying(m.overdue.count, day(m.overdue.since), m.lying.count) : x.overdue(m.overdue.count, day(m.overdue.since)), tone: "text-danger" }
      : m.lying.since ? { text: x.lying(m.lying.count, day(m.lying.since)), tone: "text-mute" }
      : m.waitsOn ? { text: m.waitsOn.kind === "member" ? x.waitsOnMember(nameOf(m.waitsOn.member), m.waitsOn.title) : x.waitsOutside(m.waitsOn.title), tone: "text-mute" }
      : m.next ? { text: x.next(m.next.title, when(m.next.dueAt)), tone: "text-mute" }
      : null;
    return (
      <li key={key}>
        <Link href={`/workplace?m=${encodeURIComponent(key)}`} className={`flex h-full flex-col gap-3 rounded-xl border bg-panel p-4 hover:border-mute ${m.needsYou > 0 ? "border-accent/50" : lead ? "border-mute/60" : "border-line"}`}>
          <span className="flex items-center gap-3">
            <MemberAvatar name={name} tone={tone} dot={who.tone} short={short} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{name}</span>
              <span className="block truncate text-xs text-mute">{who.label}</span>
            </span>
            {m.mail.count > 0 && (
              <span title={x.mailTitle(m.mail.count, m.mail.late)} className={`flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs ${m.mail.late > 0 ? "border-warn/60 text-warn" : "border-line text-mute"}`}>
                <Mail size={12} aria-hidden />{m.mail.count}
              </span>
            )}
          </span>
          <span className="text-sm">
            {m.doing ? (
              <>
                <span className="block truncate"><span className={m.doing.kind === "task" ? "text-mute" : "text-accent"}>{m.doing.kind === "run" ? x.run : m.doing.kind === "working" ? x.workingOn : x.last}:</span> {m.doing.title}</span>
                <span className="block truncate text-xs text-mute">{m.doing.kind !== "run" && m.doing.next ? m.doing.next : x.sinceShort(when(m.doing.since))}</span>
              </>
            ) : (
              <>
                <span className="block text-mute">{x.idle}</span>
                <span className="block text-xs text-mute">{x.tasks(m.openTasks)}</span>
              </>
            )}
          </span>
          <span className="mt-auto flex items-center gap-2 border-t border-line pt-2.5 text-xs">
            <span title={foot?.text} className={`min-w-0 flex-1 truncate ${foot?.tone ?? "text-mute"}`}>{foot?.text ?? (m.doing ? x.tasks(m.openTasks) : x.toDesk)}</span>
            <ChevronRight size={13} className="shrink-0 text-mute" aria-hidden />
          </span>
        </Link>
      </li>
    );
  };

  return (
    <section className="flex flex-col gap-3">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <li>
          <Link href={you.needsYou > 0 ? "/desk?v=need" : "/desk"} className={`flex h-full flex-col gap-3 rounded-xl border bg-panel p-4 hover:border-mute ${you.needsYou > 0 ? "border-accent/50" : "border-mute/60"}`}>
            <span className="flex items-center gap-3">
              <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-sm font-semibold text-on-accent">{x.you.short}</span>
              <span className="min-w-0">
                <span className="block truncate font-medium">{x.you.name}</span>
                <span className="block truncate text-xs text-mute">{x.you.desk}</span>
              </span>
            </span>
            <span className="text-sm">
              {you.needsYou > 0 ? (
                <>
                  <span className="block truncate text-accent">{x.you.needs(you.needsYou)}</span>
                  <span className="block truncate text-xs text-mute">{you.firstNeed}</span>
                </>
              ) : (
                <>
                  <span className="block text-mute">{x.you.nothing}</span>
                  <span className="block text-xs text-mute">{x.you.gave(you.gave)}</span>
                </>
              )}
            </span>
            <span className="mt-auto flex items-center gap-2 border-t border-line pt-2.5 text-xs">
              <span className="min-w-0 flex-1 truncate text-mute">{you.carry > 0 ? x.you.carry(you.carry) : x.you.gaveDone(you.gave, you.gaveDone)}</span>
              <ChevronRight size={13} className="shrink-0 text-mute" aria-hidden />
            </span>
          </Link>
        </li>
        {tile(office.cofounder.key, cofounder.name, cofounder, "bg-ink", office.cofounder, x.cofounderShort)}
        {members.map((m) => tile(m.key, m.name, whoOf(m.key), toneOf(m.key), m))}
      </ul>
    </section>
  );
}
