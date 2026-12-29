# Rule 19: No connector per system; two doors for data, one door for tools.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

19. **No connector per system; two doors for data, one door for tools.** The platform never connects to a shop or
payment provider and holds no code for one provider. Mail is the one exception (rule 12): a few open protocols
behind one interface, not a connector per system, and never a reason for a shop connector. Tools are the other
(rule 38): one generic provider of many tools' sign-ins behind one interface, where a toolkit is a word and its
tools come from the provider; never code per tool, and never a way for data to bypass the two doors below. A data source (`sources` table, set up under Connections) is a door for one sender,
with the secret in its address because webhook senders cannot set headers. `POST /api/in/<secret>` takes
any shape and always accepts (`ops.rawReceive`, a repeated delivery is stored once). `POST
/api/in/<secret>/<contract>` takes `{ key, data }` in the contract's shape and answers at once, 200 or 422
with the reason (`ops.sourceDeliver`). What cannot deliver by itself the agent fetches with its own
connectors and puts in with `incoming_add`. The Sources page offers the usual systems from a catalogue
(`src/core/source-catalog.ts`): for one that can call an address, the steps to enter it there; for one that
cannot, a task for the agent to fetch from it. The catalogue is guidance in words, never code per provider.
A source's secret is also kept sealed (`secretbox`) so its address can be shown again and replaced.
An agent reads how to deliver from the platform itself (`source_guide`: address, shape, repeats, limits,
what it can do) and can set a source up (`source_add`), because it often reaches tools the platform does
not: it builds the delivery in an automation tool instead of the human. Taking a source away it can only
propose (`source_remove`, `ops.sourceRemovePropose`); a new address is created by the human alone. The address is the write secret
and is not given to a read-only access. What the guide says and what the Sources page says must agree.
A source's page is three steps with the current one open (connect, deliveries arrive, they become objects;
`ops.sourceProgress`), so it always says where the human stands and what comes next; keep new source
features inside those steps instead of adding boxes beside them.
Several sources may be the same kind of system (three shops): each has its own name (numbered on, and
never changed, because it is a key in the journal), a label for the human and a note on what is particular
about its data. The note reaches the agent in its briefing; differing payloads are handled there and in
the contract's rules, never in code per shop. Repeats are harmless by design: one object per contract and key, and
`recordUpsert` writes no new version when the data is what is already there. Each source has a ceiling of
deliveries per minute (`src/lib/intake.ts`). The explanation for humans lives on the Sources page; keep it true when the doors change.
