"use client";

import { MessageSquare } from "lucide-react";
import { sendFeedback } from "@/app/(app)/actions";
import { ActionForm } from "./ActionForm";
import { NewDialog } from "./NewDialog";
import { VoiceField, type VoiceTexts } from "./Voice";

export type FeedbackTexts = { label: string; hint: string; category: string; none: string; categories: Record<"bug" | "feature" | "question", string>; text: string; send: string; sent: string; close: string; voice: VoiceTexts };

/** What the feedback form needs from the server, the same wherever it opens. */
export type FeedbackProps = { t: FeedbackTexts; maxLength: number };

/**
 * The way to tell the people behind the platform something, from any page: one field, and what kind it is if one likes.
 */
export function FeedbackButton({ t, className, textClass, maxLength }: FeedbackProps & { className: string; /** For a rail that shows only the icon. */ textClass?: string; }) {
  return (
    <NewDialog label={t.label} close={t.close} trigger={{ className, content: <><MessageSquare size={16} className="shrink-0" aria-hidden /> <span className={textClass}>{t.label}</span></> }}>
      <ActionForm action={(form) => { form.set("url", window.location.href); return sendFeedback(form); }} success={t.sent} reset className="flex flex-col gap-4 text-left text-sm font-normal">
        <p className="text-mute">{t.hint}</p>
        <label className="flex flex-col gap-1">{t.text}<VoiceField t={t.voice} multiline name="text" required rows={5} maxLength={maxLength} /></label>
        <label className="flex flex-col gap-1">{t.category}
          <select name="category" defaultValue="" className="field">
            <option value="">{t.none}</option>
            {(["bug", "feature", "question"] as const).map((k) => <option key={k} value={k}>{t.categories[k]}</option>)}
          </select>
        </label>
        <button className="btn-primary self-start">{t.send}</button>
      </ActionForm>
    </NewDialog>
  );
}
