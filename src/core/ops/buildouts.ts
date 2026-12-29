import { selfHost } from "../self-host";
import { getDb, schema as s } from "@/db";
import { sql, and, eq, inArray, gte, count, lt } from "drizzle-orm";
import * as mail from "../mail";
import { occurrences } from "../schedule";
import { toolProviderReady } from "../tool-providers";
import { ROLE_TEMPLATES } from "../skill-templates";
import { messages } from "../messages";
import { MONTH_CAP_RULE } from "../rule-templates";
import { CREDITS, planOf } from "../plans";
import { vaultPath } from "../password-managers";
import { type LlmMessage } from "@/lib/llm";
import { type Ctx, OpsError, act, msg } from "./base";
import { alongsideLead, getWorkspace, listAgentTokens } from "./workspace";
import { accessReach, reachWoken, wakeState } from "./nudge";
import { clock, isDemoOwner } from "./operator";
import { planUsage } from "./plans";
import { journalQuery, journalWrite } from "./journal";
import { sourceList } from "./sources";
import { cofounderPresence } from "./kpis";
import { itemCreate, itemList } from "./desk";
import { ADVISOR, type CoachMode, advisorChat, advisorCode, advisorSetup, advisorAllowance, isCoachMode } from "./advisor";
import { knowledgeGaps, settlingIn } from "./briefing";
import { routineCarriers, scheduleList } from "./timetable";
import { budgetView, ruleList } from "./rules";
import { roleList, skillAdd, skillList, skillSuggestions } from "./skills";
import { accountList, accountSignInOpen, toolConnections } from "./accounts";
import { journeyList, journeysOf } from "./journey";
import { startState } from "./setup";

// ---------- Build-outs: what would make the co-founder better, offered once it is missing ----------

/** The build-outs the desk may offer, in the order they are weighed. */
/**
 * In the order they are offered: little for the founder to do and much gained first (a sign-in, one click, a task
 * the AI takes), the longer conversations after. The mailbox comes first: one sign-in, and much later builds on it.
 * Being woken comes next: without it the AI hears of its work (a missed run, a task) only when it looks in by itself.
 */
export const BUILD_OUT_KEYS = ["mail", "wake", "review", "tools", "budget", "plan", "team", "skills", "journey", "figures"] as const;
export type BuildOutKey = (typeof BUILD_OUT_KEYS)[number];
/**
 * Where a company stands in using its office, read off what is there (never a stored tick), so the sidebar and
 * "Build out" show what has something to say now: 1 running alongside (the work and
 * the conversation), 2 routine (figures, projects) once the AI reported its work on `STAGE.routineDays` days or a
 * build-out of stage 1 is done (a mailbox connected, the weekly review switched on), 3 steering (plan, journey, budget, team) once the first weekly review was reported. A stage
 * is never taken back: a reached stage is journalled (`stage.reached`, `stageCheck`) and counts from then on. Only a
 * company begun with the one-sentence start is staged; one built from answers (`hire`), a demo company and a sandbox
 * stand at 3 (a sandbox may be looked at in another stage for a demo, `view`). The founder may unlock every stage at
 * once (`stageUnlock`), journalled and reversible.
 */
export const STAGE = { routineDays: 3, total: 3, reviewSkill: "weekly_review" } as const;
export type Stage = 1 | 2 | 3;
/** The pages of the sidebar a stage brings, by the sidebar's key; every other page stands from the start. */
export const STAGE_NAV: Record<string, Stage> = { projects: 2, kpis: 2, plan: 3, journey: 3, budget: 3 };
/**
 * What "Build out" offers from each stage on; a stage counts as its progress what it and the stages before bring.
 * The mailbox and the weekly review come right after the move, because each is done at once; `skills` comes with
 * steering, uncounted.
 */
export const STAGE_BUILD_OUTS: Record<Stage, BuildOutKey[]> = { 1: ["mail", "wake", "review"], 2: [], 3: ["budget", "plan", "team", "journey", "figures"] };
/**
 * Offered from a stage without counting towards its progress: the tool cupboard (rule 38) is useful from the first
 * day, but whether this server can connect tools at all is not the founder's doing, so it never holds a stage back.
 */
const BUILD_OUT_UNCOUNTED: Partial<Record<BuildOutKey, Stage>> = { tools: 1 };
const STAGE_OF_BUILD_OUT = (key: BuildOutKey): Stage => BUILD_OUT_UNCOUNTED[key] ?? (STAGE_BUILD_OUTS[1].includes(key) ? 1 : STAGE_BUILD_OUTS[2].includes(key) ? 2 : 3);

export type CompanyStage = {
  /** The stage reached, never lower than one journalled. */
  stage: Stage;
  /** The stage the pages are shown in: the reached one, 3 where everything is unlocked, or the one a sandbox is looked at in. */
  shown: Stage;
  /** Whether the founder unlocked every stage (`stageUnlock`). */
  unlocked: boolean;
  /** Whether this company is staged at all (begun with the one-sentence start, not a demo). */
  staged: boolean;
  /** Days with reported work so far, against `STAGE.routineDays`. */
  days: number;
  /** Whether the office is open (the start no longer runs alongside); days count only from then. */
  setUp: boolean;
};

/** The stage a company has reached by what is there, without what was journalled. */
async function stageReadOff(workspaceId: string, ws: { simpleStart: Date | null; timezone: string; mandate: string | null; shadowSince: Date | null }): Promise<{ stage: Stage; days: number; why: StageWhy }> {
  if (startState(ws) !== "set_up") return { stage: 1, days: 0, why: "days" };
  const db = await getDb();
  const day = sql<string>`to_char(${s.journal.at} at time zone ${ws.timezone}, 'YYYY-MM-DD')`;
  const [days, review, boxes, reviewOn] = await Promise.all([
    db.selectDistinct({ day }).from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), inArray(s.journal.type, ["work.reported", "schedule.done"]), gte(s.journal.at, ws.simpleStart ?? new Date(0)))).limit(STAGE.routineDays),
    journalQuery(workspaceId, { type: "schedule.done", refs: [{ kind: "skill", key: STAGE.reviewSkill }], limit: 1 }),
    mail.mailboxesOf(workspaceId),
    db.select({ key: s.skills.key }).from(s.skills).where(and(eq(s.skills.workspaceId, workspaceId), eq(s.skills.key, STAGE.reviewSkill), eq(s.skills.active, true))).limit(1),
  ]);
  const n = days.length;
  // A build-out of stage 1 done (a mailbox connected, the weekly review switched on) opens stage 2 as well as the days do.
  const why: StageWhy = review.length ? "review_run" : boxes.length ? "mail" : reviewOn.length ? "review" : "days";
  return { stage: review.length ? 3 : n >= STAGE.routineDays || boxes.length || reviewOn.length ? 2 : 1, days: n, why };
}
/** What opened the stage reached: the days of reported work, a mailbox, the weekly review switched on, or its first run reported. */
export type StageWhy = "days" | "mail" | "review" | "review_run";

/** The highest stage journalled for a company (`stage.reached`), 1 when none. */
async function stageRecorded(workspaceId: string): Promise<Stage> {
  const [last] = await journalQuery(workspaceId, { type: "stage.reached", limit: 1 });
  const n = Number((last?.details as { stage?: number } | null)?.stage ?? 1);
  return (n === 2 || n === 3 ? n : 1) as Stage;
}

/** Where a company stands (see `STAGE`). `view` is honoured only in a demo company or a sandbox, for showing it in a stage. */
export async function companyStage(workspaceId: string, opts: { view?: Stage | null } = {}): Promise<CompanyStage> {
  const ws = await getWorkspace(workspaceId);
  if (!ws) return { stage: 3, shown: 3, unlocked: false, staged: false, days: 0, setUp: true };
  if (isDemoOwner(ws.ownerId)) return { stage: 3, shown: opts.view ?? 3, unlocked: false, staged: false, days: 0, setUp: true };
  if (!ws.simpleStart) return { stage: 3, shown: 3, unlocked: false, staged: false, days: 0, setUp: true };
  const [read, recorded, [switched]] = await Promise.all([
    stageReadOff(workspaceId, ws),
    stageRecorded(workspaceId),
    journalQuery(workspaceId, { type: "stage.*", limit: 50 }).then((es) => es.filter((e) => e.type === "stage.unlocked" || e.type === "stage.locked")),
  ]);
  const stage = Math.max(read.stage, recorded) as Stage;
  const unlocked = switched?.type === "stage.unlocked";
  return { stage, shown: unlocked ? 3 : stage, unlocked, staged: true, days: read.days, setUp: startState(ws) === "set_up" };
}

/**
 * Journals a stage once it is reached (`stage.reached`, with a fixed text), so it is never taken back and the founder
 * sees it in the conversation. Called where reported work comes in (`runFinish`, `workReport`) and where a build-out of stage 1 is done (`mailboxConnected`, `skillAdd` of the weekly review); writes nothing otherwise.
 */
async function stageCheck(ctx: Ctx) {
  const ws = await getWorkspace(ctx.workspaceId);
  if (!ws?.simpleStart || isDemoOwner(ws.ownerId)) return;
  const [read, recorded] = await Promise.all([stageReadOff(ctx.workspaceId, ws), stageRecorded(ctx.workspaceId)]);
  for (let n = recorded + 1; n <= read.stage; n++) {
    await journalWrite({ ...ctx, actor: "system" }, "observation", msg(ctx).stageReached(n as 2 | 3, read.why), { stage: n, days: read.days, why: read.why }, { type: "stage.reached", refs: [{ kind: "stage_level", key: String(n) }] });
  }
}

/** The founder unlocks every stage at once (the profile's "Unlock all stages"), or goes back to the stage reached. Human only. */
export const stageUnlock = act(async function stageUnlock(ctx: Ctx, on: boolean) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder unlocks the stages.");
  const now = await companyStage(ctx.workspaceId);
  if (!now.staged) throw new OpsError("This company shows every stage already.");
  if (now.unlocked === on) return now;
  await journalWrite(ctx, "decision", msg(ctx).stageUnlocked(on), { on, stage: now.stage }, { type: on ? "stage.unlocked" : "stage.locked", refs: [{ kind: "stage_level", key: "all" }] });
  return companyStage(ctx.workspaceId);
});

/**
 * The stage card at the foot of the sidebar, which may stand there for weeks: one line once the founder has seen where
 * things stand, the whole card again only when that moves (`stageProgressKey`), and none once they hid it. Read off
 * the journal (`stagecard.seen`, `stagecard.hidden`/`stagecard.shown`), never stored.
 */
export async function stageCard(workspaceId: string): Promise<{ seen: string | null; hidden: boolean }> {
  const es = await journalQuery(workspaceId, { type: "stagecard.*", limit: 20 });
  const seen = es.find((e) => e.type === "stagecard.seen");
  const switched = es.find((e) => e.type === "stagecard.hidden" || e.type === "stagecard.shown");
  return { seen: (seen?.details as { key?: string } | null)?.key ?? null, hidden: switched?.type === "stagecard.hidden" };
}

/** What the card shows, as one key: the stage it is shown in and the days of work counted towards the next. */
export const stageProgressKey = (level: CompanyStage) => `${level.shown}:${level.setUp ? level.days : "open"}`;

/** The founder folded the card to its line, having seen this much progress. Human only. */
export const stageCardSeen = act(async function stageCardSeen(ctx: Ctx, key: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder folds the stage card.");
  if ((await stageCard(ctx.workspaceId)).seen === key) return;
  await journalWrite(ctx, "decision", msg(ctx).stageCardSeen, { key }, { type: "stagecard.seen", refs: [{ kind: "stage_level", key: "card" }] });
});

/** The founder hides the stage card altogether (Profile), or shows it again. Human only. */
export const stageCardHide = act(async function stageCardHide(ctx: Ctx, hidden: boolean) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder hides the stage card.");
  const now = await stageCard(ctx.workspaceId);
  if (now.hidden === hidden) return now;
  await journalWrite(ctx, "decision", msg(ctx).stageCardHidden(hidden), { hidden, before: now.hidden }, { type: hidden ? "stagecard.hidden" : "stagecard.shown", refs: [{ kind: "stage_level", key: "card" }] });
  return { ...now, hidden };
});

/**
 * Where the weekly review stands, for the stage card: whether it is switched on and when its timetable entry runs next
 * (within two weeks, in the company's time zone), since its first reported run opens the last stage. Reads only.
 */
export async function stageReview(workspaceId: string, now = new Date()): Promise<{ on: boolean; next: Date | null }> {
  const ws = await getWorkspace(workspaceId);
  if (!ws) return { on: false, next: null };
  const db = await getDb();
  const [skill, entries] = await Promise.all([
    db.select({ key: s.skills.key }).from(s.skills).where(and(eq(s.skills.workspaceId, workspaceId), eq(s.skills.key, STAGE.reviewSkill), eq(s.skills.active, true))).limit(1),
    db.select({ recurrence: s.schedules.recurrence }).from(s.schedules).where(and(eq(s.schedules.workspaceId, workspaceId), eq(s.schedules.skillKey, STAGE.reviewSkill), eq(s.schedules.active, true))).limit(5),
  ]);
  if (!skill.length) return { on: false, next: null };
  const until = new Date(now.getTime() + 14 * 86400_000);
  const next = entries.map((e) => occurrences(e.recurrence, now, until, ws.timezone)[0]).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
  return { on: true, next };
}

/**
 * The ways to one: `coach` (a conversation with the advisor's coach named in `coach`: the journey's, growth, team or
 * plan), `task` (handed to the co-founder in fixed words, `buildOutTask`), `click` (done at once, `buildOutDo`),
 * `link` (the page where it is done).
 */
export type BuildOutWay = "coach" | "task" | "click" | "link";
export type BuildOut = { key: BuildOutKey; ways: BuildOutWay[]; coach?: CoachMode; href: string; n: number; handed: boolean };
/**
 * `shown`: at most so many cards at once. `dismissDays`: how long "not now" hides one. `quietDays`/`quietReports`:
 * after the first `quietDays`, fewer finished pieces of work reported in the last seven days than this counts as
 * "little comes in", which puts the team and the skills on top.
 */
/** What the co-founder's briefing says about `buildOuts`. An instruction, not enforced. */
export const BUILD_OUT_HOW = "These would make you better and are still missing; the founder sees them on the desk under \"Ideas\", each said as what you would take over, with \"Do it\" (a task for you), a coach or \"not now\". Offer one in the conversation where it fits what the founder is doing, in one sentence with why, at most one per conversation and never the same one twice in a week; the founder may also ask you to just do it, then follow ifAsked. One marked handedToYou is already an open task of yours: do it. Never press: the founder may leave any of them for good.";
/** The same while the founder put the ideas away (`buildOutsRest`): known, never offered unasked. */
export const BUILD_OUT_REST_HOW = "These are still missing, but the founder put the ideas away for now: they want to watch how you work first. Offer none of them on your own. Only when the founder asks what you could take over or asks for one of them, name what fits or follow ifAsked. One marked handedToYou is already an open task of yours: do it.";
export const BUILD_OUT = { shown: 2, dismissDays: 30, quietDays: 7, quietReports: 3 } as const;
const BUILD_OUT_WAYS: Record<BuildOutKey, { ways: BuildOutWay[]; coach?: CoachMode; href: string }> = {
  // Never one click: the library's whole team rarely fits, so the coach or the AI proposes the members that do.
  team: { ways: ["coach", "task"], coach: "team", href: "/team" },
  journey: { ways: ["coach", "task", "link"], coach: "coach", href: "/journey" },
  plan: { ways: ["coach", "task", "link"], coach: "plan", href: "/plan" },
  figures: { ways: ["coach", "task"], coach: "growth", href: "/journey" },
  budget: { ways: ["task", "link"], href: "/budget" },
  mail: { ways: ["link"], href: "/channels#mail" },
  wake: { ways: ["task", "link"], href: "/connect" },
  review: { ways: ["click"], href: "/skills" },
  tools: { ways: ["link"], href: "/accounts#tools" },
  skills: { ways: ["link"], href: "/skills" },
};

/**
 * What would make the co-founder better and is missing, read off what is there (never a stored tick): a team, a
 * customer journey, a whole plan, figures with paths, a total budget, a mailbox, the AI doing the work woken (its
 * nudge address answered its last knock, or it reported a rhythm of its own with timetable_wake that its visits bear
 * out; `aiWoken`), the weekly review, a tool connected in the cupboard (where this server offers one), skills the library suggests. It counts and never judges, and offers nothing before the company is set up; while settling-in
 * steps are open the desk and the briefing leave it out, because the setup leads then. Dismissed ones ("not now", `buildOutDismiss`) stay away for `BUILD_OUT.dismissDays`;
 * one handed to the co-founder (`buildOutTask`) stays, marked `handed`, until it is done. `quiet` says that
 * little was reported lately, and then the team and the skills come first.
 */
/**
 * Whether the AI doing the co-founder's work is woken: by its nudge address, which answered its last knock
 * (`accessReach`, `reachWoken`), or by a rhythm of its own it reported with timetable_wake and its visits bear out
 * (`wakeState`, not silent). The AI doing the work is the one chosen, else the one that came first; null while no AI
 * is connected as the co-founder, since then there is nothing to wake.
 */
export async function aiWoken(workspaceId: string, now = new Date()): Promise<boolean | null> {
  const [ws, tokens] = await Promise.all([getWorkspace(workspaceId), listAgentTokens(workspaceId)]);
  const able = tokens.filter((t) => !t.roleKey && !t.scope && !t.invitationId && t.access === "write");
  if (!able.length) return null;
  const lead = ws.primaryAccessId ? null : await alongsideLead(workspaceId);
  const working = able.filter((t) => (ws.primaryAccessId ? t.id === ws.primaryAccessId : !lead || t.id === lead.id));
  if (!working.length) return null;
  const reach = await accessReach(workspaceId, now);
  if (working.some((t) => reachWoken(reach.get(t.id)))) return true;
  const own = wakeState(working, null, now);
  return Boolean(own && own.state !== "silent");
}

export type BuildOutStage = { n: Stage; of: number; done: number; total: number; unlocked: boolean };
/**
 * Every build-out as the desk lists them as next steps: `open` (offered, in `list`), `done` (ticked off, never left
 * out without a word), `later` (comes with the stage `from`, shown greyed). Dismissed ones are left out, and the
 * skills only while the library suggests some.
 */
export type BuildOutStep = { key: BuildOutKey; state: "open" | "done" | "later"; from: Stage; afterAi?: boolean };
export type BuildOuts = {
  list: BuildOut[];
  steps: BuildOutStep[];
  quiet: boolean;
  stage: BuildOutStage | null;
  /** The founder put the ideas away (`buildOutsRest`): the desk shows one quiet line instead of the card. */
  resting: boolean;
  /** The idea that came since the founder last put them away, the one the card shows first; null when none did. */
  fresh: BuildOutKey | null;
};
export const NO_BUILD_OUTS: BuildOuts = { list: [], steps: [], quiet: false, stage: null, resting: false, fresh: null };

/** The build-outs hidden one by one ("not now") that are still away. */
const dismissedKeys = async (workspaceId: string, now: Date) =>
  new Set((await journalQuery(workspaceId, { type: "buildout.dismissed", from: new Date(now.getTime() - BUILD_OUT.dismissDays * 86400_000), limit: 100 })).flatMap((e) => e.refs.filter((r) => r.kind === "buildout").map((r) => r.key)));

export async function buildOuts(workspaceId: string, opts: { view?: Stage | null } = {}): Promise<BuildOuts> {
  const ws = await getWorkspace(workspaceId);
  if (!ws || startState(ws) !== "set_up") return NO_BUILD_OUTS;
  const level = await companyStage(workspaceId, opts);
  const now = clock();
  const db = await getDb();
  const cupboard = toolProviderReady();
  const [roles, stages, rules, boxes, skills, suggestions, reports, away, open, woken, tools, carriers, rests] = await Promise.all([
    roleList(workspaceId),
    journeyList(workspaceId),
    ruleList(workspaceId),
    mail.mailboxesOf(workspaceId),
    skillList(workspaceId, { activeOnly: true }),
    skillSuggestions(workspaceId),
    journalQuery(workspaceId, { type: "work.reported", from: new Date(now.getTime() - 7 * 86400_000), limit: BUILD_OUT.quietReports }),
    dismissedKeys(workspaceId, now),
    itemList(workspaceId, "to_agent", "open", 200),
    aiWoken(workspaceId, now),
    cupboard ? toolConnections(workspaceId) : Promise.resolve([]),
    routineCarriers(workspaceId),
    journalQuery(workspaceId, { type: "buildout.rested", limit: 100 }),
  ]);
  const stageKpis = stages.map((st) => st.kpiKey).filter((k): k is string => Boolean(k));
  const pathed = stageKpis.length ? await db.selectDistinct({ key: s.kpis.key }).from(s.kpiTargets).innerJoin(s.kpis, eq(s.kpis.id, s.kpiTargets.kpiId)).where(and(eq(s.kpiTargets.workspaceId, workspaceId), eq(s.kpis.workspaceId, workspaceId), inArray(s.kpis.key, stageKpis))).limit(500) : [];
  const always = new Set(ROLE_TEMPLATES.filter((r) => r.always).map((r) => r.key));
  const mandate = ws.mandate ?? "";
  const missing: Record<BuildOutKey, number> = {
    team: roles.some((r) => !always.has(r.key)) ? 0 : 1,
    journey: stages.length < 3 ? 1 : 0,
    plan: (["en", "de"] as const).some((l) => [messages(l).planOpen, ...messages(l).planOpenEarlier].some((o) => mandate.includes(o))) ? 1 : 0,
    // Figures only once there is a journey to hang them on: stages without their figure, or figures without a path.
    figures: stages.length < 3 ? 0 : stages.filter((st) => !st.kpiKey).length + (stageKpis.length && pathed.length === 0 ? 1 : 0),
    budget: rules.some((r) => r.key === MONTH_CAP_RULE) ? 0 : 1,
    mail: boxes.length ? 0 : 1,
    wake: woken === false ? 1 : 0,
    review: skills.some((k) => k.key === "weekly_review") ? 0 : 1,
    // A tool from the cupboard (rule 38), only where this server can connect one at all.
    tools: cupboard && !tools.some((c) => c.status === "active") ? 1 : 0,
    skills: suggestions.length,
  };
  const quiet = now.getTime() - ws.createdAt.getTime() > BUILD_OUT.quietDays * 86400_000 && reports.length < BUILD_OUT.quietReports;
  const titles = new Set(open.map((i) => i.title));
  const handedOf = (key: BuildOutKey) => (["en", "de"] as const).some((l) => titles.has(messages(l).buildOut[key].title));
  // Little reported lately: team and skills move up, behind the two quick wins that cost a sign-in or a click.
  const quick: BuildOutKey[] = ["mail", "wake", "review"];
  const order: BuildOutKey[] = quiet ? [...quick, "team", "skills", ...BUILD_OUT_KEYS.filter((k) => !quick.includes(k) && k !== "team" && k !== "skills")] : [...BUILD_OUT_KEYS];
  // Only what the stage the company stands in has something to say about; everything once the founder unlocked it all.
  const inStage = (key: BuildOutKey) => STAGE_OF_BUILD_OUT(key) <= level.shown;
  // A team is offered only once an AI came to carry its routines: members set up before stand with nobody to do their work.
  const ready = (key: BuildOutKey) => key !== "team" || carriers.unstaffed.cofounderCame;
  const list = order.filter((key) => missing[key] > 0 && !away.has(key) && inStage(key) && ready(key)).map((key) => ({ key, ...BUILD_OUT_WAYS[key], n: missing[key], handed: handedOf(key) }));
  const counted = ([1, 2, 3] as const).filter((n) => n <= level.shown).flatMap((n) => STAGE_BUILD_OUTS[n]);
  const stage: BuildOutStage | null = level.staged || opts.view ? { n: level.shown, of: STAGE.total, done: counted.filter((k) => missing[k] === 0).length, total: counted.length, unlocked: level.unlocked } : null;
  const offered = new Set(list.map((b) => b.key));
  const steps: BuildOutStep[] = [
    ...list.map((b) => ({ key: b.key, state: "open" as const, from: STAGE_OF_BUILD_OUT(b.key) })),
    ...order.filter((key) => (!inStage(key) || (missing[key] > 0 && !ready(key))) && !away.has(key) && (key !== "skills" || missing.skills > 0) && (key !== "tools" || cupboard)).map((key) => ({ key, state: "later" as const, from: STAGE_OF_BUILD_OUT(key), ...(inStage(key) ? { afterAi: true } : {}) })),
    ...order.filter((key) => inStage(key) && !offered.has(key) && missing[key] === 0 && key !== "skills" && (key !== "tools" || cupboard) && (key !== "figures" || missing.journey === 0)).map((key) => ({ key, state: "done" as const, from: STAGE_OF_BUILD_OUT(key) })),
  ];
  // Put away as a whole: until an idea comes the founder had not seen by then, else for `dismissDays`; from the second
  // time on only a new idea brings the card back.
  const seen = new Set(rests.flatMap((e) => e.refs.filter((r) => r.kind === "buildout").map((r) => r.key)));
  const fresh = rests.length ? (list.find((b) => !seen.has(b.key))?.key ?? null) : null;
  const resting = rests.length > 0 && !fresh && (rests.length > 1 || now.getTime() - rests[0].at.getTime() < BUILD_OUT.dismissDays * 86400_000);
  return { list, steps, quiet, stage, resting, fresh };
}

const buildOutKey = (key: string): BuildOutKey => {
  if (!(BUILD_OUT_KEYS as readonly string[]).includes(key)) throw new OpsError(`There is no build-out "${key}".`);
  return key as BuildOutKey;
};

/** "Not now": the human hides a build-out for `BUILD_OUT.dismissDays`; it comes back after, if still missing. */
export const buildOutDismiss = act(async function buildOutDismiss(ctx: Ctx, key: string) {
  const k = buildOutKey(key);
  await journalWrite(ctx, "decision", msg(ctx).buildOutDismissed(msg(ctx).buildOut[k].title), { key: k, days: BUILD_OUT.dismissDays }, { type: "buildout.dismissed", refs: [{ kind: "buildout", key: k }] });
});

/**
 * The cross on the desk's card: the human puts all ideas away for now, to watch first. The entry names every idea
 * known by then (those hidden one by one too), so `buildOuts` can tell a new one. Once while they rest already.
 */
export const buildOutsRest = act(async function buildOutsRest(ctx: Ctx) {
  const { list, resting } = await buildOuts(ctx.workspaceId);
  if (resting || !list.length) return;
  const keys = [...new Set([...list.map((b) => b.key), ...(await dismissedKeys(ctx.workspaceId, clock()))])];
  await journalWrite(ctx, "decision", msg(ctx).buildOutsRested, { keys, days: BUILD_OUT.dismissDays }, { type: "buildout.rested", refs: keys.map((key) => ({ kind: "buildout", key })) });
});

/** The human hands a build-out to the co-founder: a task in fixed words, once while one is open. */
export const buildOutTask = act(async function buildOutTask(ctx: Ctx, key: string) {
  const k = buildOutKey(key);
  if (!BUILD_OUT_WAYS[k].ways.includes("task")) throw new OpsError(`The build-out "${k}" is not handed over as a task.`);
  const words = msg(ctx).buildOut[k];
  if ((await itemList(ctx.workspaceId, "to_agent", "open", 200)).some((i) => i.title === words.title)) throw new OpsError(msg(ctx).buildOutHanded);
  return itemCreate(ctx, { direction: "to_agent", kind: "task", title: words.title, body: words.task, refs: [{ kind: "buildout", key: k }] });
});

/** The human does a build-out with one click where there is nothing to decide: the weekly review. */
export const buildOutDo = act(async function buildOutDo(ctx: Ctx, key: string) {
  const k = buildOutKey(key);
  if (k === "review") return void (await skillAdd(ctx, "weekly_review"));
  throw new OpsError(`The build-out "${k}" is not done with one click.`);
});

export type AdvisorFinding = { key: "settling" | "gaps" | "trialRules" | "noTarget" | "journeyNoKpi" | "unbudgeted" | "waiting" | "agent" | "openQuestions" | "signIn"; href: string; n: number };

/**
 * What the platform can tell by counting about how a company is set up, without a model: the steps of settling
 * in still open, knowledge the active skills look up and nobody wrote, hard rules still on trial, figures without
 * a target, stages of the customer journeys without their figure, money spent outside every budget, deliveries waiting, a
 * co-founder that has not come, questions to the human left open, accounts whose sign-in nobody knows. The
 * panel shows them and the advisor gets them as its starting point.
 */
export async function advisorFindings(workspaceId: string): Promise<AdvisorFinding[]> {
  const db = await getDb();
  const [settle, gaps, rules, kpis, stages, budget, [waiting], presence, open, accounts] = await Promise.all([
    settlingIn(workspaceId),
    knowledgeGaps(workspaceId),
    ruleList(workspaceId),
    db.select({ target: s.kpis.target, id: s.kpis.id }).from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), eq(s.kpis.active, true))).limit(200),
    journeyList(workspaceId),
    budgetView(workspaceId),
    db.select({ n: count() }).from(s.rawItems).where(and(eq(s.rawItems.workspaceId, workspaceId), eq(s.rawItems.status, "pending"), lt(s.rawItems.receivedAt, new Date(Date.now() - 86400_000)))),
    cofounderPresence(workspaceId),
    itemList(workspaceId, "to_human", "open", 200),
    accountList(workspaceId),
  ]);
  const pathed = new Set((await db.selectDistinct({ id: s.kpiTargets.kpiId }).from(s.kpiTargets).where(eq(s.kpiTargets.workspaceId, workspaceId)).limit(500)).map((r) => r.id));
  const old = Date.now() - 3 * 86400_000;
  const all: AdvisorFinding[] = [
    { key: "agent", href: "/connect", n: presence.state === "never" || presence.state === "away" ? 1 : 0 },
    { key: "settling", href: "/desk", n: settle.open },
    { key: "openQuestions", href: "/desk", n: open.filter((i) => i.createdAt.getTime() < old).length },
    { key: "gaps", href: "/brain", n: gaps.length },
    { key: "trialRules", href: "/rules", n: rules.filter((r) => r.check && !r.armed).length },
    { key: "noTarget", href: "/kpis", n: kpis.filter((k) => k.target == null && !pathed.has(k.id)).length },
    { key: "journeyNoKpi", href: "/journey", n: stages.filter((st) => !st.kpiKey).length },
    { key: "unbudgeted", href: "/budget", n: budget.unbudgeted.length },
    { key: "waiting", href: "/sources", n: waiting.n },
    { key: "signIn", href: "/accounts", n: accounts.filter(accountSignInOpen).length },
  ];
  return all.filter((f) => f.n > 0);
}

/**
 * A compact picture of how the company is set up, built by the platform without a model, so the advisor can
 * answer most questions in one step without looking anything up: the plan, the rules, the skills and when they
 * run, the team, the accounts, the figures, the customer journeys, the budgets, the sources, the settling-in steps still
 * open and what the platform counted. Names and keys only, never the business's data. In English, for the model.
 */
export async function advisorBrief(workspaceId: string) {
  const db = await getDb();
  const [ws, rules, skills, team, accounts, kpis, stages, budget, sources, plans, settle, findings, open, usage, presence, journeys] = await Promise.all([
    getWorkspace(workspaceId),
    ruleList(workspaceId),
    skillList(workspaceId, { activeOnly: true }),
    roleList(workspaceId),
    accountList(workspaceId),
    db.select({ key: s.kpis.key, name: s.kpis.name, unit: s.kpis.unit, target: s.kpis.target, onDesk: s.kpis.onDesk }).from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), eq(s.kpis.active, true))).limit(60),
    journeyList(workspaceId),
    budgetView(workspaceId),
    sourceList(workspaceId),
    scheduleList(workspaceId),
    settlingIn(workspaceId),
    advisorFindings(workspaceId),
    itemList(workspaceId, "to_human", "open", 200),
    planUsage(workspaceId),
    cofounderPresence(workspaceId),
    journeysOf(workspaceId),
  ]);
  const cut = (t: string | null | undefined, n: number) => { const v = (t ?? "").replace(/\s+/g, " ").trim(); return v.length > n ? `${v.slice(0, n)}…` : v; };
  const timed = new Set(plans.filter((p) => p.active && p.skillKey).map((p) => p.skillKey));
  const lines = [
    `Company: ${ws.name} (collection ${ws.pack}, language ${ws.locale}); on the platform since ${ws.createdAt.toISOString().slice(0, 10)}, ${Math.max(0, Math.floor((clock().getTime() - ws.createdAt.getTime()) / 86_400_000))} days.`,
    // The account first: what the founder asks about most and nothing else in the brief says.
    selfHost() ? `Account: a self-hosted server of the founder's own; no packages, no credits and no limits.` :
    `Account: package ${usage.name}${usage.trialUntil ? ` (trial until ${usage.trialUntil.toISOString().slice(0, 10)}, then ${planOf(usage.ownPlan).name})` : ""}; credits left ${usage.credits.left} (this month ${usage.credits.monthly.used} of ${usage.credits.monthly.limit} used, ${usage.credits.bought} bought); a credit costs about ${Math.round((CREDITS.pack.price / CREDITS.pack.credits) * 100)} euro cents (packs of ${CREDITS.pack.credits} for ${CREDITS.pack.price} euro, by writing to the operator); new objects this month ${usage.objects.used} of ${usage.objects.limit}; systems ${usage.sources.used} of ${usage.sources.limit}; agent accesses ${usage.agents.used}${usage.agents.limit === null ? " (no limit)" : ` of ${usage.agents.limit}`}; ${usage.historyDays ? `history readable ${usage.historyDays} days back (older is kept)` : "whole history readable"}; advisor this month ${Math.round((usage.advisor.used / Math.max(usage.advisor.limit, 0.0001)) * 100)} % of its allowance${usage.companies > 1 ? `. These amounts are shared by the ${usage.companies} companies of the account` : ""}.`,
    `Co-founder: ${presence.lastSeen ? `last came ${presence.lastSeen.toISOString().slice(0, 16).replace("T", " ")} UTC` : "has never connected"}.`,
    `Customer journeys: ${journeys.map((j) => { const own = stages.filter((st) => st.journeyKey === j.key).sort((a, b) => a.position - b.position); return `${j.name}${j.leadsInto ? ` (way in, leads into ${stages.find((st) => st.key === j.leadsInto)?.name ?? j.leadsInto})` : ""}: ${own.length} stages${own.length ? ` (${own.map((st) => st.name).join(" → ")})` : ""}`; }).join("; ") || "none"}`,
    `Plan: ${cut(ws.mandate, 1500) || "none yet"}`,
    `Rules (${rules.length}): ${rules.slice(0, 40).map((r) => `${r.title}${r.kind === "value" && r.value != null ? ` = ${JSON.stringify(r.value)}${r.unit ? ` ${r.unit}` : ""}` : ""}${r.check ? (r.armed ? " [enforced]" : " [hard rule on trial]") : ""}`).join("; ") || "none"}`,
    `Active skills (${skills.length}): ${skills.slice(0, 40).map((k) => `${k.name} (${k.key}, ${k.trigger?.kind ?? "manual"}${k.trigger?.kind === "schedule" && !timed.has(k.key) ? ", no timetable entry" : ""})`).join("; ") || "none"}`,
    `Team (${team.length}): ${team.map((r) => `${r.name} (${r.key}, ${r.way}, ${r.skillKeys.length} skills)`).join("; ") || "none"}`,
    `Timetable (${plans.length}): ${plans.slice(0, 30).map((p) => `${p.title}${p.active ? "" : " [paused]"}`).join("; ") || "none"}`,
    `Accounts (${accounts.length}): ${accounts.map((a) => `${a.name} (${a.service}, sign-in ${a.signIn}${a.signIn === "vault" ? (a.vaultItem ? `, entry "${a.vaultItem}"` : ", entry not named") : ""})`).join("; ") || "none"}; password manager: ${ws.passwordManager ? vaultPath(ws.passwordManager, "") || ws.passwordManager.kind : "not said"}`,
    `Figures (${kpis.length}): ${kpis.map((k) => `${k.name} (${k.key}${k.target != null ? `, target ${k.target}${k.unit ? ` ${k.unit}` : ""}` : ", no target"}${k.onDesk ? ", on desk" : ""})`).join("; ") || "none"}`,
    `Stage figures: ${stages.filter((st) => st.kpiKey).map((st) => `${st.name} [${st.kpiKey}]`).join("; ") || "none"}`,
    `Budgets ${budget.month}: ${budget.budgets.map((b) => `${b.name} ${b.spent}/${b.limit}`).join("; ") || "none"}${budget.unbudgeted.length ? `; spent without a budget: ${budget.unbudgeted.map((u) => `${u.category} ${u.spent}`).join(", ")}` : ""}`,
    `Sources (${sources.length}): ${sources.map((x) => `${x.label || x.name}${x.lastReceivedAt ? "" : " [nothing received yet]"}`).join("; ") || "none"}`,
    `Settling in: ${settle.steps.map((st) => `${st.key}${st.done ? " done" : " open"}`).join(", ")}`,
    `Waiting for the founder on the desk: ${open.length}`,
    `Counted by the platform: ${findings.map((f) => `${f.key} ${f.n}`).join(", ") || "nothing missing"}`,
  ];
  return lines.join("\n").slice(0, ADVISOR.briefChars);
}

/**
 * The advisor ends a question with a line of answers the founder could give (`>> first | second | third`, the one it
 * recommends first): taken off the text it shows and offered as answers to tap.
 */
export function advisorSuggestions(text: string) {
  // The line belongs at the end; a model that puts it at the end of the last sentence instead is understood too.
  const found = /(^|\s)>>\s*([^\n]+)\s*$/.exec(text.trim());
  if (!found) return { text: text.trim() };
  const suggest = found[2].split("|").map((v) => v.trim().replace(/^["„“]+|["“”]+$/g, "")).filter(Boolean).slice(0, 3).map((v) => v.slice(0, 160));
  return { text: text.trim().slice(0, found.index).trim(), ...(suggest.length ? { suggest } : {}) };
}

/** An outline as the founder reads it before running it: the stages in order, and each way in with where it leads. */
function outlineShown(args: Record<string, unknown>): [string, string][] {
  const o = args as { cast?: { who?: string }; stages?: { name?: string }[]; doors?: { name?: string; leadsInto?: number | string; stages?: unknown[] }[] };
  const stages = o.stages ?? [];
  const into = (d: { leadsInto?: number | string }) => (typeof d.leadsInto === "number" ? stages[d.leadsInto - 1]?.name : d.leadsInto) ?? "?";
  return [
    ...(o.cast?.who ? [["cast", o.cast.who] as [string, string]] : []),
    ["stages", stages.map((st, i) => `${i + 1}. ${st.name ?? ""}`).join("\n")],
    ...(o.doors?.length ? [["doors", o.doors.map((d) => `${d.name ?? ""} (${d.stages?.length ?? 0}) → ${into(d)}`).join("\n")] as [string, string]] : []),
  ];
}

export type AdvisorEntry =
  | { kind: "human"; text: string }
  | { kind: "advisor"; text: string; /** Short answers the founder could give, the recommended one first. */ suggest?: string[] }
  | { kind: "looked"; tools: string[] }
  | { kind: "change"; id: string; tool: string; args: [string, string][]; state: "pending" | "done" | "failed" | "not_run" };

/** The latest conversation as the panel shows it: what was said, what it looked at, and each change with its state. */
export async function advisorView(workspaceId: string) {
  const [chat, usage, findings] = await Promise.all([advisorChat(workspaceId), advisorAllowance(workspaceId), advisorFindings(workspaceId)]);
  const messages = (chat?.messages ?? []) as LlmMessage[];
  const results = new Map(messages.flatMap((m) => (m.role === "tool" ? [[m.callId, m.result] as const] : [])));
  const shown = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v)).slice(0, 400);
  const entries: AdvisorEntry[] = [];
  for (const m of messages) {
    if (m.role === "user") entries.push({ kind: "human", text: m.text.replace(/\[The human is on the page [^\]]*\]\n/g, "") });
    if (m.role !== "assistant") continue;
    if (m.text.trim()) entries.push({ kind: "advisor", ...advisorSuggestions(m.text) });
    const looked = m.calls.filter((c) => c.name === "look").map((c) => String(c.args.area));
    if (looked.length) entries.push({ kind: "looked", tools: [...new Set(looked)] });
    for (const c of m.calls.filter((c) => ADVISOR.writes.has(c.name))) {
      const result = results.get(c.id);
      const state = chat?.pending?.id === c.id ? "pending" : result === undefined || result.startsWith("Not run") ? "not_run" : result.startsWith("Error:") ? "failed" : "done";
      entries.push({ kind: "change", id: c.id, tool: c.name, args: c.name === "journey_outline" ? outlineShown(c.args) : Object.entries(c.args).filter(([k]) => k !== "reason").map(([k, v]) => [k, shown(v)]), state });
    }
  }
  return { available: Boolean(advisorSetup()), chatId: chat?.id ?? null, code: chat ? advisorCode(chat.id) : null, mode: isCoachMode(chat?.mode) ? chat.mode : null, entries, usage, findings };
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { stageCheck };
