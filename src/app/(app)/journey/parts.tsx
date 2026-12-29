import Link from "next/link";
import { DoorOpen, Loader2 } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { NewDialog } from "@/components/NewDialog";
import { Empty, Reason } from "@/components/ui";
import { Expert, Fact, Group, Row } from "@/components/List";
import { VoiceField } from "@/components/Voice";
import { JOURNEY_EVIDENCE, JOURNEY_SCENE, JOURNEY_STRENGTH, KPI_SCENARIOS, journeyView, kpiPaths } from "@/core/ops";
import { examplePictureFile, type JourneyExample } from "@/core/journey-examples";
import { valueLabel } from "@/core/field-labels";
import type { Dict } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { askForStage, askSceneFeedback, removeJourneyStage, saveJourneyStage, splitJourney } from "../actions";

export type Stage = Awaited<ReturnType<typeof journeyView>>["stages"][number];
export type Journey = Awaited<ReturnType<typeof journeyView>>["journeys"][number];
export type Cast = Journey["cast"];
type Standing = NonNullable<Stage["kpi"]>["standing"];
export type X = Dict["journey"];

/** The colour of where a figure stands against its path: tokens only. */
export const tone = (st: Standing) => (st === "below_worst" ? "text-danger" : st === "below_base" ? "text-warn" : st ? "text-ok" : "text-mute");
/** Where a figure stands: against this month's path where it has one, else against its own target. */
export const standing = (k: { standing: Standing; value: number | null; target: number | null; direction: string }): Standing =>
  k.standing ?? (k.value === null || k.target === null ? null : (k.direction === "down" ? k.value > k.target : k.value < k.target) ? "below_base" : "on_base");

/** Where an example's picture lies, if it has been drawn yet (`examplePictureFile`). */
export function examplePicture(key: string, n: number, locale: Locale) {
  const file = examplePictureFile(key, n, locale);
  return file ? `/journey-examples/${file}` : null;
}

/**
 * One stage as a panel of the storyboard: its picture (or a drawn placeholder with the moment in words), the
 * number, the title and the customer's sentence. A link when it can be opened.
 */
export function Tile({ n, name, scene, picture, href, active, foot, drawing }: { n: number; name: string; scene: Stage["scene"]; picture: string | null; href?: string; active?: boolean; foot?: React.ReactNode; /** Its picture is being drawn right now: a spinner and these words instead of the scene in words. */ drawing?: string }) {
  const body = (
    <>
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-line bg-bg">
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element -- a stored file behind the session or a static example
          <img src={picture} alt={name} loading="lazy" className="h-full w-full object-cover" />
        ) : drawing ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-xs text-mute" role="status">
            <Loader2 size={22} className="animate-spin text-accent" aria-hidden />
            <span>{drawing}</span>
          </div>
        ) : (
          <div className="flex h-full flex-col justify-end p-3 text-xs leading-relaxed text-mute">{scene.doing ?? ""}</div>
        )}
        <span className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-xs font-medium text-bg">{n}</span>
      </div>
      <p className="mt-2 font-medium leading-snug">{name}</p>
      {scene.says && <p className="mt-1 text-sm italic leading-snug text-mute">{scene.says}</p>}
      {foot && <div className="mt-auto pt-1.5 text-xs">{foot}</div>}
    </>
  );
  const cls = `flex h-full flex-col rounded-xl border p-2.5 ${active ? "border-accent" : "border-line"} bg-panel`;
  return href ? <Link href={href} scroll={false} className={`${cls} hover:border-mute`}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** A way in as the main journey shows it: its name, the stage it leads into and its scenes as small pictures. */
export type EntryCard = {
  key: string; name: string; into: string; stages: { key: string; name: string; picture: string | null }[]; href?: string;
  /** How many come through it: its figure, where it stands and against what; and what works on it. */
  figure?: React.ReactNode;
  working?: string | null;
  /** What changes it (its name, main character, where it leads), shown on the card beside the link. */
  edit?: React.ReactNode;
};

/**
 * The ways in, above the main journey: a group of its own, each way in framed apart, side by side, with its scenes
 * in a row and the stage it leads into, so one sees where people come from before the way they all share.
 */
export function EntryGroup({ x, entries, link = true }: { x: X; entries: EntryCard[]; /** Whether each way in opens its own journey (not on an example). */ link?: boolean }) {
  return (
    <section className="flex flex-col gap-3" aria-label={x.entries.title}>
      <div>
        <h2 className="flex items-center gap-2 text-xs uppercase tracking-wider text-mute"><DoorOpen size={14} aria-hidden />{x.entries.title}</h2>
        <p className="mt-1 text-sm text-mute">{x.entries.hint}</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {entries.map((e) => {
          const body = (
            <>
              <span className={`font-medium ${e.edit ? "pr-20" : ""}`}>{e.name}</span>
              <span className="mt-0.5 text-xs text-accent">→ {x.entries.into(e.into)}</span>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {e.stages.slice(0, 3).map((st, i) => (
                  <div key={st.key} className="relative aspect-[4/3] overflow-hidden rounded-md border border-line bg-bg" title={st.name}>
                    {st.picture ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a stored file or a static example
                      <img src={st.picture} alt={st.name} loading="lazy" className="h-full w-full object-cover" />
                    ) : <span className="flex h-full items-end p-1.5 text-[11px] leading-tight text-mute">{st.name}</span>}
                    <span className="absolute left-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-ink text-[10px] text-bg">{i + 1}</span>
                  </div>
                ))}
              </div>
              {/* The figure last and at the foot, so the numbers of cards side by side stand on one line. */}
              {(e.figure || e.working) && (
                <div className="mt-auto flex flex-col gap-1 pt-2 text-xs">
                  {e.working && <span className="text-mute">{e.working}</span>}
                  {e.figure}
                </div>
              )}
            </>
          );
          const cls = "flex h-full flex-col rounded-xl border border-line bg-panel p-3";
          const card = link ? <Link href={e.href ?? `/journey?j=${encodeURIComponent(e.key)}&v=scenes`} className={`${cls} hover:border-ink`}>{body}</Link> : <div className={cls}>{body}</div>;
          // The pencil sits on the card's corner, outside its link, so changing a way in is one tap from where one sees it.
          return e.edit ? <div key={e.key} className="relative">{card}<div className="absolute right-2 top-2">{e.edit}</div></div> : <div key={e.key}>{card}</div>;
        })}
      </div>
    </section>
  );
}

/** Stages as a storyboard: a grid that reads left to right, top to bottom. */
export function Board({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{children}</div>;
}

/** A finished example, read-only, with its main character. */
export function ExampleBoard({ example, locale, x }: { example: JourneyExample; locale: Locale; x: X }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="card text-sm">
        <p className="font-medium">{example.company[locale]}</p>
        <p className="mt-1"><span className="text-mute">{x.intro.sells}: </span>{example.product[locale]}</p>
        <p className="mt-1 text-mute">{example.title[locale]}</p>
        <p className="mt-2"><span className="text-mute">{x.build.castEdit}: </span>{example.cast.who[locale]}. {example.cast.look[locale]}.</p>
      </div>
      {example.doors && (
        <EntryGroup x={x} link={false} entries={example.doors.map((d, di) => ({ key: `door${di + 1}`, name: d.name[locale], into: example.stages[d.leadsInto]?.name[locale] ?? "", stages: d.stages.map((st, i) => ({ key: `${di}-${i}`, name: st.name[locale], picture: examplePicture(`${example.key}-door${di + 1}`, i + 1, locale) })) }))} />
      )}
      {example.doors?.map((d, di) => (
        <details key={di} className="rounded-xl border border-line bg-panel p-3">
          <summary className="cursor-pointer text-sm"><span className="font-medium">{d.name[locale]}</span><span className="ml-2 text-mute">{x.build.castEdit}: {d.cast.who[locale]}</span></summary>
          <div className="mt-3"><Board>
            {d.stages.map((st, i) => (
              <Tile key={i} n={i + 1} name={st.name[locale]} scene={Object.fromEntries(Object.entries(st.scene).map(([k, v]) => [k, v[locale]]))} picture={examplePicture(`${example.key}-door${di + 1}`, i + 1, locale)} />
            ))}
          </Board></div>
        </details>
      ))}
      {example.doors && <h2 className="text-xs uppercase tracking-wider text-mute">{x.entries.main}</h2>}
      <Board>
        {example.stages.map((st, i) => (
          <Tile key={i} n={i + 1} name={st.name[locale]} scene={Object.fromEntries(Object.entries(st.scene).map(([k, v]) => [k, v[locale]]))} picture={examplePicture(example.key, i + 1, locale)} foot={example.doors?.some((d) => d.leadsInto === i) ? <span className="flex items-center gap-1 text-accent"><DoorOpen size={12} aria-hidden />{x.entries.badge(example.doors.filter((d) => d.leadsInto === i).length)}</span> : undefined} />
        ))}
      </Board>
      <p className="text-xs text-mute">{x.intro.exampleNote}</p>
    </div>
  );
}

/** What a scene says, question by question, for reading before saying it fits. */
export function SceneFacts({ x, scene, wide = false }: { x: X; scene: Stage["scene"]; /** Two columns, where it has the page's width to itself. */ wide?: boolean }) {
  const said = JOURNEY_SCENE.filter((q) => scene[q]?.trim());
  if (!said.length) return null;
  return (
    <dl className={`grid content-start gap-3 ${wide ? "sm:grid-cols-2" : ""}`}>
      {said.map((q) => <Fact key={q} label={x.scene[q]}>{q === "says" ? <span className="italic">{scene[q]}</span> : scene[q]}</Fact>)}
    </dl>
  );
}

/** Asks the co-founder to look at a scene again: what the founder finds wrong is said to the AI, never typed in (rule 39). */
export function AskToLook({ x, stage }: { x: X; stage: Pick<Stage, "key"> }) {
  return (
    <ActionForm action={askSceneFeedback} success={x.build.feedbackSent}>
      <input type="hidden" name="key" value={stage.key} />
      <button className="btn px-2 py-1 text-xs">{x.build.feedback}</button>
    </ActionForm>
  );
}

type Ctx = {
  x: X;
  locale: Locale;
  t: Dict;
  figures: { key: string; name: string }[];
  num: (v: number | null, unit?: string) => string;
  day: (d: string) => string;
  contractTitle: (name: string) => string;
};

/** One block of an opened stage: a heading with its count, what is there, and the one way to add to it. */
function Block({ title, count, add, children }: { title: string; count?: number; add?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-line bg-bg p-3 text-sm">
      <h3 className="flex items-baseline justify-between gap-2 text-xs uppercase tracking-wider text-mute">
        <span>{title}</span>
        {count !== undefined && count > 0 && <span className="tabular-nums">{count}</span>}
      </h3>
      <div className="flex-1">{children}</div>
      {add && <div>{add}</div>}
    </section>
  );
}

/**
 * What drives a stage, in blocks one takes in at a glance: its figures, its projects, the campaigns, experiments
 * and other objects on it, and what was asked of the co-founder; each block with its way to add. Then its
 * description to change and, closed, its key and removal.
 */
export function StageBody({ st, place, c, split }: { st: Stage; place: number; c: Ctx; /** Offered on a main journey's stage with enough before it to make a way in. */ split?: { who: string; doors: boolean } }) {
  const { x, t, figures, num, day, contractTitle } = c;
  const all = [...(st.kpi ? [{ ...st.kpi, main: true }] : []), ...st.figures.map((k) => ({ ...k, main: false }))];
  const objects = st.objects.reduce((n, o) => n + o.count, 0);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Block title={x.drivers} count={all.length}>
          {all.length ? (
            <ul className="flex flex-col gap-2">
              {all.map((k) => (
                <li key={k.key} className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block">{k.name}</span>
                    {k.main && <span className="block text-xs text-mute">{x.transition}</span>}
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    <span className={k.value === null ? "text-mute" : tone(standing(k))}>{k.value === null ? x.noValue : num(k.value, k.unit)}</span>
                    {k.target !== null && <span className="ml-1 text-xs text-mute">/ {num(k.target)}</span>}
                    {k.standing && <span className={`block text-xs ${tone(k.standing)}`}>{x.standing[k.standing]}</span>}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="text-mute">{x.noFigure}</p>}
        </Block>
        <Block title={x.blocks.projects} count={st.projects.length}>
          {st.projects.length ? (
            <ul className="flex flex-col gap-1.5">
              {st.projects.map((pr) => <li key={pr.id}><Link href="/projects" className="underline underline-offset-4 hover:text-accent">{pr.title}</Link>{pr.due && <span className="text-xs text-mute"> · {x.until} {day(pr.due)}</span>}</li>)}
            </ul>
          ) : <p className="text-mute">{x.blocks.noProjects}</p>}
        </Block>
        <Block title={x.blocks.objects} count={objects}>
          {st.items.length ? (
            <ul className="flex flex-col gap-2">
              {st.items.map((o) => (
                <li key={`${o.contract}:${o.key}`} className="min-w-0">
                  <Link href={`/books/doc?c=${encodeURIComponent(o.contract)}&k=${encodeURIComponent(o.key)}`} className="underline underline-offset-4 hover:text-accent">{o.title}</Link>
                  <span className="block text-xs text-mute">{contractTitle(o.contract)}{o.status ? ` · ${valueLabel("status", o.status, c.locale) ?? o.status}` : ""}</span>
                </li>
              ))}
              {objects > st.items.length && <li className="text-xs text-mute">{x.blocks.more(objects - st.items.length)}</li>}
            </ul>
          ) : <p className="text-mute">{x.blocks.noObjects}</p>}
        </Block>
        <Block title={x.blocks.tasks} count={st.tasks.length} add={
          <NewDialog quiet label={x.addTaskShort} title={x.addToTitle(x.addTask, st.name)} close={t.common.close}>
            <p className="text-sm text-mute">{x.addTaskHint}</p>
            <ActionForm action={askForStage} success={x.taskSent} reset className="mt-3 flex flex-col gap-3">
              <input type="hidden" name="key" value={st.key} />
              <VoiceField multiline name="text" rows={3} placeholder={x.addTaskPh} t={t.voice} />
              <div><button className="btn-primary">{x.addTaskButton}</button></div>
            </ActionForm>
          </NewDialog>
        }>
          {st.tasks.length ? (
            <ul className="flex flex-col gap-1.5">
              {st.tasks.map((task) => <li key={task.id}><Link href="/desk?v=mine" className="underline underline-offset-4 hover:text-accent">{task.title}</Link></li>)}
            </ul>
          ) : <p className="text-mute">{x.blocks.noTasks}</p>}
        </Block>
      </div>
      <details className="mt-4 text-sm">
        <summary className="btn inline-flex list-none px-2 py-1 text-xs [&::-webkit-details-marker]:hidden">{x.details}</summary>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <Fact label={x.fNeed}>{st.need || "–"}</Fact>
          <Fact label={x.fOffer}>{st.offer || "–"}</Fact>
          <Fact label={x.fSignal}>{st.signal || "–"}{st.signalStrength && <span className="text-mute"> · {x.strength[st.signalStrength]}</span>}</Fact>
          <Fact label={x.fHoldsBack}>{st.holdsBack || "–"}</Fact>
          <Fact label={x.fEvidence}>{x.evidence[st.evidence] ?? st.evidence}</Fact>
        </dl>
        <ActionForm action={saveJourneyStage} success={t.common.saved} className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
          <input type="hidden" name="key" value={st.key} />
          <StageFields x={x} figures={figures} stage={st} place={place} />
          <Reason label={t.common.reason} />
          <div><button className="btn">{x.save}</button></div>
        </ActionForm>
      </details>
      <Expert label={t.common.expert}>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
          <span>{x.key}: <code className="font-mono">{st.key}</code></span>
          <Link href={`/journal?ref=${encodeURIComponent(`stage:${st.key}`)}`} className="underline underline-offset-4 hover:text-ink">{x.history}</Link>
        </p>
        {split && (
          <ActionForm action={splitJourney} success={x.split.done} className="mt-4 flex flex-col gap-2 border-t border-line pt-3 text-sm">
            <input type="hidden" name="key" value={st.key} />
            <span className="font-medium">{x.split.title}</span>
            <p className="text-xs text-mute">{x.split.hint}</p>
            <label className="flex flex-col gap-1">{x.split.name}<input name="name" required maxLength={80} placeholder={x.split.namePh} className="field" /></label>
            <label className="flex flex-col gap-1">{x.split.who}<input name="who" maxLength={300} defaultValue={split.who} className="field" /></label>
            {split.doors && <label className="flex items-center gap-2"><input type="checkbox" name="gather" value="1" defaultChecked />{x.split.gather}</label>}
            <div><button className="btn px-2 py-1 text-xs">{x.split.button}</button></div>
          </ActionForm>
        )}
        <ActionForm action={removeJourneyStage} success={x.removed} className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
          <input type="hidden" name="key" value={st.key} />
          <p className="text-xs text-mute">{x.removeHint}</p>
          <Reason label={t.common.reason} />
          <div><button className="btn px-2 py-1 text-xs text-danger">{x.remove}</button></div>
        </ActionForm>
      </Expert>
    </>
  );
}

/** What a stage says besides its scene: needs, offer, signal, what holds back, figures, evidence. */
export function StageFields({ x, figures, stage, place }: { x: X; figures: { key: string; name: string }[]; stage?: Stage; place?: number }) {
  const label = "flex flex-col gap-1 text-sm";
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <label className={label}>{x.fName}<input name="name" required maxLength={80} defaultValue={stage?.name} placeholder={x.fNamePh} className="field" /></label>
        <label className={label}>{x.fPosition}<input name="position" type="number" min={1} defaultValue={place} className="field" /></label>
      </div>
      <label className={label}>{x.fNeed}<textarea name="need" rows={2} maxLength={1000} defaultValue={stage?.need} className="field" /></label>
      <label className={label}>{x.fOffer}<textarea name="offer" rows={2} maxLength={1000} defaultValue={stage?.offer} className="field" /></label>
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <label className={label}>{x.fSignal}<input name="signal" maxLength={1000} defaultValue={stage?.signal} placeholder={x.fSignalPh} className="field" /></label>
        <label className={label}>{x.fStrength}<select name="signalStrength" defaultValue={stage?.signalStrength ?? ""} className="field">{["", ...JOURNEY_STRENGTH].map((k) => <option key={k} value={k}>{x.strength[k]}</option>)}</select></label>
      </div>
      <label className={label}>{x.fHoldsBack}<textarea name="holdsBack" rows={2} maxLength={1000} defaultValue={stage?.holdsBack} className="field" /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>{x.fKpi}<select name="kpi" defaultValue={stage?.kpiKey ?? ""} className="field"><option value="">{x.noKpi}</option>{figures.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}</select></label>
        <label className={label}>{x.fEvidence}<select name="evidence" defaultValue={stage?.evidence ?? "assumed"} className="field">{JOURNEY_EVIDENCE.map((k) => <option key={k} value={k}>{x.evidence[k]}</option>)}</select></label>
      </div>
      {figures.length > 1 && (
        <fieldset className="text-sm">
          <input type="hidden" name="kpis_shown" value="1" />
          <legend className="mb-1.5 text-xs text-mute">{x.fKpis}</legend>
          <div className="flex flex-wrap gap-1.5">
            {figures.map((k) => (
              <label key={k.key} className="cursor-pointer">
                <input type="checkbox" name="kpis" value={k.key} defaultChecked={stage?.kpiKeys.includes(k.key)} className="peer sr-only" />
                <span className="block rounded-md border border-line px-2 py-1 text-xs text-mute peer-checked:border-ink peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-accent">{k.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}

/**
 * The paths of a journey's figures, stage by stage: each stage's figure with what was measured, this month's plan
 * with its band, and where the plan leads at its last month; the months behind a click. A stage's figure without
 * a path is listed too, with the way to set one; figures with a path that belong to no stage follow.
 */
export async function Paths({ x, workspaceId, stages, num, month, setPath }: { x: X; workspaceId: string; stages: Stage[]; num: (v: number | null, unit?: string) => string; month: (period: string) => string; /** The dialog that sets a path for one figure. */ setPath: (kpi: string) => React.ReactNode }) {
  const paths = await kpiPaths(workspaceId);
  const byKey = new Map(paths.map((p) => [p.key, p]));
  const onStages = stages.flatMap((st, i) => (st.kpi ? [{ label: `${i + 1}. ${st.name}`, kpi: st.kpi }] : []));
  const others = paths.filter((p) => !onStages.some((o) => o.kpi.key === p.key));
  if (!onStages.length && !others.length) return <Empty>{x.paths.empty}</Empty>;
  const now = new Date().toISOString().slice(0, 7);
  const row = (label: string | null, k: { key: string; name: string; unit: string | null; value: number | null; target: number | null; standing: Standing; direction: string }) => {
    const p = byKey.get(k.key);
    const cur = p?.path.find((m) => m.period === now) ?? null;
    const end = p?.path.at(-1) ?? null;
    const unit = k.unit ?? "";
    const sub = p
      ? [cur && cur.base !== null ? x.paths.thisMonth(num(cur.base, unit), num(cur.worst), num(cur.best)) : null, end && end.base !== null ? x.paths.until(month(end.period), num(end.base, unit)) : null].filter(Boolean).join(" · ")
      : k.target !== null ? x.paths.noPathTarget(num(k.target, unit)) : x.paths.noPath;
    return (
      <Row key={k.key} title={label ? `${label}: ${k.name}` : k.name} sub={sub} right={<span className={`tabular-nums ${k.value === null ? "text-mute" : tone(standing(k))}`}>{k.value === null ? x.noValue : num(k.value, unit)}</span>}>
        {p ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-xs text-mute">
                  <th className="py-1 text-left font-normal">{x.paths.month}</th>
                  {KPI_SCENARIOS.map((sc) => <th key={sc} className="py-1 text-right font-normal">{x.paths.scenario[sc]}</th>)}
                  <th className="py-1 text-right font-normal">{x.paths.actual}</th>
                </tr>
              </thead>
              <tbody>
                {p.path.map((m) => (
                  <tr key={m.period} className="border-t border-line">
                    <td className="py-1">{month(m.period)}</td>
                    <td className="py-1 text-right text-mute">{num(m.worst)}</td>
                    <td className="py-1 text-right">{num(m.base)}</td>
                    <td className="py-1 text-right text-mute">{num(m.best)}</td>
                    <td className={`py-1 text-right ${tone(m.standing)}`} title={m.standing ? x.standing[m.standing] : undefined}>{num(m.actual)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-mute">{x.paths.noPathHint}</p>}
        <div className="mt-3">{setPath(k.key)}</div>
      </Row>
    );
  };
  return (
    <div className="flex flex-col gap-6">
      {onStages.length > 0 && <Group title={x.paths.ofStages}>{onStages.map((o) => row(o.label, o.kpi))}</Group>}
      {others.length > 0 && (
        <Group title={x.paths.other}>
          {others.map((p) => {
            const cur = p.path.find((m) => m.period === now);
            return row(null, { key: p.key, name: p.name, unit: p.unit, value: cur?.actual ?? null, target: cur?.base ?? null, standing: cur?.standing ?? null, direction: p.direction });
          })}
        </Group>
      )}
    </div>
  );
}
