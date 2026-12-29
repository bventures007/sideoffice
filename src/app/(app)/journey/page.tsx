import Link from "next/link";
import { BookOpen, Check, ChevronDown, ChevronRight, DoorOpen, Loader2, Route } from "lucide-react";
import { Dropdown } from "@/components/Dropdown";
import { ActionForm } from "@/components/ActionForm";
import { NewDialog } from "@/components/NewDialog";
import { KeyNav } from "@/components/KeyNav";
import { UploadButton } from "@/components/UploadButton";
import { Page, Reason, format } from "@/components/ui";
import { Group, Row } from "@/components/List";
import { JOURNEY_BUILD, KPI_SCENARIOS, advisorSetup, journeyBuild, journeyDrawing, journeyView, kpiOverview, sceneReady } from "@/core/ops";
import { CREDITS } from "@/core/plans";
import { imagesAvailable } from "@/lib/images";
import { LiveRefresh } from "@/components/LiveRefresh";
import { CONTRACT_TEMPLATES } from "@/core/contract-templates";
import { JOURNEY_EXAMPLES } from "@/core/journey-examples";
import { inPack } from "@/core/packs";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { adoptJourneyExample, drawJourneyPictures, setKpiPath } from "../actions";
import { Build, PromptPanel, TellCard } from "./Build";
import { CoachButton } from "./Coach";
import { Reading } from "./Figure";
import { AskToLook, Board, EntryGroup, ExampleBoard, Paths, SceneFacts, StageBody, Tile, examplePicture, standing, tone } from "./parts";

const VIEWS = ["scenes", "list", "paths"] as const;
type View = (typeof VIEWS)[number];

export default async function JourneyPage({ searchParams }: { searchParams: Promise<{ v?: string; j?: string; s?: string; example?: string; examples?: string; final?: string; tell?: string }> }) {
  const { workspace, ctx } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.journey;
  const q = await searchParams;
  const [view0, kpis] = await Promise.all([journeyView(workspace.id), kpiOverview(workspace.id, 40, { days: 35 })]);
  // The journey looked at: the one named in the address, else the first.
  const current = view0.journeys.find((j) => j.key === q.j) ?? view0.journeys[0];
  const build = await journeyBuild(workspace.id, current?.key);
  const stages = current?.stages ?? [];
  const cast = current?.cast ?? null;
  const at = (v: View, extra?: string) => `/journey?${current ? `j=${encodeURIComponent(current.key)}&` : ""}v=${v}${extra ? `&${extra}` : ""}`;
  const examples = inPack(JOURNEY_EXAMPLES, workspace.pack);
  const example = examples.find((e) => e.key === q.example);
  const begun = view0.journeys.length > 0;
  // Told: a stage exists somewhere. The first day may already have made a journey with its main character and no
  // stage, and that company still starts with the intro: tell it once, or scene by scene.
  const told = view0.stages.length > 0;
  // The scenes are the page; while the story is not told, the workshop's next step stands above them.
  const view: View = VIEWS.includes(q.v as View) ? (q.v as View) : "scenes";
  const canFinish = "canFinish" in build && build.canFinish === true;
  const reviewing = build.step === "review" || (q.final === "1" && build.step === "next" && canFinish);
  const contractTitle = (name: string) => CONTRACT_TEMPLATES.find((c) => c.name === name)?.title[locale] ?? name;
  const figures = kpis.map((k) => ({ key: k.key, name: k.name }));
  const day = (d: string) => new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`));
  const num = (v: number | null, unit = "") => (v === null ? "–" : `${f.num(v)}${unit ? ` ${unit}` : ""}`);
  const c = { x, t, locale, figures, num, day, contractTitle };
  // A main journey's stage with enough before it may become where the ways in meet: what comes before, a way in.
  const splitAt = (i: number) => (current && !current.leadsInto && i >= JOURNEY_BUILD.entryMinStages ? { who: cast?.who ?? "", doors: view0.journeys.some((j) => j.leadsInto) } : undefined);
  const pictureOf = (st: (typeof stages)[number]) => (st.picture ? `/api/files/${st.picture.id}` : null);
  // Ways in: short journeys that lead into a stage of a journey of its own. Which lead into the journey looked at,
  // and where the one looked at leads.
  const entries = current && !current.leadsInto ? view0.journeys.filter((j) => j.leadsInto && stages.some((st) => st.key === j.leadsInto)) : [];
  const into = current?.leadsInto ? view0.stages.find((st) => st.key === current.leadsInto) : undefined;
  const intoJourney = into ? view0.journeys.find((j) => j.key === into.journeyKey) : undefined;
  // The chips name the main journeys; ways in are found on their main journey and shown after it while open.
  const mains = view0.journeys.filter((j) => !j.leadsInto || !view0.stages.some((st) => st.key === j.leadsInto));
  // The first crumb: the main journey, or for a way in the main journey it leads into.
  const root = current && (current.leadsInto ? intoJourney ?? current : current);

  const month = new Date().toISOString().slice(0, 7);
  /** The form that sets a path: in the header for any figure, or beside one figure (`kpi`) with it chosen. */
  const pathDialog = (kpi?: string) => (
    <NewDialog key={kpi ?? "new"} label={kpi ? x.paths.setFor : x.paths.add} quiet={Boolean(kpi)} close={t.common.close}>
      {figures.length === 0 ? <p className="text-sm text-mute">{x.paths.noKpis}</p> : (
        <ActionForm action={setKpiPath} success={t.common.saved} stay className="flex flex-col gap-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">{x.paths.fKpi}<select name="kpi" defaultValue={kpi} className="field">{figures.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}</select></label>
            <label className="flex flex-col gap-1">{x.paths.fScenario}<select name="scenario" defaultValue="base" className="field">{KPI_SCENARIOS.map((sc) => <option key={sc} value={sc}>{x.paths.scenario[sc]}</option>)}</select></label>
            <label className="flex flex-col gap-1">{x.paths.fFrom}<input name="from" type="month" required defaultValue={month} className="field" /></label>
            <label className="flex flex-col gap-1">{x.paths.fTo}<input name="to" type="month" required defaultValue={month} className="field" /></label>
            <label className="flex flex-col gap-1">{x.paths.fStart}<input name="start" inputMode="decimal" required className="field" /></label>
            <label className="flex flex-col gap-1">{x.paths.fEnd}<input name="end" inputMode="decimal" required className="field" /></label>
          </div>
          <p className="text-xs text-mute">{x.paths.rampHint}</p>
          <Reason label={t.common.reason} />
          <div><button className="btn-primary">{x.paths.save}</button></div>
        </ActionForm>
      )}
    </NewDialog>
  );
  const newPath = pathDialog();

  // The journey coach is the advisor in a conversation of its own: offered where the platform has a model for it.
  const coach = Boolean(advisorSetup());
  /**
   * How to begin, as one card with one thing to do: the coach where there is one (the most guided way), or telling
   * it once. The other ways stand below it as one quiet line, and choosing one puts it in the coach's place.
   */
  const way = q.tell === "1" || !coach ? "tell" : "coach";
  const others = [
    way !== "coach" && coach ? <CoachButton key="coach" label={x.intro.coach} quiet /> : null,
    way !== "tell" ? <Link key="tell" href="/journey?tell=1" className="underline underline-offset-4 hover:text-ink">{x.intro.tellOnce}</Link> : null,
    <Link key="example" href={example ? "/journey#examples" : "#examples"} className="underline underline-offset-4 hover:text-ink">{x.intro.adoptLink}</Link>,
  ].filter(Boolean);
  const startButtons = (
    <section className="card flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">{x.intro.title}</h2>
        {way === "coach" && <p className="text-sm text-mute">{x.intro.lead}</p>}
      </div>
      {way === "coach" ? (
        <div className="flex flex-col items-start gap-2">
          <CoachButton label={x.intro.coach} />
          <p className="text-sm text-mute">{x.intro.coachHint}</p>
        </div>
      ) : <TellCard x={x} t={t} bare />}
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-sm text-mute">
        <span>{x.intro.or}</span>
        {others}
      </p>
    </section>
  );

  // An example story, from the intro or the workshop: read-only, with the way back.
  if (example) {
    return (
      <Page title={x.title} hint={x.hint}>
        <div className="flex flex-col gap-6">
          <Link href={told ? "/journey?examples=1" : "/journey"} className="self-start text-sm text-mute underline underline-offset-4 hover:text-ink">← {x.intro.back}</Link>
          {!told && (
            // While nothing is told, an example may be the starting point: its scenes become the company's own, to change.
            <section className="card flex flex-wrap items-center justify-between gap-3 text-sm">
              <p className="max-w-md text-mute">{x.intro.adoptHint}</p>
              <ActionForm action={adoptJourneyExample}>
                <input type="hidden" name="example" value={example.key} />
                <button className="btn-primary">{x.intro.adopt}</button>
              </ActionForm>
            </section>
          )}
          <ExampleBoard example={example} locale={locale} x={x} />
          {!told && startButtons}
        </div>
      </Page>
    );
  }

  const exampleList = (
    <section id="examples" className="flex scroll-mt-6 flex-col gap-3">
      <h2 className="text-xs uppercase tracking-wider text-mute">{x.intro.examples}</h2>
      <Board>
        {examples.map((e) => (
          <Tile key={e.key} n={1} name={e.company[locale]} scene={{ doing: e.title[locale] }} picture={examplePicture(e.key, 1, locale)} href={`/journey?example=${e.key}`} foot={<><p className="text-sm"><span className="text-mute">{x.intro.sells}: </span>{e.product[locale]}</p><p className="mt-1 text-mute">{e.title[locale]} · {x.intro.stages(e.stages.length)}</p></>} />
        ))}
      </Board>
    </section>
  );

  // All examples, from the link beside the journeys: for a company whose own story is under way.
  if (q.examples === "1" && told) {
    return (
      <Page title={x.title} hint={x.hint}>
        <div className="flex flex-col gap-6">
          <Link href="/journey" className="text-sm text-mute underline underline-offset-4 hover:text-ink">← {x.intro.own}</Link>
          {exampleList}
        </div>
      </Page>
    );
  }

  // The first visit: what this is, how it goes, finished stories to look at, and the two ways to begin.
  if (!told && !q.v && !q.j) {
    return (
      <Page title={x.title} hint={x.hint}>
        <div className="flex flex-col gap-8">
          {startButtons}
          {exampleList}
        </div>
      </Page>
    );
  }

  const selected = view === "scenes" ? stages.find((st) => st.key === q.s) : undefined;
  const rootHere = root?.key === current?.key && !selected;
  // Pictures being drawn right now for this journey, if any: the overview shows it on the row and on each tile.
  const run = current ? journeyDrawing(workspace.id, current.key) : null;
  const busy = run !== null && run.done < run.total && !run.failed;
  const furthestBelow = stages.find((st) => st.key === view0.furthestBelow)?.name ?? null;
  // Where they first buy: the first stage whose signal says so.
  const buyingAt = stages.find((st) => st.signalStrength === "buying")?.key;
  /** Under a scene: the ways in that lead here, whether they buy here, its figure with its month, and what works on it. */
  const figureFoot = (st: (typeof stages)[number]) => {
    const doors = entries.filter((e) => e.leadsInto === st.key).length;
    const objects = st.objects.reduce((m, o) => m + o.count, 0);
    const work = [objects ? x.board.objects(objects) : "", st.projects.length ? x.board.projects(st.projects.length) : "", st.tasks.length ? x.board.tasks(st.tasks.length) : ""].filter(Boolean).join(" · ");
    if (!doors && st.key !== buyingAt && !st.kpi && !work) return undefined;
    return (
      <span className="flex flex-col gap-1">
        {doors > 0 && <span className="flex items-center gap-1 text-accent"><DoorOpen size={12} aria-hidden />{x.entries.badge(doors)}</span>}
        {st.key === buyingAt && <span className="text-warn">{x.board.buying}</span>}
        {work && <span className="text-mute">{work}</span>}
        {st.kpi && <Reading k={st.kpi} kpis={kpis} num={num} x={x} />}
      </span>
    );
  };
  return (
    <Page title={x.title} hint={view === "paths" ? x.paths.hint : x.hint} action={view === "paths" ? newPath : undefined}>
      {/* One row says where one is and switches the view: the way there on the left (journey › way in › scene),
          the views on the right. What changes a journey belongs to the journey's own card below, not to this row. */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm" aria-label={x.journeys.label}>
          {/* The first level is the overview of every journey: one menu to switch, add one or see the examples. */}
          {begun && (
            <Dropdown summary={<summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md border border-line bg-panel px-2 py-1 text-mute hover:text-ink [&::-webkit-details-marker]:hidden" title={x.journeys.menu}><Route size={14} aria-hidden />{x.journeys.all}<ChevronDown size={14} aria-hidden /></summary>}>
              <div className="absolute left-0 top-full z-20 mt-1 flex w-64 flex-col gap-0.5 rounded-xl border border-line bg-panel p-1.5 shadow-xl">
                {/* Each main journey with its ways in below it, so the one looked at is always in the list and checked. */}
                {mains.flatMap((m) => [m, ...view0.journeys.filter((j) => j.leadsInto && m.stages.some((st) => st.key === j.leadsInto))]).map((j) => (
                  <Link key={j.key} href={`/journey?j=${encodeURIComponent(j.key)}&v=scenes`} className={`flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-bg ${j.leadsInto && !mains.includes(j) ? "pl-6" : ""} ${j.key === current?.key ? "text-ink" : "text-mute"}`}>
                    <Check size={14} className={`shrink-0 ${j.key === current?.key ? "" : "invisible"}`} aria-hidden />
                    {j.leadsInto && !mains.includes(j) && <DoorOpen size={13} className="shrink-0 text-accent" aria-hidden />}
                    <span className="truncate">{j.name}</span>
                  </Link>
                ))}
                <div className="my-1 border-t border-line" />
                <Link href="/journey?examples=1" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-mute hover:bg-bg hover:text-ink"><BookOpen size={14} aria-hidden />{x.intro.seeExamples}</Link>
              </div>
            </Dropdown>
          )}
          {root && (
            <>
              {begun && <ChevronRight size={14} className="text-mute" aria-hidden />}
              {rootHere ? <span className="px-1.5 font-medium text-ink">{root.name}</span>
                : <Link href={`/journey?j=${encodeURIComponent(root.key)}&v=${view === "paths" ? "scenes" : view}`} className="rounded-md px-1.5 py-0.5 text-mute underline decoration-line underline-offset-4 hover:bg-panel hover:text-ink hover:decoration-ink" title={x.journeys.toMain}>{root.name}</Link>}
            </>
          )}
          {current?.leadsInto && intoJourney && view !== "paths" && (
            <>
              <ChevronRight size={14} className="text-mute" aria-hidden />
              {selected ? <Link href={at("scenes")} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-mute underline decoration-line underline-offset-4 hover:bg-panel hover:text-ink hover:decoration-ink"><DoorOpen size={13} aria-hidden />{current.name}</Link>
                : <span className="inline-flex items-center gap-1 px-1.5 font-medium text-ink"><DoorOpen size={13} aria-hidden />{current.name}</span>}
            </>
          )}
          {selected && (
            <>
              <ChevronRight size={14} className="text-mute" aria-hidden />
              <span className="font-medium text-ink">{selected.name}</span>
            </>
          )}
        </nav>
        {!selected && (
          <nav className="inline-flex rounded-lg border border-line bg-panel p-1 text-sm">
            {VIEWS.map((v) => (
              <Link key={v} href={at(v)} aria-current={v === view ? "true" : undefined} className={`rounded-md px-3 py-1 ${v === view ? "bg-bg text-ink" : "text-mute hover:text-ink"}`}>{x.view[v]}</Link>
            ))}
          </nav>
        )}
      </div>
      {view === "paths" ? <Paths x={x} workspaceId={workspace.id} stages={stages} num={num} month={f.month} setPath={(kpi) => pathDialog(kpi)} /> : (
        <div className="flex flex-col gap-8">
          {/* The journey looked at, as one card: what it is, whom it follows, how far it is told, and the one way to change it. */}
          {current && !selected && (stages.length > 0 || build.step !== "cast") && (
            <section className={`card flex flex-col gap-2 text-sm ${furthestBelow ? "border-warn" : ""}`} aria-label={current.name}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <h2 className="flex items-center gap-1.5 text-base font-medium">{current.leadsInto && <DoorOpen size={15} className="text-accent" aria-hidden />}{current.name}</h2>
                  {into && intoJourney && <p className="text-mute">{x.entries.kind} · <Link href={`/journey?j=${encodeURIComponent(intoJourney.key)}&v=scenes&s=${encodeURIComponent(into.key)}`} className="text-accent hover:underline">{x.entries.into(into.name)}</Link></p>}
                </div>
              </div>
              {build.step !== "cast" && (cast?.who ? <p><span className="text-mute">{x.build.castEdit}: </span>{cast.who}</p> : <p className="text-warn">{x.build.castMissing}</p>)}
              {stages.length > 0 && <p className="text-mute">{x.status(stages.length, stages.filter((st) => st.evidence === "assumed").length, furthestBelow)}</p>}
              {/* How the business grows: the coach goes over inflow, flow and the loop and settles the few figures that decide it. */}
              {coach && stages.length > 0 && !current.leadsInto && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-2">
                  <CoachButton quiet growth label={x.growth.button} start={x.growth.start} />
                  <span className="text-xs text-mute">{x.growth.hint(view0.stages.filter((st) => st.kpi).length)}</span>
                </div>
              )}
            </section>
          )}
          {view === "scenes" && !selected && <Build ctx={ctx} journey={current} x={x} t={t} final={q.final === "1"} href={(extra) => at("scenes", extra)} />}
          {view === "scenes" ? (
            <>
              {selected && (() => {
                const at_ = stages.indexOf(selected);
                const prev = stages[at_ - 1], next = stages[at_ + 1];
                const link = (st: (typeof stages)[number]) => at("scenes", `s=${encodeURIComponent(st.key)}`);
                return (
                <>
                <section className="card flex flex-col gap-4" id="stage">
                  <KeyNav prev={prev ? link(prev) : null} next={next ? link(next) : null} />
                  <nav className="flex items-center justify-between gap-2 text-sm" aria-label={x.stageNav.label}>
                    {prev ? <Link href={link(prev)} className="btn min-w-0 px-2 py-1" title={x.stageNav.keys}>← <span className="truncate">{prev.name}</span></Link> : <span />}
                    <span className="shrink-0 tabular-nums text-mute">{x.stageNav.of(at_ + 1, stages.length)}</span>
                    {next ? <Link href={link(next)} className="btn min-w-0 px-2 py-1" title={x.stageNav.keys}><span className="truncate">{next.name}</span> →</Link> : <span />}
                  </nav>
                  <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                    <Tile n={stages.indexOf(selected) + 1} name={selected.name} scene={selected.scene} picture={pictureOf(selected)} />
                    <SceneFacts x={x} scene={selected.scene} />
                  </div>
                  <PromptPanel ctx={ctx} st={selected} x={x} />
                  <div className="flex flex-wrap items-center gap-2">
                    <UploadButton t={{ upload: selected.picture ? x.build.replace : x.build.upload, uploaded: x.build.uploaded, uploadFailed: x.build.uploadFailed }} about={{ kind: "stage", key: selected.key }} small />
                    <AskToLook x={x} stage={selected} />
                    {coach && <CoachButton small growth label={x.growth.stage} start={x.growth.stageStart(selected.name)} />}
                  </div>
                  <div className="border-t border-line pt-4"><StageBody st={selected} place={stages.indexOf(selected) + 1} c={c} split={splitAt(stages.indexOf(selected))} /></div>
                </section>
                </>
                );
              })()}
              {!selected && stages.length > 0 && (() => {
                // How many of the scenes have their picture, and the one step that draws the rest.
                const pics = stages.filter((st) => st.picture).length;
                const lacking = stages.filter((st) => !st.picture && sceneReady(st.scene)).length;
                if (!lacking && !busy && !run?.failed) return null;
                return (
                  <section className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-3 text-sm">
                    <span className="font-medium">{x.pictures.count(stages.length, pics)}</span>
                    {busy && run ? (
                      <span className="flex flex-1 items-center gap-2 text-mute" role="status">
                        <Loader2 size={16} className="shrink-0 animate-spin text-accent" aria-hidden />
                        <span>{x.pictures.drawing(run.done, run.total)}</span>
                        <span className="ml-auto h-1.5 w-24 overflow-hidden rounded-full bg-line" aria-hidden><span className="block h-full rounded-full bg-accent transition-all" style={{ width: `${Math.round((run.done / run.total) * 100)}%` }} /></span>
                        <LiveRefresh seconds={4} />
                      </span>
                    ) : lacking > 0 && (imagesAvailable() ? (
                      <ActionForm action={drawJourneyPictures} success={x.pictures.started}>
                        {current && <input type="hidden" name="journey" value={current.key} />}
                        <button className="btn-primary">{x.pictures.drawAll(lacking, lacking * CREDITS.uses.journey_picture)}</button>
                      </ActionForm>
                    ) : <span className="text-mute">{x.pictures.own}</span>)}
                    {run?.failed && <span className="text-danger">{run.failed}</span>}
                  </section>
                );
              })()}
              {!selected && entries.length > 0 && (
                <EntryGroup x={x} entries={entries.map((e) => {
                  // Its figure: the one counted where they meet the company, the last stage of the way in with one.
                  const k = [...e.stages].reverse().find((st) => st.kpi)?.kpi ?? null;
                  const campaigns = e.stages.reduce((n, st) => n + st.objects.reduce((m, o) => m + o.count, 0), 0);
                  const projects = e.stages.reduce((n, st) => n + st.projects.length, 0);
                  return {
                    key: e.key, name: e.name, into: stages.find((st) => st.key === e.leadsInto)?.name ?? "",
                    stages: e.stages.map((st) => ({ key: st.key, name: st.name, picture: pictureOf(st) })),
                    figure: k ? <Reading k={k} kpis={kpis} num={num} x={x} /> : null,
                    working: campaigns + projects > 0 ? x.entries.working(campaigns, projects) : null,
                  };
                })} />
              )}
              {!selected && <Board>
                {stages.map((st, i) => (
                  <Tile
                    key={st.key}
                    n={i + 1}
                    name={st.name}
                    scene={st.scene}
                    picture={pictureOf(st)}
                    drawing={busy && !st.picture && sceneReady(st.scene) ? x.pictures.tile : undefined}
                    href={at("scenes", `s=${encodeURIComponent(st.key)}`)}
                    foot={reviewing ? <AskToLook x={x} stage={st} /> : figureFoot(st)}
                  />
                ))}
              </Board>}
              {!selected && stages.length < 2 && exampleList}
            </>
          ) : (
            <Group title={x.view.list}>
              {stages.map((st, i) => (
                <Row key={st.key} title={`${i + 1}. ${st.name}`} sub={st.scene.says || st.signal || st.need} right={st.kpi ? <span className={`tabular-nums ${tone(standing(st.kpi))}`}>{num(st.kpi.value, st.kpi.unit)}{st.kpi.target !== null && <span className="ml-1 text-xs text-mute">/ {num(st.kpi.target)}</span>}</span> : st.evidence === "assumed" ? <span className="text-xs text-mute">{x.evidence.assumed}</span> : undefined}>
                  <div className="mb-4 flex flex-col gap-3">
                    <SceneFacts x={x} scene={st.scene} wide />
                    <div><AskToLook x={x} stage={st} /></div>
                  </div>
                  <StageBody st={st} place={i + 1} c={c} split={splitAt(i)} />
                </Row>
              ))}
            </Group>
          )}
        </div>
      )}
    </Page>
  );
}
