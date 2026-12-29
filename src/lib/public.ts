import type { Metadata } from "next";
import { BRAND } from "@/core/brand";
import { getI18n } from "@/i18n";
import { LOCALES } from "@/i18n/locales";
import { origin } from "./origin";

/**
 * Metadata of a public page: its title and description, the address that counts (the one with the language
 * in it) and its other languages, so a search engine lists each language once and offers the right one.
 * The same title and description go into the link preview (Open Graph, X), which messengers and networks show,
 * with one picture per language for all pages: the landing page's headline beside the desk (`scripts/link-preview.mjs`).
 */
export async function publicMeta(path: string, title: string, description: string): Promise<Metadata> {
  const [base, { t, locale }] = await Promise.all([origin(), getI18n()]);
  const at = (l: string) => `${base}/${l}${path === "/" ? "" : path}`;
  const images = [{ url: `${base}/previews/link.${locale}.jpg`, width: 1200, height: 630, alt: `${t.story.control.h1.join(" ")}.` }];
  return {
    title,
    description,
    alternates: { canonical: at(locale), languages: { ...Object.fromEntries(LOCALES.map((l) => [l, at(l)])), "x-default": at("en") } },
    openGraph: { type: "website", siteName: BRAND, url: at(locale), locale, title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
