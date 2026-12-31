import { selfHost } from "@/core/self-host";
import { noCloudAi } from "@/core/out-of-reach";
import { ProButton } from "@/components/Pro";
import { aheadView, planNotices } from "@/core/ops";
import type { ProReason } from "@/core/plans";
import { proHere } from "@/lib/pro";
import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { Activity, Bot, Check, CheckCheck, ChevronRight, CircleCheck, Clock, FlaskConical, Info, LayoutDashboard, Lock, Mail, MessageCircle, PenLine, Plus, Send, Smartphone, Sparkles, X } from "lucide-react";
import { PulsePanel } from "./PulsePanel";
import { Advice, HandTo, Today, TODAY } from "./Today";
import { figureTile } from "../team/Figure";
import { FigureTiles } from "@/components/WorkDesk";
import { liveRefHref } from "@/lib/live-rows";
import { TabPending } from "./TabPending";
import { MobileApps } from "@/components/MobileApps";
import { ActionForm } from "@/components/ActionForm";
import { SyncChart, SyncRing } from "@/components/SyncBackup";
import { Composer, VoiceField } from "@/components/Voice";
import { DocumentLinks } from "@/components/DocumentLinks";
import { FileLinks } from "@/components/FileLinks";
import { FormFields, formHasText } from "@/components/FormFields";
import { KpiChart } from "@/components/KpiChart";
import { Mark } from "@/components/Mark";
import { Markdown } from "@/components/Markdown";
import { NewDialog } from "@/components/NewDialog";
import { DeskLog } from "@/components/DeskLog";
import { DecidedList } from "@/components/DecidedList";
import { MoreRows } from "@/components/MoreRows";
import { Spark } from "@/components/Spark";
import { AheadBand, AheadCard } from "@/components/Ahead";
import { format, Frame } from "@/components/ui";
import { getI18n, type Dict } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { kpiSources, kpiFigures, MEMBER_VIEW, handoverPath, deskToday, founderTasks, journalLive, syncState, botOnboarding, accessReach, reachWoken, REACH, advisorSetup, buildOuts, companiesHeld, NO_BUILD_OUTS, BUILD_OUT, STAGE, companyStage, actorMembers, connectorName, withConnector, deskPlumbing, playgroundGet, blocklistProposalOpen, cofounderPresence, DESK_PERIODS, DESK_PROJECTS, deskBoard, deskKpiChoices, deskStatus, documentsAbout, filesAbout, handoverLinkFor, handoverList, handoversClosed, mailImportStatus, mailSubjects, contactMailNotice, coachWelcome, workerCredits, workerProgress, type DocumentInfo, itemList, roleList, settlingIn, mirrorInventory, mirrorChecksum, setupFeed, takeoverReadiness, SYNC_PROMISE, syncBacklog, syncHistory, mirrorPlaces, mirrorIgnored, mirrorSyncPieces, gapNames, aiUsage, startState, founderOverdueCount, FIRST_WEEK_QUIET_MS, handPatience, PATIENCE, teamTasks, routinesSilent, routineCarriers, founderWaiting, tasksStale, workDay, mailsOut, type MailSender, mailWithTeam, type DeskPeriod, type FileInfo } from "@/core/ops";
import { channelsOf, whatsappConfigured, whatsappNumber } from "@/core/channels";
import { googleConfigured, inboundConfigured, inboxAddress, mailboxesOf } from "@/core/mail";
import { CopyButton, CopyField } from "@/components/CopyField";
import { requireWorkspace, START_COOKIE } from "@/lib/session";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { STAGE_VIEW, stageViewOf } from "@/components/nav-all";
import { origin } from "@/lib/origin";
import { CoachWelcome } from "@/components/CoachWelcome";
import { answerFounderTask, buildOut, buildOutsRest, setContactMail, answerHandover, handoverLink, closeStart, startWhatsApp, createTask, closeTask, deskKpi, playground, resolveItem, askSetup, changeAiAccount, ignorePiece } from "../actions";
import { PlaygroundBusy } from "@/components/PlaygroundBusy";
import { messages } from "@/core/messages";
import { SetupStations, SetupView, stationsOf, type Turn } from "./Setup";
import { CoachButton } from "../journey/Coach";

type Item = Awaited<ReturnType<typeof itemList>>[number];
type Board = Awaited<ReturnType<typeof deskBoard>>;
type F = ReturnType<typeof format>;
/** The first view (`today`, `Today.tsx`) stands by itself; the others share one middle, as tabs like the phone app's: what to decide, the pulse (the company's day), the conversation, the tasks under way (with
 * what is handed out; old links to `?v=out` land there). The ideas open from their card on the side; the sync with
 * another AI is a tab of the Office. */
const VIEWS = ["start", "today", "need", "pulse", "talk", "mine", "grow"] as const;
type View = (typeof VIEWS)[number];
/** Which page of the navigation a tool belongs to, by its prefix (`<area>_<verb>`), to say where the co-founder is at. */
const AREA_NAV: Record<string, Exclude<keyof Dict["nav"], "open" | "stagePreview">> = {
  desk: "desk", timetable: "schedule", rule: "rules", skill: "skills", knowledge: "brain", team: "team", account: "accounts",
  journal: "journal", kpi: "kpis", source: "sources", incoming: "sources", translation: "sources", contract: "contracts",
  record: "contracts", document: "documents", file: "files", mail: "connect", project: "projects", budget: "budget", journey: "journey", plan: "mandate",
};

/**
 * The desk is the one place where the human and the co-founder meet, built to be read at a glance and in the
 * shape of a messenger. On top one sentence on how things stand, the figures the human chose and the projects
 * under way. Then what waits for the human, pinned, each with the one thing to do. Then the conversation by
 * day: what the co-founder did, what the human asked of it and what came back. The field to write stays at
 * the bottom. There is no second page for any of it.
 */
export default async function Desk({ searchParams }: { searchParams: Promise<{ p?: string; k?: string; v?: string; s?: string; ai?: string; run?: string; pr?: string }> }) {
  const { workspace, user, demo, support, playground: inPlayground } = await requireWorkspace();
  /** Whether this person has more than one company here, which their AI must not mix (rule 43). */
  const several = Boolean(workspace.heldBy) || (await companiesHeld(user.id)).length > 0;
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.desk;
  const q = await searchParams;
  const offer = await proHere();
  const ending = offer?.ending && !offer.requestedAt ? offer.trialUntil : null;
  // During the trial Pro's own limits hold, so only the note on its end offers something.
  const notices = offer ? new Map([...(await planNotices(workspace.id))].filter(([, reason]) => !offer.trialUntil || reason === "trial")) : null;
  // The command centre moved to the Office.
  if (q.v === "center") redirect("/workplace/sync");
  const period: DeskPeriod = q.p && q.p in DESK_PERIODS ? (q.p as DeskPeriod) : "week";
  // Everything that needs nothing else is asked at once; what follows from it, in one second round below.
  const [members, act, toMe, toHim, status, settling, between, roles, board, choices, presence, channels, forward, boxes, sandbox, handovers, handedBack, archives, silent, waiting, onFounder, stale, dayReport, overdueTasks, base, jar, sync] = await Promise.all([
    actorMembers(workspace.id),
    itemList(workspace.id, "to_human", "open"),
    itemList(workspace.id, "to_human"),
    itemList(workspace.id, "to_agent"),
    deskStatus(workspace.id),
    settlingIn(workspace.id),
    teamTasks(workspace.id, { limit: 6 }),
    roleList(workspace.id),
    deskBoard(workspace.id, { period }),
    deskKpiChoices(workspace.id),
    cofounderPresence(workspace.id),
    channelsOf(workspace.id),
    inboundConfigured() ? inboxAddress(workspace.id) : null,
    mailboxesOf(workspace.id),
    demo || inPlayground ? null : playgroundGet(user.id),
    handoverList(workspace.id),
    handoversClosed(workspace.id),
    mailImportStatus(workspace.id),
    // The heartbeat: routines that missed runs in a row (one quiet line; a single miss is the AI's to catch up on), open
    // tasks nobody noted while their day is near, and the day per agent. The shared demo is rebuilt weekly and nobody
    // reports in it: it would only ever show its runs as missed.
    demo ? { count: 0, since: null, titles: [] } : routinesSilent(workspace.id),
    // What waits on the founder, counted once for the headline and the chip.
    founderWaiting(workspace.id),
    // Tasks somebody noted as waiting on the founder: asks like the questions, answered on the desk.
    founderTasks(workspace.id),
    demo ? [] : tasksStale(workspace.id),
    workDay(workspace.id),
    // Open tasks past their day that wait on the founder, counted for the one line on top; the team's own are its
    // to tidy (briefing) and stand on the page Tasks and under "Today".
    founderOverdueCount(workspace.id),
    origin(),
    cookies(),
    // Routines that live in another AI and were not compared lately: one quiet line, like the silent ones.
    demo ? null : syncState(workspace.id),
  ]);
  // What needs only the first round is started at once and awaited where it is used, so no read waits on another
  // without need: every tab is the whole page read again.
  const early = startState(workspace) === "alongside";
  const stageView = demo || inPlayground ? stageViewOf(jar.get(STAGE_VIEW)?.value) : null;
  const later = Promise.all([
    // Once set up, wherever something is mirrored: how far the office lags behind the AI's own app, as the tick
    // measured it last (`readinessTick`, every few minutes), and lately: a ring around the mark and a section in its
    // dialog. Whether another AI could take over, with its gaps, is under AI & access.
    early ? null : syncBacklog(workspace.id, undefined, { measured: true }),
    early ? null : syncHistory(workspace.id),
    early ? [] : mirrorPlaces(workspace.id),
    early ? [] : mirrorIgnored(workspace.id),
    early ? [] : mirrorSyncPieces(workspace.id),
    // An AI that said it is in its limit right now: what is due waits on it, so the desk says so in one line.
    aiUsage(workspace.id, 1).then((l) => l.filter((u) => u.limitedNow)),
    // The stage the company stands in decides what the desk has to say: figures from routine on, the build-outs of its stage.
    companyStage(workspace.id, { view: stageView }),
    early || settling.open > 0 ? NO_BUILD_OUTS : buildOuts(workspace.id, { view: stageView }),
  ]);
  // Awaited below; should something before it fail, its own failure is not a second, unhandled one.
  later.catch(() => {});
  // Routines nobody carries (no AI for them ever came): said at once, not after missed runs, with the way to an AI.
  const unstaffed = demo ? null : (await routineCarriers(workspace.id)).unstaffed;
  const wa = whatsappConfigured() ? { linked: channels.some((c) => c.kind === "whatsapp" && c.userId === user.id && c.linkedAt), number: whatsappNumber() } : null;
  const dot = { now: "bg-ok", recent: "bg-ok", away: "bg-warn", never: "bg-danger" }[presence.state];
  // While it works: what it is at, read off the tool it called last; after that, since when it has been quiet.
  const area = (tool: string | null) => {
    if (!tool) return null;
    if (tool === "briefing") return x.briefingNow;
    const nav = AREA_NAV[tool.split("_")[0]];
    return nav ? x.inArea(t.nav[nav]) : null;
  };
  const nowMs = new Date().getTime();
  const sinceLast = presence.lastSeen ? Math.max(0, nowMs - presence.lastSeen.getTime()) : 0;
  // The rhythm it wakes itself in, when it keeps one: how often, and when it is due next.
  const clock = new Intl.DateTimeFormat(intlLocale(locale), { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  const rhythm = presence.rhythm;
  // What its AI reported about the recurring task that wakes it, held against the visits: reported, confirmed, silent.
  const wake = presence.wake;
  const seen = presence.activity === "working" ? x.atWork(area(presence.lastTool), x.secondsAgo(Math.round(sinceLast / 1000)))
    : rhythm ? (rhythm.late ? x.rhythmLate(clock.format(rhythm.next)) : x.rhythm(rhythm.everyMinutes, clock.format(rhythm.next)))
    : presence.activity === "quiet" ? x.quietFor(Math.max(1, Math.floor(sinceLast / 60_000)))
    : presence.state === "now" || presence.state === "never" ? x.presence[presence.state] : x.lastHere(f.when(presence.lastSeen!));
  const member = (key: string | null) => roles.find((r) => r.key === key)?.name ?? key ?? x.cofounder;
  // Open questions are pinned on top; everything else is the conversation.
  const moved = (i: Item) => i.resolvedAt ?? i.createdAt;
  const pinned = act.filter((i) => i.kind !== "info");
  // The mail a question came from, by its subject, so the founder sees what it is about and opens it with a click.
  const fromMail = await mailSubjects(workspace.id, pinned.map((i) => i.sourceMail));
  // Told once, in a company from before: people from mail become contacts by themselves. The founder's to answer, not support's.
  const mailNotice = support ? null : await contactMailNotice(workspace.id);
  const noticeTitle = mailNotice ? (mailNotice.begun ? x.mailContacts.since : x.mailContacts.from)(mailNotice.from.toLocaleDateString(intlLocale(locale), { day: "numeric", month: "long", timeZone: workspace.timezone })) : "";
  // What a coach prepared before the founder took the company over (rule 41), until the founder saw it.
  const welcome = demo || support || inPlayground ? null : await coachWelcome(workspace.id);
  // Handovers the human still has to carry into another AI wait here too; once the answer is back they are the giver's.
  const carry = handovers.filter((h) => !h.handover?.answered && h.handover?.way === "by_hand");
  // Handovers a worker is on, with its run and last steps.
  const atWork = handovers.filter((h) => !h.handover?.answered && h.handover?.way === "worker");
  // What waits on the founder: their decisions and the handovers only they carry, never a missed run (the AI's to settle).
  const waitingOnYou = waiting.count;
  // Of those, the questions the AI goes on without meanwhile: counted, never pressed.
  const canWait = waiting.canWait;
  // What hangs on the handovers: the material that went with them and, for a worker, the result it left.
  const handoverIds = [...handovers, ...handedBack].map((h) => h.id);
  // Handovers have their own list ("Handed out"); what the team asks of each other without them stays here.
  const teamOnly = between.filter((i) => !i.handover);
  // Of those, only what waits on an answer is the human's to see under "Needs you"; the rest is counted.
  const teamAsks = teamOnly.filter((i) => i.state === "input_required");
  const teamBusy = teamOnly.length - teamAsks.length;
  // What the human already decided or answered, newest first: the closed part of the same list.
  // A question the AI withdrew is no decision of the human's: it is only in the conversation, marked as withdrawn.
  const decided = toMe.filter((i) => i.kind !== "info" && i.status !== "open" && i.status !== "cancelled").sort((a, b) => moved(b).getTime() - moved(a).getTime()).slice(0, 20);
  // What members of the team gave each other has its own block; among the human's items only a refusal arrives, as a note.
  const mine = toHim.filter((i) => !i.createdBy.startsWith("agent:"));
  const talk = [...toMe.filter((i) => i.kind === "info" || i.status !== "open"), ...mine];
  // The human's own tasks, newest first.
  const tasks = [...mine].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  // What the middle shows: the conversation, the list of what waits for the human, or their own tasks.
  // The first week is the desk's own view while the co-founder settles in: what it is at, what is done, what
  // comes. Once every step is done the chip goes and the desk opens on the conversation, the way it works from then.
  const current = settling.steps.find((st) => !st.done);
  // Running alongside, the setup is the desk's own view from the start, connecting the founder's AI included.
  const alongside = startState(workspace) === "alongside";
  // The setup is the desk's own view for as long as the one-sentence start lasts, its steps done included.
  const firstWeek = alongside;
  const shownIds = [...pinned, ...talk].map((i) => i.id);
  const [progress, handoverFiles, handoverDocs, linkPairs, files, documents, moving] = await Promise.all([
    workerProgress(workspace.id, [...atWork, ...handedBack].filter((h) => h.handover?.way === "worker").map((h) => h.id)),
    filesAbout(workspace.id, "item", handoverIds),
    documentsAbout(workspace.id, "item", handoverIds),
    // The link of each handover the human carries, for the AI they carry it to.
    Promise.all(carry.map(async (h) => [h.id, await handoverLinkFor(workspace.id, h.id)] as const)),
    filesAbout(workspace.id, "item", shownIds),
    documentsAbout(workspace.id, "item", shownIds),
    // The pieces found there and how many are confirmed word for word.
    firstWeek ? mirrorInventory(workspace.id) : null,
  ]);
  // The setup while running alongside: its conversation and what is still open at the check. Once set up, the
  // command centre: one checksum over the mirror and its last checks, wherever something was mirrored.
  // Every mail that left its mailbox in the last week, however it was sent, for the conversation.
  const outMails = support || firstWeek ? [] : await mailsOut(workspace.id, new Date(nowMs - 7 * 86400_000));
  // Mail given to a member and left unread for hours (mail distribution), per member; it goes back by itself later.
  const [lateMail, teamNames] = firstWeek ? [[], []] : await Promise.all([mailWithTeam(workspace.id).then((l) => l.filter((m) => m.late > 0)), roleList(workspace.id)]);
  const [feed, readiness, sum, reach, botsOn] = await Promise.all([
    firstWeek ? setupFeed(workspace.id, workspace.shadowSince ?? workspace.createdAt) : [],
    firstWeek ? takeoverReadiness(workspace.id) : null,
    alongside ? null : mirrorChecksum(workspace.id),
    accessReach(workspace.id),
    firstWeek ? botOnboarding(workspace.id, workspace.shadowSince ?? workspace.createdAt) : [],
  ]);
  const [backupMeasured, backupPast, places, ignoredPieces, syncPieces, limited, level, grow] = await later;
  // Shown wherever something is mirrored, once set up.
  const backup = sum ? backupMeasured : null;
  // What would make the co-founder better and is missing: offered once it is set up, never during the setup.
  const links = new Map(linkPairs);
  // What is still open as of the last measurement, in the status of the main AI. What a second AI would need (a
  // rehearsal, a second AI at all) stays with the rehearsal under AI & access; a lagging sync is the ring itself.
  const r = t.connect.ready;
  const statusText = (g: { key: string; count?: number }): string | null => {
    const n = g.count ?? 0;
    switch (g.key) {
      case "off": case "waiting_bots": case "stale": case "routines_unchecked": case "silent": case "unfinished": case "only_there": return r[g.key](n);
      case "note_missing": return r.note_missing;
      case "note_old": return x.backup.noteOld;
      case "not_woken": return r.not_woken(false);
      case "rebuilding": return x.backup.rebuilding(n);
      case "gone_there": return x.backup.gone(n);
      default: return null;
    }
  };
  // With the first few names of the pieces, so the founder sees what it hangs on.
  const statusOpen = (backup?.gaps ?? []).flatMap((g) => {
    const text = statusText(g);
    const list = gapNames(g);
    const names = list.length ? x.backup.names(list, Math.max(0, (g.count ?? 0) - list.length)) : null;
    // What may be kept out of the office from here: pieces off or gone there, by kind and name.
    // The sync's own pieces are never offered: kept out, nothing would compare again.
    const isSync = (p: { kind: string; name: string }) => syncPieces.some((q) => q.kind === p.kind && q.name.toLowerCase() === p.name.toLowerCase());
    const keepOut = g.key === "off" || g.key === "gone_there" ? (g.pieces ?? []).map((p) => ({ ...p, sync: isSync(p) })) : [];
    return text ? [{ key: g.key, text, names, keepOut, you: g.key === "only_there" || g.key === "gone_there" }] : [];
  });
  // The ring's hover card: what is left of the promise, the backlog, what is open, and when it was last compared.
  const tipWords = x.backup.tip;
  const leftPct = backup?.minutes == null ? null : Math.max(0, Math.round((1 - backup.minutes / SYNC_PROMISE.minutes) * 100));
  const backupTip = backup ? {
    title: tipWords.title,
    rows: [
      { k: tipWords.promise(x.backup.dur(SYNC_PROMISE.minutes)), v: leftPct === null ? tipWords.never : leftPct > 0 ? tipWords.left(leftPct) : tipWords.over, warn: !leftPct },
      { k: tipWords.behind, v: backup.minutes === null ? "–" : x.backup.dur(backup.minutes) },
      ...(backup.open > 0 ? [{ k: tipWords.open, v: tipWords.pieces(backup.open) }] : []),
      ...(backup.onlyThere > 0 ? [{ k: tipWords.onlyYou, v: tipWords.services(backup.onlyThere), warn: true }] : []),
      ...(backup.syncedAt ? [{ k: tipWords.last, v: f.when(backup.syncedAt) }] : []),
    ],
    more: tipWords.more,
  } : undefined;
  const backupLabel = backup ? x.backup.ring(backup.minutes === null ? x.backup.never : backup.kept && backup.minutes < 1 ? x.backup.upToDate : x.backup.behind(x.backup.dur(backup.minutes))) : "";
  const cardProps = { roles, x, f, t, member, progress, handoverFiles, handoverDocs, links, base };
  // What the human answered or asked since the co-founder was last here waits for its next visit.
  const sinceSeen = presence.lastSeen?.getTime() ?? Infinity;
  const answeredSince = toMe.filter((i) => i.kind !== "info" && i.status !== "open" && (i.resolvedAt?.getTime() ?? 0) > sinceSeen);
  const givenSince = mine.filter((i) => i.status === "open" && i.createdAt.getTime() > sinceSeen);
  const waitsForHim = answeredSince.length + givenSince.length;
  // Since when the founder's word waits for the AI: the oldest of what it has not seen.
  const waitingTimes = [...answeredSince.map((i) => i.resolvedAt!.getTime()), ...givenSince.map((i) => i.createdAt.getTime())];
  const waitingSince = waitingTimes.length ? new Date(Math.min(...waitingTimes)) : null;
  const ai = presence.agents[0]?.name ?? x.cofounder;
  // Whether the office could call it for what waits: its wake-up address (the chosen AI's first), when it knocked since
  // the AI last looked in, and what the address answered. Read off the access, never stored.
  const wakeOwn = status.agents.filter((a) => !a.roleKey && !a.scope && !a.invitationId && a.nudgeUrl);
  const wakeAccess = wakeOwn.find((a) => a.id === workspace.primaryAccessId) ?? wakeOwn[0];
  const wakeKnockedAt = wakeAccess?.nudgedAt && wakeAccess.nudgedAt.getTime() > sinceSeen ? wakeAccess.nudgedAt : null;
  const wakeLine: { text: string; say: boolean } = rhythm && !rhythm.late ? { text: x.waitsNext(clock.format(rhythm.next)), say: false }
    : !wakeAccess ? { text: x.waitsNoWake(ai), say: true }
    : !wakeKnockedAt ? { text: x.waitsTell(ai), say: true }
    : reach?.get(wakeAccess.id)?.state === "failed" ? { text: x.waitsKnockFailed(clock.format(wakeKnockedAt)), say: true }
    : nowMs - wakeKnockedAt.getTime() < REACH.answerMinutes * 60_000 ? { text: x.waitsKnocked(clock.format(wakeKnockedAt)), say: false }
    : { text: x.waitsKnockedNoLook(clock.format(wakeKnockedAt)), say: true };

  // Figures come with routine (stage 2); before it the headline does not count them either.
  const off = level.shown < 2 ? 0 : board.kpis.filter((k) => k.onTarget === false).length;
  const late = board.projects.running.reduce((n, p) => n + p.late.length, 0);
  const shown = board.kpis.find((k) => k.key === q.k && k.points.length > 1);
  // When it comes next: its rhythm, else its last visit plus the wake-up it reported.
  const nextRun = rhythm?.next ?? (presence.wake && presence.lastSeen ? new Date(presence.lastSeen.getTime() + presence.wake.everyMinutes * 60_000) : null);
  // The notice about contacts from mail is no decision: while the founder watches (before steering, stage
  // 3) they wait under "Build out", from then on under "Needs you", never counted either way.
  const contactsNeed = level.shown >= 3;
  // It is a card on the list too, one that can wait: counted with the rest, so the desk never says
  // there is nothing to decide above a card that asks for a yes.
  const contactsWait = contactsNeed && mailNotice ? 1 : 0;
  // A chip is there only when there is something behind it: the conversation always, the setup while it lasts, the
  // command centre once set up, and the lists only with something in them.
  const has: Record<View, boolean> = { start: firstWeek, today: !firstWeek, need: true, pulse: !firstWeek, talk: true, mine: true, grow: grow.list.length > 0 || grow.steps.some((st) => st.state === "later") || (!contactsNeed && Boolean(mailNotice)) };
  const shownViews = VIEWS.filter((v) => has[v]);
  // The tabs over the middle, as in the phone app: decide, pulse, talk, tasks (and the setup while it lasts).
  const tabs = shownViews.filter((v): v is Exclude<View, "grow"> => v !== "grow");
  // What is under way: the founder's tasks still open and what a worker is on or is being checked.
  const outOpen = handovers.filter((h) => !carry.includes(h));
  // Pieces that differ from where they live, once set up: one line that leads to the sync in the Office.
  // The setup as one bar of stations, putting everything in and then the office, and the one it is at.
  const stations = firstWeek ? stationsOf(x.setupLive, settling.steps) : [];
  const station = stations.find((st) => !st.done);
  const docked = status.agents.some((a) => !a.roleKey && (a.lastUsedAt || a.clientId));
  // The founder's own AI: whether it came, and whether it fetched its briefing since this phase began.
  const own = status.agents.filter((a) => !a.roleKey && !a.scope && !a.invitationId);
  // The accesses a new account can be: the founder's own AIs that may write.
  const switchable = own.filter((a) => a.access === "write");
  const since = workspace.shadowSince?.getTime() ?? 0;
  const connected = own.some((a) => a.lastUsedAt || a.clientId);
  const briefed = !alongside || own.some((a) => a.visits.some((v) => new Date(v).getTime() >= since));
  // The setup is a companion, not a gate. During the first takeover it is what there is to watch (what the AI puts in
  // and what the check answers), so the desk opens on it; every page stays open meanwhile.
  const takenOver = alongside && settling.steps.length > 0 && settling.steps.every((st) => st.done);
  // A fresh visit opens on the first tab (the setup while it lasts, else what to decide), whether or not something waits.
  const home: View = tabs[0];
  const asked = q.v === "out" ? "mine" : q.v;
  const view = shownViews.find((v) => v === asked) ?? home;
  // Where the co-founder thinks, if it is one of the chat apps: a link back into it.
  const chatApp = /grok/i.test(ai) ? "https://grok.com/" : /claude/i.test(ai) ? "https://claude.ai/new" : /chatgpt|openai/i.test(ai) ? "https://chatgpt.com/" : null;
  // What the right part shows: what the two work on, or what the co-founder did last.
  const side = q.s === "log" ? "log" : q.s === "day" ? "day" : "work";
  // In the first stage the side shows what the AI did and its day; the projects come with routine.
  const sideShown = firstWeek ? "log" : level.shown < 2 && side === "work" ? "log" : side;
  const split = sideShown === "work";
  const href = (o: { p?: string; k?: string | null; v?: View; s?: "work" | "log" | "day" }) => {
    const params = new URLSearchParams();
    const p = o.p ?? period, k = o.k === undefined ? q.k : o.k, v = o.v ?? view, sd = o.s ?? side;
    if (p !== "week") params.set("p", p);
    if (k) params.set("k", k);
    if (v !== home) params.set("v", v);
    if (sd !== "work") params.set("s", sd);
    return `/desk${params.size ? `?${params}` : ""}`;
  };

  // The conversation by day, newest first. A thing stands at the day something last happened to it.
  const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" });
  const dayName = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Berlin" });
  const time = new Intl.DateTimeFormat(intlLocale(locale), { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  const now = new Date();
  const today = dayKey.format(now), yesterday = dayKey.format(new Date(now.getTime() - 86400_000));
  // A time on the timetable: the hour today, otherwise the weekday with it; further than a week away the date.
  const weekday = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short", timeZone: "Europe/Berlin" });
  const dated = new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "numeric", timeZone: "Europe/Berlin" });
  const dayOf = (at: Date) => (dayKey.format(at) === today ? null : Math.abs(at.getTime() - now.getTime()) < 6 * 86400_000 ? weekday.format(at) : dated.format(at));
  const when = (at: Date) => [dayOf(at), time.format(at)].filter(Boolean).join(" ");
  // Who wrote: the team member by its name, else the co-founder; never the AI it thinks with.
  const who = (actor: string) => members.get(actor) ?? (actor.startsWith("agent:") ? x.fromCofounder : f.actor(actor));
  const writer = (actor: string) => members.get(actor);
  const days = new Map<string, { at: Date; items: Item[]; work: Board["work"]; mails: typeof outMails }>();
  const day = (at: Date) => {
    const key = dayKey.format(at);
    if (!days.has(key)) days.set(key, { at, items: [], work: [], mails: [] });
    return days.get(key)!;
  };
  for (const i of talk) day(moved(i)).items.push(i);
  for (const e of board.work) day(e.at).work.push(e);
  // Mail that went out stands on the day it went out, gathered per look the office took into the mailbox.
  for (const m of outMails) day(m.sentAt).mails.push(m);
  const sender = (sd: MailSender) => (sd.by === "you" ? x.mailsOut.you : sd.by === "ai" ? sd.name : sd.mailer ? x.mailsOut.unknownWith(sd.mailer) : x.mailsOut.unknown);
  // "from you", "from Grok", but plainly "Sender unknown".
  const fromSender = (sd: MailSender) => (sd.by === "unknown" ? sender(sd) : `${x.mailsOut.from} ${sender(sd)}`);
  const relationOf = t.contacts.relation;
  const thread = [...days].sort((a, b) => b[0].localeCompare(a[0]));
  const openTasks = tasks.filter((i) => i.status === "open");
  const closedTasks = tasks.filter((i) => i.status !== "open");
  // What the co-founder did last, newest first: a log beside the conversation.
  // Left out: the saving of single objects and the hanging of files and documents on things, which is how the
  // work is stored, not what was done.
  const plumbing = deskPlumbing;
  const log = board.work.filter((e) => !plumbing(e.type)).sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 40);

  const panel = "flex min-h-0 flex-col rounded-xl border border-line bg-panel/70";
  // The ways in a new account does not know yet, side by side in one row: each goes once it is done, or when the
  // person closes it (on this device). Connecting the AI is the one that cannot be closed.
  const closed = new Set((jar.get(START_COOKIE)?.value ?? "").split(","));
  const small = "btn px-2.5 py-1 text-xs";
  const starts = demo || inPlayground ? [] : [
    { key: "connect", icon: Bot, text: [x.start.connect[0], withConnector(x.start.connect[1], connectorName(workspace.name))], must: true, done: status.setup.agent,
      action: <div className="flex flex-wrap gap-1.5">{(["claude", "chatgpt", "grok"] as const).map((ai) => <Link key={ai} href={`/connect?ai=${ai}#connect`} className={small}>{t.connect.guide.names[ai]}</Link>)}<Link href="/connect?ai=other#connect" className={small}>{x.connectOther}</Link></div> },
    // Not a step to tick off but a place to look into again: it stays until the person closes it, and once there is one it says where else to find it.
    { key: "sandbox", icon: FlaskConical, text: sandbox?.mandate ? x.start.sandboxThere : x.start.sandbox, done: false,
      action: <form action={playground}><button name="do" value="enter" className={small}>{x.start.sandboxOpen}</button><PlaygroundBusy texts={t.playground.working} /></form> },
    { key: "whatsapp", icon: MessageCircle, text: x.start.whatsapp, done: !wa || wa.linked,
      action: <form action={startWhatsApp}><button className={small}>{x.start.whatsappSetup}</button></form> },
    // The mailbox is a step of its own, explained on Channels before the jump to Google; forwarding is another, apart.
    { key: "mailbox", icon: Mail, text: x.start.mailbox, done: !googleConfigured() || boxes.length > 0, action: <Link href="/channels#mail" className={small}>{x.start.mailboxSetup}</Link> },
    ...(forward ? [{ key: "mail", icon: Mail, text: x.start.mail, done: boxes.length > 0, action: <CopyField small value={forward} label="" copy={t.common.copy} /> }] : []),
  ].filter((st) => !st.done && ("must" in st || !closed.has(st.key)));

  // A company from before contacts came from mail is told once, before it begins; the answer ends the notice.
  const contactsCard = mailNotice && (
    <details className="group rounded-xl border border-line bg-bg">
      <summary className="flex cursor-pointer list-none items-start gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={15} aria-hidden className="mt-0.5 shrink-0 text-mute group-open:rotate-90" />
        <h3 className="min-w-0 flex-1 font-medium">{noticeTitle}</h3>
        <span className="shrink-0 rounded-full border border-line px-2.5 py-0.5 text-xs text-mute">{x.kindCanWait}</span>
      </summary>
      <ActionForm action={setContactMail} success={t.common.saved} className="flex flex-col gap-3 px-4 pb-3">
        <p className="text-xs text-mute">{x.mailContacts.hint}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button name="mode" value="auto" className="btn-primary px-3 py-1.5">{mailNotice.begun ? x.mailContacts.fine : x.mailContacts.now}</button>
          <button name="mode" value="suggest" className="btn px-3 py-1.5">{x.mailContacts.suggest}</button>
          <button name="mode" value="off" className="btn px-3 py-1.5">{x.mailContacts.off}</button>
        </div>
      </ActionForm>
    </details>
  );

  const pickFigures = (space: string) => (
    <NewDialog label={x.figure} title={x.figuresTitle} close={t.common.close} trigger={{ className: `flex cursor-pointer items-center gap-1.5 text-xs text-mute hover:text-ink ${space}`, content: <><Plus size={13} aria-hidden /> {x.figure}</> }}>
      <FigurePicker choices={choices} x={x} areas={t.kpis.category} saved={t.common.saved} />
    </NewDialog>
  );
  // The figures stand as one list at the head of the side, over the co-founder, once the founder chose any (here or on the page Figures): name, value, change and trend per line,
  // the period above them, and the plus below. Before stage 2 and while the start runs, there are none.
  const figuresCard = firstWeek || level.shown < 2 || !board.chosen ? null : (
    <section aria-label={x.figuresHead} className={`${panel} shrink-0`}>
      <div className="flex items-center gap-2 border-b border-line px-4 py-2">
        <h2 className="text-xs uppercase tracking-wider text-mute">{x.figuresHead}</h2>
        <nav className="ml-auto inline-flex rounded-lg border border-line bg-bg/40 p-0.5 text-xs">
          {(Object.keys(DESK_PERIODS) as DeskPeriod[]).map((p) => (
            <Link key={p} href={href({ p })} scroll={false} aria-current={p === period ? "true" : undefined} className={`rounded-md px-2 py-0.5 ${p === period ? "bg-panel text-ink" : "text-mute hover:text-ink"}`}>{x.period[p]}</Link>
          ))}
        </nav>
      </div>
      <ul className="py-1">
        {board.kpis.map((k) => (
          <li key={k.key}>
            <Link href={href({ k: shown?.key === k.key ? null : k.key })} scroll={false} title={[k.name, !board.chosen ? x.figuresDefault : null, k.at ? `${x.asOf} ${f.when(k.at)}${k.stale ? ` · ${x.figureStale}` : ""}` : null].filter(Boolean).join(" · ")} className={`flex items-center gap-3 px-4 py-1.5 hover:bg-bg/40 ${shown?.key === k.key ? "bg-bg/40" : ""}`}>
              <span className="flex min-w-0 flex-1 items-center gap-1.5 text-mute">
                <span className="truncate">{k.name}</span>
                {k.onTarget === false ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" /> : k.stale && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn" />}
              </span>
              <span className="shrink-0 font-medium tabular-nums">{k.value === null ? "–" : f.num(k.value)}{k.value !== null && k.unit && <span className="ml-1 text-xs font-normal text-mute">{k.unit}</span>}</span>
              {/* An old value says since when instead of a change, so it is never taken for today's. */}
              <span className={`w-16 shrink-0 text-right text-xs tabular-nums ${k.stale ? "text-warn" : "text-mute"}`}>{k.value === null ? x.figureEmpty : k.stale && k.at ? f.day(k.at) : k.change === null ? (k.target === null ? "" : `${x.target} ${f.num(k.target)}`) : change(k, f)}</span>
              <span className="w-14 shrink-0">{k.points.length > 1 && <Spark values={k.points.map((pt) => pt.value)} className="h-4 w-14" />}</span>
            </Link>
          </li>
        ))}
      </ul>
      {/* Choosing is where the figures are: one quiet line below them. */}
      <div className="border-t border-line">
        {pickFigures("w-full px-4 py-1.5")}
      </div>
    </section>
  );

  // The field to write to the AI stands below every tab.
  const composer = (
    <div className="shrink-0 p-3 pt-1">
      <Composer compact action={createTask} t={{ ...t.voice, placeholder: x.placeholder, hint: x.hint, send: x.send, sent: t.common.sent }} />
    </div>
  );

  // A question in full with everything to answer it: on its card under "Decide" and in the dialog of the first view.
  const ahead = await aheadView(workspace.id);
  /** What the advisor worked out for one question or task, above the way to answer it oneself. */
  const proposal = (id: string) => {
    const hint = ahead?.hints.find((h) => h.about.kind === "item" && h.about.key === id && h.state === "ready");
    return hint ? <div className="mb-3 mt-3"><AheadCard hint={hint} t={t} locale={locale} /></div> : null;
  };
  const answer = (i: Item) => (
    <>
      {i.canWait && <p className="mb-2 text-xs text-mute">{x.canWaitHint}</p>}
      {i.body && <Markdown text={i.body} className="text-mute" />}
      {i.sourceMail && fromMail.has(i.sourceMail) && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-mute"><Mail size={12} aria-hidden /> {t.tasks.fromMail}: <Link href={`/mail?m=${i.sourceMail}`} className="underline underline-offset-4 hover:text-ink">{fromMail.get(i.sourceMail) || t.tasks.noSubject}</Link></p>
      )}
      {(() => {
        // Waking an AI: the card speaks plainly, the address and the secret stand only under "Details".
        const c = i.setupChange as { kind?: string; url?: string; host?: string; signed?: boolean } | null;
        return c?.kind === "access.nudge" && c.url && (
          <details className="mt-2 text-xs text-mute">
            <summary className="cursor-pointer hover:text-ink">{x.nudgeDetails}</summary>
            <p className="mt-1 whitespace-pre-line break-all font-mono">{messages(locale).nudgeProposalDetails(c.url, c.host ?? new URL(c.url).host, Boolean(c.signed))}</p>
          </details>
        );
      })()}
      {(() => {
        // What the AI proposed for "Never into the office" is shown to the founder alone, never to support.
        const entries = support ? [] : blocklistProposalOpen(i.setupChange);
        return entries.length > 0 && (
          <div className="mt-3 text-sm">
            <ul className="flex flex-col gap-1">{entries.map((e, n) => <li key={n} className="flex gap-2"><span className="font-mono">{e.text}</span><span className="text-xs text-mute">{t.settings.blocklist.kinds[e.kind]}</span></li>)}</ul>
            <p className="mt-1 text-xs text-mute">{t.settings.blocklist.proposalOnlyYou}</p>
          </div>
        );
      })()}
      <FileLinks files={files.get(i.id) ?? []} className="mt-3" />
      <DocumentLinks documents={documents.get(i.id) ?? []} className="mt-3" />
      {proposal(i.id)}
      <ActionForm action={resolveItem} success={t.common.sent} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="id" value={i.id} />
        {i.form && <FormFields fields={i.form} choose={x.choose} voice={t.voice} />}
        {(() => {
          const c = i.setupChange as { kind?: string; signed?: boolean } | null;
          return c?.kind === "access.nudge" && !c.signed && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{x.nudgeSecret}</span>
              <input type="password" name="nudge_secret" autoComplete="off" spellCheck={false} maxLength={500} className="field font-mono" />
              <span className="text-xs text-mute">{x.nudgeSecretHint}</span>
            </label>
          );
        })()}
        {/* A form that asks for free text needs no note beside it; the note stays for choices and requests.
            A plain approval has three answers instead: yes, no, or "Change", which opens the field for how. */}
        {!(i.form && formHasText(i.form)) && !plainApproval(i) && <VoiceField t={t.voice} name="response" placeholder={i.kind === "approval" || i.form ? x.note : x.reply} aria-label={i.kind === "approval" || i.form ? x.note : x.reply} />}
        {/* Whether a bot of the AI joins the team has a third answer: later. */}
        {(i.setupChange as { kind?: string } | null)?.kind === "team.add" ? (
          <div className="flex flex-wrap items-center gap-2">
            <button name="status" value="done" className="btn-primary px-3 py-1.5">{x.teamAdd.yes}</button>
            <button name="status" value="declined" formNoValidate className="btn px-3 py-1.5">{x.teamAdd.no}</button>
            <button name="status" value="later" formNoValidate className="btn px-3 py-1.5">{x.teamAdd.later}</button>
          </div>
        ) : plainApproval(i) ? (
          <>
            {/* Pure CSS: the box below opens with the box ticked by "Change"; nothing of it is sent but the words. */}
            <input type="checkbox" id={`change-${i.id}`} className="peer sr-only" />
            <div className="flex flex-wrap items-center gap-2">
              <button name="status" value="done" className="btn-primary px-3 py-1.5">{x.approve}</button>
              <button name="status" value="declined" formNoValidate className="btn px-3 py-1.5">{x.decline}</button>
              <label htmlFor={`change-${i.id}`} className="btn cursor-pointer px-3 py-1.5">{x.change}</label>
            </div>
            <div className="hidden flex-col gap-2 peer-checked:flex">
              <VoiceField t={t.voice} name="response" placeholder={x.changeHint} aria-label={x.changeHint} />
              <div><button name="status" value="change" className="btn px-3 py-1.5">{x.changeSend}</button></div>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button name="status" value="done" className="btn-primary px-3 py-1.5">{i.kind === "approval" ? x.approve : i.form ? x.submit : x.sendAnswer}</button>
            <button name="status" value="declined" formNoValidate className="btn px-3 py-1.5">{i.kind === "approval" ? x.decline : x.cannot}</button>
          </div>
        )}
      </ActionForm>
    </>
  );
  // Who the main AI is, where it is reached and how the office stands with it, behind whatever names it.
  const contact = (trigger: { className: string; content: ReactNode }) => (
    <NewDialog
      openOn="status"
      label={x.contactOpen}
      title={x.contactName}
      close={t.common.close}
      trigger={trigger}
    >
      <div className="flex flex-col gap-5 text-sm text-ink">
        <div className="flex items-center gap-3">
          <Mark size={40} />
          <div>
            <p className="text-base font-medium">{x.contactName}</p>
            <p className="flex items-center gap-1.5 text-mute">{backup ? <SyncRing now={backup} promise={SYNC_PROMISE.minutes} size={8} stroke={1.5} label={backupLabel}><span className={`h-2 w-2 rounded-full ${dot}`} /></SyncRing> : <span className={`h-2 w-2 rounded-full ${dot}`} />} {seen}</p>
          </div>
        </div>
        {/* How far the office lags behind the AI's own app: what a new account would miss now, and lately. */}
        {backup && (
          <section className="flex flex-col gap-2">
            <h3 className="flex items-center gap-2 text-xs uppercase tracking-wider text-mute">
              <span className="min-w-0 flex-1">{x.backup.title}</span>
              <ActionForm action={askSetup} success={x.backup.syncAsked} className="normal-case tracking-normal">
                <input type="hidden" name="what" value="sync" />
                <button className="btn px-2.5 py-1 text-xs">{x.backup.syncNow}</button>
              </ActionForm>
            </h3>
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className={`text-base font-medium ${backup.kept ? "" : "text-warn"}`}>
                {backup.minutes === null ? x.backup.never : backup.minutes < 1 ? x.backup.upToDate : x.backup.behind(x.backup.dur(backup.minutes))}
              </span>
              {backup.minutes !== null && <span className="text-mute">{(backup.kept ? x.backup.kept : x.backup.broken)(x.backup.dur(SYNC_PROMISE.minutes))}</span>}
            </p>
            {backup.syncedAt && <p className="text-xs text-mute">{x.backup.lastSync(f.when(backup.syncedAt))}</p>}
            {backupPast ? (
              <>
                <SyncChart past={backupPast} label={x.backup.chart(SYNC_PROMISE.days)} legendKept={x.backup.legendKept(x.backup.dur(SYNC_PROMISE.minutes))} legendOver={x.backup.legendOver} nowLabel={x.backup.now}
                  day={(d) => d.toLocaleDateString(intlLocale(locale), { weekday: "short", day: "numeric", timeZone: workspace.timezone })} />
                {backupPast.share !== null && <p className="text-xs text-mute">{x.backup.share(Math.round(backupPast.share * 100), SYNC_PROMISE.days)}</p>}
              </>
            ) : <p className="text-xs text-mute">{x.backup.notYet}</p>}
            <p className="text-xs text-mute">{x.backup.explain}</p>
            {/* What is still open as of the last measurement, each with whose it is to close (the AI's or only the founder's). */}
            {statusOpen.length > 0 && (
              <div className="mt-1 flex flex-col gap-1.5">
                <p className="text-xs uppercase tracking-wider text-mute">{x.backup.openTitle}</p>
                <ul className="flex flex-col gap-1.5">
                  {statusOpen.map((o) => (
                    <li key={o.key} className="flex items-start gap-2">
                      <span aria-hidden className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${o.you ? "bg-warn" : "bg-mute"}`} />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        {o.text}
                        {o.names && <span className="text-xs text-mute">{o.names}</span>}
                        {/* Something of the AI that is none of the office's business: kept out on purpose, the founder's call. */}
                        {o.keepOut.length > 0 && (
                          <details className="text-xs">
                            <summary className="cursor-pointer text-mute hover:text-ink">{x.backup.keepOut.open}</summary>
                            <ul className="mt-1 flex flex-col gap-1">
                              {o.keepOut.map((p) => (
                                <li key={`${p.kind}:${p.name}`} className="flex items-center gap-2">
                                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                                  {p.sync ? <span className="text-mute" title={x.backup.keepOut.syncWhy}>{x.backup.keepOut.sync}</span> : (
                                    <ActionForm action={ignorePiece} success={x.backup.keepOut.done(p.name)}>
                                      <input type="hidden" name="kind" value={p.kind} />
                                      <input type="hidden" name="name" value={p.name} />
                                      <button className="btn px-2 py-0.5 text-xs">{x.backup.keepOut.button}</button>
                                    </ActionForm>
                                  )}
                                </li>
                              ))}
                            </ul>
                            <p className="mt-1 text-mute">{x.backup.keepOut.hint}</p>
                          </details>
                        )}
                      </span>
                      <span className={`shrink-0 text-xs ${o.you ? "text-warn" : "text-mute"}`}>{o.you ? x.backup.byYou : x.backup.byAi}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {/* Kept out of the office on purpose, each to take back. */}
            {ignoredPieces.length > 0 && (
              <div className="flex flex-col gap-1 text-xs">
                <p className="text-mute">{x.backup.keepOut.title}</p>
                <ul className="flex flex-wrap gap-1.5">
                  {ignoredPieces.map((p) => (
                    <li key={`${p.kind}:${p.name}`} className="flex items-center gap-1 rounded-full border border-line py-0.5 pl-2.5 pr-1">
                      <span>{p.name}</span>
                      <ActionForm action={ignorePiece} success={x.backup.keepOut.backDone(p.name)}>
                        <input type="hidden" name="kind" value={p.kind} />
                        <input type="hidden" name="name" value={p.name} />
                        <input type="hidden" name="back" value="1" />
                        <button className="rounded-full px-1.5 text-mute hover:text-ink" aria-label={x.backup.keepOut.back(p.name)} title={x.backup.keepOut.back(p.name)}>↺</button>
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {/* Whether mail comes here as it was, without the AI as its messenger: a hint, never something open. */}
            <p className="text-xs text-mute">{boxes.length > 0 ? t.connect.ready.mailDirect : <>{t.connect.ready.mailViaAi} <Link href="/sources?new=mail" className="underline underline-offset-4 hover:text-ink">{t.connect.ready.mailConnect}</Link></>}</p>
            {/* A new account of the AI things ran in: the new access carries on, the old ones go, what ran there is set up again. */}
            {places.length > 0 && switchable.length > 0 && (
              <details className="rounded-xl border border-line px-3 py-2.5">
                <summary className="cursor-pointer font-medium">{t.connect.ready.account.title}</summary>
                <p className="mt-2 text-mute">{t.connect.ready.account.hint}</p>
                <ActionForm action={changeAiAccount} success={t.connect.ready.account.done} className="mt-2 flex flex-col gap-2">
                  <label className="flex flex-col gap-1"><span className="text-xs text-mute">{t.connect.ready.account.place}</span>
                    <select name="livesIn" className="field" defaultValue={places[0]}>{places.map((p) => <option key={p} value={p}>{p}</option>)}</select>
                  </label>
                  <label className="flex flex-col gap-1"><span className="text-xs text-mute">{t.connect.ready.account.to}</span>
                    <select name="to" className="field" defaultValue={[...switchable].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0].id}>{switchable.map((tok) => <option key={tok.id} value={tok.id}>{tok.name}{tok.lastUsedAt ? ` · ${f.when(tok.lastUsedAt)}` : ""}</option>)}</select>
                  </label>
                  {switchable.length > 1 && (
                    <fieldset className="flex flex-col gap-1"><legend className="text-xs text-mute">{t.connect.ready.account.from}</legend>
                      {switchable.map((tok) => <label key={tok.id} className="flex items-center gap-2"><input type="checkbox" name="from" value={tok.id} />{tok.name}{tok.lastUsedAt ? <span className="text-mute"> · {f.when(tok.lastUsedAt)}</span> : null}</label>)}
                    </fieldset>
                  )}
                  <button className="btn self-start py-1">{t.connect.ready.account.submit}</button>
                </ActionForm>
              </details>
            )}
          </section>
        )}
        <section>
          <h3 className="mb-2 text-xs uppercase tracking-wider text-mute">{x.contactReach}</h3>
          <ul className="divide-y divide-line rounded-xl border border-line">
            <li className="flex items-start gap-3 px-3 py-2.5">
              <PenLine size={16} aria-hidden className="mt-0.5 shrink-0 text-mute" />
              <span><span className="font-medium">{x.contactDesk}</span><span className="block text-mute">{x.contactDeskHint}</span></span>
            </li>
            {wa && (
              <li className="flex items-start gap-3 px-3 py-2.5">
                <MessageCircle size={16} aria-hidden className="mt-0.5 shrink-0 text-mute" />
                <span className="min-w-0 flex-1"><span className="font-medium">{x.contactWa}</span><span className="block text-mute">{wa.linked ? x.contactWaLinked : x.contactWaHint}</span></span>
                {wa.linked ? <a href={`https://wa.me/${wa.number}`} target="_blank" rel="noreferrer" className="btn shrink-0 px-2.5 py-1 text-xs">{x.contactWaOpen}</a> : <Link href="/channels#whatsapp" className="btn-primary shrink-0 px-2.5 py-1 text-xs">{x.contactWaSetup}</Link>}
              </li>
            )}
            {!selfHost() && <li className="flex items-start gap-3 px-3 py-2.5">
              <Smartphone size={16} aria-hidden className="mt-0.5 shrink-0 text-mute" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{x.contactApp}</p>
                <p className="mb-2 text-mute">{x.contactAppHint}</p>
                <MobileApps t={t} />
              </div>
            </li>}
            {(forward || boxes.length > 0) && (
              <li className="flex items-start gap-3 px-3 py-2.5">
                <Mail size={16} aria-hidden className="mt-0.5 shrink-0 text-mute" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{x.contactMail}</p>
                  {boxes.map((b) => <p key={b.id} className="text-mute"><span className="text-ink">{b.email}</span> · {x.contactMailbox}</p>)}
                  {forward && <>
                    <div className="text-mute"><CopyField value={forward} label={x.contactMailHint} copy={t.common.copy} /></div>
                  </>}
                  {!boxes.some((b) => b.sends) && <p className="mt-2 text-mute"><Link href="/channels#mail" className="text-ink underline underline-offset-4">{x.contactOwnMailbox}</Link>. {x.contactOwnMailboxHint}</p>}
                </div>
              </li>
            )}
          </ul>
        </section>
        <section>
          <h3 className="mb-2 text-xs uppercase tracking-wider text-mute">{x.contactDid}</h3>
          {presence.recent.length === 0 ? <p className="text-mute">{x.contactNothing}</p> : (
            <ul className="flex flex-col gap-1.5">
              {presence.recent.map((e) => <li key={e.id} className="flex gap-3"><span className="w-24 shrink-0 text-xs tabular-nums text-mute">{f.when(e.at)}</span><span>{e.summary}</span></li>)}
            </ul>
          )}
        </section>
        <section>
          <h3 className="mb-2 text-xs uppercase tracking-wider text-mute">{x.contactThinks}</h3>
          {presence.agents.length === 0 ? <Link href="/connect" className="btn-primary inline-flex px-2.5 py-1 text-xs">{x.contactConnect}</Link> : (
            <ul className="flex flex-col gap-1.5">
              {presence.agents.map((a, n) => <li key={n} className="flex justify-between gap-3"><span>{a.name}</span><span className="text-xs text-mute">{a.lastUsedAt ? x.lastHere(f.when(a.lastUsedAt)) : x.presence.never}</span></li>)}
            </ul>
          )}
        </section>
      </div>
    </NewDialog>
  );
  const banners = (
    <>
      <AheadBand ahead={ahead} t={t} locale={locale} />
      {limited.map((u) => (
        <Link key={u.key} href="/connect#usage" className="-mt-2 flex shrink-0 items-center gap-2 self-start px-1 text-xs text-danger hover:underline">
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-danger" />{t.connect.usage.limitedNow(u.name, u.limitedUntil ? f.when(u.limitedUntil) : null)}
        </Link>
      ))}

      {/* The last days of a trial: until when, what changes, and the way to keep it. Gone once Pro was asked for. */}
      {ending && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-xl border border-line bg-panel px-4 py-3">
          <p className="min-w-0 flex-1 basis-64"><span className="font-medium">{t.pro.trial(ending.toLocaleDateString(intlLocale(locale), { day: "numeric", month: "long", timeZone: workspace.timezone }))}</span> <span className="text-mute">{t.pro.trialAfter}</span></p>
          <ProButton reason="trial">{t.pro.keep}</ProButton>
        </div>
      )}

      {welcome && <CoachWelcome w={welcome} t={t} locale={locale} timezone={workspace.timezone} />}

      {/* Stale team tasks are no banner here: they are the team's to tidy, in its briefing, and listed under "Today". */}

      {/* A mailbox being taken over: one line while it runs, and while it needs the human. Gone when it is done. */}
      {archives.filter((a) => !a.complete || a.state === "reconnect" || a.state === "full").map((a) => {
        const need = a.state === "reconnect" || a.state === "full";
        return (
          <Link key={a.mailboxId} href={boxes.find((b) => b.id === a.mailboxId)?.sends ? "/channels#mail" : `/sources?m=${a.mailboxId}`} className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs ${need ? "border-danger text-danger" : "border-line text-mute hover:text-ink"}`}>
            {need ? t.sources.mail.archive.deskAction(a.account) : t.sources.mail.archive.desk(a.account, a.pct, a.oldest ? f.month(a.oldest.toISOString().slice(0, 7)) : null)}
            {!need && a.doneAt && <span className="text-mute"> · {t.sources.mail.archive.doneBy(f.about(a.doneAt))}</span>}
            {!need && (a.reason === "throttled" || a.strikes > 0) && <span className="text-warn"> · {t.sources.mail.archive.deskSlow}</span>}
          </Link>
        );
      })}

    </>
  );
  // The first steps as cards; on the first view only connecting the AI stands above everything, the rest are offers below.
  const startCards = (list: typeof starts) => list.length === 0 || firstWeek ? null : (
        <section aria-label={x.startTitle} className={`grid shrink-0 gap-3 sm:grid-cols-2 ${["", "lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4"][list.length]}`}>
          {list.map(({ key, icon: Icon, text, action, ...st }) => (
            <div key={key} className={`relative flex flex-col gap-1.5 rounded-xl border bg-panel/70 px-4 py-3 ${"must" in st ? "border-accent" : "border-line"}`}>
              <p className="flex items-center gap-2 pr-6 font-medium"><Icon size={15} aria-hidden className="shrink-0 text-accent" />{text[0]}</p>
              <p className="flex-1 text-xs text-mute">{text[1]}</p>
              <div className="mt-1 min-w-0 text-xs">{action}</div>
              {!("must" in st) && (
                <form action={closeStart} className="absolute right-2 top-2">
                  <button name="key" value={key} aria-label={x.startClose} title={x.startClose} className="rounded p-1 text-mute hover:text-ink"><X size={14} /></button>
                </form>
              )}
            </div>
          ))}
        </section>
  );
  const must = (st: (typeof starts)[number]) => "must" in st;
  // A task that waits on the founder: why, what comes next, what is recommended, and the two ways to go on (their part is done, or someone else takes it), with words if they like.
  const taskAnswer = (a: { id: string; why: string | null } & Parameters<typeof Advice>[0]["a"]) => (<>
    {proposal(a.id)}
    <ActionForm action={answerFounderTask} success={x.overview.answered} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={a.id} />
      {(a.advice || !proposal(a.id)) && <Advice a={a} t={t} />}
      {a.why && <Markdown text={a.why} className="text-mute" />}
      <VoiceField t={t.voice} multiline rows={2} name="words" placeholder={x.overview.words} aria-label={x.overview.words} />
      <div className="flex flex-wrap items-center gap-2">
        <button name="how" value="done" className="btn-primary px-3 py-1.5">{x.overview.done}</button>
        <Link href={`/tasks?t=${a.id}`} className="ml-auto text-xs text-mute underline-offset-4 hover:text-ink hover:underline">{x.overview.openTask}</Link>
      </div>
      <p className="text-xs text-mute">{x.overview.handOr}</p>
      <HandTo a={a} t={t} />
      <p className="text-xs text-mute">{x.overview.handHint}</p>
    </ActionForm>
  </>);

  if (view === "today") {
    const [d, live, { figures: marked }, sources] = await Promise.all([deskToday(workspace.id), journalLive(workspace.id, { limit: 80 }), kpiFigures(workspace.id, choices.chosen.map((k) => k.key), choices.max, MEMBER_VIEW.points), kpiSources(workspace.id, choices.chosen.map((k) => k.key))]);
    const lines = live.filter((e) => e.kind === "event").filter((e) => !plumbing(e.type)).slice(0, TODAY.journal)
      .map((e) => ({ id: e.id, at: e.at, text: e.summary, who: d.names[e.refs.find((r) => r.kind === "by")?.key ?? ""]?.name ?? who(e.actor), href: e.refs[0] ? liveRefHref(e.refs.find((r) => !["raw", "source", "by"].includes(r.kind)) ?? e.refs[0]) : undefined }));
    return (
      <Today d={d} t={t} locale={locale}
        // Marked ones always; the way to choose also without any, once there are figures and their stage is reached.
        figures={marked.length > 0 || (level.shown >= 2 && choices.mine.length > 0) ? (
          <section aria-label={x.figuresHead}>
            <div className="mb-2 flex items-baseline justify-between gap-3">{marked.length > 0 ? <h2 className="text-[15px] font-semibold">{x.figuresHead}</h2> : <span />}{pickFigures("")}</div>
            <FigureTiles figures={marked.map((k) => figureTile(k, { t, locale, timeZone: workspace.timezone, source: sources[k.key] }))} />
          </section>
        ) : null}
        timeZone={workspace.timezone} banners={<>{banners}{startCards(starts.filter(must))}</>} offers={startCards(starts.filter((st) => !must(st)))} status={seen} contact={contact}
        full={(a) => {
          const item = a.kind === "question" ? pinned.find((i) => i.id === a.id) : undefined;
          const h = a.kind === "handover" ? carry.find((c) => c.id === a.id) : undefined;
          return item ? answer(item) : h ? <HandoverCard h={h} open badge={{ text: x.kindHandover, tone: "need" }} {...cardProps} /> : a.kind === "task" ? taskAnswer(a) : <Link href={href({ v: "need" })} className="btn">{x.overview.answer}</Link>;
        }}
        // One tap only where the line says it all: nothing hangs on it and nothing in the setup changes with the yes.
        oneTap={(a) => { const i = pinned.find((p) => p.id === a.id); return Boolean(i && plainApproval(i) && !i.setupChange && !files.get(i.id)?.length && !documents.get(i.id)?.length); }}
        more={contactsWait ? [{ text: noticeTitle, href: href({ v: "need" }) }] : []}
        wait={waitsForHim > 0 && wakeLine.say ? (
          <div className="flex flex-col gap-1.5 text-[13px]/[18px] text-mute">
            <p>{x.waitsForHim(waitsForHim)} {wakeLine.text}</p>
            <CopyField small wrap value={withConnector(x.nudge, connectorName(workspace.name))} label="" copy={t.common.copy} />
          </div>
        ) : null}
        lines={lines} composer={composer} talkHref={href({ v: "talk" })} needHref={href({ v: "need" })} runHref={(id) => `${href({ v: "pulse" })}&run=${encodeURIComponent(id)}`} />
    );
  }

  return (
    <Frame className="flex flex-col gap-4 py-5 text-sm lg:h-dvh lg:min-h-[640px]">
      {/* The first week is under way: a quiet bar along the top says how far, beneath the running one while it works. */}
      {firstWeek && presence.activity !== "working" && (
        <div aria-hidden className="settling-bar"><span style={{ width: `${Math.round((stations.filter((st) => st.done).length / Math.max(1, stations.length)) * 100)}%` }} /></div>
      )}
      <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 pr-8">
        <Mark size={26} />
        <h1 className="min-w-0 flex-1 basis-48 text-lg font-medium">{firstWeek && station ? x.setupLive.headline(station.label, alongside && !docked ? "dock" : waitingOnYou - canWait > 0 ? "you" : presence.activity === "working" ? "working" : "waiting", nextRun && nextRun.getTime() > nowMs ? clock.format(nextRun) : null): x.headline(waitingOnYou + contactsWait, canWait + contactsWait, off, late, overdueTasks)}</h1>
      </header>

      {banners}
      {startCards(starts)}

      {shown && (
        <div className="shrink-0 rounded-xl border border-line bg-panel/70 px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <p><span className="font-medium">{shown.name}</span>
              <span className="ml-2 text-xs text-mute">
                {shown.change !== null && `${change(shown, f)} ${x.against[period]}`}
                {shown.target !== null && ` · ${x.target} ${shown.direction === "up" ? "≥" : "≤"} ${f.num(shown.target)}${shown.unit ? ` ${shown.unit}` : ""}`}
                {shown.at && ` · ${x.asOf} ${f.when(shown.at)}`}
                {shown.stale && <span className="text-warn">{` · ${x.figureStale}`}</span>}
                {" · "}<Link href="/kpis" className="underline underline-offset-4 hover:text-ink">{x.allValues}</Link>
              </span>
            </p>
            <Link href={href({ k: null })} scroll={false} aria-label={x.close} title={x.close} className="text-mute hover:text-ink"><X size={16} /></Link>
          </div>
          <KpiChart label={t.kpis.chartLabel(shown.name, shown.points.length)} locale={intlLocale(locale)} unit={shown.unit} target={shown.target} points={shown.points.map((p) => ({ at: p.at.toISOString(), value: p.value }))} />
        </div>
      )}

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col gap-3">
        {/* The middle is the conversation; a quiet filter above it narrows it to what is still open. */}
        <section className={`${panel} flex-1 max-lg:min-h-[32rem]`}>
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 pt-3.5 pb-3 text-xs text-mute">
            {view === "grow" ? (
              <Link href={href({ v: "talk" })} scroll={false} className="text-[13px] hover:text-ink">← {x.backToTalk}</Link>
            ) : <>
              {/* Tabs as in the phone app, each with its sign and, where something is in it, how many. */}
              <nav aria-label={x.convTitle} className="-mb-3 flex min-w-0 flex-1 gap-2 overflow-x-auto">
                {tabs.map((v) => {
                  const on = v === view;
                  const count = v === "need" ? waitingOnYou + contactsWait : v === "mine" ? openTasks.length + outOpen.length : v === "start" ? settling.open : 0;
                  const Icon = v === "today" ? LayoutDashboard : v === "need" ? CircleCheck : v === "mine" ? Clock : v === "start" ? Sparkles : v === "pulse" ? Activity : MessageCircle;
                  return (
                    <Link key={v} href={href({ v })} scroll={false} prefetch aria-current={on ? "page" : undefined} className={`relative flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-3 pt-0.5 text-[13px] ${on ? "border-accent font-medium text-ink" : "border-transparent text-mute hover:text-ink"}`}>
                      <Icon size={15} aria-hidden className={on ? "text-accent" : undefined} />
                      {v === "start" ? x.setupLive.view : x.tabs[v]}
                      {count > 0 && <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${v === "need" ? "bg-accent text-on-accent" : "bg-line text-mute"}`}>{count}</span>}
                      <TabPending />
                    </Link>
                  );
                })}
              </nav>
            </>}
          </div>

          {view === "start" && (() => {
            // The setup, the one view of the first days in both phases: running alongside, connect the AI (noticed
            // by itself), one sentence to set it going, then the setup as a conversation; afterwards the same view
            // with the steps of setting itself up as stations.
            const g = t.connect.guide;
            const aiName = (q.ai && q.ai in g.names ? g.names[q.ai as keyof typeof g.names] : null) ?? own[0]?.name ?? g.yourAi;
            const connector = connectorName(workspace.name);
            const say = (text: string) => withConnector(text, connector);
            // One sync bot per installation does the takeover. Grok makes it itself from the sentence; elsewhere the
            // founder makes a project of that name and pastes the task there.
            // With several companies in the same AI (rule 43) each gets a sync bot of its own name, and the task says to
            // keep the others out: "everything you know about me" would otherwise bring them in here.
            const syncBot = (text: string) => (several ? text.replaceAll(x.setupLive.syncName, `${connector} Sync`) : text);
            const syncTask = [say(x.setupLive.simpleSentence), ...(several ? [t.companies.several(workspace.name)] : []), syncBot(x.setupLive.syncRole)].join("\n\n");
            const grok = aiName === g.names.grok;
            const start = grok ? `${syncBot(x.setupLive.grokSync)}\n\n---\n\n${syncTask}` : syncTask;
            const startHow = grok ? undefined : syncBot(x.setupLive.startHow(aiName));
            const wakeTitle = messages(workspace.locale).setupAsk.wake.title;
            // A wake-up address that answered its last knock wakes it as well as a routine of its own does.
            const knocked = own.some((a) => reachWoken(reach?.get(a.id)));
            const notWoken = alongside ? Boolean(readiness?.gaps.some((gp) => gp.key === "not_woken")) : !rhythm && !wake && !knocked;
            const wakeAsk = briefed && notWoken && !mine.some((i) => i.status === "open" && i.title === wakeTitle);
            // Whether the desk can knock: with a wake-up address it says so, and when its last knock went unanswered.
            const knock = own.find((a) => a.nudgeUrl);
            // How long to wait before the sentence by hand: its pulse and a few minutes where it showed it comes back,
            // the minutes of a knock where its address was never seen to answer, none where nothing brings it back.
            const knockReach = knock ? reach?.get(knock.id) : undefined;
            const knockedAt = knock?.nudgedAt && knock.nudgedAt.getTime() > sinceSeen ? knock.nudgedAt : null;
            const calm = handPatience({ waitingSince, knockedAt, reach: knockReach, rhythmMinutes: rhythm?.everyMinutes, wakeMinutes: wake?.everyMinutes }, new Date(nowMs));
            const answersHint = calm?.why === "pulse" ? x.firstWeek.answersCalm(clock.format(calm.calmUntil))
              : calm?.why === "knock" && knockedAt ? x.firstWeek.answersKnocking(clock.format(knockedAt))
              : !knock ? x.firstWeek.answersFaster
              : knockReach?.state === "failed" ? x.firstWeek.answersRefused
              : knockedAt ? x.firstWeek.answersKnocked(clock.format(knockedAt))
              : x.firstWeek.answersAddress;
            const knocking = Boolean(calm);
            // Quiet for long only counts where it is meant to come by itself: an AI woken by knocks comes when knocked.
            const quietMs = (PATIENCE.pulseMinutes + PATIENCE.graceMinutes) * 60_000;
            // Never before a whole pulse and its grace have passed without a visit (longer where its AI reported a slower
            // wake-up): a rhythm read off visits that answered knocks or the founder is shorter than the pulse it runs on.
            const quietFloor = Math.max(quietMs, FIRST_WEEK_QUIET_MS, wake ? (wake.everyMinutes + 15) * 60_000 : 0);
            const stalled = Boolean(presence.lastSeen) && sinceLast > quietFloor && (rhythm?.late || wake?.state === "silent" || (!rhythm && !wake && !knocked));
            // What else is the founder's now: calling the AI back, or that answers wait for it.
            const turns: Turn[] = stalled ? [{ text: x.firstWeek.stalled(f.when(presence.lastSeen!)), hint: wake?.state === "silent" ? x.firstWeek.stalledReported(wake.everyMinutes, wake.where) : x.firstWeek.stalledHint(aiName), say: say(x.firstWeek.check), href: chatApp ?? undefined }]
              : waitsForHim > 0 ? [{ text: nextRun && nextRun.getTime() > nowMs ? x.firstWeek.answersWait(waitsForHim, clock.format(nextRun)) : x.firstWeek.answersWaitNow(waitsForHim), hint: answersHint, ...(knocking ? {} : { say: say(x.firstWeek.say) }) }]
              : [];
            // Everything is in: opening the office is the founder's.
            if (takenOver) turns.unshift({ text: x.setupLive.simpleDoneTitle, hint: x.setupLive.simpleDoneHint, end: x.setupLive.simpleDoneGo });
            // Once something is in, opening is offered all the same, with what is still open: it never waits on a
            // step the AI cannot finish by itself.
            else if (moving?.listed) turns.push({ text: x.setupLive.simpleEarlyTitle, hint: x.setupLive.simpleEarlyHint(settling.steps.filter((st) => !st.done).map((st) => x.settling[st.key]).join("; ")), end: x.setupLive.simpleDoneGo });
            const done = settling.steps.filter((st) => st.done).length;
            // The one number beside the bar: the pieces put in word for word, then the steps done.
            const number = station?.key === "take" ? { big: `${moving?.taken ?? 0} / ${moving?.listed || "–"}`, small: x.setupLive.confirmed }
              : { big: `${done} / ${settling.steps.length}`, small: x.setupLive.stepsDone };
            // Pieces without a text of their own are there but never word for word; said, so the number is not read as a failure.
            const note = station?.key === "take" && moving?.present ? x.setupLive.presentNote(moving.inStep, moving.present) : undefined;
            return (
              <>
                <SetupStations
                  stations={stations}
                  big={number.big}
                  small={number.small}
                  now={current ? x.settling[current.key] : undefined}
                  note={note}
                  free={briefed && connected ? x.setupLive.lookAround : undefined}
                />
                <SetupView
                  x={x.setupLive}
                  ai={aiName}
                  phase={!connected ? "dock" : briefed ? "live" : "start"}
                  guide={{ mcpUrl: `${base}/api/mcp`, noCloudAi: noCloudAi(base), connector, team: [], firstDay: true, setup: true, start, initial: q.ai, live: { connected, briefed, working: presence.activity === "working" }, t: { ...g, copy: t.common.copy } }}
                  start={start}
                  feed={feed}
                  open={readiness?.gaps ?? []}
                  needs={waitingOnYou - canWait}
                  needHref={href({ v: "need" })}
                  wakeAsk={wakeAsk}
                  turns={turns}
                  startHow={startHow}
                  botCards={botsOn.map((b) => ({ key: b.key, name: b.name, livesIn: b.livesIn, connector: b.connector, address: `${base}${b.path}`, sentence: withConnector(x.firstWeek.move.bot, b.connector).replaceAll("{place}", b.livesIn), docked: b.docked, done: b.done, routines: b.routines, inStep: b.inStep, waiting: b.waiting, lastReport: b.lastReportAt ? when(b.lastReportAt) : null }))}
                  stamp={{ time: (at) => time.format(at), day: (at) => { const k = dayKey.format(at); return k === today ? x.today : k === yesterday ? x.yesterday : dayName.format(at); } }}
                />
                {briefed && (
                  <div className="shrink-0 p-3 pt-1">
                    <Composer compact action={createTask} t={{ ...t.voice, placeholder: x.placeholder, hint: x.hint, send: x.send, sent: t.common.sent }} />
                  </div>
                )}
              </>
            );
          })()}

          {view === "need" && (
            <>
              {/* What waits for the founder, as cards answered right there; with nothing waiting, a check that says so. */}
              <div id="waiting" className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_1.75rem)] px-4 pt-6 pb-3">
                {/* Built like "Tasks": a small heading, the cards, and with nothing in it one quiet card that says so. */}
                {waitingOnYou + contactsWait === 0 ? <EmptyCard title={x.nothingToDecide} hint={x.nothingToDecideHint} /> : <p className="text-xs uppercase tracking-wider text-mute">{x.decideHead}</p>}
              {/* The first card that waits stands open, so what to do is seen without a click. */}
                {/* A handover: the text to copy into the member's AI, and the field to bring its answer back. */}
                {carry.map((h, n) => <HandoverCard key={h.id} h={h} open={n === 0} badge={{ text: x.kindHandover, tone: "need" }} {...cardProps} />)}
                {/* A task that stands still until the founder did their part, or gives it back. */}
                {onFounder.map((o, n) => (
                  <details key={o.id} id={`item-${o.id}`} open={!carry.length && n === 0} className="group scroll-mt-4 rounded-xl border border-line bg-bg">
                    <summary className="flex cursor-pointer list-none items-start gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
                      <ChevronRight size={15} aria-hidden className="mt-0.5 shrink-0 text-mute group-open:rotate-90" />
                      <div className="min-w-0 flex-1">
                        <h3 className="line-clamp-1 font-medium group-open:line-clamp-none">{o.title}</h3>
                        <p className="mt-0.5 text-xs text-mute">{member(o.to)} · {f.when(o.waitsSince)}</p>
                      </div>
                      <span className="shrink-0 rounded-full border border-accent px-2.5 py-0.5 text-xs font-medium text-accent">{x.overview.kindTask}</span>
                    </summary>
                    <div className="px-4 pb-3">{taskAnswer({ id: o.id, why: o.next ?? (o.body || null), advice: o.advice, handTo: o.handTo })}</div>
                  </details>
                ))}
                {/* A list to work through: each question is a card with what is asked of the human said on it, and the answer right there. */}
                {[...pinned].sort((a, b) => Number(a.canWait) - Number(b.canWait)).map((i, n) => (
                  <details key={i.id} id={`item-${i.id}`} open={!carry.length && !onFounder.length && n === 0} className="group scroll-mt-4 rounded-xl border border-line bg-bg">
                    <summary className="flex cursor-pointer list-none items-start gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
                      <ChevronRight size={15} aria-hidden className="mt-0.5 shrink-0 text-mute group-open:rotate-90" />
                      <div className="min-w-0 flex-1">
                        <h3 className="line-clamp-1 font-medium group-open:line-clamp-none">{i.title}</h3>
                        <p className="mt-0.5 text-xs text-mute">{who(i.createdBy)} · {f.when(i.createdAt)}</p>
                      </div>
                      {i.canWait && <span title={x.canWaitHint} className="shrink-0 rounded-full border border-line px-2.5 py-0.5 text-xs text-mute">{x.kindCanWait}</span>}
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${i.kind === "approval" ? "bg-accent text-on-accent" : "border border-accent text-accent"}`}>{i.kind === "approval" ? x.kindApproval : x.kindRequest}</span>
                    </summary>
                    <div className="px-4 pb-3">
                      {answer(i)}
                    </div>
                  </details>
                ))}
                {/* The notice about contacts from mail: it can wait, so it stands after the others and before what is decided. */}
                {contactsNeed && contactsCard}
                {/* What is done stays out of the way: one closed line, its rows quiet, so nothing that is over looks like a thing to do.
                    Opened, it reads back as far as the company goes, a page at a time, each decision with what came of it. */}
                {decided.length > 0 && (
                  <details className="group/done mt-2">
                    <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs text-mute hover:text-ink [&::-webkit-details-marker]:hidden">
                      <ChevronRight size={13} aria-hidden className="shrink-0 group-open/done:rotate-90" />
                      {x.decidedLook}
                    </summary>
                    <DecidedList t={x.decidedHistory} />
                  </details>
                )}
                {/* Between the team only what waits on the human is listed here; the rest is one line that says it needs nothing. */}
                {teamAsks.length > 0 && (
                  <div className="border-t border-line pt-3">
                    <Link href="/team" className="text-xs uppercase tracking-wider text-mute hover:text-ink">{x.team}</Link>
                    <ul className="mt-2 flex flex-col gap-1.5">
                      {teamAsks.map((i) => (
                        <li key={i.id} className="flex items-center gap-2">
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                          <span className="min-w-0 flex-1 truncate">{member(i.from)} → {member(i.to)}: {i.title}</span>
                          <span className="shrink-0 text-xs text-mute">{x.teamWaitsOnYou}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              {composer}
            </>
          )}

          {/* The company's day, to look at now and then; a run opens in the same place. No field to write: it is for watching. */}
          {view === "pulse" && (
            <div className="min-h-0 flex-1 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_1.75rem)] px-4 pt-6 pb-4">
              <PulsePanel workspaceId={workspace.id} timezone={workspace.timezone} runId={q.run} base={href({ v: "pulse" })} t={t} locale={locale}
                range={q.pr === "today" ? "today" : "night"} />
            </div>
          )}

          {view === "talk" && (
            <>
              {/* Newest at the bottom, next to the field to write, and the panel opens there: the list is laid out in reverse. */}
              <div className="flex min-h-0 flex-1 flex-col-reverse gap-4 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_1.75rem)] px-4 pt-6 pb-3">
                {/* Routines that stopped reporting: one quiet line, no button; it is the AI's to catch up on, and it goes once they report. */}
                {silent.count > 0 && silent.since && (
                  <p className="text-center text-xs text-mute"><Link href={href({ s: "day" })} scroll={false} title={silent.titles.join(", ")} className="underline-offset-4 hover:text-ink hover:underline">{x.silentLine(silent.count, when(silent.since))}</Link></p>
                )}
                {/* What runs in another AI was not held against the office lately: one quiet line, the AI's to do (`syncDue` in its briefing). */}
                {sync?.due && (
                  <p className="text-center text-xs text-mute"><Link href="/schedule" className="underline-offset-4 hover:text-ink hover:underline">{x.syncLine(sync.routines, sync.places.join(", "), sync.lastSync ? when(sync.lastSync) : null, sync.planned)}</Link></p>
                )}
                {unstaffed && unstaffed.count > 0 && (
                  <p className="text-center text-xs text-mute"><Link href="/connect" title={unstaffed.titles.join(", ")} className="underline-offset-4 hover:text-ink hover:underline">{t.companyPulse.unstaffed(unstaffed.count)} · {t.companyPulse.unstaffedGo}</Link></p>
                )}
                {thread.length === 0 && !silent.count && !sync?.due && !unstaffed?.count && <p className="text-center text-mute">{x.threadEmpty}</p>}
            {thread.map(([key, d]) => (
                  <div key={key} className="flex flex-col gap-2.5">
                    <p className="text-center text-xs text-mute">{key === today ? x.today : key === yesterday ? x.yesterday : dayName.format(d.at)}</p>
                    {/* The day's work reads as a message from the co-founder: its own last sentence, the rest behind a click. */}
                    {d.work.length > 0 && (() => {
                      const said = d.work.filter((e) => !plumbing(e.type));
                      const lead = said[0] ?? d.work[0];
                      const rest = (said.length > 0 ? said : d.work).filter((e) => e !== lead).slice(0, 30);
                      return (
                        <details className={hisBubble}>
                          <summary className={`list-none [&::-webkit-details-marker]:hidden ${rest.length > 0 ? "cursor-pointer" : ""}`}>
                            <span className="block">{lead.summary}</span>
                            <span className="mt-0.5 block text-xs text-mute">{[writer(lead.actor), time.format(lead.at)].filter(Boolean).join(" · ")}{rest.length > 0 && ` · ${x.digestMore(rest.length)}`}</span>
                          </summary>
                          {rest.length > 0 && (
                            <ul className="mt-2 flex flex-col gap-1.5 border-t border-line pt-2 text-mute">
                              {rest.map((e) => (
                                <li key={e.id} className="flex gap-2"><span className="shrink-0 text-xs tabular-nums">{time.format(e.at)}</span><span>{writer(e.actor) && <span className="text-ink">{writer(e.actor)}: </span>}{e.summary}</span></li>
                              ))}
                            </ul>
                          )}
                        </details>
                      );
                    })()}
                    {[...Map.groupBy(d.mails, (m) => m.batch).values()].sort((a, b) => a[0].sentAt.getTime() - b[0].sentAt.getTime()).map((g) => (
                      <MailsOutLine key={g[0].batch + g[0].mail} mails={g} x={x.mailsOut} time={time} sender={sender} fromSender={fromSender} relation={(r) => relationOf[r] ?? r} />
                    ))}
                    {d.items.sort((a, b) => moved(a).getTime() - moved(b).getTime()).map((i) => (
                      <Exchange key={i.id} i={i} x={x} who={who} time={time} files={files.get(i.id) ?? []} documents={documents.get(i.id) ?? []} seenAt={i.seenAt} pro={notices?.has(i.id) ? { label: t.pro.see, reason: notices.get(i.id)! } : null} />
                    ))}
                  </div>
                ))}
              </div>
              {composer}
            </>
          )}

          {view === "grow" && (
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_1.75rem)] px-4 pt-6 pb-3">
              {grow.stage && !grow.stage.unlocked && grow.stage.total > 0 && <p className="text-xs font-medium text-ink">{x.buildOut.progress(grow.stage.n, grow.stage.of, grow.stage.done, grow.stage.total)}</p>}
              <p className="text-sm text-mute">{grow.quiet ? x.buildOut.quiet : x.buildOut.lead}</p>
              {!contactsNeed && contactsCard}
              {(() => { const card = (b: (typeof grow.list)[number]) => {
                const coach = Boolean(advisorSetup());
                return (
                  <div key={b.key} className="rounded-xl border border-line bg-panel px-4 py-3">
                    <p className="flex items-center gap-2 font-medium text-ink">
                      {x.buildOut.offer[b.key]}
                      {b.handed && <span className="rounded-full bg-line px-2 py-0.5 text-[11px] font-normal text-mute">{x.buildOut.handed}</span>}
                    </p>
                    <p className="mt-1 text-sm text-mute">{x.buildOut.why[b.key]}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {/* "Do it" first: the AI takes it over (a task), or one click where there is nothing to decide (the weekly review). */}
                      {(b.ways.includes("click") || (b.ways.includes("task") && !b.handed)) && (
                        <ActionForm action={buildOut} success={x.buildOut.done} className="flex flex-wrap gap-2">
                          <input type="hidden" name="key" value={b.key} />
                          {b.ways.includes("task") && !b.handed && <button name="how" value="task" className="btn-primary px-2.5 py-1 text-xs">{x.buildOut.ways.task}</button>}
                          {b.ways.includes("click") && <button name="how" value="click" className={`${b.ways.includes("task") ? "btn" : "btn-primary"} px-2.5 py-1 text-xs`}>{b.ways.includes("task") ? x.buildOut.ways.click : x.buildOut.ways.task}</button>}
                        </ActionForm>
                      )}
                      {b.ways.includes("coach") && coach && (b.coach === "team" || b.coach === "plan"
                        ? <CoachButton small purpose={b.coach} label={x.buildOut.ways.coach} start={x.buildOut.coachStart[b.coach]} />
                        : <CoachButton small growth={b.coach === "growth"} label={x.buildOut.ways.coach} start={b.coach === "growth" ? t.journey.growth.start : undefined} />)}
                      {b.ways.includes("link") && <Link href={b.href} className={`${b.ways.some((w) => w === "task" || w === "click") ? "btn" : "btn-primary"} px-2.5 py-1 text-xs`}>{x.buildOut.go[b.key] ?? x.buildOut.ways.link}</Link>}
                      <ActionForm action={buildOut} success={x.buildOut.done} className="ml-auto">
                        <input type="hidden" name="key" value={b.key} />
                        <button name="how" value="dismiss" className="cursor-pointer text-xs text-mute underline-offset-4 hover:text-ink hover:underline">{x.buildOut.dismiss}</button>
                      </ActionForm>
                    </div>
                  </div>
                );
              };
              // The first few as cards; the rest one click away, so the founder chooses from all of them.
              return <>
                {grow.list.slice(0, BUILD_OUT.shown).map(card)}
                {grow.list.length > BUILD_OUT.shown && (
                  <details className="flex flex-col gap-3">
                    <summary className="cursor-pointer text-xs text-mute hover:text-ink">{x.buildOut.more(grow.list.length - BUILD_OUT.shown)}</summary>
                    <div className="mt-3 flex flex-col gap-3">{grow.list.slice(BUILD_OUT.shown).map(card)}</div>
                  </details>
                )}
                {/* What is done stays, ticked off; what comes later is shown greyed with when it comes. */}
                {grow.steps.some((st) => st.state !== "open") && (
                  <ul className="flex flex-col gap-2 border-t border-line pt-3">
                    {grow.steps.filter((st) => st.state === "done").map((st) => (
                      <li key={st.key} className="flex items-center gap-2 text-sm">
                        <Check size={14} className="shrink-0 text-ok" />
                        <span>{messages(locale).buildOut[st.key].title}</span>
                        <span className="text-xs text-mute">· {x.buildOut.doneLabel}</span>
                      </li>
                    ))}
                    {grow.steps.filter((st) => st.state === "later").map((st) => (
                      <li key={st.key} className="flex items-start gap-2 text-sm text-mute">
                        <Lock size={14} className="mt-0.5 shrink-0" />
                        <span><span className="font-medium">{messages(locale).buildOut[st.key].title}</span> · {st.afterAi ? x.buildOut.afterAi : x.buildOut.later(st.from, STAGE.routineDays)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>; })()}
            </div>
          )}

          {view === "mine" && (
            <>
              <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_1.75rem)] px-4 pt-6 pb-3">
                {tasks.length === 0 && handovers.length + handedBack.length === 0 && <p className="text-mute">{x.noTasks}</p>}
                {tasks.length > 0 && openTasks.length === 0 && <EmptyCard title={x.nothingWithAi} hint={x.nothingWithAiHint} />}
                {/* What still lies with the co-founder, picked up first, each with the two ways the human can end it. */}
                {openTasks.length > 0 && <p className="text-xs uppercase tracking-wider text-mute">{x.tasksWithAi}</p>}
                {[...openTasks].sort((a, b) => Number(!a.seenAt) - Number(!b.seenAt)).map((i) => {
                  const state = i.seenAt ? "seen" : "sent";
                  return (
                    <details key={i.id} className="group rounded-xl border border-line bg-bg">
                      <summary className="flex cursor-pointer list-none items-start gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
                        <ChevronRight size={15} aria-hidden className="mt-0.5 shrink-0 text-mute group-open:rotate-90" />
                        <div className="min-w-0 flex-1">
                          <h3 className="line-clamp-1 font-medium group-open:line-clamp-none">{i.title}</h3>
                          <p className="mt-0.5 text-xs text-mute">{state === "seen" ? x.tickSeenAt(f.when(i.seenAt!)) : f.when(i.createdAt)}</p>
                        </div>
                        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs ${state === "seen" ? "bg-warn/15 text-warn" : "bg-line text-mute"}`}>{x.taskState[state]}</span>
                      </summary>
                      <div className="flex flex-col gap-2 px-4 pb-3">
                        {i.body && <Markdown text={i.body} className="text-mute" />}
                        {i.response && <Markdown text={i.response} />}
                        <ActionForm action={closeTask} success={t.common.saved} className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="id" value={i.id} />
                          <button name="do" value="done" className="btn px-3 py-1.5">{x.taskClose}</button>
                          <button name="do" value="cancel" className="btn px-3 py-1.5">{x.taskTakeBack}</button>
                        </ActionForm>
                      </div>
                    </details>
                  );
                })}
                {/* What is out with members: a worker on it, an answer being checked. What the founder carries is under "Decide". */}
                {outOpen.length > 0 && <p className="mt-2 text-xs uppercase tracking-wider text-mute">{x.tasksOut}</p>}
                {outOpen.map((h) => (
                  <HandoverCard key={h.id} h={h} badge={h.handover?.answered ? { text: x.outState.checking, tone: "wait" } : h.state === "input_required" ? { text: x.outState.asking, tone: "wait" } : { text: x.outState.working, tone: "plain" }} {...cardProps} />
                ))}
                {/* The rest of the team's work is on Tasks. */}
                {teamBusy > 0 && (
                  <p className="pt-1 text-xs text-mute">{x.teamElsewhere(teamBusy)} <Link href="/tasks" className="underline hover:text-ink">{x.teamElsewhereLink}</Link></p>
                )}
                {/* What is closed stays out of the way: one quiet line, opened only to look back. */}
                {handedBack.length > 0 && (
                  <details className="group/back mt-2">
                    <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs text-mute hover:text-ink [&::-webkit-details-marker]:hidden">
                      <ChevronRight size={13} aria-hidden className="shrink-0 group-open/back:rotate-90" />
                      {x.outBack(handedBack.length)}
                    </summary>
                    <div className="mt-2 flex flex-col gap-2.5">
                      {handedBack.map((h) => {
                        const word = h.verdict ?? (h.state === "cancelled" ? "cancelled" : h.state === "failed" ? "declined" : "done");
                        return <HandoverCard key={h.id} h={h} badge={{ text: x.outState[word], tone: word === "rejected" || word === "declined" ? "bad" : word === "cancelled" ? "plain" : "good" }} closed {...cardProps} />;
                      })}
                    </div>
                  </details>
                )}
                {closedTasks.length > 0 && (
                  <details className="group/done mt-2">
                    <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs text-mute hover:text-ink [&::-webkit-details-marker]:hidden">
                      <ChevronRight size={13} aria-hidden className="shrink-0 group-open/done:rotate-90" />
                      {x.doneBefore(closedTasks.length)}
                    </summary>
                    <div className="mt-2 flex flex-col gap-1.5">
                      {closedTasks.map((i) => {
                        const state = i.status === "done" ? "done" : i.status === "declined" ? "declined" : "cancelled";
                        return (
                          <details key={i.id} className="group rounded-lg">
                            <summary className="flex cursor-pointer list-none items-baseline gap-2 px-2 py-1.5 text-mute hover:text-ink [&::-webkit-details-marker]:hidden">
                              <ChevronRight size={13} aria-hidden className="mt-0.5 shrink-0 self-start group-open:rotate-90" />
                              <span className="min-w-0 flex-1 truncate">{i.title}</span>
                              <span className={`shrink-0 text-xs ${state === "declined" ? "text-danger" : ""}`}>{x.taskState[state]} · {f.when(i.resolvedAt ?? i.createdAt)}</span>
                            </summary>
                            <div className="flex flex-col gap-2 px-7 pb-2">
                              {i.body && <Markdown text={i.body} className="text-mute" />}
                              {i.response && <Markdown text={i.response} />}
                              {!i.body && !i.response && <p className="text-mute">{x.taskNoReport}</p>}
                            </div>
                          </details>
                        );
                      })}
                    </div>
                  </details>
                )}
              </div>
              {composer}
            </>
          )}
        </section>
        </div>

        {/* Beside it: the figures, then who the co-founder is and whether it is there, what the two work on, and what it did last. */}
        <div className="flex min-h-0 flex-col gap-3">
        {figuresCard}
        <section className={`${panel} min-h-0 flex-1`}>
          {/* At most half the height, scrolling by itself, so the notices above never push the tabs below off a small screen. */}
          <div className="shrink-0 border-b border-line px-4 py-3 lg:max-h-[50%] lg:overflow-y-auto">
            {contact({
                className: "group flex w-full cursor-pointer items-center gap-3 text-left",
                content: <>
                  <Mark size={30} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-medium text-ink">
                      {x.contactName}
                      {/* The presence dot, inside a ring that is closed while everything from the AI is kept in the office. */}
                      {(() => {
                        const pin = (
                          <span className="relative flex h-2 w-2 shrink-0">
                            {presence.activity === "working" && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${dot}`} />}
                            <span className={`relative inline-flex h-2 w-2 rounded-full ${dot}`} />
                          </span>
                        );
                        return backup ? <SyncRing now={backup} promise={SYNC_PROMISE.minutes} size={8} stroke={1.5} label={backupLabel} tip={backupTip}>{pin}</SyncRing> : pin;
                      })()}
                    </span>
                    <span className="block truncate text-xs text-mute">{seen}{presence.agents.length > 0 && presence.activity !== "working" && ` · ${x.thinksWith(presence.primary ?? [...new Set(presence.agents.map((a) => a.name))].join(", "))}`}</span>
                  </span>
                  <Info size={15} aria-hidden className="shrink-0 text-mute group-hover:text-ink" />
                </>,
              })}
            {/* The ideas as one small card: an offer, never a list beside the conversation. All of them open in the middle. */}
            {has.grow && view !== "grow" && (() => {
              const n = grow.list.length;
              // Put away with the cross: one quiet line stays, the way to them. With no idea left, the notice about contacts from mail still shows as a card.
              if (grow.resting && (n || !mailNotice)) return <Link href={href({ v: "grow" })} scroll={false} className="mt-2 inline-block text-xs text-mute hover:text-ink">{n ? x.ideasQuiet(n) : x.views.grow} →</Link>;
              // What came since the founder put them away is why the card is back: it stands first.
              const first = grow.list.find((b) => b.key === grow.fresh) ?? grow.list[0];
              const way = first && (first.ways.includes("task") && !first.handed ? "task" : first.ways.includes("click") ? "click" : null);
              return (
                <div className="mt-3 rounded-xl border border-line bg-bg px-3 py-2.5">
                  <div className="flex items-center gap-2 text-xs text-mute">
                    <span className="min-w-0 flex-1 uppercase tracking-wider">{first ? x.ideasCard(grow.list.length) : mailNotice ? noticeTitle : x.views.grow}</span>
                    <Link href={href({ v: "grow" })} scroll={false} className="shrink-0 hover:text-ink">{x.ideasAll(first ? grow.list.length : 1)} →</Link>
                    {first && (
                      <ActionForm action={buildOutsRest} success={x.ideasRested} className="-mr-1 flex shrink-0">
                        <button aria-label={x.ideasRest} title={x.ideasRest} className="cursor-pointer rounded p-1 text-mute hover:text-ink"><X size={14} /></button>
                      </ActionForm>
                    )}
                  </div>
                  {first && <p className="mt-1.5 text-sm text-ink">{x.buildOut.offer[first.key]}</p>}
                  {first && way && (
                    <ActionForm action={buildOut} success={x.buildOut.done} className="mt-2">
                      <input type="hidden" name="key" value={first.key} />
                      <button name="how" value={way} className="btn-primary px-2.5 py-1 text-xs">{x.buildOut.ways.task}</button>
                    </ActionForm>
                  )}
                </div>
              );
            })()}
            {/* What the human wrote waits until it comes: say when, or how to call it when it does not come by itself. */}
            {/* In the first week the middle says it already, with the sentence. */}
            {firstWeek ? null : waitsForHim > 0 ? (
              <div className="mt-2.5 rounded-lg border border-accent px-3 py-2 text-xs">
                <p><span className="font-medium">{x.waitsForHim(waitsForHim)}</span> <span className="text-mute">{wakeLine.text}</span></p>
                {!wakeAccess && !(rhythm && !rhythm.late) && <Link href="/connect" className="mt-1 inline-block text-mute underline underline-offset-4 hover:text-ink">{x.waitsSetWake}</Link>}
                {wakeLine.say && <div className="mt-2"><CopyField small wrap value={withConnector(x.nudge, connectorName(workspace.name))} label="" copy={t.common.copy} /></div>}
              </div>
            ) : presence.activity === "quiet" && !rhythm && presence.agents[0] && <p className="mt-2 text-xs text-mute">{x.quietHint(ai)}</p>}
            {lateMail.map((m) => (
              <Link key={m.member} href={`/workplace?m=${encodeURIComponent(m.member)}&v=post`} className="mt-2.5 block rounded-lg border border-warn px-3 py-2 text-xs hover:bg-bg">
                <span className="font-medium">{x.mailLate(m.late, teamNames.find((r) => r.key === m.member)?.name ?? m.member, m.since ? new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: workspace.timezone }).format(m.since) : "")}</span> <span className="text-mute">{x.mailLateHint}</span>
              </Link>
            ))}
          </div>
          {/* While it sets itself up there are no projects or timetable to look at yet: the side shows only what it did last. */}
          <nav className="flex shrink-0 items-center gap-4 border-b border-line px-4 text-xs uppercase tracking-wider">
            {(firstWeek ? (["log"] as const) : level.shown < 2 ? (["log", "day"] as const) : (["work", "log", "day"] as const)).map((sd) => (
              <Link key={sd} href={href({ s: sd })} scroll={false} aria-current={sd === sideShown ? "true" : undefined} className={`-mb-px border-b-2 py-2.5 ${sd === sideShown ? "border-ink text-ink" : "border-transparent text-mute hover:text-ink"}`}>{sd === "work" ? x.work : sd === "log" ? x.log : x.dayReport.tab}{sd === "day" && dayReport.totals.missed + dayReport.totals.stale > 0 && <span className="ml-1.5 text-[11px] text-mute tabular-nums">{dayReport.totals.missed + dayReport.totals.stale}</span>}</Link>
            ))}
          </nav>
          {/* Under "work" the side does not scroll as a whole: the projects take what they need up to a third, and the timetable
                and the latest mail share the rest half and half, each scrolling by itself. */}
          <div className={`flex min-h-0 flex-1 flex-col gap-4 px-4 py-3 ${split ? "overflow-hidden" : "overflow-y-auto"}`}>
            {sideShown === "work" && <>
            {/* Projects, all in one shape: the title with the one fact on the right, the bar, one line under it. */}
            <section className="max-h-[33%] shrink-0 overflow-y-auto">
              <SideHead title={t.nav.projects} href="/projects" link={`${x.allProjects}${board.projects.more > 0 ? ` (+${board.projects.more})` : ""}`} />
              {board.projects.running.length + board.projects.next.length + board.projects.finished.length === 0 && <p className="text-mute">{x.noProjects}</p>}
              {/* Each group shows its first few; the arrow below it opens the rest. */}
              <div className="flex flex-col gap-3">
              <ProjectGroup label={x.underWay} shown={DESK_PROJECTS.shown.running} more={x.moreProjects} less={x.fewerProjects} rows={board.projects.running.map((p) => (
                <ProjectRow key={p.id} title={p.title} fact={`${p.done}/${p.of}`} share={p.done / Math.max(1, p.of)}
                  line={p.next ? `${x.nextStep}: ${p.next.title}${p.next.due ? ` · ${shortDay(p.next.due, locale)}` : ""}` : null}
                  late={p.late.length > 0 ? `${p.late.length} ${x.late}` : null} />
              ))} />
              <ProjectGroup label={x.nextUp} shown={DESK_PROJECTS.shown.next} more={x.moreProjects} less={x.fewerProjects} rows={board.projects.next.map((p) => (
                <ProjectRow key={p.id} title={p.title} fact={p.starts ? `${x.starting} ${shortDay(p.starts, locale)}` : ""} share={0} line={p.goal || null} />
              ))} />
              <ProjectGroup label={x.finishedLast} shown={DESK_PROJECTS.shown.finished} more={x.moreProjects} less={x.fewerProjects} rows={board.projects.finished.map((p) => (
                <ProjectRow key={p.id} title={p.title} fact={p.closedAt ? shortDay(dayKey.format(p.closedAt), locale) : x.projectDone} share={1} done line={p.result || null} />
              ))} />
              </div>
              {board.projects.stepsDone > 0 && <p className="mt-2 text-xs text-mute">{x.stepsDone(board.projects.stepsDone)}</p>}
            </section>
            {/* The timetable around now: what was just done, what runs or is due, what comes. One line of dots. */}
            <section className="flex min-h-0 flex-1 basis-0 flex-col">
              <SideHead title={t.nav.schedule} href={href({ v: "pulse" })} link={x.timetable.whole} />
              {board.timetable.past.length + board.timetable.now.length + board.timetable.next.length === 0 ? <p className="text-mute">{x.timetable.empty}</p> : (
                <div className="min-h-0 flex-1 overflow-y-auto">
                <ol className="relative ml-1 border-l border-line">
                  {board.timetable.past.map((e, n) => (
                    <TimeRow key={`p${n}`} dot="past" phase={n === 0 ? x.timetable.past : null} when={when(e.at)} title={e.title}
                      fact={t.schedule.status[e.status]} line={e.summary} tone={e.status === "failed" ? "danger" : "mute"} />
                  ))}
                  {board.timetable.now.map((e, n) => (
                    <TimeRow key={`n${n}`} dot={e.state === "running" ? "now" : "due"} phase={n === 0 ? x.timetable.now : null} when={when(e.at)} title={e.title}
                      fact={e.state === "due" ? x.timetable.due : t.schedule.status[e.state]} tone={e.state === "running" ? "accent" : "warn"} />
                  ))}
                  {board.timetable.next.map((e, n) => (
                    <TimeRow key={`x${n}`} dot={e.kind === "date" ? "date" : "next"} phase={n === 0 ? x.timetable.next : null}
                      when={e.allDay ? dayOf(e.at) ?? x.timetable.allDay : when(e.at)} title={e.title}
                      fact={e.kind === "date" ? e.calendar : null} tone="mute" />
                  ))}
                </ol>
                </div>
              )}
            </section>
            </>}
            {sideShown === "day" && <DayReport day={dayReport} stale={stale} x={x} member={member} time={time} dayShown={(d) => shortDay(d, locale)} />}
            {sideShown === "log" && <DeskLog entries={log.map((e) => ({ id: e.id, type: e.type, when: dayKey.format(e.at) === today ? time.format(e.at) : shortDay(dayKey.format(e.at), locale), summary: e.summary }))} t={{ none: x.noLog, whole: x.wholeJournal, search: x.logSearch, more: x.logMore }} />}
          </div>
        </section>
        </div>
      </div>
    </Frame>
  );
}

/**
 * The day per agent: what each one reported, which of its routines were reported, missed or are still due, and
 * which of its tasks went stale. Read off the journal, the timetable and the tasks; it counts and never judges.
 */
function DayReport({ day, stale, x, member, time, dayShown }: { day: Awaited<ReturnType<typeof workDay>>; stale: Awaited<ReturnType<typeof tasksStale>>; x: Dict["desk"]; member: (key: string | null) => string; time: Intl.DateTimeFormat; dayShown: (day: string) => string }) {
  return (
    <div className="flex flex-col gap-4">
      <section>
        <h3 className="mb-1 text-xs uppercase tracking-wider text-mute">{x.dayReport.title}</h3>
        <p className="text-xs text-mute">{x.dayReport.totals(day.totals.reports, day.totals.missed, day.totals.stale)}</p>
        {day.totals.mailsOut > 0 && <Link href="/mail?d=out" className="text-xs text-mute underline underline-offset-4 hover:text-ink">{x.dayReport.mailsOut(day.totals.mailsOut)}</Link>}
        {day.agents.length === 0 ? <p className="mt-2 text-mute">{x.dayReport.empty}</p> : (
          <ul className="mt-2 flex flex-col divide-y divide-line">
            {day.agents.map((a) => (
              <li key={a.key} className="py-2">
                <p className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate font-medium">{a.name ?? member(null)}</span>
                  <span className={`shrink-0 text-xs ${a.reports || a.chats ? "text-mute" : "text-warn"}`}>{[x.dayReport.reports(a.reports), ...(a.chats ? [x.dayReport.chats(a.chats)] : [])].join(" · ")}</span>
                </p>
                {a.routines.reported + a.routines.missed + a.routines.pending > 0 && <p className={`text-xs ${a.routines.missed ? "text-danger" : "text-mute"}`}>{x.dayReport.routines(a.routines.reported, a.routines.missed, a.routines.pending)}</p>}
                {a.missed.length > 0 && <p className="text-xs text-danger">{x.dayReport.missing}: {a.missed.join(", ")}</p>}
                {a.stale > 0 && <p className="text-xs text-warn">{x.dayReport.stale(a.stale)}</p>}
                {a.last && a.lastAt && <p className="mt-0.5 truncate text-xs text-mute" title={a.last}>{x.dayReport.last} {time.format(a.lastAt)}: {a.last}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {stale.length > 0 && (
        <section>
          <SideHead title={x.stale.title} href="/tasks" link={x.stale.all} />
          <p className="mb-1.5 text-xs text-mute">{x.stale.hint}</p>
          <ul className="flex flex-col gap-1.5">
            {stale.map((t) => (
              <li key={t.id}><Link href={`/tasks?t=${t.id}`} className="block hover:underline"><span>{t.title}</span> <span className="text-xs text-warn">· {x.stale.line(member(t.to), dayShown(t.due), t.overdue)}</span></Link></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
 * The quick choice of figures: what lies on the desk (a click takes it off), the company's other figures and
 * the library's (a click puts one there, adding it first if the company does not have it yet).
 */
function FigurePicker({ choices, x, areas, saved }: { choices: Awaited<ReturnType<typeof deskKpiChoices>>; x: Dict["desk"]; areas: Record<string, string>; saved: string }) {
  const full = choices.chosen.length >= choices.max;
  const add = (list: { key: string; name: string }[]) => (
    <ActionForm action={deskKpi} success={saved} stay className="flex flex-wrap gap-2">
      <input type="hidden" name="on" value="1" />
      {list.map((k) => <button key={k.key} name="key" value={k.key} disabled={full} className="btn px-2.5 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-50"><Plus size={13} aria-hidden /> {k.name}</button>)}
    </ActionForm>
  );
  return (
    <div className="flex flex-col gap-5 text-sm">
      <p className="text-mute">{x.figuresPick(choices.chosen.length, choices.max)}</p>
      {choices.chosen.length > 0 && (
        <section>
          <h3 className="mb-2 text-xs uppercase tracking-wider text-mute">{x.figuresOn}</h3>
          <ActionForm action={deskKpi} success={saved} stay className="flex flex-wrap gap-2">
            <input type="hidden" name="on" value="0" />
            {choices.chosen.map((k) => <button key={k.key} name="key" value={k.key} title={x.figuresOff} className="btn border-mute px-2.5 py-1 text-xs"><Check size={13} aria-hidden className="text-accent" /> {k.name} <X size={12} aria-hidden className="text-mute" /></button>)}
          </ActionForm>
        </section>
      )}
      {choices.mine.length > 0 && (
        <section>
          <h3 className="mb-2 text-xs uppercase tracking-wider text-mute">{x.figuresMine}</h3>
          {add(choices.mine)}
        </section>
      )}
      {[...Map.groupBy(choices.library, (k) => k.category)].map(([category, list]) => (
        <section key={category}>
          <h3 className="mb-2 text-xs uppercase tracking-wider text-mute">{areas[category] ?? category}</h3>
          {add(list)}
        </section>
      ))}
      <p className="text-xs text-mute">{x.figuresValues} <Link href="/kpis" className="underline underline-offset-4 hover:text-ink">{x.figuresAll}</Link></p>
    </div>
  );
}

/** How a figure moved against the period before: in percent, or in its own unit where a percentage would mislead. */
/** The head of a part of the desk's right side: its name, and on the right the way to the whole page. */
function SideHead({ title, href, link }: { title: string; href: string; link: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <h3 className="text-xs font-medium uppercase tracking-wider text-mute">{title}</h3>
      <Link href={href} className="shrink-0 text-xs text-mute hover:text-ink">{link} →</Link>
    </div>
  );
}

/**
 * A group of projects, under a small label where it has one: the first `shown`, and below them an arrow that
 * opens the others ("2 more") and closes them again.
 */
function ProjectGroup({ label, shown, more, less, rows }: { label?: string; shown: number; more: (n: number) => string; less: string; rows: React.ReactNode[] }) {
  if (!rows.length) return null;
  const rest = rows.length - shown;
  return (
    <div>
      {label && <p className="mb-1.5 text-[11px] uppercase tracking-wider text-mute">{label}</p>}
      {rest > 0 ? <MoreRows first={rows.slice(0, shown)} rest={rows.slice(shown)} more={more(rest)} less={less} />
        : <ul className="flex flex-col gap-2.5">{rows}</ul>}
    </div>
  );
}

/** One project on the desk, whatever its state: title and the one fact, the bar, one line under it. */
function ProjectRow({ title, fact, share, line, late, done }: { title: string; fact: string; share: number; line: string | null; late?: string | null; done?: boolean }) {
  return (
    <li>
      <Link href="/projects" className="group block">
        <span className="flex items-baseline justify-between gap-3">
          <span className={`min-w-0 truncate font-medium group-hover:underline group-hover:underline-offset-4 ${done ? "text-mute" : ""}`}>{done && <Check size={13} aria-hidden className="mr-1 inline -translate-y-px text-ok" />}{title}</span>
          {fact && <span className="shrink-0 text-xs tabular-nums text-mute">{fact}</span>}
        </span>
        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line"><span className={`block h-full rounded-full ${done ? "bg-ok" : "bg-accent"}`} style={{ width: `${Math.round(share * 100)}%` }} /></span>
        {(line || late) && (
          <span className="mt-1.5 flex items-baseline gap-1.5 text-mute">
            {line && <span className="min-w-0 flex-1 truncate">{line}</span>}
            {late && <span className="shrink-0 text-xs text-danger">{late}</span>}
          </span>
        )}
      </Link>
    </li>
  );
}

/**
 * One thing on the desk's timetable, as a point on a line: filled for what was done, ringed in the accent for
 * what runs, in warn for what is due and not begun, open for what comes, a square for a calendar's date.
 * The first of each phase names it (just now, now, next).
 */
function TimeRow({ dot, phase, when, title, fact, line, tone }: { dot: "past" | "now" | "due" | "next" | "date"; phase: string | null; when: string; title: string; fact?: string | null; line?: string | null; tone: "mute" | "accent" | "warn" | "danger" }) {
  const mark = {
    past: "rounded-full bg-mute",
    now: "rounded-full border-2 border-accent bg-panel",
    due: "rounded-full border-2 border-warn bg-panel",
    next: "rounded-full border border-mute bg-panel",
    date: "rounded-[2px] border border-mute bg-panel",
  }[dot];
  const color = { mute: "text-mute", accent: "text-accent", warn: "text-warn", danger: "text-danger" }[tone];
  return (
    <li className={`relative pl-4 ${phase ? "pt-2.5 first:pt-0" : "pt-1.5"}`}>
      {phase && <p className="mb-1 text-[11px] uppercase tracking-wider text-mute">{phase}</p>}
      <span className="relative flex items-baseline gap-2">
        <span className={`absolute -left-[21px] top-[5px] h-[9px] w-[9px] ${mark}`}>{dot === "now" && <span className="absolute -inset-0.5 animate-ping rounded-full border border-accent" />}</span>
        <span className="w-[4.5rem] shrink-0 text-xs tabular-nums text-mute">{when}</span>
        <span className={`min-w-0 flex-1 truncate ${dot === "past" ? "text-mute" : "font-medium"}`}>{title}</span>
        {fact && <span className={`max-w-[40%] shrink-0 truncate text-xs ${color}`}>{fact}</span>}
      </span>
      {line && <span className="block truncate pl-[5rem] text-xs text-mute">{line}</span>}
    </li>
  );
}

function change(k: Board["kpis"][number], f: F) {
  const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "±");
  if (k.unit === "%" || k.changePercent === null) return `${sign(k.change!)}${f.num(Math.abs(k.change!))}${k.unit === "%" ? " pp" : ""}`;
  return `${sign(k.changePercent)}${f.num(Math.round(Math.abs(k.changePercent)))} %`;
}

const shortDay = (day: string, locale: string) => new Intl.DateTimeFormat(intlLocale(locale as "en"), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

const mineBubble = "max-w-[88%] self-end rounded-2xl rounded-tr-sm bg-mine px-3 py-2 text-on-mine";
/**
 * Mail that went out in one look into the mailbox, as one quiet line in the conversation: how many and when, to whom
 * (a contact's relation where the address book has one, else how many recipients) and who sent them; behind a click
 * each mail, a click on one opens its whole text. Asks nothing of the founder.
 */
function MailsOutLine({ mails, x, time, sender, fromSender, relation }: { mails: Awaited<ReturnType<typeof mailsOut>>; x: Dict["desk"]["mailsOut"]; time: Intl.DateTimeFormat; sender: (sd: MailSender) => string; fromSender: (sd: MailSender) => string; relation: (key: string) => string }) {
  const latest = mails.reduce((a, b) => (b.sentAt > a.sentAt ? b : a));
  // Each kind with its count; a lone kind goes without one where `alone` says so (one sender for all).
  const counted = (keys: string[], alone: boolean) => { const g = [...Map.groupBy(keys, (k) => k)]; return g.map(([k, l]) => (g.length === 1 && (alone || l.length === 1) ? k : `${k} (${l.length})`)); };
  const related = mails.filter((m) => m.relation).map((m) => relation(m.relation!));
  const others = mails.length - related.length;
  const to = [...counted(related, false), ...(others ? [x.recipients(others, related.length > 0)] : [])].join(", ");
  const names = counted(mails.map((m) => sender(m.sender)), true).join(", ");
  const from = mails.every((m) => m.sender.by === "unknown") ? names : `${x.from} ${names}`;
  return (
    <details className={hisBubble}>
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-1.5"><Send size={14} aria-hidden className="shrink-0 text-mute" /><span><span className="font-medium">{x.title(mails.length)}</span>, {time.format(latest.sentAt)}</span></span>
        <span className="mt-0.5 block text-xs text-mute">{x.to(to)} · {from}</span>
      </summary>
      <ul className="mt-2 flex flex-col gap-1.5 border-t border-line pt-2">
        {[...mails].sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime()).map((m) => (
          <li key={m.mail}>
            <Link href={`/mail?m=${m.id}`} className="flex gap-2 hover:text-ink">
              <span className="shrink-0 text-xs tabular-nums text-mute">{time.format(m.sentAt)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{m.to}</span>
                <span className="block truncate text-xs text-mute">{m.subject} · {fromSender(m.sender)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

const hisBubble = "max-w-[88%] self-start rounded-2xl rounded-tl-sm border border-line bg-bg px-3 py-2";

/**
 * One thing that passed between the two, as messages: what the human asked on the right with how far it got
 * (sent, picked up, done), what the co-founder said on the left, and the answer to each right below it.
 */
function Exchange({ i, x, who, time, files, documents, seenAt, pro }: { /** A note about a limit of the package or the end of the trial: the way to Pro for it. */ pro: { label: string; reason: ProReason } | null; i: Item; x: Dict["desk"]; who: (actor: string) => string; time: Intl.DateTimeFormat; files: FileInfo[]; documents: DocumentInfo[]; seenAt: Date | null }) {
  const closed = i.status !== "open";
  // Read once the AI it is for was handed it (`itemsDelivered`), like a messenger's second tick.
  const seen = Boolean(seenAt);
  const answers = i.answers && i.form ? i.form.map((fld) => `${fld.label}: ${i.answers![fld.name] === undefined ? "–" : typeof i.answers![fld.name] === "boolean" ? (i.answers![fld.name] ? x.yes : x.no) : String(i.answers![fld.name])}`) : [];
  if (i.direction === "to_agent") {
    return (
      <>
        <div className={mineBubble}>
          <p className="whitespace-pre-wrap">{i.title}</p>
          {i.body && <Markdown text={i.body} className="mt-1 opacity-70" />}
          <p className="mt-1 flex items-center justify-end gap-1 text-xs opacity-70">
            {time.format(i.createdAt)} · {closed ? (i.status === "done" ? x.tickDone : i.status === "cancelled" ? x.takenBack : x.status[i.status]) : seen ? x.tickSeenAt(time.format(seenAt!)) : x.tickSent}
            {closed || seen ? <CheckCheck size={14} aria-hidden className={i.status === "done" ? "text-accent" : ""} /> : <Check size={14} aria-hidden />}
          </p>
        </div>
        {closed && i.status !== "cancelled" && (i.response || i.status === "declined") && (
          <div className={hisBubble}>
            {i.status === "declined" && <p className="text-xs text-danger">{x.couldNot}</p>}
            {i.response && <Markdown text={i.response} />}
            <p className="mt-1 text-xs text-mute">{i.resolvedAt && time.format(i.resolvedAt)}</p>
          </div>
        )}
      </>
    );
  }
  return (
    <>
      <div className={hisBubble}>
        <p className="font-medium">{i.title}</p>
        {i.body && <Markdown text={i.body} className="mt-1 text-mute" />}
        <FileLinks files={files} className="mt-2" />
        <DocumentLinks documents={documents} className="mt-2" />
        <div className="mt-1 flex items-center justify-between gap-3 text-xs text-mute">
          <span>{who(i.createdBy)} · {time.format(i.createdAt)}</span>
          {pro && <ProButton reason={pro.reason} className="btn ml-auto px-2 py-0.5 text-xs">{pro.label}</ProButton>}
          {i.kind === "info" && !closed && (
            <ActionForm action={resolveItem}>
              <input type="hidden" name="id" value={i.id} />
              <input type="hidden" name="response" value="" />
              <button name="status" value="done" className="btn px-2 py-0.5 text-xs">{x.seen}</button>
            </ActionForm>
          )}
        </div>
      </div>
      {/* Withdrawn by the AI that asked, because it settled meanwhile: a quiet line under its question, never an answer of the human's. */}
      {i.status === "cancelled" && i.kind !== "info" && (
        <p className="text-xs text-mute">{x.withdrawn}{i.response ? `: ${i.response}` : ""}</p>
      )}
      {closed && i.status !== "cancelled" && i.kind !== "info" && (
        <div className={mineBubble}>
          <p className="font-medium">{i.kind === "approval" ? (i.status === "done" ? x.youApproved : x.youDeclined) : i.status === "done" ? x.youAnswered : x.youCould}</p>
          {answers.map((a) => <p key={a} className="mt-1">{a}</p>)}
          {i.response && <Markdown text={i.response} className="mt-1" />}
          <p className="mt-1 text-right text-xs opacity-70">{i.resolvedAt && time.format(i.resolvedAt)}</p>
        </div>
      )}
    </>
  );
}

type Handover = Awaited<ReturnType<typeof handoverList>>[number] & { verdict?: string | null };
const TONE = { need: "border border-accent font-medium text-accent", wait: "bg-warn/15 text-warn", good: "bg-ok/15 text-ok", bad: "bg-danger/15 text-danger", plain: "bg-line text-mute" };

/**
 * One handover as a card, the same under "Needs you" and "Handed out": who gave it to whom and in which AI, the
 * text to copy and the field for the answer while it lies with the human, then the answer and what came of it.
 */
function HandoverCard({ h, open, badge, closed, roles, x, f, t, member, progress, handoverFiles, handoverDocs, links, base }: { h: Handover; open?: boolean; badge: { text: string; tone: keyof typeof TONE }; closed?: boolean; roles: Awaited<ReturnType<typeof roleList>>; x: Dict["desk"]; f: F; t: Dict; member: (key: string | null) => string; progress: Awaited<ReturnType<typeof workerProgress>>; handoverFiles: Map<string, FileInfo[]>; handoverDocs: Map<string, DocumentInfo[]>; links: Map<string, Awaited<ReturnType<typeof handoverLinkFor>>>; base: string }) {
  const to = roles.find((r) => r.key === h.to);
  const answer = h.handover?.answered ? h.handover.answer : null;
  const worker = h.handover?.way === "worker" ? progress.get(h.id) : undefined;
  const withYou = !closed && !answer && h.handover?.way === "by_hand";
  const link = withYou ? links.get(h.id) : null;
  const url = link ? `${base}${handoverPath(link.token)}` : null;
  // What the human copies: the handover, and the link that goes with it while one holds.
  const copied = url ? `${h.body}\n\n---\n${x.handoverLinkLine(url)}` : h.body;
  return (
    <details open={open} className={`group rounded-xl border border-line ${closed ? "" : "bg-bg"}`}>
      <summary className="flex cursor-pointer list-none items-start gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={15} aria-hidden className="mt-0.5 shrink-0 text-mute group-open:rotate-90" />
        <div className="min-w-0 flex-1">
          <h3 className="font-medium">{h.title}</h3>
          <p className="mt-0.5 text-xs text-mute">{member(h.from)} → {member(h.to)}{to?.thinker && h.handover?.way !== "worker" ? ` · ${to.thinker}` : ""}{worker ? ` · ${worker.run.paid === "credits" ? x.workerCredits(worker.run.steps, worker.run.credits || workerCredits(worker.run.cost)) : x.workerCost(worker.run.steps, f.money(worker.run.cost))}` : ""} · {f.when(closed && h.closedAt ? h.closedAt : h.since)}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs ${TONE[badge.tone]}`}>{badge.text}</span>
      </summary>
      <div className="flex flex-col gap-3 px-4 pb-3">
        {withYou && <p className="text-mute">{x.handoverFor(to?.name ?? h.to ?? "", to?.thinker ?? "")}</p>}
        {!withYou && <p className="text-xs text-mute">{x.handoverText}</p>}
        <div className="flex items-start gap-2">
          <pre className="field max-h-60 min-w-0 flex-1 overflow-y-auto whitespace-pre-wrap font-sans text-xs">{h.body}</pre>
          {withYou && <CopyButton value={copied} copy={x.handoverCopy} />}
        </div>
        {withYou && (
          <div className="flex flex-col gap-1.5 rounded-lg border border-line px-3 py-2 text-xs">
            <span className="font-medium">{x.handoverLink}</span>
            {link && url ? (
              <>
                <span className="text-mute">{x.handoverLinkHint(f.when(link.expiresAt))}</span>
                <CopyField small value={url} label="" copy={t.common.copy} />
              </>
            ) : <span className="text-mute">{x.handoverLinkNone}</span>}
            <ActionForm action={handoverLink} success={t.common.saved}>
              <input type="hidden" name="id" value={h.id} />
              <button name="do" value={link ? "revoke" : "new"} className="btn px-2 py-1 text-xs">{link ? x.handoverLinkRevoke : x.handoverLinkNew}</button>
            </ActionForm>
          </div>
        )}
        <FileLinks files={handoverFiles.get(h.id) ?? []} />
        <DocumentLinks documents={handoverDocs.get(h.id) ?? []} />
        {worker && worker.steps.length > 0 && (
          <>
            <p className="text-xs text-mute">{x.workerSteps}</p>
            <ul className="flex flex-col gap-1 text-xs">
              {worker.steps.map((st, n) => <li key={n} className="flex gap-2"><span className="shrink-0 tabular-nums text-mute">{f.when(st.at)}</span><span>{st.summary}</span></li>)}
            </ul>
          </>
        )}
        {answer && (
          <>
            <p className="text-xs text-mute">{h.handover?.way === "worker" ? x.workerReply : x.handoverReply}</p>
            <pre className="field max-h-60 overflow-y-auto whitespace-pre-wrap font-sans text-xs">{answer}</pre>
          </>
        )}
        {closed && h.result && (
          <>
            <p className="text-xs text-mute">{x.handoverResult}</p>
            <Markdown text={h.result} />
          </>
        )}
        {withYou && (
          <>
            <ActionForm action={answerHandover} success={t.common.sent} className="flex flex-col gap-2">
              <input type="hidden" name="id" value={h.id} />
              <VoiceField t={t.voice} name="answer" multiline rows={5} required placeholder={x.handoverAnswer} aria-label={x.handoverAnswer} />
              <div><button className="btn-primary px-3 py-1.5">{x.handoverSend}</button></div>
            </ActionForm>
            <ActionForm action={closeTask} success={t.common.saved}>
              <input type="hidden" name="id" value={h.id} />
              <button name="do" value="cancel" className="btn px-2 py-1 text-xs">{x.handoverTakeBack}</button>
            </ActionForm>
          </>
        )}
      </div>
    </details>
  );
}

/** An approval without a form of its own: answered yes, no, or "Change" with the words for how. */
function plainApproval(i: { kind: string; form?: unknown }): boolean {
  return i.kind === "approval" && !i.form;
}

/** What a tab of the desk shows with nothing in it, the same on every tab: one quiet card with a check, never a big sign. */
function EmptyCard({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-dashed border-line px-4 py-3">
      <CircleCheck size={17} aria-hidden className="mt-0.5 shrink-0 text-ok" />
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 text-xs text-mute">{hint}</p>
      </div>
    </div>
  );
}
