import { setLanguage } from "@/app/(app)/actions";
import { LOCALES, type Locale } from "@/i18n/locales";

const item = (on: boolean) => `cursor-pointer uppercase ${on ? "font-medium underline underline-offset-4" : "opacity-60 hover:opacity-100"}`;

/**
 * In the app the choice is stored (a form). On a public page pass its `path`: the languages are then links
 * to that page's address per language, which a search engine can follow.
 */
export function LanguageSwitch({ current, className = "", path }: { current: Locale; className?: string; path?: string }) {
  if (path !== undefined) {
    return (
      <nav className={`flex gap-2 text-xs ${className}`}>
        {LOCALES.map((l) => (
          <a key={l} href={`/${l}${path === "/" ? "" : path}`} lang={l} hrefLang={l} aria-current={l === current ? "true" : undefined} className={item(l === current)}>{l}</a>
        ))}
      </nav>
    );
  }
  return (
    <form action={setLanguage} className={`flex gap-2 text-xs ${className}`}>
      {LOCALES.map((l) => (
        <button key={l} name="lang" value={l} lang={l} aria-pressed={l === current} className={item(l === current)}>
          {l}
        </button>
      ))}
    </form>
  );
}
