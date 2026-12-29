# Rule 21: Translations are data.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

21. **Translations are data.** How a source's payload becomes an object of a contract is a translation
(`mappings` table, language in `src/core/mapping.ts`): take a field, join texts, make a number, translate
a value, walk a list, nothing more. An agent writes it once (`translation_test`, `translation_propose`); with the
human's yes the platform applies it to every delivery of that kind as it arrives (`translateRaw` in
`rawReceive`), through `recordUpsert` like any other save, so contract, rules and journal hold. A delivery
that does not come out valid is never lost: it stays waiting for the agent with the reason on it. Do not
grow the language into a programming language, and never add a converter in code for one provider; what
the language cannot say stays with the agent. Only a human switches or removes a translation; an agent
proposes it (`translation_switch`, `translation_remove`, `ops.mappingChangePropose`) and the yes does it
in `itemResolve`.
