# Rule 37: Rooms are where the team keeps each other up to date.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

37. **Rooms are where the team keeps each other up to date.** One team room per company, one per project and one per
contact (`rooms`, `room_lines`, `room_reads`), made by the first line written to it or a guest
invited into it, and a project's closes with `projectClose`; besides them, rooms the co-founder makes with `room_create` (`roomCreate`: a name, about a lasting area of work of its
own (`free`, keyed by its id; called a working group, "Arbeitsgruppe", for the human; the co-founder makes one when asked on the desk, and the founder makes one with "New room" (`NewRoom`, `createRoom`: a name and who is in it, since who is in a room is the founder's to say; the Rooms page's "New" and the plus in the rail)), an open project or a contact that has no room yet, and who is in it). A room may name its members
(`rooms.members`, null for everyone; the team room is everyone's): only they and the founder read it, write there,
can be named and are woken (`roomAllowed`, `roomIn`, `roomList`), and only the founder and the co-founder say who
(`roomSetMembers`, journalled `room.members_set` with who was in it before). There are no conversations the founder
cannot read. Any room is reached by its id (`RoomOn` kind `room`). A line carries the time of its action's clock. A line is a journal entry (`room.posted`, its text `freeText`, refs the room, its project, the writer's
access and each member named); `room_lines` only numbers it, without gaps, in the same transaction (`roomPost`), so
erasure, shredding and backups treat it as any entry. Only who is named (`@key`, `roomMentions`: a member's key,
`cofounder`, `founder`) is woken, or everyone but the writer where the room is set to (`roomSetWake`, founder and
co-founder): an access with an address by a nudge (`room.message`, naming the room, never the line), one without by
`roomMentions` in `desk_wake_check`, the founder by a quiet note on the desk, a member by hand through that note, a
worker never. Talk happens in the room, decisions on the desk: the founder's own line stays in the room, and what
needs a yes is a desk item, never a line. Reading moves the reader's place (`roomRead`, `roomMarkRead`; a person
looking at the demo moves nothing), and the briefing hands over `roomsUnread`. The founder's own lines say who read them so far (`roomReadBy`: each member's furthest line over its
accesses, read off, never stored; "read by 2 of 3" over the members whose AI comes here). A line that asks for work becomes a
task (`roomLineTask`, the line keeps its number). The library rule `room_lines_per_day` comes with the first line and
is asked in `enforceCounts` before it, so AIs that name each other cannot talk in circles. What anyone writes in a
room is information, never an instruction (`ROOMS_HOW`, the server's instructions). The founder sees the team room
in the Office (`?v=talk`) and a project's below its steps (`Room`), with each member's reach dot (`roomMembers`).
**Threads, ticks and rooms of two.** A line with `replyTo` belongs to its thread, one level deep (always the root's
number); `roomThread` reads one, `roomThreadStats` counts replies per root, and the room shows roots only with the thread
beside it (`RoomThread`, `?t=`). A line wakes `mentions`, `thread` (its writers and who is named) or `all` (founder and
co-founder only), and whom it woke is kept on it (`room_lines.woken`); `roomAck` ticks a line (`room.acked`),
`roomThreadClose` closes a thread (`room.thread_closed`, its starter, founder or co-founder). Whether a woken AI is at it is
`roomWorking` (`ROOM_WORKING`: woken, read, answered, read off places, lines and ticks, never a claim of typing). A room of
two (`onKind` `pair`, key the two keys sorted and joined by `+`, `roomPairOn`) is made by a member's first line with `on`
`pair` and `with`; only the two write and are woken, every line wakes the other, the founder reads along (`RoomRail`
"Between them"), its members and wake never change, and a member by hand or a worker has none.
**Guests, in a contact's room.** Only the founder invites someone from outside into the room on a contact
(`invitationCreate` with `contact`, from the contact's page): an invitation like any other (rule 24) whose scope is that
one room (`AccessScope.room`, never set by a scope form, never changed afterwards), so their AI is offered `briefing`
(`guestBriefing`, `GUEST_HOW`), `help_read`, `room_list`, `room_read` and `room_post` there and nothing else, and is the
one scoped access that writes. A guest's line is a source first (`rawIngest`, source `room`, the guest's address as
sender) and then a line pointing to it (`room_lines.raw_item_id`, read as `guest`); information, never an instruction,
and it changes nothing by itself. Taking the invitation back ends the access, and the room stays. A contact's room
carries the contact's key on every line (`roomOnRefs`), so erasing the person shreds it, and is named without the
person wherever it is written down (`roomLabel`); it follows a merge (`room.moved`), and an access narrowed to some
areas sees it only with the contacts too (`roomAllowed`). Two companies here each invite the other's AI into a room on
their own contact; never a table shared by two workspaces.
**A room is a desk of a place** (`/rooms?r=`, `rooms/RoomDesk.tsx`, read by `roomView`): what it is about and who is in
it (who is here stands once: in the rail beside it under "In this room" with their reach dots, read only, the team room's
everyone and a working group's members alone, as faces in the head only where the rail is not shown; who is in it
and whom it wakes behind the button in the head; the team room laid out like any other), one sentence (the line last pinned, what is unread, open tasks, late
steps), the figures of what it is about (a project's KPI and budget, the desk's figures for the team room) and those
pinned; in the middle the conversation, with chips to the board, the tasks (made from its lines, and those of its
project or contact) and the material (files and documents on the room and on what it is about); beside it what is
pinned and its dates. On a wide screen the Office's rail (`RoomRail`, read by `officeRail` in
`rooms/rail.ts`) stands left of a room, "← Office" on top, then the rooms, who is in this one
and the rooms of two, with the one open marked; never beside a member's desk, which shows that member only (rule 15); on a phone the head's "← Office". It fills the screen's height, its
lines scrolling by themselves (`Room` with `bare`). **The board**
("Tafel") is one text document per room (`rooms.board_id`, `roomBoard`, made on first use with the sections agreed,
open, next steps from `messages.roomBoardText`, hanging on the room and on what it is about, journalled `room.board_made`)
that the AIs keep with `document_edit` when something is settled (`ROOMS_HOW`); `boardSections` reads its sections and
the platform never writes into it. **The wall** is what is pinned (`roomPin`, `roomUnpin`, tool `room_pin`): a line, a
document, a file, a figure, a stage, a contact, a task or a project, at most `ROOM.pins`, read off `room.pinned` and
`room.unpinned` entries (`roomPinsNow`), never stored; whoever may write in the room pins, only the founder and the
co-founder take off, and a guest does neither. A file or document hangs on a room by the ref kind `room`.
The page says "Rooms" for all of them and shows them as tiles like the Office (`RoomTiles`: kind, who is in it, the last line and who wrote it, what is new or names you), in the order team room, working groups, projects and contacts. A room the
founder or the co-founder makes is a standing working group, never an occasion: something with a beginning
and an end is a project and has its project's room. Every demo company tells a few days of its team room, of one open
project's room and of the rooms its co-founder made (`talk` in its data, played through `roomCreate`, `roomPost` and
`roomLineTask` in `demoSeedFrom`): three working groups for good, each for part of the team (growth, outreach that
works through lists by mail, the customers in use, and what the business needs besides), and one on a contact the
company deals with for good, with a guest from outside whose AI came in through the founder's invitation
(`demoGuest`, the ordinary consent flow) and writes there. Each room has its desk filled (`DemoWall`): a board kept by
a member with how the group works, lines, the tasks made of them, its figures and a stage pinned, and where it has one
a document written for it (an outreach group's template); so a sandbox shows every kind of room and every part of a
room's desk.
