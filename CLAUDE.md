@AGENTS.md

# SideOffice

Platform for an AI co-founder (operations of a small company). We do not build our own LLM: external agents
(Grok, Claude, ChatGPT) connect via MCP. The platform runs a model itself in two places only: the advisor (rule 34) and a worker the human set up (rule 31). The platform provides data, knowledge, rules and the journal.

## How to use the rules

The architecture rules below are the short form. Each has its full text, word for word as it always was, in
`docs/rules/NN-*.md`. **Before changing an area, read the rule files for that area** (the table says which);
do not read all of them. When a change alters what an area does or enforces, update its rule file in the same
commit. A new rule gets the next number and its own file. References like "rule 14" mean `docs/rules/14-*.md`.

## Always true (holds for every change)

- **One business layer.** All logic lives in the business layer: `src/core/ops/<area>.ts`, one file per area
  (mail, rooms, tasks, contacts, …), gathered by `src/core/ops.ts`, which only re-exports. Everyone imports from
  `@/core/ops`. A new exported function goes into its area's file and into the export list of `ops.ts`; a name
  one area needs from another is exported at the bottom of that file. Server actions (`src/app/(app)/actions.ts`)
  and MCP tools (`src/core/mcp.ts`) are thin shells.
- **Journal.** Every mutating function in `ops.ts` is an action (`export const x = act(async function x(…) {…})`)
  and writes a journal entry with a `type`, `refs` and, for a change, `before` in full; only through
  `journalWrite`. The journal is append-only and hash-chained; never disable its triggers. Nothing waits on the
  outside world inside an action (`afterCommit` for what goes out). A test fails when a write has no entry.
- **Records are a view.** Never write to `records` except through `recordUpsert`, `recordRemove`, `recordBlank`,
  `stateRebuild`. Incoming data is a source first (`rawIngest` → `raw_items`).
- **Tenant isolation and scale.** Every table has `workspace_id`; every query filters on it; every journal query
  starts with it and has a limit. `Ctx` comes from the session or token, never from input.
- **Personal data and free text are sealed** (`personal(…)`, `freeText(…)`); never write a person's data into an
  entry unmarked, never read `journal.details` around `journalOpen`.
- **Language.** Code, comments, commits, tool descriptions, errors: English. No hard-coded user-visible strings:
  UI in `src/i18n/en.ts` (+ `de.ts`), platform texts in `src/core/messages.ts`.
- **Theming.** Colours only via tokens in `src/app/globals.css`.
- **Forms** return `ActionResult` through `ActionForm`; expected failures are `OpsError`. Free text from a human
  uses `Composer`/`VoiceField`.
- **Agent decides, human approves.** What changes rules, budgets, accesses, contracts that exist, removal and
  erasure is the human's; an agent proposes (a desk item, done in `itemResolve`). Agents do the working data
  through MCP tools; no human form without a reason (rule 39).
- **Tools** are named `<area>_<verb>`; read-only tools go into `READ_ONLY` in `src/core/mcp.ts`; a new tool gets
  its German explanation in `src/docs/tools-de.ts`.
- **New table** of a workspace goes into `BACKUP_TABLES` and `deleteWorkspace` (and `subjectErase` if it holds a
  person's data).
- **Docs.** A change in what an area does changes its page in `src/docs/` in both languages.

## Architecture rules (index)

| # | Rule | Read when touching |
|---|------|--------------------|
| 1 | [One business layer](docs/rules/01-one-business-layer.md) | any logic |
| 2 | [The journal is the flight recorder](docs/rules/02-the-journal-is-the-flight.md) | journal, actions, experience, work_report, chats, runs, heartbeat, KPIs freshness, raw items, records |
| 3 | [Rules over code](docs/rules/03-rules-over-code.md) | contracts, records, `record_*` |
| 4 | [Tenant isolation](docs/rules/04-tenant-isolation.md) | queries, ctx |
| 5 | [Questions are forms](docs/rules/05-questions-are-forms.md) | `core/forms.ts` |
| 6 | [English first, German first translation](docs/rules/06-english-first-german-is-the.md) | texts, i18n, locale |
| 7 | [Theming through tokens](docs/rules/07-theming-through-tokens.md) | colours, CSS |
| 8 | [Every form answers](docs/rules/08-every-form-answers.md) | server actions, forms |
| 9 | [Humans can speak](docs/rules/09-humans-can-speak.md) | free-text inputs |
| 10 | [Agent access, tool naming](docs/rules/10-agent-access.md) | MCP tools |
| 11 | [Channels are doors to the desk](docs/rules/11-channels-are-doors-to-the.md) | WhatsApp |
| 12 | [Mail and the sealed archive](docs/rules/12-mail-is-two-tools-and.md) | mail, mailbox, archive, routes |
| 13 | [Files and documents](docs/rules/13-files-live-in-object-storage.md) | files, documents, storage |
| 14 | [Skills, knowledge, nudging, start, mirroring](docs/rules/14-skills-are-procedures-knowledge-is.md) | skills, knowledge, roles/team, triggers, nudges, onboarding, mirror/import, takeover |
| 15 | [Navigation, desk, stages](docs/rules/15-navigation-shows-the-day-the.md) | sidebar, desk, build-outs, stages, member desks |
| 16 | [Adding is a button at the top right](docs/rules/16-adding-is-a-button-at.md) | page headers, `NewDialog` |
| 17 | [Contracts are data, with a library](docs/rules/17-contracts-are-data-with-a.md) | contracts |
| 18 | [Apps are views you add](docs/rules/18-apps-are-views-you-add.md) | apps, Lists, field labels |
| 19 | [No connector per system; sources](docs/rules/19-no-connector-per-system-two.md) | sources, webhooks |
| 20 | [Rules and budgets](docs/rules/20-rules-are-the-company-s.md) | rules, checks, counting, budget, expenses |
| 21 | [Translations are data](docs/rules/21-translations-are-data.md) | mappings |
| 22 | [Documentation and public pages](docs/rules/22-the-documentation-is-data-with.md) | `src/docs/`, public pages, sitemap |
| 23 | [Wording: your AI, your office](docs/rules/23-we-speak-of-your-co.md) | any user-visible text, landing page |
| 24 | [Agent access, OAuth, tool profiles, scopes](docs/rules/24-an-agent-gets-in-by.md) | MCP server, OAuth, briefing size, blocklist, scoped access, switching AI |
| 25 | [Backup and restore](docs/rules/25-a-company-can-be-taken.md) | export, restore, new tables |
| 26 | [Packages and credits](docs/rules/26-packages-limit-how-much-credits.md) | plans, limits, credits |
| 27 | [New accounts, sandbox, operator, support](docs/rules/27-a-waiting-account-looks-at.md) | auth helpers, admin, demo companies, sandbox |
| 28 | [Overviews share one pattern](docs/rules/28-overviews-share-one-pattern-simple.md) | list pages, `List.tsx` |
| 29 | [Collections (packs)](docs/rules/29-collections-make-a-co-founder.md) | packs, libraries |
| 30 | [Work comes in three kinds; projects](docs/rules/30-work-comes-in-three-kinds.md) | projects |
| 31 | [Tasks, handovers, workers](docs/rules/31-a-task-is-one-thing.md) | tasks, handovers, workers |
| 32 | [Accounts and passwords](docs/rules/32-accounts-are-the-company-s.md) | accounts |
| 33 | [Customer journey, KPI paths](docs/rules/33-the-customer-journey-is-a.md) | journey, pictures, KPI paths |
| 34 | [The advisor and coaches](docs/rules/34-the-advisor-guides-the-human.md) | advisor, coaches |
| 35 | [Contacts and erasure](docs/rules/35-contacts-are-every-person-and.md) | contacts, identity, erasure |
| 36 | [The phone app](docs/rules/36-the-phone-app-is-a.md) | `/api/app`, push |
| 37 | [Rooms](docs/rules/37-rooms-are-where-the-team.md) | rooms, guests, board, pins |
| 38 | [The tool cupboard](docs/rules/38-the-tool-cupboard-a-tool.md) | tool connections |
| 39 | [Agents do the work; the human decides](docs/rules/39-agents-do-the-work-the.md) | any new button or form |
| 40 | [Sparring](docs/rules/40-a-sparring-is-one-conversation.md) | sparring |
| 41 | [Coaches](docs/rules/41-a-coach-prepares-a-company.md) | coach seats |
| 42 | [The office checks itself](docs/rules/42-the-office-checks-itself.md) | `ops/check.ts`, any "nobody noticed" report |
| 43 | [Several companies of one person](docs/rules/43-several-companies-of-one-person.md) | session, switching companies, sign-in address |
| 44 | [A server of one's own](docs/rules/44-a-server-of-ones-own.md) | `SELF_HOST`, `docker/`, built-in sign-in, a new limit, tick or link to the operator |

## Working fast

- Open the area's file in `src/core/ops/` instead of searching all of the business layer; the flow tests are
  likewise one file per area in `src/core/flow/` (shared workspace and helpers in `setup.ts`).
- While working, run only the tests that matter (`pnpm test src/core/<file>.test.ts`, or `-t "<name>"`).
  The full suite takes about two minutes: run it once before committing.
- Every test file gets a migrated database of its own, copied from one made at the start of the run
  (`src/test/db.ts`): the embedded Postgres by default, a real server with `TEST_DATABASE_URL` (as in CI, about a
  third faster). A test that builds demo companies goes into a `src/core/flow/demo*.test.ts` file; those start first.

## Commands

- `pnpm dev` runs locally (embedded Postgres under `.data/` without `DATABASE_URL`; `DEV_AUTH=1` adds a demo sign-in)
- `pnpm test` flow tests against business layer and MCP tools
- `pnpm typecheck`, `pnpm lint`, `pnpm build`
- `pnpm db:generate` after every change to `src/db/schema.ts` (migrations run automatically at startup).
  Never delete or regenerate files already in `drizzle/`: production has applied them. Only add new ones.

Every new function in `ops.ts` gets a case in the flow tests, `src/core/flow/<area>.test.ts`. Each test file
starts with a fresh database; `basics.test.ts` keeps the first tests on the shared workspace together because
they build on each other. A new test creates its own workspace (`ops.ensureWorkspace`) unless it belongs there.
