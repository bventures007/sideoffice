# Rule 43: Several companies of one person.

Part of the architecture rules in `CLAUDE.md`. The agent reads it only when the work touches it.

43. **Each company is an account of its own; a person may hold several.** `workspaces.ownerId` stays unique: one owner,
one company, in every query. A further company (`companyOpen`, `src/core/ops/companies.ts`, only for someone let in,
whose package allows further ones: Pro, rule 26; `COMPANIES.max` is only a brake) belongs to a made-up owner
(`held-<uuid>`, like the sandbox's `play-`) and carries `heldBy`, the person who opened it. The company's name at the
top of the sidebar opens the person's companies (`CompanySwitch`; the account menu at the foot holds only what is the
person's); a cookie (`COMPANY_COOKIE`,
`enterCompany`) says which one they are in, and `requireWorkspace` checks `companyHeld` on every request and returns
`held`. In it they are the founder, fully (`human:<name>`). `own` is still their own account: whatever concerns the
person takes `own`, whatever concerns the company takes `workspace`. Data, trial and AI are each company's own; the room is that of the
package of who opened it, or took it beside their own (`planFor`).

It may have a sign-in address (`signInEmail`; several may wait for one, asked about one at a time). Whoever signs in with
it, vouched for by the provider, is asked on `/join/mine` whether the company is theirs (`companyOffer`: in `requireOwn`
before an account is made; for someone who works here already in the layout, on opening a page, never inside an action).
**Never take it over unasked**: the address was typed by someone else, who keeps full access; without the question
anyone could open a company for a stranger's address and read what they put in. The yes names the company that was shown.
Yes (`companyTakeOver`) makes it theirs: their account (`ownerId`), for which an empty one makes way (as in rule 41), or,
when they have an account in use, a further one beside it (`takenBy`). No (`companyDecline`) takes the address away. The
opener's own address needs no yes and is not kept. The switch goes one way: whoever took it over never sees the opener's
others. They see who opened it under Settings › Company and end that (`companyRelease`).

A further company nobody signed in to is deleted by who opened it (`companyRemove`); once taken over, only by who
took it over. An account that still holds a company nobody else can open cannot be deleted before it (`companiesLetGo`);
one someone took over carries on without its opener, and one taken over goes back to its opener when the account it was
taken into goes. `heldBy`, `takenBy` and `signInEmail` are the account's, never in a backup, and a backup is put
back into an account of its own, never into a further company. The phone app switches between them
as well but opens none, and a person's phone hears about all of theirs (rule 36).

Two companies in one AI must not mix: the desk's first task then names the sync bot after the connector ("SideOffice
<company> Sync") and says to leave the other businesses out (`t.companies.several`). The consent page shows the company,
offers the others, and refuses a yes given for a company the person has since switched away from.
Journalled: `company.opened`, `company.address_set`, `company.taken_over`, `company.released`, `company.handed_back`.
