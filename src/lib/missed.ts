import type { PulseMissed } from "@/core/ops";
import type { Dict } from "@/i18n";

/** Why a time of the timetable was missed and what helps, in the founder's words: the same in the pulse and the calendar. */
export function missedText(x: Dict["companyPulse"], m: PulseMissed, ai: string, when: (at: Date) => string) {
  // The sync ran, as the office itself saw; only its report is missing, so nothing else is worth saying.
  if (m.comparedAt) return { why: x.missedWhy.compared(when(m.comparedAt)), fix: null };
  const why = m.why === "no_step" && m.elsewhere ? x.missedWhy.noStep(m.elsewhere)
    : m.elsewhere ? x.missedWhy.elsewhere(m.elsewhere)
    : m.why === "unreported" ? x.missedWhy.unreported(ai)
    : m.why === "here" && m.lastSeen ? x.missedWhy.here(ai, when(m.lastSeen))
    : x.missedWhy.away(ai, m.lastSeen ? when(m.lastSeen) : null);
  return { why, fix: m.fix === "by_hand" ? x.missedFix.by_hand : x.missedFix[m.fix](ai) };
}
