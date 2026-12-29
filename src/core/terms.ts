/**
 * The version of the terms of service and the data processing agreement (`src/i18n/legal-texts/`) a person says yes to.
 * `version` is the date the texts carry; it changes with every change of their wording. `required` is the oldest version
 * whose yes still counts: raise it only when everybody has to agree anew (a change the terms themselves say needs consent).
 */
export const TERMS = { version: "2026-12-24", required: "2026-12-23" } as const;
