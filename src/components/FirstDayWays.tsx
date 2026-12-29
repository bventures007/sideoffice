"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { ActionResult } from "@/app/(app)/actions";
import { ActionForm } from "@/components/ActionForm";

type Way = "dock" | "examples";

/**
 * The first day's ways in, one opened at a time. Starting with the founder's AI comes first: the one-sentence start.
 * Looking at example companies is the side way, shown as a link (`minor`). Each way's content is rendered on the server.
 */
export function FirstDayWays({ t, ways, initial, minor = [] }: { t: { ways: Record<Way, [string, string]>; otherWay: string }; ways: Record<Way, React.ReactNode>; initial?: Way; minor?: Way[] }) {
  const [open, setOpen] = useState<Way | null>(initial ?? null);
  const shown = (Object.keys(t.ways) as Way[]).filter((w) => ways[w] !== null);
  const major = shown.filter((w) => !minor.includes(w));
  const side = shown.filter((w) => minor.includes(w)).map((w) => (
    <button key={w} type="button" onClick={() => setOpen(w)} className="mt-2 cursor-pointer self-center text-mute underline underline-offset-4 hover:text-ink" title={t.ways[w][1]}>
      {t.ways[w][0]}
    </button>
  ));
  // With one way in there is nothing to go back to: its content stands alone, the side ways as links below it.
  if (open && major.length === 1 && open === major[0]) {
    return (
      <div className="flex flex-col gap-3 text-sm">
        {ways[open]}
        {side}
      </div>
    );
  }
  if (open) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setOpen(null)} className="flex cursor-pointer items-center gap-1 text-sm text-mute hover:text-ink">
            <ArrowLeft size={14} /> {t.otherWay}
          </button>
          <span className="text-sm font-medium">{t.ways[open][0]}</span>
        </div>
        {ways[open]}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 text-sm">
      {major.map((w, i) => (
        <button key={w} type="button" onClick={() => setOpen(w)} className={`card cursor-pointer text-left hover:border-mute ${i === 0 ? "border-ink" : ""}`}>
          <span className="block text-base font-medium">{t.ways[w][0]}</span>
          <span className="mt-1 block text-mute">{t.ways[w][1]}</span>
        </button>
      ))}
      {side}
    </div>
  );
}

type NameTexts = { nameAsk: string; nameHint: string; nameGuessed: string; namePlaceholder: string; namePreview: string; nameNext: string; nameSkip: string };

/**
 * Starting with the founder's AI begins with the company's name while it still has the starter name, whichever way
 * follows, because the connector in that AI is called after it and keeps the name it had when it was added. The
 * field is filled with a guess from the sign-in address where there is one (`suggested`), never saved unasked.
 * Then one question: which AI the founder works with. Picking one runs alongside it first (`alongside`, a server
 * action, with the AI's key so the desk opens connecting it there). There is no way without an AI.
 */
export function DockStart({ t, name, alongside }: {
  t: { ask: string; askHint: string; ais: Record<string, string[]> };
  /** Present while the company has the starter name. */
  name?: { t: NameTexts; brand: string; suggested: string | null; rename: (fd: FormData) => Promise<ActionResult> };
  alongside: (fd: FormData) => Promise<ActionResult>;
}) {
  const [skipped, setSkipped] = useState(false);
  const [typed, setTyped] = useState(name?.suggested ?? "");
  if (name && !skipped) {
    const n = name.t;
    // Renaming re-renders the page with the new connector name and without this question.
    return (
      <ActionForm action={name.rename} className="card flex flex-col gap-3 text-sm">
        <label htmlFor="company-name" className="text-base font-medium">{n.nameAsk}</label>
        <p className="text-mute">{name.suggested ? n.nameGuessed : n.nameHint}</p>
        <div className="flex flex-wrap gap-2 sm:flex-nowrap">
          <input id="company-name" name="name" required maxLength={80} autoComplete="organization" autoFocus placeholder={n.namePlaceholder} value={typed} onChange={(e) => setTyped(e.target.value)} className="field" />
          <button className="btn-primary shrink-0">{n.nameNext}</button>
        </div>
        <p className="text-mute">{n.namePreview} <span className="font-medium text-ink">{`${name.brand} ${typed.trim() || n.namePlaceholder}`}</span></p>
        <button type="button" onClick={() => setSkipped(true)} className="cursor-pointer self-start text-xs text-mute underline underline-offset-4 hover:text-ink">{n.nameSkip}</button>
      </ActionForm>
    );
  }
  // Which AI the founder works with: picking one starts running alongside it and opens connecting it on the desk.
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="text-center">
        <h2 className="text-base font-medium">{t.ask}</h2>
        <p className="mt-1 text-mute">{t.askHint}</p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {Object.entries(t.ais).map(([key, [label, hint]]) => (
          <ActionForm key={key} action={alongside} className="contents">
            <input type="hidden" name="ai" value={key} />
            <button className="card flex min-h-24 cursor-pointer flex-col items-start gap-1 text-left hover:border-mute">
              <span className="text-base font-medium">{label}</span>
              <span className="text-mute">{hint}</span>
            </button>
          </ActionForm>
        ))}
      </div>
    </div>
  );
}
