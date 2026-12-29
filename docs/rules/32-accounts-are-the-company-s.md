# Rule 32: Accounts are the company's own sign-ins elsewhere, never the secrets.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

32. **Accounts are the company's own sign-ins elsewhere, never the secrets.** Every business has channels,
stores and tools, often several of one kind (two Instagram pages), so they are a list of their own
(`accounts` table, page `/accounts` in the Archive, "Konten" in German, tools `account_*`), not a
contract and not free text in Knowledge. An account says what it is (a name, the service as one lower-case
word, the handle or login name, an address), what it is for, which team members work with it (`roleKeys`)
and where its sign-in is kept (`signIn`: agent, vault, founder, unknown, with a note). Never a password,
token or code: `accountSave` refuses what looks like one, and the platform never signs in anywhere; the
agent signs in itself. The company names its password manager once (`workspaces.passwordManager`,
`passwordManagerSet`, journalled `workspace.password_manager_set`: 1Password, Bitwarden, another, none, and
the vault); an account in it names its entry there (`vaultItem`), which is where, never what. The page says
why passwords are not kept here and shows a guide per manager (`src/core/password-managers.ts`, words, never
a connection): a vault of its own, entries named like the accounts, who sees in, a user of its own for the
co-founder rather than a shared password, and passing a password to a person through the manager's own
sharing. The briefing names the manager and vault (`passwords`) with the rule never to ask for a password or
write one anywhere. The platform never reads a password manager. The page groups accounts by what they are for (`ACCOUNT_KINDS`: channel, sales, tool, other; `accountKind`: the account's own `kind`, else a guess from common service words, else other), and shows one list up to `ACCOUNTS_FLAT` accounts. Human and agent set accounts (`ops.accountSave`, only the fields given change); the
agent only proposes to take one off the list (`account_remove`, `ops.accountRemovePropose`, done by the
human's yes in `itemResolve` as a `setupChange`). A timetable entry names the accounts its work is done
with (`schedules.accountKeys`, its own even when a skill owns the entry); its runs carry them as `account`
refs (`planRefs`) and `runStart` hands them over. The briefing lists the accounts, for a member only its own
and those nobody was given. Skills name no account; the entry does, so the same skill runs once per account.
Removing a member takes it off its accounts, removing an account takes it off the entries.
