"use client";

import Link from "next/link";

const bare = (path: string) => path.replace(/\/+$/, "") || "/";

/**
 * The wordmark's link: to the home page, and on the home page itself back to its top. A link to the address one is
 * already on moves nothing in the browser, so on the same page it scrolls up and drops the section from the address.
 */
export function HomeLink({ href, className, label, children }: { href: string; className?: string; label: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={className}
      aria-label={label}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        if (bare(window.location.pathname) !== bare(href)) return;
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        if (window.location.hash) history.replaceState(history.state, "", window.location.pathname + window.location.search);
      }}
    >
      {children}
    </Link>
  );
}
