/**
 * Questions as forms. Deliberately flat (simple fields only) so the same definition can be rendered
 * on the desk and later mapped onto in-chat forms (MCP elicitation, A2UI).
 */
import { z } from "zod";
import type { Messages } from "./messages";

export const formField = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]*$/).describe("technical field name"),
  label: z.string().min(1).describe("label shown to the human, in their language"),
  type: z.enum(["text", "longtext", "number", "boolean", "choice", "secret"]),
  options: z.array(z.string()).min(2).optional().describe("only for choice"),
  required: z.boolean().optional(),
  help: z.string().optional(),
});
export type FormField = z.infer<typeof formField>;

export class FormError extends Error {}

export function parseAnswers(fields: FormField[], raw: Record<string, unknown>, m: Messages) {
  const out: Record<string, string | number | boolean> = {};
  for (const f of fields) {
    const v = raw[f.name];
    if (f.type === "boolean") {
      out[f.name] = v === true || v === "on" || v === "true";
      continue;
    }
    const s = v == null ? "" : String(v).trim();
    if (!s) {
      if (f.required) throw new FormError(m.fieldMissing(f.label));
      continue;
    }
    if (f.type === "number") {
      const n = Number(s.replace(",", "."));
      if (!Number.isFinite(n)) throw new FormError(m.fieldNumber(f.label));
      out[f.name] = n;
    } else if (f.type === "choice" && f.options && !f.options.includes(s)) {
      throw new FormError(m.fieldChoice(f.label));
    } else out[f.name] = s;
  }
  return out;
}
