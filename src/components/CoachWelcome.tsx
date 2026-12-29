import { Handshake } from "lucide-react";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { coachWelcomeDone } from "@/app/(app)/actions";
import type { coachWelcome } from "@/core/ops";
import type { Dict } from "@/i18n/en";
import { intlLocale, type Locale } from "@/i18n/locales";

/**
 * "Your coach prepared this" (rule 41): what the founder found when they took the company over, who keeps looking in,
 * and where to change that. Once, until the founder says they saw it.
 */
export function CoachWelcome({ w, t: d, locale, timezone }: { w: NonNullable<Awaited<ReturnType<typeof coachWelcome>>>; t: Dict; locale: Locale; timezone: string }) {
  const x = d.coach.welcome;
  const when = (at: Date) => new Intl.DateTimeFormat(intlLocale(locale), { timeZone: timezone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(at);
  const t = {
    title: x.title(w.coach), lead: x.lead, change: x.change, sparring: x.sparring, seen: x.seen, saved: d.common.saved,
    facts: [w.prepared > 0 ? x.prepared(w.prepared) : null, w.plan ? x.plan : x.noPlan, w.nextSparring ? x.next(w.nextSparring.title, when(w.nextSparring.at)) : null].filter((f): f is string => Boolean(f)),
    keeps: x.keeps(w.areas.map((a) => d.accessScope.areas[a] ?? a).join(", ")),
  };
  const seatId = w.seatId;
  return (
    <section className="shrink-0 rounded-xl border border-accent bg-panel/70 px-4 py-3 text-sm">
      <p className="flex items-center gap-2 font-medium"><Handshake size={15} aria-hidden className="shrink-0 text-accent" />{t.title}</p>
      <p className="mt-1 text-mute">{t.lead}</p>
      {t.facts.length > 0 && <p className="mt-1">{t.facts.join(" · ")}</p>}
      <p className="mt-1 text-xs text-mute">{t.keeps} <Link href="/connect" className="underline underline-offset-4 hover:text-ink">{t.change}</Link></p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
        <Link href="/sparring" className="btn-primary px-3 py-1.5">{t.sparring}</Link>
        <ActionForm action={coachWelcomeDone} success={t.saved}>
          <input type="hidden" name="seat" value={seatId} />
          <button className="btn px-3 py-1.5">{t.seen}</button>
        </ActionForm>
      </div>
    </section>
  );
}
