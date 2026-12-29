import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { CopyText } from "@/components/CopyText";
import { UploadButton } from "@/components/UploadButton";
import { JOURNEY_TEXT, advisorSetup, journeyBuild, journeyScenePrompt, journeyStartOpen, type Ctx as OpsCtx } from "@/core/ops";
import { CREDITS } from "@/core/plans";
import { imagesAvailable } from "@/lib/images";
import type { Dict } from "@/i18n";
import { askSceneFeedback, confirmJourneyStage, drawStagePicture, reviewJourney, startJourney } from "../actions";
import { VoiceField } from "@/components/Voice";
import { SceneFacts, Tile, type Journey, type Stage, type X } from "./parts";
import { CoachButton } from "./Coach";

const pictureOf = (st: Stage) => (st.picture ? `/api/files/${st.picture.id}` : null);

/**
 * The picture of a stage: drawn here for credits where the server has an image service, and the prompt, ready to
 * copy into an AI of one's own, with what is still empty in the scene.
 */
export async function PromptPanel({ ctx, st, x, open = false }: { ctx: OpsCtx; st: Stage; x: X; open?: boolean }) {
  const b = x.build;
  const { prompt, missing } = await journeyScenePrompt(ctx, st.key);
  const names = missing.map((q) => (q === "cast" ? b.castEdit : x.scene[q]));
  const draw = imagesAvailable();
  return (
    <div className="flex flex-col gap-2">
      {draw && (
        <ActionForm action={drawStagePicture} success={b.drawn} className="flex flex-wrap items-center gap-3 text-sm">
          <input type="hidden" name="key" value={st.key} />
          <button className="btn">{st.picture ? b.redraw(CREDITS.uses.journey_picture) : b.draw(CREDITS.uses.journey_picture)}</button>
          <span className="text-xs text-mute">{b.drawHint}</span>
        </ActionForm>
      )}
      {draw && names.length > 0 && <p className="text-sm text-warn">{b.missing} {names.join(", ")}</p>}
      <details open={open && !draw} className="rounded-xl border border-line bg-panel p-3 text-sm">
        <summary className="cursor-pointer font-medium">{draw ? b.promptOwn : b.prompt}</summary>
        <p className="mt-2 text-mute">{b.promptHint}</p>
        {!draw && names.length > 0 && <p className="mt-2 text-warn">{b.missing} {names.join(", ")}</p>}
        <div className="mt-3"><CopyText value={prompt} copy={b.copy} copied={b.copied} /></div>
      </details>
    </div>
  );
}

/**
 * Telling the story once, in the founder's own words: the co-founder takes it apart into the main journey, the
 * ways in and their scenes (`journeyStart` with the story, skill map_journey); the founder only says whether each fits.
 */
export function TellCard({ x, t, bare = false }: { x: X; t: Dict; /** Inside another card: no frame and no heading of its own. */ bare?: boolean }) {
  const i = x.intro;
  return (
    <section className={bare ? "flex flex-col gap-3" : "card flex flex-col gap-3"}>
      {!bare && <h2 className="text-lg font-medium">{i.tellTitle}</h2>}
      <p className="text-sm text-mute">{i.tellHint}</p>
      <ActionForm action={startJourney} success={i.sent} className="flex flex-col gap-3">
        <VoiceField name="story" multiline rows={6} required maxLength={JOURNEY_TEXT.story} placeholder={i.tellPh} t={t.voice} className="field min-h-40 text-base leading-relaxed" />
        <div><button className="btn-primary">{i.tellSend}</button></div>
      </ActionForm>
    </section>
  );
}

/** While the co-founder works the story out: since when, and that the scenes will come here. */
async function TellPending({ ctx, x }: { ctx: OpsCtx; x: X }) {
  const open = await journeyStartOpen(ctx.workspaceId);
  if (!open) return null;
  const since = new Intl.DateTimeFormat(ctx.locale === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(open.since);
  return <p className="rounded-xl border border-dashed border-accent bg-panel p-3 text-sm">{x.intro.tellPending(since)}</p>;
}

/**
 * The workshop's one thing to do, as a card above the scenes, read off what is there (`ops.journeyBuild`): the main
 * character and each scene are told with the coach (or once in one's own words, for the co-founder to take apart);
 * look at a scene with its picture and say it fits, or ask the co-founder to look at it again; every few stages look
 * over the whole story; end the story when it reaches the first result. Nothing once the story is told.
 */
export async function Build({ ctx, journey, x, t, final, href }: { ctx: OpsCtx; journey: Journey | undefined; x: X; t: Dict; final: boolean; /** The address of this journey's workshop, with what is added to it. */ href: (extra?: string) => string }) {
  const b = x.build;
  const stages = journey?.stages ?? [];
  const state = await journeyBuild(ctx.workspaceId, journey?.key);
  const progress = stages.length > 0 && (
    <div className="flex flex-wrap items-center gap-3 text-sm text-mute">
      <span className="flex gap-1" aria-hidden>{stages.map((st) => <span key={st.key} className={`h-1.5 w-6 rounded-full ${st.confirmedAt ? "bg-accent" : "bg-line"}`} />)}</span>
      <span>{b.progress(state.confirmed, stages.length)}</span>
    </div>
  );

  // While the co-founder works out a story told once, that is said instead.
  const fresh = stages.length === 0 && (state.step === "cast" || state.step === "scene");
  const pending = fresh ? await journeyStartOpen(ctx.workspaceId) : null;

  // Telling the story is the coach's, or the co-founder's from the story told once (rule 39): the workshop offers
  // no form of its own for the main character or a scene.
  const coach = Boolean(advisorSetup());
  const toCoach = (title: string) => (
    <div className="flex flex-col gap-6">
      {progress}
      {pending ? <TellPending ctx={ctx} x={x} /> : (
        <section className="card flex flex-col gap-3">
          <h2 className="text-lg font-medium">{title}</h2>
          <p className="text-sm text-mute">{b.coachOn}</p>
          {coach && <div><CoachButton label={x.intro.coach} /></div>}
          <TellCard x={x} t={t} bare />
        </section>
      )}
    </div>
  );

  if (state.step === "cast") return toCoach(journey && journey.position > 0 ? x.journeys.castTitle(journey.name) : b.castTitle);

  const waiting = state.stage ? stages.find((st) => st.key === state.stage) : undefined;
  const place = waiting ? stages.indexOf(waiting) + 1 : stages.length + 1;

  // Looking over the whole story: after every few stages, and once more before it counts as told.
  const canFinish = "canFinish" in state && state.canFinish === true;
  if (state.step === "review" || (final && state.step === "next" && canFinish)) {
    const last = state.step !== "review";
    const questions = last ? b.finalQuestions : b.reviewQuestions;
    return (
      <div className="flex flex-col gap-6">
        {progress}
        <section className="card flex flex-col gap-3">
          <h2 className="text-lg font-medium">{last ? b.finalTitle : b.reviewTitle}</h2>
          {!last && <p className="text-sm text-mute">{b.reviewHint(stages.length)}</p>}
          <ul className="list-disc space-y-1 pl-5 text-sm">{questions.map((q) => <li key={q}>{q}</li>)}</ul>
          <div className="flex flex-wrap items-center gap-2">
            <ActionForm action={reviewJourney} success={t.common.saved}>
              <input type="hidden" name="complete" value={last ? "1" : "0"} />
              {journey && <input type="hidden" name="journey" value={journey.key} />}
              <button className="btn-primary">{last ? b.finalOk : b.reviewOk}</button>
            </ActionForm>
            {last && <Link href={href()} className="btn">{b.notYet}</Link>}
          </div>
        </section>
      </div>
    );
  }

  if (state.step === "scene" || state.step === "next") {
    const finish = state.step === "next" && "canFinish" in state && state.canFinish && (
      <p className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-bg p-3 text-sm">
        <Link href={href("final=1")} className="btn-primary">{b.finish}</Link>
        <span className="text-mute">{b.finishHint(state.minStages)}</span>
      </p>
    );
    return (
      <div className="flex flex-col gap-6">
        {finish}
        {toCoach(state.step === "next" && stages.length > 0 ? b.nextTitle(place) : b.sceneTitle(place))}
      </div>
    );
  }

  if (state.step === "look" && waiting) {
    return (
      <div className="flex flex-col gap-6">
        {progress}
        <section className="card flex flex-col gap-4">
          <h2 className="text-lg font-medium">{b.lookTitle(place, waiting.name)}</h2>
          <p className="text-sm text-mute">{b.lookHint}</p>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Tile n={place} name={waiting.name} scene={waiting.scene} picture={pictureOf(waiting)} />
            <SceneFacts x={x} scene={waiting.scene} />
          </div>
          <PromptPanel ctx={ctx} st={waiting} x={x} open={!waiting.picture} />
          <div className="flex flex-wrap items-center gap-2">
            <ActionForm action={confirmJourneyStage} success={t.common.saved}>
              <input type="hidden" name="key" value={waiting.key} />
              <button className="btn-primary">{b.fits}</button>
            </ActionForm>
            {/* From the least number of stages on, the scene that fits may be the last: straight to the last look. */}
            {stages.length >= state.minStages && stages.filter((st) => !st.confirmedAt).length === 1 && (
              <ActionForm action={confirmJourneyStage} success={t.common.saved}>
                <input type="hidden" name="key" value={waiting.key} />
                <input type="hidden" name="end" value="1" />
                <button className="btn">{b.fitsDone}</button>
              </ActionForm>
            )}
            <UploadButton t={{ upload: waiting.picture ? b.replace : b.upload, uploaded: b.uploaded, uploadFailed: b.uploadFailed }} about={{ kind: "stage", key: waiting.key }} small />
            <ActionForm action={askSceneFeedback} success={b.feedbackSent}>
              <input type="hidden" name="key" value={waiting.key} />
              <button className="btn px-2 py-1 text-xs">{b.feedback}</button>
            </ActionForm>
          </div>
        </section>
      </div>
    );
  }

  return null;
}
