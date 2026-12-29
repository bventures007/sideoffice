import { BRAND } from "@/core/brand";
import { Analytics } from "@/components/Analytics";
import { PublicFooter, PublicHeader } from "@/components/Public";
import { getI18n } from "@/i18n";
import { OPERATOR } from "@/legal";
import { publicMeta } from "@/lib/public";
import { PlanCards } from "../PlanCards";
import "../landing.css";
import "../home.css";
import "../story.css";

export async function generateMetadata() {
  const { t } = await getI18n();
  return publicMeta("/pricing", `${t.landing.pricing.h2} · ${BRAND}`, t.landing.pricing.lead);
}

/**
 * The two packages, in the story pages' look and with their header: two cards, one line that takes the worry away,
 * and that your tools stay. Nothing else.
 */
export default async function PricingPage() {
  const { t } = await getI18n();
  const pr = t.landing.pricing;
  return (
    <div className="home st">
      <PublicHeader here="pricing" />
      <main className="h-wrap h-section st-pricing">
        <div className="h-head">
          <div>
            <p className="h-kicker">{pr.nav}</p>
            <h1 className="h-h2">{pr.h2}</h1>
          </div>
          <p className="h-side">{pr.lead}</p>
        </div>
        <PlanCards t={pr} />
        <p className="h-small st-trial">{pr.reassurance} <a className="h-link" href={`mailto:${OPERATOR.email}`}>{pr.contact}</a>.</p>
        <section className="st-keep">
          <h2>{pr.keepH}</h2>
          <p className="h-text">{pr.keepP}</p>
        </section>
      </main>
      <div className="landing"><PublicFooter path="/pricing" /></div>
      <Analytics />
    </div>
  );
}
