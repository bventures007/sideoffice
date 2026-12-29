# Rule 29: Collections make a co-founder one for a kind of business; the engine is the same for all.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

29. **Collections make a co-founder one for a kind of business; the engine is the same for all.** A company
has exactly one (`workspaces.pack`, `src/core/packs.ts`: `commerce`, `growth`), chosen when the company is made (the first
collection on offer for the one-sentence start, an answer for `hire`) and then fixed. A collection is libraries, never code paths: team, skills, KPIs, rule
suggestions, knowledge, kinds of objects, systems, the answers `hire` takes and the lines they add to the
plan. Library entries carry `pack` (none = commerce, `"all"` = every collection); the global libraries hold
all of them with keys unique across collections, so what a company HAS stays valid by key, and what it is
OFFERED is narrowed with `inPack(…, workspace.pack)` on every page and in every tool, with one exception: skills.
The skill library is offered whole (`skillLibrary`, to the agent through `skill_templates`, the company's own
kind first), because a collection says what a company starts with, not what it may take; a
skill of another collection brings its contracts by name, including those its steps name (`skillAddTemplates`).
Above it, `skillSuggestions` names a few with why, counted from the answers `hire` was given and KPIs off target,
never thought up; a skill described in a sentence is a task for the co-founder (`skillDictate`). A new collection is
a file like `pack-growth.ts` plus its entry in `PACK`; what the answers add to or take from the standard set is data too (`PACK[…].shape`, read by
`shaped`: a tap answer, a system group tapped, or none of a group). If a collection needs an
`if (pack === …)` outside `hire`, the engine is missing something general, so add that instead. Areas
(`KPI_CATEGORIES`) are the union of all collections' areas; a company sees its own (`PACK[…].areas`).
Growth is the collection on offer to everyone; commerce is marked `preview` while it is tried further. The
public pages (library, documentation facts, sitemap, `llms.txt`) describe `PUBLIC_PACK` (growth) and never commerce:
no shop, order, stock, shipping or ERP examples in public texts.
A collection marked `preview` is for the operators only (`isAdmin`); the one-sentence start takes the first
collection on offer.
