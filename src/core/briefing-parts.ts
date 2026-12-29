// The briefing is small by default: what to do now, and a list of parts to fetch with briefing({ part }).
// An AI's client may cut a long tool result (one cut at 20 KB was seen), so the whole report never comes at once;
// part "all" is cut like any answer (`fitAnswer`). The parts are cut from the same report, so nothing is computed twice or differs.

export const BRIEFING = {
  // Long texts in the small briefing are cut here; the part they belong to has them whole.
  textChars: 400,
  planChars: 1500,
  // At most this many entries of a list in the small briefing; the part has them all.
  listItems: 10,
} as const;

// Each part names the keys of the briefing it holds and one line on what it is for.
export const BRIEFING_PARTS = {
  plan: { keys: ["mandate", "business", "youAre"], about: "The plan in full (the small briefing has its start), what the business sells and what kind of co-founder you are." },
  tasks: { keys: ["openTasksFromHuman", "tasksFromYourTeam", "tasksYouGave", "questionsFromYourTeam", "overdueTasks", "handovers"], about: "Every open task with its whole text, what you gave and its results, questions from the team, overdue tasks and handovers." },
  experience: { keys: ["experience", "lessonsDocument"], about: "What the last thirty days say: declined, agreed but open, rules that stopped work, runs and their reports." },
  timetable: { keys: ["dueFromTimetable", "carriedByMembers", "takenOver", "comingUp", "missedRoutines", "duplicateRoutines"], about: "What is due and coming in the timetable, runs left unreported, routines missed, dates of the next fourteen days." },
  projects: { keys: ["projects"], about: "Open projects with their next step, money and figure." },
  budget: { keys: ["budget"], about: "Money this month per budget: limit, spent, committed, planned, left, forecast." },
  skills: { keys: ["skills"], about: "The active skills with one sentence each; load one with skill_get." },
  team: { keys: ["team", "yourRole"], about: "The team's members and their skills, and who you are in it." },
  rules: { keys: ["rules"], about: "The rules that hold for all work (a skill's own come with skill_get)." },
  accounts: { keys: ["accounts", "passwords", "connectedTools"], about: "The company's accounts at other services, where sign-ins are kept, and the toolkits granted to you." },
  data: { keys: ["sources", "waiting", "pendingRawItems", "contracts", "movedHere"], about: "Where data comes from, what arrived and waits, the kinds of objects (contracts), and what moved into the office from elsewhere for good (movedHere)." },
  mail: { keys: ["newMail", "newMailMore", "mailWithTeam"], about: "New mail to read, mail with the team." },
  figures: { keys: ["kpis", "kpisStale", "kpisUnmeasured", "journey"], about: "The KPIs with their latest value and target, those whose value is older than usual, those no skill measures, and the customer journey." },
  contacts: { keys: ["contacts"], about: "The address book in counts, and suggestions." },
  rooms: { keys: ["roomsUnread"], about: "The rooms with unread lines, the first of them, and how rooms are used; read one with room_read." },
  journal: { keys: ["recentJournal"], about: "The latest journal entries." },
  account: { keys: ["package"], about: "What the package still allows this month, and credits." },
  grow: { keys: ["buildOuts"], about: "What would make the co-founder better and is missing." },
} as const;

export type BriefingPart = keyof typeof BRIEFING_PARTS;
export const BRIEFING_PART_NAMES = Object.keys(BRIEFING_PARTS) as [BriefingPart, ...BriefingPart[]];

type Brief = Record<string, unknown>;

// The keys of the small briefing that stand for a part's own (counts and shortened lists).
const SMALL_KEYS: Record<string, BriefingPart> = { dueNow: "timetable", handoversAnswered: "tasks", waitingRawItems: "data", openTasksFromHumanMore: "tasks", tasksFromYourTeamMore: "tasks", questionsFromYourTeamMore: "tasks" };

/** The part of the briefing that has a key whole, or none (what is said only in the small briefing). */
export function briefingPartOf(key: string): BriefingPart | undefined {
  return SMALL_KEYS[key] ?? BRIEFING_PART_NAMES.find((p) => (BRIEFING_PARTS[p].keys as readonly string[]).includes(key));
}

const cut = (text: unknown, chars: number, part: string) =>
  typeof text === "string" && text.length > chars ? `${text.slice(0, chars).trimEnd()}… (whole text: briefing part "${part}")` : text;

const filled = (v: unknown) => v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0);

// The list items of a task, with long text cut.
const slimTasks = (list: unknown) =>
  Array.isArray(list) ? list.slice(0, BRIEFING.listItems).map((t) => (t && typeof t === "object" ? { ...t, ...("body" in t ? { body: cut((t as Brief).body, BRIEFING.textChars, "tasks") } : {}), ...("question" in t ? { question: cut((t as Brief).question, BRIEFING.textChars, "tasks") } : {}) } : t)) : list;

// What stays in the small briefing from a part's keys: the work to do now, cut short.
function keepSmall(b: Brief): Brief {
  const out: Brief = {};
  if (b.mandate) out.mandate = cut(b.mandate, BRIEFING.planChars, "plan");
  for (const k of ["openTasksFromHuman", "tasksFromYourTeam", "questionsFromYourTeam"]) if (filled(b[k])) out[k] = slimTasks(b[k]);
  for (const k of ["openTasksFromHuman", "tasksFromYourTeam", "questionsFromYourTeam"]) if (Array.isArray(b[k]) && (b[k] as unknown[]).length > BRIEFING.listItems) out[`${k}More`] = (b[k] as unknown[]).length - BRIEFING.listItems;
  const overdue = b.overdueTasks as { count?: number } | undefined;
  if (overdue?.count) out.overdueTasks = overdue.count;
  const due = b.dueFromTimetable as { dueNow?: unknown[]; unfinished?: unknown[]; upcoming?: unknown[] } | undefined;
  if (due && (due.dueNow?.length || due.unfinished?.length)) out.dueNow = { dueNow: (due.dueNow ?? []).slice(0, BRIEFING.listItems), unfinished: (due.unfinished ?? []).slice(0, BRIEFING.listItems), ...((due.dueNow?.length ?? 0) > BRIEFING.listItems ? { more: (due.dueNow?.length ?? 0) - BRIEFING.listItems } : {}) };
  const missed = b.missedRoutines as { routines?: unknown[] } | undefined;
  if (missed?.routines?.length) out.missedRoutines = missed.routines.length;
  // The same routine twice is work to do now and short: it goes whole, with what to do.
  const twins = b.duplicateRoutines as { groups?: unknown[] } | undefined;
  if (twins?.groups?.length) out.duplicateRoutines = { ...twins, groups: twins.groups.slice(0, BRIEFING.listItems) };
  const handovers = b.handovers as { answered?: unknown[] } | undefined;
  if (handovers?.answered?.length) out.handoversAnswered = handovers.answered.length;
  const pending = b.pendingRawItems as number | undefined;
  if (pending) out.waitingRawItems = pending;
  const mail = b.newMail as unknown[] | undefined;
  if (mail?.length) out.newMail = mail.length + ((b.newMailMore as number | undefined) ?? 0);
  const rooms = b.roomsUnread as { rooms?: { id: string; name: string; unread: number; mentionsYou: number }[] } | undefined;
  if (rooms?.rooms?.length) out.roomsUnread = rooms.rooms.slice(0, BRIEFING.listItems).map((r) => ({ id: r.id, name: r.name, unread: r.unread, ...(r.mentionsYou ? { mentionsYou: r.mentionsYou } : {}) }));
  // KPIs without a fresh value are work to do now: the first of them, with how to report one.
  const stale = b.kpisStale as { kpis?: unknown[]; how?: string } | undefined;
  const unmeasured = b.kpisUnmeasured as { kpis?: unknown[]; how?: string } | undefined;
  if (unmeasured?.kpis?.length) out.kpisUnmeasured = { ...unmeasured, kpis: unmeasured.kpis.slice(0, BRIEFING.listItems), ...(unmeasured.kpis.length > BRIEFING.listItems ? { more: unmeasured.kpis.length - BRIEFING.listItems } : {}) };
  if (stale?.kpis?.length) out.kpisStale = { ...stale, kpis: stale.kpis.slice(0, BRIEFING.listItems), ...(stale.kpis.length > BRIEFING.listItems ? { more: stale.kpis.length - BRIEFING.listItems } : {}) };
  const moved = b.movedHere as unknown[] | undefined;
  if (moved?.length) out.movedHere = { count: moved.length, how: 'These moved into the office from elsewhere for good: change them here only, never where they came from (briefing({ part: "data" }) names them).' };
  if (b.yourRole) out.yourRole = { key: (b.yourRole as Brief).key, name: (b.yourRole as Brief).name };
  return out;
}

// The small briefing, one part, or all of it ("all").
export function briefingCut(b: Brief, part?: BriefingPart | "all"): Brief {
  if (part === "all") return b;
  if (part) {
    const keys = BRIEFING_PARTS[part].keys as readonly string[];
    // The work contract goes with every answer of the briefing, whichever part is asked for.
    return { part, about: BRIEFING_PARTS[part].about, ...Object.fromEntries(keys.filter((k) => k in b).map((k) => [k, b[k]])), ...(b.workContract ? { workContract: b.workContract } : {}) };
  }
  const inParts = new Set(Object.values(BRIEFING_PARTS).flatMap((p) => p.keys as readonly string[]));
  const small = Object.fromEntries(Object.entries(b).filter(([k]) => !inParts.has(k)));
  // The parts with something in them, with their size, so the AI fetches what it needs and knows what it skips.
  const parts = Object.fromEntries(
    (Object.entries(BRIEFING_PARTS) as [BriefingPart, (typeof BRIEFING_PARTS)[BriefingPart]][])
      .map(([name, p]) => [name, p, (p.keys as readonly string[]).filter((k) => filled(b[k]))] as const)
      .filter(([, , keys]) => keys.length)
      .map(([name, p, keys]) => [name, { about: p.about, size: JSON.stringify(Object.fromEntries(keys.map((k) => [k, b[k]]))).length }]),
  );
  // The index of the parts comes first, so an app that cuts a long answer never loses it.
  return { parts: { how: 'Fetch a part with briefing({ part: "<name>" }). Every answer stays under 14 KB; a part too long for that says what was cut.', ...parts }, ...small, ...keepSmall(b) };
}

/** The desk items a briefing (or a page of one) hands over as they went out: the ones it marks as read (`itemsDelivered`). */
export function briefingItemIds(b: Record<string, unknown>): string[] {
  const ids: string[] = [];
  for (const k of ["openTasksFromHuman", "tasksFromYourTeam", "questionsFromYourTeam"]) {
    const list = b[k];
    if (Array.isArray(list)) for (const d of list) if (d && typeof (d as { id?: unknown }).id === "string") ids.push((d as { id: string }).id);
  }
  return ids;
}
