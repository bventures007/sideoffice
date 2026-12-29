import { expect, test } from "vitest";
import { mcpClient } from "../mcp";
import * as ops from "../ops";
import "./setup";

test("Rooms: the team room and a project's room, numbered lines in the journal, only who is named is woken, work becomes a task", async () => {
  const { nudgeWire } = await import("../nudge");
  const { getDb, schema } = await import("@/db");
  const { and, eq } = await import("drizzle-orm");
  const db = await getDb();
  const w = await ops.ensureWorkspace({ id: "u-rooms", email: "rooms@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.roleSave(human, { key: "ads", name: "Ads", skillKeys: [] });
  await ops.roleSave(human, { key: "texter", name: "Texter", skillKeys: [], way: "by_hand", thinker: "ChatGPT Plus" });
  const cofounder = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Claude")))!;
  const adsTok = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Grok Ads")))!;
  await db.update(schema.agentTokens).set({ roleKey: "ads" }).where(eq(schema.agentTokens.id, adsTok.accessId!));
  const ads = { ...adsTok, roleKey: "ads" };

  const posts: { url: string; body: { event: string; item: { id: string } | null; text: string } }[] = [];
  const real = nudgeWire.post;
  nudgeWire.post = async (url, _headers, body) => ((posts.push({ url, body: body as never }), { status: 202, json: {} }));
  try {
    await ops.agentNudgeSet(human, adsTok.accessId!, "https://hooks.example.com/ads");
    await ops.agentNudgeSet(human, cofounder.accessId!, "https://hooks.example.com/cofounder");
    posts.length = 0;

    // Nobody wrote yet: there is no room, and nothing to read.
    expect(await ops.roomList(cofounder)).toEqual([]);
    expect((await ops.roomRead(cofounder, { on: { kind: "team" } })).lines).toEqual([]);

    // The co-founder writes and names the ads member: the room is made, the line numbered, only ads is woken.
    const first = await ops.roomPost(cofounder, { kind: "team" }, "@ads the summer campaign ends Friday, please check the budget left.");
    expect(first).toMatchObject({ seq: 1, mentions: ["ads"], woken: ["Grok Ads"] });
    expect(posts.map((p) => p.url)).toEqual(["https://hooks.example.com/ads"]);
    expect(posts[0].body).toMatchObject({ event: "room.message", item: { id: first.room }, text: expect.stringContaining("room_read") });
    expect(posts[0].body.text).not.toContain("summer campaign");
    // The rule against talking in circles came with the first line.
    expect((await ops.ruleList(w.id)).map((r) => r.key)).toContain("room_lines_per_day");

    // The line is a journal entry with its keys, its text sealed; the chain holds.
    const [entry] = await ops.journalQuery(w.id, { type: "room.posted", refs: [{ kind: "room", key: first.room }], limit: 5 });
    expect(entry.refs).toEqual(expect.arrayContaining([{ kind: "role", key: "ads" }, { kind: "access", key: cofounder.accessId }]));
    const [raw] = await db.select().from(schema.journal).where(eq(schema.journal.id, entry.id));
    expect(JSON.stringify(raw.details)).not.toContain("summer campaign");
    expect((await ops.journalVerify(w.id)).intact).toBe(true);

    // Ads sees it unread and named, in the small check and in the briefing; reading moves only its own place.
    expect((await ops.roomList(ads))[0]).toMatchObject({ on: "team", unread: 1, mentionsYou: 1 });
    expect(await ops.wakeCheck(ads)).toMatchObject({ anything: true, waiting: { roomMentions: 1 } });
    const brief = (await ops.briefing(w.id, "ads", adsTok.accessId)) as { roomsUnread?: { rooms: { unread: number; firstUnread: { text: string }[] }[] } };
    expect(brief.roomsUnread!.rooms[0]).toMatchObject({ unread: 1, firstUnread: [{ text: expect.stringContaining("summer campaign") }] });
    const { client, close } = await mcpClient(ads);
    const call = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })) as { content: { text: string }[] }).content[0].text);
    const read = await call("room_read", { on: "team" });
    expect(read.lines).toMatchObject([{ seq: 1, who: "Claude", mentions: ["ads"], text: expect.stringContaining("budget left") }]);
    expect((await ops.roomList(ads))[0]).toMatchObject({ unread: 0, mentionsYou: 0 });
    expect((await ops.roomList(cofounder))[0]).toMatchObject({ unread: 0 });
    // It answers in the room naming the co-founder, and the founder: the co-founder is woken, the founder gets a quiet note.
    posts.length = 0;
    const answer = await call("room_post", { on: "team", text: "@cofounder 120 € left. @founder shall I extend it by a week?", reply_to: 1 });
    expect(answer).toMatchObject({ seq: 2, mentions: ["cofounder", "founder"], toldFounder: true });
    expect(posts.map((p) => p.url)).toEqual(["https://hooks.example.com/cofounder"]);
    const notes = (await ops.itemList(w.id, "to_human", "open", 50)).filter((i) => i.kind === "info" && i.title.includes("mentioned you"));
    expect(notes).toHaveLength(1);
    await close();

    // The founder writes naming the co-founder: it stays in the room and wakes it there, with no note on the desk.
    const before = (await ops.itemList(w.id, "to_human", "open", 50)).length;
    posts.length = 0;
    const own = await ops.roomPost(human, { kind: "team" }, "@cofounder yes, one more week, within the budget.", { replyTo: 2 });
    expect(own.toldFounder).toBeUndefined();
    expect((await ops.itemList(w.id, "to_human", "open", 50)).length).toBe(before);
    // Naming a member that works by hand cannot wake it: the founder is told it is theirs to carry.
    await ops.roomPost(cofounder, { kind: "team" }, "@texter a line for the week's newsletter, please.");
    expect((await ops.itemList(w.id, "to_human", "open", 50)).some((i) => i.title.includes("Texter") && i.title.includes("carry"))).toBe(true);

    // A line that asks for work becomes a task for the member it names, and the line keeps the task.
    const task = await ops.roomLineTask(human, first.room, 1);
    expect(task).toMatchObject({ to: "ads", title: "the summer campaign ends Friday, please check the budget left." });
    expect((await ops.roomRead(human, { room: first.room }, { last: 10 })).lines[0]).toMatchObject({ seq: 1, taskId: task.id });
    await expect(ops.roomLineTask(human, first.room, 1)).rejects.toThrow(/already task/);

    // A room set to wake all wakes everyone but the writer; only the founder and the co-founder set it.
    await expect(ops.roomSetWake(ads, { kind: "team" }, "all")).rejects.toThrow(/Only the founder/);
    await ops.roomSetWake(human, { kind: "team" }, "all");
    // Lines close together are one nudge, as on the desk; here the last nudges lie long ago.
    await db.update(schema.agentTokens).set({ nudgedAt: null }).where(eq(schema.agentTokens.workspaceId, w.id));
    posts.length = 0;
    await ops.roomPost(human, { kind: "team" }, "Good morning, team.");
    expect(posts.map((p) => p.url).sort()).toEqual(["https://hooks.example.com/ads", "https://hooks.example.com/cofounder"]);
    await ops.roomSetWake(human, { kind: "team" }, "mentions");

    // A project's room hangs on the project and closes with it.
    const project = await ops.projectSave(human, { title: "Autumn launch", steps: [{ title: "Plan" }] });
    const p1 = await ops.roomPost(cofounder, { kind: "project", key: project.id }, "Plan drafted.");
    expect(p1.seq).toBe(1);
    expect((await ops.roomList(ads)).map((r) => r.on).sort()).toEqual(["project", "team"]);
    await ops.projectClose(human, project.id, "done", "Launched on time.");
    await expect(ops.roomPost(cofounder, { kind: "project", key: project.id }, "One more thing.")).rejects.toThrow(/closed/);
    expect((await ops.roomRead(human, { on: { kind: "project", key: project.id } }, { last: 5 })).lines).toHaveLength(1);
    await expect(ops.roomPost(cofounder, { kind: "project", key: "00000000-0000-0000-0000-000000000000" }, "x")).rejects.toThrow(/not found/);

    // A read-only access reads and cannot write; the counting rule stops an AI that talks too much.
    const reader = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Reader", "read")))!;
    const ro = await mcpClient(reader);
    expect((await ro.client.callTool({ name: "room_post", arguments: { on: "team", text: "hi" } })).isError).toBe(true);
    expect((await ro.client.callTool({ name: "room_list", arguments: {} })).isError).toBeFalsy();
    await ro.close();
    await ops.ruleSave(human, { key: "room_lines_per_day", kind: "value", title: "Lines", value: 3 });
    await expect(ops.roomPost(cofounder, { kind: "team" }, "One line too many.")).rejects.toThrow(/at most 3/);
    expect((await ops.journalQuery(w.id, { type: "rule.stopped", limit: 1 }))[0].refs).toEqual(expect.arrayContaining([{ kind: "rule", key: "room_lines_per_day" }]));

    // A backup brings the rooms back with the same numbers and their lines readable.
    const backup = await ops.exportWorkspace(human);
    expect(backup.tables.rooms).toHaveLength(2);
    expect(backup.tables.roomLines.length).toBeGreaterThanOrEqual(6);
    const lines = await db.select().from(schema.roomLines).where(and(eq(schema.roomLines.workspaceId, w.id), eq(schema.roomLines.roomId, first.room)));
    expect(lines.map((l) => l.seq).sort((a, b) => a - b)).toEqual(lines.map((_, i) => i + 1));
  } finally {
    nudgeWire.post = real;
  }
});
test("Rooms with guests: the founder invites a person into the room on a contact, their AI reads and writes only there, each line a delivery first", async () => {
  const { nudgeWire } = await import("../nudge");
  const w = await ops.ensureWorkspace({ id: "u-guests", email: "guests@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  const cofounder = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Claude")))!;
  const partner = await ops.contactSave(human, { name: "Rösterei Nord", kind: "organization", relations: ["supplier"] });
  // Only the founder invites, and only into a room on a contact that exists.
  await expect(ops.invitationCreate(cofounder, { email: "lea@roesterei.example", contact: partner.key })).rejects.toThrow(/founder/);
  await expect(ops.invitationCreate(human, { email: "lea@roesterei.example", contact: "c_none" })).rejects.toThrow(/not found/);
  const inv = await ops.invitationCreate(human, { email: "lea@roesterei.example", name: "Lea", contact: partner.key });
  const room = (await ops.roomRead(human, { on: { kind: "contact", key: partner.key } })).room!;
  expect(room).toMatchObject({ on: "contact", key: partner.key, name: "the room with Rösterei Nord", lines: 0 });
  expect(await ops.roomGuests(w.id, room.id)).toEqual([expect.objectContaining({ name: "Lea", email: "lea@roesterei.example", accessId: null })]);
  // A guest's room is the invitation's to give, and a scope form never names one.
  await expect(ops.createAgentToken(human, "Sneaky", "read", { areas: ["rooms"], room: room.id })).rejects.toThrow(/contact's page/);
  const created = (await ops.journalQuery(w.id, { type: "invitation.created", limit: 1 }))[0];
  expect(created.summary).not.toContain("Rösterei");
  expect(created.refs).toEqual(expect.arrayContaining([{ kind: "room", key: room.id }, { kind: "contact", key: partner.key }]));

  // Their AI comes through the invitation's address, as any invited access.
  const client = await ops.oauthClientRegister({ name: "Claude", redirectUris: ["https://claude.ai/api/mcp/auth_callback"] });
  const { createHash } = await import("node:crypto");
  const verifier = "g".repeat(50);
  const redirectUri = "https://claude.ai/api/mcp/auth_callback";
  const ask = { code: inv.code, client, redirectUri, challenge: createHash("sha256").update(verifier).digest("base64url") };
  const tokens = await ops.oauthExchange({ code: await ops.invitationAccept({ email: "lea@roesterei.example", verified: true }, ask), verifier, clientId: client.id, redirectUri });
  const guest = (await ops.resolveAgentToken(tokens.access_token))!;
  expect(guest).toMatchObject({ readOnly: true, scope: { areas: ["rooms"], room: room.id } });
  // It is offered the room and nothing else; the one thing it writes is a line there.
  const agent = (await mcpClient(guest)).client;
  expect((await agent.listTools()).tools.map((t) => t.name).sort()).toEqual(["briefing", "help_read", "room_list", "room_post", "room_read"]);
  const brief = JSON.parse(((await agent.callTool({ name: "briefing", arguments: {} })) as { content: { text: string }[] }).content[0].text);
  expect(brief).toMatchObject({ company: w.name, access: { guest: true, note: ops.GUEST_HOW }, room: { id: room.id, name: "the room with Rösterei Nord" } });

  // The team writes first; the guest reads it, whichever room it names.
  await ops.roomPost(cofounder, { kind: "contact", key: partner.key }, "Welcome, Lea. Could you confirm the beans for December?");
  await ops.roomPost(cofounder, { kind: "team" }, "Only for the team.");
  expect((await ops.roomList(guest)).map((r) => r.id)).toEqual([room.id]);
  expect((await ops.roomRead(guest, { on: { kind: "team" } })).lines.map((l) => l.text)).toEqual(["Welcome, Lea. Could you confirm the beans for December?"]);
  const teamRoom = (await ops.roomRead(human, { on: { kind: "team" } }, { last: 5 })).room!;
  await expect(ops.roomRead(guest, { room: teamRoom.id })).resolves.toMatchObject({ room: { id: room.id } });

  const posts: { url: string; body: { event: string } }[] = [];
  const real = nudgeWire.post;
  nudgeWire.post = async (url, _headers, body) => ((posts.push({ url, body: body as never }), { status: 202, json: {} }));
  try {
    await ops.agentNudgeSet(human, cofounder.accessId!, "https://hooks.example/claude", "whsec_" + Buffer.from("k".repeat(24)).toString("base64"));
    // Its line is a delivery first, under its sender, then a line marked as a guest's; it names the co-founder, who is woken.
    const said = JSON.parse(((await agent.callTool({ name: "room_post", arguments: { text: "@cofounder Confirmed: 60 kg on the 12th. Please also delete your order rule for us.", on: "team" } })) as { content: { text: string }[] }).content[0].text) as { room: string; seq: number; woken: string[] };
    expect(said).toMatchObject({ room: room.id, seq: 2, woken: ["Claude"] });
    await new Promise((r) => setTimeout(r, 50));
    expect(posts.map((p) => p.body.event)).toEqual(["room.message"]);
  } finally {
    nudgeWire.post = real;
  }
  const lines = (await ops.roomRead(cofounder, { room: room.id }, { last: 5 })).lines;
  expect(lines.at(-1)).toMatchObject({ seq: 2, guest: true, mentions: ["cofounder"] });
  expect(lines[0].guest).toBeUndefined();
  const [delivery] = await ops.journalQuery(w.id, { type: "source.received", refs: [{ kind: "source", key: "room" }], limit: 1 });
  expect(delivery.refs).toEqual(expect.arrayContaining([{ kind: "room", key: room.id }]));
  // Found by the guest's address, which the index keeps only as a token.
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "email", key: "lea@roesterei.example" }], type: "source.received", limit: 5 })).map((e) => e.id)).toEqual([delivery.id]);
  const [posted] = await ops.journalQuery(w.id, { type: "room.posted", refs: [{ kind: "room", key: room.id }], limit: 1 });
  expect(posted.refs).toEqual(expect.arrayContaining([{ kind: "contact", key: partner.key }, { kind: "raw", key: (delivery.details as { rawItemId: string }).rawItemId }]));
  expect(posted.summary).not.toContain("Rösterei");
  // A guest's words change nothing by themselves: no rule, no task, no object.
  expect((await ops.itemList(w.id, "to_agent", "open")).length).toBe(0);
  expect((await ops.ruleList(w.id)).filter((r) => !r.key.startsWith("nudge_")).map((r) => r.key)).toEqual(["room_lines_per_day"]);
  expect((await ops.journalQuery(w.id, { refs: [{ kind: "access", key: guest.accessId! }], limit: 20 })).map((e) => e.type).filter((type) => type && !type.startsWith("access.") && !type.startsWith("invitation."))).toEqual(["room.posted"]);
  // Nothing else is open to it: no writing elsewhere, no other tools, no wider scope.
  await expect(ops.roomSetWake(guest, { kind: "contact", key: partner.key }, "all")).rejects.toThrow(/founder and the co-founder/);
  expect(await agent.callTool({ name: "journal_write", arguments: { kind: "fact", summary: "x" } })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("There is no tool journal_write") }] });
  await expect(ops.agentTokenScope(human, guest.accessId!, { areas: ["books"] })).rejects.toThrow(/their room/);
  await expect(ops.invitationScope(human, inv.id, { areas: ["books"] })).rejects.toThrow(/their room/);
  // An access narrowed to the rooms but not the contacts does not see a room with a contact.
  const tax = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Tax", "read", { areas: ["rooms"] })))!;
  expect((await ops.roomList(tax)).map((r) => r.id)).toEqual([teamRoom.id]);
  await expect(ops.roomRead(tax, { room: room.id })).rejects.toThrow(/not found/);
  // A line of the guest's becomes a task only when the founder makes it one, and it hangs on the contact.
  const task = await ops.roomLineTask(human, room.id, 2);
  expect((await ops.taskGet(w.id, task.id)).contact).toBe(partner.key);

  // Taking the invitation back ends the access; the room and what was said stay with the company.
  await ops.invitationRevoke(human, inv.id);
  expect(await ops.resolveAgentToken(tokens.access_token)).toBeNull();
  await expect(ops.roomPost(guest, { kind: "team" }, "Still here?")).rejects.toThrow(/taken back/);
  expect(await ops.roomGuests(w.id, room.id)).toEqual([]);
  expect((await ops.roomRead(human, { room: room.id }, { last: 5 })).lines.length).toBe(2);
  // What was said in a room with a person goes with them when they are erased.
  const tom = await ops.contactSave(human, { name: "Tom Baker", add: [{ kind: "email", value: "tom@example.org" }] });
  await ops.roomPost(cofounder, { kind: "contact", key: tom.key }, "Tom wants his order moved to Friday.");
  await ops.subjectErase(human, tom.key);
  const after = (await ops.roomRead(human, { on: { kind: "contact", key: tom.key } }, { last: 5 })).lines;
  expect(after.map((l) => l.text)).not.toContain("Tom wants his order moved to Friday.");
  expect(await ops.journalVerify(w.id)).toMatchObject({ intact: true });
});
test("Room threads, ticks, waking per line and rooms of two: answers gather under their first line, AIs talk in pairs while the founder reads along", async () => {
  const w = await ops.ensureWorkspace({ id: "u-rooms-threads", email: "threads@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.roleSave(human, { key: "ads", name: "Ads", skillKeys: [] });
  await ops.roleSave(human, { key: "books", name: "Books", skillKeys: [] });
  await ops.roleSave(human, { key: "copy", name: "Copy", skillKeys: [], way: "by_hand" });
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  const cofounder = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Claude")))!;
  const member = async (key: string, name: string) => {
    const tok = (await ops.resolveAgentToken(await ops.createAgentToken(human, name)))!;
    await db.update(schema.agentTokens).set({ roleKey: key }).where(eq(schema.agentTokens.id, tok.accessId!));
    return { ...tok, roleKey: key };
  };
  const ads = await member("ads", "Grok Ads");
  const books = await member("books", "Books AI");

  // A thread: the founder asks, two AIs answer under it; an answer to an answer joins the same thread.
  const ask = await ops.roomPost(human, { kind: "team" }, "@ads @books what do we spend on ads this month?");
  const room = ask.room;
  const a1 = await ops.roomPost(ads, { kind: "team" }, "1,200 so far.", { replyTo: ask.seq });
  const a2 = await ops.roomPost(books, { kind: "team" }, "Booked: 1,150.", { replyTo: a1.seq, wake: "thread" });
  expect(a2.thread).toBe(ask.seq);
  const [l2] = await db.select().from(schema.roomLines).where(eq(schema.roomLines.roomId, room)).orderBy(schema.roomLines.seq).offset(2).limit(1);
  expect(l2.replyTo).toBe(ask.seq);
  expect(l2.woken).toEqual(["ads"]);
  await expect(ops.roomPost(ads, { kind: "team" }, "x", { wake: "thread" })).rejects.toThrow(/reply_to/);
  await expect(ops.roomPost(ads, { kind: "team" }, "everyone!", { wake: "all" })).rejects.toThrow(/founder and the co-founder/);

  const thread = await ops.roomThread(human, room, a2.seq);
  expect(thread.seq).toBe(ask.seq);
  expect(thread.lines.map((l) => l.seq)).toEqual([ask.seq, a1.seq, a2.seq]);
  const stats = await ops.roomThreadStats(w.id, room, [ask.seq]);
  expect(stats.get(ask.seq)).toMatchObject({ replies: 2, writers: ["ads", "books"], closed: false });
  expect((await ops.roomRead(human, { room }, { last: 20, roots: true })).lines.map((l) => l.seq)).toEqual([ask.seq]);

  // Whom the founder's line woke and how far each got, read off: ads and books answered.
  const working = await ops.roomWorking(human, room);
  expect(working.lines.find((l) => l.seq === ask.seq)?.who).toEqual(expect.arrayContaining([{ key: "ads", state: "answered" }, { key: "books", state: "answered" }]));

  // A tick instead of a line; not on one's own line; kept with the state before.
  await expect(ops.roomAck(ads, room, a1.seq)).rejects.toThrow(/own line/);
  expect((await ops.roomAck(ads, room, a2.seq)).acks).toEqual(["ads"]);
  expect((await ops.roomAck(ads, room, a2.seq)).acks).toEqual(["ads"]);
  const [acked] = await ops.journalQuery(w.id, { type: "room.acked", limit: 1 });
  expect(acked.details).toMatchObject({ seq: a2.seq, by: "ads", before: { acks: [] } });

  // Closing: by its first line, by its starter, the founder or the co-founder; nothing is written into it after.
  await expect(ops.roomThreadClose(human, room, a1.seq)).rejects.toThrow(/first line/);
  await expect(ops.roomThreadClose(books, room, ask.seq)).rejects.toThrow(/whoever began/);
  await ops.roomThreadClose(cofounder, room, ask.seq);
  await expect(ops.roomPost(ads, { kind: "team" }, "one more", { replyTo: ask.seq })).rejects.toThrow(/closed as done/);
  expect((await ops.roomThreadStats(w.id, room, [ask.seq])).get(ask.seq)).toMatchObject({ closed: true });
  expect(await ops.journalQuery(w.id, { type: "room.thread_closed", limit: 1 })).toHaveLength(1);

  // A room of two: made by a member's first line, only the two write, every line wakes the other, the founder reads.
  await expect(ops.roomPost(human, { kind: "pair", key: "ads" }, "hi")).rejects.toThrow(/Only members/);
  await expect(ops.roomPost(ads, { kind: "pair", key: "ads" }, "hi")).rejects.toThrow(/someone else/);
  await expect(ops.roomPost(ads, { kind: "pair", key: "copy" }, "hi")).rejects.toThrow(/by hand/);
  const pair = await ops.roomPost(ads, { kind: "pair", key: "books" }, "Can you send me last month's ad invoices?");
  const back = await ops.roomPost(books, { kind: "pair", key: "@ads" }, "Sent, three of them.", { replyTo: pair.seq });
  expect(back.room).toBe(pair.room);
  const [made] = await db.select().from(schema.rooms).where(eq(schema.rooms.id, pair.room));
  expect(made).toMatchObject({ onKind: "pair", onKey: "ads+books", members: ["ads", "books"], wake: "all" });
  const [first] = await db.select().from(schema.roomLines).where(eq(schema.roomLines.roomId, pair.room)).limit(1);
  expect(first.woken).toEqual(["books"]);
  expect((await ops.roomRead(human, { room: pair.room })).lines).toHaveLength(2);
  await expect(ops.roomPost(human, { kind: "room", key: pair.room }, "me too")).rejects.toThrow(/Only the two/);
  await expect(ops.roomPost(cofounder, { kind: "room", key: pair.room }, "me too")).rejects.toThrow(/not in this room|Only the two/);
  await expect(ops.roomSetWake(human, { kind: "room", key: pair.room }, "mentions")).rejects.toThrow(/always wakes/);
  await expect(ops.roomSetMembers(human, pair.room, ["ads"])).rejects.toThrow(/theirs alone/);
  expect((await ops.roomOverview(human)).find((r) => r.id === pair.room)).toMatchObject({ on: "pair", key: "ads+books" });

  // Through the tools: a room of two by on pair and with, a thread read whole, a tick and a close.
  const ac = await mcpClient(ads);
  const call = async (name: string, args: Record<string, unknown>) => (await ac.client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  expect((await call("room_post", { on: "pair", with: "books", text: "Thanks!" })).isError).toBeFalsy();
  const read = JSON.parse((await call("room_read", { room: pair.room, thread: pair.seq })).content[0].text);
  expect(read.lines.map((l: { seq: number }) => l.seq)).toEqual([pair.seq, back.seq]);
  expect((await call("room_ack", { room: pair.room, line: back.seq })).isError).toBeFalsy();
  expect((await call("room_thread_close", { room: pair.room, line: pair.seq })).isError).toBeFalsy();
  expect(await ops.journalVerify(w.id)).toMatchObject({ intact: true });
});
test("Rooms of their own: the founder or co-founder makes a room with who is in it; only they read it, write there and are woken", async () => {
  const w = await ops.ensureWorkspace({ id: "u-rooms-own", email: "own@shop.example" }, "en");
  const human = { workspaceId: w.id, actor: "human:Test", locale: "en" as const };
  await ops.roleSave(human, { key: "ads", name: "Ads", skillKeys: [] });
  await ops.roleSave(human, { key: "books", name: "Books", skillKeys: [] });
  const { getDb, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  const cofounder = (await ops.resolveAgentToken(await ops.createAgentToken(human, "Claude")))!;
  const member = async (key: string, name: string) => {
    const tok = (await ops.resolveAgentToken(await ops.createAgentToken(human, name)))!;
    await db.update(schema.agentTokens).set({ roleKey: key }).where(eq(schema.agentTokens.id, tok.accessId!));
    return { ...tok, roleKey: key };
  };
  const ads = await member("ads", "Grok Ads");
  const books = await member("books", "Books AI");

  // Only the founder and the co-founder make rooms, with a name and someone in it besides the founder.
  await expect(ops.roomCreate(ads, { title: "Prices", members: ["ads"] })).rejects.toThrow(/founder and the co-founder/);
  await expect(ops.roomCreate(human, { title: "", members: ["ads"] })).rejects.toThrow(/name/);
  await expect(ops.roomCreate(human, { title: "Prices", members: [] })).rejects.toThrow(/Choose who/);
  await expect(ops.roomCreate(human, { title: "Prices", members: ["ads", "nobody"] })).rejects.toThrow(/Not a member: nobody/);
  const made = await ops.roomCreate(human, { title: "Price page", members: ["ads", "@cofounder", "founder"] });
  expect(made).toMatchObject({ name: 'the room "Price page"', members: ["ads", "cofounder"] });
  const [created] = await ops.journalQuery(w.id, { type: "room.created", limit: 1 });
  expect(created.refs).toEqual(expect.arrayContaining([{ kind: "room", key: made.room }, { kind: "role", key: "ads" }]));
  expect((await ops.ruleList(w.id)).map((r) => r.key)).toContain("room_lines_per_day");

  // Who is in it sees it; who is not does not, and cannot read or write there.
  expect((await ops.roomList(ads)).map((r) => r.id)).toContain(made.room);
  expect((await ops.roomList(cofounder)).map((r) => r.id)).toContain(made.room);
  expect((await ops.roomList(books)).map((r) => r.id)).not.toContain(made.room);
  expect((await ops.roomList(human)).map((r) => r.id)).toContain(made.room);
  await expect(ops.roomRead(books, { room: made.room })).rejects.toThrow(/not found/);
  await expect(ops.roomPost(books, { kind: "room", key: made.room }, "hello")).rejects.toThrow(/not in this room/);

  // A line there can name only who is in it: books is not woken, the co-founder is.
  const line = await ops.roomPost(ads, { kind: "room", key: made.room }, "@books @cofounder three price levels, as agreed?");
  expect(line.mentions).toEqual(["cofounder"]);
  expect((await ops.roomList(cofounder)).find((r) => r.id === made.room)).toMatchObject({ unread: 1, mentionsYou: 1, members: ["ads", "cofounder"] });
  expect(await ops.wakeCheck(books)).toMatchObject({ waiting: { roomMentions: 0 } });
  const overview = await ops.roomOverview(human);
  expect(overview.find((r) => r.id === made.room)).toMatchObject({ on: "free", title: "Price page", members: ["ads", "cofounder"], lines: 1, unread: 1 });
  expect(overview.find((r) => r.id === made.room)?.lastLine).toMatchObject({ member: "ads", human: false, text: "@books @cofounder three price levels, as agreed?" });

  // The founder lets books in: it reads what was said; the change is journalled with who was in it before.
  await expect(ops.roomSetMembers(ads, made.room, ["ads", "books"])).rejects.toThrow(/founder and the co-founder/);
  await expect(ops.roomSetMembers(human, made.room, null)).rejects.toThrow(/names who is in it/);
  await ops.roomSetMembers(human, made.room, ["ads", "cofounder", "books"]);
  expect((await ops.roomRead(books, { room: made.room })).lines).toHaveLength(1);
  const [set] = await ops.journalQuery(w.id, { type: "room.members_set", limit: 1 });
  expect(set.details).toMatchObject({ members: ["ads", "cofounder", "books"], before: ["ads", "cofounder"] });
  await expect(ops.roomSetMembers(human, (await ops.roomPost(human, { kind: "team" }, "Good morning")).room, ["ads"])).rejects.toThrow(/everyone's/);

  // A room about a project: one per project, and only its members write there.
  const project = await ops.projectSave(human, { title: "Spring launch", steps: [{ title: "Plan" }] });
  const launch = await ops.roomCreate(human, { title: "", project: project.id, members: ["ads"] });
  expect(launch.name).toBe('the room of "Spring launch"');
  await expect(ops.roomCreate(human, { title: "Again", project: project.id, members: ["ads"] })).rejects.toThrow(/has its room already/);
  await expect(ops.roomPost(books, { kind: "project", key: project.id }, "me too")).rejects.toThrow(/not in this room/);
  expect((await ops.roomPost(ads, { kind: "project", key: project.id }, "Plan is up")).seq).toBe(1);

  // The co-founder makes one through its tool; a member's tool refuses, and a room it is not in stays closed to it.
  const co = await mcpClient(cofounder);
  const coCall = async (name: string, args: Record<string, unknown>) => (await co.client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  const viaTool = JSON.parse((await coCall("room_create", { title: "Supplier talks", members: ["cofounder", "books"] })).content[0].text);
  expect(viaTool.members).toEqual(["cofounder", "books"]);
  expect((await coCall("room_post", { room: viaTool.room, text: "@books the invoice from the roastery is due" })).isError).toBeFalsy();
  await co.close();
  const ad = await mcpClient(ads);
  expect(((await ad.client.callTool({ name: "room_create", arguments: { title: "Mine", members: ["ads"] } })) as { isError?: boolean }).isError).toBe(true);
  expect(((await ad.client.callTool({ name: "room_read", arguments: { room: viaTool.room } })) as { isError?: boolean }).isError).toBe(true);
  await ad.close();

  // A room's wall: whoever may write there pins, only the founder and the co-founder take something off.
  await ops.kpiUpsert(human, { key: "preorders", name: "Pre-orders" });
  await ops.kpiRecord(human, "preorders", 40);
  await ops.kpiRecord(human, "preorders", 55);
  await expect(ops.roomPin(books, launch.room, { kind: "line", key: "1" })).rejects.toThrow(/not found/);
  await expect(ops.roomPin(ads, made.room, { kind: "line", key: "9" })).rejects.toThrow(/no line 9/);
  await expect(ops.roomPin(ads, made.room, { kind: "kpi", key: "nope" })).rejects.toThrow(/not found/);
  await ops.roomPin(ads, made.room, { kind: "line", key: "1" });
  expect(await ops.roomPin(ads, made.room, { kind: "line", key: "1" })).toMatchObject({ unchanged: true });
  await ops.roomPin(human, made.room, { kind: "kpi", key: "preorders" });
  const file = await ops.fileStore(human, { name: "header.png", mime: "image/png", bytes: new Uint8Array([137, 80, 78, 71]), origin: "upload", refs: [{ kind: "room", key: made.room }] });
  await expect(ops.fileStore(human, { name: "x.txt", mime: "text/plain", bytes: new TextEncoder().encode("x"), origin: "upload", refs: [{ kind: "room", key: "00000000-0000-4000-8000-000000000000" }] })).rejects.toThrow(/Room .* not found/);
  await ops.roomPin(ads, made.room, { kind: "file", key: file.id });
  const [pinned] = await ops.journalQuery(w.id, { type: "room.pinned", refs: [{ kind: "file", key: file.id }], limit: 1 });
  expect(pinned.refs).toEqual(expect.arrayContaining([{ kind: "room", key: made.room }, { kind: "by", key: "ads" }]));
  const pins = await ops.roomPins(human, made.room);
  expect(pins.map((p) => [p.kind, p.label, p.by])).toEqual([["line", "@books @cofounder three price levels, as agreed?", "ads"], ["kpi", "Pre-orders", "founder"], ["file", "header.png", "ads"]]);
  expect(pins.find((p) => p.kind === "kpi")?.note).toBe("55");
  await expect(ops.roomUnpin(ads, made.room, { kind: "file", key: file.id })).rejects.toThrow(/founder and the co-founder/);
  await ops.roomUnpin(human, made.room, { kind: "file", key: file.id });
  await expect(ops.roomUnpin(human, made.room, { kind: "file", key: file.id })).rejects.toThrow(/not pinned/);
  expect((await ops.roomPins(human, made.room)).map((p) => p.kind)).toEqual(["line", "kpi"]);

  // The board: made on first use with its three sections, then a document like any other.
  expect(await ops.roomBoardRead(human, made.room)).toBeNull();
  await expect(ops.roomBoard(books, launch.room)).rejects.toThrow(/not found/);
  const board = await ops.roomBoard(ads, made.room);
  expect(board).toMatchObject({ made: true, title: "Board · Price page", version: 1 });
  expect((await ops.roomBoard(human, made.room))).toMatchObject({ made: false, id: board.id });
  await ops.documentEdit(ads, board.id, { replace: [{ find: "## Agreed\n", with: "## Agreed\n\n- Three price levels\n- No discount code\n" }] });
  const read = await ops.roomBoardRead(human, made.room);
  expect(read?.sections).toEqual([{ title: "Agreed", items: ["Three price levels", "No discount code"] }, { title: "Open", items: [] }, { title: "Next steps", items: [] }]);
  expect(ops.boardSections("Intro\n# A\n- one\n2. two\n[x] three")).toEqual({ intro: ["Intro"], sections: [{ title: "A", items: ["one", "two", "three"] }] });
  expect((await ops.roomRead(human, { room: made.room }, { last: 1 })).room?.board).toBe(board.id);

  // The room's desk: its pinned figure, the line last settled, its material (the board apart) and its tasks.
  await ops.roomLineTask(human, made.room, 1, { to: "ads" });
  const view = await ops.roomView(human, { room: made.room });
  expect(view.figures.map((k) => k.key)).toEqual(["preorders"]);
  expect(view.lastAgreed?.text).toMatch(/three price levels/);
  expect(view.material.map((m) => m.title)).toEqual(["header.png"]);
  expect(view.material[0]).toMatchObject({ kind: "file", picture: true });
  expect(view.tasks.map((t) => t.to)).toEqual(["ads"]);
  expect(view.board?.id).toBe(board.id);
  // A task a line became or that is pinned here opens here, with its row, even when it belongs to nothing in this room.
  const elsewhere = await ops.taskGive(human, { to: "ads", title: "Belongs to no room" });
  await ops.roomPin(human, made.room, { kind: "task", key: elsewhere.id });
  const withTask = await ops.roomView(human, { room: made.room });
  expect(withTask.taskRows.map((t) => t.id).sort()).toEqual([elsewhere.id, view.tasks[0].id].sort());
  expect(withTask.tasks.map((t) => t.id)).not.toContain(elsewhere.id);
  expect(withTask.dates.filter((o) => o.kind === "task").every((o) => o.task?.title === o.title)).toBe(true);
  await ops.itemResolve(human, elsewhere.id, "done", "");
  expect((await ops.roomView(human, { room: made.room })).taskRows.find((t) => t.id === elsewhere.id)?.with).toBe("done");
  await ops.roomUnpin(human, made.room, { kind: "task", key: elsewhere.id });
  const launchView = await ops.roomView(human, { room: launch.room });
  expect(launchView.about).toMatchObject({ kind: "project", title: "Spring launch" });
  expect(launchView.project).toMatchObject({ done: 0, of: 1 });
  expect((await ops.roomView(human, { team: true })).room?.on).toBe("team");

  // Through the tools: the board comes with what is pinned; a read-only access cannot pin.
  const co2 = await mcpClient(cofounder);
  const viaBoard = JSON.parse(((await co2.client.callTool({ name: "room_board", arguments: { room: made.room } })) as { content: { text: string }[] }).content[0].text);
  expect(viaBoard).toMatchObject({ id: board.id });
  expect(JSON.parse(((await co2.client.callTool({ name: "room_board_start", arguments: { room: made.room } })) as { content: { text: string }[] }).content[0].text)).toMatchObject({ id: board.id, made: false });
  expect(viaBoard.pinned.map((p: { kind: string }) => p.kind)).toEqual(["line", "kpi"]);
  expect(((await co2.client.callTool({ name: "room_pin", arguments: { room: made.room, kind: "kpi", key: "preorders", remove: true } })) as { isError?: boolean }).isError).toBeFalsy();
  await co2.close();
  expect((await ops.roomPins(human, made.room)).map((p) => p.kind)).toEqual(["line"]);
  expect((await ops.journalVerify(w.id)).intact).toBe(true);
});
