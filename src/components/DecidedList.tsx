"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { decidedMore, decisionOpen } from "@/app/(app)/actions";
import { FileLinks } from "@/components/FileLinks";

type Page = Awaited<ReturnType<typeof decidedMore>>;
type Row = Page["rows"][number];
type Whole = NonNullable<Awaited<ReturnType<typeof decisionOpen>>>;
export type DecidedTexts = {
  loading: string; more: string; end: string; none: string; outcome: Record<string, string>; withdrawn: string;
  yourAnswer: string; why: string; answers: string; cameOf: string; nothingYet: string; trace: string;
};

const TONE: Record<string, string> = { yes: "text-ok", no: "text-danger", answered: "text-ink", withdrawn: "text-mute" };

/**
 * What the founder decided, for looking back: read when the folded line above it is opened and not before, newest
 * first by day, the older pages loaded while scrolling (a bookmark per page, as far back as the company goes). A row
 * opens with what was asked, the answer and why, and what came of it. Nothing here is answered again.
 */
export function DecidedList({ t }: { t: DecidedTexts }) {
  const at = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const load = useCallback(async (after?: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const page = await decidedMore(after);
      setRows((old) => (after && old ? [...old, ...page.rows] : page.rows));
      setNext(page.nextCursor);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);
  // Asked once, when the folded line is opened.
  useEffect(() => {
    const fold = at.current?.closest("details");
    if (!fold) return;
    let asked = false;
    const open = () => {
      if (asked || !fold.open) return;
      asked = true;
      load();
    };
    open();
    fold.addEventListener("toggle", open);
    return () => fold.removeEventListener("toggle", open);
  }, [load]);
  // The next page comes when the end of the list scrolls into view.
  useEffect(() => {
    const el = end.current;
    if (!el || !next) return;
    const seen = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && load(next), { rootMargin: "200px" });
    seen.observe(el);
    return () => seen.disconnect();
  }, [next, load]);
  return (
    <div ref={at} className="mt-2 flex flex-col gap-1">
      {rows === null && <p className="px-2 text-xs text-mute">{t.loading}</p>}
      {rows?.length === 0 && <p className="px-2 text-xs text-mute">{t.none}</p>}
      {rows?.map((r, n) => (
        <Fragment key={r.id}>
          {(n === 0 || rows[n - 1].day !== r.day) && <p className={`px-2 text-[11px] uppercase tracking-wider text-mute ${n ? "mt-3" : ""}`}>{r.dayLabel}</p>}
          <details className="group rounded-lg">
            <summary className="flex cursor-pointer list-none items-baseline gap-2 px-2 py-1.5 text-mute hover:text-ink [&::-webkit-details-marker]:hidden">
              <ChevronRight size={13} aria-hidden className="mt-0.5 shrink-0 self-start group-open:rotate-90" />
              <span className="min-w-0 flex-1 truncate">{r.title}</span>
              <span className="shrink-0 text-xs"><span className={`font-medium ${TONE[r.outcome] ?? ""}`}>{r.outcomeLabel}</span>{r.kind ? ` · ${r.kind}` : ""} · {r.time}</span>
            </summary>
            <Opened id={r.id} t={t} />
          </details>
        </Fragment>
      ))}
      {rows && rows.length > 0 && (
        <div ref={end} className="px-2 pt-2 text-xs text-mute">
          {next ? <button type="button" onClick={() => load(next)} disabled={busy} className="hover:text-ink">{busy ? t.loading : t.more}</button> : t.end}
        </div>
      )}
    </div>
  );
}

/** One decision, read when its row is opened. */
function Opened({ id, t }: { id: string; t: DecidedTexts }) {
  const at = useRef<HTMLDivElement>(null);
  const [d, setD] = useState<Whole | null | "loading" | "idle">("idle");
  useEffect(() => {
    const row = at.current?.closest("details");
    if (!row) return;
    let asked = false;
    const open = () => {
      if (asked || !row.open) return;
      asked = true;
      setD("loading");
      decisionOpen(id).then(setD, () => setD(null));
    };
    open();
    row.addEventListener("toggle", open);
    return () => row.removeEventListener("toggle", open);
  }, [id]);
  return (
    <div ref={at} className="flex flex-col gap-2 px-7 pb-3 text-sm">
      {d === "loading" && <p className="text-xs text-mute">{t.loading}</p>}
      {d && d !== "loading" && d !== "idle" && (
        <>
          <p className="text-xs text-mute">{d.asked}</p>
          {d.body && <p className="whitespace-pre-line text-mute">{d.body}</p>}
          <FileLinks files={d.files} />
          {d.withdrawn ? (
            <p>{t.withdrawn}{d.response ? ` ${d.response}` : ""}</p>
          ) : (
            <>
              {d.answers.length > 0 && (
                <div>
                  <p className="text-xs text-mute">{t.answers}</p>
                  {d.answers.map((a) => <p key={a.label}><span className="text-mute">{a.label}:</span> {a.value}</p>)}
                </div>
              )}
              {d.response && <div><p className="text-xs text-mute">{t.yourAnswer}</p><p className="whitespace-pre-line">{d.response}</p></div>}
              {d.reason && <div><p className="text-xs text-mute">{t.why}</p><p className="whitespace-pre-line">{d.reason}</p></div>}
              <div>
                <p className="text-xs text-mute">{t.cameOf}</p>
                {d.followUps.length === 0 ? (
                  <p className="text-xs text-mute">{t.nothingYet}</p>
                ) : (
                  <ul className="mt-1 flex flex-col gap-1">
                    {d.followUps.map((e) => (
                      <li key={e.id} className="flex items-baseline gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 self-start rounded-full bg-ok" />
                        <span className="min-w-0 flex-1">{e.summary}</span>
                        <span className="shrink-0 text-xs text-mute">{e.when}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <Link href={`/journal?ref=${encodeURIComponent(`item:${d.id}`)}`} className="text-xs text-mute underline underline-offset-4 hover:text-ink">{t.trace}</Link>
            </>
          )}
        </>
      )}
    </div>
  );
}
