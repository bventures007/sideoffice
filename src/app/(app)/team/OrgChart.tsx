import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { teamTree, type Office as OfficeData, type TeamNode } from "@/core/ops";
import type { Dict } from "@/i18n";
import { MemberAvatar } from "./Office";

/** Up to so many side by side under one lead; more hang in so many columns of a list each. */
const ACROSS = 4;
type Card = { key: string; href: string; name: string; label?: string; status: { text: string; tone: string }; needs: boolean; tone: string; dot?: string; short?: string };

/**
 * The office as an organigram, read off whom each member reports to (`teamTree`): the founder, the main AI (one card
 * with the member that is the main AI itself, where there is one), then the team below it. A card says one thing, a
 * question to the human first, else what it does now or waits on; the rest stands on the tiles. Members nobody has
 * placed stand apart below. On a small screen the same order is an indented list.
 */
export function OrgChart({ office, t, toneOf, whoOf, cofounder }: {
  office: OfficeData; t: Dict["team"]; toneOf: (key: string) => string; whoOf: (key: string) => { label: string; tone: string };
  cofounder: { name: string; label: string; tone: string };
}) {
  const x = t.office;
  const o = t.org;
  const { members, you } = office;
  const tree = teamTree(members);
  const nameOf = (key: string) => members.find((m) => m.key === key)?.name ?? key;
  const memberOf = (key: string) => members.find((m) => m.key === key)!;
  type Work = Pick<OfficeData["cofounder"], "needsYou" | "firstNeed" | "doing" | "waitsOn">;
  const statusOf = (m: Work) =>
    m.needsYou > 0 ? { text: m.needsYou === 1 && m.firstNeed ? x.asks(m.firstNeed) : x.asksMore(m.needsYou), tone: "font-medium text-accent" }
    : m.doing && m.doing.kind !== "task" ? { text: `${m.doing.kind === "run" ? x.run : x.workingOn}: ${m.doing.title}`, tone: "text-mute" }
    : m.waitsOn ? { text: m.waitsOn.kind === "member" ? x.waitsOnMember(nameOf(m.waitsOn.member), m.waitsOn.title) : x.waitsOutside(m.waitsOn.title), tone: "text-mute" }
    : m.doing ? { text: `${x.last}: ${m.doing.title}`, tone: "text-mute" }
    : { text: x.idle, tone: "text-mute" };

  const youCard: Card = { key: "you", href: you.needsYou > 0 ? "/desk?v=need" : "/desk", name: x.you.name, status: { text: you.needsYou > 0 ? x.you.needs(you.needsYou) : x.you.nothing, tone: "text-mute" }, needs: false, tone: "bg-ink", short: x.you.short };
  const co = office.cofounder;
  const lead = tree.lead ? memberOf(tree.lead) : null;
  // The main AI under a name of its own is one card: what either of them asks, does or waits on.
  const main: Work = lead ? { needsYou: co.needsYou + lead.needsYou, firstNeed: co.firstNeed ?? lead.firstNeed, doing: [lead.doing, co.doing].find((d) => d && d.kind !== "task") ?? lead.doing ?? co.doing, waitsOn: lead.waitsOn ?? co.waitsOn } : co;
  const mainCard: Card = { key: co.key, href: `/workplace?m=${co.key}`, name: lead?.name ?? cofounder.name, label: lead ? `${cofounder.name} · ${cofounder.label}` : cofounder.label, status: statusOf(main), needs: main.needsYou > 0, tone: lead ? toneOf(lead.key) : "bg-ink", dot: cofounder.tone, short: lead ? undefined : x.cofounderShort };
  const cardOf = (key: string): Card => {
    const m = memberOf(key);
    return { key, href: `/workplace?m=${encodeURIComponent(key)}`, name: m.name, status: statusOf(m), needs: m.needsYou > 0, tone: toneOf(key), dot: whoOf(key).tone };
  };

  const words = (c: Card, clamp: string) => (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-medium">{c.name}</span>
      {c.label && <span className="block truncate text-xs text-mute">{c.label}</span>}
      <span title={c.status.text} className={`text-xs ${clamp} ${c.status.tone}`}>{c.status.text}</span>
    </span>
  );
  const card = (c: Card, open = false) => (
    <Link href={c.href} className={`flex min-h-16 items-center gap-3 rounded-xl border bg-panel px-3 py-2 hover:border-mute ${c.needs ? "border-accent" : open ? "border-dashed border-mute/60" : "border-line"}`}>
      <MemberAvatar name={c.name} tone={c.tone} dot={c.dot} short={c.short} />
      {words(c, "line-clamp-2")}
    </Link>
  );
  const drop = <span aria-hidden className="mx-auto block h-6 w-px bg-mute/50" />;

  /** Those under somebody as a list hanging on a line: from the second level down, and in the columns of a wide team. */
  const hanging = (nodes: TeamNode[]) => (
    <ul className="ml-4">
      {nodes.map((n, i) => (
        <li key={n.key} className="relative pl-4 pt-3">
          <span aria-hidden className={`absolute left-0 top-0 w-px bg-mute/50 ${i === nodes.length - 1 ? "h-11" : "h-full"}`} />
          <span aria-hidden className="absolute left-0 top-11 h-px w-4 bg-mute/50" />
          {card(cardOf(n.key))}
          {n.under.length > 0 && hanging(n.under)}
        </li>
      ))}
    </ul>
  );

  /** The first level that branches stands side by side; one alone stands under its lead, and its team branches below it. */
  const branches = (nodes: TeamNode[]): React.ReactNode => {
    if (!nodes.length) return null;
    if (nodes.length === 1) return <>{drop}<div className="mx-auto w-64">{card(cardOf(nodes[0].key))}</div>{branches(nodes[0].under)}</>;
    const wide = nodes.length > ACROSS;
    const per = Math.ceil(nodes.length / ACROSS);
    const columns = wide ? Array.from({ length: Math.ceil(nodes.length / per) }, (_, i) => nodes.slice(i * per, (i + 1) * per)) : nodes.map((n) => [n]);
    return (
      <>
        {drop}
        <div className="grid" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
          {columns.map((column, i) => {
            const first = i === 0, last = i === columns.length - 1;
            // The line across, from the first column's line down to the last one's.
            const across = wide ? (first ? "left-4 right-0" : last ? "left-0 w-4" : "inset-x-0") : first ? "left-1/2 right-0" : last ? "left-0 right-1/2" : "inset-x-0";
            return (
              <div key={column[0].key} className="relative min-w-0">
                <span aria-hidden className={`absolute top-0 h-px bg-mute/50 ${across}`} />
                {wide ? <div className="pr-2">{hanging(column)}</div> : (
                  <div className="px-2">
                    {drop}
                    {card(cardOf(column[0].key))}
                    {column[0].under.length > 0 && hanging(column[0].under)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </>
    );
  };

  /** The same order for a small screen: a list, each level a step further in. */
  const line = (c: Card, under: TeamNode[] = []) => (
    <li key={c.key}>
      <Link href={c.href} className="flex min-h-14 items-center gap-3 py-1.5">
        <MemberAvatar name={c.name} tone={c.tone} dot={c.dot} short={c.short} />
        {words(c, "block truncate")}
        <ChevronRight size={14} className="shrink-0 text-mute" aria-hidden />
      </Link>
      {under.length > 0 && <ul className="ml-3 border-l border-mute/50 pl-3">{under.map((n) => line(cardOf(n.key), n.under))}</ul>}
    </li>
  );

  return (
    <section className="flex flex-col gap-6">
      <div className="hidden lg:block">
        <div className="mx-auto w-64">{card(youCard)}</div>
        {drop}
        <div className="mx-auto w-64">{card(mainCard)}</div>
        {branches(tree.top)}
      </div>
      <ul className="rounded-xl border border-line bg-panel px-3 py-1.5 lg:hidden">
        {line(youCard)}
        {line(mainCard, tree.top)}
      </ul>
      {tree.open.length > 0 && (
        <div className="border-t border-line pt-5">
          <h2 className="text-sm font-medium">{o.open}</h2>
          <p className="mt-1 text-sm text-mute">{o.openHint} <Link href="/team" className="underline underline-offset-4 hover:text-ink">{t.title}</Link></p>
          <ul className="mt-3 grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {tree.open.map((n) => <li key={n.key} className="min-w-0">{card(cardOf(n.key), true)}{n.under.length > 0 && hanging(n.under)}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
