import type { ReactNode } from "react";
import Link from "next/link";
import type { changeHistory } from "@/core/ops";
import type { Dict } from "@/i18n/en";
import { diffParts, lineDiff } from "@/lib/text-diff";

type History = Awaited<ReturnType<typeof changeHistory>>;

/**
 * The history of one thing, read off the journal (`changeHistory`): a timeline, newest first, each change with who,
 * when, as which team member and why, and what each field was and became. Long texts (`texts`) are shown as a line
 * diff behind a click, short values in one line. Built for any kind of thing: a page passes the labels of its fields
 * and how a value is shown.
 */
export function ChangeLog({
  history,
  t,
  labels,
  texts = [],
  show = (_field, v) => (v == null || v === "" ? t.none : Array.isArray(v) ? v.join(", ") || t.none : typeof v === "object" ? JSON.stringify(v) : String(v)),
  when,
  actor,
  member = (key) => key,
  moreHref,
}: {
  history: History;
  t: Dict["changeLog"];
  /** The name of each field for a human; a field without one is not shown. */
  labels: Record<string, string>;
  /** Fields holding long text, shown as a line diff. */
  texts?: string[];
  show?: (field: string, value: unknown) => ReactNode;
  when: (d: Date) => string;
  actor: (a: string) => string;
  member?: (key: string) => string;
  /** Where older changes are read on, when there are more than this page. */
  moreHref?: string;
}) {
  const shown = history.changes.map((c) => ({ ...c, changes: c.changes.filter((ch) => labels[ch.field]) }));
  return (
    <section>
      <h2 className="text-sm font-medium">{t.title}</h2>
      <p className="mt-1 text-sm text-mute">{t.hint}</p>
      {shown.length === 0 ? (
        <p className="mt-4 text-sm text-mute">{t.empty}</p>
      ) : (
        <ol className="mt-4 border-l border-line text-sm">
          {shown.map((c) => (
            <li key={c.id} className="relative pb-6 pl-4">
              <span className={`absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full ${c.created ? "bg-accent" : c.changes.length ? "bg-ink" : "bg-mute"}`} />
              <p>{c.created ? t.created : c.changes.length ? t.changed(c.changes.map((ch) => labels[ch.field]).join(", ")) : c.summary}</p>
              <p className="text-xs text-mute">
                {[when(c.at), actor(c.actor), c.by ? t.asMember(member(c.by)) : null, c.because ? t.afterApproval : null].filter(Boolean).join(" · ")}
              </p>
              {c.reason && <p className="mt-1 break-words text-xs italic">{c.reason}</p>}
              {c.changes.length > 0 && (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {c.changes.map((ch) =>
                    texts.includes(ch.field) ? (
                      <li key={ch.field}>
                        <TextChange label={labels[ch.field]} before={ch.before} after={ch.after} t={t} />
                      </li>
                    ) : (
                      <li key={ch.field} className="break-words">
                        <span className="text-mute">{labels[ch.field]}:</span> {show(ch.field, ch.after)}
                        {!c.created && <span className="text-mute"> ({t.was} {show(ch.field, ch.before)})</span>}
                      </li>
                    ),
                  )}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
      {history.more && moreHref && (
        <Link href={moreHref} className="text-xs text-mute underline underline-offset-4 hover:text-ink">{t.more}</Link>
      )}
    </section>
  );
}

/** A long text: when it came, the text itself; when it changed, the changed lines with a little around them. */
function TextChange({ label, before, after, t }: { label: string; before: unknown; after: unknown; t: Dict["changeLog"] }) {
  const now = typeof after === "string" ? after : "";
  if (before === undefined) {
    return (
      <details>
        <summary className="cursor-pointer text-mute hover:text-ink">{label}: {t.fullText}</summary>
        <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-panel p-3 font-mono text-mute">{now}</pre>
      </details>
    );
  }
  const lines = lineDiff(typeof before === "string" ? before : "", now);
  const added = lines.filter((l) => l.op === "add").length;
  const removed = lines.filter((l) => l.op === "del").length;
  return (
    <details>
      <summary className="cursor-pointer text-mute hover:text-ink">{label}: {t.lines(added, removed)}</summary>
      <div className="mt-2 max-h-96 overflow-auto rounded-lg bg-panel py-2 font-mono">
        {diffParts(lines).map((part, i) =>
          "skip" in part ? (
            <p key={i} className="px-3 py-1 text-mute">⋯ {t.unchanged(part.skip)}</p>
          ) : (
            part.lines.map((l, j) => (
              <p key={`${i}-${j}`} className={`whitespace-pre-wrap break-words px-3 ${l.op === "add" ? "bg-ok/10 text-ok" : l.op === "del" ? "bg-danger/10 text-danger" : "text-mute"}`}>
                <span aria-hidden className="mr-2 select-none">{l.op === "add" ? "+" : l.op === "del" ? "−" : " "}</span>
                {l.text || " "}
              </p>
            ))
          ),
        )}
      </div>
    </details>
  );
}
