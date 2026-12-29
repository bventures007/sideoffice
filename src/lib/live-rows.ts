import type { TickerRow } from "@/components/LiveTicker";
import { CAL_TONES } from "@/components/calendar-tones";
import { format } from "@/components/ui";
import type { journalLive } from "@/core/ops";
import type { Dict } from "@/i18n";
import { intlLocale, type Locale } from "@/i18n/locales";

/** Where a line of the ticker leads: the whole story of what it is about in the journal. */
export const liveRefHref = (r: { kind: string; key: string }) => `/journal?ref=${encodeURIComponent(`${r.kind}:${r.key}`)}`;

/** An agent's place among the colours, from its name: the same on every page and in every reading (the ticker, the pulse's lanes). */
export function toneIndex(actor: string) {
  let h = 0;
  for (const ch of actor) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % CAL_TONES.length;
}
/** An agent's colour in the ticker, as a class. */
const toneOf = (actor: string) => CAL_TONES[toneIndex(actor)];

/**
 * The live ticker's lines as the reader sees them (`LiveTicker`, on the desk's Pulse and in Journal › Live): every
 * sentence the journal's own, who acted with a colour that stays theirs, what comes in volume as one counting line.
 */
export function liveRows(rows: Awaited<ReturnType<typeof journalLive>>, locale: Locale, t: Dict, timeZone: string): TickerRow[] {
  const f = format(locale, t);
  const time = new Intl.DateTimeFormat(intlLocale(locale), { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone });
  const day = new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "2-digit", timeZone });
  const hm = new Intl.DateTimeFormat(intlLocale(locale), { hour: "2-digit", minute: "2-digit", timeZone });
  const today = day.format(new Date());
  const when = (d: Date) => (day.format(d) === today ? time.format(d) : `${day.format(d)} ${time.format(d).slice(0, 5)}`);
  const x = t.journal;
  return rows.map((r) => {
    if (r.kind === "event") {
      const about = r.refs.find((k) => k.kind !== "raw" && k.kind !== "source") ?? r.refs[0];
      return { id: r.id, time: when(r.at), text: r.summary, who: f.actor(r.actor), tone: r.actor.startsWith("agent:") ? toneOf(r.actor) : "bg-mute", reason: r.reason ?? undefined, href: about ? liveRefHref(about) : undefined };
    }
    // The technical name, as the journal holds it: an interpretation for the reader can come later, on top.
    const what = r.contract ?? "";
    const text = r.type === "source.received" ? x.liveReceived(r.count, r.source ?? "")
      : r.type === "source.unchanged" ? x.liveUnchanged(r.count, what)
      : r.type === "kpi.recorded" ? x.liveFigures(r.count)
      : r.type === "raw.processed" ? x.liveProcessed(r.count)
      : x.liveSaved(r.count, what);
    const span = r.count > 1 && hm.format(r.from) !== hm.format(r.to) ? `${hm.format(r.from)}–${hm.format(r.to)}` : when(r.to);
    return { id: r.id, since: r.since, time: span, text, count: true, href: r.type === "source.received" && r.source ? `/journal?view=sources&source=${encodeURIComponent(r.source)}` : undefined };
  });
}
