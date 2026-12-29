/** English first. Add a locale here, add its dictionary in index.ts and its texts in core/messages.ts. */
export const LOCALES = ["en", "de"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);
export const intlLocale = (l: Locale) => ({ en: "en-GB", de: "de-DE" })[l];
