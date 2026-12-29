/**
 * What an access may see, when the human lets in an AI that is not the co-founder (a tax advisor's Claude): the
 * areas of the navigation it is offered, and the day it ends. An access without a scope is the co-founder and
 * sees everything its `read`/`write` allows. A scoped access only reads.
 *
 * An area is the tool prefixes of one page of the navigation (rule 10 names tools after it). Tools of an area
 * not in the scope are not offered at all (`buildMcpServer`), so that AI never sees them. The journal is no area
 * of its own: it is the history of the areas, and a scoped access reads only the entries about what it may see
 * (`JOURNAL_AREAS`).
 */
export const ACCESS_AREAS = {
  desk: ["desk"],
  schedule: ["timetable"],
  projects: ["project"],
  sparring: ["sparring"],
  documents: ["document"],
  files: ["file"],
  contacts: ["contact"],
  rules: ["rule", "plan"],
  journey: ["journey"],
  skills: ["skill"],
  brain: ["knowledge"],
  team: ["team"],
  rooms: ["room"],
  accounts: ["account"],
  kpis: ["kpi"],
  budget: ["budget"],
  books: ["record"],
  mail: ["mail"],
  sources: ["source", "incoming", "translation"],
  contracts: ["contract"],
} as const satisfies Record<string, readonly string[]>;

export type AccessArea = keyof typeof ACCESS_AREAS;
export const ACCESS_AREA_KEYS = Object.keys(ACCESS_AREAS) as AccessArea[];

/** Offered to every scoped access: the documentation, and a briefing cut to its scope. */
const ALWAYS = new Set(["help_read", "briefing"]);

/**
 * The journal is no area of its own: it is the history of the others. An access with one of these areas reads the
 * entries about what it may see in them (`journalScopeWhere`); the history of other areas is not cut out yet, so
 * they bring no journal.
 */
export const JOURNAL_AREAS: readonly AccessArea[] = ["books", "files", "documents", "mail"];

/** Starting points for the form, never stored as such: what is stored is the areas. */
export const ACCESS_TEMPLATES = {
  tax: ["books", "budget", "files", "documents", "mail"],
} as const satisfies Record<string, readonly AccessArea[]>;

export type AccessScope = {
  areas: AccessArea[];
  /** The moment the access ends by itself (ISO); absent = until the human takes it away. */
  until?: string;
  /** With Mail: the mailboxes it may search and read, by address. Absent = every mailbox (as scopes before it). A mailbox connected later is not in a list. */
  mailboxes?: string[];
  /** With Records: the contracts whose objects it may read. Absent = every contract. */
  contracts?: string[];
  /** The period it may see, days in UTC, both included: mail by its date, objects by the date their contract declares as key `day` or `month` (else the day they were made), files and documents by the day they were made, budgets by month. */
  from?: string;
  to?: string;
  /**
   * A guest's access: the one room (by id, a room on a contact) it reads and writes in, and nothing else. Its areas
   * are only `rooms`; it is the one scoped access that writes, and only `room_post` in that room (`scopeWrites`).
   */
  room?: string;
  /**
   * A coach's access (rule 41): besides reading its areas it writes in sparring, and nothing else (`scopeWrites`).
   * Set only when a company is taken over from its coach, never by a scope form.
   */
  coach?: true;
};

export type ScopeInput = { areas: string[]; until?: string | null; mailboxes?: string[] | null; contracts?: string[] | null; from?: string | null; to?: string | null; room?: string | null };

/** What a guest in a room may change: writing a line there. Every other scoped access only reads. */
const GUEST_WRITES = new Set(["room_post"]);
/** What a coach's access may change: the record of a sparring. */
const COACH_WRITES = new Set(["sparring_plan", "sparring_start", "sparring_note", "sparring_capture", "sparring_close"]);
export const scopeWrites = (scope: AccessScope | null | undefined, tool: string) => Boolean((scope?.room && GUEST_WRITES.has(tool)) || (scope?.coach && COACH_WRITES.has(tool)));

/** Whether a tool is offered to an access with this scope. */
/** What a guest is offered besides the briefing and help: its room's lines, and writing there. */
const GUEST_TOOLS = new Set(["room_list", "room_read", "room_post"]);

export function scopeOffers(scope: AccessScope, tool: string) {
  if (ALWAYS.has(tool)) return true;
  if (scope.room) return GUEST_TOOLS.has(tool);
  const prefix = tool.split("_")[0];
  if (prefix === "journal") return scope.areas.some((a) => JOURNAL_AREAS.includes(a));
  return scope.areas.some((a) => (ACCESS_AREAS[a] as readonly string[]).includes(prefix));
}

/** Whether a scoped access has run out. */
export const scopeEnded = (scope: AccessScope, now = new Date()) => Boolean(scope.until && new Date(scope.until).getTime() <= now.getTime());

/**
 * A scope from what a form or a caller gives: known areas only, in the order of the navigation, and an end
 * day (YYYY-MM-DD) that becomes the end of that day in UTC. Returns an error in words instead of throwing, so
 * the business layer decides how to refuse.
 */
export function scopeFrom(input: ScopeInput, now = new Date()): AccessScope | { error: string } {
  // A guest sees one room and nothing else, whatever else was ticked.
  const room = (input.room ?? "").trim();
  const areas = room ? (["rooms"] as AccessArea[]) : ACCESS_AREA_KEYS.filter((a) => input.areas.includes(a));
  if (!areas.length) return { error: "Choose at least one area this access may see." };
  const scope: AccessScope = { areas, ...(room ? { room } : {}) };
  const day = (v: string | null | undefined) => (v ?? "").trim();
  const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
  const until = day(input.until);
  if (until) {
    if (!isDay(until)) return { error: "The end of the access must be a date." };
    const end = new Date(`${until}T23:59:59.999Z`);
    if (end.getTime() <= now.getTime()) return { error: "The end of the access must lie in the future." };
    scope.until = end.toISOString();
  }
  const from = day(input.from);
  const to = day(input.to);
  if ((from && !isDay(from)) || (to && !isDay(to))) return { error: "The period it may see is given as dates." };
  if (from && to && from > to) return { error: "The period it may see must begin before it ends." };
  if (from) scope.from = from;
  if (to) scope.to = to;
  // A list only where its area is ticked: without Mail there is no mail to narrow.
  const list = (v: string[] | null | undefined, lower = false) => [...new Set((v ?? []).map((x) => (lower ? x.trim().toLowerCase() : x.trim())).filter(Boolean))].sort();
  if (areas.includes("mail") && input.mailboxes) scope.mailboxes = list(input.mailboxes, true);
  if (areas.includes("books") && input.contracts) scope.contracts = list(input.contracts);
  return scope;
}

/** The period as moments: from the start of `from` to the end of `to` (exclusive `before`). */
export function scopePeriod(scope: AccessScope | null | undefined): { after?: Date; before?: Date } {
  if (!scope) return {};
  const before = scope.to ? new Date(Date.parse(`${scope.to}T00:00:00Z`) + 86400_000) : undefined;
  return { ...(scope.from ? { after: new Date(`${scope.from}T00:00:00Z`) } : {}), ...(before ? { before } : {}) };
}

/** Whether a month (YYYY-MM) touches the period. */
export const scopeMonth = (scope: AccessScope | null | undefined, month: string) =>
  !scope || ((!scope.from || month >= scope.from.slice(0, 7)) && (!scope.to || month <= scope.to.slice(0, 7)));

/**
 * The mailboxes whose mail it may see, wherever mail shows (a stored original or attachment among the files too):
 * null = all, [] = none. Without the area Mail it sees no mail at all.
 */
export const scopeMailboxes = (scope: AccessScope | null | undefined): string[] | null => (!scope ? null : !scope.areas.includes("mail") ? [] : (scope.mailboxes ?? null));

/** Whether it may read the objects of a contract. */
export const scopeContract = (scope: AccessScope | null | undefined, contract: string) => !scope?.contracts || scope.contracts.includes(contract);

/**
 * The pages a coach may open in a company that was taken over (rule 41), by the areas the founder left them; the coach's
 * own overview and profile always. Everything else leads back to the first of them.
 */
export const COACH_PAGES: Record<AccessArea, readonly string[]> = {
  sparring: ["/sparring"], rules: ["/plan", "/rules"], desk: ["/tasks"], kpis: ["/kpis"], journey: ["/journey"], projects: ["/projects"],
  documents: ["/documents"], files: ["/files"], contacts: ["/contacts"], skills: ["/skills"], brain: ["/brain"], team: ["/team"], rooms: ["/rooms"],
  accounts: ["/accounts"], budget: ["/budget"], schedule: ["/schedule"], books: ["/books"], mail: [], sources: [], contracts: [],
};
const COACH_ALWAYS = ["/coach", "/profile"];
export const coachPages = (areas: readonly string[]) => [...COACH_ALWAYS, ...areas.flatMap((a) => COACH_PAGES[a as AccessArea] ?? [])];
export const coachPageAllowed = (areas: readonly string[], path: string) => coachPages(areas).some((p) => path === p || path.startsWith(`${p}/`));
