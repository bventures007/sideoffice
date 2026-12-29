"use client";

import { Compass } from "lucide-react";

/**
 * Opens the advisor beside the page as a coach (the journey coach unless `growth` or `purpose` says another), which begins with its first question. `start` is what the
 * founder says first (the story, how the business grows, or one stage to challenge); without it, the story.
 */
export function CoachButton({ label, quiet = false, small = false, start, growth = false, purpose }: { label: string; /** As a link in a line of other ways. */ quiet?: boolean; /** As a small button beside others of its size. */ small?: boolean; start?: string; /** The growth coach on a told journey, rather than telling the story. */ growth?: boolean; /** Another coach than the journey's: the team coach or the plan coach. */ purpose?: "team" | "plan" }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("advisor:coach", { detail: { text: start, purpose: purpose ?? (growth ? "growth" : undefined) } }))} className={quiet ? "inline-flex cursor-pointer items-center gap-1 underline underline-offset-4 hover:text-ink" : small ? "btn inline-flex items-center gap-1.5 px-2.5 py-1 text-xs" : "btn-primary inline-flex items-center gap-1.5"}>
      <Compass size={small ? 13 : 15} aria-hidden />{label}
    </button>
  );
}
