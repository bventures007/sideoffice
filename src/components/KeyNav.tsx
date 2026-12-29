"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * The arrow keys move to the previous or next item of a row, as the arrows on the page do. Not while someone types
 * in a field, and not with a modifier key held, so the browser's own shortcuts stay as they are.
 */
export function KeyNav({ prev, next }: { prev?: string | null; next?: string | null }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.closest("dialog[open]"))) return;
      const to = e.key === "ArrowLeft" ? prev : e.key === "ArrowRight" ? next : null;
      if (!to) return;
      e.preventDefault();
      router.push(to, { scroll: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prev, next, router]);
  return null;
}
