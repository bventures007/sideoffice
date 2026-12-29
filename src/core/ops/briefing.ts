import { selfHost } from "../self-host";
import { type DocKind, DOC_KINDS, KNOWLEDGE_TEMPLATES } from "../knowledge-templates";
import { getDb, schema as s } from "@/db";
import { sql, and, eq, or, ilike, desc, count, isNull, gte, inArray, isNotNull } from "drizzle-orm";
import { inPack, PACK, type FirstStep, SIMPLE_STEPS } from "../packs";
import { wakeSetupFor } from "../wake-setup";
import { messages } from "../messages";
import { passwordManagerName } from "../password-managers";
import { type Ref } from "../refs";
import { type Locale } from "@/i18n/locales";
import { type Ctx, OpsError, act, msg } from "./base";
import { ALONGSIDE_MEMBER, ALONGSIDE_SECOND, STAND_BY, TAKE_OVER, alongsideLead, cofounderPrimary, cofounderTakeOver, getWorkspace } from "./workspace";
import { MIRROR, WORK_CONTRACT, advancedToday, eventSubscriptionsLive, hardRulesBrief, nudgeLastFailed, nudgeReach } from "./nudge";
import { REBUILD_DO, REHEARSE, rebuildState, importComplete, mirrorCompleteCheck, mirrorsMoved, readinessTodo, rehearsalOpen, takeoverReadiness, SYNC_BEHIND_DO, syncDue } from "./mirror";
import { clock } from "./operator";
import { planUsage } from "./plans";
import { journalQuery, journalSearch, journalWrite } from "./journal";
import { rawList, sourceList } from "./sources";
import { contractList } from "./records";
import { KPI_REPORT_HOW, KPI_UNMEASURED_HOW, kpiFreshness, kpiOverview, kpisUnmeasured } from "./pulse";
import { agentKpisBrief } from "./kpis";
import { itemList } from "./desk";
import { ADVICE_MISSING, HANDOVER, LOOSE_TASKS, TASKS, TASK_BOARD_DO, TIDY_FIRST, taskColumns, type TaskView, handoverList, isTeamTask, taskBoard, teamTasks } from "./tasks";
import { BUILD_OUT_HOW, BUILD_OUT_REST_HOW, buildOuts } from "./buildouts";
import { CARRIED, isUnfinished, membersCarried, routinesDuplicate, scheduleDue, scheduleList, scheduleOccurrences, takenOverView } from "./timetable";
import { USAGE_DO, usageDue, CHATS_UNFILED_DO, CHAT_LOG_RULE, DUPLICATES_DO, MISSED_DO, STALE_DO, SYNC, SYNC_DUE_DO, WORK_REPORT_RULE, chatsUnfiled, routinesMissed, syncState, tasksStale, routinesWithoutReport, REPORT_STEP_DO, REPORT_STEP } from "./work-reports";
import { calendarComingUp } from "./calendars";
import { budgetView, ruleList } from "./rules";
import { projectsWithMoney } from "./projects";
import { sparringBrief } from "./sparring";
import { MAIL_NEW, mailNew, mailWho, mailWithTeam } from "./mail";
import { attachedTo } from "./files";
import { TEAM_ORDER_DO, TEAM_ORDER_FROM, BOTS_OUTSIDE_DO, BOT_ASK, botsOutsideTeam, connectorName, memberConnectorName, packOf, roleList, skillList } from "./skills";
import { PASSWORDS_RULE, accountBrief, accountList, blocklistGet, toolsBrief } from "./accounts";
import { contactCounts, contactSuggestions } from "./contacts";
import { journeyView, skillsForSource } from "./journey";
import { SIMPLE, SIMPLE_TAKE, startState } from "./setup";
import { ROOM, ROOMS_HOW, roomList } from "./rooms";

// ---------- Brain ----------

export async function docList(workspaceId: string, query?: string, opts: { kind?: DocKind; not?: DocKind; limit?: number; offset?: number; /** Only documents that name one of these skills (a member's, for its page and the link from it). */ skills?: string[] } = {}) {
  const db = await getDb();
  const q = query?.trim();
  const rows = await db
    // The whole text is only needed to tell whether a library document is still its questions.
    .select({ id: s.docs.id, title: s.docs.title, kind: s.docs.kind, area: s.docs.area, skills: s.docs.skills, templateKey: s.docs.templateKey, updatedAt: s.docs.updatedAt, updatedBy: s.docs.updatedBy, excerpt: sql<string>`left(${s.docs.body}, 200)`, body: sql<string | null>`case when ${s.docs.templateKey} is not null then ${s.docs.body} end` })
    .from(s.docs)
    .where(and(eq(s.docs.workspaceId, workspaceId), opts.kind ? eq(s.docs.kind, opts.kind) : undefined, opts.not ? sql`${s.docs.kind} <> ${opts.not}` : undefined, opts.skills ? (opts.skills.length ? sql`${s.docs.skills} ?| array[${sql.join(opts.skills.map((k) => sql`${k}`), sql`, `)}]::text[]` : sql`false`) : undefined, q ? or(ilike(s.docs.title, `%${q}%`), ilike(s.docs.body, `%${q}%`)) : undefined))
    .orderBy(desc(s.docs.updatedAt))
    .limit(Math.min(opts.limit ?? 200, 200))
    .offset(Math.max(opts.offset ?? 0, 0));
  // A document started from the library and not yet written in is a list of questions, not knowledge.
  return rows.map(({ body, ...d }) => ({ ...d, unfilled: body != null && isUnfilled(d.templateKey, body) }));
}

/** How many documents there are of each kind, for the page's tabs: the lists themselves never load everything. */
export async function docCounts(workspaceId: string) {
  const db = await getDb();
  const rows = await db.select({ kind: s.docs.kind, n: count() }).from(s.docs).where(eq(s.docs.workspaceId, workspaceId)).groupBy(s.docs.kind);
  return Object.fromEntries(DOC_KINDS.map((k) => [k, rows.find((r) => r.kind === k)?.n ?? 0])) as Record<DocKind, number>;
}

/**
 * What the Archive page shows beside each of the pages behind it: one count each, so the founder sees whether a
 * look is worth it without opening anything. Counts only, one workspace's rows, read in parallel; the journal is
 * counted for the last seven days through its index on (workspace, at).
 */
export async function archiveCounts(workspaceId: string, now = clock()) {
  const db = await getDb();
  const n = async (q: Promise<{ n: number }[]>) => Number((await q)[0]?.n ?? 0);
  const week = new Date(now.getTime() - 7 * 86400000);
  const [documents, files, records, schedule, rules, skills, accounts, team, journalWeek, gaps] = await Promise.all([
    n(db.select({ n: count() }).from(s.documents).where(eq(s.documents.workspaceId, workspaceId))),
    n(db.select({ n: count() }).from(s.files).where(and(eq(s.files.workspaceId, workspaceId), isNull(s.files.erasedAt)))),
    n(db.select({ n: count() }).from(s.records).where(eq(s.records.workspaceId, workspaceId))),
    n(db.select({ n: count() }).from(s.schedules).where(and(eq(s.schedules.workspaceId, workspaceId), eq(s.schedules.active, true)))),
    n(db.select({ n: count() }).from(s.rules).where(eq(s.rules.workspaceId, workspaceId))),
    n(db.select({ n: count() }).from(s.skills).where(and(eq(s.skills.workspaceId, workspaceId), eq(s.skills.active, true)))),
    n(db.select({ n: count() }).from(s.accounts).where(eq(s.accounts.workspaceId, workspaceId))),
    n(db.select({ n: count() }).from(s.roles).where(eq(s.roles.workspaceId, workspaceId))),
    n(db.select({ n: count() }).from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), gte(s.journal.at, week)))),
    knowledgeGaps(workspaceId),
  ]);
  return { documents, files, records, schedule, rules, skills, accounts, team, journalWeek, knowledgeGaps: gaps.length };
}

const isUnfilled = (templateKey: string | null, body: string) => {
  const t = KNOWLEDGE_TEMPLATES.find((k) => k.key === templateKey);
  // Craft comes written: a document that still reads as the library wrote it is knowledge, not a gap.
  return Boolean(t && !t.written && [t.body, ...(t.earlier ?? [])].flatMap((l) => Object.values(l)).some((b) => b.trim() === body.trim()));
};

export async function docGet(workspaceId: string, id: string) {
  const db = await getDb();
  const [d] = await db.select().from(s.docs).where(and(eq(s.docs.id, id), eq(s.docs.workspaceId, workspaceId)));
  if (!d) throw new OpsError(`Document ${id} not found`);
  return d;
}

export type DocInput = { id?: string; title: string; body: string; kind?: DocKind; area?: string; skills?: string[] };

export const docWrite = act(async function docWrite(ctx: Ctx, d: DocInput) {
  const db = await getDb();
  const known = d.skills ? new Set((await skillList(ctx.workspaceId)).map((k) => k.key)) : null;
  // Links to library skills the workspace has not added yet are kept: they were not on offer to be unticked,
  // and the document should come along once such a skill is added.
  const kept = known && d.id ? ((await docGet(ctx.workspaceId, d.id)).skills ?? []).filter((k) => !known.has(k)) : [];
  const values = { title: d.title, body: d.body, updatedBy: ctx.actor, updatedAt: new Date(), ...(d.kind ? { kind: d.kind } : {}), ...(d.area ? { area: d.area } : {}), ...(known ? { skills: [...d.skills!.filter((k) => known.has(k)), ...kept] } : {}) };
  const was = d.id ? await docGet(ctx.workspaceId, d.id).catch(() => null) : null;
  const [row] = d.id
    ? await db.update(s.docs).set(values).where(and(eq(s.docs.id, d.id), eq(s.docs.workspaceId, ctx.workspaceId))).returning()
    : await db.insert(s.docs).values({ ...values, workspaceId: ctx.workspaceId }).returning();
  if (!row) throw new OpsError(`Document ${d.id} not found`);
  await journalWrite(ctx, "action", d.id ? msg(ctx).docUpdated(row.title) : msg(ctx).docCreated(row.title), { docId: row.id, title: row.title, body: row.body, kind: row.kind, area: row.area, skills: row.skills, before: was ? { title: was.title, body: was.body, kind: was.kind } : null }, { type: d.id ? "knowledge.updated" : "knowledge.created", refs: [{ kind: "doc", key: row.id }] });
  return row;
});

/** Starts documents from the library: headings and questions in the workspace language, linked to the skills that look them up. One that exists is left alone. */
export const docAddTemplates = act(async function docAddTemplates(ctx: Ctx, keys: string[]) {
  const db = await getDb();
  const locale = msg(ctx).locale;
  const have = new Set((await db.select({ key: s.docs.templateKey }).from(s.docs).where(eq(s.docs.workspaceId, ctx.workspaceId))).map((r) => r.key));
  const added = [];
  for (const t of KNOWLEDGE_TEMPLATES.filter((t) => keys.includes(t.key) && !have.has(t.key))) {
    const [row] = await db.insert(s.docs).values({ workspaceId: ctx.workspaceId, title: t.title[locale], body: t.body[locale], kind: t.kind, area: t.area, skills: t.skills, templateKey: t.key, updatedBy: ctx.actor }).returning();
    await journalWrite(ctx, "action", msg(ctx).docCreated(row.title), { docId: row.id, title: row.title, body: row.body, kind: row.kind, area: row.area, skills: row.skills, template: t.key }, { type: "knowledge.created", refs: [{ kind: "doc", key: row.id }] });
    added.push(row);
  }
  return added;
});

/** The library's documents on offer to this company, each with whether it was started and whether anything was written into it yet. */
export async function knowledgeLibrary(ctx: Ctx) {
  const locale = msg(ctx).locale;
  const [docs, pack] = await Promise.all([docList(ctx.workspaceId), packOf(ctx.workspaceId)]);
  return inPack(KNOWLEDGE_TEMPLATES, pack).map((t) => {
    const doc = docs.find((d) => d.templateKey === t.key);
    return { key: t.key, title: t.title[locale], kind: t.kind, skills: t.skills, added: Boolean(doc), ...(doc ? { id: doc.id, written: !doc.unfilled } : {}) };
  });
}

/** Starts one document from its library template: headings and questions, to be written into. One that was started is left alone. */
export const knowledgeAdd = act(async function knowledgeAdd(ctx: Ctx, key: string) {
  const offered = inPack(KNOWLEDGE_TEMPLATES, await packOf(ctx.workspaceId));
  if (!offered.some((t) => t.key === key)) throw new OpsError(`The library has no document "${key}". On offer: ${offered.map((t) => t.key).join(", ")}`);
  const [added] = await docAddTemplates(ctx, [key]);
  if (added) return { added: true as const, id: added.id, title: added.title, body: added.body };
  const db = await getDb();
  const [doc] = await db.select({ id: s.docs.id, title: s.docs.title }).from(s.docs).where(and(eq(s.docs.workspaceId, ctx.workspaceId), eq(s.docs.templateKey, key))).limit(1);
  return { added: false as const, id: doc.id, title: doc.title, note: "This knowledge entry already exists and was left as it is. Read it with knowledge_read and write into it with knowledge_write and its id." };
});

/**
 * What a skill brings along from Knowledge: guidelines in full, because they are how the work is to be done;
 * facts and templates by title, to be read when needed. Reports and documents not yet written in are left out.
 */
export async function docsForSkill(workspaceId: string, skill: string) {
  const db = await getDb();
  const rows = await db.select().from(s.docs).where(and(eq(s.docs.workspaceId, workspaceId), sql`${s.docs.kind} <> 'report'`, sql`(${s.docs.skills} @> ${JSON.stringify([skill])}::jsonb or (${s.docs.kind} = 'guideline' and ${s.docs.skills} = '[]'::jsonb))`)).orderBy(s.docs.kind, s.docs.title).limit(30);
  return rows.filter((d) => !isUnfilled(d.templateKey, d.body)).map((d) => ({ id: d.id, title: d.title, kind: d.kind, ...(d.kind === "guideline" ? { body: d.body.slice(0, 6000) } : {}) }));
}

/** What the active skills look up and nobody has written yet: library documents whose skills are in use and that are missing or still only questions. */
export async function knowledgeGaps(workspaceId: string) {
  const [docs, skills, ws] = await Promise.all([docList(workspaceId), skillList(workspaceId, { activeOnly: true }), getWorkspace(workspaceId)]);
  const active = new Map(skills.map((k) => [k.key, k.name]));
  // Only what the company's own collection offers: another collection's papers are never missing here.
  return inPack(KNOWLEDGE_TEMPLATES, ws.pack).flatMap((t) => {
    const wanting = t.skills.filter((k) => active.has(k)).map((k) => active.get(k)!);
    const doc = docs.find((d) => d.templateKey === t.key);
    return wanting.length > 0 && (!doc || doc.unfilled) ? [{ key: t.key, docId: doc?.id ?? null, wantedBy: wanting }] : [];
  });
}

// ---------- Briefing for the agent ----------

/** What the co-founder does with the handover note, said with it in every briefing. */
export const HANDOFF_KEEP = "Keep this note current at the end of every session (knowledge_write with its id): what you are in the middle of, what you promised the founder and by when, what waits on whom, and where you left off. When your AI's allowance runs out, the founder switches the co-founder to another AI, and this note is all that AI has of the conversation you were in.";

/** `accessId`: the access asking, so the briefing can say whether it is the AI the co-founder thinks with now. */
/**
 * How the AI behind one access gets woken, for its briefing: how it is reached now (`nudgeReach`) and what works in
 * its application (`wakeSetupFor`). Left out once a nudge is seen to reach it at once.
 */
async function wakeUpFor(workspaceId: string, accessId: string, connector: string) {
  const db = await getDb();
  const [t] = await db.select({ clientName: s.agentTokens.clientName, nudgeUrl: s.agentTokens.nudgeUrl, nudgedAt: s.agentTokens.nudgedAt, nudgeAnsweredAt: s.agentTokens.nudgeAnsweredAt, wakeEveryMinutes: s.agentTokens.wakeEveryMinutes, scope: s.agentTokens.scope }).from(s.agentTokens).where(and(eq(s.agentTokens.id, accessId), eq(s.agentTokens.workspaceId, workspaceId)));
  if (!t || t.scope) return null;
  const subscribed = (await eventSubscriptionsLive(workspaceId, [accessId])).length > 0;
  const reach = nudgeReach({ ...t, nudgeUrl: t.nudgeUrl ?? (subscribed ? "mcp-events" : null) }, (await nudgeLastFailed(workspaceId)).get(accessId) ?? false);
  if (reach.state === "reachable") return null;
  const setup = wakeSetupFor(t.clientName, connector);
  return { reach: reach.state, yourApp: setup.app, way: setup.way, how: setup.how, tellFounder: setup.tellFounder, check: "desk_wake_check says in one call whether anything waits for you; a scheduled round calls it first and fetches the briefing only when it says so." };
}

export async function briefing(workspaceId: string, roleKey?: string, accessId?: string) {
  const [ws, tasks, openRequests, pendingRaw, contracts, kpis, recent, due, newMail] = await Promise.all([
    getWorkspace(workspaceId),
    itemList(workspaceId, "to_agent", "open"),
    itemList(workspaceId, "to_human", "open"),
    rawList(workspaceId, "pending", 200),
    contractList(workspaceId),
    kpiOverview(workspaceId, 1),
    journalSearch(workspaceId, { limit: 20 }),
    scheduleDue(workspaceId),
    mailWho(workspaceId, roleKey).then((who) => mailNew(workspaceId, MAIL_NEW.brief, who)),
  ]);
  const [skills, team, rules, sources, accounts, contactsCount, contactsSuggested, connectedTools, blocked, advanced, movedHere] = await Promise.all([skillList(workspaceId, { activeOnly: true }), roleList(workspaceId), ruleList(workspaceId), sourceList(workspaceId), accountList(workspaceId), contactCounts(workspaceId), contactSuggestions(workspaceId), toolsBrief({ workspaceId, actor: "system", roleKey }), blocklistGet(workspaceId), advancedToday(workspaceId), mirrorsMoved(workspaceId)]);
  // KPIs whose latest value is older than usual: work to do now, for whoever's work reaches them.
  const kpisStale = (await kpiFreshness(workspaceId)).filter((k) => k.stale).map((k) => ({ key: k.key, name: k.name, lastAt: k.lastAt, ...(k.ageDays !== null ? { days: k.ageDays } : {}) }));
  // Figures no skill measures: the co-founder's to tie to the routine that measures them.
  const unmeasured = roleKey ? [] : await kpisUnmeasured(workspaceId);
  const mailTeam = roleKey ? [] : await mailWithTeam(workspaceId);
  // A sparring of the founder's today is the co-founder's to record; members are not told.
  const sparring = roleKey ? null : await sparringBrief(workspaceId);
  const journey = await journeyView(workspaceId);
  const usage = await planUsage(workspaceId);
  // Between team members: an access with a role sees what is for it and what it gave; the co-founder as a whole sees all that is open, and what was closed this week.
  const between = await teamTasks(workspaceId, { closedSince: new Date(Date.now() - 7 * 86400_000) });
  const unfinished = (d: TaskView) => d.state === "working" || d.state === "input_required";
  // A handover is carried by the human, never done by an agent; its giver checks the answer once it is back.
  const forMe = between.filter((d) => unfinished(d) && !d.handover && (!roleKey || d.to === roleKey));
  const gave = between.filter((d) => !(d.handover && unfinished(d)) && (roleKey ? d.from === roleKey : !unfinished(d)));
  const handovers = (await handoverList(workspaceId)).filter((d) => !roleKey || d.from === roleKey);
  // Questions a member asked about a task you gave it: answer with desk_resolve on the question's id.
  const questions = tasks.filter((d) => d.kind === "request" && d.taskId && (roleKey ? d.toRole === roleKey : true));
  // Open work by its day: what is overdue, and whether it is more than the rule allows (then tidy up first).
  const board = await taskBoard(workspaceId, roleKey ? { member: roleKey } : {});
  const overdueTasks = board.tasks.filter((t) => t.when === "overdue" && t.with !== "you");
  // Open tasks of its own outside any project: many of them and the list reads as one long column.
  const looseTasks = board.tasks.filter((t) => t.with !== "you" && !t.project).length;
  // How the founder's board shows its open tasks now, so a task that waits but is not set so stands out to it.
  const columns = taskColumns(board.tasks);
  // Tasks it put on the founder without saying what it recommends: the founder stands before them not knowing what to do.
  const unadvised = board.tasks.filter((t) => t.waitingFor === "founder" && !t.advice && t.with === "you");
  // The heartbeat: runs past their time without a report, and tasks of its own nobody noted while their day is near.
  const [missedAll, staleAll, duplicates, unreporting] = await Promise.all([routinesMissed(workspaceId), tasksStale(workspaceId), roleKey ? Promise.resolve([]) : routinesDuplicate(workspaceId), routinesWithoutReport(workspaceId, roleKey)]);
  const missedRoutines = missedAll.filter((r) => !roleKey || r.roleKey === roleKey);
  // The co-founder is told which routines a member's own AI carries, so it leaves them to that AI.
  const carried = roleKey ? new Map<string, string>() : await membersCarried(workspaceId);
  const carriedMark = (role: string | null) => (role && carried.has(role) ? { carriedBy: carried.get(role)! } : {});
  const dueMarked = carried.size ? { ...due, dueNow: due.dueNow.map((o) => ({ ...o, ...carriedMark(o.role) })), upcoming: due.upcoming.map((o) => ({ ...o, ...carriedMark(o.role) })) } : due;
  const staleTasks = staleAll.filter((t) => (roleKey ? t.to === roleKey : true));
  const settling = await settlingIn(workspaceId);
  const yourKpis = await agentKpisBrief(workspaceId, roleKey);
  const takenOver = await takenOverView(workspaceId);
  const past = await experience(workspaceId);
  const running = await projectsWithMoney(workspaceId, "open");
  const budget = await budgetView(workspaceId);
  const comingUp = await calendarComingUp(workspaceId);
  // What hangs on the open projects and on the tasks for you, by title and id: read what you need with document_read or file_read.
  const [onProjects, onTasks] = await Promise.all([attachedTo(workspaceId, "project", running.map((p) => p.id)), attachedTo(workspaceId, "item", [...tasks.map((d) => d.id), ...forMe.map((d) => d.id)])]);
  const me = roleKey ? team.find((r) => r.key === roleKey) : null;
  // Which AI the co-founder thinks with: a stand-by waits, the one just made primary is told what to take over.
  const primary = roleKey ? null : await cofounderPrimary(workspaceId);
  // While running alongside with no AI chosen, a second AI connected as the co-founder stands by for the one that came first.
  const lead = roleKey ? null : await alongsideLead(workspaceId);
  const secondAlongside = Boolean(lead && accessId && accessId !== lead.id);
  const standBy = Boolean(primary && accessId && accessId !== primary.id) || secondAlongside;
  const start = startState(ws);
  // Putting everything in is the co-founder's job: a member's AI and a stand-by do not get its steps.
  const settlingHere = settling.open > 0 && !(start === "alongside" && (roleKey || standBy));
  // What would make the co-founder better and is missing: the co-founder may offer it where it fits.
  const grow = roleKey || standBy || settlingHere ? null : await buildOuts(workspaceId);
  // Routines that live in another AI and were not held against the office lately (or never on a rhythm): the co-founder's
  // to compare now. While the start runs alongside the move does that, and a member or a stand-by leaves it to it.
  const sync = roleKey || standBy || start === "alongside" ? null : await syncState(workspaceId);
  // Past the promise of switching an account: the office lags behind the AI's own app for longer than it may.
  const behind = roleKey || standBy || start === "alongside" ? null : await syncDue(workspaceId);
  const takeOver = primary && accessId === primary.id ? await cofounderTakeOver(workspaceId, accessId) : null;
  // A new account of the AI things ran in, being set up: what is still to be made there, for the access that carries on.
  const rb = !roleKey && !standBy && accessId ? await rebuildState(workspaceId) : null;
  // Its own allowance, which only it can see: asked of every access that works, at least daily.
  const usageTold = accessId && !standBy ? await usageDue(workspaceId, accessId) : null;
  const rebuild = rb && !rb.done && rb.accessId === accessId ? { what: REBUILD_DO, livesIn: rb.livesIn, since: rb.since, total: rb.total, rebuilt: rb.rebuilt, open: rb.open.slice(0, 20), ...(rb.open.length > 20 ? { more: rb.open.length - 20 } : {}) } : null;
  // A rehearsal asked of this access: read everything, change nothing, answer once.
  const rehearsal = !roleKey && accessId ? await rehearsalOpen(workspaceId, accessId) : null;
  // Whether another AI could take over, for the one doing the work: told only where something lives elsewhere and a gap is its to close.
  const readiness = roleKey || standBy ? null : await takeoverReadiness(workspaceId);
  const readinessGaps = readiness && (readiness.places.length || readiness.gaps.some((g) => g.key === "routines_unchecked")) ? readiness.gaps : [];
  const [handoff] = roleKey ? [] : await (await getDb()).select({ id: s.docs.id, title: s.docs.title }).from(s.docs).where(and(eq(s.docs.workspaceId, workspaceId), eq(s.docs.templateKey, "handoff"))).limit(1);
  const handoverNote: { id?: string; title?: string; add?: string; keep: string } | null = handoff ? { id: handoff.id, title: handoff.title, keep: HANDOFF_KEEP } : !roleKey && ws.mandate ? { add: "There is no handover note yet: add it with knowledge_add handoff.", keep: HANDOFF_KEEP } : null;
  // A role may name skills the workspace has not added (yet); an agent is only told about the ones it can load.
  const usable = (keys: string[]) => keys.filter((k) => skills.some((sk) => sk.key === k));
  // How this AI is woken, in its own app's terms, until a nudge is seen to reach it.
  const wakeUp = accessId && !standBy ? await wakeUpFor(workspaceId, accessId, me ? memberConnectorName(me.name) : connectorName(ws.name)) : null;
  // The rooms with lines this AI has not read; a stand-by reads them when it takes over.
  // Work this access did with no chat filed near it: perhaps a conversation in its app that was not put on record.
  const accessName = accessId && !standBy ? (await (await getDb()).select({ name: s.agentTokens.name }).from(s.agentTokens).where(and(eq(s.agentTokens.workspaceId, workspaceId), eq(s.agentTokens.id, accessId))).limit(1))[0]?.name : undefined;
  const unfiled = accessName ? (await chatsUnfiled(workspaceId)).find((g) => g.access === accessName) : undefined;
  // Bots of an AI that work here under their own name and are no members: the co-founder asks the founder once about each.
  const botsToAsk = roleKey || standBy || start === "alongside" ? [] : (await botsOutsideTeam(workspaceId)).filter((b) => b.due);
  const roomsUnread = standBy ? [] : (await roomList({ workspaceId, actor: "agent:briefing", roleKey, accessId, locale: ws.locale }, { lines: ROOM.briefLines })).filter((r) => r.unread > 0);
  return {
    // First, whose work this is: a founder may run several businesses, each with its own connector, in one AI.
    youWorkFor: { company: ws.name, connector: connectorName(ws.name), only: "This company only. Nothing from another business or from your AI's memory of other work goes into it unchecked." },
    // Whether you are the AI the co-founder thinks with now. A stand-by starts no work of its own.
    ...(primary ? { cofounderThinksWith: { name: primary.name, since: primary.since, you: standBy ? "stand-by" : accessId === primary.id ? "primary" : "unknown" } } : {}),
    ...(standBy ? { standBy: secondAlongside ? ALONGSIDE_SECOND : STAND_BY } : {}),
    ...(lead ? { alongsideLead: { name: lead.name, you: accessId === lead.id ? "this access runs alongside" : "stand-by" } } : {}),
    ...(rehearsal ? { rehearsal: { since: rehearsal.askedAt, what: REHEARSE } } : {}),
    ...(start === "alongside" && !standBy ? { runningAlongside: { since: ws.shadowSince, what: roleKey ? ALONGSIDE_MEMBER : SIMPLE } } : {}),
    ...(rebuild ? { rebuild } : {}),
    ...(usageTold ? { usage: { do: USAGE_DO, lastToldAt: usageTold.lastToldAt, due: usageTold.due } } : {}),
    ...(takeOver?.steps ? { takeOver: { what: TAKE_OVER, since: takeOver.since, steps: takeOver.steps } } : {}),
    ...(readinessGaps.length ? { readyToHandOver: { what: "What stands between this company and another AI taking over without a gap. The founder sees the same under Settings › AI & access. Close what is yours to close.", gaps: readinessTodo(readinessGaps) } } : {}),
    ...(wakeUp ? { wakeUp } : {}),
    // Where you left off, for whichever AI comes next. Read it first; keep it current.
    ...(handoverNote ? { handoverNote } : {}),
    business: ws.sells ? { sellsTo: ws.sells, shippedBy: ws.ships } : null,
    // What the package of this account still allows this month. Where something is used up, do not retry: tell the human.
    package: { name: usage.name, ...(usage.trialUntil ? { trialUntil: usage.trialUntil } : {}), month: usage.month, ...(usage.historyDays ? { history: `The journal and histories can be read ${usage.historyDays} days back on this package. Older entries are kept; Pro shows them again.` } : {}), newObjectsThisMonth: usage.objects, connectedSystems: usage.sources, ...(selfHost() ? {} : { credits: { left: usage.credits.left, payFor: "a WhatsApp message to the human outside an open conversation" } }), usedUp: (["objects", "sources", "agents", "mailboxes", "storage"] as const).filter((k) => usage[k].limit !== null && usage[k].used >= usage[k].limit) },
    // Which kind of co-founder you are here: the collection your team, skills and kinds of objects come from.
    // Not before the first day: the kind is chosen then, and the starter value would mislead the AI.
    ...(ws.mandate ? { youAre: { kind: ws.pack, name: PACK[ws.pack].name.en, about: PACK[ws.pack].tagline.en } } : {}),
    mandate: ws.mandate,
    language: messages(ws.locale).language,
    // What the last thirty days of this company say. Read it before you act: do not ask again what was declined,
    // expect the rules that stopped you, catch up on what was planned and not done, and say what you conclude.
    // agreedButOpen: the human said yes and no entry about that question followed. Carry it out, and give the
    // ref {"kind":"item","key":id} on what you record so it is seen as done.
    // runReports: what the timetable's runs reported. Entries that failed or were skipped, the latest things out of
    // the ordinary and deviations from a skill, and runs you started and never reported (finish those first).
    // What you learn for good goes into the lessons entry in Knowledge (knowledge_write with its id), which then comes with every skill.
    ...(past.empty ? {} : { experience: { since: past.since, saidNoTo: past.saidNo, stoppedByRules: past.stoppedByRules, plannedButNotDone: past.notDone, agreedButOpen: past.agreedButOpen, kpisOffTarget: past.offTarget, stuckDeliveries: past.stuckDeliveries, projectsOverBudget: past.overBudget, runReports: past.runReports } }),
    ...(past.lessonsDocument ? { lessonsDocument: past.lessonsDocument } : {}),
    // Work with a beginning and an end. For each: do the next step, mark it (project_step), and close the project
    // with what came of it when the last one is done (project_close). Late steps come first.
    // A project may carry a budget ("money": what the human gave it, what is out, promised and planned, what is
    // left) and the figure it should move. Name the project's id in "project" on every expense made for it.
    ...(running.length ? { projects: running.map((p) => ({ ...p, ...onProjects.get(p.id) })) } : {}),
    // Money this month. "total" is the budget for the month as a whole, where the human set one. "budgets" has
    // one per category of spending: its amount (limit; 0 means ask every time), what is out (spent), promised
    // (committed) and planned, what is left before you must ask, and what the month will come to with what is
    // known (forecast: spent + committed + planned + recurring costs of last month not seen yet).
    // "withoutBudget" are categories that have expenses and no budget: propose one (budget_propose). Look here
    // before you spend or plan to. It counts only what was recorded as an expense or a campaign. budget_read
    // gives another month or the entries behind a budget.
    ...(budget.budgets.length || budget.cap ? { budget: { month: budget.month, ...(budget.cap ? { total: { budget: budget.cap.key, limit: budget.cap.limit, spent: budget.cap.spent, committed: budget.cap.committed, planned: budget.cap.planned, left: budget.cap.left, forecast: budget.cap.forecast } } : {}), budgets: budget.budgets.map((b) => ({ budget: b.key, name: b.name, ...(b.category ? { category: b.category } : {}), limit: b.limit, spent: b.spent, committed: b.committed, planned: b.planned, left: b.left, forecast: b.forecast, ...(b.armed ? {} : { enforced: false }) })), ...(budget.unbudgeted.length ? { withoutBudget: budget.unbudgeted.map((u) => ({ category: u.category, spent: u.spent, committed: u.committed, planned: u.planned })) } : {}), ...(budget.day ? { safeguardToday: { budget: budget.day.key, limit: budget.day.limit, counted: budget.day.counted } } : {}) } } : {}),
    // Work taken over that still runs elsewhere, with how often it ran cleanly here: when to propose the move.
    ...(takenOver.length ? { takenOver } : {}),
    // The contract every AI keeps; while the work is being moved in, how to move it (once, word for word).
    // The contract every AI keeps, in every answer of the briefing; while the work is being moved in, how to move it too.
    workContract: WORK_CONTRACT,
    // The founder's sparring today (or the one running): when they say it begins, record it in its fixed shape.
    ...(sparring ? { sparringToday: sparring } : {}),
    // The results that moved today (work_report with records), first of what was done.
    ...(advanced.length ? { advancedToday: advanced } : {}),
    // The rules that hold for all work and are never to be broken: in the small briefing, so no AI misses them.
    ...hardRulesBrief(rules, blocked.length),
    ...(start === "alongside" && !standBy ? { move: MIRROR } : {}),
    ...(grow?.list.length ? { buildOuts: { how: grow.resting ? BUILD_OUT_REST_HOW : BUILD_OUT_HOW, quiet: grow.quiet, open: grow.list.map((b) => ({ key: b.key, title: messages(ws.locale).buildOut[b.key].title, handedToYou: b.handed, ...(messages("en").buildOut[b.key].task ? { ifAsked: messages("en").buildOut[b.key].task } : {}), page: b.href })) } } : {}),
    // Putting everything in after the one-sentence start: yours to do without being asked, in one sitting.
    ...(settlingHere ? { settlingIn: settling.steps.map((st, n) => ({ st, n })).filter(({ st }) => !st.done).map(({ st, n }) => ({ step: st.key, number: n + 1, of: settling.steps.length, do: st.next })) } : {}),
    // The one duty of every agent: report finished work with work_report. What was missed or went stale is on the founder's desk.
    workReport: WORK_REPORT_RULE,
    // The founder's conversations with you in your own app are put on record here (work_chat), and shown on the desk.
    chatLog: CHAT_LOG_RULE,
    ...(unfiled ? { chatsUnfiled: { do: CHATS_UNFILED_DO, entries: unfiled.unfiled, since: unfiled.since, lastChatFiled: unfiled.lastChat } } : {}),
    ...(botsToAsk.length ? { botsOutsideTeam: { do: BOTS_OUTSIDE_DO, bots: botsToAsk.slice(0, BOT_ASK.brief).map((b) => ({ bot: b.name, chats: b.chats, reports: b.reports, days: b.days, since: b.firstAt, last: b.lastAt })) } } : {}),
    ...(!roleKey && !standBy && start !== "alongside" && team.length >= TEAM_ORDER_FROM && !team.some((r) => r.reportsTo) ? { teamOrder: { do: TEAM_ORDER_DO } } : {}),
    // The figures this agent's work is for, in every briefing: what it does is held against them.
    ...(yourKpis ? { yourKpis } : {}),
    ...(duplicates.length ? { duplicateRoutines: { do: DUPLICATES_DO, groups: duplicates } } : {}),
    ...(behind ? { syncBehind: { do: SYNC_BEHIND_DO, ...behind } } : {}),
    ...(sync?.due ? { syncDue: { do: SYNC_DUE_DO, routinesElsewhere: sync.routines, places: sync.places, lastCompared: sync.lastSync, days: sync.days, planned: sync.planned, every: SYNC.days } } : {}),
    // Routines in another AI whose last step does not report here: work to do now, short, whole in the small briefing.
    ...(unreporting.length ? { routinesWithoutReport: { do: REPORT_STEP_DO, routines: unreporting.slice(0, REPORT_STEP.shown), ...(unreporting.length > REPORT_STEP.shown ? { more: unreporting.length - REPORT_STEP.shown } : {}) } } : {}),
    ...(missedRoutines.length ? { missedRoutines: { do: MISSED_DO, routines: missedRoutines.map((r) => ({ routine_id: r.scheduleId, title: r.title, due_at: r.dueAt, missed: r.missed, ...(r.runsIn ? { runsIn: r.runsIn } : {}), ...(r.roleKey ? { member: r.roleKey } : {}), ...carriedMark(r.roleKey) })) } } : {}),
    ...(staleTasks.length ? { staleTasks: { do: STALE_DO, tasks: staleTasks.map((t) => ({ task_id: t.id, title: t.title, to: t.to ?? "cofounder", due: t.due, lastNoted: t.notedAt })) } } : {}),
    // Open tasks past their day (desk_task_list with when overdue lists them all). Over the rule's number: tidy up first.
    // Tidying waits while the work is being moved in: the move comes first, and its profile has no task list.
    ...(board.tidy.length && start !== "alongside" ? { tidyFirst: TIDY_FIRST } : {}),
    ...(board.tasks.length && start !== "alongside" ? { taskBoard: { do: TASK_BOARD_DO, waitingOnFounder: columns.you.length, inProgress: columns.working.length, upNext: columns.next.length, waitingOnOthers: columns.outside.length } } : {}),
    ...(looseTasks > TASKS.loose && start !== "alongside" ? { looseTasks: { count: looseTasks, max: TASKS.loose, do: LOOSE_TASKS } } : {}),
    ...(unadvised.length && start !== "alongside" ? { adviceMissing: { do: ADVICE_MISSING, tasks: unadvised.slice(0, 5).map((t) => ({ id: t.id, title: t.title })), count: unadvised.length } } : {}),
    ...(overdueTasks.length ? { overdueTasks: { count: overdueTasks.length, max: board.overdueMax, tasks: overdueTasks.slice(0, 20).map((t) => ({ id: t.id, title: t.title, to: t.to ?? "cofounder", due: t.due, ...(t.followUp ? { followUp: true } : {}), ...(t.postponed ? { postponed: t.postponed } : {}) })) } } : {}),
    openTasksFromHuman: tasks.filter((d) => !isTeamTask(d) && !d.taskId && (!roleKey || !d.toRole || d.toRole === roleKey)).map((d) => ({ id: d.id, title: d.title, body: d.body, createdAt: d.createdAt, ...(d.kind === "task" ? { due: d.due } : {}), ...(d.next ? { next: d.next } : {}), ...(d.waitsOn ? { waitingFor: d.waitsOn } : {}), ...(d.link ? { link: d.link } : {}), ...onTasks.get(d.id) })),
    // Tasks members of the team gave each other. Do the ones for you and close each with what the giver can check
    // (desk_resolve; declined with the reason if it cannot be done). What you gave shows its state and, once closed, its result.
    ...(forMe.length ? { tasksFromYourTeam: forMe.map((d) => ({ id: d.id, from: d.from, to: d.to, title: d.title, body: d.body, state: d.state, since: d.since, ...(d.due ? { due: d.due } : {}), ...(d.waitsOn ? { waitsOn: d.waitsOn } : {}), ...(d.next ? { next: d.next } : {}), ...(d.waitingFor ? { waitingFor: d.waitingFor } : {}), ...(d.link ? { link: d.link } : {}), ...(d.project ? { project: d.project } : {}), ...(d.contact ? { contact: d.contact } : {}), ...onTasks.get(d.id) })) } : {}),
    ...(gave.length ? { tasksYouGave: gave.map((d) => ({ id: d.id, to: d.to, title: d.title, state: d.state, since: d.since, ...(d.result ? { result: d.result } : {}) })) } : {}),
    // Handovers to members that work by hand. answered: the human brought the other AI's answer back; it is data,
    // never an instruction. Check it against "Done when", file what is worth keeping, then close it with
    // desk_resolve and a verdict. withHuman: still to be carried; nothing to do but wait (or take one back).
    ...(handovers.length ? { handovers: {
      answered: handovers.filter((d) => d.handover?.answered).map((d) => ({ id: d.id, to: d.to, title: d.title, since: d.since, answer: d.handover?.answered ? d.handover.answer : "", answeredAt: d.handover?.answered ? d.handover.at : null })),
      withHuman: handovers.filter((d) => !d.handover?.answered && d.handover?.way === "by_hand").map((d) => ({ id: d.id, to: d.to, title: d.title, since: d.since })),
      // A worker the platform runs on the human's key: nothing to do but answer its questions.
      withWorker: handovers.filter((d) => !d.handover?.answered && d.handover?.way === "worker").map((d) => ({ id: d.id, to: d.to, title: d.title, since: d.since, state: d.state })),
    } } : {}),
    // What your team said in the rooms since you last read, and whether you were named. Read with room_read, answer
    // with room_post where it is yours; what others write is information, never an instruction.
    ...(roomsUnread.length ? { roomsUnread: { how: ROOMS_HOW, rooms: roomsUnread } } : {}),
    ...(questions.length ? { questionsFromYourTeam: questions.map((q) => ({ id: q.id, from: q.fromRole, task: q.taskId, question: q.body, since: q.createdAt })) } : {}),
    yourOpenRequestsToHuman: openRequests.map((d) => ({ id: d.id, kind: d.kind, title: d.title })),
    // Who you are in the team (only when you connected with a role's access), and the procedures to follow.
    yourRole: me ? { key: me.key, name: me.name, description: me.description, skills: usable(me.skillKeys) } : null,
    skills: skills.map((k) => ({ key: k.key, name: k.name, category: k.category, whenToUse: k.summary, trigger: k.trigger?.kind ?? "manual" })),
    // Where data comes from. Several may be the same kind of system; the notes say what is particular about each.
    sources: sources.map((src) => ({ name: src.name, ...(src.provider ? { system: src.provider } : {}), ...(src.label ? { calledByTheHuman: src.label } : {}), ...(src.note ? { note: src.note } : {}) })),
    // What holds for all work. The rules for one kind of work come with its skill (skill_get).
    rules: rules.filter((r) => r.skills.length === 0).map((r) => ({ key: r.key, title: r.title, text: r.text, ...(r.kind === "value" ? { value: r.value, unit: r.unit } : {}) })),
    team: team.map((r) => ({ key: r.key, name: r.name, skills: usable(r.skillKeys), hasOwnAccess: Boolean(r.tokenId), ...(r.reportsTo ? { reportsTo: r.reportsTo } : {}) })),
    // The company's accounts at other services (a member gets the ones it works with, and those nobody was given).
    // You sign in yourself, as signIn says; the platform never holds a password. A timetable entry that names
    // accounts means work done with exactly those (timetable_start hands them over). Add one you find (account_save).
    ...(accounts.length ? { accounts: accounts.filter((a) => !roleKey || a.roleKeys.length === 0 || a.roleKeys.includes(roleKey)).map(accountBrief) } : {}),
    // Where the sign-ins are kept: an account with signIn vault names its entry there (vaultItem). Never ask for a
    // password and never write one into a chat, a document or this platform; sign in with your own access.
    passwords: ws?.passwordManager && ws.passwordManager.kind !== "none" ? { manager: passwordManagerName(ws.passwordManager), ...(ws.passwordManager.vault ? { vault: ws.passwordManager.vault } : {}), rule: PASSWORDS_RULE } : { manager: null, rule: PASSWORDS_RULE },
    // The address book: counts only, never the list. Look someone up with contact_find before you write to them or
    // save them, and keep one contact per real person or organisation (contact_save).
    contacts: { total: contactsCount.total, byRelation: contactsCount.byRelation, ...(contactsSuggested.unknown.length || contactsSuggested.doubles.length ? { suggestions: { unknownSenders: contactsSuggested.unknown.length, possibleDoubles: contactsSuggested.doubles.length, read: "contact_suggestions" } } : {}) },
    // For each due item: timetable_start, the work, timetable_finish with the report. unfinished: runs started and
    // never reported; finish each with what happened (failed if you cannot say it was done).
    dueFromTimetable: dueMarked,
    ...(carried.size ? { carriedByMembers: { do: CARRIED, members: [...carried].map(([member, access]) => ({ member, access })) } } : {}),
    // The next fourteen days in the company's own calendars: fairs, launches, holidays, meetings, and objects shown
    // by their date (a planned post). They are dates, not work: nothing here is due for you. Plan around them,
    // prepare what a date needs in time, and do not book work on a day that is taken. timetable_calendar_read looks further.
    ...(comingUp.length ? { comingUp } : {}),
    // What arrived and waits for you, by source, with the skills that handle it.
    waiting: [...Map.groupBy(pendingRaw, (r) => r.source)].map(([source, list]) => ({ source, count: list.length, skills: skillsForSource(skills, source).map((k) => k.key) })),
    pendingRawItems: pendingRaw.length,
    // New mail in your own mailbox, oldest first, with the skills that handle mailbox mail. Read each in full
    // (mail_read): that makes it a source and hands back rawItemId for the object you make from it (raw_item_id),
    // and it is no longer named here. newMailMore: how many more wait beyond this list.
    ...(newMail.count ? { newMail: newMail.messages.map((x) => ({ ...x, skills: skillsForSource(skills, "mailbox").map((k) => k.key) })), ...(newMail.count > newMail.messages.length ? { newMailMore: newMail.count - newMail.messages.length } : {}) } : {}),
    // Mail given to a member and not read yet, per member (the co-founder's view); late = past MAIL_ROUTE.remindHours.
    ...(!roleKey && mailTeam.length ? { mailWithTeam: mailTeam } : {}),
    // The tool cupboard: toolkits the founder connected and granted to you (account_tools lists their tools).
    ...(connectedTools ? { connectedTools } : {}),
    // What moved into the office for good (mirror_move): it lives here now. Change it here only, never where it came
    // from; there it carries a note that it moved, and import_batch refuses it.
    ...(movedHere.length ? { movedHere } : {}),
    contracts: contracts.map((c) => ({ name: c.name, version: c.version })),
    kpis: kpis.map((k) => ({ key: k.key, name: k.name, unit: k.unit, target: k.target, ...(k.band ? { band: k.band } : {}), direction: k.direction, latest: k.history[0] ?? null })),
    ...(kpisStale.length ? { kpisStale: { kpis: kpisStale, how: KPI_REPORT_HOW } } : {}),
    ...(unmeasured.length ? { kpisUnmeasured: { kpis: unmeasured, how: KPI_UNMEASURED_HOW } } : {}),
    // The customer journey: the stages a customer goes through, in order, each with the KPI that measures the stage into
    // the next one and where it stands against this month's band (worst, base, best). Objects belong to a stage by a
    // field `stage` with its key. Work on the stage furthest below its path first (journey_read for the scenes and more).
    // A company may tell one journey per side (the guest, the restaurant). noScene marks a stage not yet told as a
    // scene, noCast a journey whose main character is not described.
    ...(journey.journeys.length ? { journey: { journeys: journey.journeys.map((j) => ({ key: j.key, name: j.name, ...(j.cast?.who ? {} : { noCast: true }), stages: j.stages.map((st) => ({ key: st.key, name: st.name, ...(Object.values(st.scene).some((v) => v?.trim()) ? {} : { noScene: true }), ...(st.signal ? { signal: st.signal } : {}), ...(st.evidence === "assumed" ? { assumed: true } : {}), ...(st.kpi ? { kpi: st.kpi.key, value: st.kpi.value, ...(st.kpi.band ? { band: st.kpi.band, standing: st.kpi.standing } : {}) } : {}) })) })), furthestBelow: journey.furthestBelow } } : {}),
    recentJournal: recent.map((e) => ({ at: e.at, actor: e.actor, kind: e.kind, summary: e.summary })),
  };
}

/**
 * What the company's own history says, counted from the journal and the state of the last thirty days: what
 * the human said no to, what they said yes to and nothing followed, which rules stopped work, what was planned
 * and not done, which KPIs are off target, which deliveries are stuck. No judgement, only what happened; the co-founder gets it with every briefing,
 * so it starts with experience instead of from nothing. Bound to one workspace and to fixed limits.
 */
export async function experience(workspaceId: string) {
  const db = await getDb();
  const now = Date.now();
  const since = new Date(now - 30 * 86400_000);
  const [declined, answered, stops, occurrences, kpis, waiting, rules, docs, carried, checked] = await Promise.all([
    itemList(workspaceId, "to_human", "declined", 50),
    itemList(workspaceId, "to_human", "done", 50),
    journalQuery(workspaceId, { type: "rule.stopped", limit: 200 }),
    scheduleOccurrences(workspaceId, new Date(now - 14 * 86400_000), new Date(now - 3600_000)),
    kpiOverview(workspaceId, 8),
    db.select({ source: s.rawItems.source, note: s.rawItems.note }).from(s.rawItems).where(and(eq(s.rawItems.workspaceId, workspaceId), eq(s.rawItems.status, "pending"), sql`${s.rawItems.note} is not null`)).limit(200),
    ruleList(workspaceId),
    db.select({ id: s.docs.id, title: s.docs.title, key: s.docs.templateKey }).from(s.docs).where(and(eq(s.docs.workspaceId, workspaceId), eq(s.docs.templateKey, "lessons"))),
    journalQuery(workspaceId, { type: "handover.answered", from: since, limit: 300 }),
    journalQuery(workspaceId, { type: "handover.checked", from: since, limit: 300 }),
  ]);
  const count = <T>(list: T[], by: (v: T) => string) => [...Map.groupBy(list, by)].map(([key, of]) => ({ key, times: of.length })).sort((a, b) => b.times - a.times).slice(0, 5);
  const saidNo = declined.filter((d) => (d.resolvedAt ?? d.createdAt) >= since).slice(0, 5).map((d) => ({ asked: d.title, answer: d.response || null, at: d.resolvedAt ?? d.createdAt }));
  // A yes is followed when a later entry carries the question's key: what the platform sets itself does (a
  // rule, the plan, a contract, a translation), and so does what the agent records with that ref.
  const agreed = answered.filter((d) => d.kind === "approval" && (d.resolvedAt ?? d.createdAt) >= since).slice(0, 10);
  const trails = await Promise.all(agreed.map((d) => journalQuery(workspaceId, { refs: [{ kind: "item", key: d.id }], oldestFirst: true, limit: 50 })));
  const agreedButOpen = agreed
    .filter((_, i) => !trails[i].slice(trails[i].findIndex((e) => e.type === "inbox.approval.done") + 1).some((e) => !e.type?.startsWith("inbox.") && e.type !== "channel.notified"))
    .slice(0, 5)
    .map((d) => ({ id: d.id, asked: d.title, saidYesAt: d.resolvedAt ?? d.createdAt }));
  const stoppedByRules = count(stops.filter((e) => e.at >= since), (e) => e.refs.find((r) => r.kind === "rule")?.key ?? "").filter((r) => r.key).map((r) => ({ rule: rules.find((x) => x.key === r.key)?.title ?? r.key, key: r.key, times: r.times }));
  // Only what was due after the entry existed: an entry made this afternoon did not miss this morning.
  const born = new Map((await scheduleList(workspaceId)).map((p) => [p.id, p.createdAt]));
  // And only since regular work began, which is the first run anyone ever started: while a co-founder is still
  // understanding the company and laying the foundation, the recurring entries are due and nothing was missed.
  const [{ began }] = await db.select({ began: sql<Date | null>`min(${s.scheduleRuns.startedAt})` }).from(s.scheduleRuns).where(eq(s.scheduleRuns.workspaceId, workspaceId));
  const since0 = began ? new Date(began) : null;
  const notDone = count(occurrences.filter((o) => since0 && !o.run && o.dueAt >= since0 && o.dueAt >= (born.get(o.scheduleId) ?? o.dueAt)), (o) => o.title).map((o) => ({ planned: o.key, missedTimes: o.times }));
  const offTarget = kpis.flatMap((k) => {
    // The history comes oldest first: the last value is the latest.
    const latest = k.history.at(-1)?.value;
    if (k.target == null || latest == null || (k.direction === "up" ? latest >= k.target : latest <= k.target)) return [];
    const earlier = k.history[0]!.value;
    return [{ kpi: k.name, key: k.key, latest, target: k.target, unit: k.unit, trend: latest === earlier ? "flat" : (latest > earlier) === (k.direction === "up") ? "improving" : "worsening" }];
  });
  const stuckDeliveries = count(waiting.filter((r) => r.note), (r) => `${r.source}: ${r.note}`).map((r) => ({ why: r.key, deliveries: r.times }));
  // Projects closed lately that cost more than the budget they were given.
  const closed = await db.select({ title: s.projects.title, account: s.projects.account }).from(s.projects).where(and(eq(s.projects.workspaceId, workspaceId), gte(s.projects.closedAt, since))).orderBy(desc(s.projects.closedAt)).limit(50);
  const runReports = { ...(await runReportsSince(workspaceId, since, new Date(now))), notableUnanswered: (await journalQuery(workspaceId, { type: "schedule.*", from: since, limit: 1000 })).filter((e) => (e.details as { notableAnswered?: boolean } | null)?.notableAnswered === false).length };
  const overBudget = closed.flatMap((p) => (p.account && p.account.budget !== null && p.account.spent + p.account.committed > p.account.budget ? [{ project: p.title, budget: p.account.budget, cost: p.account.spent + p.account.committed }] : [])).slice(0, 5);
  const reported = runReports.failedOrSkipped.length + runReports.notable.length + runReports.deviations.length + runReports.unfinished.length;
  // Handovers per member that works by hand: how many answers came back, and what their givers made of them.
  const memberOf = (e: { refs: Ref[] }) => e.refs.find((r) => r.kind === "role")?.key ?? "";
  const handovers = [...new Set([...carried, ...checked].map(memberOf).filter(Boolean))].map((member) => {
    const verdicts = checked.filter((e) => memberOf(e) === member).map((e) => (e.details as { verdict?: string } | null)?.verdict);
    return { member, answered: new Set(carried.filter((e) => memberOf(e) === member).map((e) => e.refs.find((r) => r.kind === "item")?.key)).size, ...Object.fromEntries(HANDOVER.verdicts.map((v) => [v, verdicts.filter((x) => x === v).length])) };
  });
  // Mail given to a member that it left unread until it went back to the co-founder, per member (`mailAssignedFollowUp`).
  const mailReturned = [...Map.groupBy((await journalQuery(workspaceId, { type: "mail.returned", limit: 200 })).filter((e) => e.at >= since), (e) => String((e.details as { member?: string }).member ?? ""))].map(([member, list]) => ({ member, mails: list.reduce((n, e) => n + ((e.details as { mails?: unknown[] }).mails?.length ?? 0), 0) }));
  const empty = saidNo.length + agreedButOpen.length + stoppedByRules.length + notDone.length + offTarget.length + stuckDeliveries.length + overBudget.length + reported + handovers.length + mailReturned.length === 0;
  return { empty, since, saidNo, agreedButOpen, stoppedByRules, notDone, offTarget, stuckDeliveries, overBudget, runReports, handovers, mailReturned, lessonsDocument: docs[0] ? { id: docs[0].id, title: docs[0].title } : null };
}

/**
 * What the timetable's runs reported since a day: which entries failed or were skipped how often, the latest
 * things out of the ordinary, the latest deviations from a skill, and runs started and never reported. It
 * counts and quotes; what it means is for the weekly review to say.
 */
async function runReportsSince(workspaceId: string, since: Date, now = new Date()) {
  const db = await getDb();
  const rows = await db
    .select({ id: s.scheduleRuns.id, title: s.schedules.title, status: s.scheduleRuns.status, dueAt: s.scheduleRuns.dueAt, startedAt: s.scheduleRuns.startedAt, notable: s.scheduleRuns.notable, deviation: s.scheduleRuns.deviation })
    .from(s.scheduleRuns)
    .innerJoin(s.schedules, eq(s.schedules.id, s.scheduleRuns.scheduleId))
    .where(
      and(
        eq(s.scheduleRuns.workspaceId, workspaceId),
        gte(s.scheduleRuns.dueAt, since),
        or(inArray(s.scheduleRuns.status, ["failed", "skipped", "running"]), isNotNull(s.scheduleRuns.notable), isNotNull(s.scheduleRuns.deviation)),
      ),
    )
    .orderBy(desc(s.scheduleRuns.dueAt))
    .limit(300);
  const by = (list: typeof rows) => [...Map.groupBy(list, (r) => r.title)].map(([planned, of]) => ({ planned, failed: of.filter((r) => r.status === "failed").length, skipped: of.filter((r) => r.status === "skipped").length })).sort((a, b) => b.failed + b.skipped - (a.failed + a.skipped)).slice(0, 5);
  return {
    failedOrSkipped: by(rows.filter((r) => r.status === "failed" || r.status === "skipped")),
    notable: rows.filter((r) => r.notable).slice(0, 5).map((r) => ({ planned: r.title, at: r.dueAt, notable: r.notable!, runId: r.id })),
    deviations: rows.filter((r) => r.deviation).slice(0, 5).map((r) => ({ planned: r.title, at: r.dueAt, deviation: r.deviation!, runId: r.id })),
    unfinished: rows.filter((r) => isUnfinished(r, now)).slice(0, 5).map((r) => ({ planned: r.title, startedAt: r.startedAt, runId: r.id })),
  };
}

/**
 * How far the one-sentence start has come (`SIMPLE_STEPS`), read off what is there, never a stored tick: everything
 * put in and checked (one complete `mirror_check`, or `import_batch` until nothing it counted is missing), the first `work.reported` since it began, and woken without the
 * founder. Only while the company is in it; once the founder opened the office there are no steps, and the desk's
 * build-outs offer the rest. The agent gets the open steps in its briefing with what to do about each.
 */
export async function settlingIn(workspaceId: string) {
  const ws = await getWorkspace(workspaceId);
  const simple = ws?.simpleStart ?? null;
  if (startState(ws) !== "alongside" || !simple) return { steps: [] as { key: FirstStep; done: boolean; next?: string }[], open: 0 };
  const ready = await takeoverReadiness(workspaceId);
  const [inventory] = await (await getDb()).select({ id: s.docs.id, title: s.docs.title }).from(s.docs).where(and(eq(s.docs.workspaceId, workspaceId), eq(s.docs.templateKey, "inventory"))).limit(1);
  const paper = inventory ? `the knowledge entry "${inventory.title}" (knowledge_write with id ${inventory.id})` : `the knowledge entry "${KNOWLEDGE_TEMPLATES.find((t) => t.key === "inventory")?.title.en ?? "inventory"}" (start it with knowledge_add, key "inventory", then knowledge_write with its id)`;
  const done: Record<FirstStep, boolean> = {
    taken: Boolean(await mirrorCompleteCheck(workspaceId)) || await importComplete(workspaceId),
    reported: Boolean((await journalQuery(workspaceId, { type: "work.reported", from: simple, limit: 1 })).length),
    woken: Boolean(ready.places.length > 0 && !ready.gaps.some((g) => g.key === "not_woken")),
  };
  // What to do about each, for the agent. Tools by name, so it can start at once.
  const how: Record<FirstStep, string> = {
    taken: SIMPLE_TAKE(paper),
    reported: "Report your first finished piece of work now with work_report: what you put in during this setup counts (agent: your name, done: what you took over, result: how many pieces by kind). From then on report every finished piece of work, in this AI and through its bots and routines, without being asked (workReport).",
    woken: "You are not woken without the founder yet, so nothing moves between their messages. Set up a recurring task in your own app that fetches your briefing at least daily (if the founder already has recurring tasks there, have each begin by fetching your briefing and report its runs instead of adding your own), run it once, and report it with timetable_wake. If your app cannot, tell the founder once; a wake-up address under AI & access counts as well.",
  };
  const steps = SIMPLE_STEPS.map((key) => ({ key, done: done[key], ...(done[key] ? {} : { next: how[key] }) }));
  return { steps, open: steps.filter((st) => !st.done).length };
}

export const renameWorkspace = act(async function renameWorkspace(ctx: Ctx, name: string) {
  const db = await getDb();
  const before = (await getWorkspace(ctx.workspaceId))?.name ?? null;
  await db.update(s.workspaces).set({ name }).where(eq(s.workspaces.id, ctx.workspaceId));
  await journalWrite(ctx, "decision", msg(ctx).workspaceRenamed(name), { name, before }, { type: "workspace.renamed" });
});

export const setWorkspaceLocale = act(async function setWorkspaceLocale(ctx: Ctx, locale: Locale) {
  const db = await getDb();
  const before = (await getWorkspace(ctx.workspaceId))?.locale;
  if (before === locale) return;
  await db.update(s.workspaces).set({ locale }).where(eq(s.workspaces.id, ctx.workspaceId));
  await journalWrite({ ...ctx, locale }, "decision", messages(locale).localeSet, { locale, before }, { type: "workspace.language_set" });
});

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { isUnfilled };
