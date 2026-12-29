# Rule 24: An agent gets in by a human's yes, or by a token a human created.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

24. **An agent gets in by a human's yes, or by a token a human created.** The server is served by one handler
(`serveMcp` in `src/core/mcp.ts`, `@modelcontextprotocol/server`): protocol 2026-07-28 without sessions, and
earlier revisions for applications that still speak them; routes resolve the access and pass the context,
tests and `toolCatalog` use the same handler through `mcpClient`.
Of the protocol's newer parts we use two. Skills (`io.modelcontextprotocol/skills`): `ops.skillDocuments`
turns the active skills into `SKILL.md` documents with their rules and guidelines, served lazily by
`skillsOf`; `skill_get` stays. Questions in the chat (elicitation by a second round of the same call,
state signed with `askState`): `desk_ask` asks a request as a form (`ops.itemAnswerInChat`, journalled
`via: "chat form"`) and an approval only as a link to the desk. What was asked of the human is answered
by the human (`itemResolve` refuses anyone else); never let a chat answer count as an approval, and never
ask a secret in a chat form. The protocol's tasks (extension `io.modelcontextprotocol/tasks`) are served
as a second door onto our own tasks (rule 31); file upload is not used. `/api/mcp` answers a request without
a valid token with a real 401 that names where to ask (`WWW-Authenticate`, resource metadata under
`/.well-known/oauth-protected-resource`). The consent flow is our own small authorization server: metadata
at `/.well-known/oauth-authorization-server`, the consent page `/oauth/authorize`, `/api/oauth/token`,
`/api/oauth/register`, `/api/oauth/revoke`; logic in `ops.ts` (`oauthApprove`, `oauthExchange`,
`oauthRefresh`, `oauthRevoke`), protocol plumbing in `src/lib/oauth.ts`. Public clients only: PKCE with
S256 is required, there are no client secrets, refresh tokens rotate. An application is known either by
registering (`oauth_clients`, which belongs to no workspace) or by the https address of its own document
(`src/lib/cimd.ts`, fetched from the public internet only). A request whose application or return address
we cannot verify is never answered by redirecting. The issuer is the bare origin and must be the same
string in the resource metadata, the server metadata and the `iss` of every answer. An approved access is
a row in `agent_tokens` like a pasted one (shown and revoked under Connections); its working tokens are in
`oauth_tokens`, hashed, and run out. The yes is journalled (`access.approved`), and so is the access that
follows from it. A team member has an address of its own (`/api/mcp/<role key>`, listed under Connections): an
application that asks there is approved as that member (`agent_tokens.role_key`, shown on the consent page),
and `ctxForRole` decides at that address; the address only narrows who the access works as, the yes is
still the human's. Only a human approves, and only on the consent page; never add a way for an agent or an
address parameter to grant access. Pasted tokens stay, for agents that take a static token. Which build answers is `buildInfo` (`src/lib/build.ts`: the commit and time the deploy job writes into `build-info.json`, else "dev"): it is the `serverInfo` version, and the briefing names it with the number of tools that access is offered, which AI & access shows per access too (`toolsOffered`), so an AI whose app holds an old tool list notices. The briefing is small by default and hands the rest out as parts (`briefingCut` in `src/core/briefing-parts.ts`, `briefing` with `part`, or "all"), because an AI's app may cut a long tool result; a new key of the briefing goes into a part unless it is work to do now (`usage`, the ask to tell its own allowance with `work_report`, stays in the small briefing: a limit has to be told the moment it is hit, rule 2); a part too long for one answer comes a page at a time with every item whole (`pageWhole`, `cursor`/`nextCursor`). For the same reason the agent's long lists come a page at a time (`src/core/paging.ts`: `limit`, `cursor`, `nextCursor`, long texts cut unless `full`); a new list tool takes `pageArgs` and builds its page with `pageFit`, which makes the page as large as fits so `fitAnswer` never drops an item past `nextCursor`, and no tool answer is longer than `ANSWER.maxBytes` (`fitAnswer` in the `tool()` wrapper cuts texts, then the longest lists, and says so in `_cut`; a text under the key `do`, what the AI is told to do about something, is never cut (`UNCUT_KEYS`), or the AI would see a gap and not what to do; what a tool's answer must carry whole, the briefing's instructions, is named in `FIT` in `mcp.ts`, with how to ask for less, and the rest is fitted around it, a key a briefing part has whole left out whole before any text is cut (`elsewhere`, `briefingPartOf`); dates are made text before anything is cut). **A new access gets the core tools** (contracts, `record_save`, rules, `kpi_define` and `project_save` among them, so an
AI makes its own kinds of data and rules without opening a group, and the documents to read, make and change piece by piece; the short briefing carries `hardRules`, the
behaviours and armed checks no skill brings, and says that a tool not in the app's list runs through `tools_more` with
`call`) (`agent_tokens.tools`, `src/core/tool-profile.ts`: `CORE_TOOLS`, the two calls and a working day; the consent page and a pasted key pass `NEW_ACCESS_TOOLS`), an access made before keeps every tool, and the human switches either way under AI & access (`agentTokenTools`, journalled `access.tools_set` with `before`). The AI opens further groups (a tool's prefix) itself with `tools_more` (`toolsOpen`, journalled `access.tools_opened`), only of the tools that access may have anyway (`mayHave` in `buildMcpServer`, after every other filter); since an application may keep the tool list it was first given, `tools_more` with `call` runs any tool the access is offered by name, through the same handler and checks as a direct call; while the start runs alongside, a core access is offered the move profile instead (`MOVE_TOOLS`, `move` set by `toolsWhile` in `resolveAgentToken`, never stored); a tool an access is not offered answers with the group to open (the `tools/call` override in `buildMcpServer`), since the server is stateless and sends no `list_changed`; the same application connecting again (client id or name, same member) keeps the groups its last access opened (`oauthExchange`); a narrowed access, a guest, a worker, the advisor and support have no profile and nothing to open (decision 4). **The blocklist.** The founder may name what must never be written into the office (`workspaces.blocklist`, sealed, at most `BLOCKLIST.max`, `blocklistSet`, human only), each typed once and recognised on saving as a date, email, phone or text (`blockKind`), found in its usual spellings (`blockFound`: dates in every common form, Gmail without dots and +tags, phones by their digits without country code or national 0); never patterns of the founder's. It is journalled (`workspace.blocklist_set`) by kind and keyed digest only, with the list before likewise, because every AI may read the journal. The `tool()` wrapper asks `blockCheck` before every tool not in `READ_ONLY`: a call whose arguments contain an entry is refused and journalled `blocklist.stopped` with the tool and the entry's number, never its text. An AI proposes entries with `rule_blocklist_propose` (`blocklistPropose`, exempt from the check: the values wait sealed in the desk item's `setupChange` `blocklist.add`, shown on the founder's desk alone by `blocklistProposalOpen`, never to support; the yes adds them in `itemResolve`); the move's rule asks the sync agent to collect them from the bots. The briefing says that a list is set, never what is on it; not in backups. Where an access is
nudged (rule 14) is set by the human alone, under Connections or by their yes to what the AI proposed for its own access (`timetable_wake` with `url`); an agent can neither set nor read it. The one exception is MCP events (ChatGPT's profile of the events extension): an AI's own application subscribes with `events/subscribe` at a callback that must echo a signed challenge first (`eventCallbackCheck`, `eventVerify`), kept in `event_subscriptions` (`eventSubscribe`, `eventUnsubscribe`, `EVENTS` limits, journalled with the host only, left out of backups), and `nudgeAfterCommit` delivers each nudge there too (`eventSend`, Standard Webhooks with `X-MCP-Subscription-Id`), never with more than a nudge carries. The same AI connected again (same application name, same member, not narrowed) takes over how its old access was woken once it has worked `WAKE_MOVE.afterMinutes` and the old one has not called since it came (`wakeCarryOver`, run by the nudge tick before anyone is nudged): the address with its secret and bot, the reported rhythm and, if the old one was chosen, the choice; the old one keeps none of it, journalled `access.wake_moved` with both before (the host only). The founder set the address for that AI, not for one connection of it; two accounts that both keep working are never touched.
**Switching the AI.** Several AIs may be connected as the co-founder at once; the human may choose the one it
thinks with now (`workspaces.primaryAccessId`, `ops.cofounderSwitch`, journalled `cofounder.switched`), for
instance when one AI's allowance is used up. Everything the co-founder knows lives here, so nothing moves:
the chosen AI's briefing lists what to take over, read off what is there (`cofounderTakeOver`: being woken in
its own app, routines whose `runsIn` names another AI, members silent since the switch, unreported runs),
the others are told to stand by (`STAND_BY`, an instruction, not enforced), and a nudge for the co-founder
reaches only the chosen one. A team member whose own AI comes through its own address (`agent_tokens.role_key`, or a key made for it,
`roles.tokenId`) carries its routines (`membersCarried`): the co-founder's briefing marks them `carriedBy`, and
`runStart` refuses a co-founder's access for them (`carriedElsewhere`), so a product bot may think with ChatGPT
while the co-founder thinks with Grok and nothing runs twice; read off the accesses, never stored. What lives only in a conversation is handed on through the knowledge entry
`handoff` ("Where I left off"), which every briefing of the co-founder asks to keep current. A new account of the same AI is not a switch between two AIs: the founder says so with `aiAccountChange` (rule 14), which switches to the new access, revokes the old ones and starts the rebuild; `cofounderTakeOver` then leaves the routines to the rebuild, and after a plain switch between two accesses of the same app (same client name) it no longer counts routines as the new access's own by that name.
**An access can be narrowed to some areas** (`agent_tokens.scope`, `src/core/access-scope.ts`), for someone
else's AI such as a tax advisor's: the areas are the navigation's, each a set of tool prefixes
(`ACCESS_AREAS`), and `buildMcpServer` offers such an access only the reading tools of its areas, `help_read`
and a briefing of its own (`scopedBriefing`); skills and the protocol's tasks only with their areas. It is
always read-only (one exception: a guest, rule 37, writes lines in its one room, `scopeWrites`), never nudged, ends by itself on `until` (`resolveAgentToken`, `oauthRefresh`), and is never the
co-founder (`listAgentTokens` leaves it out unless asked for `all`). Only a human sets it, on the consent page
or under Connections (`oauthApprove`, `createAgentToken`, `agentTokenScope`, journalled `access.scoped` with the
scope before), or ahead of time in an invitation (`invitations`, `invitationCreate`): a person's email address
and the scope. The invitation's own address (`/api/mcp/i/<code>`, `inviteOfResource`) leads to a consent page
where that person, signed in with that address as the sign-in provider vouches for it and with no company of
their own, only accepts (`invitationAccept`, actor `guest:<address>`); the code alone opens nothing. Taking it
back (`invitationRevoke`) ends its access; an invited access never widens to everything. The journal is no area but the history of the others (`JOURNAL_AREAS`): a scoped access reads
only the entries about what it may see (`journalScopeWhere` in `journalQuery`, `journalSearch`, `journalTrace`,
which then leaves out the deliveries behind them; a removed object's entries count by the date they carry), because an entry holds a full object; a new kind of entry
that belongs to such an area joins it there. A new tool prefix goes into an area.
Within its areas a scope may name mailboxes (by address), contracts and a period (`from`, `to`); the read
functions take the scope and filter in the query (`recordQuery`, `mail*`, `fileList`/`fileGet` through
`fileScopeWhere`, `document*`, `budget*`): mail by date and from the archive only, objects, files and
documents by `createdAt`, objects by the date their contract declares as the key `day` (else `month`, else
`createdAt`; `recordInPeriod`), budgets by month, a file that is mail only from its mailboxes. Which date counts
for a kind of object is its contract's refs, never code: a library contract with a date that counts declares it. What lies outside
answers as not found. A new read tool of Mail, Records, Files, Documents or Budget passes `ctx.scope` on.
