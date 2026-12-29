"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { search } from "@/app/(app)/actions";
import { applyTheme, type Theme } from "./ThemeSwitch";

type Props = {
  t: { placeholder: string; empty: string; goTo: string; theme: string; groups: Record<string, string> };
  pages: { href: string; label: string }[];
  themes: { value: Theme; label: string }[];
};
type Command = { id: string; group: string; label: string; sub?: string; run: () => void };

/** Ctrl/Cmd+K or the search button: jump to a page, switch theme, or find content in journal, brain, data, desk and timetable. */
export function CommandPalette({ t, pages, themes }: Props) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [hits, setHits] = useState<{ for: string; list: Awaited<ReturnType<typeof search>> }>({ for: "", list: [] });

  useEffect(() => {
    const toggle = () => {
      const d = dialog.current;
      if (!d) return;
      if (d.open) d.close();
      else {
        setQuery("");
        setIndex(0);
        d.showModal();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-palette", toggle); // the search button in the sidebar
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-palette", toggle);
    };
  }, []);

  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const list = await search(q);
      if (!stale) setHits({ for: q, list });
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [q]);

  const fixed: Command[] = [
    ...pages.map((p) => ({ id: p.href, group: t.goTo, label: p.label, run: () => router.push(p.href) })),
    ...themes.map((th) => ({ id: `theme-${th.value}`, group: t.theme, label: th.label, run: () => applyTheme(th.value) })),
  ].filter((c) => `${c.group} ${c.label}`.toLowerCase().includes(q.toLowerCase()));
  const found: Command[] = q.length >= 2 && hits.for === q ? hits.list.map((h, i) => ({ id: `hit-${i}`, group: t.groups[h.type], label: h.title, sub: h.sub, run: () => router.push(h.href) })) : [];
  const commands = [...fixed, ...found];
  const active = Math.min(index, commands.length - 1);

  const run = (i: number) => {
    const c = commands[i];
    if (!c) return;
    dialog.current?.close();
    c.run();
  };

  return (
    <dialog
      ref={dialog}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      className="m-auto mt-[16vh] w-[min(36rem,calc(100vw-2rem))] rounded-xl border border-line bg-panel p-0 text-ink shadow-2xl backdrop:bg-black/40"
    >
      <label className="flex items-center gap-3 border-b border-line px-4">
        <Search size={16} className="shrink-0 text-mute" />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setIndex(Math.min(active + 1, commands.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setIndex(Math.max(active - 1, 0)); }
            if (e.key === "Enter") { e.preventDefault(); run(active); }
          }}
          placeholder={t.placeholder}
          aria-label={t.placeholder}
          className="w-full bg-transparent py-3 text-sm outline-none placeholder:text-mute"
        />
      </label>
      <ul role="listbox" className="max-h-80 overflow-y-auto p-1.5 text-sm">
        {commands.length === 0 && <li className="px-3 py-2 text-mute">{t.empty}</li>}
        {commands.map((c, i) => (
          <li key={c.id} role="option" aria-selected={i === active}>
            <button
              onClick={() => run(i)}
              onMouseEnter={() => setIndex(i)}
              className={`flex w-full cursor-pointer items-center justify-between gap-4 rounded-lg px-3 py-2 text-left ${i === active ? "bg-bg" : ""}`}
            >
              <span className="min-w-0">
                <span className="block truncate">{c.label}</span>
                {c.sub && <span className="block truncate text-xs text-mute">{c.sub}</span>}
              </span>
              <span className="shrink-0 text-xs text-mute">{c.group}</span>
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
