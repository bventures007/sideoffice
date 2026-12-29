import type { FormField } from "@/core/forms";
import { VoiceField, type VoiceTexts } from "./Voice";

/** Whether a form already asks for free text, so a note beside it would only ask twice. */
export const formHasText = (fields: FormField[]) => fields.some((f) => f.type === "text" || f.type === "longtext");

/** A form's flat fields (rule 5); where the human writes free text, the microphone is there (rule 9). */
export function FormFields({ fields, choose, voice }: { fields: FormField[]; choose: string; voice: VoiceTexts }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-3">
      {fields.map((f) => {
        const id = `f_${f.name}`;
        const common = { id, name: id, required: f.required, className: "field" };
        return (
          <div key={f.name} className={f.type === "boolean" ? "flex items-center gap-2" : "flex flex-col gap-1"}>
            {f.type === "boolean" && <input type="checkbox" id={id} name={id} className="h-4 w-4 accent-[var(--color-accent)]" />}
            <label htmlFor={id} className="text-sm">
              {f.label}
              {f.required && f.type !== "boolean" && <span className="text-mute"> *</span>}
            </label>
            {f.type === "choice" ? (
              <select {...common} defaultValue="">
                <option value="" disabled>{choose}</option>
                {f.options?.map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : f.type === "longtext" ? (
              <VoiceField t={voice} multiline {...common} rows={3} />
            ) : f.type === "text" ? (
              <VoiceField t={voice} {...common} autoComplete="off" />
            ) : f.type !== "boolean" ? (
              <input {...common} type={f.type === "secret" ? "password" : "text"} inputMode={f.type === "number" ? "decimal" : undefined} autoComplete="off" />
            ) : null}
            {f.help && <p className="text-xs text-mute">{f.help}</p>}
          </div>
        );
      })}
    </div>
  );
}
