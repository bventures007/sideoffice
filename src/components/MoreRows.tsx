"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

/**
 * A list that shows its first rows and, below them, an arrow that opens the others and closes them again.
 * The rows are rendered on the server; the texts come as plain strings.
 */
export function MoreRows({ first, rest, more, less }: { first: ReactNode; rest: ReactNode; more: string; less: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ul className="flex flex-col gap-2.5">{first}</ul>
      {open && <ul className="mt-2.5 flex flex-col gap-2.5">{rest}</ul>}
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-2 flex items-center gap-1 text-xs text-mute hover:text-ink">
        {open ? <ChevronUp size={13} aria-hidden /> : <ChevronDown size={13} aria-hidden />}
        {open ? less : more}
      </button>
    </>
  );
}
