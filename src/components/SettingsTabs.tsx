import Link from "next/link";
import type { Dict } from "@/i18n";

/**
 * Settings are one place with tabs: what holds for the whole company, which AI it thinks with and who else looks
 * in, how the two reach each other, and the plumbing of data (sources, contracts), and which apps it added. What concerns only the person
 * is their profile, in the account menu.
 */
export const SETTINGS_TABS = [
  { href: "/settings", key: "company" },
  { href: "/connect", key: "connect" },
  { href: "/channels", key: "channels" },
  { href: "/sources", key: "sources" },
  { href: "/contracts", key: "contracts" },
  { href: "/apps", key: "apps" },
] as const;

export function SettingsTabs({ at, t }: { at: (typeof SETTINGS_TABS)[number]["href"]; t: Dict }) {
  const labels = { company: t.nav.company, connect: t.nav.connect, channels: t.nav.channels, sources: t.nav.sources, contracts: t.nav.contracts, apps: t.nav.apps };
  return (
    <div className="mb-8">
      <p className="text-xs uppercase tracking-wider text-mute">{t.nav.settings}</p>
      <nav aria-label={t.nav.settings} className="mt-2 flex gap-1 overflow-x-auto border-b border-line">
        {SETTINGS_TABS.map(({ href, key }) => (
          <Link key={href} href={href} aria-current={href === at ? "page" : undefined} className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm ${href === at ? "border-accent font-medium text-ink" : "border-transparent text-mute hover:text-ink"}`}>
            {labels[key]}
          </Link>
        ))}
      </nav>
    </div>
  );
}
