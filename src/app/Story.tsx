import { existsSync } from "node:fs";
import path from "node:path";
import { Fragment } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Inbox,
  NotebookPen,
  Plug,
  Plus,
  Star,
} from "lucide-react";
import { DemoSlides } from "./DemoSlides";
import { StoryDemo } from "./StoryDemo";
import { Analytics } from "@/components/Analytics";
import { ArrivalLink } from "@/components/ArrivalLink";
import { StoreLine } from "@/components/MobileApps";
import { PublicFooter, PublicHeader } from "@/components/Public";
import { sourceUrl } from "@/core/source-code";
import { STORIES, STORY_PARAM, type Story } from "@/core/story";
import { getI18n, localePrefix } from "@/i18n";
import { publicMeta } from "@/lib/public";
import { CaseStudy } from "./CaseStudy";
import { ChatLoop } from "./ChatLoop";
import { OfficeViews } from "./OfficeViews";
import { NightPulse } from "./NightPulse";
import { StoryFilm } from "./StoryFilm";
import { StoryPhone } from "./StoryPhone";
import "./landing.css";
import "./home.css";
import "./story.css";
import "./story-site.css";

/** The page's metadata: its own title and description, at its own address. */
export async function storyMeta(story: Story) {
  const { t } = await getI18n();
  const m = t.story[story].meta;
  return publicMeta(STORIES[story], m.title, m.description);
}

/**
 * The film of a story in the page's language, where one has been put in `public/films/<story>.<locale>.mp4` (exported
 * from the film's page, made small for the web), with its first picture beside it as `.jpg`. Without the film the page
 * shows no film and no button to it.
 */
function filmOf(story: Story | "calendar" | "figures", locale: string) {
  const at = (ext: string) => `/films/${story}.${locale}.${ext}`;
  const has = (file: string) => existsSync(path.join(process.cwd(), "public", file));
  return has(at("mp4")) ? { src: at("mp4"), poster: has(at("jpg")) ? at("jpg") : undefined } : null;
}

/** A text with each of the given names in it as a link. */
function linked(text: string, names: [name: string, href: string][]) {
  return text.split(new RegExp(`(${names.map(([name]) => name).join("|")})`)).map((part, i) => {
    const href = names.find(([name]) => name === part)?.[1];
    return href ? <Link key={i} href={href}>{part}</Link> : part;
  });
}

export async function StoryPage({ story }: { story: Story }) {
  const { t, locale } = await getI18n();
  const p = await localePrefix();
  const s = t.story[story];
  const c = t.story.common;
  const h = t.home;
  const names = t.landing.withAi.names;
  // The landing page shows a real company; the other two stories keep the interactive demo.
  const real = story === "control";
  const film = filmOf(story, locale);
  const cta = t.simple.hero.cta;
  const join = `/login?${STORY_PARAM}=${story}`;
  const source = sourceUrl();
  const steps = [Plug, NotebookPen, Inbox];
  const stores = <>{t.mobileApp.title}: <StoreLine t={t} /></>;
  const start = (
    <ArrivalLink className="btn" href={join}>
      {cta}
      <ArrowUpRight size={18} aria-hidden />
    </ArrivalLink>
  );

  return (
    <div className="home so-site">
      <PublicHeader story={story} />
      <main>
        <section className="wrap hero" data-story={story}>
          <div className="pitch">
            <p className="eyebrow">
              <i />
              <span>
                {/* Where it needs two lines, it breaks between its parts. */}
                {s.eyebrow.split(" · ").map((part, i, parts) => (
                  <Fragment key={part}>
                    {i > 0 && " "}
                    <span className="part">{i < parts.length - 1 ? `${part} ·` : part}</span>
                  </Fragment>
                ))}
              </span>
            </p>
            <h1>
              <span className="line">{s.h1[0]}</span>{" "}
              <span className="line">
                {s.h1[1]}
                <span>.</span>
              </span>
            </h1>
            <p className="lead">{s.lead}</p>
            <div className="actions">
              {start}
              <a className="more" href="#demo">
                {h.demoLink}
                <ArrowDown size={16} aria-hidden />
              </a>
            </div>
            <p className="partners">
              {s.note ? (
                linked(s.note, Object.entries(names).map(([agent, name]) => [name, `${p}/with/${agent}`]))
              ) : (
                <>
                  {h.works} <Link href={`${p}/with/grok`}>{names.grok}</Link>,{" "}
                  <Link href={`${p}/with/chatgpt`}>{names.chatgpt}</Link> {h.and}{" "}
                  <Link href={`${p}/with/claude`}>{names.claude}</Link>.
                </>
              )}
            </p>
          </div>
          <div className="cinema" id="film">
            {/* The landing page opens with the silent loop; its own film waits in the journal view below. */}
            {real ? (
              <ChatLoop t={h.loop} locale={locale} />
            ) : film ? (
              <StoryFilm
                key={film.src}
                story={story}
                label={c.film}
                length={c.filmLength}
                src={film.src}
                poster={film.poster}
                alt={s.film.alt}
                href={join}
                action={c.connect}
              />
            ) : (
              <div className="st-phone-col">
                <StoryPhone start={story === "decide" ? "decide" : "pulse"} tabs={t.simple.app.tabs} t={t.story.phone} />
                <p className="h-caption st-center">{c.example}</p>
              </div>
            )}
          </div>
        </section>

        {/* The landing page tries the office out first, with the film to each point, then shows the real company. */}
        {real ? (
          <DemoSlides
            t={h.demo}
            films={(["decide", "heartbeat", "calendar", "figures", "control"] as const).map((k) => {
              const f = filmOf(k, locale);
              return f && { ...f, alt: k === "calendar" ? h.demo.calendarFilm : k === "figures" ? h.demo.figuresFilm : t.story[k].film.alt };
            })}
            watch={c.film}
            stores={stores}
          />
        ) : (
          <StoryDemo t={h.demo} stores={stores} />
        )}

        {real && <OfficeViews t={h.desktop} locale={locale} join={join} action={cta} />}

        {real && <CaseStudy t={h.proof} />}

        {/* Once the code is public: that one can run all of it oneself. */}
        {real && source && (
          <section id="open-source" className="wrap night">
            <div className="center">
              <p className="eyebrow"><i />{t.openSource.nav}</p>
              <h2>{t.openSource.band.title}<span>.</span></h2>
              <p className="lead">{t.openSource.band.lead}</p>
            </div>
            <div className="actions">
              <a href={source} target="_blank" rel="noreferrer" className="btn outline-btn"><Star size={17} aria-hidden />{t.openSource.star}</a>
              <Link href={`${p}/open-source`} className="more">{t.openSource.band.more}<ArrowRight size={17} aria-hidden /></Link>
            </div>
          </section>
        )}

        {/* The invented night stands on the other two stories only: beside the real company it would compete with it. */}
        {!real && (
          <section id="grok" className="wrap night">
            <div className="center">
              <p className="eyebrow">
                <i />
                {h.night.eyebrow}
              </p>
              <h2>
                {h.night.title}
                <span>.</span>
              </h2>
              <p className="lead">{h.night.lead}</p>
            </div>
            <NightPulse t={h.night} />
            <div className="actions">
              <Link href={`${p}/with/grok#setup`} className="btn outline-btn">
                <Plus size={17} aria-hidden />
                {c.add.button}
              </Link>
              <Link href={`${p}/with/grok`} className="more">
                {h.night.link}
                <ArrowRight size={17} aria-hidden />
              </Link>
            </div>
          </section>
        )}

        <section id="ablauf">
          <div className="wrap process">
            <div className="section-top">
              <div>
                <p className="eyebrow">
                  <i />
                  {t.simple.nav.how}
                </p>
                <h2>
                  {h.stepsTitle}
                  <span>.</span>
                </h2>
              </div>
              <Link className="more" href={`${p}/how-it-works`}>
                {h.details}
                <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
            <ol>
              {steps.map((Icon, i) => {
                const [name, text] = h.steps[i];
                return (
                  <li key={name}>
                    <div>
                      <span>0{i + 1}</span>
                      <Icon size={24} aria-hidden />
                    </div>
                    <h3>{name}</h3>
                    <p>{text}</p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        <section className="close">
          <div className="waves" aria-hidden />
          <div className="wrap center">
            <h2>
              {h.close[0]}
              <br />
              {h.close[1]}
              <span>.</span>
            </h2>
            <p className="lead">
              {h.free}
              <br />
              {h.paid}
              <br />
              {h.ownPlan}
            </p>
            <div className="actions">
              {start}
              <Link href={`${p}/pricing`} className="more">
                {h.pricing}
                <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
          </div>
        </section>
      </main>
      <PublicFooter storyPage path={STORIES[story]} />
      <Analytics />
    </div>
  );
}
