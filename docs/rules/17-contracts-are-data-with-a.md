# Rule 17: Contracts are data, with a library.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

17. **Contracts are data, with a library.** `src/core/contract-templates.ts` holds the library (order, stock,
customer, product, supplier, …); the Contracts page shows, edits and builds them. A contract's name is its
identity and never changes. Changing a contract does not revalidate objects saved earlier.
A contract decides what gets in, so only a human changes one that exists: an agent's `contract_save` sets
a new contract at once and turns a change into a proposal (`ops.contractPropose`) that says in words what
changes and how many existing objects would no longer fit; the human's yes applies it in `itemResolve`.
