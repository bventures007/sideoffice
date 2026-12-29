"use client";

import { useLinkStatus } from "next/link";

/**
 * The desk's tab just clicked, while the page is read again: its underline at once, pulsing, so the click is seen
 * before the server answers. Always there and only faded in, so nothing moves.
 */
export function TabPending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={`pointer-events-none absolute inset-x-0 -bottom-[2px] h-0.5 bg-accent transition-opacity ${pending ? "animate-pulse opacity-100" : "opacity-0"}`} />;
}
