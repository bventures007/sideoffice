import Link from "next/link";
import type { Dict } from "@/i18n";

/**
 * The Office is one place with its tabs: the team at work as tiles, the rooms where it keeps each other up to date,
 * and, once something is mirrored from another AI, the sync with it (the command centre that once was a chip of the
 * desk). Rooms have no entry of their own in the sidebar; they are reached here (rule 15).
 */
export const OFFICE_TABS = [
  { href: "/workplace", key: "officeTeam" },
  { href: "/rooms", key: "rooms" },
  { href: "/workplace/sync", key: "sync" },
] as const;

export function OfficeTabs({ at, t, sync }: { at: (typeof OFFICE_TABS)[number]["href"]; t: Dict; /** Whether something is mirrored, so the sync tab has something to show. */ sync?: boolean }) {
  const labels = { officeTeam: t.nav.officeTeam, rooms: t.nav.rooms, sync: t.desk.officeSync };
  return (
    <div className="mb-8">
      <p className="text-xs uppercase tracking-wider text-mute">{t.nav.office}</p>
      <nav aria-label={t.nav.office} className="mt-2 flex gap-1 overflow-x-auto border-b border-line">
        {OFFICE_TABS.filter(({ key, href }) => key !== "sync" || sync || href === at).map(({ href, key }) => (
          <Link key={href} href={href} aria-current={href === at ? "page" : undefined} className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm ${href === at ? "border-accent font-medium text-ink" : "border-transparent text-mute hover:text-ink"}`}>
            {labels[key]}
          </Link>
        ))}
      </nav>
    </div>
  );
}
