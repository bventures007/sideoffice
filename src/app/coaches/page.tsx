import Link from "next/link";
import { ArrivalLink } from "@/components/ArrivalLink";
import { ArrowRight, Check, X } from "lucide-react";
import { Analytics } from "@/components/Analytics";
import { PublicFooter, PublicHeader } from "@/components/Public";
import { coachContact } from "@/core/ops";
import { getI18n, localePrefix } from "@/i18n";
import { publicMeta } from "@/lib/public";
import "../landing.css";
import "./base.css";
import "./sp.css";
import "./coaches.css";

/** "Become a coach": to the operator's address where one is set, else to sign-in. */
function Cta({ text, contact, black }: { text: string; contact: string | null; black?: boolean }) {
  const className = black ? "btn sp-btn-black" : "btn";
  const inner = <>{text} <ArrowRight size={18} strokeWidth={2.5} /></>;
  return contact ? <a href={contact} className={className} rel="noopener">{inner}</a> : <ArrivalLink href="/login" className={className}>{inner}</ArrivalLink>;
}

export async function generateMetadata() {
  const { t } = await getI18n();
  return publicMeta("/coaches", t.coaches.meta.title, t.coaches.meta.description);
}

/**
 * The page for coaches (rule 41): the switch to AI-first as their moment, what their clients learn, how working together
 * goes, what a coach sees and what not, and what they get out of it. In the landing page's world. "Become a coach" leads
 * to the address the operator set under /admin › Coaches, the same one behind "Find a coach"; without one, to sign-in.
 */
export default async function CoachesPage() {
  const { t } = await getI18n();
  const p = await localePrefix();
  const c = t.coaches;
  const contact = await coachContact();
  return (
    <div className="office-page sp co">
      <PublicHeader />

      <section className="sp-hero co-hero">
        <div className="wrap">
          <span className="eyebrow mono">{c.hero.eyebrow}</span>
          <h1 className="display sp-h1">{c.hero.h1[0]}<span className="hl">{c.hero.h1[1]}</span></h1>
          <div className="sp-hero-row">
            <p className="lead">{c.hero.lead}</p>
            <div className="sp-act"><Cta text={c.hero.cta} contact={contact} /></div>
          </div>
        </div>
      </section>

      <section className="on-black band">
        <div className="wrap">
          <span className="eyebrow mono">{c.question.eyebrow}</span>
          <h2 className="display co-quote">{c.question.h2}</h2>
          <ul className="sp-rules co-three">
            {c.question.items.map(([title, text], i) => (
              <li key={title} className={i === 0 ? "is-free" : ""}><b>{title}</b><span className="soft">{text}</span></li>
            ))}
          </ul>
        </div>
      </section>

      <section className="band sp-for-whom">
        <div className="wrap">
          <h2 className="display">{c.learn.h2[0]}<span className="hl">{c.learn.h2[1]}</span></h2>
          <p className="lead sp-gap">{c.learn.lead}</p>
          <ul className="sp-whom">
            {c.learn.items.map(([name, text], i) => (
              <li key={name}><span className="mono">{String(i + 1).padStart(2, "0")}</span><h3>{name}</h3><p>{text}</p></li>
            ))}
          </ul>
        </div>
      </section>

      <section className="band sp-move">
        <div className="wrap">
          <h2 className="display">{c.together.h2}</h2>
          <ol className="sp-steps co-steps">
            {c.together.items.map(([title, text], i) => (
              <li key={title}><span className="display sp-step-n">{i + 1}</span><div><b>{title}</b><p className="soft">{text}</p></div></li>
            ))}
          </ol>
          <p className="sp-morning-foot">{c.together.already}</p>
        </div>
      </section>

      <section className="band sp-move">
        <div className="wrap">
          <h2 className="display">{c.sees.h2}</h2>
          <div className="co-sees">
            <div>
              <p className="sp-morning-head mono"><span>{c.sees.seesTitle}</span></p>
              <ul>{c.sees.sees.map((x) => <li key={x}><Check size={16} strokeWidth={2.5} aria-hidden />{x}</li>)}</ul>
            </div>
            <div className="co-not">
              <p className="sp-morning-head mono"><span>{c.sees.notTitle}</span></p>
              <ul>{c.sees.not.map((x) => <li key={x}><X size={16} strokeWidth={2.5} aria-hidden />{x}</li>)}</ul>
            </div>
          </div>
          <ul className="co-points">
            {c.sees.points.map(([title, text]) => <li key={title}><b>{title}</b><span className="soft">{text}</span></li>)}
          </ul>
        </div>
      </section>

      <section className="on-black band">
        <div className="wrap">
          <h2 className="display">{c.business.h2[0]}<span className="hl">{c.business.h2[1]}</span></h2>
          <ul className="sp-rules">
            {c.business.items.map(([title, text], i) => (
              <li key={title} className={i === 2 ? "is-free" : ""}><b>{title}</b><span className="soft">{text}</span></li>
            ))}
          </ul>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <h2 className="display">{c.faq.h2}</h2>
          <div className="co-faq">
            {c.faq.items.map(([q, a]) => (
              <details key={q}><summary>{q}</summary><p className="soft">{a}</p></details>
            ))}
          </div>
        </div>
      </section>

      <section className="sp-close">
        <div className="wrap">
          <h2 className="display">{c.close.h2}</h2>
          <div className="sp-close-act">
            <Cta text={c.close.cta} contact={contact} black />
            <Link href={p || "/"} className="sp-link">{c.close.home} <ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>

      <div className="landing"><PublicFooter path="/coaches" /></div>
      <Analytics />
    </div>
  );
}
