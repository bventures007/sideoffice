# Rule 22: The documentation is data, with one page per area.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

22. **The documentation is data, with one page per area.** `src/docs/` holds one page per navigation area plus
the overview pages, each in two depths: `short` for any founder (steps, an example, good to know) and
`detail` for the technical co-founder (what the agent gets and when, enforced or only instructed, what is
in the journal, limits). The same pages are shown in the advisor's panel (the book beside its other buttons, and on an empty
conversation; read without a model, so they are there when the advisor rests), publicly under `/docs`, and to the agent through `help_read`. Numbers are written as
`{facts}` filled from the libraries and tool lists come from `toolCatalog` by prefix, never typed in.
A new page in the navigation needs its documentation page (a test fails otherwise); a change in what an
area does or enforces changes its page in the same commit, in both languages, limits included.
A tool's description is English for the agent; the German pages show its explanation from
`src/docs/tools-de.ts`, so a new tool gets an entry there (a test fails otherwise).
Documentation texts live with the pages (`l(en, de)`), not in `src/i18n`.
**Public pages are written to be found, by people and by agents.** The landing page and the other story pages (`/heartbeat`, `/decide`), "How it works" (`/how-it-works`), `/docs`, `/library`
(every skill of the library with its steps, the rules and contracts, read from the templates) and the
legal pages and the pages "your co-founder in <AI>" (`/with/<agent>`, listed in `src/core/with.ts`; their
picture is a drawing in the layout of that AI's app (`WITH_LOOK`: bots side by side, or projects with
their chats) with invented data and says so; never a provider's screenshot or logo. In the bots look each bot opens with a click, with a conversation of its own from the same morning the phone, the calendar and the journal tell (`chats[].thread`; a question still open says it waits on the desk), all laid in one cell so the window keeps its height. Beside it the phone app (`StoryPhone`) with a decision of the same company, under it that company's office to click through, laid out as the app is (`OfficeWindow`, texts in `src/i18n/with-office-*.ts`: the sidebar, the desk with the one decision (answering it writes it into the journal) and its tabs to click like the app's: Pulse as the desk draws it (each member's heart-monitor lane since last evening, hour lines, a green dot while at work, the steps of the last hour; the question red, grey once answered, and the answer a beat of Community at "now"; beats in `PULSE`, the same in every language, drawn with `src/components/beat.ts` as the desk is), Talk (the morning's conversation) and Tasks (what is open with the AI), the office's tiles, the schedule as a calendar whose entries open with their summary and what was notable, the journal, and rules, knowledge, skills and files; each team member in its colour), one morning that the chat, the phone and the journal tell alike; the company is Brennweite, a small photography channel with a newsletter, its bots partnerships, community, research and editorial, never a shop with orders, stock or a warehouse, since the platform must not read as an ERP; saying what the AI fetches from it and writes back; the page has the story pages' look and header) each have an address per language (`/en/…`, `/de/…`): `src/proxy.ts` takes the prefix off and
hands it on as a header that `getLocale` reads first, so a page exists once. Links between public pages
carry `localePrefix()`; each page sets its canonical address, its other languages and its link preview (Open Graph and X, the page's own title and description, and one picture per language for all pages, `public/previews/link.<locale>.jpg`, drawn from the landing page's hero and the desk with `scripts/link-preview.mjs` and drawn anew when they change) with `publicMeta`.
Every documentation page and skill is also plain text (`…/md`), `/llms.txt` lists them for language
models, and `sitemap.ts` lists every public page. A new public page goes into the sitemap and the proxy's
list; every public page carries the one header and footer (`src/components/Public.tsx`; **open source** (`/open-source`, texts in
`src/i18n/open-source-*.ts`): how to run the office oneself and what differs, a section on the landing page and the links to GitHub are there only while
`sourceUrl()` names a repository (it does since 2026-12-29), so nothing leads to a repository nobody can open; no count of stars is shown; the header's
look in `public-header.css`: Case study (the landing page's section), How it works and Pricing, the same targets
everywhere, the current page marked, under the name from 960px the line "Headquarters for your AI-run business" (`landing.nav.tagline`; it names no AI and does not repeat the landing page's headline), sign-in and the call to action on the right; no AI is named there, Grok Bot, Claude
and ChatGPT stand side by side under Integrations in the footer. One breakpoint, 860px, shows either the links or the
menu, never both. Signing up carries `from` only on the three story pages. The language choice is only in the footer); nothing of a workspace is ever shown on a public page.
