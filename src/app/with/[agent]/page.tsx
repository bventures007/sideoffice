import { BRAND } from "@/core/brand";
import Link from "next/link";
import { ArrivalLink } from "@/components/ArrivalLink";
import { notFound } from "next/navigation";
import { Analytics } from "@/components/Analytics";
import { AgentWindow } from "@/components/AgentWindow";
import { PublicFooter, PublicHeader } from "@/components/Public";
import { isWithAgent, WITH_AGENTS, WITH_LOOK } from "@/core/with";
import { getI18n, localePrefix } from "@/i18n";
import { origin } from "@/lib/origin";
import { publicMeta } from "@/lib/public";
import { ArrowDown, ArrowRight, ArrowUp } from "lucide-react";
import { OfficeWindow } from "../../OfficeWindow";
import { StoryPhone } from "../../StoryPhone";
import "../../landing.css";
import "../../home.css";
import "../../story.css";


export function generateStaticParams() {
  return WITH_AGENTS.map((agent) => ({ agent }));
}

export async function generateMetadata({ params }: { params: Promise<{ agent: string }> }) {
  const { agent } = await params;
  if (!isWithAgent(agent)) return {};
  const { t } = await getI18n();
  const x = t.landing.withAi.pages[agent];
  return publicMeta(`/with/${agent}`, `${x.h1} · ${BRAND}`, x.lead);
}

/**
 * "<brand> with <AI>": how it looks once connected (the AI's chat beside the phone app, the office underneath that the
 * AI works from, all one invented company), and the steps that lead there. In the story pages' look and header.
 */
export default async function WithPage({ params }: { params: Promise<{ agent: string }> }) {
  const { agent } = await params;
  if (!isWithAgent(agent)) notFound();
  const { t } = await getI18n();
  const p = await localePrefix();
  const w = t.landing.withAi;
  const x = w.pages[agent];
  const address = `${await origin()}/api/mcp`;
  const o = w.office;
  const name = w.names[agent];
  return (
    <div className="home st">
      <PublicHeader />
      <main>
        <section className="h-wrap wp-hero">
          <p className="h-kicker">{w.kicker}</p>
          <h1 className="h-h2 st-h1">{x.h1}</h1>
          <p className="h-text st-lead">{x.lead}</p>
        </section>

        <section className="h-wrap wp-stage">
          <div className="landing wp-chat"><AgentWindow look={WITH_LOOK[agent]} t={{ ...x.window, you: w.you, message: w.message, projects: w.projects, newChat: w.newChat, search: w.search, connector: w.connector }} /></div>
          <div className="wp-phone"><StoryPhone start="decide" tabs={t.simple.app.tabs} t={{ ...t.story.phone, ...w.phone }} /></div>
        </section>

        <div className="h-wrap wp-link" aria-hidden>
          <span><ArrowUp size={15} /> {o.up}</span>
          <span><ArrowDown size={15} /> {o.down}</span>
        </div>

        <section className="h-wrap wp-office">
          <div className="h-head">
            <div>
              <p className="h-kicker">{o.kicker}</p>
              <h2 className="h-h3">{o.h2.replace("{ai}", name)}</h2>
            </div>
            <p className="h-side">{o.lead.replaceAll("{ai}", name)}</p>
          </div>
          <OfficeWindow t={o} ai={name}
            names={{ desk: t.nav.desk, office: t.nav.office, schedule: t.nav.schedule, journal: t.nav.journal, rules: t.nav.rules, brain: t.nav.brain, skills: t.nav.skills, files: t.nav.files }} />
          <p className="h-caption"><b>{o.tryIt}</b> {w.drawn}</p>
        </section>

        <section id="setup" className="h-wrap h-section wp-how">
          <div>
            <h2 className="h-h3">{w.howH2}</h2>
            <p className="h-text">{x.howLead}</p>
          </div>
          <ol className="wp-steps">
            {x.steps.map(([head, body], i) => (
              <li key={head}>
                <span className="st-no" aria-hidden>{i + 1}</span>
                <div>
                  <h3>{head}</h3>
                  <p>{body.replace("{address}", address)}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="h-wrap h-section wp-know">
          <h2 className="h-h3">{w.knowH2}</h2>
          <ul>{x.know.map((line) => <li key={line}>{line}</li>)}</ul>
          <div className="h-act">
            <ArrivalLink href="/login" className="h-btn">{w.cta}</ArrivalLink>
            <Link href={`${p}/docs/connections`} className="h-link">{w.more} <ArrowRight size={16} aria-hidden /></Link>
          </div>
        </section>
      </main>
      <div className="landing"><PublicFooter path={`/with/${agent}`} /></div>
      <Analytics />
    </div>
  );
}
