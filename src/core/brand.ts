/**
 * The product's name, in one place. Where the product is named (wordmark, page titles, footer, legal texts,
 * the connector a human adds in their AI, the operator's mail) the text takes it from here, so a new name is
 * a change of this file. The role ("your co-founder", rule 23) is a word of the texts and not taken from here.
 *
 * Outside this repository's code the name also lives in: the logo (`src/app/icon.svg`, `src/components/Mark.tsx`, `scripts/draw-icons.mjs`),
 * the Cloudflare workers (`cloudflare/*`, deployed on their own), the WhatsApp template, the Google OAuth consent
 * screen, the domain (`PUBLIC_HOST`, `EMAIL_DOMAIN`) and the names of the Railway project and the repository.
 *
 * Some identifiers carry the old name and must NEVER follow a rename, because something stored depends on them:
 *  - the salt in `src/lib/secretbox.ts` (every sealed secret would become unreadable),
 *  - the journal type `cofounder.hired` (the journal is never rewritten; experience reads by type),
 *  - `BACKUP_FORMAT` in `ops.ts` (backups made earlier must still restore; accept a new value beside it),
 *  - the database setting `cofounder.erase` (read by the triggers of migration 0023).
 */
export const BRAND = "SideOffice";
/** The wordmark beside the logo: the address as the name, "sideoffice" in bold, the dot in green, "ai" regular.
 *  Running text keeps `BRAND`. */
export const BRAND_MARK = ["sideoffice", ".", "ai"] as const;
/** The name in technical places that are free to change: MCP server name, file names, user agents. */
export const BRAND_SLUG = "sideoffice";
