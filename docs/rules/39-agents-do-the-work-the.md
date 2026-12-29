# Rule 39: Agents do the work; the human looks in and decides.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

39. **Agents do the work; the human looks in and decides.** The office is built for the agents that work in it. Making,
keeping, correcting and moving the company's working data (documents, objects of contracts, contacts, projects,
tasks between members, timetable entries, skills, knowledge, team members, rooms, KPIs, accounts, journeys and their
stages, sources and contracts) is the agents' work, done through MCP tools; where an agent lacks a tool for such work
(saving many objects at once, changing only the fields given), the tool is what is built, never a form for the human.
The human looks in: pages are built to be read at a glance, to show what an agent does and how things stand. What is
wrong the human says to the AI (a task on the desk, or a note on the thing itself that becomes a task with its key:
`noteOn`, `NoteToAi` under an object in Lists, a document and a contact),
instead of fixing it by hand. Deciding stays the human's, and that is control, not work: approvals, rules, budgets,
KPI paths, accesses and invitations, mail routes, erasure, what may never be written (`blocklist`). So a page offers
the human a button that adds or edits only for a reason, one of: (1) it is a decision only the human makes (above);
(2) only the human can do it (a file from their own device, signing in elsewhere: a mailbox, a tool, WhatsApp);
(3) it gives the AI work (a task); (4) it chooses what the human looks at (the desk's figures, a view). Anything
else is not offered as a button, however small: a new human-only way to enter working data needs that reason
written next to it. Forms that exist for such data stay as a fallback until they are removed and are not extended.
