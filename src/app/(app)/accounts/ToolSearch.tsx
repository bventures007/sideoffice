"use client";

import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toolSearch } from "../actions";

type Kit = { slug: string; name: string; description: string; logo: string | null; categories: string[]; connectable: boolean; connected: boolean };
type Props = {
  t: { search: string; searchPh: string; searchFailed: string; noneFound: string; connectShort: string; connected: string; notConnectable: string; notConnectableHint: string; searching: string };
  /** Suggested before anything is typed, as `{ slug, name }`. */
  suggestions: { slug: string; name: string }[];
};

const connectHref = (slug: string) => `/api/tools/connect?toolkit=${encodeURIComponent(slug)}`;

/**
 * The tool cupboard's search (rule 38): the provider's whole catalogue, asked a moment after the founder stops
 * typing, with the arrow keys and Enter to connect. What answers last for an older word is dropped.
 */
export function ToolSearch({ t, suggestions }: Props) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ for: string; items: Kit[]; error?: string } | null>(null);
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const q = query.trim();

  useEffect(() => {
    if (!q) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const r = await toolSearch(q);
        if (!stale) setResult({ for: q, ...r });
      } catch {
        if (!stale) setResult({ for: q, items: [], error: "failed" });
      }
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [q]);

  const current = q && result?.for === q ? result : null;
  const items = current?.items ?? [];
  const active = Math.min(index, Math.max(items.length - 1, 0));
  const pick = (k: Kit | undefined) => {
    if (k?.connectable && !k.connected) window.location.href = connectHref(k.slug);
  };

  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-2 rounded-md border border-line bg-bg px-3 focus-within:border-accent">
        <Search size={15} className="shrink-0 text-mute" aria-hidden />
        <input
          type="search"
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls="tool-search-list"
          aria-label={t.search}
          value={query}
          maxLength={60}
          placeholder={t.searchPh}
          autoComplete="off"
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, items.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
            else if (e.key === "Enter") { e.preventDefault(); pick(items[active]); }
            else if (e.key === "Escape") setQuery("");
          }}
          className="w-full bg-transparent py-2 text-sm outline-none"
        />
        {q && !current && <span className="shrink-0 text-xs text-mute" aria-live="polite">{t.searching}</span>}
      </label>

      {!q && (
        <div className="flex flex-wrap gap-2">
          {suggestions.map((k) => <a key={k.slug} href={connectHref(k.slug)} className="btn">{k.name}</a>)}
        </div>
      )}
      {current?.error && <p className="text-sm text-warn">{t.searchFailed}</p>}
      {current && !current.error && items.length === 0 && <p className="text-sm text-mute">{t.noneFound.replace("{q}", q)}</p>}
      {items.length > 0 && (
        <ul id="tool-search-list" ref={list} role="listbox" className="max-h-80 divide-y divide-line overflow-y-auto rounded-md border border-line">
          {items.map((k, i) => (
            <li
              key={k.slug}
              data-i={i}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setIndex(i)}
              className={`flex items-center gap-3 px-3 py-2 text-sm ${i === active ? "bg-panel" : ""}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a small logo from the provider's catalogue, not a static asset */}
              {k.logo ? <img src={k.logo} alt="" width={20} height={20} loading="lazy" referrerPolicy="no-referrer" className="size-5 shrink-0 object-contain" /> : <span className="size-5 shrink-0" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate">{k.name}</span>
                <span className="block truncate text-xs text-mute">{k.description || k.categories.join(", ")}</span>
              </span>
              {k.connected ? <span className="shrink-0 text-xs text-ok">{t.connected}</span>
                : k.connectable ? <a href={connectHref(k.slug)} className="btn shrink-0 px-2 py-1 text-xs">{t.connectShort}</a>
                : <span className="shrink-0 text-xs text-mute" title={t.notConnectableHint}>{t.notConnectable}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
