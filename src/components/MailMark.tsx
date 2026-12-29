import { Mail, MailCheck, Newspaper, Reply, Send } from "lucide-react";

/** Where one mail stands, as one icon: an envelope for what came in, a paper plane for what went out.
 *  Colour says only one thing: orange (warn) waits for an answer, green (ok) is settled, grey is nothing to do. */
export type MailState = "waiting" | "answered" | "sent" | "replied" | "bulk";

export function mailState(m: { direction: string; bulk?: boolean; answered?: boolean; replied?: boolean }): MailState {
  if (m.bulk) return "bulk";
  if (m.direction === "out") return m.replied ? "replied" : "sent";
  return m.answered ? "answered" : "waiting";
}

const LOOK: Record<MailState, { icon: typeof Mail; tone: string }> = {
  waiting: { icon: Mail, tone: "border-warn bg-warn/10 text-warn" },
  answered: { icon: Reply, tone: "border-line text-ok" },
  sent: { icon: Send, tone: "border-line text-mute" },
  replied: { icon: MailCheck, tone: "border-line text-ok" },
  bulk: { icon: Newspaper, tone: "border-line text-mute" },
};

/** The round mark in front of a mail. `label` is what a screen reader and the tooltip say. */
export function MailMark({ state, label, small }: { state: MailState; label: string; small?: boolean }) {
  const { icon: Icon, tone } = LOOK[state];
  return (
    <span title={label} className={`mt-0.5 flex shrink-0 items-center justify-center rounded-full border ${small ? "size-6" : "size-7"} ${tone}`}>
      <Icon size={small ? 13 : 15} aria-label={label} />
    </span>
  );
}
