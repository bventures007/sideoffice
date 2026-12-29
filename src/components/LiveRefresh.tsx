"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Keeps the page current while agents work: re-reads the server data every few seconds when the tab is visible. */
export function LiveRefresh({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => {
      // Not while someone is typing or a dialog is open: a refresh must never get in the way. A section opened
      // only to be watched (`data-live`, the settling-in steps on the desk) holds nothing back.
      const el = document.activeElement;
      const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
      if (!document.hidden && !typing && !document.querySelector("dialog[open], details[open]:not([data-live]), form[aria-busy=true]")) router.refresh();
    };
    const timer = setInterval(tick, seconds * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router, seconds]);
  return null;
}
