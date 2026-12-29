"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronUp, Plus } from "lucide-react";
import { removeProjectStep, saveProjectStep, stepProject } from "@/app/(app)/actions";
import { ActionForm } from "./ActionForm";

export type StepRow = { id: string; title: string; note: string | null; due: string | null; dueLabel: string; status: "open" | "done" | "skipped"; late: boolean };
type Texts = { tick: string; untick: string; step: string; day: string; add: string; remove: string; up: string; down: string; edit: string; skip: string; save: string; saved: string; added: string; removed: string; none: string };

/**
 * The steps of a running project: each one ticked with a click, and behind a click on its name changed by
 * itself (title, day, place in the order, skipped, taken out). A new step is added below the list.
 */
export function ProjectSteps({ projectId, steps, t }: { projectId: string; steps: StepRow[]; t: Texts }) {
  const [open, setOpen] = useState<string | null>(null);
  const ids = (step: string) => (<><input type="hidden" name="id" value={projectId} /><input type="hidden" name="step" value={step} /></>);
  const small = "btn px-2 py-1 text-xs";

  return (
    <div className="mt-3">
      {steps.length === 0 ? <p className="text-mute">{t.none}</p> : (
        <ul className="divide-y divide-line border-y border-line">
          {steps.map((st, i) => (
            <li key={st.id}>
              <div className="flex items-start gap-3 py-2">
                <ActionForm action={stepProject} className="mt-0.5 shrink-0">
                  {ids(st.id)}
                  <input type="hidden" name="status" value={st.status === "open" ? "done" : "open"} />
                  <button aria-label={st.status === "open" ? t.tick : t.untick} title={st.status === "open" ? t.tick : t.untick} className={`flex h-5 w-5 cursor-pointer items-center justify-center rounded-md border ${st.status === "open" ? "border-line hover:border-ink" : "border-ink bg-ink text-bg"}`}>{st.status !== "open" && <Check size={13} strokeWidth={3} />}</button>
                </ActionForm>
                <button type="button" onClick={() => setOpen(open === st.id ? null : st.id)} aria-expanded={open === st.id} title={t.edit} className={`min-w-0 flex-1 cursor-pointer text-left hover:text-ink ${st.status === "open" ? "" : "text-mute"} ${st.status === "skipped" ? "line-through" : ""}`}>
                  {st.title}
                  {st.note && <span className="block text-xs text-mute">{st.note}</span>}
                </button>
                {st.due && <span className={`shrink-0 text-xs ${st.late ? "text-danger" : "text-mute"}`}>{st.dueLabel}</span>}
              </div>
              {open === st.id && (
                <div className="flex flex-col gap-2 pb-3 pl-8">
                  <ActionForm action={async (form) => { const result = await saveProjectStep(form); if (!result) setOpen(null); return result; }} success={t.saved} className="flex flex-wrap items-center gap-2">
                    {ids(st.id)}
                    <input name="title" defaultValue={st.title} required maxLength={200} aria-label={t.step} className="field min-w-40 flex-1" />
                    <input type="date" name="due" defaultValue={st.due ?? ""} aria-label={t.day} title={t.day} className="field w-40" />
                    <button className="btn">{t.save}</button>
                  </ActionForm>
                  <div className="flex flex-wrap gap-2">
                    <ActionForm action={saveProjectStep}>{ids(st.id)}<input type="hidden" name="position" value={i} /><button disabled={i === 0} aria-label={t.up} title={t.up} className={small}><ChevronUp size={13} /></button></ActionForm>
                    <ActionForm action={saveProjectStep}>{ids(st.id)}<input type="hidden" name="position" value={i + 2} /><button disabled={i === steps.length - 1} aria-label={t.down} title={t.down} className={small}><ChevronDown size={13} /></button></ActionForm>
                    <ActionForm action={stepProject}>{ids(st.id)}<input type="hidden" name="status" value={st.status === "skipped" ? "open" : "skipped"} /><button className={small}>{st.status === "skipped" ? t.untick : t.skip}</button></ActionForm>
                    <ActionForm action={removeProjectStep} success={t.removed}>{ids(st.id)}<button className={`${small} text-danger`}>{t.remove}</button></ActionForm>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <ActionForm action={saveProjectStep} success={t.added} reset className="mt-2 flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={projectId} />
        <input name="title" required maxLength={200} placeholder={t.step} aria-label={t.step} className="field min-w-40 flex-1" />
        <input type="date" name="due" aria-label={t.day} title={t.day} className="field w-40" />
        <button className="btn"><Plus size={14} />{t.add}</button>
      </ActionForm>
    </div>
  );
}
