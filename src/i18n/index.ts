import { cookies, headers } from "next/headers";
import { cache } from "react";
import { de } from "./de";
import { en, type Dict } from "./en";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./locales";

export type { Dict, Locale };
const dicts: Record<Locale, Dict> = { en, de };
export const dict = (l: Locale) => dicts[l];

/** The language in the address of a public page (set by `proxy.ts`), or null on a page without one. */
const addressed = async () => {
  const lang = (await headers()).get("x-lang");
  return isLocale(lang) ? lang : null;
};

/** "/de" on a public page reached under its language address, else "": put it in front of links to public pages. */
export const localePrefix = cache(async () => {
  const lang = await addressed();
  return lang ? `/${lang}` : "";
});

/** What the request itself says: the explicit choice (cookie), then the browser's preferred language, then English. */
export const requestLocale = cache(async (): Promise<Locale> => {
  const chosen = (await cookies()).get("lang")?.value;
  if (isLocale(chosen)) return chosen;
  for (const part of ((await headers()).get("accept-language") ?? "").split(",")) {
    const tag = part.trim().slice(0, 2).toLowerCase();
    if (isLocale(tag)) return tag;
  }
  return DEFAULT_LOCALE;
});

/**
 * The address wins. Then, for someone signed in, the language of their own account: it is what the journal,
 * the agent and everything added from a library are written in, so the app must not speak another one just
 * because this device's browser or cookie says so. Only then the request itself.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  const inAddress = await addressed();
  if (inAddress) return inAddress;
  // Loaded here and not at the top: the session itself needs this module.
  const own = await (await import("@/lib/session")).ownLocale();
  return own ?? requestLocale();
});

export async function getI18n() {
  const locale = await getLocale();
  return { locale, t: dicts[locale] };
}
