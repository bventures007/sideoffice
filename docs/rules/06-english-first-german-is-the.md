# Rule 6: English first, German is the first translation.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

6. **English first, German is the first translation.** Code, comments, commit messages, agent tool descriptions
and error messages are English. No user-visible string is hard-coded:
- UI texts: `src/i18n/en.ts` is the source, `de.ts` must satisfy its type. Client components get texts as props,
 and only plain strings: dictionary entries that are functions must be called on the server.
- Texts the platform writes itself (journal entries, starter data): `src/core/messages.ts`, in the workspace
 language (`ctx.locale`).
- One language per account. Signed in, the app speaks the language of the person's own account
 (`getLocale`: the address of a public page first, then `ownLocale`, then the request's cookie and
 browser through `requestLocale`), because that is the language the journal, the agent and everything
 added from a library are written in. A device's browser or cookie must never make the two differ; a
 new account starts in the language of the request that creates it, and only the person's own choice
 (`setLanguage`) changes it.
