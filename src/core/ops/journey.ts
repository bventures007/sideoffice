import { type JourneyScene, type JourneyCast } from "@/db/schema";
import { schema as s, getDb } from "@/db";
import { eq, and, sql, isNull, inArray, desc, count, gte, lte, lt } from "drizzle-orm";
import { JOURNEY_TEMPLATE_KEYS, journeyTemplate } from "../journey-templates";
import { inPack } from "../packs";
import { KPI_TEMPLATES } from "../kpi-templates";
import { type Ref } from "../refs";
import { type Draw, drawPicture, type Drawn, ImageError } from "@/lib/images";
import { CREDITS } from "../plans";
import { PublicFetchError } from "@/lib/public-fetch";
import { JOURNEY_EXAMPLES, type JourneyExample, type ExampleStage } from "../journey-examples";
import { type Locale } from "@/i18n/locales";
import { localDate, recurrenceProblem } from "../schedule";
import { RASTER_MIMES } from "../files";
import { type Trigger, handles } from "../triggers";
import { type Ctx, OpsError, act, msg } from "./base";
import { getWorkspace } from "./workspace";
import { clock, noWayOut } from "./operator";
import { creditSpend, planNotice, planUsage } from "./plans";
import { journalQuery, journalWrite } from "./journal";
import { recordGet, same } from "./records";
import { kpiAddTemplates, kpiRecord, kpiUpsert } from "./kpis";
import { kpiKeys, kpiSetDesk } from "./pulse";
import { itemCreate } from "./desk";
import { type TaskPlace } from "./tasks";
import { ADVISOR } from "./advisor";
import { documentGet, fileStore, filesAbout } from "./files";
import { roleList, skillList, slug } from "./skills";
import { contactResolve } from "./contacts";

// ---------- Customer journey: the stages a customer goes through, and where each figure should stand ----------

export const JOURNEY_STRENGTH = ["interest", "contact", "buying"] as const;
export const JOURNEY_EVIDENCE = ["assumed", "seen"] as const;
/** A journey is read at a glance: more stages than this are a sign that work was taken for a stage. */
export const JOURNEY_MAX_STAGES = 12;
/** Further figures one step may watch besides the one for its transition. */
export const JOURNEY_MAX_FIGURES = 20;
export const KPI_SCENARIOS = ["worst", "base", "best"] as const;
export type KpiScenario = (typeof KPI_SCENARIOS)[number];
/** How far a path reaches (months back and ahead of this one) and how many values one change may set. */
export const KPI_PATH = { back: 12, ahead: 60, cells: 1500 } as const;
export type KpiTargetCell = { kpi: string; period: string; scenario: KpiScenario; value: number | null };
/** The questions of a scene, in the order a storyboard asks them. */
export const JOURNEY_SCENE = ["where", "doing", "with", "says", "sees"] as const;
/** How long a scene's answer and the main character's description may be: a picture holds one moment. */
export const JOURNEY_TEXT = { scene: 400, cast: 300, others: 600, story: 4000 } as const;
/**
 * How the story is built, one stage at a time: after this many stages the human said fit, the whole story is
 * looked at again before the next; and a story is told in at least this many stages.
 */
export const JOURNEY_BUILD = { reviewEvery: 3, minStages: 4, entryMinStages: 2 } as const;
/** How many stages a journey is told in at least: a way in is short, a journey of its own is not. */
const minStagesOf = (j: { leadsInto: string | null } | undefined) => (j?.leadsInto ? JOURNEY_BUILD.entryMinStages : JOURNEY_BUILD.minStages);
/** The questions a stage's scene needs before it can be drawn; the others help but may stay empty. */
const SCENE_NEEDED = ["where", "doing", "says"] as const;
export const sceneReady = (scene: JourneyScene) => SCENE_NEEDED.every((q) => Boolean(scene[q]?.trim()));
export type JourneyStageInput = {
  key?: string; name?: string; position?: number;
  /** The journey a new stage goes into (`journeys.key`); the first when none is named. */
  journey?: string; need?: string; offer?: string; signal?: string;
  /** Only the questions given change; an empty answer clears one. */
  scene?: Partial<Record<(typeof JOURNEY_SCENE)[number], string>>;
  signalStrength?: (typeof JOURNEY_STRENGTH)[number] | ""; holdsBack?: string; kpi?: string | null; kpis?: string[]; evidence?: (typeof JOURNEY_EVIDENCE)[number];
};

/**
 * A company tells one journey per side it has (the guest, the restaurant, the courier), and a few short ways in
 * that lead into one (`leadsInto`): the different reasons people come.
 */
export const JOURNEY_MAX_JOURNEYS = 12;
export type JourneyInput = {
  key?: string; name?: string; template?: string; cast?: Partial<JourneyCast>;
  /** Makes it a way in: the key of the stage of another journey it leads into; "" or null makes it a journey of its own. */
  leadsInto?: string | null;
};

type JourneyRow = typeof s.journeys.$inferSelect;
/** What a journey looks like in the journal. */
const journeyState = (j: JourneyRow) => ({ key: j.key, position: j.position, name: j.name, template: j.template, cast: j.cast, leadsInto: j.leadsInto });
type StageRow = typeof s.journeyStages.$inferSelect;
/** What a stage looks like in the journal: everything it says, nothing the database adds. */
const stageState = (r: StageRow) => ({ key: r.key, journey: r.journeyKey, position: r.position, name: r.name, scene: r.scene, confirmed: r.confirmedAt !== null, need: r.need, offer: r.offer, signal: r.signal, signalStrength: r.signalStrength, holdsBack: r.holdsBack, kpi: r.kpiKey, kpis: r.kpiKeys, evidence: r.evidence });

/** The company's customer journeys, in order. */
export async function journeysOf(workspaceId: string) {
  const db = await getDb();
  return db.select().from(s.journeys).where(eq(s.journeys.workspaceId, workspaceId)).orderBy(s.journeys.position, s.journeys.createdAt);
}

/** The stages of all journeys, or of one, each journey's in its order. */
export async function journeyList(workspaceId: string, journeyKey?: string) {
  const db = await getDb();
  return db.select().from(s.journeyStages).where(and(eq(s.journeyStages.workspaceId, workspaceId), journeyKey ? eq(s.journeyStages.journeyKey, journeyKey) : undefined)).orderBy(s.journeyStages.position, s.journeyStages.createdAt);
}

/** Puts one journey's stages into the given order, numbered from 0 without gaps. */
async function journeyOrder(workspaceId: string, journeyKey: string, keys: string[]) {
  const db = await getDb();
  for (const [i, key] of keys.entries()) await db.update(s.journeyStages).set({ position: i }).where(and(eq(s.journeyStages.workspaceId, workspaceId), eq(s.journeyStages.journeyKey, journeyKey), eq(s.journeyStages.key, key), sql`${s.journeyStages.position} <> ${i}`));
}

async function journeyGet(workspaceId: string, key: string) {
  const j = (await journeysOf(workspaceId)).find((r) => r.key === key);
  if (!j) throw new OpsError(`Journey "${key}" does not exist. Use journey_read to see the customer journeys.`);
  return j;
}

/** The journey meant when none is named: the first, made on the way when the company has none yet. */
async function journeyDefault(ctx: Ctx) {
  const [first] = await journeysOf(ctx.workspaceId);
  return first ?? journeySave(ctx, { name: msg(ctx).journeyDefaultName, template: "purchase" });
}

async function kpiByKey(workspaceId: string, key: string) {
  const db = await getDb();
  const [k] = await db.select().from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), eq(s.kpis.key, key)));
  return k ?? null;
}

/**
 * Sets a customer journey: a new one (by name) with whose story it is and the template its stages are suggested
 * from; an existing one (by key) takes only what is given, and its main character (`cast`) only the parts given.
 * Human and agent both set journeys; only the human takes one away (`journeyRemove`).
 */
export const journeySave = act(async function journeySave(ctx: Ctx, input: JourneyInput) {
  const db = await getDb();
  const list = await journeysOf(ctx.workspaceId);
  const key = (input.key?.trim() ? slug(input.key) : "") || slug(input.name ?? "");
  if (!key) throw new OpsError("Say whose story the journey tells, e.g. \"The customer\" or \"The restaurant\".");
  const was = list.find((j) => j.key === key);
  if (!was && input.key?.trim() && !input.name?.trim()) throw new OpsError(`Journey "${input.key}" does not exist. Use journey_read to see the customer journeys.`);
  if (!was && list.length >= JOURNEY_MAX_JOURNEYS) throw new OpsError(`A company tells at most ${JOURNEY_MAX_JOURNEYS} journeys: one per side it has, and a few ways in.`);
  const name = (input.name?.trim() || was?.name || "").slice(0, 80);
  const template = input.template ?? was?.template ?? "free";
  if (!JOURNEY_TEMPLATE_KEYS.includes(template)) throw new OpsError(`template is one of ${JOURNEY_TEMPLATE_KEYS.join(", ")}`);
  let cast = was?.cast ?? null;
  if (input.cast) {
    const next: JourneyCast = { who: cast?.who ?? "", look: cast?.look ?? "", world: cast?.world ?? "", ...(cast?.others ? { others: cast.others } : {}) };
    for (const k of ["who", "look", "world"] as const) if (input.cast[k] !== undefined) next[k] = input.cast[k]!.trim().slice(0, JOURNEY_TEXT.cast);
    if (input.cast.others !== undefined) next.others = input.cast.others.trim().slice(0, JOURNEY_TEXT.others);
    if (!next.who) throw new OpsError("Say who the main character is, e.g. \"Jonas, 34, makes his own coffee every morning\".");
    cast = next;
  }
  // A way in leads into a stage of a journey of its own; it is never the target of another way in.
  let leadsInto = was?.leadsInto ?? null;
  if (input.leadsInto !== undefined) {
    const target = input.leadsInto?.trim() || null;
    if (target) {
      const stage = (await journeyList(ctx.workspaceId)).find((st) => st.key === target);
      if (!stage) throw new OpsError(`Stage "${target}" does not exist. A way in leads into a stage of another journey; use journey_read to see them.`);
      if (stage.journeyKey === key) throw new OpsError("A way in leads into a stage of another journey, not into its own.");
      if (list.find((j) => j.key === stage.journeyKey)?.leadsInto) throw new OpsError(`"${stage.journeyKey}" is itself a way in; a way in leads into a journey of its own.`);
      if (was && (await journeyList(ctx.workspaceId, key)).some((st) => list.some((j) => j.leadsInto === st.key))) throw new OpsError(`Other ways in lead into "${was.name}"; it stays a journey of its own.`);
    }
    leadsInto = target;
  }
  const values = { name, template, cast, leadsInto };
  const [row] = await db
    .insert(s.journeys)
    .values({ ...values, workspaceId: ctx.workspaceId, key, position: was?.position ?? list.length })
    .onConflictDoUpdate({ target: [s.journeys.workspaceId, s.journeys.key], set: { ...values, updatedAt: clock() } })
    .returning();
  await journalWrite(ctx, "decision", msg(ctx).journeySaved(row.name), { ...journeyState(row), before: was ? journeyState(was) : null }, { type: "journey.saved", refs: [{ kind: "journey", key }] });
  return row;
});

/** Takes a journey away; only the human, and only once its stages are taken out. The journal keeps it. */
export const journeyRemove = act(async function journeyRemove(ctx: Ctx, key: string) {
  if (ctx.actor.startsWith("agent:")) throw new OpsError("Only the human takes a journey away.");
  const was = await journeyGet(ctx.workspaceId, key);
  if ((await journeyList(ctx.workspaceId, key)).length) throw new OpsError(`Take the stages of "${was.name}" out first.`);
  const db = await getDb();
  await db.delete(s.journeys).where(and(eq(s.journeys.workspaceId, ctx.workspaceId), eq(s.journeys.key, key)));
  await journalWrite(ctx, "decision", msg(ctx).journeyRemoved(was.name), { before: journeyState(was) }, { type: "journey.removed", refs: [{ kind: "journey", key }] });
});

/**
 * Sets a stage of a customer journey: a new one needs a name, goes into the journey named (the first when none is)
 * and to its end unless `position` says where; an existing one (by key) takes only the fields given, and `position`
 * moves it within its journey. A stage's key is unique across the company's journeys: a new stage named like one
 * of another journey gets a key of its own. Human and agent both set stages; taking one away is the human's
 * (`journeyStageRemovePropose`).
 */
export const journeyStageSave = act(async function journeyStageSave(ctx: Ctx, input: JourneyStageInput) {
  const db = await getDb();
  let key = (input.key?.trim() ? slug(input.key) : "") || slug(input.name ?? "");
  if (!key) throw new OpsError("The stage needs a name, e.g. \"Active search\".");
  const all = await journeyList(ctx.workspaceId);
  const named = input.journey?.trim() || undefined;
  if (named) await journeyGet(ctx.workspaceId, named);
  let was = all.find((r) => r.key === key);
  if (was && named && was.journeyKey !== named) {
    if (input.key?.trim()) throw new OpsError(`Stage "${key}" belongs to the journey "${was.journeyKey}"; a stage stays in its journey.`);
    // A new stage named like one of another journey: a key of its own.
    let n = 2;
    while (all.some((r) => r.key === `${key}_${n}`)) n++;
    key = `${key}_${n}`;
    was = undefined;
  }
  const journey = was ? was.journeyKey : (named ?? (await journeyDefault(ctx)).key);
  const list = all.filter((r) => r.journeyKey === journey);
  if (!was && list.length >= JOURNEY_MAX_STAGES) throw new OpsError(`A journey has at most ${JOURNEY_MAX_STAGES} stages. Put what happens within a stage into its scene, tell another side as a journey of its own, or remove a stage first.`);
  const pick = <T>(v: T | undefined, old: T | undefined, dflt: T) => (v !== undefined ? v : old !== undefined ? old : dflt);
  const text = (v: string | undefined, old: string | undefined) => pick(v?.trim(), old, "").slice(0, 1000);
  const name = pick(input.name?.trim(), was?.name, "").slice(0, 80);
  if (!name) throw new OpsError("The stage needs a name, e.g. \"Active search\".");
  const signalStrength = pick(input.signalStrength, was?.signalStrength as JourneyStageInput["signalStrength"], "")!;
  if (signalStrength && !JOURNEY_STRENGTH.includes(signalStrength)) throw new OpsError(`signalStrength is one of ${JOURNEY_STRENGTH.join(", ")}`);
  const evidence = pick(input.evidence, was?.evidence as JourneyStageInput["evidence"], "assumed")!;
  if (!JOURNEY_EVIDENCE.includes(evidence)) throw new OpsError(`evidence is one of ${JOURNEY_EVIDENCE.join(", ")}`);
  const kpiKey = input.kpi !== undefined ? (input.kpi?.trim() || null) : (was?.kpiKey ?? null);
  if (kpiKey && !(await kpiByKey(ctx.workspaceId, kpiKey))) throw new OpsError(`No KPI "${kpiKey}". Use kpi_overview to see the KPIs, kpi_add to take one from the library or kpi_define to make one.`);
  let watched = was?.kpiKeys ?? [];
  if (input.kpis !== undefined) {
    const wanted = [...new Set(input.kpis.map((k) => k.trim()).filter(Boolean))];
    if (wanted.length > JOURNEY_MAX_FIGURES) throw new OpsError(`A stage watches at most ${JOURNEY_MAX_FIGURES} further figures.`);
    const known = new Set((await kpiKeys(ctx.workspaceId)).map((k) => k.key));
    const unknown = wanted.filter((k) => !known.has(k));
    if (unknown.length) throw new OpsError(`No KPI "${unknown.join(", ")}". Use kpi_overview to see the KPIs, kpi_add to take one from the library or kpi_define to make one.`);
    watched = wanted;
  }
  // The transition's figure is not watched twice.
  watched = watched.filter((k) => k !== kpiKey);
  const scene: JourneyScene = { ...(was?.scene ?? {}) };
  for (const q of JOURNEY_SCENE) {
    const v = input.scene?.[q];
    if (v === undefined) continue;
    if (v.trim()) scene[q] = v.trim().slice(0, JOURNEY_TEXT.scene);
    else delete scene[q];
  }
  const values = { name, scene, signalStrength, evidence, kpiKey, kpiKeys: watched, need: text(input.need, was?.need), offer: text(input.offer, was?.offer), signal: text(input.signal, was?.signal), holdsBack: text(input.holdsBack, was?.holdsBack) };
  const orderBefore = list.map((r) => r.key);
  const rest = orderBefore.filter((k) => k !== key);
  const at = input.position !== undefined ? Math.max(0, Math.min(Math.trunc(input.position), rest.length)) : was ? was.position : rest.length;
  const order = [...rest.slice(0, at), key, ...rest.slice(at)];
  const [row] = await db
    .insert(s.journeyStages)
    .values({ ...values, workspaceId: ctx.workspaceId, journeyKey: journey, key, position: at })
    .onConflictDoUpdate({ target: [s.journeyStages.workspaceId, s.journeyStages.key], set: { ...values, updatedAt: clock() } })
    .returning();
  await journeyOrder(ctx.workspaceId, journey, order);
  const saved = { ...row, position: order.indexOf(key) };
  const moved = order.join() !== orderBefore.join() && was !== undefined;
  const kpis = [...new Set([saved.kpiKey, was?.kpiKey, ...saved.kpiKeys, ...(was?.kpiKeys ?? [])].filter((k): k is string => Boolean(k)))];
  await journalWrite(ctx, "decision", msg(ctx).journeyStageSaved(saved.name), { ...stageState(saved), before: was ? stageState(was) : null, order, ...(moved || !was ? { orderBefore } : {}) }, { type: "journey.stage_saved", refs: [{ kind: "stage", key }, { kind: "journey", key: journey }, ...kpis.map((k) => ({ kind: "kpi", key: k }))] });
  return saved;
});

/**
 * Puts a figure on a stage, from the stage itself: one the company has, or one of its collection's library, which is
 * added on the way. A stage without a figure for its transition gets it as that one; otherwise it is watched beside.
 */
export const journeyStageAddKpi = act(async function journeyStageAddKpi(ctx: Ctx, stageKey: string, kpiKey: string) {
  const stage = (await journeyList(ctx.workspaceId)).find((st) => st.key === stageKey);
  if (!stage) throw new OpsError(`Stage "${stageKey}" does not exist. Use journey_read to see the customer journey.`);
  if (!(await kpiByKey(ctx.workspaceId, kpiKey))) {
    if (!inPack(KPI_TEMPLATES, (await getWorkspace(ctx.workspaceId)).pack).some((k) => k.key === kpiKey)) throw new OpsError(`No KPI "${kpiKey}". Use kpi_overview to see the KPIs.`);
    await kpiAddTemplates(ctx, [kpiKey]);
  }
  if (stage.kpiKey === kpiKey || stage.kpiKeys.includes(kpiKey)) return stage;
  return stage.kpiKey ? journeyStageSave(ctx, { key: stageKey, kpis: [...stage.kpiKeys, kpiKey] }) : journeyStageSave(ctx, { key: stageKey, kpi: kpiKey });
});

/** What the growth coach settles on: a few figures at the stages that decide growth, and ideas to try there. */
export type JourneyFiguresInput = {
  figures: { stage: string; kpi?: string; name?: string; unit?: string; direction?: "up" | "down"; target?: number | null; now?: number | null; main?: boolean }[];
  ideas?: { stage: string; text: string }[];
};
/** At most this many figures at once: a business is steered by a few, not by one per stage. */
export const JOURNEY_FIGURES_MAX = 5;

/**
 * Sets the figures that tell whether the business grows, as worked out with the growth coach: each hangs on its
 * stage (the stage's own figure if it has none, else one more watched there), from the library or newly defined,
 * with a target and today's value where the founder gave them; the main one goes on the desk. The ideas become
 * tasks for the co-founder on their stage. Everything is checked before anything is written.
 */
export const journeyFigures = act(async function journeyFigures(ctx: Ctx, input: JourneyFiguresInput) {
  const figures = input.figures ?? [];
  if (!figures.length) throw new OpsError("Name the figures, each at its stage.");
  if (figures.length > JOURNEY_FIGURES_MAX) throw new OpsError(`At most ${JOURNEY_FIGURES_MAX} figures: choose the ones that decide growth.`);
  if (figures.filter((f) => f.main).length > 1) throw new OpsError("Only one figure is the main one.");
  const stages = await journeyList(ctx.workspaceId);
  const find = (ref: string) => stages.find((st) => st.key === ref) ?? stages.find((st) => st.name.trim().toLowerCase() === ref.trim().toLowerCase());
  const ws = await getWorkspace(ctx.workspaceId);
  const library = inPack(KPI_TEMPLATES, ws.pack);
  const plan = await Promise.all(figures.map(async (f) => {
    const stage = find(f.stage);
    if (!stage) throw new OpsError(`There is no stage "${f.stage}". Name a stage of the journey by its name or key.`);
    const known = f.kpi ? (await kpiByKey(ctx.workspaceId, f.kpi)) ?? library.find((k) => k.key === f.kpi) : undefined;
    if (f.kpi && !known) throw new OpsError(`No figure "${f.kpi}": leave kpi out and give a name to define a new one.`);
    if (!f.kpi && !f.name?.trim()) throw new OpsError(`The figure at "${stage.name}" needs a name, or the key of one that exists.`);
    return { f, stage };
  }));
  const ideas = (input.ideas ?? []).map((i) => {
    const stage = find(i.stage);
    if (!stage) throw new OpsError(`There is no stage "${i.stage}" for the idea "${i.text.slice(0, 60)}".`);
    if (!i.text?.trim()) throw new OpsError("An idea needs its words.");
    return { stage, text: i.text };
  });
  const taken = new Set((await db_kpiKeys(ctx.workspaceId)));
  const set: string[] = [];
  for (const { f, stage } of plan) {
    let key = f.kpi;
    if (!key) {
      const base = slug(f.name!) || "figure";
      key = base;
      for (let n = 2; taken.has(key); n++) key = `${base}_${n}`;
      taken.add(key);
      await kpiUpsert(ctx, { key, name: f.name!.trim(), unit: f.unit?.trim() || undefined, direction: f.direction ?? "up", ...(f.target !== undefined ? { target: f.target } : {}) });
    } else if (f.target !== undefined) {
      if (!(await kpiByKey(ctx.workspaceId, key))) await kpiAddTemplates(ctx, [key]);
      const k = (await kpiByKey(ctx.workspaceId, key))!;
      await kpiUpsert(ctx, { key, name: k.name, unit: k.unit ?? undefined, direction: k.direction as "up" | "down", target: f.target });
    }
    await journeyStageAddKpi(ctx, stage.key, key);
    if (typeof f.now === "number") await kpiRecord(ctx, key, f.now);
    if (f.main) await kpiSetDesk(ctx, key, true);
    set.push(key);
  }
  const tasks: string[] = [];
  for (const i of ideas) tasks.push((await journeyTask(ctx, i.stage.key, i.text)).id);
  await journalWrite(ctx, "decision", msg(ctx).journeyFigured(set.length, tasks.length), { figures: set, tasks }, { type: "journey.figured", refs: [...set.map((key) => ({ kind: "kpi", key })), ...plan.map(({ stage }) => ({ kind: "stage", key: stage.key }))] });
  return { figures: set, tasks: tasks.length };
});

async function db_kpiKeys(workspaceId: string) {
  const db = await getDb();
  return (await db.select({ key: s.kpis.key }).from(s.kpis).where(eq(s.kpis.workspaceId, workspaceId))).map((r) => r.key);
}

/**
 * A task for the co-founder about one stage of the customer journey, asked from the stage itself: what the human
 * wrote, with the stage named, so what the co-founder makes for it (a campaign, an experiment) carries its key.
 */
export const journeyTask = act(async function journeyTask(ctx: Ctx, stageKey: string, text: string) {
  const stage = (await journeyList(ctx.workspaceId)).find((st) => st.key === stageKey);
  if (!stage) throw new OpsError(`Stage "${stageKey}" does not exist. Use journey_read to see the customer journey.`);
  const [title, ...rest] = text.trim().split("\n");
  if (!title?.trim()) throw new OpsError("Say what your co-founder should do for this stage.");
  const body = [rest.join("\n").trim(), msg(ctx).journeyTaskAbout(stage.name, stage.key)].filter(Boolean).join("\n\n");
  return itemCreate(ctx, { direction: "to_agent", kind: "task", title: title.trim().slice(0, 200), body, refs: [{ kind: "stage", key: stage.key }] });
});

/** Asks the co-founder to look at one scene and say what would make it clearer, as a task about the stage. */
export const journeyFeedback = act(async function journeyFeedback(ctx: Ctx, stageKey: string) {
  const stage = (await journeyList(ctx.workspaceId)).find((st) => st.key === stageKey);
  if (!stage) throw new OpsError(`Stage "${stageKey}" does not exist. Use journey_read to see the customer journey.`);
  return journeyTask(ctx, stageKey, msg(ctx).journeyFeedback(stage.name));
});

/**
 * A note on one thing in the office, for the co-founder (rule 39): the human says what is wrong with an object, a
 * document or a contact instead of changing it by hand, and it becomes a task that names that thing by its key, so the
 * AI finds it, changes it through its own tools and the task's trace shows both.
 */
export type NoteAbout = { kind: "record"; contract: string; key: string } | { kind: "document"; id: string } | { kind: "contact"; key: string };
export const noteOn = act(async function noteOn(ctx: Ctx, about: NoteAbout, text: string) {
  const [title, ...rest] = text.trim().split("\n");
  if (!title?.trim()) throw new OpsError("Say what is wrong or what your co-founder should change.");
  let refs: Ref[];
  let where: string;
  let place: TaskPlace | undefined;
  if (about.kind === "record") {
    if (!(await recordGet(ctx.workspaceId, about.contract, about.key))) throw new OpsError(`No ${about.contract} "${about.key}". Use record_query to look it up.`);
    refs = [{ kind: about.contract, key: about.key }];
    where = msg(ctx).noteAboutRecord(about.contract, about.key);
  } else if (about.kind === "document") {
    const d = await documentGet(ctx.workspaceId, about.id);
    refs = [{ kind: "document", key: d.id }];
    where = msg(ctx).noteAboutDocument(d.title, d.id);
  } else {
    const key = await contactResolve(ctx.workspaceId, about.key);
    if (!key) throw new OpsError(`No contact "${about.key}". Use contact_find to look someone up.`);
    refs = [{ kind: "contact", key }];
    place = { contactKey: key };
    where = msg(ctx).noteAboutContact(key);
  }
  const body = [rest.join("\n").trim(), where].filter(Boolean).join("\n\n");
  return itemCreate(ctx, { direction: "to_agent", kind: "task", title: title.trim().slice(0, 200), body, refs, place });
});

/** Takes a stage out of its journey. Objects that carry its key keep it; the journal keeps the stage. */
export const journeyStageRemove = act(async function journeyStageRemove(ctx: Ctx, key: string) {
  const db = await getDb();
  const into = (await journeysOf(ctx.workspaceId)).filter((j) => j.leadsInto === key);
  if (into.length) throw new OpsError(`The way in "${into[0].name}" leads into this stage; let it lead into another stage first.`);
  const [row] = await db.delete(s.journeyStages).where(and(eq(s.journeyStages.workspaceId, ctx.workspaceId), eq(s.journeyStages.key, key))).returning();
  if (!row) throw new OpsError(`Stage "${key}" does not exist. Use journey_read to see the customer journey.`);
  const order = (await journeyList(ctx.workspaceId, row.journeyKey)).map((r) => r.key);
  await journeyOrder(ctx.workspaceId, row.journeyKey, order);
  await journalWrite(ctx, "decision", msg(ctx).journeyStageRemoved(row.name), { before: stageState(row), order }, { type: "journey.stage_removed", refs: [{ kind: "stage", key }, { kind: "journey", key: row.journeyKey }, ...(row.kpiKey ? [{ kind: "kpi", key: row.kpiKey }] : [])] });
});

/**
 * Makes the beginning of a main journey a way in: the stages before `stageKey` move, with their keys, scenes,
 * pictures and what hangs on them, into a new way in named `name`, which leads into that stage, so the main
 * journey begins where the ways in meet. With `gather`, the other ways in of that journey lead there too. The
 * only way a stage changes its journey, and only the human's: its key stays unique across all journeys, so every
 * `stage` ref keeps meaning the same moment. Journalled with both orders before and after; a story that was
 * told stays told.
 */
export const journeySplit = act(async function journeySplit(ctx: Ctx, stageKey: string, input: { name: string; cast?: Partial<JourneyCast>; gather?: boolean }) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human changes which journey a stage belongs to.");
  const db = await getDb();
  const at = (await journeyList(ctx.workspaceId)).find((st) => st.key === stageKey);
  if (!at) throw new OpsError(`Stage "${stageKey}" does not exist. Use journey_read to see the customer journey.`);
  const main = await journeyGet(ctx.workspaceId, at.journeyKey);
  if (main.leadsInto) throw new OpsError("A way in is not split again; its stages lead into the main journey as they are.");
  const before = (await journeyList(ctx.workspaceId, main.key)).sort((a, b) => a.position - b.position);
  const moving = before.slice(0, before.findIndex((st) => st.key === stageKey));
  if (moving.length < JOURNEY_BUILD.entryMinStages) throw new OpsError(`A way in is told in at least ${JOURNEY_BUILD.entryMinStages} stages: choose a later stage as the one where the ways in meet.`);
  if (!input.name?.trim()) throw new OpsError("Name the way in after the reason people come that way, e.g. \"The seasoned camper\".");
  const told = (await journeyBuild(ctx.workspaceId, main.key)).step === "done";
  const door = await journeySave(ctx, { name: input.name.trim(), template: "entry", cast: input.cast?.who?.trim() ? input.cast : (main.cast ?? undefined), leadsInto: stageKey });
  for (const [i, st] of moving.entries()) await db.update(s.journeyStages).set({ journeyKey: door.key, position: i, updatedAt: clock() }).where(and(eq(s.journeyStages.workspaceId, ctx.workspaceId), eq(s.journeyStages.key, st.key)));
  const rest = before.filter((st) => !moving.includes(st));
  await journeyOrder(ctx.workspaceId, main.key, rest.map((st) => st.key));
  // Ways in that led into a stage now moved, and with `gather` every other one, lead where the ways in meet.
  const others = (await journeysOf(ctx.workspaceId)).filter((j) => j.leadsInto && j.key !== door.key && before.some((st) => st.key === j.leadsInto));
  const regather = others.filter((j) => moving.some((st) => st.key === j.leadsInto) || (input.gather && j.leadsInto !== stageKey));
  for (const j of regather) await journeySave(ctx, { key: j.key, leadsInto: stageKey });
  const moved = moving.map((st) => st.key);
  await journalWrite(ctx, "decision", msg(ctx).journeySplit(main.name, door.name, moved.length, at.name), { journey: main.key, door: door.key, at: stageKey, moved, orderBefore: before.map((st) => st.key), order: rest.map((st) => st.key), regathered: regather.map((j) => j.key) }, { type: "journey.split", refs: [{ kind: "journey", key: main.key }, { kind: "journey", key: door.key }, ...moved.map((key) => ({ kind: "stage", key }))] });
  // What was told stays told: both stories are looked over as they now stand.
  for (const key of [door.key, main.key]) {
    const list = await journeyList(ctx.workspaceId, key);
    const j = await journeyGet(ctx.workspaceId, key);
    if (list.length && list.every((st) => st.confirmedAt) && (told || key === door.key)) await journeyReview(ctx, key, list.length >= minStagesOf(j));
  }
  return { journey: main.key, door: door.key, moved, regathered: regather.map((j) => j.key) };
});

/**
 * Describes the main character of one journey's pictures once, so every scene shows the same person: who they
 * are, how they look, the world they live and work in. The first journey when none is named (made on the way).
 */
export const journeyCastSave = act(async function journeyCastSave(ctx: Ctx, input: Partial<JourneyCast> & { journey?: string }) {
  const j = input.journey?.trim() ? await journeyGet(ctx.workspaceId, input.journey.trim()) : await journeyDefault(ctx);
  return (await journeySave(ctx, { key: j.key, cast: { who: input.who, look: input.look, world: input.world, others: input.others } })).cast!;
});

/**
 * The prompt for the picture of one stage, for any image AI: the same style and the same main character for
 * every stage of its journey, word for word, and this stage's scene, so the pictures of a journey look like one
 * set. It reads; `missing` says which parts of the scene are still empty, for the human or agent to fill first.
 */
export async function journeyScenePrompt(ctx: Ctx, key: string) {
  const st = (await journeyList(ctx.workspaceId)).find((r) => r.key === key);
  if (!st) throw new OpsError(`Stage "${key}" does not exist. Use journey_read to see the customer journey.`);
  const [stages, j] = await Promise.all([journeyList(ctx.workspaceId, st.journeyKey), journeyGet(ctx.workspaceId, st.journeyKey)]);
  const i = stages.findIndex((r) => r.key === key);
  const missing = [...JOURNEY_SCENE.filter((q) => !st.scene[q]?.trim()), ...(j.cast?.who ? [] : ["cast" as const])];
  const prompt = msg(ctx).journeyPrompt({ n: i + 1, total: stages.length, name: st.name, scene: st.scene, cast: j.cast ?? null, before: stages[i - 1]?.name ?? null, after: stages[i + 1]?.name ?? null });
  return { key, journey: j.key, name: st.name, prompt, missing };
}

/**
 * Draws the picture of one stage with the image service and hangs it on the stage, for credits. Not an action:
 * it waits on the outside world. In order: the checks and whether the credits are there; the call (the prompt
 * writes the main character the same for every stage, which keeps the pictures one set); then one action that
 * stores the picture (`fileStore`), books the credits and journals the prompt in full (`journey.picture_made`).
 * Nothing is booked when the service draws nothing. `draw` is the service; tests hand in their own.
 */
export async function journeyPicture(ctx: Ctx, key: string, draw: Draw = drawPicture()) {
  await noWayOut(ctx, "drawing pictures");
  const { prompt, journey, name } = await journeyScenePrompt(ctx, key);
  const usage = await planUsage(ctx.workspaceId);
  if (usage.credits.left < CREDITS.uses.journey_picture) {
    await act(() => planNotice(ctx, "credits", usage.month, msg(ctx).creditsEmpty(usage.plan === "start")))();
    throw new OpsError(msg(ctx).journeyPictureNoCredits(CREDITS.uses.journey_picture));
  }
  let drawn: Drawn;
  try {
    drawn = await draw(prompt);
  } catch (e) {
    if (e instanceof ImageError || e instanceof PublicFetchError) throw new OpsError(e.message);
    throw e;
  }
  const file = await fileStore(ctx, { name: `${slug(name) || key}.webp`, mime: drawn.mime, bytes: drawn.bytes, origin: "agent", refs: [{ kind: "stage", key }] });
  await act(async () => {
    await creditSpend(ctx, "journey_picture");
    await journalWrite(ctx, "action", msg(ctx).journeyPictureMade(name), { stage: key, journey, fileId: file.id, model: drawn.model, prompt, credits: CREDITS.uses.journey_picture }, { type: "journey.picture_made", refs: [{ kind: "stage", key }, { kind: "journey", key: journey }, { kind: "file", key: file.id }] });
  })();
  return file;
}

/** How many pictures are drawn at once when a whole journey is drawn: quicker than one by one, kind to the service. */
export const JOURNEY_DRAW_AT_ONCE = 3;
/** The journeys being drawn right now in this server, by workspace and journey, with how many are done. */
const drawing = new Map<string, { total: number; done: number; failed: string | null }>();
export const journeyDrawing = (workspaceId: string, journey: string) => drawing.get(`${workspaceId}:${journey}`) ?? null;

/**
 * Draws the pictures of every stage of a journey that has none, for credits, in the background: the credits for
 * all of them are asked first, then the pictures are drawn a few at a time, each through `journeyPicture` (which
 * books its own credits and journals its prompt). Not an action, and it does not wait: it says how many it
 * started, and `journeyDrawing` says how far it is. `done` is for whoever wants to wait (tests).
 */
export async function journeyPicturesAll(ctx: Ctx, journeyKey: string | undefined, draw: Draw = drawPicture()) {
  await noWayOut(ctx, "drawing pictures");
  const view = await journeyView(ctx.workspaceId);
  const j = (journeyKey ? view.journeys.find((r) => r.key === journeyKey) : view.journeys[0]);
  if (!j) throw new OpsError("There is no customer journey yet.");
  const id = `${ctx.workspaceId}:${j.key}`;
  if (drawing.get(id) && drawing.get(id)!.done < drawing.get(id)!.total && !drawing.get(id)!.failed) throw new OpsError(msg(ctx).journeyDrawingAlready);
  const todo = j.stages.filter((st) => !st.picture && sceneReady(st.scene)).map((st) => st.key);
  if (!todo.length) return { started: 0, done: Promise.resolve() };
  const cost = todo.length * CREDITS.uses.journey_picture;
  const usage = await planUsage(ctx.workspaceId);
  if (usage.credits.left < cost) throw new OpsError(msg(ctx).journeyPicturesNoCredits(todo.length, cost, usage.credits.left));
  const state = { total: todo.length, done: 0, failed: null as string | null };
  drawing.set(id, state);
  const queue = [...todo];
  const worker = async () => {
    for (let key = queue.shift(); key && !state.failed; key = queue.shift()) {
      try {
        await journeyPicture(ctx, key, draw);
        state.done++;
      } catch (e) {
        state.failed = e instanceof Error ? e.message : String(e);
      }
    }
  };
  const done = Promise.all(Array.from({ length: Math.min(JOURNEY_DRAW_AT_ONCE, todo.length) }, worker)).then(() => undefined);
  return { started: todo.length, done };
}

/**
 * The human looked at a stage's scene (and its picture, if there is one) and says it fits: the story goes on with
 * the next stage, or, with `end`, is told to its end in the same step. Only the human says so; whoever wrote the
 * scene.
 */
export const journeyConfirm = act(async function journeyConfirm(ctx: Ctx, key: string, opts: { end?: boolean } = {}) {
  if (ctx.actor.startsWith("agent:")) throw new OpsError("Only the human says a scene fits. Ask them to look at it on the Customer journey page.");
  const db = await getDb();
  const was = (await journeyList(ctx.workspaceId)).find((st) => st.key === key);
  if (!was) throw new OpsError(`Stage "${key}" does not exist. Use journey_read to see the customer journey.`);
  if (!sceneReady(was.scene)) throw new OpsError("Tell the scene first: where the customer is, what they are doing and what they say or think.");
  if (was.confirmedAt) {
    if (opts.end) await journeyReview(ctx, was.journeyKey, true);
    return was;
  }
  const [row] = await db.update(s.journeyStages).set({ confirmedAt: clock() }).where(and(eq(s.journeyStages.workspaceId, ctx.workspaceId), eq(s.journeyStages.key, key))).returning();
  await journalWrite(ctx, "decision", msg(ctx).journeyConfirmed(row.name), { ...stageState(row), before: stageState(was) }, { type: "journey.stage_confirmed", refs: [{ kind: "stage", key }, { kind: "journey", key: row.journeyKey }] });
  // The last scene that fits may end the story in the same click: the last look over it is that click.
  if (opts.end) await journeyReview(ctx, row.journeyKey, true);
  return row;
});

/**
 * The human looked at one journey's whole story: the order, a moment missing in between, whether every stage is
 * still true. `complete` says the story is told to its end. Journalled with the stages as they were, so the next
 * look is due after `JOURNEY_BUILD.reviewEvery` further stages and a story counts as told until a stage is added.
 */
export const journeyReview = act(async function journeyReview(ctx: Ctx, journeyKey: string | undefined, complete: boolean) {
  if (ctx.actor.startsWith("agent:")) throw new OpsError("Only the human looks over the whole story. Ask them to on the Customer journey page.");
  const j = journeyKey ? await journeyGet(ctx.workspaceId, journeyKey) : (await journeysOf(ctx.workspaceId))[0];
  if (!j) throw new OpsError("There is no customer journey yet.");
  const stages = await journeyList(ctx.workspaceId, j.key);
  const open = stages.filter((st) => !st.confirmedAt);
  if (open.length) throw new OpsError(`Look at "${open[0].name}" first and say whether it fits.`);
  if (complete && stages.length < minStagesOf(j)) throw new OpsError(j.leadsInto ? `A way in is told in at least ${JOURNEY_BUILD.entryMinStages} stages, up to where they meet you.` : `A customer journey is told in at least ${JOURNEY_BUILD.minStages} stages, from the first thought to the first result.`);
  const keys = stages.map((st) => st.key);
  await journalWrite(ctx, "decision", msg(ctx).journeyReviewed(j.name, stages.length, complete), { journey: j.key, stages: keys, confirmed: stages.length, complete }, { type: "journey.reviewed", refs: [{ kind: "journey", key: j.key }, ...keys.map((key) => ({ kind: "stage", key }))] });
  return { journey: j.key, stages: keys.length, complete };
});

/**
 * Where building one journey's story stands (the first journey when none is named), read off what is there (never
 * a stored tick), as the one next thing to do: describe the main character; tell the scene of the stage that
 * waits; look at it (picture, prompt) and say it fits; look over the whole story after every few stages; tell the
 * next stage; or nothing, the story is told. `typical` is what the journey's template suggests for the next stage.
 */
export async function journeyBuild(workspaceId: string, journeyKey?: string) {
  const journeys = await journeysOf(workspaceId);
  const j = (journeyKey ? journeys.find((r) => r.key === journeyKey) : undefined) ?? journeys[0];
  const [stages, [last]] = j ? await Promise.all([journeyList(workspaceId, j.key), journalQuery(workspaceId, { type: "journey.reviewed", refs: [{ kind: "journey", key: j.key }], limit: 1 })]) : [[], []];
  const reviewed = last?.details as { stages?: string[]; confirmed?: number; complete?: boolean } | undefined;
  const confirmed = stages.filter((st) => st.confirmedAt).length;
  const base = { journey: j?.key ?? null, stages: stages.length, confirmed, reviewEvery: JOURNEY_BUILD.reviewEvery, minStages: minStagesOf(j) };
  const typical = (place: number) => (j ? journeyTemplate(j.template).stages[place - 1] ?? null : null);
  if (!j?.cast?.who?.trim()) return { ...base, step: "cast" as const, stage: null, typical: null };
  const waiting = stages.find((st) => !st.confirmedAt);
  if (waiting) return { ...base, step: sceneReady(waiting.scene) ? ("look" as const) : ("scene" as const), stage: waiting.key, typical: typical(stages.indexOf(waiting) + 1) };
  if (confirmed > 0 && confirmed - (reviewed?.confirmed ?? 0) >= JOURNEY_BUILD.reviewEvery) return { ...base, step: "review" as const, stage: null, typical: null };
  const told = reviewed?.complete === true && reviewed.stages?.join() === stages.map((st) => st.key).join();
  return { ...base, step: told ? ("done" as const) : ("next" as const), stage: null, typical: told ? null : typical(stages.length + 1), canFinish: confirmed >= minStagesOf(j) };
}

/**
 * The human's way to begin the customer journey with the co-founder: a task on the desk that names the skill
 * which works it out (map_journey), so the co-founder starts with one real customer's story.
 */
export const journeyStart = act(async function journeyStart(ctx: Ctx, story?: string) {
  // Told once, in the founder's own words: the co-founder takes it apart into the main journey and the ways in.
  const told = story?.trim().slice(0, JOURNEY_TEXT.story);
  if (told) {
    const m = msg(ctx).journeyStory;
    return itemCreate(ctx, { direction: "to_agent", kind: "task", title: m.title, body: m.body(told), refs: [{ kind: "skill", key: "map_journey" }] });
  }
  const m = msg(ctx).journeyStart;
  return itemCreate(ctx, { direction: "to_agent", kind: "task", title: m.title, body: m.body, refs: [{ kind: "skill", key: "map_journey" }] });
});

/** A whole customer journey in one go: the main journey's stages and its ways in, each leading into one of them. */
export type JourneyOutline = {
  /** The main journey to fill (`journeys.key`); the first main journey, or a new one, when none is named. */
  journey?: string;
  name?: string;
  cast?: Partial<JourneyCast>;
  /** The main journey's stages, in order; left out to add ways in to a journey already told. */
  stages?: Omit<JourneyStageInput, "key" | "journey" | "position" | "kpi" | "kpis">[];
  /** Ways in: `leadsInto` is the place (from 1) or the name of the main journey's stage they lead into. */
  doors?: { name: string; cast?: Partial<JourneyCast>; leadsInto: number | string; stages: Omit<JourneyStageInput, "key" | "journey" | "position" | "kpi" | "kpis">[] }[];
};

/**
 * Lays out a whole customer journey at once, as worked out in a conversation (the advisor's journey coach, or the
 * co-founder's map_journey): the main journey's stages in order and its ways in. Only into a main journey that has
 * no stage yet, so nothing told is overwritten; a journey already told is changed stage by stage. A stage is
 * written as an assumption about real customers (`evidence`) either way. Whether its scene fits the human says in
 * the workshop, except when the outline is the journey coach's and the human ran it: their click on the summary
 * they agreed to is that yes (`journeySettle`). A main character already written stays unless
 * one is given.
 */
export const journeyOutline = act(async function journeyOutline(ctx: Ctx, o: JourneyOutline) {
  const given = o.stages ?? [];
  if (given.length > 15) throw new OpsError("At most 15 stages: a customer journey is a story of moments, not a process.");
  if ((o.doors?.length ?? 0) > JOURNEY_MAX_JOURNEYS - 1) throw new OpsError(`At most ${JOURNEY_MAX_JOURNEYS - 1} ways in.`);
  const journeys = await journeysOf(ctx.workspaceId);
  const target = o.journey ? journeys.find((j) => j.key === o.journey) : journeys.find((j) => !j.leadsInto);
  if (o.journey && !target) throw new OpsError(`Journey ${o.journey} not found.`);
  if (target?.leadsInto) throw new OpsError("An outline fills a main journey, not a way in.");
  // A journey already told takes only ways in, leading into its stages; one not told yet takes the whole outline.
  const already = target ? (await journeyList(ctx.workspaceId, target.key)).sort((x, y) => x.position - y.position) : [];
  if (already.length && given.length) throw new OpsError(msg(ctx).journeyOutlineTold(target!.name));
  if (!already.length && !given.length) throw new OpsError("An outline names the stages of the main journey, in order.");
  if (already.length && !o.doors?.length) throw new OpsError("This journey is told: send the ways in to add, without stages.");
  const names = (already.length ? already : given).map((st) => st.name?.trim().toLowerCase() ?? "");
  // Everything is checked before anything is written: a refusal keeps what came before it, and half an outline is no story.
  const places = (o.doors ?? []).map((d) => {
    const at = typeof d.leadsInto === "number" ? d.leadsInto - 1 : names.indexOf(String(d.leadsInto).trim().toLowerCase());
    if (!(at >= 0 && at < names.length)) throw new OpsError(`The way in "${d.name}" leads into a stage that is not in the journey: ${d.leadsInto}. Name its place (from 1) or its name.`);
    if ((d.stages?.length ?? 0) < JOURNEY_BUILD.entryMinStages) throw new OpsError(`The way in "${d.name}" is told in at least ${JOURNEY_BUILD.entryMinStages} stages, up to where they meet you.`);
    return at;
  });
  if (given.some((st) => !st.name?.trim())) throw new OpsError("Every stage needs a name.");
  // A stage is a moment one can draw: without what they do and what they say there is no picture and no story.
  const bare = [...given.map((st) => ({ st, of: "the main journey" })), ...(o.doors ?? []).flatMap((d) => (d.stages ?? []).map((st) => ({ st, of: `the way in "${d.name}"` })))]
    .filter(({ st }) => !st.scene?.doing?.trim() || !st.scene?.says?.trim());
  if (bare.length) throw new OpsError(`Every stage is a scene: fill at least what they are doing and what they say or think. Missing in ${bare.map(({ st, of }) => `"${st.name}" (${of})`).join(", ")}.`);
  // A way in is another person's story, so its pictures need a main character of its own.
  const nobody = (o.doors ?? []).filter((d) => !d.cast?.who?.trim());
  if (nobody.length) throw new OpsError(`A way in has a main character of its own (cast.who, look, world): missing for ${nobody.map((d) => `"${d.name}"`).join(", ")}.`);
  const cast = (c?: Partial<JourneyCast>) => (c && (c.who || c.look || c.world || c.others) ? { cast: c } : {});
  const main = await journeySave(ctx, target ? { key: target.key, ...(o.name ? { name: o.name } : {}), ...cast(o.cast) } : { name: o.name || msg(ctx).journeyDefaultName, template: "purchase", ...cast(o.cast) });
  const tell = (st: NonNullable<JourneyOutline["stages"]>[number], journey: string) => journeyStageSave(ctx, { ...st, journey, evidence: st.evidence ?? "assumed" });
  for (const st of given) await tell(st, main.key);
  const told = (await journeyList(ctx.workspaceId, main.key)).sort((x, y) => x.position - y.position);
  const doors: string[] = [];
  for (const [i, d] of (o.doors ?? []).entries()) {
    const door = await journeySave(ctx, { name: d.name, template: "entry", ...cast(d.cast), leadsInto: told[places[i]].key });
    for (const st of d.stages) await tell(st, door.key);
    doors.push(door.key);
  }
  const refs: Ref[] = [{ kind: "journey", key: main.key }, ...doors.map((key) => ({ kind: "journey", key }))];
  await journalWrite(ctx, "decision", msg(ctx).journeyOutlined(main.name, told.length, doors.length), { journey: main.key, stages: given.length ? told.map((st) => st.key) : [], doors }, { type: "journey.outlined", refs });
  // Worked out with the journey coach and run by the founder's own click on its summary: that click is their yes to
  // every scene in it, so the story stands as told and the workshop does not ask scene by scene again.
  if (ranFromCoach(ctx)) await journeySettle(ctx, [...(given.length ? [main.key] : []), ...doors]);
  return { journey: main.key, stages: told.length, doors: doors.length, doorKeys: doors };
});

/** A change the advisor made with the human's click on it (`advisorExecute` sets `because` to the conversation). */
const ranFromCoach = (ctx: Ctx) => ctx.actor === ADVISOR.actor && ctx.because?.kind === "advisor";

/**
 * The journeys an outline wrote, taken as the human's yes: each scene that is told counts as fitting
 * (`journeyConfirm`) and a journey long enough is told to its end (`journeyReview`), as if the founder had clicked
 * through the workshop. Journalled like those clicks, with the conversation as their cause.
 */
async function journeySettle(ctx: Ctx, journeyKeys: string[]) {
  const settled: string[] = [];
  for (const key of journeyKeys) {
    const j = await journeyGet(ctx.workspaceId, key);
    if (!j) continue;
    const stages = (await journeyList(ctx.workspaceId, key)).sort((a, b) => a.position - b.position);
    for (const st of stages) if (!st.confirmedAt && sceneReady(st.scene)) await journeyConfirm(ctx, st.key);
    const open = (await journeyList(ctx.workspaceId, key)).some((st) => !st.confirmedAt);
    if (!open && stages.length) {
      await journeyReview(ctx, key, stages.length >= minStagesOf(j));
      settled.push(key);
    }
  }
  return settled;
}

/**
 * Once, for outlines the journey coach wrote before its click counted as the founder's yes: the journeys of every
 * `journey.outlined` entry the advisor wrote with the founder's click are settled now, as `journeyOutline` settles
 * them today, with that conversation as the cause. Nothing else is touched, and what is settled already stays.
 */
export const journeyCoachSettle = act(async function journeyCoachSettle(ctx: Ctx) {
  const ws = await getWorkspace(ctx.workspaceId);
  const outlined = await journalQuery(ctx.workspaceId, { type: "journey.outlined", limit: 50 });
  const settled: string[] = [];
  for (const e of outlined) {
    const d = e.details as { journey?: string; stages?: string[]; doors?: string[]; because?: string } | null;
    if (e.actor !== ADVISOR.actor || !d?.because?.startsWith("advisor:")) continue;
    const by: Ctx = { workspaceId: ctx.workspaceId, actor: ADVISOR.actor, locale: ws?.locale ?? ctx.locale, because: { kind: "advisor", key: d.because.slice("advisor:".length) } };
    const keys = [...(d.stages?.length && d.journey ? [d.journey] : []), ...(d.doors ?? [])];
    const open = [];
    for (const key of keys) if ((await journeyList(ctx.workspaceId, key)).some((st) => !st.confirmedAt)) open.push(key);
    if (open.length) settled.push(...(await journeySettle(by, open)));
  }
  return { settled };
});

/** The workspaces with a scene nobody said fits yet: where `journeyCoachSettle` may have something to do. */
export async function journeyUnsettledWorkspaces() {
  const db = await getDb();
  const rows = await db.selectDistinct({ id: s.journeyStages.workspaceId }).from(s.journeyStages).where(isNull(s.journeyStages.confirmedAt)).limit(1000);
  return rows.map((r) => r.id);
}

/**
 * The human's third way to begin: take a finished example as the starting point. Its stages and ways in become the
 * company's own, as assumptions to be told anew, and without the example's pictures, which show another company's
 * customer. Only while nothing is told yet, so nothing of the company's own is overwritten. A main character the
 * first day already wrote stays; otherwise the example's comes with it.
 */
export const journeyAdopt = act(async function journeyAdopt(ctx: Ctx, exampleKey: string) {
  const ex = JOURNEY_EXAMPLES.find((e) => e.key === exampleKey);
  if (!ex) throw new OpsError(`Unknown example: ${exampleKey}`);
  if ((await journeyList(ctx.workspaceId)).length) throw new OpsError(msg(ctx).journeyAdoptTold);
  const say = (v: Record<Locale, string>) => v[ctx.locale ?? "en"];
  const castOf = (c: JourneyExample["cast"]) => ({ who: say(c.who), look: say(c.look), world: say(c.world) });
  const stage = (st: ExampleStage) => ({ name: say(st.name), scene: Object.fromEntries(Object.entries(st.scene).map(([k, v]) => [k, say(v)])), need: st.need && say(st.need), offer: st.offer && say(st.offer), signal: st.signal && say(st.signal), signalStrength: st.strength, holdsBack: st.holdsBack && say(st.holdsBack), evidence: "assumed" as const });
  const begun = (await journeysOf(ctx.workspaceId)).find((j) => !j.leadsInto);
  const done = await journeyOutline(ctx, {
    ...(begun ? { journey: begun.key } : {}),
    ...(begun?.cast?.who ? {} : { cast: castOf(ex.cast) }),
    stages: ex.stages.map(stage),
    doors: (ex.doors ?? []).map((d) => ({ name: say(d.name), cast: castOf(d.cast), leadsInto: d.leadsInto + 1, stages: d.stages.map(stage) })),
  });
  await journalWrite(ctx, "decision", msg(ctx).journeyAdopted(say(ex.company), done.stages, done.doors), { example: ex.key, journey: done.journey, doors: done.doorKeys }, { type: "journey.adopted", refs: [{ kind: "journey", key: done.journey }, ...done.doorKeys.map((key) => ({ kind: "journey", key }))] });
  return { journey: done.journey, stages: done.stages, doors: done.doors };
});

/** The task that asks the co-founder to work out the customer journey, while it is open: since when it waits. */
export async function journeyStartOpen(workspaceId: string) {
  const db = await getDb();
  const asked = await journalQuery(workspaceId, { type: "inbox.task.created", refs: [{ kind: "skill", key: "map_journey" }], limit: 5 });
  const ids = asked.map((e) => (e.details as { itemId?: string } | null)?.itemId).filter((id): id is string => Boolean(id));
  if (!ids.length) return null;
  const [open] = await db.select({ id: s.items.id, createdAt: s.items.createdAt }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), inArray(s.items.id, ids), eq(s.items.status, "open"))).orderBy(desc(s.items.createdAt)).limit(1);
  return open ? { id: open.id, since: open.createdAt } : null;
}

/** How many objects carry a step's key now, per contract. */
async function stageObjects(workspaceId: string, keys: string[]) {
  if (!keys.length) return new Map<string, { contract: string; count: number }[]>();
  const db = await getDb();
  const rows = await db.select({ key: s.recordRefs.key, contract: s.recordRefs.contract, n: count() }).from(s.recordRefs)
    .where(and(eq(s.recordRefs.workspaceId, workspaceId), eq(s.recordRefs.kind, "stage"), inArray(s.recordRefs.key, keys))).groupBy(s.recordRefs.key, s.recordRefs.contract);
  return new Map([...Map.groupBy(rows, (r) => r.key)].map(([k, of]) => [k, of.map((r) => ({ contract: r.contract, count: Number(r.n) }))]));
}

/** The objects that carry a stage's key now (campaigns, experiments, anything), newest first, a few per stage. */
async function stageItems(workspaceId: string, keys: string[]) {
  if (!keys.length) return new Map<string, { contract: string; key: string; title: string; status: string | null }[]>();
  const db = await getDb();
  const rows = await db.select({ stage: s.recordRefs.key, contract: s.records.contract, key: s.records.key, data: s.records.data }).from(s.recordRefs)
    .innerJoin(s.records, and(eq(s.records.workspaceId, s.recordRefs.workspaceId), eq(s.records.contract, s.recordRefs.contract), eq(s.records.key, s.recordRefs.recordKey)))
    .where(and(eq(s.recordRefs.workspaceId, workspaceId), eq(s.recordRefs.kind, "stage"), inArray(s.recordRefs.key, keys))).orderBy(desc(s.records.updatedAt)).limit(300);
  const title = (d: Record<string, unknown>, key: string) => String(d.subject ?? d.idea ?? d.title ?? d.name ?? key).slice(0, 160);
  return new Map([...Map.groupBy(rows, (r) => r.stage)].map(([k, of]) => [k, of.slice(0, 12).map((r) => {
    const d = (r.data ?? {}) as Record<string, unknown>;
    return { contract: r.contract, key: r.key, title: title(d, r.key), status: typeof d.status === "string" ? d.status : null };
  })]));
}

/** The open projects that work on a stage of the customer journey. */
async function stageProjects(workspaceId: string) {
  const db = await getDb();
  return db.select({ id: s.projects.id, title: s.projects.title, stage: s.projects.stage, due: s.projects.due }).from(s.projects)
    .where(and(eq(s.projects.workspaceId, workspaceId), eq(s.projects.status, "open"), sql`${s.projects.stage} is not null`)).orderBy(s.projects.due).limit(500);
}

/** The co-founder's way to take a step out of the customer journey: the human decides (`itemResolve`). */
export const journeyStageRemovePropose = act(async function journeyStageRemovePropose(ctx: Ctx, key: string, reason: string) {
  const db = await getDb();
  const row = (await journeyList(ctx.workspaceId)).find((r) => r.key === key);
  if (!row) throw new OpsError(`Step "${key}" does not exist. Use journey_read to see the customer journey.`);
  if (!reason.trim()) throw new OpsError("Say with reason why this step should go; the human reads it before deciding.");
  const objects = ((await stageObjects(ctx.workspaceId, [key])).get(key) ?? []).reduce((n, c) => n + c.count, 0);
  const projects = (await stageProjects(ctx.workspaceId)).filter((p) => p.stage === key).length;
  const body = [reason.trim(), msg(ctx).journeyRemovalEffect(objects, projects)].join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).journeyRemovalProposal(row.name), body, refs: [{ kind: "stage", key }] });
  const change = { kind: "journey.remove" as const, key, name: row.name };
  await db.update(s.items).set({ setupChange: change }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, stage: stageState(row), objects, reason }, { type: "journey.removal_proposed", refs: [{ kind: "item", key: item.id }, { kind: "stage", key }] });
  return { ...item, setupChange: change };
});

/** The month a moment falls in, in the company's own time zone, as YYYY-MM. */
async function localMonth(workspaceId: string, at: Date) {
  const d = localDate(at, (await getWorkspace(workspaceId)).timezone);
  return `${d.y}-${String(d.m).padStart(2, "0")}`;
}
const monthIndex = (period: string) => Number(period.slice(0, 4)) * 12 + Number(period.slice(5, 7)) - 1;
const monthName = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;

export type KpiBand = { period: string; worst: number | null; base: number | null; best: number | null };

/** Where each KPI should stand this month, by KPI id. */
async function bandsNow(workspaceId: string, now = clock()) {
  const db = await getDb();
  const period = await localMonth(workspaceId, now);
  const rows = await db.select().from(s.kpiTargets).where(and(eq(s.kpiTargets.workspaceId, workspaceId), eq(s.kpiTargets.period, period)));
  const bands = new Map<string, KpiBand>();
  for (const r of rows) {
    const band = bands.get(r.kpiId) ?? { period, worst: null, base: null, best: null };
    band[r.scenario as KpiScenario] = r.value;
    bands.set(r.kpiId, band);
  }
  return bands;
}

/**
 * Where a value stands against a band: below the worst case, between worst and base, at or above base, or
 * above the best case. Counts, never judges; null where there is nothing to hold it against.
 */
export function bandStanding(value: number | null, band: KpiBand | null | undefined, direction: string) {
  if (value === null || !band || band.base === null) return null;
  const better = (a: number, b: number) => (direction === "down" ? a < b : a > b);
  if (band.worst !== null && better(band.worst, value)) return "below_worst" as const;
  if (band.best !== null && better(value, band.best)) return "above_best" as const;
  return better(band.base, value) ? ("below_base" as const) : ("on_base" as const);
}

/**
 * Checks a set of values for KPI paths before anything is stored or proposed: known KPIs, months in reach,
 * the three scenarios, and in every month that has all three, worst no better than base and base no better
 * than best (measured by the KPI's direction), counting what is there already.
 */
async function checkTargets(workspaceId: string, cells: KpiTargetCell[]) {
  if (!cells.length) throw new OpsError("Give at least one value: kpi, period (YYYY-MM), scenario (worst, base, best) and value.");
  if (cells.length > KPI_PATH.cells) throw new OpsError(`At most ${KPI_PATH.cells} values at once.`);
  const db = await getDb();
  const now = monthIndex(await localMonth(workspaceId, clock()));
  const keys = [...new Set(cells.map((c) => c.kpi))];
  const defs = await db.select().from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), inArray(s.kpis.key, keys)));
  const byKey = new Map(defs.map((k) => [k.key, k]));
  const unknown = keys.filter((k) => !byKey.has(k));
  if (unknown.length) throw new OpsError(`No KPI "${unknown.join(", ")}". Use kpi_overview to see the KPIs.`);
  for (const c of cells) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(c.period)) throw new OpsError(`"${c.period}" is not a month; write it as YYYY-MM.`);
    const i = monthIndex(c.period);
    if (i < now - KPI_PATH.back || i > now + KPI_PATH.ahead) throw new OpsError(`${c.period} is out of reach: a path runs from ${KPI_PATH.back} months back to ${KPI_PATH.ahead} months ahead.`);
    if (!KPI_SCENARIOS.includes(c.scenario)) throw new OpsError(`scenario is one of ${KPI_SCENARIOS.join(", ")}`);
    if (c.value !== null && !Number.isFinite(c.value)) throw new OpsError(`The value for ${c.kpi} in ${c.period} is not a number.`);
  }
  const have = await db.select().from(s.kpiTargets).where(and(eq(s.kpiTargets.workspaceId, workspaceId), inArray(s.kpiTargets.kpiId, defs.map((k) => k.id))));
  const cell = new Map(have.map((r) => [`${r.kpiId}|${r.period}|${r.scenario}`, r.value as number | null]));
  for (const c of cells) cell.set(`${byKey.get(c.kpi)!.id}|${c.period}|${c.scenario}`, c.value);
  for (const c of cells) {
    const k = byKey.get(c.kpi)!;
    const [worst, base, best] = KPI_SCENARIOS.map((sc) => cell.get(`${k.id}|${c.period}|${sc}`) ?? null);
    const better = (a: number, b: number) => (k.direction === "down" ? a < b : a > b);
    if ((worst !== null && base !== null && better(worst, base)) || (base !== null && best !== null && better(base, best)) || (worst !== null && best !== null && better(worst, best))) {
      throw new OpsError(`${k.name} in ${c.period}: the worst case must not be better than the base case, nor the base case better than the best (${k.direction === "down" ? "lower" : "higher"} is better).`);
    }
  }
  return byKey;
}

/** One KPI's whole path, oldest month first, as it is stored. */
async function pathOf(workspaceId: string, kpiId: string) {
  const db = await getDb();
  const rows = await db.select({ period: s.kpiTargets.period, scenario: s.kpiTargets.scenario, value: s.kpiTargets.value }).from(s.kpiTargets)
    .where(and(eq(s.kpiTargets.workspaceId, workspaceId), eq(s.kpiTargets.kpiId, kpiId))).orderBy(s.kpiTargets.period, s.kpiTargets.scenario).limit(KPI_PATH.cells * 2);
  return rows;
}

/**
 * Sets values of KPI paths: where a figure should stand in a month, in the worst, base and best case. A value
 * of null takes one away. Only the human sets a path (on the page, or by saying yes to a proposal); each KPI's
 * change is journalled with its whole path before and after.
 */
export const kpiTargetsSet = act(async function kpiTargetsSet(ctx: Ctx, cells: KpiTargetCell[]) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the human sets a path. Propose it with kpi_targets_propose.");
  const db = await getDb();
  const byKey = await checkTargets(ctx.workspaceId, cells);
  const result = [];
  for (const [key, of] of Map.groupBy(cells, (c) => c.kpi)) {
    const k = byKey.get(key)!;
    const before = await pathOf(ctx.workspaceId, k.id);
    for (const c of of) {
      const where = and(eq(s.kpiTargets.workspaceId, ctx.workspaceId), eq(s.kpiTargets.kpiId, k.id), eq(s.kpiTargets.period, c.period), eq(s.kpiTargets.scenario, c.scenario));
      if (c.value === null) await db.delete(s.kpiTargets).where(where);
      else await db.insert(s.kpiTargets).values({ workspaceId: ctx.workspaceId, kpiId: k.id, period: c.period, scenario: c.scenario, value: c.value })
        .onConflictDoUpdate({ target: [s.kpiTargets.workspaceId, s.kpiTargets.kpiId, s.kpiTargets.period, s.kpiTargets.scenario], set: { value: c.value } });
    }
    const path = await pathOf(ctx.workspaceId, k.id);
    await journalWrite(ctx, "decision", msg(ctx).kpiPathSet(k.name, of.length), { key, path, before }, { type: "kpi.targets_set", refs: [{ kind: "kpi", key }] });
    result.push({ key, values: path.length });
  }
  return result;
});

/**
 * The values of one scenario from one month to another, in a straight line from the first value to the last:
 * how a human sets a path on the page without typing every month.
 */
export function kpiRamp(p: { kpi: string; scenario: KpiScenario; from: string; to: string; start: number; end: number }): KpiTargetCell[] {
  if (![p.from, p.to].every((m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m))) throw new OpsError("Write the months as YYYY-MM.");
  const a = monthIndex(p.from), b = monthIndex(p.to);
  if (b < a) throw new OpsError("The last month must not come before the first.");
  if (b - a >= KPI_PATH.back + KPI_PATH.ahead) throw new OpsError("That is longer than a path reaches.");
  const step = b === a ? 0 : (p.end - p.start) / (b - a);
  // Round as a person would write a target: whole numbers from 20 on, one decimal below; the two ends stay as given.
  const round = (v: number) => (Math.abs(v) >= 20 ? Math.round(v) : Math.round(v * 10) / 10);
  return Array.from({ length: b - a + 1 }, (_, i) => ({ kpi: p.kpi, scenario: p.scenario, period: monthName(a + i), value: i === 0 ? p.start : i === b - a ? p.end : round(p.start + step * i) }));
}

/** A path as the coach works it out with the founder: from today's value to where the figure should stand, three ways. */
export type KpiPathLine = { kpi: string; from: string; to: string; start: number; worst: number; base: number; best: number };

/**
 * Paths in a few numbers: each figure from today's value in its first month to its value in the last, in the worst,
 * base and best case, drawn as a straight line month by month (`kpiRamp`) and put to the human as one approval, like
 * any proposal of paths. What the founder's yes sets is checked in full before (`checkTargets`).
 */
export const kpiPathsPropose = act(async function kpiPathsPropose(ctx: Ctx, lines: KpiPathLine[], reason: string) {
  if (!lines.length) throw new OpsError("Name the figures and where each should get to.");
  const cells = lines.flatMap((l) => KPI_SCENARIOS.map((scenario) => kpiRamp({ kpi: l.kpi, scenario, from: l.from, to: l.to, start: l.start, end: l[scenario] }))).flat();
  if (cells.length > KPI_PATH.cells) throw new OpsError(`That is ${cells.length} values; at most ${KPI_PATH.cells} at once. Take fewer figures or a shorter span.`);
  return kpiTargetsPropose(ctx, cells, reason);
});

/**
 * The co-founder's way to set paths: the whole set goes to the human as one approval, with a line per KPI and
 * scenario, and their yes sets it (`itemResolve`). Checked like a change by the human before it is put.
 */
export const kpiTargetsPropose = act(async function kpiTargetsPropose(ctx: Ctx, cells: KpiTargetCell[], reason: string) {
  if (!reason.trim()) throw new OpsError("Say with reason how the path was worked out (from which goal, with which assumptions); the human reads it before deciding.");
  const byKey = await checkTargets(ctx.workspaceId, cells);
  const db = await getDb();
  const m = msg(ctx);
  const fmt = (v: number | null, unit: string) => (v === null ? "–" : `${v}${unit ? ` ${unit}` : ""}`);
  const lines = [...Map.groupBy(cells, (c) => c.kpi)].flatMap(([key, of]) => {
    const k = byKey.get(key)!;
    return KPI_SCENARIOS.flatMap((sc) => {
      const mine = of.filter((c) => c.scenario === sc).sort((a, b) => a.period.localeCompare(b.period));
      if (!mine.length) return [];
      const first = mine[0], last = mine.at(-1)!;
      return [m.kpiPathLine(k.name, m.scenario[sc], first.period, last.period, fmt(first.value, k.unit), fmt(last.value, k.unit))];
    });
  });
  const names = [...byKey.values()].map((k) => k.name);
  const body = [reason.trim(), lines.join("\n")].join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: m.kpiPathProposal(names.join(", ")), body, refs: [...byKey.keys()].map((key) => ({ kind: "kpi", key })) });
  const change = { kind: "kpi.targets" as const, targets: cells };
  await db.update(s.items).set({ setupChange: change }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, targets: cells, reason }, { type: "kpi.targets_proposed", refs: [{ kind: "item", key: item.id }, ...[...byKey.keys()].map((key) => ({ kind: "kpi", key }))] });
  return { ...item, setupChange: change };
});

/**
 * The paths of the KPIs that have one (or of one KPI): month by month the worst, base and best case and what
 * was measured, which is the last value recorded in that month. Oldest month first.
 */
export async function kpiPaths(workspaceId: string, opts: { key?: string; from?: string; to?: string } = {}) {
  const db = await getDb();
  const ws = await getWorkspace(workspaceId);
  const defs = await db.select().from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), opts.key ? eq(s.kpis.key, opts.key) : undefined));
  if (opts.key && !defs.length) throw new OpsError(`No KPI "${opts.key}". Use kpi_overview to see the KPIs.`);
  const targets = defs.length ? await db.select().from(s.kpiTargets).where(and(eq(s.kpiTargets.workspaceId, workspaceId), inArray(s.kpiTargets.kpiId, defs.map((k) => k.id)), opts.from ? gte(s.kpiTargets.period, opts.from) : undefined, opts.to ? lte(s.kpiTargets.period, opts.to) : undefined)).limit(KPI_PATH.cells * 10) : [];
  const byKpi = Map.groupBy(targets, (t) => t.kpiId);
  return Promise.all(defs.filter((k) => byKpi.has(k.id) || opts.key).map(async (k) => {
    const cells = byKpi.get(k.id) ?? [];
    const periods = [...new Set(cells.map((c) => c.period))].sort();
    const first = periods[0], last = periods.at(-1);
    const values = first ? await db.select({ at: s.kpiValues.at, value: s.kpiValues.value }).from(s.kpiValues)
      .where(and(eq(s.kpiValues.workspaceId, workspaceId), eq(s.kpiValues.kpiId, k.id), gte(s.kpiValues.at, new Date(Date.UTC(Number(first.slice(0, 4)), Number(first.slice(5, 7)) - 2, 1))), lt(s.kpiValues.at, new Date(Date.UTC(Number(last!.slice(0, 4)), Number(last!.slice(5, 7)) + 1, 1)))))
      .orderBy(s.kpiValues.at).limit(10000) : [];
    const actual = new Map<string, number>();
    for (const v of values) { const d = localDate(v.at, ws.timezone); actual.set(`${d.y}-${String(d.m).padStart(2, "0")}`, v.value); }
    const path = periods.map((period) => {
      const of = cells.filter((c) => c.period === period);
      const get = (sc: KpiScenario) => of.find((c) => c.scenario === sc)?.value ?? null;
      const band = { period, worst: get("worst"), base: get("base"), best: get("best") };
      const measured = actual.get(period) ?? null;
      return { ...band, actual: measured, standing: bandStanding(measured, band, k.direction) };
    });
    return { key: k.key, name: k.name, unit: k.unit, direction: k.direction, path };
  }));
}

/**
 * The customer journey as the page, the tool and the briefing show it: the steps in order, each with its KPI, where that
 * stands against this month's band, and how many objects carry the step's key now. `furthestBelow` is the step
 * whose KPI lies furthest below its base case this month, measured as a share of the base; it counts, it does
 * not say what to do.
 */
export async function journeyView(workspaceId: string) {
  const db = await getDb();
  const journeys = await journeysOf(workspaceId);
  const place = new Map(journeys.map((j, i) => [j.key, i]));
  const stages = (await journeyList(workspaceId)).sort((a, b) => (place.get(a.journeyKey) ?? 0) - (place.get(b.journeyKey) ?? 0) || a.position - b.position);
  const keys = [...new Set(stages.flatMap((r) => [r.kpiKey, ...r.kpiKeys]).filter((k): k is string => Boolean(k)))];
  const defs = keys.length ? await db.select().from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), inArray(s.kpis.key, keys))) : [];
  const [bands, objects, items, projects, files] = await Promise.all([bandsNow(workspaceId), stageObjects(workspaceId, stages.map((r) => r.key)), stageItems(workspaceId, stages.map((r) => r.key)), stageProjects(workspaceId), filesAbout(workspaceId, "stage", stages.map((r) => r.key))]);
  const latest = new Map(await Promise.all(defs.map(async (k) => {
    const [v] = await db.select({ at: s.kpiValues.at, value: s.kpiValues.value }).from(s.kpiValues).where(and(eq(s.kpiValues.workspaceId, workspaceId), eq(s.kpiValues.kpiId, k.id))).orderBy(desc(s.kpiValues.at)).limit(1);
    return [k.key, v ?? null] as const;
  })));
  /** A figure as the customer journey shows it: where it stands now and against this month's band. */
  const figure = (key: string | null) => {
    const k = key ? defs.find((d) => d.key === key) : undefined;
    if (!k) return null;
    const now = latest.get(k.key) ?? null;
    const band = bands.get(k.id) ?? null;
    return { key: k.key, name: k.name, unit: k.unit, direction: k.direction, value: now?.value ?? null, at: now?.at ?? null, target: band?.base ?? k.target, band, standing: bandStanding(now?.value ?? null, band, k.direction) };
  };
  // What the human asked the co-founder to do for a step and is still open: found by the step's key in the journal.
  const asked = await Promise.all(stages.map((r) => journalQuery(workspaceId, { type: "inbox.task.created", refs: [{ kind: "stage", key: r.key }], limit: 20 })));
  const askedIds = [...new Set(asked.flat().map((e) => (e.details as { itemId?: string } | null)?.itemId).filter((id): id is string => Boolean(id)))];
  const openTasks = askedIds.length ? await db.select({ id: s.items.id, title: s.items.title, createdAt: s.items.createdAt }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), inArray(s.items.id, askedIds), eq(s.items.status, "open"))) : [];
  const view = stages.map((r, i) => ({
    ...r,
    // Its picture: the newest raster file that hangs on the stage.
    picture: (files.get(r.key) ?? []).filter((f) => RASTER_MIMES.includes(f.mime)).at(-1) ?? null,
    tasks: openTasks.filter((it) => asked[i].some((e) => (e.details as { itemId?: string } | null)?.itemId === it.id)).map((it) => ({ id: it.id, title: it.title, since: it.createdAt })),
    kpi: figure(r.kpiKey),
    figures: r.kpiKeys.map(figure).filter((f): f is NonNullable<ReturnType<typeof figure>> => f !== null),
    objects: objects.get(r.key) ?? [],
    // The objects themselves, a few, so a stage names its campaigns and experiments rather than counting them.
    items: items.get(r.key) ?? [],
    projects: projects.filter((p) => p.stage === r.key).map((p) => ({ id: p.id, title: p.title, due: p.due })),
  }));
  const gap = (v: (typeof view)[number]) => {
    const k = v.kpi;
    if (!k || k.value === null || !k.band || k.band.base === null || k.band.base === 0) return 0;
    return (k.direction === "down" ? k.value - k.band.base : k.band.base - k.value) / Math.abs(k.band.base);
  };
  const below = view.filter((v) => gap(v) > 0).sort((a, b) => gap(b) - gap(a));
  return { journeys: journeys.map((j) => ({ ...j, stages: view.filter((v) => v.journeyKey === j.key) })), stages: view, furthestBelow: below[0]?.key ?? null };
}

/** Sets what makes a skill run. A schedule trigger creates or updates the skill's timetable entry. */
export const skillSetTrigger = act(async function skillSetTrigger(ctx: Ctx, key: string, trigger: Trigger) {
  if (trigger.kind === "schedule") {
    const problem = recurrenceProblem(trigger.recurrence);
    if (problem) throw new OpsError(`Invalid recurrence: ${problem}`);
  }
  const db = await getDb();
  const [was] = await db.select({ trigger: s.skills.trigger }).from(s.skills).where(and(eq(s.skills.workspaceId, ctx.workspaceId), eq(s.skills.key, key)));
  const [row] = await db.update(s.skills).set({ trigger }).where(and(eq(s.skills.workspaceId, ctx.workspaceId), eq(s.skills.key, key))).returning();
  if (!row) throw new OpsError(`Skill "${key}" does not exist`);
  await syncSkillSchedule(ctx, row);
  await journalWrite(ctx, "decision", msg(ctx).skillTrigger(row.name), { key, trigger, before: was?.trigger ?? null }, { type: "skill.trigger_set", refs: [{ kind: "skill", key }] });
  return row;
});

/**
 * Keeps the one managed timetable entry of a skill in step with it: present and active while the skill is active
 * and runs on a schedule, paused otherwise. The role is the first one that has the skill.
 */
async function syncSkillSchedule(ctx: Ctx, skill: typeof s.skills.$inferSelect) {
  const db = await getDb();
  const mine = and(eq(s.schedules.workspaceId, ctx.workspaceId), eq(s.schedules.skillKey, skill.key), eq(s.schedules.managed, true));
  const [existing] = await db.select().from(s.schedules).where(mine);
  // The entry follows the skill, but it is a timetable entry like any other: what changed in it is journalled with
  // what it was, so the timetable's history can be read from the journal alone.
  const refs = (id: string) => [{ kind: "schedule", key: id }, { kind: "skill", key: skill.key }];
  if (!skill.active || skill.trigger?.kind !== "schedule") {
    if (existing?.active) {
      await db.update(s.schedules).set({ active: false }).where(eq(s.schedules.id, existing.id));
      await journalWrite(ctx, "decision", msg(ctx).schedulePaused(existing.title), { scheduleId: existing.id, managed: true }, { type: "schedule.paused", refs: refs(existing.id) });
    }
    return;
  }
  const role = (await roleList(ctx.workspaceId)).find((r) => r.skillKeys.includes(skill.key));
  const values = { title: skill.name, recurrence: skill.trigger.recurrence, roleKey: role?.key ?? null, agent: role?.name ?? "", active: true };
  // As stored, so a key without a value does not count as a change.
  if (existing && same({ title: existing.title, recurrence: existing.recurrence, roleKey: existing.roleKey, agent: existing.agent, active: existing.active }, JSON.parse(JSON.stringify(values)))) return;
  const [row] = existing
    ? await db.update(s.schedules).set(values).where(eq(s.schedules.id, existing.id)).returning()
    : await db.insert(s.schedules).values({ ...values, workspaceId: ctx.workspaceId, skillKey: skill.key, managed: true, createdBy: ctx.actor, createdAt: clock() }).returning();
  const before = existing ? { title: existing.title, recurrence: existing.recurrence, roleKey: existing.roleKey, agent: existing.agent, active: existing.active } : null;
  await journalWrite(ctx, "decision", msg(ctx).scheduleSaved(row.title), { scheduleId: row.id, managed: true, ...values, before }, { type: "schedule.saved", refs: [...refs(row.id), ...(row.roleKey ? [{ kind: "role", key: row.roleKey }] : [])] });
}

async function syncAllSkillSchedules(ctx: Ctx) {
  for (const skill of await skillList(ctx.workspaceId)) await syncSkillSchedule(ctx, skill);
}

/** Which active skills handle raw data from each source. */
export function skillsForSource(skills: { key: string; name: string; active: boolean; trigger: Trigger | null }[], source: string) {
  return skills.filter((k) => k.active && handles(k.trigger, source));
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { bandsNow, syncAllSkillSchedules, syncSkillSchedule };
