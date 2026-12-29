# Rule 18: Apps are views you add, from a store.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

18. **Apps are views you add, from a store.** An app (`src/core/apps.ts`, page `/apps`, the tab Apps of Settings: "your apps", then "more apps")
is added per workspace (`workspaces.apps`, `ops.appSetEnabled`) and then appears in the sidebar under Today,
after its own pages. Its icon comes from `src/components/AppIcon.tsx`. An app has no data of
its own: it reads the journal and the current state and shows them for one purpose. Its pages redirect to
`/apps` while it is off. The lists of objects (`/books`, "Lists"/"Listen") were the first app and are now a page of the
Archive (rule 15), there for every workspace (`requireBooks`) and linked to from everywhere an object is named: objects per contract, and for one object
its content, its versions (`recordHistory`), what shares a key with it (`recordLinked`) and its files. Field order comes
from the contract library, because Postgres does not keep the order of a stored schema. What a field is
called for a human, and what its fixed values mean, comes from `src/core/field-labels.ts` (`fieldLabel`,
`valueLabel`; an expense's category by the name of its budget): a schema's field names are for the agent
and the database and are never shown raw where the library knows a name. A new field or fixed value of a
library contract gets its label there in both languages (a test fails otherwise); a field of a company's
own contract is shown under its own name. The mail archive (`/mail`) was an app too and is now a fixed page of Today (rule 15). The apps: `sources` (`/data`, incoming raw data and the state
check, for a look under the hood) and `tools` (`/tools`, every MCP tool as agents are offered it, read
from the server through `toolCatalog`, never from a second list). What a
human rarely needs by hand is an app, not a fixed menu entry.
