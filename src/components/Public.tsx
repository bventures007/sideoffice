import { selfHost } from "@/core/self-host";
import { sourceUrl } from "@/core/source-code";
import Link from "next/link";
import { Globe, Star } from "lucide-react";
import { ArrivalLink } from "@/components/ArrivalLink";
import { HomeLink } from "@/components/HomeLink";
import { PublicMark } from "@/components/PublicMark";
import { PublicMenu } from "@/components/PublicMenu";
import { BRAND, BRAND_MARK } from "@/core/brand";
import { storeLinks } from "@/core/mobile-apps";
import { STORY_PARAM, type Story } from "@/core/story";
import { WITH_AGENTS } from "@/core/with";
import { getI18n, localePrefix } from "@/i18n";
import { legal } from "@/i18n/legal";
import { LOCALES } from "@/i18n/locales";
import "./public-header.css";

/**
 * The one column of every public page: header, sections and footer share its width and margins, so the logo stands on
 * the same line as the content below it. `.h-wrap` (home.css) and the coach page's `.wrap` repeat these values.
 */
export const PAGE_WRAP = "mx-auto w-full max-w-[1280px] px-5 sm:px-10 min-[68.75rem]:px-16";
const wrap = PAGE_WRAP;
const NAMES: Record<string, string> = { en: "English", de: "Deutsch" };

/** `tagline` is the line under the name in the header; the footer shows the name alone. */
function Wordmark({ href, tagline }: { href: string; tagline?: string }) {
  return (
    <HomeLink href={href} className="wordmark" label={tagline ? `${BRAND}: ${tagline}` : BRAND}>
      <PublicMark />
      <span><b>{BRAND_MARK[0]}</b><span className="dot">{BRAND_MARK[1]}</span>{BRAND_MARK[2]}{tagline && <small className="ph-tagline">{tagline}</small>}</span>
    </HomeLink>
  );
}

/**
 * The one header of every public page: the same three links, sign-in and call to action everywhere, sticky at the top.
 * Open source and the repository join them once `SOURCE_URL` says where it is. No AI is named in it: the three an office connects to stand side by side in the footer. `here` marks the page one is
 * on. `story` is only for the story pages: signing up from one of them carries its key (`core/story.ts`).
 */
export async function PublicHeader({ here, story }: { here?: "how" | "pricing" | "source"; story?: Story } = {}) {
  const { t } = await getI18n();
  const p = await localePrefix();
  const n = t.landing.nav;
  // On a self-hosted server (rule 44) only the help and the library are left of the public pages.
  if (selfHost()) return <header className="pub-head"><div className={`${wrap} ph-bar`}><Wordmark href="/desk" /></div></header>;
  const source = sourceUrl();
  const nav = [
    { href: `${p}/#case`, text: t.home.proof.nav },
    { href: `${p}/how-it-works`, text: t.simple.nav.how, current: here === "how" },
    { href: `${p}/pricing`, text: n.pricing, current: here === "pricing" },
    ...(source ? [{ href: `${p}/open-source`, text: t.openSource.nav, current: here === "source" }] : []),
  ];
  const join = story ? `/login?${STORY_PARAM}=${story}` : "/login";
  const action = t.simple.nav.cta;
  return (
    <header className="pub-head">
      <div className={`${wrap} ph-bar`}>
        <Wordmark href={p || "/"} tagline={n.tagline} />
        <nav className="ph-links" aria-label={n.label}>
          {nav.map((l) => <Link key={l.href} href={l.href} className="ph-link" aria-current={l.current ? "page" : undefined}>{l.text}</Link>)}
        </nav>
        <div className="ph-account">
          {source && <a href={source} target="_blank" rel="noreferrer" className="ph-link ph-star" aria-label={t.openSource.star}><Star size={15} aria-hidden />GitHub</a>}
          <ArrivalLink href="/login" className="ph-link">{t.common.signIn}</ArrivalLink>
          <ArrivalLink href={join} className="ph-cta">{action}</ArrivalLink>
          <PublicMenu join={join} links={nav} signIn={t.common.signIn} cta={action} label={n.label} />
        </div>
      </div>
    </header>
  );
}

/**
 * The one footer: four short columns (the phone app's stores under Help), and below them whose product it is and the language. `path` is this page's own
 * path.
 */
export async function PublicFooter({ path, storyPage }: { storyPage?: boolean; path: string }) {
  const { locale, t } = await getI18n();
  const p = await localePrefix();
  const l = t.landing;
  const n = l.nav;
  const stores = storeLinks();
  const source = sourceUrl();
  const cols: [string, [string, string][]][] = [
    [n.product, [[`${p}/how-it-works`, t.simple.nav.how], [`${p}/heartbeat`, t.story.common.footer.heartbeat], [`${p}/decide`, t.story.common.footer.decide], [`${p}/how-it-works#stays`, t.simple.nav.office], [`${p}/library`, n.library], [`${p}/pricing`, n.pricing], [`${p}/coaches`, t.coaches.footer], ...(source ? [[`${p}/open-source`, t.openSource.nav] as [string, string]] : [])]],
    [t.home.integrations, WITH_AGENTS.map((a) => [`${p}/with/${a}`, l.withAi.names[a]] as [string, string])],
    [n.help, [[`${p}/docs`, n.docsFull], [`${p}/docs/connections`, n.connect], [stores.ios, t.mobileApp.iphoneApp], ...(stores.android ? [[stores.android, t.mobileApp.androidApp] as [string, string]] : []), ...(source ? [[source, t.common.source] as [string, string]] : [])]],
    [n.legal, [[`${p}/imprint`, legal(locale).footer.imprint], [`${p}/privacy`, legal(locale).footer.privacy], [`${p}/terms`, legal(locale).footer.terms], [`${p}/dpa`, legal(locale).footer.dpa], [`${p}/data-act`, legal(locale).footer.dataAct]]],
  ];
  const languages = (
    <nav className="flex items-center gap-3" aria-label={n.language}>
      <Globe size={15} className="soft" aria-hidden />
      {LOCALES.map((o) => (
        <ArrivalLink quiet key={o} href={`/${o}${path === "/" ? "" : path}`} lang={o} hrefLang={o} aria-current={o === locale ? "true" : undefined} className={o === locale ? "font-medium" : "nav soft"}>{NAMES[o] ?? o}</ArrivalLink>
      ))}
    </nav>
  );
  if (selfHost()) return <footer className="on-black"><div className={`${wrap} flex items-center justify-end gap-6 py-6 text-sm`}>{source && <a href={source} target="_blank" rel="noreferrer" className="nav soft">{t.common.source}</a>}{languages}</div></footer>;
  return (
    <footer className="on-black">
      <div className={storyPage ? "wrap foot" : `${wrap} grid gap-x-10 gap-y-10 py-14 sm:grid-cols-2 lg:grid-cols-4`}>
        {storyPage && <Wordmark href={p || "/"} />}
        {cols.map(([title, links]) => (
          <nav key={title} aria-label={title}>
            <p className="soft text-xs uppercase tracking-widest">{title}</p>
            <ul className="mt-4 flex flex-col gap-2.5">
              {links.map(([href, text]) => <li key={href}>{/^https?:/.test(href) ? <a href={href} target="_blank" rel="noreferrer" className="nav">{text}</a> : <Link href={href} className="nav">{text}</Link>}</li>)}
            </ul>
          </nav>
        ))}
      </div>
      <div className={storyPage ? "wrap bottom" : `${wrap} flex flex-wrap items-center justify-between gap-4 border-t border-white/15 py-6 text-sm`}>
        <span className="soft">{l.footer}</span>
        {languages}
      </div>
    </footer>
  );
}
