import { ChevronRight } from "lucide-react";
import Link from "next/link";

/**
 * The one pattern for overviews (rules, skills, knowledge, team, KPIs, …), so a page learned once is every
 * page: a sentence on how things stand, groups of rows built alike, and a row that opens in two steps: first
 * what a founder needs, then, closed, "for experts".
 */

/** How things stand, in one sentence, right under the page's header: a line, not a box. When it says something needs doing, it is marked. */
export function Status({ children, alert = false }: { children: React.ReactNode; alert?: boolean }) {
  return (
    <p className={`flex items-baseline gap-2 text-sm ${alert ? "text-ink" : "text-mute"}`}>
      {alert && <span className="h-1.5 w-1.5 shrink-0 -translate-y-px rounded-full bg-accent" aria-hidden />}
      <span>{children}</span>
    </p>
  );
}

/** Rows that belong together, under a heading that stands above them: the heading is bold, the rows below are in regular weight. */
export function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section>
      {title && <h2 className="mb-2 text-base font-semibold">{title}</h2>}
      <ul className="divide-y divide-line border-y border-line">{children}</ul>
    </section>
  );
}

const TAG = {
  /** What happens or holds by itself, or what the row is mainly about: a chip, its icon in the accent colour. */
  strong: "rounded-full border border-line bg-panel py-0.5 text-ink [&>svg]:text-accent",
  /** Something that waits for something else: a dashed chip. */
  soft: "rounded-full border border-dashed border-line py-0.5 text-mute",
  /** The ordinary case: a muted word, no chip. */
  quiet: "text-mute",
  /** Wants a look from the human. */
  attention: "rounded-full border border-accent/50 py-0.5 text-accent",
  warn: "rounded-full border border-warn/50 py-0.5 text-warn",
  danger: "rounded-full border border-danger/50 py-0.5 font-medium text-danger",
} as const;

/**
 * The one fact on the right of a row, in the same shape on every overview: the more it deserves a look, the
 * more it stands out (`tone`). An icon may go first; `title` carries the full wording where the tag is short.
 */
export function Tag({ tone = "quiet", icon, title, hideOnPhone = false, children }: { tone?: keyof typeof TAG; icon?: React.ReactNode; title?: string; hideOnPhone?: boolean; children?: React.ReactNode }) {
  return (
    <span title={title} className={`inline-flex max-w-64 items-center gap-1.5 px-2 text-xs tabular-nums [&>svg]:shrink-0 ${TAG[tone]} ${hideOnPhone ? "max-sm:hidden" : ""}`}>
      {icon}
      {children != null && <span className="truncate">{children}</span>}
    </span>
  );
}

/**
 * One thing in a list, on one line: its name in plain words, the sentence after it, and on the right the one
 * fact that matters most (best as a `Tag`). A click opens it: in place, or, with `href`, on a page of its own
 * (for what is read rather than configured, like a document).
 */
export function Row({ title, sub, right, open = false, href, children }: { title: string; sub?: React.ReactNode; right?: React.ReactNode; open?: boolean; href?: string; children?: React.ReactNode }) {
  const line = "flex items-center gap-2 py-2 text-sm hover:bg-panel/60";
  const rest = right && <span className="flex shrink-0 items-center gap-2 text-right">{right}</span>;
  if (href) {
    return (
      <li>
        <Link href={href} className={line}>
          <ChevronRight size={13} className="shrink-0 text-mute" aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            <span>{title}</span>
            {sub && <span className="text-mute"> · {sub}</span>}
          </span>
          {rest}
        </Link>
      </li>
    );
  }
  return (
    <li>
      <details className="group" open={open}>
        <summary className={`${line} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          <ChevronRight size={13} className="shrink-0 text-mute transition-transform group-open:rotate-90" aria-hidden />
          <span className="min-w-0 flex-1 truncate group-open:whitespace-normal">
            <span>{title}</span>
            {sub && <span className="text-mute group-open:hidden"> · {sub}</span>}
          </span>
          {rest}
        </summary>
        <div className="max-w-3xl pb-4 pl-[21px] text-sm">{children}</div>
      </details>
    </li>
  );
}

/** The second step of an opened row: what only someone who wants the exact picture needs. Always last, always closed. */
export function Expert({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="mt-4 border-t border-line pt-3">
      <summary className="cursor-pointer text-xs text-mute hover:text-ink">{label}</summary>
      <div className="mt-3 text-sm">{children}</div>
    </details>
  );
}

/** A fact inside an opened row: a small label and what it is. */
export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-mute">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}
