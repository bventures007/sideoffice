"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ruleTrial } from "@/app/(app)/actions";

/**
 * A rule's trial run, worked out when its row is opened and not before: with many rules the page would
 * otherwise replay thirty days for each of them on every visit.
 */
export function RuleTrial({ ruleKey, loading }: { ruleKey: string; loading: string }) {
  const at = useRef<HTMLParagraphElement>(null);
  const [run, setRun] = useState<Awaited<ReturnType<typeof ruleTrial>> | "loading" | "idle">("idle");
  useEffect(() => {
    const row = at.current?.closest("details.group") ?? at.current?.closest("details");
    if (!row) return;
    let asked = false;
    const load = () => {
      if (asked || !(row as HTMLDetailsElement).open) return;
      asked = true;
      setRun("loading");
      ruleTrial(ruleKey).then(setRun, () => setRun(null));
    };
    load();
    row.addEventListener("toggle", load);
    return () => row.removeEventListener("toggle", load);
  }, [ruleKey]);
  return (
    <p ref={at} className="mt-1.5 min-h-4 text-xs text-mute">
      {run === "loading" ? loading : run && run !== "idle" ? <>{run.text}{run.links.map((l) => <Link key={l.label} href={l.href} className="ml-1.5 inline-block rounded-md border border-line px-1.5 py-0.5 hover:border-mute hover:text-ink">{l.label}</Link>)}</> : null}
    </p>
  );
}
