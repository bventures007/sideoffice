/**
 * The documentation: one page per area of the navigation plus the overview pages, written for two readers.
 * The pages are data (`pages-*.ts`), so the app's help, the public pages and the agent's `help_read` all show
 * the same text. Numbers come from the libraries and tool lists from the MCP server, so neither can go stale.
 */
import { selfHost } from "@/core/self-host";
import { DOCUMENT } from "@/core/documents";
import { FILE_SAVE, MAX_FILE_BYTES } from "@/core/files";
import { CALENDAR_LIMITS } from "@/core/calendar";
import { BUNDLE_AT } from "@/components/calendar-layout";
import { CONTRACT_TEMPLATES as ALL_CONTRACT_TEMPLATES } from "@/core/contract-templates";
import { KNOWLEDGE_TEMPLATES as ALL_KNOWLEDGE_TEMPLATES } from "@/core/knowledge-templates";
import { toolCatalog } from "@/core/mcp";
import { RETENTION, RETENTION_COUNTRY } from "@/core/retention";
import { ACCOUNTS_FLAT, ADVISOR, BLOCKLIST, RULE_CONTROL, DISCIPLINE, STAGE, MIRROR_CHECK, AHEAD, OFFICE_CHECK, RECORD_MANY, RECORD_FIND, BUILD_OUT, TEAM_OUTLINE_MAX, CONTACT_CONNECTED, CONTACT_MAIL, CONTACT_SUGGEST, CONTACTS, DESK_PROJECTS, DESK_TODAY, ERASURE, DESK_TIMETABLE, FEED, JOURNEY_BUILD, JOURNEY_FIGURES_MAX, JOURNEY_MAX_FIGURES, JOURNEY_MAX_JOURNEYS, JOURNEY_MAX_STAGES, JOURNEY_TEXT, HANDOVER, EARLY_REPORT, TWIN_TITLE_WORDS, HEARTBEAT, REPORT_STEP, REPORT_GUESS, WAKE_MOVE, KPI_PATH, KPI_STALE, MAIL_ADDRESS, MAIL_ARCHIVE, MAIL_ROUTE, MAIL_SEND, MOVE_AFTER_CLEAN_RUNS, REACH, READY, READINESS_HISTORY, SYNC_PROMISE, USAGE, ROOM, ROOM_WORKING, REHEARSAL, SILENT, STALE, CHAT_LOG, SUPPORT_ACCESS, TASKS, WORK_REPORT_CHECK, WORKER, SPARRING, BOT_ASK, SKILL_BODY, CHANGE_HISTORY, SYNC, PRESENCE } from "@/core/ops";
import { CREDITS, PLANS, TRIAL } from "@/core/plans";
import { NUDGE } from "@/core/nudge";
import { RULE_TEMPLATES as ALL_RULE_TEMPLATES } from "@/core/rule-templates";
import { SKILL_TEMPLATES as ALL_SKILL_TEMPLATES, STANDARD_SKILL_KEYS } from "@/core/skill-templates";
import { SOURCE_PROVIDERS as ALL_SOURCE_PROVIDERS } from "@/core/source-catalog";
import type { Locale } from "@/i18n/locales";
import { DELIVERIES_PER_MINUTE } from "@/lib/intake";
import { RUN_REPORT } from "@/core/schedule";
import { PAGES_A } from "./pages-a";
import { PAGES_B } from "./pages-b";
import { PAGES_C } from "./pages-c";
export { DOC_TEXT } from "./text";
import { TOOLS_DE } from "./tools-de";
import { l, type DocGroup, type DocPage, type DocSection, type L } from "./shape";
import { inPack, PUBLIC_PACK } from "@/core/packs";

// The public pages describe the collection on offer to everyone (PUBLIC_PACK), never commerce.
const SKILL_TEMPLATES = inPack(ALL_SKILL_TEMPLATES, PUBLIC_PACK);
const RULE_TEMPLATES = inPack(ALL_RULE_TEMPLATES, PUBLIC_PACK);
const KNOWLEDGE_TEMPLATES = inPack(ALL_KNOWLEDGE_TEMPLATES, PUBLIC_PACK);
const CONTRACT_TEMPLATES = inPack(ALL_CONTRACT_TEMPLATES, PUBLIC_PACK);
const SOURCE_PROVIDERS = inPack(ALL_SOURCE_PROVIDERS, PUBLIC_PACK);

export const DOC_PAGES: DocPage[] = [...PAGES_A, ...PAGES_B, ...PAGES_C];
export const DOC_GROUPS: { key: DocGroup; title: L }[] = [
  { key: "start", title: l("Start here", "Zum Einstieg") },
  { key: "work", title: l("Today", "Heute") },
  { key: "direction", title: l("Direction", "Richtung") },
  { key: "archive", title: l("Archive", "Ablage") },
  { key: "apps", title: l("Apps", "Apps") },
  { key: "setup", title: l("Setup", "Einrichtung") },
];
/** App pages that are explained by another area's page. */
const ALSO: Record<string, string> = { "/books": "archive", "/data": "apps", "/tools": "apps", "/mandate": "plan" };

/** App path (first segment) to documentation page, for the help button. */
export const docPaths = (): Record<string, string> => ({ ...Object.fromEntries(DOC_PAGES.filter((p) => p.path).map((p) => [p.path, p.key])), ...ALSO });

/** The documentation page for a path of the app, or null where there is none (the account page). */
export function docKeyFor(pathname: string): string | null {
  const top = `/${pathname.split("/")[1] ?? ""}`;
  return docPaths()[top] ?? null;
}

const FACTS: Record<string, number> = {
  checkFailed: OFFICE_CHECK.failedInARow,
  silentDays: OFFICE_CHECK.silentDays,
  aheadPerDay: AHEAD.perDay,
  aheadOverdue: AHEAD.overdueDays,
  aheadWait: AHEAD.waitDays,
  aheadAutoPerDay: AHEAD.autoPerDay,
  aheadAutoYes: AHEAD.autoYes,
  aheadAutoOf: AHEAD.autoOf,
  aheadOwnDays: AHEAD.ownDays,
  aheadShare: AHEAD.share * 100,
  kpiStaleDays: KPI_STALE.days,
  kpiStaleRhythm: KPI_STALE.rhythmFactor,
  accountsFlat: ACCOUNTS_FLAT,
  rampDays: DISCIPLINE.rampDays,
  routineDays: STAGE.routineDays,
  mailRoutesMax: MAIL_ROUTE.max,
  mailRemindHours: MAIL_ROUTE.remindHours,
  mailReturnHours: MAIL_ROUTE.returnHours,
  mailTrialDays: MAIL_ROUTE.trialDays,
  nudgeGap: NUDGE.gapMs / 1000,
  reachMinutes: REACH.answerMinutes,
  roomBriefLines: ROOM.briefLines,
  roomReadMax: ROOM.readMax,
  roomLineChars: ROOM.lineChars,
  roomTitleChars: ROOM.titleChars,
  roomPins: ROOM.pins,
  roomWorkingMinutes: ROOM_WORKING.minutes,
  roomMaterial: ROOM.material,
  roomLinesPerDay: Number(ALL_RULE_TEMPLATES.find((r) => r.key === "room_lines_per_day")?.value ?? 0),
  tasksOpen: TASKS.open,
  supportDaysMax: Math.max(...SUPPORT_ACCESS.days),
  tasksClosedDays: TASKS.closedDays,
  tasksDefaultDays: TASKS.defaultDays,
  reportCheckRuns: WORK_REPORT_CHECK.runs,
  reportCheckMailHours: WORK_REPORT_CHECK.mailHours,
  tasksDefaultPerDay: TASKS.defaultPerDay,
  tasksDefaultSpread: TASKS.defaultSpread,
  tasksWorkingHours: TASKS.workingHours,
  feedDays: FEED.days,
  feedLimit: FEED.limit,
  tasksLoose: TASKS.loose,
  tasksOverdueMax: RULE_TEMPLATES.find((r) => r.key === "tasks_overdue_max")!.value as number,
  deskProjectsNext: DESK_PROJECTS.next,
  buildOutDismissDays: BUILD_OUT.dismissDays,
  buildOutShown: BUILD_OUT.shown,
  teamOutlineMax: TEAM_OUTLINE_MAX,
  deskProjectsFinished: DESK_PROJECTS.finished,
  deskProjectsRunning: DESK_PROJECTS.running,
  deskProjectsShownRunning: DESK_PROJECTS.shown.running,
  deskProjectsShownNext: DESK_PROJECTS.shown.next,
  deskProjectsShownFinished: DESK_PROJECTS.shown.finished,
  deskRunsPast: DESK_TIMETABLE.past,
  deskRunsNext: DESK_TIMETABLE.next,
  deskCalendarDays: DESK_TIMETABLE.calendarDays,
  skills: SKILL_TEMPLATES.length,
  standardSkills: STANDARD_SKILL_KEYS.length,
  rules: RULE_TEMPLATES.length,
  enforcedRules: RULE_TEMPLATES.filter((r) => r.check).length,
  knowledge: KNOWLEDGE_TEMPLATES.length,
  contracts: CONTRACT_TEMPLATES.length,
  systems: SOURCE_PROVIDERS.length,
  deliveries: DELIVERIES_PER_MINUTE,
  trialDays: 30,
  controlFirst: RULE_CONTROL.first,
  controlEvery: RULE_CONTROL.every,
  blocklistMax: BLOCKLIST.max,
  guidelineChars: 6000,
  changePage: CHANGE_HISTORY.page,
  syncDays: SYNC.days,
  fileMaxMb: MAX_FILE_BYTES / 1048576,
  fileUrlMb: FILE_SAVE.urlBytes / 1048576,
  fileUrlSeconds: FILE_SAVE.urlTimeoutMs / 1000,
  fileUrlRedirects: FILE_SAVE.urlRedirects,
  fileTextChars: FILE_SAVE.textChars,
  fileBase64Mb: FILE_SAVE.base64Bytes / 1048576,
  calendarSources: CALENDAR_LIMITS.sources,
  calendarSpan: CALENDAR_LIMITS.spanDays,
  documentTextChars: DOCUMENT.textChars,
  sparringNearHours: SPARRING.nearHours,
  sparringNotes: SPARRING.notes,
  sparringNoteChars: SPARRING.noteChars,
  sparringPoints: SPARRING.points,
  sparringActions: SPARRING.actions,
  mailSendFiles: MAIL_SEND.files,
  mailSendMb: MAIL_SEND.bytes / 1048576,
  mailAttempts: MAIL_ARCHIVE.attempts,
  mailPaceHours: MAIL_ARCHIVE.paceHours,
  moveAfterCleanRuns: MOVE_AFTER_CLEAN_RUNS,
  silentGraceHours: SILENT.graceHours,
  silentLookBackDays: SILENT.lookBackDays,
  readyStaleDays: READY.staleDays,
  readyNoteDays: READY.noteDays,
  readyLagHours: READY.lagHours,
  readinessDays: READINESS_HISTORY.days,
  syncPromiseMinutes: SYNC_PROMISE.minutes,
  syncPromiseHours: SYNC_PROMISE.minutes / 60,
  syncBacklogDays: SYNC_PROMISE.days,
  syncBucketHours: SYNC_PROMISE.bucketHours,
  usageDays: USAGE.days,
  rehearsalDays: REHEARSAL.freshDays,
  documentColumns: DOCUMENT.columns,
  documentRows: DOCUMENT.rows,
  documentTableChars: DOCUMENT.tableChars,
  documentReadRows: DOCUMENT.readRows,
  documentReadChars: SKILL_BODY.pageChars,
  documentRefs: DOCUMENT.refs,
  contactsMax: CONTACTS.maxManual,
  contactIds: CONTACTS.idsPerContact,
  contactPage: CONTACTS.page,
  contactRoles: CONTACT_CONNECTED.roles,
  contactMail: CONTACT_CONNECTED.mail,
  contactItems: CONTACT_CONNECTED.items,
  contactProjects: CONTACT_CONNECTED.projects,
  contactSuggestDays: CONTACT_SUGGEST.days, contactMailRecentDays: CONTACT_MAIL.recentDays, contactMailPerRun: CONTACT_MAIL.perRun, deskPulseHours: DESK_TODAY.pulseHours,
  contactSuggestUnknown: CONTACT_SUGGEST.unknown,
  contactSuggestDoubles: CONTACT_SUGGEST.doubles,
  erasureDays: ERASURE.answerDays,
  erasureScan: ERASURE.scanEntries,
  retentionBooking: RETENTION[RETENTION_COUNTRY].booking_record,
  journeySteps: JOURNEY_MAX_STAGES,
  journeyFigures: JOURNEY_MAX_FIGURES,
  journeyMax: JOURNEY_MAX_JOURNEYS,
  pictureCredits: CREDITS.uses.journey_picture,
  mailsPerCredit: CREDITS.mailsPerCredit,
  addressMailsPerDay: MAIL_ADDRESS.perDay,
  journeyReview: JOURNEY_BUILD.reviewEvery,
  journeyMin: JOURNEY_BUILD.minStages,
  journeyEntryMin: JOURNEY_BUILD.entryMinStages,
  growthFigures: JOURNEY_FIGURES_MAX,
  journeySceneText: JOURNEY_TEXT.scene,
  journeyCastText: JOURNEY_TEXT.cast,
  pathBack: KPI_PATH.back,
  pathAhead: KPI_PATH.ahead,
  pathCells: KPI_PATH.cells,
  handoverChars: HANDOVER.maxChars,
  handoverLinkHours: HANDOVER.linkHours,
  workerStepsMax: WORKER.stepsCeiling,
  workerInternHour: WORKER.tiers.intern.perHour,
  workerSpecialistHour: WORKER.tiers.specialist.perHour,
  workerSeniorHour: WORKER.tiers.senior.perHour,
  workerSpecialistHandover: WORKER.tiers.specialist.perHandover,
  workerUsdPerCredit: CREDITS.byCost.worker.usdPerCredit,
  // What a credit costs to buy, and what the work it pays for comes to in money, rounded for reading.
  packCredits: CREDITS.pack.credits,
  packPrice: CREDITS.pack.price,
  creditCents: Math.round((CREDITS.pack.price / CREDITS.pack.credits) * 100),
  pictureCents: Math.round(((CREDITS.pack.price / CREDITS.pack.credits) * CREDITS.uses.journey_picture) * 100),
  workerInternCents: Math.round((CREDITS.pack.price / CREDITS.pack.credits) * WORKER.tiers.intern.perHour * 100),
  workerSpecialistEuro: Math.round((CREDITS.pack.price / CREDITS.pack.credits) * WORKER.tiers.specialist.perHour),
  workerSeniorEuro: Math.round((CREDITS.pack.price / CREDITS.pack.credits) * WORKER.tiers.senior.perHour),
  workerQuestions: WORKER.maxQuestions,
  workerAskDays: WORKER.askDays,
  workerWebChars: WORKER.webChars,
  workerWebHosts: WORKER.webHosts,
  handoverAnswerChars: HANDOVER.maxAnswer,
  taskWorkingHours: TASKS.workingHours,
  handoversPerDay: Number(ALL_RULE_TEMPLATES.find((r) => r.key === "handovers_per_day")?.value ?? 0),
  ...Object.fromEntries(PLANS.flatMap((p) => [[`${p.key}Objects`, p.objects], [`${p.key}Sources`, p.sources], [`${p.key}Credits`, p.credits], [`${p.key}Price`, p.price], [`${p.key}Storage`, p.storageGb], [`${p.key}Advisor`, p.advisorMonthly], [`${p.key}Checks`, p.advisorChecks], [`${p.key}AddressMails`, p.addressMails]])),
  advisorSteps: ADVISOR.modes.ask.steps,
  mirrorTextChars: MIRROR_CHECK.textChars,
  mirrorBatchChars: MIRROR_CHECK.totalChars,
  recordMany: RECORD_MANY.items,
  recordCountMax: RECORD_FIND.countMax,
  recordFindPage: RECORD_FIND.limit,
  advisorCheckSteps: ADVISOR.modes.check.steps,
  advisorLooks: ADVISOR.modes.ask.looks,
  advisorCheckLooks: ADVISOR.modes.check.looks,
  testDays: TRIAL.days,
  startHistory: PLANS[0].historyDays ?? 0,
  runUnfinishedHours: RUN_REPORT.unfinishedHours,
  runSummaryMin: RUN_REPORT.summaryMin,
  heartbeatMinutes: HEARTBEAT.graceMinutes,
  presenceWorkingMinutes: PRESENCE.workingMs / 60_000,
  heartbeatSilentAfter: HEARTBEAT.silentAfter, heartbeatStreakDays: HEARTBEAT.streakDays, reportStepShown: REPORT_STEP.shown, wakeMoveMinutes: WAKE_MOVE.afterMinutes, guessHours: REPORT_GUESS.hoursBack,
  bundleAt: BUNDLE_AT,
  heartbeatHours: HEARTBEAT.lookBackHours,
  earlyReportMinutes: EARLY_REPORT.minutes, twinTitleWords: TWIN_TITLE_WORDS,
  staleHours: STALE.quietHours,
  staleDueHours: STALE.dueWithinHours,
  chatGapDays: CHAT_LOG.gapDays, chatNearHours: CHAT_LOG.nearHours,
  botAskDays: BOT_ASK.days, botAskLookDays: BOT_ASK.lookDays, botAskLaterDays: BOT_ASK.laterDays,
};
const fill = (text: string) => text.replace(/\{(\w+)\}/g, (all, name: string) => (name in FACTS ? FACTS[name].toLocaleString("en").replace(/,/g, " ") : all));

export type DocSectionView = { title: string; text: string[]; steps: string[]; bullets: string[] };
export type DocView = {
  key: string; group: DocGroup; path: string | null; title: string; lead: string;
  short: DocSectionView[]; detail: DocSectionView[];
  tools: { name: string; description: string; readOnly: boolean }[];
};

/** The packages are the cloud's (rule 44): a self-hosted server has neither their page nor what other pages say of Free and Pro. */
const offered = (key: string) => !(selfHost() && key === "packages");
const holds = <T extends { en: string }>(lines: T[] = []) => (selfHost() ? lines.filter((l) => !/\b(Free|Pro)\b/.test(l.en)) : lines);

const here = (s: DocSection) => !s.only || s.only === (selfHost() ? "own" : "cloud");

const section = (s: DocSection, locale: Locale): DocSectionView => ({
  title: s.title[locale],
  text: holds(s.text).map((t) => fill(t[locale])),
  steps: holds(s.steps).map((t) => fill(t[locale])),
  bullets: holds(s.bullets).map((t) => fill(t[locale])),
});

/** One page, in one language, with the facts filled in and the tools read from the server. */
export async function docFor(key: string, locale: Locale): Promise<DocView | null> {
  const page = DOC_PAGES.find((p) => p.key === key);
  if (!page || !offered(key)) return null;
  const wanted = page.tools ?? [];
  const tools = wanted.length ? (await toolCatalog()).filter((tool) => wanted.some((w) => (w.endsWith("_") ? tool.name.startsWith(w) : tool.name === w))) : [];
  return {
    key: page.key, group: page.group, path: page.path, title: page.title[locale], lead: fill(page.lead[locale]),
    short: page.short.filter(here).map((s) => section(s, locale)), detail: page.detail.filter(here).map((s) => section(s, locale)),
    tools: tools.map((tool) => ({ name: tool.name, description: locale === "de" ? (TOOLS_DE[tool.name] ?? tool.description) : tool.description, readOnly: tool.readOnly })),
  };
}

/** Pages in the order the sidebar shows them (the Office's rooms after it, the Archive's pages after it); the rest after, as they come. */
const NAV_ORDER = ["desk", "workplace", "rooms", "timetable", "mail", "tasks", "contacts", "plan", "projects", "kpis", "journey", "budget", "sparring", "archive", "documents", "files", "journal", "knowledge", "rules", "skills", "team", "accounts"];
const navRank = (key: string) => (NAV_ORDER.includes(key) ? NAV_ORDER.indexOf(key) : NAV_ORDER.length);

/** The table of contents, grouped like the navigation. */
export const docIndex = (locale: Locale) =>
  DOC_GROUPS.map((g) => ({ key: g.key, title: g.title[locale], pages: DOC_PAGES.filter((p) => p.group === g.key && offered(p.key)).sort((a, b) => navRank(a.key) - navRank(b.key)).map((p) => ({ key: p.key, title: p.title[locale], lead: fill(p.lead[locale]) })) }));

/** A page as plain text, for an agent. */
export function docMarkdown(doc: DocView): string {
  return docBlocks(doc).join("\n\n");
}

/** A page as its blocks in order: the title with the lead, each section, the tools. What `docPart` pages over. */
export function docBlocks(doc: DocView): string[] {
  const part = (s: DocSectionView) => [`## ${s.title}`, ...s.text, ...s.steps.map((t, i) => `${i + 1}. ${t}`), ...s.bullets.map((t) => `- ${t}`)].join("\n");
  return [`# ${doc.title}\n\n${doc.lead}`, ...doc.short.map(part), ...doc.detail.map(part), ...(doc.tools.length ? [`## Tools\n${doc.tools.map((t) => `- ${t.name}${t.readOnly ? " (reads)" : ""}`).join("\n")}`] : [])];
}

/**
 * One part of a page for an agent, whole sections only, at most `maxChars` (a section longer than that comes alone),
 * from the section `from` on: an AI's app cuts a long tool result, so a long page comes a part at a time and nothing
 * is cut in the middle. `next` is where the next part begins, null at the end.
 */
export function docPart(doc: DocView, from = 0, maxChars = 9_000): { text: string; part: number; parts: number; next: number | null } {
  const blocks = docBlocks(doc);
  const starts: number[] = [];
  for (let i = 0, size = Infinity; i < blocks.length; i++) {
    if (size + blocks[i].length > maxChars) { starts.push(i); size = 0; }
    size += blocks[i].length + 2;
  }
  const at = Math.max(0, starts.findLastIndex((s) => s <= Math.max(0, from)));
  const end = starts[at + 1] ?? blocks.length;
  return { text: blocks.slice(starts[at], end).join("\n\n"), part: at + 1, parts: starts.length, next: end < blocks.length ? end : null };
}
