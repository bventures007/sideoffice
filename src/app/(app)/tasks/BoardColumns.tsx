"use client";

import { useState } from "react";

export type BoardColumn = { key: string; title: string; count: number; dot: string; body: React.ReactNode };

/** The board's columns side by side; on a phone one at a time, chosen with the tabs above (`first` is open to begin with). */
export function BoardColumns({ columns, first, label }: { columns: BoardColumn[]; first: string; label: string }) {
  const [shown, show] = useState(first);
  return (
    <div>
      <div role="group" aria-label={label} className="-mx-6 mb-4 flex gap-1.5 overflow-x-auto px-6 md:hidden">
        {columns.map((c) => (
          <button key={c.key} type="button" aria-pressed={c.key === shown} onClick={() => show(c.key)}
            className={`flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm ${c.key === shown ? "border-ink bg-panel font-medium text-ink" : "border-line text-mute"}`}>
            <span aria-hidden className={`h-2 w-2 rounded-full ${c.dot}`} />{c.title}<span className="tabular-nums text-mute">{c.count}</span>
          </button>
        ))}
      </div>
      <div className="grid items-start gap-4 md:auto-cols-[minmax(13.5rem,1fr)] md:grid-flow-col md:overflow-x-auto md:pb-4">
        {columns.map((c) => (
          <section key={c.key} aria-label={c.title} className={`min-w-0 ${c.key === shown ? "" : "max-md:hidden"}`}>
            <h2 className="flex items-center gap-2 px-0.5 pb-2.5 text-sm font-semibold max-md:sr-only">
              <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${c.dot}`} />
              <span className="min-w-0 flex-1 truncate">{c.title}</span>
              <span className="font-normal tabular-nums text-mute">{c.count}</span>
            </h2>
            {c.body}
          </section>
        ))}
      </div>
    </div>
  );
}
