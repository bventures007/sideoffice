import Link from "next/link";
import { ShieldCheck, ShieldAlert } from "lucide-react";

/** One finding of a check: whether it holds and the sentence that says so. */
export type LensFinding = { ok: boolean; text: string };

/**
 * The frame above every app that shows what the flight recorder holds (Mail archive, Records, Incoming): it says
 * that this is a view of the journal, not a program of its own, and offers the check against the journal's seals.
 * The same frame everywhere, so the founder learns it once. It reads nothing itself: the page runs the check and
 * hands over its findings; `children` holds what the page offers when a check fails (rebuilding the state).
 */
export function JournalLens({ texts, what, checkHref, findings, children }: {
  texts: { title: string; check: string; journal: string; checked: string };
  /** One sentence on where this view's data comes from. */
  what: string;
  /** The same page with the check asked for. */
  checkHref: string;
  /** The check's findings, once asked for. */
  findings?: LensFinding[] | null;
  children?: React.ReactNode;
}) {
  const ok = findings?.every((f) => f.ok);
  const Icon = findings && !ok ? ShieldAlert : ShieldCheck;
  return (
    <section aria-label={texts.title} className="mb-6 rounded-xl border border-line bg-panel px-4 py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <Icon size={16} aria-hidden className={`mt-0.5 shrink-0 ${findings && !ok ? "text-danger" : findings ? "text-ok" : "text-mute"}`} />
          <p className="min-w-0"><span className="font-medium">{texts.title}</span> <span className="text-mute">· {what}</span></p>
        </div>
        <span className="flex shrink-0 gap-4 text-xs text-mute">
          <Link href={checkHref} className="underline underline-offset-4 hover:text-ink">{texts.check}</Link>
          <Link href="/journal" className="underline underline-offset-4 hover:text-ink">{texts.journal}</Link>
        </span>
      </div>
      {findings && (
        <div role="status" className="mt-2 flex flex-col gap-1 pl-6 text-xs">
          <span className="text-mute">{texts.checked}</span>
          {findings.map((f) => <span key={f.text} className={f.ok ? "text-ink" : "text-danger"}>{f.ok ? "✓" : "✗"} {f.text}</span>)}
          {children}
        </div>
      )}
    </section>
  );
}
