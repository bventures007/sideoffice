"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { NAV_ALL } from "./nav-all";

/** Kept for a year on this device, like the sidebar's own choices. */
function remember(all: boolean) {
  document.cookie = `${NAV_ALL}=${all ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
}

/** Daily pages only, or everything: kept in a cookie on this device like the sidebar's width, and the page is rendered again. */
export function NavAllSwitch({ current, labels }: { current: boolean; labels: { on: string; off: string } }) {
  const [all, set] = useState(current);
  const router = useRouter();
  const choose = (v: boolean) => {
    set(v);
    remember(v);
    router.refresh();
  };
  return (
    <div role="group" className="inline-flex rounded-lg border border-line bg-panel p-1">
      {([false, true] as const).map((v) => (
        <button
          key={String(v)}
          type="button"
          aria-pressed={v === all}
          onClick={() => choose(v)}
          className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${v === all ? "bg-bg text-ink" : "text-mute hover:text-ink"}`}
        >
          {v ? labels.on : labels.off}
        </button>
      ))}
    </div>
  );
}
