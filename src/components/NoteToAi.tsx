import { ActionForm } from "@/components/ActionForm";
import { VoiceField } from "@/components/Voice";
import { noteToAi } from "@/app/(app)/actions";
import type { Dict } from "@/i18n/en";

/**
 * "Something wrong? Tell your AI" on one thing in the office (rule 39): the human says what should be different and it
 * becomes a task for the co-founder that names the thing by its key, instead of a form to change it by hand.
 */
export function NoteToAi({ about, t, voice, className = "" }: { about: { kind: "record"; contract: string; key: string } | { kind: "document"; id: string } | { kind: "contact"; key: string }; t: Dict["noteToAi"]; voice: Dict["voice"]; className?: string }) {
  return (
    <details className={`text-sm ${className}`}>
      <summary className="cursor-pointer text-mute hover:text-ink">{t.title}</summary>
      <ActionForm action={noteToAi} success={t.sent} reset className="mt-2 flex max-w-xl flex-col gap-2">
        <input type="hidden" name="kind" value={about.kind} />
        {about.kind === "record" && <input type="hidden" name="contract" value={about.contract} />}
        {about.kind === "document" ? <input type="hidden" name="id" value={about.id} /> : <input type="hidden" name="key" value={about.key} />}
        <p className="text-xs text-mute">{t.hint}</p>
        <VoiceField multiline name="text" rows={3} required placeholder={t.placeholder} aria-label={t.title} t={voice} />
        <div><button className="btn-primary">{t.button}</button></div>
      </ActionForm>
    </details>
  );
}
