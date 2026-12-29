"use client";

import { useState } from "react";
import { setTheme } from "@/app/(app)/actions";

export type Theme = "system" | "light" | "dark";

/** Applies the theme in the browser right away and stores the choice on the server for the next page load. */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
  const form = new FormData();
  form.set("theme", theme);
  void setTheme(form);
}

export function ThemeSwitch({ current, labels }: { current: Theme; labels: Record<Theme, string> }) {
  const [theme, set] = useState(current);
  return (
    <div role="group" className="inline-flex rounded-lg border border-line bg-panel p-1">
      {(["system", "light", "dark"] as const).map((v) => (
        <button
          key={v}
          type="button"
          name="theme"
          value={v}
          aria-pressed={v === theme}
          onClick={() => {
            set(v);
            applyTheme(v);
          }}
          className={`cursor-pointer rounded-md px-3 py-1.5 text-sm ${v === theme ? "bg-bg text-ink" : "text-mute hover:text-ink"}`}
        >
          {labels[v]}
        </button>
      ))}
    </div>
  );
}
