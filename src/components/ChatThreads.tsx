import { Fragment } from "react";
import Link from "next/link";
import type { ChatThread } from "@/core/ops";
import type { Dict } from "@/i18n";
import { ScrollEnd } from "@/components/ScrollEnd";

/**
 * The founder's conversations with an AI in that AI's own app, as filed with work_chat (`chatThreads`), as one
 * conversation the way that app shows it: every exchange in the order it was said, by day, the founder's words on the
 * right, the answers on the left, what came of a conversation under its last answer. It opens at the bottom, at what
 * was said last (`ScrollEnd`, like `DeskFeed`). Shown on each member's desk (the co-founder's too) under the chip
 * "Chats". It reads nothing itself.
 */
export function ChatStream({ threads, t: c, day, time, fill }: {
  threads: ChatThread[]; t: Dict["desk"]["chats"];
  day: (at: Date) => { key: string; label: string }; time: (at: Date) => string;
  /** Grow into the height its desk leaves instead of a fixed one. */ fill?: boolean;
}) {
  if (threads.length === 0) return <p className="px-4 py-6 text-sm text-mute">{c.empty}</p>;
  type Turn = { id: string; at: Date; human: string; reply: string | null; who: string; app: string; made: ChatThread["made"] };
  const turns: Turn[] = threads.flatMap((th) => th.turns.map((tn, n) => ({
    id: `${th.key}:${n}`, at: tn.at, human: tn.human, reply: tn.reply, who: th.memberName ?? th.bot ?? c.cofounder, app: th.app,
    // What came of a conversation stands under its last answer.
    made: n === th.turns.length - 1 ? th.made : [],
  })));
  // Oldest first, so the newest stands at the bottom where the column opens.
  const days: { key: string; label: string; turns: Turn[] }[] = [];
  for (const tn of turns.sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const d = day(tn.at);
    const last = days.at(-1);
    if (last?.key === d.key) last.turns.push(tn);
    else days.push({ ...d, turns: [tn] });
  }
  return (
    <ScrollEnd at={turns.length} className={`flex max-h-[38rem] min-h-[20rem] flex-col overflow-y-auto px-4 pb-3 text-sm${fill ? " lg:max-h-none lg:min-h-0 lg:flex-1" : ""}`}>
      {days.map((d) => (
        <div key={d.key} className="flex flex-col gap-2">
          <div className="sticky top-0 z-10 bg-panel py-2 text-center text-[11px] font-medium uppercase tracking-wider text-mute">{d.label}</div>
          {d.turns.map((tn) => (
            <Fragment key={tn.id}>
              <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-mine px-3 py-2 text-on-mine">
                <p className="whitespace-pre-wrap break-words">{tn.human}</p>
                <p className="mt-1 text-right text-[11px] opacity-70">{c.you} · <span className="tabular-nums">{time(tn.at)}</span></p>
              </div>
              <div className="mr-auto max-w-[85%] rounded-2xl rounded-bl-md border border-line px-3 py-2">
                {tn.reply ? <p className="whitespace-pre-wrap break-words">{tn.reply}</p> : <p className="text-mute">{c.noAnswer}</p>}
                <p className="mt-1 text-[11px] text-mute">{tn.who} · {c.inApp(tn.app)}</p>
                {tn.made.length > 0 && (
                  <p className="mt-1.5 border-t border-line pt-1.5 text-xs text-mute">
                    {c.made}:{" "}
                    {tn.made.map((m, n) => (
                      <Fragment key={n}>{n > 0 && " · "}<Link href={m.href} className="text-ink underline underline-offset-4">{c.madeKind[m.kind] ?? m.kind}{m.label ? `: ${m.label}` : ""}</Link></Fragment>
                    ))}
                  </p>
                )}
              </div>
            </Fragment>
          ))}
        </div>
      ))}
    </ScrollEnd>
  );
}
