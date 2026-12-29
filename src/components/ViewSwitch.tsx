"use client";

import { useRouter } from "next/navigation";

/** Kept for a year on this device, like the sidebar's own choices. */
function remember(cookie: string, view: string) {
  document.cookie = `${cookie}=${view}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * The choice between the views of one page (a board or a list, an organigram or tiles): kept in a cookie on this device
 * for a year, and the page is read again. It stands on the right of the page's `Toolbar`, never beside the title (rule 16).
 * `href` on an option is where that view lives when the address has to change with it.
 */
export function ViewSwitch({ cookie, current, label, options }: { cookie: string; current: string; label: string; options: { key: string; label: string; href?: string }[] }) {
  const router = useRouter();
  const choose = (o: { key: string; href?: string }) => {
    remember(cookie, o.key);
    if (o.href) router.push(o.href, { scroll: false });
    // The address may stay the same; the page is read again with the new choice either way.
    router.refresh();
  };
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-line bg-panel p-1">
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={o.key === current} onClick={() => choose(o)} className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${o.key === current ? "bg-ink text-bg" : "text-mute hover:text-ink"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
