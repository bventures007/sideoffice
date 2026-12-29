# Rule 33: The customer journey is a structure of the platform, not a contract.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

33. **The customer journey is a structure of the platform, not a contract.** Contracts are for what differs from
business to business (an order, a stock, a newsletter issue); what every business has in the same shape and
the platform itself must read, show or count is a table of its own, like accounts and projects. The customer
journey ("Kundenweg" in German, a stage is a "Station"; `journeys`, `journey_stages`, page `/journey` in the
group "Direction", tools `journey_*`) is one real customer's story, told as stages in order, each a scene one
could draw (`scene`: where, doing, with, says, sees; `JOURNEY_SCENE`) with what they need, what the company
offers, the signal that shows the next stage and what it says to sales (`signalStrength`: interest, contact,
buying), what holds them back, whether it is seen or only assumed (`evidence`), the KPI that measures the
stage into the next one (`kpiKey`, the one paths are worked out with) and any further KPIs watched there
(`kpiKeys`, up to `JOURNEY_MAX_FIGURES`). A company tells one journey per side it has (`journeys`, up to
`JOURNEY_MAX_JOURNEYS`): most need one; a marketplace or a business whose partners deliver tells the guest's,
the restaurant's and the courier's apart, each with its own main character (`journeys.cast`) and a template
that only suggests stages (`journeys.template`, library `src/core/journey-templates.ts`, "free" suggests none).
People who decide along with the customer are not a journey; they appear in the scenes. The different reasons
people come are ways in: short journeys (template `entry`, at least `JOURNEY_BUILD.entryMinStages` stages) with
their own main character, told up to where they meet the company, each leading into a stage of a journey of its
own (`journeys.leadsInto`, checked in `journeySave`: never into itself or into another way in; a stage a way in
leads into is not taken out). The kinds of customers are ways in, and the main journey begins where they meet
(usually the first try or sign-up) and is the same for everyone from there: even with one kind of customer, their
life before and their search are a way in; the coach and `map_journey` tell it that way. The page shows them above the main journey, framed apart (`EntryGroup`), each with the figure of its last
stage (how many come through that reason) and what works on it; under every scene its KPI against this month's
target and its change over 30 days (`Reading`, numbers only; the line is on the opened stage), counting and comparing only, so the scenes are also the control room
and there is no view of its own for the numbers; research,
also with an AI chat, is a scene within a way in. Never add levels
below a stage (phases, sub-steps): what happens within a moment belongs in its scene, another side in another
journey. A stage belongs to one journey for good (`journeyKey`), with one exception the human makes: the beginning
of a main journey becomes a way in that leads into the stage where the shared path begins (`journeySplit`, the
stages keep their keys, scenes and pictures, other ways in may be led there too); its key is unique across all of them (a
new stage named like one elsewhere gets a key of its own), so `stage` refs stay unambiguous. Human and agent
set journeys (`ops.journeySave`, tool `journey_define`; the first is made on the way when a stage or main
character is saved without one), stages (`ops.journeyStageSave`; `position` moves one within its journey and
the journal keeps the order before and after; in a scene only the questions given change) and main
characters (`ops.journeyCastSave`); only the human removes a journey, and only an empty one (`journeyRemove`); the agent only proposes to take a stage out (`journey_remove`,
`ops.journeyStageRemovePropose`, done in `itemResolve` as a `setupChange`).
**Pictures.** `ops.journeyScenePrompt` writes the prompt for a stage (`messages.journeyPrompt`: the style, the main character and the others who come back (`cast.others`: a partner, a pet, each with a fixed look) word for word the same for every stage,
then the scene, all within the stage's own journey; English, with the words in the picture in the company's
language) for any image AI, and the
picture comes back as a file on the stage's key (`files.refs` kind `stage`, checked in `fileRefs`); the newest
raster file on a stage is its picture. Keep the prompt one template for every company: its sameness is what
makes a journey's pictures one set. The human may have it drawn here (`ops.journeyPicture`, OpenAI's image
API in `src/lib/images.ts` with the operator's `OPENAI_API_KEY`, model `IMAGE_MODEL`): credits
(`CREDITS.uses.journey_picture`) are asked before, the call is made outside any action, and the file, the
booking and `journey.picture_made` (prompt in full, model) are written after; no reference picture is sent
(it pulled the model away from the scene); nothing is booked when nothing was drawn, and a sandbox never draws
(`noWayOut`). The overview counts the scenes with a picture and draws all missing ones in one step
(`journeyPicturesAll`: credits for all asked first, a few at a time in the background, `journeyDrawing`
says how far); a story is not finished while its pictures are missing. The platform never draws anything else, and never on its own.
**The story is built one stage at a time** in the workshop, a card above the scenes (`?v=scenes`, per journey
with `?j=`; a scene opens on its own with `&s=`), and where it
stands is read off what is there (`ops.journeyBuild`, never a stored tick; `typical` is what the template
suggests next; each step is told with the coach or once in one's own words for the co-founder, never in a form of
the workshop's own, rule 39): the main character; the scene of the first stage the human
has not said fits; looking at it with its prompt and picture until the human says it fits (`journeyConfirm`,
`journey_stages.confirmedAt`, human only); a look over the whole story after every `JOURNEY_BUILD.reviewEvery`
stages that fit (`journeyReview`, journalled `journey.reviewed` with the journey and its stages, human only); the next stage;
and from `JOURNEY_BUILD.minStages` on, the end after one last look (`journeyReview` with `complete`). A stage
added later opens it again. The first visit shows finished stories of invented companies, each a company that
sells one product (`src/core/journey-examples.ts`, the photography channel of the public pages first, then ordered by how well the kind of business fits, pictures in
`public/journey-examples/<key>-<n>.<locale>.webp`; the demo companies have stories of their own in
`demo-stories.ts`) and two ways in: telling it once in one's own words, which becomes a task for the co-founder that takes it
apart into the main journey, the ways in and their scenes (`journeyStart` with the story, skill `map_journey`;
`journeyStartOpen` says while it waits), a conversation with the journey coach (rule 34), or, while no stage is told, an example taken over as
a draft (`journeyAdopt`: its stages and ways in as assumptions, without its pictures, the founder's own main character kept). A
company built by `hire` already has the first journey with its main character, so the intro is shown until a stage exists, not a journey. Either way the human says of each scene
whether it fits; with the coach that yes is their click on the outline it summed up with them (`journeySettle`: the
scenes count as fitting and the story as told, journalled as the advisor with the conversation as cause; outlines from
before are settled once at start-up by `journeyCoachSettle` in `src/instrumentation.ts`). Whether a scene is good is never judged by the platform.
An object of any contract belongs to a stage by a field `stage` with its key (`SHARED_REF_PATHS`, like
`project`), and the journey counts them through `record_refs`; a project names its stage in `projects.stage`
(`projectSave`, `projectSetStage`). What works on a stage has no limit. The library contracts `campaign` and
`experiment` are offered to every collection and declare `stage`; a company's own contract needs no such field
to use it. An opened stage shows what drives it first (its figures, its projects, the open tasks asked for it,
the objects on it) and its description only behind a click. From the stage the human adds a project, a figure
(`journeyStageAddKpi`) or a task for the co-founder (`journeyTask`, refs the stage; `journeyFeedback` asks it
to look at a scene); campaigns and experiments are made by the co-founder from such a task, never through a
form per contract.
**Counted figures.** A KPI may be counted by the office itself (`kpis.counts`: the objects of one contract whose plain
field holds one of some values, `kpi_define` with `counts`): `kpiRecount` writes its value after every save and
removal of that contract, and a value reported for it is refused. Every value says where it came from
(`kpi_values.origin`: counted, imported, reported, with `actor`), shown on the KPI's row.
**KPI paths** (`kpi_targets`: KPI × month × worst, base, best) say where a figure should stand month by month,
worked out backwards from the plan's goal. Only the human sets one (`ops.kpiTargetsSet`, refused for an agent;
on the page as a straight line, `kpiRamp`); the agent proposes a whole set as one approval
(`kpi_targets_propose`, `ops.kpiTargetsPropose`). Both check first (`checkTargets`: months within `KPI_PATH`,
known KPIs, and per month worst never better than base nor base better than best by the KPI's direction).
This month's base case is the KPI's target wherever a target is read (`kpiOverview`, `deskBoard`, the
briefing, `experience`), and `kpis.target` (`ownTarget`) holds only in months without a path. Where a value
stands against its band is `bandStanding`; `journeyView` names the stage furthest below its path and the
briefing hands the journey over. The platform counts and compares; working the paths out is the agent's.
