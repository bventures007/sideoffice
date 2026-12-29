"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A `<details>` menu that behaves like one: it closes when something in it is chosen, on a click outside and on
 * Escape. A plain `<details>` stays open across a client-side navigation, because the page keeps the element.
 */
export function Dropdown({ summary, children, className = "relative" }: { summary: ReactNode; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !el.contains(e.target as Node)) el.removeAttribute("open");
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details
      ref={ref}
      className={className}
      // A link chosen inside closes the menu. A button may open a dialog that lives inside it, so it leaves it open.
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a")) ref.current?.removeAttribute("open");
      }}
    >
      {summary}
      {children}
    </details>
  );
}
