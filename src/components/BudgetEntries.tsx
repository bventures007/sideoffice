"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { budgetEntries } from "@/app/(app)/actions";

/**
 * What stands behind a budget's numbers: the month's entries and the months before. Read when the budget's row is
 * opened and not before, so the page costs one count however many budgets there are.
 */
export function BudgetEntries({ budget, month, t }: { budget: string; month: string; t: { loading: string; entries: string; none: string; history: string } }) {
  const at = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof budgetEntries>> | "loading" | "idle">("idle");
  useEffect(() => {
    const row = at.current?.closest("details.group");
    if (!row) return;
    let asked = false;
    const load = () => {
      if (asked || !(row as HTMLDetailsElement).open) return;
      asked = true;
      setData("loading");
      budgetEntries(budget, month).then(setData, () => setData(null));
    };
    load();
    row.addEventListener("toggle", load);
    return () => row.removeEventListener("toggle", load);
  }, [budget, month]);
  return (
    <div ref={at} className="mt-5 min-h-4">
      {data === "loading" && <p className="text-xs text-mute">{t.loading}</p>}
      {data && data !== "loading" && data !== "idle" && (
        <>
          <h3 className="text-xs text-mute">{t.entries}</h3>
          {data.items.length === 0 ? (
            <p className="mt-2 text-xs text-mute">{t.none}</p>
          ) : (
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {data.items.map((i) => (
                <li key={i.href} className="flex items-baseline gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <Link href={i.href} className="hover:underline hover:underline-offset-4">{i.what}</Link>
                    <span className="block truncate text-xs text-mute">{i.sub}</span>
                  </span>
                  <span className="shrink-0 text-xs text-mute">{i.state}</span>
                  <span className="w-24 shrink-0 text-right tabular-nums">{i.amount}</span>
                </li>
              ))}
            </ul>
          )}
          {data.history.length > 0 && (
            <>
              <h3 className="mt-5 text-xs text-mute">{t.history}</h3>
              <table className="mt-2 w-full text-xs tabular-nums">
                <tbody>
                  {data.history.map((h) => (
                    <tr key={h.month} className="border-t border-line">
                      <td className="py-1.5"><Link href={h.href} className="hover:underline hover:underline-offset-4">{h.label}</Link></td>
                      <td className={`py-1.5 text-right ${h.over ? "text-danger" : ""}`}>{h.counted}</td>
                      <td className="py-1.5 pl-2 text-right text-mute">{h.limit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
    </div>
  );
}
