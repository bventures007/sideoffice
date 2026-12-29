import { selfHost } from "@/core/self-host";
import type { MetadataRoute } from "next";
import { SKILL_TEMPLATES as ALL_SKILL_TEMPLATES } from "@/core/skill-templates";
import { WITH_AGENTS } from "@/core/with";
import { DOC_PAGES } from "@/docs";
import { LOCALES } from "@/i18n/locales";
import { sourceUrl } from "@/core/source-code";
import { origin } from "@/lib/origin";
import { inPack, PUBLIC_PACK } from "@/core/packs";

// The public pages describe the collection on offer to everyone (PUBLIC_PACK), never commerce.
const SKILL_TEMPLATES = inPack(ALL_SKILL_TEMPLATES, PUBLIC_PACK);

/** Every public page, once per language. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (selfHost()) return [];
  const base = await origin();
  const paths = ["", "/heartbeat", "/decide", "/how-it-works", ...(sourceUrl() ? ["/open-source"] : []), "/pricing", "/coaches", "/docs", ...DOC_PAGES.map((p) => `/docs/${p.key}`), "/library", ...SKILL_TEMPLATES.map((s) => `/library/${s.key}`), ...WITH_AGENTS.map((a) => `/with/${a}`), "/imprint", "/privacy", "/terms", "/dpa", "/data-act"];
  return paths.flatMap((path) => LOCALES.map((l) => ({ url: `${base}/${l}${path}`, alternates: { languages: Object.fromEntries(LOCALES.map((o) => [o, `${base}/${o}${path}`])) } })));
}
